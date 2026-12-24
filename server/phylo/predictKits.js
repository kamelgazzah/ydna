import { Worker } from "node:worker_threads";
import { randomUUID } from "node:crypto";
import { Router } from "express";
import { pool } from "../db.js";
import { requireAdmin } from "../roles.js";
import { Bad, tx } from "./common.js";
import { kitsOnTree } from "./haplotypes.js";
import { ROUTER, WHOLE } from "../../shared/predict.js";
import { WORKER_LIMITS, workerError } from "./predict.js";

// ---------------------------------------------------------------------------------------------------------------
// V0.8.134 — predicted haplogroup of STR kits, on demand (administrator). The administrator picks a project, then the
// kits whose haplogroup is still far from the final branches of the tree (J2, J-M172, J-Z7700…: many levels of known
// branches below it), and the predictors in service (the aiguillage when it is in service, else the zones) predict them
// in a worker thread. The last prediction of each kit is kept (phylo.sample_predict) with its run (phylo.predict_run);
// the haplogroup written and the branch of the kit are never changed by a prediction. « Adopter » puts a kit on the
// predicted branch (evidence « str », source « predicted », the probability as score), logged and undoable.
// GENETIC DATA: administrator only for the runs and the adoption; the editors of the trees see the column on the STR page.
// ---------------------------------------------------------------------------------------------------------------
export async function migratePredictKits() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS phylo.predict_run (
      id         SERIAL PRIMARY KEY,
      project    TEXT,
      tree_id    INT REFERENCES phylo.tree(id) ON DELETE SET NULL,
      criteria   JSONB,                               -- branches chosen, levels, options
      models     JSONB,                               -- [{ id, zone, version }] in service at the time
      n          INT NOT NULL DEFAULT 0,
      summary    JSONB,
      ms         INT,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS phylo.sample_predict (
      sample_id   INT PRIMARY KEY REFERENCES phylo.sample(id) ON DELETE CASCADE,
      run_id      INT REFERENCES phylo.predict_run(id) ON DELETE SET NULL,
      status      TEXT NOT NULL,                      -- ok | outside | few | unknown | none
      zone        TEXT,
      model_id    INT,                                -- the zone version that answered
      router_id   INT,                                -- the aiguillage version, when there was one
      node_id     INT,                                -- the predicted branch (sure level), in the tree of the zone
      name        TEXT,
      p           REAL,
      probable    TEXT,                               -- the probable path below (last branch), never given as sure
      compared    INT,                                -- markers compared
      values_hash TEXT,                               -- md5 of the STR values used: « périmée » when they changed
      created_by  TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now());
  `);
}

/** md5 of the STR values of a kit, the same expression in SQL everywhere (sorted marker=value) */
export const VALUES_HASH = s => `(SELECT md5(string_agg(v.marker || '=' || v.value, ';' ORDER BY v.marker)) FROM phylo.str_value v WHERE v.sample_id = ${s})`;

/** the predictors in service: the aiguillage (if any) and the zones */
async function inService(db) {
  const live = (await db.query(`SELECT id, zone, version, model FROM phylo.predict_model WHERE status = 'published' ORDER BY zone`)).rows;
  // V0.8.136 « Y entier » in service is the aiguillage (it hands over to the zones in service)
  const whole = live.find(r => r.zone === WHOLE) || null;
  const router = whole || live.find(r => r.zone === ROUTER) || null;
  const zones = live.filter(r => r.zone !== ROUTER && r.zone !== WHOLE);
  return { router, zones, whole };
}

/** heights of the branches of a tree: number of levels of known branches below each one (0 = final branch) */
async function shapeOf(db, treeId) {
  const nodes = (await db.query(`SELECT id, name, parent_id AS parent FROM phylo.node WHERE tree_id = $1 ORDER BY pre NULLS LAST, id`, [treeId])).rows;
  const byId = new Map(nodes.map(n => [n.id, { ...n, h: 0 }]));
  for (let i = nodes.length - 1; i >= 0; i--) {                 // pre-order: children after their parent
    const x = byId.get(nodes[i].id), p = byId.get(x.parent);
    if (p && p.h < x.h + 1) p.h = x.h + 1;
  }
  return byId;
}

/** the kits of a project on a tree, with their position, evidence and current prediction */
async function candidates(db, user, project, on) {
  const r = await kitsOnTree(db, user, { project }, on);
  if (!r.tree) throw new Bad(404, "Aucun arbre");
  const ids = r.kits.map(k => k.id);
  const extra = new Map((await db.query(`
    SELECT s.id, s.evidence, (sp.sample_id IS NOT NULL) AS done,
           (sp.sample_id IS NOT NULL AND sp.values_hash IS NOT DISTINCT FROM ${VALUES_HASH("s.id")}
              AND EXISTS (SELECT 1 FROM phylo.predict_model m WHERE m.id = sp.model_id AND m.status = 'published')) AS fresh
      FROM phylo.sample s LEFT JOIN phylo.sample_predict sp ON sp.sample_id = s.id WHERE s.id = ANY($1::int[])`, [ids])).rows.map(x => [x.id, x]));
  for (const k of r.kits) Object.assign(k, { evidence: extra.get(k.id)?.evidence, done: Boolean(extra.get(k.id)?.done), fresh: Boolean(extra.get(k.id)?.fresh) });
  return r;
}

export const predictKits = Router();
predictKits.use("/phylo/kit-predictions", requireAdmin);

/** GET /api/phylo/kit-predictions/candidates?project=&on= — the branches where the kits of the project are, with the number
 *  of levels of known branches below each one; kits without position apart; the predictors in service */
predictKits.get("/phylo/kit-predictions/candidates", tx(async (db, req) => {
  const project = String(req.query.project || "").trim().slice(0, 200);
  if (!project) throw new Bad(400, "Choisissez un projet");
  const r = await candidates(db, req.user, project, String(req.query.on || ""));
  const shape = await shapeOf(db, r.tree.id);
  const groups = new Map(), apart = { unknown: [], none: [], upstream: [], other: [] };
  for (const k of r.kits) {
    const lite = { id: k.id, snp: k.evidence === "snp" && k.ev === "snp", done: k.done, fresh: k.fresh };
    if (k.kind !== "placed" || !shape.has(k.node)) { (apart[k.kind] || apart.other).push(lite); continue; }
    if (!groups.has(k.node)) { const n = shape.get(k.node); groups.set(k.node, { node: n.id, name: n.name, height: n.h, kits: [], writings: new Set() }); }
    const g = groups.get(k.node);
    g.kits.push(lite);
    if (k.declared) g.writings.add(k.declared);
  }
  const sum = ks => ({ n: ks.length, snp: ks.filter(k => k.snp).length, done: ks.filter(k => k.done).length, fresh: ks.filter(k => k.fresh).length });
  const s = await inService(db);
  return {
    tree: { slug: r.tree.slug, name: r.tree.root_name }, trees: r.trees, total: r.kits.length,
    groups: [...groups.values()].map(g => ({ node: g.node, name: g.name, height: g.height, writings: [...g.writings].slice(0, 6), ...sum(g.kits) }))
      .sort((a, b) => b.height - a.height || b.n - a.n || a.name.localeCompare(b.name)),
    apart: Object.fromEntries(Object.entries(apart).map(([k, ks]) => [k, sum(ks)])),
    service: { router: s.router ? { id: s.router.id, zone: s.router.zone, version: s.router.version } : null, zones: s.zones.map(z => ({ id: z.id, zone: z.zone, version: z.version })) },
  };
}));

// one run at a time; the last one stays readable until the next one or a restart of the server
let job = null;
const jobView = j => (j ? { id: j.id, by: j.by, pct: j.pct, step: j.step, running: !j.finished, error: j.error || null, project: j.project,
                            startedAt: new Date(j.startedAt).toISOString(), elapsedMs: (j.finishedAt || Date.now()) - j.startedAt, result: j.result || null } : null);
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

/** the kits to predict among the candidates: on the branches chosen, plus (options) without position; SNP-tested kits and
 *  kits whose prediction is up to date are left out unless asked */
function pickKits(r, body) {
  const nodes = new Set((Array.isArray(body?.nodes) ? body.nodes : []).map(Number).filter(Boolean));
  const apart = new Set(["unknown", "none", "upstream", "other"].filter(k => body?.apart?.[k]));
  return r.kits.filter(k => {
    const inside = k.kind === "placed" ? nodes.has(k.node) : apart.has(k.kind);
    if (!inside) return false;
    if (body?.skipSnp !== false && k.evidence === "snp" && k.ev === "snp") return false;
    if (!body?.redo && k.fresh) return false;
    return true;
  });
}

async function runJob(j, body, user) {
  const at = (pct, step) => { j.pct = Math.max(j.pct, Math.min(100, Math.round(pct))); if (step) j.step = step; };
  try {
    let kits, service, values, treeId;
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      const r = await candidates(db, user, j.project, String(body?.on || ""));
      treeId = r.tree.id;
      kits = pickKits(r, body);
      if (!kits.length) throw new Bad(400, "Aucun kit à prédire dans cette sélection");
      if (kits.length > 20000) throw new Bad(400, "Plus de 20 000 kits : choisissez moins de branches");
      service = await inService(db);
      if (!service.zones.length && !service.whole) throw new Bad(400, "Aucun modèle de prédiction en service (Administration → Prédiction STR)");
      at(5, "read");
      values = new Map((await db.query(`SELECT sample_id AS id, json_object_agg(marker, value) AS values, md5(string_agg(marker || '=' || value, ';' ORDER BY marker)) AS hash
                                          FROM phylo.str_value WHERE sample_id = ANY($1::int[]) GROUP BY sample_id`, [kits.map(k => k.id)])).rows.map(x => [x.id, x]));
      await db.query("COMMIT");
    } catch (e) { await db.query("ROLLBACK").catch(() => {}); throw e; } finally { db.release(); }
    at(10, "predict");
    const modelTexts = Object.fromEntries(service.zones.map(z => [z.zone, z.model]));
    const todo = kits.filter(k => values.has(k.id)).map(k => ({ id: k.id, values: values.get(k.id).values }));
    const preds = todo.length ? await inWorker({ kits: todo, routerText: service.router?.model || null, modelTexts }, x => at(x, "predict")) : [];
    at(92, "save");
    const zoneId = new Map([...service.zones, ...(service.whole ? [service.whole] : [])].map(z => [z.zone, z.id]));
    const rows = preds.map(p => ({
      sample_id: p.id, status: p.status === "ok" ? (p.outside ? "outside" : "ok") : p.status || "unknown", zone: p.zone || null,
      model_id: p.zone ? zoneId.get(p.zone) ?? null : null, router_id: service.router?.id ?? null, node_id: p.status === "ok" && !p.outside ? p.node : null,
      name: p.status === "ok" && !p.outside ? p.name : null, p: p.cum ?? null, probable: p.probable && p.probable !== p.name ? p.probable : null,
      compared: p.compared ?? null, values_hash: values.get(p.id)?.hash ?? null }));
    const summary = { kits: kits.length, ok: rows.filter(x => x.status === "ok").length, outside: rows.filter(x => x.status === "outside").length,
                      few: rows.filter(x => x.status === "few").length, unknown: rows.filter(x => !["ok", "outside", "few"].includes(x.status)).length };
    const db2 = await pool.connect();
    try {
      await db2.query("BEGIN");
      const run = (await db2.query(`INSERT INTO phylo.predict_run (project, tree_id, criteria, models, n, summary, ms, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [j.project, treeId, JSON.stringify({ nodes: body?.nodes || [], apart: body?.apart || {}, skipSnp: body?.skipSnp !== false, redo: Boolean(body?.redo), minLevels: body?.minLevels ?? null }),
         JSON.stringify([...(service.router ? [{ id: service.router.id, zone: service.router.zone, version: service.router.version }] : []), ...service.zones.map(z => ({ id: z.id, zone: z.zone, version: z.version }))]),
         kits.length, JSON.stringify(summary), Date.now() - j.startedAt, j.by])).rows[0].id;
      // a kit missing from a run keeps nothing stale: each kit predicted gets its new row (the last prediction is kept)
      await db2.query(`INSERT INTO phylo.sample_predict (sample_id, run_id, status, zone, model_id, router_id, node_id, name, p, probable, compared, values_hash, created_by, created_at)
                       SELECT x.sample_id, $2, x.status, x.zone, x.model_id, x.router_id, x.node_id, x.name, x.p, x.probable, x.compared, x.values_hash, $3, now()
                         FROM jsonb_to_recordset($1::jsonb) AS x(sample_id int, status text, zone text, model_id int, router_id int, node_id int, name text, p real, probable text, compared int, values_hash text)
                        WHERE EXISTS (SELECT 1 FROM phylo.sample s WHERE s.id = x.sample_id)
                       ON CONFLICT (sample_id) DO UPDATE SET run_id = EXCLUDED.run_id, status = EXCLUDED.status, zone = EXCLUDED.zone, model_id = EXCLUDED.model_id,
                         router_id = EXCLUDED.router_id, node_id = EXCLUDED.node_id, name = EXCLUDED.name, p = EXCLUDED.p, probable = EXCLUDED.probable,
                         compared = EXCLUDED.compared, values_hash = EXCLUDED.values_hash, created_by = EXCLUDED.created_by, created_at = EXCLUDED.created_at`,
                      [JSON.stringify(rows), run, j.by]);
      await db2.query("COMMIT");
      j.result = { run, ...summary };
    } catch (e) { await db2.query("ROLLBACK").catch(() => {}); throw e; } finally { db2.release(); }
    at(100, "done");
  } catch (e) {
    j.error = e.message || String(e);
    if (!(e instanceof Bad)) console.error("kit predictions:", e);
  } finally {
    j.finished = true; j.finishedAt = Date.now();
  }
}

