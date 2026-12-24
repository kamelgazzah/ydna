// V0.8.145 — the prediction of one kit in the browser (page 🧬 STR, dialog 🔮), in a Web Worker so the page stays responsive.
// The model files (/api/phylo/predict/:id/model.json) are downloaded once and kept in this worker while the page is open (and
// by the browser cache: a version never changes). Same engine as the server and the public site (shared/predict.js).
// Message in: { req, values, router: { id, key } | null, zones: [{ zone, id, key }] }; out: { req, ok, prediction } | { req, ok: false, error }.
import { routedPredict } from "../../../shared/predict.js";

const cache = new Map();                      // key → Promise of the parsed model
const load = ({ id, key }) => {
  if (!cache.has(key)) cache.set(key, fetch(`/api/phylo/predict/${id}/model.json?k=${encodeURIComponent(key)}`, { credentials: "include" })
    .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
    .catch(e => { cache.delete(key); throw e; }));
  return cache.get(key);
};

self.onmessage = async ({ data }) => {
  const { req, values, router, zones } = data;
  try {
    const t0 = performance.now();
    const r = router ? await load(router) : null;
    const models = {};
    for (const z of zones || []) models[z.zone] = await load(z);
    const t1 = performance.now();
    const p = routedPredict(values, r, models);
    const { steps, trace, ...result } = p.result || {};
    self.postMessage({ req, ok: true, prediction: { ...p, result: p.result ? result : null }, loadMs: Math.round(t1 - t0), ms: Math.round(performance.now() - t1) });
  } catch (e) {
    self.postMessage({ req, ok: false, error: e?.message || String(e) });
  }
};
