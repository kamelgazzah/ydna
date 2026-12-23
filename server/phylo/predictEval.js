import { Worker } from "node:worker_threads";
import { Router } from "express";
import { pool } from "../db.js";
import { requireAdmin } from "../roles.js";
import { Bad, log, tx } from "./common.js";
import { trainingSet, WORKER_LIMITS, workerError } from "./predict.js";
import { selectKits } from "./haplotypes.js";
import { ROUTER } from "../../shared/predict.js";
import { judge, summarize, sample, lineOf, RESULTS } from "./evalScore.js";
import { zoneTrees, resolveWritten, explain, whyText, WHY_KINDS } from "./evalWhy.js";
import { advise } from "./evalAdvice.js";

// ---------------------------------------------------------------------------------------------------------------
// V0.8.123 — evaluation of a predictor on kits chosen with the filters of the STR page (Administration → Prédiction STR →
// Évaluations). A version of a zone (alone, or behind the aiguillage in service), or a version of the aiguillage (with the
// zones in service), predicts each kit; the answer is compared with the kit's recorded haplogroup (evalScore.js) and the
// evaluation is saved with its note /10, its date and the filters used. Administrators only; nothing is published.
// ---------------------------------------------------------------------------------------------------------------

export async function migratePredictEval() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS phylo.predict_eval (
      id            SERIAL PRIMARY KEY,
      model_id      INT REFERENCES phylo.predict_model(id) ON DELETE SET NULL,
      zone          TEXT NOT NULL,                  -- zone of the version evaluated (« * » = aiguillage)
      version       INT  NOT NULL,
      via_router    BOOLEAN NOT NULL DEFAULT false, -- a zone version behind the aiguillage in service
      router_version INT,
      title         TEXT,
      filters       JSONB,                          -- the filters of the STR page that chose the kits
      options       JSONB,                          -- fresh (kits imported after the version), sample, seed
      summary       JSONB,
      n             INT,
      note          REAL,
      ms            INT,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      created_by    TEXT);
    CREATE TABLE IF NOT EXISTS phylo.predict_eval_kit (
      eval_id    INT NOT NULL REFERENCES phylo.predict_eval(id) ON DELETE CASCADE,
      sample_id  INT REFERENCES phylo.sample(id) ON DELETE SET NULL,
      kit        TEXT,
      declared   TEXT,                              -- haplogroup written at import
      truth      TEXT,                              -- recorded branch (position) in the zone tree
      truth_zone TEXT,                              -- its zone; « outside » = outside every zone
      exact      BOOLEAN NOT NULL DEFAULT false,    -- recorded by a SNP test
      predicted  TEXT,
      pred_zone  TEXT,
      probable   TEXT,
      p          REAL,
      result     TEXT NOT NULL,
      points     REAL,
      markers    INT,
      trained    BOOLEAN NOT NULL DEFAULT false);   -- imported before the version was built
    CREATE INDEX IF NOT EXISTS phylo_predict_eval_kit_idx ON phylo.predict_eval_kit (eval_id, result);
  `);
}

const FILTER_KEYS = ["tree", "haplo", "kids", "compat", "mk", "hap", "tol", "gd", "miss", "origin", "min", "person", "place", "lot", "src", "project", "article", "artfull", "tag", "q", "after", "absent", "country", "pred"];
const filtersOf = f => Object.fromEntries(FILTER_KEYS.filter(k => f?.[k] != null && String(f[k]) !== "").map(k => [k, String(f[k]).slice(0, 2000)]));
const optionsOf = b => ({ fresh: Boolean(b?.fresh), sample: Math.max(0, Math.min(100000, Math.floor(Number(b?.sample)) || 0)), seed: String(b?.seed ?? "1").slice(0, 40) || "1", viaRouter: Boolean(b?.viaRouter) });

/** the predictor: the version chosen, the models it needs (zones, aiguillage) and the zone trees used for the truth */
async function predictorOf(db, body) {
  const v = (await db.query(`SELECT m.id, m.zone, m.version, m.status, m.tree_id, m.created_at, m.model FROM phylo.predict_model m WHERE m.id = $1 AND m.status <> 'deleted'`,
    [Number(body?.model) || 0])).rows[0];
  if (!v) throw new Bad(404, "Version du prédicteur introuvable");
  const live = (await db.query(`SELECT m.id, m.zone, m.version, m.tree_id, m.model FROM phylo.predict_model m WHERE m.status = 'published'`)).rows;
  const liveRouter = live.find(r => r.zone === ROUTER) || null;
  let router = null, zoneRows;
  if (v.zone === ROUTER) {
    router = v;
    zoneRows = live.filter(r => r.zone !== ROUTER);
    if (!zoneRows.length) throw new Bad(400, "Aucune zone en service : l’aiguillage n’a rien à choisir");
  } else if (optionsOf(body).viaRouter && liveRouter) {
    router = liveRouter;
    zoneRows = [...live.filter(r => r.zone !== ROUTER && r.zone !== v.zone), v];
  } else zoneRows = [v];
  const trees = (await db.query(`SELECT id, slug, root_name, full_source, ftdna_source FROM phylo.tree WHERE id = ANY($1::int[])`, [zoneRows.map(r => r.tree_id).filter(Boolean)])).rows;
  const zones = zoneRows.map(r => ({ zone: r.zone, model: r.model, tree: trees.find(t => t.id === r.tree_id) || null }));
  const lost = zones.find(z => !z.tree);
  if (lost) throw new Bad(400, `L’arbre de la zone ${lost.zone} n’existe plus : pas de comparaison possible`);
  return { v, router, zones, viaRouter: Boolean(router) && v.zone !== ROUTER };
}

/** the kits chosen (filters, then « after the version », then the sample) and how many were already there when it was built */
async function chosen(db, user, body, v) {
  const o = optionsOf(body);
  const all = await selectKits(db, user, filtersOf(body?.filters));
  const built = new Date(v.created_at).getTime();
  const fresh = all.filter(k => new Date(k.at).getTime() > built);
  const pool0 = o.fresh ? fresh : all;
  const keep = new Set(sample(pool0.map(k => k.id), o.sample, o.seed));
  const kits = pool0.filter(k => keep.has(k.id));
  return { kits, selected: all.length, fresh: fresh.length, before: all.length - fresh.length, used: kits.length,
           usedBefore: kits.filter(k => new Date(k.at).getTime() <= built).length, builtAt: v.created_at };
}

export const predictEval = Router();
predictEval.use("/phylo/predict", requireAdmin);

const LIST = `SELECT e.id, e.model_id AS "modelId", e.zone, e.version, e.via_router AS "viaRouter", e.router_version AS "routerVersion", e.title, e.filters, e.options,
                     e.summary, e.n, e.note, e.ms, e.created_at AS "createdAt", e.created_by AS "createdBy" FROM phylo.predict_eval e`;

/** POST /api/phylo/predict/evals/preview { model, filters, fresh, sample, seed } — how many kits, before any computation */
predictEval.post("/phylo/predict/evals/preview", tx(async (db, req) => {
  const { v } = await predictorOf(db, req.body);
  const { kits: _k, ...c } = await chosen(db, req.user, req.body, v);
  return c;
}));

// one evaluation at a time; the last one stays readable until the next one or a restart of the server
let job = null;
const jobView = j => (j ? { id: j.id, by: j.by, step: j.step, pct: j.pct, running: !j.finished, error: j.error || null, startedAt: new Date(j.startedAt).toISOString(),
                            elapsedMs: (j.finishedAt || Date.now()) - j.startedAt, result: j.result || null } : null);
function inWorker(data, onProgress) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL("./predictEvalWorker.js", import.meta.url), { workerData: data, resourceLimits: WORKER_LIMITS });
    let done = false;
    w.on("message", m => {
      if (m.type === "progress") onProgress(m.pct);
      else if (m.type === "done") { done = true; resolve(m.preds); }
      else if (m.type === "error") { done = true; reject(new Bad(400, m.message)); }
    });
    w.on("error", e => { if (!done) { done = true; reject(workerError(e)); } });
    w.on("exit", code => { if (!done) { done = true; reject(new Error(`calcul interrompu (code ${code})`)); } });
  });
}

const DETAIL_LEVEL = 3;                 // details per branch: the recorded branch rolled up to the 3rd level of its zone (root = 1)

async function runEval(j, body, user) {
  const at = (pct, step) => { j.pct = Math.max(j.pct, Math.min(100, Math.round(pct))); if (step) j.step = step; };
  try {
    // 1) the kits and their recorded haplogroup, in a short transaction
    let P, sel, truth, info, trees;
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      P = await predictorOf(db, body);
      sel = await chosen(db, user, body, P.v);
      if (!sel.kits.length) throw new Bad(400, "Aucun kit dans cette sélection");
      if (sel.kits.length > 20000) throw new Bad(400, "Plus de 20 000 kits : prenez un échantillon");
      const ids = sel.kits.map(k => k.id);
      const want = new Set(ids);
      info = new Map((await db.query(`SELECT s.id, coalesce(s.kit, 's' || s.id) AS kit, s.haplo_declared AS declared,
                                             (SELECT count(*)::int FROM phylo.str_value v WHERE v.sample_id = s.id) AS markers
                                        FROM phylo.sample s WHERE s.id = ANY($1::int[])`, [ids])).rows.map(r => [r.id, r]));
      truth = new Map(); trees = {};
      const label = new Map(), outside = new Map();
      for (const [i, z] of P.zones.entries()) {
        at(1 + (i / P.zones.length) * 8, "read");
        const set = await trainingSet(db, z.tree, { minValues: 1 });
        trees[z.zone] = { nodes: new Map(set.tree.nodes.map(n => [n.id, { name: n.name, parent: n.parent }])) };
        for (const k of set.kits) {
          if (!want.has(k.id)) continue;
          if (k.nonZone) outside.set(k.id, { n: (outside.get(k.id)?.n || 0) + 1, values: k.values });
          else label.set(k.id, [...(label.get(k.id) || []), { zone: z.zone, node: k.label, exact: k.exact, values: k.values }]);
        }
      }
      for (const id of ids) {
        const l = label.get(id), o = outside.get(id);
        if (l?.length === 1) truth.set(id, l[0]);
        else if (!l && o?.n === P.zones.length) truth.set(id, { outside: true, values: o.values });
      }
      await db.query("COMMIT");
    } catch (e) { await db.query("ROLLBACK").catch(() => {}); throw e; } finally { db.release(); }
    at(10, "predict");
    // 2) the predictions, in a worker thread
    const modelTexts = Object.fromEntries(P.zones.map(z => [z.zone, z.model]));
    const todo = sel.kits.filter(k => truth.has(k.id)).map(k => ({ id: k.id, values: truth.get(k.id).values }));
    const preds = todo.length ? new Map((await inWorker({ kits: todo, routerText: P.router?.model || null, modelTexts }, x => at(x, "predict"))).map(p => [p.id, p])) : new Map();
    at(90, "score");
    // 3) scoring
    const built = new Date(P.v.created_at).getTime();
    const atOf = new Map(sel.kits.map(k => [k.id, new Date(k.at).getTime()]));
    const rows = sel.kits.map(k => {
      const t = truth.get(k.id) || null, p = preds.get(k.id) || null, i = info.get(k.id) || {};
      const j0 = judge(t, p, trees);
      let truthName = null, branch = null;
      if (t?.outside) { truthName = null; branch = "hors zone"; }
      else if (t) {
        const line = lineOf(trees[t.zone], t.node).reverse();
        truthName = trees[t.zone].nodes.get(t.node)?.name ?? null;
        branch = trees[t.zone].nodes.get(line[Math.min(DETAIL_LEVEL, line.length) - 1])?.name ?? null;
      }
      return { id: k.id, kit: i.kit, declared: i.declared, markers: i.markers, truth: truthName, truthZone: t ? (t.outside ? "outside" : t.zone) : null, exact: Boolean(t?.exact),
               predicted: p?.status === "ok" ? (p.outside ? null : p.name) : null, predZone: p?.status === "ok" ? (p.outside ? "outside" : p.zone) : p?.status || null,
               probable: p?.probable || null, p: p?.cum ?? null, result: j0.result, points: j0.points, trained: atOf.get(k.id) <= built,
               snp: Boolean(t?.exact), branch };
    });
    const summary = { ...summarize(rows), builtAt: P.v.created_at, before: sel.before, freshSelected: sel.fresh, zones: P.zones.map(z => z.zone),
                      routerVersion: P.router ? P.router.version : null, detailLevel: DETAIL_LEVEL };
    at(95, "save");
    // 4) saved
    const db2 = await pool.connect();
    try {
      await db2.query("BEGIN");
      const o = optionsOf(body);
      const e = (await db2.query(`INSERT INTO phylo.predict_eval (model_id, zone, version, via_router, router_version, title, filters, options, summary, n, note, ms, created_by)
                                  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
        [P.v.id, P.v.zone, P.v.version, P.viaRouter, P.router ? P.router.version : null, String(body?.title ?? "").trim().slice(0, 200) || null,
         filtersOf(body?.filters), { fresh: o.fresh, sample: o.sample, seed: o.seed }, summary, rows.length, summary.note, Date.now() - j.startedAt, user.email])).rows[0];
      const col = k => rows.map(r => r[k]);
      await db2.query(`INSERT INTO phylo.predict_eval_kit (eval_id, sample_id, kit, declared, truth, truth_zone, exact, predicted, pred_zone, probable, p, result, points, markers, trained)
                       SELECT $1, * FROM unnest($2::int[], $3::text[], $4::text[], $5::text[], $6::text[], $7::bool[], $8::text[], $9::text[], $10::text[], $11::real[], $12::text[], $13::real[], $14::int[], $15::bool[])`,
        [e.id, col("id"), col("kit"), col("declared"), col("truth"), col("truthZone"), col("exact"), col("predicted"), col("predZone"), col("probable"), col("p"), col("result"), col("points"), col("markers"), col("trained")]);
      await log(db2, P.zones[0]?.tree?.id ?? null, null, "predict-eval", { evalId: e.id, zone: P.v.zone, version: P.v.version, n: rows.length, note: summary.note }, user.email);
      const row = (await db2.query(`${LIST} WHERE e.id = $1`, [e.id])).rows[0];
      await db2.query("COMMIT");
      j.result = { ok: true, evaluation: row };
    } catch (e) { await db2.query("ROLLBACK").catch(() => {}); throw e; } finally { db2.release(); }
    at(100, "done");
  } catch (e) {
    j.error = e instanceof Bad ? e.message : `Erreur pendant l’évaluation : ${e.message}`;
    j.status = e instanceof Bad ? e.status : 500;
    if (!(e instanceof Bad)) console.error("[predict] eval", e);
  } finally { j.finished = true; j.finishedAt = Date.now(); }
}

