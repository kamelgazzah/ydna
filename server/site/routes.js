// V0.7.0 — Administration → Site public: content of the public static site (links of the resource pages, Medium
// article cards), edited here and published to the dna repository (GitHub Pages) with the « Publier » button.
// Admin only. Every change is logged (site.change_log); nothing is deleted (« archivée » instead).
import { Router } from "express";
import crypto from "node:crypto";
import { pool } from "../db.js";
import { requireAdmin } from "../roles.js";
import { LANGS, renderAll, spliceRegion, readRegion, host } from "./render.js";
import { withLibrary } from "./library.js";
import { publicLibrary } from "../articles.js";
import { targetInfo, readFiles, writeFiles, readSiteJson, PublishError } from "./target.js";
import { connectSettings, saveConnect, cleanOrigin } from "./connect.js";
import { config } from "../config.js";

export const siteAdmin = Router();
siteAdmin.use("/admin/site", requireAdmin);

class Bad extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }
const tx = fn => async (req, res) => {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const out = await fn(db, req, res);
    await db.query("COMMIT");
    if (!res.headersSent) res.json(out);
  } catch (e) {
    await db.query("ROLLBACK").catch(() => {});
    if (e instanceof Bad || e instanceof PublishError) return res.status(e.status).json({ error: e.message, ...(e.extra || {}) });
    if (e?.name === "TimeoutError" || e?.name === "AbortError") return res.status(504).json({ error: "GitHub ne répond pas : réessayez plus tard" });
    throw e;
  } finally { db.release(); }
};
const log = (db, itemId, blockId, action, changes, email) =>
  db.query(`INSERT INTO site.change_log (item_id, block_id, action, changes, user_email) VALUES ($1, $2, $3, $4, $5)`, [itemId, blockId, action, changes, email]);
const today = () => new Date().toISOString().slice(0, 10);
const sha = s => crypto.createHash("sha256").update(s).digest("hex").slice(0, 16);

// ---------------------------------------------------------------------------------------------------------------
// Content model ↔ database
// ---------------------------------------------------------------------------------------------------------------
/** The model as render.js expects it (site.json), from the database. withIds: database ids for the admin UI */
async function buildModel(db, withIds = false) {
  const pages = (await db.query(`SELECT * FROM site.page ORDER BY position, id`)).rows;
  const blocks = (await db.query(`SELECT * FROM site.block ORDER BY page_id, position, id`)).rows;
  const items = (await db.query(`SELECT *, to_char(added, 'YYYY-MM-DD') AS added_s FROM site.item ORDER BY block_id, position, id`)).rows;
  const settings = Object.fromEntries((await db.query(`SELECT key, value FROM site.setting`)).rows.map(r => [r.key, r.value]));
  const itemOut = i => ({ ...(withIds ? { dbId: i.id, check: i.link_check, updatedAt: i.updated_at, updatedBy: i.updated_by } : {}),
    id: i.key, ...(i.page_ref ? { page: i.page_ref } : { url: i.url }), ...i.data, added: i.added_s || null, status: i.status });
  return {
    format: 2, langs: settings.langs || LANGS, ui: settings.ui || {},
    pages: pages.map(p => ({ id: p.id, ...p.data, ...(p.data.external ? {} : {
      blocks: blocks.filter(b => b.page_id === p.id).map(b => ({ ...(withIds ? { dbId: b.id } : {}), id: b.key, type: b.type, ...b.data,
        ...(b.type === "links" || b.type === "articles" ? { items: items.filter(i => i.block_id === b.id).map(itemOut) } : {}) })) }) })),
  };
}

const checkFormat = site => {
  if (site?.format !== 2 || !Array.isArray(site.pages)) throw new Bad(400, "content/site.json : format inconnu (format 2 attendu)");
};
/** Import of content/site.json (format 2): everything into empty tables, or (`only`) just the pages listed —
 *  pages added to the dna repository later (step 4: Projets FTDNA, Sociétés de tests…). Existing pages are never touched. */
