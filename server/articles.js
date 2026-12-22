import { Router } from "express";
import { pool } from "./db.js";
import { requireUser, requireAdmin } from "./roles.js";
import { Bad } from "./shares.js";
import { config } from "./config.js";
import { searchKey } from "./tree/namesearch.js";
import { treesFor } from "./phylo/routes.js";
import { keysOf, wordsOf, skeleton } from "./library.js";

// V0.8.5 — Library: scientific articles (entered by the admin, the DOI fills the form from Crossref), linked to
// Y-SNP branches, tribes, places and stories. Every signed-in member reads them; « public » ones also go to the
// « Scientific articles » page of the public site when the admin publishes it (Administration → Site public).
// Additive schema in "lib". No person is linked to an article.
export async function migrateArticles() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS lib.article (
      id            SERIAL PRIMARY KEY,
      doi           TEXT UNIQUE,                            -- lower case, without https://doi.org/
      title         TEXT NOT NULL,
      authors       TEXT NOT NULL DEFAULT '',               -- « Family G., Family G. » as published
      journal       TEXT,
      year          INT,
      url           TEXT,
      summary       TEXT,                                   -- a few sentences for the members (and the site)
      lang          TEXT NOT NULL DEFAULT 'en',             -- language of the article
      visibility    TEXT NOT NULL DEFAULT 'members' CHECK (visibility IN ('members', 'public')),
      site_section  TEXT,                                   -- section (block key) of the public page, null = « more studies »
      keys          TEXT NOT NULL DEFAULT '',
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      created_by    TEXT,
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_by    TEXT
    );
    CREATE TABLE IF NOT EXISTS lib.article_link (
      article_id  INT NOT NULL REFERENCES lib.article(id) ON DELETE CASCADE,
      kind        TEXT NOT NULL CHECK (kind IN ('branch', 'tribe', 'place', 'story')),
      ref         TEXT NOT NULL,
      label       TEXT,
      PRIMARY KEY (article_id, kind, ref)
    );
    CREATE INDEX IF NOT EXISTS lib_article_link_ref ON lib.article_link (kind, ref);
    -- V0.8.5 a published story may also go to the public site (the admin decides)
    ALTER TABLE lib.story ADD COLUMN IF NOT EXISTS public BOOLEAN NOT NULL DEFAULT false;
  `);
}

const KINDS = ["branch", "tribe", "place", "story"];
const ALANGS = ["en", "fr", "ar", "de", "es", "it", "zh", "tr", "other"];
const isAdmin = u => u?.role === "admin";
const json = (res, status, body) => res.status(status).json(body);
const wrap = fn => async (req, res) => {
  try { await fn(req, res); } catch (e) {
    if (e instanceof Bad) return json(res, e.status, { error: e.message });
    console.error(e); json(res, 500, { error: "server error" });
  }
};
const line = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const text = (v, max) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim().slice(0, max) : "");

/** « 10.1234/abc », « doi:10.1234/abc », « https://doi.org/10.1234/abc » → « 10.1234/abc » (lower case), or null */
export function doiOf(v) {
  const m = String(v || "").trim().match(/(10\.\d{4,9}\/[^\s"<>]+)/);
  return m ? m[1].replace(/[.,;]+$/, "").toLowerCase() : null;
}

/** The fields of a Crossref work → our form */
export function fromCrossref(msg) {
  const m = msg?.message || msg || {};
  const authors = (m.author || []).map(a => (a.family ? `${a.family}${a.given ? ` ${a.given.split(/[\s-]+/).filter(Boolean).map(g => `${g[0]}.`).join("")}` : ""}` : a.name || "")).filter(Boolean);
  const year = (m.issued?.["date-parts"]?.[0]?.[0]) || (m["published-print"]?.["date-parts"]?.[0]?.[0]) || (m["published-online"]?.["date-parts"]?.[0]?.[0]) || null;
  const abstract = m.abstract ? String(m.abstract).replace(/<jats:title>.*?<\/jats:title>/gs, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() : "";
  const lang = String(m.language || "en").slice(0, 2).toLowerCase();
  return {
    doi: doiOf(m.DOI) || null,
    title: line((m.title || [])[0] || "", 500),
    authors: authors.length > 12 ? `${authors.slice(0, 10).join(", ")} … ${authors[authors.length - 1]}` : authors.join(", "),
    journal: line((m["container-title"] || [])[0] || m.publisher || "", 300) || null,
    year: Number.isInteger(year) ? year : null,
    url: m.DOI ? `https://doi.org/${m.DOI}` : (m.URL || null),
    summary: abstract.slice(0, 3000) || null,
    lang: ALANGS.includes(lang) ? lang : "en",
  };
}