/** POST /api/phylo/predict/evals { model, viaRouter, filters, fresh, sample, seed, title, wait } — 202 with the job */
predictEval.post("/phylo/predict/evals", async (req, res) => {
  if (job && !job.finished) return res.status(409).json({ error: "Une évaluation est déjà en cours", job: jobView(job) });
  const j = job = { id: (job?.id || 0) + 1, by: req.user.email, step: "read", pct: 1, startedAt: Date.now(), finished: false };
  j.promise = runEval(j, req.body, req.user);
  if (!req.body?.wait) return res.status(202).json({ job: jobView(j) });
  await j.promise;
  if (j.error) return res.status(j.status || 500).json({ error: j.error });
  res.json(j.result);
});

predictEval.get("/phylo/predict/evals/status", (_req, res) => res.json({ job: jobView(job) }));

/** GET /api/phylo/predict/evals — the evaluations, most recent first (without their kits) */
predictEval.get("/phylo/predict/evals", tx(async db => ({ evals: (await db.query(`${LIST} ORDER BY e.id DESC LIMIT 500`)).rows, job: jobView(job) })));

const KIT_SEL = `SELECT k.sample_id AS id, k.kit, k.declared, k.truth, k.truth_zone AS "truthZone", k.exact, k.predicted, k.pred_zone AS "predZone", k.probable, k.p,
                        k.result, k.points, k.markers, k.trained FROM phylo.predict_eval_kit k`;
