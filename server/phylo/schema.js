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

    CREATE TABLE IF NOT EXISTS phylo.change_log (
      id         BIGSERIAL PRIMARY KEY,
      tree_id    INT,
      node_id    INT,
      action     TEXT NOT NULL,
      changes    JSONB,
      user_email TEXT,
      at         TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
}
