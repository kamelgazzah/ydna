import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { Worker } from "node:worker_threads";
import { Router } from "express";
import { pool } from "../db.js";
import { requireAdmin } from "../roles.js";
import { Bad, log, tx } from "./common.js";
import { reference } from "./str.js";
import { ensurePositions, resolverOf, resolveWritings, referenceSource } from "./position.js";
import { buildModel, evaluate, DEFAULTS, ROUTER, WHOLE, routerTree, prerequisites, controls, coverageOf, compareCoverage, PREREQ, CONTROLS } from "../../shared/predict.js";
import { targetInfo, readFiles, writeFiles, PublishError } from "../site/target.js";
import { VERSION } from "../version.js";

// ---------------------------------------------------------------------------------------------------------------
// V0.8.116 — prediction of the haplogroup from Y-STR (docs/PREDICTION_HAPLOGROUPES.md). The administrator builds a version
// of the model for a zone (the tree of a Y-SNP tree such as YFull J2) from the kits of the STR table, reads its evaluation,
// and publishes it when it is not worse than the version in service. The model is a JSON file of aggregates only
// (frequencies per branch of at least 5 kits); the computation is in shared/predict.js (no dependency, reusable).
// ---------------------------------------------------------------------------------------------------------------

export async function migratePredict() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS phylo.predict_model (
      id           SERIAL PRIMARY KEY,
      tree_id      INT REFERENCES phylo.tree(id) ON DELETE SET NULL,   -- the tree of the zone
      zone         TEXT NOT NULL,                                       -- name of the zone (root of that tree: « J2 »)
      version      INT  NOT NULL,
      status       TEXT NOT NULL DEFAULT 'draft',                       -- draft | published | archived | deleted (number kept)
      note         TEXT,
      stats        JSONB,
      evaluation   JSONB,
      params       JSONB,
      model        TEXT NOT NULL,                                       -- the JSON file, as downloaded
      size         INT,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
      created_by   TEXT,
      published_at TIMESTAMPTZ,
      published_by TEXT,
      UNIQUE (zone, version));
    ALTER TABLE phylo.predict_model ADD COLUMN IF NOT EXISTS coverage JSONB;    -- V0.8.136 coverage document of the version
  `);
}

/** The kits of the STR table with what is known of their place in the zone tree: label (branch, « at least » unless a SNP
 *  test placed it there), or outside the zone (another haplogroup written), else unused. Aggregates leave this module only. */
export async function trainingSet(db, zoneTree, { minValues = 12 } = {}) {   // V0.8.123: minValues 1 for an evaluation
  await ensurePositions(db);
  const nodes = (await db.query(`SELECT id, name, parent_id AS parent FROM phylo.node WHERE tree_id = $1`, [zoneTree.id])).rows;
  const byId = new Map(nodes.map(n => [n.id, n]));
  const root = nodes.find(n => n.name.toLowerCase() === String(zoneTree.root_name).toLowerCase()) || nodes.find(n => !byId.has(n.parent));
  if (!root) throw new Bad(400, `Moins de ${DEFAULTS.minKits} kits dans la zone : pas de modèle possible`);
  const up = id => { const out = []; for (let x = id, i = 0; x != null && byId.has(x) && i < 1000; x = byId.get(x).parent, i++) out.push(x); return out; };
  // V0.8.136 the whole YFull tree: every haplogroup is inside; its writings are resolved by targeted queries (450 000 SNPs)
  const full = Boolean(zoneTree.full_source || zoneTree.ftdna_source);   // V0.8.139 or the whole FTDNA tree
  const resolver = full ? null : await resolverOf(db, zoneTree.id);
  const m = /^([A-Z])(\d?)/.exec(String(zoneTree.root_name).toUpperCase());
  const outside = h => {                                   // « E-M81 », « R1b », « J1-… » for the zone J2: another haplogroup
    if (full) return false;
    const x = /^([A-Z])(\d?)/.exec(String(h || "").trim().toUpperCase());
    if (!x || !m) return false;
    return x[1] !== m[1] || (m[2] && x[2] && x[2] !== m[2]);
  };
  const rows = (await db.query(`
    WITH v AS (SELECT sample_id, json_object_agg(marker, value) AS values, count(*) AS n FROM phylo.str_value GROUP BY sample_id),
         pj AS (SELECT DISTINCT ON (sb.sample_id) sb.sample_id, b.project FROM phylo.sample_batch sb JOIN phylo.str_batch b ON b.id = sb.batch_id
                 WHERE coalesce(b.project, '') <> '' ORDER BY sb.sample_id, b.id)
    SELECT s.id, s.tree_id AS tree, s.node_id AS node, s.evidence, s.haplo_declared AS declared, s.family_name AS family, s.label,
           nd.name AS "nodeName", nd.anchor_id AS anchor, an.name AS "anchorName", an.tree_id AS "anchorTree",
           hn.id AS "hrNode", hn.tree_id AS "hrTree", ha.id AS "hrAnchor", ha.tree_id AS "hrAnchorTree",
           coalesce(pj.project, b0.project) AS project, v.values,
           EXISTS (SELECT 1 FROM phylo.sample_batch sb JOIN phylo.str_batch b ON b.id = sb.batch_id WHERE sb.sample_id = s.id AND b.article_id IS NOT NULL) AS paper
      FROM v JOIN phylo.sample s ON s.id = v.sample_id
      LEFT JOIN phylo.node nd ON nd.id = s.node_id LEFT JOIN phylo.node an ON an.id = nd.anchor_id
      LEFT JOIN phylo.haplo_resolve hr ON hr.tree_id = s.tree_id AND hr.declared = s.haplo_declared AND hr.kind = 'node'
      LEFT JOIN phylo.node hn ON hn.id = hr.node_id LEFT JOIN phylo.node ha ON ha.id = coalesce(hr.anchor_id, hn.anchor_id)
      LEFT JOIN pj ON pj.sample_id = s.id LEFT JOIN phylo.str_batch b0 ON b0.id = s.batch_id
     WHERE v.n >= ${Math.max(1, Math.floor(Number(minValues)) || 12)}`)).rows;
  const memo = new Map();
  if (full) {                                              // the writings not resolved by the positions, all at once
    const need = rows.filter(r => !(r.hrNode && r.hrTree === zoneTree.id) && !(r.hrAnchor && r.hrAnchorTree === zoneTree.id)).map(r => (r.declared || "").trim()).filter(Boolean);
    for (const [h, id] of await resolveWritings(db, zoneTree.id, need)) memo.set(h, id);
  }
  const kits = [];
  let conflicts = 0;
  for (const r of rows) {
    // placed: a branch of the zone tree, or of a tree whose reference is the zone tree (through its anchor)
    let P = null, exactP = false;
    if (r.node && r.tree === zoneTree.id) { P = r.node; exactP = r.evidence === "snp"; }
    else if (r.node && r.anchorTree === zoneTree.id && r.anchor) { P = r.anchor; exactP = r.evidence === "snp" && String(r.anchorName).toLowerCase() === String(r.nodeName).toLowerCase(); }
    // written haplogroup: resolved by the positions (V0.8.113–115) in the zone tree, else by the zone tree's own names and SNPs
    let D = null;
    const h = (r.declared || "").trim();
    if (r.hrNode && r.hrTree === zoneTree.id) D = r.hrNode;
    else if (r.hrAnchor && r.hrAnchorTree === zoneTree.id) D = r.hrAnchor;
    else if (h) { if (!memo.has(h)) memo.set(h, resolver ? resolver.node(h)?.node_id ?? null : null); D = memo.get(h); }
    let label = null, exact = false;
    if (P && D) {
      if (up(D).includes(P)) { label = D; exact = exactP && D === P; }       // the writing is the placed branch or below it
      else if (up(P).includes(D)) { label = P; exact = exactP; }
      else { conflicts++; continue; }                                          // ⚠ incohérent: not used
    } else if (P) { label = P; exact = exactP; }
    else if (D) label = D;
    const values = r.values || {};
    const group = (r.family || String(r.label || "").trim().split(/\s+/).pop() || r.project || `k${r.id}`).toLowerCase();
    if (label != null && byId.has(label)) kits.push({ id: r.id, values, label, exact, nonZone: false, group, paper: r.paper });
    else if (!P && !D && outside(h)) kits.push({ id: r.id, values, label: null, exact: false, nonZone: true, group, paper: r.paper });
  }
  // the root of the whole tree (« ROOT » in the YFull file) is shown as « Y »
  return { tree: { root: root.id, nodes: nodes.map(n => ({ id: n.id, name: full && n.id === root.id ? WHOLE : n.name, parent: n.parent })) }, kits,
           counts: { rows: rows.length, articles: kits.filter(k => k.paper).length, zone: kits.filter(k => !k.nonZone).length, nonZone: kits.filter(k => k.nonZone).length, conflicts } };
}

// ---------------------------------------------------------------------------------------------------------------
// V0.8.119 — « aiguillage » (router) between the zones that have a model in service: the kits of each zone (labelled by
// the zone's own training set), and « other » for the kits outside every zone. A kit found in two zones (nested trees)
// is left out. Built and versioned like a zone, under the zone name « * ».
// ---------------------------------------------------------------------------------------------------------------
export const ROUTER_KEY = "__router";
export const fileOf = (zone, version) => (zone === ROUTER ? `predict-router-v${version}.json` : `predict-${String(zone).replace(/[^A-Za-z0-9-]/g, "")}-v${version}.json`);
export async function routerSet(db) {
  const zones = (await db.query(`SELECT m.zone, m.tree_id, t.slug, t.root_name FROM phylo.predict_model m JOIN phylo.tree t ON t.id = m.tree_id
                                  WHERE m.status = 'published' AND m.zone <> ALL($1::text[]) ORDER BY m.zone`, [[ROUTER, WHOLE]])).rows;
  if (!zones.length) throw new Bad(400, "Mettez d’abord en service le modèle d’au moins une zone : l’aiguillage choisit entre les zones en service");
  const tree = routerTree(zones.map(z => z.zone));
  const byKit = new Map(), outside = new Map();
  let rows = 0, conflicts = 0, articles = 0;
  for (const [i, z] of zones.entries()) {
    const s = await trainingSet(db, { id: z.tree_id, slug: z.slug, root_name: z.root_name });
    rows = Math.max(rows, s.counts.rows); conflicts += s.counts.conflicts;
    for (const k of s.kits) {
      if (k.nonZone) { outside.set(k.id, { ...k, n: (outside.get(k.id)?.n || 0) + 1 }); continue; }
      if (byKit.has(k.id)) byKit.get(k.id).zones.add(i + 1); else byKit.set(k.id, { k, zones: new Set([i + 1]) });
    }
  }
  const kits = [];
  let ambiguous = 0;
  for (const { k, zones: zs } of byKit.values()) {
    if (zs.size > 1) { ambiguous++; continue; }
    kits.push({ id: k.id, values: k.values, label: [...zs][0], exact: false, nonZone: false, group: k.group, paper: k.paper });
  }
  const otherId = zones.length + 1;
  for (const k of outside.values()) if (k.n === zones.length && !byKit.has(k.id)) kits.push({ id: k.id, values: k.values, label: otherId, exact: false, nonZone: false, group: k.group, paper: k.paper });
  articles = kits.filter(k => k.paper).length;
  return { tree, kits, counts: { rows, articles, zone: kits.length, nonZone: 0, conflicts, ambiguous, zones: zones.map(z => z.zone) } };
}

/** V0.8.136 the coverage document of a version built before V0.8.136: what its model file alone tells */
export function oldCoverage(text) {
  try { const m = JSON.parse(text); return m?.nodes ? coverageOf(m) : null; } catch { return null; }
}
export const coverageFile = (zone, version) => fileOf(zone, version).replace(/^predict-/, "coverage-");

const pick = r => ({ id: r.id, zone: r.zone, tree: r.tree, version: r.version, status: r.status, note: r.note, stats: r.stats, evaluation: r.evaluation, params: r.params,
                     size: r.size, createdAt: r.created_at, createdBy: r.created_by, publishedAt: r.published_at, publishedBy: r.published_by,
                     wholeTree: r.whole_tree || null });   // V0.9.3 « FTDNA » | « YFull » for a version of « Y entier »
const SEL = `SELECT m.id, m.zone, t.slug AS tree, m.version, m.status, m.note, m.stats, m.evaluation, m.params, m.size, m.created_at, m.created_by, m.published_at, m.published_by,
                    CASE WHEN t.ftdna_source THEN 'FTDNA' WHEN t.full_source THEN 'YFull' END AS whole_tree
               FROM phylo.predict_model m LEFT JOIN phylo.tree t ON t.id = m.tree_id`;
/** worse than the version in service: lineage right (zone) or zone / not zone right drop by more than half a point */
export function worseThan(a, b) {
  const out = [];
  const cmp = (k, x, y) => { if (x != null && y != null && x < y - 0.5) out.push({ what: k, now: x, before: y }); };
  cmp("zone.consistent", a?.zone?.consistent, b?.zone?.consistent);
  cmp("root.right", a?.root?.right, b?.root?.right);
  return out;
}

export const predictAdmin = Router();
predictAdmin.use("/phylo/predict", requireAdmin);

/** V0.8.130 GET /api/phylo/predict/method?lang=fr|en — the method document of the predictor (base of a future paper),
 *  read from docs/ (administrators only; never published) */
const METHOD_FILES = { fr: "METHODOLOGIE_PREDICTION_STR.md", en: "METHODOLOGY_STR_PREDICTION.md" };
predictAdmin.get("/phylo/predict/method", (req, res) => {
  const lang = METHOD_FILES[req.query.lang] ? String(req.query.lang) : "fr";
  try {
    const markdown = readFileSync(new URL(`../../docs/${METHOD_FILES[lang]}`, import.meta.url), "utf8");
    res.json({ lang, file: METHOD_FILES[lang], markdown });
  } catch { res.status(404).json({ error: "Document introuvable" }); }
});

/** GET /api/phylo/predict — the versions (without the model), the trees that can be a zone (biggest first) */
predictAdmin.get("/phylo/predict", tx(async db => {
  const versions = (await db.query(`${SEL} WHERE m.status <> 'deleted' ORDER BY m.zone, m.version DESC`)).rows.map(pick);
  // V0.8.139 the whole trees (YFull, FTDNA): the one of the « Arbre de référence » setting first
  const pref = await referenceSource(db);
  const trees = (await db.query(`SELECT t.slug, CASE WHEN t.full_source OR t.ftdna_source THEN $1 ELSE t.root_name END AS name, (SELECT count(*) FROM phylo.node n WHERE n.tree_id = t.id)::int AS size,
                                         (t.full_source OR t.ftdna_source) AS full, CASE WHEN t.ftdna_source THEN 'ftdna' WHEN t.full_source THEN 'yfull' END AS whole
                                    FROM phylo.tree t ORDER BY (CASE WHEN t.ftdna_source THEN 'ftdna' WHEN t.full_source THEN 'yfull' END) = $2 DESC NULLS LAST, 3 DESC, 1`, [WHOLE, pref])).rows;
  const site = (await db.query(`SELECT at, user_email AS by, changes FROM phylo.change_log WHERE action = 'predict-site' ORDER BY id DESC LIMIT 1`)).rows[0] || null;
  return { versions, trees, defaults: DEFAULTS, prereq: PREREQ, controls: CONTROLS, site, target: targetInfo() };
}));

/** V0.8.118 — a build runs as a « job »: reading the kits (0–5 %), evaluation and final model in a worker thread (5–95 %),
 *  saving the draft (95–100 %). One build at a time; the last one stays readable (progress, error, result) until the next
 *  one or a restart of the server (then it is lost and nothing was saved). */
/** V0.8.120 — the training set of a zone (or of the aiguillage) and its prerequisites */
async function readSet(db, body) {
  let t, set;
  if (String(body?.tree || "") === ROUTER_KEY) { t = { id: null, slug: ROUTER_KEY, root_name: ROUTER }; set = await routerSet(db); }
  else {
    t = (await db.query(`SELECT id, slug, root_name, full_source, ftdna_source, title, source_version FROM phylo.tree WHERE slug = $1`, [String(body?.tree || "")])).rows[0];
    if (!t) throw new Bad(404, "Arbre introuvable");
    set = await trainingSet(db, t);
    if (t.full_source || t.ftdna_source) {
      // V0.8.136 « Y entier »: its zone is « Y »; links = the branch of this tree where each other tree starts (its root's anchor)
      t.zone = WHOLE;
      set.links = Object.fromEntries((await db.query(`
        SELECT t.root_name AS zone, r.anchor_id AS id FROM phylo.tree t JOIN phylo.node r ON r.tree_id = t.id AND lower(r.name) = lower(t.root_name)
          JOIN phylo.node a ON a.id = r.anchor_id AND a.tree_id = $1
         WHERE t.id <> $1 AND NOT t.full_source AND NOT t.ftdna_source ORDER BY t.id`, [t.id])).rows.map(x => [x.zone, x.id]));
    }
  }
  t.zone ||= t.root_name;
  const prereq = prerequisites(set.kits, set.tree, { conflictCount: set.counts.conflicts, router: t.root_name === ROUTER, whole: Boolean(t.full_source || t.ftdna_source) });
  return { t, set, prereq };
}
const controlsOf = r => (r?.evaluation ? controls(r.evaluation, { router: r.zone === ROUTER }) : null);
/** V0.9.7 control of equal precision: a « Y entier » version measured on the kits under the start of each zone model
 *  (evaluation.links) against the zone model in service on its own kits. A gap over CONTROLS.equalGap points is shown, not
 *  blocking: while the zone model is better, the hand-over keeps its answer (docs/METHODOLOGIE_PREDICTION_STR.md 3.9) */
async function equalOf(db, r) {
  const L = r?.zone === WHOLE ? r.evaluation?.links : null;
  if (!L || !Object.keys(L).length) return null;
  const live = (await db.query(`SELECT zone, version, evaluation FROM phylo.predict_model WHERE status = 'published' AND zone = ANY($1::text[])`, [Object.keys(L)])).rows;
  const gap = (a, b) => (a == null || b == null ? null : Math.round((a - b) * 10) / 10);
  return Object.entries(L).map(([zone, w]) => {
    const z = live.find(x => x.zone === zone), e = z?.evaluation?.zone;
    const gaps = e ? { lineage: gap(e.consistent, w.consistent), precise: gap(e.precise, w.precise), depth: gap(e.meanDepth, w.meanDepth) } : null;
    return { zone, version: z?.version ?? null, whole: w, own: e ? { n: e.n, consistent: e.consistent, precise: e.precise, meanDepth: e.meanDepth } : null, gaps,
             ok: gaps ? (gaps.lineage ?? 0) <= CONTROLS.equalGap && (gaps.precise ?? 0) <= CONTROLS.equalGap : null };
  });
}

/** GET /api/phylo/predict/check?tree=… — the prerequisites of a zone, without building anything */
predictAdmin.get("/phylo/predict/check", tx(async (db, req) => {
  const { t, set, prereq } = await readSet(db, { tree: req.query.tree });
  return { zone: t.zone, counts: set.counts, prereq };
}));

let job = null;
const STEPS = ["read", "evaluate", "check", "model", "save", "done"];
const jobView = j => (j ? { id: j.id, zone: j.zone, by: j.by, step: j.step, pct: j.pct, running: !j.finished, error: j.error || null, extra: j.extra || null,
                            startedAt: new Date(j.startedAt).toISOString(), elapsedMs: (j.finishedAt || Date.now()) - j.startedAt, result: j.result || null } : null);

/** V0.8.136 memory of the computing threads (the whole tree: ~180 MB live at most): a heavy computation stops with a clear
 *  message instead of taking the server down (Render: 512 MB in all) */
export const WORKER_LIMITS = { maxOldGenerationSizeMb: Math.max(128, Number(process.env.PREDICT_WORKER_MB) || 320) };
export const workerError = e => (e?.code === "ERR_WORKER_OUT_OF_MEMORY"
  ? new Bad(503, "Mémoire insuffisante sur le serveur pour ce calcul (variable PREDICT_WORKER_MB)") : e);
function inWorker(data, onProgress) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL("./predictWorker.js", import.meta.url), { workerData: data, resourceLimits: WORKER_LIMITS });
    let done = false;
    w.on("message", m => {
      if (m.type === "progress") onProgress(m.pct, m.step);
      else if (m.type === "done") { done = true; resolve(m); }
      else if (m.type === "error") { done = true; reject(new Bad(400, m.message)); }
    });
    w.on("error", e => { if (!done) { done = true; reject(workerError(e)); } });
    w.on("exit", code => { if (!done) { done = true; reject(new Error(`calcul interrompu (code ${code})`)); } });
  });
}

async function runBuild(j, body, email) {
  const at = (pct, step) => { j.pct = Math.max(j.pct, Math.min(100, Math.round(pct))); if (STEPS.includes(step)) j.step = step; };
  try {
    // 1) the kits, in a short transaction (the positions may be refreshed first); the database is released before computing
    let t, set, order, prereq;
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      ({ t, set, prereq } = await readSet(db, body));                     // V0.8.119: tree ROUTER_KEY = the aiguillage
      j.zone = t.zone;
      order = (await reference(db)).markers.filter(x => x.kind !== "computed").map(x => x.name);
      await db.query("COMMIT");
    } catch (e) { await db.query("ROLLBACK").catch(() => {}); throw e; } finally { db.release(); }
    // V0.8.120: blocking prerequisites refuse the build; « trial » builds anyway a version that can never go into service
    if (!prereq.ok && !body?.trial) throw new Bad(422, "Prérequis non remplis : le modèle ne serait pas statistiquement fiable", { prereq });
    at(5, "evaluate");
    // 2) evaluation by cross-validation (folds by family, tau level by level), then the model from every kit (worker thread)
    const minConfidence = Math.min(0.99, Math.max(0.5, Number(body?.minConfidence) || DEFAULTS.minConfidence));
    const families = new Set(set.kits.filter(k => !k.nonZone).map(k => k.group)).size;
    const { ev, text: body0, meta: model, coverage } = await inWorker({ kits: set.kits, tree: set.tree, order, minConfidence, zone: t.zone, date: new Date().toISOString().slice(0, 10),
      whole: Boolean(t.full_source || t.ftdna_source), links: set.links || null, families,
      treeName: t.ftdna_source ? "FTDNA" : t.full_source ? "YFull" : t.root_name === ROUTER ? null : t.title || t.root_name, treeVersion: t.source_version || null }, at);
    at(95, "save");
    // 3) saved as a draft with the next number of its zone
    const db2 = await pool.connect();
    try {
      await db2.query("BEGIN");
      await db2.query(`SELECT pg_advisory_xact_lock(hashtext('phylo.predict_model'))`);
      model.version = (await db2.query(`SELECT coalesce(max(version), 0) + 1 AS v FROM phylo.predict_model WHERE zone = $1`, [model.zone])).rows[0].v;
      model.app = `SmartDNA ${VERSION}`;
      // V0.8.136 the file from the worker's text, with the version, the app and the evaluation (never parsed again here)
      const text = `${body0.slice(0, -1)},"version":${model.version},"app":${JSON.stringify(model.app)},"evaluation":${JSON.stringify(ev)}}`;
      // V0.8.136 the coverage document, frozen with the version, compared with the latest version before it
      Object.assign(coverage, { version: model.version, app: model.app });
      const prev = (await db2.query(`SELECT version, coverage, model FROM phylo.predict_model WHERE zone = $1 AND status <> 'deleted' AND version < $2 ORDER BY version DESC LIMIT 1`,
        [model.zone, model.version])).rows[0];
      if (prev) coverage.compare = compareCoverage(prev.coverage || oldCoverage(prev.model), coverage);
      const stats = { ...model.stats, conflicts: set.counts.conflicts, rows: set.counts.rows, articles: set.counts.articles, ms: Date.now() - j.startedAt, families,
                      ...(model.whole ? { whole: true, links: Object.keys(model.links || {}) } : {}),
                      ...(set.counts.zones ? { zones: set.counts.zones, ambiguous: set.counts.ambiguous } : {}), prereq, ...(prereq.ok ? {} : { trial: true }) };
      const r = (await db2.query(`INSERT INTO phylo.predict_model (tree_id, zone, version, note, stats, evaluation, params, model, size, created_by, coverage)
                                  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
        [t.id, model.zone, model.version, String(body?.note ?? "").trim().slice(0, 1000) || null, stats, ev, model.params, text, Buffer.byteLength(text), email, coverage])).rows[0];
      await log(db2, t.id, null, "predict-build", { modelId: r.id, version: model.version }, email);
      const row = (await db2.query(`${SEL} WHERE m.id = $1`, [r.id])).rows[0];
      const live = (await db2.query(`${SEL} WHERE m.zone = $1 AND m.status = 'published'`, [model.zone])).rows[0];
      const equal = await equalOf(db2, row);
      await db2.query("COMMIT");
      j.result = { ok: true, version: pick(row), published: live ? pick(live) : null, worse: live ? worseThan(ev, live.evaluation) : [], controls: controlsOf(row), equal };
    } catch (e) { await db2.query("ROLLBACK").catch(() => {}); throw e; } finally { db2.release(); }
    at(100, "done");
  } catch (e) {
    j.error = e instanceof Bad ? e.message : `Erreur pendant la construction : ${e.message}`;
    j.status = e instanceof Bad ? e.status : 500;
    j.extra = e instanceof Bad ? e.extra || null : null;
    if (!(e instanceof Bad)) console.error("[predict] build", e);
  } finally { j.finished = true; j.finishedAt = Date.now(); }
}

