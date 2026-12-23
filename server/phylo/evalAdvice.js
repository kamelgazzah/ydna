// V0.8.130 — after an evaluation of the predictor: how far the prediction is reliable for each final branch, and what to
// add to the data to do better. Rules only (no AI), computed when asked, from the data as they are now (kits and their
// STR values, as a new build would read them) and from the results of the evaluation. Administrators only; nothing is
// published; counts only (no kit, no name, no STR value leaves this file).
//
// « Different haplotypes »: two kits are the same haplotype when they have the same values on the core markers of the
// zone (markers present in at least 80 % of its kits; a missing value counts as « ? »). Identical haplotypes (often one
// family) teach the predictor nothing more: reliability is counted in different haplotypes, not in kits.
// A branch X is reliable when it has at least minDistinct different haplotypes under it AND, when the evaluation has at
// least minEval kits recorded under X, at least minLineage % of them are predicted on the right line down to X (the
// predicted branch is X or below X on the kit's line… or below X on another line: X itself was reached).

import { normValue } from "../../shared/predict.js";

export const ADVICE = Object.freeze({ minDistinct: 10, minLineage: 85, minEval: 5, solid: 20, confused: 3, coreShare: 0.8, top: 40 });

const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
const BANDS = [[0, 24, "≤ 24"], [25, 36, "25–36"], [37, 66, "37–66"], [67, 110, "67–110"], [111, 1e9, "≥ 111"]];

/**
 * tree: { root, nodes: [{ id, name, parent }] }; kits: [{ values, label, nonZone }] (training set as of now);
 * evalKits: [{ truth, truthZone, predicted, predZone, exact, result, markers, declared }] (names); zone: the zone of the
 * evaluation; written: Map declared → { id } | { none } (resolution of the written haplogroups); calibration: bins of the
 * evaluation summary.
 * → { thresholds, core, totals, finals: [...], recs: [...], bands: [...] }
 */
