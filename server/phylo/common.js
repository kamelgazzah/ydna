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

