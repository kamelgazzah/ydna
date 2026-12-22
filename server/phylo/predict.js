import { readFileSync } from "node:fs";
import { Worker } from "node:worker_threads";
import { Router } from "express";
import { pool } from "../db.js";
import { requireAdmin } from "../roles.js";
import { Bad, log, tx } from "./common.js";
import { reference } from "./str.js";
import { ensurePositions, resolverOf } from "./position.js";
import { buildModel, evaluate, DEFAULTS } from "../../shared/predict.js";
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
  `);
}

/** The kits of the STR table with what is known of their place in the zone tree: label (branch, « at least » unless a SNP
 *  test placed it there), or outside the zone (another haplogroup written), else unused. Aggregates leave this module only. */
export async function trainingSet(db, zoneTree) {
  await ensurePositions(db);
  const nodes = (await db.query(`SELECT id, name, parent_id AS parent FROM phylo.node WHERE tree_id = $1`, [zoneTree.id])).rows;
  const byId = new Map(nodes.map(n => [n.id, n]));
  const root = nodes.find(n => n.name.toLowerCase() === String(zoneTree.root_name).toLowerCase()) || nodes.find(n => !byId.has(n.parent));
  if (!root) throw new Bad(400, `Moins de ${DEFAULTS.minKits} kits dans la zone : pas de modèle possible`);
  const up = id => { const out = []; for (let x = id, i = 0; x != null && byId.has(x) && i < 1000; x = byId.get(x).parent, i++) out.push(x); return out; };
  const resolver = await resolverOf(db, zoneTree.id);
  const m = /^([A-Z])(\d?)/.exec(String(zoneTree.root_name).toUpperCase());
  const outside = h => {                                   // « E-M81 », « R1b », « J1-… » for the zone J2: another haplogroup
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
     WHERE v.n >= 12`)).rows;
  const memo = new Map();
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
    else if (h) { if (!memo.has(h)) memo.set(h, resolver.node(h)?.node_id ?? null); D = memo.get(h); }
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
  return { tree: { root: root.id, nodes: nodes.map(n => ({ id: n.id, name: n.name, parent: n.parent })) }, kits,
           counts: { rows: rows.length, articles: kits.filter(k => k.paper).length, zone: kits.filter(k => !k.nonZone).length, nonZone: kits.filter(k => k.nonZone).length, conflicts } };
}

const pick = r => ({ id: r.id, zone: r.zone, tree: r.tree, version: r.version, status: r.status, note: r.note, stats: r.stats, evaluation: r.evaluation, params: r.params,
                     size: r.size, createdAt: r.created_at, createdBy: r.created_by, publishedAt: r.published_at, publishedBy: r.published_by });
