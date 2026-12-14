import { Router } from "express";
import { pool } from "./db.js";
import { requireUser } from "./roles.js";
import { Bad } from "./shares.js";
import { searchKey } from "./tree/namesearch.js";
import { familiesFor } from "./tree/routes.js";
import { treesFor } from "./phylo/routes.js";
import { keysOf, wordsOf, skeleton } from "./library.js";
import { notify, notifyAdmins } from "./signup.js";

// V0.8.3 — Library: stories. A story is a long text (history of a tribe, a group, a family, a migration) written in
// Markdown, in one language, linked to branches, tribes, places, families and deceased persons, with its sources and
// a period. Written by the admin or by a contributor of a Y-SNP tree: a contributor's story waits for the admin
// (« à valider ») before members can read it. Every save is a version (history, restore). No living person: only
// deceased persons can be linked, and the form reminds it. Additive schema in "lib".
export async function migrateStories() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS lib.story (
      id            SERIAL PRIMARY KEY,
      title         TEXT NOT NULL,
      lang          TEXT NOT NULL CHECK (lang IN ('fr', 'en', 'ar')),
      summary       TEXT,
      body          TEXT NOT NULL DEFAULT '',
      sources       JSONB NOT NULL DEFAULT '[]',           -- [{ text, url }]
      period_from   INT,                                    -- years (negative = before the common era)
      period_to     INT,
      status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'published')),
      review_note   TEXT,                                   -- the admin's comment when the story is sent back
      author_id     TEXT REFERENCES "user"(id) ON DELETE SET NULL,
      author_name   TEXT,
      version       INT NOT NULL DEFAULT 1,
      keys          TEXT NOT NULL DEFAULT '',
      tsv           TSVECTOR,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_by    TEXT,
      published_at  TIMESTAMPTZ,
      published_by  TEXT
    );
    CREATE INDEX IF NOT EXISTS lib_story_tsv ON lib.story USING GIN (tsv);
    CREATE INDEX IF NOT EXISTS lib_story_status ON lib.story (status, updated_at DESC);

    CREATE TABLE IF NOT EXISTS lib.story_version (
      story_id   INT NOT NULL REFERENCES lib.story(id) ON DELETE CASCADE,
      version    INT NOT NULL,
      title      TEXT NOT NULL,
      summary    TEXT,
      body       TEXT NOT NULL,
      sources    JSONB NOT NULL DEFAULT '[]',
      links      JSONB NOT NULL DEFAULT '[]',
      note       TEXT,
      saved_by   TEXT,
      saved_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (story_id, version)
    );

    -- what a story is about: kind = branch (phylo.node id), tribe / place (lib ids), family (slug), person (tree.person id)
    CREATE TABLE IF NOT EXISTS lib.story_link (
      story_id   INT NOT NULL REFERENCES lib.story(id) ON DELETE CASCADE,
      kind       TEXT NOT NULL CHECK (kind IN ('branch', 'tribe', 'place', 'family', 'person')),
      ref        TEXT NOT NULL,
      label      TEXT,
      PRIMARY KEY (story_id, kind, ref)
    );
    CREATE INDEX IF NOT EXISTS lib_story_link_ref ON lib.story_link (kind, ref);
    -- V0.8.39 a story can also be linked to countries (ref = ISO 3166-1 alpha-2 code): the list of kinds is widened
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'story_link_kind_check' AND conrelid = 'lib.story_link'::regclass
                       AND pg_get_constraintdef(oid) LIKE '%country%') THEN
        ALTER TABLE lib.story_link DROP CONSTRAINT IF EXISTS story_link_kind_check;
        ALTER TABLE lib.story_link ADD CONSTRAINT story_link_kind_check CHECK (kind IN ('branch', 'tribe', 'place', 'family', 'person', 'country'));
      END IF;
    END $$;

    -- V0.8.4 files of a story: the imported document (« original », kept if the author asks) and its images.
    -- Sent before the story exists (story_id NULL, owner_id = who sent it), attached when the story is saved.
    CREATE TABLE IF NOT EXISTS lib.file (
      id          SERIAL PRIMARY KEY,
      story_id    INT REFERENCES lib.story(id) ON DELETE CASCADE,
      kind        TEXT NOT NULL CHECK (kind IN ('original', 'image')),
      name        TEXT NOT NULL,
      mime        TEXT NOT NULL,
      size        INT NOT NULL,
      data        BYTEA NOT NULL,
      owner_id    TEXT REFERENCES "user"(id) ON DELETE SET NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS lib_file_story ON lib.file (story_id);
  `);
}

export const MAX_BODY = 200_000;                       // characters of Markdown
const LANGS = ["fr", "en", "ar"];
const KINDS = ["branch", "tribe", "place", "family", "person", "country"];
// V0.8.39 the name of a country (French, the language of the search index); a code the browser does not know is refused
const COUNTRY_NAMES = new Intl.DisplayNames(["fr"], { type: "region", fallback: "code" });
export const countryLabel = code => (/^[A-Z]{2}$/.test(code) && code !== "ZZ" ? (n => (n && n !== code ? n : null))(COUNTRY_NAMES.of(code)) : null);
const CFG = { fr: "french", en: "english", ar: "arabic" };
const isAdmin = u => u?.role === "admin";
const json = (res, status, body) => res.status(status).json(body);
const wrap = fn => async (req, res) => {
  try { await fn(req, res); } catch (e) {
    if (e instanceof Bad) return json(res, e.status, { error: e.message });
    console.error(e); json(res, 500, { error: "server error" });
  }
};

/** « admin », « contributor » (of at least one Y-SNP tree) or null */
export async function writerRole(user) {
  if (isAdmin(user)) return "admin";
  const r = await pool.query(`SELECT 1 FROM phylo.member_access WHERE user_id = $1 AND role = 'contributor' LIMIT 1`, [user.id]);
  return r.rows[0] ? "contributor" : null;
}

// ---------- values ----------
const text = (v, max) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim().slice(0, max) : "");
const line = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
function year(v) {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < -100000 || n > 2100) throw new Bad(400, "Période invalide");
  return n;
}
function sourcesOf(v) {
  const list = Array.isArray(v) ? v : [];
  return list.slice(0, 50).map(s => ({ text: line(s?.text, 400), url: /^https?:\/\/\S+$/i.test(String(s?.url || "").trim()) ? String(s.url).trim().slice(0, 600) : "" }))
    .filter(s => s.text || s.url);
}
function storyInput(b, old = {}) {
  const pick = (k, f) => (b[k] !== undefined ? f(b[k]) : old[k]);
  const v = {
    title: pick("title", x => line(x, 200)),
    lang: pick("lang", x => String(x || "")),
    summary: pick("summary", x => text(x, 1000) || null),
    body: pick("body", x => text(x, MAX_BODY)),
    sources: pick("sources", sourcesOf) ?? [],
    periodFrom: pick("periodFrom", year) ?? null,
    periodTo: pick("periodTo", year) ?? null,
  };
  if (!v.title) throw new Bad(400, "Donnez un titre au récit");
  if (!LANGS.includes(v.lang)) throw new Bad(400, "Langue du récit invalide");
  if (typeof b.body === "string" && b.body.length > MAX_BODY) throw new Bad(400, "Récit trop long");
  if (v.periodFrom != null && v.periodTo != null && v.periodFrom > v.periodTo) throw new Bad(400, "Période invalide");
  return v;
}

/** The links sent by the browser, checked against what this user may see; returns [{ kind, ref, label }] */
async function checkLinks(db, user, links) {
  if (!Array.isArray(links)) return [];
  const out = [], seen = new Set();
  const trees = new Set((await treesFor(user)).map(t => t.id));
  const fams = await familiesFor(user);
  for (const l of links.slice(0, 200)) {
    const kind = l?.kind, ref = kind === "country" ? String(l?.ref ?? "").toUpperCase() : String(l?.ref ?? "");
    if (!KINDS.includes(kind) || !ref || seen.has(`${kind}:${ref}`)) continue;
    let label = null;
    if (kind === "branch") {
      const r = (await db.query(`SELECT name, tree_id FROM phylo.node WHERE id = $1`, [Number(ref) || 0])).rows[0];
      if (r && trees.has(r.tree_id)) label = r.name;
    } else if (kind === "tribe" || kind === "place") {
      const r = (await db.query(`SELECT coalesce(name_lat, name_ar) AS n FROM lib.${kind} WHERE id = $1`, [Number(ref) || 0])).rows[0];
      if (r) label = r.n;
    } else if (kind === "country") {
      label = countryLabel(ref);
    } else if (kind === "family") {
      const f = fams.find(x => x.slug === ref);
      if (f) label = f.nameLat || f.nameAr || f.slug;
    } else if (kind === "person") {
      const r = (await db.query(`
        SELECT p.id, concat_ws(' ', coalesce(p.first_name_lat, p.first_name_ar), coalesce(p.family_name_lat, p.family_name_ar)) AS n, p.living
          FROM tree.person p WHERE p.id = $1
           AND EXISTS (SELECT 1 FROM tree.family_person fp WHERE fp.person_id = p.id AND fp.family_id = ANY($2))`, [Number(ref) || 0, fams.map(f => f.id)])).rows[0];
      if (r && r.living !== "deceased") throw new Bad(400, "Seules les personnes décédées peuvent être liées à un récit");
      if (r) label = r.n;
    }
    if (label == null) continue;           // unknown or not visible: dropped
    seen.add(`${kind}:${ref}`);
    out.push({ kind, ref, label: String(label).slice(0, 200) });
  }
  return out;
}

const norm = s => searchKey(s || "").normalize("NFC");      // NFC: « ئ » stays one letter (searchKey decomposes it)
/** search vector: title (A), summary (B), body and link labels (C), in the story's language, plus « simple » for names */
async function index(db, id, v, links) {
  const labels = links.map(l => l.label).join(" ");
  await db.query(`UPDATE lib.story SET tsv = setweight(to_tsvector($2::regconfig, $3), 'A') || setweight(to_tsvector($2::regconfig, $4), 'B')
                    || to_tsvector($2::regconfig, $5) || setweight(to_tsvector('simple', $3), 'A') || to_tsvector('simple', $5), keys = $6 WHERE id = $1`,
    [id, CFG[v.lang], norm(v.title), norm(v.summary), `${norm(v.body)} ${norm(labels)}`, keysOf([v.title, ...links.map(l => l.label)])]);
}

async function saveLinks(db, id, links) {
  await db.query(`DELETE FROM lib.story_link WHERE story_id = $1`, [id]);
  for (const l of links) await db.query(`INSERT INTO lib.story_link (story_id, kind, ref, label) VALUES ($1, $2, $3, $4)`, [id, l.kind, l.ref, l.label]);
}
async function snapshot(db, id, version, v, links, note, email) {
  await db.query(`INSERT INTO lib.story_version (story_id, version, title, summary, body, sources, links, note, saved_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [id, version, v.title, v.summary, v.body, JSON.stringify(v.sources), JSON.stringify(links), note || null, email]);
}
async function tx(fn) {
  const db = await pool.connect();
  try { await db.query("BEGIN"); const r = await fn(db); await db.query("COMMIT"); return r; }
  catch (e) { await db.query("ROLLBACK").catch(() => {}); throw e; }
  finally { db.release(); }
}

