import { Router } from "express";
import { createHash, randomUUID } from "node:crypto";
import { createGunzip, gunzipSync } from "node:zlib";
import { Readable } from "node:stream";
import { createInterface } from "node:readline";
import { pool } from "../db.js";
import { requireAdmin, requireUser } from "../roles.js";
import { startTreeJob, treeJobRunning } from "./ftdnaTree.js";
import { ftdnastatScope, scopeCondition, SCOPE_KEY, SCOPE_DEFAULT } from "./ftdnastatScope.js";

// ---------------------------------------------------------------------------------------------------------------
// V0.9.1 — the whole public FamilyTreeDNA Y tree, as compiled by ftdnastat (https://ftdnastat.github.io/en/data/,
// « Data by FamilyTreeDNA, processing by ftdnastat », their contribution under CC BY 4.0, the source data under the
// terms of their authors). Three files of GitHub Pages — nothing is read at FamilyTreeDNA by the app:
//   datapackage.json   versions (snapshots.y.ftdnaPublished…), bytes and SHA-256 of each file
//   ydna_tree.json.gz  one object per branch: id, parent, name, children, kits, bigY, countries, snps, tmrca, interval,
//                      yf, formed, yf_tmrca, formed_ci, yf_ci, formed_open, tmrca_open
//   snp_index.tsv.gz   (optional) one row per SNP of a branch, with the YFull synonyms (aliases)
// The branches go into phylo.ftdna_branch (source « ftdnastat »; a branch read at FTDNA Discover with a newer version is
// kept), so the FTDNA tree of the app (ftdnaTree.js) is built from them as from the scans; counts per branch (kits,
// Big Y, countries: aggregated numbers, no kit, no name) and the YFull match and ages go into phylo.ftdna_stat.
// Files streamed (never the whole tree in memory), checked against the datapackage (bytes, SHA-256); one import at a
// time; the administrator starts it (download) or sends the files (upload). Tests: FTDNASTAT_BASE (fictitious files).
// ---------------------------------------------------------------------------------------------------------------

const BASE = (() => {
  const b = String(process.env.FTDNASTAT_BASE || "https://ftdnastat.github.io/data/latest/");
  if (!/^https?:\/\/[^/]+\/(.*\/)?$/.test(b)) throw new Error("FTDNASTAT_BASE invalide");
  return b;
})();
export const FTDNASTAT_URL = "https://ftdnastat.github.io/en/data/";
export const CREDIT = "Data by FamilyTreeDNA, processing by ftdnastat (CC BY 4.0)";
const UA = "SmartDNA (ftdnastat import; https://kamelgazzah.github.io/dna/)";
const FILES = { tree: "ydna_tree.json.gz", snps: "snp_index.tsv.gz", pkg: "datapackage.json" };
const MAX = { tree: 40 * 1048576, snps: 60 * 1048576, pkg: 1048576 };
const FT_NAME = /^[A-Za-z0-9][A-Za-z0-9._*+-]{0,60}$/;
const SNP_RE = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,40}$/;
const BATCH = 2000;