export function advise({ tree, kits, evalKits = [], zone, written = new Map(), calibration = null }, o = ADVICE) {
  const byId = new Map(tree.nodes.map(n => [n.id, n])), byName = new Map(tree.nodes.map(n => [String(n.name).toLowerCase(), n]));
  const kids = new Map();
  for (const n of tree.nodes) if (byId.has(n.parent)) kids.set(n.parent, [...(kids.get(n.parent) || []), n.id]);
  const up = id => { const out = []; for (let x = id, i = 0; x != null && byId.has(x) && i < 1000; x = byId.get(x).parent, i++) out.push(x); return out; };
  const zk = kits.filter(k => !k.nonZone && k.label != null && byId.has(k.label));
  // core markers and signatures
  const seen = new Map();
  for (const k of zk) for (const [m, v] of Object.entries(k.values || {})) if (normValue(v) != null) seen.set(m, (seen.get(m) || 0) + 1);
  const core = [...seen].filter(([, n]) => n >= zk.length * o.coreShare).map(([m]) => m).sort();
  const sig = k => core.map(m => normValue(k.values?.[m]) ?? "?").join("|");
  const nKits = new Map(), sigs = new Map();
  for (const k of zk) { const s = sig(k); for (const x of up(k.label)) { nKits.set(x, (nKits.get(x) || 0) + 1); if (!sigs.has(x)) sigs.set(x, new Set()); sigs.get(x).add(s); } }
  const distinct = id => sigs.get(id)?.size || 0;
  // the evaluation, per branch: kits recorded under X, and those whose prediction reaches X
  const evN = new Map(), evOk = new Map();
  const node = name => (name ? byName.get(String(name).toLowerCase()) : null);
  const cmp = evalKits.filter(k => k.result !== "na");
  for (const k of cmp) {
    const t = k.truthZone === zone ? node(k.truth) : null;
    if (!t) continue;
    const p = k.predZone === zone ? node(k.predicted) : null, pUp = new Set(p ? up(p.id) : []);
    for (const x of up(t.id)) { evN.set(x, (evN.get(x) || 0) + 1); if (pUp.has(x)) evOk.set(x, (evOk.get(x) || 0) + 1); }
  }
  const measured = id => ((evN.get(id) || 0) >= o.minEval ? pct(evOk.get(id) || 0, evN.get(id)) : null);
  const reliable = id => distinct(id) >= o.minDistinct && (measured(id) == null || measured(id) >= o.minLineage);
  const cell = id => ({ id, name: byId.get(id).name, kits: nKits.get(id) || 0, distinct: distinct(id), eval: evN.get(id) || 0, lineage: measured(id), reliable: reliable(id) });
  // final branches: they hold kits, none of their children does
  const finals = [];
  for (const id of nKits.keys()) {
    if ((kids.get(id) || []).some(c => nKits.has(c))) continue;
    const line = up(id);                                                    // final … root
    const at = line.findIndex(reliable);
    const next = at > 0 ? line[at - 1] : at === -1 ? line[line.length - 1] : null;   // the level to reach next
    let todo;
    if (at === 0) todo = { kind: "done" };
    else {
      const c = cell(next), need = Math.max(0, o.minDistinct - c.distinct);
      todo = need > 0 ? { kind: "add", node: c, need } : { kind: "measured", node: c, need: Math.max(0, o.solid - c.distinct) };
    }
    finals.push({ final: cell(id), up: line.slice(1, 4).map(cell), depth: line.length - 1, reliableAt: at >= 0 ? { ...cell(line[at]), level: at } : null, todo });
  }
  finals.sort((a, b) => b.final.kits - a.final.kits || a.final.name.localeCompare(b.final.name));
  // recommendations
  const recs = [];
  // 1) branches to complete, grouped by the level to reach (one branch can open several final branches)
  const byNext = new Map();
  for (const f of finals) if (f.todo.kind !== "done") {
    const k = f.todo.node.id;
    if (!byNext.has(k)) byNext.set(k, { ...f.todo, finals: 0 });
    byNext.get(k).finals++;
  }
  for (const t of byNext.values()) {
    const n = byId.get(t.node.id), parent = byId.has(n.parent) ? cell(n.parent) : null;
    const bad = (evN.get(t.node.id) || 0) - (evOk.get(t.node.id) || 0);
    recs.push({ kind: t.kind === "add" ? "add" : "lineage", node: t.node, parent, need: t.need, finals: t.finals, bad, weight: bad * 10 + t.finals });
  }
  // 2) sister branches confused: for each wrong kit on another branch, the two children of the common ancestor
  const pairs = new Map();
  for (const k of cmp) {
    if (k.result !== "wrong" || k.truthZone !== zone || k.predZone !== zone) continue;
    const t = node(k.truth), p = node(k.predicted);
    if (!t || !p) continue;
    const tl = up(t.id).reverse(), pl = up(p.id).reverse();
    let i = 0;
    while (i < tl.length && i < pl.length && tl[i] === pl[i]) i++;
    if (i >= tl.length || i >= pl.length) continue;                         // one under the other: not two sisters
    const a = tl[i], b = pl[i], key = a < b ? `${a}:${b}` : `${b}:${a}`;
    if (!pairs.has(key)) pairs.set(key, { a: Math.min(a, b), b: Math.max(a, b), mrca: tl[i - 1], n: 0 });
    pairs.get(key).n++;
  }
  for (const x of pairs.values()) if (x.n >= o.confused) {
    const A = cell(x.a), B = cell(x.b);
    recs.push({ kind: "confused", a: A, b: B, mrca: x.mrca != null ? cell(x.mrca) : null, n: x.n, needA: Math.max(0, o.solid - A.distinct), needB: Math.max(0, o.solid - B.distinct), weight: x.n * 10 });
  }
  // 3) results by number of markers
  const bands = BANDS.map(([lo, hi, label]) => {
    const xs = cmp.filter(k => (k.markers || 0) >= lo && (k.markers || 0) <= hi);
    return { label, lo, hi, n: xs.length, wrong: pct(xs.filter(k => k.result === "wrong").length, xs.length),
             lineage: pct(xs.filter(k => ["exact", "finer", "coarser"].includes(k.result)).length, xs.length), undet: pct(xs.filter(k => k.result === "undet").length, xs.length) };
  });
  const rich = cmp.filter(k => (k.markers || 0) >= 67), richWrong = pct(rich.filter(k => k.result === "wrong").length, rich.length);
  for (const b of bands) if (b.hi < 67 && b.n >= 20 && rich.length >= 20 && b.wrong - richWrong >= 5 && b.wrong >= 2 * richWrong)
    recs.push({ kind: "panel", band: b, richWrong, richN: rich.length, weight: b.n * (b.wrong - richWrong) / 10 });
  // 4) written haplogroups unknown to the tree
  const unknown = new Map();
  for (const k of evalKits) { const w = k.declared && written.get(k.declared); if (w?.none === "unknown") unknown.set(k.declared, (unknown.get(k.declared) || 0) + 1); }
  if (unknown.size) recs.push({ kind: "unknown", writings: [...unknown].sort((a, b) => b[1] - a[1]).slice(0, 15), total: [...unknown.values()].reduce((a, b) => a + b, 0), count: unknown.size, weight: [...unknown.values()].reduce((a, b) => a + b, 0) * 5 });
  // 5) finer than a SNP test: the reference says X by SNP, the STR say lower
  const snp = cmp.filter(k => k.result === "wrong" && k.exact && k.truthZone === zone && k.predZone === zone && (() => { const t = node(k.truth), p = node(k.predicted); return t && p && t.id !== p.id && up(p.id).includes(t.id); })()).length;
  if (snp) recs.push({ kind: "snp", n: snp, weight: snp * 8 });
  // 6) announced percentages too optimistic
  for (const b of calibration?.bins || []) if (b.n >= 50 && b.announced != null && b.observed != null && b.announced - b.observed > 5)
    recs.push({ kind: "calibration", bin: b, weight: b.n * (b.announced - b.observed) / 10 });
  recs.sort((a, b) => b.weight - a.weight);
  return {
    thresholds: { minDistinct: o.minDistinct, minLineage: o.minLineage, minEval: o.minEval, solid: o.solid, confused: o.confused },
    core: core.length, totals: { kits: zk.length, distinct: distinct(tree.root), finals: finals.length, reliableFinals: finals.filter(f => f.todo.kind === "done").length },
    finals, recs: recs.slice(0, o.top).map(({ weight: _w, ...r }) => r), bands,
  };
}
