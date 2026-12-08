import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { pool } from "./db.js";
import { requireUser } from "./roles.js";
import { familiesFor } from "./tree/routes.js";
import { cleanArabic } from "./tree/translit.js";
import { notify, notifyAdmins } from "./signup.js";
import { clientIp } from "./client-ip.js";
import { Bad, wrap, optionalUser, visitorShare } from "./shares.js";

// V0.6.17 — proposals of changes to a family tree. A member (in the app or on a private link) or a visitor of a
// public link proposes to add a child, correct a person, add an information or remove a person. Nothing changes in
// the tree: the proposal waits in tree.proposal until the admin approves it; the admin's page then applies it with
// the usual admin routes (same checks, same change log) and marks it approved. Only its author and the admin see it.
export async function migrateProposals() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS tree.proposal (
      id            BIGSERIAL PRIMARY KEY,
      family_id     INT NOT NULL REFERENCES tree.family(id) ON DELETE CASCADE,
      person_id     INT REFERENCES tree.person(id) ON DELETE SET NULL,   -- the person concerned (the father for « add »)
      person_label  TEXT,                                                -- his lineage when proposed (kept if deleted)
      kind          TEXT NOT NULL CHECK (kind IN ('add', 'edit', 'info', 'delete')),
      data          JSONB NOT NULL,                                      -- the proposed values
      before        JSONB,                                               -- the person's values when proposed
      person_updated_at TIMESTAMPTZ,                                     -- to warn the admin if the card changed since
      source        TEXT,                                                -- « Comment le savez-vous ? »
      user_id       TEXT REFERENCES "user"(id) ON DELETE SET NULL,
      name          TEXT NOT NULL,
      email         TEXT,                                                -- visitors without an account (never shown to others)
      share_id      TEXT REFERENCES app_share(id) ON DELETE SET NULL,    -- the shared link it came from
      status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'info', 'approved', 'rejected')),
      admin_note    TEXT,
      reply         TEXT,                                                -- the author's answer to « précision demandée »
      result_person_id INT,
      reviewed_by   TEXT REFERENCES "user"(id) ON DELETE SET NULL,
      reviewed_at   TIMESTAMPTZ,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS proposal_status ON tree.proposal (status, created_at);
    CREATE INDEX IF NOT EXISTS proposal_user ON tree.proposal (user_id, created_at);
  `);
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LIVING = ["unknown", "living", "deceased"];
const REASONS = ["duplicate", "notexist", "wrongparent", "other"];
const txt = (v, max = 200) => String(v ?? "").trim().slice(0, max);
const year = v => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0 || n >= 2200) throw new Bad(400, "Année invalide");
  return n;
};

/** Keeps only the fields allowed for that kind of proposal; throws when nothing useful is left */
function readData(kind, b = {}) {
  const d = {};
  const names = () => {
    if (b.nameAr !== undefined) d.nameAr = cleanArabic(b.nameAr).slice(0, 200) || null;
    if (b.nameLat !== undefined) d.nameLat = txt(b.nameLat) || null;
  };
  const facts = () => {
    if (b.gender !== undefined) { if (!["M", "F"].includes(b.gender)) throw new Bad(400, "Genre invalide"); d.gender = b.gender; }
    if (b.living !== undefined) { if (!LIVING.includes(b.living)) throw new Bad(400, "Statut vivant/décédé invalide"); d.living = b.living; }
    for (const k of ["birthYear", "deathYear"]) if (b[k] !== undefined && b[k] !== "") d[k] = year(b[k]);
  };
  if (kind === "add") {
    names(); facts();
    if (b.motherName !== undefined) d.motherName = txt(b.motherName) || null;
    if (!d.nameAr && !d.nameLat) throw new Bad(400, "Indiquez le prénom (en arabe ou en latin)");
    if (!d.gender) throw new Bad(400, "Indiquez s’il s’agit d’un fils ou d’une fille");
  } else if (kind === "edit") {
    names(); facts();
    if (!Object.values(d).some(v => v !== null && v !== undefined)) throw new Bad(400, "Rien à modifier");
  } else if (kind === "info") {
    facts();
    if (b.text !== undefined) d.text = txt(b.text, 2000) || null;
    if (!Object.values(d).some(v => v !== null && v !== undefined)) throw new Bad(400, "Ajoutez au moins une information");
  } else if (kind === "delete") {
    if (!REASONS.includes(b.reason)) throw new Bad(400, "Choisissez le motif");
    d.reason = b.reason;
    d.text = txt(b.text, 1000) || null;
  } else throw new Bad(400, "Type de proposition inconnu");
  return d;
}

/** « Hedi ben Mohamed ben Hassen » — the person and three ancestors */
async function lineageLabel(id) {
  const r = await pool.query(`
    WITH RECURSIVE up AS (
      SELECT id, father_id, first_name_lat, first_name_ar, 0 AS depth FROM tree.person WHERE id = $1
      UNION ALL SELECT p.id, p.father_id, p.first_name_lat, p.first_name_ar, up.depth + 1 FROM tree.person p JOIN up ON p.id = up.father_id WHERE up.depth < 3
    ) SELECT first_name_lat, first_name_ar FROM up ORDER BY depth`, [id]);
  return r.rows.map(x => x.first_name_lat || x.first_name_ar).join(" ben ");
}
const snapshot = p => ({ nameAr: p.first_name_ar, nameLat: p.first_name_lat, gender: p.gender, living: p.living,
                         birthYear: p.birth_year, deathYear: p.death_year, notes: p.notes, motherName: p.mother_name_lat || p.mother_name_ar || null });

export const proposalLimit = rateLimit({
  windowMs: 600_000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false, skipFailedRequests: true,
  keyGenerator: req => clientIp(req),
  message: { error: "Trop de propositions depuis cette connexion : réessayez plus tard." },
});

/** POST /api/proposals { family, personId, kind, data, source, share?, name?, email?, website } → pending */
export const proposalHandler = wrap(async (req, res) => {
  const b = req.body || {};
  if (b.website) return res.status(201).json({ ok: true });                  // honeypot: pretend, keep nothing
  const fam = (await pool.query(`SELECT id, slug FROM tree.family WHERE slug = $1`, [txt(b.family, 80)])).rows[0];
  if (!fam) throw new Bad(404, "Famille introuvable");
  let user, shareId = null;
  if (b.share) {
    // from a shared link: a public link (anybody) or a private one opened by an allowed member — of THIS family
    const { s, user: u } = await visitorShare(txt(b.share, 40), req);
    if (s.kind !== "tree" || s.target !== fam.slug) throw new Bad(400, "Ce lien ne montre pas cet arbre");
    user = u; shareId = s.id;
  } else {
    user = await optionalUser(req);
    if (!user) throw new Bad(401, "Connectez-vous pour proposer un changement");
    if (!(await familiesFor(user)).some(f => f.id === fam.id)) throw new Bad(403, "Accès à cet arbre non accordé");
  }
  const kind = txt(b.kind, 10);
  const p = (await pool.query(`
    SELECT p.* FROM tree.person p JOIN tree.family_person fp ON fp.person_id = p.id AND fp.family_id = $2 WHERE p.id = $1`,
    [Number(b.personId) || 0, fam.id])).rows[0];
  if (!p || (p.hidden_from_members && user?.role !== "admin")) throw new Bad(404, "Personne introuvable");
  if (kind === "add" && p.gender === "F") throw new Bad(400, "Dans cet arbre, un enfant est ajouté sous son père");
  const data = readData(kind, b.data);
  const name = user ? user.name : txt(b.name, 80);
  const email = user ? null : txt(b.email, 200).toLowerCase();
  if (!name) throw new Bad(400, "Indiquez votre nom");
  if (!user && !EMAIL.test(email)) throw new Bad(400, "Indiquez une adresse e-mail valide");
  const label = await lineageLabel(p.id);
  const r = (await pool.query(`
    INSERT INTO tree.proposal (family_id, person_id, person_label, kind, data, before, person_updated_at, source, user_id, name, email, share_id)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
    [fam.id, p.id, label, kind, data, snapshot(p), p.updated_at, txt(b.source, 1000) || null, user?.id || null, name, email || null, shareId])).rows[0];
  await notifyAdmins("tree-proposal", { proposalId: Number(r.id), kind, family: fam.slug, person: label, name });
  res.status(201).json({ ok: true, id: Number(r.id) });
});