async function importModel(db, site, email, only = null) {
  checkFormat(site);
  if (!only) await db.query(`INSERT INTO site.setting (key, value) VALUES ('langs', $1), ('ui', $2)`, [JSON.stringify(site.langs || LANGS), site.ui || {}]);
  else await db.query(`UPDATE site.setting SET value = $1::jsonb || value WHERE key = 'ui'`, [site.ui || {}]);   // new interface texts only
  const base = only ? (await db.query(`SELECT coalesce(max(position) + 1, 0) AS n FROM site.page`)).rows[0].n : 0;
  let nItems = 0;
  for (const [pi, p] of site.pages.filter(x => !only || only.includes(x.id)).entries()) {
    const { id, blocks, ...data } = p;
    await db.query(`INSERT INTO site.page (id, position, data, updated_by) VALUES ($1, $2, $3, $4)`, [id, base + pi, data, email]);
    for (const [bi, b] of (blocks || []).entries()) {
      const { id: key, type, items, ...bdata } = b;
      const blockId = (await db.query(`INSERT INTO site.block (page_id, key, type, position, data) VALUES ($1, $2, $3, $4, $5) RETURNING id`, [id, key, type, bi, bdata])).rows[0].id;
      for (const [ii, it] of (items || []).entries()) {
        const { id: ikey, url, page, status, added, ...idata } = it;
        await db.query(`INSERT INTO site.item (block_id, key, position, url, page_ref, status, added, data, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)`,
          [blockId, ikey, ii, url || null, page || null, status || "published", added || null, idata, email]);
        nItems++;
      }
    }
  }
  return nItems;
}

// ---------------------------------------------------------------------------------------------------------------
// Validation of what the admin types
// ---------------------------------------------------------------------------------------------------------------
const CONTENT_LANGS = ["", "en", "fr", "ar", "zh", "tr", "de", "es", "it"];
const STATUSES = ["published", "hidden", "archived"];
function text(v, max, what, required = false) {
  const s = String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (required && !s) throw new Bad(400, `${what} : obligatoire`);
  if (s.length > max) throw new Bad(400, `${what} : ${max} caractères au plus`);
  return s;
}
/** { fr, en, ar, cn, tur } — French required when `required`; empty languages dropped */
function i18n(v, max, what, required = false) {
  const o = v && typeof v === "object" ? v : { fr: v };
  const out = {};
  for (const l of LANGS) { const s = text(o[l], max, `${what} (${l})`); if (s) out[l] = s; }
  if (required && !out.fr) throw new Bad(400, `${what} en français : obligatoire`);
  return out;
}
function cleanUrl(v) {
  const s = String(v || "").trim();
  let u;
  try { u = new URL(s); } catch { throw new Bad(400, "Adresse invalide : elle doit commencer par https:// (ou http://)"); }
  if (!["http:", "https:"].includes(u.protocol)) throw new Bad(400, "Adresse invalide : seules les adresses http(s) sont acceptées");
  if (s.length > 1000) throw new Bad(400, "Adresse trop longue");
  return u.toString();
}
/** same page for duplicates: no protocol, no www, no trailing slash, host in lower case */
const urlKey = u => { try { const x = new URL(u); return (x.hostname.replace(/^www\./, "") + x.pathname.replace(/\/+$/, "") + x.search).toLowerCase(); } catch { return String(u || "").toLowerCase(); } };
const slugOf = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "lien";

async function uniqueKey(db, blockId, base) {
  const taken = new Set((await db.query(`SELECT key FROM site.item WHERE block_id = $1`, [blockId])).rows.map(r => r.key));
  let k = base, n = 2;
  while (taken.has(k)) k = `${base}-${n++}`;
  return k;
}
async function getBlock(db, id) {
  const b = (await db.query(`SELECT * FROM site.block WHERE id = $1`, [Number(id) || 0])).rows[0];
  if (!b || !["links", "articles"].includes(b.type)) throw new Bad(400, "Rubrique invalide");
  return b;
}

