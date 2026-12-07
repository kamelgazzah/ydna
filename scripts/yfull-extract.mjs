// Extract of one haplogroup subtree from the YFull YTree (https://github.com/YFullTeam/YTree, CC BY 4.0),
// to be imported in Administration → Phylogénie. Structure only: node names, SNPs, ages. The YTree file has no
// sample fields; the script keeps a whitelist of fields anyway and refuses sample-like node names.
//
// Usage: npm run yfull:extract -- J-SK1382 [--file current_tree.json] [--out dir]
//   without --file, the current tree is downloaded from GitHub (about 15 MB, nothing is saved but the extract)
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RAW = "https://raw.githubusercontent.com/YFullTeam/YTree/refs/heads/master";
const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const rootId = args.find((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
if (!rootId) { console.error("Usage: npm run yfull:extract -- <haplogroup, e.g. J-SK1382> [--file current_tree.json] [--out dir]"); process.exit(2); }

const get = async path => { const r = await fetch(`${RAW}/${path}`); if (!r.ok) throw new Error(`GitHub ${r.status} (${path})`); return r.text(); };
const file = opt("--file");
const tree = JSON.parse(file ? readFileSync(file, "utf8") : await get("current_tree.json"));
const version = file ? (opt("--version") || "local") : (await get("current_version.txt")).trim();

const SAMPLE_LIKE = /^(id:|YF\d|HG\d|NA\d|ERS\d|SRS\d)/;
let found = null;
const find = (n, parent) => { if (found) return; if (n.id === rootId) found = { n, parent }; else (n.children || []).forEach(c => find(c, n.id)); };
find(tree, null);
if (!found) { console.error(`${rootId} introuvable dans YFull YTree ${version}`); process.exit(1); }

const nodes = []; let dropped = 0;
const take = (n, parent) => {
  if (SAMPLE_LIKE.test(n.id)) { dropped++; return; }
  nodes.push({
    id: n.id, parent, snps: String(n.snps || "").split(/\s*,\s*/).filter(Boolean),
    formed: n.formed ?? null, formedLow: n.formedlowage ?? null, formedHigh: n.formedhighage ?? null,
    tmrca: n.tmrca ?? null, tmrcaLow: n.tmrcalowage ?? null, tmrcaHigh: n.tmrcahighage ?? null,
  });
  (n.children || []).forEach(c => take(c, n.id));
};
take(found.n, found.parent);

const out = {
  source: "YFull YTree", version, license: "CC BY 4.0", licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
  url: `https://www.yfull.com/tree/${rootId}/`, repo: "https://github.com/YFullTeam/YTree",
  note: `Extract of the YFull YTree (${rootId} subtree): node names, SNPs and ages (years before present) only.`,
  root: rootId, nodes,
};
const name = `${rootId.toLowerCase()}_yfull_${version}.json`;
const dest = join(opt("--out") || ".", name);
writeFileSync(dest, JSON.stringify(out, null, 1));
console.log(`${dest} : ${nodes.length} nœuds, ${nodes.reduce((a, n) => a + n.snps.length, 0)} SNP, sous ${found.parent || "—"}${dropped ? `, ${dropped} nœud(s) écarté(s)` : ""}`);
