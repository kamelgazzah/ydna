import { Router } from "express";
import zlib from "node:zlib";
import { pool } from "./db.js";
import { config } from "./config.js";
import { requireUser } from "./roles.js";
import { Bad, wrap } from "./shares.js";
import { searchKey } from "./tree/namesearch.js";
import { treesFor } from "./phylo/routes.js";
import { familiesFor } from "./tree/routes.js";

// V0.8.2 — Library: reference lists of tribes and places, the base of the stories (V0.8.3), of the members' links and of
// the map. PostgreSQL schema "lib", created at startup, additive only, no data inserted here: the admin types the entries
// or imports the populated places of a country from GeoNames (free data, CC BY 4.0, attribution shown on the page).
// Names only: no person is linked to a tribe or a place in this version (origin of a living person = sensitive data).
export async function migrateLibrary() {
  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS lib;

    CREATE TABLE IF NOT EXISTS lib.tribe (
      id          SERIAL PRIMARY KEY,
      name_ar     TEXT,
      name_lat    TEXT,
      variants    TEXT[] NOT NULL DEFAULT '{}',   -- other spellings (Arabic or Latin)
      note        TEXT,
      keys        TEXT NOT NULL DEFAULT '',       -- search keys of every name (see keysOf)
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      created_by  TEXT,
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_by  TEXT,
      CHECK (name_ar IS NOT NULL OR name_lat IS NOT NULL)
    );

    CREATE TABLE IF NOT EXISTS lib.place (
      id          SERIAL PRIMARY KEY,
      country     CHAR(2) NOT NULL,               -- ISO 3166-1 alpha-2
      name_ar     TEXT,
      name_lat    TEXT,
      variants    TEXT[] NOT NULL DEFAULT '{}',
      region      TEXT,                           -- governorate, wilaya, province…
      lat         DOUBLE PRECISION CHECK (lat BETWEEN -90 AND 90),
      lng         DOUBLE PRECISION CHECK (lng BETWEEN -180 AND 180),
      population  INT,
      feature     TEXT,                           -- GeoNames feature code (PPL, PPLA, PPLC…)
      geonames_id INT UNIQUE,
      source      TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'geonames')),
      edited      BOOLEAN NOT NULL DEFAULT false, -- changed by the admin: a new import leaves it as it is
      note        TEXT,
      keys        TEXT NOT NULL DEFAULT '',
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      created_by  TEXT,
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_by  TEXT,
      CHECK (name_ar IS NOT NULL OR name_lat IS NOT NULL)
    );
    CREATE INDEX IF NOT EXISTS lib_place_country ON lib.place (country);

    -- GeoNames places deleted or merged by the admin: never imported again
    CREATE TABLE IF NOT EXISTS lib.geonames_skip (
      geonames_id INT PRIMARY KEY,
      into_id     INT,
      at          TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    -- Who changed what: add, edit, merge, delete, import
    CREATE TABLE IF NOT EXISTS lib.change_log (
      id          SERIAL PRIMARY KEY,
      entity      TEXT NOT NULL CHECK (entity IN ('tribe', 'place')),
      entity_id   INT,
      action      TEXT NOT NULL,
      changes     JSONB,
      by_email    TEXT,
      at          TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS lib_change_log_entity ON lib.change_log (entity, entity_id);

    -- V0.8.39 the Y-DNA branches (haplogroups) found in a tribe: one or more branches of the Y-SNP trees.
    CREATE TABLE IF NOT EXISTS lib.tribe_branch (
      tribe_id    INT NOT NULL REFERENCES lib.tribe(id) ON DELETE CASCADE,
      node_id     INT NOT NULL REFERENCES phylo.node(id) ON DELETE CASCADE,
      created_by  TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (tribe_id, node_id)
    );
    CREATE INDEX IF NOT EXISTS lib_tribe_branch_node ON lib.tribe_branch (node_id);

    -- V0.8.39 the town or village and the tribe (ksar, ‘arch…) of a family tree: the same family name can belong to
    -- unrelated families of two places, or of two tribes of the same town. Empty until the admin fills them in.
    ALTER TABLE tree.family ADD COLUMN IF NOT EXISTS place_id INT REFERENCES lib.place(id) ON DELETE SET NULL;
    ALTER TABLE tree.family ADD COLUMN IF NOT EXISTS tribe_id INT REFERENCES lib.tribe(id) ON DELETE SET NULL;

    -- V0.8.40 town or village of a person (imported lists): the Library entry when the name was found, and the name as typed
    ALTER TABLE tree.person ADD COLUMN IF NOT EXISTS place_id INT REFERENCES lib.place(id) ON DELETE SET NULL;
    ALTER TABLE tree.person ADD COLUMN IF NOT EXISTS place_text TEXT;
  `);
}

// ---------- search keys ----------
// A name is found by the first letters of any of its words, whatever the accents, the Arabic diacritics and the
// unified letters (searchKey), and also by a « skeleton » that ignores the vowels and the doubled letters, so that
// Gazzah, Ghazza and Guezzah, or قزاح and قزّاح, meet. Words like « el », « al », « ال » at the start are also skipped.
const ARTICLES = /^(el|al|el-|al-|ال)/;
export function skeleton(word) {
  if (/[ء-ي]/.test(word)) return word[0] + word.slice(1).replace(/[اويءئؤ]/g, "").replace(/(.)\1+/g, "$1");
  // French and English spellings of Maghreb names: ch / sh = ش, gh / kh / dh / th, gu before e / i, ou = u, c / q = k
  const w = word.replace(/ou/g, "u").replace(/gu(?=[ei])/g, "g").replace(/[cs]h/g, "s").replace(/([gkdt])h/g, "$1").replace(/[cq]/g, "k");
  return w[0] + w.slice(1).replace(/[aeiouyh]/g, "").replace(/(.)\1+/g, "$1");
}
export const wordsOf = s => searchKey(s).split(/[\s,;.·/\\()«»"'’\-]+/).filter(Boolean);
export function keysOf(names) {
  const out = new Set();
  for (const n of names) {
    if (!n) continue;
    const ws = wordsOf(n);
    if (!ws.length) continue;
    out.add(ws.join(""));                                  // the whole name glued: « ouledsaid »
    ws.forEach((w, i) => {
      out.add(w); out.add(`~${skeleton(w)}`);
      const bare = w.replace(ARTICLES, "");
      if (bare && bare !== w) { out.add(bare); out.add(`~${skeleton(bare)}`); }
      if (i) out.add(ws.slice(i).join(""));                  // « saidbenali » from the second word on
    });
  }
  return ` ${[...out].join(" ")}`;
}
const likeEsc = s => s.replace(/[\\%_]/g, m => `\\${m}`);
/** SQL condition (and its parameters) for a query typed in the search box; null if nothing to search */
function searchCond(q, first) {
  const ws = wordsOf(q || "");
  if (!ws.length) return null;
  const conds = [], params = [];
  for (const w of ws.slice(0, 5)) {
    params.push(`% ${likeEsc(w)}%`, w.length >= 3 ? `% ~${likeEsc(skeleton(w))}%` : `% ${likeEsc(w)}%`);   // skeleton from 3 letters on
    conds.push(`(keys LIKE $${first + params.length - 2} OR keys LIKE $${first + params.length - 1})`);
  }
  // a name written in one piece also matches the glued form
  if (ws.length > 1) { params.push(`% ${likeEsc(ws.join(""))}%`); return { sql: `((${conds.join(" AND ")}) OR keys LIKE $${first + params.length - 1})`, params, first: ws[0] }; }
  return { sql: conds[0], params, first: ws[0] };
}

// ---------- values ----------
const AR = /[؀-ۿ]/;
const clean = (v, max = 120) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) || null : null);
const cleanNote = v => (typeof v === "string" ? v.trim().slice(0, 2000) || null : null);
function cleanVariants(v, names) {
  const list = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,;\n]/) : [];
  const seen = new Set(names.filter(Boolean).map(searchKey)), out = [];
  for (const x of list) {
    const c = clean(x, 80);
    if (!c || seen.has(searchKey(c))) continue;
    seen.add(searchKey(c)); out.push(c);
    if (out.length >= 40) break;
  }
  return out;
}
const COUNTRY = /^[A-Z]{2}$/;
function num(v, min, max, label) {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  if (!Number.isFinite(n) || n < min || n > max) throw new Bad(400, `${label} invalide`);
  return Math.round(n * 1e6) / 1e6;
}

const TRIBE_COLS = "id, name_ar, name_lat, variants, note, created_at, updated_at";
const PLACE_COLS = "id, country, name_ar, name_lat, variants, region, lat, lng, population, feature, geonames_id, source, edited, note, created_at, updated_at";
const tribeOut = r => ({ id: r.id, nameAr: r.name_ar, nameLat: r.name_lat, variants: r.variants, note: r.note, createdAt: r.created_at, updatedAt: r.updated_at });
const placeOut = r => ({ id: r.id, country: r.country, nameAr: r.name_ar, nameLat: r.name_lat, variants: r.variants, region: r.region, lat: r.lat, lng: r.lng,
  population: r.population, feature: r.feature, geonamesId: r.geonames_id, source: r.source, edited: r.edited, note: r.note, createdAt: r.created_at, updatedAt: r.updated_at });

function tribeInput(b, old = {}) {
  const nameAr = b.nameAr !== undefined ? clean(b.nameAr) : old.name_ar ?? null;
  const nameLat = b.nameLat !== undefined ? clean(b.nameLat) : old.name_lat ?? null;
  if (!nameAr && !nameLat) throw new Bad(400, "Donnez un nom (arabe ou latin)");
  if (nameAr && !AR.test(nameAr)) throw new Bad(400, "Le nom arabe doit être écrit en lettres arabes");
  const variants = b.variants !== undefined ? cleanVariants(b.variants, [nameAr, nameLat]) : cleanVariants(old.variants || [], [nameAr, nameLat]);
  const note = b.note !== undefined ? cleanNote(b.note) : old.note ?? null;
  return { nameAr, nameLat, variants, note };
}
function placeInput(b, old = {}) {
  const t = tribeInput(b, old);
  const country = b.country !== undefined ? String(b.country || "").toUpperCase() : old.country;
  if (!COUNTRY.test(country || "")) throw new Bad(400, "Choisissez un pays");
  const region = b.region !== undefined ? clean(b.region, 120) : old.region ?? null;
  const lat = b.lat !== undefined ? num(b.lat, -90, 90, "Latitude") : old.lat ?? null;
  const lng = b.lng !== undefined ? num(b.lng, -180, 180, "Longitude") : old.lng ?? null;
  if ((lat === null) !== (lng === null)) throw new Bad(400, "Donnez la latitude et la longitude, ou aucune des deux");
  return { ...t, country, region, lat, lng };
}

/** An entry with the same name (Arabic or Latin, normalised) already there? (places: in the same country) */
async function duplicate(db, entity, v, exceptId = null) {
  const names = [v.nameAr, v.nameLat].filter(Boolean).map(searchKey);
  const r = await db.query(`SELECT id, name_ar, name_lat FROM lib.${entity} WHERE id IS DISTINCT FROM $1 ${entity === "place" ? "AND country = $2" : ""}
                            AND (name_ar IS NOT NULL OR name_lat IS NOT NULL)`, entity === "place" ? [exceptId, v.country] : [exceptId]);
  return r.rows.find(x => [x.name_ar, x.name_lat].some(n => n && names.includes(searchKey(n)))) || null;
}
const dupError = d => Object.assign(new Bad(409, "Une entrée porte déjà ce nom"), { existing: d.id, existingName: d.name_lat || d.name_ar });

async function log(db, entity, id, action, changes, email) {
  await db.query(`INSERT INTO lib.change_log (entity, entity_id, action, changes, by_email) VALUES ($1, $2, $3, $4, $5)`, [entity, id, action, changes ? JSON.stringify(changes) : null, email || null]);
}
async function tx(fn) {
  const db = await pool.connect();
  try { await db.query("BEGIN"); const r = await fn(db); await db.query("COMMIT"); return r; }
  catch (e) { await db.query("ROLLBACK").catch(() => {}); throw e; }
  finally { db.release(); }
}
const sendError = (res, e) => res.status(e.status).json({ error: e.message, ...(e.existing ? { existing: e.existing, existingName: e.existingName } : {}) });
const wrapX = fn => async (req, res) => {
  try { await fn(req, res); } catch (e) {
    if (e instanceof Bad) return sendError(res, e);
    console.error(e); res.status(500).json({ error: "server error" });
  }
};
const entityOf = req => {
  const e = req.params.entity === "tribes" ? "tribe" : req.params.entity === "places" ? "place" : null;
  if (!e) throw new Bad(404, "not found");
  return e;
};
const idOf = req => { const id = Number(req.params.id); if (!Number.isInteger(id) || id < 1) throw new Bad(404, "Introuvable"); return id; };

// ---------- reading (every signed-in member) ----------
export const library = Router();
library.use("/library", requireUser);

library.get("/library/stats", wrap(async (_req, res) => {
  const [t, p, c, g] = await Promise.all([
    pool.query(`SELECT count(*)::int AS n FROM lib.tribe`),
    pool.query(`SELECT count(*)::int AS n FROM lib.place`),
    pool.query(`SELECT country, count(*)::int AS n FROM lib.place GROUP BY country ORDER BY n DESC`),
    pool.query(`SELECT count(*)::int AS n FROM lib.place WHERE source = 'geonames'`),
  ]);
  // V0.8.3: published stories (the list itself says how many are waiting)
  const st = await pool.query(`SELECT count(*)::int AS n FROM lib.story WHERE status = 'published'`).catch(() => ({ rows: [{ n: 0 }] }));
  const ar = await pool.query(`SELECT count(*)::int AS n FROM lib.article`).catch(() => ({ rows: [{ n: 0 }] }));   // V0.8.5
  res.json({ tribes: t.rows[0].n, places: p.rows[0].n, countries: c.rows, geonames: g.rows[0].n, stories: st.rows[0].n, articles: ar.rows[0].n });
}));

// V0.8.12 the places of the Library nearest to a point clicked on a map (within km, 10 by default), nearest first
library.get("/library/places-near", wrapX(async (req, res) => {
  const lat = Number(req.query.lat), lng = Number(req.query.lng);
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180) || req.query.lat === "" || req.query.lng === "") throw new Bad(400, "Coordonnées invalides");
  const km = Math.min(Math.max(Number(req.query.km) || 10, 1), 50), limit = Math.min(Math.max(Number(req.query.limit) || 6, 1), 20);
  const dLat = km / 111, dLng = km / (111 * Math.max(Math.cos(lat * Math.PI / 180), .05));
  const r = await pool.query(`
    SELECT * FROM (SELECT ${PLACE_COLS}, 6371 * 2 * asin(sqrt(power(sin(radians(lat - $1) / 2), 2) + cos(radians($1)) * cos(radians(lat)) * power(sin(radians(lng - $2) / 2), 2))) AS km
                     FROM lib.place WHERE lat BETWEEN $1 - $3 AND $1 + $3 AND lng BETWEEN $2 - $4 AND $2 + $4) x
     WHERE km <= $5 ORDER BY km, population DESC NULLS LAST LIMIT ${limit}`, [lat, lng, dLat, dLng, km]);
  res.json({ items: r.rows.map(x => ({ ...placeOut(x), km: Math.round(x.km * 10) / 10 })) });
}));

// V0.8.39 the tribes linked to a branch of a Y-SNP tree this member sees (card of the branch)
library.get("/library/branch-tribes/:id", wrapX(async (req, res) => {
  const id = idOf(req);
  const trees = (await treesFor(req.user)).map(t => t.id);
  const r = await pool.query(`SELECT tr.id, tr.name_ar, tr.name_lat FROM lib.tribe_branch b JOIN lib.tribe tr ON tr.id = b.tribe_id
                               JOIN phylo.node n ON n.id = b.node_id WHERE b.node_id = $1 AND n.tree_id = ANY($2)
                               ORDER BY coalesce(tr.name_lat, tr.name_ar)`, [id, trees]);
  res.json({ items: r.rows.map(x => ({ id: x.id, nameAr: x.name_ar, nameLat: x.name_lat })) });
}));

library.get("/library/:entity", wrapX(async (req, res) => {
  const entity = entityOf(req);
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200), offset = Math.max(Number(req.query.offset) || 0, 0);
  const where = [], params = [];
  if (entity === "place" && req.query.country) {
    const c = String(req.query.country).toUpperCase();
    if (!COUNTRY.test(c)) throw new Bad(400, "Pays invalide");
    params.push(c); where.push(`country = $${params.length}`);
  }
  if (entity === "place" && ["geonames", "manual"].includes(req.query.source)) { params.push(req.query.source); where.push(`source = $${params.length}`); }   // V0.8.33
  const s = searchCond(req.query.q, params.length + 1);
  let order = entity === "place" ? "population DESC NULLS LAST, coalesce(name_lat, name_ar)" : "coalesce(name_lat, name_ar)";
  if (s) {
    where.push(s.sql); params.push(...s.params);
    // names that begin with the first word typed come first, then the words that begin with it, then the close spellings
    const direct = `$${params.length - s.params.length + 1}`;
    params.push(`${likeEsc(s.first)}%`);
    const p = `$${params.length}`;
    order = `(lower(coalesce(name_lat, '')) LIKE ${p} OR coalesce(name_ar, '') LIKE ${p}) DESC, (keys LIKE ${direct}) DESC, ${order}`;
  }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const [rows, count] = await Promise.all([
    pool.query(`SELECT ${entity === "place" ? PLACE_COLS : TRIBE_COLS} FROM lib.${entity} ${w} ORDER BY ${order}, id LIMIT ${limit} OFFSET ${offset}`, params),
    pool.query(`SELECT count(*)::int AS n FROM lib.${entity} ${w}`, s ? params.slice(0, -1) : params),
  ]);
  res.json({ items: rows.rows.map(entity === "place" ? placeOut : tribeOut), total: count.rows[0].n, limit, offset });
}));

// the points of the places of a country (small map): [id, lat, lng]
library.get("/library/places-map/:country", wrapX(async (req, res) => {
  const c = String(req.params.country).toUpperCase();
  if (!COUNTRY.test(c)) throw new Bad(400, "Pays invalide");
  const r = await pool.query(`SELECT id, lat, lng FROM lib.place WHERE country = $1 AND lat IS NOT NULL LIMIT 30000`, [c]);
  res.json({ points: r.rows.map(x => [x.id, x.lat, x.lng]) });
}));

library.get("/library/:entity/:id", wrapX(async (req, res) => {
  const entity = entityOf(req), id = idOf(req);
  const r = await pool.query(`SELECT ${entity === "place" ? PLACE_COLS : TRIBE_COLS} FROM lib.${entity} WHERE id = $1`, [id]);
  if (!r.rows[0]) throw new Bad(404, "Introuvable ou supprimé");
  const out = (entity === "place" ? placeOut : tribeOut)(r.rows[0]);
  // V0.8.39 the family trees of this place or tribe (those this member may open), and the branches of a tribe
  const fams = (await familiesFor(req.user)).filter(f => f[entity === "place" ? "placeId" : "tribeId"] === id);
  out.families = fams.map(f => ({ slug: f.slug, nameAr: f.nameAr, nameLat: f.nameLat, placeLat: f.placeLat, placeAr: f.placeAr, tribeLat: f.tribeLat, tribeAr: f.tribeAr }));
  if (entity === "tribe") out.branches = await branchesOf(id, req.user);
  if (req.user.role === "admin") {
    out.log = (await pool.query(`SELECT action, changes, by_email AS "by", at FROM lib.change_log WHERE entity = $1 AND entity_id = $2 ORDER BY id DESC LIMIT 50`, [entity, id])).rows;
  }
  res.json(out);
}));

// ---------- changes (admin) ----------
export const libraryAdmin = Router();
libraryAdmin.use("/admin/library", requireUser, (req, res, next) => (req.user.role === "admin" ? next() : res.status(403).json({ error: "forbidden" })));

// ---------- GeoNames import ----------
/** The file « name » of a ZIP archive (stored or deflated), without any package */
export function unzipEntry(buf, name) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("archive ZIP illisible");
  let p = buf.readUInt32LE(eocd + 16);
  const n = buf.readUInt16LE(eocd + 10);
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const fnLen = buf.readUInt16LE(p + 28), exLen = buf.readUInt16LE(p + 30), cmLen = buf.readUInt16LE(p + 32), local = buf.readUInt32LE(p + 42);
    const fname = buf.toString("utf8", p + 46, p + 46 + fnLen);
    if (fname === name) {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + csize);
      if (method === 0) return data;
      if (method === 8) return zlib.inflateRawSync(data);
      throw new Error("compression ZIP non prise en charge");
    }
    p += 46 + fnLen + exLen + cmLen;
  }
  throw new Error(`${name} absent de l’archive`);
}

const KEEP_FEATURES = new Set(["PPL", "PPLA", "PPLA2", "PPLA3", "PPLA4", "PPLA5", "PPLC", "PPLF", "PPLG", "PPLL", "PPLR", "PPLS", "STLMT"]);
const LATIN = /^[\p{Script=Latin}\s'’\-.()0-9]+$/u, ARABIC_ONLY = /^[؀-ۿ\s]+$/;
async function download(file) {
  const r = await fetch(config.geonamesUrl + file, { signal: AbortSignal.timeout(60000), headers: { "user-agent": "SmartDNA library import" } });
  if (!r.ok) { console.error("GeoNames", file, r.status); throw new Bad(502, "GeoNames ne répond pas ou ce pays n’y existe pas"); }
  return Buffer.from(await r.arrayBuffer());
}

/** Parse the GeoNames export of a country: populated places only, with Arabic and Latin names */
export function parseGeonames(text, admin1, minPop) {
  const out = [];
  for (const line of text.split("\n")) {
    const f = line.split("\t");
    if (f.length < 19 || f[6] !== "P" || !KEEP_FEATURES.has(f[7])) continue;
    const pop = Number(f[14]) || 0;
    if (pop < minPop) continue;
    const alt = f[3] ? f[3].split(",") : [];
    const arabic = alt.filter(a => ARABIC_ONLY.test(a) && !/[ً-ٰ]/.test(a));
    const latin = [f[1], f[2], ...alt].filter(a => a && LATIN.test(a));
    const nameLat = f[1] && LATIN.test(f[1]) ? f[1] : latin[0] || f[2] || null;
    const nameAr = arabic[0] || null;
    if (!nameLat && !nameAr) continue;
    out.push({ geonamesId: Number(f[0]), nameLat: clean(nameLat), nameAr: clean(nameAr), variants: cleanVariants([...latin, ...arabic.slice(1)], [nameAr, nameLat]).slice(0, 20),
      lat: Number(f[4]), lng: Number(f[5]), feature: f[7], population: pop || null, region: admin1.get(`${f[8]}.${f[10]}`) || null });
  }
  return out;
}

let importing = false;
libraryAdmin.post("/admin/library/geonames", wrapX(async (req, res) => {
  const country = String(req.body?.country || "").toUpperCase();
  if (!COUNTRY.test(country)) throw new Bad(400, "Choisissez un pays");
  const minPop = Math.max(0, Math.min(Number(req.body?.minPopulation) || 0, 10_000_000));
  if (importing) throw new Bad(409, "Un import est déjà en cours");
  importing = true;
  try {
    const [zip, adm] = await Promise.all([download(`${country}.zip`), download("admin1CodesASCII.txt")]);
    let text;
    try { text = unzipEntry(zip, `${country}.txt`).toString("utf8"); } catch (e) { console.error("GeoNames", e.message); throw new Bad(502, "Fichier GeoNames illisible"); }
    const admin1 = new Map(adm.toString("utf8").split("\n").map(l => l.split("\t")).filter(f => f.length >= 3).map(f => [f[0], f[1]]));
    const places = parseGeonames(text, admin1, minPop);
    const result = await tx(async db => {
      const skip = new Set((await db.query(`SELECT geonames_id FROM lib.geonames_skip`)).rows.map(r => r.geonames_id));
      const known = new Map((await db.query(`SELECT geonames_id, edited FROM lib.place WHERE geonames_id IS NOT NULL`)).rows.map(r => [r.geonames_id, r.edited]));
      let added = 0, updated = 0, kept = 0, skipped = 0;
      const rows = [];
      for (const p of places) {
        if (skip.has(p.geonamesId)) { skipped++; continue; }
        if (known.get(p.geonamesId) === true) { kept++; continue; }
        known.has(p.geonamesId) ? updated++ : added++;
        rows.push(p);
      }
      for (let i = 0; i < rows.length; i += 1000) {
        const b = rows.slice(i, i + 1000);
        await db.query(`
          INSERT INTO lib.place (country, name_ar, name_lat, variants, region, lat, lng, population, feature, geonames_id, source, keys, created_by, updated_by)
          SELECT $1, x.name_ar, x.name_lat, ARRAY(SELECT jsonb_array_elements_text(x.variants)), x.region, x.lat, x.lng, x.population, x.feature, x.gid, 'geonames', x.keys, $3, $3
          FROM jsonb_to_recordset($2::jsonb) AS x(gid int, name_ar text, name_lat text, variants jsonb, region text, lat float8, lng float8, population int, feature text, keys text)
          ON CONFLICT (geonames_id) DO UPDATE SET name_ar = EXCLUDED.name_ar, name_lat = EXCLUDED.name_lat, variants = EXCLUDED.variants, region = EXCLUDED.region,
            lat = EXCLUDED.lat, lng = EXCLUDED.lng, population = EXCLUDED.population, feature = EXCLUDED.feature, keys = EXCLUDED.keys, updated_at = now(), updated_by = $3
          WHERE NOT lib.place.edited`,
          [country, JSON.stringify(b.map(p => ({ gid: p.geonamesId, name_ar: p.nameAr, name_lat: p.nameLat, variants: p.variants, region: p.region, lat: p.lat, lng: p.lng,
            population: p.population, feature: p.feature, keys: keysOf([p.nameAr, p.nameLat, ...p.variants]) }))), req.user.email]);
      }
      const summary = { country, minPopulation: minPop, found: places.length, added, updated, kept, skipped };
      await log(db, "place", null, "geonames-import", summary, req.user.email);
      return summary;
    });
    res.json(result);
  } finally { importing = false; }
}));

// last imports, for the admin panel
libraryAdmin.get("/admin/library/geonames", wrap(async (_req, res) => {
  const r = await pool.query(`SELECT changes, by_email AS "by", at FROM lib.change_log WHERE action = 'geonames-import' ORDER BY id DESC LIMIT 20`);
  res.json({ imports: r.rows.map(x => ({ ...x.changes, by: x.by, at: x.at })) });
}));

libraryAdmin.post("/admin/library/:entity", wrapX(async (req, res) => {
  const entity = entityOf(req);
  const v = entity === "place" ? placeInput(req.body || {}) : tribeInput(req.body || {});
  const r = await tx(async db => {
    const d = await duplicate(db, entity, v);
    if (d && !req.body?.force) throw dupError(d);
    const keys = keysOf([v.nameAr, v.nameLat, ...v.variants]);
    const row = entity === "place"
      ? (await db.query(`INSERT INTO lib.place (country, name_ar, name_lat, variants, region, lat, lng, note, keys, created_by, updated_by)
                         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10) RETURNING ${PLACE_COLS}`,
                        [v.country, v.nameAr, v.nameLat, v.variants, v.region, v.lat, v.lng, v.note, keys, req.user.email])).rows[0]
      : (await db.query(`INSERT INTO lib.tribe (name_ar, name_lat, variants, note, keys, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING ${TRIBE_COLS}`,
                        [v.nameAr, v.nameLat, v.variants, v.note, keys, req.user.email])).rows[0];
    await log(db, entity, row.id, "add", v, req.user.email);
    return row;
  });
  res.status(201).json((entity === "place" ? placeOut : tribeOut)(r));
}));

libraryAdmin.patch("/admin/library/:entity/:id", wrapX(async (req, res) => {
  const entity = entityOf(req), id = idOf(req);
  const r = await tx(async db => {
    const old = (await db.query(`SELECT * FROM lib.${entity} WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!old) throw new Bad(404, "Introuvable ou supprimé");
    const v = entity === "place" ? placeInput(req.body || {}, old) : tribeInput(req.body || {}, old);
    const d = await duplicate(db, entity, v, id);
    if (d && !req.body?.force) throw dupError(d);
    const keys = keysOf([v.nameAr, v.nameLat, ...v.variants]);
    const before = {}, after = {};
    const map = { nameAr: "name_ar", nameLat: "name_lat", variants: "variants", note: "note", country: "country", region: "region", lat: "lat", lng: "lng" };
    for (const [k, col] of Object.entries(map)) if (k in v && JSON.stringify(old[col] ?? null) !== JSON.stringify(v[k] ?? null)) { before[k] = old[col]; after[k] = v[k]; }
    const row = entity === "place"
      ? (await db.query(`UPDATE lib.place SET country = $2, name_ar = $3, name_lat = $4, variants = $5, region = $6, lat = $7, lng = $8, note = $9, keys = $10,
                         edited = (source = 'geonames') OR edited, updated_at = now(), updated_by = $11 WHERE id = $1 RETURNING ${PLACE_COLS}`,
                        [id, v.country, v.nameAr, v.nameLat, v.variants, v.region, v.lat, v.lng, v.note, keys, req.user.email])).rows[0]
      : (await db.query(`UPDATE lib.tribe SET name_ar = $2, name_lat = $3, variants = $4, note = $5, keys = $6, updated_at = now(), updated_by = $7 WHERE id = $1 RETURNING ${TRIBE_COLS}`,
                        [id, v.nameAr, v.nameLat, v.variants, v.note, keys, req.user.email])).rows[0];
    if (Object.keys(after).length) await log(db, entity, id, "edit", { before, after }, req.user.email);
    return row;
  });
  res.json((entity === "place" ? placeOut : tribeOut)(r));
}));