const one = async (db, id) => {
  const e = (await db.query(`${LIST} WHERE e.id = $1`, [Number(id) || 0])).rows[0];
  if (!e) throw new Bad(404, "Évaluation introuvable");
  return e;
};

/** GET /api/phylo/predict/evals/compare?a=&b= — two evaluations: their summaries and the kits of both whose result changed */
predictEval.get("/phylo/predict/evals/compare", tx(async (db, req) => {
  const a = await one(db, req.query.a), b = await one(db, req.query.b);
  const rows = (await db.query(`
    SELECT x.sample_id AS id, x.kit, x.truth, x.result AS "aResult", x.points AS "aPoints", x.predicted AS "aPredicted", y.result AS "bResult", y.points AS "bPoints", y.predicted AS "bPredicted"
      FROM phylo.predict_eval_kit x JOIN phylo.predict_eval_kit y ON y.sample_id = x.sample_id AND y.eval_id = $2
     WHERE x.eval_id = $1 AND x.result <> 'na' AND y.result <> 'na' ORDER BY x.kit`, [a.id, b.id])).rows;
  const changed = rows.filter(r => r.aResult !== r.bResult || r.aPredicted !== r.bPredicted);
  const better = rows.filter(r => r.bPoints > r.aPoints).length, worse = rows.filter(r => r.bPoints < r.aPoints).length;
  const mean = k => (rows.length ? Math.round((rows.reduce((s, r) => s + r[k], 0) / rows.length) * 100) / 10 : null);
  return { a, b, common: rows.length, better, worse, same: rows.length - better - worse, noteA: mean("aPoints"), noteB: mean("bPoints"), changed: changed.slice(0, 300), more: Math.max(0, changed.length - 300) };
}));

