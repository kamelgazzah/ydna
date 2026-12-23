// V0.8.131 — report of an STR import, saved with its batch (phylo.str_batch.report) and shown again on demand.
//
// • totals: lines read, haplotypes of the file, created / updated / already present / refused / skipped kits;
// • new haplotypes: a created kit brings a new haplotype unless another kit of the database (any tree) has the same
//   values on every marker both have, with at least MIN_COMMON common values (a multi-copy marker counts once per copy);
//   such a kit is the « twin » of an existing kit; two kits of the same file with the same haplotype: the second is a
//   duplicate within the file;
// • by written haplogroup: kits, created kits, new haplotypes, twins, and where the haplogroup goes in the Y-SNP tree.
// No personal data in the report: kit numbers, counts and haplogroups only (twin kit numbers only from the same tree).
//
// Old batches (before V0.8.131): « Reconstituer le rapport » compares the kits of the batch, with their values of today,
// to the kits created before the batch: approximate, marked approx: true.

import { placeWritings, suggestTrees } from "./position.js";

export const MIN_COMMON = 12;
const MAX_PAIRS = 500;
const BUCKET = ["DYS393", "DYS390", "DYS19"];          // three markers nearly every kit has: candidates share their values
const copiesOf = v => String(v).split("-").length;

export async function migrateStrReport(pool) {
  await pool.query(`ALTER TABLE phylo.str_batch ADD COLUMN IF NOT EXISTS report JSONB`);
}

/** The haplotype index: every kit with STR values of the database except those excluded. */
async function baseIndex(db, { exclude = [], before = null } = {}) {
  const r = await db.query(`
    SELECT s.id, s.tree_id AS tree, s.kit, string_agg(v.marker || '=' || v.value, ';') AS hap
      FROM phylo.str_value v JOIN phylo.sample s ON s.id = v.sample_id
     WHERE s.id <> ALL($1::int[]) AND ($2::timestamptz IS NULL OR s.created_at < $2)
     GROUP BY s.id`, [exclude, before]);
  const idx = new Index();
  for (const k of r.rows) idx.add({ id: k.id, tree: k.tree, kit: k.kit }, k.hap.split(";").map(p => { const i = p.indexOf("="); return [p.slice(0, i), p.slice(i + 1)]; }));
  return idx;
}

class Index {
  constructor() { this.markers = new Map(); this.kits = []; this.buckets = new Map(); this.wild = []; this.strings = new Map(); }
  mi(name) { let i = this.markers.get(name); if (i == null) { i = this.markers.size; this.markers.set(name, i); } return i; }
  str(v) { let s = this.strings.get(v); if (s == null) { s = v; this.strings.set(v, s); } return s; }
  /** pairs [marker, value] → stored as an array indexed by marker */
  vec(pairs) { const a = []; for (const [m, v] of pairs) if (v != null && v !== "") a[this.mi(m)] = this.str(String(v)); return a; }
  key(a) {
    const ks = BUCKET.map(m => a[this.markers.get(m)]);
    return ks.some(x => x == null) ? null : ks.join("|");
  }
  add(meta, pairs) {
    const a = this.vec(pairs);
    const k = { ...meta, a };
    this.kits.push(k);
    const key = this.key(a);
    if (key == null) this.wild.push(k);
    else { let b = this.buckets.get(key); if (!b) this.buckets.set(key, b = []); b.push(k); }
    return k;
  }
  /** the first kit with the same values on all common markers (≥ MIN_COMMON common values), else null */
  twin(pairs) {
    const a = this.vec(pairs);
    const key = this.key(a);
    const pool = key == null ? this.kits : [...(this.buckets.get(key) || []), ...this.wild];
    const list = [];
    a.forEach((v, i) => { if (v != null) list.push([i, v, copiesOf(v)]); });
    for (const k of pool) {
      let common = 0, ok = true;
      for (const [i, v, c] of list) { const o = k.a[i]; if (o == null) continue; if (o !== v) { ok = false; break; } common += c; }
      if (ok && common >= MIN_COMMON) return k;
    }
    return null;
  }
}

/** Node ids of the positions (tree slug + branch name), for links to the Y-SNP tree. */
async function nodeIds(db, positions) {
  const want = positions.filter(p => p && p.tree && p.branch && (p.kind === "node" || p.kind === "upstream" || p.kind === "outside" || p.kind === "suggest"));
  if (!want.length) return;
  const r = await db.query(`SELECT t.slug, n.name, n.id FROM phylo.node n JOIN phylo.tree t ON t.id = n.tree_id
                             WHERE (t.slug, n.name) IN (SELECT * FROM unnest($1::text[], $2::text[]))`, [want.map(p => p.tree), want.map(p => p.branch)]);
  const m = new Map(r.rows.map(x => [`${x.slug}\u0000${x.name}`, x.id]));
  for (const p of want) p.nodeId = m.get(`${p.tree}\u0000${p.branch}`) || null;
}

/**
 * The report. `rows`: { kit, haplo, values: [[marker, value]], action, memberId, position }, in the order of the file.
 * `exclude`: ids not to compare with (the kits of this import); `before`: only kits created before (reconstitution).
 */
