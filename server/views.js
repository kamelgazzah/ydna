import { Router } from "express";
import crypto from "node:crypto";
import { pool } from "./db.js";
import { requireUser } from "./roles.js";
import { familiesFor } from "./tree/routes.js";
import { treesFor } from "./phylo/routes.js";
import { Bad, wrap } from "./shares.js";

// V0.8.0 — saved views. Like a shared link (V0.6.14) but for oneself: a member saves the display of a family tree or
// of a Y-SNP tree (view, scope, selection, open branches, zoom and position, options) under a name, on the server, and
// opens it again later, on any device. Only display settings are kept (ids of persons / branches), never tree data.
// Each member lists only his own views (the admin does not list the others'); a view's address can be shared (V0.8.1). Access to the tree is checked again on
// every opening; persons or branches deleted since are ignored by the page and counted (« missing ») for a warning.
export async function migrateViews() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_view (
      id          TEXT PRIMARY KEY,
      user_id     TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      kind        TEXT NOT NULL CHECK (kind IN ('tree', 'phylo')),
      target      TEXT NOT NULL,                 -- family slug or Y-SNP tree slug
      name        TEXT NOT NULL,
      note        TEXT,
      state       JSONB NOT NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      opened_at   TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS app_view_owner ON app_view (user_id, kind, target);
  `);
}

export const MAX_VIEWS = 50;                 // per member and per tree
const MAX_STATE = 200 * 1024;                // bytes of JSON (same as a shared link)
const KINDS = ["tree", "phylo"];

const cleanName = v => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 80) : "");
// V0.8.1: two views of one tree never share a name (case and spaces ignored) — « replace » is an update of the existing one
// (names are stored cleaned by cleanName: single spaces, trimmed)
async function nameTaken(userId, kind, target, name, exceptId = null) {
  const r = await pool.query(`SELECT id FROM app_view WHERE user_id = $1 AND kind = $2 AND target = $3 AND lower(name) = lower($4) AND id IS DISTINCT FROM $5 LIMIT 1`,
    [userId, kind, target, name, exceptId]);
  return r.rows[0]?.id || null;
}
const takenError = () => new Bad(409, "Une vue porte déjà ce nom");
const cleanNote = v => (typeof v === "string" ? v.trim().slice(0, 300) || null : null);
function checkState(state) {
  if (!state || typeof state !== "object" || Array.isArray(state) || !state.store || typeof state.store !== "object") throw new Bad(400, "État d’affichage manquant");
  if (JSON.stringify(state).length > MAX_STATE) throw new Bad(400, "État d’affichage trop volumineux");
  for (const v of Object.values(state.store)) if (v !== null && typeof v !== "string") throw new Bad(400, "État d’affichage invalide");
}

/** Trees this user may see, as a Set of "kind:target" */
async function reachable(user) {
  const [f, t] = await Promise.all([familiesFor(user), treesFor(user)]);
  return new Set([...f.map(x => `tree:${x.slug}`), ...t.map(x => `phylo:${x.slug}`)]);
}
async function allowed(user, kind, target) {
  if (!KINDS.includes(kind)) throw new Bad(400, "Type d’arbre inconnu");
  if (typeof target !== "string" || !target || target.length > 120) throw new Bad(400, "Arbre manquant");
  if (!(await reachable(user)).has(`${kind}:${target}`)) throw new Bad(403, "Accès à cet arbre non accordé");
}

/** Ids of persons / branches named in a display state (to count those deleted since) */
function idsOf(kind, target, store) {
  const json = k => { try { return JSON.parse(store[k] || "null"); } catch { return null; } };
  const ids = new Set(), add = v => { const n = Number(v); if (Number.isInteger(n) && n > 0) ids.add(n); };
  if (kind === "tree") {
    const s = json(`tree.state.${target}`) || {};
    add(s.selected); add(s.scope?.id); (Array.isArray(s.expanded) ? s.expanded : []).forEach(add);
  } else {
    const live = json(`ysnp.live.${target}`) || {}, scope = json(`ysnp.scope.${target}`);
    add(live.sel); add(scope?.id); (Array.isArray(live.open) ? live.open : []).forEach(add);
  }
  return [...ids];
}
async function missingOf(v) {
  const ids = idsOf(v.kind, v.target, v.state?.store || {});
  if (!ids.length) return 0;
  const r = v.kind === "tree"
    ? await pool.query(`SELECT count(*)::int AS n FROM tree.person WHERE id = ANY($1::int[])`, [ids])
    : await pool.query(`SELECT count(*)::int AS n FROM phylo.node n JOIN phylo.tree t ON t.id = n.tree_id WHERE t.slug = $2 AND n.id = ANY($1::int[])`, [ids, v.target]);
  return ids.length - r.rows[0].n;
}

const out = (v, reach) => ({ id: v.id, kind: v.kind, target: v.target, name: v.name, note: v.note, at: v.created_at, updatedAt: v.updated_at,
  openedAt: v.opened_at, ...(reach ? { reachable: reach.has(`${v.kind}:${v.target}`) } : {}) });
const noStore = (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); };

export const views = Router();
views.use("/views", noStore, requireUser);

/** POST /api/views { kind, target, name, note?, state } → { id } (mounted with a 256 kB body) */
export const createViewHandler = wrap(async (req, res) => {
  const { kind, target, state } = req.body || {};
  const name = cleanName(req.body?.name);
  if (!name) throw new Bad(400, "Donnez un nom à la vue");
  checkState(state);
  await allowed(req.user, kind, target);
  const taken = await nameTaken(req.user.id, kind, target, name);
  if (taken) throw takenError(taken);
  const n = (await pool.query(`SELECT count(*)::int AS n FROM app_view WHERE user_id = $1 AND kind = $2 AND target = $3`, [req.user.id, kind, target])).rows[0].n;
  if (n >= MAX_VIEWS) throw new Bad(409, `${MAX_VIEWS} vues au plus par arbre : supprimez-en une`);
  const id = crypto.randomBytes(9).toString("base64url");
  await pool.query(`INSERT INTO app_view (id, user_id, kind, target, name, note, state) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, req.user.id, kind, target, name, cleanNote(req.body?.note), state]);
  res.status(201).json({ id });
});