const COLS = `s.id, s.title, s.lang, s.summary, s.status, s.review_note, s.author_id, s.author_name, s.version, s.period_from, s.period_to,
              s.created_at, s.updated_at, s.published_at, s.public`;
const outRow = r => ({ id: r.id, title: r.title, lang: r.lang, summary: r.summary, status: r.status, reviewNote: r.review_note, author: r.author_name,
  authorId: r.author_id, version: r.version, periodFrom: r.period_from, periodTo: r.period_to, createdAt: r.created_at, updatedAt: r.updated_at, publishedAt: r.published_at, public: r.public });

/** May this user read this story? (published: every member; otherwise its author or the admin) */
const mayRead = (user, s) => s.status === "published" || isAdmin(user) || s.author_id === user.id;
/** May this user change it? (admin: always; author: while not published) */
const mayEdit = (user, s) => isAdmin(user) || (s.author_id === user.id && s.status !== "published");

async function load(db, id) {
  const s = (await db.query(`SELECT * FROM lib.story WHERE id = $1`, [id])).rows[0];
  if (!s) throw new Bad(404, "Récit introuvable ou supprimé");
  return s;
}
/** Links shown to this user: persons and families only if he can see that family */
async function visibleLinks(user, rows) {
  if (isAdmin(user)) return rows;
  const fams = await familiesFor(user);
  const slugs = new Set(fams.map(f => f.slug));
  const persons = rows.filter(l => l.kind === "person").map(l => Number(l.ref));
  let ok = new Set();
  if (persons.length && fams.length) {
    ok = new Set((await pool.query(`SELECT DISTINCT person_id FROM tree.family_person WHERE person_id = ANY($1) AND family_id = ANY($2)`, [persons, fams.map(f => f.id)])).rows.map(r => String(r.person_id)));
  }
  const trees = new Set((await treesFor(user)).map(t => t.id));
  const branches = rows.filter(l => l.kind === "branch").map(l => Number(l.ref));
  const okB = branches.length ? new Set((await pool.query(`SELECT id FROM phylo.node WHERE id = ANY($1) AND tree_id = ANY($2)`, [branches, [...trees]])).rows.map(r => String(r.id))) : new Set();
  return rows.filter(l => (l.kind === "family" ? slugs.has(l.ref) : l.kind === "person" ? ok.has(l.ref) : l.kind === "branch" ? okB.has(l.ref) : true));
}

