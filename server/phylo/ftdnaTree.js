import { Router } from "express";
import { Worker } from "node:worker_threads";
import { randomUUID } from "node:crypto";
import { ftdnastatScope, scopeCondition, isBulk } from "./ftdnastatScope.js";
import { pool } from "../db.js";
import { requireAdmin } from "../roles.js";

// ---------------------------------------------------------------------------------------------------------------
// V0.8.138 — « 🧭 Arbre FTDNA »: one Y-SNP tree « ftdna » built from the FamilyTreeDNA branches read by the scans
// (phylo.ftdna_branch, ftdnaScan.js), with or without a tree of the app to compare with. Each scan adds or updates the
// branches read under its start; the chain of ancestors given by the start file (names and ages) hangs every part on
// the FTDNA root (A-PR2921), the ancestors not read yet being branches without SNPs. Same rules as the YFull imports
// (importer.js, V0.8.108): every change made by hand is kept, a branch FTDNA no longer has is flagged (in_source =
// false), never deleted. Read by the administrator and the contributors of a Y-SNP tree, changed by the administrator;
// since V0.8.139 the preferred reference tree where it was read to the end (position.js). Built in a worker thread
// (ftdnaTreeWorker.js). V0.8.140: the branch files may also be sent by the administrator (ftdnaScan.js, origin « file »).
// ---------------------------------------------------------------------------------------------------------------

export const FTDNA_SLUG = "ftdna";
export const ftdnaStory = name => `https://discover.familytreedna.com/y-dna/${encodeURIComponent(name)}/story`;
const MAX_NODES = 300000;

export async function migrateFtdnaTree() {
  await pool.query(`ALTER TABLE phylo.tree ADD COLUMN IF NOT EXISTS ftdna_source BOOLEAN NOT NULL DEFAULT false;   -- the FTDNA tree`);
}

/** the tree to write, from the FTDNA branches read: { meta, nodes (parents first), depth, warnings, stats } in the shape of
 *  importer.js parseExtract(); null when nothing was read */
