import { Router } from "express";
import { pool } from "../db.js";
import { requireUser, requireAdmin } from "../roles.js";
import { parseExtract, analyse, commitImport } from "./importer.js";
import { config } from "../config.js";

const isAdmin = u => u.role === "admin";

async function treesFor(user) {
  const r = await pool.query(`
    SELECT t.id, t.slug, t.root_name AS root, t.upstream, t.title, t.source, t.source_version AS version, t.license,
           t.license_url AS "licenseUrl", t.source_url AS "sourceUrl", t.repo_url AS "repoUrl", t.imported_at AS "importedAt",
           (SELECT count(*)::int FROM phylo.node n WHERE n.tree_id = t.id) AS nodes
      FROM phylo.tree t
     WHERE $1 OR EXISTS (SELECT 1 FROM phylo.member_access m WHERE m.tree_id = t.id AND m.user_id = $2)
     ORDER BY t.root_name`, [isAdmin(user), user.id]);
  return r.rows;
}

// ---------------------------------------------------------------------------------------------------------------
// Signed-in users: modules they can open (redirection after sign-in) and the haplogroup trees they were given.
// ---------------------------------------------------------------------------------------------------------------
export const phylo = Router();
phylo.use("/phylo", requireUser);

/** GET /api/me/modules (mounted under /api/me, signed in): Msaken space (family trees) and Y-SNP trees. */
phylo.get("/me/modules", async (req, res) => {
  const admin = isAdmin(req.user);
  const msaken = admin || (await pool.query(`SELECT 1 FROM tree.member_access WHERE user_id = $1 LIMIT 1`, [req.user.id])).rowCount > 0;
  const trees = (await treesFor(req.user)).filter(t => t.nodes > 0).map(t => ({ slug: t.slug, root: t.root }));
  res.json({ msaken, phylo: trees, admin });
});

phylo.get("/phylo/trees", async (req, res) => res.json({ trees: await treesFor(req.user), admin: isAdmin(req.user) }));

phylo.get("/phylo/trees/:slug", async (req, res) => {
  const tree = (await treesFor(req.user)).find(t => t.slug === req.params.slug);
  if (!tree) {
    // V0.6.5: say whether the tree is missing (not imported yet) or only not shared with this account
    const exists = (await pool.query(`SELECT 1 FROM phylo.tree WHERE slug = $1`, [req.params.slug])).rowCount;
    return exists ? res.status(403).json({ error: "Accès à cet arbre non accordé" })
      : res.status(404).json({ error: isAdmin(req.user) ? "Arbre introuvable : il n’a pas encore été importé (Administration → Phylogénie)." : "Arbre introuvable." });
  }
  const admin = isAdmin(req.user), samples = admin && config.phyloSamples;
  const r = await pool.query(`
    SELECT n.id, n.name, n.parent_id AS "parentId", n.is_paragroup AS paragroup, n.in_source AS "inSource", n.notes,
           n.manual, n.manual_parent AS "manualParent",
           n.formed, n.formed_low AS "formedLow", n.formed_high AS "formedHigh", n.tmrca, n.tmrca_low AS "tmrcaLow", n.tmrca_high AS "tmrcaHigh",
           coalesce((SELECT json_agg(json_build_object('id', s.id, 'name', s.name, 'aliases', s.aliases, 'manual', s.manual) ORDER BY s.manual, s.id)
                       FROM phylo.snp s WHERE s.node_id = n.id), '[]') AS snps,
           coalesce((SELECT json_agg(json_build_object('source', x.source, 'name', x.ext_name, 'url', x.url, 'version', x.version)) FROM phylo.node_source x WHERE x.node_id = n.id), '[]') AS sources
      FROM phylo.node n WHERE n.tree_id = $1 ORDER BY n.id`, [tree.id]);
  if (samples) {
    // V0.6.9 — persons attached to branches: admin only, and only where the lock allows it (never in production before V0.11)
    const byNode = new Map();
    for (const s of (await pool.query(`${SAMPLE_SELECT} WHERE s.tree_id = $1 ORDER BY s.id`, [tree.id])).rows) {
      if (!byNode.has(s.nodeId)) byNode.set(s.nodeId, []);
      byNode.get(s.nodeId).push(s);
    }
    for (const n of r.rows) n.samples = byNode.get(n.id) || [];
  }
  res.json({ tree, admin, nodes: r.rows, ...(admin ? { samplesEnabled: config.phyloSamples } : {}) });
});