// ---------- V0.8.4 files: the original document and the images of a story ----------
export const MAX_FILE = 5 * 1024 * 1024;               // bytes, each file
export const MAX_STORY_FILES = 20 * 1024 * 1024;       // bytes, all the files of one story
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
/** The real type of the bytes (never the name or the type the browser says): null if not accepted */
export function sniff(buf, kind) {
  const b = buf.subarray(0, 16), s = String.fromCharCode(...b);
  if (kind === "image") {
    if (b[0] === 0x89 && s.slice(1, 4) === "PNG") return "image/png";
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
    if (s.startsWith("GIF8")) return "image/gif";
    if (s.startsWith("RIFF") && s.slice(8, 12) === "WEBP") return "image/webp";
    return null;                                        // no SVG (it can carry scripts)
  }
  if (s.startsWith("%PDF-")) return "application/pdf";
  if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) return DOCX;
  if (!buf.includes(0)) return "text/plain; charset=utf-8";   // a text file has no NUL byte (UTF-8, Windows code pages)
  return null;
}
const fileName = v => String(v || "").normalize("NFC").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").trim().slice(0, 160) || "fichier";
const fileOut = r => ({ id: r.id, kind: r.kind, name: r.name, mime: r.mime, size: r.size });

/** Attach files sent by this user (not yet attached) to a story */
async function attachFiles(db, storyId, ids, user) {
  const list = (Array.isArray(ids) ? ids : []).map(Number).filter(Number.isInteger).slice(0, 100);
  if (!list.length) return;
  await db.query(`UPDATE lib.file SET story_id = $1 WHERE id = ANY($2) AND story_id IS NULL AND owner_id = $3`, [storyId, list, user.id]);
  const total = (await db.query(`SELECT coalesce(sum(size), 0)::bigint AS n FROM lib.file WHERE story_id = $1`, [storyId])).rows[0].n;
  if (Number(total) > MAX_STORY_FILES) throw new Bad(413, "Trop de fichiers joints à ce récit (20 Mo au plus)");
}

