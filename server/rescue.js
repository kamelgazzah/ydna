import express, { Router } from "express";
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { pool } from "./db.js";
import { VERSION } from "./version.js";
import { clientIp } from "./client-ip.js";
import { dbProvider } from "./system.js";

// V0.8.97 — the server runs without its database.
//  • start: the migrations are tried; if the database does not answer, the server listens anyway in « rescue mode »
//    and tries again every minute; once it answers, the migrations run and the normal mode comes back.
//  • while running: the database is pinged every minute; after 3 failures in a row, rescue mode; back when it answers.
//  • rescue mode: /api/* answers 503 « Base de données indisponible » (except health, config, rescue); the pages load
//    and show a banner.
//  • rescue sign-in (/rescue): e-mail + password checked against RESCUE_ADMIN_EMAIL and RESCUE_ADMIN_PASSWORD_HASH
//    (scrypt, never the password itself), ONLY while the database is down; 5 tries per 15 min per IP; signed cookie, 2 h.

const RETRY_MS = Math.max(5000, Number(process.env.DB_RETRY_MS) || 60_000), PING_FAILS = 3, SESSION_MS = 2 * 3600_000, COOKIE = "ydna_rescue";

export const dbState = { status: "starting", since: new Date(), lastError: null, attempts: 0, nextAt: null, readyAt: null };
const isUp = () => dbState.status === "up";

/** An error as it may be shown: code and message, never an address, user or password. */
export function sanitize(e) {
  const msg = String(e?.message || e || "").replace(/postgres(ql)?:\/\/\S+/gi, "postgresql://…").replace(/password=[^,;\s]*/gi, "password=…")
    .replace(/\[?[0-9a-f:]*:[0-9a-f:]+\]?:\d+/gi, "…").replace(/\b\d{1,3}(\.\d{1,3}){3}(:\d+)?\b/g, "…")   // IP addresses and ports
    .replace(/\b[a-z0-9-]+(\.[a-z0-9-]+)+\.[a-z]{2,}(:\d+)?\b/gi, "…").slice(0, 300);                     // host names
  return { code: e?.code || null, message: msg };
}

let migrateFn = null, afterFn = null, retryTimer = null, pingTimer = null, pingFails = 0, migrating = null;

/** One try: run the migrations (first time) or just check the database (after a runtime failure). */
async function attempt() {
  if (migrating) return migrating;
  migrating = (async () => {
    dbState.attempts++;
    try {
      if (!dbState.readyAt) {
        await migrateFn();
        dbState.readyAt = new Date();
        afterFn?.();
      } else await pool.query("SELECT 1");
      if (dbState.status !== "up") console.log(`[db] base de données disponible (essai ${dbState.attempts})`);
      Object.assign(dbState, { status: "up", since: new Date(), lastError: null, nextAt: null, attempts: 0 });
      pingFails = 0;
      return true;
    } catch (e) {
      const err = sanitize(e);
      if (dbState.status !== "down") { dbState.since = new Date(); console.error(`[db] base de données indisponible : ${err.code || ""} ${err.message}`); }
      Object.assign(dbState, { status: "down", lastError: { ...err, at: new Date() }, nextAt: new Date(Date.now() + RETRY_MS) });
      return false;
    } finally { migrating = null; }
  })();
  return migrating;
}

function scheduleRetry() {
  clearTimeout(retryTimer);
  retryTimer = setTimeout(async () => { if (!(await attempt())) scheduleRetry(); }, RETRY_MS);
  retryTimer.unref?.();
}

/** Start: true when the database answered at the first try. migrations: async fn; after: started once ready. */
export async function startDatabase(migrations, after) {
  migrateFn = migrations; afterFn = after;
  const ok = await attempt();
  if (!ok) scheduleRetry();
  pingTimer = setInterval(async () => {
    if (!isUp()) return;
    try { await pool.query("SELECT 1"); pingFails = 0; } catch (e) {
      pingFails++;
      dbState.lastError = { ...sanitize(e), at: new Date() };
      if (pingFails >= PING_FAILS) {
        Object.assign(dbState, { status: "down", since: new Date(), nextAt: new Date(Date.now() + RETRY_MS) });
        console.error(`[db] base de données perdue après ${PING_FAILS} essais`);
        scheduleRetry();
      }
    }
  }, RETRY_MS);
  pingTimer.unref?.();
  return ok;
}

// ---- gate: /api/* without database ----
const OPEN = /^\/api\/(health|config|rescue)(\/|$)/;
export function degradedGate(req, res, next) {
  if (isUp() || !req.path.startsWith("/api/") || OPEN.test(req.path)) return next();
  res.status(503).json({ error: dbState.status === "starting" ? "Démarrage en cours, réessayez dans un instant" : "Base de données indisponible", degraded: true });
}
export const healthPayload = () => ({ ok: true, version: VERSION, db: dbState.status });

// ---- rescue sign-in ----
const KEY = createHash("sha256").update("ydna-rescue:" + (process.env.BETTER_AUTH_SECRET || randomBytes(32).toString("hex"))).digest();
const sign = s => createHmac("sha256", KEY).update(s).digest("base64url");