function articleInput(b, old = {}) {
  const pick = (k, f) => (b[k] !== undefined ? f(b[k]) : old[k]);
  const v = {
    doi: pick("doi", x => (x ? doiOf(x) : null)) ?? null,
    title: pick("title", x => line(x, 500)),
    authors: pick("authors", x => line(x, 1000)) ?? "",
    journal: pick("journal", x => line(x, 300) || null) ?? null,
    year: pick("year", x => (x === "" || x == null ? null : Number(x))) ?? null,
    url: pick("url", x => String(x || "").trim() || null) ?? null,
    summary: pick("summary", x => text(x, 3000) || null) ?? null,
    lang: pick("lang", x => String(x || "en")) ?? "en",
    visibility: pick("visibility", x => String(x || "members")) ?? "members",
    siteSection: pick("siteSection", x => (x ? line(x, 80) : null)) ?? null,
  };
  if (!v.title) throw new Bad(400, "Donnez le titre de l’article");
  if (b.doi && !v.doi) throw new Bad(400, "DOI invalide (il commence par 10.)");
  if (v.year != null && (!Number.isInteger(v.year) || v.year < 1800 || v.year > 2100)) throw new Bad(400, "Année invalide");
  if (v.url && !/^https?:\/\/\S+$/i.test(v.url)) throw new Bad(400, "Adresse invalide : elle doit commencer par https:// (ou http://)");
  if (!v.url && v.doi) v.url = `https://doi.org/${v.doi}`;
  if (!ALANGS.includes(v.lang)) throw new Bad(400, "Langue invalide");
  if (!["members", "public"].includes(v.visibility)) throw new Bad(400, "Visibilité invalide");
  if (v.visibility === "public" && !v.url) throw new Bad(400, "Un article publié sur le site public doit avoir une adresse (ou un DOI)");
  return v;
}

async function checkLinks(db, user, links) {
  if (!Array.isArray(links)) return [];
  const out = [], seen = new Set();
  const trees = new Set((await treesFor(user)).map(t => t.id));
  for (const l of links.slice(0, 100)) {
    const kind = l?.kind, ref = String(l?.ref ?? "");
    if (!KINDS.includes(kind) || !ref || seen.has(`${kind}:${ref}`)) continue;
    let label = null;
    if (kind === "branch") { const r = (await db.query(`SELECT name, tree_id FROM phylo.node WHERE id = $1`, [Number(ref) || 0])).rows[0]; if (r && trees.has(r.tree_id)) label = r.name; }
    else if (kind === "story") label = (await db.query(`SELECT title FROM lib.story WHERE id = $1`, [Number(ref) || 0])).rows[0]?.title ?? null;
    else label = (await db.query(`SELECT coalesce(name_lat, name_ar) AS n FROM lib.${kind} WHERE id = $1`, [Number(ref) || 0])).rows[0]?.n ?? null;
    if (label == null) continue;
    seen.add(`${kind}:${ref}`);
    out.push({ kind, ref, label: String(label).slice(0, 200) });
  }
  return out;
}

const COLS = `a.id, a.doi, a.title, a.authors, a.journal, a.year, a.url, a.summary, a.lang, a.visibility, a.site_section, a.created_at, a.updated_at`;
const out = r => ({ id: r.id, doi: r.doi, title: r.title, authors: r.authors, journal: r.journal, year: r.year, url: r.url, summary: r.summary, lang: r.lang,
  visibility: r.visibility, siteSection: r.site_section, createdAt: r.created_at, updatedAt: r.updated_at });
