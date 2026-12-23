import { Router } from "express";
import { pool } from "../db.js";
import { requireUser, requireAdmin } from "../roles.js";
import { Bad, log, tx, getNode, mayEdit, isAdmin } from "./common.js";
import { snpHits, insertSnps, syncParagroups, dropManualStars } from "./routes.js";
import { VERSION as APP_VERSION } from "../version.js";
import { startTreeJob, treeJobRunning } from "./ftdnaTree.js";
import { yfullUrl } from "./importer.js";

// ---------------------------------------------------------------------------------------------------------------
// V0.8.137 — « 🧭 Balayage FTDNA »: the FamilyTreeDNA Discover phylogeny read from a branch chosen by the administrator
// (one JSON file per branch, https://discover.familytreedna.com/resources/y-dna/<name>.json, then its sub-branches,
// breadth first), compared with a Y-SNP tree of the app (J2, YFull complet…) to find the branches FTDNA knows and the
// tree does not. Decided by the administrator: the app reads FTDNA only when asked to, at one request per second at
// most, under its own name (never a browser's), and stops at once when FTDNA refuses (401, 403, 429). FTDNA's robots.txt
// disallows /resources/y-dna/ and its content has no open licence: reading it is the administrator's decision.
// Kept: the structure (name, parent, sub-branches, SNPs and aliases, version of the FTDNA tree) and, since V0.8.138, the
// ages (formed, TMRCA) and the chain of ancestors; never the texts, ancient samples, countries or projects. Nothing is
// written to a tree of the app without the administrator's decision; the FTDNA tree « ftdna » (ftdnaTree.js) is updated
// at the end of a scan when the administrator leaves that option checked. A scan may also be run without any tree.
// ---------------------------------------------------------------------------------------------------------------

const BASE = (() => {
  const b = String(process.env.FTDNA_BASE || "https://discover.familytreedna.com/resources/y-dna/");
  if (!/^https?:\/\/[^/]+\/.*\/$/.test(b)) throw new Error("FTDNA_BASE invalide");
  return b;
})();
const DELAY = Math.max(10, Number(process.env.FTDNA_DELAY_MS) || 1000);       // between two requests, at least
const MAX_DEFAULT = 2000, MAX_LIMIT = 20000;                                     // requests per scan
const MAX_BYTES = 3 * 1024 * 1024;                                              // one branch file
const UA = `SmartDNA/${APP_VERSION} (Y-DNA genealogy research; one request per second)`;
export const FT_NAME = /^[A-Za-z0-9][A-Za-z0-9.\-~+]{0,79}$/;
const SNP_RE = /^[\p{L}\p{N}][\p{L}\p{N}._\-]{0,39}$/u;
const key = v => String(v ?? "").toUpperCase().replace(/[\s-]/g, "");
const storyUrl = name => `https://discover.familytreedna.com/y-dna/${encodeURIComponent(name)}/story`;