/** PATCH /api/views/:id { name?, note?, state? } — its owner (state: « mettre à jour avec l’affichage actuel ») */
export const updateViewHandler = wrap(async (req, res) => {
  const v = (await pool.query(`SELECT * FROM app_view WHERE id = $1 AND user_id = $2`, [req.params.id, req.user.id])).rows[0];
  if (!v) throw new Bad(404, "Vue introuvable");
  const b = req.body || {};
  const name = "name" in b ? cleanName(b.name) : v.name;
  if (!name) throw new Bad(400, "Donnez un nom à la vue");
  const taken = name !== v.name && await nameTaken(req.user.id, v.kind, v.target, name, v.id);
  if (taken) throw takenError(taken);
  const note = "note" in b ? cleanNote(b.note) : v.note;
  let state = v.state;
  if ("state" in b) { checkState(b.state); await allowed(req.user, v.kind, v.target); state = b.state; }
  await pool.query(`UPDATE app_view SET name = $2, note = $3, state = $4, updated_at = now() WHERE id = $1`, [v.id, name, note, state]);
  res.json({ ok: true });
});

/** GET /api/views?kind=&target= → my views (most recent first), each marked reachable or not */
views.get("/views", wrap(async (req, res) => {
  const kind = KINDS.includes(req.query.kind) ? req.query.kind : null, target = typeof req.query.target === "string" && req.query.target ? req.query.target : null;
  const r = await pool.query(`
    SELECT id, kind, target, name, note, created_at, updated_at, opened_at FROM app_view
     WHERE user_id = $1 AND ($2::text IS NULL OR kind = $2) AND ($3::text IS NULL OR target = $3)
     ORDER BY greatest(updated_at, coalesce(opened_at, updated_at)) DESC LIMIT 500`, [req.user.id, kind, target]);
  const reach = await reachable(req.user);
  res.json({ views: r.rows.map(v => out(v, reach)), max: MAX_VIEWS });
}));

/** GET /api/views/:id → the view with its state (owner + access to the tree) and the number of persons / branches gone */
// V0.8.1: a view has a unique address (/tree?f=…&view=<id>, /ysnp/<tree>?view=<id>) that can be shared: any signed-in
// member allowed to see that tree opens it (read-only for him: he may keep a copy under his own name); only its
// author lists, renames, updates or deletes it.
views.get("/views/:id", wrap(async (req, res) => {
  if (!/^[\w-]{6,40}$/.test(req.params.id)) throw new Bad(404, "Vue introuvable");
  const v = (await pool.query(`SELECT v.*, u.name AS author FROM app_view v LEFT JOIN "user" u ON u.id = v.user_id WHERE v.id = $1`, [req.params.id])).rows[0];
  if (!v) throw new Bad(404, "Vue introuvable ou supprimée");
  await allowed(req.user, v.kind, v.target);
  const mine = v.user_id === req.user.id;
  if (mine) await pool.query(`UPDATE app_view SET opened_at = now() WHERE id = $1`, [v.id]);
  res.json({ ...out(v), state: v.state, missing: await missingOf(v), mine, author: mine ? null : v.author || null });
}));

/** DELETE /api/views/:id — its owner */
views.delete("/views/:id", wrap(async (req, res) => {
  const r = await pool.query(`DELETE FROM app_view WHERE id = $1 AND user_id = $2 RETURNING id`, [req.params.id, req.user.id]);
  if (!r.rowCount) throw new Bad(404, "Vue introuvable");
  res.json({ ok: true });
}));