/** fields of an item from the request, by type of block; `cur` = current item (edit) */
async function readItem(db, b, body, cur) {
  const data = {};
  const url = cleanUrl(body.url ?? cur?.url);
  data.title = i18n(body.title ?? cur?.data.title, 300, "Titre", true);
  const tl = String(body.titleLang ?? cur?.data.titleLang ?? "");
  if (!CONTENT_LANGS.includes(tl)) throw new Bad(400, "Langue du contenu invalide");
  if (tl) data.titleLang = tl;
  if (b.type === "links") {
    const label = i18n(body.label ?? cur?.data.label, 100, "Libellé");
    if (Object.keys(label).length) data.label = Object.keys(label).length === 1 && label.fr ? label.fr : label;
    // V0.9.0 a short summary under the link (optional), shown on the page and found by the search
    const sum = i18n(body.sum ?? cur?.data.sum, 600, "Résumé");
    if (Object.keys(sum).length) data.sum = sum;
  } else {
    data.tag = i18n(body.tag ?? cur?.data.tag, 40, "Étiquette", true);
    data.sum = i18n(body.sum ?? cur?.data.sum, 600, "Résumé", true);
    data.badge = (tl || "en").toUpperCase().slice(0, 3);
    data.keepCase = Boolean(body.keepCase ?? cur?.data.keepCase);
    // icon: copied from an existing card of this section (never SVG sent by the browser)
    const from = body.iconFrom != null ? (await db.query(`SELECT data->>'icon' AS icon FROM site.item WHERE id = $1 AND block_id = $2`, [Number(body.iconFrom) || 0, b.id])).rows[0]?.icon : cur?.data.icon;
    if (!from) throw new Bad(400, "Choisissez une icône");
    data.icon = from;
  }
  const status = String(body.status ?? cur?.status ?? "published");
  if (!STATUSES.includes(status)) throw new Bad(400, "État invalide");
  return { url, data, status };
}

// ---------------------------------------------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------------------------------------------
/** GET /api/admin/site — everything the page needs */
siteAdmin.get("/admin/site", tx(async db => {
  const model = await buildModel(db, true);
  const last = (await db.query(`SELECT id, at, user_email AS "by", target, commit_sha AS "commit", summary FROM site.publish ORDER BY id DESC LIMIT 1`)).rows[0] || null;
  const lastChange = (await db.query(`SELECT max(at) AS at FROM site.change_log WHERE action <> 'publish'`)).rows[0].at;
  // V0.8.100 the page « Stories » shows the Library stories marked for the public site (no fiche): counts for the screen
  const st = (await db.query(`SELECT count(*) FILTER (WHERE public)::int AS public, count(*)::int AS published FROM lib.story WHERE status = 'published'`)).rows[0];
  return { model, empty: model.pages.length === 0, target: targetInfo(), lastPublish: last, unpublished: Boolean(lastChange && (!last || lastChange > last.at)), stories: st };
}));

/** pages of content/site.json (dna repository) that are not in the database yet */
async function newPages(db) {
  const site = await readSiteJson();
  checkFormat(site);
  const have = new Set((await db.query(`SELECT id FROM site.page`)).rows.map(r => r.id));
  return { site, pages: site.pages.filter(p => !have.has(p.id)) };
}

/** GET /api/admin/site/new-pages — pages added to the dna repository since the import */
siteAdmin.get("/admin/site/new-pages", tx(async db => {
  const { pages } = await newPages(db);
  return { pages: pages.map(p => ({ id: p.id, h1: p.h1 || null, external: Boolean(p.external),
    items: (p.blocks || []).reduce((n, b) => n + (b.items || []).length, 0) })) };
}));

/** POST /api/admin/site/import { confirm: true } — once, when nothing has been imported yet;
 *  { confirm: true, newPages: true } — afterwards, only the pages that are not in the database yet */
siteAdmin.post("/admin/site/import", tx(async (db, req) => {
  if (req.body?.confirm !== true) throw new Bad(400, "Confirmation manquante");
  if ((await db.query(`SELECT 1 FROM site.page LIMIT 1`)).rowCount) {
    if (req.body.newPages !== true) throw new Bad(409, "Le contenu a déjà été importé");
    const { site, pages } = await newPages(db);
    if (!pages.length) throw new Bad(400, "Aucune nouvelle page dans le dépôt");
    const ids = pages.map(p => p.id);
    const n = await importModel(db, site, req.user.email, ids);
    await log(db, null, null, "import-pages", { pages: ids, items: n, from: targetInfo().where }, req.user.email);
    return { ok: true, items: n, pages: ids };
  }
  const site = await readSiteJson();
  const n = await importModel(db, site, req.user.email);
  await log(db, null, null, "import", { pages: site.pages.length, items: n, from: targetInfo().where }, req.user.email);
  return { ok: true, items: n };
}));

