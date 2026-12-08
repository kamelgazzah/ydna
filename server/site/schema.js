import { pool } from "../db.js";

// V0.7.0 — content of the public static site (repository « dna », GitHub Pages), managed in Administration →
// Site public. PostgreSQL schema "site". Created at startup, idempotent, additive only. No data is inserted here:
// the admin imports the current content once (content/site.json of the dna repository), then edits and publishes.
export async function migrateSite() {
  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS site;

    -- A page of the site (one file per language). data: files, layout, h1, intro, external, draft
    CREATE TABLE IF NOT EXISTS site.page (
      id          TEXT PRIMARY KEY,
      position    INT NOT NULL DEFAULT 0,
      data        JSONB NOT NULL,
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_by  TEXT
    );

    -- A section of a page (rubrique). type: links | articles | text | contact. data: title, intro, read, text, href, button, gap
    CREATE TABLE IF NOT EXISTS site.block (
      id          SERIAL PRIMARY KEY,
      page_id     TEXT NOT NULL REFERENCES site.page(id) ON DELETE CASCADE,
      key         TEXT NOT NULL,
      type        TEXT NOT NULL,
      position    INT NOT NULL DEFAULT 0,
      data        JSONB NOT NULL,
      UNIQUE (page_id, key)
    );

    -- A link or an article card. status: published | hidden | archived. data: title, titleLang, label, icon, tag, sum, badge, keepCase
    CREATE TABLE IF NOT EXISTS site.item (
      id          SERIAL PRIMARY KEY,
      block_id    INT NOT NULL REFERENCES site.block(id) ON DELETE RESTRICT,
      key         TEXT NOT NULL,
      position    INT NOT NULL DEFAULT 0,
      url         TEXT,
      page_ref    TEXT,
      status      TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden', 'archived')),
      added       DATE,
      data        JSONB NOT NULL,
      link_check  JSONB,                      -- last « Vérifier les liens »: { at, status, ok, note }
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      created_by  TEXT,
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_by  TEXT
    );
    CREATE INDEX IF NOT EXISTS site_item_block_idx ON site.item (block_id);

    -- Texts of the interface of the site (search, « Nouveautés »…) and the list of languages
    CREATE TABLE IF NOT EXISTS site.setting (
      key         TEXT PRIMARY KEY,
      value       JSONB NOT NULL
    );

    CREATE TABLE IF NOT EXISTS site.change_log (
      id          SERIAL PRIMARY KEY,
      item_id     INT,
      block_id    INT,
      action      TEXT NOT NULL,
      changes     JSONB,
      user_email  TEXT,
      at          TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS site_change_log_item_idx ON site.change_log (item_id);

    -- Publications: where, which commit, region hash of every file written (to detect edits made outside SmartDNA)
    CREATE TABLE IF NOT EXISTS site.publish (
      id          SERIAL PRIMARY KEY,
      at          TIMESTAMPTZ NOT NULL DEFAULT now(),
      user_email  TEXT,
      target      TEXT NOT NULL,
      commit_sha  TEXT,
      files       JSONB,
      summary     JSONB
    );
  `);
}
