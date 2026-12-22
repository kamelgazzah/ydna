// V0.8.123 — scoring of a predictor evaluation (Administration → Prédiction STR → Évaluations). Pure functions, no database.
//
// Each kit of the selection is predicted, then compared with its recorded haplogroup (its position in the zone tree: branch
// where it is placed, else the written haplogroup resolved in the tree — « at least there » unless a SNP test placed it):
//   exact      the predicted branch is the recorded one                                   1 point
//   finer      predicted below the recorded branch, the kit being only « at least » there  1 point
//   coarser    predicted above the recorded branch, on its line                           predicted level ÷ recorded level
//   undet      not determined (too few markers, haplotype unknown to the model)           0.2 point
//   wrong      another lineage, wrong zone, or zone / outside the zones wrong             0 point
//   na         recorded haplogroup unknown: not comparable, left out of the note
// Note /10 = 10 × mean of the points. Levels count from the root of the zone (root = 1).

export const POINTS = Object.freeze({ exact: 1, finer: 1, undet: 0.2, wrong: 0 });
export const RESULTS = ["exact", "finer", "coarser", "undet", "wrong", "na"];
export const BINS = [0.5, 0.7, 0.9, 0.95, 0.99];          // announced probability: [0.5, 0.7), …, [0.99, 1]

/** trees: { zoneName: { nodes: Map id → { name, parent } } } — the line of a branch, from it up to the root */
export function lineOf(tree, id) {
  const out = [];
  for (let x = id, i = 0; x != null && tree.nodes.has(x) && i < 1000; x = tree.nodes.get(x).parent, i++) out.push(x);
  return out;
}

/**
 * truth: { zone, node, exact } (recorded branch in the zone tree), { outside: true } (recorded outside every zone), or null
 * pred:  { status, zone, outside, node, cum } — zone and node of the predicted branch (deepest sure branch), cum its probability
 * → { result, points, truthLevel, predLevel }
 */
export function judge(truth, pred, trees) {
  if (!truth) return { result: "na", points: null };
  if (!pred || pred.status !== "ok") return { result: "undet", points: POINTS.undet };
  if (truth.outside) return pred.outside ? { result: "exact", points: POINTS.exact } : { result: "wrong", points: POINTS.wrong };
  if (pred.outside || pred.zone !== truth.zone || pred.node == null) return { result: "wrong", points: POINTS.wrong };
  const tree = trees[truth.zone];
  const tLine = lineOf(tree, truth.node), pLine = lineOf(tree, pred.node);
  const truthLevel = tLine.length, predLevel = pLine.length;
  if (pred.node === truth.node) return { result: "exact", points: POINTS.exact, truthLevel, predLevel };
  if (pLine.includes(truth.node)) return truth.exact ? { result: "wrong", points: POINTS.wrong, truthLevel, predLevel, finerThanSnp: true }
                                                     : { result: "finer", points: POINTS.finer, truthLevel, predLevel };
  if (tLine.includes(pred.node)) return { result: "coarser", points: truthLevel ? Math.round((predLevel / truthLevel) * 1000) / 1000 : 0, truthLevel, predLevel };
  return { result: "wrong", points: POINTS.wrong, truthLevel, predLevel };
}

const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const note = rows => (rows.length ? Math.round((rows.reduce((a, r) => a + r.points, 0) / rows.length) * 100) / 10 : null);
const right = r => r.result === "exact" || r.result === "finer" || r.result === "coarser";

/**
 * rows: [{ result, points, p (announced probability of the answer), snp (recorded by a SNP test), trained (imported before
 * the version was built), branch (name of the recorded branch rolled up to the level of the details) }]
 */
export function summarize(rows) {
  const cmp = rows.filter(r => r.result !== "na");
  const counts = Object.fromEntries(RESULTS.map(k => [k, rows.filter(r => r.result === k).length]));
  const snp = cmp.filter(r => r.snp), fresh = cmp.filter(r => !r.trained);
  // faithfulness of the announced percentages: in each band of announced probability, the share of answers on the right line
  const answered = cmp.filter(r => r.result !== "undet" && r.p != null);
  const bins = BINS.map((lo, i) => {
    const hi = BINS[i + 1] ?? 1.0001;
    const xs = answered.filter(r => r.p >= lo && r.p < hi);
    const said = xs.length ? xs.reduce((a, r) => a + r.p, 0) / xs.length : null;
    return { lo, hi: Math.min(1, hi), n: xs.length, announced: said == null ? null : Math.round(said * 1000) / 10, observed: pct(xs.filter(right).length, xs.length) };
  });
  const used = bins.filter(b => b.n);
  const gap = used.length ? Math.round((used.reduce((a, b) => a + b.n * Math.abs(b.announced - b.observed), 0) / used.reduce((a, b) => a + b.n, 0)) * 10) / 10 : null;
  const coarse = cmp.filter(r => r.result === "coarser");
  const byBranch = new Map();
  for (const r of cmp) {
    const k = r.branch || "—";
    if (!byBranch.has(k)) byBranch.set(k, []);
    byBranch.get(k).push(r);
  }
  return {
    selected: rows.length, compared: cmp.length, excluded: counts.na, counts,
    note: note(cmp), noteSnp: note(snp), snp: snp.length, noteFresh: note(fresh), fresh: fresh.length, trained: cmp.length - fresh.length,
    lineage: pct(cmp.filter(right).length, cmp.length), errors: pct(counts.wrong, cmp.length), undetermined: pct(counts.undet, cmp.length),
    precision: coarse.length ? Math.round((coarse.reduce((a, r) => a + r.points, 0) / coarse.length) * 1000) / 10 : null,
    calibration: { bins, gap },
    byBranch: [...byBranch].map(([name, xs]) => ({ name, n: xs.length, note: note(xs), wrong: xs.filter(r => r.result === "wrong").length, undet: xs.filter(r => r.result === "undet").length }))
      .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)),
  };
}

/** reproducible random sample: the n kits with the smallest hash of « seed:id » */
export function sample(ids, n, seed) {
  if (!(n > 0) || n >= ids.length) return ids;
  const h = s => { let x = 2166136261; for (const c of String(s)) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619); } return x >>> 0; };
  return ids.map(id => ({ id, k: h(`${seed}:${id}`) })).sort((a, b) => a.k - b.k || a.id - b.id).slice(0, n).map(x => x.id).sort((a, b) => a - b);
}