/** GET /api/admin/site/duplicates?url=&except= — items pointing to the same page */
siteAdmin.get("/admin/site/duplicates", tx(async (db, req) => {
  const key = urlKey(req.query.url);
  const rows = (await db.query(`SELECT i.id, i.url, i.status, i.data->'title' AS title, b.data->'title' AS block FROM site.item i JOIN site.block b ON b.id = i.block_id WHERE i.url IS NOT NULL AND i.id <> $1`, [Number(req.query.except) || 0])).rows;
  return { duplicates: rows.filter(r => urlKey(r.url) === key) };
}));

/** POST /api/admin/site/items { blockId, url, title, titleLang, label | tag, sum, iconFrom, status } */
siteAdmin.post("/admin/site/items", tx(async (db, req) => {
  const b = await getBlock(db, req.body?.blockId);
  const it = await readItem(db, b, req.body || {});
  const key = await uniqueKey(db, b.id, slugOf(it.data.title.fr));
  const pos = (await db.query(`SELECT coalesce(max(position), -1) + 1 AS p FROM site.item WHERE block_id = $1`, [b.id])).rows[0].p;
  const row = (await db.query(`INSERT INTO site.item (block_id, key, position, url, status, added, data, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8) RETURNING id`,
    [b.id, key, pos, it.url, it.status, today(), it.data, req.user.email])).rows[0];
  await log(db, row.id, b.id, "item-add", { url: it.url, status: it.status, ...it.data, icon: undefined }, req.user.email);
  return { ok: true, id: row.id };
}));

/** PATCH /api/admin/site/items/:id — edit, move to another section (blockId), change status */
siteAdmin.patch("/admin/site/items/:id", tx(async (db, req) => {
  const cur = (await db.query(`SELECT * FROM site.item WHERE id = $1 FOR UPDATE`, [Number(req.params.id) || 0])).rows[0];
  if (!cur) throw new Bad(404, "Fiche introuvable");
  if (cur.page_ref) throw new Bad(400, "Lien vers une page du site : il se modifie dans le code de la page");
  const b = await getBlock(db, req.body?.blockId ?? cur.block_id);
  const from = (await db.query(`SELECT type FROM site.block WHERE id = $1`, [cur.block_id])).rows[0];
  if (from.type !== b.type) throw new Bad(400, "Une carte d’article ne peut aller que dans une rubrique d’articles (et un lien dans une rubrique de liens)");
  const it = await readItem(db, b, req.body || {}, cur);
  const before = { blockId: cur.block_id, url: cur.url, status: cur.status, ...cur.data, icon: undefined };
  const after = { blockId: b.id, url: it.url, status: it.status, ...it.data, icon: undefined };
  const changes = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) changes[k] = { from: before[k] ?? null, to: after[k] ?? null };
  if (cur.data.icon !== it.data.icon && b.type === "articles") changes.icon = { from: "…", to: "…" };
  if (!Object.keys(changes).length) return { ok: true, unchanged: true };
  const pos = b.id !== cur.block_id ? (await db.query(`SELECT coalesce(max(position), -1) + 1 AS p FROM site.item WHERE block_id = $1`, [b.id])).rows[0].p : cur.position;
  await db.query(`UPDATE site.item SET block_id = $2, position = $3, url = $4, status = $5, data = $6, updated_at = now(), updated_by = $7 WHERE id = $1`,
    [cur.id, b.id, pos, it.url, it.status, it.data, req.user.email]);
  await log(db, cur.id, b.id, changes.blockId ? "item-move" : changes.status && Object.keys(changes).length === 1 ? "item-status" : "item-edit", changes, req.user.email);
  return { ok: true };
}));