const SAMPLE_SELECT = `
  SELECT s.id, s.node_id AS "nodeId", s.person_id AS "personId", s.label, s.country, s.region, s.place, s.tribe, s.source, s.notes,
         p.first_name_ar AS "personAr", p.first_name_lat AS "personLat", f.first_name_ar AS "fatherAr", f.first_name_lat AS "fatherLat",
         p.family_name_ar AS "familyAr", p.family_name_lat AS "familyLat"
    FROM phylo.sample s LEFT JOIN tree.person p ON p.id = s.person_id LEFT JOIN tree.person f ON f.id = p.father_id`;

// ---------------------------------------------------------------------------------------------------------------
// Admin: import, member access, notes
// ---------------------------------------------------------------------------------------------------------------
export const phyloAdmin = Router();
phyloAdmin.use("/admin/phylo", requireAdmin);

/** POST /api/admin/phylo/import — mounted in index.js with a larger body limit. commit=false → preview only. */
export async function phyloImportHandler(req, res) {
  const { filename, content, commit } = req.body || {};
  const parsed = parseExtract(content);
  if (parsed.errors.length) return res.status(400).json({ error: "Fichier refusé", errors: parsed.errors.slice(0, 30) });
  const preview = await analyse(parsed);
  if (!commit) return res.json({ preview });
  const result = await commitImport(parsed, { filename, stats: preview, userEmail: req.user.email });
  res.json({ preview, ...result });
}

phyloAdmin.get("/admin/phylo/overview", async (_req, res) => {
  const [trees, grants, batches] = await Promise.all([
    pool.query(`
      SELECT t.id, t.slug, t.root_name AS root, t.upstream, t.source, t.source_version AS version, t.imported_at AS "importedAt",
             count(n.id)::int AS nodes, count(n.id) FILTER (WHERE n.is_paragroup)::int AS paragroups,
             count(n.id) FILTER (WHERE NOT n.in_source AND NOT n.manual)::int AS absent,
             count(n.id) FILTER (WHERE n.manual)::int AS manual, count(n.id) FILTER (WHERE n.manual_parent)::int AS moved,
             (SELECT count(*)::int FROM phylo.snp s WHERE s.tree_id = t.id) AS snps,
             (SELECT count(*)::int FROM phylo.snp s WHERE s.tree_id = t.id AND s.manual) AS "manualSnps",
             (SELECT count(*)::int FROM phylo.sample s WHERE s.tree_id = t.id) AS samples
        FROM phylo.tree t LEFT JOIN phylo.node n ON n.tree_id = t.id GROUP BY t.id ORDER BY t.root_name`),
    pool.query(`
      SELECT m.user_id AS "userId", u.email, u.name, m.tree_id AS "treeId", t.root_name AS root,
             m.granted_by AS "grantedBy", m.granted_at AS "grantedAt"
        FROM phylo.member_access m JOIN "user" u ON u.id = m.user_id JOIN phylo.tree t ON t.id = m.tree_id
       ORDER BY m.granted_at DESC`),
    pool.query(`
      SELECT b.id, b.filename, b.source_version AS version, b.created_by AS "createdBy", b.created_at AS "createdAt", t.root_name AS root,
             b.stats->>'nodes' AS nodes
        FROM phylo.import_batch b LEFT JOIN phylo.tree t ON t.id = b.tree_id ORDER BY b.created_at DESC LIMIT 10`),
  ]);
  res.json({ trees: trees.rows, grants: grants.rows, batches: batches.rows, samplesEnabled: config.phyloSamples });
});

