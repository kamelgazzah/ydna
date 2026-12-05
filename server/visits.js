import express, { Router } from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "./auth.js";
import { pool } from "./db.js";
import { config, isAllowed } from "./config.js";

export const visits = Router();

const clip = (v, n) => String(v ?? "").slice(0, n);

// ---- Public: record one page view (called by the static site) ----
const recordCors = cors({ origin: config.corsOrigins, methods: ["POST"] });
const recordLimit = rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: "draft-8", legacyHeaders: false });

// text/plain too: the static site sends a "simple" request (no CORS preflight, one round trip)
const recordBody = express.json({ type: ["application/json", "text/plain"], limit: "10kb" });

visits.options("/visits", recordCors);
visits.post("/visits", recordCors, recordLimit, recordBody, async (req, res) => {
  const d = req.body || {};
  const page = clip(d.page, 120);
  if (!/^[\w-]+\.html$/.test(page)) return res.status(400).json({ error: "invalid page" });
  await pool.query(
    "INSERT INTO visits (ip, page, title, lang, referrer) VALUES ($1, $2, $3, $4, $5)",
    [clip(req.ip, 45), page, clip(d.title, 200), clip(d.lang, 10), clip(d.ref, 300)]
  );
  res.status(204).end();
});

// ---- Private: statistics for the signed-in owner ----
async function requireOwner(req, res, next) {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  if (!session) return res.status(401).json({ error: "not signed in" });
  if (!isAllowed(session.user.email)) return res.status(403).json({ error: "forbidden" });
  req.user = session.user;
  next();
}

visits.get("/visits/stats", requireOwner, async (_req, res) => {
  const [totals, byPage, byDay, recent] = await Promise.all([
    pool.query(`SELECT
        count(*)::int AS total,
        count(*) FILTER (WHERE created_at > now() - interval '7 days')::int AS last7,
        count(*) FILTER (WHERE created_at > now() - interval '1 day')::int AS last24h,
        count(DISTINCT ip)::int AS unique_ips
      FROM visits`),
    pool.query(`SELECT page, count(*)::int AS views FROM visits
      WHERE created_at > now() - interval '30 days' GROUP BY page ORDER BY views DESC LIMIT 15`),
    pool.query(`SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day, count(*)::int AS views
      FROM visits WHERE created_at > now() - interval '30 days' GROUP BY 1 ORDER BY 1`),
    pool.query(`SELECT created_at, ip, page, lang, referrer FROM visits ORDER BY created_at DESC LIMIT 50`),
  ]);
  res.json({ totals: totals.rows[0], byPage: byPage.rows, byDay: byDay.rows, recent: recent.rows });
});

// Delete visits older than the retention period (announced on the privacy page)
export async function purgeOldVisits() {
  const r = await pool.query("DELETE FROM visits WHERE created_at < now() - make_interval(days => $1)", [config.visitRetentionDays]);
  if (r.rowCount) console.log(`Purged ${r.rowCount} old visits`);
}