/** POST /api/library/files?kind=original|image&name=…[&story=id] — raw body (mounted before express.json in index.js) */
export async function uploadFileHandler(req, res) {
  return wrap(async () => {
    await needWriter(req);
    const kind = req.query.kind === "image" ? "image" : "original";
    const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!buf.length) throw new Bad(400, "Fichier vide");
    if (buf.length > MAX_FILE) throw new Bad(413, "Fichier trop gros (5 Mo au plus)");
    const mime = sniff(buf, kind);
    if (!mime) throw new Bad(415, kind === "image" ? "Image refusée : PNG, JPEG, GIF ou WebP seulement" : "Fichier refusé : texte, PDF ou Word (.docx) seulement");
    let storyId = null;
    if (req.query.story) {
      const s = await load(pool, Number(req.query.story) || 0);
      if (!mayEdit(req.user, s)) throw new Bad(404, "Récit introuvable ou supprimé");
      storyId = s.id;
    }
    // files sent but never attached to a story are removed after a day
    await pool.query(`DELETE FROM lib.file WHERE story_id IS NULL AND created_at < now() - interval '1 day'`);
    const r = (await pool.query(`INSERT INTO lib.file (story_id, kind, name, mime, size, data, owner_id) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, kind, name, mime, size`,
      [storyId, kind, fileName(req.query.name), mime, buf.length, buf, req.user.id])).rows[0];
    if (storyId) {
      const total = (await pool.query(`SELECT coalesce(sum(size), 0)::bigint AS n FROM lib.file WHERE story_id = $1`, [storyId])).rows[0].n;
      if (Number(total) > MAX_STORY_FILES) { await pool.query(`DELETE FROM lib.file WHERE id = $1`, [r.id]); throw new Bad(413, "Trop de fichiers joints à ce récit (20 Mo au plus)"); }
    }
    res.status(201).json({ ...fileOut(r), url: `/api/library/files/${r.id}` });
  })(req, res);
}

// ---------------------------------------------------------------------------------------------------------------
export const stories = Router();
stories.use("/stories", requireUser);
stories.use("/library/files", requireUser);

async function fileFor(req, write) {
  const f = (await pool.query(`SELECT f.id, f.story_id, f.kind, f.name, f.mime, f.size, f.owner_id${write ? "" : ", f.data"} FROM lib.file f WHERE f.id = $1`, [Number(req.params.id) || 0])).rows[0];
  if (!f) throw new Bad(404, "Fichier introuvable");
  if (f.story_id === null) { if (f.owner_id !== req.user.id && !isAdmin(req.user)) throw new Bad(404, "Fichier introuvable"); return f; }
  const s = await load(pool, f.story_id);
  if (!(write ? mayEdit(req.user, s) : mayRead(req.user, s))) throw new Bad(404, "Fichier introuvable");
  return f;
}
stories.get("/library/files/:id", wrap(async (req, res) => {
  const f = await fileFor(req, false);
  res.set({ "Content-Type": f.mime, "Content-Length": String(f.size), "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox",
    "Cache-Control": "private, max-age=3600",
    "Content-Disposition": `${f.kind === "image" ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(f.name)}` });
  res.end(f.data);
}));
stories.delete("/library/files/:id", wrap(async (req, res) => {
  const f = await fileFor(req, true);
  await pool.query(`DELETE FROM lib.file WHERE id = $1`, [f.id]);
  res.json({ ok: true });
}));