export async function migrateFtdnastat() {
  await pool.query(`
    ALTER TABLE phylo.ftdna_branch ADD COLUMN IF NOT EXISTS source TEXT;          -- NULL = FTDNA Discover (scan, file); « ftdnastat »
    CREATE TABLE IF NOT EXISTS phylo.ftdna_stat (
      name        TEXT PRIMARY KEY,                   -- FTDNA name of the branch
      kits        INT, bigy INT,
      countries   JSONB,                              -- { country: tests } (aggregated, « Unknown Origin » included)
      yf          TEXT,                               -- the YFull branch matched by ftdnastat
      yf_formed   INT, yf_formed_ci JSONB, yf_tmrca INT, yf_ci JSONB, formed_open BOOLEAN, tmrca_open BOOLEAN,   -- YFull, years before present
      version     TEXT,                               -- date of the FTDNA tree (2026.12.18)
      import_id   INT
    );
    CREATE TABLE IF NOT EXISTS phylo.ftdnastat_import (
      id          SERIAL PRIMARY KEY,
      origin      TEXT NOT NULL,                      -- download | upload
      status      TEXT NOT NULL DEFAULT 'running',    -- running | done | same | error | interrupted
      version     TEXT, snapshot JSONB, files JSONB,  -- { name: { bytes, sha256 } }
      counts      JSONB, error TEXT,
      started_by  TEXT, started_at TIMESTAMPTZ NOT NULL DEFAULT now(), finished_at TIMESTAMPTZ
    );
    CREATE UNLOGGED TABLE IF NOT EXISTS phylo.ftdnastat_stage (
      id INT PRIMARY KEY, parent INT, name TEXT NOT NULL, children INT[], snps TEXT[], kits INT, bigy INT, countries JSONB,
      tmrca INT, tmrca_low INT, tmrca_high INT, yf TEXT, yf_formed INT, yf_formed_ci JSONB, yf_tmrca INT, yf_ci JSONB, formed_open BOOLEAN, tmrca_open BOOLEAN);
    CREATE UNLOGGED TABLE IF NOT EXISTS phylo.ftdnastat_snp_stage (name TEXT NOT NULL, snp TEXT NOT NULL, aliases TEXT[]);
    CREATE INDEX IF NOT EXISTS ftdnastat_stage_name ON phylo.ftdnastat_stage (name);
    TRUNCATE phylo.ftdnastat_stage; TRUNCATE phylo.ftdnastat_snp_stage;   -- a stage left by an import stopped by a restart
    CREATE TABLE IF NOT EXISTS phylo.ftdnastat_file (     -- files sent by the administrator, until the next import
      name TEXT PRIMARY KEY, bytes BYTEA NOT NULL, sent_by TEXT, sent_at TIMESTAMPTZ NOT NULL DEFAULT now());
    UPDATE phylo.ftdnastat_import SET status = 'interrupted', finished_at = now() WHERE status = 'running';
  `);
}

const sha256 = b => createHash("sha256").update(b).digest("hex");
/** « 2026-12-18T13:37:26.34 » → « 2026.12.18 » (the form of the versions of FTDNA Discover) */
export const versionOf = s => (/^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || "")) || []).slice(1).join(".") || null;
/** the description of a file in the datapackage: { bytes, sha256 } */
function described(pkg, file) {
  const r = (pkg?.resources || []).find(x => x.path === file);
  const h = /^sha256:([0-9a-f]{64})$/.exec(String(r?.hash || ""));
  return r ? { bytes: Number(r.bytes) || null, sha256: h ? h[1] : null } : null;
}
function checkFile(buf, desc, file) {
  if (!desc) return;
  if (desc.bytes != null && buf.length !== desc.bytes) throw new Error(`${file} : taille ${buf.length} au lieu de ${desc.bytes} annoncés`);
  if (desc.sha256 && sha256(buf) !== desc.sha256) throw new Error(`${file} : empreinte SHA-256 différente de celle annoncée`);
}
async function download(file, max) {
  let r;
  try { r = await fetch(BASE + file, { headers: { "user-agent": UA }, redirect: "follow", signal: AbortSignal.timeout(180000) }); }
  catch (e) { throw new Error(`${file} : ${e.name === "TimeoutError" ? "délai dépassé" : "réseau indisponible"}`); }
  if (!r.ok) { await r.body?.cancel().catch(() => {}); throw new Error(`${file} : HTTP ${r.status}`); }
  if (Number(r.headers.get("content-length")) > max) { await r.body?.cancel().catch(() => {}); throw new Error(`${file} : fichier trop gros`); }
  const chunks = []; let n = 0;
  for await (const c of r.body) { n += c.length; if (n > max) throw new Error(`${file} : fichier trop gros`); chunks.push(c); }
  return Buffer.concat(chunks);
}