/** GET /api/admin/site/items/:id/history */
siteAdmin.get("/admin/site/items/:id/history", tx(async (db, req) => {
  const r = await db.query(`SELECT id, action, changes, user_email AS "by", at FROM site.change_log WHERE item_id = $1 ORDER BY at DESC, id DESC LIMIT 100`, [Number(req.params.id) || 0]);
  return { history: r.rows };
}));

// --------------------------------------------------------------------------------------------- link check
const PRIVATE = /^(localhost|.*\.local|.*\.internal|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1\]?|\[?f[cd][0-9a-f]{2}:)/i;
async function checkOne(url) {
  let u; try { u = new URL(url); } catch { return { ok: false, status: 0, note: "adresse invalide" }; }
  if (PRIVATE.test(u.hostname)) return { ok: false, status: 0, note: "adresse non vérifiée (réseau privé)" };
  for (const method of ["HEAD", "GET"]) {
    try {
      const r = await fetch(u, { method, redirect: "follow", signal: AbortSignal.timeout(10_000), headers: { "user-agent": "Mozilla/5.0 (SmartDNA link check)" } });
      r.body?.cancel?.().catch(() => {});
      if (r.status < 400) return { ok: true, status: r.status };
      if (r.status === 404 || r.status === 410) return { ok: false, status: r.status, note: "page introuvable" };
      if (method === "GET") return { ok: null, status: r.status, note: "à vérifier à la main (le site refuse les vérifications automatiques)" };
    } catch (e) {
      if (method === "GET") return { ok: null, status: 0, note: e?.name === "TimeoutError" ? "pas de réponse en 10 s" : "site injoignable" };
    }
  }
  return { ok: null, status: 0 };
}
/** POST /api/admin/site/check-links — every published external link (4 at a time) */
siteAdmin.post("/admin/site/check-links", tx(async db => {
  const items = (await db.query(`SELECT id, url FROM site.item WHERE status = 'published' AND url IS NOT NULL ORDER BY id`)).rows;
  const out = [];
  for (let k = 0; k < items.length; k += 4) {
    const part = await Promise.all(items.slice(k, k + 4).map(async i => ({ id: i.id, ...(await checkOne(i.url)), at: new Date().toISOString() })));
    out.push(...part);
  }
  for (const c of out) await db.query(`UPDATE site.item SET link_check = $2 WHERE id = $1`, [c.id, { at: c.at, ok: c.ok, status: c.status, note: c.note || null }]);
  return { checked: out.length, dead: out.filter(c => c.ok === false).length, unsure: out.filter(c => c.ok === null).length };
}));

// --------------------------------------------------------------------------------------------- publication
/** Renders every managed page and compares with the target. Returns what would change. */
async function preparePublish(db) {
  const model = await buildModel(db);
  if (!model.pages.length) throw new Bad(400, "Rien à publier : importez d’abord le contenu actuel du site");
  // V0.8.5 the public articles and stories of the Library are added at each publication (never into site.json)
  const lib = await publicLibrary(db);
  const pages = renderAll(withLibrary(model, lib));
  const json = JSON.stringify(model, null, 2) + "\n";
  const paths = [...pages.map(p => p.file), "content/site.json"];
  const { head, files } = await readFiles(paths);
  const last = (await db.query(`SELECT files FROM site.publish ORDER BY id DESC LIMIT 1`)).rows[0]?.files || {};
  const changed = {}, edited = [], missing = [];
  for (const p of pages) {
    const cur = files[p.file];
    if (cur == null) { missing.push(p.file); continue; }   // a page file must exist (its head and header are not generated)
    if (last[p.file] && sha(readRegion(cur) || "") !== last[p.file]) edited.push(p.file);
    const next = spliceRegion(cur, p.region);
    if (next !== cur) changed[p.file] = next;
  }
  if (missing.length) throw new Bad(400, `Fichier(s) absent(s) du dépôt : ${missing.join(", ")}`);
  if ((files["content/site.json"] || "").replace(/\r\n/g, "\n") !== json) changed["content/site.json"] = json;
  return { head, pages, changed, edited, model, library: { articles: lib.articles.length, stories: lib.stories.length } };
}