/** POST /api/phylo/predict/build { tree, minConfidence, note, wait } — starts a build and answers at once with the job
 *  (202); wait: true answers when it is over, as before V0.8.118 (scripts, tests). 409 while another build runs. */
predictAdmin.post("/phylo/predict/build", async (req, res) => {
  if (job && !job.finished) return res.status(409).json({ error: "Une construction est déjà en cours", job: jobView(job) });
  const j = job = { id: (job?.id || 0) + 1, zone: null, by: req.user.email, step: "read", pct: 1, startedAt: Date.now(), finished: false };
  j.promise = runBuild(j, req.body, req.user.email);
  if (!req.body?.wait) return res.status(202).json({ job: jobView(j) });
  await j.promise;
  if (j.error) return res.status(j.status || 500).json({ error: j.error, ...(j.extra || {}) });
  res.json(j.result);
});

/** GET /api/phylo/predict/build/status — the build in progress, or the last one (null when none since the server started) */
predictAdmin.get("/phylo/predict/build/status", (_req, res) => res.json({ job: jobView(job) }));

// ---------------------------------------------------------------------------------------------------------------
// V0.8.119 — publication on the public site (dna): predict/index.json (the zones in service and the aiguillage), one file
// per model in service (aggregates only; the detailed evaluation is left out, its summary kept), the prediction module
// (js/predict-core.js = shared/predict.js) and the drawings (js/predict-svg.js). One commit, by the administrator.
// ---------------------------------------------------------------------------------------------------------------
const publicModel = text => {
  const m = JSON.parse(text);
  const e = m.evaluation || {};
  m.evaluation = { folds: e.folds, tauLevels: e.tauLevels, tested: e.tested, root: e.root, zone: e.zone, nonZone: e.nonZone, calibration: e.calibration };
  return JSON.stringify(m);
};
async function siteFiles(db) {
  const rows = (await db.query(`SELECT id, zone, version, model, stats, evaluation, coverage, created_at FROM phylo.predict_model WHERE status = 'published' ORDER BY zone`)).rows;
  // V0.8.136 « Y entier » in service: it is the aiguillage of the page (the older « * » aiguillage is then not published)
  const whole = rows.find(r => r.zone === WHOLE) || null;
  const zones = rows.filter(r => r.zone !== ROUTER && r.zone !== WHOLE), router = whole || rows.find(r => r.zone === ROUTER) || null;
  if (!zones.length && !whole) throw new Bad(400, "Aucune zone en service : mettez d’abord en service une version");
  const files = {}, warnings = [];
  const day = d => new Date(d).toISOString().slice(0, 10);
  for (const r of [...zones, ...(router ? [router] : [])]) {
    files[`predict/${fileOf(r.zone, r.version)}`] = publicModel(r.model);
    const cov = r.coverage || oldCoverage(r.model);              // V0.8.136 coverage document of each version published
    if (cov) files[`predict/${coverageFile(r.zone, r.version)}`] = JSON.stringify(cov);
  }
  const hasCov = r => Boolean(files[`predict/${coverageFile(r.zone, r.version)}`]);
  if (whole) {
    const links = JSON.parse(whole.model).links || {};
    const lost = zones.map(z => z.zone).filter(z => links[z] == null);
    if (lost.length) warnings.push(`Le modèle « Y entier » en service ne sait pas passer la main à : ${lost.join(", ")} — construisez une nouvelle version de « Y entier »`);
  } else if (router) {
    const known = router.stats?.zones || [];
    const missing = zones.map(z => z.zone).filter(z => !known.includes(z));
    if (missing.length) warnings.push(`L’aiguillage en service ne connaît pas : ${missing.join(", ")} — construisez une nouvelle version de l’aiguillage`);
  } else if (zones.length > 1) warnings.push("Plusieurs zones sans aiguillage : la page choisira la zone dont le modèle est le plus sûr ; construisez l’aiguillage");
  const index = {
    format: "smartdna-predict-index", formatVersion: 1, updated: new Date().toISOString(), app: `SmartDNA ${VERSION}`,
    router: router ? { version: router.version, date: day(router.created_at), file: fileOf(router.zone, router.version), zones: whole ? Object.keys(JSON.parse(whole.model).links || {}) : router.stats?.zones || [],
                       ...(whole ? { whole: true, zone: WHOLE, haplotypes: whole.stats?.haplotypes ?? null, distinct: whole.stats?.distinct ?? null, branches: whole.stats?.branches ?? null,
                                     lineage: whole.evaluation?.zone?.consistent ?? null,
                                     tree: whole.coverage?.tree?.name || null } : {}),   // V0.9.3 the whole tree it was built on (FTDNA, YFull)
                       ...(hasCov(router) ? { coverage: coverageFile(router.zone, router.version) } : {}) } : null,
    zones: zones.map(z => ({ zone: z.zone, version: z.version, date: day(z.created_at), file: fileOf(z.zone, z.version), haplotypes: z.stats?.haplotypes ?? null,
                             branches: z.stats?.branches ?? null, markers: z.stats?.markers ?? null, lineage: z.evaluation?.zone?.consistent ?? null, zoneRight: z.evaluation?.root?.right ?? null,
                             ...(hasCov(z) ? { coverage: coverageFile(z.zone, z.version) } : {}) })),
  };
  files["predict/index.json"] = JSON.stringify(index, null, 1);
  files["js/predict-core.js"] = readFileSync(new URL("../../shared/predict.js", import.meta.url), "utf8");
  files["js/predict-svg.js"] = readFileSync(new URL("../../web/src/lib/predictSvg.js", import.meta.url), "utf8");
  files["js/predict-doc.js"] = readFileSync(new URL("../../shared/predictDoc.js", import.meta.url), "utf8");     // V0.8.136 coverage document
  return { files, warnings, index };
}