phyloAdmin.post("/admin/phylo/access", async (req, res) => {
  const { userId, treeId } = req.body || {};
  const ok = await pool.query(`SELECT (SELECT 1 FROM "user" WHERE id = $1) AS u, (SELECT 1 FROM phylo.tree WHERE id = $2) AS t`,
                              [String(userId || ""), Number(treeId) || 0]);
  if (!ok.rows[0].u || !ok.rows[0].t) return res.status(400).json({ error: "Compte ou arbre introuvable" });
  await pool.query(`INSERT INTO phylo.member_access (user_id, tree_id, granted_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
                   [userId, Number(treeId), req.user.email]);
  res.status(201).json({ ok: true });
});

phyloAdmin.delete("/admin/phylo/access/:userId/:treeId", async (req, res) => {
  await pool.query(`DELETE FROM phylo.member_access WHERE user_id = $1 AND tree_id = $2`, [req.params.userId, Number(req.params.treeId) || 0]);
  res.json({ ok: true });
});

phyloAdmin.put("/admin/phylo/nodes/:id/notes", async (req, res) => {
  const notes = String(req.body?.notes ?? "").trim();
  if (notes.length > 5000) return res.status(400).json({ error: "Notes trop longues (5 000 caractères maximum)" });
  const r = await pool.query(`
    UPDATE phylo.node n SET notes = $2, updated_at = now(), updated_by = $3 FROM phylo.node old
     WHERE n.id = $1 AND old.id = n.id RETURNING n.id, n.tree_id, old.notes AS before`, [Number(req.params.id) || 0, notes || null, req.user.email]);
  if (!r.rowCount) return res.status(404).json({ error: "Nœud introuvable" });
  await pool.query(`INSERT INTO phylo.change_log (tree_id, node_id, action, changes, user_email) VALUES ($1, $2, 'notes', $3, $4)`,
                   [r.rows[0].tree_id, r.rows[0].id, { before: r.rows[0].before, after: notes || null }, req.user.email]);
  res.json({ ok: true, notes: notes || null });
});

// ---------------------------------------------------------------------------------------------------------------
// V0.6.9 — manual editing of a tree by the admin. Everything is written to phylo.change_log.
// Re-imports keep it: branches and SNPs added by hand stay (unless the source now has the same name: the source
// wins), and a source branch moved by hand stays under the parent the admin chose (manual_parent).
// ---------------------------------------------------------------------------------------------------------------
const NODE_PHRASE = "supprimer cette branche";
const phrase = v => String(v || "").trim().toLowerCase().replace(/\s+/g, " ");
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N}*._\-]{0,59}$/u;
const SNP_RE = /^[\p{L}\p{N}][\p{L}\p{N}._\-]{0,39}$/u;
const AGES = ["formed", "formedLow", "formedHigh", "tmrca", "tmrcaLow", "tmrcaHigh"];
const AGE_COL = { formed: "formed", formedLow: "formed_low", formedHigh: "formed_high", tmrca: "tmrca", tmrcaLow: "tmrca_low", tmrcaHigh: "tmrca_high" };

class Bad extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }

/** "Y13969/FGC30642, Y14000" → [{ name: "Y13969", aliases: ["FGC30642"] }, { name: "Y14000", aliases: [] }] */
function parseSnps(text) {
  const out = [], seen = new Set();
  for (const tok of String(text || "").split(/[\s,;]+/).filter(Boolean)) {
    const [name, ...aliases] = tok.split("/").map(x => x.trim()).filter(Boolean);
    if (!name || ![name, ...aliases].every(x => SNP_RE.test(x))) throw new Bad(400, `SNP invalide : ${tok}`);
    if (seen.has(name.toUpperCase())) continue;
    seen.add(name.toUpperCase());
    out.push({ name, aliases });
  }
  if (out.length > 50) throw new Bad(400, "50 SNP au plus à la fois");
  return out;
}

function parseAges(body) {
  const ages = {};
  for (const k of AGES) {
    if (!(k in (body || {}))) continue;
    const v = body[k];
    if (v === null || v === "") { ages[k] = null; continue; }
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 200000) throw new Bad(400, "Âge invalide (années avant le présent, entier de 0 à 200 000)");
    ages[k] = n;
  }
  return ages;
}

const cleanName = v => {
  const name = String(v || "").trim();
  if (!NAME_RE.test(name)) throw new Bad(400, "Nom de branche invalide (lettres, chiffres, - _ . * ; 60 caractères au plus)");
  return name;
};

const log = (db, treeId, nodeId, action, changes, email) =>
  db.query(`INSERT INTO phylo.change_log (tree_id, node_id, action, changes, user_email) VALUES ($1, $2, $3, $4, $5)`,
           [treeId, nodeId, action, changes, email]);

/** Runs fn in a transaction; Bad errors become JSON answers */
const tx = fn => async (req, res) => {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const out = await fn(db, req, res);
    await db.query("COMMIT");
    if (!res.headersSent) res.json(out);
  } catch (e) {
    await db.query("ROLLBACK").catch(() => {});
    if (!(e instanceof Bad)) throw e;
    res.status(e.status).json({ error: e.message, ...(e.extra || {}) });
  } finally { db.release(); }
};

async function getNode(db, id) {
  const n = (await db.query(`SELECT * FROM phylo.node WHERE id = $1 FOR UPDATE`, [Number(id) || 0])).rows[0];
  if (!n) throw new Bad(404, "Branche introuvable");
  return n;
}

/** SNP names already used in the tree (a SNP belongs to one branch only) */
async function snpClash(db, treeId, snps) {
  if (!snps.length) return;
  const r = await db.query(`SELECT s.name, n.name AS node FROM phylo.snp s JOIN phylo.node n ON n.id = s.node_id
                             WHERE s.tree_id = $1 AND upper(s.name) = ANY($2::text[])`, [treeId, snps.map(s => s.name.toUpperCase())]);
  if (r.rowCount) throw new Bad(409, `SNP déjà présent dans l’arbre : ${r.rows.map(x => `${x.name} (${x.node})`).join(", ")}`);
}

async function nameClash(db, treeId, name, exceptId = 0) {
  const r = await db.query(`SELECT 1 FROM phylo.node WHERE tree_id = $1 AND upper(name) = upper($2) AND id <> $3`, [treeId, name, exceptId]);
  if (r.rowCount) throw new Bad(409, `Une branche « ${name} » existe déjà dans cet arbre`);
}

const insertSnps = (db, treeId, nodeId, snps) => Promise.all(snps.map(s =>
  db.query(`INSERT INTO phylo.snp (tree_id, node_id, name, aliases, manual) VALUES ($1, $2, $3, $4, true)`, [treeId, nodeId, s.name, s.aliases])));

/** POST /api/admin/phylo/nodes/:id/children — new branch (manual) under :id */
phyloAdmin.post("/admin/phylo/nodes/:id/children", tx(async (db, req, res) => {
  const parent = await getNode(db, req.params.id), b = req.body || {};
  const name = cleanName(b.name), snps = parseSnps(b.snps), ages = parseAges(b);
  const notes = String(b.notes ?? "").trim().slice(0, 5000) || null;
  await nameClash(db, parent.tree_id, name);
  await snpClash(db, parent.tree_id, snps);
  const n = (await db.query(`
    INSERT INTO phylo.node (tree_id, name, parent_id, formed, formed_low, formed_high, tmrca, tmrca_low, tmrca_high, notes, manual, in_source, updated_by)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true, true, $11) RETURNING id`,
    [parent.tree_id, name, parent.id, ...AGES.map(k => ages[k] ?? null), notes, req.user.email])).rows[0];
  await insertSnps(db, parent.tree_id, n.id, snps);
  await log(db, parent.tree_id, n.id, "node-add", { name, parent: parent.name, snps: snps.map(s => s.name), ages, notes }, req.user.email);
  res.status(201);
  return { ok: true, id: n.id };
}));

/** PATCH /api/admin/phylo/nodes/:id — name and ages (manual branches only), parent (any branch, no loop) */
phyloAdmin.patch("/admin/phylo/nodes/:id", tx(async (db, req) => {
  const n = await getNode(db, req.params.id), b = req.body || {};
  const set = {}, before = {}, after = {};
  if ("name" in b || AGES.some(k => k in b)) {
    if (!n.manual) throw new Bad(400, "Le nom et les âges d’une branche de la source ne se modifient pas (ils viennent de l’import) ; seules les notes et la position le peuvent");
    if ("name" in b) {
      const name = cleanName(b.name);
      if (name !== n.name) { await nameClash(db, n.tree_id, name, n.id); set.name = name; before.name = n.name; after.name = name; }
    }
    const ages = parseAges(b);
    for (const [k, v] of Object.entries(ages)) if (n[AGE_COL[k]] !== v) { set[AGE_COL[k]] = v; before[k] = n[AGE_COL[k]]; after[k] = v; }
  }
  if (b.resetParent) {
    // the next import puts a source branch back under its source parent
    if (n.manual_parent) { set.manual_parent = false; before.manualParent = true; after.manualParent = false; }
  } else if ("parentId" in b) {
    const pid = Number(b.parentId) || 0;
    if (pid !== n.parent_id) {
      if (n.parent_id == null) throw new Bad(400, "La racine de l’arbre ne se déplace pas");
      const p = (await db.query(`SELECT id, name, tree_id FROM phylo.node WHERE id = $1`, [pid])).rows[0];
      if (!p || p.tree_id !== n.tree_id) throw new Bad(400, "Nouvelle branche parente introuvable dans cet arbre");
      const loop = await db.query(`
        WITH RECURSIVE up AS (SELECT id, parent_id FROM phylo.node WHERE id = $1
                              UNION ALL SELECT x.id, x.parent_id FROM phylo.node x JOIN up ON x.id = up.parent_id)
        SELECT 1 FROM up WHERE id = $2`, [p.id, n.id]);
      if (loop.rowCount) throw new Bad(400, "Impossible : la nouvelle parente est la branche elle-même ou l’une de ses sous-branches");
      const old = (await db.query(`SELECT name FROM phylo.node WHERE id = $1`, [n.parent_id])).rows[0];
      set.parent_id = p.id; before.parent = old?.name ?? null; after.parent = p.name;
      if (!n.manual) set.manual_parent = true;
    }
  }
  const cols = Object.keys(set);
  if (!cols.length) return { ok: true, unchanged: true };
  await db.query(`UPDATE phylo.node SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(", ")}, updated_at = now(), updated_by = $${cols.length + 2} WHERE id = $1`,
                 [n.id, ...cols.map(c => set[c]), req.user.email]);
  await log(db, n.tree_id, n.id, "parent_id" in set || "manual_parent" in set ? "node-move" : "node-edit", { name: n.name, before, after }, req.user.email);
  return { ok: true };
}));

/** POST /api/admin/phylo/nodes/:id/snps — add SNPs by hand ("A/alias, B") */
phyloAdmin.post("/admin/phylo/nodes/:id/snps", tx(async (db, req, res) => {
  const n = await getNode(db, req.params.id), snps = parseSnps(req.body?.snps);
  if (!snps.length) throw new Bad(400, "Aucun SNP indiqué");
  await snpClash(db, n.tree_id, snps);
  await insertSnps(db, n.tree_id, n.id, snps);
  await log(db, n.tree_id, n.id, "snp-add", { name: n.name, snps: snps.map(s => s.aliases.length ? [s.name, ...s.aliases].join("/") : s.name) }, req.user.email);
  res.status(201);
  return { ok: true };
}));

/** DELETE /api/admin/phylo/snps/:id — only a SNP added by hand */
phyloAdmin.delete("/admin/phylo/snps/:id", tx(async (db, req) => {
  const s = (await db.query(`SELECT s.*, n.name AS node FROM phylo.snp s JOIN phylo.node n ON n.id = s.node_id WHERE s.id = $1`, [Number(req.params.id) || 0])).rows[0];
  if (!s) throw new Bad(404, "SNP introuvable");
  if (!s.manual) throw new Bad(400, "Seuls les SNP ajoutés à la main se retirent (ceux de la source reviennent à chaque import)");
  await db.query(`DELETE FROM phylo.snp WHERE id = $1`, [s.id]);
  await log(db, s.tree_id, s.node_id, "snp-remove", { name: s.node, snp: s.name, aliases: s.aliases }, req.user.email);
  return { ok: true };
}));

/** DELETE /api/admin/phylo/nodes/:id — a branch without sub-branches, after typing « supprimer cette branche » */
phyloAdmin.delete("/admin/phylo/nodes/:id", tx(async (db, req) => {
  if (phrase(req.body?.confirm) !== NODE_PHRASE) throw new Bad(400, `Confirmation manquante : écrire « ${NODE_PHRASE} »`);
  const n = await getNode(db, req.params.id);
  if (n.parent_id == null) throw new Bad(400, "La racine ne se supprime pas ici : utiliser la zone danger (Administration → Phylogénie) pour supprimer l’arbre entier");
  const kids = (await db.query(`SELECT count(*)::int AS c FROM phylo.node WHERE parent_id = $1`, [n.id])).rows[0].c;
  if (kids) throw new Bad(409, `Cette branche a ${kids} sous-branche(s) : les supprimer ou les déplacer d’abord`);
  const samples = (await db.query(`SELECT count(*)::int AS c FROM phylo.sample WHERE node_id = $1`, [n.id])).rows[0].c;
  if (samples) throw new Bad(409, `${samples} personne(s) rattachée(s) à cette branche : les retirer d’abord`);
  const snps = (await db.query(`SELECT name, manual FROM phylo.snp WHERE node_id = $1 ORDER BY id`, [n.id])).rows;
  const parent = (await db.query(`SELECT name FROM phylo.node WHERE id = $1`, [n.parent_id])).rows[0];
  await db.query(`DELETE FROM phylo.node WHERE id = $1`, [n.id]);
  await log(db, n.tree_id, n.id, "node-delete", {
    name: n.name, parent: parent?.name ?? null, manual: n.manual, snps: snps.map(s => s.name), notes: n.notes,
    ages: Object.fromEntries(AGES.map(k => [k, n[AGE_COL[k]]])) }, req.user.email);
  return { ok: true, parentId: n.parent_id, comesBack: !n.manual };
}));

/** GET /api/admin/phylo/nodes/:id/history */
phyloAdmin.get("/admin/phylo/nodes/:id/history", async (req, res) => {
  const r = await pool.query(`SELECT id, action, changes, user_email AS "user", at FROM phylo.change_log WHERE node_id = $1 ORDER BY at DESC, id DESC LIMIT 100`,
                             [Number(req.params.id) || 0]);
  res.json({ history: r.rows });
});

// ---------------------------------------------------------------------------------------------------------------
// Persons attached to a branch ("samples"). GENETIC DATA (GDPR art. 9): locked unless config.phyloSamples
// (PHYLO_SAMPLES=on on a server that is neither in production nor on Render). Fictitious persons only until V0.11.
// The change log keeps only the sample id, never its content.
// ---------------------------------------------------------------------------------------------------------------
const LOCKED = "Fonction verrouillée jusqu’à la conformité (V0.11)";
const samplesLock = (_req, res, next) => (config.phyloSamples ? next() : res.status(403).json({ error: LOCKED, locked: true }));
phyloAdmin.use("/admin/phylo/samples", samplesLock);
phyloAdmin.use("/admin/phylo/nodes/:id/samples", samplesLock);

const SAMPLE_FIELDS = ["label", "country", "region", "place", "tribe", "source", "notes"];
async function sampleBody(db, b) {
  const v = {};
  for (const k of SAMPLE_FIELDS) v[k] = String(b?.[k] ?? "").trim().slice(0, k === "notes" ? 2000 : 120) || null;
  v.person_id = b?.personId ? Number(b.personId) || 0 : null;
  if (v.person_id && !(await db.query(`SELECT 1 FROM tree.person WHERE id = $1`, [v.person_id])).rowCount) throw new Bad(400, "Personne introuvable");
  if (!v.person_id && !v.label) throw new Bad(400, "Choisir une personne de l’arbre ou écrire un nom");
  return v;
}

phyloAdmin.post("/admin/phylo/nodes/:id/samples", tx(async (db, req, res) => {
  const n = await getNode(db, req.params.id), v = await sampleBody(db, req.body);
  const cols = ["person_id", ...SAMPLE_FIELDS];
  const s = (await db.query(`INSERT INTO phylo.sample (tree_id, node_id, ${cols.join(", ")}, created_by, updated_by)
                             VALUES ($1, $2, ${cols.map((_, i) => `$${i + 3}`).join(", ")}, $${cols.length + 3}, $${cols.length + 3}) RETURNING id`,
                            [n.tree_id, n.id, ...cols.map(c => v[c]), req.user.email])).rows[0];
  await log(db, n.tree_id, n.id, "sample-add", { sampleId: s.id }, req.user.email);
  res.status(201);
  return { ok: true, id: s.id };
}));

phyloAdmin.patch("/admin/phylo/samples/:id", tx(async (db, req) => {
  const old = (await db.query(`SELECT * FROM phylo.sample WHERE id = $1 FOR UPDATE`, [Number(req.params.id) || 0])).rows[0];
  if (!old) throw new Bad(404, "Personne rattachée introuvable");
  const v = await sampleBody(db, req.body), cols = ["person_id", ...SAMPLE_FIELDS];
  let nodeId = old.node_id;
  if (req.body?.nodeId && Number(req.body.nodeId) !== old.node_id) {
    const n = await getNode(db, req.body.nodeId);
    if (n.tree_id !== old.tree_id) throw new Bad(400, "Branche introuvable dans cet arbre");
    nodeId = n.id;
  }
  await db.query(`UPDATE phylo.sample SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(", ")}, node_id = $${cols.length + 2},
                         updated_at = now(), updated_by = $${cols.length + 3} WHERE id = $1`, [old.id, ...cols.map(c => v[c]), nodeId, req.user.email]);
  await log(db, old.tree_id, nodeId, "sample-edit", { sampleId: old.id, ...(nodeId !== old.node_id ? { fromNode: old.node_id } : {}) }, req.user.email);
  return { ok: true };
}));

phyloAdmin.delete("/admin/phylo/samples/:id", tx(async (db, req) => {
  const s = (await db.query(`DELETE FROM phylo.sample WHERE id = $1 RETURNING id, tree_id, node_id`, [Number(req.params.id) || 0])).rows[0];
  if (!s) throw new Bad(404, "Personne rattachée introuvable");
  await log(db, s.tree_id, s.node_id, "sample-remove", { sampleId: s.id }, req.user.email);
  return { ok: true };
}));

// ---------------------------------------------------------------------------------------------------------------
// Danger zone: delete a whole tree after typing its root name exactly (e.g. « J-SK1382 »). Branches, SNPs,
// sources, member access and attached persons go with it; the change log and the import history stay, and the
// tree can be imported again afterwards.
// ---------------------------------------------------------------------------------------------------------------
phyloAdmin.delete("/admin/phylo/trees/:id", tx(async (db, req) => {
  const t = (await db.query(`SELECT * FROM phylo.tree WHERE id = $1 FOR UPDATE`, [Number(req.params.id) || 0])).rows[0];
  if (!t) throw new Bad(404, "Arbre introuvable");
  if (String(req.body?.confirm ?? "").trim() !== t.root_name) throw new Bad(400, `Confirmation manquante : écrire exactement le nom de la racine « ${t.root_name} »`);
  const c = (await db.query(`
    SELECT (SELECT count(*)::int FROM phylo.node WHERE tree_id = $1) AS nodes, (SELECT count(*)::int FROM phylo.snp WHERE tree_id = $1) AS snps,
           (SELECT count(*)::int FROM phylo.member_access WHERE tree_id = $1) AS grants, (SELECT count(*)::int FROM phylo.sample WHERE tree_id = $1) AS samples`,
    [t.id])).rows[0];
  await log(db, t.id, null, "tree-delete", { slug: t.slug, root: t.root_name, source: t.source, version: t.source_version, ...c }, req.user.email);
  await db.query(`DELETE FROM phylo.tree WHERE id = $1`, [t.id]);
  return { ok: true, deleted: c };
}));
