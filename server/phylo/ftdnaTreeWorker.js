// V0.8.138 — worker of « 🧭 Arbre FTDNA » (server/phylo/ftdnaTree.js): the tree « ftdna » built from the FamilyTreeDNA
// branches read, compared with the tree in the database (preview), and (commit) written in one transaction (importer.js:
// changes made by hand kept, branches gone flagged), then the positions of the haplogroups. Its own connections.
import { parentPort, workerData } from "node:worker_threads";
import { pool } from "../db.js";
import { analyse, commitImport } from "./importer.js";
import { buildFromCache } from "./ftdnaTree.js";
import { ensurePositions } from "./position.js";

const step = s => parentPort.postMessage({ type: "step", step: s });

try {
  const { mode, userEmail } = workerData;
  step("read");
  const p = await buildFromCache(pool);
  if (!p) throw new Error("Aucune branche FTDNA lue : lancez d’abord un balayage");
  step("compare");
  const s = await analyse(p);
  const summary = { root: p.meta.root, version: p.meta.version, nodes: s.nodes, snps: s.snps, depth: s.depth, exists: s.exists,
    newNodes: s.newNodes, moved: s.moved, absent: s.absent, back: s.back, agesChanged: s.agesChanged, snpChanged: s.snpChanged,
    keptManualNodes: s.keptManualNodes, keptMoved: s.keptMoved, keptManualSnps: s.keptManualSnps, removedCount: s.removedCount,
    newSamples: s.newSamples, movedSamples: s.movedSamples, absentSamples: s.absentSamples, warningCount: p.warnings.length,
    warnings: p.warnings.slice(0, 10), ...p.stats };
  if (mode !== "commit") parentPort.postMessage({ type: "done", result: summary });
  else {
    step("write");
    const t0 = Date.now();
    const r = await commitImport(p, { filename: "FamilyTreeDNA Discover", stats: { ...s, ...p.stats, kind: "ftdna-tree" }, userEmail });
    await pool.query(`UPDATE phylo.tree SET ftdna_source = true, title = 'FTDNA' WHERE id = $1`, [r.treeId]);
    step("positions");
    const c = await pool.connect();
    try { await c.query("BEGIN"); await ensurePositions(c); await c.query("COMMIT"); }
    catch (e) { await c.query("ROLLBACK").catch(() => {}); console.error("positions:", e.message); }
    finally { c.release(); }
    parentPort.postMessage({ type: "done", result: { ...summary, slug: r.slug, flaggedAbsent: r.flaggedAbsent, ms: Date.now() - t0 } });
  }
} finally {
  await pool.end().catch(() => {});
}