export async function migrateFtdnaScan() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS phylo.ftdna_branch (
      name       TEXT PRIMARY KEY,                    -- FTDNA name (J-L192)
      parent     TEXT,
      children   TEXT[] NOT NULL DEFAULT '{}',
      snps       JSONB NOT NULL DEFAULT '[]',          -- [[name, alias, …], …]
      subclades  INT,                                  -- number of branches below, announced by FTDNA
      version    TEXT,                                 -- version of the FTDNA tree (2026.12.13)
      status     TEXT NOT NULL DEFAULT 'ok',           -- ok | missing (404)
      fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS phylo.ftdna_scan (
      id          SERIAL PRIMARY KEY,
      tree_id     INT NOT NULL REFERENCES phylo.tree(id) ON DELETE CASCADE,
      node_id     INT REFERENCES phylo.node(id) ON DELETE SET NULL,   -- branch of the tree matching the FTDNA start
      start       TEXT NOT NULL,                                       -- FTDNA name of the start
      status      TEXT NOT NULL DEFAULT 'running',                     -- running | done | limit | stopped | refused | error | interrupted
      announced   INT, fetched INT NOT NULL DEFAULT 0, reused INT NOT NULL DEFAULT 0, missing INT NOT NULL DEFAULT 0, failed INT NOT NULL DEFAULT 0,
      max_n       INT NOT NULL, version TEXT, error TEXT,
      started_by  TEXT, started_at TIMESTAMPTZ NOT NULL DEFAULT now(), finished_at TIMESTAMPTZ
    );
    CREATE INDEX IF NOT EXISTS phylo_ftdna_scan_tree ON phylo.ftdna_scan (tree_id, id DESC);
    CREATE TABLE IF NOT EXISTS phylo.ftdna_match (
      tree_id     INT NOT NULL REFERENCES phylo.tree(id) ON DELETE CASCADE,
      ftdna       TEXT NOT NULL,
      kind        TEXT NOT NULL,                       -- root | same | new | split | doubt | missing
      node_id     INT REFERENCES phylo.node(id) ON DELETE SET NULL,     -- same: the branch of the tree
      host_id     INT REFERENCES phylo.node(id) ON DELETE SET NULL,     -- where it hangs in the tree (its own branch, else its parent's)
      shared      INT NOT NULL DEFAULT 0, total INT NOT NULL DEFAULT 0, -- SNPs found in the tree / SNPs of the FTDNA branch
      candidates  JSONB,
      decision    TEXT,                                -- NULL | accepted | refused | same (a doubt: chosen_id) | new (a doubt treated as new)
      chosen_id   INT REFERENCES phylo.node(id) ON DELETE SET NULL,
      applied_id  INT REFERENCES phylo.node(id) ON DELETE SET NULL,     -- branch created when accepted
      decided_by  TEXT, decided_at TIMESTAMPTZ,
      PRIMARY KEY (tree_id, ftdna)
    );
    -- V0.8.138: ages (years before present, 1950) and chain of ancestors [[name, tmrca, low, high], …] (top first);
    -- a scan without tree (only the FTDNA tree), and whether it updates the FTDNA tree at its end
    ALTER TABLE phylo.ftdna_branch ADD COLUMN IF NOT EXISTS formed INT, ADD COLUMN IF NOT EXISTS formed_low INT, ADD COLUMN IF NOT EXISTS formed_high INT,
      ADD COLUMN IF NOT EXISTS tmrca INT, ADD COLUMN IF NOT EXISTS tmrca_low INT, ADD COLUMN IF NOT EXISTS tmrca_high INT,
      ADD COLUMN IF NOT EXISTS ancestors JSONB;
    ALTER TABLE phylo.ftdna_scan ALTER COLUMN tree_id DROP NOT NULL;
    ALTER TABLE phylo.ftdna_scan ADD COLUMN IF NOT EXISTS build BOOLEAN NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS built JSONB;
    -- V0.8.140: « file » = branch files sent by the administrator (nothing read at FTDNA by the app); NULL = a scan
    ALTER TABLE phylo.ftdna_scan ADD COLUMN IF NOT EXISTS origin TEXT;
    -- V0.8.141: origin « yfull » = the FTDNA tree compared with the whole YFull tree; « cache » = a tree compared with the FTDNA
    -- branches already read (nothing read at FTDNA). The whole YFull tree in the shape of the FTDNA branches (paragroups left out):
    ALTER TABLE phylo.tree ADD COLUMN IF NOT EXISTS full_source BOOLEAN NOT NULL DEFAULT false;   -- also in yfullFull.js (order of the migrations)
    CREATE OR REPLACE VIEW phylo.yfull_branch AS
      SELECT n.name, p.name AS parent,
             ARRAY(SELECT c.name FROM phylo.node c WHERE c.parent_id = n.id AND NOT c.is_paragroup ORDER BY c.name) AS children,
             coalesce((SELECT jsonb_agg(to_jsonb(ARRAY[s.name] || s.aliases) ORDER BY s.id) FROM phylo.snp s WHERE s.node_id = n.id), '[]'::jsonb) AS snps,
             'ok'::text AS status, NULL::int AS subclades, t.source_version AS version
        FROM phylo.node n JOIN phylo.tree t ON t.id = n.tree_id AND t.full_source LEFT JOIN phylo.node p ON p.id = n.parent_id
       WHERE NOT n.is_paragroup;
    UPDATE phylo.ftdna_scan SET status = 'interrupted', finished_at = now() WHERE status = 'running';
  `);
}

/** "J-L192", ".../resources/y-dna/J-L192.json", ".../y-dna/j-l192/story", ".../HaplogroupSearch/j-l192" → "J-L192" */
export function startName(input) {
  let s = String(input ?? "").trim();
  if (/^https?:\/\//i.test(s)) {
    let u;
    try { u = new URL(s); } catch { throw new Bad(400, "Adresse invalide"); }
    if (u.hostname !== "discover.familytreedna.com") throw new Bad(400, "L’adresse doit être sur discover.familytreedna.com");
    const m = u.pathname.match(/\/(?:resources\/)?y-dna\/([^/]+?)(?:\.json)?(?:\/|$)/i) || u.pathname.match(/\/HaplogroupSearch\/([^/]+)/i);
    if (!m) throw new Bad(400, "Adresse FTDNA non reconnue (…/y-dna/<branche>/story ou …/resources/y-dna/<branche>.json)");
    s = decodeURIComponent(m[1]);
  }
  s = s.replace(/\.json$/i, "").toUpperCase();
  if (!FT_NAME.test(s)) throw new Bad(400, "Nom de branche FTDNA invalide (ex. J-L192)");
  return s;
}

class Stop extends Error {}
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** reads one branch file: { name, parent, children, snps, subclades, version } | { missing: true }; throws Stop when FTDNA
 *  refuses, Error after the retries */
async function readBranch(name, job) {
  const url = BASE + encodeURIComponent(name) + ".json";
  let last = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await pause(job, DELAY * (attempt === 1 ? 5 : 15));
    if (job?.stopped) throw new Stop("stopped");
    let r;
    try {
      r = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(20000) });
    } catch (e) { last = e.name === "TimeoutError" ? "délai dépassé" : "réseau indisponible"; continue; }
    if (r.status === 404) { await r.body?.cancel().catch(() => {}); return { missing: true }; }
    if ([401, 403, 429].includes(r.status)) { await r.body?.cancel().catch(() => {}); throw new Stop(`FTDNA refuse la lecture (HTTP ${r.status}) : balayage arrêté`); }
    if (r.status >= 500) { await r.body?.cancel().catch(() => {}); last = `HTTP ${r.status}`; continue; }
    if (!r.ok) { await r.body?.cancel().catch(() => {}); throw new Error(`HTTP ${r.status}`); }
    if (Number(r.headers.get("content-length")) > MAX_BYTES) { await r.body?.cancel().catch(() => {}); throw new Error("fichier trop gros"); }
    const text = await r.text();
    if (text.length > MAX_BYTES) throw new Error("fichier trop gros");
    let d;
    try { d = JSON.parse(text); } catch { throw new Error("fichier illisible"); }
    return parseBranch(d, name);
  }
  throw new Error(last || "lecture impossible");
}
const pause = async (job, ms) => { const end = Date.now() + ms; while (Date.now() < end && !job?.stopped) await sleep(Math.min(200, end - Date.now())); };

/** the structure of a FTDNA branch file (validated; anything else left out) */
export function parseBranch(d, asked) {
  const h = d?.haplogroup;
  if (!h || typeof h.name !== "string" || !FT_NAME.test(h.name)) throw new Error("fichier sans branche FTDNA");
  if (asked && h.name.toUpperCase() !== String(asked).toUpperCase()) throw new Error(`fichier d’une autre branche (${h.name})`);
  const kids = Array.isArray(d.descendants?.children) ? d.descendants.children.filter(x => typeof x === "string" && FT_NAME.test(x)) : [];
  const snps = [];
  for (const v of Array.isArray(d.variants) ? d.variants : []) {
    const names = [v?.name, ...(Array.isArray(v?.aliases) ? v.aliases : [])].filter(x => typeof x === "string").map(x => x.trim()).filter(x => SNP_RE.test(x));
    if (names.length) snps.push([...new Set(names)].slice(0, 20));
    if (snps.length >= 2000) break;
  }
  const t = d.tree || {};
  const version = [t.version_major, t.version_minor, t.version_micro].every(x => Number.isInteger(x)) ? `${t.version_major}.${t.version_minor}.${t.version_micro}` : null;
  const sub = Number(d.upgrades?.bigy?.subclades);
  const parent = typeof h.parent_name === "string" && FT_NAME.test(h.parent_name) ? h.parent_name : null;
  // V0.8.138: ages (FTDNA gives years of the era, negative before it) and the chain of ancestors of the FTDNA tree (those
  // with an id: the branches of the tree; the older divergences listed above its root are left out)
  const [formed, formedLow, formedHigh] = ageOf(d.time?.formed), [tmrca, tmrcaLow, tmrcaHigh] = ageOf(d.time?.tmrca);
  const ancestors = (Array.isArray(d.ancestors) ? d.ancestors : [])
    .filter(a => a && a.id != null && typeof a.name === "string" && FT_NAME.test(a.name) && a.name.toUpperCase() !== h.name.toUpperCase())
    .slice(0, 500).map(a => [a.name, ...ageOf(a.tmrca)]);
  if (parent && ancestors.at(-1)?.[0] !== parent) ancestors.push([parent, null, null, null]);
  return { name: h.name, parent, children: [...new Set(kids)].slice(0, 5000), snps, subclades: Number.isInteger(sub) && sub >= 0 ? sub : null, version,
           formed, formedLow, formedHigh, tmrca, tmrcaLow, tmrcaHigh, ancestors };
}
/** a year of the era (-5244 = 5244 BCE) → years before present (1950); null when absent or out of range */
export const yearToBp = y => { if (typeof y !== "number" || !Number.isFinite(y)) return null; const v = Math.round(1950 - y); return v >= 0 && v < 1e6 ? v : null; };
const ageOf = a => (a && typeof a === "object" ? [yearToBp(a.mean), yearToBp(a.youngest), yearToBp(a.oldest)] : [null, null, null]);

const store = (db, b) => db.query(`
  INSERT INTO phylo.ftdna_branch (name, parent, children, snps, subclades, version, status, fetched_at, formed, formed_low, formed_high, tmrca, tmrca_low, tmrca_high, ancestors)
  VALUES ($1, $2, $3, $4, $5, $6, $7, now(), $8, $9, $10, $11, $12, $13, $14)
  ON CONFLICT (name) DO UPDATE SET parent = EXCLUDED.parent, children = EXCLUDED.children, snps = EXCLUDED.snps, subclades = EXCLUDED.subclades,
                                   version = EXCLUDED.version, status = EXCLUDED.status, fetched_at = now(), formed = EXCLUDED.formed, formed_low = EXCLUDED.formed_low,
                                   formed_high = EXCLUDED.formed_high, tmrca = EXCLUDED.tmrca, tmrca_low = EXCLUDED.tmrca_low, tmrca_high = EXCLUDED.tmrca_high,
                                   ancestors = EXCLUDED.ancestors`,
  [b.name, b.parent ?? null, b.children || [], JSON.stringify(b.snps || []), b.subclades ?? null, b.version ?? null, b.missing ? "missing" : "ok",
   b.formed ?? null, b.formedLow ?? null, b.formedHigh ?? null, b.tmrca ?? null, b.tmrcaLow ?? null, b.tmrcaHigh ?? null, b.ancestors ? JSON.stringify(b.ancestors) : null]);

// ---------------------------------------------------------------------------------------------------------------
// the scan: one at a time, in the server (network bound: the files are small, one every DELAY ms)
// ---------------------------------------------------------------------------------------------------------------
let job = null;
const view = j => j && { id: j.id, treeId: j.treeId, slug: j.slug, start: j.start, running: !j.finished, status: j.status, announced: j.announced,
  done: j.done, fetched: j.fetched, reused: j.reused, missing: j.missing, failed: j.failed, queue: j.queue?.length ?? 0, max: j.max,
  current: j.current || null, version: j.version || null, error: j.error || null, by: j.by, startedAt: j.startedAt, finishedAt: j.finishedAt || null,
  matching: !!j.matching, build: !!j.build, building: !!j.building, built: j.built || null };

async function runScan(j) {
  const save = () => pool.query(`UPDATE phylo.ftdna_scan SET announced = $2, fetched = $3, reused = $4, missing = $5, failed = $6, version = $7 WHERE id = $1`,
                                [j.id, j.announced, j.fetched, j.reused, j.missing, j.failed, j.version]).catch(() => {});
  let lastNet = 0, fails = 0;
  const net = async name => {
    const wait = lastNet + DELAY - Date.now();
    if (wait > 0) await pause(j, wait);
    if (j.stopped) throw new Stop("stopped");
    lastNet = Date.now();
    j.current = name;
    return readBranch(name, j);
  };
  try {
    // the start: always read again (it gives the current version of the FTDNA tree)
    const root = await net(j.start);
    if (root.missing) throw new Stop(`Branche FTDNA introuvable : ${j.start}`);
    j.fetched++; await store(pool, root);
    j.version = root.version; j.announced = (root.subclades ?? 0) + 1; j.done = 1;
    const seen = new Set([root.name.toUpperCase()]);
    j.queue = [...root.children];
    while (j.queue.length) {
      if (j.stopped) throw new Stop("stopped");
      const name = j.queue.shift();
      if (seen.has(name.toUpperCase())) continue;
      seen.add(name.toUpperCase());
      // a branch read before, from the same version of the FTDNA tree: kept (no request)
      const old = (await pool.query(`SELECT name, children, status FROM phylo.ftdna_branch WHERE name = $1 AND version IS NOT DISTINCT FROM $2`, [name, j.version])).rows[0];
      if (old && !j.refresh) {
        j.reused++; j.done++;
        if (old.status === "ok") j.queue.push(...old.children);
        continue;
      }
      if (j.fetched >= j.max) { j.queue.unshift(name); seen.delete(name.toUpperCase()); j.status = "limit"; break; }
      let b;
      try { b = await net(name); fails = 0; } catch (e) {
        if (e instanceof Stop) throw e;
        j.failed++; fails++;
        if (fails >= 5) throw new Stop(`5 erreurs de suite (${e.message}) : balayage arrêté`);
        continue;
      }
      j.fetched++; j.done++;
      if (b.missing) { j.missing++; await store(pool, { name, missing: true, version: j.version }); continue; }
      if (b.version && j.version && b.version !== j.version) j.versions = (j.versions || 0) + 1;
      await store(pool, b);
      j.queue.push(...b.children);
      if (j.done % 10 === 0) await save();
    }
    if (j.status !== "limit") j.status = "done";
  } catch (e) {
    if (e instanceof Stop) { j.status = j.stopped ? "stopped" : "refused"; if (!j.stopped) j.error = e.message; }
    else { j.status = "error"; j.error = e.message || String(e); }
  }
  j.current = null;
  await save();
  // the comparison with the tree, also after a stop (what was read counts)
  if (j.treeId) {
    j.matching = true;
    try { await matchTree(pool, j.treeId); } catch (e) { j.error = [j.error, `comparaison : ${e.message}`].filter(Boolean).join(" · "); }
    j.matching = false;
  }
  // V0.8.138: the FTDNA tree updated (or created) with the branches read, when asked and something was read
  if (j.build && j.done > 0) {
    j.building = true;
    try {
      const r = await startTreeJob("commit", j.by, { auto: true }).done;
      j.built = r.error ? { error: r.error } : { nodes: r.result?.nodes, newNodes: r.result?.newNodes, absent: r.result?.absent, slug: r.result?.slug };
    } catch (e) { j.built = { error: e.message }; }
    j.building = false;
  }
  j.finished = true; j.finishedAt = new Date().toISOString();
  await pool.query(`UPDATE phylo.ftdna_scan SET status = $2, error = $3, built = $4, finished_at = now() WHERE id = $1`, [j.id, j.status, j.error || null, j.built || null]).catch(() => {});
  // V0.8.139 a part of the FTDNA tree read to the end may become the reference of a tree: positions computed again
  if (j.status === "done") await pool.query(`UPDATE phylo.tree SET shape_dirty = true WHERE NOT shape_dirty`).catch(() => {});
  if (j.treeId)
    await log(pool, j.treeId, j.nodeId, "ftdna-scan", { start: j.start, status: j.status, announced: j.announced, fetched: j.fetched, reused: j.reused,
                                                       missing: j.missing, failed: j.failed, version: j.version, error: j.error || null }, j.by).catch(() => {});
}

// ---------------------------------------------------------------------------------------------------------------
// comparison with a tree: top down from each start, a FTDNA branch is looked for only under the branch of the tree
// where its parent was found (its SNPs and aliases, recurrent SNPs left out)
// ---------------------------------------------------------------------------------------------------------------
// V0.8.141 the source a tree is compared with: the FTDNA branches read, or for the FTDNA tree itself the whole YFull tree
// (same rows: name, parent, children, snps, status, version). The matches of the FTDNA tree (phylo.ftdna_match) hold YFull names.
const SRC = {
  ftdna: { key: "ftdna", table: "phylo.ftdna_branch", label: "FamilyTreeDNA Discover", url: name => storyUrl(name) },
  yfull: { key: "yfull", table: "phylo.yfull_branch", label: "YFull YTree", url: name => yfullUrl(name) },
};
async function srcOf(db, treeId) {
  const f = (await db.query(`SELECT ftdna_source FROM phylo.tree WHERE id = $1`, [treeId])).rows[0]?.ftdna_source;
  return f ? SRC.yfull : SRC.ftdna;
}
const effNode = m => (m ? m.applied_id || (m.decision === "same" && m.chosen_id) || ((m.kind === "same" || m.kind === "root") && m.node_id) || null : null);
const hostOf = m => effNode(m) || m?.host_id || null;

/** the branches of the tree under `rootId` (itself included): rows, children lists and pre/post numbers */
async function subtree(db, rootId) {
  const rows = (await db.query(`
    WITH RECURSIVE d AS (SELECT id, parent_id, name, is_paragroup FROM phylo.node WHERE id = $1
                         UNION ALL SELECT n.id, n.parent_id, n.name, n.is_paragroup FROM phylo.node n JOIN d ON n.parent_id = d.id)
    SELECT * FROM d`, [rootId])).rows;
  const byId = new Map(rows.map(r => [r.id, { ...r, kids: [] }]));
  for (const r of byId.values()) if (r.id !== rootId) byId.get(r.parent_id)?.kids.push(r);
  let c = 0;
  const stack = [[byId.get(rootId), 0]];
  while (stack.length) {                                        // iterative DFS (deep trees)
    const top = stack[stack.length - 1], [n, i] = top;
    if (i === 0) n.pre = c++;
    if (i < n.kids.length) { top[1]++; stack.push([n.kids[i], 0]); } else { n.post = c++; stack.pop(); }
  }
  return byId;
}
const under = (byId, a, b) => { const x = byId.get(a), y = byId.get(b); return !!x && !!y && x.pre <= y.pre && y.post <= x.post; };

/** recomputes phylo.ftdna_match of a tree from its scans and the FTDNA branches read (decisions kept) */
export async function matchTree(db, treeId) {
  const src = await srcOf(db, treeId);
  const starts = (await db.query(`SELECT DISTINCT ON (start) start, node_id FROM phylo.ftdna_scan WHERE tree_id = $1 AND node_id IS NOT NULL ORDER BY start, id DESC`, [treeId])).rows;
  const prev = new Map((await db.query(`SELECT * FROM phylo.ftdna_match WHERE tree_id = $1`, [treeId])).rows.map(m => [m.ftdna, m]));
  const recurrent = new Set((await db.query(`SELECT name, aliases FROM phylo.snp_recurrent WHERE tree_id = $1`, [treeId])).rows.flatMap(r => [r.name, ...(r.aliases || [])]).map(key));
  // the widest start first: a start inside another one keeps its own anchor
  const sized = [];
  for (const s of starts) {
    const byId = await subtree(db, s.node_id);
    if (byId.size) sized.push({ ...s, byId });
  }
  sized.sort((a, b) => b.byId.size - a.byId.size);
  const out = new Map();
  for (const s of sized) {
    const { byId } = s;
    const ids = [...byId.keys()];
    const snpOf = new Map();                                    // key → node id (in this part of the tree)
    for (const r of (await db.query(`SELECT node_id, name, aliases FROM phylo.snp WHERE node_id = ANY($1::int[])`, [ids])).rows)
      for (const k of [r.name, ...(r.aliases || [])].map(key)) if (!recurrent.has(k) && !snpOf.has(k)) snpOf.set(k, r.node_id);
    const branches = new Map();
    const load = async names => {
      const want = names.filter(n => !branches.has(n));
      if (!want.length) return;
      for (const r of (await db.query(`SELECT name, parent, children, snps, status FROM ${src.table} WHERE name = ANY($1::text[])`, [want])).rows) branches.set(r.name, r);
    };
    await load([s.start]);
    const root = branches.get(s.start);
    if (!root || root.status !== "ok") continue;
    const rootPrev = prev.get(s.start);
    const rootSnps = root.snps.length;
    out.set(s.start, { ftdna: s.start, kind: "root", node_id: s.node_id, host_id: s.node_id, shared: countOn(root.snps, snpOf, recurrent, x => x === s.node_id), total: rootSnps, candidates: null, keep: rootPrev });
    let level = [s.start];
    while (level.length) {
      const next = [];
      await load(level.flatMap(n => branches.get(n)?.status === "ok" ? branches.get(n).children : []));
      for (const pName of level) {
        const p = branches.get(pName), pm = out.get(pName);
        if (!p || p.status !== "ok") continue;
        const P = hostOf({ ...pm, ...pick(pm.keep) });
        for (const cName of p.children) {
          const c = branches.get(cName);
          if (!c) continue;                                     // not read yet: the frontier
          const old = prev.get(cName);
          const m = { ftdna: cName, keep: old, node_id: null, host_id: P, shared: 0, total: c.snps.length, candidates: null };
          if (c.status !== "ok") { m.kind = "missing"; out.set(cName, m); continue; }
          // count, per branch of the tree under P (P itself included), the SNPs of c found there
          const per = new Map();
          for (const v of c.snps) {
            const hit = new Set();
            for (const k of v.map(key)) { const id = snpOf.get(k); if (id != null && !recurrent.has(k) && under(byId, P, id)) hit.add(id); }
            for (const id of hit) per.set(id, (per.get(id) || 0) + 1);
          }
          const ranked = [...per.entries()].sort((a, b) => b[1] - a[1] || byId.get(a[0]).pre - byId.get(b[0]).pre);
          m.candidates = ranked.slice(0, 3).map(([id, n]) => ({ id, name: byId.get(id).name, n }));
          if (!ranked.length) m.kind = "new";
          else {
            const [best, n] = ranked[0], tie = ranked[1] && ranked[1][1] === n;
            m.shared = n;
            if (best === P && !tie) m.kind = "split";
            else if (!tie && (n >= 3 || n / Math.max(1, c.snps.length) >= 0.5)) { m.kind = "same"; m.node_id = best; m.host_id = best; }
            else m.kind = "doubt";
          }
          out.set(cName, m);
          next.push(cName);
        }
      }
      level = next;
    }
  }
  // write: computed rows (decisions kept), rows not reached any more dropped unless decided
  const w = await pool.connect();
  try {
    await w.query("BEGIN");
    await w.query(`DELETE FROM phylo.ftdna_match WHERE tree_id = $1 AND decision IS NULL AND NOT (ftdna = ANY($2::text[]))`, [treeId, [...out.keys()]]);
    const rows = [...out.values()];
    for (let i = 0; i < rows.length; i += 500) {
      const part = rows.slice(i, i + 500);
      await w.query(`
        INSERT INTO phylo.ftdna_match (tree_id, ftdna, kind, node_id, host_id, shared, total, candidates)
        SELECT $1, x.ftdna, x.kind, x.node_id, x.host_id, x.shared, x.total, x.candidates
          FROM jsonb_to_recordset($2::jsonb) AS x(ftdna text, kind text, node_id int, host_id int, shared int, total int, candidates jsonb)
        ON CONFLICT (tree_id, ftdna) DO UPDATE SET kind = EXCLUDED.kind, node_id = EXCLUDED.node_id, host_id = EXCLUDED.host_id, shared = EXCLUDED.shared,
                                                   total = EXCLUDED.total, candidates = EXCLUDED.candidates`,
        [treeId, JSON.stringify(part.map(({ keep, ...m }) => m))]);   // eslint-disable-line no-unused-vars
    }
    await w.query("COMMIT");
  } catch (e) { await w.query("ROLLBACK").catch(() => {}); throw e; } finally { w.release(); }
  return out.size;
}
const pick = k => (k ? { decision: k.decision, chosen_id: k.chosen_id, applied_id: k.applied_id } : {});
function countOn(snps, snpOf, recurrent, ok) {
  let n = 0;
  for (const v of snps) if (v.map(key).some(k => !recurrent.has(k) && ok(snpOf.get(k)))) n++;
  return n;
}

// ---------------------------------------------------------------------------------------------------------------
// synthesis under a branch X of the tree: branches of the tree found at FTDNA, swept but known by the tree only, not
// swept yet; FTDNA branches by kind; files not read yet
// ---------------------------------------------------------------------------------------------------------------
async function state(db, treeId) {
  const src = await srcOf(db, treeId);
  const matches = (await db.query(`SELECT m.*, b.parent, b.children, b.status AS bstatus, b.subclades, b.version, jsonb_array_length(b.snps) AS nsnps
                                     FROM phylo.ftdna_match m JOIN ${src.table} b ON b.name = m.ftdna WHERE m.tree_id = $1`, [treeId])).rows;
  const byName = new Map(matches.map(m => [m.ftdna, m]));
  const known = new Set((await db.query(`SELECT name FROM ${src.table} WHERE name = ANY($1::text[])`,
                                       [[...new Set(matches.flatMap(m => m.children || []))]])).rows.map(r => r.name));
  const same = new Map();                                       // node id → FTDNA name
  const hosts = new Set(), frontierAt = new Map();               // host node → FTDNA names not read yet
  for (const m of matches) {
    const e = effNode(m);
    if (e) same.set(e, m.ftdna);
    if (m.bstatus !== "ok") continue;
    const h = hostOf(m);
    if (h) hosts.add(h);
    for (const c of m.children || []) {
      if (byName.has(c) && known.has(c)) continue;
      if (!frontierAt.has(h)) frontierAt.set(h, []);
      frontierAt.get(h).push({ name: c, parent: m.ftdna });
    }
  }
  return { matches, byName, same, hosts, frontierAt, src };
}

/** status of each branch under X: s = same | only | todo; nearest host above X found by walking up */
async function statuses(db, treeId, xId, st) {
  const byId = await subtree(db, xId);
  const up = (await db.query(`WITH RECURSIVE a AS (SELECT parent_id AS id FROM phylo.node WHERE id = $1
                                UNION ALL SELECT n.parent_id FROM phylo.node n JOIN a ON n.id = a.id WHERE n.parent_id IS NOT NULL)
                              SELECT id FROM a WHERE id IS NOT NULL`, [xId])).rows.map(r => r.id);
  const above = up.find(id => st.hosts.has(id)) ?? null;
  const status = new Map();
  const stack = [[byId.get(xId), st.hosts.has(xId) ? xId : above]];
  while (stack.length) {
    const [n, h0] = stack.pop();
    const h = st.hosts.has(n.id) ? n.id : h0;
    if (!n.is_paragroup) status.set(n.id, st.same.has(n.id) ? "same" : h == null || st.frontierAt.has(h) ? "todo" : "only");
    for (const k of n.kids) stack.push([k, h]);
  }
  return { byId, status };
}

async function treeBySlug(db, slug, user) {
  const t = (await db.query(`SELECT id, slug, root_name AS root, full_source AS "full", ftdna_source AS ftdna FROM phylo.tree WHERE slug = $1`, [String(slug || "")])).rows[0];
  if (!t) throw new Bad(404, "Arbre introuvable");
  await mayEdit(db, user, t.id);
  return t;
}
async function nodeIn(db, t, id) {
  const n = Number(id)
    ? (await db.query(`SELECT id, name, parent_id FROM phylo.node WHERE id = $1 AND tree_id = $2`, [Number(id), t.id])).rows[0]
    : (await db.query(`SELECT id, name, parent_id FROM phylo.node WHERE tree_id = $1 AND parent_id IS NULL ORDER BY id LIMIT 1`, [t.id])).rows[0];
  if (!n) throw new Bad(404, "Branche introuvable dans cet arbre");
  return n;
}

export async function synthesis(db, t, x) {
  const st = await state(db, t.id);
  const { byId, status } = await statuses(db, t.id, x.id, st);
  const count = () => ({ total: 0, same: 0, only: 0, todo: 0, ftNew: 0 });
  const all = count(), perKid = new Map();
  const top = new Map();                                        // node → its direct child of X (or X)
  const xNode = byId.get(x.id);
  for (const k of xNode.kids) if (!k.is_paragroup) perKid.set(k.id, { id: k.id, name: k.name, ...count() });
  const stack = xNode.kids.map(k => [k, k.id]);
  top.set(x.id, null);
  while (stack.length) { const [n, k] = stack.pop(); top.set(n.id, k); for (const c of n.kids) stack.push([c, k]); }
  for (const [id, s] of status) {
    all.total++; all[s]++;
    const k = perKid.get(top.get(id));
    if (k) { k.total++; k[s]++; }
  }
  // FTDNA side: branches whose place in the tree is under X
  const ft = { same: 0, new: 0, split: 0, doubt: 0, missing: 0, accepted: 0, refused: 0, pending: 0 };
  const versions = new Set();
  for (const m of st.matches) {
    const h = hostOf(m);
    if (h == null || !byId.has(h) || m.kind === "root") continue;
    if (m.version) versions.add(m.version);
    const kind = m.applied_id || m.decision === "same" ? "same" : m.kind;
    ft[kind] = (ft[kind] || 0) + 1;
    if (m.decision === "accepted") ft.accepted++;
    else if (m.decision === "refused") ft.refused++;
    else if (["new", "split", "doubt"].includes(m.kind) && !m.applied_id && m.decision !== "same") ft.pending++;
    if ((m.kind === "new" || m.kind === "split") && !m.applied_id && m.decision !== "refused") {
      const k = perKid.get(top.get(h)); if (k) k.ftNew++;
      all.ftNew++;
    }
  }
  // files not read yet under X (or above it, on its host)
  const frontier = [];
  for (const [h, list] of st.frontierAt) if (byId.has(h)) for (const f of list) frontier.push({ ...f, host: byId.get(h).name, hostId: h });
  // FTDNA reading progress: the FTDNA branch of X, the branches announced under it and those read
  const fx = st.same.get(x.id) ? st.byName.get(st.same.get(x.id)) : null;
  let reading = null;
  if (fx && st.src.key === "ftdna") {
    let read = 0;
    const q = [fx.ftdna], seen = new Set();
    const rows = new Map((await db.query(`SELECT name, children, status FROM phylo.ftdna_branch`)).rows.map(r => [r.name, r]));
    while (q.length) { const n = q.pop(); if (seen.has(n)) continue; seen.add(n); const r = rows.get(n); if (!r) continue; read++; if (r.status === "ok") q.push(...r.children); }
    reading = { ftdna: fx.ftdna, announced: fx.subclades != null ? fx.subclades + 1 : null, read, version: fx.version };
  }
  const scans = (await db.query(`SELECT s.id, s.start, s.status, s.announced, s.fetched, s.reused, s.missing, s.failed, s.version, s.error, s.origin,
                                        s.started_at AS "startedAt", s.finished_at AS "finishedAt", n.name AS node
                                   FROM phylo.ftdna_scan s LEFT JOIN phylo.node n ON n.id = s.node_id WHERE s.tree_id = $1 ORDER BY s.id DESC LIMIT 10`, [t.id])).rows;
  return { tree: t, node: { id: x.id, name: x.name, ftdna: fx?.ftdna || null }, branches: all, kids: [...perKid.values()].sort((a, b) => b.total - a.total),
           ftdna: ft, versions: [...versions].sort(), reading, frontier: { n: frontier.length, list: frontier.slice(0, 300) }, scans,
           anyScan: scans.length > 0, job: job && job.treeId === t.id ? view(job) : null, src: st.src.key };
}

// ---------------------------------------------------------------------------------------------------------------
// decisions: accepting a FTDNA branch known by FTDNA only creates it in the tree (manual branch, kept by the YFull
// updates): its SNPs not in the tree are added, those on the branch above it move down to it, the branches of the tree
// that FTDNA puts under it move under it. One journal operation per branch, undone from the journal (« ↶ Annuler »).
// ---------------------------------------------------------------------------------------------------------------
async function applyNew(db, t, m, email) {
  const src = await srcOf(db, t.id);
  const b = (await db.query(`SELECT * FROM ${src.table} WHERE name = $1`, [m.ftdna])).rows[0];
  if (!b || b.status !== "ok") throw new Bad(409, src.key === "yfull" ? `${m.ftdna} : branche absente de l’arbre YFull complet` : `${m.ftdna} : fichier FTDNA absent`);
  const pm = b.parent ? (await db.query(`SELECT * FROM phylo.ftdna_match WHERE tree_id = $1 AND ftdna = $2`, [t.id, b.parent])).rows[0] : null;
  const Tid = (pm && hostOf(pm)) || m.host_id;
  if (!Tid) throw new Bad(409, `${m.ftdna} : place dans l’arbre inconnue`);
  const T = await getNode(db, Tid);
  if (T.tree_id !== t.id || T.is_paragroup) throw new Bad(409, `${m.ftdna} : place dans l’arbre invalide`);
  if ((await db.query(`SELECT 1 FROM phylo.node WHERE tree_id = $1 AND upper(name) = upper($2)`, [t.id, b.name])).rowCount)
    throw new Bad(409, `${b.name} : une branche de ce nom existe déjà dans l’arbre (choisissez « c’est cette branche »)`);
  // SNPs: new ones added, those on T moved down, those elsewhere left where they are
  const variants = b.snps.map(v => ({ name: v[0], aliases: v.slice(1) }));
  const hits = await snpHits(db, t.id, variants.flatMap(v => [v.name, ...v.aliases].map(key)));
  const hitOf = v => { const ks = [v.name, ...v.aliases].map(key); return hits.find(h => [h.name, ...(h.aliases || [])].map(key).some(k => ks.includes(k))) || null; };
  const add = [], move = [], skipped = [];
  for (const v of variants) {
    const h = hitOf(v);
    if (!h) add.push(v);
    else if (h.node_id === T.id) { if (!move.some(x => x.id === h.id)) move.push(h); }
    else skipped.push({ snp: v.name, on: h.node });
  }
  if (move.length) {
    const left = (await db.query(`SELECT count(*)::int AS n FROM phylo.snp WHERE node_id = $1 AND NOT (id = ANY($2::int[]))`, [T.id, move.map(h => h.id)])).rows[0].n;
    if (!left) throw new Bad(409, `${b.name} : tous les SNP de ${T.name} iraient à la nouvelle branche (${T.name} doit en garder au moins un)`);
  }
  // the branches of the tree that FTDNA puts under b (its descendants found in the tree), direct children of T
  const desc = (await db.query(`
    WITH RECURSIVE d AS (SELECT unnest(children) AS name FROM ${src.table} WHERE name = $2
                         UNION SELECT unnest(x.children) FROM ${src.table} x JOIN d ON x.name = d.name)
    SELECT m.* FROM phylo.ftdna_match m JOIN d ON d.name = m.ftdna WHERE m.tree_id = $1`, [t.id, b.name])).rows;
  const inside = new Set(desc.map(effNode).filter(Boolean));
  const adopt = (await db.query(`SELECT id, name, manual, manual_parent FROM phylo.node WHERE parent_id = $1 AND NOT is_paragroup AND id = ANY($2::int[]) ORDER BY id`,
                                [T.id, [...inside]])).rows;
  const n = (await db.query(`INSERT INTO phylo.node (tree_id, name, parent_id, manual, inserted, in_source, notes, updated_by)
                             VALUES ($1, $2, $3, true, $4, true, $5, $6) RETURNING id`,
                            [t.id, b.name, T.id, adopt.length > 0, `${src.label}${b.version ? ` (arbre ${b.version})` : ""}`, email])).rows[0];
  await insertSnps(db, t.id, n.id, add);
  const moved = [];
  for (const h of move) {
    const prevMove = h.manual ? null : (await db.query(`SELECT from_node, node_id FROM phylo.snp_move WHERE tree_id = $1 AND snp_name = $2`, [t.id, h.name])).rows[0] || null;
    await db.query(`UPDATE phylo.snp SET node_id = $2 WHERE id = $1`, [h.id, n.id]);
    if (!h.manual) await db.query(`INSERT INTO phylo.snp_move (tree_id, snp_name, from_node, node_id, created_by) VALUES ($1, $2, $3, $4, $5)
                                   ON CONFLICT (tree_id, snp_name) DO UPDATE SET from_node = EXCLUDED.from_node, node_id = EXCLUDED.node_id`, [t.id, h.name, T.name, n.id, email]);
    moved.push({ snp: h.name, manual: h.manual, prevMove });
  }
  if (adopt.length) await db.query(`UPDATE phylo.node SET parent_id = $2, manual_parent = NOT manual, updated_at = now(), updated_by = $3 WHERE id = ANY($1::int[])`,
                                   [adopt.map(a => a.id), n.id, email]);
  await db.query(`INSERT INTO phylo.node_source (node_id, source, ext_name, url, version, retrieved_at) VALUES ($1, $5, $2, $3, $4, now())
                  ON CONFLICT (node_id, source) DO NOTHING`, [n.id, b.name, src.url(b.name), b.version, src.key]);
  const paragroups = await syncParagroups(db, [n.id, T.id], email);
  const changes = { name: b.name, parent: T.name, parentId: T.id, ftdna: b.name, source: src.key, kind: m.kind, decision: m.decision, version: b.version, added: add.map(v => v.name), moved, skipped,
                    adopted: adopt.map(a => ({ id: a.id, name: a.name, manualParent: a.manual_parent })), paragroups };
  // one journal operation per branch (several are accepted in one transaction: their own instant, to the microsecond)
  const at = (await db.query(`SELECT clock_timestamp()::text AS at`)).rows[0].at;
  const put = (nodeId, role) => db.query(`INSERT INTO phylo.change_log (tree_id, node_id, action, changes, user_email, at) VALUES ($1, $2, 'ftdna-apply', $3, $4, $5::timestamptz)`,
                                         [t.id, nodeId, { ...changes, role }, email, at]);
  await put(n.id, "new");
  await put(T.id, "parent");
  for (const a of adopt) await put(a.id, "child");
  await db.query(`UPDATE phylo.ftdna_match SET decision = 'accepted', applied_id = $3, decided_by = $4, decided_at = now() WHERE tree_id = $1 AND ftdna = $2`,
                 [t.id, m.ftdna, n.id, email]);
  return { name: b.name, id: n.id, under: T.name, added: add.length, moved: moved.length, skipped: skipped.length, adopted: adopt.length };
}

/** undo of « ftdna-apply » (called by the journal undo of routes.js, in its transaction): `n` = the branch created */
export async function undoFtdnaApply(db, n, c, email) {
  const samples = (await db.query(`SELECT count(*)::int AS k FROM phylo.sample WHERE node_id = $1 OR node_id IN (SELECT id FROM phylo.node WHERE parent_id = $1 AND is_paragroup)`, [n.id])).rows[0].k;
  if (samples) throw new Bad(409, `${samples} personne(s) ou kit(s) rattaché(s) à ${n.name} : les déplacer d’abord`);
  const T = (await db.query(`SELECT * FROM phylo.node WHERE id = $1 AND tree_id = $2 FOR UPDATE`, [c.parentId, n.tree_id])).rows[0];
  if (!T) throw new Bad(409, `La branche parente ${c.parent} n’existe plus`);
  const other = (await db.query(`SELECT name FROM phylo.node WHERE parent_id = $1 AND NOT is_paragroup AND NOT (id = ANY($2::int[]))`, [n.id, (c.adopted || []).map(a => a.id)])).rows;
  if (other.length) throw new Bad(409, `${n.name} a maintenant d’autres sous-branches (${other.map(x => x.name).join(", ")}) : déplacez-les d’abord`);
  for (const a of c.adopted || [])
    await db.query(`UPDATE phylo.node SET parent_id = $2, manual_parent = $3, updated_at = now(), updated_by = $4 WHERE id = $1 AND parent_id = $5`,
                   [a.id, T.id, !!a.manualParent, email, n.id]);
  for (const m of c.moved || []) {
    await db.query(`UPDATE phylo.snp SET node_id = $3 WHERE tree_id = $1 AND name = $2 AND node_id = $4`, [n.tree_id, m.snp, T.id, n.id]);
    if (m.manual) continue;
    if (m.prevMove) await db.query(`INSERT INTO phylo.snp_move (tree_id, snp_name, from_node, node_id, created_by) VALUES ($1, $2, $3, $4, $5)
                                    ON CONFLICT (tree_id, snp_name) DO UPDATE SET from_node = EXCLUDED.from_node, node_id = EXCLUDED.node_id`,
                                   [n.tree_id, m.snp, m.prevMove.from_node, m.prevMove.node_id, email]);
    else await db.query(`DELETE FROM phylo.snp_move WHERE tree_id = $1 AND snp_name = $2`, [n.tree_id, m.snp]);
  }
  await dropManualStars(db, n.id, T.id);
  await db.query(`DELETE FROM phylo.node WHERE id = $1`, [n.id]);
  await syncParagroups(db, [T.id], email);
  // back to its proposal (the next comparison computes it again anyway)
  await db.query(`UPDATE phylo.ftdna_match SET decision = $3, applied_id = NULL, node_id = NULL, host_id = $4, kind = coalesce($5, kind), decided_by = NULL, decided_at = NULL
                   WHERE tree_id = $1 AND ftdna = $2`, [n.tree_id, c.ftdna, c.decision === "new" ? "new" : null, T.id, c.kind || null]);
  return T.id;
}

/** undo of « ftdna-names »: the FTDNA names noted, removed if still the same */
export async function undoFtdnaNames(db, treeId, c) {
  for (const x of c.nodes || [])
    await db.query(`DELETE FROM phylo.node_source s USING phylo.node n WHERE s.node_id = $1 AND n.id = s.node_id AND n.tree_id = $2 AND s.source = 'ftdna' AND s.ext_name = $3`,
                   [x.id, treeId, x.ftdna]);
}

// ---------------------------------------------------------------------------------------------------------------
// routes
// ---------------------------------------------------------------------------------------------------------------
export const ftdnaScan = Router();
ftdnaScan.use("/phylo/ftdna", requireUser);
ftdnaScan.use("/admin/phylo/ftdna", requireAdmin);

/** GET /api/phylo/ftdna/synth?tree=slug&node=id (admin or contributor of the tree) */
ftdnaScan.get("/phylo/ftdna/synth", tx(async (db, req) => {
  const t = await treeBySlug(db, req.query.tree, req.user);
  const x = await nodeIn(db, t, req.query.node);
  return { ...(await synthesis(db, t, x)), admin: isAdmin(req.user) };
}));

/** GET /api/phylo/ftdna/marks?tree=slug&ids=1,2,… — status of branches for the rings of the tree (same | only | todo) */
ftdnaScan.get("/phylo/ftdna/marks", tx(async (db, req) => {
  const t = await treeBySlug(db, req.query.tree, req.user);
  const any = (await db.query(`SELECT 1 FROM phylo.ftdna_scan WHERE tree_id = $1 LIMIT 1`, [t.id])).rowCount > 0;
  if (!any) return { any: false, marks: {} };
  const root = await nodeIn(db, t, null);
  const { status } = await statuses(db, t.id, root.id, await state(db, t.id));
  const want = new Set(String(req.query.ids || "").split(",").map(Number).filter(x => Number.isInteger(x) && x > 0));
  const marks = {};
  for (const [id, s] of status) if (!want.size || want.has(id)) marks[id] = s;
  return { any: true, marks };
}));

const KINDS = ["new", "split", "doubt", "same", "missing"];
/** the tab of a FTDNA branch: same (found in the tree, chosen, or created), a doubt treated as new → new, else its kind */
const categoryOf = m => (m.applied_id || m.decision === "same" || m.kind === "same" ? "same" : m.kind === "doubt" && m.decision === "new" ? "new" : m.kind);
const stateOf = m => (m.decision === "refused" ? "refused" : m.decision === "accepted" || m.applied_id ? "accepted" : "pending");
/** GET /api/phylo/ftdna/proposals?tree&node&kind&state=pending|accepted|refused|all&q&page */
ftdnaScan.get("/phylo/ftdna/proposals", tx(async (db, req) => {
  const t = await treeBySlug(db, req.query.tree, req.user);
  const x = await nodeIn(db, t, req.query.node);
  const byId = await subtree(db, x.id);
  const kind = KINDS.includes(req.query.kind) ? req.query.kind : "new";
  const stateQ = ["pending", "accepted", "refused", "all"].includes(req.query.state) ? req.query.state : "pending";
  const q = String(req.query.q || "").trim().toUpperCase();
  const src = await srcOf(db, t.id);
  const rows = (await db.query(`SELECT m.*, b.parent, b.snps, cardinality(b.children) AS nkids, b.version FROM phylo.ftdna_match m JOIN ${src.table} b ON b.name = m.ftdna
                                 WHERE m.tree_id = $1 AND m.kind <> 'root' ORDER BY m.ftdna`, [t.id])).rows;
  const names = new Map();
  const list = rows.filter(m => {
    const h = hostOf(m);
    if (h == null || !byId.has(h)) return false;
    if (categoryOf(m) !== kind) return false;
    if (kind !== "same" && stateQ !== "all" && stateOf(m) !== stateQ) return false;
    if (q && !m.ftdna.toUpperCase().includes(q) && !(m.parent || "").toUpperCase().includes(q)) return false;
    return true;
  });
  const ids = [...new Set(list.flatMap(m => [m.host_id, m.node_id, m.chosen_id, m.applied_id]).filter(Boolean))];
  if (ids.length) for (const r of (await db.query(`SELECT id, name FROM phylo.node WHERE id = ANY($1::int[])`, [ids])).rows) names.set(r.id, r.name);
  const page = Math.max(0, Number(req.query.page) || 0), per = 50;
  return { total: list.length, page, per, rows: list.slice(page * per, page * per + per).map(m => ({
    ftdna: m.ftdna, parent: m.parent, kind: m.kind, decision: m.decision, shared: m.shared, total: m.total, kids: m.nkids,
    snps: (m.snps || []).slice(0, 12).map(v => v.join("/")), snpCount: (m.snps || []).length, version: m.version,
    host: m.host_id ? { id: m.host_id, name: names.get(m.host_id) } : null, node: effNode(m) ? { id: effNode(m), name: names.get(effNode(m)) } : null,
    applied: m.applied_id ? { id: m.applied_id, name: names.get(m.applied_id) } : null, candidates: m.candidates || [], url: src.url(m.ftdna) })), src: src.key };
}));

/** GET /api/admin/phylo/ftdna/status — the scan running or last run */
ftdnaScan.get("/admin/phylo/ftdna/status", (_req, res) => res.json({ job: view(job) }));

/** POST /api/admin/phylo/ftdna/probe { tree, node, start } — reads the start file only: name, parent, sub-branches
 *  announced, version, already read (one request) */
ftdnaScan.post("/admin/phylo/ftdna/probe", tx(async (db, req) => {
  if (job && !job.finished) throw new Bad(409, "Un balayage FTDNA est déjà en cours", { job: view(job) });
  // V0.8.138: without tree (« 🧭 Arbre FTDNA »): the FTDNA tree only, nothing compared
  const t = req.body?.tree ? await treeBySlug(db, req.body.tree, req.user) : null;
  if (t?.ftdna) throw new Bad(400, "L’arbre FTDNA se compare avec l’arbre YFull complet (aucune lecture chez FTDNA)");
  const x = t ? await nodeIn(db, t, req.body?.node) : null;
  const name = startName(req.body?.start);
  let b;
  try { b = await readBranch(name, null); } catch (e) { throw new Bad(e instanceof Stop ? 403 : 502, e.message); }
  if (b.missing) throw new Bad(404, `Branche FTDNA introuvable : ${name}`);
  await store(db, b);
  const stored = (await db.query(`
    WITH RECURSIVE d AS (SELECT name, children, status FROM phylo.ftdna_branch WHERE name = $1
                         UNION SELECT x.name, x.children, x.status FROM phylo.ftdna_branch x JOIN d ON x.name = ANY(d.children) AND d.status = 'ok')
    SELECT count(*)::int AS n, count(*) FILTER (WHERE d.name <> $1 AND (SELECT version FROM phylo.ftdna_branch y WHERE y.name = d.name) IS NOT DISTINCT FROM $2)::int AS same FROM d`,
    [b.name, b.version])).rows[0];   // V0.8.138: the start is always read again by the scan: never counted as « already read »
  // does the start match the branch chosen in the tree? (shared SNPs)
  const keys = b.snps.flatMap(v => v.map(key));
  const on = keys.length && x ? (await db.query(`SELECT count(*)::int AS n FROM phylo.snp WHERE node_id = $1 AND (upper(replace(replace(name, '-', ''), ' ', '')) = ANY($2::text[]) OR phylo.snp_keys(aliases) && $2::text[])`,
                                           [x.id, keys])).rows[0].n : 0;
  const announced = (b.subclades ?? 0) + 1;
  return { start: b.name, parent: b.parent, children: b.children.length, announced, version: b.version, snps: b.snps.length, sharedWithNode: on,
           node: x ? { id: x.id, name: x.name } : null, ancestors: b.ancestors.length, stored: stored.n, reusable: stored.same, toRead: Math.max(0, announced - stored.same),
           delayMs: DELAY, maxDefault: MAX_DEFAULT, maxLimit: MAX_LIMIT };
}));

/** POST /api/admin/phylo/ftdna/scan { tree?, node?, start, max, refresh, build, accept: true } — 202, then /status. Without
 *  tree: the FTDNA tree only (V0.8.138); build (default true): the FTDNA tree updated at the end */
ftdnaScan.post("/admin/phylo/ftdna/scan", tx(async (db, req, res) => {
  if (job && !job.finished) throw new Bad(409, "Un balayage FTDNA est déjà en cours", { job: view(job) });
  const b = req.body || {};
  if (b.accept !== true) throw new Bad(400, "Confirmez d’abord la lecture de FTDNA (règles du site)");
  const t = b.tree ? await treeBySlug(db, b.tree, req.user) : null;
  if (t?.ftdna) throw new Bad(400, "L’arbre FTDNA se compare avec l’arbre YFull complet (aucune lecture chez FTDNA)");
  const x = t ? await nodeIn(db, t, b.node) : null;
  const build = b.build !== false;
  if (!t && !build) throw new Bad(400, "Sans arbre à comparer, le balayage sert à l’arbre FTDNA : gardez « Mettre à jour l’arbre FTDNA »");
  if (build && treeJobRunning()) throw new Bad(409, "Une mise à jour de l’arbre FTDNA est en cours : attendez sa fin");
  const start = startName(b.start);
  const max = Math.min(MAX_LIMIT, Math.max(1, Number(b.max) || MAX_DEFAULT));
  const row = (await db.query(`INSERT INTO phylo.ftdna_scan (tree_id, node_id, start, max_n, started_by, build) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, started_at`,
                              [t?.id ?? null, x?.id ?? null, start, max, req.user.email, build])).rows[0];
  job = { id: row.id, treeId: t?.id ?? null, slug: t?.slug ?? null, nodeId: x?.id ?? null, start, max, refresh: !!b.refresh, build, status: "running", announced: null, done: 0, fetched: 0,
          reused: 0, missing: 0, failed: 0, queue: [], by: req.user.email, startedAt: new Date(row.started_at).toISOString(), finished: false };
  res.status(202);
  setImmediate(() => runScan(job).catch(e => { job.status = "error"; job.error = e.message; job.finished = true; }));
  return { job: view(job) };
}));

// ---------------------------------------------------------------------------------------------------------------
// V0.8.140 — branch files sent by the administrator (downloaded by hand from FTDNA Discover, J-L192.json…): read like
// the files of a scan, the app itself reads nothing at FTDNA. Then « done »: for each top branch sent (its parent not
// among the files), whether its part of the FTDNA tree is complete (every sub-branch read); written as a scan of origin
// « file » (status done, or limit with the sub-branches still to read), and the FTDNA tree updated when asked.
// ---------------------------------------------------------------------------------------------------------------
export const MAX_FILES = 2000;
const jsonUrl = name => `https://discover.familytreedna.com/resources/y-dna/${encodeURIComponent(name)}.json`;

/** POST /api/admin/phylo/ftdna/files { files: [{ file, text }] } — each file read and kept (one result per file) */
ftdnaScan.post("/admin/phylo/ftdna/files", tx(async (db, req) => {
  if (job && !job.finished) throw new Bad(409, "Un balayage FTDNA est en cours : attendez sa fin");
  const files = Array.isArray(req.body?.files) ? req.body.files : [];
  if (!files.length) throw new Bad(400, "Aucun fichier");
  if (files.length > 200) throw new Bad(413, "Trop de fichiers dans un envoi (200 au plus)");
  const out = [];
  for (const f of files) {
    const file = String(f?.file ?? "").slice(0, 200), text = typeof f?.text === "string" ? f.text : "";
    if (text.length > MAX_BYTES) { out.push({ file, error: "fichier trop gros" }); continue; }
    let d;
    try { d = JSON.parse(text); } catch { out.push({ file, error: "fichier illisible" }); continue; }
    try {
      const b = parseBranch(d);
      await store(db, b);
      out.push({ file, name: b.name, parent: b.parent, children: b.children.length, snps: b.snps.length, version: b.version });
    } catch (e) { out.push({ file, error: e.message }); }
  }
  return { files: out };
}));

/** POST /api/admin/phylo/ftdna/files/done { names: [...], build } — completeness of each top branch sent; FTDNA tree updated */
ftdnaScan.post("/admin/phylo/ftdna/files/done", tx(async (db, req) => {
  if (job && !job.finished) throw new Bad(409, "Un balayage FTDNA est en cours : attendez sa fin");
  const names = [...new Set((Array.isArray(req.body?.names) ? req.body.names : []).map(String).filter(n => FT_NAME.test(n)))].slice(0, MAX_FILES * 5);
  if (!names.length) throw new Bad(400, "Aucune branche lue");
  const build = req.body?.build !== false;
  if (build && treeJobRunning()) throw new Bad(409, "Une mise à jour de l’arbre FTDNA est en cours : attendez sa fin");
  const rows = (await db.query(`SELECT name, parent, version FROM phylo.ftdna_branch WHERE name = ANY($1) AND status = 'ok'`, [names])).rows;
  const sent = new Set(rows.map(r => r.name));
  const tops = rows.filter(r => !r.parent || !sent.has(r.parent));
  // the parts sent before and still incomplete: checked again (the files sent now may be their missing sub-branches)
  const before = (await db.query(`SELECT b.name, b.parent, b.version FROM (SELECT DISTINCT ON (start) start, status, origin FROM phylo.ftdna_scan WHERE origin IS NULL OR origin = 'file' ORDER BY start, id DESC) s
                                    JOIN phylo.ftdna_branch b ON b.name = s.start AND b.status = 'ok' WHERE s.origin = 'file' AND s.status = 'limit'`)).rows;
  for (const r of before) if (!tops.some(x => x.name === r.name)) tops.push(r);
  const out = [];
  for (const r of tops.slice(0, 50)) {
    const c = (await db.query(`
      WITH RECURSIVE d AS (SELECT name, children, status FROM phylo.ftdna_branch WHERE name = $1
                           UNION SELECT x.name, x.children, x.status FROM phylo.ftdna_branch x JOIN d ON x.name = ANY(d.children) AND d.status = 'ok')
      SELECT (SELECT count(*)::int FROM d) AS read,
             (SELECT coalesce(array_agg(k.c ORDER BY k.c), '{}') FROM (SELECT DISTINCT unnest(children) AS c FROM d WHERE status = 'ok') k
               WHERE NOT EXISTS (SELECT 1 FROM phylo.ftdna_branch b WHERE b.name = k.c)) AS unread`, [r.name])).rows[0];
    const status = c.unread.length ? "limit" : "done";
    await db.query(`INSERT INTO phylo.ftdna_scan (tree_id, node_id, start, status, announced, fetched, max_n, version, started_by, build, origin, finished_at)
                    VALUES (NULL, NULL, $1, $2, $3, $4, 0, $5, $6, $7, 'file', now())`,
                   [r.name, status, c.read + c.unread.length, names.length, r.version, req.user.email, build]);
    out.push({ start: r.name, status, read: c.read, unread: c.unread.length, toRead: c.unread.slice(0, 100).map(n => ({ name: n, url: jsonUrl(n) })) });
  }
  if (out.some(x => x.status === "done")) await db.query(`UPDATE phylo.tree SET shape_dirty = true WHERE NOT shape_dirty`);
  return { tops: out, more: Math.max(0, tops.length - 50), build };
}));

// ---------------------------------------------------------------------------------------------------------------
// V0.8.142 — « 🎯 Propositions de balayage »: what to read next at FTDNA, by priority: the focus branch (J-L192 by default)
// and its sub-branches, then its parent (its sister branches), then each ancestor in turn (FTDNA chain of the focus file),
// up to a stop branch (J-M172 by default). For each start: complete, partial or not read, branches announced and read,
// files still to read (their JSON links, for the files sent by hand), time at one file per DELAY. Nothing is read here.
// ---------------------------------------------------------------------------------------------------------------
const PLAN_KEY = "phylo.ftdna.plan", PLAN_DEFAULT = { focus: "J-L192", stop: "J-M172" };
async function planSetting(db) {
  const r = (await db.query(`SELECT value, updated_at AS at, updated_by AS by FROM app_settings WHERE key = $1`, [PLAN_KEY])).rows[0];
  const v = r?.value || {};
  return { focus: FT_NAME.test(v.focus || "") ? v.focus : PLAN_DEFAULT.focus, stop: FT_NAME.test(v.stop || "") ? v.stop : PLAN_DEFAULT.stop, at: r?.at || null, by: r?.by || null };
}
/** the part of the FTDNA tree under `name` as read: read, unread sub-branches (names) */
async function partOf(db, name) {
  return (await db.query(`
    WITH RECURSIVE d AS (SELECT name, children, status FROM phylo.ftdna_branch WHERE name = $1
                         UNION SELECT x.name, x.children, x.status FROM phylo.ftdna_branch x JOIN d ON x.name = ANY(d.children) AND d.status = 'ok')
    SELECT (SELECT count(*)::int FROM d) AS read,
           (SELECT count(*)::int FROM d WHERE status <> 'ok') AS missing,
           (SELECT coalesce(array_agg(k.c ORDER BY k.c), '{}') FROM (SELECT DISTINCT unnest(children) AS c FROM d WHERE status = 'ok') k
             WHERE NOT EXISTS (SELECT 1 FROM phylo.ftdna_branch b WHERE b.name = k.c)) AS unread`, [name])).rows[0];
}
export async function scanPlan(db) {
  const set = await planSetting(db);
  const focus = (await db.query(`SELECT name, parent, ancestors, subclades, status, version FROM phylo.ftdna_branch WHERE upper(name) = upper($1)`, [set.focus])).rows[0];
  // the chain: the focus, then its ancestors from the nearest, up to the stop branch (included)
  const chain = [focus?.name || set.focus];
  if (focus?.status === "ok") {
    const up = (Array.isArray(focus.ancestors) ? focus.ancestors.map(a => a[0]) : []).filter(Boolean).reverse();
    if (focus.parent && up[0] !== focus.parent) up.unshift(focus.parent);
    for (const a of up) { if (chain.includes(a)) continue; chain.push(a); if (a.toUpperCase() === set.stop.toUpperCase()) break; }
  }
  const steps = [];
  let below = 0;                                                // branches of the previous (smaller) part
  for (const [i, name] of chain.entries()) {
    const b = (await db.query(`SELECT name, subclades, status, version FROM phylo.ftdna_branch WHERE name = $1`, [name])).rows[0];
    const s = { rank: i + 1, start: name, level: i, url: jsonUrl(name), story: storyUrl(name), version: b?.version || null };
    if (!b || b.status !== "ok") Object.assign(s, { status: b ? "missing" : "unread", announced: null, read: 0, toRead: null, unread: [], more: 0 });
    else {
      const p = await partOf(db, name);
      const announced = b.subclades != null ? b.subclades + 1 : null;
      const toRead = announced != null ? Math.max(p.unread.length, announced - p.read) : p.unread.length;
      Object.assign(s, { status: p.unread.length ? "partial" : "complete", announced, read: p.read, toRead, own: Math.max(0, (announced ?? p.read) - below),
                         unread: p.unread.slice(0, 50).map(n => ({ name: n, url: jsonUrl(n) })), more: Math.max(0, p.unread.length - 50) });
      below = announced ?? p.read;
    }
    s.minutes = s.toRead != null ? Math.ceil((s.toRead * DELAY) / 60000) : null;
    steps.push(s);
  }
  const next = steps.find(s => s.status !== "complete") || null;
  if (next) next.next = true;
  return { focus: set.focus, stop: set.stop, at: set.at, by: set.by, focusRead: focus?.status === "ok", stopReached: chain.at(-1)?.toUpperCase() === set.stop.toUpperCase(),
           steps, delayMs: DELAY, running: job && !job.finished ? view(job) : null };
}

/** GET /api/admin/phylo/ftdna/plan — the propositions, by priority */
ftdnaScan.get("/admin/phylo/ftdna/plan", tx(async db => scanPlan(db)));

/** PUT /api/admin/phylo/ftdna/plan { focus, stop } — the priority branch and the highest ancestor proposed */
ftdnaScan.put("/admin/phylo/ftdna/plan", tx(async (db, req) => {
  const focus = startName(req.body?.focus || PLAN_DEFAULT.focus), stop = startName(req.body?.stop || PLAN_DEFAULT.stop);
  await db.query(`INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES ($1, $2, now(), $3)
                  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by`, [PLAN_KEY, { focus, stop }, req.user.email]);
  return scanPlan(db);
}));

/** POST /api/admin/phylo/ftdna/stop */
ftdnaScan.post("/admin/phylo/ftdna/stop", (_req, res) => {
  if (job && !job.finished) job.stopped = true;
  res.json({ job: view(job) });
});

/** V0.8.141 POST /api/admin/phylo/ftdna/compare { tree, node, start? } — a comparison without any reading at FTDNA: the FTDNA
 *  tree with the whole YFull tree (start: a YFull branch, by default the same name), any other tree with the FTDNA branches
 *  already read (start: a FTDNA branch read, by default the FTDNA name of the branch or its name). Written as a scan
 *  (origin « yfull » or « cache »; never counted as a part of FTDNA read to the end), then compared at once. */
ftdnaScan.post("/admin/phylo/ftdna/compare", tx(async (db, req) => {
  const t = await treeBySlug(db, req.body?.tree, req.user);
  if (job && !job.finished && job.treeId === t.id) throw new Bad(409, "Un balayage FTDNA de cet arbre est en cours");
  const x = await nodeIn(db, t, req.body?.node);
  const src = t.ftdna ? SRC.yfull : SRC.ftdna;
  if (src.key === "yfull" && !(await db.query(`SELECT 1 FROM phylo.tree WHERE full_source`)).rowCount) throw new Bad(409, "Arbre YFull complet pas encore importé");
  const named = src.key === "ftdna" ? (await db.query(`SELECT ext_name FROM phylo.node_source WHERE node_id = $1 AND source = 'ftdna'`, [x.id])).rows[0]?.ext_name : null;
  const own = (await db.query(`SELECT name, source_name FROM phylo.node WHERE id = $1`, [x.id])).rows[0];
  const wanted = String(req.body?.start || "").trim() ? [startName(req.body.start)] : [named, own.source_name, own.name.replace(/\*+$/, "")].filter(Boolean);
  let b = null;
  for (const w of wanted) {
    b = (await db.query(`SELECT name, version, status FROM ${src.table} WHERE name = $1`, [w])).rows[0]
     || (await db.query(`SELECT name, version, status FROM ${src.table} WHERE upper(name) = upper($1) LIMIT 1`, [w])).rows[0];
    if (b) break;
  }
  if (!b || b.status !== "ok") throw new Bad(404, src.key === "yfull" ? `Branche introuvable dans l’arbre YFull complet : ${wanted[0]}` : `Branche FTDNA pas encore lue : ${wanted[0]} (balayez-la ou envoyez son fichier)`);
  await db.query(`INSERT INTO phylo.ftdna_scan (tree_id, node_id, start, status, max_n, version, started_by, origin, finished_at) VALUES ($1, $2, $3, 'done', 0, $4, $5, $6, now())`,
                 [t.id, x.id, b.name, b.version, req.user.email, src.key === "yfull" ? "yfull" : "cache"]);
  await log(db, t.id, x.id, "ftdna-compare", { start: b.name, source: src.key, version: b.version }, req.user.email);
  const n = await matchTree(db, t.id);                        // reads in this transaction, writes the matches on its own
  return { start: b.name, source: src.key, matches: n };
}));

/** POST /api/admin/phylo/ftdna/rematch { tree } — the comparison again (after a change of the tree) */
ftdnaScan.post("/admin/phylo/ftdna/rematch", async (req, res) => {
  const t = (await pool.query(`SELECT id FROM phylo.tree WHERE slug = $1`, [String(req.body?.tree || "")])).rows[0];
  if (!t) return res.status(404).json({ error: "Arbre introuvable" });
  if (job && !job.finished && job.treeId === t.id) return res.status(409).json({ error: "Un balayage FTDNA de cet arbre est en cours" });
  res.json({ ok: true, n: await matchTree(pool, t.id) });
});

/** POST /api/admin/phylo/ftdna/decide { tree, items: [{ ftdna, action: accept | refuse | reset | same | new, nodeId? }] } */
ftdnaScan.post("/admin/phylo/ftdna/decide", async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 200) : [];
  if (!items.length) return res.status(400).json({ error: "Rien à décider" });
  const t = (await pool.query(`SELECT id, slug FROM phylo.tree WHERE slug = $1`, [String(req.body?.tree || "")])).rows[0];
  if (!t) return res.status(404).json({ error: "Arbre introuvable" });
  if (job && !job.finished && job.treeId === t.id) return res.status(409).json({ error: "Un balayage FTDNA de cet arbre est en cours" });
  const src = await srcOf(pool, t.id);
  const db = await pool.connect();
  const done = [], errors = [];
  try {
    await db.query("BEGIN");
    await db.query(`SELECT 1 FROM phylo.tree WHERE id = $1 FOR UPDATE`, [t.id]);
    // accepted from the top down: a branch created can receive the next one
    const depth = new Map((await db.query(`
      WITH RECURSIVE up AS (SELECT name AS start, parent, 0 AS d FROM ${src.table} WHERE name = ANY($1::text[])
                            UNION ALL SELECT up.start, b.parent, up.d + 1 FROM up JOIN ${src.table} b ON b.name = up.parent WHERE up.d < 500)
      SELECT start, max(d)::int AS d FROM up GROUP BY start`, [items.map(i => String(i.ftdna))])).rows.map(r => [r.start, r.d]));
    items.sort((a, b) => (depth.get(String(a.ftdna)) ?? 0) - (depth.get(String(b.ftdna)) ?? 0));
    for (const it of items) {
      const name = String(it.ftdna || "");
      await db.query("SAVEPOINT one");
      try {
        const m = (await db.query(`SELECT * FROM phylo.ftdna_match WHERE tree_id = $1 AND ftdna = $2 FOR UPDATE`, [t.id, name])).rows[0];
        if (!m || !depth.has(name)) throw new Bad(404, `${name} : branche FTDNA inconnue dans ce balayage`);
        if (m.applied_id && it.action !== "reset") throw new Bad(409, `${name} : déjà ajoutée (annulez-la depuis le journal)`);
        let out = { ftdna: name, action: it.action };
        if (it.action === "accept") {
          if (!["new", "split", "doubt"].includes(m.kind)) throw new Bad(400, `${name} : rien à ajouter (${m.kind})`);
          if (m.kind === "doubt" && m.decision !== "new") throw new Bad(400, `${name} : branche douteuse — choisissez d’abord « c’est cette branche » ou « nouvelle branche »`);
          out = { ...out, ...(await applyNew(db, t, m, req.user.email)) };
        } else if (it.action === "refuse") {
          await db.query(`UPDATE phylo.ftdna_match SET decision = 'refused', chosen_id = NULL, decided_by = $3, decided_at = now() WHERE tree_id = $1 AND ftdna = $2`, [t.id, name, req.user.email]);
        } else if (it.action === "reset") {
          if (m.applied_id) throw new Bad(409, `${name} : ajoutée à l’arbre — annulez-la depuis le journal`);
          await db.query(`UPDATE phylo.ftdna_match SET decision = NULL, chosen_id = NULL, decided_by = NULL, decided_at = NULL WHERE tree_id = $1 AND ftdna = $2`, [t.id, name]);
        } else if (it.action === "same") {
          const nid = Number(it.nodeId);
          const okNode = (await db.query(`SELECT name FROM phylo.node WHERE id = $1 AND tree_id = $2 AND NOT is_paragroup`, [nid, t.id])).rows[0];
          if (!okNode) throw new Bad(400, `${name} : branche de l’arbre invalide`);
          await db.query(`UPDATE phylo.ftdna_match SET decision = 'same', chosen_id = $3, decided_by = $4, decided_at = now() WHERE tree_id = $1 AND ftdna = $2`, [t.id, name, nid, req.user.email]);
          out.node = okNode.name;
        } else if (it.action === "new") {
          if (m.kind !== "doubt") throw new Bad(400, `${name} : seulement pour une branche douteuse`);
          await db.query(`UPDATE phylo.ftdna_match SET decision = 'new', chosen_id = NULL, decided_by = $3, decided_at = now() WHERE tree_id = $1 AND ftdna = $2`, [t.id, name, req.user.email]);
        } else throw new Bad(400, `${name} : choix invalide`);
        await db.query("RELEASE SAVEPOINT one");
        done.push(out);
      } catch (e) {
        await db.query("ROLLBACK TO SAVEPOINT one");
        if (!(e instanceof Bad)) throw e;
        errors.push({ ftdna: name, error: e.message });
      }
    }
    const info = done.filter(d => d.action !== "accept");
    if (info.length) await log(db, t.id, null, "ftdna-decide", { items: info.map(d => ({ ftdna: d.ftdna, action: d.action, node: d.node || null })) }, req.user.email);
    await db.query("COMMIT");
  } catch (e) {
    await db.query("ROLLBACK").catch(() => {});
    throw e;
  } finally { db.release(); }
  if (done.length) await matchTree(pool, t.id);
  res.json({ ok: true, done, errors });
});