/** the objects of a JSON array, one at a time, without the whole text in memory: onObject(text) */
export function jsonArraySplitter(onObject) {
  let depth = 0, inStr = false, esc = false, buf = "", started = false;
  return chunk => {
    let from = 0;
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i];
      if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') { inStr = true; continue; }
      if (c === "[" || c === "{") {
        depth++;
        if (depth === 1 && c === "[") { started = true; from = i + 1; continue; }
        if (depth === 2 && c === "{") { buf = ""; from = i; }
      } else if (c === "]" || c === "}") {
        depth--;
        if (depth === 1 && c === "}") { onObject(buf + chunk.slice(from, i + 1)); buf = ""; from = i + 1; }
      }
    }
    if (started && depth >= 2) buf += chunk.slice(from);
  };
}

const int = v => (Number.isInteger(v) ? v : null);
const bp = y => (Number.isInteger(y) && Math.abs(y) < 1e6 ? 1950 - y : null);     // Discover years (CE, negative BCE) → before 1950
const pair = a => (Array.isArray(a) && a.length === 2 && a.every(Number.isFinite) ? a : null);
/** one branch object of ydna_tree → a row of the stage (validated; anything else left out) */
export function stageRow(o) {
  if (!o || !Number.isInteger(o.id) || typeof o.name !== "string" || !FT_NAME.test(o.name)) return null;
  const iv = pair(o.interval);
  const countries = {};
  if (o.countries && typeof o.countries === "object") for (const [k, v] of Object.entries(o.countries).slice(0, 400)) if (Number.isInteger(v) && v > 0) countries[String(k).slice(0, 80)] = v;
  return {
    id: o.id, parent: int(o.parent), name: o.name,
    children: (Array.isArray(o.children) ? o.children : []).filter(Number.isInteger).slice(0, 20000),
    snps: [...new Set((Array.isArray(o.snps) ? o.snps : []).filter(s => typeof s === "string" && SNP_RE.test(s)))].slice(0, 5000),
    kits: int(o.kits), bigy: int(o.bigY), countries: Object.keys(countries).length ? countries : null,
    // Discover interval [older, younger] years → before present: low = younger, high = older
    tmrca: bp(o.tmrca), tmrca_low: iv ? bp(Math.max(...iv)) : null, tmrca_high: iv ? bp(Math.min(...iv)) : null,
    yf: typeof o.yf === "string" && FT_NAME.test(o.yf) ? o.yf : null, yf_formed: int(o.formed), yf_formed_ci: pair(o.formed_ci),
    yf_tmrca: int(o.yf_tmrca), yf_ci: pair(o.yf_ci), formed_open: typeof o.formed_open === "boolean" ? o.formed_open : null,
    tmrca_open: typeof o.tmrca_open === "boolean" ? o.tmrca_open : null,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// the import: a job (one at a time), its steps followed by the page
// ---------------------------------------------------------------------------------------------------------------
let job = null;
const view = j => j && { id: j.id, running: !j.finished, step: j.step, n: j.n || 0, by: j.by, origin: j.origin, startedAt: j.startedAt,
  finishedAt: j.finishedAt || null, result: j.result || null, error: j.error || null };
export const ftdnastatRunning = () => !!(job && !job.finished);

async function insertStage(rows) {
  if (!rows.length) return;
  await pool.query(`INSERT INTO phylo.ftdnastat_stage SELECT * FROM jsonb_populate_recordset(NULL::phylo.ftdnastat_stage, $1::jsonb) ON CONFLICT (id) DO NOTHING`, [JSON.stringify(rows)]);
}
async function insertSnpStage(rows) {
  if (!rows.length) return;
  await pool.query(`INSERT INTO phylo.ftdnastat_snp_stage SELECT * FROM jsonb_populate_recordset(NULL::phylo.ftdnastat_snp_stage, $1::jsonb)`, [JSON.stringify(rows)]);
}

/** reads ydna_tree.json.gz (gzip bytes) into the stage, streamed */
async function stageTree(buf, j) {
  let rows = [], bad = 0, pending = Promise.resolve();
  const split = jsonArraySplitter(text => {
    let o; try { o = JSON.parse(text); } catch { bad++; return; }
    const r = stageRow(o);
    if (!r) { bad++; return; }
    rows.push(r); j.n++;
  });
  const gz = Readable.from([buf]).pipe(createGunzip());
  gz.setEncoding("utf8");
  for await (const chunk of gz) {
    split(chunk);
    if (rows.length >= BATCH) { const b = rows; rows = []; await pending; pending = insertStage(b); }
  }
  await pending; await insertStage(rows);
  return { bad };
}
/** reads snp_index.tsv.gz (gzip bytes): the Y rows (branch, SNP, YFull aliases) into the SNP stage, streamed */
async function stageSnps(buf, j) {
  const rl = createInterface({ input: Readable.from([buf]).pipe(createGunzip()), crlfDelay: Infinity });
  let head = null, rows = [], n = 0, bad = 0;
  for await (const line of rl) {
    if (!line) continue;
    const c = line.split("\t");
    if (!head) { head = Object.fromEntries(c.map((x, i) => [x, i])); if (!["dna", "name", "snp", "aliases"].every(k => k in head)) throw new Error("snp_index.tsv.gz : colonnes inattendues"); continue; }
    if (c[head.dna] !== "y") continue;
    const name = c[head.name], snp = c[head.snp];
    if (!FT_NAME.test(name || "") || !SNP_RE.test(snp || "")) { bad++; continue; }
    let aliases = [];
    const raw = c[head.aliases];
    // a cell holding JSON is quoted the CSV way: "[""YP1741""]"
    const cell = raw && raw.length > 1 && raw.startsWith('"') && raw.endsWith('"') ? raw.slice(1, -1).replace(/""/g, '"') : raw;
    if (cell) { try { const a = JSON.parse(cell); if (Array.isArray(a)) aliases = a.filter(x => typeof x === "string" && SNP_RE.test(x) && x !== snp).slice(0, 20); } catch { bad++; } }
    rows.push({ name, snp, aliases }); n++; j.n = n;
    if (rows.length >= 5000) { const b = rows; rows = []; await insertSnpStage(b); }
  }
  await insertSnpStage(rows);
  return { rows: n, bad };
}

/** the stage → phylo.ftdna_branch (FTDNA tree of the app) and phylo.ftdna_stat, in one transaction */
async function mergeStage(version, importId, withSnps, email) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const counts = (await db.query(`SELECT count(*)::int AS nodes, count(*) FILTER (WHERE parent IS NULL)::int AS roots FROM phylo.ftdnastat_stage`)).rows[0];
    if (!counts.nodes) throw new Error("Aucune branche dans le fichier");
    if (counts.roots !== 1) throw new Error(`Le fichier doit avoir une seule racine (${counts.roots})`);
    // grouped once (a lookup per branch in 900 000 SNP rows took minutes): SNPs with the YFull aliases when snp_index was read,
    // else the names of the tree file; children by name through the parent links
    await db.query(`ANALYZE phylo.ftdnastat_stage`);
    if (withSnps) await db.query(`ANALYZE phylo.ftdnastat_snp_stage`);
    const snpsCte = withSnps
      ? `sn AS (SELECT name, jsonb_agg(to_jsonb(ARRAY[snp] || coalesce(aliases, '{}')) ORDER BY snp) AS j FROM phylo.ftdnastat_snp_stage GROUP BY name),`
      : `sn AS (SELECT NULL::text AS name, NULL::jsonb AS j WHERE false),`;
    // a branch read at FTDNA Discover with a newer version stays as read; the ancestors read there are kept
    const w = await db.query(`
      WITH ${snpsCte}
           own AS (SELECT s.id, jsonb_agg(jsonb_build_array(v) ORDER BY v) AS j FROM phylo.ftdnastat_stage s, unnest(s.snps) v GROUP BY s.id),
           ch AS (SELECT parent AS id, array_agg(name ORDER BY name) AS a FROM phylo.ftdnastat_stage WHERE parent IS NOT NULL GROUP BY parent)
      INSERT INTO phylo.ftdna_branch (name, parent, children, snps, subclades, version, status, fetched_at, tmrca, tmrca_low, tmrca_high, source)
      SELECT s.name, p.name, coalesce(ch.a, '{}'), coalesce(sn.j, own.j, '[]'::jsonb),
             NULL, $1, 'ok', now(), s.tmrca, s.tmrca_low, s.tmrca_high, 'ftdnastat'
        FROM phylo.ftdnastat_stage s LEFT JOIN phylo.ftdnastat_stage p ON p.id = s.parent
             LEFT JOIN ch ON ch.id = s.id LEFT JOIN own ON own.id = s.id LEFT JOIN sn ON sn.name = s.name
      ON CONFLICT (name) DO UPDATE SET parent = EXCLUDED.parent, children = EXCLUDED.children, snps = EXCLUDED.snps, version = EXCLUDED.version,
             status = 'ok', fetched_at = now(), tmrca = EXCLUDED.tmrca, tmrca_low = EXCLUDED.tmrca_low, tmrca_high = EXCLUDED.tmrca_high, source = 'ftdnastat'
       WHERE phylo.ftdna_branch.source = 'ftdnastat' OR phylo.ftdna_branch.status <> 'ok' OR phylo.ftdna_branch.version IS NULL
          OR phylo.ftdna_branch.version !~ '^\\d{4}\\.\\d{2}\\.\\d{2}$' OR phylo.ftdna_branch.version <= EXCLUDED.version`, [version]);
    const kept = counts.nodes - w.rowCount;
    // branches of an earlier ftdnastat file that FTDNA no longer has: absent from the file → « missing » (the tree flags them)
    const gone = (await db.query(`UPDATE phylo.ftdna_branch b SET status = 'missing', fetched_at = now() WHERE b.source = 'ftdnastat' AND b.status = 'ok'
                                    AND NOT EXISTS (SELECT 1 FROM phylo.ftdnastat_stage s WHERE s.name = b.name)`)).rowCount;
    await db.query(`DELETE FROM phylo.ftdna_stat`);
    await db.query(`INSERT INTO phylo.ftdna_stat (name, kits, bigy, countries, yf, yf_formed, yf_formed_ci, yf_tmrca, yf_ci, formed_open, tmrca_open, version, import_id)
                    SELECT name, kits, bigy, countries, yf, yf_formed, yf_formed_ci, yf_tmrca, yf_ci, formed_open, tmrca_open, $1, $2 FROM phylo.ftdnastat_stage
                    ON CONFLICT (name) DO NOTHING`, [version, importId]);
    const root = (await db.query(`SELECT name FROM phylo.ftdnastat_stage WHERE parent IS NULL`)).rows[0].name;
    // the whole FTDNA tree read to the end (position.js: reference tree preferred everywhere)
    await db.query(`INSERT INTO phylo.ftdna_scan (tree_id, node_id, start, status, max_n, version, started_by, origin, announced, fetched, finished_at)
                    VALUES (NULL, NULL, $1, 'done', 0, $2, $3, 'ftdnastat', $4, $4, now())`, [root, version, email, counts.nodes]);
    const s = (await db.query(`SELECT count(*)::int AS stats, coalesce(sum(kits), 0)::int AS kits, count(*) FILTER (WHERE yf IS NOT NULL)::int AS yfull FROM phylo.ftdna_stat`)).rows[0];
    await db.query("COMMIT");
    return { nodes: counts.nodes, written: w.rowCount, kept, gone, root, kits: s.kits, yfull: s.yfull };
  } catch (e) { await db.query("ROLLBACK").catch(() => {}); throw e; } finally { db.release(); }
}