/** POST /api/phylo/kit-predictions/run { project, on, nodes: [branch ids], apart: { unknown, none, upstream, other }, skipSnp, redo, minLevels }
 *  → 202 { job }; GET /api/phylo/kit-predictions/status → { job } */
predictKits.post("/phylo/kit-predictions/run", async (req, res) => {
  if (job && !job.finished) return res.status(409).json({ error: "Une prédiction est déjà en cours", job: jobView(job) });
  const project = String(req.body?.project || "").trim().slice(0, 200);
  if (!project) return res.status(400).json({ error: "Choisissez un projet" });
  job = { id: randomUUID(), by: req.user.email, project, pct: 0, step: "start", startedAt: Date.now(), finished: false };
  runJob(job, req.body || {}, req.user);
  res.status(202).json({ job: jobView(job) });
});
predictKits.get("/phylo/kit-predictions/status", (_req, res) => res.json({ job: jobView(job) }));

/** POST /api/phylo/kit-predictions/adopt { ids } — these kits go on their predicted branch (the branch of the same name in
 *  the kit's own tree): evidence « str », source « predicted », score = probability. Refused: SNP-tested kits, kits without
 *  tree, predictions not « ok », stale ones (values changed), branch missing from the kit's tree. Logged per tree, undoable. */
predictKits.post("/phylo/kit-predictions/adopt", tx(async (db, req) => {
  const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map(Number).filter(Boolean);
  if (!ids.length) throw new Bad(400, "Aucun kit choisi");
  if (ids.length > 5000) throw new Bad(400, "Trop de kits à la fois (5 000 au plus)");
  const rows = (await db.query(`
    SELECT s.id, s.kit, s.tree_id, s.node_id, s.evidence, s.assign_source, s.assign_score, s.assigned_at, s.assigned_by,
           sp.status, sp.name, sp.p, sp.values_hash IS NOT DISTINCT FROM ${VALUES_HASH("s.id")} AS fresh,
           tg.id AS target, (tg.pre < cur.pre AND cur.pre <= tg.post) AS coarser
      FROM phylo.sample s JOIN phylo.sample_predict sp ON sp.sample_id = s.id LEFT JOIN phylo.node pn ON pn.id = sp.node_id
      LEFT JOIN phylo.node cur ON cur.id = s.node_id
      LEFT JOIN LATERAL (SELECT n.id, n.pre, n.post FROM phylo.node n WHERE n.tree_id = s.tree_id AND lower(n.name) = lower(coalesce(pn.name, sp.name)) LIMIT 1) tg ON true
     WHERE s.id = ANY($1::int[]) ORDER BY s.id FOR UPDATE OF s`, [ids])).rows;
  const op = randomUUID(), done = [], skipped = [];
  for (const r of rows) {
    const why = r.tree_id == null ? "kit sans arbre" : r.status !== "ok" ? "pas de branche prédite" : !r.fresh ? "valeurs STR changées depuis la prédiction"
      : r.evidence === "snp" ? "kit placé par un test SNP" : !r.target ? "branche absente de l’arbre du kit" : r.coarser ? "branche actuelle plus précise que la prédiction" : r.target === r.node_id && r.evidence === "str" ? "déjà sur cette branche" : null;
    if (why) { skipped.push({ id: r.id, kit: r.kit, why }); continue; }
    await db.query(`UPDATE phylo.sample SET node_id = $2, evidence = 'str', assign_source = 'predicted', assign_score = $3, assigned_at = now(), assigned_by = $4,
                           updated_at = now(), updated_by = $4 WHERE id = $1`, [r.id, r.target, r.p, req.user.email]);
    done.push({ ...r, target: r.target });
  }
  for (const id of ids.filter(i => !rows.some(r => r.id === i))) skipped.push({ id, kit: null, why: "pas de prédiction" });
  for (const tid of new Set(done.map(r => r.tree_id)))
    await db.query(`INSERT INTO phylo.change_log (tree_id, node_id, action, changes, user_email) VALUES ($1, NULL, 'kit-predict-adopt', $2, $3)`,
      [tid, JSON.stringify({ op, rows: done.filter(r => r.tree_id === tid).map(r => ({ id: r.id, to: r.target, node_id: r.node_id, evidence: r.evidence,
        assign_source: r.assign_source, assign_score: r.assign_score, assigned_at: r.assigned_at, assigned_by: r.assigned_by })) }), req.user.email]);
  return { op: done.length ? op : null, adopted: done.length, skipped };
}));