/** V0.8.127 links to the Y-SNP tree and reason of the result, added to kits (evalWhy.js) */
async function withWhy(db, e, kits) {
  const Z = await zoneTrees(db, e, [...(e.summary?.zones || []), ...kits.flatMap(k => [k.truthZone, k.predZone])]);
  const written = await resolveWritten(db, kits.map(k => k.declared), Z);
  for (const k of kits) Object.assign(k, explain(k, Z, written));
  return kits;
}

/** V0.8.128 every kit of an evaluation with the name of its person (read from the kit now: names are not kept in the
 *  evaluation), then the filters written haplogroup (start, or exact with hapx=1), kit number and name */
const ORDER = ["wrong", "undet", "coarser", "finer", "exact", "na"];
const foldName = v => String(v ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ـ/g, "").replace(/\s+/g, " ").trim();
const kitFold = v => String(v ?? "").toLowerCase().replace(/[\s._/-]/g, "");
async function kitsOf(db, e, q) {
  const all = (await db.query(`${KIT_SEL.replace(" FROM phylo.predict_eval_kit k", `, coalesce(nullif(trim(s.label), ''), nullif(trim(concat_ws(' ', s.first_name, s.family_name)), '')) AS name,
                                                  nullif(trim(s.name_ar), '') AS "nameAr" FROM phylo.predict_eval_kit k LEFT JOIN phylo.sample s ON s.id = k.sample_id`)}
                                WHERE k.eval_id = $1 ORDER BY k.kit`, [e.id])).rows;
  const hap = String(q.hap ?? "").trim().toLowerCase().slice(0, 80), exact = q.hapx === "1";
  const kit = kitFold(q.kit).slice(0, 60), name = foldName(q.name).slice(0, 80);
  const rows = all.filter(k => (!hap || (exact ? String(k.declared ?? "").toLowerCase() === hap : String(k.declared ?? "").toLowerCase().startsWith(hap)))
                            && (!kit || kitFold(k.kit).includes(kit))
                            && (!name || foldName(k.name).includes(name) || foldName(k.nameAr).includes(name)));
  return { all, rows, filtered: Boolean(hap || kit || name) };
}

