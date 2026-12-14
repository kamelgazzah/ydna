import express, { Router } from "express";
import { isIP } from "node:net";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import { clientIp } from "./client-ip.js";
import { requireAdmin, requireUser } from "./roles.js";
import { pool } from "./db.js";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "./auth.js";
import { config } from "./config.js";
import { publicCors } from "./site/connect.js";

export const visits = Router();

const clip = (v, n) => String(v ?? "").slice(0, n);

// V0.6.1: pages opened from a local copy (localhost, 127.x, 0.0.0.0, ::1, file://) are never recorded.
const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\]|::1)$/i;
export function isLocalUrl(u) {
  if (!u) return false;
  if (u === "null" || /^file:/i.test(u)) return true;
  try { const h = new URL(u).hostname; return LOCAL_HOST.test(h) || h.endsWith(".localhost"); } catch { return false; }
}
// Origin (always sent by the browser with a POST, even "no-cors"); Referer as a fallback
const fromLocalPage = req => isLocalUrl(req.headers.origin) || (!req.headers.origin && isLocalUrl(req.headers.referer));
// The app itself running on a developer machine (http://localhost:3001…); VISITS_ALLOW_LOCAL=1 for tests only
export const appIsLocal = req => process.env.VISITS_ALLOW_LOCAL !== "1" && LOCAL_HOST.test(String(req.headers.host || "").replace(/:\d+$/, ""));

// ---- Public: record one page view (called by the static site) ----
const recordCors = publicCors(["POST"]);   // V0.8.18: CORS_ORIGINS + sites added in Administration → Site public → Connexion
const recordLimit = rateLimit({
  windowMs: 60_000, limit: 60, standardHeaders: "draft-8", legacyHeaders: false,
  keyGenerator: req => ipKeyGenerator(clientIp(req)),   // per visitor, not per Render proxy
});

// text/plain too: the static site sends a "simple" request (no CORS preflight, one round trip)
const recordBody = express.json({ type: ["application/json", "text/plain"], limit: "10kb" });

// ---- V0.7.5: addresses excluded by the admin (his own: home, work…). Nothing coming from them is recorded:
// public site, app screens (with or without an account) and shared-link views. Kept in memory, reloaded on change. ----
let excluded = null, excludedAt = 0;
async function excludedSet() {
  if (!excluded || Date.now() - excludedAt > 5 * 60_000) {
    excluded = new Set((await pool.query("SELECT ip FROM ip_excluded")).rows.map(r => r.ip));
    excludedAt = Date.now();
  }
  return excluded;
}
const forgetExcluded = () => { excluded = null; };
export async function isExcludedIp(ip) { return !!ip && (await excludedSet()).has(ip); }

visits.options("/visits", recordCors);
visits.post("/visits", recordCors, recordLimit, recordBody, async (req, res) => {
  const d = req.body || {};
  const page = clip(d.page, 120);
  if (!/^[\w-]+\.html$/.test(page)) return res.status(400).json({ error: "invalid page" });
  if (fromLocalPage(req) || isLocalUrl(d.ref)) return res.status(204).end();   // local copy: ignored
  if (await isExcludedIp(clientIp(req))) return res.status(202).end();         // V0.7.5: the admin's address
  await pool.query(
    "INSERT INTO visits (site, ip, page, title, lang, referrer) VALUES ('public', $1, $2, $3, $4, $5)",
    [clip(clientIp(req), 45), page, clip(d.title, 200), clip(d.lang, 10), clip(d.ref, 300)]
  );
  res.status(204).end();
});

// ---- V0.8.18: public number of views of a page of the public site, all its languages together (salar_fr.html,
// salar_ar.html… → "salar"), shown in the header of the site. Counted every minute at most per page. ----
const countCors = publicCors(["GET"]);
const countLimit = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false,
  keyGenerator: req => ipKeyGenerator(clientIp(req)) });
