// V0.8.118 — the heavy part of building a prediction model (evaluation by cross-validation, then the final model), in a
// worker thread: the server keeps answering during the ~1 minute of computation, and the progress goes back to the page.
// Input (workerData): { kits, tree, order, minConfidence, zone, date, whole, links, families, treeName, treeVersion };
// messages: progress { pct, step }, done { ev, text, meta, coverage }, error { message }. Percentages: 5 → 85 evaluation,
// 85 → 95 final model (0 → 5 reading and 95 → 100 saving: main thread).
// V0.8.136: « Y entier » (whole, links) and the coverage document of the version. The model goes back as JSON text (without
// version, app and evaluation, added by the main thread) with its small parts in meta: a model of the whole tree is ~100 MB
// of objects, never copied to the main thread.
import { parentPort, workerData } from "node:worker_threads";
import { buildModel, evaluate, coverageOf, modelJson } from "../../shared/predict.js";

const { kits, tree, order, minConfidence, zone, date, whole, links, families, treeName, treeVersion } = workerData;
let last = -1;
const send = (pct, step) => {
  const p = Math.floor(pct);
  if (p === last) return;
  last = p;
  parentPort.postMessage({ type: "progress", pct: p, step });
};

try {
  // V0.9.7 links: the evaluation also measures the kits under the start of each zone model (control of equal precision)
  const ev = evaluate(kits, tree, { order, minConfidence, links: whole ? links : null, onProgress: (x, s) => send(5 + x * 80, s === "fold" ? "evaluate" : "check") });
  send(85, "model");
  const model = buildModel(kits, tree, { order, minConfidence, tau: ev.tau, tauLevels: ev.tauLevels, tauGroups: ev.tauGroups, zone, date, whole, maps: true, onProgress: x => send(85 + x * 10, "model") });
  if (whole) {
    // only the zones whose start is a branch the model knows can take over from it
    const known = new Set(model.nodes.map(n => n.id));
    model.links = Object.fromEntries(Object.entries(links || {}).filter(([, id]) => known.has(id)));
  }
  const coverage = coverageOf(model, { tree, kits, ev, families, treeName, treeVersion });
  delete model.version; delete model.app; delete model.evaluation;
  const text = JSON.stringify(model, modelJson);
  const meta = { zone: model.zone, params: model.params, stats: model.stats, whole: Boolean(model.whole), links: model.links || null };
  parentPort.postMessage({ type: "done", ev, text, meta, coverage });
} catch (e) {
  parentPort.postMessage({ type: "error", message: e.message });
}
