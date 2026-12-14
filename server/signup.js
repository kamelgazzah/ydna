import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { auth, pendingSignups } from "./auth.js";
import { pool } from "./db.js";
import { config } from "./config.js";
import { sendMail, describeMailError, mailConfigured } from "./mailer.js";
import { signupAdminEmail, signupDecisionEmail } from "./emails.js";
import { clientIp } from "./client-ip.js";
import { setPhyloRoles } from "./phylo/routes.js";

// V0.6.0 — Open sign-up with a lineage form, validated by an admin.
//   1. Anyone fills the form (name, e-mail, password, language, family, father, grandfather… as far as known).
//      The account is created with status "pending": sign-in is refused until an admin decides.
//   2. The admins get an in-app notification (and an e-mail only if e-mail sending is configured).
//   3. The admin approves — linked to a person of the tree (access to that person's family trees) or as a guest
//      (no tree access) — or rejects (the account is deleted 30 days later).
//   4. The user sees the decision in "Mon espace" (and by e-mail if sending is configured).
// A request NEVER creates a person in the tree (rule since V0.5.1): the admin creates persons by hand if needed.

export const LANGS = ["fr", "en", "ar"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_GENERATIONS = 40;
const REJECTED_KEEP_DAYS = 30;

export async function migrateSignup() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS signup_request (
      id              SERIAL PRIMARY KEY,
      user_id         TEXT NOT NULL UNIQUE REFERENCES "user"(id) ON DELETE CASCADE,
      email           TEXT NOT NULL,
      lang            TEXT NOT NULL DEFAULT 'fr',
      first_name_ar   TEXT,
      first_name_lat  TEXT,
      family_name_ar  TEXT,
      family_name_lat TEXT,
      family_slug     TEXT,                 -- tree chosen by the user (NULL = other / unknown)
      family_other    TEXT,                 -- free text when the family is not in the list
      lineage         JSONB NOT NULL DEFAULT '[]',   -- [{ nameAr, nameLat }]: father, grandfather, …
      notes           TEXT,
      consent_at      TIMESTAMPTZ NOT NULL,
      status          TEXT NOT NULL DEFAULT 'pending',   -- pending | approved | rejected
      decision        TEXT,                 -- linked | guest (when approved)
      person_id       INT REFERENCES tree.person(id) ON DELETE SET NULL,
      reason          TEXT,                 -- rejection reason (optional, shown to the user)
      decided_by      TEXT,
      decided_at      TIMESTAMPTZ,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS signup_request_status_idx ON signup_request (status, created_at DESC);

    -- In-app notifications (bell in the header)
    CREATE TABLE IF NOT EXISTS notification (
      id         BIGSERIAL PRIMARY KEY,
      user_id    TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      kind       TEXT NOT NULL,
      data       JSONB NOT NULL DEFAULT '{}',
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      read_at    TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS notification_user_idx ON notification (user_id, created_at DESC);
  `);
}

// ---------- helpers ----------
const text = (v, max = 80) => String(v ?? "").normalize("NFKC").replace(/\s+/g, " ").trim().slice(0, max);

/** Key for comparing names: Arabic letter variants, diacritics and Latin accents / spaces removed. */
export function nameKey(s) {
  return String(s || "").normalize("NFKC").toLowerCase()
    .replace(/[ً-ٰٟـ]/g, "")           // harakat, tatweel
    .replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")       // Latin accents
    .replace(/[^\p{L}]/gu, "");
}

const fullName = r => [r.first_name_lat || r.first_name_ar, r.family_name_lat || r.family_name_ar].filter(Boolean).join(" ");

/** "Ali ben Hilel ben Mohamed" (Latin when available for every step, otherwise Arabic with بن). */
export function lineageText(r) {
  const chain = [{ nameAr: r.first_name_ar, nameLat: r.first_name_lat }, ...(r.lineage || [])];
  if (chain.every(x => x.nameLat)) return chain.map(x => x.nameLat).join(" ben ");
  return chain.map(x => x.nameAr || x.nameLat).join(" بن ");
}

const mailReady = mailConfigured;   // V0.8.34: Brevo, Gmail or SMTP

/** E-mails are sent only when sending is configured (Administration → E-mail); never blocks the request. */
async function trySend(mail) {
  if (!(await mailReady())) return false;
  try { await sendMail(mail); return true; }
  catch (e) { console.error(`[signup] e-mail not sent: ${describeMailError(e).code}`); return false; }
}

export async function notify(userId, kind, data = {}) {
  await pool.query("INSERT INTO notification (user_id, kind, data) VALUES ($1, $2, $3)", [userId, kind, data]);
}

export async function notifyAdmins(kind, data) {
  const admins = (await pool.query(
    `SELECT id, email FROM "user" WHERE role = 'admin' AND NOT coalesce(disabled, false) AND coalesce(status, 'approved') = 'approved'`)).rows;
  for (const a of admins) await notify(a.id, kind, data);
  return admins;
}

/** Validates the public form. Returns { errors } or { data }. Messages are French keys (translated by the client). */
function readForm(b) {
  const errors = [];
  const d = {
    email: String(b.email || "").trim().toLowerCase().slice(0, 200),
    password: String(b.password || ""),
    lang: LANGS.includes(b.lang) ? b.lang : "fr",
    firstAr: text(b.firstNameAr), firstLat: text(b.firstNameLat),
    familyAr: text(b.familyNameAr), familyLat: text(b.familyNameLat),
    familySlug: text(b.familySlug, 60) || null, familyOther: text(b.familyOther, 120) || null,
    notes: text(b.notes, 1000) || null,
    lineage: (Array.isArray(b.lineage) ? b.lineage : []).slice(0, MAX_GENERATIONS)
      .map(x => ({ nameAr: text(x?.nameAr), nameLat: text(x?.nameLat) })),
  };
  // trailing empty generations are ignored; an empty one in the middle is an error
  while (d.lineage.length && !d.lineage.at(-1).nameAr && !d.lineage.at(-1).nameLat) d.lineage.pop();
  if (!EMAIL.test(d.email)) errors.push("Adresse e-mail invalide");
  if (d.password.length < 10 || d.password.length > 128) errors.push("Le mot de passe doit contenir au moins 10 caractères");
  if (!d.firstAr && !d.firstLat) errors.push("Le prénom est obligatoire (en arabe ou en latin)");
  if (!d.familyAr && !d.familyLat) errors.push("Le nom de famille est obligatoire (en arabe ou en latin)");
  if (!d.lineage.length) errors.push("Indiquez au moins le prénom de votre père");
  if (d.lineage.some(x => !x.nameAr && !x.nameLat)) errors.push("Chaque génération doit avoir un prénom (ou supprimez-la)");
  if (b.consent !== true) errors.push("Vous devez accepter l’utilisation de ces informations");
  return errors.length ? { errors } : { data: d };
}

// ---------- public ----------
export const signupPublic = Router();

// Trees the user can choose from (names only)
signupPublic.get("/signup/families", async (_req, res) => {
  // V0.8.39 with the town or village and the tribe: two trees can carry the same family name
  const r = await pool.query(`SELECT f.slug, f.name_ar AS "nameAr", f.name_lat AS "nameLat", pl.name_lat AS "placeLat", pl.name_ar AS "placeAr",
                                     tr.name_lat AS "tribeLat", tr.name_ar AS "tribeAr"
                                FROM tree.family f LEFT JOIN lib.place pl ON pl.id = f.place_id LEFT JOIN lib.tribe tr ON tr.id = f.tribe_id
                               ORDER BY f.name_lat NULLS LAST, pl.name_lat NULLS LAST, f.slug`);
  res.json({ families: r.rows });
});

export const signupLimit = rateLimit({
  windowMs: 3600_000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false,
  skipFailedRequests: true,          // a form refused for a typo does not count: only created requests do
  keyGenerator: req => clientIp(req),
  message: { error: "Trop de demandes depuis cette connexion : réessayez dans une heure." },
});

/** POST /api/signup (mounted in index.js with its own body limit and the rate limit). */
export async function signupHandler(req, res) {
  const b = req.body || {};
  // Honeypot: a field hidden to humans; robots fill it. Pretend it worked, create nothing.
  if (b.website) return res.status(201).json({ ok: true });
  const { errors, data: d } = readForm(b);
  if (errors) return res.status(400).json({ errors });

  if (d.familySlug) {
    const f = await pool.query("SELECT 1 FROM tree.family WHERE slug = $1", [d.familySlug]);
    if (!f.rowCount) d.familySlug = null;
  }
  const exists = await pool.query(`SELECT 1 FROM "user" WHERE lower(email) = $1`, [d.email]);
  if (exists.rowCount) return res.status(409).json({ error: "Un compte existe déjà avec cette adresse" });

  const ctx = await auth.$context;
  const name = [d.firstLat || d.firstAr, d.familyLat || d.familyAr].join(" ").slice(0, 100);
  let user;
  pendingSignups.add(d.email);
  try {
    const hash = await ctx.password.hash(d.password);
    user = await ctx.internalAdapter.createUser({ email: d.email, name, emailVerified: false, lang: d.lang });
    await ctx.internalAdapter.linkAccount({ userId: user.id, providerId: "credential", accountId: user.id, password: hash });
    // the language is set here too: the create hook keeps it, this makes it explicit
    await pool.query(`UPDATE "user" SET lang = $1 WHERE id = $2`, [d.lang, user.id]);
    const r = await pool.query(`
      INSERT INTO signup_request (user_id, email, lang, first_name_ar, first_name_lat, family_name_ar, family_name_lat,
                                  family_slug, family_other, lineage, notes, consent_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now()) RETURNING *`,
      [user.id, d.email, d.lang, d.firstAr || null, d.firstLat || null, d.familyAr || null, d.familyLat || null,
       d.familySlug, d.familySlug ? null : d.familyOther, JSON.stringify(d.lineage), d.notes]);
    const reqRow = r.rows[0];
    const summary = { requestId: reqRow.id, name, email: d.email, lineage: lineageText(reqRow) };
    const admins = await notifyAdmins("signup-request", summary);
    const url = `${config.baseUrl}/admin#signups`;
    for (const a of admins) await trySend({ to: a.email, ...signupAdminEmail({ ...summary, url }) });
    res.status(201).json({ ok: true });
  } catch (e) {
    if (user) await ctx.internalAdapter.deleteUser(user.id).catch(() => {});   // nothing half-created
    throw e;
  } finally {
    pendingSignups.delete(d.email);
  }
}

// ---------- signed-in user ----------
export const signupUser = Router();

// "Mon espace": result of the sign-up request
signupUser.get("/me/registration", async (req, res) => {
  const r = (await pool.query("SELECT * FROM signup_request WHERE user_id = $1", [req.user.id])).rows[0];
  const access = (await pool.query(`
    SELECT f.slug, f.name_ar AS "nameAr", f.name_lat AS "nameLat"
      FROM tree.member_access m JOIN tree.family f ON f.id = m.family_id WHERE m.user_id = $1 ORDER BY f.slug`, [req.user.id])).rows;
  let person = null;
  if (r?.person_id) {
    const chain = (await pool.query(`
      WITH RECURSIVE up AS (
        SELECT id, father_id, first_name_ar, first_name_lat, 0 AS depth FROM tree.person WHERE id = $1
        UNION ALL
        SELECT p.id, p.father_id, p.first_name_ar, p.first_name_lat, up.depth + 1 FROM tree.person p JOIN up ON p.id = up.father_id WHERE up.depth < 60
      ) SELECT id, first_name_ar AS "nameAr", first_name_lat AS "nameLat" FROM up ORDER BY depth`, [r.person_id])).rows;
    const fams = (await pool.query(`SELECT f.slug FROM tree.family_person fp JOIN tree.family f ON f.id = fp.family_id WHERE fp.person_id = $1 ORDER BY f.slug`, [r.person_id])).rows;
    person = { id: r.person_id, chain, families: fams.map(f => f.slug) };
  }
  res.json({
    request: r ? {
      status: r.status, decision: r.decision, createdAt: r.created_at, decidedAt: r.decided_at,
      firstNameAr: r.first_name_ar, firstNameLat: r.first_name_lat, familyNameAr: r.family_name_ar, familyNameLat: r.family_name_lat,
      familySlug: r.family_slug, familyOther: r.family_other, lineage: r.lineage, notes: r.notes,
    } : null,
    person, access,
  });
});

signupUser.get("/notifications", async (req, res) => {
  const items = (await pool.query(
    `SELECT id, kind, data, created_at AS "createdAt", read_at AS "readAt" FROM notification WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
    [req.user.id])).rows;
  const unread = (await pool.query("SELECT count(*)::int AS n FROM notification WHERE user_id = $1 AND read_at IS NULL", [req.user.id])).rows[0].n;
  res.json({ items, unread });
});

signupUser.post("/notifications/read", async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Number.isInteger).slice(0, 200) : null;
  if (ids?.length) await pool.query("UPDATE notification SET read_at = now() WHERE user_id = $1 AND id = ANY($2::bigint[]) AND read_at IS NULL", [req.user.id, ids]);
  else await pool.query("UPDATE notification SET read_at = now() WHERE user_id = $1 AND read_at IS NULL", [req.user.id]);
  res.json({ ok: true });
});

// ---------- admin (mounted under /api/admin, admin role already checked) ----------
export const signupAdmin = Router();

const requestOut = r => ({
  id: r.id, userId: r.user_id, email: r.email, lang: r.lang, status: r.status, decision: r.decision,
  firstNameAr: r.first_name_ar, firstNameLat: r.first_name_lat, familyNameAr: r.family_name_ar, familyNameLat: r.family_name_lat,
  familySlug: r.family_slug, familyOther: r.family_other, lineage: r.lineage, notes: r.notes,
  personId: r.person_id, personLineage: r.person_lineage || null, reason: r.reason,
  decidedBy: r.decided_by, decidedAt: r.decided_at, createdAt: r.created_at, lineageText: lineageText(r),
});

signupAdmin.get("/signups", async (req, res) => {
  const status = ["pending", "approved", "rejected"].includes(req.query.status) ? req.query.status : null;
  const rows = (await pool.query(`
    SELECT s.*, (SELECT string_agg(coalesce(x.first_name_lat, x.first_name_ar), ' ben ' ORDER BY x.depth) FROM (
        WITH RECURSIVE up AS (
          SELECT id, father_id, first_name_ar, first_name_lat, 0 AS depth FROM tree.person WHERE id = s.person_id
          UNION ALL
          SELECT p.id, p.father_id, p.first_name_ar, p.first_name_lat, up.depth + 1 FROM tree.person p JOIN up ON p.id = up.father_id WHERE up.depth < 6
        ) SELECT * FROM up) x) AS person_lineage
      FROM signup_request s
     WHERE $1::text IS NULL OR s.status = $1
     ORDER BY (s.status = 'pending') DESC, s.created_at DESC LIMIT 300`, [status])).rows;
  const counts = Object.fromEntries((await pool.query("SELECT status, count(*)::int AS n FROM signup_request GROUP BY 1")).rows.map(r => [r.status, r.n]));
  res.json({ requests: rows.map(requestOut), counts: { pending: 0, approved: 0, rejected: 0, ...counts } });
});

async function loadRequest(id, db = pool) {
  return (await db.query("SELECT * FROM signup_request WHERE id = $1", [Number(id) || 0])).rows[0];
}

// Persons of the tree matching the request: same first name, and the more fathers match, the higher the score.
// Also "possible fathers" (the requester may not be in the tree yet: the admin can then create him by hand).
signupAdmin.get("/signups/:id/suggestions", async (req, res) => {
  const r = await loadRequest(req.params.id);
  if (!r) return res.status(404).json({ error: "Demande introuvable" });
  const persons = (await pool.query(`
    SELECT DISTINCT p.id, p.father_id, p.first_name_ar, p.first_name_lat
      FROM tree.person p JOIN tree.family_person fp ON fp.person_id = p.id JOIN tree.family f ON f.id = fp.family_id
     WHERE $1::text IS NULL OR f.slug = $1`, [r.family_slug])).rows;
  const byId = new Map(persons.map(p => [p.id, p]));
  const chain = [{ nameAr: r.first_name_ar, nameLat: r.first_name_lat }, ...(r.lineage || [])]
    .map(x => ({ ar: nameKey(x.nameAr), lat: nameKey(x.nameLat) }));
  const same = (p, x) => (x.ar && nameKey(p.first_name_ar) === x.ar) || (x.lat && nameKey(p.first_name_lat) === x.lat);
  // number of consecutive generations matching, starting at the person p for chain[from]
  const score = (p, from) => {
    let n = 0, cur = p;
    for (let k = from; k < chain.length && cur; k++) { if (!same(cur, chain[k])) break; n++; cur = byId.get(cur.father_id); }
    return n;
  };
  const describe = p => {
    const out = []; let cur = p, g = 0;
    while (cur && g++ < 8) { out.push(cur.first_name_lat || cur.first_name_ar); cur = byId.get(cur.father_id); }
    const ar = []; cur = p; g = 0;
    while (cur && g++ < 8) { ar.push(cur.first_name_ar || cur.first_name_lat); cur = byId.get(cur.father_id); }
    return { lat: out.join(" ben "), ar: ar.join(" بن ") };
  };
  const linkedTo = new Map((await pool.query(
    `SELECT person_id, email FROM signup_request WHERE status = 'approved' AND person_id IS NOT NULL AND id <> $1`, [r.id])).rows
    .map(x => [x.person_id, x.email]));
  const top = (from, min) => persons.map(p => ({ p, s: score(p, from) })).filter(x => x.s >= min)
    .sort((a, b) => b.s - a.s || a.p.id - b.p.id).slice(0, 10)
    .map(({ p, s }) => ({ id: p.id, score: s, of: chain.length - from, ...describe(p), linkedTo: linkedTo.get(p.id) || null }));
  res.json({ persons: top(0, 1), fathers: chain.length > 1 ? top(1, 1) : [] });
});

async function decide(req, res, fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const r = await loadRequest(req.params.id, client);
    if (!r) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Demande introuvable" }); }
    if (r.status !== "pending") { await client.query("ROLLBACK"); return res.status(409).json({ error: "Cette demande a déjà été traitée" }); }
    const out = await fn(client, r);
    if (out?.error) { await client.query("ROLLBACK"); return res.status(out.status || 400).json({ error: out.error }); }
    await client.query("COMMIT");
    const user = (await pool.query(`SELECT name, lang FROM "user" WHERE id = $1`, [r.user_id])).rows[0];
    const approved = out.status === "approved";
    if (approved) await notify(r.user_id, "signup-approved", { decision: out.decision });
    await trySend({ to: r.email, ...signupDecisionEmail({
      lang: user?.lang || r.lang, name: r.first_name_lat || r.first_name_ar, approved, reason: out.reason,
      url: approved ? `${config.baseUrl}/login` : "https://kamelgazzah.github.io/dna/" }) });
    const [updated] = (await pool.query("SELECT * FROM signup_request WHERE id = $1", [r.id])).rows;
    res.json({ request: requestOut(updated) });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

signupAdmin.post("/signups/:id/approve", (req, res) => decide(req, res, async (db, r) => {
  const mode = req.body?.mode;
  // V0.6.10: haplogroup (Y-SNP) trees chosen at validation, for a guest as for a linked member: reader or contributor
  if (req.body?.phylo != null) {
    const err = await setPhyloRoles(db, r.user_id, req.body.phylo, req.user.email);
    if (err) return err;
  }
  if (mode === "guest") {
    await db.query(`UPDATE signup_request SET status = 'approved', decision = 'guest', decided_by = $1, decided_at = now() WHERE id = $2`, [req.user.email, r.id]);
    await db.query(`UPDATE "user" SET status = 'approved', "updatedAt" = now() WHERE id = $1`, [r.user_id]);
    return { status: "approved", decision: "guest" };
  }
  if (mode !== "link") return { error: "Choix invalide" };
  const pid = Number(req.body?.personId) || 0;
  const p = (await db.query("SELECT id FROM tree.person WHERE id = $1", [pid])).rows[0];
  if (!p) return { error: "Personne introuvable dans l’arbre" };
  const other = (await db.query(`SELECT email FROM signup_request WHERE status = 'approved' AND person_id = $1 AND id <> $2`, [pid, r.id])).rows[0];
  if (other) return { status: 409, error: `Cette personne est déjà rattachée au compte ${other.email}` };
  await db.query(`UPDATE signup_request SET status = 'approved', decision = 'linked', person_id = $1, decided_by = $2, decided_at = now() WHERE id = $3`,
                 [pid, req.user.email, r.id]);
  await db.query(`UPDATE "user" SET status = 'approved', "updatedAt" = now() WHERE id = $1`, [r.user_id]);
  // a linked member sees the tree(s) of his family
  await db.query(`
    INSERT INTO tree.member_access (user_id, family_id, granted_by)
    SELECT $1, fp.family_id, $2 FROM tree.family_person fp WHERE fp.person_id = $3
    ON CONFLICT DO NOTHING`, [r.user_id, req.user.email, pid]);
  return { status: "approved", decision: "linked" };
}));

// V0.6.6: a request approved as guest (or a linked one, to correct it) is linked later to a person of the tree:
// only a linked member sees the trees.
signupAdmin.post("/signups/:id/link", async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const r = await loadRequest(req.params.id, client);
    const fail = async (status, error) => { await client.query("ROLLBACK"); res.status(status).json({ error }); };
    if (!r) return fail(404, "Demande introuvable");
    if (r.status !== "approved") return fail(409, "Seule une demande approuvée peut être rattachée");
    const pid = Number(req.body?.personId) || 0;
    if (!(await client.query("SELECT 1 FROM tree.person WHERE id = $1", [pid])).rowCount) return fail(400, "Personne introuvable dans l’arbre");
    const other = (await client.query(`SELECT email FROM signup_request WHERE status = 'approved' AND person_id = $1 AND id <> $2`, [pid, r.id])).rows[0];
    if (other) return fail(409, `Cette personne est déjà rattachée au compte ${other.email}`);
    await client.query(`UPDATE signup_request SET decision = 'linked', person_id = $1, decided_by = $2, decided_at = now() WHERE id = $3`,
                       [pid, req.user.email, r.id]);
    await client.query(`
      INSERT INTO tree.member_access (user_id, family_id, granted_by)
      SELECT $1, fp.family_id, $2 FROM tree.family_person fp WHERE fp.person_id = $3
      ON CONFLICT DO NOTHING`, [r.user_id, req.user.email, pid]);
    await client.query("COMMIT");
    if (r.decision !== "linked") await notify(r.user_id, "signup-approved", { decision: "linked" });
    const [updated] = (await pool.query("SELECT * FROM signup_request WHERE id = $1", [r.id])).rows;
    res.json({ request: requestOut(updated) });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
});

signupAdmin.post("/signups/:id/reject", (req, res) => decide(req, res, async (db, r) => {
  const reason = text(req.body?.reason, 500) || null;
  await db.query(`UPDATE signup_request SET status = 'rejected', reason = $1, decided_by = $2, decided_at = now() WHERE id = $3`,
                 [reason, req.user.email, r.id]);
  await db.query(`UPDATE "user" SET status = 'rejected', "updatedAt" = now() WHERE id = $1`, [r.user_id]);
  await db.query(`DELETE FROM session WHERE "userId" = $1`, [r.user_id]);
  return { status: "rejected", reason };
}));

// Rejected requests: the account and its data are deleted after 30 days (daily, from index.js)
export async function purgeRejected() {
  const old = (await pool.query(`
    SELECT user_id FROM signup_request WHERE status = 'rejected' AND decided_at < now() - make_interval(days => $1)`,
    [REJECTED_KEEP_DAYS])).rows;
  if (!old.length) return 0;
  const ctx = await auth.$context;
  for (const r of old) await ctx.internalAdapter.deleteUser(r.user_id).catch(e => console.error("[signup] purge", e.message));
  console.log(`[signup] ${old.length} demande(s) refusée(s) effacée(s) après ${REJECTED_KEEP_DAYS} jours`);
  return old.length;
}
