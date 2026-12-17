// V0.8.19 — comments, reactions and settings of the public site (js/social.js of the dna repository).
// Comments are shown at once (no prior moderation): protection by a honeypot field, rate limits, length and link
// limits, reports (a comment is hidden after N reports) and blocked addresses; the admin hides, shows, deletes and
// blocks afterwards (Administration → Site public → Commentaires). Plain text only: the site displays it as text.
// Visitors are identified by a random id kept in their browser and a keyed hash of their address (never the address).
import express, { Router } from "express";
import crypto from "node:crypto";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import { pool } from "../db.js";
import { config } from "../config.js";
import { clientIp } from "../client-ip.js";
import { requireAdmin } from "../roles.js";
import { publicCors } from "./connect.js";
import { sendMail, describeMailError } from "../mailer.js";
import { chartPublished } from "./charts.js";

export const social = Router();
export const socialAdmin = Router();
socialAdmin.use("/admin/site/social", requireAdmin);
socialAdmin.use("/admin/site/comments", requireAdmin);

export const DEFAULT_EMOJIS = ["👍", "❤️", "😮", "😂", "👏", "🧬"];
const DEFAULTS = { comments: true, reactions: true, share: true, questions: true, answerName: "Kamel El Gazzah", emojis: DEFAULT_EMOJIS, hideAfter: 3, fbGroup: "" };
// V0.8.45 — address of a Facebook group: the site shows « Partager dans le groupe » (copies the link, opens the group)
export const fbGroupOk = u => /^https:\/\/(www\.|m\.|web\.)?facebook\.com\/groups\/[\w.-]{1,100}\/?$/i.test(String(u || "").trim());
const KEY = "social";
let cache = null, at = 0;
export async function socialSettings(fresh = false) {
  if (fresh || !cache || Date.now() - at > 60_000) {
    const r = (await pool.query(`SELECT value FROM site.setting WHERE key = $1`, [KEY])).rows[0];
    cache = { ...DEFAULTS, ...(r?.value || {}) };
    at = Date.now();
  }
  return cache;
}

export const ipHash = req => crypto.createHmac("sha256", String(config.authSecret || "smartdna")).update(`site-ip:${clientIp(req) || ""}`).digest("hex").slice(0, 24);
export const clip = (v, n) => String(v ?? "").trim().slice(0, n);
/** page family: salar_fr.html → salar */
export const pageKey = p => { const s = String(p || "").replace(/\.html$/, "").replace(/_(en|fr|ar|cn|tur)$/, ""); return /^[\w-]{1,60}$/.test(s) ? s : null; };
// V0.8.74: the page of a published chart is "g-<id>": comments and reactions only while it is published
const pageOpen = async page => !page.startsWith("g-") || chartPublished(page.slice(2));
export const visitorOk = v => /^[\w-]{8,64}$/.test(String(v || ""));
export const LANGS = ["en", "fr", "ar", "zh", "tr"];
let blocked = null, blockedAt = 0;
export async function isBlocked(h) {
  if (!blocked || Date.now() - blockedAt > 60_000) { blocked = new Set((await pool.query(`SELECT ip_hash FROM site.comment_block`)).rows.map(r => r.ip_hash)); blockedAt = Date.now(); }
  return blocked.has(h);
}

const cors = publicCors(["GET", "POST"]);
const body = express.json({ type: ["application/json", "text/plain"], limit: "8kb" });
export const limiter = (windowMs, limit) => rateLimit({ windowMs, limit, standardHeaders: "draft-8", legacyHeaders: false, keyGenerator: req => ipKeyGenerator(clientIp(req)) });
const readLimit = limiter(60_000, 120), commentLimit = limiter(10 * 60_000, 5), commentDayLimit = limiter(24 * 3600_000, 30),
  reactLimit = limiter(60_000, 60), reportLimit = limiter(3600_000, 10);
const fail = (res, status, error) => res.status(status).json({ error });
const pub = c => ({ id: c.id, parent: c.parent_id, kind: c.kind || "comment", author: c.author, body: c.body, lang: c.lang, at: c.created_at,
  answer: c.answer || null, answeredAt: c.answered_at || null });

