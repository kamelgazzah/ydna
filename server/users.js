import { Router } from "express";
import { auth, ROLES, pendingInvites, deliveries, hasPassword } from "./auth.js";
import { pool } from "./db.js";

// Admin user management (mounted under /api/admin, admin role already checked).
export const users = Router();

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SET_PASSWORD_PAGE = "/set-password";

async function listUsers(id) {
  const r = await pool.query(`
    SELECT u.id, u.name, u.email, u.role, u.disabled, u.status AS "signupStatus", u.lang, u."emailVerified" AS "emailVerified", u."createdAt" AS "createdAt",
           EXISTS (SELECT 1 FROM account a WHERE a."userId" = u.id AND a."providerId" = 'credential' AND a.password IS NOT NULL) AS "hasPassword",
           (SELECT max(s."createdAt") FROM session s WHERE s."userId" = u.id) AS "lastLogin"
      FROM "user" u
     ${id ? "WHERE u.id = $1" : ""}
     ORDER BY u."createdAt" DESC`, id ? [id] : []);
  return r.rows.map(u => ({ ...u, status: u.disabled ? "disabled" : u.signupStatus === "pending" ? "pending"
    : u.signupStatus === "rejected" ? "rejected" : u.hasPassword ? "active" : "invited" }));
}

/** Ask Better Auth for a "set / reset password" link and e-mail it; report what happened. */
async function sendPasswordLink(email) {
  deliveries.delete(email);
  await auth.api.requestPasswordReset({ body: { email, redirectTo: SET_PASSWORD_PAGE } });
  const d = deliveries.get(email) || { sent: false, error: "Lien non généré" };
  deliveries.delete(email);
  // The link is returned to the admin only when the e-mail could not be sent, so it can be passed on manually.
  return { sent: d.sent, error: d.error, link: d.sent ? undefined : d.url || undefined, kind: d.kind };
}

users.get("/users", async (_req, res) => res.json({ users: await listUsers(), roles: ROLES }));

users.post("/users", async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const name = String(req.body?.name || "").trim().slice(0, 100);
  const role = ROLES.includes(req.body?.role) ? req.body.role : "user";
  if (!EMAIL.test(email)) return res.status(400).json({ error: "Adresse e-mail invalide" });
  if (!name) return res.status(400).json({ error: "Nom requis" });
  const exists = await pool.query(`SELECT 1 FROM "user" WHERE lower(email) = $1`, [email]);
  if (exists.rowCount) return res.status(409).json({ error: "Un compte existe déjà avec cette adresse" });

  pendingInvites.set(email, { role, invitedBy: req.user.name || req.user.email });
  try {
    const ctx = await auth.$context;
    const user = await ctx.internalAdapter.createUser({ email, name, emailVerified: false });
    const delivery = await sendPasswordLink(email);
    const [created] = await listUsers(user.id);
    res.status(201).json({ user: created, delivery });
  } finally {
    pendingInvites.delete(email);
  }
});

users.post("/users/:id/send-link", async (req, res) => {
  const [u] = await listUsers(req.params.id);
  if (!u) return res.status(404).json({ error: "Compte introuvable" });
  if (u.disabled) return res.status(400).json({ error: "Compte désactivé : réactivez-le d’abord" });
  res.json({ delivery: await sendPasswordLink(u.email.toLowerCase()) });
});

users.patch("/users/:id", async (req, res) => {
  const [u] = await listUsers(req.params.id);
  if (!u) return res.status(404).json({ error: "Compte introuvable" });
  const self = u.id === req.user.id;
  const sets = [], vals = [];
  if (req.body.name !== undefined) {
    const name = String(req.body.name).trim().slice(0, 100);
    if (!name) return res.status(400).json({ error: "Nom requis" });
    vals.push(name); sets.push(`name = $${vals.length}`);
  }
  if (req.body.role !== undefined) {
    if (!ROLES.includes(req.body.role)) return res.status(400).json({ error: "Rôle inconnu" });
    if (self && req.body.role !== "admin") return res.status(400).json({ error: "Vous ne pouvez pas retirer votre propre rôle d’administrateur" });
    vals.push(req.body.role); sets.push(`role = $${vals.length}`);
  }
  if (req.body.disabled !== undefined) {
    if (self) return res.status(400).json({ error: "Vous ne pouvez pas désactiver votre propre compte" });
    vals.push(Boolean(req.body.disabled)); sets.push(`disabled = $${vals.length}`);
  }
  if (!sets.length) return res.status(400).json({ error: "Rien à modifier" });
  vals.push(u.id);
  await pool.query(`UPDATE "user" SET ${sets.join(", ")}, "updatedAt" = now() WHERE id = $${vals.length}`, vals);
  if (req.body.disabled === true) await pool.query(`DELETE FROM session WHERE "userId" = $1`, [u.id]);   // sign out now
  const [updated] = await listUsers(u.id);
  res.json({ user: updated });
});

users.delete("/users/:id", async (req, res) => {
  const [u] = await listUsers(req.params.id);
  if (!u) return res.status(404).json({ error: "Compte introuvable" });
  if (u.id === req.user.id) return res.status(400).json({ error: "Vous ne pouvez pas supprimer votre propre compte" });
  const ctx = await auth.$context;
  await ctx.internalAdapter.deleteUser(u.id);   // also removes its sessions and accounts
  res.json({ ok: true });
});

export { hasPassword };