stories.get("/stories", wrap(async (req, res) => {
  const user = req.user, q = req.query;
  const role = await writerRole(user);
  const where = [], params = [];
  const p = v => { params.push(v); return `$${params.length}`; };
  // what can be seen: published, or one's own, or everything for the admin
  if (!isAdmin(user)) where.push(`(s.status = 'published' OR s.author_id = ${p(user.id)})`);
  if (q.status && ["draft", "review", "published"].includes(q.status)) where.push(`s.status = ${p(q.status)}`);
  if (q.mine === "1") where.push(`s.author_id = ${p(user.id)}`);
  if (q.lang && LANGS.includes(q.lang)) where.push(`s.lang = ${p(q.lang)}`);
  for (const kind of KINDS) if (q[kind]) where.push(`EXISTS (SELECT 1 FROM lib.story_link l WHERE l.story_id = s.id AND l.kind = '${kind}' AND l.ref = ${p(String(q[kind]))})`);
  if (q.from) { const y = year(q.from); where.push(`(s.period_to IS NULL OR s.period_to >= ${p(y)}) AND s.period_from IS NOT NULL`); }
  if (q.to) { const y = year(q.to); where.push(`(s.period_from IS NULL OR s.period_from <= ${p(y)}) AND coalesce(s.period_to, s.period_from) IS NOT NULL`); }
  let rank = "0";
  const words = wordsOf(String(q.q || "")).map(w => w.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]/gu, "")).filter(Boolean).slice(0, 8);
  if (words.length) {
    const tq = words.map(w => `${w}:*`).join(" & ");
    const qp = p(tq);
    const tsq = `(to_tsquery('simple', ${qp}) || to_tsquery('french', ${qp}) || to_tsquery('english', ${qp}) || to_tsquery('arabic', ${qp}))`;
    const approx = words.filter(w => w.length >= 3).map(w => `s.keys LIKE ${p(`% ~${skeleton(w)}%`)}`);
    where.push(`(s.tsv @@ ${tsq}${approx.length ? ` OR (${approx.join(" AND ")})` : ""})`);
    rank = `ts_rank(s.tsv, ${tsq})`;
  }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const limit = Math.min(Math.max(Number(q.limit) || 30, 1), 100), offset = Math.max(Number(q.offset) || 0, 0);
  const [rows, count] = await Promise.all([
    pool.query(`SELECT ${COLS}, ${rank} AS rank FROM lib.story s ${w} ORDER BY rank DESC, coalesce(s.published_at, s.updated_at) DESC, s.id DESC LIMIT ${limit} OFFSET ${offset}`, params),
    pool.query(`SELECT count(*)::int AS n FROM lib.story s ${w}`, params),
  ]);
  const ids = rows.rows.map(r => r.id);
  const links = ids.length ? (await pool.query(`SELECT story_id, kind, ref, label FROM lib.story_link WHERE story_id = ANY($1)`, [ids])).rows : [];
  const shown = await visibleLinks(user, links);
  res.json({ items: rows.rows.map(r => ({ ...outRow(r), links: shown.filter(l => l.story_id === r.id).map(({ kind, ref, label }) => ({ kind, ref, label })) })),
    total: count.rows[0].n, write: role, review: isAdmin(user) ? (await pool.query(`SELECT count(*)::int AS n FROM lib.story WHERE status = 'review'`)).rows[0].n : undefined,
    // V0.8.4 the admin sees what the files weigh, and the whole database (free plans are small)
    storage: isAdmin(user) ? (await pool.query(`SELECT (SELECT coalesce(sum(size), 0) FROM lib.file)::bigint AS files, (SELECT count(*) FROM lib.file)::int AS count,
                                                       pg_database_size(current_database())::bigint AS db`)).rows.map(r => ({ files: Number(r.files), count: r.count, db: Number(r.db) }))[0] : undefined });
}));

// ---------- writing helpers (before /stories/:id) ----------
async function needWriter(req) {
  const role = await writerRole(req.user);
  if (!role) throw new Bad(403, "Réservé à l’administrateur et aux contributeurs");
  return role;
}

// keywords proposed from the text: branches and SNP, tribes, places, families, periods
// kept while the tribes and places do not change (count and last change of both tables)
let libCache = { sig: null, tribes: null, places: null };
async function libNames() {
  const sig = JSON.stringify((await pool.query(`SELECT (SELECT count(*) FROM lib.tribe) AS t, (SELECT max(updated_at) FROM lib.tribe) AS tu,
                                                       (SELECT count(*) FROM lib.place) AS p, (SELECT max(updated_at) FROM lib.place) AS pu`)).rows[0]);
  if (libCache.tribes && libCache.sig === sig) return libCache;
  const pack = async entity => {
    const m = new Map();     // normalised name (1 to 4 words) -> [{ id, label }]
    const rows = (await pool.query(`SELECT id, name_ar, name_lat, variants, ${entity === "place" ? "population" : "0 AS population"} FROM lib.${entity}`)).rows;
    for (const r of rows) for (const n of [r.name_ar, r.name_lat, ...r.variants]) {
      const k = wordsOf(n || "").join(" ");
      if (k.length < 3) continue;
      if (!m.has(k)) m.set(k, []);
      m.get(k).push({ id: r.id, label: r.name_lat || r.name_ar, pop: r.population || 0 });
    }
    return m;
  };
  libCache = { sig, tribes: await pack("tribe"), places: await pack("place") };
  return libCache;
}

