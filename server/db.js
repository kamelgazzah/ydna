import pg from "pg";
import { config } from "./config.js";

// Neon (and most hosted Postgres) require TLS; local Docker Postgres does not.
const needsSsl = /sslmode=require|neon\.tech/.test(config.databaseUrl || "");

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  ssl: needsSsl ? { rejectUnauthorized: true } : undefined,
  max: 5,
  connectionTimeoutMillis: 15000,   // V0.8.97: a database that does not answer fails within 15 s (rescue mode) instead of hanging
});
// V0.8.97: an idle connection dropped by the host must not stop the server (pg emits « error » on the pool)
pool.on("error", e => console.error(`[db] connexion perdue : ${e.code || ""} ${String(e.message || "").slice(0, 200)}`));

// V0.8.103: the long searches of Administration → Population (list, counts, name suggestions) take their connections
// from a pool of their own, so that they never hold up the sign-in, the session and the other pages (5 connections above).
// A search waits its turn here (up to a minute) instead of failing; a search given up meanwhile never runs.
export const searchPool = new pg.Pool({
  connectionString: config.databaseUrl,
  ssl: needsSsl ? { rejectUnauthorized: true } : undefined,
  max: Number(process.env.DB_SEARCH_POOL_MAX) || 3,
  connectionTimeoutMillis: 60000,
});
searchPool.on("error", e => console.error(`[db] connexion de recherche perdue : ${e.code || ""} ${String(e.message || "").slice(0, 200)}`));
/** V0.8.103: a connection of its own, outside both pools (long background work); the caller ends it */
export async function ownClient() {
  const c = new pg.Client({ connectionString: config.databaseUrl, ssl: needsSsl ? { rejectUnauthorized: true } : undefined });
  c.on("error", () => {});
  await c.connect();
  return c;
}

// App tables (Better Auth creates its own tables: user, session, account, verification)
export async function migrateApp() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS visits (
      id         BIGSERIAL PRIMARY KEY,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      ip         TEXT,
      page       TEXT NOT NULL,
      title      TEXT,
      lang       TEXT,
      referrer   TEXT
    );
    CREATE INDEX IF NOT EXISTS visits_created_at_idx ON visits (created_at DESC);
  `);
  // V0.6.1: visits of the protected app (site 'ydna', signed-in user) next to the public site ('public');
  // country assigned by the admin to an IP; visits made from local pages removed (never recorded again).
  await pool.query(`
    ALTER TABLE visits ADD COLUMN IF NOT EXISTS site TEXT NOT NULL DEFAULT 'public';
    ALTER TABLE visits ADD COLUMN IF NOT EXISTS user_id TEXT;
    CREATE INDEX IF NOT EXISTS visits_site_created_idx ON visits (site, created_at DESC);
    CREATE TABLE IF NOT EXISTS ip_country (
      ip      TEXT PRIMARY KEY,
      country TEXT NOT NULL CHECK (country ~ '^[A-Z]{2}$'),
      set_by  TEXT,
      set_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    -- V0.7.5: the admin's own addresses (home, work…): visits coming from them are not recorded
    CREATE TABLE IF NOT EXISTS ip_excluded (
      ip       TEXT PRIMARY KEY,
      label    TEXT,
      added_by TEXT,
      added_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  const local = await pool.query(String.raw`DELETE FROM visits WHERE referrer ~* '^https?://(localhost|127\.|0\.0\.0\.0|\[::1\])([:/]|$)'`);
  if (local.rowCount) console.log(`[visits] ${local.rowCount} visite(s) faite(s) depuis localhost supprimée(s)`);
}