async function linksOf(ids, user) {
  if (!ids.length) return [];
  const rows = (await pool.query(`SELECT article_id, kind, ref, label FROM lib.article_link WHERE article_id = ANY($1) ORDER BY kind, label`, [ids])).rows;
  if (isAdmin(user)) return rows;
  // a member sees the branches of his trees and the stories he may read
  const trees = (await treesFor(user)).map(t => t.id);
  const br = rows.filter(l => l.kind === "branch").map(l => Number(l.ref));
  const okB = br.length ? new Set((await pool.query(`SELECT id FROM phylo.node WHERE id = ANY($1) AND tree_id = ANY($2)`, [br, trees])).rows.map(r => String(r.id))) : new Set();
  const st = rows.filter(l => l.kind === "story").map(l => Number(l.ref));
  const okS = st.length ? new Set((await pool.query(`SELECT id FROM lib.story WHERE id = ANY($1) AND (status = 'published' OR author_id = $2)`, [st, user.id])).rows.map(r => String(r.id))) : new Set();
  return rows.filter(l => (l.kind === "branch" ? okB.has(l.ref) : l.kind === "story" ? okS.has(l.ref) : true));
}

// ---------------------------------------------------------------------------------------------------------------
export const articles = Router();
articles.use("/library/articles", requireUser);
articles.use("/library/branches", requireUser);

/** GET /api/library/articles?q=&visibility=&tribe|place|branch|story=&offset= */
articles.get("/library/articles", wrap(async (req, res) => {
  const q = req.query, where = [], params = [];
  const p = v => { params.push(v); return `$${params.length}`; };
  if (["members", "public"].includes(q.visibility)) where.push(`a.visibility = ${p(q.visibility)}`);
  for (const kind of KINDS) if (q[kind]) where.push(`EXISTS (SELECT 1 FROM lib.article_link l WHERE l.article_id = a.id AND l.kind = '${kind}' AND l.ref = ${p(String(q[kind]))})`);
  const words = wordsOf(String(q.q || "")).slice(0, 8);
  for (const w of words) {
    const approx = w.length >= 3 ? ` OR a.keys LIKE ${p(`% ~${skeleton(w)}%`)}` : "";
    where.push(`(a.keys LIKE ${p(`% ${w.replace(/[\\%_]/g, "")}%`)}${approx})`);
  }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const limit = Math.min(Math.max(Number(q.limit) || 30, 1), 100), offset = Math.max(Number(q.offset) || 0, 0);
  const [rows, count] = await Promise.all([
    pool.query(`SELECT ${COLS} FROM lib.article a ${w} ORDER BY a.year DESC NULLS LAST, a.id DESC LIMIT ${limit} OFFSET ${offset}`, params),
    pool.query(`SELECT count(*)::int AS n FROM lib.article a ${w}`, params),
  ]);
  const links = await linksOf(rows.rows.map(r => r.id), req.user);
  // V0.8.117 STR batches imported from each article: counts only
  const strOf = new Map((await pool.query(`SELECT b.article_id AS id, count(DISTINCT b.id)::int AS lots, count(DISTINCT sb.sample_id)::int AS haplotypes
                                             FROM phylo.str_batch b LEFT JOIN phylo.sample_batch sb ON sb.batch_id = b.id WHERE b.article_id = ANY($1::int[]) GROUP BY b.article_id`,
                                            [rows.rows.map(r => r.id)]).catch(() => ({ rows: [] }))).rows.map(x => [x.id, { lots: x.lots, haplotypes: x.haplotypes }]));
  res.json({ items: rows.rows.map(r => ({ ...out(r), str: strOf.get(r.id) || null, links: links.filter(l => l.article_id === r.id).map(({ kind, ref, label }) => ({ kind, ref, label })) })), total: count.rows[0].n, admin: isAdmin(req.user) });
}));

/** GET /api/library/branches?q= — branches of the Y-SNP trees this member sees (to link them) */
articles.get("/library/branches", wrap(async (req, res) => {
  const q = String(req.query.q || "").trim().toUpperCase().replace(/[\\%_]/g, "");
  const trees = (await treesFor(req.user)).map(t => t.id);
  if (q.length < 2 || !trees.length) return res.json({ items: [] });
  const r = await pool.query(`SELECT n.id, n.name, t.slug FROM phylo.node n JOIN phylo.tree t ON t.id = n.tree_id
                               WHERE n.tree_id = ANY($1) AND NOT n.is_paragroup AND (upper(n.name) LIKE $2 OR upper(regexp_replace(n.name, '^[A-Z]-', '')) LIKE $2)
                               ORDER BY length(n.name), n.name LIMIT 12`, [trees, `${q.replace(/^[A-Z]-/, "")}%`]);
  res.json({ items: r.rows.map(n => ({ ref: String(n.id), label: n.name, tree: n.slug })) });
}));

