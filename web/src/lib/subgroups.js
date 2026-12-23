// V0.8.133 — sub-groups of a project after the Y-SNP phylogeny (page « 👥 Sous-groupes », web/src/pages/SubgroupsPage.jsx):
// pure functions, without React, so that they can be tested alone.

/** the tree of the branches sent and, for each placed kit, its branch; the lowest branch holding every placed kit.
 *  V0.8.134 usePred: a kit whose predicted haplogroup is below its branch (or that had none) goes on the predicted branch */
export function prepare(d, { usePred = false } = {}) {
  const byId = new Map(d.nodes.map((n, i) => [n.id, { ...n, order: i, kids: [] }]));
  for (const n of byId.values()) byId.get(n.parent)?.kids.push(n);
  const kits = !usePred ? d.kits : d.kits.map(k => {
    const pn = k.pred && byId.has(k.pred.node) ? k.pred.node : null;
    if (!pn) return k;
    const here = k.kind === "placed" && byId.has(k.node);
    if (here && (pn === k.node || !isUnder(byId, pn, k.node))) return k;
    return { ...k, node: pn, kind: "placed", predicted: true, was: here ? k.node : null };
  });
  const placed = kits.filter(k => k.kind === "placed" && byId.has(k.node));
  let mrca = null;
  for (const k of placed) {
    if (!mrca) { mrca = byId.get(k.node); continue; }
    let a = mrca, b = byId.get(k.node);
    while (a.depth > b.depth) a = byId.get(a.parent);
    while (b.depth > a.depth) b = byId.get(b.parent);
    while (a && b && a.id !== b.id) { a = byId.get(a.parent); b = byId.get(b.parent); }
    mrca = a || mrca;
  }
  return { byId, placed, kits, mrca: mrca?.id ?? null };
}

/** the ancestor of a branch at a depth (or the branch itself when it is not as deep) */
export const atDepth = (byId, id, depth) => { let x = byId.get(id); while (x && x.depth > depth) x = byId.get(x.parent); return x; };
export const isUnder = (byId, id, top) => { const s = byId.get(top), x = s && atDepth(byId, id, s.depth); return Boolean(x && x.id === top); };

/** a grouping: mode « auto » or a level (1, 2…) under the start, groups below the minimum size raised to their parent.
 *  { groups: [{ node, kits, here, rest }], away: [kits], stats: { groups, largest, singles, high } } */
export function grouping(P, start, mode, min) {
  const { byId, placed } = P, s = byId.get(start);
  if (!s) return { groups: [], away: placed, stats: { groups: 0, largest: 0, singles: 0, high: 0 } };
  const inside = [], away = [];
  for (const k of placed) (isUnder(byId, k.node, start) ? inside : away).push(k);
  const of = new Map();                                     // group node id → kits
  const add = (id, k) => { if (!of.has(id)) of.set(id, []); of.get(id).push(k); };
  if (mode === "auto") {
    const cnt = new Map();
    for (const k of inside) for (let x = byId.get(k.node); x; x = x.id === start ? null : byId.get(x.parent)) cnt.set(x.id, (cnt.get(x.id) || 0) + 1);
    const keep = new Set();
    const split = x => {
      const n = cnt.get(x.id) || 0;
      const big = x.kids.filter(c => (cnt.get(c.id) || 0) >= min);
      const inBig = big.reduce((a, c) => a + cnt.get(c.id), 0), rest = n - inBig;
      if (big.length >= 2 || (big.length === 1 && (rest === 0 || rest >= min))) { big.forEach(split); if (rest > 0) keep.add(x.id); }
      else keep.add(x.id);
    };
    split(s);
    for (const k of inside) { let x = byId.get(k.node); while (x && !keep.has(x.id)) x = byId.get(x.parent); add((x || s).id, k); }
  } else {
    const depth = s.depth + mode;
    for (const k of inside) add(atDepth(byId, k.node, depth).id, k);
    // groups below the minimum go up into their parent branch, the deepest first (never above the start)
    for (let d = depth; d > s.depth; d--) {
      for (const [id, ks] of [...of]) {
        const x = byId.get(id);
        if (x.depth !== d || ks.length >= min) continue;
        of.delete(id);
        for (const k of ks) add(x.parent, k);
      }
    }
  }
  const above = new Set();                                  // groups with other groups below them: « (autres) »
  for (const id of of.keys()) for (let x = byId.get(byId.get(id).parent); x && !above.has(x.id); x = byId.get(x.parent)) { above.add(x.id); if (x.id === start) break; }
  const groups = [...of].map(([id, kits]) => ({ node: byId.get(id), kits, here: kits.filter(k => k.node === id).length, rest: above.has(id) })).sort((a, b) => a.node.order - b.node.order);
  // kits left on a higher branch: other groups below it, or (by level) above the level on a branch that has sub-branches
  const high = groups.filter(g => g.rest || (mode !== "auto" && g.node.depth < s.depth + mode && g.node.subs > 0)).reduce((a, g) => a + g.kits.length, 0);
  return { groups, away, stats: { groups: groups.length, largest: Math.max(0, ...groups.map(g => g.kits.length)), singles: groups.filter(g => g.kits.length === 1).length, high } };
}