const out = (r, admin) => {
  const o = { id: Number(r.id), family: r.family, familyName: r.family_name, personId: r.person_id, person: r.person_label, kind: r.kind,
    data: r.data, before: r.before, source: r.source, status: r.status, note: r.admin_note, reply: r.reply, at: r.created_at,
    reviewedAt: r.reviewed_at, resultPersonId: r.result_person_id };
  if (admin) Object.assign(o, { name: r.name, email: r.email, userId: r.user_id, share: r.share_id, shareLabel: r.share_label,
    changedSince: Boolean(r.current_updated_at && r.person_updated_at && new Date(r.current_updated_at) > new Date(r.person_updated_at)),
    current: r.current, reviewedBy: r.reviewed_by_name });
  return o;
};
const SELECT = `
  SELECT pr.*, f.slug AS family, coalesce(f.name_lat, f.slug) AS family_name, s.label AS share_label, u.name AS reviewed_by_name,
         p.updated_at AS current_updated_at,
         CASE WHEN p.id IS NULL THEN NULL ELSE jsonb_build_object('nameAr', p.first_name_ar, 'nameLat', p.first_name_lat, 'gender', p.gender,
           'living', p.living, 'birthYear', p.birth_year, 'deathYear', p.death_year, 'notes', p.notes,
           'motherName', coalesce(p.mother_name_lat, p.mother_name_ar)) END AS current
    FROM tree.proposal pr JOIN tree.family f ON f.id = pr.family_id
    LEFT JOIN tree.person p ON p.id = pr.person_id LEFT JOIN app_share s ON s.id = pr.share_id LEFT JOIN "user" u ON u.id = pr.reviewed_by`;

