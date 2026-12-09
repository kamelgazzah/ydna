import { Router } from "express";
import crypto from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "./auth.js";
import { pool } from "./db.js";
import { requireUser } from "./roles.js";
import { familiesFor, familyPayload } from "./tree/routes.js";
import { treesFor, phyloPayload, publicMap } from "./phylo/routes.js";
import { notify, notifyAdmins } from "./signup.js";
import { clientIp } from "./client-ip.js";
import { appIsLocal, isExcludedIp } from "./visits.js";
import { config } from "./config.js";

// V0.6.14 — shared views. A member saves the exact display of a family tree or of a Y-SNP tree (view, scope,
// selection, open branches, zoom and position, display options) and gets a short link /tree/s/<id> or /ysnp/s/<id>.
// Only the display state is stored, never tree data: whoever opens the link must be signed in AND allowed to see that
// tree (checked again on every opening); the page then shows that state read-only. Links do not expire; their author
// (or the admin) can delete them.
export async function migrateShares() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_share (
      id          TEXT PRIMARY KEY,
      kind        TEXT NOT NULL CHECK (kind IN ('tree', 'phylo')),
      target      TEXT NOT NULL,                 -- family slug or Y-SNP tree slug
      state       JSONB NOT NULL,
      label       TEXT,
      created_by  TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      opened      INTEGER NOT NULL DEFAULT 0,
      last_opened TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS app_share_owner ON app_share (created_by, kind, target);

    -- V0.6.14 (2) public links: only the admin makes a link public; anybody can then open it without an account,
    -- read-only and without the menu (persons hidden from members stay masked, no notes nor photos, no Y-SNP sample)
    ALTER TABLE app_share ADD COLUMN IF NOT EXISTS public    BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE app_share ADD COLUMN IF NOT EXISTS public_by TEXT REFERENCES "user"(id) ON DELETE SET NULL;
    ALTER TABLE app_share ADD COLUMN IF NOT EXISTS public_at TIMESTAMPTZ;

    -- comments on a public link: published only once the link's author or the admin approved them
    CREATE TABLE IF NOT EXISTS app_share_comment (
      id          BIGSERIAL PRIMARY KEY,
      share_id    TEXT NOT NULL REFERENCES app_share(id) ON DELETE CASCADE,
      user_id     TEXT REFERENCES "user"(id) ON DELETE SET NULL,
      name        TEXT NOT NULL,
      email       TEXT,                          -- optional, never shown: lets the author answer
      body        TEXT NOT NULL,
      status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      reviewed_by TEXT REFERENCES "user"(id) ON DELETE SET NULL,
      reviewed_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS app_share_comment_share ON app_share_comment (share_id, status, created_at);

    -- V0.6.14 (3): the admin can cancel a link (it no longer opens; kept with its log) and re-activate it
    ALTER TABLE app_share ADD COLUMN IF NOT EXISTS revoked_at TIMESTAMPTZ;
    ALTER TABLE app_share ADD COLUMN IF NOT EXISTS revoked_by TEXT REFERENCES "user"(id) ON DELETE SET NULL;

    -- consultation log of every link: date, IP, account if signed in (admins and local copies not recorded);
    -- purged with the visits (same retention, announced on the privacy page)
    CREATE TABLE IF NOT EXISTS app_share_view (
      id        BIGSERIAL PRIMARY KEY,
      share_id  TEXT NOT NULL REFERENCES app_share(id) ON DELETE CASCADE,
      at        TIMESTAMPTZ NOT NULL DEFAULT now(),
      ip        TEXT,
      user_id   TEXT REFERENCES "user"(id) ON DELETE SET NULL,
      via       TEXT NOT NULL CHECK (via IN ('private', 'public'))
    );
    CREATE INDEX IF NOT EXISTS app_share_view_share ON app_share_view (share_id, at DESC);
  `);
}

const MAX_STATE = 200 * 1024;            // bytes of JSON

/** One consultation of a link (not the admin's, not a local copy) */
async function logView(req, s, user, via) {
  await pool.query(`UPDATE app_share SET opened = opened + 1, last_opened = now() WHERE id = $1`, [s.id]);
  if (user?.role === "admin" || appIsLocal(req) || await isExcludedIp(clientIp(req))) return;   // V0.7.5: admin's IPs
  await pool.query(`INSERT INTO app_share_view (share_id, ip, user_id, via) VALUES ($1, $2, $3, $4)`,
    [s.id, String(clientIp(req) || "").slice(0, 45) || null, user?.id || null, via]);
}
const revokedError = () => new Bad(410, "Ce lien de partage a été annulé");
const isAdmin = u => u.role === "admin";
export class Bad extends Error { constructor(status, msg) { super(msg); this.status = status; } }

/** May this user see that tree? Returns its display name, or throws 403 */
async function allowed(user, kind, target) {
  if (kind === "tree") {
    const f = (await familiesFor(user)).find(x => x.slug === target);
    if (!f) throw new Bad(403, "Accès à cet arbre non accordé");
    return { nameLat: f.nameLat || f.slug, nameAr: f.nameAr || null };
  }
  if (kind === "phylo") {
    const t = (await treesFor(user)).find(x => x.slug === target);
    if (!t) throw new Bad(403, "Accès à cet arbre non accordé");
    return { nameLat: t.root, nameAr: null };
  }
  throw new Bad(400, "Type d’arbre inconnu");
}

export const wrap = fn => async (req, res) => {
  try { await fn(req, res); } catch (e) {
    if (e instanceof Bad) return res.status(e.status).json({ error: e.message });
    console.error(e); res.status(500).json({ error: "server error" });
  }
};

// answers about a link change (cancelled, re-activated, made private): never kept by the browser
const noStore = (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); };

export const shares = Router();
shares.use("/shares", noStore, requireUser);

/** POST /api/shares { kind, target, state, label? } → { id } */
export const createShareHandler = wrap(async (req, res) => {
  const { kind, target, state } = req.body || {};
  const label = typeof req.body?.label === "string" ? req.body.label.trim().slice(0, 120) || null : null;
  if (typeof target !== "string" || !target || target.length > 120) throw new Bad(400, "Arbre manquant");
  if (!state || typeof state !== "object" || Array.isArray(state)) throw new Bad(400, "État d’affichage manquant");
  if (JSON.stringify(state).length > MAX_STATE) throw new Bad(400, "État d’affichage trop volumineux");
  await allowed(req.user, kind, target);
  const id = crypto.randomBytes(9).toString("base64url");           // 12 characters, ~72 bits
  await pool.query(`INSERT INTO app_share (id, kind, target, state, label, created_by) VALUES ($1, $2, $3, $4, $5, $6)`,
    [id, kind, target, state, label, req.user.id]);
  res.status(201).json({ id });
});

/** GET /api/shares/:id → { id, kind, target, state, label, by, at, tree } (signed in + access to the tree) */
shares.get("/shares/:id", wrap(async (req, res) => {
  if (!/^[\w-]{6,40}$/.test(req.params.id)) throw new Bad(404, "Lien de partage introuvable");
  const r = await pool.query(`SELECT s.*, u.name AS by_name FROM app_share s LEFT JOIN "user" u ON u.id = s.created_by WHERE s.id = $1`, [req.params.id]);
  const s = r.rows[0];
  if (!s) throw new Bad(404, "Lien de partage introuvable ou supprimé");
  if (s.revoked_at) throw revokedError();
  const tree = await allowed(req.user, s.kind, s.target);
  await logView(req, s, req.user, "private");
  res.json({ id: s.id, kind: s.kind, target: s.target, state: s.state, label: s.label, by: s.by_name, at: s.created_at, tree,
             mine: s.created_by === req.user.id, public: s.public, moderator: s.created_by === req.user.id || isAdmin(req.user) });
}));

/** GET /api/shares?kind=&target= → my links for that tree (admin: everybody's) */
shares.get("/shares", wrap(async (req, res) => {
  const { kind, target } = req.query;
  const all = isAdmin(req.user);
  const r = await pool.query(`
    SELECT s.id, s.kind, s.target, s.label, s.created_at AS at, s.opened, s.last_opened AS "lastOpened", u.name AS by, s.created_by = $1 AS mine,
           s.public, s.revoked_at AS "revokedAt", (SELECT count(*)::int FROM app_share_comment c WHERE c.share_id = s.id AND c.status = 'pending') AS pending
      FROM app_share s LEFT JOIN "user" u ON u.id = s.created_by
     WHERE ($2 OR s.created_by = $1) AND ($3::text IS NULL OR s.kind = $3) AND ($4::text IS NULL OR s.target = $4)
     ORDER BY s.created_at DESC LIMIT 100`, [req.user.id, all, kind || null, target || null]);
  res.json({ shares: r.rows });
}));

/** DELETE /api/shares/:id — its author or the admin */
shares.delete("/shares/:id", wrap(async (req, res) => {
  const r = await pool.query(`DELETE FROM app_share WHERE id = $1 AND (created_by = $2 OR $3) RETURNING id`, [req.params.id, req.user.id, isAdmin(req.user)]);
  if (!r.rowCount) throw new Bad(404, "Lien de partage introuvable");
  res.json({ ok: true });
}));

/** PATCH /api/shares/:id { public, confirm } — the admin only. Making a family tree public needs confirm: the names shown
 *  become visible to anybody holding the link. */
shares.patch("/shares/:id", wrap(async (req, res) => {
  if (!isAdmin(req.user)) throw new Bad(403, "Seul l’administrateur peut rendre un lien public");
  const pub = req.body?.public === true;
  const s = (await pool.query(`SELECT kind FROM app_share WHERE id = $1`, [req.params.id])).rows[0];
  if (!s) throw new Bad(404, "Lien de partage introuvable");
  if (pub && s.kind === "tree" && req.body?.confirm !== true) throw new Bad(400, "Confirmez pouvoir rendre publics les noms affichés");
  await pool.query(`UPDATE app_share SET public = $2, public_by = CASE WHEN $2 THEN $3 ELSE public_by END, public_at = CASE WHEN $2 THEN now() ELSE public_at END WHERE id = $1`,
    [req.params.id, pub, req.user.id]);
  res.json({ ok: true, public: pub });
}));

const commentOut = (c, full) => ({ id: c.id, name: c.name, body: c.body, at: c.created_at, member: Boolean(c.user_id),
  ...(full ? { status: c.status, email: c.email || null, reviewedAt: c.reviewed_at } : {}) });

/** The share, if this user may moderate its comments (its author or the admin) */
async function moderated(user, id) {
  const s = (await pool.query(`SELECT id, created_by FROM app_share WHERE id = $1`, [id])).rows[0];
  if (!s || !(s.created_by === user.id || isAdmin(user))) throw new Bad(404, "Lien de partage introuvable");
  return s;
}

/** GET /api/shares/:id/comments — every comment, any status (author of the link or admin) */
shares.get("/shares/:id/comments", wrap(async (req, res) => {
  await moderated(req.user, req.params.id);
  const r = await pool.query(`SELECT * FROM app_share_comment WHERE share_id = $1 ORDER BY created_at DESC LIMIT 500`, [req.params.id]);
  res.json({ comments: r.rows.map(c => commentOut(c, true)) });
}));

/** PATCH /api/shares/:id/comments/:cid { status: approved | rejected | pending } */
shares.patch("/shares/:id/comments/:cid", wrap(async (req, res) => {
  await moderated(req.user, req.params.id);
  const status = req.body?.status;
  if (!["approved", "rejected", "pending"].includes(status)) throw new Bad(400, "Statut inconnu");
  const r = await pool.query(`UPDATE app_share_comment SET status = $3, reviewed_by = $4, reviewed_at = now() WHERE id = $2 AND share_id = $1 RETURNING id`,
    [req.params.id, Number(req.params.cid) || 0, status, req.user.id]);
  if (!r.rowCount) throw new Bad(404, "Commentaire introuvable");
  res.json({ ok: true });
}));

/** DELETE /api/shares/:id/comments/:cid */
shares.delete("/shares/:id/comments/:cid", wrap(async (req, res) => {
  await moderated(req.user, req.params.id);
  const r = await pool.query(`DELETE FROM app_share_comment WHERE id = $2 AND share_id = $1 RETURNING id`, [req.params.id, Number(req.params.cid) || 0]);
  if (!r.rowCount) throw new Bad(404, "Commentaire introuvable");
  res.json({ ok: true });
}));

// ---------------------------------------------------------------------------------------------------------------
// Public (no account): a link the admin made public — the tree data comes with the display state, prepared as for
// a member without any right (see familyPayload / phyloPayload with user = null). Private links answer 404 here.
// ---------------------------------------------------------------------------------------------------------------
export const sharesPublic = Router();
sharesPublic.use("/public/shares", noStore);

async function publicShare(id) {
  if (!/^[\w-]{6,40}$/.test(id)) throw new Bad(404, "Lien de partage introuvable");
  const s = (await pool.query(`SELECT s.*, u.name AS by_name FROM app_share s LEFT JOIN "user" u ON u.id = s.created_by WHERE s.id = $1`, [id])).rows[0];
  if (s?.revoked_at) throw revokedError();
  if (!s?.public) throw new Bad(404, "Lien de partage introuvable ou supprimé");
  return s;
}

export async function optionalUser(req) {
  try { return (await auth.api.getSession({ headers: fromNodeHeaders(req.headers) }))?.user || null; } catch { return null; }
}

/** GET /api/public/shares/:id → { …share, public: true, data } */
sharesPublic.get("/public/shares/:id", wrap(async (req, res) => {
  const s = await publicShare(req.params.id);
  let data, tree;
  if (s.kind === "tree") {
    const fam = (await pool.query(`SELECT f.id, f.slug, f.name_ar AS "nameAr", f.name_lat AS "nameLat",
        (SELECT count(*)::int FROM tree.family_person fp WHERE fp.family_id = f.id) AS persons FROM tree.family f WHERE f.slug = $1`, [s.target])).rows[0];
    if (!fam) throw new Bad(404, "Lien de partage introuvable ou supprimé");
    data = await familyPayload(fam, null);
    tree = { nameLat: fam.nameLat || fam.slug, nameAr: fam.nameAr || null };
  } else {
    const t = (await pool.query(`SELECT t.id, t.slug, t.root_name AS root, t.upstream, t.title, t.source, t.source_version AS version, t.license,
        t.license_url AS "licenseUrl", t.source_url AS "sourceUrl", t.repo_url AS "repoUrl", t.imported_at AS "importedAt",
        (SELECT count(*)::int FROM phylo.node n WHERE n.tree_id = t.id) AS nodes, NULL AS role FROM phylo.tree t WHERE t.slug = $1`, [s.target])).rows[0];
    if (!t) throw new Bad(404, "Lien de partage introuvable ou supprimé");
    data = await phyloPayload(t, null);
    if (s.state?.store?.["ysnp.view"] === "map") data.publicMap = await publicMap(t.id);   // V0.8.11 public map: aggregated
    tree = { nameLat: t.root, nameAr: null };
  }
  await logView(req, s, await optionalUser(req), "public");
  res.json({ id: s.id, kind: s.kind, target: s.target, state: s.state, label: s.label, by: s.by_name, at: s.created_at, tree,
             public: true, viaPublic: true, mine: false, moderator: false, data });
}));

/** A link whose comments this visitor may read and write: a public link (anybody), or a private link opened by a
 *  signed-in member allowed to see that tree (V0.6.14: « Suggérer un changement » on private links too) */
async function commentableShare(req) { return visitorShare(req.params.id, req); }

/** V0.6.17: same check, for a link given by its id (proposals of tree changes made from a shared link) */
export async function visitorShare(id, req) {
  if (!/^[\w-]{6,40}$/.test(id)) throw new Bad(404, "Lien de partage introuvable");
  const s = (await pool.query(`SELECT * FROM app_share WHERE id = $1`, [id])).rows[0];
  if (!s) throw new Bad(404, "Lien de partage introuvable ou supprimé");
  if (s.revoked_at) throw revokedError();
  const user = await optionalUser(req);
  if (!s.public) {
    if (!user) throw new Bad(404, "Lien de partage introuvable ou supprimé");
    await allowed(user, s.kind, s.target);                     // 403 when not allowed
  }
  return { s, user };
}

/** GET /api/public/shares/:id/comments → approved comments (shown to everybody opening the link) */
sharesPublic.get("/public/shares/:id/comments", wrap(async (req, res) => {
  const { s } = await commentableShare(req);
  const r = await pool.query(`SELECT * FROM app_share_comment WHERE share_id = $1 AND status = 'approved' ORDER BY created_at LIMIT 500`, [s.id]);
  res.json({ comments: r.rows.map(c => commentOut(c, false)) });
}));

export const commentLimit = rateLimit({
  windowMs: 600_000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false, skipFailedRequests: true,
  keyGenerator: req => clientIp(req),
  message: { error: "Trop de commentaires depuis cette connexion : réessayez plus tard." },
});

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** POST /api/public/shares/:id/comments { name, email?, body, website } → pending; the link's author and the admins are notified */
export const commentHandler = wrap(async (req, res) => {
  const b = req.body || {};
  if (b.website) return res.status(201).json({ ok: true, pending: true });        // honeypot: pretend, keep nothing
  const { s, user } = await commentableShare(req);                               // cancelled, or private without access: refused
  const body = String(b.body || "").trim().slice(0, 2000);
  const name = user ? user.name : String(b.name || "").trim().slice(0, 80);
  const email = user ? null : String(b.email || "").trim().toLowerCase().slice(0, 200) || null;
  if (body.length < 2) throw new Bad(400, "Le commentaire est vide");
  if (!name) throw new Bad(400, "Indiquez votre nom");
  if (email && !EMAIL.test(email)) throw new Bad(400, "Adresse e-mail invalide");
  const c = (await pool.query(`INSERT INTO app_share_comment (share_id, user_id, name, email, body) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [s.id, user?.id || null, name, email, body])).rows[0];
  const data = { shareId: s.id, kind: s.kind, target: s.target, label: s.label, name, commentId: c.id };
  const admins = await notifyAdmins("share-comment", data);
  if (!admins.some(a => a.id === s.created_by)) await notify(s.created_by, "share-comment", data);
  res.status(201).json({ ok: true, pending: true });
});