async function runImport(j, opts) {
  let importId = null;
  try {
    // 1. the datapackage (versions, sizes, fingerprints)
    j.step = "package";
    let pkgBuf = opts.origin === "upload" ? opts.files.pkg : await download(FILES.pkg, MAX.pkg);
    let pkg = null;
    if (pkgBuf) { try { pkg = JSON.parse(pkgBuf.toString("utf8")); } catch { throw new Error("datapackage.json illisible"); } }
    if (opts.origin === "download" && !pkg) throw new Error("datapackage.json absent");
    const snap = pkg?.snapshots?.y || null;
    const version = versionOf(snap?.ftdnaPublished || snap?.ftdnaFileDate) || (opts.origin === "upload" ? versionOf(new Date().toISOString()) : null);
    if (!version) throw new Error("Version de l’arbre FTDNA introuvable dans datapackage.json");
    importId = (await pool.query(`INSERT INTO phylo.ftdnastat_import (origin, version, snapshot, started_by) VALUES ($1, $2, $3, $4) RETURNING id`,
      [opts.origin, version, snap, j.by])).rows[0].id;
    const last = (await pool.query(`SELECT version, counts FROM phylo.ftdnastat_import WHERE status = 'done' ORDER BY id DESC LIMIT 1`)).rows[0];
    if (!opts.force && last && last.version === version && (!opts.snps || last.counts?.snpRows)) {
      j.result = { same: true, version };
      await pool.query(`UPDATE phylo.ftdnastat_import SET status = 'same', finished_at = now() WHERE id = $1`, [importId]);
      return;
    }
    // 2. the files, checked against the datapackage
    j.step = "download";
    const tree = opts.origin === "upload" ? opts.files.tree : await download(FILES.tree, MAX.tree);
    if (!tree) throw new Error("ydna_tree.json.gz absent");
    checkFile(tree, described(pkg, FILES.tree), FILES.tree);
    let snps = null;
    if (opts.snps) {
      snps = opts.origin === "upload" ? opts.files.snps : await download(FILES.snps, MAX.snps);
      if (snps) checkFile(snps, described(pkg, FILES.snps), FILES.snps);
    }
    const files = { [FILES.tree]: { bytes: tree.length, sha256: sha256(tree) }, ...(snps ? { [FILES.snps]: { bytes: snps.length, sha256: sha256(snps) } } : {}) };
    // 3. streamed into the stage
    j.step = "tree"; j.n = 0;
    await pool.query(`TRUNCATE phylo.ftdnastat_stage; TRUNCATE phylo.ftdnastat_snp_stage`);
    const t = await stageTree(tree, j);
    let sn = null;
    if (snps) { j.step = "snps"; j.n = 0; sn = await stageSnps(snps, j); }
    // 4. merged
    j.step = "merge";
    const m = await mergeStage(version, importId, Boolean(sn?.rows), j.by);
    await pool.query(`TRUNCATE phylo.ftdnastat_stage; TRUNCATE phylo.ftdnastat_snp_stage`);
    if (opts.origin === "upload") await pool.query(`DELETE FROM phylo.ftdnastat_file`);
    const counts = { ...m, bad: t.bad, snpRows: sn?.rows || 0, snpBad: sn?.bad || 0 };
    await pool.query(`UPDATE phylo.ftdnastat_import SET status = 'done', counts = $2, files = $3, finished_at = now() WHERE id = $1`, [importId, counts, files]);
    j.result = { version, ...counts };
    // 5. the FTDNA tree of the app updated from the branches (ftdnaTree.js), unless asked not to
    if (opts.build) {
      j.step = "build";
      if (treeJobRunning()) j.result.build = { skipped: "busy" };
      else { const v = await startTreeJob("commit", j.by, { auto: true }).done; j.result.build = v.error ? { error: v.error } : { ok: true, nodes: v.result?.nodes ?? null }; }
    }
  } catch (e) {
    j.error = e.message || String(e);
    if (importId) await pool.query(`UPDATE phylo.ftdnastat_import SET status = 'error', error = $2, finished_at = now() WHERE id = $1`, [importId, j.error.slice(0, 500)]).catch(() => {});
    await pool.query(`TRUNCATE phylo.ftdnastat_stage; TRUNCATE phylo.ftdnastat_snp_stage`).catch(() => {});
  } finally {
    j.finished = true; j.finishedAt = new Date().toISOString(); j.step = j.error ? "error" : "done";
  }
}
function start(by, opts) {
  if (ftdnastatRunning()) throw Object.assign(new Error("Un import ftdnastat est déjà en cours"), { status: 409 });
  if (treeJobRunning()) throw Object.assign(new Error("Une mise à jour de l’arbre FTDNA est en cours : réessayez ensuite"), { status: 409 });
  job = { id: randomUUID(), by, origin: opts.origin, step: "start", n: 0, startedAt: new Date().toISOString(), finished: false };
  runImport(job, opts);
  return job;
}