const SEL = `SELECT m.id, m.zone, t.slug AS tree, m.version, m.status, m.note, m.stats, m.evaluation, m.params, m.size, m.created_at, m.created_by, m.published_at, m.published_by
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

/** GET /api/phylo/predict — the versions (without the model), the trees that can be a zone (biggest first) */
predictAdmin.get("/phylo/predict", tx(async db => {
  const versions = (await db.query(`${SEL} WHERE m.status <> 'deleted' ORDER BY m.zone, m.version DESC`)).rows.map(pick);
  const trees = (await db.query(`SELECT t.slug, t.root_name AS name, (SELECT count(*) FROM phylo.node n WHERE n.tree_id = t.id)::int AS size FROM phylo.tree t ORDER BY 3 DESC, 1`)).rows;
  return { versions, trees, defaults: DEFAULTS };
}));

/** V0.8.118 — a build runs as a « job »: reading the kits (0–5 %), evaluation and final model in a worker thread (5–95 %),
 *  saving the draft (95–100 %). One build at a time; the last one stays readable (progress, error, result) until the next
 *  one or a restart of the server (then it is lost and nothing was saved). */
let job = null;
const STEPS = ["read", "evaluate", "check", "model", "save", "done"];
const jobView = j => (j ? { id: j.id, zone: j.zone, by: j.by, step: j.step, pct: j.pct, running: !j.finished, error: j.error || null,
                            startedAt: new Date(j.startedAt).toISOString(), elapsedMs: (j.finishedAt || Date.now()) - j.startedAt, result: j.result || null } : null);

function inWorker(data, onProgress) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL("./predictWorker.js", import.meta.url), { workerData: data });
    let done = false;
    w.on("message", m => {
      if (m.type === "progress") onProgress(m.pct, m.step);
      else if (m.type === "done") { done = true; resolve(m); }
      else if (m.type === "error") { done = true; reject(new Bad(400, m.message)); }
    });
    w.on("error", e => { if (!done) { done = true; reject(e); } });
    w.on("exit", code => { if (!done) { done = true; reject(new Error(`calcul interrompu (code ${code})`)); } });
  });
}

async function runBuild(j, body, email) {
  const at = (pct, step) => { j.pct = Math.max(j.pct, Math.min(100, Math.round(pct))); if (STEPS.includes(step)) j.step = step; };
  try {
    // 1) the kits, in a short transaction (the positions may be refreshed first); the database is released before computing
    let t, set, order;
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      t = (await db.query(`SELECT id, slug, root_name FROM phylo.tree WHERE slug = $1`, [String(body?.tree || "")])).rows[0];
      if (!t) throw new Bad(404, "Arbre introuvable");
      j.zone = t.root_name;
      set = await trainingSet(db, t);
      order = (await reference(db)).markers.filter(x => x.kind !== "computed").map(x => x.name);
      await db.query("COMMIT");
    } catch (e) { await db.query("ROLLBACK").catch(() => {}); throw e; } finally { db.release(); }
    at(5, "evaluate");
    // 2) evaluation by cross-validation (folds by family, tau level by level), then the model from every kit (worker thread)
    const minConfidence = Math.min(0.99, Math.max(0.5, Number(body?.minConfidence) || DEFAULTS.minConfidence));
    const { ev, model } = await inWorker({ kits: set.kits, tree: set.tree, order, minConfidence, zone: t.root_name, date: new Date().toISOString().slice(0, 10) }, at);
    at(95, "save");
    // 3) saved as a draft with the next number of its zone
    const db2 = await pool.connect();
    try {
      await db2.query("BEGIN");
      await db2.query(`SELECT pg_advisory_xact_lock(hashtext('phylo.predict_model'))`);
      model.version = (await db2.query(`SELECT coalesce(max(version), 0) + 1 AS v FROM phylo.predict_model WHERE zone = $1`, [model.zone])).rows[0].v;
      model.app = `SmartDNA ${VERSION}`;
      model.evaluation = ev;
      const text = JSON.stringify(model);
      const stats = { ...model.stats, conflicts: set.counts.conflicts, rows: set.counts.rows, articles: set.counts.articles, ms: Date.now() - j.startedAt };
      const r = (await db2.query(`INSERT INTO phylo.predict_model (tree_id, zone, version, note, stats, evaluation, params, model, size, created_by)
                                  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
        [t.id, model.zone, model.version, String(body?.note ?? "").trim().slice(0, 1000) || null, stats, ev, model.params, text, Buffer.byteLength(text), email])).rows[0];
      await log(db2, t.id, null, "predict-build", { modelId: r.id, version: model.version }, email);
      const row = (await db2.query(`${SEL} WHERE m.id = $1`, [r.id])).rows[0];
      const live = (await db2.query(`${SEL} WHERE m.zone = $1 AND m.status = 'published'`, [model.zone])).rows[0];
      await db2.query("COMMIT");
      j.result = { ok: true, version: pick(row), published: live ? pick(live) : null, worse: live ? worseThan(ev, live.evaluation) : [] };
    } catch (e) { await db2.query("ROLLBACK").catch(() => {}); throw e; } finally { db2.release(); }
    at(100, "done");
  } catch (e) {
    j.error = e instanceof Bad ? e.message : `Erreur pendant la construction : ${e.message}`;
    j.status = e instanceof Bad ? e.status : 500;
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
  if (j.error) return res.status(j.status || 500).json({ error: j.error });
  res.json(j.result);
});

/** GET /api/phylo/predict/build/status — the build in progress, or the last one (null when none since the server started) */
predictAdmin.get("/phylo/predict/build/status", (_req, res) => res.json({ job: jobView(job) }));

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
  return { version: pick(r), published: live ? pick(live) : null, worse: live ? worseThan(r.evaluation, live.evaluation) : [] };
}));

/** GET /api/phylo/predict/:id/model.json — the model file (« predict-J2-v1.json ») */
predictAdmin.get("/phylo/predict/:id/model.json", tx(async (db, req, res) => {
  const r = (await db.query(`SELECT zone, version, model FROM phylo.predict_model WHERE id = $1 AND status <> 'deleted'`, [Number(req.params.id) || 0])).rows[0];
  if (!r) throw new Bad(404, "Version introuvable");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="predict-${r.zone.replace(/[^A-Za-z0-9-]/g, "")}-v${r.version}.json"`);
  res.send(r.model);
}));

/** POST /api/phylo/predict/:id/publish { force } — the version in service of its zone (the previous one is archived);
 *  refused when it is worse than the version in service, unless the administrator confirms */
predictAdmin.post("/phylo/predict/:id/publish", tx(async (db, req) => {
  const r = (await db.query(`SELECT id, tree_id, zone, version, status, evaluation FROM phylo.predict_model WHERE id = $1 AND status <> 'deleted' FOR UPDATE`, [Number(req.params.id) || 0])).rows[0];
  if (!r) throw new Bad(404, "Version introuvable");
  if (r.status === "published") return { ok: true };
  const live = (await db.query(`SELECT id, evaluation FROM phylo.predict_model WHERE zone = $1 AND status = 'published' FOR UPDATE`, [r.zone])).rows[0];
  const worse = live ? worseThan(r.evaluation, live.evaluation) : [];
  if (worse.length && !req.body?.force) throw new Bad(409, "Cette version est moins bonne que celle en service", { worse });
  if (live) await db.query(`UPDATE phylo.predict_model SET status = 'archived' WHERE id = $1`, [live.id]);
  await db.query(`UPDATE phylo.predict_model SET status = 'published', published_at = now(), published_by = $2 WHERE id = $1`, [r.id, req.user.email]);
  await log(db, r.tree_id, null, "predict-publish", { modelId: r.id, version: r.version, ...(worse.length ? { forced: true } : {}) }, req.user.email);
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
