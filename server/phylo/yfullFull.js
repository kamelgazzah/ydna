import { Router } from "express";
import { Worker } from "node:worker_threads";
import { randomUUID } from "node:crypto";
import { writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pool } from "../db.js";
import { requireAdmin } from "../roles.js";

// V0.8.135 — the whole YFull YTree (https://github.com/YFullTeam/YTree, CC BY 4.0) as one Y-SNP tree « yfull » (≈ 70 000
// branches): the reference tree of the other trees (J2, J-SK1382…), so that every haplogroup written has a position.
// Imported and updated by the administrator only, in a worker thread (download, reading, comparison, writing in one
// transaction, positions): the server and its pages never wait for it, a stop writes nothing. An update keeps every
// change made by hand (importer.js, V0.8.108 rules). Such a tree is never sent whole to a browser: it is shown by
// « window » (a branch, its ancestors and its sub-branches up to WINDOW_MAX branches) and searched on the server.

export const FULL_SLUG = "yfull";
export const BIG_TREE = Number(process.env.PHYLO_BIG_TREE) || 8000;      // above: shown by window only
export const WINDOW_MAX = 2000;                                            // branches of a window, at most
const WINDOW_DEPTH = 6;

export async function migrateYfullFull() {
  await pool.query(`
    ALTER TABLE phylo.tree ADD COLUMN IF NOT EXISTS full_source BOOLEAN NOT NULL DEFAULT false;   -- the whole YFull tree
    CREATE INDEX IF NOT EXISTS phylo_snp_key ON phylo.snp (tree_id, upper(replace(replace(name, '-', ''), ' ', '')));
    CREATE INDEX IF NOT EXISTS phylo_node_uname ON phylo.node (tree_id, upper(name) text_pattern_ops);
    CREATE OR REPLACE FUNCTION phylo.snp_keys(text[]) RETURNS text[] LANGUAGE sql IMMUTABLE PARALLEL SAFE
      AS $$ SELECT coalesce(array_agg(upper(replace(replace(a, '-', ''), ' ', ''))), '{}') FROM unnest($1) a $$;
    CREATE INDEX IF NOT EXISTS phylo_snp_alias_keys ON phylo.snp USING gin (phylo.snp_keys(aliases));
    CREATE INDEX IF NOT EXISTS phylo_snp_rec_key ON phylo.snp_recurrent (tree_id, upper(replace(replace(name, '-', ''), ' ', '')));
    CREATE INDEX IF NOT EXISTS phylo_node_former ON phylo.node (tree_id) WHERE source_name IS NOT NULL;
    CREATE INDEX IF NOT EXISTS phylo_node_source_ftdna ON phylo.node_source (node_id) WHERE source = 'ftdna';
  `);
}

/** the size of a tree (number of branches) */
export async function treeSize(db, treeId) {
  return (await db.query(`SELECT count(*)::int AS n FROM phylo.node WHERE tree_id = $1`, [treeId])).rows[0].n;
}

/** the branches of the window of a big tree around `at` (a branch id, else its name, else the root): the branch, all its
 *  ancestors, and its sub-branches level by level as long as they stay within WINDOW_MAX (one level at least) */
export async function windowOf(db, tree, { at = null, name = null } = {}) {
  let focus = null;
  if (Number(at)) focus = (await db.query(`SELECT id FROM phylo.node WHERE id = $1 AND tree_id = $2`, [Number(at), tree.id])).rows[0]?.id ?? null;
  if (!focus && name) focus = (await db.query(`SELECT id FROM phylo.node WHERE tree_id = $1 AND upper(name) = upper($2) LIMIT 1`, [tree.id, String(name).trim()])).rows[0]?.id ?? null;
  if (!focus) focus = (await db.query(`SELECT id FROM phylo.node WHERE tree_id = $1 AND parent_id IS NULL ORDER BY (lower(name) = lower($2)) DESC, id LIMIT 1`, [tree.id, tree.root])).rows[0]?.id ?? null;
  if (!focus) return { focus: null, ids: [], depth: 0 };
  const down = (await db.query(`
    WITH RECURSIVE d AS (SELECT id, 0 AS lvl FROM phylo.node WHERE id = $1
                         UNION ALL SELECT n.id, d.lvl + 1 FROM phylo.node n JOIN d ON n.parent_id = d.id WHERE d.lvl < $2)
    SELECT id, lvl FROM d`, [focus, WINDOW_DEPTH])).rows;
  const per = new Array(WINDOW_DEPTH + 1).fill(0);
  for (const r of down) per[r.lvl]++;
  let depth = 1, total = per[0] + per[1];
  while (depth < WINDOW_DEPTH && total + per[depth + 1] <= WINDOW_MAX && per[depth + 1] > 0) total += per[++depth];
  let ids = down.filter(r => r.lvl <= depth).map(r => r.id);
  if (ids.length > WINDOW_MAX) ids = [focus, ...ids.filter(x => x !== focus).slice(0, WINDOW_MAX - 1)];   // a branch with too many direct sub-branches
  const up = (await db.query(`
    WITH RECURSIVE a AS (SELECT parent_id AS id FROM phylo.node WHERE id = $1
                         UNION ALL SELECT n.parent_id FROM phylo.node n JOIN a ON n.id = a.id WHERE n.parent_id IS NOT NULL)
    SELECT id FROM a WHERE id IS NOT NULL`, [focus])).rows.map(r => r.id);
  return { focus, ids: [...up, ...ids], depth, ancestors: up.length };
}