// V0.8.39 the branches of a tribe, in the Y-SNP trees this user sees
async function branchesOf(tribeId, user) {
  const trees = (await treesFor(user)).map(t => t.id);
  const r = await pool.query(`SELECT n.id, n.name, t.slug, t.root_name FROM lib.tribe_branch b JOIN phylo.node n ON n.id = b.node_id JOIN phylo.tree t ON t.id = n.tree_id
                               WHERE b.tribe_id = $1 AND n.tree_id = ANY($2) ORDER BY t.root_name, length(n.name), n.name`, [tribeId, trees]);
  return r.rows.map(x => ({ id: x.id, name: x.name, tree: x.slug, treeRoot: x.root_name }));
}
libraryAdmin.post("/admin/library/tribes/:id/branches", wrapX(async (req, res) => {
  const id = idOf(req), nodeId = Number(req.body?.nodeId);
  if (!Number.isInteger(nodeId) || nodeId < 1) throw new Bad(400, "Choisissez une branche");
  await tx(async db => {
    if (!(await db.query(`SELECT 1 FROM lib.tribe WHERE id = $1`, [id])).rowCount) throw new Bad(404, "Introuvable ou supprimé");
    const n = (await db.query(`SELECT name FROM phylo.node WHERE id = $1`, [nodeId])).rows[0];
    if (!n) throw new Bad(404, "Branche introuvable");
    const r = await db.query(`INSERT INTO lib.tribe_branch (tribe_id, node_id, created_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [id, nodeId, req.user.email]);
    if (r.rowCount) await log(db, "tribe", id, "branch-add", { branch: n.name, nodeId }, req.user.email);
  });
  res.json({ branches: await branchesOf(id, req.user) });
}));
libraryAdmin.delete("/admin/library/tribes/:id/branches/:node", wrapX(async (req, res) => {
  const id = idOf(req), nodeId = Number(req.params.node) || 0;
  await tx(async db => {
    const r = await db.query(`DELETE FROM lib.tribe_branch WHERE tribe_id = $1 AND node_id = $2 RETURNING node_id`, [id, nodeId]);
    if (r.rowCount) {
      const n = (await db.query(`SELECT name FROM phylo.node WHERE id = $1`, [nodeId])).rows[0];
      await log(db, "tribe", id, "branch-remove", { branch: n?.name || null, nodeId }, req.user.email);
    }
  });
  res.json({ branches: await branchesOf(id, req.user) });
}));

// merge: « id » disappears into « into »; its names become variants of « into » (and its GeoNames number is never imported again)
libraryAdmin.post("/admin/library/:entity/:id/merge", wrapX(async (req, res) => {
  const entity = entityOf(req), id = idOf(req), into = Number(req.body?.into);
  if (!Number.isInteger(into) || into === id) throw new Bad(400, "Choisissez l’entrée à garder");
  const r = await tx(async db => {
    const rows = (await db.query(`SELECT * FROM lib.${entity} WHERE id = ANY($1) ORDER BY id FOR UPDATE`, [[id, into]])).rows;
    const gone = rows.find(x => x.id === id), keep = rows.find(x => x.id === into);
    if (!gone || !keep) throw new Bad(404, "Introuvable ou supprimé");
    if (entity === "place" && gone.country !== keep.country) throw new Bad(400, "Deux lieux de pays différents ne se fusionnent pas");
    // V0.8.39 the family trees and the branches of the entry that disappears go to the one kept
    await db.query(`UPDATE tree.family SET ${entity}_id = $2 WHERE ${entity}_id = $1`, [id, into]);
    if (entity === "place") await db.query(`UPDATE tree.person SET place_id = $2 WHERE place_id = $1`, [id, into]);   // V0.8.40
    if (entity === "tribe") await db.query(`INSERT INTO lib.tribe_branch (tribe_id, node_id, created_by, created_at)
                                            SELECT $2, node_id, created_by, created_at FROM lib.tribe_branch WHERE tribe_id = $1 ON CONFLICT DO NOTHING`, [id, into]);
    const fill = (a, b) => a ?? b;
    const nameAr = fill(keep.name_ar, gone.name_ar), nameLat = fill(keep.name_lat, gone.name_lat);
    const variants = cleanVariants([...keep.variants, gone.name_ar, gone.name_lat, ...gone.variants], [nameAr, nameLat]);
    const note = [keep.note, gone.note].filter(Boolean).join("\n\n").slice(0, 2000) || null;
    const keys = keysOf([nameAr, nameLat, ...variants]);
    let row;
    if (entity === "place") {
      const geo = keep.geonames_id ?? gone.geonames_id;
      if (gone.geonames_id && keep.geonames_id) await db.query(`INSERT INTO lib.geonames_skip (geonames_id, into_id) VALUES ($1, $2) ON CONFLICT (geonames_id) DO UPDATE SET into_id = $2`, [gone.geonames_id, into]);
      await db.query(`DELETE FROM lib.place WHERE id = $1`, [id]);
      row = (await db.query(`UPDATE lib.place SET name_ar = $2, name_lat = $3, variants = $4, note = $5, keys = $6, region = coalesce(region, $7),
                             lat = coalesce(lat, $8), lng = coalesce(lng, $9), population = coalesce(population, $10), geonames_id = $11,
                             source = CASE WHEN $11::int IS NULL THEN source ELSE 'geonames' END, edited = true, updated_at = now(), updated_by = $12
                             WHERE id = $1 RETURNING ${PLACE_COLS}`,
                            [into, nameAr, nameLat, variants, note, keys, gone.region, gone.lat, gone.lng, gone.population, geo, req.user.email])).rows[0];
    } else {
      await db.query(`DELETE FROM lib.tribe WHERE id = $1`, [id]);
      row = (await db.query(`UPDATE lib.tribe SET name_ar = $2, name_lat = $3, variants = $4, note = $5, keys = $6, updated_at = now(), updated_by = $7 WHERE id = $1 RETURNING ${TRIBE_COLS}`,
                            [into, nameAr, nameLat, variants, note, keys, req.user.email])).rows[0];
    }
    const snap = { id: gone.id, nameAr: gone.name_ar, nameLat: gone.name_lat, variants: gone.variants, note: gone.note, ...(entity === "place" ? { country: gone.country, geonamesId: gone.geonames_id } : {}) };
    // V0.8.3: the stories linked to the entry that disappears now point to the one kept
    await db.query(`DELETE FROM lib.story_link a USING lib.story_link b WHERE a.kind = $1 AND a.ref = $2 AND b.story_id = a.story_id AND b.kind = $1 AND b.ref = $3`, [entity, String(id), String(into)]);
    await db.query(`UPDATE lib.story_link SET ref = $3, label = $4 WHERE kind = $1 AND ref = $2`, [entity, String(id), String(into), nameLat || nameAr]);
    await log(db, entity, into, "merge", { merged: snap }, req.user.email);
    await log(db, entity, id, "merged-into", { into, merged: snap }, req.user.email);
    return row;
  });
  res.json((entity === "place" ? placeOut : tribeOut)(r));
}));

libraryAdmin.delete("/admin/library/:entity/:id", wrapX(async (req, res) => {
  const entity = entityOf(req), id = idOf(req);
  await tx(async db => {
    const old = (await db.query(`DELETE FROM lib.${entity} WHERE id = $1 RETURNING *`, [id])).rows[0];
    if (!old) throw new Bad(404, "Introuvable ou supprimé");
    if (old.geonames_id) await db.query(`INSERT INTO lib.geonames_skip (geonames_id) VALUES ($1) ON CONFLICT DO NOTHING`, [old.geonames_id]);
    await log(db, entity, id, "delete", { nameAr: old.name_ar, nameLat: old.name_lat, variants: old.variants, ...(entity === "place" ? { country: old.country, geonamesId: old.geonames_id } : {}) }, req.user.email);
  });
  res.json({ ok: true });
}));

