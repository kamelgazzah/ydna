import { pool } from "../db.js";

// Family-tree module: PostgreSQL schema "tree" (created at startup, idempotent).
export async function migrateTree() {
  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS tree;

    CREATE TABLE IF NOT EXISTS tree.family (
      id          SERIAL PRIMARY KEY,
      slug        TEXT NOT NULL UNIQUE,
      name_ar     TEXT,
      name_lat    TEXT,
      description TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS tree.import_batch (
      id         SERIAL PRIMARY KEY,
      family_id  INT REFERENCES tree.family(id) ON DELETE SET NULL,
      filename   TEXT,
      format     TEXT,
      stats      JSONB,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    -- One row per person; ancestors shared by several families are stored once (legacy_id = id in the source data).
    CREATE TABLE IF NOT EXISTS tree.person (
      id               SERIAL PRIMARY KEY,
      legacy_id        BIGINT UNIQUE,
      legacy_father_id BIGINT,
      father_id        INT REFERENCES tree.person(id) ON DELETE SET NULL,
      first_name_ar    TEXT,
      first_name_lat   TEXT,
      name_lat_auto    BOOLEAN NOT NULL DEFAULT true,
      family_name_ar   TEXT,
      family_name_lat  TEXT,
      gender           CHAR(1) CHECK (gender IN ('M', 'F')),
      mother_name_ar   TEXT,
      mother_name_lat  TEXT,
      birth_year       INT,
      death_year       INT,
      living           TEXT NOT NULL DEFAULT 'unknown' CHECK (living IN ('unknown', 'living', 'deceased')),
      living_source    TEXT NOT NULL DEFAULT 'import',      -- 'import' (presumed by rule) or 'admin'
      consent          BOOLEAN NOT NULL DEFAULT false,      -- a living person shown only with consent
      notes            TEXT,
      photo_url        TEXT,
      manual_edit      BOOLEAN NOT NULL DEFAULT false,      -- edited by the admin: re-imports leave it untouched
      import_batch_id  INT REFERENCES tree.import_batch(id) ON DELETE SET NULL,
      created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_by       TEXT
    );
    CREATE INDEX IF NOT EXISTS person_father_idx ON tree.person (father_id);
    CREATE INDEX IF NOT EXISTS person_legacy_father_idx ON tree.person (legacy_father_id);
    -- V0.5.5: display order among the children of the same father (NULL = import order, i.e. by id).
    -- Only the admin's "Avant / Après" buttons write it, for the children of one father at a time.
    ALTER TABLE tree.person ADD COLUMN IF NOT EXISTS sibling_order INT;

    CREATE TABLE IF NOT EXISTS tree.family_person (
      family_id INT NOT NULL REFERENCES tree.family(id) ON DELETE CASCADE,
      person_id INT NOT NULL REFERENCES tree.person(id) ON DELETE CASCADE,
      PRIMARY KEY (family_id, person_id)
    );

    -- Members allowed to see a family's tree (granted by the admin after validation)
    CREATE TABLE IF NOT EXISTS tree.member_access (
      user_id    TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      family_id  INT NOT NULL REFERENCES tree.family(id) ON DELETE CASCADE,
      granted_by TEXT,
      granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, family_id)
    );

    -- Audit trail of changes (kept even if the person is deleted)
    CREATE TABLE IF NOT EXISTS tree.change_log (
      id         BIGSERIAL PRIMARY KEY,
      person_id  INT,
      action     TEXT NOT NULL,
      changes    JSONB,
      user_email TEXT,
      at         TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
}
