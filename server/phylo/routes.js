import { Router } from "express";
import { pool } from "../db.js";
import { requireUser, requireAdmin } from "../roles.js";
import { parseExtract, analyse, commitImport, yfullUrl } from "./importer.js";
import { diffUpdate, applyUpdate } from "./updater.js";
import { config } from "../config.js";
import { YFULL_RAW, YFULL_REPO, extractSubtree } from "./yfull-extract.js";
import { journal, phyloSpec } from "../changelog.js";
import { Bad, log, tx, getNode, mayEdit } from "./common.js";
import { membersOf } from "./members.js";
import { haploKey } from "./str.js";
import { ftdnaNames } from "./ftdna.js";
import { ensurePositions } from "./position.js";
import { BIG_TREE, WINDOW_MAX, treeSize, windowOf, findIn } from "./yfullFull.js";
import { undoFtdnaApply, undoFtdnaNames } from "./ftdnaScan.js";

const isAdmin = u => u.role === "admin";

export async function treesFor(user) {
  const r = await pool.query(`
    SELECT t.id, t.slug, t.root_name AS root, t.upstream, t.title, t.source, t.source_version AS version, t.license,
           t.license_url AS "licenseUrl", t.source_url AS "sourceUrl", t.repo_url AS "repoUrl", t.imported_at AS "importedAt",
           (SELECT count(*)::int FROM phylo.node n WHERE n.tree_id = t.id) AS nodes,
           CASE WHEN $1 THEN 'admin' ELSE coalesce((SELECT m.role FROM phylo.member_access m WHERE m.tree_id = t.id AND m.user_id = $2),
                                                   CASE WHEN t.full_source OR t.ftdna_source THEN 'reader' END) END AS role,
           t.full_source AS "full", t.ftdna_source AS "ftdna"
      FROM phylo.tree t
     WHERE $1 OR EXISTS (SELECT 1 FROM phylo.member_access m WHERE m.tree_id = t.id AND m.user_id = $2)
        -- V0.8.135 the whole YFull tree (V0.8.138 and the FTDNA tree): read by every contributor of a Y-SNP tree (changed by the administrator)
        OR ((t.full_source OR t.ftdna_source) AND EXISTS (SELECT 1 FROM phylo.member_access m WHERE m.user_id = $2 AND m.role = 'contributor'))
     ORDER BY t.root_name`, [isAdmin(user), user.id]);
  return r.rows;
}

// ---------------------------------------------------------------------------------------------------------------
// Signed-in users: modules they can open (redirection after sign-in) and the haplogroup trees they were given.
// ---------------------------------------------------------------------------------------------------------------
export const phylo = Router();
phylo.use("/phylo", requireUser);

/** GET /api/me/modules (mounted under /api/me, signed in): SmartDNA · Généalogie (family trees) and Y-SNP trees. */
phylo.get("/me/modules", async (req, res) => {
  const admin = isAdmin(req.user);
  const msaken = admin || (await pool.query(`SELECT 1 FROM tree.member_access WHERE user_id = $1 LIMIT 1`, [req.user.id])).rowCount > 0;
  const trees = (await treesFor(req.user)).filter(t => t.nodes > 0).map(t => ({ slug: t.slug, root: t.root }));
  // V0.8.109: menu « Haplotypes STR » for the administrator and the contributors of a Y-SNP tree
  const str = admin || (await pool.query(`SELECT 1 FROM phylo.member_access WHERE user_id = $1 AND role = 'contributor' LIMIT 1`, [req.user.id])).rowCount > 0;
  res.json({ msaken, phylo: trees, admin, str });
});

phylo.get("/phylo/trees", async (req, res) => res.json({ trees: await treesFor(req.user), admin: isAdmin(req.user) }));

phylo.get("/phylo/trees/:slug", async (req, res) => {
  const all = await treesFor(req.user);
  const tree = all.find(t => t.slug === req.params.slug);
  if (!tree) {
    // V0.6.5: say whether the tree is missing (not imported yet) or only not shared with this account
    const exists = (await pool.query(`SELECT 1 FROM phylo.tree WHERE slug = $1`, [req.params.slug])).rowCount;
    return exists ? res.status(403).json({ error: "Accès à cet arbre non accordé" })
      : res.status(404).json({ error: isAdmin(req.user) ? "Arbre introuvable : il n’a pas encore été importé (Administration → Phylogénie)." : "Arbre introuvable." });
  }
  const out = await phyloPayload(tree, req.user, { at: req.query.n, name: req.query.name });
  out.fullTree = all.find(t => t.full && t.slug !== tree.slug && t.nodes > 0)?.slug || null;   // V0.8.135 « 🌍 Voir dans YFull complet »
  res.json(out);
});

/** GET /api/phylo/trees/:slug/find?q= — V0.8.135 search of a big tree on the server (the browser only has a window of it) */
phylo.get("/phylo/trees/:slug/find", async (req, res) => {
  const tree = (await treesFor(req.user)).find(t => t.slug === req.params.slug);
  if (!tree) return res.status(404).json({ error: "Arbre introuvable" });
  res.json(await findIn(pool, tree.id, req.query.q, Math.min(50, Number(req.query.limit) || 50)));
});

/** GET /api/phylo/trees/:slug/log — V0.7.12 journal of the whole tree (admin or contributor of this tree) */
phylo.get("/phylo/trees/:slug/log", async (req, res) => {
  const tree = (await treesFor(req.user)).find(t => t.slug === req.params.slug);
  if (!tree) return res.status(404).json({ error: "Arbre introuvable" });
  if (!(isAdmin(req.user) || tree.role === "contributor")) return res.status(403).json({ error: "Journal réservé à l’administrateur et aux contributeurs de cet arbre" });
  res.json(await journal(pool, phyloSpec(tree.id), req.query, isAdmin(req.user)));
});

/** GET /api/phylo/trees/:slug/map-stories — V0.8.9 places of the published stories (map layer), with the branches of this tree they speak of */
phylo.get("/phylo/trees/:slug/map-stories", async (req, res) => {
  const tree = (await treesFor(req.user)).find(t => t.slug === req.params.slug);
  if (!tree) return res.status(404).json({ error: "Arbre introuvable" });
  res.json({ stories: await mapStories(tree.id) });
});

/** V0.8.9 places of the published stories, with the branches of this tree they speak of */
export async function mapStories(treeId, onlyPublic = false) {
  const r = await pool.query(`
    SELECT s.id, s.title, s.lang, s.period_from AS "periodFrom", s.period_to AS "periodTo",
           json_agg(DISTINCT jsonb_build_object('id', p.id, 'name', p.name_lat, 'nameAr', p.name_ar, 'country', p.country, 'lat', p.lat, 'lng', p.lng)) AS places,
           coalesce((SELECT json_agg(n.id) FROM lib.story_link b JOIN phylo.node n ON b.kind = 'branch' AND n.id::text = b.ref AND n.tree_id = $1
                      WHERE b.story_id = s.id), '[]') AS branches
      FROM lib.story s JOIN lib.story_link l ON l.story_id = s.id AND l.kind = 'place'
      JOIN lib.place p ON p.id::text = l.ref AND p.lat IS NOT NULL AND p.lng IS NOT NULL
     WHERE s.status = 'published' ${onlyPublic ? "AND s.public" : ""}
     GROUP BY s.id ORDER BY s.id`, [treeId]);
  return r.rows;
}

/** V0.8.11 — a PUBLIC shared map: only the members whose visibility is « public » (consent date given), counted by branch
 *  and by town of the Library — never a name, a kit, an exact point or a STR value */
export async function publicMap(treeId) {
  const places = (await pool.query(`
    SELECT s.node_id AS "nodeId", p.id AS "placeId", p.name_lat AS name, p.name_ar AS "nameAr", p.country, p.lat, p.lng, count(*)::int AS n
      FROM phylo.sample s JOIN lib.place p ON p.id = s.place_id AND p.lat IS NOT NULL AND p.lng IS NOT NULL
     WHERE s.tree_id = $1 AND s.node_id IS NOT NULL AND s.visibility = 'public' AND s.consent_at IS NOT NULL
     GROUP BY s.node_id, p.id ORDER BY p.id, s.node_id`, [treeId])).rows;
  return { places, stories: await mapStories(treeId, true) };   // stories: only those also published on the public site
}

/** V0.8.133 positions of the written haplogroups brought up to date (only when a tree is flagged; never waits for an import) */
async function freshPositions() {
  const c = await pool.connect();
  try { await c.query("BEGIN"); await ensurePositions(c); await c.query("COMMIT"); }
  catch (e) { await c.query("ROLLBACK").catch(() => {}); console.error("positions:", e.message); }
  finally { c.release(); }
}