/** Hash format: scrypt$N$r$p$salt(base64)$hash(base64) — made by scripts/rescue-hash.mjs (npm run rescue:hash). */
export function checkHash(password, stored) {
  const m = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([A-Za-z0-9+/=]+)\$([A-Za-z0-9+/=]+)$/.exec(String(stored || "").trim());
  if (!m) return false;
  const [N, r, p] = [Number(m[1]), Number(m[2]), Number(m[3])], salt = Buffer.from(m[4], "base64"), want = Buffer.from(m[5], "base64");
  if (N > 1 << 20 || r > 32 || p > 16 || want.length < 16) return false;
  const got = scryptSync(String(password), salt, want.length, { N, r, p, maxmem: 256 * 1024 * 1024 });
  return timingSafeEqual(got, want);
}
const configured = () => Boolean(process.env.RESCUE_ADMIN_EMAIL && process.env.RESCUE_ADMIN_PASSWORD_HASH);

function readSession(req) {
  const raw = String(req.headers.cookie || "").split(/;\s*/).find(c => c.startsWith(COOKIE + "="));
  if (!raw) return null;
  const [body, mac] = raw.slice(COOKIE.length + 1).split(".");
  if (!body || !mac) return null;
  const a = Buffer.from(sign(body)), b = Buffer.from(mac);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    return s.exp > Date.now() ? s : null;
  } catch { return null; }
}
const cookieOpts = req => `Path=/; HttpOnly; SameSite=Strict${req.secure || req.headers["x-forwarded-proto"] === "https" ? "; Secure" : ""}`;

const tries = new Map();   // ip → [timestamps]
const WINDOW = 15 * 60_000, MAX_TRIES = 5;
function limited(ip) {
  const now = Date.now(), list = (tries.get(ip) || []).filter(t => now - t < WINDOW);
  tries.set(ip, list);
  if (tries.size > 5000) for (const [k, v] of tries) if (!v.some(t => now - t < WINDOW)) tries.delete(k);
  return list.length >= MAX_TRIES;
}

export const rescue = Router();
rescue.use("/rescue", express.json({ limit: "4kb" }));

// what anybody may know: whether the database is down and whether a rescue sign-in exists (nothing else)
rescue.get("/rescue/state", (req, res) => res.json({ db: dbState.status, configured: configured(), signedIn: Boolean(readSession(req)) && !isUp() }));

rescue.post("/rescue/login", (req, res) => {
  const ip = clientIp(req);
  if (isUp()) return res.status(409).json({ error: "La base de données fonctionne : connectez-vous normalement" });
  if (!configured()) return res.status(503).json({ error: "Connexion de secours non configurée (RESCUE_ADMIN_EMAIL et RESCUE_ADMIN_PASSWORD_HASH dans Render)" });
  if (limited(ip)) return res.status(429).json({ error: "Trop d’essais : réessayez dans 15 minutes" });
  tries.get(ip).push(Date.now());
  const email = String(req.body?.email || "").trim().toLowerCase(), password = String(req.body?.password || "");
  let ok = false;
  try { ok = checkHash(password, process.env.RESCUE_ADMIN_PASSWORD_HASH); } catch { ok = false; }
  ok = ok && email === String(process.env.RESCUE_ADMIN_EMAIL).trim().toLowerCase();
  if (!ok) {
    console.warn(`[rescue] connexion de secours refusée (${ip})`);
    return res.status(401).json({ error: "E-mail ou mot de passe incorrect" });
  }
  tries.delete(ip);
  const body = Buffer.from(JSON.stringify({ email, exp: Date.now() + SESSION_MS })).toString("base64url");
  res.setHeader("Set-Cookie", `${COOKIE}=${body}.${sign(body)}; Max-Age=${SESSION_MS / 1000}; ${cookieOpts(req)}`);
  console.warn(`[rescue] connexion de secours ouverte (${ip})`);
  res.json({ ok: true });
});

rescue.post("/rescue/logout", (req, res) => {
  res.setHeader("Set-Cookie", `${COOKIE}=; Max-Age=0; ${cookieOpts(req)}`);
  res.json({ ok: true });
});

function requireRescue(req, res, next) {
  const s = readSession(req);
  if (!s) return res.status(401).json({ error: "Connexion de secours requise" });
  if (isUp()) return res.status(409).json({ error: "La base de données fonctionne : connectez-vous normalement", db: "up" });
  req.rescue = s; next();
}

rescue.get("/rescue/status", requireRescue, (req, res) => res.json({
  db: { ...dbState, provider: dbProvider() }, retryMs: RETRY_MS,
  app: { version: VERSION, node: process.version, uptimeSeconds: Math.round(process.uptime()), onRender: Boolean(process.env.RENDER) },
  session: { email: req.rescue.email, exp: new Date(req.rescue.exp) },
}));

rescue.post("/rescue/retry", requireRescue, async (_req, res) => {
  const ok = await attempt();
  if (!ok) scheduleRetry();
  res.json({ ok, db: dbState.status, lastError: dbState.lastError });
});