/** counts and shares of the results of some kits: note /10 (as the evaluation), right lineage, % of each result */
function statsOf(rows) {
  const counts = Object.fromEntries(RESULTS.map(r => [r, rows.filter(k => k.result === r).length]));
  const cmp = rows.filter(k => k.result !== "na");
  const pct = n => (cmp.length ? Math.round((n / cmp.length) * 1000) / 10 : null);
  return { n: rows.length, compared: cmp.length, counts, pct: Object.fromEntries(RESULTS.filter(r => r !== "na").map(r => [r, pct(counts[r])])),
           note: cmp.length ? Math.round((cmp.reduce((a, k) => a + (k.points || 0), 0) / cmp.length) * 100) / 10 : null,
           lineage: pct(counts.exact + counts.finer + counts.coarser) };
}

/** GET /api/phylo/predict/evals/:id?result=&why=&hap=&hapx=&kit=&name=&page=&bw= — one evaluation and its kits (100 per page,
 *  wrong ones first), each with its links to the Y-SNP tree and the reason of its result (V0.8.127); the written
 *  haplogroups for the suggestions, the shares of the results of the kits filtered and, with bw=1, by written haplogroup */
predictEval.get("/phylo/predict/evals/:id", tx(async (db, req) => {
  const e = await one(db, req.params.id);
  const q = req.query;
  const { all, rows, filtered } = await kitsOf(db, e, q);
  const r = RESULTS.includes(q.result) ? String(q.result) : null;
  let list = r ? rows.filter(k => k.result === r) : rows;
  let whyCounts = null, w = null;
  if (r === "wrong") {
    await withWhy(db, e, list);
    whyCounts = Object.fromEntries(WHY_KINDS.map(x => [x, list.filter(k => k.why?.kind === x).length]));
    w = WHY_KINDS.includes(q.why) ? String(q.why) : null;
    if (w) list = list.filter(k => k.why?.kind === w);
  }
  list.sort((a, b) => ORDER.indexOf(a.result) - ORDER.indexOf(b.result) || String(a.kit ?? "").localeCompare(String(b.kit ?? "")));
  const pages = Math.max(1, Math.ceil(list.length / 100));
  const page = Math.max(1, Math.min(pages, Math.floor(Number(q.page)) || 1));
  const kits = list.slice((page - 1) * 100, page * 100);
  if (r !== "wrong") await withWhy(db, e, kits);
  const by = new Map();
  for (const k of all) { const d = k.declared || ""; by.set(d, [...(by.get(d) || []), k]); }
  const written = [...by].map(([d, xs]) => [d, xs.length]).filter(([d]) => d).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 1000);
  const byWritten = q.bw === "1" ? [...by].map(([d, xs]) => ({ declared: d || null, ...statsOf(xs) })).sort((a, b) => b.n - a.n) : null;
  return { evaluation: e, kits, total: list.length, page, pages, whyCounts, why: w, filtered, stats: statsOf(rows), written, byWritten };
}));