export async function buildFromCache(db) {
  // V0.9.1 the column « source » may not exist yet when the server was not restarted after the update: then no ftdnastat row
  const hasSource = Boolean((await db.query(`SELECT 1 FROM information_schema.columns WHERE table_schema = 'phylo' AND table_name = 'ftdna_branch' AND column_name = 'source'`)).rowCount);
  // V0.9.1 the branches from ftdnastat: only under the scope branch (ftdnastatScope.js), the whole Y being too big
  const scope = hasSource ? await ftdnastatScope(db) : "";
  const rows = (await db.query(`SELECT name, parent, children, snps, status, version, ancestors, formed, formed_low, formed_high, tmrca, tmrca_low, tmrca_high
                                  FROM phylo.ftdna_branch b ${hasSource ? `WHERE ${scopeCondition("b", 1)}` : ""} ORDER BY fetched_at, name`, hasSource ? [scope] : [])).rows;
  const ok = new Map(rows.filter(r => r.status === "ok").map(r => [r.name, r]));
  if (!ok.size) return null;
  const missing = new Set(rows.filter(r => r.status !== "ok").map(r => r.name));
  const nodes = new Map(), warnings = [];
  const stats = { read: ok.size, stubs: 0, stale: 0, detached: 0, snpDup: 0 };
  // 1. the branches read: kept unless their parent (read) no longer lists them, or the parent's file is gone
  for (const b of ok.values()) {
    const p = b.parent ? ok.get(b.parent) : null;
    if ((p && !p.children.includes(b.name)) || (b.parent && missing.has(b.parent))) { stats.stale++; continue; }
    nodes.set(b.name, { name: b.name, parent: b.parent, read: true, snps: b.snps,
      formed: b.formed, formedLow: b.formed_low, formedHigh: b.formed_high, tmrca: b.tmrca, tmrcaLow: b.tmrca_low, tmrcaHigh: b.tmrca_high });
  }
  // 2. the ancestors not read: from the chains of the files read (top first), the branch itself left out
  for (const b of ok.values()) {
    const chain = Array.isArray(b.ancestors) ? b.ancestors.filter(a => Array.isArray(a) && a[0] && a[0] !== b.name) : [];
    for (const [i, a] of chain.entries()) {
      if (nodes.has(a[0]) || ok.has(a[0]) || missing.has(a[0])) continue;
      nodes.set(a[0], { name: a[0], parent: i ? chain[i - 1][0] : null, read: false, snps: [],
        formed: null, formedLow: null, formedHigh: null, tmrca: a[1] ?? null, tmrcaLow: a[2] ?? null, tmrcaHigh: a[3] ?? null });
      stats.stubs++;
    }
  }
  // 3. the root: the branch without parent that holds the most branches; the others are left out (warned)
  const kids = new Map();
  for (const n of nodes.values()) if (n.parent != null && nodes.has(n.parent)) (kids.get(n.parent) || kids.set(n.parent, []).get(n.parent)).push(n);
  const tops = [...nodes.values()].filter(n => n.parent == null || !nodes.has(n.parent));
  const sizeOf = top => { let k = 0; const st = [top]; while (st.length) { const x = st.pop(); k++; for (const c of kids.get(x.name) || []) st.push(c); } return k; };
  const sized = tops.map(n => [n, sizeOf(n)]).sort((a, b) => b[1] - a[1] || (a[0].name === "A-PR2921" ? -1 : 0));
  const root = sized[0][0];
  for (const [n, k] of sized.slice(1)) { stats.detached += k; if (warnings.length < 30) warnings.push(`${n.name} (${k} branche(s)) : pas rattachée à ${root.name}, laissée de côté`); }
  // 4. parents first (depth-first from the root), a SNP kept on the first branch that has it
  const order = [], owner = new Map();
  let depth = 0;
  const stack = [[root, 0]];
  while (stack.length) {
    const [n, d] = stack.pop();
    depth = Math.max(depth, d);
    const snps = [];
    for (const v of n.snps || []) {
      const [name, ...aliases] = v;
      if (owner.has(name)) { stats.snpDup++; if (warnings.length < 30) warnings.push(`SNP ${name} présent dans ${owner.get(name)} et ${n.name} : gardé dans ${owner.get(name)}`); continue; }
      owner.set(name, n.name);
      snps.push({ name, aliases });
    }
    order.push({ name: n.name, parent: n === root ? null : n.parent, paragroup: false, snps, formed: n.formed, formedLow: n.formedLow, formedHigh: n.formedHigh,
                 tmrca: n.tmrca, tmrcaLow: n.tmrcaLow, tmrcaHigh: n.tmrcaHigh, depth: d });
    for (const c of (kids.get(n.name) || []).sort((a, b) => (a.name < b.name ? 1 : -1))) stack.push([c, d + 1]);
  }
  if (order.length > MAX_NODES) throw new Error(`Trop de branches (maximum ${MAX_NODES})`);
  const version = (await db.query(`SELECT version FROM phylo.ftdna_branch WHERE status = 'ok' AND version IS NOT NULL ORDER BY fetched_at DESC LIMIT 1`)).rows[0]?.version || null;
  // V0.9.1 the whole tree compiled by ftdnastat (ftdnastat.js): credited as such; V0.9.2 or read from the public FTDNA
  // Y-DNA Haplotree: the source of the last whole-tree import
  const bulk = hasSource ? (await db.query(`SELECT source FROM phylo.ftdna_branch b WHERE ${isBulk("b")} AND status = 'ok' ORDER BY fetched_at DESC LIMIT 1`)).rows[0]?.source : null;
  const viaStat = bulk === "ftdnastat";
  return {
    nodes: order, depth, warnings, stats,
    meta: { root: root.name, upstream: null, slug: FTDNA_SLUG, version,
            source: viaStat ? "FamilyTreeDNA (ftdnastat)" : bulk === "haplotree" ? "FamilyTreeDNA (Y-DNA Haplotree)" : "FamilyTreeDNA Discover",
            license: viaStat ? "CC BY 4.0 (ftdnastat)" : null, licenseUrl: viaStat ? "https://ftdnastat.github.io/en/data/" : null,
            url: "https://discover.familytreedna.com/", repo: null, sourceKey: "ftdna", urlOf: ftdnaStory },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// one job at a time: « check » (preview: what the update would change) or « commit » (the update), in a worker
// ---------------------------------------------------------------------------------------------------------------
let job = null;
const view = j => j && { id: j.id, mode: j.mode, running: !j.finished, step: j.step, by: j.by, auto: !!j.auto,
  startedAt: j.startedAt, finishedAt: j.finishedAt || null, result: j.result || null, error: j.error || null };
const WORKER_LIMITS = { maxOldGenerationSizeMb: Number(process.env.FTDNA_WORKER_MB) || 288 };

export const treeJobRunning = () => !!(job && !job.finished);

/** starts a job; the promise resolves when it ends (its view) */
export function startTreeJob(mode, email, { auto = false } = {}) {
  if (treeJobRunning()) throw Object.assign(new Error("Une mise à jour de l’arbre FTDNA est déjà en cours"), { status: 409 });
  const j = { id: randomUUID(), mode, step: "start", by: email, auto, startedAt: new Date().toISOString(), finished: false };
  j.done = new Promise(resolve => {
    const w = new Worker(new URL("./ftdnaTreeWorker.js", import.meta.url), { resourceLimits: WORKER_LIMITS, workerData: { mode, userEmail: email } });
    w.on("message", m => { if (m.type === "step") j.step = m.step; else if (m.type === "done") { j.result = m.result; j.step = "done"; } });
    w.on("error", e => { j.error = e.code === "ERR_WORKER_OUT_OF_MEMORY" ? "Mémoire insuffisante sur le serveur pour construire l’arbre FTDNA" : e.message || String(e); });
    w.on("exit", code => {
      if (!j.result && !j.error) j.error = `calcul interrompu (code ${code})`;
      j.finished = true; j.finishedAt = new Date().toISOString();
      resolve(view(j));
    });
  });
  job = j;
  return j;
}

export const ftdnaTree = Router();
ftdnaTree.use("/admin/phylo/ftdna-tree", requireAdmin);

/** GET /api/admin/phylo/ftdna-tree — the FTDNA tree (or not yet), the FTDNA branches read, the job */
ftdnaTree.get("/admin/phylo/ftdna-tree", async (_req, res) => {
  const t = (await pool.query(`
    SELECT t.slug, t.root_name AS root, t.source_version AS version, t.imported_at AS "importedAt",
           (SELECT count(*)::int FROM phylo.node n WHERE n.tree_id = t.id) AS nodes,
           (SELECT count(*)::int FROM phylo.node n WHERE n.tree_id = t.id AND n.manual) AS manual,
           (SELECT count(*)::int FROM phylo.node n WHERE n.tree_id = t.id AND NOT n.in_source AND NOT n.manual) AS absent,
           (SELECT count(*)::int FROM phylo.snp s WHERE s.tree_id = t.id) AS snps
      FROM phylo.tree t WHERE t.ftdna_source ORDER BY t.id LIMIT 1`)).rows[0] || null;
  const cache = (await pool.query(`SELECT count(*) FILTER (WHERE status = 'ok')::int AS read, count(*) FILTER (WHERE status <> 'ok')::int AS missing,
                                          max(fetched_at) AS "lastRead", (SELECT version FROM phylo.ftdna_branch WHERE status = 'ok' ORDER BY fetched_at DESC LIMIT 1) AS version
                                     FROM phylo.ftdna_branch`)).rows[0];
  const scans = (await pool.query(`SELECT s.id, s.start, s.status, s.announced, s.fetched, s.reused, s.missing, s.failed, s.version, s.error, s.build, s.origin,
                                          s.started_at AS "startedAt", s.finished_at AS "finishedAt", t.slug AS tree
                                     FROM phylo.ftdna_scan s LEFT JOIN phylo.tree t ON t.id = s.tree_id ORDER BY s.id DESC LIMIT 10`)).rows;
  res.json({ tree: t, cache, scans, job: view(job), slug: FTDNA_SLUG });
});
ftdnaTree.get("/admin/phylo/ftdna-tree/status", (_req, res) => res.json({ job: view(job) }));

/** POST /api/admin/phylo/ftdna-tree/check — preview of the update (202, then /status) */
ftdnaTree.post("/admin/phylo/ftdna-tree/check", (req, res) => {
  try { res.status(202).json({ job: view(startTreeJob("check", req.user.email)) }); }
  catch (e) { res.status(e.status || 500).json({ error: e.message, job: view(job) }); }
});

/** POST /api/admin/phylo/ftdna-tree/commit — the update (or the creation) of the FTDNA tree from the branches read */
ftdnaTree.post("/admin/phylo/ftdna-tree/commit", (req, res) => {
  try { res.status(202).json({ job: view(startTreeJob("commit", req.user.email)) }); }
  catch (e) { res.status(e.status || 500).json({ error: e.message, job: view(job) }); }
});