// ---------------------------------------------------------------------------------------------------------------
// search on the server (big trees): a branch by its name (start of a name too) or its former name, a SNP by its name or an
// alias (case, spaces, hyphens ignored; the prefix of a haplogroup « J-FT12345 » left out), the FTDNA name given
// ---------------------------------------------------------------------------------------------------------------
const snpKey = v => String(v ?? "").toUpperCase().replace(/[\s-]/g, "");
const HAPLO_PREFIX = /^[A-Za-z]{1,2}\d*[a-z0-9]*-/;
const KEY_SQL = x => `upper(replace(replace(${x}, '-', ''), ' ', ''))`;

/** { results: [{ n: { id, name }, via, was, recurrent }], more } — the shape of lib/snpFind.js findBranches() */
export async function findIn(db, treeId, text, limit = 50) {
  const raw = String(text ?? "").trim().replace(/\*+$/, "").slice(0, 80);
  const key = snpKey(raw), part = HAPLO_PREFIX.test(raw) ? snpKey(raw.replace(HAPLO_PREFIX, "")) : null;
  if (key.length < 2) return { results: [], more: 0 };
  const keys = [...new Set([key, part].filter(Boolean))];
  const out = new Map();
  const add = (rows, rank) => { for (const r of rows) if (!out.has(r.id)) out.set(r.id, { n: { id: r.id, name: r.name }, via: r.via || null, was: r.was || null, recurrent: !!r.rec, rank }); };
  add((await db.query(`SELECT id, name FROM phylo.node WHERE tree_id = $1 AND upper(name) = upper($2)`, [treeId, raw])).rows, 0);
  add((await db.query(`SELECT n.id, n.name, s.name AS via FROM phylo.snp s JOIN phylo.node n ON n.id = s.node_id
                        WHERE s.tree_id = $1 AND ${KEY_SQL("s.name")} = ANY($2::text[]) LIMIT 20`, [treeId, keys])).rows, 1);
  if (out.size < 3)
    add((await db.query(`SELECT n.id, n.name, s.name AS via FROM phylo.snp s JOIN phylo.node n ON n.id = s.node_id
                          WHERE s.tree_id = $1 AND phylo.snp_keys(s.aliases) && $2::text[] LIMIT 20`, [treeId, keys])).rows, 1);
  add((await db.query(`SELECT n.id, n.name, x.name AS via, true AS rec FROM phylo.snp_recurrent x JOIN phylo.node n ON n.id = x.node_id
                        WHERE x.tree_id = $1 AND ${KEY_SQL("x.name")} = ANY($2::text[]) LIMIT 20`, [treeId, keys])).rows, 1);
  add((await db.query(`SELECT id, name, source_name AS was FROM phylo.node WHERE tree_id = $1 AND source_name IS NOT NULL AND ${KEY_SQL("source_name")} = ANY($2::text[]) LIMIT 20`, [treeId, keys])).rows, 1);
  add((await db.query(`SELECT n.id, n.name, 'FTDNA ' || s.ext_name AS via FROM phylo.node_source s JOIN phylo.node n ON n.id = s.node_id
                        WHERE n.tree_id = $1 AND s.source = 'ftdna' AND s.ext_name IS NOT NULL AND ${KEY_SQL("s.ext_name")} = ANY($2::text[]) LIMIT 20`, [treeId, keys])).rows, 1);
  const like = raw.replace(/[\\%_]/g, m => `\\${m}`).toUpperCase();
  const starts = (await db.query(`SELECT id, name FROM phylo.node WHERE tree_id = $1 AND upper(name) LIKE $2 ORDER BY length(name), name LIMIT $3`,
                                 [treeId, `${like}%`, limit + 1])).rows;
  add(starts, 2);
  if (out.size < limit)
    add((await db.query(`SELECT id, name FROM phylo.node WHERE tree_id = $1 AND upper(name) LIKE $2 ORDER BY length(name), name LIMIT $3`,
                        [treeId, `%-${like}%`, limit + 1])).rows, 3);
  const all = [...out.values()].sort((a, b) => a.rank - b.rank);
  return { results: all.slice(0, limit).map(({ rank, ...r }) => r), more: Math.max(0, all.length - limit) };   // eslint-disable-line no-unused-vars
}

// ---------------------------------------------------------------------------------------------------------------
// Administration → Phylogénie: « 🌍 Inclure YFull complet » / update — one job at a time, in a worker thread
// ---------------------------------------------------------------------------------------------------------------
export const yfullFull = Router();
yfullFull.use("/admin/phylo/yfull-full", requireAdmin);

let job = null;
const view = j => j && { id: j.id, mode: j.mode, source: j.source, running: !j.finished, step: j.step, pct: j.pct, by: j.by,
  startedAt: j.startedAt, finishedAt: j.finishedAt || null, version: j.version || null, result: j.result || null, error: j.error || null };