articles.get("/library/articles/:id", wrap(async (req, res) => {
  const r = (await pool.query(`SELECT ${COLS} FROM lib.article a WHERE a.id = $1`, [Number(req.params.id) || 0])).rows[0];
  if (!r) throw new Bad(404, "Article introuvable ou supprimé");
  // V0.8.117 STR batches imported from this article: counts only (the kits stay with the editors of the Y-SNP trees)
  const st = (await pool.query(`SELECT count(DISTINCT b.id)::int AS lots, count(DISTINCT sb.sample_id)::int AS haplotypes
                                  FROM phylo.str_batch b LEFT JOIN phylo.sample_batch sb ON sb.batch_id = b.id WHERE b.article_id = $1`, [r.id]).catch(() => ({ rows: [{ lots: 0, haplotypes: 0 }] }))).rows[0];
  res.json({ ...out(r), str: st, links: (await linksOf([r.id], req.user)).map(({ kind, ref, label }) => ({ kind, ref, label })) });
}));

// ---------- admin ----------
export const articlesAdmin = Router();
articlesAdmin.use("/admin/library/articles", requireAdmin);
articlesAdmin.use("/admin/library/doi", requireAdmin);

/** GET /api/admin/library/doi?doi= — the work as Crossref describes it (the DOI is the only thing sent) */
articlesAdmin.get("/admin/library/doi", wrap(async (req, res) => {
  const doi = doiOf(req.query.doi);
  if (!doi) throw new Bad(400, "DOI invalide (il commence par 10.)");
  const base = config.crossrefUrl;
  const url = base.includes("{doi}") ? base.replace("{doi}", encodeURIComponent(doi)) : base;
  let r;
  try { r = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { "user-agent": "SmartDNA library (DOI lookup)", accept: "application/json" } }); }
  catch { throw new Bad(504, "Crossref ne répond pas : réessayez plus tard, ou remplissez le formulaire à la main"); }
  if (r.status === 404) throw new Bad(404, "DOI inconnu de Crossref");
  if (!r.ok) throw new Bad(502, `Crossref a répondu ${r.status}`);
  const found = fromCrossref(await r.json().catch(() => null));
  if (!found.title) throw new Bad(502, "Réponse de Crossref illisible");
  const dup = (await pool.query(`SELECT id, title FROM lib.article WHERE doi = $1`, [found.doi || doi])).rows[0];
  res.json({ ...found, doi: found.doi || doi, existing: dup ? dup.id : undefined });
}));

