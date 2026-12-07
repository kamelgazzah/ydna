// Extract of one haplogroup subtree from the YFull YTree (https://github.com/YFullTeam/YTree, CC BY 4.0),
// to be imported in Administration → Phylogénie. Structure only: node names, SNPs, ages. The YTree file has no
// sample fields; the extraction keeps a whitelist of fields anyway and refuses sample-like node names.
// Since V0.6.11 the admin can also import directly from YFull in the web app (same extraction: server/phylo/yfull-extract.js).
//
// Usage: npm run yfull:extract -- J-SK1382 [--file current_tree.json] [--version 14.06.0] [--out dir]
//   without --file, the current tree is downloaded from GitHub (about 15 MB, nothing is saved but the extract)
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { YFULL_RAW, extractSubtree } from "../server/phylo/yfull-extract.js";

const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const rootId = args.find((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
if (!rootId) { console.error("Usage: npm run yfull:extract -- <haplogroup, e.g. J-SK1382> [--file current_tree.json] [--out dir]"); process.exit(2); }

const get = async path => { const r = await fetch(`${YFULL_RAW}/${path}`); if (!r.ok) throw new Error(`GitHub ${r.status} (${path})`); return r.text(); };
const file = opt("--file");
const tree = JSON.parse(file ? readFileSync(file, "utf8") : await get("current_tree.json"));
const version = file ? (opt("--version") || "local") : (await get("current_version.txt")).trim();

let out;
try { out = extractSubtree(tree, rootId, version); } catch (e) { console.error(e.message); process.exit(1); }
const { extract, dropped } = out;
const name = `${extract.root.toLowerCase()}_yfull_${version}.json`;
const dest = join(opt("--out") || ".", name);
writeFileSync(dest, JSON.stringify(extract, null, 1));
console.log(`${dest} : ${extract.nodes.length} nœuds, ${extract.nodes.reduce((a, n) => a + n.snps.length, 0)} SNP, sous ${extract.nodes[0].parent || "—"}${dropped ? `, ${dropped} nœud(s) écarté(s)` : ""}`);
