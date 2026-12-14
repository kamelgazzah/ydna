// V0.8.37 — messages of the public site (Administration → Messages du site).
// A visitor sends a question, a topic suggestion, a correction, a missing place or a family story with an e-mail for
// the answer (consent required; the address is erased after 12 months). The admin answers by e-mail, files or deletes
// the message, and may publish an anonymised question / answer in the FAQ of the site. Searches of the site that found
// nothing are counted anonymously (query and language only) to show which articles are missing.
import express, { Router } from "express";
import { pool } from "../db.js";
import { config } from "../config.js";
import { requireAdmin } from "../roles.js";
import { publicCors } from "./connect.js";
import { sendMail, describeMailError, mailConfigured } from "../mailer.js";
import { inquiryReplyEmail } from "../emails.js";
import { notifyAdmins } from "../signup.js";
import { ipHash, clip, pageKey, visitorOk, LANGS, isBlocked, limiter, socialSettings } from "./social.js";

export const inquiryPublic = Router();
export const inquiryAdmin = Router();
inquiryAdmin.use("/admin/site/inquiries", requireAdmin);
inquiryAdmin.use("/admin/site/inquiry-settings", requireAdmin);
inquiryAdmin.use("/admin/site/search-misses", requireAdmin);

export const KINDS = ["question", "topic", "correction", "place", "family"];
const KIND_FR = { question: "Question", topic: "Suggestion de sujet", correction: "Correction", place: "Lieu ou village manquant", family: "Histoire de famille" };
const DEFAULTS = { enabled: true, kinds: KINDS, notifyEmail: true, searchMiss: true };
const KEY = "inquiry";
export const RETENTION_MONTHS = 12;
let cache = null, at = 0;
export async function inquirySettings(fresh = false) {
  if (fresh || !cache || Date.now() - at > 60_000) {
    const r = (await pool.query(`SELECT value FROM site.setting WHERE key = $1`, [KEY])).rows[0];
    cache = { ...DEFAULTS, ...(r?.value || {}) };
    at = Date.now();
  }
  return cache;
}

const EMAIL = /^[^\s@<>()",;:]{1,64}@[^\s@<>()",;:]{1,190}\.[a-z]{2,24}$/i;
const fail = (res, status, error) => res.status(status).json({ error });
const cors = publicCors(["GET", "POST"]);
const body = express.json({ type: ["application/json", "text/plain"], limit: "16kb" });
const sendLimit = limiter(10 * 60_000, 3), sendDayLimit = limiter(24 * 3600_000, 10), missLimit = limiter(3600_000, 60), readLimit = limiter(60_000, 60);
const siteUrl = () => config.site.siteUrl.replace(/\/?$/, "/");
const suffix = l => ({ fr: "_fr", ar: "_ar", zh: "_cn", tr: "_tur" }[l] || "");
/** address of a page of the site in a language (English: no suffix for the older pages, `_en` for the others: the site redirects) */
export const pageUrl = (page, lang) => page ? `${siteUrl()}${page}${suffix(lang)}.html` : siteUrl();