/** V0.8.20: e-mail to the administrators for each new question (V0.8.74: or suggestion) (only when sending is configured; never blocks). */
async function mailQuestion(c, page) {
  const sugg = c.kind === "suggestion";
  try {
    const to = (await pool.query(`SELECT email FROM "user" WHERE role = 'admin' AND NOT coalesce(disabled, false)`)).rows.map(r => r.email);
    if (!to.length) return;
    await sendMail({ to, subject: sugg ? `Nouvelle suggestion sur un graphique publié (${page})` : `Nouvelle question sur le site public (${page})`,
      text: `${c.author} a ${sugg ? "envoyé une suggestion" : "posé une question"} sur la page « ${page} » :\n\n${c.body}\n\nRépondre : Administration → Site public → Commentaires et réactions → Questions sans réponse\n${config.baseUrl.replace(/\/+$/, "")}/admin#site` });
  } catch (e) { console.error(`[social] question e-mail not sent: ${describeMailError(e).code}`); }
}

/** counts per target and the visitor's own choice: { "p:salar": { counts: {"👍": 2}, mine: "👍" } } */
async function reactionsOf(targets, visitor) {
  const out = Object.fromEntries(targets.map(t => [t, { counts: {}, mine: null }]));
  if (!targets.length) return out;
  const rows = (await pool.query(`SELECT target, emoji, count(*)::int AS n, bool_or(visitor = $2) AS mine FROM site.reaction WHERE target = ANY($1) GROUP BY target, emoji`, [targets, visitor || ""])).rows;
  for (const r of rows) { out[r.target].counts[r.emoji] = r.n; if (r.mine) out[r.target].mine = r.emoji; }
  return out;
}

// ---- Public ----
social.options("/social", cors); social.options("/social/:action", cors);

/** GET /api/social?page=salar_fr.html&visitor=… → settings, reactions of the page, visible comments with their reactions */
social.get("/social", cors, readLimit, async (req, res) => {
  const page = pageKey(req.query.page);
  if (!page) return fail(res, 400, "invalid page");
  if (!(await pageOpen(page))) return fail(res, 404, "page");
  const visitor = visitorOk(req.query.visitor) ? String(req.query.visitor) : "";
  const s = await socialSettings();
  const comments = s.comments ? (await pool.query(
    `SELECT * FROM (SELECT id, parent_id, kind, author, body, lang, created_at, answer, answered_at FROM site.comment WHERE page = $1 AND status = 'visible'
      ORDER BY created_at DESC LIMIT 500) x ORDER BY created_at`, [page])).rows : [];
  const reactions = s.reactions ? await reactionsOf([`p:${page}`, ...comments.map(c => `c:${c.id}`)], visitor) : {};
  res.set("Cache-Control", "no-store").json({
    page, settings: { comments: s.comments, reactions: s.reactions, share: s.share, questions: s.comments && s.questions !== false, answerName: s.answerName, emojis: s.emojis, fbGroup: s.share && fbGroupOk(s.fbGroup) ? s.fbGroup : "" },
    reactions: reactions[`p:${page}`] || { counts: {}, mine: null },
    comments: comments.map(c => ({ ...pub(c), reactions: reactions[`c:${c.id}`] || { counts: {}, mine: null } })),
  });
});

/** POST /api/social/comment { page, lang, kind (comment | question), author, body, parent, visitor, website (honeypot: must stay empty) } */
social.post("/social/comment", cors, commentLimit, commentDayLimit, body, async (req, res) => {
  const d = req.body || {};
  const s = await socialSettings();
  if (!s.comments) return fail(res, 403, "comments closed");
  if (d.website) return res.status(201).json({ ok: true });                       // robot: pretend it worked
  const page = pageKey(d.page);
  const author = clip(d.author, 60), text = clip(d.body, 2000);
  if (!page) return fail(res, 400, "invalid page");
  if (!(await pageOpen(page))) return fail(res, 404, "page");
  if (author.length < 2) return fail(res, 400, "name");
  if (text.length < 2) return fail(res, 400, "message");
  if ((text.match(/https?:\/\/|www\./gi) || []).length > 2) return fail(res, 400, "links");
  const h = ipHash(req);
  if (await isBlocked(h)) return fail(res, 403, "blocked");
  let parent = Number.isInteger(d.parent) ? d.parent : null;
  if (parent) {
    const p = (await pool.query(`SELECT id, parent_id, page FROM site.comment WHERE id = $1 AND status = 'visible'`, [parent])).rows[0];
    if (!p || p.page !== page) return fail(res, 400, "parent");
    parent = p.parent_id || p.id;                                                   // one level of replies
  }
  const lang = LANGS.includes(d.lang) ? d.lang : null;
  // a reply is always a comment; V0.8.74: a suggestion only on the page of a published chart
  const kind = parent ? "comment" : d.kind === "question" ? "question" : d.kind === "suggestion" && page.startsWith("g-") ? "suggestion" : "comment";
  if (kind === "question" && s.questions === false) return fail(res, 403, "questions closed");
  const c = (await pool.query(`INSERT INTO site.comment (page, lang, parent_id, kind, author, body, ip_hash, visitor) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    RETURNING id, parent_id, kind, author, body, lang, created_at, answer, answered_at`, [page, lang, parent, kind, author, text, h, visitorOk(d.visitor) ? d.visitor : null])).rows[0];
  if (kind === "question" || kind === "suggestion") mailQuestion(c, page);
  res.status(201).json({ ok: true, comment: { ...pub(c), reactions: { counts: {}, mine: null } } });
});