// ---------------------------------------------------------------------------------------------------------------
// routes
// ---------------------------------------------------------------------------------------------------------------
export const ftdnastat = Router();
ftdnastat.use("/admin/phylo/ftdnastat", requireAdmin);

/** GET /api/admin/phylo/ftdnastat — the last imports, the files sent, the job */
ftdnastat.get("/admin/phylo/ftdnastat", async (_req, res) => {
  const imports = (await pool.query(`SELECT id, origin, status, version, snapshot, counts, error, started_by AS "by", started_at AS "startedAt", finished_at AS "finishedAt"
                                       FROM phylo.ftdnastat_import ORDER BY id DESC LIMIT 8`)).rows;
  const files = (await pool.query(`SELECT name, length(bytes)::int AS bytes, sent_at AS "sentAt" FROM phylo.ftdnastat_file ORDER BY name`)).rows;
  const stat = (await pool.query(`SELECT count(*)::int AS branches, coalesce(sum(kits), 0)::int AS kits, max(version) AS version FROM phylo.ftdna_stat`)).rows[0];
  res.json({ imports, files, stat, job: view(job), source: FTDNASTAT_URL, credit: CREDIT, base: BASE, scope: await scopeView(pool) });
});

/** the scope of the FTDNA tree of the app (ftdnastatScope.js) with its size: branches and SNPs of ftdnastat it takes */
async function scopeView(db, branch) {
  const b = branch ?? await ftdnastatScope(db);
  const r = (await db.query(`SELECT count(*)::int AS branches, coalesce(sum(jsonb_array_length(b.snps)), 0)::int AS snps
                               FROM phylo.ftdna_branch b WHERE b.source = 'ftdnastat' AND b.status = 'ok' AND ${scopeCondition("b", 1)}`, [b])).rows[0];
  const found = !b || Boolean((await db.query(`SELECT 1 FROM phylo.ftdna_branch WHERE upper(name) = upper($1)`, [b])).rowCount);
  return { branch: b, def: SCOPE_DEFAULT, found, ...r };
}