// ---- the author: « Mon espace → Mes propositions » ----
export const proposals = Router();
proposals.use("/me/proposals", requireUser);
proposals.get("/me/proposals", wrap(async (req, res) => {
  const r = await pool.query(`${SELECT} WHERE pr.user_id = $1 ORDER BY pr.created_at DESC LIMIT 200`, [req.user.id]);
  res.json({ proposals: r.rows.map(x => out(x, false)) });
}));
/** PATCH /api/me/proposals/:id { reply } — answer the admin's question: the proposal is pending again */
proposals.patch("/me/proposals/:id", wrap(async (req, res) => {
  const reply = txt(req.body?.reply, 1000);
  if (reply.length < 2) throw new Bad(400, "La réponse est vide");
  const r = (await pool.query(`UPDATE tree.proposal SET reply = $3, status = 'pending', updated_at = now()
     WHERE id = $1 AND user_id = $2 AND status = 'info' RETURNING id, kind, person_label`, [Number(req.params.id) || 0, req.user.id, reply])).rows[0];
  if (!r) throw new Bad(404, "Proposition introuvable");
  await notifyAdmins("tree-proposal", { proposalId: Number(r.id), kind: r.kind, person: r.person_label, name: req.user.name, reply: true });
  res.json({ ok: true });
}));

// ---- the admin: Administration → Propositions ----
export const proposalsAdmin = Router();
proposalsAdmin.use("/admin/proposals", requireUser, (req, res, next) => (req.user.role === "admin" ? next() : res.status(403).json({ error: "forbidden" })));
proposalsAdmin.get("/admin/proposals", wrap(async (req, res) => {
  const st = String(req.query.status || "open");
  const where = st === "open" ? `pr.status IN ('pending', 'info')` : ["approved", "rejected"].includes(st) ? `pr.status = '${st}'` : "true";
  const r = await pool.query(`${SELECT} WHERE ${where} ORDER BY pr.created_at ${st === "open" ? "ASC" : "DESC"} LIMIT 300`);
  const c = (await pool.query(`SELECT status, count(*)::int AS n FROM tree.proposal GROUP BY status`)).rows;
  const counts = Object.fromEntries(c.map(x => [x.status, x.n]));
  res.json({ proposals: r.rows.map(x => out(x, true)), counts });
}));
/** PATCH /api/admin/proposals/:id { status: approved | rejected | info, note?, resultPersonId? } — the change itself was
 *  applied before by the admin's page through the usual admin routes; the author (with an account) is notified */
proposalsAdmin.patch("/admin/proposals/:id", wrap(async (req, res) => {
  const b = req.body || {};
  if (!["approved", "rejected", "info"].includes(b.status)) throw new Bad(400, "Statut invalide");
  const note = txt(b.note, 1000) || null;
  if (b.status === "info" && !note) throw new Bad(400, "Écrivez la précision demandée");
  const r = (await pool.query(`
    UPDATE tree.proposal SET status = $2, admin_note = $3, result_person_id = coalesce($4, result_person_id), reviewed_by = $5, reviewed_at = now(), updated_at = now()
     WHERE id = $1 RETURNING *`, [Number(req.params.id) || 0, b.status, note, Number(b.resultPersonId) || null, req.user.id])).rows[0];
  if (!r) throw new Bad(404, "Proposition introuvable");
  if (r.user_id) await notify(r.user_id, "tree-proposal-decision", { proposalId: Number(r.id), status: r.status, kind: r.kind, person: r.person_label, note });
  res.json({ ok: true });
}));