/** Data of a Y-SNP tree. V0.6.14: user = null → a PUBLIC shared link (read only, never any sample) */
export async function phyloPayload(tree, user, opts = {}) {
  const admin = Boolean(user) && isAdmin(user);
  // V0.8.135 a big tree (the whole YFull tree) is never sent whole: a window around a branch (?n=<id> or ?name=), with the
  // number of sub-branches of every branch (those outside the window are loaded on demand)
  const size = await treeSize(pool, tree.id);
  const win = size > BIG_TREE ? await windowOf(pool, tree, opts) : null;
  const r = await pool.query(`
    SELECT n.id, n.name, n.parent_id AS "parentId", n.is_paragroup AS paragroup, n.in_source AS "inSource", n.notes,
           n.manual, n.manual_parent AS "manualParent", n.split, n.inserted, n.source_name AS "sourceName",
           n.formed, n.formed_low AS "formedLow", n.formed_high AS "formedHigh", n.tmrca, n.tmrca_low AS "tmrcaLow", n.tmrca_high AS "tmrcaHigh",
           coalesce((SELECT json_agg(json_build_object('id', s.id, 'name', s.name, 'aliases', s.aliases, 'manual', s.manual,
                                                       'moved', EXISTS (SELECT 1 FROM phylo.snp_move m WHERE m.tree_id = s.tree_id AND m.snp_name = s.name)) ORDER BY s.manual, s.id)
                       FROM ${win ? "(SELECT * FROM phylo.snp x WHERE x.node_id = n.id ORDER BY x.manual DESC, x.id LIMIT 300)" : "phylo.snp"} s WHERE s.node_id = n.id), '[]') AS snps,
           ${win ? "(SELECT count(*)::int FROM phylo.snp s WHERE s.node_id = n.id) AS \"snpTotal\"," : ""}
           coalesce((SELECT json_agg(json_build_object('id', x.id, 'name', x.name, 'aliases', x.aliases) ORDER BY x.id)
                       FROM phylo.snp_recurrent x WHERE x.node_id = n.id), '[]') AS recurrent,
           coalesce((SELECT json_agg(json_build_object('source', x.source, 'name', x.ext_name, 'url', x.url, 'version', x.version)) FROM phylo.node_source x WHERE x.node_id = n.id), '[]') AS sources,
           coalesce((SELECT json_agg(json_build_object('code', c.country, 'source', c.source) ORDER BY c.added_at, c.country)
                       FROM phylo.node_country c WHERE c.node_id = n.id), '[]') AS countries
           ${win ? `, (SELECT count(*)::int FROM phylo.node c WHERE c.parent_id = n.id) AS kids,
                    CASE WHEN n.post >= n.pre THEN n.post - n.pre END AS below` : ""}
      FROM phylo.node n WHERE n.tree_id = $1 ${win ? "AND n.id = ANY($2::int[])" : ""} ORDER BY n.id`, win ? [tree.id, win.ids] : [tree.id]);
  // V0.8.133 the FTDNA name of each branch, under its YFull name: given by the administrator, else (editors of the tree
  // only: it comes from the kits) deduced from the haplogroups written in the import files (server/phylo/ftdna.js)
  const editor = Boolean(user) && (admin || tree.role === "contributor");
  if (editor) await freshPositions();
  const ft = await ftdnaNames(pool, tree.id, { auto: editor });
  for (const n of r.rows) n.ftdna = ft.get(n.id) || null;
  // V0.8.6 members attached to the branches (what this user may see; none on a public shared link)
  if (user) {
    const by = await membersOf(tree.id, user, tree.role);
    for (const n of r.rows) n.members = by.get(n.id) || [];
  }
  // V0.6.10: canEdit = admin or contributor of this tree (reader: read only)
  const canEdit = Boolean(user) && (admin || tree.role === "contributor");
  // V0.8.10: members imported without a branch yet (« à classer »), for the editors
  const unassigned = canEdit ? (await pool.query(`SELECT count(*)::int AS n FROM phylo.sample WHERE tree_id = $1 AND node_id IS NULL`, [tree.id])).rows[0].n : 0;
  const out = { tree, admin, canEdit, unassigned, nodes: r.rows };
  if (win) {
    const t = (await pool.query(`SELECT count(*)::int AS snps FROM phylo.snp WHERE tree_id = $1`, [tree.id])).rows[0];
    out.window = { at: win.focus, depth: win.depth, max: WINDOW_MAX, size, snps: t.snps };
  }
  return out;
}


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
      SELECT t.id, t.slug, t.root_name AS root, t.upstream, t.source, t.source_version AS version, t.imported_at AS "importedAt", t.full_source AS "full",
             t.ftdna_source AS "ftdna", count(n.id)::int AS nodes, count(n.id) FILTER (WHERE n.is_paragroup)::int AS paragroups,
             count(n.id) FILTER (WHERE NOT n.in_source AND NOT n.manual)::int AS absent,
             count(n.id) FILTER (WHERE n.manual)::int AS manual, count(n.id) FILTER (WHERE n.manual_parent)::int AS moved,
             (SELECT count(*)::int FROM phylo.snp s WHERE s.tree_id = t.id) AS snps,
             (SELECT count(*)::int FROM phylo.snp s WHERE s.tree_id = t.id AND s.manual) AS "manualSnps",
             (SELECT count(*)::int FROM phylo.sample s WHERE s.tree_id = t.id) AS samples
        FROM phylo.tree t LEFT JOIN phylo.node n ON n.tree_id = t.id GROUP BY t.id ORDER BY t.root_name`),
    pool.query(`
      SELECT m.user_id AS "userId", u.email, u.name, m.tree_id AS "treeId", t.root_name AS root, m.role,
             m.granted_by AS "grantedBy", m.granted_at AS "grantedAt"
        FROM phylo.member_access m JOIN "user" u ON u.id = m.user_id JOIN phylo.tree t ON t.id = m.tree_id
       ORDER BY m.granted_at DESC`),
    pool.query(`
      SELECT b.id, b.filename, b.source_version AS version, b.created_by AS "createdBy", b.created_at AS "createdAt", t.root_name AS root,
             b.stats->>'nodes' AS nodes, b.stats->>'kind' AS kind, b.stats->>'scope' AS scope, b.stats->'applied' AS applied
        FROM phylo.import_batch b LEFT JOIN phylo.tree t ON t.id = b.tree_id ORDER BY b.created_at DESC LIMIT 10`),
  ]);
  res.json({ trees: trees.rows, grants: grants.rows, batches: batches.rows });
});

phyloAdmin.post("/admin/phylo/access", async (req, res) => {
  const { userId, treeId } = req.body || {};
  const ok = await pool.query(`SELECT (SELECT 1 FROM "user" WHERE id = $1) AS u, (SELECT 1 FROM phylo.tree WHERE id = $2) AS t`,
                              [String(userId || ""), Number(treeId) || 0]);
  if (!ok.rows[0].u || !ok.rows[0].t) return res.status(400).json({ error: "Compte ou arbre introuvable" });
  await setPhyloRoles(pool, userId, [{ treeId: Number(treeId), role: ROLES.includes(req.body?.role) ? req.body.role : "reader" }], req.user.email);
  res.status(201).json({ ok: true });
});

// V0.6.10 — haplogroup trees and the role of one account in each (validation of a sign-up request, member access)
phyloAdmin.get("/admin/phylo/users/:userId/roles", async (req, res) => {
  const r = await pool.query(`
    SELECT t.id AS "treeId", t.root_name AS root, t.slug, (SELECT count(*)::int FROM phylo.node n WHERE n.tree_id = t.id) AS nodes,
           coalesce((SELECT m.role FROM phylo.member_access m WHERE m.tree_id = t.id AND m.user_id = $1), 'none') AS role
      FROM phylo.tree t ORDER BY t.root_name`, [req.params.userId]);
  res.json({ trees: r.rows });
});

phyloAdmin.put("/admin/phylo/users/:userId/roles", async (req, res) => {
  if (!(await pool.query(`SELECT 1 FROM "user" WHERE id = $1`, [req.params.userId])).rowCount) return res.status(404).json({ error: "Compte introuvable" });
  const out = await setPhyloRoles(pool, req.params.userId, req.body?.roles, req.user.email);
  if (out?.error) return res.status(400).json(out);
  res.json({ ok: true });
});

phyloAdmin.delete("/admin/phylo/access/:userId/:treeId", async (req, res) => {
  await pool.query(`DELETE FROM phylo.member_access WHERE user_id = $1 AND tree_id = $2`, [req.params.userId, Number(req.params.treeId) || 0]);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------------------------------------------
// V0.6.9 — manual editing of a tree by the admin. Everything is written to phylo.change_log.
// Re-imports keep it: branches and SNPs added by hand stay (unless the source now has the same name: the source
// wins), and a source branch moved by hand stays under the parent the admin chose (manual_parent).
// ---------------------------------------------------------------------------------------------------------------
const NODE_PHRASE = "supprimer cette branche";
const ROLES = ["reader", "contributor"];

/** V0.6.10 — sets the role of an account in haplogroup trees: roles = [{ treeId, role: reader | contributor | none }] */
export async function setPhyloRoles(db, userId, roles, by) {
  if (!Array.isArray(roles)) return { error: "Liste des arbres invalide" };
  for (const x of roles) {
    const treeId = Number(x?.treeId) || 0, role = x?.role;
    if (role !== "none" && !ROLES.includes(role)) return { error: "Rôle invalide" };
    if (!(await db.query(`SELECT 1 FROM phylo.tree WHERE id = $1`, [treeId])).rowCount) return { error: "Arbre introuvable" };
    if (role === "none") await db.query(`DELETE FROM phylo.member_access WHERE user_id = $1 AND tree_id = $2`, [userId, treeId]);
    else await db.query(`INSERT INTO phylo.member_access (user_id, tree_id, granted_by, role) VALUES ($1, $2, $3, $4)
                          ON CONFLICT (user_id, tree_id) DO UPDATE SET role = EXCLUDED.role, granted_by = EXCLUDED.granted_by, granted_at = now()`,
                         [userId, treeId, by, role]);
  }
  return null;
}
const phrase = v => String(v || "").trim().toLowerCase().replace(/\s+/g, " ");
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N}*._\-]{0,59}$/u;
const SNP_RE = /^[\p{L}\p{N}][\p{L}\p{N}._\-]{0,39}$/u;
const AGES = ["formed", "formedLow", "formedHigh", "tmrca", "tmrcaLow", "tmrcaHigh"];
const AGE_COL = { formed: "formed", formedLow: "formed_low", formedHigh: "formed_high", tmrca: "tmrca", tmrcaLow: "tmrca_low", tmrcaHigh: "tmrca_high" };


/** "Y13969/FGC30642, Y14000" → [{ name: "Y13969", aliases: ["FGC30642"] }, { name: "Y14000", aliases: [] }] */
function parseSnps(text, max = 50) {
  const out = [], seen = new Set();
  for (const tok of String(text || "").split(/[\s,;]+/).filter(Boolean)) {
    const [name, ...aliases] = tok.split("/").map(x => x.trim()).filter(Boolean);
    if (!name || ![name, ...aliases].every(x => SNP_RE.test(x))) throw new Bad(400, `SNP invalide : ${tok}`);
    if (seen.has(name.toUpperCase())) continue;
    seen.add(name.toUpperCase());
    out.push({ name, aliases });
  }
  if (out.length > max) throw new Bad(400, `${max} SNP au plus à la fois`);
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





// V0.8.106: a SNP is the same whatever the case, spaces and hyphens (FGC-30642 = fgc30642); its name or any alias
export const snpKey = v => String(v ?? "").toUpperCase().replace(/[\s-]/g, "");
const KEY_SQL = x => `regexp_replace(upper(${x}), '[[:space:]-]', '', 'g')`;
const keysOf = s => [s.name, ...(s.aliases || [])].map(snpKey);
/** SNPs of the tree (phylo.snp) whose name or one alias has one of these keys */
export async function snpHits(db, treeId, keys) {
  if (!keys.length) return [];
  return (await db.query(`SELECT s.id, s.name, s.aliases, s.manual, s.node_id, n.name AS node FROM phylo.snp s JOIN phylo.node n ON n.id = s.node_id
     WHERE s.tree_id = $1 AND (${KEY_SQL("s.name")} = ANY($2::text[]) OR EXISTS (SELECT 1 FROM unnest(s.aliases) a WHERE ${KEY_SQL("a")} = ANY($2::text[])))`,
    [treeId, keys])).rows;
}
const hitOf = (hits, s) => { const ks = keysOf(s); return hits.find(h => keysOf(h).some(k => ks.includes(k))) || null; };

/** SNP names already used in the tree (a SNP belongs to one branch only; name or alias, V0.8.106) */
async function snpClash(db, treeId, snps) {
  if (!snps.length) return;
  const r = await snpHits(db, treeId, snps.flatMap(keysOf));
  if (r.length) throw new Bad(409, `SNP déjà présent dans l’arbre : ${r.map(x => `${x.name} (${x.node})`).join(", ")}`);
}

async function nameClash(db, treeId, name, exceptId = 0) {
  const r = await db.query(`SELECT 1 FROM phylo.node WHERE tree_id = $1 AND upper(name) = upper($2) AND id <> $3`, [treeId, name, exceptId]);
  if (r.rowCount) throw new Bad(409, `Une branche « ${name} » existe déjà dans cet arbre`);
}

export const insertSnps = (db, treeId, nodeId, snps) => Promise.all(snps.map(s =>
  db.query(`INSERT INTO phylo.snp (tree_id, node_id, name, aliases, manual) VALUES ($1, $2, $3, $4, true)`, [treeId, nodeId, s.name, s.aliases])));

// V0.7.9 — paragroups (YFull convention): a branch with sub-branches has its « X* » (samples of X in none of its
// sub-branches): no SNP, formation = TMRCA = the TMRCA of X (value, min, max). syncParagroup runs after every change
// of structure: it creates the missing X* (manual), keeps the ages of a manual X* in step with X, and removes a MANUAL
// X* once X has no sub-branch any more (persons attached go back to X). A YFull paragroup is never touched.
const STAR_AGES = ["tmrca", "tmrca_low", "tmrca_high"];
async function syncParagroup(db, id, email) {
  const n = (await db.query(`SELECT * FROM phylo.node WHERE id = $1`, [id])).rows[0];
  if (!n || n.is_paragroup) return {};
  const kids = (await db.query(`SELECT id, name, is_paragroup, manual FROM phylo.node WHERE parent_id = $1 ORDER BY id`, [n.id])).rows;
  const real = kids.filter(k => !k.is_paragroup), stars = kids.filter(k => k.is_paragroup);
  const ages = STAR_AGES.map(c => n[c] ?? null);
  if (real.length && !stars.length) {
    const name = n.name.replace(/\*+$/, "") + "*";
    if ((await db.query(`SELECT 1 FROM phylo.node WHERE tree_id = $1 AND upper(name) = upper($2)`, [n.tree_id, name])).rowCount) return {};
    await db.query(`INSERT INTO phylo.node (tree_id, name, parent_id, is_paragroup, manual, in_source, updated_by, formed, formed_low, formed_high, tmrca, tmrca_low, tmrca_high)
                    VALUES ($1, $2, $3, true, true, true, $4, $5, $6, $7, $5, $6, $7)`, [n.tree_id, name, n.id, email, ...ages]);
    return { added: [name] };
  }
  if (!real.length) {
    const removed = [];
    for (const st of stars.filter(k => k.manual)) {
      if ((await db.query(`SELECT 1 FROM phylo.snp WHERE node_id = $1`, [st.id])).rowCount) continue;
      await db.query(`UPDATE phylo.sample SET node_id = $2 WHERE node_id = $1`, [st.id, n.id]);
      await moveCountries(db, st.id, n.id);
      await db.query(`DELETE FROM phylo.node WHERE id = $1`, [st.id]);
      removed.push(st.name);
    }
    return removed.length ? { removed } : {};
  }
  // a manual X* follows the TMRCA of X
  await db.query(`UPDATE phylo.node SET formed = $2, formed_low = $3, formed_high = $4, tmrca = $2, tmrca_low = $3, tmrca_high = $4
                  WHERE parent_id = $1 AND is_paragroup AND manual
                    AND (formed, formed_low, formed_high, tmrca, tmrca_low, tmrca_high) IS DISTINCT FROM ($2, $3, $4, $2, $3, $4)`, [n.id, ...ages]);
  return {};
}
/** syncs several branches; returns { added: [...], removed: [...] } (empty arrays left out) */
export async function syncParagroups(db, nodeIds, email) {
  const out = { added: [], removed: [] };
  for (const id of [...new Set(nodeIds.filter(Boolean))]) {
    const r = await syncParagroup(db, id, email);
    out.added.push(...(r.added || [])); out.removed.push(...(r.removed || []));
  }
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v.length));
}
/** removes the manual paragroups under a branch that disappears (persons attached go to `toId`) */
export async function dropManualStars(db, id, toId) {
  const st = (await db.query(`SELECT id, name FROM phylo.node WHERE parent_id = $1 AND is_paragroup AND manual
                               AND NOT EXISTS (SELECT 1 FROM phylo.snp s WHERE s.node_id = phylo.node.id)`, [id])).rows;
  for (const k of st) {
    await db.query(`UPDATE phylo.sample SET node_id = $2 WHERE node_id = $1`, [k.id, toId]);
    await moveCountries(db, k.id, toId);
    await db.query(`DELETE FROM phylo.node WHERE id = $1`, [k.id]);
  }
  return st.map(k => k.name);
}

/** POST /api/admin/phylo/nodes/:id/children — new branch (manual) under :id */
phylo.post("/phylo/nodes/:id/children", tx(async (db, req, res) => {
  const parent = await getNode(db, req.params.id), b = req.body || {};
  await mayEdit(db, req.user, parent.tree_id);
  const name = cleanName(b.name), snps = parseSnps(b.snps), ages = parseAges(b);
  const notes = String(b.notes ?? "").trim().slice(0, 5000) || null;
  await nameClash(db, parent.tree_id, name);
  await snpClash(db, parent.tree_id, snps);
  const n = (await db.query(`
    INSERT INTO phylo.node (tree_id, name, parent_id, formed, formed_low, formed_high, tmrca, tmrca_low, tmrca_high, notes, manual, in_source, updated_by)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true, true, $11) RETURNING id`,
    [parent.tree_id, name, parent.id, ...AGES.map(k => ages[k] ?? null), notes, req.user.email])).rows[0];
  await insertSnps(db, parent.tree_id, n.id, snps);
  const paragroups = await syncParagroups(db, [parent.id], req.user.email);
  await log(db, parent.tree_id, n.id, "node-add", { name, parent: parent.name, snps: snps.map(s => s.name), ages, notes, paragroups }, req.user.email);
  res.status(201);
  return { ok: true, id: n.id };
}));

/** PATCH /api/admin/phylo/nodes/:id — name and ages (manual branches only), parent (any branch, no loop) */
phylo.patch("/phylo/nodes/:id", tx(async (db, req) => {
  const n = await getNode(db, req.params.id), b = req.body || {};
  await mayEdit(db, req.user, n.tree_id);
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
      if (!n.manual) { set.manual_parent = true; if (!n.manual_parent) before.manualParent = false; }   // V0.8.98: for an undo
    }
  }
  const cols = Object.keys(set);
  if (!cols.length) return { ok: true, unchanged: true };
  await db.query(`UPDATE phylo.node SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(", ")}, updated_at = now(), updated_by = $${cols.length + 2} WHERE id = $1`,
                 [n.id, ...cols.map(c => set[c]), req.user.email]);
  const paragroups = n.is_paragroup ? {} : await syncParagroups(db, [n.id, n.parent_id, set.parent_id], req.user.email);
  await log(db, n.tree_id, n.id, "parent_id" in set || "manual_parent" in set ? "node-move" : "node-edit", { name: n.name, before, after, paragroups }, req.user.email);
  return { ok: true };
}));

/** POST /api/admin/phylo/nodes/:id/snps — add SNPs by hand ("A/alias, B").
 *  V0.8.106: each SNP is looked for in the whole tree first (name or alias). Already on this branch: left out (said
 *  in the answer). On another branch: added only with a choice per SNP, choices { <key>: "move" | "recurrent" }
 *  (key = snpKey of the typed name): moved here (as « Comparer avec une liste ») or recorded as recurrent on this
 *  branch too (phylo.snp_recurrent). Without a choice: 409, nothing written. */
phylo.post("/phylo/nodes/:id/snps", tx(async (db, req, res) => {
  const n = await getNode(db, req.params.id);
  await mayEdit(db, req.user, n.tree_id);
  const snps = parseSnps(req.body?.snps);
  if (!snps.length) throw new Bad(400, "Aucun SNP indiqué");
  const hits = await snpHits(db, n.tree_id, snps.flatMap(keysOf));
  const recHere = (await db.query(`SELECT name, aliases FROM phylo.snp_recurrent WHERE node_id = $1`, [n.id])).rows;
  const choices = req.body?.choices && typeof req.body.choices === "object" ? req.body.choices : {};
  const here = [], away = [], fresh = [];
  for (const s of snps) {
    const h = hitOf(hits, s);
    if ((h && h.node_id === n.id) || hitOf(recHere, s)) here.push(h?.name || s.name);
    else if (h) away.push({ s, h, choice: choices[snpKey(s.name)] });
    else fresh.push(s);
  }
  const undecided = away.filter(a => a.choice !== "move" && a.choice !== "recurrent");
  if (undecided.length) throw new Bad(409, `SNP déjà sur une autre branche (choisir : déplacer ici ou récurrent) : ${undecided.map(a => `${a.h.name} (${a.h.node})`).join(", ")}`);
  if (!away.length && !fresh.length) throw new Bad(409, `Déjà sur ${n.name} : ${here.join(", ")}`);
  if (away.length) {
    if (n.is_paragroup) throw new Bad(400, "Un paragroupe n’a pas de SNP propre");
    const comment = req.body?.comment ? cleanComment(req.body.comment) : "Ajout de SNP déjà présents sur une autre branche (choix confirmé)";
    const out = await applySnpSync(db, n, { add: fresh, moveIds: [...new Set(away.filter(a => a.choice === "move").map(a => a.h.id))], removeIds: [],
                                            recurrent: away.filter(a => a.choice === "recurrent").map(a => a.h), comment }, req.user.email);
    res.status(201);
    return { ...out, here };
  }
  await insertSnps(db, n.tree_id, n.id, fresh);
  await log(db, n.tree_id, n.id, "snp-add", { name: n.name, snps: fresh.map(s => s.aliases.length ? [s.name, ...s.aliases].join("/") : s.name) }, req.user.email);
  res.status(201);
  return { ok: true, added: fresh.length, here };
}));

/** DELETE /api/phylo/recurrent/:id — V0.8.106: the SNP is no longer marked recurrent on this branch */
phylo.delete("/phylo/recurrent/:id", tx(async (db, req) => {
  const s = (await db.query(`SELECT r.*, n.name AS node FROM phylo.snp_recurrent r JOIN phylo.node n ON n.id = r.node_id WHERE r.id = $1`, [Number(req.params.id) || 0])).rows[0];
  if (!s) throw new Bad(404, "SNP récurrent introuvable");
  await mayEdit(db, req.user, s.tree_id);
  await db.query(`DELETE FROM phylo.snp_recurrent WHERE id = $1`, [s.id]);
  await log(db, s.tree_id, s.node_id, "snp-recurrent-remove", { name: s.node, snp: s.name, aliases: s.aliases }, req.user.email);
  return { ok: true };
}));

/** DELETE /api/admin/phylo/snps/:id — only a SNP added by hand */
phylo.delete("/phylo/snps/:id", tx(async (db, req) => {
  const s = (await db.query(`SELECT s.*, n.name AS node FROM phylo.snp s JOIN phylo.node n ON n.id = s.node_id WHERE s.id = $1`, [Number(req.params.id) || 0])).rows[0];
  if (!s) throw new Bad(404, "SNP introuvable");
  await mayEdit(db, req.user, s.tree_id);
  if (!s.manual) throw new Bad(400, "Seuls les SNP ajoutés à la main se retirent (ceux de la source reviennent à chaque import)");
  await db.query(`DELETE FROM phylo.snp WHERE id = $1`, [s.id]);
  await log(db, s.tree_id, s.node_id, "snp-remove", { name: s.node, snp: s.name, aliases: s.aliases }, req.user.email);
  return { ok: true };
}));

// ---------------------------------------------------------------------------------------------------------------
// V0.8.99 — make a branch agree with a list of SNPs (« Comparer avec une liste »). The screen compares the list with
// the branch and the whole tree; the editor ticks what to change; this route applies it in one operation:
//   add    : SNPs found nowhere in the tree, added by hand to the branch;
//   moveIds: SNPs of OTHER branches moved to this one (a source SNP is recorded in phylo.snp_move, as a split does,
//            so imports keep the move; the branch it leaves must keep at least one SNP);
//   removeIds: SNPs of this branch added by hand (source SNPs come back with each import: never removed here).
// A comment is required (where the list comes from). Logged as « snp-sync » on the branch (+ one row per branch a
// SNP leaves); undone from the journal.
// ---------------------------------------------------------------------------------------------------------------
phylo.post("/phylo/nodes/:id/snp-sync", tx(async (db, req) => {
  const n = await getNode(db, req.params.id), b = req.body || {};
  await mayEdit(db, req.user, n.tree_id);
  if (n.is_paragroup) throw new Bad(400, "Un paragroupe n’a pas de SNP propre");
  const comment = cleanComment(b.comment);
  const add = parseSnps(b.add, 500), moveIds = ids(b.moveIds), removeIds = ids(b.removeIds);
  return applySnpSync(db, n, { add, moveIds, removeIds, comment }, req.user.email);
}));

/** V0.8.107 — gives SNPs to the branch n (shared by « snp-sync », the add of SNPs, a split and an insertion):
 *  moveIds = SNPs of OTHER branches moved to n (a source SNP is recorded in phylo.snp_move so imports keep it; the
 *  branch it leaves must keep at least one SNP); add = new SNPs (by hand); recurrent = rows of phylo.snp of other
 *  branches also recorded on n. Returns what to log and to give back on undo. */
async function takeSnps(db, n, { add = [], moveIds = [], recurrent = [] }, email) {
  const mv = (await db.query(`SELECT s.*, x.name AS node FROM phylo.snp s JOIN phylo.node x ON x.id = s.node_id
                               WHERE s.id = ANY($1::int[]) AND s.tree_id = $2 FOR UPDATE OF s`, [moveIds, n.tree_id])).rows;
  if (mv.length !== moveIds.length) throw new Bad(409, "SNP à déplacer introuvable dans cet arbre");
  if (mv.some(s => s.node_id === n.id)) throw new Bad(400, `Ce SNP est déjà sur ${n.name}`);
  const fromIds = [...new Set(mv.map(s => s.node_id))];
  for (const f of fromIds) {
    const left = (await db.query(`SELECT count(*)::int AS k FROM phylo.snp WHERE node_id = $1 AND NOT (id = ANY($2::int[]))`, [f, moveIds])).rows[0].k;
    if (!left) throw new Bad(409, `La branche ${mv.find(s => s.node_id === f).node} doit garder au moins un SNP`);
  }
  const moved = [];
  for (const s of mv) {
    const prev = (await db.query(`SELECT from_node, node_id FROM phylo.snp_move WHERE tree_id = $1 AND snp_name = $2`, [n.tree_id, s.name])).rows[0] || null;
    await db.query(`UPDATE phylo.snp SET node_id = $2 WHERE id = $1`, [s.id, n.id]);
    if (!s.manual) {
      const from = prev?.from_node ?? s.node;
      if (from === n.name) await db.query(`DELETE FROM phylo.snp_move WHERE tree_id = $1 AND snp_name = $2`, [n.tree_id, s.name]);   // back on its source branch
      else await db.query(`INSERT INTO phylo.snp_move (tree_id, snp_name, from_node, node_id, created_by) VALUES ($1, $2, $3, $4, $5)
                           ON CONFLICT (tree_id, snp_name) DO UPDATE SET node_id = EXCLUDED.node_id`, [n.tree_id, s.name, from, n.id, email]);
    }
    moved.push({ snp: s.name, aliases: s.aliases, manual: s.manual, fromId: s.node_id, from: s.node, prevMove: prev });
  }
  await snpClash(db, n.tree_id, add);
  await insertSnps(db, n.tree_id, n.id, add);
  const rec = [];
  for (const h of recurrent) {
    if (h.node_id === n.id) throw new Bad(400, `Le SNP ${h.name} est déjà sur ${n.name}`);
    const r = await db.query(`INSERT INTO phylo.snp_recurrent (tree_id, node_id, name, aliases, created_by) VALUES ($1, $2, $3, $4, $5)
                              ON CONFLICT (node_id, name) DO NOTHING`, [n.tree_id, n.id, h.name, h.aliases || [], email]);
    if (r.rowCount) rec.push({ snp: h.name, aliases: h.aliases || [], on: h.node });
  }
  return { moved, rec, fromIds };
}

/** V0.8.107 — undoes what takeSnps gave to the branch n before it goes (split / insertion undone): new SNPs removed,
 *  SNPs taken from other branches back there (with their former phylo.snp_move); recurrent rows go with n. */
async function giveBackSnps(db, n, c, email) {
  const fresh = (c.newSnps || []).map(x => String(x).split("/")[0]);
  if (fresh.length) await db.query(`DELETE FROM phylo.snp WHERE node_id = $1 AND manual AND name = ANY($2::text[])`, [n.id, fresh]);
  for (const m of c.fromOther || []) {
    const f = (await db.query(`SELECT id FROM phylo.node WHERE id = $1 AND tree_id = $2`, [m.fromId, n.tree_id])).rows[0];
    if (!f) throw new Bad(409, `La branche ${m.from} n’existe plus : le SNP ${m.snp} ne peut pas y revenir`);
    const u = await db.query(`UPDATE phylo.snp SET node_id = $3 WHERE tree_id = $1 AND name = $2 AND node_id = $4`, [n.tree_id, m.snp, m.fromId, n.id]);
    if (!u.rowCount) continue;   // no longer here: nothing to give back
    if (m.prevMove) await db.query(`INSERT INTO phylo.snp_move (tree_id, snp_name, from_node, node_id, created_by) VALUES ($1, $2, $3, $4, $5)
                                    ON CONFLICT (tree_id, snp_name) DO UPDATE SET from_node = EXCLUDED.from_node, node_id = EXCLUDED.node_id`,
                                   [n.tree_id, m.snp, m.prevMove.from_node, m.prevMove.node_id, email]);
    else await db.query(`DELETE FROM phylo.snp_move WHERE tree_id = $1 AND snp_name = $2`, [n.tree_id, m.snp]);
  }
}

/** V0.8.107 — SNPs typed for a new branch (split, insertion): body.newSnps "A/alias, B", body.choices { key: move |
 *  recurrent } for those found on another branch; those already on the branch ownId count as ticked (own) */
async function typedSnps(db, treeId, ownId, b) {
  const list = parseSnps(b?.newSnps);
  const choices = b?.choices && typeof b.choices === "object" ? b.choices : {};
  const hits = await snpHits(db, treeId, list.flatMap(keysOf));
  const own = [], add = [], move = [], recurrent = [], undecided = [];
  for (const s of list) {
    const h = hitOf(hits, s);
    if (!h) add.push(s);
    else if (h.node_id === ownId) own.push(h.id);
    else if (choices[snpKey(s.name)] === "move") move.push(h);
    else if (choices[snpKey(s.name)] === "recurrent") recurrent.push(h);
    else undecided.push(h);
  }
  if (undecided.length) throw new Bad(409, `SNP déjà sur une autre branche (choisir : déplacer ici ou récurrent) : ${undecided.map(h => `${h.name} (${h.node})`).join(", ")}`);
  return { own, add, move, recurrent };
}

/** V0.8.107 — the SNP naming a new branch: nameSnp (a name: one ticked, typed new, or moved here), or nameSnpId */
function newBranchSnpName(b, moved, typed) {
  const pool = [...moved.map(s => s.name), ...typed.add.map(s => s.name), ...typed.move.map(h => h.name)];
  if (b.nameSnp) {
    const hit = pool.find(x => snpKey(x) === snpKey(b.nameSnp));
    if (hit) return hit;
  } else {
    const hit = moved.find(s => s.id === Number(b.nameSnpId));
    if (hit) return hit.name;
  }
  throw new Bad(400, "Le nom doit venir de l’un des SNP de la nouvelle branche");
}
const takenLog = (typed, taken) => ({
  ...(typed.add.length ? { newSnps: typed.add.map(s => (s.aliases.length ? [s.name, ...s.aliases].join("/") : s.name)) } : {}),
  ...(taken.moved.length ? { fromOther: taken.moved } : {}),
  ...(taken.rec.length ? { recurrent: taken.rec } : {}),
});

/** V0.8.106: the body of « snp-sync », shared with the add of SNPs found on another branch; recurrent = SNPs of
 *  other branches (rows of phylo.snp) also recorded on this one */
async function applySnpSync(db, n, { add, moveIds, removeIds, recurrent = [], comment }, email) {
  if (!add.length && !moveIds.length && !removeIds.length && !recurrent.length) throw new Bad(400, "Aucun changement choisi");
  if (moveIds.length > 500 || removeIds.length > 500) throw new Bad(400, "500 SNP au plus à la fois");

  const rem = (await db.query(`SELECT * FROM phylo.snp WHERE id = ANY($1::int[]) AND node_id = $2 FOR UPDATE`, [removeIds, n.id])).rows;
  if (rem.length !== removeIds.length) throw new Bad(409, `SNP à retirer introuvable sur ${n.name}`);
  const src = rem.filter(s => !s.manual);
  if (src.length) throw new Bad(400, `SNP de la source, non retirable (il revient à chaque import) : ${src.map(s => s.name).join(", ")}`);

  // removed, then moved, then added (an added name must be free once the others are done)
  if (rem.length) await db.query(`DELETE FROM phylo.snp WHERE id = ANY($1::int[])`, [rem.map(s => s.id)]);
  const { moved, rec, fromIds } = await takeSnps(db, n, { add, moveIds, recurrent }, email);
  await db.query(`UPDATE phylo.node SET updated_at = now(), updated_by = $2 WHERE id = ANY($1::int[])`, [[n.id, ...fromIds], email]);
  const changes = { name: n.name, added: add.map(s => s.aliases.length ? [s.name, ...s.aliases].join("/") : s.name),
                    moved, removed: rem.map(s => ({ snp: s.name, aliases: s.aliases })), ...(rec.length ? { recurrent: rec } : {}), comment };
  await log(db, n.tree_id, n.id, "snp-sync", { ...changes, role: "target" }, email);
  for (const f of fromIds) await log(db, n.tree_id, f, "snp-sync", { ...changes, role: "from" }, email);
  return { ok: true, added: add.length, moved: moved.length, removed: rem.length, recurrent: rec.length };
}

// ---------------------------------------------------------------------------------------------------------------
// V0.6.19 — split a branch: a new sub-branch N directly under P takes some of P's SNPs (at least one; P keeps at
// least one) and, optionally, some of P's direct sub-branches. N is named after one of its SNPs with P's prefix
// (J-…). A comment is required; it is logged, dated and signed on N and on P. Source SNPs moved this way are
// recorded in phylo.snp_move so that imports re-apply the split (see importer.js). « Annuler ce découpage » merges
// N back into its parent.
// ---------------------------------------------------------------------------------------------------------------
const prefixOf = name => /^[^-]*-/.exec(name)?.[0] ?? "";
const cleanComment = v => {
  const c = String(v ?? "").trim();
  if (c.length < 3) throw new Bad(400, "Commentaire obligatoire (pourquoi ce changement, quelle source)");
  if (c.length > 2000) throw new Bad(400, "Commentaire trop long (2 000 caractères maximum)");
  return c;
};
const ids = v => [...new Set((Array.isArray(v) ? v : []).map(Number).filter(Number.isInteger))];

// V0.7.8 — ages of a split or an insertion. The screen proposes the new branch's ages (SNPs assumed regular in time
// on the cut interval); the values sent are checked and stored. With followManual, branches ADDED BY HAND whose ages
// logically follow the new branch get them (source branches keep YFull's ages, imports would bring them back);
// their previous values are logged (agesBefore) and given back by an undo.
const FORMED = ["formed", "formedLow", "formedHigh"], TMRCA = ["tmrca", "tmrcaLow", "tmrcaHigh"];
function newAges(body) {
  const a = parseAges(body && typeof body === "object" ? body : {});
  if (a.formed != null && a.tmrca != null && a.formed < a.tmrca) throw new Bad(400, "La formation doit être plus ancienne (nombre plus grand) que le TMRCA");
  return a;
}
const ageVals = (a, keys) => keys.map(k => a[k] ?? null);
/** sets the columns `keys` of each node to `vals`; returns { name: previous values } */
async function followAges(db, nodes, keys, vals, email) {
  const before = {};
  for (const k of nodes) {
    before[k.name] = Object.fromEntries(keys.map(x => [x, k[AGE_COL[x]] ?? null]));
    await db.query(`UPDATE phylo.node SET ${keys.map((x, i) => `${AGE_COL[x]} = $${i + 2}`).join(", ")}, updated_at = now(), updated_by = $${keys.length + 2} WHERE id = $1`,
                   [k.id, ...vals, email]);
  }
  return before;
}
/** gives back the ages logged by followAges (manual branches still in the tree) */
async function restoreAges(db, treeId, agesBefore, email) {
  for (const [name, vals] of Object.entries(agesBefore || {})) {
    const keys = Object.keys(vals).filter(k => AGE_COL[k]);
    if (!keys.length) continue;
    await db.query(`UPDATE phylo.node SET ${keys.map((x, i) => `${AGE_COL[x]} = $${i + 3}`).join(", ")}, updated_at = now(), updated_by = $${keys.length + 3}
                    WHERE tree_id = $1 AND name = $2 AND manual`, [treeId, name, ...keys.map(k => vals[k]), email]);
  }
}

/** POST /api/phylo/nodes/:id/split { snpIds, childIds, nameSnpId, comment } */
phylo.post("/phylo/nodes/:id/split", tx(async (db, req, res) => {
  const p = await getNode(db, req.params.id), b = req.body || {};
  await mayEdit(db, req.user, p.tree_id);
  const comment = cleanComment(b.comment);
  const all = (await db.query(`SELECT id, name, manual FROM phylo.snp WHERE node_id = $1 ORDER BY id`, [p.id])).rows;
  // V0.8.107: SNPs typed for the new sub-branch (new ones, or taken from another branch); those of P count as ticked
  const typed = await typedSnps(db, p.tree_id, p.id, b);
  const snpIds = [...new Set([...ids(b.snpIds), ...typed.own])], moved = all.filter(s => snpIds.includes(s.id));
  if (moved.length !== snpIds.length) throw new Bad(400, "SNP introuvable sur cette branche");
  if (!moved.length && !typed.add.length && !typed.move.length) throw new Bad(400, "Choisissez ou tapez au moins un SNP pour la nouvelle sous-branche");
  if (all.length && moved.length === all.length) throw new Bad(400, "La branche doit garder au moins un SNP");
  const name = cleanName(prefixOf(p.name) + newBranchSnpName(b, moved, typed));
  await nameClash(db, p.tree_id, name);
  const kids = (await db.query(`SELECT * FROM phylo.node WHERE parent_id = $1 ORDER BY id`, [p.id])).rows;
  const childIds = ids(b.childIds), movedKids = kids.filter(k => childIds.includes(k.id) && !(k.is_paragroup && k.manual));
  if (movedKids.length !== childIds.length) throw new Bad(400, "Sous-branche introuvable sous cette branche");
  const ages = newAges(b.ages);

  const n = (await db.query(`INSERT INTO phylo.node (tree_id, name, parent_id, manual, split, in_source, updated_by, ${AGES.map(k => AGE_COL[k]).join(", ")})
                             VALUES ($1, $2, $3, true, true, true, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
                            [p.tree_id, name, p.id, req.user.email, ...ageVals(ages, AGES)])).rows[0];
  await db.query(`UPDATE phylo.snp SET node_id = $2 WHERE id = ANY($1::int[])`, [moved.map(s => s.id), n.id]);
  const taken = await takeSnps(db, { id: n.id, tree_id: p.tree_id, name }, { add: typed.add, moveIds: typed.move.map(h => h.id), recurrent: typed.recurrent }, req.user.email);
  // source SNPs: remember where the source puts them (a SNP moved twice keeps its first source branch)
  for (const s of moved.filter(x => !x.manual))
    await db.query(`INSERT INTO phylo.snp_move (tree_id, snp_name, from_node, node_id, created_by) VALUES ($1, $2, $3, $4, $5)
                    ON CONFLICT (tree_id, snp_name) DO UPDATE SET node_id = EXCLUDED.node_id`, [p.tree_id, s.name, p.name, n.id, req.user.email]);
  if (movedKids.length)
    await db.query(`UPDATE phylo.node SET parent_id = $2, manual_parent = NOT manual, updated_at = now(), updated_by = $3 WHERE id = ANY($1::int[])`,
                   [movedKids.map(k => k.id), n.id, req.user.email]);
  await db.query(`UPDATE phylo.node SET updated_at = now(), updated_by = $2 WHERE id = $1`, [p.id, req.user.email]);
  // the parent's TMRCA and the formation of its other sub-branches become the new branch's formation
  let agesBefore = {};
  if (b.followManual && ages.formed != null) {
    const v = ageVals(ages, FORMED);
    if (p.manual) agesBefore = await followAges(db, [p], TMRCA, v, req.user.email);
    Object.assign(agesBefore, await followAges(db, kids.filter(k => k.manual && !k.is_paragroup && !childIds.includes(k.id)), FORMED, v, req.user.email));
  }
  const paragroups = await syncParagroups(db, [n.id, p.id], req.user.email);
  const changes = { name, parent: p.name, snps: moved.map(s => s.name), ...takenLog(typed, taken), children: movedKids.map(k => k.name),
                    childrenManualParent: Object.fromEntries(movedKids.map(k => [k.name, k.manual_parent])), ages, agesBefore, paragroups, comment };
  await log(db, p.tree_id, n.id, "node-split", { ...changes, role: "new" }, req.user.email);
  await log(db, p.tree_id, p.id, "node-split", { ...changes, role: "parent" }, req.user.email);
  for (const f of taken.fromIds) await log(db, p.tree_id, f, "node-split", { ...changes, role: "from" }, req.user.email);   // V0.8.107
  res.status(201);
  return { ok: true, id: n.id, name };
}));

