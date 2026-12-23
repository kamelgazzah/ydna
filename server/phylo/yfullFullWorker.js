// V0.8.135 — worker of « 🌍 Inclure YFull complet » (server/phylo/yfullFull.js): download of the YFull YTree from GitHub (or
// the file chosen by the administrator), reading, comparison with the tree in the database, and (commit) the import in one
// transaction (importer.js: changes made by hand kept), then the positions of the haplogroups. Its own connections.
import { parentPort, workerData } from "node:worker_threads";
import { readFileSync } from "node:fs";
import { pool } from "../db.js";
import { parseExtract, analyse, commitImport } from "./importer.js";
import { extractSubtree, isFullYTree, YFULL_RAW } from "./yfull-extract.js";
import { ensurePositions } from "./position.js";

const FULL_SLUG = "yfull", ROOT = "ROOT", MAX = 300000;
const step = (s, pct) => parentPort.postMessage({ type: "step", step: s, pct });
async function get(url, ms) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`GitHub a répondu ${r.status} (${url.split("/").pop()})`);
  return r.text();
}

/** the whole YTree → parseExtract() of its subtree from the root (named ROOT), slug « yfull » */
function extractFull(text, version) {          // the raw tree is dropped as soon as the extract is made (memory)
  let d;
  try { d = JSON.parse(text); } catch { throw new Error("Fichier JSON illisible"); }
  if (!isFullYTree(d)) throw new Error("Ce fichier n’est pas l’arbre YFull complet (current_tree.json)");
  if (!d.id) d.id = ROOT;
  for (const k of Object.keys(d)) if (d[k] === "-") d[k] = null;          // the root has no age of formation (« - »)
  return extractSubtree(d, d.id, version).extract;
}
export function parseFull(text, version) {
  const extract = extractFull(text, version);
  extract.note = "The whole YFull YTree: node names, SNPs and ages (years before present) only.";
  extract.url = "https://www.yfull.com/tree/";
  const p = parseExtract(extract, { maxNodes: MAX });
  if (p.errors?.length) throw new Error(p.errors.slice(0, 5).join(" · "));
  p.meta.slug = FULL_SLUG;
  return p;
}

try {
  const { mode, source, userEmail, filename } = workerData;
  // the file chosen by the administrator waits in a temporary file (never kept in the memory of the server)
  let text = workerData.file ? readFileSync(workerData.file, "utf8") : null, version = workerData.version || null;
  if (source === "github") {
    step("download", 5);
    version = (await get(`${YFULL_RAW}/current_version.txt`, 30000)).trim().slice(0, 40);
    if (workerData.expectVersion && version !== workerData.expectVersion) throw new Error(`La version YFull a changé depuis l’aperçu (${workerData.expectVersion} → ${version}) : refaites l’aperçu`);
    text = await get(`${YFULL_RAW}/current_tree.json`, 300000);
  }
  step("read", 25);
  const parsed = parseFull(text, version || `fichier-${new Date().toISOString().slice(0, 10)}`);
  text = null;
  step("compare", 40);
  const stats = await analyse(parsed);
  const summary = { version: parsed.meta.version, nodes: stats.nodes, snps: stats.snps, depth: stats.depth, exists: stats.exists,
    newNodes: stats.newNodes, moved: stats.moved, absent: stats.absent, agesChanged: stats.agesChanged, snpChanged: stats.snpChanged,
    keptManualNodes: stats.keptManualNodes, keptMoved: stats.keptMoved, keptManualSnps: stats.keptManualSnps, removedCount: stats.removedCount,
    warningCount: stats.warningCount, newSamples: stats.newSamples, movedSamples: stats.movedSamples, absentSamples: stats.absentSamples };
  if (mode !== "commit") { parentPort.postMessage({ type: "done", result: summary }); }
  else {
    step("write", 55);
    const t0 = Date.now();
    const r = await commitImport(parsed, { filename: filename || "current_tree.json", stats: { ...stats, kind: "yfull-full" }, userEmail });
    await pool.query(`UPDATE phylo.tree SET full_source = true, title = 'YFull' WHERE id = $1`, [r.treeId]);
    step("positions", 85);
    const c = await pool.connect();
    try { await c.query("BEGIN"); await ensurePositions(c); await c.query("COMMIT"); }
    catch (e) { await c.query("ROLLBACK").catch(() => {}); console.error("positions:", e.message); }
    finally { c.release(); }
    parentPort.postMessage({ type: "done", result: { ...summary, slug: r.slug, flaggedAbsent: r.flaggedAbsent, ms: Date.now() - t0 } });
  }
} finally {
  await pool.end().catch(() => {});
}
