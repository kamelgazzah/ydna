// V0.8.106 — one search of the Y-SNP tree for every screen (tree, map, haplotypes, members, map spot): a branch by
// its name or its former name, or a SNP by its name or an alias, wherever it is (a SNP leads to its branch; a
// recurrent SNP to each branch that carries it). Case, spaces and hyphens ignored (FGC-30642 = fgc30642); the
// prefix of a branch name may be left out (L192 finds J-L192).
export const snpKey = v => String(v ?? "").toUpperCase().replace(/[\s-]/g, "");
const bare = name => snpKey(String(name).replace(/^[^-]*-/, "").replace(/\*+$/, ""));
// V0.8.133 a typed haplogroup « J-FT12345 » also looks for the SNP FT12345 wherever it is, even when the branch is named after
// another equivalent SNP (YFull J-Y67890): the prefix of a haplogroup (J-, J2a-, R1b-) is left out to compare with the SNPs
const HAPLO_PREFIX = /^[A-Za-z]{1,2}\d*[a-z0-9]*-/;
const snpPart = text => { const s = String(text ?? "").trim().replace(/\*+$/, ""); return HAPLO_PREFIX.test(s) ? snpKey(s.replace(HAPLO_PREFIX, "")) : null; };

const cache = new WeakMap();
/** entries of a tree: { key, n, kind: "branch" | "former" | "snp" | "recurrent", label } */
function entries(tree) {
  let e = cache.get(tree);
  if (e) return e;
  e = [];
  for (const n of tree.byId.values()) {
    e.push({ key: snpKey(n.name), alt: bare(n.name), n, kind: "branch" });
    if (n.sourceName) e.push({ key: snpKey(n.sourceName), alt: bare(n.sourceName), n, kind: "former", label: n.sourceName });
    for (const s of n.snps || []) {
      const label = [s.name, ...(s.aliases || [])].join(" / ");
      for (const k of [s.name, ...(s.aliases || [])]) e.push({ key: snpKey(k), n, kind: "snp", label });
    }
    for (const s of n.recurrent || []) {
      const label = [s.name, ...(s.aliases || [])].join(" / ");
      for (const k of [s.name, ...(s.aliases || [])]) e.push({ key: snpKey(k), n, kind: "recurrent", label });
    }
    if (n.ftdna?.name) e.push({ key: snpKey(n.ftdna.name), alt: bare(n.ftdna.name), n, kind: "ftdna", label: `FTDNA ${n.ftdna.name}` });   // V0.8.133
  }
  cache.set(tree, e);
  return e;
}

/** ranked results for a typed text: exact first (branch, then SNP), then start of a name, then inside.
 *  { results: [{ n, via, was, recurrent, exact }], more } — one line per branch */
export function findBranches(tree, query, limit = 30) {
  const q = snpKey(query), qs = snpPart(query);
  if (!tree || q.length < 2) return { results: [], more: 0 };
  const best = new Map();                         // node id → { rank, entry }
  for (const x of entries(tree)) {
    let rank = -1;
    const snp = x.kind === "snp" || x.kind === "recurrent";
    if (x.key === q || x.alt === q || (snp && qs && x.key === qs)) rank = x.kind === "branch" ? 0 : 1;
    else if (x.key.startsWith(q) || x.alt?.startsWith(q) || (snp && qs && qs.length >= 2 && x.key.startsWith(qs))) rank = x.kind === "branch" ? 2 : 3;
    else if (x.key.includes(q)) rank = x.kind === "branch" ? 4 : 5;
    if (rank < 0) continue;
    const had = best.get(x.n.id);
    if (!had || rank < had.rank) best.set(x.n.id, { rank, x });
  }
  const all = [...best.values()].sort((a, b) => a.rank - b.rank || a.x.n.name.length - b.x.n.name.length || a.x.n.name.localeCompare(b.x.n.name));
  return {
    results: all.slice(0, limit).map(({ rank, x }) => ({
      n: x.n, exact: rank <= 1,
      via: x.kind === "snp" || x.kind === "recurrent" || x.kind === "ftdna" ? x.label : null,
      was: x.kind === "former" ? x.label : null,
      recurrent: x.kind === "recurrent",
    })),
    more: Math.max(0, all.length - limit),
  };
}

/** the branch meant by a typed text (exact only): its name or former name, else the branch of a SNP or alias
 *  (the branch that carries it, not a recurrent one). { n, via } or null */
export function resolveBranch(tree, text) {
  const q = snpKey(text), qs = snpPart(text);
  if (!tree || !q) return null;
  let hit = null;
  for (const x of entries(tree)) {
    if (x.key !== q && x.alt !== q && !(qs && (x.kind === "snp" || x.kind === "recurrent") && x.key === qs)) continue;
    const rank = { branch: 0, former: 1, ftdna: 1.5, snp: 2, recurrent: 3 }[x.kind];
    if (!hit || rank < hit.rank) hit = { rank, x };
    if (rank === 0 && x.key === q) break;
  }
  return hit ? { n: hit.x.n, via: hit.rank >= 1.5 ? hit.x.label : null } : null;
}

/** SNPs of the tree having one of these keys (name or alias): [{ snp, n, recurrent }] */
export function snpOwners(tree, names) {
  const ks = new Set(names.map(snpKey));
  const out = [];
  for (const n of tree.byId.values()) {
    for (const s of n.snps || []) if ([s.name, ...(s.aliases || [])].some(k => ks.has(snpKey(k)))) out.push({ snp: s, n, recurrent: false });
    for (const s of n.recurrent || []) if ([s.name, ...(s.aliases || [])].some(k => ks.has(snpKey(k)))) out.push({ snp: s, n, recurrent: true });
  }
  return out;
}
