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

    -- V0.8.19: comments of the public site (shown at once, no prior moderation; hidden or deleted afterwards by the
    -- admin), reactions (one per visitor and target: a page "p:<page>" or a comment "c:<id>"), reports, blocked
    -- addresses. ip_hash: keyed hash of the address, never the address itself.
    CREATE TABLE IF NOT EXISTS site.comment (
      id          SERIAL PRIMARY KEY,
      page        TEXT NOT NULL,
      lang        TEXT,
      parent_id   INT REFERENCES site.comment(id) ON DELETE CASCADE,
      author      TEXT NOT NULL,
      body        TEXT NOT NULL,
      ip_hash     TEXT,
      visitor     TEXT,
      status      TEXT NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden')),
      reports     INT NOT NULL DEFAULT 0,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      changed_by  TEXT,
      changed_at  TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS comment_page_idx ON site.comment (page, created_at);
    CREATE TABLE IF NOT EXISTS site.reaction (
      target      TEXT NOT NULL,
      visitor     TEXT NOT NULL,
      emoji       TEXT NOT NULL,
      ip_hash     TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (target, visitor)
    );
    CREATE TABLE IF NOT EXISTS site.comment_report (
      comment_id  INT NOT NULL REFERENCES site.comment(id) ON DELETE CASCADE,
      visitor     TEXT NOT NULL,
      ip_hash     TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (comment_id, visitor)
    );
    -- V0.8.20: questions of visitors ("kind") and the official answer of the site (one per question)
    ALTER TABLE site.comment ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'comment' CHECK (kind IN ('comment', 'question'));
    ALTER TABLE site.comment ADD COLUMN IF NOT EXISTS answer TEXT;
    ALTER TABLE site.comment ADD COLUMN IF NOT EXISTS answered_by TEXT;
    ALTER TABLE site.comment ADD COLUMN IF NOT EXISTS answered_at TIMESTAMPTZ;
    CREATE TABLE IF NOT EXISTS site.comment_block (
      ip_hash     TEXT PRIMARY KEY,
      created_by  TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    -- V0.8.37: messages of the public site (question, topic suggestion, correction, missing place, family story) with
    -- the visitor's e-mail for the answer (erased after 12 months), the answer sent by e-mail, and the anonymised
    -- question / answer the admin may publish in the FAQ. search_miss: searches of the site that found nothing, counted
    -- anonymously (query and language only).
    CREATE TABLE IF NOT EXISTS site.inquiry (
      id              SERIAL PRIMARY KEY,
      kind            TEXT NOT NULL CHECK (kind IN ('question', 'topic', 'correction', 'place', 'family')),
      lang            TEXT,
      page            TEXT,
      query           TEXT,
      name            TEXT,
      email           TEXT,
      body            TEXT NOT NULL,
      status          TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'answered', 'closed', 'spam')),
      note            TEXT,
      reply           TEXT,
      replied_by      TEXT,
      replied_at      TIMESTAMPTZ,
      reply_sent_at   TIMESTAMPTZ,
      reply_error     TEXT,
      faq_question    TEXT,
      faq_answer      TEXT,
      faq_lang        TEXT,
      faq_published   BOOLEAN NOT NULL DEFAULT false,
      faq_at          TIMESTAMPTZ,
      ip_hash         TEXT,
      visitor         TEXT,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
      changed_by      TEXT,
      changed_at      TIMESTAMPTZ,
      email_erased_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS inquiry_status_idx ON site.inquiry (status, created_at);
    CREATE INDEX IF NOT EXISTS inquiry_faq_idx ON site.inquiry (faq_lang) WHERE faq_published;
    CREATE TABLE IF NOT EXISTS site.search_miss (
      query     TEXT NOT NULL,
      lang      TEXT NOT NULL DEFAULT '',
      n         INT NOT NULL DEFAULT 1,
      first_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (query, lang)
    );

    -- V0.8.74: charts of the wider families published by an admin (Administration → Population): a frozen snapshot of
    -- totals only (families or names of fewer than 5 persons put in « Autres »), title and introduction per language,
    -- preview image for social networks; public page /g/<id> while published. Its comments and reactions are those of
    -- the public site, page "g-<id>". A visitor may also send a « suggestion » (answered like a question).
    CREATE TABLE IF NOT EXISTS site.chart (
      id              TEXT PRIMARY KEY,
      title           JSONB NOT NULL DEFAULT '{}',
      intro           JSONB NOT NULL DEFAULT '{}',
      spec            JSONB NOT NULL DEFAULT '{}',
      data            JSONB NOT NULL DEFAULT '{}',
      image           BYTEA,
      image_type      TEXT,
      status          TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'unpublished')),
      views           INT NOT NULL DEFAULT 0,
      created_by      TEXT,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_by      TEXT,
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
      unpublished_at  TIMESTAMPTZ
    );
    -- V0.8.86: the illustrated card shown when a chart link is shared (one per language, JPEG 1200 × 630)
    CREATE TABLE IF NOT EXISTS site.chart_image (
      chart_id    TEXT NOT NULL REFERENCES site.chart(id) ON DELETE CASCADE,
      lang        TEXT NOT NULL,
      image       BYTEA NOT NULL,
      image_type  TEXT NOT NULL,
      PRIMARY KEY (chart_id, lang)
    );
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'comment_kind_check' AND conrelid = 'site.comment'::regclass
                     AND pg_get_constraintdef(oid) LIKE '%suggestion%') THEN
        ALTER TABLE site.comment DROP CONSTRAINT IF EXISTS comment_kind_check;
        ALTER TABLE site.comment ADD CONSTRAINT comment_kind_check CHECK (kind IN ('comment', 'question', 'suggestion'));
      END IF;
    END $$;
  `);
}
