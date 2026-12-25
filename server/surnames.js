// SmartDNA V0.9.5 — Administration → Noms de famille: the cards of the family names of Msaken, entered and validated by
// the administrators, published as static files on the public site (dna): surnames/index.json (the names and their search
// keys), surnames/cards-NN.json (the cards, 16 files) and js/surnames-core.js (= shared/surnames.js, the search). The page
// surnames_<lang>.html of the site searches in the visitor's browser: nothing is asked to SmartDNA.
//
// A card: name in Arabic and in Latin letters, qsar (fixed list), writings, associated names, description, public figures,
// links (Wikipedia…), and the numbers computed from the population list (pop.person, city of Msaken): only rounded
// estimates are published, never a person. Only validated cards are published. Schema « site », additive only.
import express from "express";
import { readFileSync } from "node:fs";
import { pool } from "./db.js";
import { requireAdmin } from "./roles.js";
import { fold } from "./population.js";
import { targetInfo, readFiles, writeFiles, folderShas, blobSha, PublishError } from "./site/target.js";
import { VERSION } from "./version.js";
import { config } from "./config.js";
import { FORMAT, FORMAT_VERSION, nameKeys, keysOf, roundCount, slugOf, isArabic } from "../shared/surnames.js";
import { cardHtml, nameText, namePage, esc, fill, CARD_LABELS, LANGS as CARD_LANGS, SUFFIX } from "../shared/surnameCard.js";
import { majorName, normValue } from "../shared/predict.js";

export async function migrateSurnames() {
  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS site;
    -- the qsars (ksour) of Msaken: a fixed list kept by the administrators
    CREATE TABLE IF NOT EXISTS site.qsar (
      id          SERIAL PRIMARY KEY,
      name_ar     TEXT NOT NULL,
      name_lat    TEXT NOT NULL DEFAULT '',
      position    INT NOT NULL DEFAULT 0,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      created_by  TEXT
    );
    -- a family name. data: writings {ar, lat}, related [{id, kind}], about {fr, en, ar}, famous [{ar, lat, years, note, url}],
    -- links [{kind, label, url}], count {manual, freqManual}, note (administrators only),
    -- V0.9.6 genetics {publish (the administrator's box), exclude [phylo.sample ids set aside]}
    CREATE TABLE IF NOT EXISTS site.surname (
      id            SERIAL PRIMARY KEY,
      slug          TEXT NOT NULL UNIQUE,
      name_ar       TEXT NOT NULL,
      name_lat      TEXT NOT NULL DEFAULT '',
      qsar_id       INT REFERENCES site.qsar(id) ON DELETE RESTRICT,
      status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'validated', 'hidden')),
      pop_keys      TEXT[] NOT NULL DEFAULT '{}',
      data          JSONB NOT NULL DEFAULT '{}',
      published_at  TIMESTAMPTZ,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      created_by    TEXT,
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_by    TEXT
    );
    CREATE INDEX IF NOT EXISTS site_surname_keys ON site.surname USING gin (pop_keys);
    CREATE TABLE IF NOT EXISTS site.surname_setting (
      id          INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      data        JSONB NOT NULL DEFAULT '{}',
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_by  TEXT
    );
    CREATE TABLE IF NOT EXISTS site.surname_publish (
      id          SERIAL PRIMARY KEY,
      at          TIMESTAMPTZ NOT NULL DEFAULT now(),
      user_email  TEXT,
      target      TEXT,
      commit_sha  TEXT,
      files       JSONB,
      names       INT
    );
  `);
}

class Bad extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const run = fn => async (req, res) => {
  try { res.json(await fn(req, res)); }
  catch (e) {
    if (e instanceof Bad || e instanceof PublishError) return res.status(e.status).json({ error: e.message });
    console.error(`[surnames] ${String(e.stack || e).slice(0, 400)}`);
    res.status(500).json({ error: "Erreur du serveur" });
  }
};
const note = (action, changes, email) => pool.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES (NULL, $1, $2, $3)`, [action, changes, email || null]);