const counts = new Map();
export const pageFamily = page => page.replace(/\.html$/, "").replace(/_(en|fr|ar|cn|tur)$/, "");
visits.options("/visits/count", countCors);
visits.get("/visits/count", countCors, countLimit, async (req, res) => {
  const page = clip(req.query.page, 120);
  if (!/^[\w-]+\.html$/.test(page)) return res.status(400).json({ error: "invalid page" });
  const key = pageFamily(page);
  let c = counts.get(key);
  if (!c || Date.now() - c.at > 60_000) {
    const n = (await pool.query(
      `SELECT count(*)::int AS n FROM visits WHERE site = 'public' AND regexp_replace(regexp_replace(page, '\\.html$', ''), '_(en|fr|ar|cn|tur)$', '') = $1`, [key])).rows[0].n;
    c = { n, at: Date.now() };
    counts.set(key, c);
    if (counts.size > 500) counts.delete(counts.keys().next().value);
  }
  res.set("Cache-Control", "public, max-age=60").json({ page: key, views: c.n });
});

// ---- One screen of the app (route change). Signed-in member: his account, no IP (V0.6.1). V0.6.14: a visitor
// without an account (home, sign-in, sign-up form, public shared link…): his IP, like the public site. Admins: never. ----
const appLimit = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false,
  keyGenerator: req => ipKeyGenerator(clientIp(req)) });
visits.post("/visits/app", appLimit, express.json({ limit: "2kb" }), async (req, res) => {
  if (appIsLocal(req)) return res.status(204).end();
  let user = null;
  try { user = (await auth.api.getSession({ headers: fromNodeHeaders(req.headers) }))?.user || null; } catch { /* anonymous */ }
  if (user?.role === "admin" || await isExcludedIp(clientIp(req))) return res.status(204).end();
  const page = clip(req.body?.page, 120);
  if (!/^\/[\w\-/]*$/.test(page)) return res.status(400).json({ error: "invalid page" });
  await pool.query("INSERT INTO visits (site, ip, page, lang, user_id, referrer) VALUES ('ydna', $1, $2, $3, $4, $5)",
    [user ? null : clip(clientIp(req), 45), page, clip(req.body?.lang, 10), user?.id || null, user ? null : clip(req.body?.ref, 300) || null]);
  res.status(204).end();
});

// ---- Private: statistics for the admin ----
const SITES = ["public", "ydna"];
const siteOf = q => (SITES.includes(q) ? q : null);   // null = all

visits.get("/visits/stats", requireAdmin, async (req, res) => {
  const site = siteOf(req.query.site);
  const who = ["member", "anon"].includes(req.query.who) ? req.query.who : null;
  const w = `($1::text IS NULL OR v.site = $1) AND (${who === "member" ? "v.user_id IS NOT NULL" : who === "anon" ? "v.user_id IS NULL" : "true"})`;
  const [totals, byPage, byDay, byCountry, recent] = await Promise.all([
    pool.query(`SELECT
        count(*)::int AS total,
        count(*) FILTER (WHERE created_at > now() - interval '7 days')::int AS last7,
        count(*) FILTER (WHERE created_at > now() - interval '1 day')::int AS last24h,
        count(DISTINCT ip)::int AS unique_ips,
        count(DISTINCT user_id) FILTER (WHERE created_at > now() - interval '7 days')::int AS active_users7
      FROM visits v WHERE ${w}`, [site]),
    pool.query(`SELECT site, page, count(*)::int AS views FROM visits v
      WHERE ${w} AND created_at > now() - interval '30 days' GROUP BY site, page ORDER BY views DESC LIMIT 15`, [site]),
    pool.query(`SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day, count(*)::int AS views
      FROM visits v WHERE ${w} AND created_at > now() - interval '30 days' GROUP BY 1 ORDER BY 1`, [site]),
    pool.query(`SELECT c.country, count(*)::int AS views, count(DISTINCT v.ip)::int AS ips FROM visits v
      LEFT JOIN ip_country c ON c.ip = v.ip
      WHERE ${w} AND v.created_at > now() - interval '30 days' AND v.ip IS NOT NULL
      GROUP BY c.country ORDER BY views DESC`, [site]),
    pool.query(`SELECT v.id, v.created_at, v.site, v.ip, v.page, v.lang, v.referrer, c.country,
        u.email AS user_email, u.name AS user_name
      FROM visits v LEFT JOIN ip_country c ON c.ip = v.ip LEFT JOIN "user" u ON u.id = v.user_id
      WHERE ${w} ORDER BY v.created_at DESC LIMIT 50`, [site]),
  ]);
  res.json({ site: site || "all", who: who || "all", totals: totals.rows[0], byPage: byPage.rows, byDay: byDay.rows,
    byCountry: byCountry.rows, recent: recent.rows, retentionDays: config.visitRetentionDays });
});