/** V0.8.130 GET /api/phylo/predict/evals/:id/advice — reliability per final branch (kits and different haplotypes at n,
 *  n-1, n-2…, « reliable down to ») and recommendations (what exists, what to add). Data as they are now; kept 2 min */
const ADVICE_CACHE = new Map();
predictEval.get("/phylo/predict/evals/:id/advice", tx(async (db, req) => {
  const e = await one(db, req.params.id);
  const hit = ADVICE_CACHE.get(e.id);
  if (hit && Date.now() - hit.at < 120000 && req.query.fresh !== "1") return hit.data;
  const t = (await db.query(`SELECT t.id, t.slug, t.root_name FROM phylo.predict_model m JOIN phylo.tree t ON t.id = m.tree_id WHERE m.id = $1`, [e.modelId])).rows[0];
  if (!t || t.root_name === ROUTER) return { router: true };
  const started = Date.now();
  const set = await trainingSet(db, t);
  const evalKits = (await db.query(`${KIT_SEL} WHERE k.eval_id = $1`, [e.id])).rows;
  const Z = await zoneTrees(db, e, [e.zone]);
  const written = await resolveWritten(db, evalKits.map(k => k.declared), Z);
  const data = { slug: t.slug, zone: e.zone, ...advise({ tree: set.tree, kits: set.kits, evalKits, zone: e.zone, written, calibration: e.summary?.calibration }), ms: Date.now() - started };
  ADVICE_CACHE.set(e.id, { at: Date.now(), data });
  for (const [k, v] of ADVICE_CACHE) if (Date.now() - v.at > 120000) ADVICE_CACHE.delete(k);
  return data;
}));