/** POST /api/admin/phylo/ftdna/names { tree, node } — notes the FTDNA name of the branches found at FTDNA under a name
 *  different from the tree's (shown under the YFull name, V0.8.133); a name given by hand is never replaced */
ftdnaScan.post("/admin/phylo/ftdna/names", tx(async (db, req) => {
  const t = await treeBySlug(db, req.body?.tree, req.user);
  const x = await nodeIn(db, t, req.body?.node);
  const byId = await subtree(db, x.id);
  const bare = v => key(String(v || "").replace(/\*+$/, "").replace(/^[A-Za-z]{1,2}\d*[a-z0-9]*-/, ""));
  const st = await state(db, t.id);
  const nodes = (await db.query(`SELECT n.id, n.name, n.source_name, s.node_id AS has FROM phylo.node n LEFT JOIN phylo.node_source s ON s.node_id = n.id AND s.source = $2
                                  WHERE n.id = ANY($1::int[])`, [[...st.same.keys()].filter(id => byId.has(id)), st.src.key])).rows;
  const noted = [];
  for (const n of nodes) {
    const f = st.same.get(n.id);
    if (n.has || !f || bare(f) === bare(n.name) || bare(f) === bare(n.source_name)) continue;
    await db.query(`INSERT INTO phylo.node_source (node_id, source, ext_name, url, retrieved_at) VALUES ($1, $4, $2, $3, now())`, [n.id, f, st.src.url(f), st.src.key]);
    noted.push({ id: n.id, name: n.name, ftdna: f });
  }
  if (noted.length) await log(db, t.id, null, "ftdna-names", { under: x.name, count: noted.length, nodes: noted, source: st.src.key }, req.user.email);
  return { ok: true, noted: noted.length };
}));
