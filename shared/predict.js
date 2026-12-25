// SmartDNA — prediction of the Y haplogroup from Y-STR values (docs/PREDICTION_HAPLOGROUPES.md).
//
// Pure functions: no dependency, no network, no AI. The same file builds and evaluates a model in SmartDNA and predicts in
// any page or application (browser or Node):
//
//   import { predict } from "./predict.js";
//   const model = await (await fetch("predict-J2-v1.json")).json();
//   predict("13,24,14,10,11-14,12,12,12,13,13,29", model)   // values in FTDNA order, comma separated, empty = unknown
//   predict({ DYS393: "13", DYS390: "24", DYS385: "11-14" }, model)
//
// Method: for each branch of the « prediction area » (branches with at least minKits kits), the frequency of every value of
// every marker among the kits of the branch and its sub-branches (with a small smoothing, so an unseen value is not
// impossible). A haplotype is scored by Bayes' rule (product of the frequencies of its values, markers absent ignored),
// first « zone » (e.g. J2) against « not zone », then down the tree, child against child, while the confidence stays above
// minConfidence: the answer is « at least X » rather than a guessed deeper branch.

export const FORMAT = "smartdna-predict";
export const FORMAT_VERSION = 1;
export const DEFAULTS = Object.freeze({ minKits: 5, alpha: 0.5, minConfidence: 0.9, minMarkers: 8, snpWeight: 2, folds: 5, taus: [0.05, 0.1, 0.15, 0.25, 0.4, 0.6, 1],
                                        probableMin: 0.3, minLevelSteps: 300, areaBy: "haplotypes", coreShare: 0.8 });
// V0.8.136 — areaBy « haplotypes »: a branch enters the prediction area when it holds at least minKits DIFFERENT haplotypes
// (values on the markers most kits have: « core » markers, present in ≥ coreShare of the kits), not minKits kits: the
// relatives of one family who share a haplotype count once, and the depth follows what the data really tell apart.
// « kits » keeps the rule of the versions before V0.8.136.
// V0.8.118 — tau per level (params.tauLevels[level]: 0 = zone / not zone, 1 = choice among the children of the root, …; the
// last value serves the deeper levels), chosen by cross-validation level by level; « probable path » below the sure one.
const NON = "~";                                     // table of the kits outside the zone

const NUM = /^\d+(\.\d+)?(-\d+(\.\d+)?)*$/;
/** A value as the model stores it: « 11-14 » (copies sorted), « 13 »; null if not a number */
export function normValue(v) {
  const s = String(v ?? "").trim().replace(/\s+/g, "").replace(/[,/;]/g, "-");
  if (!NUM.test(s)) return null;
  return s.split("-").map(Number).sort((a, b) => a - b).map(String).join("-");
}

// V0.9.3 marker names typed without care: case, spaces, dashes and dots set aside, « Y- » optional (« dys389i » = DYS389I,
// « GATA-H4 » = Y-GATA-H4, « YCA-II » = YCAII)
const markerKey = m => String(m ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^Y(?=GATA|GGAAT|CAII)/, "");

/** { values: { marker: value }, ignored: [names not in the model] } from an object, from « DYS393=13, DYS390=24 », or from
 *  values in the order of the model (FTDNA). With a model, the names are those of the model (see markerKey); V0.9.3: in
 *  « DYS385=11,14 » the number alone after a comma continues the marker before it (11-14). */
export function parseHaplotypeReport(input, model) {
  const values = {}, ignored = [];
  const names = model?.markers || [];
  const byKey = new Map(names.map(m => [markerKey(m), m]));
  const nameOf = m => (names.length ? byKey.get(markerKey(m)) || null : m);
  const put = (m, v) => {
    const n = normValue(v);
    if (n == null) return null;
    const k = nameOf(m);
    if (!k) { ignored.push(String(m)); return null; }
    values[k] = n;
    return k;
  };
  if (input && typeof input === "object") {
    for (const [m, v] of Object.entries(input)) put(m, v);
    return { values, ignored };
  }
  const text = String(input ?? "").trim();
  if (/[=:]/.test(text)) {
    let last = null;
    for (const raw of text.split(/[;,\n\t]+/)) {
      const part = raw.trim();
      if (!part) continue;
      const i = part.search(/[=:]/);
      if (i < 0) {                                         // a number alone: one more copy of the marker before it
        const n = normValue(part);
        if (last && n != null) values[last] = normValue(`${values[last]}-${n}`);
        continue;
      }
      const m = part.slice(0, i).trim();
      last = m ? put(m, part.slice(i + 1)) : null;
    }
    return { values, ignored };
  }
  const order = model?.order || model?.markers || [];
  text.split(/[,;\t\n]/).forEach((v, i) => { const n = normValue(v); if (n != null && order[i]) values[order[i]] = n; });
  return { values, ignored };
}

/** { marker: value } (parseHaplotypeReport without the names set aside) */
export function parseHaplotype(input, model) {
  return parseHaplotypeReport(input, model).values;
}

// ---------------------------------------------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------------------------------------------
/**
 * kits: [{ values: { marker: value }, label: nodeId | null, exact: boolean, nonZone: boolean, group: string }]
 *   label = the branch the kit is known to be at (or below, unless exact = position final by a SNP test);
 *   nonZone = the kit is known to be outside the zone (another haplogroup).
 * tree: { root: id, nodes: [{ id, name, parent }] } — the tree of the zone (e.g. YFull J2).
 * options: minKits, alpha, minConfidence, minMarkers, snpWeight, tau, order (markers in FTDNA order), zone, version, date…
 */
