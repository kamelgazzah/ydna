// V0.8.118 — the heavy part of building a prediction model (evaluation by cross-validation, then the final model), in a
// worker thread: the server keeps answering during the ~1 minute of computation, and the progress goes back to the page.
// Input (workerData): { kits, tree, order, minConfidence, zone, date }; messages: progress { pct, step }, done { ev, model },
// error { message }. Percentages: 5 → 85 evaluation, 85 → 95 final model (0 → 5 reading and 95 → 100 saving: main thread).
import { parentPort, workerData } from "node:worker_threads";
import { buildModel, evaluate } from "../../shared/predict.js";

const { kits, tree, order, minConfidence, zone, date } = workerData;
let last = -1;
const send = (pct, step) => {
  const p = Math.floor(pct);
  if (p === last) return;
  last = p;
  parentPort.postMessage({ type: "progress", pct: p, step });
};

try {
  const ev = evaluate(kits, tree, { order, minConfidence, onProgress: (x, s) => send(5 + x * 80, s === "fold" ? "evaluate" : "check") });
  send(85, "model");
  const model = buildModel(kits, tree, { order, minConfidence, tau: ev.tau, tauLevels: ev.tauLevels, zone, date, onProgress: x => send(85 + x * 10, "model") });
  parentPort.postMessage({ type: "done", ev, model });
} catch (e) {
  parentPort.postMessage({ type: "error", message: e.message });
}