// ---------------------------------------------------------------------------------------------------------------
// Cleaning of what the administrator sends
// ---------------------------------------------------------------------------------------------------------------
const LANGS = ["fr", "en", "ar"];
export const RELATED_KINDS = ["clan", "branch", "variant", "other"];
export const LINK_KINDS = ["wikipedia", "article", "video", "site", "other"];
const txt = (v, n) => String(v ?? "").replace(/\u0000/g, "").replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").trim().slice(0, n);
const line = (v, n) => txt(v, n).replace(/\s+/g, " ");
const langs = (v, n) => Object.fromEntries(LANGS.map(l => [l, txt(v?.[l], n)]).filter(([, s]) => s));
function url(v) {
  const s = line(v, 500);
  if (!s) return "";
  let u;
  try { u = new URL(s); } catch { throw new Bad(400, `Adresse invalide : ${s.slice(0, 80)}`); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Bad(400, `Adresse refusée (http ou https seulement) : ${s.slice(0, 80)}`);
  return u.href;
}
const uniq = a => [...new Map(a.map(x => [x.toLowerCase(), x])).values()];
/** the Arabic writings give the keys of the population list (pop.person.family_key) */
const popKeysOf = ar => uniq(ar.map(w => fold(w)).filter(Boolean));

function clean(b, { partial = false } = {}) {
  const out = {};
  if (!partial || "nameAr" in b) {
    out.nameAr = line(b.nameAr, 120);
    if (!out.nameAr) throw new Bad(400, "Le nom en arabe est obligatoire");
    if (!isArabic(out.nameAr)) throw new Bad(400, "Le nom en arabe doit être écrit en lettres arabes");
  }
  if (!partial || "nameLat" in b) out.nameLat = line(b.nameLat, 120);
  if (!partial || "qsarId" in b) out.qsarId = b.qsarId ? Number(b.qsarId) || null : null;
  const d = b.data || {};
  const writings = {
    ar: uniq((Array.isArray(d.writings?.ar) ? d.writings.ar : []).map(x => line(x, 120)).filter(Boolean)).slice(0, 30),
    lat: uniq((Array.isArray(d.writings?.lat) ? d.writings.lat : []).map(x => line(x, 120)).filter(Boolean)).slice(0, 30),
  };
  if (writings.ar.some(w => !isArabic(w))) throw new Bad(400, "Écritures en arabe : lettres arabes seulement");
  if (writings.lat.some(w => isArabic(w))) throw new Bad(400, "Écritures en lettres latines : pas de lettres arabes");
  const related = (Array.isArray(d.related) ? d.related : []).map(r => ({ id: Number(r.id) || 0, kind: RELATED_KINDS.includes(r.kind) ? r.kind : "other" }))
    .filter(r => r.id > 0).slice(0, 40);
  const famous = (Array.isArray(d.famous) ? d.famous : []).map(f => ({ ar: line(f.ar, 120), lat: line(f.lat, 120), years: line(f.years, 40), note: langs(f.note, 400), url: url(f.url) }))
    .filter(f => f.ar || f.lat).slice(0, 20);
  const links = (Array.isArray(d.links) ? d.links : []).map(l => ({ kind: LINK_KINDS.includes(l.kind) ? l.kind : "other", label: line(l.label, 160), url: url(l.url) }))
    .filter(l => l.url).slice(0, 20);
  const num = (v, max) => (v === "" || v == null ? null : Math.max(0, Math.min(max, Number(v) || 0)));
  out.data = { writings, related, about: langs(d.about, 1500), famous, links,
    count: { manual: num(d.count?.manual, 1e7), freqManual: num(d.count?.freqManual, 1000) }, note: txt(d.note, 2000),
    genetics: { publish: d.genetics?.publish === true, exclude: [...new Set((Array.isArray(d.genetics?.exclude) ? d.genetics.exclude : []).map(Number).filter(x => x > 0))].slice(0, 500) } };
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// V0.9.6 genetic data of a name: the paternal lineages of the testers of the name who accepted the publication
// (phylo.sample « public » with a dated consent, GDPR art. 9: the rule of the members of the Y-SNP trees). A tester belongs to
// a card when his family name (member, or the linked person of the family tree) has one of the keys of the card's writings
// (exact keys: no near match). A lineage is published from GEN.line testers on, its modal haplotype from GEN.modal on;
// never a kit, a name or a value of one tester.
// ---------------------------------------------------------------------------------------------------------------
export const GEN = Object.freeze({ line: 3, modal: 5 });
const cardKeys = x => nameKeys([x.nameAr, x.nameLat, ...(x.data?.writings?.ar || []), ...(x.data?.writings?.lat || [])]);
/** the members whose family name has a key of the cards: Map card id → [{ id, kit, label, nodeId, eligible }] */
async function testersOf(cards) {
  const out = new Map(cards.map(x => [x.id, []]));
  if (!cards.length) return out;
  const byKey = new Map();
  for (const x of cards) for (const k of cardKeys(x)) { if (!byKey.has(k)) byKey.set(k, new Set()); byKey.get(k).add(x.id); }
  const rows = (await pool.query(`SELECT s.id, s.kit, s.label, s.node_id AS "nodeId", s.visibility = 'public' AND s.consent_at IS NOT NULL AS eligible,
      s.family_name AS f1, p.family_name_ar AS f2, p.family_name_lat AS f3
    FROM phylo.sample s LEFT JOIN tree.person p ON p.id = s.person_id
    WHERE coalesce(s.family_name, '') <> '' OR coalesce(p.family_name_ar, '') <> '' OR coalesce(p.family_name_lat, '') <> ''`)).rows;
  for (const r of rows) {
    const ids = new Set();
    for (const f of [r.f1, r.f2, r.f3]) if (f) for (const k of keysOf(f)) for (const id of byKey.get(k) || []) ids.add(id);
    for (const id of ids) out.get(id).push({ id: r.id, kit: r.kit, label: r.label, nodeId: r.nodeId, eligible: r.eligible });
  }
  return out;
}
/** the names of the branches from the top to each branch: in its tree, then above the tree's root through the same branch of
 *  the reference tree (phylo.node.anchor_id) — the members of the J2 tree and of the whole tree get comparable lines */
async function pathsOf(nodeIds) {
  const node = new Map();
  let want = [...new Set(nodeIds.filter(Boolean))];
  for (let i = 0; want.length && i < 400; i++) {
    const rows = (await pool.query(`SELECT id, name, parent_id AS parent, anchor_id AS anchor FROM phylo.node WHERE id = ANY($1::int[])`, [want])).rows;
    for (const r of rows) node.set(r.id, r);
    want = [...new Set(rows.flatMap(r => [r.parent, r.anchor]).filter(x => x != null && !node.has(x)))];
  }
  const paths = new Map();
  for (const id of new Set(nodeIds.filter(Boolean))) {
    const names = [], seen = new Set();
    let x = node.get(id);
    for (let i = 0; x && i < 1000 && !seen.has(x.id); i++) {
      seen.add(x.id);
      if (names[names.length - 1] !== x.name) names.push(x.name);
      if (x.parent != null) { x = node.get(x.parent); continue; }
      const a = x.anchor != null && x.anchor !== x.id ? node.get(x.anchor) : null;      // the root: on in the reference tree
      x = a && a.parent != null ? node.get(a.parent) : null;
    }
    paths.set(id, names.reverse());
  }
  return paths;
}
/** testers (eligible, not set aside) → { lines: [{ hg, n, modal }], others, placed }: each tester goes to the most precise branch
 *  of his line (at or below his major haplogroup, J2, R1b…) shared by at least GEN.line testers; a line is published when it
 *  gathers GEN.line testers, the others are only said to exist */
async function lineagesOf(testers, paths, markerOrder) {
  const placed = testers.map(t => {
    const p = paths.get(t.nodeId) || [];
    let i = -1;
    p.forEach((n, j) => { if (majorName(n)) i = j; });
    return { ...t, cand: i >= 0 ? p.slice(i) : p };
  }).filter(t => t.cand.length);
  const count = new Map();
  for (const t of placed) for (const n of t.cand) count.set(n, (count.get(n) || 0) + 1);
  const groups = new Map();
  for (const t of placed) {
    const at = [...t.cand].reverse().find(n => count.get(n) >= GEN.line);
    if (!at) continue;
    if (!groups.has(at)) groups.set(at, []);
    groups.get(at).push(t);
  }
  const lines = [];
  let inLines = 0;
  for (const [hg, ts] of groups) {
    if (ts.length < GEN.line) continue;
    inLines += ts.length;
    lines.push({ hg, n: ts.length, modal: ts.length >= GEN.modal ? await modalOf(ts.map(t => t.id), markerOrder) : null });
  }
  lines.sort((a, b) => b.n - a.n || (a.hg < b.hg ? -1 : 1));
  return { lines, others: placed.length > inLines, placed: placed.length };
}
/** the most frequent value of each marker among the testers, for the markers at least GEN.modal of them have; a tie gives no
 *  value (never the value of one tester) */
async function modalOf(ids, markerOrder) {
  const per = new Map();
  for (const r of (await pool.query(`SELECT marker, value FROM phylo.str_value WHERE sample_id = ANY($1::int[])`, [ids])).rows) {
    const v = normValue(r.value);
    if (v == null) continue;
    if (!per.has(r.marker)) per.set(r.marker, new Map());
    const m = per.get(r.marker);
    m.set(v, (m.get(v) || 0) + 1);
  }
  const out = [];
  for (const [marker, m] of per) {
    const n = [...m.values()].reduce((a, b) => a + b, 0);
    if (n < GEN.modal) continue;
    const top = [...m].sort((a, b) => b[1] - a[1]);
    if (top[1] && top[1][1] === top[0][1]) continue;
    out.push([marker, top[0][0]]);
  }
  const rank = new Map(markerOrder.map((m, i) => [m, i]));
  return out.sort((a, b) => (rank.get(a[0]) ?? 1e6) - (rank.get(b[0]) ?? 1e6) || (a[0] < b[0] ? -1 : 1));
}
const markerOrderNow = async () => (await pool.query(`SELECT name FROM phylo.str_marker ORDER BY ftdna_order NULLS LAST, name`)).rows.map(r => r.name);
/** the genetic data of cards: Map card id → { lines, others, placed, eligible, notEligible, testers (eligible ones, for the
 *  administrators) } */
async function geneticsOf(cards) {
  const all = await testersOf(cards);
  const elig = [...all.values()].flat().filter(t => t.eligible);
  const paths = await pathsOf(elig.map(t => t.nodeId));
  const order = await markerOrderNow();
  const out = new Map();
  for (const x of cards) {
    const ts = all.get(x.id), ex = new Set(x.data?.genetics?.exclude || []);
    const ok = ts.filter(t => t.eligible && !ex.has(t.id));
    out.set(x.id, { ...(await lineagesOf(ok, paths, order)), eligible: ok.length, excluded: ts.filter(t => t.eligible && ex.has(t.id)).length,
                    notEligible: ts.filter(t => !t.eligible).length,
                    testers: ts.filter(t => t.eligible).map(t => ({ id: t.id, kit: t.kit, label: t.label, branch: (paths.get(t.nodeId) || []).slice(-1)[0] || null, excluded: ex.has(t.id) })) });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Numbers from the population list (city of Msaken)
// ---------------------------------------------------------------------------------------------------------------
const CITY = `(coalesce(delegation, ''), imada) IN (SELECT delegation, imada FROM pop.scope_imada WHERE active)`;
const popReady = async () => (await pool.query(`SELECT to_regclass('pop.person') IS NOT NULL AS ok`)).rows[0].ok;
let totals = null;   // { gen, city, all }
async function totalsNow() {
  const gen = Number((await pool.query(`SELECT CASE WHEN is_called THEN last_value ELSE 0 END AS g FROM pop.name_gen`)).rows[0].g);
  if (totals?.gen === gen) return totals;
  const r = (await pool.query(`SELECT count(*) FILTER (WHERE ${CITY})::int AS city, count(*)::int AS "all" FROM pop.person`)).rows[0];
  totals = { gen, city: r.city, all: r.all };
  return totals;
}
/** persons of each key: { key: { city, all } } */
async function countsOf(keys) {
  const out = {};
  if (!keys.length || !(await popReady())) return out;
  const r = await pool.query(`SELECT family_key AS k, count(*) FILTER (WHERE ${CITY})::int AS city, count(*)::int AS "all"
    FROM pop.person WHERE family_key = ANY($1) GROUP BY 1`, [keys]);
  for (const x of r.rows) out[x.k] = { city: x.city, all: x.all };
  return out;
}
const sumOf = (keys, counts) => keys.reduce((s, k) => ({ city: s.city + (counts[k]?.city || 0), all: s.all + (counts[k]?.all || 0) }), { city: 0, all: 0 });

async function settings() {
  const d = (await pool.query(`SELECT data FROM site.surname_setting WHERE id = 1`)).rows[0]?.data || {};
  return { ref: d.ref ?? null, refYear: d.refYear ?? null, source: d.source || {} };
}
/** the numbers of a card as published: estimated current number (rounded) and frequency in Msaken (‰) */
function estimate(card, n, tot, set) {
  const c = card.data?.count || {};
  const est = c.manual != null ? c.manual : tot.city && set.ref ? n.city * set.ref / tot.city : n.city;
  const freq = c.freqManual != null ? c.freqManual : tot.city && n.city >= 20 ? n.city / tot.city * 1000 : null;
  return { est: est ? roundCount(est) : null, freq: freq != null ? Number(freq.toPrecision(2)) : null, manual: c.manual != null || c.freqManual != null };
}

// ---------------------------------------------------------------------------------------------------------------
// Routes (administrators)
// ---------------------------------------------------------------------------------------------------------------
export const surnames = express.Router();
surnames.use("/admin/surnames", requireAdmin);

const SEL = `SELECT s.id, s.slug, s.name_ar AS "nameAr", s.name_lat AS "nameLat", s.qsar_id AS "qsarId", s.status, s.pop_keys AS "popKeys",
  s.data, s.published_at AS "publishedAt", s.updated_at AS "updatedAt", s.updated_by AS "updatedBy", s.created_at AS "createdAt" FROM site.surname s`;

/** GET /api/admin/surnames — every card with its numbers, the qsars, the settings, the last publication */
surnames.get("/admin/surnames", run(async () => {
  const list = (await pool.query(`${SEL} ORDER BY s.name_lat, s.name_ar`)).rows;
  const counts = await countsOf([...new Set(list.flatMap(x => x.popKeys))]);
  const tot = (await popReady()) ? await totalsNow() : { city: 0, all: 0 };
  const set = await settings();
  for (const x of list) { x.n = sumOf(x.popKeys, counts); x.estimate = estimate(x, x.n, tot, set); }
  const qsars = (await pool.query(`SELECT q.id, q.name_ar AS "nameAr", q.name_lat AS "nameLat", q.position,
    (SELECT count(*)::int FROM site.surname s WHERE s.qsar_id = q.id) AS used FROM site.qsar q ORDER BY q.position, q.name_lat, q.name_ar`)).rows;
  const last = (await pool.query(`SELECT at, user_email AS "by", target, commit_sha AS "commit", names FROM site.surname_publish ORDER BY id DESC LIMIT 1`)).rows[0] || null;
  const changed = list.some(x => x.status !== "draft" && (!last || new Date(x.updatedAt) > new Date(last.at)));
  return { list, qsars, settings: set, totals: { city: tot.city, all: tot.all }, target: targetInfo(), lastPublish: last, unpublished: changed };
}));

/** GET /api/admin/surnames/candidates?q= — the most frequent family names of the city of Msaken, those already with a card marked */
surnames.get("/admin/surnames/candidates", run(async req => {
  if (!(await popReady())) return { candidates: [] };
  const q = fold(String(req.query.q || "").trim().slice(0, 60));
  const args = [];
  let cond = "";
  if (q) { args.push(`%${q.replace(/[\\%_]/g, m => "\\" + m)}%`); cond = ` AND (family_key LIKE $1 OR lower(coalesce(family_lat, '')) LIKE $1)`; }
  const r = await pool.query(`SELECT family_key AS key, mode() WITHIN GROUP (ORDER BY family) AS family,
      mode() WITHIN GROUP (ORDER BY family_lat) FILTER (WHERE coalesce(family_lat, '') <> '') AS lat,
      mode() WITHIN GROUP (ORDER BY clan) FILTER (WHERE coalesce(clan, '') <> '') AS clan, count(*)::int AS n
    FROM pop.person WHERE ${CITY} AND coalesce(family_key, '') <> ''${cond} GROUP BY family_key ORDER BY n DESC, 2 LIMIT 100`, args);
  const taken = new Map((await pool.query(`SELECT id, k FROM site.surname, unnest(pop_keys) k WHERE k = ANY($1)`, [r.rows.map(x => x.key)])).rows.map(x => [x.k, x.id]));
  return { candidates: r.rows.map(x => ({ ...x, card: taken.get(x.key) || null })) };
}));

async function uniqueSlug(base, id = 0) {
  const b = base || "nom";
  for (let i = 1; ; i++) {
    const s = i === 1 ? b : `${b}-${i}`;
    if (!(await pool.query(`SELECT 1 FROM site.surname WHERE slug = $1 AND id <> $2`, [s, id])).rowCount) return s;
  }
}

/** POST /api/admin/surnames/from-population { key } — a draft card filled from the population list */
surnames.post("/admin/surnames/from-population", run(async (req, res) => {
  const key = String(req.body?.key || "").slice(0, 120);
  if (!key) throw new Bad(400, "Nom manquant");
  if ((await pool.query(`SELECT 1 FROM site.surname WHERE $1 = ANY(pop_keys)`, [key])).rowCount) throw new Bad(409, "Ce nom a déjà une fiche");
  const ar = (await pool.query(`SELECT family AS w, count(*)::int n FROM pop.person WHERE family_key = $1 AND coalesce(family, '') <> '' GROUP BY 1 ORDER BY 2 DESC LIMIT 8`, [key])).rows;
  if (!ar.length) throw new Bad(404, "Nom introuvable dans la liste de population");
  const lat = (await pool.query(`SELECT family_lat AS w, count(*)::int n FROM pop.person WHERE family_key = $1 AND coalesce(family_lat, '') <> '' GROUP BY 1 ORDER BY 2 DESC LIMIT 8`, [key])).rows;
  const nameAr = line(ar[0].w, 120), nameLat = line(lat[0]?.w, 120);
  const data = clean({ nameAr, nameLat, data: { writings: { ar: ar.map(x => x.w), lat: lat.map(x => x.w) } } }).data;
  const keys = uniq([key, ...popKeysOf(data.writings.ar)]);
  const slug = await uniqueSlug(slugOf(nameLat) || `nom-${Date.now().toString(36)}`);
  const r = await pool.query(`INSERT INTO site.surname (slug, name_ar, name_lat, pop_keys, data, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING id`,
    [slug, nameAr, nameLat, keys, data, req.user?.email]);
  await note("surname-create", { id: r.rows[0].id, slug, from: "population" }, req.user?.email);
  res.status(201);
  return { id: r.rows[0].id };
}));

/** POST /api/admin/surnames — a new card typed by hand */
surnames.post("/admin/surnames", run(async (req, res) => {
  const c = clean(req.body || {});
  const keys = popKeysOf([c.nameAr, ...c.data.writings.ar]);
  const slug = await uniqueSlug(slugOf(req.body?.slug) || slugOf(c.nameLat) || `nom-${Date.now().toString(36)}`);
  const r = await pool.query(`INSERT INTO site.surname (slug, name_ar, name_lat, qsar_id, pop_keys, data, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $7) RETURNING id`,
    [slug, c.nameAr, c.nameLat, c.qsarId, keys, c.data, req.user?.email]);
  await note("surname-create", { id: r.rows[0].id, slug }, req.user?.email);
  res.status(201);
  return { id: r.rows[0].id };
}));

/** PUT /api/admin/surnames/settings { ref, refYear, source } — the reference population of Msaken and the source shown */
surnames.put("/admin/surnames/settings", run(async req => {
  const b = req.body || {};
  const ref = b.ref === "" || b.ref == null ? null : Math.max(0, Math.min(1e8, Math.round(Number(b.ref) || 0))) || null;
  const refYear = b.refYear === "" || b.refYear == null ? null : Math.max(1900, Math.min(2100, Math.round(Number(b.refYear) || 0))) || null;
  const data = { ref, refYear, source: langs(b.source, 300) };
  await pool.query(`INSERT INTO site.surname_setting (id, data, updated_by) VALUES (1, $1, $2) ON CONFLICT (id) DO UPDATE SET data = $1, updated_at = now(), updated_by = $2`, [data, req.user?.email]);
  await pool.query(`UPDATE site.surname SET updated_at = now() WHERE status = 'validated'`);   // every number changes
  await note("surname-settings", data, req.user?.email);
  return { ok: true, settings: data };
}));

/** GET /api/admin/surnames/:id — one card, its numbers per key and suggestions of associated names (same wider family) */
surnames.get("/admin/surnames/:id", run(async req => {
  const x = (await pool.query(`${SEL} WHERE s.id = $1`, [Number(req.params.id) || 0])).rows[0];
  if (!x) throw new Bad(404, "Fiche introuvable");
  const counts = await countsOf(x.popKeys);
  x.n = sumOf(x.popKeys, counts);
  x.keys = x.popKeys.map(k => ({ key: k, ...(counts[k] || { city: 0, all: 0 }) }));
  const tot = (await popReady()) ? await totalsNow() : { city: 0, all: 0 };
  x.estimate = estimate(x, x.n, tot, await settings());
  x.genetics = (await geneticsOf([x])).get(x.id);                         // V0.9.6 (administrators: kits of the eligible members)
  x.suggestions = [];
  if (x.popKeys.length && (await popReady())) {
    const clans = (await pool.query(`SELECT clan_key AS k, mode() WITHIN GROUP (ORDER BY clan) AS clan, count(*)::int n FROM pop.person
      WHERE family_key = ANY($1) AND coalesce(clan_key, '') <> '' GROUP BY 1 ORDER BY 3 DESC LIMIT 3`, [x.popKeys])).rows;
    if (clans.length) {
      const fams = (await pool.query(`SELECT DISTINCT family_key AS k FROM pop.person WHERE clan_key = ANY($1) LIMIT 2000`, [clans.map(c => c.k)])).rows.map(r => r.k);
      x.suggestions = (await pool.query(`SELECT id, slug, name_ar AS "nameAr", name_lat AS "nameLat" FROM site.surname WHERE id <> $1 AND pop_keys && $2 ORDER BY name_lat LIMIT 30`, [x.id, fams])).rows
        .map(s => ({ ...s, kind: "clan" }));
      x.clans = clans.map(c => ({ clan: c.clan, n: c.n }));
    }
  }
  return x;
}));

/** PUT /api/admin/surnames/:id — the card saved (its keys of the population list follow its Arabic writings) */
surnames.put("/admin/surnames/:id", run(async req => {
  const id = Number(req.params.id) || 0;
  const cur = (await pool.query(`SELECT slug, published_at FROM site.surname WHERE id = $1`, [id])).rows[0];
  if (!cur) throw new Bad(404, "Fiche introuvable");
  const c = clean(req.body || {});
  c.data.related = c.data.related.filter(r => r.id !== id);
  const keys = popKeysOf([c.nameAr, ...c.data.writings.ar]);
  // the address of a card stays the same once published (links shared)
  let slug = cur.slug;
  const want = slugOf(req.body?.slug);
  if (want && want !== cur.slug) {
    if (cur.published_at) throw new Bad(400, "L’adresse d’une fiche déjà publiée ne change plus");
    slug = await uniqueSlug(want, id);
  }
  await pool.query(`UPDATE site.surname SET slug = $2, name_ar = $3, name_lat = $4, qsar_id = $5, pop_keys = $6, data = $7, updated_at = now(), updated_by = $8 WHERE id = $1`,
    [id, slug, c.nameAr, c.nameLat, c.qsarId, keys, c.data, req.user?.email]);
  await note("surname-update", { id, slug }, req.user?.email);
  return { ok: true, slug };
}));

/** POST /api/admin/surnames/:id/status { status } — draft, validated (published at the next publication), hidden */
surnames.post("/admin/surnames/:id/status", run(async req => {
  const status = String(req.body?.status || "");
  if (!["draft", "validated", "hidden"].includes(status)) throw new Bad(400, "Statut inconnu");
  const r = await pool.query(`UPDATE site.surname SET status = $2, updated_at = now(), updated_by = $3 WHERE id = $1 RETURNING slug`, [Number(req.params.id) || 0, status, req.user?.email]);
  if (!r.rowCount) throw new Bad(404, "Fiche introuvable");
  await note("surname-status", { id: Number(req.params.id), status }, req.user?.email);
  return { ok: true };
}));

/** DELETE /api/admin/surnames/:id — only a card never published (a published one is hidden instead) */
surnames.delete("/admin/surnames/:id", run(async req => {
  const id = Number(req.params.id) || 0;
  const r = await pool.query(`DELETE FROM site.surname WHERE id = $1 AND published_at IS NULL RETURNING slug`, [id]);
  if (!r.rowCount) throw new Bad(400, "Seule une fiche jamais publiée peut être supprimée : masquez-la");
  await pool.query(`UPDATE site.surname SET data = jsonb_set(data, '{related}', coalesce((SELECT jsonb_agg(e) FROM jsonb_array_elements(data->'related') e WHERE (e->>'id')::int <> $1), '[]'::jsonb))
    WHERE data->'related' @> $2::jsonb`, [id, JSON.stringify([{ id }])]);
  await note("surname-delete", { id, slug: r.rows[0].slug }, req.user?.email);
  return { ok: true };
}));

/** qsars: POST (new), PUT /:id, DELETE /:id (only when no card uses it), POST /order { ids } */
const cleanQsar = b => {
  const nameAr = line(b?.nameAr, 120), nameLat = line(b?.nameLat, 120);
  if (!nameAr) throw new Bad(400, "Le nom du qsar en arabe est obligatoire");
  return { nameAr, nameLat };
};
surnames.post("/admin/surnames/qsars", run(async (req, res) => {
  const q = cleanQsar(req.body);
  const r = await pool.query(`INSERT INTO site.qsar (name_ar, name_lat, position, created_by) VALUES ($1, $2, (SELECT coalesce(max(position), 0) + 1 FROM site.qsar), $3) RETURNING id`, [q.nameAr, q.nameLat, req.user?.email]);
  await note("qsar-create", { id: r.rows[0].id, ...q }, req.user?.email);
  res.status(201);
  return { id: r.rows[0].id };
}));
surnames.post("/admin/surnames/qsars/order", run(async req => {
  const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map(Number).filter(Boolean);
  for (let i = 0; i < ids.length; i++) await pool.query(`UPDATE site.qsar SET position = $2 WHERE id = $1`, [ids[i], i + 1]);
  return { ok: true };
}));
surnames.put("/admin/surnames/qsars/:id", run(async req => {
  const q = cleanQsar(req.body);
  const r = await pool.query(`UPDATE site.qsar SET name_ar = $2, name_lat = $3 WHERE id = $1`, [Number(req.params.id) || 0, q.nameAr, q.nameLat]);
  if (!r.rowCount) throw new Bad(404, "Qsar introuvable");
  // the cards of this qsar are published again with its new name
  await pool.query(`UPDATE site.surname SET updated_at = now() WHERE qsar_id = $1 AND status = 'validated'`, [Number(req.params.id) || 0]);
  await note("qsar-update", { id: Number(req.params.id), ...q }, req.user?.email);
  return { ok: true };
}));
surnames.delete("/admin/surnames/qsars/:id", run(async req => {
  const id = Number(req.params.id) || 0;
  if ((await pool.query(`SELECT 1 FROM site.surname WHERE qsar_id = $1`, [id])).rowCount) throw new Bad(400, "Ce qsar est utilisé par des fiches : retirez-le d’abord de ces fiches");
  await pool.query(`DELETE FROM site.qsar WHERE id = $1`, [id]);
  await note("qsar-delete", { id }, req.user?.email);
  return { ok: true };
}));

// ---------------------------------------------------------------------------------------------------------------
// Publication on the public site
// ---------------------------------------------------------------------------------------------------------------
export const SHARDS = 16;
const shardFile = i => `surnames/cards-${String(i).padStart(2, "0")}.json`;
export async function siteFiles({ templates = null } = {}) {
  const all = (await pool.query(`${SEL} ORDER BY s.name_lat, s.name_ar`)).rows;
  const cards = all.filter(x => x.status === "validated");
  if (!cards.length) throw new Bad(400, "Aucune fiche validée : validez d’abord au moins une fiche");
  const byId = new Map(cards.map(x => [x.id, x]));
  const qsars = new Map((await pool.query(`SELECT id, name_ar AS ar, name_lat AS lat, position FROM site.qsar ORDER BY position, name_lat`)).rows.map(q => [q.id, q]));
  const counts = await countsOf([...new Set(cards.flatMap(x => x.popKeys))]);
  const tot = (await popReady()) ? await totalsNow() : { city: 0, all: 0 };
  const set = await settings();
  // associated names: both ways, validated cards only
  const rel = new Map(cards.map(x => [x.id, new Map()]));
  for (const x of cards) for (const r of x.data.related || []) {
    if (!byId.has(r.id)) continue;
    rel.get(x.id).set(r.id, r.kind);
    if (!rel.get(r.id).has(x.id)) rel.get(r.id).set(x.id, r.kind);
  }
  const shards = Array.from({ length: SHARDS }, () => ({}));
  const names = [];
  // V0.9.6 genetic data: only for the cards whose box « publishable » is ticked, only lineages of at least GEN.line testers
  const genOf = await geneticsOf(cards.filter(x => x.data?.genetics?.publish));
  for (const x of cards) {
    const d = x.data || {};
    const est = estimate(x, sumOf(x.popKeys, counts), tot, set);
    const q = x.qsarId ? qsars.get(x.qsarId) : null;
    const c = x.id % SHARDS;
    names.push({ s: x.slug, ar: x.nameAr, lat: x.nameLat, q: q ? q.id : null, c,
      k: nameKeys([x.nameAr, x.nameLat, ...(d.writings?.ar || []), ...(d.writings?.lat || [])]), f: est.est?.n || 0 });
    shards[c][x.slug] = {
      s: x.slug, ar: x.nameAr, lat: x.nameLat, qsar: q ? { ar: q.ar, lat: q.lat } : null,
      w: { ar: (d.writings?.ar || []).filter(w => w !== x.nameAr), lat: (d.writings?.lat || []).filter(w => w !== x.nameLat) },
      rel: [...rel.get(x.id)].map(([id, kind]) => ({ s: byId.get(id).slug, ar: byId.get(id).nameAr, lat: byId.get(id).nameLat, kind })),
      about: d.about || {}, famous: d.famous || [], links: d.links || [],
      n: { est: est.est, freq: est.freq }, upd: new Date(x.updatedAt).toISOString().slice(0, 10),
    };
    const g = genOf.get(x.id);
    if (g?.lines.length) shards[c][x.slug].gen = { lines: g.lines, others: g.others };
  }
  const index = {
    format: FORMAT, formatVersion: FORMAT_VERSION, updated: new Date().toISOString(), app: `SmartDNA ${VERSION}`, shards: SHARDS,
    source: { ref: set.ref, refYear: set.refYear, text: set.source },
    qsars: [...qsars.values()].filter(q => cards.some(x => x.qsarId === q.id)).map(q => ({ id: q.id, ar: q.ar, lat: q.lat })),
    names,
  };
  const files = { "surnames/index.json": JSON.stringify(index) };
  shards.forEach((s, i) => { files[shardFile(i)] = JSON.stringify(s); });
  files["js/surnames-core.js"] = readFileSync(new URL("../shared/surnames.js", import.meta.url), "utf8");
  files["js/surnames-card.js"] = readFileSync(new URL("../shared/surnameCard.js", import.meta.url), "utf8");     // V0.9.6
  const pages = templates ? namePages(shards.flatMap(x => Object.values(x)), index, templates) : null;
  return { files, pages, index, ids: cards.map(x => x.id) };
}

// ---------------------------------------------------------------------------------------------------------------
// V0.9.6 one page per name and language: noms/<name>_<suffix>.html, made from the page surnames_<suffix>.html of the site (same
// header, menu, footer, scripts), with its own title, description, share tags and addresses, and the card written in the page
// (read by search engines without running a script). <base href="../">: the addresses of the site stay those of its root.
// noms/sitemap.xml lists them (declared in robots.txt).
// ---------------------------------------------------------------------------------------------------------------
const attr = s => esc(s).replace(/\n/g, " ");
function namePage1(tpl, c, lang, index, site) {
  const T = CARD_LABELS[lang], suf = SUFFIX[lang];
  const name = nameText(c, lang);
  const title = `${fill(T.title, { name })} | Kamel El Gazzah`;
  const desc = fill(T.desc, { name, gen: c.gen?.lines?.length ? fill(T.descGen, { hg: c.gen.lines.map(l => l.hg).join(", ") }) : "" });
  const hi = tpl.indexOf("</head>"), mi = tpl.search(/<main[\s>]/), me = tpl.indexOf("</main>");
  if (hi < 0 || mi < 0 || me < 0) return null;
  let head = tpl.slice(0, hi);
  head = head.replace(/<head>/, `<head>\n    <base href="../">`)
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/(<meta (?:name|property)="(?:og:title|twitter:title)" content=")[^"]*"/g, `$1${attr(title)}"`)
    .replace(/(<meta (?:name|property)="(?:description|og:description|twitter:description)" content=")[^"]*"/g, `$1${attr(desc)}"`)
    .replace(/(https?:\/\/[^"]*\/)surnames_(en|fr|ar|cn|tur)\.html/g, (_m, base, sx) => `${base}noms/${c.s}_${sx}.html`);
  const mainOpen = tpl.slice(mi, tpl.indexOf(">", mi) + 1).replace(/class="([^"]*)"/, 'class="$1 sn-name-page"');
  const back = `surnames_${suf}.html`;
  const body = `${mainOpen}
        <!-- made by SmartDNA (Administration → Noms de famille → Publier): do not edit, published again with the cards -->
        <link rel="stylesheet" href="surnames.css?v=2">
        <nav class="sn-crumbs" aria-label="breadcrumb"><a href="${back}">${esc(T.all)}</a></nav>
        <div class="sn-card" id="sn-card" data-slug="${esc(c.s)}">
${cardHtml(c, { lang, source: index.source, heading: "h1", href: s => namePage(s, lang) })}
        </div>
        <p class="sn-again"><a class="btn btn-outline" href="${back}">🔎 ${esc(T.search)}</a></p>
    `;
  return head + tpl.slice(hi, mi) + body + tpl.slice(me);
}
function namePages(cards, index, templates) {
  const site = String(config.site.siteUrl || "").replace(/\/?$/, "/");
  const out = {};
  const urls = [];
  for (const lang of CARD_LANGS) {
    const tpl = templates[`surnames_${SUFFIX[lang]}.html`];
    if (!tpl) continue;
    for (const c of cards) {
      const html = namePage1(tpl, c, lang, index, site);
      if (!html) continue;
      out[namePage(c.s, lang)] = html;
      urls.push(`  <url>\n    <loc>${esc(site + namePage(c.s, lang))}</loc>\n    <lastmod>${esc(c.upd)}</lastmod>\n  </url>`);
    }
  }
  if (urls.length) out["noms/sitemap.xml"] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
  return out;
}
export const TEMPLATES = Object.values(SUFFIX).map(s => `surnames_${s}.html`);
const sameIndex = (a, b) => { try { const x = JSON.parse(a), y = JSON.parse(b); delete x.updated; delete y.updated; delete x.app; delete y.app; return JSON.stringify(x) === JSON.stringify(y); } catch { return false; } };

/** POST /api/admin/surnames/publish { commit } — commit = false: the files that would change; true: one commit on the dna site */
surnames.post("/admin/surnames/publish", run(async req => {
  const target = targetInfo();
  const paths0 = ["surnames/index.json", ...Array.from({ length: SHARDS }, (_, i) => shardFile(i)), "js/surnames-core.js", "js/surnames-card.js", ...TEMPLATES];
  const cur = await readFiles(paths0);
  const templates = Object.fromEntries(TEMPLATES.map(p => [p, cur.files[p]]));
  const { files, pages, index, ids } = await siteFiles({ templates });
  const paths = Object.keys(files);
  const list = paths.map(p => ({ path: p, size: Buffer.byteLength(files[p]), changed: cur.files[p] !== files[p] && !(p === "surnames/index.json" && sameIndex(cur.files[p], files[p])) }));
  const changed = Object.fromEntries(list.filter(f => f.changed).map(f => [f.path, files[f.path]]));
  // V0.9.6 the pages of the names: compared by their hash (one request), those of names no longer published removed
  const sh = await folderShas("noms/");
  const pageList = Object.entries(pages || {}).map(([p, html]) => ({ path: p, size: Buffer.byteLength(html), changed: sh.shas[p] !== blobSha(html) }));
  const gone = Object.keys(sh.shas).filter(p => !(pages || {})[p] && /\.(html|xml)$/.test(p));
  for (const f of pageList) if (f.changed) changed[f.path] = pages[f.path];
  for (const p of gone) changed[p] = null;
  const summary = { pages: pageList.length, pagesChanged: pageList.filter(f => f.changed).length, removed: gone, templates: TEMPLATES.filter(p => !templates[p]).length ? "missing" : "ok" };
  if (!req.body?.commit) return { target, files: list, names: index.names.length, ...summary };
  if (!Object.keys(changed).length) return { ok: true, unchanged: true, target, files: list, names: index.names.length, ...summary };
  if (changed["surnames/index.json"] == null && Object.keys(changed).length) changed["surnames/index.json"] = files["surnames/index.json"];
  const done = Object.keys(changed);                // V0.9.6 hundreds of pages: the journal keeps the first 40 and the count
  const sha = await writeFiles(cur.head, changed, `Family names of Msaken (SmartDNA): ${index.names.length} names`);
  await pool.query(`INSERT INTO site.surname_publish (user_email, target, commit_sha, files, names) VALUES ($1, $2, $3, $4, $5)`,
    [req.user?.email, target.mode, sha, JSON.stringify(done.slice(0, 40)), index.names.length]);
  await pool.query(`UPDATE site.surname SET published_at = coalesce(published_at, now()) WHERE id = ANY($1)`, [ids]);
  await note("surname-publish", { names: index.names.length, files: done.slice(0, 40), count: done.length, commit: sha, where: target.mode }, req.user?.email);
  return { ok: true, commit: sha, target, files: list, names: index.names.length, ...summary };
}));
