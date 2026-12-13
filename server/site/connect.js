// V0.8.18 — Administration → Site public → Connexion. The public static site (dna repository) reads the address of
// this API in its file site-config.json, published from here: moving the API to another host = change the address
// here and publish, nothing to edit in the site. The sites allowed to call the public API (CORS) are those of the
// environment (CORS_ORIGINS) plus the ones listed here.
import cors from "cors";
import { pool } from "../db.js";
import { config } from "../config.js";

const KEY = "connect";
let cache = null, at = 0;

/** { api, origins[], publishedAt, publishedApi } */
export async function connectSettings(fresh = false) {
  if (fresh || !cache || Date.now() - at > 60_000) {
    const r = (await pool.query(`SELECT value FROM site.setting WHERE key = $1`, [KEY])).rows[0];
    cache = { api: "", origins: [], ...(r?.value || {}) };
    at = Date.now();
  }
  return cache;
}

export async function saveConnect(db, value) {
  await db.query(`INSERT INTO site.setting (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [KEY, value]);
  cache = null;
}

/** http(s) origin without path ("https://kamelgazzah.github.io"), or null */
export function cleanOrigin(s) {
  try { const u = new URL(String(s).trim()); return /^https?:$/.test(u.protocol) ? u.origin : null; } catch { return null; }
}

async function allowed(origin) {
  if (!origin) return false;
  if (config.corsOrigins.includes(origin)) return true;
  return (await connectSettings()).origins.includes(origin);
}

/** CORS of the routes called by the public site */
export const publicCors = methods => cors({
  methods,
  origin: (origin, cb) => { allowed(origin).then(ok => cb(null, ok), () => cb(null, false)); },
});