// ---- V0.8.41: the list of visits, page by page, with filters; visits by country over a period ----
// Common filters: site, who, from / to (ISO instants computed by the browser in its own time zone, « to » excluded),
// country (code, or « unknown »), ip (part of it), q (page, or the name / e-mail of a member).
const like = x => `%${x.replace(/[\\%_]/g, m => "\\" + m)}%`;
function visitFilter(q) {
  const args = [], where = [];
  const add = (sql, ...v) => { const n = args.length; args.push(...v); where.push(sql.replace(/\$(\d)/g, (_, i) => `$${n + Number(i)}`)); };
  const site = siteOf(q.site);
  if (site) add("v.site = $1", site);
  if (q.who === "member") where.push("v.user_id IS NOT NULL");
  else if (q.who === "anon") where.push("v.user_id IS NULL");
  const at = x => { const d = new Date(String(x || "")); return x && !Number.isNaN(d.getTime()) ? d.toISOString() : null; };
  if (at(q.from)) add("v.created_at >= $1::timestamptz", at(q.from));
  if (at(q.to)) add("v.created_at < $1::timestamptz", at(q.to));
  const c = String(q.country || "").trim().toUpperCase();
  if (c === "UNKNOWN") where.push("v.ip IS NOT NULL AND c.country IS NULL");
  else if (/^[A-Z]{2}$/.test(c)) add("c.country = $1", c);
  const ip = clip(q.ip, 45).trim();
  if (ip) add("v.ip ILIKE $1", like(ip));
  const text = clip(q.q, 100).trim();
  if (text) add("(v.page ILIKE $1 OR u.email ILIKE $1 OR u.name ILIKE $1)", like(text));
  return { where: where.length ? where.join(" AND ") : "true", args };
}
const FROM = `visits v LEFT JOIN ip_country c ON c.ip = v.ip LEFT JOIN "user" u ON u.id = v.user_id`;

visits.get("/visits/list", requireAdmin, async (req, res) => {
  const size = Math.min(200, Math.max(10, Number(req.query.size) || 50));
  const { where, args } = visitFilter(req.query);
  const total = (await pool.query(`SELECT count(*)::int AS n FROM ${FROM} WHERE ${where}`, args)).rows[0].n;
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(req.query.page)) || 1));
  const rows = (await pool.query(`SELECT v.id, v.created_at, v.site, v.ip, v.page, v.lang, v.referrer, c.country,
      u.email AS user_email, u.name AS user_name
    FROM ${FROM} WHERE ${where} ORDER BY v.created_at DESC, v.id DESC LIMIT ${size} OFFSET ${(page - 1) * size}`, args)).rows;
  res.json({ total, page, pages, size, rows });
});

visits.get("/visits/by-country", requireAdmin, async (req, res) => {
  const { where, args } = visitFilter({ ...req.query, country: "", ip: "", q: "" });
  const rows = (await pool.query(`SELECT c.country, count(*)::int AS views, count(DISTINCT v.ip)::int AS ips
    FROM ${FROM} WHERE ${where} AND v.ip IS NOT NULL GROUP BY c.country ORDER BY views DESC`, args)).rows;
  res.json({ rows });
});

