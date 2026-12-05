import pg from "pg";
import { config } from "./config.js";

// Neon (and most hosted Postgres) require TLS; local Docker Postgres does not.
const needsSsl = /sslmode=require|neon\.tech/.test(config.databaseUrl || "");

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  ssl: needsSsl ? { rejectUnauthorized: true } : undefined,
  max: 5,
});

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
}