/** POST /api/phylo/predict/site { commit } — commit = false: the files that would change; true: one commit on the dna site */
predictAdmin.post("/phylo/predict/site", async (req, res) => {
  const db = await pool.connect();
  try {
    const { files, warnings, index } = await siteFiles(db);
    const target = targetInfo();
    const paths = Object.keys(files);
    const cur = await readFiles(paths);
    const list = paths.map(p => ({ path: p, size: Buffer.byteLength(files[p]), changed: cur.files[p] !== files[p] && !(p === "predict/index.json" && sameIndex(cur.files[p], files[p])) }));
    const changed = Object.fromEntries(list.filter(f => f.changed).map(f => [f.path, files[f.path]]));
    if (!req.body?.commit) return res.json({ target, files: list, warnings, index });
    if (!Object.keys(changed).length) return res.json({ ok: true, unchanged: true, target, files: list });
    const zonesTxt = index.zones.map(z => `${z.zone} v${z.version}`).join(", ") + (index.router ? `, ${index.router.whole ? "Y entier" : "aiguillage"} v${index.router.version}` : "");
    const sha = await writeFiles(cur.head, changed, `Prediction (SmartDNA): ${zonesTxt}`);
    await db.query("BEGIN");
    await log(db, null, null, "predict-site", { files: Object.keys(changed), zones: index.zones.map(z => `${z.zone} v${z.version}`), router: index.router?.version ?? null, commit: sha, where: target.mode }, req.user.email);
    await db.query("COMMIT");
    res.json({ ok: true, commit: sha, target, files: list });
  } catch (e) {
    await db.query("ROLLBACK").catch(() => {});
    if (e instanceof Bad || e instanceof PublishError) return res.status(e.status).json({ error: e.message });
    throw e;
  } finally { db.release(); }
});
/** the index differs only by its date: no new commit */
function sameIndex(a, b) {
  try { const x = JSON.parse(a), y = JSON.parse(b); delete x.updated; delete y.updated; return JSON.stringify(x) === JSON.stringify(y); } catch { return false; }
}