/** POST /api/phylo/nodes/:id/unsplit { comment } — merges a branch made by a split back into its parent */
phylo.post("/phylo/nodes/:id/unsplit", tx(async (db, req) => {
  const n = await getNode(db, req.params.id);
  await mayEdit(db, req.user, n.tree_id);
  const comment = cleanComment(req.body?.comment);
  return unsplit(db, n, comment, req.user.email);
}));
/** merges the branch n (made by a split) back into its parent and marks the split undone. V0.8.98: also called by
 *  the undo of the journal (undoOf = the journal row undone) */
async function unsplit(db, n, comment, email, undoOf = null) {
  if (!n.split || !n.manual || n.parent_id == null) throw new Bad(400, "Cette branche ne vient pas d’un découpage");
  const p = await getNode(db, n.parent_id);
  // how the moved sub-branches stood before the split (a source branch not moved by hand goes back to manual_parent = false)
  const op = (await db.query(`SELECT id, action, changes, at, user_email FROM phylo.change_log WHERE node_id = $1 AND action = 'node-split' ORDER BY id DESC LIMIT 1`, [n.id])).rows[0];
  const before = op?.changes;
  const wasManual = before?.childrenManualParent || {};
  await giveBackSnps(db, n, before || {}, email);   // V0.8.107: typed SNPs removed / given back first
  const snps = (await db.query(`SELECT name FROM phylo.snp WHERE node_id = $1 ORDER BY id`, [n.id])).rows.map(s => s.name);
  const starsGone = await dropManualStars(db, n.id, p.id);
  const kids = (await db.query(`SELECT id, name, manual FROM phylo.node WHERE parent_id = $1 ORDER BY id`, [n.id])).rows;
  await db.query(`UPDATE phylo.snp SET node_id = $2 WHERE node_id = $1`, [n.id, p.id]);
  // the SNPs now back on their source branch need no record; the others (split twice) now follow p
  await db.query(`DELETE FROM phylo.snp_move WHERE node_id = $1 AND from_node = $2`, [n.id, p.name]);
  await db.query(`UPDATE phylo.snp_move SET node_id = $2 WHERE node_id = $1`, [n.id, p.id]);
  for (const k of kids)
    await db.query(`UPDATE phylo.node SET parent_id = $2, manual_parent = $3, updated_at = now(), updated_by = $4 WHERE id = $1`,
                   [k.id, p.id, !k.manual && (wasManual[k.name] ?? true), email]);
  await db.query(`UPDATE phylo.sample SET node_id = $2 WHERE node_id = $1`, [n.id, p.id]);
  const countries = await moveCountries(db, n.id, p.id);   // V0.7.10: the parent keeps the countries of the merged branch
  await db.query(`INSERT INTO lib.tribe_branch (tribe_id, node_id, created_by, created_at) SELECT tribe_id, $2, created_by, created_at FROM lib.tribe_branch WHERE node_id = $1 ON CONFLICT DO NOTHING`, [n.id, p.id]);   // V0.8.39 its tribes too
  await db.query(`DELETE FROM phylo.node WHERE id = $1`, [n.id]);
  await db.query(`UPDATE phylo.node SET updated_at = now(), updated_by = $2 WHERE id = $1`, [p.id, email]);
  await restoreAges(db, n.tree_id, before?.agesBefore, email);
  const ps = await syncParagroups(db, [p.id], email);
  const paragroups = { ...ps, removed: [...starsGone, ...(ps.removed || [])] };
  const changes = { name: n.name, parent: p.name, snps, children: kids.map(k => k.name), notes: n.notes, agesRestored: before?.agesBefore || {}, paragroups,
                    ...(countries.length ? { countries } : {}),
                    ages: Object.fromEntries(AGES.map(k => [k, n[AGE_COL[k]]])), comment, ...(undoOf ? { undoOf } : {}) };
  await log(db, n.tree_id, n.id, "node-unsplit", changes, email);
  await log(db, n.tree_id, p.id, "node-unsplit", changes, email);
  if (op) await markUndone(db, n.tree_id, op, email);
  return { ok: true, parentId: p.id };
}