// ---------------------------------------------------------------------------------------------------------------
// V0.6.14 (3) — Administration → Partages: every link (family trees and Y-SNP trees, public and private), its
// consultation log, cancel / re-activate.
// ---------------------------------------------------------------------------------------------------------------
export const sharesAdmin = Router();
sharesAdmin.use("/admin/shares", requireUser, (req, res, next) => (isAdmin(req.user) ? next() : res.status(403).json({ error: "forbidden" })));

/** GET /api/admin/shares → every link with its counts */
sharesAdmin.get("/admin/shares", wrap(async (_req, res) => {
  const r = await pool.query(`
    SELECT s.id, s.kind, s.target, s.label, s.public, s.created_at AS at, s.revoked_at AS "revokedAt", ru.name AS "revokedBy",
           u.name AS by, u.email AS "byEmail", s.opened, s.last_opened AS "lastOpened",
           coalesce(f.name_lat, t.root_name, s.target) AS "treeName",
           (SELECT count(*)::int FROM app_share_view v WHERE v.share_id = s.id) AS views,
           (SELECT count(DISTINCT coalesce(v.user_id, v.ip))::int FROM app_share_view v WHERE v.share_id = s.id) AS visitors,
           (SELECT max(v.at) FROM app_share_view v WHERE v.share_id = s.id) AS "lastView",
           (SELECT count(*)::int FROM app_share_comment c WHERE c.share_id = s.id AND c.status = 'pending') AS pending,
           (SELECT count(*)::int FROM app_share_comment c WHERE c.share_id = s.id AND c.status = 'approved') AS approved
      FROM app_share s
      LEFT JOIN "user" u ON u.id = s.created_by LEFT JOIN "user" ru ON ru.id = s.revoked_by
      LEFT JOIN tree.family f ON s.kind = 'tree' AND f.slug = s.target
      LEFT JOIN phylo.tree t ON s.kind = 'phylo' AND t.slug = s.target
     ORDER BY s.created_at DESC LIMIT 1000`);
  res.json({ shares: r.rows, retentionDays: config.visitRetentionDays });
}));

