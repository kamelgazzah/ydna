import { pool } from "../db.js";

// Helpers shared by the routes of the Y-SNP module (routes.js, members.js)
export const isAdmin = u => u?.role === "admin";
export class Bad extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }

export const log = (db, treeId, nodeId, action, changes, email) =>
  db.query(`INSERT INTO phylo.change_log (tree_id, node_id, action, changes, user_email) VALUES ($1, $2, $3, $4, $5)`,
           [treeId, nodeId, action, changes, email]);

export const tx = fn => async (req, res) => {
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

export async function getNode(db, id) {
  const n = (await db.query(`SELECT * FROM phylo.node WHERE id = $1 FOR UPDATE`, [Number(id) || 0])).rows[0];
  if (!n) throw new Bad(404, "Branche introuvable");
  return n;
}

/** V0.6.10: the admin, or a contributor of this tree */
export async function mayEdit(db, user, treeId) {
  if (isAdmin(user)) return;
  const r = await db.query(`SELECT 1 FROM phylo.member_access WHERE user_id = $1 AND tree_id = $2 AND role = 'contributor'`, [user.id, treeId]);
  if (!r.rowCount) throw new Bad(403, "Vous n’êtes pas contributeur de cet arbre");
}


// V0.8.98 — source branches renamed by hand (node.source_name): the imports and YFull updates read the source names;
// before comparing, each source name is replaced by the current name of the branch it means.
/** Map: source name → current name, for the branches of a tree renamed by hand */
export async function sourceRenames(db, treeId) {
  const r = await db.query(`SELECT source_name, name FROM phylo.node WHERE tree_id = $1 AND source_name IS NOT NULL AND source_name <> name`, [treeId]);
  return new Map(r.rows.map(x => [x.source_name, x.name]));
}
/** nodes of a parsed source, names and parents mapped (srcName keeps the source name). A mapping whose new name is
 *  itself in the source is skipped: the source now has that name, the source wins. */
export function applyRenames(nodes, map) {
  if (!map?.size) return nodes;
  const inFile = new Set(nodes.map(n => n.name));
  const to = x => (x != null && map.has(x) && !inFile.has(map.get(x)) ? map.get(x) : x);
  return nodes.map(n => ({ ...n, srcName: n.srcName ?? n.name, name: to(n.name), parent: to(n.parent) }));
}

// V0.8.108 — source branches deleted by hand (phylo.node_removed): imports and YFull updates do not bring them back.
// A name that exists again in the tree (added back by hand) is no longer « removed ».
/** Set of upper-case names of the source branches deleted by hand in a tree */
export async function removedNames(db, treeId) {
  const r = await db.query(`SELECT upper(r.name) AS n FROM phylo.node_removed r WHERE r.tree_id = $1
                              AND NOT EXISTS (SELECT 1 FROM phylo.node x WHERE x.tree_id = r.tree_id AND upper(x.name) = upper(r.name))`, [treeId]);
  return new Set(r.rows.map(x => x.n));
}
/** nodes of a parsed source without the removed branches; their sub-branches hang on the nearest kept ancestor */
export function pruneRemoved(nodes, removed) {
  if (!removed?.size) return { nodes, skipped: [] };
  const byName = new Map(nodes.map(n => [n.name, n]));
  const out = x => x != null && removed.has(String(x).toUpperCase());
  const up = x => { while (out(x)) x = byName.get(x)?.parent ?? null; return x; };
  return { nodes: nodes.filter(n => !out(n.name)).map(n => (out(n.parent) ? { ...n, parent: up(n.parent) } : n)),
           skipped: nodes.filter(n => out(n.name)).map(n => n.name) };
}