export function buildModel(kits, tree, options = {}) {
  const o = { ...DEFAULTS, tau: 1, ...options };
  const T = treeIndex(tree);
  const zone = kits.filter(k => k.label != null && T.nodes.has(k.label)), non = kits.filter(k => k.nonZone && k.label == null);
  const byHap = o.areaBy !== "kits", core = byHap ? coreMarkers(zone, o.coreShare) : [];
  const count = new Map(), haps = new Map();                     // kits (not weights) and different haplotypes under each branch
  for (const k of zone) {
    k._up = T.up(k.label);
    if (byHap) k._key = hapKey(k.values, core);
    for (const x of k._up) {
      count.set(x, (count.get(x) || 0) + 1);
      if (byHap) { if (!haps.has(x)) haps.set(x, new Set()); haps.get(x).add(k._key); }
    }
  }
  const sizeOf = id => (byHap ? haps.get(id)?.size || 0 : count.get(id) || 0);     // what the ≥ minKits rule counts
  if (sizeOf(T.root) < o.minKits) throw new Error(`Moins de ${o.minKits} ${byHap ? "haplotypes différents" : "kits"} dans la zone : pas de modèle possible`);
  const area = new Set([...count.keys()].filter(id => sizeOf(id) >= o.minKits));
  const kidsIn = id => (T.kids.get(id) || []).filter(c => area.has(c));
  // « rest » of a branch N: kits under N that are in none of its area sub-branches (small branches merged into N, or kits
  // placed exactly at N by a SNP test); a kit only « at least N » (not refined) teaches nothing about N's children
  const restOf = (k, i) => { const next = k._up[i - 1]; return next === undefined ? k.exact : !area.has(next); };
  const restCount = new Map(), restHaps = new Map();
  for (const k of zone) k._up.forEach((x, i) => {
    if (!(area.has(x) && kidsIn(x).length && restOf(k, i))) return;
    if (byHap) { if (!restHaps.has(x)) restHaps.set(x, new Set()); restHaps.get(x).add(k._key); restCount.set(x, restHaps.get(x).size); }
    else restCount.set(x, (restCount.get(x) || 0) + 1);
  });
  const tables = {};
  const table = key => (tables[key] ||= { n: 0, m: {}, v: {} });
  const add = (key, k) => {
    const t = table(key), w = k.exact ? o.snpWeight : 1;
    t.n += w;
    for (const [m, val] of Object.entries(k.values)) {
      const v = normValue(val);
      if (v == null) continue;
      t.m[m] = (t.m[m] || 0) + w;
      if (o.maps) { const x = (t.v[m] ||= new Map()); x.set(v, (x.get(v) || 0) + w); }      // V0.8.136 see valueCount
      else (t.v[m] ||= {})[v] = (t.v[m][v] || 0) + w;
    }
  };
  const progress = typeof o.onProgress === "function" ? o.onProgress : () => {};
  const every = Math.max(1, Math.floor(zone.length / 20));
  for (const [j, k] of zone.entries()) { if (j % every === 0) progress((j / zone.length) * 0.6, "model"); k._up.forEach((x, i) => {
    if (!area.has(x)) return;
    add(String(x), k);
    if ((restCount.get(x) || 0) >= o.minKits && restOf(k, i)) add(`${x}*`, k);
  }); }
  for (const k of non) add(NON, k);
  for (const t of Object.values(tables)) for (const m of Object.keys(t.m)) if (t.m[m] === t.n) delete t.m[m];
  // markers: those seen, in the given order (FTDNA), then the others; distinct values per marker (smoothing)
  const seen = new Map();
  for (const k of [...zone, ...non]) for (const [m, val] of Object.entries(k.values)) {
    const v = normValue(val);
    if (v == null) continue;
    if (!seen.has(m)) seen.set(m, new Set());
    seen.get(m).add(v);
  }
  const order = [...(o.order || []).filter(m => seen.has(m)), ...[...seen.keys()].filter(m => !(o.order || []).includes(m)).sort()];
  const nodes = [...area].map(id => {
    const n = T.nodes.get(id);
    return { id, name: n.name, parent: area.has(n.parent) ? n.parent : null, n: count.get(id), ...(byHap ? { h: haps.get(id).size } : {}), kids: kidsIn(id),
             rest: (restCount.get(id) || 0) >= o.minKits && kidsIn(id).length > 0 };
  });
  const model = {
    format: FORMAT, formatVersion: FORMAT_VERSION, zone: o.zone || T.nodes.get(T.root).name, version: o.version ?? null, date: o.date || null,
    root: T.root, markers: order, order: o.order || order, values: Object.fromEntries(order.map(m => [m, seen.get(m).size])),
    params: { minKits: o.minKits, alpha: o.alpha, tau: o.tau, ...(o.tauLevels?.length ? { tauLevels: o.tauLevels } : {}),
              ...(o.tauGroups && Object.keys(o.tauGroups).length ? { tauGroups: o.tauGroups } : {}), minConfidence: o.minConfidence,
              probableMin: o.probableMin, minMarkers: o.minMarkers, snpWeight: o.snpWeight, ood: null, areaBy: byHap ? "haplotypes" : "kits", ...(byHap ? { core } : {}) },
    stats: { haplotypes: zone.length + non.length, zoneKits: zone.length, snpTested: zone.filter(k => k.exact).length, nonZone: non.length,
             branches: area.size, markers: order.length, ...(byHap ? { distinct: haps.get(T.root)?.size || 0 } : {}) },
    nodes, tables,
  };
  // V0.8.136 « Y entier » (the whole YFull tree): links = { zone: branch of this tree where the model of that zone starts }
  if (o.whole) { model.whole = true; model.links = o.links || {}; }
  // « indéterminé »: a haplotype whose values are far less likely than those of almost every kit used (1st percentile of
  // the mean log-probability per marker of the kits, each under its own side: zone or not zone)
  const idx = indexOf(model);
  if (o.ood === false) { for (const k of zone) { delete k._up; delete k._key; } return model; }
  const scores = [], all = [...zone, ...non], step = Math.max(1, Math.floor(all.length / 20));
  for (const [i, k] of all.entries()) {
    if (i % step === 0) progress(0.6 + (i / all.length) * 0.4, "model");
    const hap = parseHaplotype(k.values), marks = model.markers.filter(m => hap[m] != null);
    if (marks.length < o.minMarkers) continue;
    scores.push(loglik(model, idx, k.nonZone ? NON : String(T.root), hap, marks) / marks.length);
  }
  scores.sort((a, b) => a - b);
  model.params.ood = scores.length ? Math.round(scores[Math.floor(scores.length * 0.01)] * 1000) / 1000 : null;
  for (const k of zone) { delete k._up; delete k._key; }
  return model;
}

/** V0.8.136 the « core » markers: present in at least share of the kits (at least 8; else the 12 most frequent) */
export function coreMarkers(kits, share = DEFAULTS.coreShare) {
  const per = new Map();
  for (const k of kits) for (const [m, v] of Object.entries(k.values || {})) if (normValue(v) != null) per.set(m, (per.get(m) || 0) + 1);
  const all = [...per].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const core = all.filter(([, n]) => n >= share * kits.length).map(([m]) => m);
  return (core.length >= 8 ? core : all.slice(0, 12).map(([m]) => m)).sort();
}
/** the haplotype of a kit on the core markers (an absent value is part of it): two kits with the same key count once */
export const hapKey = (values, core) => core.map(m => normValue(values?.[m]) ?? "").join("|");

function treeIndex(tree) {
  const nodes = new Map(tree.nodes.map(n => [n.id, n])), kids = new Map();
  for (const n of tree.nodes) if (nodes.has(n.parent)) { if (!kids.has(n.parent)) kids.set(n.parent, []); kids.get(n.parent).push(n.id); }
  const up = id => { const out = []; for (let x = id, i = 0; x != null && nodes.has(x) && i < 1000; x = nodes.get(x).parent, i++) out.push(x); return out; };
  return { root: tree.root, nodes, kids, up };
}

/** V0.8.136 the major haplogroups as YFull names them (A00, A0-T, A0, A1, B…T, with one digit: J2, R1, I2…) */
export const MAJOR = /^(A00|A0-T|A0|A1[ab]?|[B-T]\d?)$/;
/** V0.9.7 the FTDNA tree names its branches « letter-SNP » (J-M172): the defining SNP of the major haplogroups with a digit */
export const MAJOR_SNP = Object.freeze({ "C-F3393": "C1", "C-M217": "C2", "E-P147": "E1", "E-M75": "E2", "G-M285": "G1", "G-P287": "G2",
                                         "I-M253": "I1", "I-M438": "I2", "I-P215": "I2", "J-M267": "J1", "J-M172": "J2", "O-F265": "O1", "O-M122": "O2",
                                         "R-M173": "R1", "R-M479": "R2", "T-L206": "T1" });
/** the major haplogroup a branch name stands for (YFull « J2 », FTDNA « J-M172 »), else null */
export const majorName = name => (MAJOR.test(name) ? name : MAJOR_SNP[name] || null);
const letterOf = name => /^([A-T][A-Z]*)-[A-Z]/.exec(name)?.[1] || null;           // « J » of « J-Z7706 », « IJ » of « IJ-M429 »
/** id → { id, name } of the nearest major haplogroup at or above the branch (the zone root when there is none, e.g.
 *  J-SK1382); T = treeIndex() or { root, nodes: Map }. V0.9.7: in a tree named « letter-SNP » (FTDNA), where the letter
 *  changes (B-M181 under A-…) a group of that letter starts (« B »), refined by MAJOR_SNP (J-M172 = J2) */