const ROMAN = { I: 1, V: 5, X: 10, L: 50, C: 100 };
const roman = s => { let n = 0; for (let i = 0; i < s.length; i++) { const a = ROMAN[s[i]], b = ROMAN[s[i + 1]] || 0; n += a < b ? -a : a; } return n; };
/** periods named in a text: years (1000–2100) and centuries (XVIe siècle, 16th century, القرن 16) */
export function periodsOf(t) {
  const found = [];
  for (const m of t.matchAll(/\b([XVIL]{1,6})(?:e|ème|eme)\s+siècle/g)) { const c = roman(m[1]); if (c > 0 && c < 22) found.push({ text: m[0], from: (c - 1) * 100 + 1, to: c * 100 }); }
  for (const m of t.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)\s+century/gi)) { const c = Number(m[1]); if (c > 0 && c < 22) found.push({ text: m[0], from: (c - 1) * 100 + 1, to: c * 100 }); }
  for (const m of t.matchAll(/القرن\s+([0-9٠-٩]{1,2})/g)) { const c = Number(m[1].replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632)); if (c > 0 && c < 22) found.push({ text: m[0], from: (c - 1) * 100 + 1, to: c * 100 }); }
  for (const m of t.matchAll(/(?<![\p{L}\d.,-])(1\d{3}|20\d{2})(?![\p{L}\d.,])/gu)) { const y = Number(m[1]); if (y >= 1000 && y <= 2100) found.push({ text: m[0], from: y, to: y }); }
  if (!found.length) return { found: [], from: null, to: null };
  return { found: [...new Map(found.map(f => [f.text, f])).values()].slice(0, 20), from: Math.min(...found.map(f => f.from)), to: Math.max(...found.map(f => f.to)) };
}

stories.post("/stories/suggest", wrap(async (req, res) => {
  await needWriter(req);
  const t = String(req.body?.text || "").slice(0, MAX_BODY);
  const user = req.user;
  // branches and SNP of the trees this user sees: « J-L192 », « L192 », « FGC30635 »
  const trees = (await treesFor(user)).map(x => x.id);
  const tokens = new Set([...t.matchAll(/\b(?:[A-Z]-)?[A-Z]{1,6}\d{1,7}\b/g)].map(m => m[0].toUpperCase()));
  const branches = new Map();
  if (tokens.size && trees.length) {
    const list = [...tokens];
    const withJ = list.map(x => x.replace(/^[A-Z]-/, ""));
    const nodes = (await pool.query(`SELECT id, name FROM phylo.node WHERE tree_id = ANY($1) AND (upper(name) = ANY($2) OR upper(regexp_replace(name, '^[A-Z]-', '')) = ANY($3))`, [trees, list, withJ])).rows;
    for (const n of nodes) branches.set(String(n.id), { ref: String(n.id), label: n.name, by: n.name });
    const snps = (await pool.query(`SELECT s.name, n.id, n.name AS node FROM phylo.snp s JOIN phylo.node n ON n.id = s.node_id WHERE s.tree_id = ANY($1) AND upper(s.name) = ANY($2)`, [trees, withJ])).rows;
    for (const s of snps) if (!branches.has(String(s.id))) branches.set(String(s.id), { ref: String(s.id), label: s.node, by: s.name });
  }
  // tribes, places: names of 1 to 4 words found as whole words
  const { tribes, places } = await libNames();
  const ws = wordsOf(t);
  const hit = (map, cap) => {
    const out = new Map();
    for (let i = 0; i < ws.length; i++) for (let k = 1; k <= 4 && i + k <= ws.length; k++) {
      const key = ws.slice(i, i + k).join(" ");
      for (const e of map.get(key) || []) if (!out.has(e.id)) out.set(e.id, { ref: String(e.id), label: e.label, by: key, pop: e.pop });
    }
    return [...out.values()].sort((a, b) => b.pop - a.pop).slice(0, cap).map(({ pop, ...x }) => x);
  };
  // families
  const fams = await familiesFor(user);
  const families = fams.filter(f => [f.nameLat, f.nameAr, f.slug].filter(Boolean).some(n => { const k = wordsOf(n).join(" "); return k && ` ${ws.join(" ")} `.includes(` ${k} `); }))
    .map(f => ({ ref: f.slug, label: f.nameLat || f.nameAr || f.slug }));
  res.json({ branches: [...branches.values()].slice(0, 30), tribes: hit(tribes, 20), places: hit(places, 20), families, periods: periodsOf(t) });
}));

// deceased persons of the families this user sees (to link them)
stories.get("/stories/persons", wrap(async (req, res) => {
  await needWriter(req);
  const fams = await familiesFor(req.user);
  const q = norm(String(req.query.q || "")).trim();
  if (q.length < 2 || !fams.length) return res.json({ items: [] });
  const r = await pool.query(`
    SELECT DISTINCT p.id, p.first_name_lat, p.first_name_ar, p.family_name_lat, p.family_name_ar, p.birth_year, p.death_year, f.slug
      FROM tree.person p JOIN tree.family_person fp ON fp.person_id = p.id JOIN tree.family f ON f.id = fp.family_id
     WHERE fp.family_id = ANY($1) AND p.living = 'deceased'
       AND (lower(coalesce(p.first_name_lat, '')) LIKE $2 OR coalesce(p.first_name_ar, '') LIKE $2 OR lower(coalesce(p.family_name_lat, '')) LIKE $2)
     LIMIT 20`, [fams.map(f => f.id), `${q.replace(/[\\%_]/g, "")}%`]);
  res.json({ items: r.rows.map(p => ({ ref: String(p.id), label: [p.first_name_lat || p.first_name_ar, p.family_name_lat || p.family_name_ar].filter(Boolean).join(" "),
    ar: p.first_name_ar, years: [p.birth_year, p.death_year].some(Boolean) ? `${p.birth_year || "?"}–${p.death_year || "?"}` : "", family: p.slug })) });
}));