/** search text kept for statistics: lower case, single spaces, no e-mail address nor long number (phone) */
export function missKey(q) {
  const s = String(q ?? "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 80);
  if (s.length < 2 || /@/.test(s) || /\d[\d\s.-]{5,}\d/.test(s) || /https?:|www\./.test(s)) return null;
  return s;
}

// ---- Public ----
inquiryPublic.options("/social/inquiry", cors); inquiryPublic.options("/social/faq", cors); inquiryPublic.options("/social/search-miss", cors);

/** GET /api/social/faq?lang=fr → settings of the message form and the FAQ published in that language (or for every language) */
inquiryPublic.get("/social/faq", cors, readLimit, async (req, res) => {
  const s = await inquirySettings();
  const lang = LANGS.includes(req.query.lang) ? req.query.lang : null;
  const faq = (await pool.query(`SELECT id, faq_question AS q, faq_answer AS a, faq_lang AS lang, faq_at AS at FROM site.inquiry
    WHERE faq_published AND ($1::text IS NULL OR faq_lang IS NULL OR faq_lang = $1) ORDER BY faq_at DESC LIMIT 200`, [lang])).rows;
  res.set("Cache-Control", "no-store").json({ settings: { enabled: s.enabled, kinds: s.enabled ? s.kinds : [], searchMiss: s.searchMiss, retentionMonths: RETENTION_MONTHS }, faq });
});

/** POST /api/social/inquiry { kind, lang, page, query, name, email, body, consent, visitor, website (honeypot) } */
inquiryPublic.post("/social/inquiry", cors, sendLimit, sendDayLimit, body, async (req, res) => {
  const d = req.body || {};
  const s = await inquirySettings();
  if (!s.enabled) return fail(res, 403, "closed");
  if (d.website) return res.status(201).json({ ok: true });                        // robot: pretend it worked
  const kind = KINDS.includes(d.kind) ? d.kind : null;
  if (!kind || !s.kinds.includes(kind)) return fail(res, 400, "kind");
  const email = clip(d.email, 254).toLowerCase(), text = clip(d.body, 3000), name = clip(d.name, 60);
  if (!EMAIL.test(email)) return fail(res, 400, "email");
  if (text.length < 5) return fail(res, 400, "message");
  if ((text.match(/https?:\/\/|www\./gi) || []).length > 3) return fail(res, 400, "links");
  if (d.consent !== true) return fail(res, 400, "consent");
  const h = ipHash(req);
  if (await isBlocked(h)) return fail(res, 403, "blocked");
  const lang = LANGS.includes(d.lang) ? d.lang : null;
  const page = d.page ? pageKey(d.page) : null;
  const r = (await pool.query(`INSERT INTO site.inquiry (kind, lang, page, query, name, email, body, ip_hash, visitor) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [kind, lang, page, clip(d.query, 200) || null, name || null, email, text, h, visitorOk(d.visitor) ? d.visitor : null])).rows[0];
  alertAdmins({ id: r.id, kind, lang, page, name, body: text }, s).catch(e => console.error(`[inquiry] alert: ${e.message}`));
  res.status(201).json({ ok: true, id: r.id });
});

/** POST /api/social/search-miss { q, lang } — a search of the site found nothing (counted, nothing else kept) */
inquiryPublic.post("/social/search-miss", cors, missLimit, body, async (req, res) => {
  const s = await inquirySettings();
  const q = missKey(req.body?.q);
  if (s.searchMiss && q) {
    const lang = LANGS.includes(req.body?.lang) ? req.body.lang : "";
    await pool.query(`INSERT INTO site.search_miss (query, lang) VALUES ($1, $2) ON CONFLICT (query, lang) DO UPDATE SET n = site.search_miss.n + 1, last_at = now()`, [q, lang]);
  }
  res.status(204).end();
});

/** bell notification for every admin, and an e-mail when sending works (never blocks the visitor) */
async function alertAdmins(m, s) {
  const admins = await notifyAdmins("site-inquiry", { id: m.id, kind: m.kind, name: m.name || "", excerpt: m.body.slice(0, 120) });
  if (!s.notifyEmail || !admins.length || !(await mailConfigured())) return;
  try {
    await sendMail({ to: admins.map(a => a.email), subject: `Nouveau message du site : ${KIND_FR[m.kind]}${m.name ? ` — ${m.name}` : ""}`,
      text: `${KIND_FR[m.kind]}${m.page ? ` (page « ${m.page} »${m.lang ? `, ${m.lang}` : ""})` : ""}\n\n${m.body}\n\nRépondre : Administration → Messages du site\n${config.baseUrl.replace(/\/+$/, "")}/admin#messages` });
  } catch (e) { console.error(`[inquiry] admin e-mail not sent: ${describeMailError(e).code}`); }
}

// ---- Administration → Messages du site ----
const log = (email, action, changes) => pool.query(`INSERT INTO site.change_log (item_id, block_id, action, changes, user_email) VALUES (NULL, NULL, $1, $2, $3)`, [action, changes, email]);
const STATUSES = ["new", "answered", "closed", "spam"];

async function counts() {
  const r = (await pool.query(`SELECT count(*)::int AS all, count(*) FILTER (WHERE status = 'new')::int AS new, count(*) FILTER (WHERE status = 'answered')::int AS answered,
    count(*) FILTER (WHERE status = 'closed')::int AS closed, count(*) FILTER (WHERE status = 'spam')::int AS spam, count(*) FILTER (WHERE faq_published)::int AS faq FROM site.inquiry`)).rows[0];
  return r;
}

inquiryAdmin.get("/admin/site/inquiries/count", async (_req, res) => res.json({ new: (await counts()).new }));

/** GET ?status=new|answered|closed|spam|faq|all&kind=&q= */
inquiryAdmin.get("/admin/site/inquiries", async (req, res) => {
  const st = String(req.query.status || "new"), kind = String(req.query.kind || ""), q = clip(req.query.q, 100);
  const where = [], args = [];
  if (STATUSES.includes(st)) { args.push(st); where.push(`status = $${args.length}`); }
  if (st === "faq") where.push(`faq_published`);
  if (KINDS.includes(kind)) { args.push(kind); where.push(`kind = $${args.length}`); }
  if (q) { args.push(`%${q}%`); where.push(`(coalesce(name, '') ILIKE $${args.length} OR coalesce(email, '') ILIKE $${args.length} OR body ILIKE $${args.length} OR coalesce(reply, '') ILIKE $${args.length} OR coalesce(page, '') ILIKE $${args.length})`); }
  const rows = (await pool.query(`SELECT id, kind, lang, page, query, name, email, body, status, note, reply, replied_by, replied_at, reply_sent_at, reply_error,
      faq_question, faq_answer, faq_lang, faq_published, faq_at, created_at, changed_by, changed_at, email_erased_at, left(ip_hash, 8) AS who,
      EXISTS (SELECT 1 FROM site.comment_block b WHERE b.ip_hash = i.ip_hash) AS blocked
    FROM site.inquiry i ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC LIMIT 300`, args)).rows;
  const byKind = Object.fromEntries((await pool.query(`SELECT kind, count(*)::int AS n FROM site.inquiry WHERE status <> 'spam' GROUP BY kind`)).rows.map(r => [r.kind, r.n]));
  res.json({ messages: rows.map(r => ({ ...r, url: pageUrl(r.page, r.lang) })), counts: await counts(), byKind, mailReady: await mailConfigured(),
    answerName: (await socialSettings()).answerName, retentionMonths: RETENTION_MONTHS });
});

/** POST /admin/site/inquiries/:id { action: reply (reply, send) | status (status) | note (note) | faq (question, answer, lang, published) | block | unblock | erase-email | delete } */
inquiryAdmin.post("/admin/site/inquiries/:id", async (req, res) => {
  const id = Number(req.params.id), d = req.body || {}, who = req.user.email;
  const m = (await pool.query(`SELECT * FROM site.inquiry WHERE id = $1`, [id])).rows[0];
  if (!m) return fail(res, 404, "Message introuvable");
  const out = { ok: true };
  if (d.action === "reply") {
    const reply = clip(d.reply, 6000);
    if (reply.length < 2) return fail(res, 400, "Écrivez la réponse");
    if (d.send && !m.email) return fail(res, 400, "Adresse du visiteur effacée : la réponse ne peut pas être envoyée par e-mail");
    await pool.query(`UPDATE site.inquiry SET reply = $2, replied_by = $3, replied_at = now(), status = CASE WHEN status IN ('new', 'spam') THEN 'answered' ELSE status END,
      changed_by = $3, changed_at = now() WHERE id = $1`, [id, reply, who]);
    if (d.send) {
      const answerName = (await socialSettings()).answerName;
      try {
        await sendMail({ to: m.email, ...inquiryReplyEmail({ lang: m.lang, name: m.name, message: m.body, reply, who: answerName, url: pageUrl(m.page, m.lang) }) });
        await pool.query(`UPDATE site.inquiry SET reply_sent_at = now(), reply_error = NULL WHERE id = $1`, [id]);
        out.sent = true;
      } catch (e) {
        const err = describeMailError(e);
        await pool.query(`UPDATE site.inquiry SET reply_error = $2 WHERE id = $1`, [id, err.message]);
        out.sent = false; out.error = err.message;
      }
    }
  } else if (d.action === "status") {
    if (!STATUSES.includes(d.status)) return fail(res, 400, "Statut inconnu");
    await pool.query(`UPDATE site.inquiry SET status = $2, changed_by = $3, changed_at = now() WHERE id = $1`, [id, d.status, who]);
  } else if (d.action === "note") {
    await pool.query(`UPDATE site.inquiry SET note = $2, changed_by = $3, changed_at = now() WHERE id = $1`, [id, clip(d.note, 2000) || null, who]);
  } else if (d.action === "faq") {
    const question = clip(d.question, 500), answer = clip(d.answer, 4000), published = d.published === true;
    if (published && (question.length < 5 || answer.length < 2)) return fail(res, 400, "Question et réponse de la FAQ obligatoires");
    const lang = LANGS.includes(d.lang) ? d.lang : null;
    await pool.query(`UPDATE site.inquiry SET faq_question = $2, faq_answer = $3, faq_lang = $4, faq_published = $5,
      faq_at = CASE WHEN $5 AND NOT faq_published THEN now() ELSE faq_at END, changed_by = $6, changed_at = now() WHERE id = $1`,
      [id, question || null, answer || null, lang, published, who]);
  } else if (d.action === "block") {
    if (!m.ip_hash) return fail(res, 400, "Adresse inconnue");
    await pool.query(`INSERT INTO site.comment_block (ip_hash, created_by) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [m.ip_hash, who]);
    await pool.query(`UPDATE site.inquiry SET status = 'spam', changed_by = $2, changed_at = now() WHERE ip_hash = $1 AND status = 'new'`, [m.ip_hash, who]);
  } else if (d.action === "unblock") {
    await pool.query(`DELETE FROM site.comment_block WHERE ip_hash = $1`, [m.ip_hash]);
  } else if (d.action === "erase-email") {
    await pool.query(`UPDATE site.inquiry SET email = NULL, email_erased_at = now(), changed_by = $2, changed_at = now() WHERE id = $1`, [id, who]);
  } else if (d.action === "delete") {
    await pool.query(`DELETE FROM site.inquiry WHERE id = $1`, [id]);
  } else return fail(res, 400, "Action inconnue");
  await log(who, `inquiry-${d.action}`, { id, kind: m.kind, ...(d.action === "status" ? { status: d.status } : {}), ...(d.action === "faq" ? { published: d.published === true } : {}) });
  res.json(out);
});

inquiryAdmin.get("/admin/site/inquiry-settings", async (_req, res) => res.json({ ...(await inquirySettings(true)), retentionMonths: RETENTION_MONTHS }));

/** PUT { enabled, kinds[], notifyEmail, searchMiss } */
inquiryAdmin.put("/admin/site/inquiry-settings", async (req, res) => {
  const d = req.body || {};
  const kinds = KINDS.filter(k => Array.isArray(d.kinds) && d.kinds.includes(k));
  if (d.enabled !== false && !kinds.length) return fail(res, 400, "Choisissez au moins un type de message");
  const value = { enabled: d.enabled !== false, kinds: kinds.length ? kinds : KINDS, notifyEmail: d.notifyEmail !== false, searchMiss: d.searchMiss !== false };
  await pool.query(`INSERT INTO site.setting (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [KEY, value]);
  await log(req.user.email, "inquiry-settings", value);
  res.json({ ...(await inquirySettings(true)), retentionMonths: RETENTION_MONTHS });
});

/** GET ?days=30 (0 = all) → searches that found nothing, most frequent first */
inquiryAdmin.get("/admin/site/search-misses", async (req, res) => {
  const days = Math.max(0, Math.min(3650, Number(req.query.days) || 0));
  const rows = (await pool.query(`SELECT query, lang, n, first_at, last_at FROM site.search_miss WHERE $1 = 0 OR last_at > now() - make_interval(days => $1)
    ORDER BY n DESC, last_at DESC LIMIT 200`, [days])).rows;
  const total = (await pool.query(`SELECT count(*)::int AS queries, coalesce(sum(n), 0)::int AS searches FROM site.search_miss`)).rows[0];
  res.json({ misses: rows, total });
});

/** DELETE { query, lang } one line, or {} everything */
inquiryAdmin.delete("/admin/site/search-misses", async (req, res) => {
  const d = req.body || {};
  const n = d.query != null
    ? (await pool.query(`DELETE FROM site.search_miss WHERE query = $1 AND lang = $2`, [String(d.query), String(d.lang || "")])).rowCount
    : (await pool.query(`DELETE FROM site.search_miss`)).rowCount;
  await log(req.user.email, "search-miss-delete", { query: d.query ?? "(toutes)", n });
  res.json({ ok: true, deleted: n });
});

/** daily: visitors' addresses and names erased after 12 months (the message stays), spam deleted after 30 days, old searches deleted */
export async function purgeInquiries() {
  const a = await pool.query(`UPDATE site.inquiry SET email = NULL, name = NULL, email_erased_at = now() WHERE (email IS NOT NULL OR name IS NOT NULL)
    AND created_at < now() - make_interval(months => $1)`, [RETENTION_MONTHS]);
  const b = await pool.query(`DELETE FROM site.inquiry WHERE status = 'spam' AND coalesce(changed_at, created_at) < now() - interval '30 days'`);
  const c = await pool.query(`DELETE FROM site.search_miss WHERE last_at < now() - make_interval(months => $1)`, [RETENTION_MONTHS]);
  if (a.rowCount || b.rowCount || c.rowCount) console.log(`[inquiry] purge: ${a.rowCount} address(es) erased, ${b.rowCount} spam deleted, ${c.rowCount} old search(es) deleted`);
}
