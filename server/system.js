import { Router } from "express";
import os from "node:os";
import { deflateRawSync, crc32 } from "node:zlib";
import { pool } from "./db.js";
import { VERSION } from "./version.js";
import { lastSeedRun, SEED_LIST } from "./tree/seeds/index.js";

// Administration → "Base de données et application" (V0.5.3). READ ONLY: no route here writes to the database.
// Mounted under /api/admin (admin role checked by admin.js). Secrets are masked on screen AND in the export.

export const system = Router();

// V0.8.95: every schema of the application (public, tree, phylo, site, pop…), system schemas excluded
const SYSTEM_SCHEMA = "n.nspname NOT IN ('information_schema') AND n.nspname NOT LIKE 'pg\\_%'";
// Above this estimate a table is not counted exactly (count(*) would be slow) nor exported (too big for a ZIP in memory)
const BIG_ROWS = 200000;
const MASK = "●●●";
// Column names holding secrets (Better Auth: password hash, session / OAuth tokens), whole tables of one-time tokens,
// and JSON keys holding secrets inside app_settings (encrypted Gmail client secret / refresh token).
const SECRET_COL = /password|token|secret/i;
const SECRET_TABLE_COLS = { "public.verification": ["identifier", "value"] };
const SECRET_JSON_KEY = /secret|token|password/i;
const NEON_FREE_MB = 512;   // Neon free plan: 0.5 GB per project

/** V0.8.95 — provider of the database, from the HOST of DATABASE_URL only (user name and password are never read). */
export function dbProvider(url = process.env.DATABASE_URL || "") {
  let host = "";
  try { host = new URL(url).hostname.toLowerCase(); } catch { /* not a URL */ }
  if (/(^|\.)neon\.tech$/.test(host)) return "neon";
  if (/layerbase/.test(host)) return "layerbase";
  if (!host || /^(localhost|127\.\d+\.\d+\.\d+|::1|\[::1\]|host\.docker\.internal)$/.test(host)) return "local";
  return "hosted";
}
/** Storage limit in bytes: DB_STORAGE_LIMIT_MB (any provider), else NEON_STORAGE_LIMIT_MB or 512 MB on Neon, else unknown (null). */
export function dbLimitBytes(provider, env = process.env) {
  const mb = Number(env.DB_STORAGE_LIMIT_MB) || (provider === "neon" ? Number(env.NEON_STORAGE_LIMIT_MB) || NEON_FREE_MB : 0);
  return mb > 0 ? mb * 1024 * 1024 : null;
}

const quote = id => `"${String(id).replace(/"/g, '""')}"`;

/** Tables of the app (whitelist from the catalogue: a table name from the browser is only accepted if listed here). */
async function listTables() {
  const r = await pool.query(`
    SELECT n.nspname AS schema, c.relname AS name, pg_total_relation_size(c.oid)::bigint AS bytes,
           pg_relation_size(c.oid)::bigint AS data, pg_indexes_size(c.oid)::bigint AS index,
           c.reltuples::bigint AS estimate
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relkind IN ('r', 'p') AND NOT c.relispartition AND ${SYSTEM_SCHEMA}
     ORDER BY n.nspname, c.relname`);
  const out = [];
  for (const t of r.rows) {
    const big = Number(t.estimate) > BIG_ROWS;
    const rows = big ? Number(t.estimate)
      : Number((await pool.query(`SELECT count(*)::bigint AS n FROM ${quote(t.schema)}.${quote(t.name)}`)).rows[0].n);
    // V0.8.103: the size split into rows (data), indexes, and the rest (long texts stored apart, free-space maps)
    const bytes = Number(t.bytes), data = Number(t.data), index = Number(t.index);
    out.push({ schema: t.schema, name: t.name, id: `${t.schema}.${t.name}`, rows, approx: big, bytes,
      dataBytes: data, indexBytes: index, otherBytes: Math.max(0, bytes - data - index) });
  }
  return out;
}

async function findTable(id) {
  const t = (await listTables()).find(x => x.id === id);
  if (!t) throw Object.assign(new Error("Table inconnue"), { status: 404 });
  return t;
}

function maskJson(v) {
  if (Array.isArray(v)) return v.map(maskJson);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET_JSON_KEY.test(k) && x ? MASK : maskJson(x)]));
  return v;
}
function maskRow(tableId, row) {
  const hidden = SECRET_TABLE_COLS[tableId] || [];
  const out = {};
  for (const [k, v] of Object.entries(row)) {
    if (v !== null && v !== "" && (SECRET_COL.test(k) || hidden.includes(k))) out[k] = MASK;
    else if (v && typeof v === "object" && !(v instanceof Date)) out[k] = maskJson(v);
    else out[k] = v;
  }
  return out;
}