/** PUT /api/admin/phylo/ftdnastat/scope { branch } — the branch under which ftdnastat feeds the FTDNA tree ("" = whole Y) */
ftdnastat.put("/admin/phylo/ftdnastat/scope", async (req, res) => {
  const branch = String(req.body?.branch ?? "").trim();
  if (branch && !/^[A-Za-z0-9][\w.\-]{0,79}$/.test(branch)) return res.status(400).json({ error: "Nom de branche invalide" });
  const v = await scopeView(pool, branch);
  if (branch && !v.found) return res.status(400).json({ error: "Branche inconnue de l’arbre FTDNA importé" });
  await pool.query(`INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES ($1, $2, now(), $3)
                    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by`, [SCOPE_KEY, { branch }, req.user.email]);
  res.json({ scope: v });
});
ftdnastat.get("/admin/phylo/ftdnastat/status", (_req, res) => res.json({ job: view(job) }));

/** POST /api/admin/phylo/ftdnastat/import { snps, build, force } — download from ftdnastat (202, then /status) */
ftdnastat.post("/admin/phylo/ftdnastat/import", (req, res) => {
  try { res.status(202).json({ job: view(start(req.user.email, { origin: "download", snps: req.body?.snps !== false, build: req.body?.build !== false, force: Boolean(req.body?.force) })) }); }
  catch (e) { res.status(e.status || 500).json({ error: e.message, job: view(job) }); }
});