const RESULT_FR = { exact: "exact", finer: "plus fin, compatible", coarser: "moins précis", undet: "indéterminé", wrong: "faux", na: "non comparable" };
const cell = v => { const s = v == null ? "" : String(v); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** GET /api/phylo/predict/evals/:id/csv — every kit of an evaluation */
predictEval.get("/phylo/predict/evals/:id/csv", tx(async (db, req, res) => {
  const e = await one(db, req.params.id);
  // V0.8.128 the export follows the filters of the list (written haplogroup, kit, name, result, reason); no names in it
  const { rows } = await kitsOf(db, e, req.query);
  const r = RESULTS.includes(req.query.result) ? String(req.query.result) : null;
  let kits = await withWhy(db, e, r ? rows.filter(k => k.result === r) : rows);
  if (r === "wrong" && WHY_KINDS.includes(req.query.why)) kits = kits.filter(k => k.why?.kind === req.query.why);
  const head = ["Kit", "Haplogroupe écrit", "Haplogroupe enregistré", "Zone enregistrée", "Test SNP", "Prédit", "Zone prédite", "Probable", "% annoncé", "Résultat", "Pourquoi", "Points", "Marqueurs", "Importé avant la version"];
  const lines = kits.map(k => [k.kit, k.declared, k.truth, k.truthZone === "outside" ? "hors zones" : k.truthZone, k.exact ? "oui" : "", k.predicted,
    k.predZone === "outside" ? "hors zones" : k.predZone, k.probable, k.p == null ? "" : (k.p * 100).toFixed(1), RESULT_FR[k.result] || k.result, whyText(k.why), k.points ?? "", k.markers, k.trained ? "oui" : ""].map(cell).join(";"));
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="evaluation-${e.id}-${String(e.zone).replace(/[^A-Za-z0-9-]/g, "") || "aiguillage"}-v${e.version}.csv"`);
  res.send("\uFEFF" + [head.join(";"), ...lines].join("\r\n"));
}));

/** DELETE /api/phylo/predict/evals/:id */
predictEval.delete("/phylo/predict/evals/:id", tx(async (db, req) => {
  const e = await one(db, req.params.id);
  await db.query(`DELETE FROM phylo.predict_eval WHERE id = $1`, [e.id]);
  await log(db, null, null, "predict-eval-delete", { evalId: e.id, zone: e.zone, version: e.version, note: e.note, n: e.n }, req.user.email);
  return { ok: true };
}));
