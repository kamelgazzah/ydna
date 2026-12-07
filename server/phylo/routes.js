import { Router } from "express";
import { pool } from "../db.js";
import { requireUser, requireAdmin } from "../roles.js";
import { parseExtract, analyse, commitImport } from "./importer.js";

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
  const r = await pool.query(`
    SELECT n.id, n.name, n.parent_id AS "parentId", n.is_paragroup AS paragroup, n.in_source AS "inSource", n.notes,
           n.formed, n.formed_low AS "formedLow", n.formed_high AS "formedHigh", n.tmrca, n.tmrca_low AS "tmrcaLow", n.tmrca_high AS "tmrcaHigh",
           coalesce((SELECT json_agg(json_build_object('name', s.name, 'aliases', s.aliases) ORDER BY s.id) FROM phylo.snp s WHERE s.node_id = n.id), '[]') AS snps,
           coalesce((SELECT json_agg(json_build_object('source', x.source, 'name', x.ext_name, 'url', x.url, 'version', x.version)) FROM phylo.node_source x WHERE x.node_id = n.id), '[]') AS sources
      FROM phylo.node n WHERE n.tree_id = $1 ORDER BY n.id`, [tree.id]);
  res.json({ tree, admin: isAdmin(req.user), nodes: r.rows });
});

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
             count(n.id) FILTER (WHERE NOT n.in_source)::int AS absent,
             (SELECT count(*)::int FROM phylo.snp s WHERE s.tree_id = t.id) AS snps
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
  res.json({ trees: trees.rows, grants: grants.rows, batches: batches.rows });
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