async function compute(db, { tree, rows, lines, kind, exclude, before, approx }) {
  const t0 = Date.now();
  const base = await baseIndex(db, { exclude, before });
  const file = new Index();
  const act = a => rows.filter(r => r.action === a).length;
  const haplos = rows.filter(r => r.action !== "refused" && r.action !== "skipped");
  const totals = { lines, haplotypes: haplos.length, create: act("create"), update: act("update"), nothing: act("nothing"),
                   existing: act("existing"), declined: act("declined"), refused: act("refused"), skipped: act("skipped") };
  const sum = { compared: 0, novel: 0, twins: 0, dup: 0, few: 0, base: base.kits.length };
  const pairs = [];
  const groups = new Map();
  const group = r => {
    const h = r.haplo || "";
    let g = groups.get(h);
    if (!g) groups.set(h, g = { haplo: h || null, n: 0, created: 0, novel: 0, twins: 0, dup: 0, position: r.position || null });
    if (!g.position && r.position) g.position = r.position;
    return g;
  };
  for (const r of haplos) {
    const g = group(r);
    g.n++;
    if (r.action !== "create") continue;
    g.created++;
    const n = r.values.reduce((a, [, v]) => a + copiesOf(v), 0);
    if (n < MIN_COMMON) { sum.few++; continue; }
    sum.compared++;
    const tw = base.twin(r.values);
    if (tw) {
      sum.twins++; g.twins++;
      if (pairs.length < MAX_PAIRS) pairs.push({ kit: r.kit || null, haplo: r.haplo || null, twin: tw.tree === (tree?.id ?? null) ? tw.kit : null, twinTree: tw.tree === (tree?.id ?? null) });
    } else if (file.twin(r.values)) { sum.dup++; g.dup++; }
    else { sum.novel++; g.novel++; }
    file.add({ kit: r.kit }, r.values);
  }
  const byHaplo = [...groups.values()].sort((a, b) => b.n - a.n || String(a.haplo ?? "\uffff").localeCompare(String(b.haplo ?? "\uffff")));
  await nodeIds(db, byHaplo.map(g => g.position));
  return { v: 1, at: new Date().toISOString(), approx: !!approx, kind: kind || null, minCommon: MIN_COMMON, tree: tree?.slug || null,
           totals, haplo: sum, byHaplo, pairs, pairsCut: sum.twins > pairs.length, ms: Date.now() - t0 };
}

/** At the end of an import (importCore): plan rows → report, saved with the batch. */
export async function importReport(db, { tree, plan, batch, kind, free }) {
  const rows = plan.rows.map(r => ({
    kit: r.kit || r.create?.kit || null,
    haplo: r.haplogroup || r.nodeName || null,
    values: (r.values || []).filter(v => v.status !== "refused" && v.value != null && v.value !== "").map(v => [v.marker, v.value]),
    action: r.action, memberId: r.memberId || null,
    position: r.position ? { ...r.position } : r.suggestTree ? { kind: "suggest", ...r.suggestTree }
            : r.nodeName && tree?.slug ? { kind: "node", branch: r.nodeName, tree: tree.slug } : null,
  }));
  const created = rows.filter(r => r.action === "create" && r.memberId).map(r => r.memberId);
  const report = await compute(db, { tree: free ? null : tree, rows, lines: plan.rows.length, kind, exclude: created });
  if (batch) await db.query(`UPDATE phylo.str_batch SET report = $2 WHERE id = $1`, [batch, JSON.stringify(report)]);
  return report;
}

/** « Reconstituer le rapport » of a batch imported before V0.8.131 (approximate). */
export async function rebuildReport(db, b) {
  const tree = b.tree_id ? (await db.query(`SELECT id, slug FROM phylo.tree WHERE id = $1`, [b.tree_id])).rows[0] : null;
  const kits = (await db.query(`
    SELECT s.id, s.kit, s.haplo_declared AS haplo, n.name AS node, (s.batch_id = $1 AND s.created_at >= $2::timestamptz - interval '1 minute') AS created,
           (SELECT array_agg(ARRAY[v.marker, v.value]) FROM phylo.str_value v WHERE v.sample_id = s.id) AS vals
      FROM phylo.sample_batch sb JOIN phylo.sample s ON s.id = sb.sample_id LEFT JOIN phylo.node n ON n.id = s.node_id
     WHERE sb.batch_id = $1 ORDER BY s.id`, [b.id, b.created_at])).rows;
  const writings = kits.map(k => k.haplo).filter(Boolean);
  const pos = !writings.length ? new Map() : tree ? await placeWritings(db, tree.id, writings) : await suggestTrees(db, writings);
  const rows = kits.map(k => ({
    kit: k.kit, haplo: k.haplo || k.node || null, values: k.vals || [], action: k.created ? "create" : "nothing", memberId: k.id,
    position: k.haplo ? (pos.has(k.haplo) ? (tree ? { ...pos.get(k.haplo) } : { kind: "suggest", ...pos.get(k.haplo) }) : tree ? { kind: "unknown" } : null)
            : k.node && tree ? { kind: "node", branch: k.node, tree: tree.slug } : null,
  }));
  const report = await compute(db, { tree, rows, lines: b.rows ?? kits.length, kind: null, exclude: [], before: b.created_at, approx: true });
  report.totals.lines = b.rows ?? null;
  report.totals.update = b.updated ?? report.totals.update;
  await db.query(`UPDATE phylo.str_batch SET report = $2 WHERE id = $1`, [b.id, JSON.stringify(report)]);
  return report;
}