export function majorOf(T) {
  const memo = new Map(), root = T.nodes.get(T.root);
  const own = (id, n) => { const m = majorName(n.name); return m ? { id, name: m, letter: /^[A-T][A-Z]*/.exec(m)[0] } : null; };
  const rootG = (root && own(T.root, root)) || { id: T.root, name: root?.name ?? String(T.root), letter: root ? letterOf(root.name) : null };
  return id => {
    const chain = [];                                          // from the branch up to a known group (or the top)
    let x = id, g = null;
    for (let i = 0; x != null && i < 1000; i++) {
      if (memo.has(x)) { g = memo.get(x); break; }
      const n = T.nodes.get(x);
      if (!n) break;
      chain.push([x, n]);
      if (x === T.root) break;
      x = n.parent;
    }
    g ||= rootG;
    for (let i = chain.length - 1; i >= 0; i--) {              // down again: each branch inherits its parent's group
      const [cid, n] = chain[i];
      if (cid === T.root) { g = rootG; memo.set(cid, g); continue; }
      const mine = own(cid, n), letter = letterOf(n.name);
      if (mine) g = mine;
      else if (letter && g.letter !== letter) g = { id: cid, name: letter, letter };
      memo.set(cid, g);
    }
    return g;
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Predict
// ---------------------------------------------------------------------------------------------------------------
const cache = new WeakMap();
function indexOf(model) {
  if (!cache.has(model)) cache.set(model, { node: new Map(model.nodes.map(n => [n.id, n])) });
  return cache.get(model);
}
// kits of a table that have a value for marker m: written only when fewer than all the kits of the table (smaller file)
const nOf = (t, m) => (t.v[m] ? t.m?.[m] ?? t.n : 0);
// V0.8.136 the counts of a marker are an object { value: count } in a model file, or a Map in a model built with the option
// maps (fold models and the whole tree in the worker: an object keyed « 13 », « 14 » costs about 5 times more memory)
const valueCount = (t, m, v) => { const x = t.v[m]; return x ? (x instanceof Map ? x.get(v) : x[v]) || 0 : 0; };
/** JSON.stringify replacer of a model built with maps: the file has the same format as any other */
export const modelJson = (_k, v) => (v instanceof Map ? Object.fromEntries(v) : v);
function loglik(model, idx, key, hap, marks) {
  const t = model.tables[key], a = model.params.alpha;
  let s = 0;
  for (const m of marks) {
    const c = valueCount(t, m, hap[m]), n = nOf(t, m);
    s += Math.log(c + a) - Math.log(n + a * ((model.values[m] || 0) + 1));
  }
  return s;
}
function decide(model, idx, keys, hap, marks, tau) {
  const total = keys.reduce((a, k) => a + model.tables[k].n, 0);
  const sc = keys.map(k => ({ key: k, ll: loglik(model, idx, k, hap, marks) }));
  for (const x of sc) x.score = Math.log((model.tables[x.key].n + 1) / (total + keys.length)) + tau * x.ll;
  const mx = Math.max(...sc.map(x => x.score));
  const z = sc.reduce((a, x) => a + Math.exp(x.score - mx), 0);
  for (const x of sc) x.p = Math.exp(x.score - mx) / z;
  return sc.sort((a, b) => b.p - a.p);
}
const nodeOfKey = (idx, key) => idx.node.get(Number(String(key).replace("*", ""))) || idx.node.get(String(key).replace("*", ""));
function reasons(model, a, b, hap, marks) {
  if (!a || !b) return [];
  const ta = model.tables[a.key], tb = model.tables[b.key], al = model.params.alpha;
  const lp = (t, m) => Math.log(valueCount(t, m, hap[m]) + al) - Math.log(nOf(t, m) + al * ((model.values[m] || 0) + 1));
  return marks.map(m => ({ marker: m, value: hap[m], weight: Math.round((lp(ta, m) - lp(tb, m)) * 100) / 100 }))
    .filter(r => r.weight > 0).sort((x, y) => y.weight - x.weight).slice(0, 5);
}

/**
 * → { status: "ok" | "few" (too few markers) | "unknown" (far from every kit used), inZone, pZone,
 *     path: [{ id, name, p, cum }] (root first; cum = confidence of the whole path), best: { id, name, cum, rest },
 *     alternatives: [{ id, name, p, rest }] (where the descent stopped), reasons: [{ marker, value, weight }],
 *     compared, model: { zone, version, date } }
 * best.rest = true: « X, but none of its sub-branches known to the model » (small branches, or X itself).
 */
/** tau of a decision at this level: options.tau forces one value for every level (evaluation); else params.tauLevels, the last
 *  value serving the deeper levels; else the single params.tau (versions before V0.8.118) */
export function tauAt(model, options, level, node) {
  if (options?.tau != null) return options.tau;
  // V0.9.7 the tau of the major haplogroup of the branch, at its depth below that haplogroup (« autonomous » predictor)
  const G = options?.tauGroups !== undefined ? options.tauGroups : model.params.tauGroups;
  if (G && node != null) { const g = groupTau(model, G, node); if (g) return g.taus[Math.min(g.r, g.taus.length - 1)]; }
  const L = options?.tauLevels || model.params.tauLevels;
  return L?.length ? L[Math.min(level, L.length - 1)] : model.params.tau;
}
/** V0.9.7 params.tauGroups = { name: { root: branch id, taus: [tau at depth 0 below the root, 1, …] } } (the groups with enough
 *  decisions at the evaluation): the group of a branch = the nearest root at or above it; r = levels below that root */
const groupCache = new WeakMap();
export function groupTau(model, G, node) {
  if (!groupCache.has(G)) groupCache.set(G, new WeakMap());
  const per = groupCache.get(G);
  if (!per.has(model)) per.set(model, { roots: new Map(Object.entries(G).map(([name, g]) => [String(g.root), { name, taus: g.taus }])), memo: new Map() });
  const c = per.get(model), key = String(node);
  if (c.memo.has(key)) return c.memo.get(key);
  const idx = indexOf(model);
  let x = idx.node.get(node) ?? idx.node.get(Number(node)), r = 0, out = null;
  for (let i = 0; x && i < 1000; i++, r++) {
    const g = c.roots.get(String(x.id));
    if (g) { out = g.taus.length ? { name: g.name, taus: g.taus, r } : null; break; }      // a group without values: tau per level
    x = x.parent != null ? idx.node.get(x.parent) : null;
  }
  c.memo.set(key, out);
  return out;
}
const classesOf = (model, idx, d, rootKey) => d.slice(0, 6).map(x => {
  if (x.key === NON) return { key: x.key, id: null, name: null, non: true, p: x.p };
  const nd = nodeOfKey(idx, x.key);
  return { key: x.key, id: nd?.id ?? null, name: nd?.name ?? String(x.key), rest: x.key.endsWith("*"), zone: x.key === rootKey, p: x.p };
});

/**
 * V0.8.118: also steps: [{ node (null = zone / not zone), level, certain, chosen (key), classes: [{ key, id, name, p, rest }] }]
 * (the choices at every level, for the charts) and probable: [{ id, name, p, cum, rest }] — below the sure path, the most
 * likely branch level after level while it is more likely than its sisters (p ≥ 50 %) and the whole path keeps at least
 * params.probableMin (30 %): « probably X », never given as sure.
 */
export function predict(input, model, options = {}) {
  const p = { ...model.params, ...options };
  const idx = indexOf(model);
  const hap = parseHaplotype(input, model);
  const marks = model.markers.filter(m => hap[m] != null);
  const out = { status: "ok", compared: marks.length, model: { zone: model.zone, version: model.version, date: model.date } };
  if (marks.length < p.minMarkers) return { ...out, status: "few", inZone: null, path: [], best: null, alternatives: [], probable: [], steps: [], reasons: [] };
  const rootKey = String(model.root), hasNon = Boolean(model.tables[NON]);
  const trace = [];
  if (p.ood != null) {
    const m = Math.max(loglik(model, idx, rootKey, hap, marks), hasNon ? loglik(model, idx, NON, hap, marks) : -Infinity) / marks.length;
    if (m < p.ood) return { ...out, status: "unknown", inZone: null, path: [], best: null, alternatives: [], probable: [], steps: [], reasons: [] };
  }
  let pZone = 1, why = [];
  const steps = [];
  if (options.zoneStep) {
    // V0.8.119: the zone was chosen by the « aiguillage » (router): its step replaces the zone / not zone one
    pZone = options.zoneStep.p;
    steps.push({ node: null, level: 0, certain: pZone >= p.minConfidence, router: true, chosen: options.zoneStep.chosen, classes: options.zoneStep.classes });
  } else if (hasNon) {
    const d = decide(model, idx, [rootKey, NON], hap, marks, tauAt(model, options, 0));
    pZone = d.find(x => x.key === rootKey).p;
    trace.push({ node: null, classes: d.map(x => ({ key: x.key, p: x.p })) });
    steps.push({ node: null, level: 0, certain: true, chosen: d[0].key, classes: classesOf(model, idx, d, rootKey) });
    why = reasons(model, d[0], d[1], hap, marks);
    if (pZone < 0.5) return { ...out, inZone: false, pZone, path: [], best: null, alternatives: [], probable: [], steps, reasons: why, ...(p.trace ? { trace } : {}) };
  }
  const root = idx.node.get(model.root);
  const path = [{ id: root.id, name: root.name, p: pZone, cum: pZone }];
  let n = root, cum = pZone, rest = false, alternatives = [], level = 1, stopped = null;
  while (n.kids.length) {
    const keys = [...n.kids.map(String), ...(n.rest ? [`${n.id}*`] : [])];
    const d = decide(model, idx, keys, hap, marks, tauAt(model, options, level, n.id));
    trace.push({ node: n.id, classes: d.map(x => ({ key: x.key, p: x.p })) });
    const b = d[0];
    alternatives = d.slice(0, 3).map(x => { const nd = nodeOfKey(idx, x.key); return { id: nd.id, name: nd.name, p: x.p, rest: x.key.endsWith("*") }; });
    if (cum * b.p < p.minConfidence) { stopped = { d, level }; break; }
    // V0.8.136 a branch with one sub-branch known to the model (common in the whole tree: A0-T › A1 › …) is a step of the
    // path, not a choice: no chart line for it
    if (d.length > 1) steps.push({ node: n.id, level, certain: true, chosen: b.key, classes: classesOf(model, idx, d, rootKey) });
    cum *= b.p;
    if (d[1]) why = reasons(model, b, d[1], hap, marks);
    if (b.key.endsWith("*")) { rest = true; path[path.length - 1] = { ...path[path.length - 1], cum }; alternatives = []; break; }
    n = idx.node.get(Number(b.key)) || idx.node.get(b.key);
    path.push({ id: n.id, name: n.name, p: b.p, cum });
    alternatives = [];
    level++;
  }
  // probable path: from where the sure descent stopped, the most likely child while it beats its sisters and the whole path
  // keeps at least probableMin
  const probable = [];
  if (stopped) {
    let d = stopped.d, lv = stopped.level, pc = cum, at = n;
    for (let i = 0; i < 100; i++) {
      const b = d[0];
      if (b.p < 0.5 || pc * b.p < (p.probableMin ?? DEFAULTS.probableMin)) break;
      if (d.length > 1) steps.push({ node: at.id, level: lv, certain: false, chosen: b.key, classes: classesOf(model, idx, d, rootKey) });
      pc *= b.p;
      const nd = nodeOfKey(idx, b.key);
      if (b.key.endsWith("*")) { probable.push({ id: nd.id, name: nd.name, p: b.p, cum: pc, rest: true }); break; }
      probable.push({ id: nd.id, name: nd.name, p: b.p, cum: pc, rest: false });
      at = nd; lv++;
      if (!at.kids.length) break;
      d = decide(model, idx, [...at.kids.map(String), ...(at.rest ? [`${at.id}*`] : [])], hap, marks, tauAt(model, options, lv, at.id));
    }
    // the choice where the descent stopped stays visible in the charts even when no probable step follows
    if (!probable.length) steps.push({ node: n.id, level: stopped.level, certain: false, chosen: stopped.d[0].key, classes: classesOf(model, idx, stopped.d, rootKey) });
  }
  const last = path[path.length - 1];
  return { ...out, inZone: true, pZone, path, best: { id: last.id, name: last.name, cum: last.cum, rest }, alternatives, probable, steps, reasons: why,
           ...(p.trace ? { trace } : {}) };
}

// ---------------------------------------------------------------------------------------------------------------
// Evaluate: cross-validation by group (family / project): each kit is predicted by a model built without its group, so the
// near-identical haplotypes of one family do not inflate the scores. The smoothing temperature tau is chosen here.
// ---------------------------------------------------------------------------------------------------------------
const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

/** The decisions a test kit's truth is known for, each with the log-likelihood of every class (tau not applied yet): the
 *  zone / not zone choice (level 0), then down the kit's own line (« teacher forcing »: each level is judged on its own) */
function knownDecisions(k, model, idx, T, depthOf, minMarkers, groupAt) {
  const hap = parseHaplotype(k.values), marks = model.markers.filter(m => hap[m] != null);
  if (marks.length < minMarkers) return [];
  const rootKey = String(model.root), out = [];
  // V0.8.136 compact (typed arrays): the whole tree gives hundreds of thousands of decisions
  const one = (keys, truth, level, node) => {
    const total = keys.reduce((a, x) => a + model.tables[x].n, 0);
    const p = new Float64Array(keys.length), l = new Float64Array(keys.length);
    keys.forEach((x, i) => { p[i] = Math.log((model.tables[x].n + 1) / (total + keys.length)); l[i] = loglik(model, idx, x, hap, marks); });
    // V0.9.7 g = major haplogroup of the branch where the choice is made, r = its depth below that haplogroup
    const g = node != null && groupAt ? groupAt(node) : null;
    out.push({ level, t: keys.indexOf(truth), p, l, g: g ? g.name : null, gid: g ? g.id : null, r: g ? g.r : 0 });
  };
  if (model.tables[NON]) one([rootKey, NON], k.nonZone ? NON : rootKey, 0);
  if (k.nonZone) return out;
  const path = k._path || [];
  for (let i = 0; i < path.length; i++) {
    const nd = idx.node.get(path[i]);
    if (!nd || !nd.kids.length) continue;
    const keys = [...nd.kids.map(String), ...(nd.rest ? [`${nd.id}*`] : [])];
    const next = path[i + 1];
    let truth = null;
    if (next !== undefined) truth = nd.kids.includes(next) ? String(next) : nd.rest ? `${nd.id}*` : null;
    else if (k.exact && nd.rest) truth = `${nd.id}*`;
    if (!truth) break;
    if (keys.length > 1) one(keys, truth, depthOf.get(nd.id) + 1, nd.id);      // V0.8.136 one class: no decision to learn from
    if (truth.endsWith("*")) break;
  }
  return out;
}
const softTrue = (dec, tau) => {
  let mx = -Infinity;
  for (let i = 0; i < dec.p.length; i++) mx = Math.max(mx, dec.p[i] + tau * dec.l[i]);
  let z = 0;
  for (let i = 0; i < dec.p.length; i++) z += Math.exp(dec.p[i] + tau * dec.l[i] - mx);
  return Math.exp(dec.p[dec.t] + tau * dec.l[dec.t] - mx) / z;
};

/** options.onProgress(fraction 0…1, step) is called along the way (folds, then the predictions of the test kits) */
export function evaluate(kits, tree, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const progress = typeof o.onProgress === "function" ? o.onProgress : () => {};
  const T = treeIndex(tree);
  const usable = kits.filter(k => (k.label != null && T.nodes.has(k.label)) || k.nonZone);
  for (const k of usable) k._path = k.label != null ? T.up(k.label).reverse() : null;      // root … label
  const fold = k => hash(k.group || k.id) % o.folds;
  // 1) per fold: a model without the fold, and the known decisions of its test kits (55 % of the work). V0.8.136: one model
  //    in memory at a time (the whole tree: ~2 000 branches per model); it is built again for step 3
  const folds = [], decisions = [], A = 0.55, major = majorOf(T), seenGroups = new Map();
  const foldModel = (f, train, at) => buildModel(train.map(k => ({ ...k })), tree, { ...o, tau: 1, tauLevels: null, tauGroups: null, maps: true, onProgress: at });
  for (let f = 0; f < o.folds; f++) {
    progress((f / o.folds) * A, "fold");
    const train = usable.filter(k => fold(k) !== f), test = usable.filter(k => fold(k) === f);
    if (!test.length) continue;
    let model;
    try { model = foldModel(f, train, x => progress(((f + 0.5 * x) / o.folds) * A, "fold")); } catch { continue; }
    const idx = indexOf(model);
    const depthOf = new Map();
    const walk = (id, d) => { depthOf.set(id, d); for (const c of idx.node.get(id)?.kids || []) walk(c, d + 1); };
    walk(model.root, 0);
    // V0.9.7 the major haplogroup of each branch (same rule as the final model: majorOf on the tree), depth below it
    const groupAt = id => { const g = major(id); return depthOf.has(g.id) ? { name: g.name, id: g.id, r: depthOf.get(id) - depthOf.get(g.id) } : null; };
    for (const n of model.nodes) { const g = major(n.id); if (!seenGroups.has(g.name)) seenGroups.set(g.name, g.id); }
    folds.push({ f, train, test });
    progress(((f + 0.5) / o.folds) * A, "fold");
    const every = Math.max(1, Math.floor(test.length / 10));
    for (const [i, k] of test.entries()) {
      if (i % every === 0) progress(((f + 0.5 + (0.5 * i) / test.length) / o.folds) * A, "fold");
      for (const d of knownDecisions(k, model, idx, T, depthOf, o.minMarkers, groupAt)) decisions.push(d);
    }
  }
  // 2) tau per level: the lowest logarithmic error of the known decisions of that level; a level with too few decisions
  //    keeps the tau of the level above (the last value serves every deeper level)
  const logloss = (list, tau) => (list.length ? list.reduce((a, d) => a - Math.log(Math.max(1e-9, softTrue(d, tau))), 0) / list.length : Infinity);
  const r3 = x => Math.round(x * 1000) / 1000;
  const taus = o.taus.map(tau => ({ tau, logloss: r3(logloss(decisions, tau)) }));
  const tauAll = taus.reduce((a, b) => (b.logloss < a.logloss ? b : a)).tau;
  const maxLevel = decisions.reduce((a, d) => Math.max(a, d.level), 0);
  const levels = [];
  const perLevel = new Map();
  for (const d of decisions) { if (!perLevel.has(d.level)) perLevel.set(d.level, []); perLevel.get(d.level).push(d); }
  for (let L = 0; L <= maxLevel; L++) {
    const list = perLevel.get(L) || [];
    // V0.8.136 a level without any choice (whole tree: ROOT › A0-T › … before the first split) takes the tau of the level
    // above (the overall one at the top); the first level with too few decisions ends the list
    if (!list.length) { levels.push({ level: L, n: 0, tau: levels.length ? levels[levels.length - 1].tau : tauAll, best: null, taus: [] }); continue; }
    if (list.length < o.minLevelSteps) break;
    const tried = o.taus.map(tau => ({ tau, logloss: r3(logloss(list, tau)) }));
    let tau = tried.reduce((a, b) => (b.logloss < a.logloss ? b : a)).tau;
    // never less braked than the level above: deeper choices rest on fewer, closer kits (families), a lone low error there
    // is noise more often than knowledge
    const above = levels.filter(x => x.n > 0).pop();
    if (o.monotone !== false && above) tau = Math.min(tau, above.tau);
    levels.push({ level: L, n: list.length, tau, best: tried.reduce((a, b) => (b.logloss < a.logloss ? b : a)).tau, taus: tried });
  }
  while (levels.length && levels[levels.length - 1].n === 0) levels.pop();      // no trailing level without decisions
  if (!levels.length) levels.push({ level: 0, n: decisions.length, tau: tauAll, taus });
  if (levels[0].level !== 0) levels.unshift({ level: 0, n: 0, tau: tauAll, taus: [] });
  const tauLevels = levels.map(x => x.tau);
  // 2b) V0.9.7 tau per major haplogroup and per depth below it (the same rules within each group): a wide model (the whole
  //     Y) brakes the choices of J2 as a model of J2 alone would, instead of with the tau of an absolute level shared by
  //     every haplogroup. A depth with too few decisions ends the list of its group (the last value serves deeper); a
  //     group without enough decisions at its first choice keeps the tau per level. o.tauGroups === false: per level only.
  const tauGroups = {}, groupLevels = [];
  if (o.tauGroups !== false) {
    const byG = new Map();
    for (const d of decisions) {
      if (d.g == null) continue;
      if (!byG.has(d.g)) byG.set(d.g, { root: d.gid, n: 0, at: new Map() });
      const e = byG.get(d.g);
      e.n++;
      if (!e.at.has(d.r)) e.at.set(d.r, []);
      e.at.get(d.r).push(d);
    }
    const minSteps = o.minGroupSteps ?? o.minLevelSteps;
    for (const [name, e] of [...byG].sort((a, b) => b[1].n - a[1].n)) {
      const rows = [], maxR = Math.max(...e.at.keys());
      for (let r = 0; r <= maxR; r++) {
        const list = e.at.get(r) || [];
        if (!list.length) { rows.push({ r, n: 0, tau: null }); continue; }     // no choice at that depth (one sub-branch)
        if (list.length < minSteps) break;
        const tried = o.taus.map(tau => ({ tau, logloss: r3(logloss(list, tau)) }));
        const best = tried.reduce((a, b) => (b.logloss < a.logloss ? b : a)).tau;
        const above = rows.filter(x => x.n > 0).pop();
        rows.push({ r, n: list.length, tau: o.monotone !== false && above ? Math.min(best, above.tau) : best, best });
      }
      while (rows.length && rows[rows.length - 1].n === 0) rows.pop();
      const first = rows.find(x => x.n > 0);
      // an empty depth (one class: the tau changes nothing there) takes the value of the depth above, or below at the top
      let prev = first ? first.tau : null;
      for (const x of rows) { if (x.tau == null) x.tau = prev; prev = x.tau; }
      // every group is kept, even without values: a branch of a small group inside a big one keeps the tau per level
      tauGroups[name] = { root: e.root, taus: first ? rows.map(x => x.tau) : [] };
      groupLevels.push({ name, n: e.n, levels: rows.map(({ r, n, tau, best }) => ({ r, n, tau, ...(best != null ? { best } : {}) })) });
    }
    // the groups of the model without any decision also stop the search of the group above (their branches: tau per level)
    for (const [name, id] of seenGroups) if (!tauGroups[name]) tauGroups[name] = { root: id, taus: [] };
  }
  const useGroups = Object.values(tauGroups).some(g => g.taus.length) ? tauGroups : null;
  decisions.length = 0; perLevel.clear();
  // 3) the predictions of the test kits with these taus (the report below), 55 → 100 %: each fold model built again
  const rows = [];
  folds.forEach(({ f, train, test }, i) => {
    progress(A + (i / folds.length) * (1 - A), "predict");
    const model = foldModel(f, train, x => progress(A + ((i + 0.4 * x) / folds.length) * (1 - A), "predict")), idx = indexOf(model);
    const every = Math.max(1, Math.floor(test.length / 10));
    for (const [j, k] of test.entries()) {
      if (j % every === 0) progress(A + ((i + 0.4 + (0.6 * j) / test.length) / folds.length) * (1 - A), "predict");
      rows.push(score(k, predict(k.values, model, { tauLevels, tauGroups: useGroups, trace: true }), model, idx, T));
    }
  });
  progress(1, "predict");
  const best = { tau: tauAll };
  const zoneRows = rows.filter(r => r.zone), nonRows = rows.filter(r => !r.zone);
  const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
  const okRows = zoneRows.filter(r => r.status === "ok");
  const steps = rows.flatMap(r => r.steps);
  const BINS = [[0.5, 0.7], [0.7, 0.9], [0.9, 0.99], [0.99, 1.01]];
  const calibration = BINS.map(([lo, hi]) => {
    const s = steps.filter(x => x.pBest >= lo && x.pBest < hi);
    return { bin: `${Math.round(lo * 100)}–${Math.min(100, Math.round(hi * 100))} %`, n: s.length, meanP: s.length ? Math.round((s.reduce((a, x) => a + x.pBest, 0) / s.length) * 1000) / 10 : null,
             right: pct(s.filter(x => x.right).length, s.length) };
  });
  // per branch: share of its kits for which the prediction reaches it (or deeper, on the same line)
  const byNode = new Map();
  for (const r of zoneRows) for (const id of r.path) {
    if (!byNode.has(id)) byNode.set(id, { n: 0, reach: 0 });
    const b = byNode.get(id); b.n++; if (r.reached.has(id)) b.reach++;
  }
  const branches = [...byNode].filter(([, b]) => b.n >= 20).map(([id, b]) => ({ id, name: T.nodes.get(id)?.name, depth: T.up(id).length - 1, n: b.n, reach: pct(b.reach, b.n) }))
    .sort((a, b) => a.depth - b.depth || b.n - a.n).slice(0, 60);
  // V0.8.136 per major haplogroup (J2, R1, E…, or the zone itself): the same measures, for the coverage document
  const byGroup = new Map();
  for (const r of zoneRows) {
    const g = major(r.label);
    if (!byGroup.has(g.name)) byGroup.set(g.name, { name: g.name, id: g.id, depth0: T.up(g.id).length - 1, rows: [] });
    byGroup.get(g.name).rows.push(r);
  }
  const groups = [...byGroup.values()].map(g => {
    const ok = g.rows.filter(r => r.status === "ok");
    return { name: g.name, id: g.id, n: g.rows.length, consistent: pct(ok.filter(r => r.consistent).length, g.rows.length), precise: pct(ok.filter(r => r.precise).length, g.rows.length),
             meanDepth: ok.length ? Math.round((ok.reduce((a, r) => a + Math.max(0, r.depth - g.depth0), 0) / ok.length) * 10) / 10 : null };
  }).sort((a, b) => b.n - a.n);
  // V0.9.7 « Y entier »: the same measures for the kits under the branch where each zone model starts (links), depth counted
  // from that branch: what the zone model in service reaches on its own kits (control of equal precision)
  const links = {};
  for (const [z, id] of Object.entries(o.links || {})) {
    if (!T.nodes.has(id)) continue;
    const depth0 = T.up(id).length - 1, list = zoneRows.filter(r => r.path.includes(id)), ok = list.filter(r => r.status === "ok");
    if (!list.length) continue;
    links[z] = { id, n: list.length, reach: pct(list.filter(r => r.reached.has(id)).length, list.length),
                 consistent: pct(ok.filter(r => r.consistent).length, list.length), precise: pct(ok.filter(r => r.precise).length, list.length),
                 meanDepth: ok.length ? Math.round((ok.reduce((a, r) => a + Math.max(0, r.depth - depth0), 0) / ok.length) * 10) / 10 : null };
  }
  for (const k of usable) delete k._path;
  return {
    folds: o.folds, tau: best.tau, taus, tauLevels, levels,
    ...(useGroups ? { tauGroups: useGroups, groupLevels } : {}),
    ...(Object.keys(links).length ? { links } : {}),
    tested: rows.length,
    root: { n: rows.filter(r => r.status === "ok" && r.rootKnown).length, right: pct(rows.filter(r => r.rootRight).length, rows.filter(r => r.status === "ok" && r.rootKnown).length) },
    zone: { n: zoneRows.length, consistent: pct(okRows.filter(r => r.consistent).length, zoneRows.length), wrong: pct(okRows.filter(r => !r.consistent).length, zoneRows.length),
            precise: pct(okRows.filter(r => r.precise).length, zoneRows.length), few: pct(zoneRows.filter(r => r.status === "few").length, zoneRows.length),
            unknown: pct(zoneRows.filter(r => r.status === "unknown").length, zoneRows.length),
            meanDepth: okRows.length ? Math.round((okRows.reduce((a, r) => a + r.depth, 0) / okRows.length) * 10) / 10 : null },
    nonZone: { n: nonRows.length, right: pct(nonRows.filter(r => r.status === "ok" && r.rootRight).length, nonRows.length) },
    calibration, branches, groups,
  };
}

/** one kit of a test fold: was the zone right, is the branch found on the kit's line, how deep, and every step's confidence */
function score(k, r, model, idx, T) {
  const zone = !k.nonZone, path = k._path || [];
  const row = { zone, status: r.status, steps: [], path, reached: new Set(), rootKnown: true, label: k.label };
  if (r.status !== "ok") return row;
  row.rootRight = r.inZone === zone;
  const t0 = r.trace?.[0];
  if (t0 && t0.node === null) {
    const pz = t0.classes.find(c => c.key === String(model.root))?.p ?? 1;
    row.steps.push({ pBest: Math.max(pz, 1 - pz), right: (pz >= 0.5) === zone, pTrue: zone ? pz : 1 - pz });
  }
  if (!zone || !r.inZone) { row.consistent = false; row.depth = 0; return row; }
  // steps down the tree where the truth is known: the kit's label is under one child (or is the rest of N)
  for (const s of r.trace.filter(x => x.node !== null && x.classes.length > 1)) {     // V0.8.136 a single class is no choice
    const i = path.indexOf(s.node);
    if (i < 0) break;
    const next = path[i + 1];
    let truth = null;
    if (next !== undefined) truth = idx.node.get(next) && idx.node.get(s.node).kids.includes(next) ? String(next) : s.classes.some(c => c.key === `${s.node}*`) ? `${s.node}*` : null;
    else if (k.exact && s.classes.some(c => c.key === `${s.node}*`)) truth = `${s.node}*`;
    if (!truth) continue;
    row.steps.push({ pBest: s.classes[0].p, right: s.classes[0].key === truth, pTrue: s.classes.find(c => c.key === truth)?.p ?? 1e-9 });
  }
  const pred = r.best.id, predUp = T.up(pred);                     // pred … root
  for (const id of predUp) row.reached.add(id);
  const onLine = path.includes(pred);                              // the prediction is the label or one of its ancestors
  const below = predUp.includes(k.label) && pred !== k.label;      // deeper than the label: right only if the label was « at least »
  let consistent = onLine || (below && !k.exact);
  // « X, none of its known sub-branches » while the kit is in one of them: wrong
  if (consistent && r.best.rest) { const i = path.indexOf(pred), next = path[i + 1]; if (next !== undefined && idx.node.get(pred)?.kids.includes(next)) consistent = false; }
  row.consistent = consistent;
  row.precise = consistent && (pred === k.label || (below && !k.exact));
  row.depth = predUp.length - 1;
  return row;
}

// ---------------------------------------------------------------------------------------------------------------
// V0.8.120 — prerequisites checked before a build (on the training set) and controls before a version goes into service
// (on its evaluation). « block » = the build is refused (a trial build stays possible but can never go into service);
// « warn » = shown, not blocking; « info » = for reading. Thresholds decided on 2026-12-22 (docs/PREDICTION_HAPLOGROUPES.md).
// ---------------------------------------------------------------------------------------------------------------
export const PREREQ = Object.freeze({ zoneKits: 100, families: 20, maxFamily: 0.5, maxFamilyWarn: 0.2, rootBranches: 2, rootBranchKits: 5,
                                      coreMarkers: 12, coreShare: 0.8, nonZone: 50, snpPlaced: 30, conflicts: 0.05, medianValues: 25, solidKits: 20 });
export const CONTROLS = Object.freeze({ lineage: 85, zoneRight: 95, routerZone: 95, calibrationGap: 5, calibrationMin: 50, equalGap: 2 });
const r1 = x => Math.round(x * 10) / 10;

/**
 * kits, tree: as for buildModel; options.conflictCount = kits left out as incoherent; options.router = the tree is an aiguillage
 * → { ok (no « block » check fails), checks: [{ key, level: block|warn|info, ok, value, need }] }
 *   need: « ≥ 100 », « ≤ 50 % »… (the threshold, written for reading); value: the measure (a share is in %)
 */
export function prerequisites(kits, tree, options = {}) {
  const o = { ...PREREQ, ...options };
  const T = treeIndex(tree);
  const zone = kits.filter(k => k.label != null && T.nodes.has(k.label)), non = kits.filter(k => k.nonZone && k.label == null);
  const checks = [];
  const add = (key, level, ok, value, need) => checks.push({ key, level, ok: Boolean(ok), value, need });
  // 1) haplotypes of the zone
  add("zoneKits", "block", zone.length >= o.zoneKits, zone.length, `≥ ${o.zoneKits}`);
  // 2) independent families (the cross-validation folds by family: few families = few independent examples)
  const fam = new Map();
  for (const k of zone) { const g = String(k.group ?? k.id); fam.set(g, (fam.get(g) || 0) + 1); }
  add("families", "block", fam.size >= o.families, fam.size, `≥ ${o.families}`);
  const big = zone.length ? Math.max(0, ...fam.values()) / zone.length : 0;
  add("maxFamily", "block", big <= o.maxFamily, r1(big * 100), `≤ ${o.maxFamily * 100} %`);
  // 3) the first choice under the root needs at least two sub-branches with enough kits
  // V0.8.136 whole tree: the first branch where the kits split (ROOT › A0-T › … has one way down before the first choice)
  let start = T.root;
  if (o.whole) {
    const cnt = new Map();
    for (const k of zone) for (const x of T.up(k.label)) cnt.set(x, (cnt.get(x) || 0) + 1);
    for (let i = 0; i < 1000; i++) {
      const big = (T.kids.get(start) || []).filter(c => (cnt.get(c) || 0) >= o.rootBranchKits);
      if (big.length !== 1) break;
      start = big[0];
    }
  }
  const under = new Map();
  for (const k of zone) { const up = T.up(k.label), i = up.indexOf(start); if (i >= 1) { const c = up[i - 1]; under.set(c, (under.get(c) || 0) + 1); } }
  const rootB = [...under.values()].filter(n => n >= o.rootBranchKits).length;
  add("rootBranches", "block", rootB >= o.rootBranches, rootB, `≥ ${o.rootBranches}`);
  // 4) markers shared by most kits (12 = the Y-12 panel)
  const per = new Map(), counts = [];
  for (const k of zone) {
    let n = 0;
    for (const [m, v] of Object.entries(k.values || {})) if (normValue(v) != null) { per.set(m, (per.get(m) || 0) + 1); n++; }
    counts.push(n);
  }
  const core = [...per.values()].filter(n => zone.length && n >= o.coreShare * zone.length).length;
  add("coreMarkers", "block", core >= o.coreMarkers, core, `≥ ${o.coreMarkers}`);
  // warnings
  if (!o.router && !o.whole) {
    add("nonZone", "warn", non.length >= o.nonZone, non.length, `≥ ${o.nonZone}`);
    const snp = zone.filter(k => k.exact).length;
    add("snpPlaced", "warn", snp >= o.snpPlaced, snp, `≥ ${o.snpPlaced}`);
  }
  add("maxFamilyWarn", "warn", big <= o.maxFamilyWarn, r1(big * 100), `≤ ${o.maxFamilyWarn * 100} %`);
  const conf = Number(o.conflictCount) || 0, share = zone.length + conf ? conf / (zone.length + conf) : 0;
  add("conflicts", "warn", share <= o.conflicts, r1(share * 100), `≤ ${o.conflicts * 100} %`);
  counts.sort((a, b) => a - b);
  const median = counts.length ? (counts.length % 2 ? counts[(counts.length - 1) / 2] : (counts[counts.length / 2 - 1] + counts[counts.length / 2]) / 2) : 0;
  add("medianValues", "warn", median >= o.medianValues, median, `≥ ${o.medianValues}`);
  // info: branches the model can learn (≥ minKits) and those with a solid base (≥ 20 kits)
  const cnt = new Map();
  for (const k of zone) for (const x of T.up(k.label)) cnt.set(x, (cnt.get(x) || 0) + 1);
  const minKits = o.minKits ?? DEFAULTS.minKits;
  add("branchesSolid", "info", true, [...cnt.values()].filter(n => n >= o.solidKits).length, `≥ ${o.solidKits} kits`);
  add("branchesThin", "info", true, [...cnt.values()].filter(n => n >= minKits && n < o.solidKits).length, `${minKits}–${o.solidKits - 1} kits`);
  // V0.8.136 different haplotypes (core markers): what sets the depth of the prediction
  if ((o.areaBy ?? DEFAULTS.areaBy) !== "kits") {
    const core = coreMarkers(zone, o.coreShare ?? DEFAULTS.coreShare), haps = new Map();
    for (const k of zone) { const key = hapKey(k.values, core); for (const x of T.up(k.label)) { if (!haps.has(x)) haps.set(x, new Set()); haps.get(x).add(key); } }
    add("distinct", "info", true, haps.get(T.root)?.size || 0, `${core.length} STR`);
    add("branchesHap", "info", true, [...haps.values()].filter(s => s.size >= minKits).length, `≥ ${minKits}`);
  }
  return { ok: !checks.some(c => c.level === "block" && !c.ok), checks };
}

/** evaluation (evaluate()) → { ok, checks: [{ key, ok, value, need }] }: what a version must reach before going into service */
export function controls(ev, options = {}) {
  const o = { ...CONTROLS, ...options };
  const checks = [];
  const add = (key, ok, value, need) => checks.push({ key, ok: Boolean(ok), value, need });
  if (!ev) return { ok: false, checks };
  if (o.router) add("routerZone", (ev.zone?.consistent ?? 0) >= o.routerZone, ev.zone?.consistent ?? null, `≥ ${o.routerZone} %`);
  else {
    add("lineage", (ev.zone?.consistent ?? 0) >= o.lineage, ev.zone?.consistent ?? null, `≥ ${o.lineage} %`);
    add("zoneRight", (ev.root?.right ?? 0) >= o.zoneRight, ev.root?.right ?? null, `≥ ${o.zoneRight} %`);
  }
  // overconfidence: in a slice of at least calibrationMin steps, the announced mean must not exceed the share really right
  const bins = (ev.calibration || []).filter(c => c.n >= o.calibrationMin && c.meanP != null && c.right != null);
  const gap = bins.length ? r1(Math.max(...bins.map(c => c.meanP - c.right))) : null;
  add("calibration", gap == null || gap <= o.calibrationGap, gap, `≤ ${o.calibrationGap} pt`);
  return { ok: checks.every(c => c.ok), checks };
}

// ---------------------------------------------------------------------------------------------------------------
// V0.8.119 — « aiguillage » (router): which zone (J1, J2, E, R…) before the model of that zone. The router is a model of the
// same kind with one level: a root « Y » whose children are the zones that have a model in service, plus « other »
// (kits of another haplogroup). zoneTree() builds that tree; routedPredict() chains the router and the zone model.
// ---------------------------------------------------------------------------------------------------------------
export const ROUTER = "*", OTHER = "other";
/** the tree of a router: root 0 « Y », zones 1…n, « other » (id n + 1) */
export function routerTree(zones) {
  return { root: 0, nodes: [{ id: 0, name: "Y", parent: null }, ...zones.map((z, i) => ({ id: i + 1, name: z, parent: 0 })), { id: zones.length + 1, name: OTHER, parent: 0 }] };
}
/**
 * input → { status, zone, router: { p, classes } | null, result (predict() of the zone model) | null, outside: bool }
 * router: router model or null; models: { zoneName: model }. Without router: one zone → its own « zone / not zone »;
 * several zones → the zone whose model gives the highest probability of being in it.
 */
export function routedPredict(input, router, models, options = {}) {
  if (router?.whole) return wholePredict(input, router, models, options);              // V0.8.136
  const names = Object.keys(models);
  if (!names.length) return { status: "none", zone: null, router: null, result: null, outside: false };
  if (router) {
    const r = predict(input, router, { ...options, minConfidence: 0 });
    if (r.status !== "ok") return { status: r.status, compared: r.compared, zone: null, router: null, result: null, outside: false };
    const step = r.steps.find(s => s.level === 1) || r.steps[0];
    const classes = step.classes.map(c => (c.name === OTHER ? { ...c, non: true, other: true, name: null } : c));
    const best = classes[0];
    const routerInfo = { p: best.p, classes, chosen: best.key, version: router.version };
    if (best.non || !models[best.name]) return { status: "ok", zone: null, router: routerInfo, result: null, outside: true };
    const result = predict(input, models[best.name], { ...options, zoneStep: { p: best.p, chosen: best.key, classes } });
    return { status: result.status, zone: best.name, router: routerInfo, result, outside: false };
  }
  const all = names.map(z => ({ z, r: predict(input, models[z], options) }));
  const ok = all.filter(x => x.r.status === "ok");
  if (!ok.length) return { status: all[0].r.status, compared: all[0].r.compared, zone: null, router: null, result: all[0].r, outside: false };
  const best = ok.reduce((a, x) => ((x.r.pZone ?? 0) > (a.r.pZone ?? 0) ? x : a));
  return { status: "ok", zone: best.z, router: null, result: best.r, outside: best.r.inZone === false };
}

// ---------------------------------------------------------------------------------------------------------------
// V0.8.136 — « Y entier »: a model built on the whole YFull tree (zone WHOLE) serves as the aiguillage. It predicts down the
// whole Y tree; when its sure path reaches the branch where the model of a zone in service starts (model.links), that
// zone's model takes over from there (J2 today; E, R… later without changing the page). The deeper answer is kept: when
// the zone model goes less deep than the whole model below that branch, the whole model's answer stays.
// ---------------------------------------------------------------------------------------------------------------
export const WHOLE = "Y";
function wholePredict(input, whole, models, options = {}) {
  const r = predict(input, whole, options);
  const base = { whole: { version: whole.version ?? null }, router: null, outside: false };
  if (r.status !== "ok" || !r.best) return { ...base, status: r.status, compared: r.compared, zone: WHOLE, result: r };
  let at = -1, zone = null;                                         // the deepest zone in service whose start is on the sure path
  for (const [z, id] of Object.entries(whole.links || {})) {
    if (!models[z] || z === WHOLE) continue;
    const i = r.path.findIndex(x => String(x.id) === String(id));
    if (i > at) { at = i; zone = z; }
  }
  if (zone == null) return { ...base, status: "ok", zone: WHOLE, result: r };
  const link = r.path[at];
  const zr = predict(input, models[zone], { ...options, zoneStep: { p: link.cum, chosen: String(link.id), classes: [] } });
  if (zr.status !== "ok" || !zr.best || zr.path.length - 1 < r.path.length - 1 - at) return { ...base, status: "ok", zone: WHOLE, result: r, tried: zone };
  const above = r.path.slice(0, at), ids = new Set(above.map(x => x.id));
  const result = {
    ...zr,
    path: [...above, { ...zr.path[0], p: link.p }, ...zr.path.slice(1)],
    steps: [...r.steps.filter(s => ids.has(s.node)), ...zr.steps.filter(s => s.node != null).map(s => ({ ...s, level: s.level + at }))],
    // the path starts at the root of the whole tree: its percentages are those of the whole path from « Y »
    model: { ...zr.model, zone: whole.zone, via: { zone: zone, version: zr.model?.version ?? null, whole: whole.version ?? null } },
  };
  return { ...base, status: "ok", zone, result };
}

// ---------------------------------------------------------------------------------------------------------------
// V0.8.136 — coverage document of a version: what the data used allow (kits, different haplotypes, families, markers),
// per major haplogroup the depth reached and the precision measured, the branches the model knows, the limits, and the
// comparison with the version before. Aggregates only: a count under 5 is never written (few: true).
// ---------------------------------------------------------------------------------------------------------------
export const COVERAGE = "smartdna-predict-coverage";
const FEW = 5;
const kitsOf = n => (n >= FEW ? { kits: n } : { kits: null, few: n > 0 });
/**
 * model: the model (buildModel). extra (optional, at build time): { tree (the zone tree), kits (training set), ev (evaluation),
 * treeName, treeVersion, families } — without it (versions before V0.8.136), what the model file alone tells.
 */
export function coverageOf(model, extra = {}) {
  const nodes = new Map(model.nodes.map(n => [n.id, n]));
  const area = { root: model.root, nodes };
  const depth = new Map(), order = [];
  const walk = (id, d) => { const n = nodes.get(id); if (!n) return; depth.set(id, d); order.push(id); for (const c of n.kids || []) walk(c, d + 1); };
  walk(model.root, 0);
  const T = extra.tree ? treeIndex(extra.tree) : null;
  const major = majorOf(T || area);
  const ev = extra.ev || model.evaluation || null;
  const evG = new Map((ev?.groups || []).map(g => [g.name, g]));
  const groups = new Map();
  const G = g => {
    if (!groups.has(g.name)) groups.set(g.name, { name: g.name, id: g.id, kits: 0, haps: new Set(), hapN: null, branches: 0, depth: 0, deepest: [] });
    return groups.get(g.name);
  };
  // kits per group: exact from the training set (each kit in its own nearest major haplogroup), else from the model
  const core = model.params?.core || null;
  if (extra.kits && T) {
    for (const k of extra.kits) if (!k.nonZone && k.label != null && T.nodes.has(k.label)) { const g = G(major(k.label)); g.kits++; if (core) g.haps.add(hapKey(k.values, core)); }
  }
  const branches = [];
  for (const id of order) {
    const n = nodes.get(id), g = G(major(id));
    const rel = depth.get(id) - (nodes.has(g.id) ? depth.get(g.id) : 0);           // levels below the major haplogroup
    branches.push({ id, name: n.name, depth: depth.get(id), group: g.name, kits: n.n, haplotypes: n.h ?? null });
    g.branches++;
    if (rel > g.depth) { g.depth = rel; g.deepest = [n.name]; } else if (rel === g.depth && rel > 0 && g.deepest.length < 3) g.deepest.push(n.name);
  }
  if (!(extra.kits && T)) {
    // without the training set: kits of the group = kits under its branch minus those of the major groups inside it
    for (const g of groups.values()) {
      const n = nodes.get(g.id);
      if (!n) continue;
      let own = n.n;
      for (const o of groups.values()) if (o !== g && nodes.get(o.id) && major(nodes.get(o.id).parent ?? -1)?.name === g.name) own -= nodes.get(o.id).n;
      g.kits = Math.max(0, own);
      g.hapN = n.h ?? null;
    }
  }
  const list = [...groups.values()].filter(g => g.kits > 0 || g.branches > 0).map(g => {
    const e = evG.get(g.name);
    const h = g.haps.size || g.hapN || 0;
    const tau = ev?.tauGroups?.[g.name]?.taus;                                       // V0.9.7 the brake of the group, when it has its own
    return { name: g.name, ...kitsOf(g.kits), haplotypes: h >= FEW ? h : null, branches: g.branches, depth: g.depth, deepest: g.deepest, ...(tau?.length ? { tau } : {}),
             eval: e && e.n >= FEW ? { n: e.n, lineage: e.consistent, precise: e.precise, depth: e.meanDepth } : null };
  }).sort((a, b) => (b.kits ?? 0) - (a.kits ?? 0) || (a.name < b.name ? -1 : 1));
  // limits: major haplogroups with kits but no branch of their own; those of the tree without any kit; rare markers
  const thin = list.filter(g => g.branches === 0).map(g => ({ name: g.name, kits: g.kits, few: g.few || false }));
  let absent = [];
  if (T) {
    const seen = new Set(list.map(g => g.name));
    absent = [...new Set([...T.nodes.values()].map(n => majorName(n.name)).filter(m => m && !seen.has(m)))].sort();     // V0.9.7 FTDNA names too
  }
  let markers = [], median = null;
  if (extra.kits) {
    const zk = extra.kits.filter(k => !k.nonZone), per = new Map(), counts = [];
    for (const k of zk) { let c = 0; for (const [m, v] of Object.entries(k.values || {})) if (normValue(v) != null) { per.set(m, (per.get(m) || 0) + 1); c++; } counts.push(c); }
    counts.sort((a, b) => a - b);
    median = counts.length ? counts[Math.floor(counts.length / 2)] : null;
    markers = model.markers.map(m => ({ m, share: zk.length ? Math.round(((per.get(m) || 0) / zk.length) * 1000) / 10 : 0 })).filter(x => x.share < 50);
  }
  const s = model.stats || {}, p = model.params || {};
  return {
    format: COVERAGE, formatVersion: 1, zone: model.zone, version: model.version ?? null, date: model.date || null, app: model.app || null,
    whole: Boolean(model.whole),
    base: { kits: s.zoneKits ?? null, haplotypes: s.distinct ?? null, families: extra.families ?? null, snpTested: s.snpTested ?? null, nonZone: s.nonZone ?? null,
            markers: s.markers ?? model.markers.length, core: core ? core.length : null, medianValues: median, minKits: p.minKits, areaBy: p.areaBy || "kits",
            minConfidence: p.minConfidence, branches: model.nodes.length, maxDepth: Math.max(0, ...depth.values()),
            tree: { name: extra.treeName || null, version: extra.treeVersion || null, size: T ? T.nodes.size : null } },
    eval: ev ? { tested: ev.tested ?? null, lineage: ev.zone?.consistent ?? null, precise: ev.zone?.precise ?? null, depth: ev.zone?.meanDepth ?? null, folds: ev.folds ?? null } : null,
    groups: list,
    branches: branches.map(({ id, ...b }) => b),
    limits: { thin, absent, markers },
    links: model.links ? Object.fromEntries(Object.entries(model.links).map(([z, id]) => [z, nodes.get(id)?.name ?? null])) : null,
    compare: null,
  };
}

/** what changed since the version before (prev, cur: coverageOf()); null when there is no version before */
export function compareCoverage(prev, cur) {
  if (!prev || !cur) return null;
  const pg = new Map((prev.groups || []).map(g => [g.name, g])), cg = new Map((cur.groups || []).map(g => [g.name, g]));
  const names = [...new Set([...cg.keys(), ...pg.keys()])];
  const groups = names.map(n => {
    const a = pg.get(n), b = cg.get(n);
    return { name: n, before: a ? { branches: a.branches, depth: a.depth, kits: a.kits } : null, now: b ? { branches: b.branches, depth: b.depth, kits: b.kits } : null };
  }).filter(g => !g.before || !g.now || g.before.branches !== g.now.branches || g.before.depth !== g.now.depth || g.before.kits !== g.now.kits);
  return { version: prev.version, date: prev.date, areaBy: prev.base?.areaBy || "kits",
           branches: [prev.base?.branches ?? null, cur.base?.branches ?? null], kits: [prev.base?.kits ?? null, cur.base?.kits ?? null],
           maxDepth: [prev.base?.maxDepth ?? null, cur.base?.maxDepth ?? null], lineage: [prev.eval?.lineage ?? null, cur.eval?.lineage ?? null], groups };
}