// ---------------------------------------------------------------------------------------------------------------
// V0.7.7 — insert a parent branch: B1 (child of B0) gets a new parent B2, itself a child of B0. B2 takes some of
// B1's SNPs (at least one; B1 keeps at least one) and, optionally, some of B1's sisters (other sub-branches of B0)
// which then also hang under B2. B2 is named after one of its SNPs with B1's prefix. A comment is required; it is
// logged, dated and signed on B2, B1, B0 and each moved sister. As for a split, source SNPs moved to B2 are recorded
// in phylo.snp_move (from_node = B1) and moved source branches get manual_parent, so imports keep the change.
// « Annuler cette insertion » gives the SNPs back to B1 and puts the sub-branches of B2 back under B0.
// ---------------------------------------------------------------------------------------------------------------

/** POST /api/phylo/nodes/:id/insert-parent { snpIds, siblingIds, nameSnpId, comment } — :id is B1 */
phylo.post("/phylo/nodes/:id/insert-parent", tx(async (db, req, res) => {
  const c = await getNode(db, req.params.id), b = req.body || {};
  await mayEdit(db, req.user, c.tree_id);
  if (c.parent_id == null) throw new Bad(400, "La racine de l’arbre ne peut pas recevoir de branche parente");
  if (c.is_paragroup) throw new Bad(400, "Un paragroupe ne peut pas recevoir de branche parente");
  const comment = cleanComment(b.comment);
  const p = await getNode(db, c.parent_id);
  const all = (await db.query(`SELECT id, name, manual FROM phylo.snp WHERE node_id = $1 ORDER BY id`, [c.id])).rows;
  // V0.8.107: SNPs typed for the new parent branch (new ones, or taken from another branch); those of B1 count as ticked
  const typed = await typedSnps(db, c.tree_id, c.id, b);
  const snpIds = [...new Set([...ids(b.snpIds), ...typed.own])], moved = all.filter(s => snpIds.includes(s.id));
  if (moved.length !== snpIds.length) throw new Bad(400, "SNP introuvable sur cette branche");
  if (!moved.length && !typed.add.length && !typed.move.length) throw new Bad(400, "Choisissez ou tapez au moins un SNP pour la nouvelle branche parente");
  if (all.length && moved.length === all.length) throw new Bad(400, "La branche doit garder au moins un SNP");
  const name = cleanName(prefixOf(c.name) + newBranchSnpName(b, moved, typed));
  // V0.8.98: B1 may take a new name, from one of the SNPs it keeps; its former name stays as an alias (search, STR
  // files) and, for a branch of the source, as its source name (imports and YFull updates still find it)
  let rename = null;
  if (b.renameSnpId != null && b.renameSnpId !== "") {
    const rs = all.find(s => s.id === Number(b.renameSnpId) && !snpIds.includes(s.id));
    if (!rs) throw new Bad(400, "Le nouveau nom de la branche d’origine doit venir de l’un des SNP qu’elle garde");
    const to = cleanName(prefixOf(c.name) + rs.name);
    if (to !== c.name) { await nameClash(db, c.tree_id, to, c.id); rename = { from: c.name, to, sourceBefore: c.source_name ?? null }; }
  }
  // the new branch may take B1's name (the SNP naming B1 goes up): then B1 must be renamed
  const takesName = name.toUpperCase() === c.name.toUpperCase();
  if (takesName && !rename) throw new Bad(409, `« ${name} » est le nom de la branche d’origine : donnez-lui un nouveau nom (l’un des SNP qu’elle garde)`);
  await nameClash(db, c.tree_id, name, takesName ? c.id : 0);
  const cName = rename ? rename.to : c.name;
  if (rename) {   // before the new branch is created (it may take the former name)
    await db.query(`UPDATE phylo.node SET name = $2, source_name = CASE WHEN manual THEN source_name ELSE coalesce(source_name, $3) END,
                           updated_at = now(), updated_by = $4 WHERE id = $1`, [c.id, rename.to, rename.from, req.user.email]);
    await db.query(`UPDATE phylo.snp_move SET from_node = $3 WHERE tree_id = $1 AND from_node = $2`, [c.tree_id, rename.from, rename.to]);
    // the former name as an alias, unless the new branch now bears it
    const a = takesName ? { rowCount: 0 } : await db.query(`INSERT INTO phylo.haplo_alias (tree_id, alias, node_id, created_by) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
                                                           [c.tree_id, haploKey(rename.from), c.id, req.user.email]);
    rename.alias = a.rowCount > 0;
  }
  const sisters = (await db.query(`SELECT * FROM phylo.node
                                    WHERE parent_id = $1 AND id <> $2 AND NOT is_paragroup ORDER BY id`, [p.id, c.id])).rows;
  const siblingIds = ids(b.siblingIds), movedSis = sisters.filter(k => siblingIds.includes(k.id));
  if (movedSis.length !== siblingIds.length) throw new Bad(400, "Branche sœur introuvable sous la même branche parente (les paragroupes ne se déplacent pas)");
  const kids = [c, ...movedSis];
  const ages = newAges(b.ages);

  const n = (await db.query(`INSERT INTO phylo.node (tree_id, name, parent_id, manual, inserted, in_source, updated_by, ${AGES.map(k => AGE_COL[k]).join(", ")})
                             VALUES ($1, $2, $3, true, true, true, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
                            [c.tree_id, name, p.id, req.user.email, ...ageVals(ages, AGES)])).rows[0];
  await db.query(`UPDATE phylo.snp SET node_id = $2 WHERE id = ANY($1::int[])`, [moved.map(s => s.id), n.id]);
  for (const s of moved.filter(x => !x.manual))
    await db.query(`INSERT INTO phylo.snp_move (tree_id, snp_name, from_node, node_id, created_by) VALUES ($1, $2, $3, $4, $5)
                    ON CONFLICT (tree_id, snp_name) DO UPDATE SET node_id = EXCLUDED.node_id`, [c.tree_id, s.name, cName, n.id, req.user.email]);
  const taken = await takeSnps(db, { id: n.id, tree_id: c.tree_id, name }, { add: typed.add, moveIds: typed.move.map(h => h.id), recurrent: typed.recurrent }, req.user.email);
  await db.query(`UPDATE phylo.node SET parent_id = $2, manual_parent = NOT manual, updated_at = now(), updated_by = $3 WHERE id = ANY($1::int[])`,
                 [kids.map(k => k.id), n.id, req.user.email]);
  await db.query(`UPDATE phylo.node SET updated_at = now(), updated_by = $2 WHERE id = $1`, [p.id, req.user.email]);
  // the formation of the branches now under B2 becomes B2's TMRCA
  const agesBefore = b.followManual && ages.tmrca != null
    ? await followAges(db, kids.filter(k => k.manual), FORMED, ageVals(ages, TMRCA), req.user.email) : {};
  const paragroups = await syncParagroups(db, [n.id, p.id], req.user.email);
  const changes = { name, parent: p.name, child: cName, ...(rename ? { rename } : {}), snps: moved.map(s => s.name), ...takenLog(typed, taken), siblings: movedSis.map(k => k.name),
                    childrenManualParent: Object.fromEntries(kids.map(k => [k.name, k.manual_parent])), ages, agesBefore, paragroups, comment };
  await log(db, c.tree_id, n.id, "node-insert", { ...changes, role: "new" }, req.user.email);
  await log(db, c.tree_id, c.id, "node-insert", { ...changes, role: "child" }, req.user.email);
  await log(db, c.tree_id, p.id, "node-insert", { ...changes, role: "parent" }, req.user.email);
  for (const k of movedSis) await log(db, c.tree_id, k.id, "node-insert", { ...changes, role: "sibling" }, req.user.email);
  for (const f of taken.fromIds) await log(db, c.tree_id, f, "node-insert", { ...changes, role: "from" }, req.user.email);   // V0.8.107
  res.status(201);
  return { ok: true, id: n.id, name };
}));

/** POST /api/phylo/nodes/:id/uninsert { comment } — :id is B2: its SNPs go back to B1, its sub-branches back under B0 */
phylo.post("/phylo/nodes/:id/uninsert", tx(async (db, req) => {
  const n = await getNode(db, req.params.id);
  await mayEdit(db, req.user, n.tree_id);
  const comment = cleanComment(req.body?.comment);
  return uninsert(db, n, comment, req.user.email);
}));
/** removes the branch n (made by an insertion): B1 gets its SNPs back (and its former name, V0.8.98), the sub-branches
 *  go back under B0; the insertion is marked undone. Also called by the undo of the journal (undoOf) */
async function uninsert(db, n, comment, email, undoOf = null) {
  if (!n.inserted || !n.manual || n.parent_id == null) throw new Bad(400, "Cette branche ne vient pas d’une insertion de branche parente");
  const op = (await db.query(`SELECT id, action, changes, at, user_email FROM phylo.change_log WHERE node_id = $1 AND action = 'node-insert' ORDER BY id DESC LIMIT 1`, [n.id])).rows[0];
  const before = op?.changes;
  if (!before?.child) throw new Bad(409, "Historique de l’insertion introuvable : annulation impossible");
  const p = await getNode(db, n.parent_id);
  const c = (await db.query(`SELECT * FROM phylo.node WHERE tree_id = $1 AND parent_id = $2 AND upper(name) = upper($3) FOR UPDATE`, [n.tree_id, n.id, before.child])).rows[0];
  if (!c) throw new Bad(409, `La branche « ${before.child} » n’est plus sous « ${n.name} » : remettez-la d’abord sous cette branche, ou déplacez les sous-branches à la main`);
  const wasManual = before.childrenManualParent || {};
  await giveBackSnps(db, n, before, email);   // V0.8.107: typed SNPs removed / given back first
  const snps = (await db.query(`SELECT name FROM phylo.snp WHERE node_id = $1 ORDER BY id`, [n.id])).rows.map(s => s.name);
  const starsGone = await dropManualStars(db, n.id, p.id);
  const kids = (await db.query(`SELECT id, name, manual FROM phylo.node WHERE parent_id = $1 ORDER BY id`, [n.id])).rows;
  await db.query(`UPDATE phylo.snp SET node_id = $2 WHERE node_id = $1`, [n.id, c.id]);
  // SNPs back on their source branch need no record; the others now follow B1
  await db.query(`DELETE FROM phylo.snp_move WHERE node_id = $1 AND from_node = $2`, [n.id, c.name]);
  await db.query(`UPDATE phylo.snp_move SET node_id = $2 WHERE node_id = $1`, [n.id, c.id]);
  // V0.8.98: B1 renamed by the insertion gets its former name back (after B2 is gone: B2 may bear that name)
  const rn = before.rename, back = rn?.from && c.name === rn.to ? rn.from : null;
  for (const k of kids)   // (keys of wasManual: the names before the insertion)
    await db.query(`UPDATE phylo.node SET parent_id = $2, manual_parent = $3, updated_at = now(), updated_by = $4 WHERE id = $1`,
                   [k.id, p.id, !k.manual && (wasManual[k.id === c.id && back ? back : k.name] ?? true), email]);
  await db.query(`UPDATE phylo.sample SET node_id = $2 WHERE node_id = $1`, [n.id, p.id]);
  const countries = await moveCountries(db, n.id, p.id);   // V0.7.10: B0 keeps the countries of the removed B2
  await db.query(`INSERT INTO lib.tribe_branch (tribe_id, node_id, created_by, created_at) SELECT tribe_id, $2, created_by, created_at FROM lib.tribe_branch WHERE node_id = $1 ON CONFLICT DO NOTHING`, [n.id, p.id]);   // V0.8.39 its tribes too
  await db.query(`DELETE FROM phylo.node WHERE id = $1`, [n.id]);
  if (back) {
    await nameClash(db, n.tree_id, back, c.id);
    await db.query(`UPDATE phylo.node SET name = $2, source_name = $3, updated_at = now(), updated_by = $4 WHERE id = $1`, [c.id, back, rn.sourceBefore ?? null, email]);
    await db.query(`UPDATE phylo.snp_move SET from_node = $3 WHERE tree_id = $1 AND from_node = $2`, [n.tree_id, rn.to, back]);
    if (rn.alias) await db.query(`DELETE FROM phylo.haplo_alias WHERE tree_id = $1 AND alias = $2 AND node_id = $3`, [n.tree_id, haploKey(back), c.id]);
    c.renamedFrom = c.name; c.name = back;
  }
  await db.query(`UPDATE phylo.node SET updated_at = now(), updated_by = $2 WHERE id = $1`, [p.id, email]);
  await restoreAges(db, n.tree_id, before.agesBefore, email);
  const ps = await syncParagroups(db, [p.id], email);
  const paragroups = { ...ps, removed: [...starsGone, ...(ps.removed || [])] };
  const changes = { name: n.name, parent: p.name, child: c.name, ...(c.renamedFrom ? { renamedBack: { from: c.renamedFrom, to: c.name } } : {}), agesRestored: before.agesBefore || {}, paragroups, snps, children: kids.map(k => (k.id === c.id ? c.name : k.name)), notes: n.notes,
                    ...(countries.length ? { countries } : {}),
                    ages: Object.fromEntries(AGES.map(k => [k, n[AGE_COL[k]]])), comment, ...(undoOf ? { undoOf } : {}) };
  await log(db, n.tree_id, n.id, "node-uninsert", changes, email);
  await log(db, n.tree_id, p.id, "node-uninsert", changes, email);
  for (const k of kids) await log(db, n.tree_id, k.id, "node-uninsert", changes, email);
  if (op) await markUndone(db, n.tree_id, op, email);
  return { ok: true, parentId: p.id, childId: c.id };
}

// ---------------------------------------------------------------------------------------------------------------
// V0.8.98 — general undo from the journal: « ↶ Annuler » on an operation brings the tree back to its state before it.
// An operation = the rows written together (same tree, action, instant and author). Refused, with the reason, when a
// later change (not undone) depends on it: a change on the same branch, or under it; the undo of a later change
// first. Split and insertion: same as « Annuler ce découpage / cette insertion ». The operation is marked undone
// (undone_at) and the undo is logged (action 'undo', or node-unsplit / node-uninsert, with undoOf).
// ---------------------------------------------------------------------------------------------------------------
export const UNDOABLE = ["node-add", "node-edit", "node-move", "node-delete", "snp-add", "snp-remove", "snp-sync", "node-split", "node-insert",
                         "country-add", "country-remove", "notes", "snp-recurrent-remove", "ftdna-apply", "ftdna-names"];
const LABEL = { "node-add": "branche ajoutée", "node-edit": "branche modifiée", "node-move": "branche déplacée", "node-delete": "branche supprimée",
  "snp-add": "SNP ajouté(s)", "snp-remove": "SNP retiré", "snp-sync": "SNP mis en accord avec une liste", "snp-recurrent-remove": "SNP récurrent retiré", "node-split": "découpage", "node-insert": "insertion de branche parente",
  "country-add": "pays ajouté", "country-remove": "pays retiré", notes: "notes", "sample-add": "personne rattachée", "sample-edit": "personne rattachée modifiée",
  "sample-remove": "personne rattachée retirée", "ftdna-link": "lien FTDNA", "yfull-update": "mise à jour YFull", undo: "annulation", "str-edit": "valeurs STR",
  "sample-tags": "étiquettes d’un kit", "kit-project-join": "kits ayant rejoint un projet", "kit-project-leave": "projet retiré de kits", "subgroups-export": "sous-groupes d’un projet exportés", "kit-predict-adopt": "haplogroupe prédit adopté", "str-batch-edit": "lot d’import modifié", "sample-kin-add": "personne de même lignée reliée", "sample-kin-remove": "personne de même lignée retirée", "tree-ancestors": "chaîne des ancêtres modifiée", "tree-host": "arbre de référence modifié", "sample-person": "personne testée reliée (import)", "sample-place": "kit rangé dans l’arbre", "predict-build": "version du modèle de prédiction STR construite", "predict-publish": "modèle de prédiction STR mis en service", "predict-delete": "brouillon du modèle de prédiction STR supprimé", "batch-kits-edit": "informations des kits d’un lot modifiées", "batch-kits-undo": "modification des kits d’un lot annulée", "predict-site": "prédiction publiée sur le site public", "ftdna-scan": "balayage FTDNA", "ftdna-apply": "branche FTDNA ajoutée", "ftdna-decide": "décisions du balayage FTDNA", "ftdna-names": "noms FTDNA notés" };

/** marks the operation of the row `op` undone (all its rows) */
async function markUndone(db, treeId, op, email) {
  // (compared in SQL: a date read into JavaScript loses its microseconds)
  await db.query(`UPDATE phylo.change_log c SET undone_at = now(), undone_by = $3 FROM phylo.change_log o
                   WHERE o.id = $2 AND c.tree_id = $1 AND c.action = o.action AND c.at = o.at
                     AND c.user_email IS NOT DISTINCT FROM o.user_email AND c.undone_at IS NULL`, [treeId, op.id, email]);
}

/** later changes (not undone, not undos) on these branches (ids) or under / around these names */
async function laterOn(db, treeId, afterId, ids, names) {
  return (await db.query(`
    SELECT c.id, c.action, c.at, coalesce(x.name, c.changes->>'name') AS name FROM phylo.change_log c LEFT JOIN phylo.node x ON x.id = c.node_id
     WHERE c.tree_id = $1 AND c.id > $2 AND c.undone_at IS NULL AND NOT (coalesce(c.changes, '{}'::jsonb) ? 'undoOf')
       AND c.action NOT IN ('node-unsplit', 'node-uninsert', 'paragroup-sync', 'import', 'str-export', 'str-export-full', 'str-batch-edit', 'sample-tags', 'kit-project-join', 'kit-project-leave', 'subgroups-export', 'kit-predict-adopt', 'sample-kin-add', 'sample-kin-remove', 'tree-ancestors', 'tree-host', 'sample-person', 'sample-place', 'predict-build', 'predict-publish', 'predict-delete', 'batch-kits-edit', 'batch-kits-undo', 'predict-site', 'ftdna-scan', 'ftdna-decide', 'ftdna-names')
       AND (c.node_id = ANY($3::int[]) OR c.changes->>'parent' = ANY($4::text[]) OR c.changes->>'child' = ANY($4::text[])
            OR c.changes->'before'->>'parent' = ANY($4::text[]) OR c.changes->'after'->>'parent' = ANY($4::text[]))
     ORDER BY c.id LIMIT 1`, [treeId, afterId, ids.filter(x => x != null), names.filter(Boolean)])).rows[0];
}
const blocked = d => new Bad(409, `Annulation impossible : une modification plus récente en dépend (${LABEL[d.action] || d.action}${d.name ? ` sur ${d.name}` : ""}, le ${new Date(d.at).toLocaleString("fr-FR", { timeZone: "Africa/Tunis", dateStyle: "short", timeStyle: "short" })}). Annulez-la d’abord.`);
const nodeByName = async (db, treeId, name) =>
  (await db.query(`SELECT * FROM phylo.node WHERE tree_id = $1 AND upper(name) = upper($2) FOR UPDATE`, [treeId, String(name ?? "")])).rows[0];

/** POST /api/phylo/log/:id/undo { comment } (admin or contributor of the tree) */
phylo.post("/phylo/log/:id/undo", tx(async (db, req) => {
  const e = (await db.query(`SELECT * FROM phylo.change_log WHERE id = $1`, [Number(req.params.id) || 0])).rows[0];
  if (!e || e.tree_id == null) throw new Bad(404, "Modification introuvable");
  await mayEdit(db, req.user, e.tree_id);
  await db.query(`SELECT 1 FROM phylo.tree WHERE id = $1 FOR UPDATE`, [e.tree_id]);   // one undo at a time per tree
  if (!UNDOABLE.includes(e.action) || e.changes?.undoOf) throw new Bad(400, "Cette modification ne s’annule pas depuis le journal");
  if (e.undone_at) throw new Bad(409, "Cette modification est déjà annulée");
  const comment = cleanComment(req.body?.comment);
  const email = req.user.email, tree = e.tree_id, c = e.changes || {};
  const group = (await db.query(`SELECT c.* FROM phylo.change_log c JOIN phylo.change_log o ON o.id = $1
                                  WHERE c.tree_id = o.tree_id AND c.action = o.action AND c.at = o.at AND c.user_email IS NOT DISTINCT FROM o.user_email ORDER BY c.id`,
                                [e.id])).rows;
  const lastId = Math.max(...group.map(g => Number(g.id)));
  const main = group.find(g => g.changes?.role === "new" || g.changes?.role === "target") || group[0];
  const n = main.node_id != null ? (await db.query(`SELECT * FROM phylo.node WHERE id = $1 FOR UPDATE`, [main.node_id])).rows[0] : null;
  const gone = () => new Bad(409, "La branche concernée n’existe plus : rien à annuler");
  const check = async (ids, names) => { const d = await laterOn(db, tree, lastId, ids, names); if (d) throw blocked(d); };

  // split / insertion: the dedicated undo
  if (e.action === "node-split" || e.action === "node-insert") {
    if (!n) throw gone();
    await check([n.id], [n.name]);
    const out = e.action === "node-split" ? await unsplit(db, n, comment, email, Number(e.id)) : await uninsert(db, n, comment, email, Number(e.id));
    return { ...out, undone: e.action };
  }

  // V0.8.137: a branch added from the FTDNA scan / FTDNA names noted
  if (e.action === "ftdna-apply") {
    if (!n) throw gone();
    await check([n.id], [n.name]);
    const back = await undoFtdnaApply(db, n, main.changes || {}, email);
    await markUndone(db, tree, e, email);
    await log(db, tree, back, "undo", { undoOf: Number(e.id), action: e.action, name: n.name, original: main.changes, comment }, email);
    return { ok: true, undone: e.action, nodeId: back };
  }
  if (e.action === "ftdna-names") {
    await undoFtdnaNames(db, tree, c);
    await markUndone(db, tree, e, email);
    await log(db, tree, null, "undo", { undoOf: Number(e.id), action: e.action, name: c.under ?? null, original: c, comment }, email);
    return { ok: true, undone: e.action };
  }

  let target = n?.id ?? main.node_id;
  if (e.action === "node-add") {
    if (!n) throw gone();
    await check([n.id], [n.name]);
    const kids = (await db.query(`SELECT count(*)::int AS k FROM phylo.node WHERE parent_id = $1 AND NOT (is_paragroup AND manual)`, [n.id])).rows[0].k;
    if (kids) throw new Bad(409, `La branche ${n.name} a maintenant ${kids} sous-branche(s) : annulez ou déplacez-les d’abord`);
    const samples = (await db.query(`SELECT count(*)::int AS k FROM phylo.sample WHERE node_id = $1 OR node_id IN (SELECT id FROM phylo.node WHERE parent_id = $1)`, [n.id])).rows[0].k;
    if (samples) throw new Bad(409, `${samples} personne(s) rattachée(s) à ${n.name} : les retirer d’abord`);
    await dropManualStars(db, n.id, n.parent_id);
    await db.query(`DELETE FROM phylo.node WHERE id = $1`, [n.id]);
    await syncParagroups(db, [n.parent_id], email);
  } else if (e.action === "node-edit") {
    if (!n) throw gone();
    await check([n.id], [n.name]);
    const set = {};
    if ("name" in (c.before || {})) { if (n.name !== c.after?.name) throw new Bad(409, `Le nom a changé depuis (${n.name})`); await nameClash(db, tree, c.before.name, n.id); set.name = c.before.name; }
    for (const k of AGES) if (k in (c.before || {})) set[AGE_COL[k]] = c.before[k];
    const cols = Object.keys(set);
    if (cols.length) await db.query(`UPDATE phylo.node SET ${cols.map((x, i) => `${x} = $${i + 2}`).join(", ")}, updated_at = now(), updated_by = $${cols.length + 2} WHERE id = $1`,
                                    [n.id, ...cols.map(x => set[x]), email]);
  } else if (e.action === "node-move") {
    if (!n) throw gone();
    await check([n.id], [n.name]);
    const set = {};
    if ("parent" in (c.before || {})) {
      const to = await nodeByName(db, tree, c.before.parent);
      if (!to) throw new Bad(409, `L’ancienne branche parente ${c.before.parent} n’existe plus`);
      const loop = await db.query(`WITH RECURSIVE up AS (SELECT id, parent_id FROM phylo.node WHERE id = $1
                                    UNION ALL SELECT x.id, x.parent_id FROM phylo.node x JOIN up ON x.id = up.parent_id) SELECT 1 FROM up WHERE id = $2`, [to.id, n.id]);
      if (loop.rowCount) throw new Bad(409, `Impossible : ${c.before.parent} est maintenant sous ${n.name}`);
      set.parent_id = to.id;
    }
    if ("manualParent" in (c.before || {})) set.manual_parent = Boolean(c.before.manualParent);
    const cols = Object.keys(set);
    if (cols.length) await db.query(`UPDATE phylo.node SET ${cols.map((x, i) => `${x} = $${i + 2}`).join(", ")}, updated_at = now(), updated_by = $${cols.length + 2} WHERE id = $1`,
                                    [n.id, ...cols.map(x => set[x]), email]);
    if (!n.is_paragroup) await syncParagroups(db, [n.id, n.parent_id, set.parent_id], email);
  } else if (e.action === "snp-add") {
    if (!n) throw gone();
    await check([n.id], [n.name]);
    const names = (c.snps || []).map(x => String(x).split("/")[0]);
    const r = (await db.query(`SELECT id, name, node_id, manual FROM phylo.snp WHERE tree_id = $1 AND name = ANY($2::text[])`, [tree, names])).rows;
    const off = r.filter(x => x.node_id !== n.id || !x.manual);
    if (off.length || r.length !== names.length) throw new Bad(409, `Ces SNP ne sont plus sur ${n.name} : ${[...off.map(x => x.name), ...names.filter(x => !r.some(y => y.name === x))].join(", ")}`);
    await db.query(`DELETE FROM phylo.snp WHERE id = ANY($1::int[])`, [r.map(x => x.id)]);
  } else if (e.action === "snp-sync") {
    if (!n) throw gone();
    const moved = c.moved || [];
    await check([n.id, ...moved.map(m => m.fromId)], [n.name]);
    const added = (c.added || []).map(x => String(x).split("/")[0]);
    const r = (await db.query(`SELECT id, name, node_id, manual FROM phylo.snp WHERE tree_id = $1 AND name = ANY($2::text[])`, [tree, added])).rows;
    const off = [...r.filter(x => x.node_id !== n.id || !x.manual).map(x => x.name), ...added.filter(x => !r.some(y => y.name === x))];
    const away = (await db.query(`SELECT name FROM phylo.snp WHERE tree_id = $1 AND name = ANY($2::text[]) AND node_id <> $3`, [tree, moved.map(m => m.snp), n.id])).rows;
    const notHere = [...off, ...away.map(x => x.name)];
    if (notHere.length) throw new Bad(409, `Ces SNP ne sont plus sur ${n.name} : ${notHere.join(", ")}`);
    for (const m of moved) {
      const f = (await db.query(`SELECT id FROM phylo.node WHERE id = $1 AND tree_id = $2`, [m.fromId, tree])).rows[0];
      if (!f) throw new Bad(409, `La branche ${m.from} n’existe plus`);
    }
    if (r.length) await db.query(`DELETE FROM phylo.snp WHERE id = ANY($1::int[])`, [r.map(x => x.id)]);
    if (c.recurrent?.length) await db.query(`DELETE FROM phylo.snp_recurrent WHERE node_id = $1 AND name = ANY($2::text[])`, [n.id, c.recurrent.map(x => x.snp)]);
    for (const m of moved) {
      const u = await db.query(`UPDATE phylo.snp SET node_id = $3 WHERE tree_id = $1 AND name = $2 AND node_id = $4`, [tree, m.snp, m.fromId, n.id]);
      if (!u.rowCount) throw new Bad(409, `Le SNP ${m.snp} n’est plus sur ${n.name}`);
      if (m.prevMove) await db.query(`INSERT INTO phylo.snp_move (tree_id, snp_name, from_node, node_id, created_by) VALUES ($1, $2, $3, $4, $5)
                                      ON CONFLICT (tree_id, snp_name) DO UPDATE SET from_node = EXCLUDED.from_node, node_id = EXCLUDED.node_id`,
                                     [tree, m.snp, m.prevMove.from_node, m.prevMove.node_id, email]);
      else await db.query(`DELETE FROM phylo.snp_move WHERE tree_id = $1 AND snp_name = $2`, [tree, m.snp]);
    }
    const back = (c.removed || []).map(x => ({ name: x.snp, aliases: x.aliases || [] }));
    await snpClash(db, tree, back);
    await insertSnps(db, tree, n.id, back);
  } else if (e.action === "snp-recurrent-remove") {
    if (!n) throw gone();
    await check([n.id], [n.name]);
    const h = (await snpHits(db, tree, keysOf({ name: c.snp, aliases: c.aliases || [] })))[0];
    if (!h) throw new Bad(409, `Le SNP ${c.snp} n’est plus dans l’arbre`);
    if (h.node_id === n.id) throw new Bad(409, `Le SNP ${c.snp} est maintenant sur ${n.name}`);
    await db.query(`INSERT INTO phylo.snp_recurrent (tree_id, node_id, name, aliases, created_by) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (node_id, name) DO NOTHING`,
                   [tree, n.id, c.snp, c.aliases || [], email]);
  } else if (e.action === "snp-remove") {
    if (!n) throw gone();
    await check([n.id], [n.name]);
    await snpClash(db, tree, [{ name: c.snp }]);
    await insertSnps(db, tree, n.id, [{ name: c.snp, aliases: c.aliases || [] }]);
  } else if (e.action === "country-add" || e.action === "country-remove") {
    if (!n) throw gone();
    await check([n.id], [n.name]);
    if (e.action === "country-add") await db.query(`DELETE FROM phylo.node_country WHERE node_id = $1 AND country = $2`, [n.id, c.country]);
    else await db.query(`INSERT INTO phylo.node_country (node_id, tree_id, country, source, added_by) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (node_id, country) DO NOTHING`,
                        [n.id, tree, c.country, c.source ?? null, email]);
  } else if (e.action === "notes") {
    if (!n) throw gone();
    await check([n.id], [n.name]);
    await db.query(`UPDATE phylo.node SET notes = $2, updated_at = now(), updated_by = $3 WHERE id = $1`, [n.id, c.before ?? null, email]);
  } else if (e.action === "node-delete") {
    // a branch added by hand comes back with its id, SNPs, ages, notes and countries (a source branch comes back with the next import)
    if (!c.manual) {
      // V0.8.108: a source branch deleted by hand: forgotten, it comes back with the next import (nothing rebuilt here)
      if (!c.removedKept) throw new Bad(400, "Branche de la source : elle revient avec le prochain import YFull");
      await db.query(`DELETE FROM phylo.node_removed WHERE tree_id = $1 AND upper(name) = upper($2)`, [tree, c.removedName || c.name]);
      await markUndone(db, tree, e, email);
      await log(db, tree, null, "undo", { undoOf: Number(e.id), action: e.action, name: c.name, original: c, comment }, email);
      return { ok: true, undone: e.action, comesBack: true };
    }
    if (n) throw new Bad(409, "La branche existe déjà");
    if (await nodeByName(db, tree, c.name)) throw new Bad(409, `Une branche « ${c.name} » existe de nouveau dans l’arbre`);
    const parent = await nodeByName(db, tree, c.parent);
    if (!parent) throw new Bad(409, `La branche parente ${c.parent} n’existe plus`);
    await check([], [c.name]);
    const snps = (c.snps || []).map(x => ({ name: x, aliases: [] }));
    await snpClash(db, tree, snps);
    const a = c.ages || {};
    await db.query(`INSERT INTO phylo.node (id, tree_id, name, parent_id, ${AGES.map(k => AGE_COL[k]).join(", ")}, notes, manual, in_source, updated_by)
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, true, true, $12)`,
                   [main.node_id, tree, c.name, parent.id, ...AGES.map(k => a[k] ?? null), c.notes ?? null, email]);
    await insertSnps(db, tree, main.node_id, snps);
    for (const x of c.countries || [])
      await db.query(`INSERT INTO phylo.node_country (node_id, tree_id, country, source, added_by) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
                     [main.node_id, tree, x.country, x.source ?? null, email]);
    await syncParagroups(db, [main.node_id, parent.id], email);
    target = main.node_id;
  }
  await markUndone(db, tree, e, email);
  await log(db, tree, target, "undo", { undoOf: Number(e.id), action: e.action, name: n?.name ?? c.name ?? null, original: c, comment }, email);
  return { ok: true, undone: e.action, nodeId: e.action === "node-add" ? n.parent_id : target };
}));

// V0.7.9 — missing paragroups of a tree (branches made before V0.7.9): preview, then create / remove after confirmation
async function paragroupIssues(db, treeId) {
  const missing = (await db.query(`
    SELECT n.id, n.name FROM phylo.node n
     WHERE n.tree_id = $1 AND NOT n.is_paragroup
       AND EXISTS (SELECT 1 FROM phylo.node c WHERE c.parent_id = n.id AND NOT c.is_paragroup)
       AND NOT EXISTS (SELECT 1 FROM phylo.node c WHERE c.parent_id = n.id AND c.is_paragroup)
     ORDER BY n.name`, [treeId])).rows;
  const orphans = (await db.query(`
    SELECT n.id, n.name, x.name AS star FROM phylo.node n JOIN phylo.node x ON x.parent_id = n.id AND x.is_paragroup AND x.manual
     WHERE n.tree_id = $1 AND NOT n.is_paragroup
       AND NOT EXISTS (SELECT 1 FROM phylo.node c WHERE c.parent_id = n.id AND NOT c.is_paragroup)
       AND NOT EXISTS (SELECT 1 FROM phylo.snp s WHERE s.node_id = x.id)
     ORDER BY n.name`, [treeId])).rows;
  return { missing, orphans };
}
/** GET /api/admin/phylo/trees/:id/paragroups — preview */
phyloAdmin.get("/admin/phylo/trees/:id/paragroups", tx(async (db, req) => {
  const tree = (await db.query(`SELECT id FROM phylo.tree WHERE id = $1`, [Number(req.params.id) || 0])).rows[0];
  if (!tree) throw new Bad(404, "Arbre introuvable");
  const { missing, orphans } = await paragroupIssues(db, tree.id);
  return { add: missing.map(m => ({ branch: m.name, name: m.name.replace(/\*+$/, "") + "*" })), remove: orphans.map(o => ({ branch: o.name, name: o.star })) };
}));
/** POST /api/admin/phylo/trees/:id/paragroups { confirm: true } — applies the preview, logged on each branch */
phyloAdmin.post("/admin/phylo/trees/:id/paragroups", tx(async (db, req) => {
  if (req.body?.confirm !== true) throw new Bad(400, "Confirmation manquante");
  const tree = (await db.query(`SELECT id FROM phylo.tree WHERE id = $1 FOR UPDATE`, [Number(req.params.id) || 0])).rows[0];
  if (!tree) throw new Bad(404, "Arbre introuvable");
  const { missing, orphans } = await paragroupIssues(db, tree.id);
  const added = [], removed = [];
  for (const b of [...missing, ...orphans]) {
    const r = await syncParagroup(db, b.id, req.user.email);
    if (r.added?.length || r.removed?.length) {
      added.push(...(r.added || [])); removed.push(...(r.removed || []));
      await log(db, tree.id, b.id, "paragroup-sync", { name: b.name, paragroups: r }, req.user.email);
    }
  }
  return { ok: true, added, removed };
}));

/** DELETE /api/admin/phylo/nodes/:id — a branch without sub-branches, after typing « supprimer cette branche » */
phyloAdmin.delete("/admin/phylo/nodes/:id", tx(async (db, req) => {
  if (phrase(req.body?.confirm) !== NODE_PHRASE) throw new Bad(400, `Confirmation manquante : écrire « ${NODE_PHRASE} »`);
  const n = await getNode(db, req.params.id);
  if (n.parent_id == null) throw new Bad(400, "La racine ne se supprime pas ici : utiliser la zone danger (Administration → Phylogénie) pour supprimer l’arbre entier");
  // its own manual paragroup goes with it (V0.7.9); any other sub-branch must be removed or moved first
  const kids = (await db.query(`SELECT count(*)::int AS c FROM phylo.node WHERE parent_id = $1 AND NOT (is_paragroup AND manual)`, [n.id])).rows[0].c;
  if (kids) throw new Bad(409, `Cette branche a ${kids} sous-branche(s) : les supprimer ou les déplacer d’abord`);
  const samples = (await db.query(`SELECT count(*)::int AS c FROM phylo.sample WHERE node_id = $1
                                     OR node_id IN (SELECT id FROM phylo.node WHERE parent_id = $1)`, [n.id])).rows[0].c;
  if (samples) throw new Bad(409, `${samples} personne(s) rattachée(s) à cette branche : les retirer d’abord`);
  const snps = (await db.query(`SELECT name, manual FROM phylo.snp WHERE node_id = $1 ORDER BY id`, [n.id])).rows;
  const parent = (await db.query(`SELECT name FROM phylo.node WHERE id = $1`, [n.parent_id])).rows[0];
  const countries = (await db.query(`SELECT country, source FROM phylo.node_country WHERE node_id = $1 ORDER BY added_at`, [n.id])).rows;
  const starsGone = await dropManualStars(db, n.id, n.parent_id);
  await db.query(`DELETE FROM phylo.node WHERE id = $1`, [n.id]);
  // V0.8.108: a source branch deleted by hand is remembered: imports and YFull updates no longer bring it back
  if (!n.manual) await db.query(`INSERT INTO phylo.node_removed (tree_id, name, parent_name, removed_by) VALUES ($1, $2, $3, $4)
                                 ON CONFLICT (tree_id, name) DO UPDATE SET parent_name = EXCLUDED.parent_name, removed_by = EXCLUDED.removed_by, removed_at = now()`,
                                [n.tree_id, n.source_name || n.name, parent?.name ?? null, req.user.email]);
  // deleting a paragroup on purpose does not bring it back; otherwise the parent may lose its own manual paragroup
  const ps = n.is_paragroup ? {} : await syncParagroups(db, [n.parent_id], req.user.email);
  const paragroups = { ...ps, removed: [...starsGone, ...(ps.removed || [])] };
  await log(db, n.tree_id, n.id, "node-delete", {
    name: n.name, parent: parent?.name ?? null, manual: n.manual, ...(!n.manual ? { removedKept: true, removedName: n.source_name || n.name } : {}), snps: snps.map(s => s.name), notes: n.notes,
    ages: Object.fromEntries(AGES.map(k => [k, n[AGE_COL[k]]])), paragroups, ...(countries.length ? { countries } : {}) }, req.user.email);
  return { ok: true, parentId: n.parent_id, comesBack: false };
}));

// ---------------------------------------------------------------------------------------------------------------
// V0.7.10 — countries where a branch has been found (shown as small flags). Entered by hand by the admin or a
// contributor, from published sources; aggregated per branch (no person, no count). Logged on the branch.
// ---------------------------------------------------------------------------------------------------------------
const ISO2 = new Set(("AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ " +
  "CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI " +
  "GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI " +
  "LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF " +
  "PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL " +
  "TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW").split(" "));
const countryCode = v => {
  const c = String(v || "").trim().toUpperCase();
  if (!ISO2.has(c)) throw new Bad(400, "Pays invalide (code ISO à 2 lettres)");
  return c;
};

/** POST /api/phylo/nodes/:id/countries { code, source } (admin or contributor) */
phylo.post("/phylo/nodes/:id/countries", tx(async (db, req, res) => {
  const n = await getNode(db, req.params.id);
  await mayEdit(db, req.user, n.tree_id);
  const code = countryCode(req.body?.code);
  const source = String(req.body?.source ?? "").trim().slice(0, 300) || null;
  const r = await db.query(`INSERT INTO phylo.node_country (node_id, tree_id, country, source, added_by) VALUES ($1, $2, $3, $4, $5)
                            ON CONFLICT (node_id, country) DO NOTHING`, [n.id, n.tree_id, code, source, req.user.email]);
  if (!r.rowCount) throw new Bad(409, "Ce pays est déjà attribué à cette branche");
  await log(db, n.tree_id, n.id, "country-add", { name: n.name, country: code, source }, req.user.email);
  res.status(201);
  return { ok: true, code, source };
}));

/** DELETE /api/phylo/nodes/:id/countries/:code (admin or contributor) */
phylo.delete("/phylo/nodes/:id/countries/:code", tx(async (db, req) => {
  const n = await getNode(db, req.params.id);
  await mayEdit(db, req.user, n.tree_id);
  const code = countryCode(req.params.code);
  const r = await db.query(`DELETE FROM phylo.node_country WHERE node_id = $1 AND country = $2 RETURNING source`, [n.id, code]);
  if (!r.rowCount) throw new Bad(404, "Ce pays n’est pas attribué à cette branche");
  await log(db, n.tree_id, n.id, "country-remove", { name: n.name, country: code, source: r.rows[0].source }, req.user.email);
  return { ok: true };
}));

/** countries of a branch that disappears (unsplit / uninsert) go to `toId`; returns their codes */
async function moveCountries(db, fromId, toId) {
  const r = await db.query(`INSERT INTO phylo.node_country (node_id, tree_id, country, source, added_by, added_at)
                            SELECT $2, tree_id, country, source, added_by, added_at FROM phylo.node_country WHERE node_id = $1
                            ON CONFLICT (node_id, country) DO NOTHING RETURNING country`, [fromId, toId]);
  return r.rows.map(x => x.country);
}

/** PUT /api/phylo/nodes/:id/notes (admin or contributor) */
phylo.put("/phylo/nodes/:id/notes", tx(async (db, req) => {
  const n = await getNode(db, req.params.id);
  await mayEdit(db, req.user, n.tree_id);
  const notes = String(req.body?.notes ?? "").trim();
  if (notes.length > 5000) throw new Bad(400, "Notes trop longues (5 000 caractères maximum)");
  await db.query(`UPDATE phylo.node SET notes = $2, updated_at = now(), updated_by = $3 WHERE id = $1`, [n.id, notes || null, req.user.email]);
  await log(db, n.tree_id, n.id, "notes", { before: n.notes, after: notes || null }, req.user.email);
  return { ok: true, notes: notes || null };
}));

// V0.6.23: link « Histoire sur FTDNA Discover ». By default built in the browser from the branch name
// (https://discover.familytreedna.com/y-dna/<name>/story, never for a paragroup *); here the app never reads FTDNA
// (its robots.txt forbids /resources/y-dna/, no licence; V0.8.137 « Balayage FTDNA » reads it only on the administrator's decision, ftdnaScan.js). The admin may give the FTDNA name or hide the link:
// row phylo.node_source source 'ftdna' (ext_name + url = shown with that name; both NULL = hidden; no row = default).
const ftdnaUrl = name => `https://discover.familytreedna.com/y-dna/${encodeURIComponent(name)}/story`;
/** PUT /api/admin/phylo/nodes/:id/ftdna { mode: "default" | "name" | "hidden", name } (admin) */
phyloAdmin.put("/admin/phylo/nodes/:id/ftdna", tx(async (db, req) => {
  const n = await getNode(db, req.params.id);
  const mode = String(req.body?.mode || "");
  const before = (await db.query(`SELECT ext_name AS name, url FROM phylo.node_source WHERE node_id = $1 AND source = 'ftdna'`, [n.id])).rows[0] || null;
  let after = null;
  if (mode === "default") await db.query(`DELETE FROM phylo.node_source WHERE node_id = $1 AND source = 'ftdna'`, [n.id]);
  else if (mode === "name" || mode === "hidden") {
    const name = mode === "name" ? String(req.body?.name || "").trim() : null;
    if (mode === "name" && !/^[A-Za-z0-9][\w\-~.+]{0,79}$/.test(name)) throw new Bad(400, "Nom FTDNA invalide (ex. J-L192)");
    after = { name, url: name ? ftdnaUrl(name) : null };
    await db.query(`INSERT INTO phylo.node_source (node_id, source, ext_name, url, retrieved_at) VALUES ($1, 'ftdna', $2, $3, now())
                    ON CONFLICT (node_id, source) DO UPDATE SET ext_name = EXCLUDED.ext_name, url = EXCLUDED.url, retrieved_at = now()`, [n.id, after.name, after.url]);
  } else throw new Bad(400, "Choix invalide");
  await log(db, n.tree_id, n.id, "ftdna-link", { before, after }, req.user.email);
  return { ok: true, ftdna: after };
}));

/** GET /api/phylo/nodes/:id/history (admin or contributor) */
phylo.get("/phylo/nodes/:id/history", tx(async (db, req) => {
  const n = await getNode(db, req.params.id);
  await mayEdit(db, req.user, n.tree_id);
  const r = await db.query(`SELECT id, action, changes, user_email AS "user", at, undone_at AS "undoneAt" FROM phylo.change_log WHERE node_id = $1 ORDER BY at DESC, id DESC LIMIT 100`,
                             [n.id]);
  return { history: r.rows };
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

// ---------------------------------------------------------------------------------------------------------------
// V0.6.11 — import directly from YFull: the server downloads the current YFull YTree from GitHub (CC BY 4.0,
// about 15 MB), keeps the requested haplogroup subtree (names, SNPs, ages only: server/phylo/yfull-extract.js),
// then analyses / imports it like an uploaded extract. The extract (small) is kept in memory 30 minutes, so that
// « 2. Importer » imports exactly what « 1. Analyser » showed without downloading again.
// ---------------------------------------------------------------------------------------------------------------
const yfullCache = new Map();          // ROOT → { version, extract, at }
let yfullDownload = null;              // one download at a time
const YFULL_MAX = 80 * 1024 * 1024;

async function yfullGet(path, asJson) {
  const r = await fetch(`${YFULL_RAW}/${path}`, { signal: AbortSignal.timeout(120_000), headers: { "user-agent": "ydna-app" } });
  if (!r.ok) throw new Bad(502, `YFull (GitHub) a répondu ${r.status} pour ${path}`);
  const len = Number(r.headers.get("content-length") || 0);
  if (len > YFULL_MAX) throw new Bad(502, "Fichier YFull trop volumineux");
  const text = await r.text();
  if (text.length > YFULL_MAX) throw new Bad(502, "Fichier YFull trop volumineux");
  if (!asJson) return text.trim();
  try { return JSON.parse(text); } catch { throw new Bad(502, "Fichier YFull illisible"); }
}

async function yfullExtract(rootId, reuse) {
  const key = rootId.toUpperCase(), hit = yfullCache.get(key);
  if (reuse && hit && Date.now() - hit.at < 30 * 60_000) return hit;
  const version = (await yfullGet("current_version.txt", false)).slice(0, 40);
  if (hit && hit.version === version && Date.now() - hit.at < 6 * 3600_000) { hit.at = Date.now(); return hit; }
  if (!yfullDownload) yfullDownload = yfullGet("current_tree.json", true).finally(() => { yfullDownload = null; });
  const tree = await yfullDownload;
  let out;
  try { out = extractSubtree(tree, rootId, version); } catch (e) { throw new Bad(404, e.message); }
  const entry = { version, extract: out.extract, dropped: out.dropped, at: Date.now() };
  yfullCache.set(out.extract.root.toUpperCase(), entry);
  if (out.extract.root.toUpperCase() !== key) yfullCache.set(key, entry);
  return entry;
}

// V0.6.21: date at which YFull published this version on GitHub (last commit of current_version.txt), shown in the
// update panel: yfull.com often shows a newer version, published on GitHub some weeks later. One call per version
// (GitHub allows 60 calls an hour without a key); null when GitHub does not answer.
const yfullDates = new Map();          // version → ISO date | null
async function yfullPublished(version) {
  if (yfullDates.has(version)) return yfullDates.get(version);
  let date = null;
  try {
    const r = await fetch("https://api.github.com/repos/YFullTeam/YTree/commits?path=current_version.txt&per_page=1",
      { signal: AbortSignal.timeout(8_000), headers: { "user-agent": "ydna-app", accept: "application/vnd.github+json" } });
    if (r.ok) { const d = (await r.json())?.[0]?.commit; date = d?.committer?.date || d?.author?.date || null; }
  } catch { /* no date shown */ }
  if (date) yfullDates.set(version, date);
  return date;
}

// ---------------------------------------------------------------------------------------------------------------
// V0.6.21 — controlled update of an existing tree from YFull (see updater.js): whole tree, or one branch given by
// its YFull address (https://www.yfull.com/tree/J-FT388093/) or its name. Preview first (list of changes, conflicts,
// absent branches), then the admin ticks changes, confirms, and only those are applied.
// ---------------------------------------------------------------------------------------------------------------
/** "https://www.yfull.com/tree/J-FT388093/" | "J-FT388093" | "" → name of a branch of the tree (or its root) */
async function updateScope(tree, target) {
  let t = String(target || "").trim();
  if (!t) return { name: tree.root_name, src: tree.root_name };
  const m = /yfull\.com\/tree\/([^/?#\s]+)/i.exec(t);
  if (m) t = decodeURIComponent(m[1]);
  else if (/^https?:/i.test(t)) throw new Bad(400, "Adresse non reconnue : attendu une adresse de branche YFull (https://www.yfull.com/tree/J-…/)");
  t = t.replace(/\*+$/, "");
  if (!/^[A-Za-z0-9][\w\-~.+/]{0,79}$/.test(t)) throw new Bad(400, "Nom de branche invalide");
  // V0.8.98: a branch renamed by hand is found by either name; YFull is read under its source name
  const n = (await pool.query(`SELECT name, coalesce(source_name, name) AS src FROM phylo.node
                                WHERE tree_id = $1 AND (upper(name) = upper($2) OR upper(source_name) = upper($2))
                                ORDER BY (name = $2) DESC, (upper(name) = upper($2)) DESC LIMIT 1`, [tree.id, t])).rows[0];
  if (!n) throw new Bad(404, `La branche ${t} n’est pas dans l’arbre ${tree.root_name} : importez-la d’abord, ou choisissez une branche de cet arbre`);
  return n;
}

/** POST /api/admin/phylo/trees/:id/yfull-update { target, commit, ids, confirm } — commit=false → preview */
phyloAdmin.post("/admin/phylo/trees/:id/yfull-update", async (req, res) => {
  try {
    const tree = (await pool.query(`SELECT * FROM phylo.tree WHERE id = $1`, [Number(req.params.id) || 0])).rows[0];
    if (!tree) throw new Bad(404, "Arbre introuvable");
    const { name: scope, src } = await updateScope(tree, req.body?.target);
    const commit = Boolean(req.body?.commit);
    if (commit && req.body?.confirm !== true) throw new Bad(400, "Confirmation manquante");
    const { extract, version } = await yfullExtract(src, commit);
    const parsed = parseExtract(extract);
    if (parsed.errors.length) return res.status(400).json({ error: "Extrait YFull refusé", errors: parsed.errors.slice(0, 30) });
    if (!commit) {
      const diff = await diffUpdate(pool, tree, parsed, scope);
      return res.json({ scope, version, published: await yfullPublished(version), repo: YFULL_REPO, current: tree.source_version, url: yfullUrl(src), ...diff });
    }
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      await db.query(`SELECT 1 FROM phylo.tree WHERE id = $1 FOR UPDATE`, [tree.id]);   // one update at a time
      const out = await applyUpdate(db, tree, parsed, scope, Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [], { userEmail: req.user.email, version });
      if (out.error) { await db.query("ROLLBACK"); return res.status(400).json({ error: out.error }); }
      await db.query("COMMIT");
      res.json({ ok: true, scope, version, ...out });
    } catch (e) { await db.query("ROLLBACK").catch(() => {}); throw e; } finally { db.release(); }
  } catch (e) {
    if (e instanceof Bad) return res.status(e.status).json({ error: e.message });
    if (e?.name === "TimeoutError" || e?.name === "AbortError") return res.status(504).json({ error: "YFull (GitHub) ne répond pas : réessayez plus tard" });
    if (e?.cause || e?.name === "TypeError") return res.status(502).json({ error: "Téléchargement depuis YFull (GitHub) impossible" });
    throw e;
  }
});

/** POST /api/admin/phylo/import-yfull { root: "J-SK1382", commit } — commit=false → preview only */
phyloAdmin.post("/admin/phylo/import-yfull", async (req, res) => {
  const rootId = String(req.body?.root || "").trim();
  if (!/^[A-Za-z0-9][\w\-*~.+/]{0,79}$/.test(rootId)) return res.status(400).json({ error: "Nom d’haplogroupe invalide (ex. J-SK1382)" });
  try {
    const { extract, version, dropped } = await yfullExtract(rootId, Boolean(req.body?.commit));
    const parsed = parseExtract(extract);
    if (parsed.errors.length) return res.status(400).json({ error: "Extrait refusé", errors: parsed.errors.slice(0, 30) });
    const preview = { ...(await analyse(parsed)), dropped };
    if (!req.body?.commit) return res.json({ preview, version });
    const result = await commitImport(parsed, { filename: `YFull direct : ${extract.root}`, stats: preview, userEmail: req.user.email });
    yfullCache.delete(extract.root.toUpperCase()); yfullCache.delete(rootId.toUpperCase());
    res.json({ preview, version, ...result });
  } catch (e) {
    if (e instanceof Bad) return res.status(e.status).json({ error: e.message });
    if (e?.name === "TimeoutError" || e?.name === "AbortError") return res.status(504).json({ error: "YFull (GitHub) ne répond pas : réessayez plus tard" });
    if (e?.cause || e?.name === "TypeError") return res.status(502).json({ error: "Téléchargement depuis YFull (GitHub) impossible" });
    throw e;
  }
});