// V0.8.39 the countries the stories this user may read are linked to (filter of the list)
stories.get("/stories/countries", wrap(async (req, res) => {
  const admin = isAdmin(req.user);
  const r = await pool.query(`SELECT l.ref AS code, count(DISTINCT s.id)::int AS n FROM lib.story_link l JOIN lib.story s ON s.id = l.story_id
                               WHERE l.kind = 'country' AND ($1 OR s.status = 'published' OR s.author_id = $2) GROUP BY l.ref ORDER BY n DESC`, [admin, req.user.id]);
  res.json({ items: r.rows });
}));

stories.get("/stories/:id", wrap(async (req, res) => {
  const s = await load(pool, Number(req.params.id) || 0);
  if (!mayRead(req.user, s)) throw new Bad(404, "Récit introuvable ou supprimé");
  const links = (await pool.query(`SELECT kind, ref, label FROM lib.story_link WHERE story_id = $1 ORDER BY kind, label`, [s.id])).rows;
  const mine = s.author_id === req.user.id;
  const versions = isAdmin(req.user) || mine
    ? (await pool.query(`SELECT version, saved_by AS "by", saved_at AS at, note FROM lib.story_version WHERE story_id = $1 ORDER BY version DESC`, [s.id])).rows : undefined;
  const files = (await pool.query(`SELECT id, kind, name, mime, size FROM lib.file WHERE story_id = $1 ORDER BY kind DESC, id`, [s.id])).rows.map(fileOut);
  res.json({ ...outRow(s), body: s.body, sources: s.sources, links: await visibleLinks(req.user, links), mine, canEdit: mayEdit(req.user, s), versions, files });
}));

stories.get("/stories/:id/versions/:v", wrap(async (req, res) => {
  const s = await load(pool, Number(req.params.id) || 0);
  if (!(isAdmin(req.user) || s.author_id === req.user.id)) throw new Bad(404, "Récit introuvable ou supprimé");
  const v = (await pool.query(`SELECT version, title, summary, body, sources, links, note, saved_by AS "by", saved_at AS at FROM lib.story_version WHERE story_id = $1 AND version = $2`, [s.id, Number(req.params.v) || 0])).rows[0];
  if (!v) throw new Bad(404, "Version introuvable");
  res.json(v);
}));

// create / save (bodies up to 1 MB: mounted before express.json in index.js)
export async function createStoryHandler(req, res) {
  return wrap(async () => {
    const role = await needWriter(req);
    const b = req.body || {};
    const v = storyInput(b);
    const r = await tx(async db => {
      const links = await checkLinks(db, req.user, b.links);
      const status = role === "admin" && b.publish ? "published" : "draft";
      const row = (await db.query(`INSERT INTO lib.story (title, lang, summary, body, sources, period_from, period_to, status, author_id, author_name, updated_by, published_at, published_by)
                                   VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, CASE WHEN $8 = 'published' THEN now() END, CASE WHEN $8 = 'published' THEN $11 END) RETURNING id`,
        [v.title, v.lang, v.summary, v.body, JSON.stringify(v.sources), v.periodFrom, v.periodTo, status, req.user.id, req.user.name || req.user.email, req.user.email])).rows[0];
      await saveLinks(db, row.id, links);
      await attachFiles(db, row.id, b.files, req.user);
      await snapshot(db, row.id, 1, v, links, line(b.note, 300) || null, req.user.email);
      await index(db, row.id, v, links);
      return row.id;
    });
    res.status(201).json({ id: r });
  })(req, res);
}

export async function updateStoryHandler(req, res) {
  return wrap(async () => {
    await needWriter(req);
    const id = Number(req.params.id) || 0;
    const b = req.body || {};
    await tx(async db => {
      const s = (await db.query(`SELECT * FROM lib.story WHERE id = $1 FOR UPDATE`, [id])).rows[0];
      if (!s || !mayRead(req.user, s)) throw new Bad(404, "Récit introuvable ou supprimé");
      if (!mayEdit(req.user, s)) throw new Bad(403, "Ce récit ne peut plus être modifié que par l’administrateur");
      if (b.version !== undefined && Number(b.version) !== s.version) throw new Bad(409, "Le récit a été modifié entre-temps : rechargez-le");
      const old = { title: s.title, lang: s.lang, summary: s.summary, body: s.body, sources: s.sources, periodFrom: s.period_from, periodTo: s.period_to };
      const v = storyInput(b, old);
      const links = b.links !== undefined ? await checkLinks(db, req.user, b.links)
        : (await db.query(`SELECT kind, ref, label FROM lib.story_link WHERE story_id = $1`, [id])).rows;
      const next = s.version + 1;
      await db.query(`UPDATE lib.story SET title = $2, lang = $3, summary = $4, body = $5, sources = $6, period_from = $7, period_to = $8, version = $9,
                      updated_at = now(), updated_by = $10 WHERE id = $1`,
        [id, v.title, v.lang, v.summary, v.body, JSON.stringify(v.sources), v.periodFrom, v.periodTo, next, req.user.email]);
      await saveLinks(db, id, links);
      await attachFiles(db, id, b.files, req.user);
      await snapshot(db, id, next, v, links, line(b.note, 300) || null, req.user.email);
      await index(db, id, v, links);
    });
    res.json({ ok: true });
  })(req, res);
}