/** POST /api/phylo/kit-predictions/undo/:op — the kits go back where they were (those moved since are left alone) */
predictKits.post("/phylo/kit-predictions/undo/:op", tx(async (db, req) => {
  const logs = (await db.query(`SELECT * FROM phylo.change_log WHERE action = 'kit-predict-adopt' AND changes->>'op' = $1 ORDER BY id FOR UPDATE`, [String(req.params.op).slice(0, 60)])).rows;
  if (!logs.length) throw new Bad(404, "Modification introuvable");
  if (logs.some(l => l.undone_at)) throw new Bad(409, "Cette modification est déjà annulée");
  let n = 0, kept = 0;
  for (const r of logs.flatMap(l => l.changes.rows || [])) {
    const x = await db.query(`UPDATE phylo.sample SET node_id = $2, evidence = $3, assign_source = $4, assign_score = $5, assigned_at = $6, assigned_by = $7, updated_at = now(), updated_by = $8
                               WHERE id = $1 AND node_id = $9 AND evidence = 'str' AND assign_source = 'predicted'`,
      [r.id, r.node_id, r.evidence || "declared", r.assign_source, r.assign_score, r.assigned_at, r.assigned_by, req.user.email, r.to]);
    if (x.rowCount) n++; else kept++;
  }
  await db.query(`UPDATE phylo.change_log SET undone_at = now(), undone_by = $2 WHERE id = ANY($1::bigint[])`, [logs.map(l => l.id), req.user.email]);
  return { ok: true, kits: n, kept };
}));