/** GET /api/admin/shares/:id/views → consultation log (500 latest) */
sharesAdmin.get("/admin/shares/:id/views", wrap(async (req, res) => {
  const r = await pool.query(`
    SELECT v.id, v.at, v.ip, v.via, c.country, u.name AS "userName", u.email AS "userEmail"
      FROM app_share_view v LEFT JOIN ip_country c ON c.ip = v.ip LEFT JOIN "user" u ON u.id = v.user_id
     WHERE v.share_id = $1 ORDER BY v.at DESC LIMIT 500`, [req.params.id]);
  res.json({ views: r.rows });
}));

/** PATCH /api/admin/shares/:id { revoked: true | false } — cancel a link (it no longer opens) or re-activate it */
sharesAdmin.patch("/admin/shares/:id", wrap(async (req, res) => {
  const revoked = req.body?.revoked === true;
  const r = await pool.query(`UPDATE app_share SET revoked_at = CASE WHEN $2 THEN now() ELSE NULL END, revoked_by = CASE WHEN $2 THEN $3 ELSE NULL END
     WHERE id = $1 RETURNING id`, [req.params.id, revoked, req.user.id]);
  if (!r.rowCount) throw new Bad(404, "Lien de partage introuvable");
  res.json({ ok: true, revoked });
}));

/** Consultation log: same retention as the visits */
export async function purgeOldShareViews() {
  const r = await pool.query("DELETE FROM app_share_view WHERE at < now() - make_interval(days => $1)", [config.visitRetentionDays]);
  if (r.rowCount) console.log(`Purged ${r.rowCount} old shared-link consultations`);
}