/** GET /api/phylo/predict/predict.js — the prediction function (shared/predict.js), to use in another page or application */
predictAdmin.get("/phylo/predict/predict.js", (_req, res) => {
  res.setHeader("Content-Type", "text/javascript; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="predict.js"`);
  res.send(readFileSync(new URL("../../shared/predict.js", import.meta.url), "utf8"));
});

/** GET /api/phylo/predict/:id — one version with its evaluation, and the version in service to compare with */
predictAdmin.get("/phylo/predict/:id", tx(async (db, req) => {
  const r = (await db.query(`${SEL} WHERE m.id = $1 AND m.status <> 'deleted'`, [Number(req.params.id) || 0])).rows[0];
  if (!r) throw new Bad(404, "Version introuvable");
  const live = (await db.query(`${SEL} WHERE m.zone = $1 AND m.status = 'published' AND m.id <> $2`, [r.zone, r.id])).rows[0];
  return { version: pick(r), published: live ? pick(live) : null, worse: live ? worseThan(r.evaluation, live.evaluation) : [], controls: controlsOf(r), equal: await equalOf(db, r) };
}));

/** V0.8.136 GET /api/phylo/predict/:id/coverage — the coverage document of a version (computed from its model file for a
 *  version built before V0.8.136) */
predictAdmin.get("/phylo/predict/:id/coverage", tx(async (db, req) => {
  const r = (await db.query(`SELECT zone, version, coverage, CASE WHEN coverage IS NULL THEN model END AS model FROM phylo.predict_model WHERE id = $1 AND status <> 'deleted'`,
    [Number(req.params.id) || 0])).rows[0];
  if (!r) throw new Bad(404, "Version introuvable");
  const coverage = r.coverage || oldCoverage(r.model);
  if (!coverage) throw new Bad(404, "Document de couverture indisponible pour cette version");
  return { coverage, rebuilt: !r.coverage };
}));

/** GET /api/phylo/predict/:id/model.json — the model file (« predict-J2-v1.json ») */
predictAdmin.get("/phylo/predict/:id/model.json", tx(async (db, req, res) => {
  const r = (await db.query(`SELECT zone, version, model FROM phylo.predict_model WHERE id = $1 AND status <> 'deleted'`, [Number(req.params.id) || 0])).rows[0];
  if (!r) throw new Bad(404, "Version introuvable");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${fileOf(r.zone, r.version)}"`);
  // V0.8.145 a version never changes once built: the browser keeps it (prediction of one kit on the STR page)
  res.setHeader("Cache-Control", "private, max-age=604800, immutable");
  res.setHeader("Vary", "Accept-Encoding");
  if (/\bgzip\b/.test(String(req.headers["accept-encoding"] || "")) && r.model.length > 100000) {
    res.setHeader("Content-Encoding", "gzip");
    return res.send(gzipSync(r.model, { level: 6 }));
  }
  res.send(r.model);
}));

/** POST /api/phylo/predict/:id/publish { force } — the version in service of its zone (the previous one is archived);
 *  refused when it is worse than the version in service, unless the administrator confirms */
predictAdmin.post("/phylo/predict/:id/publish", tx(async (db, req) => {
  const r = (await db.query(`SELECT id, tree_id, zone, version, status, evaluation, stats FROM phylo.predict_model WHERE id = $1 AND status <> 'deleted' FOR UPDATE`, [Number(req.params.id) || 0])).rows[0];
  if (!r) throw new Bad(404, "Version introuvable");
  if (r.status === "published") return { ok: true };
  // V0.8.120: a version built while the prerequisites were not met (trial) never goes into service
  if (r.stats?.prereq && !r.stats.prereq.ok) throw new Bad(409, "Version d’essai : les prérequis n’étaient pas remplis, elle ne peut pas être mise en service", { trial: true, prereq: r.stats.prereq });
  const live = (await db.query(`SELECT id, evaluation FROM phylo.predict_model WHERE zone = $1 AND status = 'published' FOR UPDATE`, [r.zone])).rows[0];
  const worse = live ? worseThan(r.evaluation, live.evaluation) : [];
  const ctl = controlsOf(r);
  const failed = ctl && !ctl.ok ? ctl.checks.filter(c => !c.ok) : [];
  if ((worse.length || failed.length) && !req.body?.force)
    throw new Bad(409, failed.length ? "Contrôles avant mise en service non atteints" : "Cette version est moins bonne que celle en service", { worse, controls: failed });
  if (live) await db.query(`UPDATE phylo.predict_model SET status = 'archived' WHERE id = $1`, [live.id]);
  await db.query(`UPDATE phylo.predict_model SET status = 'published', published_at = now(), published_by = $2 WHERE id = $1`, [r.id, req.user.email]);
  await log(db, r.tree_id, null, "predict-publish", { modelId: r.id, version: r.version, ...(worse.length || failed.length ? { forced: true } : {}),
                                                      ...(failed.length ? { controls: failed.map(c => c.key) } : {}) }, req.user.email);
  return { ok: true };
}));

/** DELETE /api/phylo/predict/:id — a draft only (a version published once stays in the history); its number is never
 *  given again (a downloaded draft keeps a unique number): the row stays, marked deleted, without its model */
predictAdmin.delete("/phylo/predict/:id", tx(async (db, req) => {
  const r = (await db.query(`SELECT id, tree_id, version, status FROM phylo.predict_model WHERE id = $1 AND status <> 'deleted' FOR UPDATE`, [Number(req.params.id) || 0])).rows[0];
  if (!r) throw new Bad(404, "Version introuvable");
  if (r.status !== "draft") throw new Bad(409, "Seul un brouillon peut être supprimé");
  await db.query(`UPDATE phylo.predict_model SET status = 'deleted', model = '', size = 0, evaluation = NULL WHERE id = $1`, [r.id]);
  await log(db, r.tree_id, null, "predict-delete", { modelId: r.id, version: r.version }, req.user.email);
  return { ok: true };
}));
