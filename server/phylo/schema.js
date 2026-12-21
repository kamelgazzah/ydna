import { pool } from "../db.js";

// Y-SNP phylogeny module (V0.6.3, lot Y1): PostgreSQL schema "phylo", separate from the family tree ("tree").
// Created at startup, idempotent, additive only. No data is inserted here: trees are imported by the admin
// (Administration → Phylogénie) from an extract of the YFull YTree (CC BY 4.0) made with scripts/yfull-extract.mjs.
export async function migratePhylo() {
  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS phylo;

    -- One haplogroup tree (e.g. slug "j-sk1382", root "J-SK1382"), with the source it was imported from
    CREATE TABLE IF NOT EXISTS phylo.tree (
      id             SERIAL PRIMARY KEY,
      slug           TEXT NOT NULL UNIQUE,
      root_name      TEXT NOT NULL,
      upstream       TEXT,                 -- parent of the root in the source tree (e.g. J-Z7706)
      title          TEXT,
      source         TEXT,                 -- e.g. "YFull YTree"
      source_version TEXT,
      license        TEXT,
      license_url    TEXT,
      source_url     TEXT,
      repo_url       TEXT,
      imported_at    TIMESTAMPTZ,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS phylo.import_batch (
      id             SERIAL PRIMARY KEY,
      tree_id        INT REFERENCES phylo.tree(id) ON DELETE SET NULL,
      filename       TEXT,
      source_version TEXT,
      stats          JSONB,
      created_by     TEXT,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    -- A branch of the tree. Ages are in years before present, as given by the source (YFull: formed / TMRCA
    -- with their confidence interval). Re-imports update the source fields and never touch the admin's notes.
    CREATE TABLE IF NOT EXISTS phylo.node (
      id              SERIAL PRIMARY KEY,
      tree_id         INT NOT NULL REFERENCES phylo.tree(id) ON DELETE CASCADE,
      name            TEXT NOT NULL,
      parent_id       INT REFERENCES phylo.node(id) ON DELETE SET NULL,
      is_paragroup    BOOLEAN NOT NULL DEFAULT false,   -- "J-SK1382*": lines under the node but in none of its known subclades
      formed          INT, formed_low INT, formed_high INT,
      tmrca           INT, tmrca_low  INT, tmrca_high  INT,
      in_source       BOOLEAN NOT NULL DEFAULT true,    -- false: absent from the last import (kept, flagged)
      notes           TEXT,
      import_batch_id INT REFERENCES phylo.import_batch(id) ON DELETE SET NULL,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_by      TEXT,
      UNIQUE (tree_id, name)
    );
    CREATE INDEX IF NOT EXISTS phylo_node_parent_idx ON phylo.node (parent_id);

    -- SNPs of a node (one or more equivalent SNPs per node); "Y13969/FGC30642" = name Y13969, alias FGC30642
    CREATE TABLE IF NOT EXISTS phylo.snp (
      id       SERIAL PRIMARY KEY,
      tree_id  INT NOT NULL REFERENCES phylo.tree(id) ON DELETE CASCADE,
      node_id  INT NOT NULL REFERENCES phylo.node(id) ON DELETE CASCADE,
      name     TEXT NOT NULL,
      aliases  TEXT[] NOT NULL DEFAULT '{}',
      UNIQUE (tree_id, name)
    );
    CREATE INDEX IF NOT EXISTS phylo_snp_node_idx ON phylo.snp (node_id);

    -- Where a node comes from (Y1: yfull; Y2: theytree / ftdna names and links entered by hand)
    CREATE TABLE IF NOT EXISTS phylo.node_source (
      node_id      INT NOT NULL REFERENCES phylo.node(id) ON DELETE CASCADE,
      source       TEXT NOT NULL,
      ext_name     TEXT,
      url          TEXT,
      version      TEXT,
      retrieved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (node_id, source)
    );

    -- Members allowed to see a haplogroup tree (the admin sees every tree)
    CREATE TABLE IF NOT EXISTS phylo.member_access (
      user_id    TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      tree_id    INT NOT NULL REFERENCES phylo.tree(id) ON DELETE CASCADE,
      granted_by TEXT,
      granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, tree_id)
    );

    -- V0.6.9: manual editing by the admin. manual = node / SNP added by hand (kept by re-imports);
    -- manual_parent = YFull node moved by hand (a re-import leaves it where the admin put it)
    ALTER TABLE phylo.node ADD COLUMN IF NOT EXISTS manual BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE phylo.node ADD COLUMN IF NOT EXISTS manual_parent BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE phylo.snp ADD COLUMN IF NOT EXISTS manual BOOLEAN NOT NULL DEFAULT false;

    -- V0.6.10: role of a member in a haplogroup tree: reader (read only) or contributor (edits branches, SNPs, notes)
    ALTER TABLE phylo.member_access ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'reader';

    -- V0.6.9 (lot Y3 early): persons attached to a branch. GENETIC DATA (GDPR art. 9): the routes are locked in
    -- production until the compliance lot (V0.11); fictitious persons only in development.
    CREATE TABLE IF NOT EXISTS phylo.sample (
      id          SERIAL PRIMARY KEY,
      tree_id     INT NOT NULL REFERENCES phylo.tree(id) ON DELETE CASCADE,
      node_id     INT NOT NULL REFERENCES phylo.node(id) ON DELETE CASCADE,
      person_id   INT REFERENCES tree.person(id) ON DELETE SET NULL,   -- person of the family tree, or…
      label       TEXT,                                                 -- …a free name
      country     TEXT, region TEXT, place TEXT, tribe TEXT,
      source      TEXT,
      notes       TEXT,
      created_by  TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_by  TEXT
    );
    CREATE INDEX IF NOT EXISTS phylo_sample_node_idx ON phylo.sample (node_id);

    CREATE TABLE IF NOT EXISTS phylo.change_log (
      id         BIGSERIAL PRIMARY KEY,
      tree_id    INT,
      node_id    INT,
      action     TEXT NOT NULL,
      changes    JSONB,
      user_email TEXT,
      at         TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    -- V0.6.19: SNPs of the source moved by hand to a sub-branch created by splitting their branch (from_node).
    -- Re-applied after each import while the source still places the SNP on from_node; dropped when the source
    -- itself moved it elsewhere (the source wins). A manual SNP needs no record: imports never move it.
    CREATE TABLE IF NOT EXISTS phylo.snp_move (
      tree_id    INT NOT NULL REFERENCES phylo.tree(id) ON DELETE CASCADE,
      snp_name   TEXT NOT NULL,
      from_node  TEXT NOT NULL,
      node_id    INT NOT NULL REFERENCES phylo.node(id) ON DELETE CASCADE,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (tree_id, snp_name)
    );
    CREATE INDEX IF NOT EXISTS phylo_snp_move_node_idx ON phylo.snp_move (node_id);
    -- V0.6.19: branch created by splitting its parent (it can be undone: « Annuler ce découpage »)
    ALTER TABLE phylo.node ADD COLUMN IF NOT EXISTS split BOOLEAN NOT NULL DEFAULT false;
    -- V0.7.7: branch inserted between a branch and its parent (it can be undone: « Annuler cette insertion »)
    ALTER TABLE phylo.node ADD COLUMN IF NOT EXISTS inserted BOOLEAN NOT NULL DEFAULT false;
    -- V0.7.10: countries where a branch has been found (ISO 3166-1 alpha-2), entered by hand from published sources.
    -- Aggregated per branch: no person, no count. Kept by imports (a node is never deleted by an import).
    CREATE TABLE IF NOT EXISTS phylo.node_country (
      node_id  INT NOT NULL REFERENCES phylo.node(id) ON DELETE CASCADE,
      tree_id  INT NOT NULL REFERENCES phylo.tree(id) ON DELETE CASCADE,
      country  CHAR(2) NOT NULL,
      source   TEXT,
      added_by TEXT,
      added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (node_id, country)
    );
    CREATE INDEX IF NOT EXISTS phylo_node_country_tree_idx ON phylo.node_country (tree_id);
    -- V0.7.12: journal of a whole tree (newest first)
    CREATE INDEX IF NOT EXISTS phylo_change_log_tree_at_idx ON phylo.change_log (tree_id, at DESC);
    -- V0.8.98: general undo from the journal. An operation (rows written together: same tree, action, instant and
    -- author) is marked undone; the undo itself is logged (action 'undo', or node-unsplit / node-uninsert, with undoOf).
    ALTER TABLE phylo.change_log ADD COLUMN IF NOT EXISTS undone_at TIMESTAMPTZ;
    ALTER TABLE phylo.change_log ADD COLUMN IF NOT EXISTS undone_by TEXT;
    -- V0.8.98: name of a source branch renamed by hand (insertion of a parent branch): imports and YFull updates
    -- still find it under its source name. NULL = not renamed (or a branch added by hand).
    ALTER TABLE phylo.node ADD COLUMN IF NOT EXISTS source_name TEXT;
    -- V0.8.106: recurrent SNP (the same mutation appeared twice, in different lineages): a SNP of phylo.snp, kept on
    -- its branch, also recorded here on another branch, by hand. Imports never touch this table.
    CREATE TABLE IF NOT EXISTS phylo.snp_recurrent (
      id         SERIAL PRIMARY KEY,
      tree_id    INT NOT NULL REFERENCES phylo.tree(id) ON DELETE CASCADE,
      node_id    INT NOT NULL REFERENCES phylo.node(id) ON DELETE CASCADE,
      name       TEXT NOT NULL,
      aliases    TEXT[] NOT NULL DEFAULT '{}',
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (node_id, name)
    );
    CREATE INDEX IF NOT EXISTS phylo_snp_recurrent_tree_idx ON phylo.snp_recurrent (tree_id);
    -- V0.8.108: source branches deleted by hand: imports and YFull updates no longer bring them back (undo from the
    -- journal removes the row: the branch comes back with the next import)
    CREATE TABLE IF NOT EXISTS phylo.node_removed (
      tree_id     INT NOT NULL REFERENCES phylo.tree(id) ON DELETE CASCADE,
      name        TEXT NOT NULL,
      parent_name TEXT,
      removed_by  TEXT,
      removed_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (tree_id, name)
    );
  `);
  // V0.8.98: splits and insertions undone before this version (« Annuler ce découpage / cette insertion ») are marked
  // undone, so that they do not block the undo of older changes. Idempotent (only rows not marked yet).
  await pool.query(`
    WITH g AS (
      SELECT n.tree_id, n.action, n.at, n.user_email, min(u.at) AS uat, (array_agg(u.user_email ORDER BY u.id))[1] AS uby
        FROM phylo.change_log n
        JOIN phylo.change_log u ON u.node_id = n.node_id AND u.id > n.id
                               AND u.action = CASE n.action WHEN 'node-split' THEN 'node-unsplit' ELSE 'node-uninsert' END
       WHERE n.action IN ('node-split', 'node-insert') AND n.changes->>'role' = 'new' AND n.undone_at IS NULL
       GROUP BY n.tree_id, n.action, n.at, n.user_email)
    UPDATE phylo.change_log c SET undone_at = g.uat, undone_by = g.uby FROM g
     WHERE c.undone_at IS NULL AND c.tree_id = g.tree_id AND c.action = g.action AND c.at = g.at
       AND c.user_email IS NOT DISTINCT FROM g.user_email`);
}
