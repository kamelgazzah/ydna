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

    -- V0.6.4: spouses. A marriage links a husband and a wife (several wives, remarriages); the spouse can be a
    -- person of any tree or a person created for the marriage (then in no family: shown next to the spouse).
    -- mother_id: mother of a child (one of the father's wives). father_name_*: filiation ("bent …") of a person
    -- whose father is not in the trees. Additive only: no existing row is changed.
    ALTER TABLE tree.person ADD COLUMN IF NOT EXISTS mother_id INT REFERENCES tree.person(id) ON DELETE SET NULL;
    ALTER TABLE tree.person ADD COLUMN IF NOT EXISTS father_name_ar TEXT;
    ALTER TABLE tree.person ADD COLUMN IF NOT EXISTS father_name_lat TEXT;
    -- V0.6.6: accepted members see the whole tree; the admin can hide a person from them (GDPR objection)
    ALTER TABLE tree.person ADD COLUMN IF NOT EXISTS hidden_from_members BOOLEAN NOT NULL DEFAULT false;
    CREATE INDEX IF NOT EXISTS person_mother_idx ON tree.person (mother_id);
    CREATE TABLE IF NOT EXISTS tree.marriage (
      id            SERIAL PRIMARY KEY,
      husband_id    INT NOT NULL REFERENCES tree.person(id) ON DELETE CASCADE,
      wife_id       INT NOT NULL REFERENCES tree.person(id) ON DELETE CASCADE,
      sort_order    INT,                                -- 1st, 2nd wife… (NULL = by year, then creation)
      marriage_year INT,
      end_reason    TEXT CHECK (end_reason IN ('divorce', 'widowhood')),
      notes         TEXT,
      created_by    TEXT,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (husband_id, wife_id),
      CHECK (husband_id <> wife_id)
    );
    CREATE INDEX IF NOT EXISTS marriage_wife_idx ON tree.marriage (wife_id);

    -- Audit trail of changes (kept even if the person is deleted)
    CREATE TABLE IF NOT EXISTS tree.change_log (
      id         BIGSERIAL PRIMARY KEY,
      person_id  INT,
      action     TEXT NOT NULL,
      changes    JSONB,
      user_email TEXT,
      at         TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    -- V0.7.12: journal of the family trees (newest first)
    CREATE INDEX IF NOT EXISTS tree_change_log_at_idx ON tree.change_log (at DESC);
    CREATE INDEX IF NOT EXISTS tree_change_log_person_idx ON tree.change_log (person_id);

    -- V0.8.30: former identifiers (address ?f=…) of a renamed tree, so that old links and bookmarks still open it
    CREATE TABLE IF NOT EXISTS tree.family_alias (
      slug       TEXT PRIMARY KEY,
      family_id  INT NOT NULL REFERENCES tree.family(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    -- V0.8.55: favourite trees of each account (shown first in the list of trees)
    CREATE TABLE IF NOT EXISTS tree.favorite (
      user_id    TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      family_id  INT NOT NULL REFERENCES tree.family(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, family_id)
    );
  `);
}