/** POST /api/admin/site/publish { commit, overwrite, confirm } — commit=false → preview (files that change) */
siteAdmin.post("/admin/site/publish", tx(async (db, req) => {
  const { head, pages, changed, edited, model, library } = await preparePublish(db);
  const files = Object.keys(changed);
  const t = targetInfo();
  const counts = { published: 0, hidden: 0, archived: 0 };
  for (const p of model.pages) for (const b of p.blocks || []) for (const i of b.items || []) counts[i.status] = (counts[i.status] || 0) + 1;
  if (!req.body?.commit) return { target: t, files, edited, counts, library };
  if (req.body.confirm !== true) throw new Bad(400, "Confirmation manquante");
  if (!files.length) throw new Bad(400, "Rien n’a changé depuis la dernière publication");
  if (edited.length && req.body.overwrite !== true) throw new Bad(409, "Des pages ont été modifiées hors de SmartDNA depuis la dernière publication", { edited });
  const message = `Site public : publication depuis SmartDNA (${files.length} fichier(s))\n\n${files.map(f => `- ${f}`).join("\n")}`;
  const commit = await writeFiles(head, changed, message);
  const hashes = Object.fromEntries(pages.map(p => [p.file, sha(p.region)]));
  await db.query(`INSERT INTO site.publish (user_email, target, commit_sha, files, summary) VALUES ($1, $2, $3, $4, $5)`,
    [req.user.email, t.mode, commit, hashes, { files, counts, overwrite: edited }]);
  await log(db, null, null, "publish", { target: t.mode, commit, files }, req.user.email);
  return { ok: true, commit, files, url: t.siteUrl || null };
}));

// ---------------------------------------------------------------------------------------------------------------
// V0.8.18 — Connexion: address of the API read by the public site (site-config.json) and the sites allowed to call it
// ---------------------------------------------------------------------------------------------------------------
const configJson = api => JSON.stringify({ api }, null, 2) + "\n";

siteAdmin.get("/admin/site/connect", tx(async () => {
  const s = await connectSettings(true);
  return { ...s, envOrigins: config.corsOrigins, suggested: config.baseUrl, target: targetInfo() };
}));

/** PUT { api, origins: [] } */
siteAdmin.put("/admin/site/connect", tx(async (db, req) => {
  const api = cleanOrigin(req.body?.api || "") ? String(req.body.api).trim().replace(/\/+$/, "") : "";
  if (!api || !/^https:\/\//.test(api) && !/^http:\/\/localhost(:\d+)?$/.test(api)) throw new Bad(400, "Adresse de l’API invalide (https://… attendu)");
  const origins = [];
  for (const o of Array.isArray(req.body?.origins) ? req.body.origins : []) {
    if (!String(o).trim()) continue;
    const c = cleanOrigin(o);
    if (!c) throw new Bad(400, `Site invalide : ${String(o).slice(0, 80)}`);
    if (!origins.includes(c)) origins.push(c);
  }
  const old = await connectSettings(true);
  const value = { ...old, api, origins: origins.slice(0, 20) };
  await saveConnect(db, value);
  await log(db, null, null, "connect", { api, origins: value.origins }, req.user.email);
  return value;
}));

/** POST { confirm: true } — writes site-config.json in the site (one commit) */
siteAdmin.post("/admin/site/connect/publish", tx(async (db, req) => {
  const s = await connectSettings(true);
  if (!s.api) throw new Bad(400, "Enregistrez d’abord l’adresse de l’API");
  if (req.body?.confirm !== true) throw new Bad(400, "Confirmation manquante");
  const { head, files } = await readFiles(["site-config.json"]);
  const json = configJson(s.api);
  if ((files["site-config.json"] || "").replace(/\r\n/g, "\n") === json) return { ok: true, unchanged: true };
  const commit = await writeFiles(head, { "site-config.json": json }, `Site public : adresse de l’API (${s.api}) depuis SmartDNA`);
  await saveConnect(db, { ...s, publishedAt: new Date().toISOString(), publishedApi: s.api });
  await log(db, null, null, "connect-publish", { api: s.api, commit }, req.user.email);
  return { ok: true, commit };
}));