// memory: the server has little (512 MB on the free Render plan) — the worker reads the tree (≈ 16 MB of JSON, ≈ 150 MB in
// objects) and is limited, so that a lack of memory stops the job and never the server; the file chosen waits on disk
const WORKER_LIMITS = { maxOldGenerationSizeMb: Number(process.env.YFULL_WORKER_MB) || 288 };
const dropFile = f => { if (f) try { rmSync(f, { force: true }); } catch { /* already gone */ } };

function start(mode, body, user, file) {
  const j = { id: randomUUID(), mode, source: body.source === "file" ? "file" : "github", step: "start", pct: 0, by: user.email,
              startedAt: new Date().toISOString(), finished: false, file, version: body.version || null };
  const w = new Worker(new URL("./yfullFullWorker.js", import.meta.url), { resourceLimits: WORKER_LIMITS,
    workerData: { mode, source: j.source, file, version: j.version, expectVersion: body.expectVersion || null, userEmail: user.email, filename: body.filename || null } });
  j.worker = w;
  w.on("message", m => {
    if (m.type === "step") { j.step = m.step; j.pct = m.pct; }
    else if (m.type === "done") { j.result = m.result; j.version = m.result?.version || j.version; j.step = "done"; j.pct = 100; }
  });
  w.on("error", e => { j.error = e.code === "ERR_WORKER_OUT_OF_MEMORY" ? "Mémoire insuffisante sur le serveur pour lire l’arbre YFull complet" : e.message || String(e); });
  w.on("exit", code => {
    if (!j.result && !j.error) j.error = j.stopped ? "Arrêté : rien n’a été écrit" : `calcul interrompu (code ${code})`;
    j.finished = true; j.finishedAt = new Date().toISOString(); j.worker = null;
    if (mode === "commit" || j.error) { dropFile(j.file); j.file = null; }   // the file kept between the preview and the import only
  });
  job = j;
  return j;
}

/** GET /api/admin/phylo/yfull-full — the whole YFull tree imported (or not) and the job */
yfullFull.get("/admin/phylo/yfull-full", async (_req, res) => {
  const t = (await pool.query(`
    SELECT t.slug, t.root_name AS root, t.source_version AS version, t.imported_at AS "importedAt",
           (SELECT count(*)::int FROM phylo.node n WHERE n.tree_id = t.id) AS nodes,
           (SELECT count(*)::int FROM phylo.node n WHERE n.tree_id = t.id AND n.manual) AS manual,
           (SELECT count(*)::int FROM phylo.snp s WHERE s.tree_id = t.id) AS snps
      FROM phylo.tree t WHERE t.full_source ORDER BY t.id LIMIT 1`)).rows[0] || null;
  res.json({ tree: t, job: view(job), slug: FULL_SLUG });
});
yfullFull.get("/admin/phylo/yfull-full/status", (_req, res) => res.json({ job: view(job) }));

/** POST /api/admin/phylo/yfull-full/check { source: "github" | "file", text?, version? } — download (or the file chosen),
 *  reading and comparison with the tree in the database: what the import would do (202, then /status) */
export function yfullCheckHandler(req, res) {
  if (job && !job.finished) return res.status(409).json({ error: "Un import YFull complet est déjà en cours", job: view(job) });
  const body = req.body || {};
  if (body.source === "file" && !body.text) return res.status(400).json({ error: "Choisissez le fichier current_tree.json" });
  if (job?.file) { dropFile(job.file); job.file = null; }                // an earlier preview not imported
  let file = null;
  if (body.source === "file") { file = join(tmpdir(), `yfull-full-${randomUUID()}.json`); writeFileSync(file, String(body.text)); body.text = null; }
  res.status(202).json({ job: view(start("check", body, req.user, file)) });
}

/** POST /api/admin/phylo/yfull-full/commit { job } — the import of the version previewed (GitHub: refused if it changed since) */
yfullFull.post("/admin/phylo/yfull-full/commit", (req, res) => {
  if (job && !job.finished) return res.status(409).json({ error: "Un import YFull complet est déjà en cours", job: view(job) });
  if (!job || job.id !== req.body?.job || job.mode !== "check" || !job.result) return res.status(400).json({ error: "Faites d’abord l’aperçu" });
  if (job.source === "file" && !job.file) return res.status(400).json({ error: "Faites d’abord l’aperçu" });
  const prev = job;
  res.status(202).json({ job: view(start("commit", { source: prev.source, expectVersion: prev.source === "github" ? prev.version : null, version: prev.version,
                                                     filename: prev.source === "file" ? "current_tree.json" : "GitHub YFullTeam/YTree" }, req.user, prev.file)) });
});

/** POST /api/admin/phylo/yfull-full/stop — stops the job (one transaction: nothing written) */
yfullFull.post("/admin/phylo/yfull-full/stop", (_req, res) => {
  if (!job || job.finished) return res.json({ job: view(job) });
  job.stopped = true; job.worker?.terminate();
  res.json({ job: view(job) });
});