/** POST /api/social/react { target: "p:<page>" | "c:<id>", emoji (null = remove), visitor } */
social.post("/social/react", cors, reactLimit, body, async (req, res) => {
  const d = req.body || {};
  const s = await socialSettings();
  if (!s.reactions) return fail(res, 403, "reactions closed");
  if (!visitorOk(d.visitor)) return fail(res, 400, "visitor");
  const m = /^(p|c):([\w-]{1,60})$/.exec(String(d.target || ""));
  if (!m) return fail(res, 400, "target");
  let target = d.target;
  if (m[1] === "p") { const k = pageKey(m[2]); if (!k) return fail(res, 400, "target"); if (!(await pageOpen(k))) return fail(res, 404, "page"); target = `p:${k}`; }
  else if (!(await pool.query(`SELECT 1 FROM site.comment WHERE id = $1 AND status = 'visible'`, [Number(m[2]) || 0])).rowCount) return fail(res, 404, "comment");
  if (d.emoji == null || d.emoji === "") await pool.query(`DELETE FROM site.reaction WHERE target = $1 AND visitor = $2`, [target, d.visitor]);
  else {
    if (!s.emojis.includes(d.emoji)) return fail(res, 400, "emoji");
    await pool.query(`INSERT INTO site.reaction (target, visitor, emoji, ip_hash) VALUES ($1, $2, $3, $4)
      ON CONFLICT (target, visitor) DO UPDATE SET emoji = EXCLUDED.emoji, created_at = now()`, [target, d.visitor, d.emoji, ipHash(req)]);
  }
  res.json((await reactionsOf([target], d.visitor))[target]);
});

/** POST /api/social/report { id, visitor } — hidden after `hideAfter` reports from different visitors (0 = never) */
social.post("/social/report", cors, reportLimit, body, async (req, res) => {
  const d = req.body || {};
  if (!visitorOk(d.visitor) || !Number.isInteger(d.id)) return fail(res, 400, "invalid");
  const added = (await pool.query(`INSERT INTO site.comment_report (comment_id, visitor, ip_hash) SELECT id, $2, $3 FROM site.comment WHERE id = $1 ON CONFLICT DO NOTHING`,
    [d.id, d.visitor, ipHash(req)])).rowCount;
  if (added) {
    const { hideAfter } = await socialSettings();
    await pool.query(`UPDATE site.comment SET reports = reports + 1,
      status = CASE WHEN $2 > 0 AND reports + 1 >= $2 THEN 'hidden' ELSE status END,
      changed_by = CASE WHEN $2 > 0 AND reports + 1 >= $2 THEN 'signalements' ELSE changed_by END,
      changed_at = CASE WHEN $2 > 0 AND reports + 1 >= $2 THEN now() ELSE changed_at END WHERE id = $1`, [d.id, Number(hideAfter) || 0]);
  }
  res.json({ ok: true });
});

// ---- Administration → Site public → Commentaires ----
const log = (email, action, changes) => pool.query(`INSERT INTO site.change_log (item_id, block_id, action, changes, user_email) VALUES (NULL, NULL, $1, $2, $3)`, [action, changes, email]);

socialAdmin.get("/admin/site/social", async (_req, res) => res.json({ ...(await socialSettings(true)), defaults: DEFAULTS }));

