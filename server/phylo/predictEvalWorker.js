// V0.8.123 — the predictions of an evaluation, in a worker thread (the server keeps answering). Input (workerData):
// { kits: [{ id, values }], router (model or null), models ({ zone: model }) }; messages: progress { pct }, done { preds },
// error { message }. Percentages 10 → 90 (reading before, scoring and saving after: main thread).
import { parentPort, workerData } from "node:worker_threads";
import { routedPredict } from "../../shared/predict.js";

// V0.8.136 the models may come as JSON text (routerText, modelTexts: { zone: text }): « Y entier » is ~100 MB of objects,
// parsed here only, never in the main thread
const { kits, full } = workerData;           // V0.8.144 full: the whole answer of routedPredict (one kit, dialog of the STR page)
const router = workerData.routerText ? JSON.parse(workerData.routerText) : workerData.router || null;
const models = workerData.modelTexts ? Object.fromEntries(Object.entries(workerData.modelTexts).map(([z, t]) => [z, JSON.parse(t)])) : workerData.models || {};
let last = -1;
try {
  const preds = [];
  for (const [i, k] of kits.entries()) {
    const r = routedPredict(k.values, router, models);
    if (full) { const { steps, trace, ...result } = r.result || {}; preds.push({ id: k.id, ...r, result: r.result ? result : null }); continue; }
    const res = r.result;
    let p = { status: r.status === "ok" ? "ok" : r.status, compared: res?.compared ?? r.compared ?? null };
    if (p.status === "ok") {
      if (r.outside) p = { ...p, outside: true, zone: null, node: null, name: null, cum: r.router ? r.router.p : res?.pZone != null ? 1 - res.pZone : null };
      else if (res?.best) p = { ...p, outside: false, zone: r.zone, node: res.best.id, name: res.best.name, cum: res.best.cum, probable: res.probable?.length ? res.probable[res.probable.length - 1].name : null };
      else p = { status: "unknown", compared: p.compared };
    }
    preds.push({ id: k.id, ...p });
    const pct = Math.floor(10 + ((i + 1) / kits.length) * 80);
    if (pct !== last) { last = pct; parentPort.postMessage({ type: "progress", pct }); }
  }
  parentPort.postMessage({ type: "done", preds });
} catch (e) {
  parentPort.postMessage({ type: "error", message: e.message });
}