async function readTable(t, { offset = 0, limit = null } = {}) {
  const cols = (await pool.query(
    `SELECT column_name AS name, data_type AS type FROM information_schema.columns
      WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position`, [t.schema, t.name])).rows;
  // stable order: primary key when there is one, else the first column
  const pk = (await pool.query(`
    SELECT a.attname FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
     WHERE i.indrelid = $1::regclass AND i.indisprimary ORDER BY array_position(i.indkey, a.attnum)`,
    [`${quote(t.schema)}.${quote(t.name)}`])).rows.map(r => r.attname);
  const order = (pk.length ? pk : [cols[0].name]).map(quote).join(", ");
  const r = await pool.query(
    `SELECT * FROM ${quote(t.schema)}.${quote(t.name)} ORDER BY ${order}` + (limit ? ` LIMIT ${Number(limit)} OFFSET ${Number(offset)}` : ""));
  return { columns: cols, rows: r.rows.map(row => maskRow(t.id, row)) };
}

// ---- Optional official figures (keys in the Render environment, never sent to the browser) ----
async function neonFigures() {
  if (dbProvider() !== "neon") return { configured: false, notNeon: true };   // V0.8.95: old Neon keys left in Render are ignored
  const key = process.env.NEON_API_KEY, project = process.env.NEON_PROJECT_ID;
  if (!key || !project) return { configured: false };
  try {
    const r = await fetch(`https://console.neon.tech/api/v2/projects/${encodeURIComponent(project)}`,
      { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return { configured: true, error: `Neon API ${r.status}` };
    const p = (await r.json()).project || {};
    return {
      configured: true, name: p.name, region: p.region_id, plan: p.owner?.subscription_type || null,
      storageBytes: p.synthetic_storage_size ?? null, computeSeconds: p.compute_time_seconds ?? null,
      activeSeconds: p.active_time_seconds ?? null, transferBytes: p.data_transfer_bytes ?? null,
      periodStart: p.consumption_period_start ?? null, periodEnd: p.consumption_period_end ?? null,
    };
  } catch (e) {
    return { configured: true, error: e.name === "TimeoutError" ? "Neon API : délai dépassé" : "Neon API injoignable" };
  }
}
// V0.8.8 — page « Events » of the Render service (deploy history); RENDER_SERVICE_ID is set by Render itself
const RENDER_SERVICE_DEFAULT = "srv-dca5duek1f9s738rck9g";
const renderEventsUrl = () => `https://dashboard.render.com/web/${encodeURIComponent(process.env.RENDER_SERVICE_ID || RENDER_SERVICE_DEFAULT)}/events`;
async function renderFigures() {
  const key = process.env.RENDER_API_KEY, service = process.env.RENDER_SERVICE_ID;
  if (!key || !service) return { configured: false };
  try {
    const r = await fetch(`https://api.render.com/v1/services/${encodeURIComponent(service)}/deploys?limit=1`,
      { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return { configured: true, error: `Render API ${r.status}` };
    const d = (await r.json())[0]?.deploy || {};
    return { configured: true, status: d.status, createdAt: d.createdAt, finishedAt: d.finishedAt,
      commit: d.commit?.id?.slice(0, 7), message: d.commit?.message?.split("\n")[0] };
  } catch (e) {
    return { configured: true, error: e.name === "TimeoutError" ? "Render API : délai dépassé" : "Render API injoignable" };
  }
}

// V0.8.96 — light summary for the badge at the top of Administration: host, size, limit
system.get("/admin/system/usage", async (_req, res) => {
  const provider = dbProvider();
  const bytes = Number((await pool.query(`SELECT pg_database_size(current_database())::bigint AS b`)).rows[0].b);
  res.json({ provider, bytes, limitBytes: dbLimitBytes(provider) });
});

system.get("/admin/system", async (_req, res) => {
  const [db, tables, neon, render] = await Promise.all([
    pool.query(`SELECT pg_database_size(current_database())::bigint AS bytes, current_database() AS name,
                       split_part(version(), ' ', 2) AS pg, now() AS now`),
    listTables(), neonFigures(), renderFigures(),
  ]);
  // one-time data migrations: applied (app_migrations) or, at the last start, blocked / failed with the reason
  const applied = new Map((await pool.query("SELECT id, applied_at FROM app_migrations").catch(() => ({ rows: [] }))).rows
    .map(r => [r.id, r.applied_at]));
  const seeds = SEED_LIST().map(s => {
    const last = lastSeedRun.results.find(r => r.id === s.id);
    return { ...s, appliedAt: applied.get(s.id) || null,
      status: applied.has(s.id) ? "applied" : last?.status || "pending", reason: last?.reason || last?.error || null };
  });
  const d = db.rows[0], mem = process.memoryUsage();
  const provider = dbProvider();
  res.json({
    db: { name: d.name, postgres: d.pg, bytes: Number(d.bytes), limitBytes: dbLimitBytes(provider), provider,
      schemas: [...new Set(tables.map(x => x.schema))] },
    tables,
    app: {
      version: VERSION, node: process.version, uptimeSeconds: Math.round(process.uptime()), startedAt: new Date(Date.now() - process.uptime() * 1000),
      memoryMb: Math.round(mem.rss / 1048576), heapMb: Math.round(mem.heapUsed / 1048576), systemMemoryMb: Math.round(os.totalmem() / 1048576),
      onRender: Boolean(process.env.RENDER), service: process.env.RENDER_SERVICE_NAME || null,
      commit: process.env.RENDER_GIT_COMMIT ? process.env.RENDER_GIT_COMMIT.slice(0, 7) : null,
      url: process.env.RENDER_EXTERNAL_URL || null, deploysUrl: renderEventsUrl(), region: process.env.RENDER_REGION || null,
      env: process.env.NODE_ENV || "development",
    },
    neon, render, seeds, seedsCheckedAt: lastSeedRun.at,
  });
});

system.get("/admin/system/tables/:id", async (req, res, next) => {
  try {
    const t = await findTable(req.params.id);
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    res.json({ table: t, offset, limit, ...(await readTable(t, { offset, limit })) });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
});

// ---- Export: ZIP = one CSV per table (";" separator, UTF-8 with BOM: opens in Excel) + all-tables.json ----
const csvCell = v => {
  if (v === null || v === undefined) return "";
  const s = v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = ({ columns, rows }) => "﻿" + [columns.map(c => csvCell(c.name)).join(";"),
  ...rows.map(r => columns.map(c => csvCell(r[c.name])).join(";"))].join("\r\n") + "\r\n";

/** Minimal ZIP writer (deflate), enough for a few text files. */
function zip(files) {
  const parts = [], central = [];
  let offset = 0;
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const f of files) {
    const name = Buffer.from(f.name, "utf8"), data = Buffer.from(f.content, "utf8"), comp = deflateRawSync(data), crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(dosTime, 10); local.writeUInt16LE(dosDate, 12); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(20, 6); head.writeUInt16LE(0x0800, 8);
    head.writeUInt16LE(8, 10); head.writeUInt16LE(dosTime, 12); head.writeUInt16LE(dosDate, 14); head.writeUInt32LE(crc, 16);
    head.writeUInt32LE(comp.length, 20); head.writeUInt32LE(data.length, 24); head.writeUInt16LE(name.length, 28);
    head.writeUInt32LE(offset, 42);
    parts.push(local, name, comp);
    central.push(head, name);
    offset += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

system.get("/admin/system/export", async (req, res, next) => {
  try {
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
    const one = req.query.table ? await findTable(String(req.query.table)) : null;
    if (one?.approx) return res.status(413).json({ error: "Table trop grande pour l’export : utiliser pg_dump." });
    const all = one ? [one] : await listTables();
    const tables = all.filter(t => !t.approx), skipped = all.filter(t => t.approx);   // V0.8.95: big tables left out
    const data = [];
    for (const t of tables) data.push({ t, ...(await readTable(t)) });
    if (req.query.table && req.query.format === "csv") {
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="ydna-${tables[0].id}-${stamp}.csv"`);
      return res.send(toCsv(data[0]));
    }
    const files = data.map(d => ({ name: `${d.t.schema}/${d.t.name}.csv`, content: toCsv(d) }));
    files.push({ name: "all-tables.json", content: JSON.stringify({
      exportedAt: new Date().toISOString(), version: VERSION, note: "Export de consultation : colonnes secrètes masquées (●●●). Pas une sauvegarde restaurable (utiliser pg_dump).",
      tables: Object.fromEntries(data.map(d => [d.t.id, d.rows])) }, null, 1) });
    files.push({ name: "LISEZMOI.txt", content: `Export YDNA V${VERSION} du ${new Date().toISOString()}\r\n`
      + `Un fichier CSV par table (séparateur « ; », UTF-8), plus all-tables.json.\r\n`
      + (skipped.length ? `Tables trop grandes, non exportées (utiliser pg_dump) : ${skipped.map(t => t.id).join(", ")}.\r\n` : "")
      + `Les colonnes secrètes (mots de passe, jetons, secrets) sont masquées : ${MASK}.\r\n`
      + `Ce n'est pas une sauvegarde restaurable : pour une sauvegarde complète, utiliser pg_dump (voir le manuel technique).\r\n` });
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="ydna-export-${req.query.table ? tables[0].id + "-" : ""}${stamp}.zip"`);
    res.send(zip(files));
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
});
