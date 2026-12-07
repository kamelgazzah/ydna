// Extract of one haplogroup subtree from the YFull YTree (https://github.com/YFullTeam/YTree, CC BY 4.0).
// Structure only: node names, SNPs and ages. The YTree file has no sample fields; the extract keeps a whitelist of
// fields anyway and drops sample-like node names. Pure module (no Node API): used by the server (direct import,
// V0.6.11), by the browser (full current_tree.json chosen by the admin) and by scripts/yfull-extract.mjs.

export const YFULL_RAW = "https://raw.githubusercontent.com/YFullTeam/YTree/refs/heads/master";
export const YFULL_REPO = "https://github.com/YFullTeam/YTree";
const SAMPLE_LIKE = /^(id:|YF\d|HG\d|NA\d|ERS\d|SRS\d)/;

/** True when the JSON looks like the full YFull tree (a node with children), not an extract ({ nodes: [...] }) */
export const isFullYTree = d => Boolean(d && typeof d === "object" && !Array.isArray(d.nodes) && Array.isArray(d.children));

/** Finds the haplogroup (exact name, case ignored) in the full tree. Iterative: the tree is large. */
export function findHaplogroup(tree, rootId) {
  const want = String(rootId || "").trim().toUpperCase();
  const stack = [[tree, null]];
  while (stack.length) {
    const [n, parent] = stack.pop();
    if (String(n.id || "").toUpperCase() === want) return { node: n, parent };
    for (const c of n.children || []) stack.push([c, n.id]);
  }
  return null;
}

/** Returns { extract, dropped } — extract in the format of Administration → Phylogénie — or throws an Error */
export function extractSubtree(tree, rootId, version) {
  const found = findHaplogroup(tree, rootId);
  if (!found) throw new Error(`${String(rootId).trim()} introuvable dans YFull YTree ${version || ""}`.trim());
  const nodes = [];
  let dropped = 0;
  const stack = [[found.node, found.parent]];
  while (stack.length) {
    const [n, parent] = stack.pop();
    if (SAMPLE_LIKE.test(String(n.id))) { dropped++; continue; }
    nodes.push({
      id: n.id, parent, snps: String(n.snps || "").split(/\s*,\s*/).filter(Boolean),
      formed: n.formed ?? null, formedLow: n.formedlowage ?? null, formedHigh: n.formedhighage ?? null,
      tmrca: n.tmrca ?? null, tmrcaLow: n.tmrcalowage ?? null, tmrcaHigh: n.tmrcahighage ?? null,
    });
    for (const c of [...(n.children || [])].reverse()) stack.push([c, n.id]);
  }
  const root = found.node.id;
  return {
    dropped,
    extract: {
      source: "YFull YTree", version: version || "local", license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
      url: `https://www.yfull.com/tree/${root}/`, repo: YFULL_REPO,
      note: `Extract of the YFull YTree (${root} subtree): node names, SNPs and ages (years before present) only.`,
      root, nodes,
    },
  };
}