/** PUT { comments, reactions, share, questions, answerName, emojis[], hideAfter, fbGroup } */
socialAdmin.put("/admin/site/social", async (req, res) => {
  const d = req.body || {};
  const emojis = [...new Set((Array.isArray(d.emojis) ? d.emojis : []).map(e => String(e).trim()).filter(e => e && e.length <= 8))].slice(0, 10);
  if (!emojis.length) return fail(res, 400, "Au moins un emoji");
  const fbGroup = String(d.fbGroup || "").trim();
  if (fbGroup && !fbGroupOk(fbGroup)) return fail(res, 400, "Adresse du groupe Facebook invalide (https://www.facebook.com/groups/…)");
  const value = { comments: d.comments !== false, reactions: d.reactions !== false, share: d.share !== false, questions: d.questions !== false,
    answerName: clip(d.answerName, 80) || DEFAULTS.answerName, emojis, hideAfter: Math.max(0, Math.min(50, Number(d.hideAfter) || 0)), fbGroup };
  await pool.query(`INSERT INTO site.setting (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [KEY, value]);
  await log(req.user.email, "social-settings", value);
  res.json(await socialSettings(true));
});

/** GET ?status=all|visible|hidden|reported|questions|unanswered&q= */
socialAdmin.get("/admin/site/comments", async (req, res) => {
  const st = String(req.query.status || "all"), q = clip(req.query.q, 100);
  const where = [], args = [];
  if (st === "visible" || st === "hidden") { args.push(st); where.push(`c.status = $${args.length}`); }
  if (st === "reported") where.push(`c.reports > 0`);
  if (st === "questions") where.push(`c.kind = 'question'`);
  if (st === "suggestions") where.push(`c.kind = 'suggestion'`);                  // V0.8.74
  if (st === "unanswered") where.push(`c.kind IN ('question', 'suggestion') AND c.answer IS NULL AND c.status = 'visible'`);
  if (q) { args.push(`%${q}%`); where.push(`(c.author ILIKE $${args.length} OR c.body ILIKE $${args.length} OR c.page ILIKE $${args.length})`); }
  const rows = (await pool.query(`SELECT c.id, c.page, c.lang, c.parent_id, c.kind, c.answer, c.answered_by, c.answered_at, c.author, c.body, c.status, c.reports, c.created_at, c.changed_by, c.changed_at,
      left(c.ip_hash, 8) AS who, EXISTS (SELECT 1 FROM site.comment_block b WHERE b.ip_hash = c.ip_hash) AS blocked,
      (SELECT coalesce(nullif(ch.title->>'fr', ''), nullif(ch.title->>'en', ''), ch.title->>'ar') FROM site.chart ch WHERE 'g-' || ch.id = c.page) AS chart_title
    FROM site.comment c ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY c.created_at DESC LIMIT 300`, args)).rows;
  const totals = (await pool.query(`SELECT count(*)::int AS all, count(*) FILTER (WHERE status = 'hidden')::int AS hidden, count(*) FILTER (WHERE reports > 0)::int AS reported,
    count(*) FILTER (WHERE kind = 'question')::int AS questions, count(*) FILTER (WHERE kind = 'suggestion')::int AS suggestions,
    count(*) FILTER (WHERE kind IN ('question', 'suggestion') AND answer IS NULL AND status = 'visible')::int AS unanswered,
    (SELECT count(*)::int FROM site.reaction) AS reactions, (SELECT count(*)::int FROM site.comment_block) AS blocked FROM site.comment`)).rows[0];
  res.json({ comments: rows, totals });
});

/** POST /admin/site/comments/:id { action: hide | show | delete | block | unblock | answer (answer: text; empty removes it) } */
socialAdmin.post("/admin/site/comments/:id", async (req, res) => {
  const id = Number(req.params.id), action = req.body?.action;
  const c = (await pool.query(`SELECT id, ip_hash, author, page FROM site.comment WHERE id = $1`, [id])).rows[0];
  if (!c) return fail(res, 404, "Commentaire introuvable");
  const who = req.user.email;
  if (action === "hide" || action === "show")
    await pool.query(`UPDATE site.comment SET status = $2, changed_by = $3, changed_at = now() ${action === "show" ? ", reports = 0" : ""} WHERE id = $1`, [id, action === "hide" ? "hidden" : "visible", who]);
  else if (action === "delete") await pool.query(`DELETE FROM site.comment WHERE id = $1`, [id]);
  else if (action === "block") {
    if (!c.ip_hash) return fail(res, 400, "Adresse inconnue");
    await pool.query(`INSERT INTO site.comment_block (ip_hash, created_by) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [c.ip_hash, who]);
    await pool.query(`UPDATE site.comment SET status = 'hidden', changed_by = $2, changed_at = now() WHERE ip_hash = $1`, [c.ip_hash, who]);
    blocked = null;
  } else if (action === "answer") {
    const text = clip(req.body?.answer, 4000);
    await pool.query(`UPDATE site.comment SET kind = CASE WHEN kind = 'suggestion' THEN kind ELSE 'question' END, answer = $2, answered_by = $3, answered_at = $4 WHERE id = $1`,
      [id, text || null, text ? who : null, text ? new Date() : null]);
  } else if (action === "unblock") { await pool.query(`DELETE FROM site.comment_block WHERE ip_hash = $1`, [c.ip_hash]); blocked = null; }
  else return fail(res, 400, "Action inconnue");
  await log(who, `comment-${action}`, { id, page: c.page, author: c.author });
  res.json({ ok: true });
});