/** POST /api/admin/phylo/ftdnastat/upload?file=ydna_tree.json.gz|snp_index.tsv.gz|datapackage.json — raw bytes (index.js) */
export async function ftdnastatUploadHandler(req, res) {
  const name = String(req.query.file || "");
  if (!Object.values(FILES).includes(name)) return res.status(400).json({ error: "Fichier attendu : ydna_tree.json.gz, snp_index.tsv.gz ou datapackage.json" });
  const buf = Buffer.isBuffer(req.body) ? req.body : null;
  if (!buf?.length) return res.status(400).json({ error: "Fichier vide" });
  try {
    if (name.endsWith(".gz")) gunzipSync(buf.subarray(0, Math.min(buf.length, 65536)), { finishFlush: 2 });
    else JSON.parse(buf.toString("utf8"));
  } catch { return res.status(400).json({ error: `${name} : fichier illisible` }); }
  await pool.query(`INSERT INTO phylo.ftdnastat_file (name, bytes, sent_by) VALUES ($1, $2, $3) ON CONFLICT (name) DO UPDATE SET bytes = EXCLUDED.bytes, sent_by = EXCLUDED.sent_by, sent_at = now()`,
    [name, buf, req.user.email]);
  res.json({ ok: true, name, bytes: buf.length });
}