// ---------------------------------------------------------------------------------------------------------------
// V0.8.144 — one kit, on demand (page 🧬 STR, button 🔮 of a row, administrator): the predictor chosen (the ones in service
// together, or one version of any zone, drafts included, to try it), its answer (sure branch, probable path, alternatives)
// and how it stands against the haplogroup of the kit (its branch, else its written haplogroup), compared in the tree of the
// predicted branch. Nothing is saved: a consultation. The models are parsed in a worker (« Y entier » is large).
// ---------------------------------------------------------------------------------------------------------------
/** GET /api/phylo/kit-predictions/predictors — the choices of the dialog */
predictKits.get("/phylo/kit-predictions/predictors", tx(async db => {
  const s = await inService(db);
  const models = (await db.query(`SELECT m.id, m.zone, m.version, m.status, m.created_at, t.slug AS tree, coalesce(m.size, length(m.model)) AS size FROM phylo.predict_model m LEFT JOIN phylo.tree t ON t.id = m.tree_id
                                   WHERE m.status <> 'deleted' AND m.zone <> $1 ORDER BY (m.zone = $2) DESC, m.zone, m.version DESC`, [ROUTER, WHOLE])).rows;
  const lite = m => (m ? { id: m.id, zone: m.zone, version: m.version, size: m.model?.length ?? null } : null);
  return { service: { router: lite(s.router), zones: s.zones.map(lite) }, models, where: await whereSetting(db) };
}));