async function save(req, res, id) {
  const b = req.body || {};
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const old = id ? (await db.query(`SELECT * FROM lib.article WHERE id = $1 FOR UPDATE`, [id])).rows[0] : null;
    if (id && !old) throw new Bad(404, "Article introuvable ou supprimé");
    const v = articleInput(b, old ? { doi: old.doi, title: old.title, authors: old.authors, journal: old.journal, year: old.year, url: old.url, summary: old.summary, lang: old.lang, visibility: old.visibility, siteSection: old.site_section } : {});
    if (v.doi) {
      const dup = (await db.query(`SELECT id FROM lib.article WHERE doi = $1 AND id <> $2`, [v.doi, id || 0])).rows[0];
      if (dup) { const e = new Bad(409, "Cet article (même DOI) est déjà dans la Bibliothèque"); e.extra = { existing: dup.id }; throw e; }
    }
    const links = b.links !== undefined ? await checkLinks(db, req.user, b.links)
      : (await db.query(`SELECT kind, ref, label FROM lib.article_link WHERE article_id = $1`, [id])).rows;
    const keys = keysOf([v.title, v.authors, v.journal, v.doi, ...links.map(l => l.label)]) + " " + wordsOf(`${v.title} ${v.authors} ${v.journal || ""} ${v.summary || ""}`).map(x => searchKey(x)).join(" ");
    const vals = [v.doi, v.title, v.authors, v.journal, v.year, v.url, v.summary, v.lang, v.visibility, v.siteSection, ` ${keys} `, req.user.email];
    const row = id
      ? (await db.query(`UPDATE lib.article SET doi = $1, title = $2, authors = $3, journal = $4, year = $5, url = $6, summary = $7, lang = $8, visibility = $9, site_section = $10, keys = $11,
                          updated_at = now(), updated_by = $12 WHERE id = $13 RETURNING id`, [...vals, id])).rows[0]
      : (await db.query(`INSERT INTO lib.article (doi, title, authors, journal, year, url, summary, lang, visibility, site_section, keys, created_by, updated_by)
                          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12) RETURNING id`, vals)).rows[0];
    await db.query(`DELETE FROM lib.article_link WHERE article_id = $1`, [row.id]);
    for (const l of links) await db.query(`INSERT INTO lib.article_link (article_id, kind, ref, label) VALUES ($1, $2, $3, $4)`, [row.id, l.kind, l.ref, l.label]);
    await db.query("COMMIT");
    res.status(id ? 200 : 201).json({ id: row.id });
  } catch (e) {
    await db.query("ROLLBACK").catch(() => {});
    if (e instanceof Bad) return json(res, e.status, { error: e.message, ...(e.extra || {}) });
    console.error(e); json(res, 500, { error: "server error" });
  } finally { db.release(); }
}
articlesAdmin.post("/admin/library/articles", (req, res) => save(req, res, null));
articlesAdmin.patch("/admin/library/articles/:id", (req, res) => save(req, res, Number(req.params.id) || -1));
articlesAdmin.delete("/admin/library/articles/:id", wrap(async (req, res) => {
  const r = await pool.query(`DELETE FROM lib.article WHERE id = $1 RETURNING title`, [Number(req.params.id) || 0]);
  if (!r.rowCount) throw new Bad(404, "Article introuvable ou supprimé");
  res.json({ ok: true });
}));

/** GET /api/admin/library/sections — the sections of the page « Scientific articles » of the public site (to place an article) */
articlesAdmin.get("/admin/library/sections", requireAdmin, wrap(async (_req, res) => {
  const r = await pool.query(`SELECT key, data->'title' AS title FROM site.block WHERE page_id = 'scientific_articles' AND type = 'links' ORDER BY position`).catch(() => ({ rows: [] }));
  res.json({ items: r.rows.map(b => ({ key: b.key, title: b.title })) });
}));

/** POST /api/admin/library/stories/:id/public { public } — a published story on the public site, or not */
articlesAdmin.post("/admin/library/stories/:id/public", requireAdmin, wrap(async (req, res) => {
  const r = (await pool.query(`SELECT status FROM lib.story WHERE id = $1`, [Number(req.params.id) || 0])).rows[0];
  if (!r) throw new Bad(404, "Récit introuvable ou supprimé");
  const on = req.body?.public === true;
  if (on && r.status !== "published") throw new Bad(409, "Publiez d’abord le récit pour les membres");
  await pool.query(`UPDATE lib.story SET public = $2 WHERE id = $1`, [Number(req.params.id), on]);
  res.json({ ok: true, public: on });
}));

/** What the public site shows from the Library (Administration → Site public → Publier) */
export async function publicLibrary(db) {
  const arts = (await db.query(`SELECT id, doi, title, authors, journal, year, url, summary, lang, site_section, to_char(created_at, 'YYYY-MM-DD') AS added
                                 FROM lib.article WHERE visibility = 'public' AND url IS NOT NULL ORDER BY year DESC NULLS LAST, id`)).rows;
  const stories = (await db.query(`SELECT id, title, lang, summary, body, sources, period_from, period_to, to_char(published_at, 'YYYY-MM-DD') AS published
                                    FROM lib.story WHERE status = 'published' AND public ORDER BY published_at, id`)).rows;
  const links = stories.length ? (await db.query(`SELECT story_id, kind, label FROM lib.story_link WHERE story_id = ANY($1) AND kind IN ('tribe', 'place', 'branch') ORDER BY kind, label`, [stories.map(s => s.id)])).rows : [];
  return { articles: arts, stories: stories.map(s => ({ ...s, links: links.filter(l => l.story_id === s.id) })) };
}