/** POST /api/admin/phylo/ftdnastat/import-files { build } — import of the files sent (202) */
ftdnastat.post("/admin/phylo/ftdnastat/import-files", async (req, res) => {
  try {
    const rows = (await pool.query(`SELECT name, bytes FROM phylo.ftdnastat_file`)).rows;
    const f = Object.fromEntries(rows.map(r => [r.name, r.bytes]));
    if (!f[FILES.tree]) return res.status(400).json({ error: "Envoyez d’abord ydna_tree.json.gz" });
    res.status(202).json({ job: view(start(req.user.email, { origin: "upload", files: { tree: f[FILES.tree], snps: f[FILES.snps] || null, pkg: f[FILES.pkg] || null },
      snps: Boolean(f[FILES.snps]), build: req.body?.build !== false, force: true })) });
  } catch (e) { res.status(e.status || 500).json({ error: e.message, job: view(job) }); }
});

/** GET /api/phylo/ftdnastat/branch/:name — the counts of a FTDNA branch (signed-in users: aggregated public numbers) */
ftdnastat.get("/phylo/ftdnastat/branch/:name", requireUser, async (req, res) => {
  const name = String(req.params.name || "").slice(0, 80);
  const r = (await pool.query(`SELECT s.name, s.kits, s.bigy, s.countries, s.yf, s.yf_formed, s.yf_formed_ci, s.yf_tmrca, s.yf_ci, s.formed_open, s.tmrca_open, s.version,
                                      b.tmrca, b.tmrca_low, b.tmrca_high, b.children
                                 FROM phylo.ftdna_stat s LEFT JOIN phylo.ftdna_branch b ON b.name = s.name WHERE upper(s.name) = upper($1)`, [name])).rows[0];
  if (!r) return res.json({ branch: null });
  // the whole subtree: tests per country below the branch too (recursive on the FTDNA branches)
  const sub = (await pool.query(`
    WITH RECURSIVE d AS (SELECT name FROM phylo.ftdna_branch WHERE name = $1 UNION SELECT u.n FROM d JOIN phylo.ftdna_branch b ON b.name = d.name, unnest(b.children) AS u(n))
    SELECT count(*)::int AS branches, coalesce(sum(s.kits), 0)::int AS kits,
           (SELECT jsonb_object_agg(k, v) FROM (SELECT e.key AS k, sum(e.value::int)::int AS v FROM d JOIN phylo.ftdna_stat x ON x.name = d.name, jsonb_each_text(x.countries) e GROUP BY e.key) z) AS countries
      FROM d LEFT JOIN phylo.ftdna_stat s ON s.name = d.name`, [r.name])).rows[0];
  res.json({ branch: { ...r, children: undefined, childCount: r.children?.length ?? 0, subtree: sub }, credit: CREDIT, source: FTDNASTAT_URL });
});