// V0.8.145 where the prediction of one kit is computed: in the browser (the model files are downloaded once, then kept) when
// the predictor is small enough, else on the server. Setting « phylo.predict.where » { mode: auto | server | browser, mb }.
const WHERE_KEY = "phylo.predict.where", WHERE_DEFAULT = { mode: "auto", mb: 10 };
async function whereSetting(db) {
  const r = (await db.query(`SELECT value, updated_at AS at, updated_by AS by FROM app_settings WHERE key = $1`, [WHERE_KEY])).rows[0];
  const v = r?.value || {};
  return { mode: ["auto", "server", "browser"].includes(v.mode) ? v.mode : WHERE_DEFAULT.mode,
           mb: Number.isFinite(Number(v.mb)) && Number(v.mb) >= 1 && Number(v.mb) <= 500 ? Number(v.mb) : WHERE_DEFAULT.mb, at: r?.at || null, by: r?.by || null };
}
predictKits.get("/phylo/kit-predictions/where", tx(async db => whereSetting(db)));
predictKits.put("/phylo/kit-predictions/where", tx(async (db, req) => {
  const mode = String(req.body?.mode || ""), mb = Number(req.body?.mb);
  if (!["auto", "server", "browser"].includes(mode)) throw new Bad(400, "Choix inconnu");
  if (!Number.isFinite(mb) || mb < 1 || mb > 500) throw new Bad(400, "Seuil entre 1 et 500 Mo");
  await db.query(`INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES ($1, $2, now(), $3)
                  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by`, [WHERE_KEY, { mode, mb: Math.round(mb) }, req.user.email]);
  return whereSetting(db);
}));

