// ---------------------------------------------------------------------------------------------------------------
// V0.8.133 — the FTDNA name of a branch, shown under its YFull name. FTDNA and YFull often name the same branch after
// two different equivalent SNPs (J-FT12345 at FTDNA, J-Y67890 at YFull). In this order:
//  1. the name given by the administrator (phylo.node_source, source 'ftdna': ext_name; NULL = « hidden »: no name);
//  2. else a name deduced from the kits (editors of the tree only, it comes from genetic data): the haplogroup written in
//     the import files that the app placed on this branch through one of its SNPs which is not the YFull name — the one
//     written for the most kits. Kits of the trees that take this tree for reference count too (J-SK1382 → J2).
// This never reads FTDNA. V0.8.137: the FTDNA scan (ftdnaScan.js) reads it only when the administrator decides to.
// ---------------------------------------------------------------------------------------------------------------
const KEY = x => `regexp_replace(upper(${x}), '[[:space:]-]', '', 'g')`;
const BARE = x => KEY(`regexp_replace(regexp_replace(trim(${x}), '\\*+$', ''), '^[A-Za-z]{1,2}[0-9]*[a-z0-9]*-', '')`);
const PREFIX = /^[A-Za-z]{1,2}\d*[a-z0-9]*-/;
export const bareKey = v => String(v ?? "").trim().replace(/\*+$/, "").replace(PREFIX, "").toUpperCase().replace(/[\s-]/g, "");

/** Map node id → { name, auto, n?, others? } (null = hidden by the administrator) for the branches of a tree */
export async function ftdnaNames(db, treeId, { auto = false } = {}) {
  const out = new Map();
  const manual = (await db.query(`SELECT s.node_id, s.ext_name FROM phylo.node_source s JOIN phylo.node n ON n.id = s.node_id
                                   WHERE n.tree_id = $1 AND s.source = 'ftdna'`, [treeId])).rows;
  for (const r of manual) out.set(r.node_id, r.ext_name ? { name: r.ext_name, auto: false } : null);
  if (!auto) return out;
  const rows = (await db.query(`
    SELECT n.id AS node, n.name, s.haplo_declared AS w, count(DISTINCT s.id)::int AS k
      FROM phylo.haplo_resolve hr
      JOIN phylo.node n ON n.tree_id = $1 AND n.id = CASE WHEN hr.tree_id = $1 THEN hr.node_id ELSE hr.anchor_id END
      JOIN phylo.sample s ON s.tree_id = hr.tree_id AND s.haplo_declared = hr.declared
     WHERE hr.kind = 'node' AND trim(hr.declared) !~ '\\*$'
       AND ${BARE("hr.declared")} <> ${BARE("n.name")} AND ${BARE("hr.declared")} <> ${BARE("coalesce(n.source_name, n.name)")}
       AND EXISTS (SELECT 1 FROM phylo.snp sn WHERE sn.node_id = n.id
                     AND (${KEY("sn.name")} = ${BARE("hr.declared")} OR EXISTS (SELECT 1 FROM unnest(sn.aliases) a WHERE ${KEY("a")} = ${BARE("hr.declared")})))
     GROUP BY 1, 2, 3`, [treeId])).rows;
  const by = new Map(), names = new Map();
  for (const r of rows) {
    names.set(r.node, r.name);
    let m = by.get(r.node);
    if (!m) by.set(r.node, (m = new Map()));
    const k = bareKey(r.w), g = m.get(k) || { n: 0, best: null, bn: -1 };
    g.n += r.k;
    if (r.k > g.bn) { g.best = r.w.trim(); g.bn = r.k; }
    m.set(k, g);
  }
  for (const [node, m] of by) {
    if (out.has(node)) continue;                              // given (or hidden) by the administrator
    const g = [...m.values()].sort((a, b) => b.n - a.n || a.best.localeCompare(b.best))[0];
    let name = g.best;
    const pre = String(names.get(node)).match(PREFIX);
    if (!PREFIX.test(name) && pre) name = pre[0] + name;      // « FT12345 » written alone → « J-FT12345 »
    out.set(node, { name, auto: true, n: g.n, others: m.size - 1 });
  }
  return out;
}