// Purge the visit log. confirm=false → only counts; confirm=true → deletes.
// scope: "all" | "before" (with before=YYYY-MM-DD) ; site: "public" | "ydna" | "all"
visits.post("/visits/purge", requireAdmin, express.json(), async (req, res) => {
  const { scope = "all", before, site: s, confirm } = req.body || {};
  const site = siteOf(s);
  if (!["all", "before"].includes(scope)) return res.status(400).json({ error: "Portée de purge invalide" });
  let date = null;
  if (scope === "before") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(before || "")) || Number.isNaN(Date.parse(before))) return res.status(400).json({ error: "Date invalide" });
    date = before;
  }
  const where = "($1::text IS NULL OR site = $1) AND ($2::date IS NULL OR created_at < $2::date)";
  if (!confirm) {
    const n = (await pool.query(`SELECT count(*)::int AS n FROM visits WHERE ${where}`, [site, date])).rows[0].n;
    return res.json({ count: n });
  }
  const r = await pool.query(`DELETE FROM visits WHERE ${where}`, [site, date]);
  console.log(`[visits] purge par ${req.user.email} : ${r.rowCount} visite(s) (site=${site || "tous"}, avant=${date || "—"})`);
  res.json({ deleted: r.rowCount });
});

// Assign a country (ISO 3166-1 alpha-2) to an IP; empty country removes the assignment.
visits.put("/visits/ip-country", requireAdmin, express.json(), async (req, res) => {
  const ip = clip(req.body?.ip, 45).trim();
  const country = String(req.body?.country || "").trim().toUpperCase();
  if (!ip) return res.status(400).json({ error: "Adresse IP manquante" });
  if (!country) {
    await pool.query("DELETE FROM ip_country WHERE ip = $1", [ip]);
    return res.json({ ip, country: null });
  }
  if (!/^[A-Z]{2}$/.test(country)) return res.status(400).json({ error: "Code pays invalide" });
  await pool.query(`INSERT INTO ip_country (ip, country, set_by) VALUES ($1, $2, $3)
    ON CONFLICT (ip) DO UPDATE SET country = EXCLUDED.country, set_by = EXCLUDED.set_by, set_at = now()`, [ip, country, req.user.email]);
  res.json({ ip, country });
});

// ---- V0.7.5: the admin's own addresses ----
// GET → { myIp, mine: excluded?, myVisits: visits already recorded from it, list: [{ ip, label, added_by, added_at, visits }] }
visits.get("/visits/excluded", requireAdmin, async (req, res) => {
  const myIp = clientIp(req);
  const { rows } = await pool.query(`SELECT e.ip, e.label, e.added_by, e.added_at,
      (SELECT count(*)::int FROM visits v WHERE v.ip = e.ip) + (SELECT count(*)::int FROM app_share_view a WHERE a.ip = e.ip) AS visits
    FROM ip_excluded e ORDER BY e.added_at DESC`);
  const mine = (await pool.query(`SELECT (SELECT count(*)::int FROM visits WHERE ip = $1) + (SELECT count(*)::int FROM app_share_view WHERE ip = $1) AS n`, [myIp])).rows[0].n;
  res.json({ myIp, mine: rows.some(r => r.ip === myIp), myVisits: mine, list: rows });
});

// { ip, label?, purge? } → excluded from now on; purge: also deletes the visits already recorded from it
visits.post("/visits/excluded", requireAdmin, express.json(), async (req, res) => {
  const ip = clip(req.body?.ip, 45).trim().replace(/^::ffff:/i, "");
  if (!isIP(ip)) return res.status(400).json({ error: "Adresse IP invalide" });
  const label = clip(req.body?.label, 60).trim() || null;
  await pool.query(`INSERT INTO ip_excluded (ip, label, added_by) VALUES ($1, $2, $3)
    ON CONFLICT (ip) DO UPDATE SET label = COALESCE(EXCLUDED.label, ip_excluded.label)`, [ip, label, req.user.email]);
  forgetExcluded();
  let deleted = 0;
  if (req.body?.purge === true) {
    deleted = (await pool.query("DELETE FROM visits WHERE ip = $1", [ip])).rowCount
      + (await pool.query("DELETE FROM app_share_view WHERE ip = $1", [ip])).rowCount;
  }
  console.log(`[visits] IP exclue par ${req.user.email}${deleted ? ` ; ${deleted} visite(s) supprimée(s)` : ""}`);
  res.json({ ip, label, deleted });
});

visits.delete("/visits/excluded/:ip", requireAdmin, async (req, res) => {
  const r = await pool.query("DELETE FROM ip_excluded WHERE ip = $1", [clip(req.params.ip, 45)]);
  forgetExcluded();
  res.json({ removed: r.rowCount });
});