/** V0.8.145 POST /api/phylo/kit-predictions/compare { sample, best: { id, name, cum, rest }, probable: [{ id, name, rest }] } — the
 *  comparison of a prediction computed in the browser with the haplogroup of the kit (the tree is in the database) */
predictKits.post("/phylo/kit-predictions/compare", tx(async (db, req) => {
  const kit = (await db.query(`SELECT s.id, s.kit, s.tree_id, s.node_id, s.haplo_declared AS declared, n.name AS branch
                                 FROM phylo.sample s LEFT JOIN phylo.node n ON n.id = s.node_id WHERE s.id = $1`, [Number(req.body?.sample) || 0])).rows[0];
  if (!kit) throw new Bad(404, "Kit introuvable");
  const b = req.body?.best, pr = Array.isArray(req.body?.probable) ? req.body.probable.slice(-1) : [];
  if (!b || !Number.isFinite(Number(b.id))) throw new Bad(400, "Aucune branche prédite");
  const node = x => ({ id: Number(x.id), name: String(x.name || "").slice(0, 200), rest: Boolean(x.rest) });
  return { compare: await compareKit(kit, { status: "ok", outside: false, result: { best: node(b), probable: pr.filter(x => Number.isFinite(Number(x?.id))).map(node) } }) };
}));

let oneBusy = false;
/** POST /api/phylo/kit-predictions/one { sample, model: "service" | id } → { kit, predictor, prediction, compare } */
predictKits.post("/phylo/kit-predictions/one", async (req, res) => {
  if (oneBusy) return res.status(409).json({ error: "Une prédiction est déjà en cours : réessayez dans un instant" });
  oneBusy = true;
  try {
    const id = Number(req.body?.sample) || 0, choice = req.body?.model === "service" || req.body?.model == null ? "service" : Number(req.body.model) || 0;
    let kit, values, router = null, modelTexts = {}, predictor;
    const db = await pool.connect();
    try {
      await db.query("BEGIN");
      kit = (await db.query(`SELECT s.id, s.kit, s.tree_id, s.node_id, s.haplo_declared AS declared, s.evidence, n.name AS branch, t.slug AS tree
                               FROM phylo.sample s LEFT JOIN phylo.node n ON n.id = s.node_id LEFT JOIN phylo.tree t ON t.id = s.tree_id WHERE s.id = $1`, [id])).rows[0];
      if (!kit) throw new Bad(404, "Kit introuvable");
      values = (await db.query(`SELECT json_object_agg(marker, value) AS v FROM phylo.str_value WHERE sample_id = $1`, [id])).rows[0]?.v || null;
      if (!values) throw new Bad(400, "Ce kit n’a pas de valeurs STR");
      if (choice === "service") {
        const s = await inService(db);
        if (!s.zones.length && !s.whole) throw new Bad(400, "Aucun modèle de prédiction en service (Administration → Prédiction STR)");
        router = s.router?.model || null; modelTexts = Object.fromEntries(s.zones.map(z => [z.zone, z.model]));
        predictor = { service: true, models: [...(s.router ? [s.router] : []), ...s.zones].map(m => ({ id: m.id, zone: m.zone, version: m.version })) };
      } else {
        const m = (await db.query(`SELECT id, zone, version, status, model FROM phylo.predict_model WHERE id = $1 AND status <> 'deleted' AND zone <> $2`, [choice, ROUTER])).rows[0];
        if (!m) throw new Bad(404, "Version introuvable");
        if (m.zone === WHOLE) router = m.model; else modelTexts = { [m.zone]: m.model };
        predictor = { service: false, models: [{ id: m.id, zone: m.zone, version: m.version, status: m.status }] };
      }
      await db.query("COMMIT");
    } catch (e) { await db.query("ROLLBACK").catch(() => {}); throw e; } finally { db.release(); }
    const t0 = Date.now();
    const [p] = await inWorker({ kits: [{ id, values }], routerText: router, modelTexts, full: true }, () => {});
    predictor.ms = Date.now() - t0;
    res.json({ kit: { id: kit.id, kit: kit.kit, tree: kit.tree, branch: kit.branch, nodeId: kit.node_id, declared: kit.declared, evidence: kit.evidence, markers: Object.keys(values).length },
               predictor, prediction: p, compare: await compareKit(kit, p) });
  } catch (e) {
    if (!(e instanceof Bad)) console.error("kit prediction:", e);
    res.status(e instanceof Bad ? e.status : 500).json({ error: e.message || String(e) });
  } finally { oneBusy = false; }
});