// author: send to the admin; admin: publish, send back with a comment, unpublish
stories.post("/stories/:id/submit", wrap(async (req, res) => {
  const s = await load(pool, Number(req.params.id) || 0);
  if (s.author_id !== req.user.id && !isAdmin(req.user)) throw new Bad(404, "Récit introuvable ou supprimé");
  if (s.status !== "draft") throw new Bad(409, "Ce récit n’est pas un brouillon");
  await pool.query(`UPDATE lib.story SET status = 'review', review_note = NULL, updated_at = now() WHERE id = $1`, [s.id]);
  if (!isAdmin(req.user)) await notifyAdmins("story-review", { storyId: s.id, title: s.title, name: req.user.name || req.user.email });
  res.json({ ok: true });
}));
stories.post("/stories/:id/publish", wrap(async (req, res) => {
  if (!isAdmin(req.user)) throw new Bad(403, "forbidden");
  const s = await load(pool, Number(req.params.id) || 0);
  await pool.query(`UPDATE lib.story SET status = 'published', review_note = NULL, published_at = coalesce(published_at, now()), published_by = $2, updated_at = now() WHERE id = $1`, [s.id, req.user.email]);
  if (s.author_id && s.author_id !== req.user.id) await notify(s.author_id, "story-decision", { storyId: s.id, title: s.title, status: "published" });
  res.json({ ok: true });
}));
stories.post("/stories/:id/return", wrap(async (req, res) => {
  if (!isAdmin(req.user)) throw new Bad(403, "forbidden");
  const s = await load(pool, Number(req.params.id) || 0);
  const note = line(req.body?.note, 1000);
  if (!note) throw new Bad(400, "Écrivez un commentaire pour l’auteur");
  await pool.query(`UPDATE lib.story SET status = 'draft', review_note = $2, updated_at = now() WHERE id = $1`, [s.id, note]);
  if (s.author_id && s.author_id !== req.user.id) await notify(s.author_id, "story-decision", { storyId: s.id, title: s.title, status: "returned", note });
  res.json({ ok: true });
}));
stories.post("/stories/:id/unpublish", wrap(async (req, res) => {
  if (!isAdmin(req.user)) throw new Bad(403, "forbidden");
  const s = await load(pool, Number(req.params.id) || 0);
  await pool.query(`UPDATE lib.story SET status = 'draft', public = false, updated_at = now() WHERE id = $1`, [s.id]);   // V0.8.5 off the public site too
  res.json({ ok: true });
}));
stories.post("/stories/:id/restore", wrap(async (req, res) => {
  await needWriter(req);
  const id = Number(req.params.id) || 0;
  await tx(async db => {
    const s = (await db.query(`SELECT * FROM lib.story WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!s || !mayRead(req.user, s)) throw new Bad(404, "Récit introuvable ou supprimé");
    if (!mayEdit(req.user, s)) throw new Bad(403, "Ce récit ne peut plus être modifié que par l’administrateur");
    const old = (await db.query(`SELECT * FROM lib.story_version WHERE story_id = $1 AND version = $2`, [id, Number(req.body?.version) || 0])).rows[0];
    if (!old) throw new Bad(404, "Version introuvable");
    const v = { title: old.title, lang: s.lang, summary: old.summary, body: old.body, sources: old.sources, periodFrom: s.period_from, periodTo: s.period_to };
    const links = await checkLinks(db, req.user, old.links);
    const next = s.version + 1;
    await db.query(`UPDATE lib.story SET title = $2, summary = $3, body = $4, sources = $5, version = $6, updated_at = now(), updated_by = $7 WHERE id = $1`,
      [id, v.title, v.summary, v.body, JSON.stringify(v.sources), next, req.user.email]);
    await saveLinks(db, id, links);
    await snapshot(db, id, next, v, links, `restauration de la version ${old.version}`, req.user.email);
    await index(db, id, v, links);
  });
  res.json({ ok: true });
}));
stories.delete("/stories/:id", wrap(async (req, res) => {
  const s = await load(pool, Number(req.params.id) || 0);
  if (!mayEdit(req.user, s)) throw new Bad(404, "Récit introuvable ou supprimé");
  await pool.query(`DELETE FROM lib.story WHERE id = $1`, [s.id]);
  res.json({ ok: true });
}));