// ---- V0.7.4: country of an IP detected by ipinfo.io, only on the admin's click ----
// The IP is sent to ipinfo.io (as the 🔍 link already did by hand); a country already set is never replaced.
const PRIVATE_IP = /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1?$|f[cd][0-9a-f]{2}:|fe80:)/i;
export const lookupable = ip => isIP(ip) !== 0 && !PRIVATE_IP.test(ip);

/** ISO country code of a public IP, or null when unknown; throws { status: 429 } when ipinfo.io limits us */
export async function lookupCountry(ip) {
  const url = config.ipLookupUrl.replace("{ip}", encodeURIComponent(ip).replace(/%3A/gi, ":"));
  const r = await fetch(url, { signal: AbortSignal.timeout(6000), headers: { accept: "text/plain" }, redirect: "error" });
  if (r.status === 429) throw Object.assign(new Error("ipinfo.io limite les demandes pour aujourd’hui : réessayez plus tard."), { status: 429 });
  if (!r.ok) return null;
  const c = (await r.text()).trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? c : null;
}

const saveDetected = (ip, country, email) => pool.query(
  `INSERT INTO ip_country (ip, country, set_by) VALUES ($1, $2, $3) ON CONFLICT (ip) DO NOTHING`, [ip, country, `${email} · ipinfo.io`]);

// One IP: { ip } → { ip, country } (country null: unknown to ipinfo.io)
visits.post("/visits/ip-country/detect", requireAdmin, express.json(), async (req, res) => {
  const ip = clip(req.body?.ip, 45).trim();
  if (!lookupable(ip)) return res.status(400).json({ error: "Adresse IP privée ou invalide" });
  const known = await pool.query("SELECT country FROM ip_country WHERE ip = $1", [ip]);
  if (known.rowCount) return res.json({ ip, country: known.rows[0].country, already: true });
  try {
    const country = await lookupCountry(ip);
    if (country) await saveDetected(ip, country, req.user.email);
    res.json({ ip, country });
  } catch (e) {
    res.status(e.status === 429 ? 429 : 502).json({ error: e.status === 429 ? e.message : "ipinfo.io ne répond pas : réessayez plus tard." });
  }
});

// Every IP without a country (most recent first, 50 per click) → { checked, found, unknown, remaining, limited }
const DETECT_MAX = 50;
const unknownIps = new Set();   // unknown to ipinfo.io: not asked again until the server restarts
visits.post("/visits/ip-country/detect-missing", requireAdmin, async (req, res) => {
  const { rows } = await pool.query(`
    SELECT ip FROM (
      SELECT ip, max(created_at) AS last FROM visits WHERE ip IS NOT NULL GROUP BY ip
      UNION ALL SELECT ip, max(at) FROM app_share_view WHERE ip IS NOT NULL GROUP BY ip
    ) x WHERE NOT EXISTS (SELECT 1 FROM ip_country c WHERE c.ip = x.ip)
    GROUP BY ip ORDER BY max(last) DESC`);
  const todo = rows.map(r => r.ip).filter(ip => lookupable(ip) && !unknownIps.has(ip));
  const batch = todo.slice(0, DETECT_MAX);
  let found = 0, unknown = 0, checked = 0, limited = false;
  for (let i = 0; i < batch.length && !limited; i += 4) {   // 4 at a time
    await Promise.all(batch.slice(i, i + 4).map(async ip => {
      try {
        const c = await lookupCountry(ip);
        checked++;
        if (c) { await saveDetected(ip, c, req.user.email); found++; } else { unknown++; unknownIps.add(ip); }
      } catch (e) { if (e.status === 429) limited = true; else { checked++; unknown++; } }
    }));
  }
  console.log(`[visits] pays détectés par ${req.user.email} : ${found} / ${checked} (ipinfo.io)`);
  res.json({ checked, found, unknown, remaining: todo.length - checked, limited });
});

// Delete visits older than the retention period (announced on the privacy page)
export async function purgeOldVisits() {
  const r = await pool.query("DELETE FROM visits WHERE created_at < now() - make_interval(days => $1)", [config.visitRetentionDays]);
  if (r.rowCount) console.log(`Purged ${r.rowCount} old visits`);
}