/** the predicted branch against the kit's haplogroup, in the tree of the predicted branch: the kit's branch when it is in that
 *  tree, else the branch of the same name as the kit's branch or its written haplogroup. rel: same | finer (the prediction is
 *  below: it refines) | coarser (above, on its line) | conflict (another line; common: the deepest branch of both) | none */
async function compareKit(kit, p) {
  const r = p?.result, best = p?.status === "ok" && !p.outside ? r?.best : null;
  if (!best) return null;
  const last = r.probable?.length ? r.probable[r.probable.length - 1] : null;
  const q = async (sql, a) => (await pool.query(sql, a)).rows[0] || null;
  const pn = await q(`SELECT id, name, tree_id, pre, post FROM phylo.node WHERE id = $1`, [best.id]);
  if (!pn) return { rel: "none", predicted: best.name };
  const kn = kit.tree_id === pn.tree_id && kit.node_id ? await q(`SELECT id, name, pre, post FROM phylo.node WHERE id = $1`, [kit.node_id])
    : await q(`SELECT id, name, pre, post FROM phylo.node WHERE tree_id = $1 AND lower(name) = ANY($2::text[]) ORDER BY (lower(name) = $3) DESC LIMIT 1`,
              [pn.tree_id, [kit.branch, kit.declared].filter(Boolean).map(x => x.toLowerCase()), String(kit.branch || "").toLowerCase()]);
  const tree = (await q(`SELECT slug FROM phylo.tree WHERE id = $1`, [pn.tree_id]))?.slug || null;
  const base = { tree, predicted: { id: pn.id, name: pn.name }, probable: last && !last.rest ? last.name : null };
  if (!kn) return { ...base, rel: "none", kit: kit.branch || kit.declared || null };
  const under = (a, b) => a.pre != null && b.pre != null && a.pre > b.pre && a.pre <= b.post;       // a strictly below b
  const rel = kn.id === pn.id ? "same" : under(pn, kn) ? "finer" : under(kn, pn) ? "coarser" : "conflict";
  const depth = async n => Number((await q(`SELECT count(*) AS n FROM phylo.node a WHERE a.tree_id = $1 AND a.pre < $2 AND $2 <= a.post`, [pn.tree_id, n.pre]))?.n || 0);
  const levels = rel === "finer" || rel === "coarser" ? Math.abs((await depth(pn)) - (await depth(kn))) : null;
  const common = rel === "conflict" ? await q(`SELECT id, name FROM phylo.node a WHERE a.tree_id = $1 AND a.pre <= $2 AND $2 <= a.post AND a.pre <= $3 AND $3 <= a.post ORDER BY a.pre DESC LIMIT 1`,
                                              [pn.tree_id, pn.pre, kn.pre]) : null;
  // the probable path agrees with the kit when it goes through its branch or below it
  const pb = last && !last.rest ? await q(`SELECT pre, post FROM phylo.node WHERE id = $1`, [last.id]) : null;
  const probableAgrees = pb ? (kn.id === last.id || under(pb, kn) || under(kn, pb)) : null;
  return { ...base, rel, kit: { id: kn.id, name: kn.name }, levels, common, probableAgrees };
}
