import { Router } from "express";
import { randomUUID } from "node:crypto";
import { pool } from "../db.js";
import { requireUser } from "../roles.js";
import { Bad, log, tx, mayEdit, isAdmin } from "./common.js";
import { reference, modal, panelOf, esc, csvCell, cleanTags, panelCond, panelStats, NO_TREE, branchOf, kitKey, checkArticle, kitPrefixOf, matchLib } from "./str.js";
import { countryCode } from "./countries.js";
import { ensurePositions, formsOf, suggestTrees, resolverOf, resolveWritings, referenceSource } from "./position.js";
import { rebuildReport } from "./strReport.js";

// ---------------------------------------------------------------------------------------------------------------
// V0.8.109 — menu « 🧬 Haplotypes STR »: every kit with STR values of every Y-SNP tree the user may edit (the
// administrator: all; a contributor: the trees he contributes to), one row per kit, with links to its branch, its
// place on the map and the persons of the family tree; filters, search, sort, CSV export (administrator, logged).
// Import batches (« lots ») carry a title, an origin, a project, tags and a note, editable afterwards; a kit belongs
// to every batch whose file held it (phylo.sample_batch) and may carry its own tags (phylo.sample.tags).
// GENETIC DATA (GDPR art. 9): editors of the trees only; nothing here reaches the public side.
// ---------------------------------------------------------------------------------------------------------------
export async function migrateHaplos() {
  await pool.query(`
    ALTER TABLE phylo.str_batch ADD COLUMN IF NOT EXISTS title      TEXT;
    ALTER TABLE phylo.str_batch ADD COLUMN IF NOT EXISTS origin     TEXT;
    ALTER TABLE phylo.str_batch ADD COLUMN IF NOT EXISTS project    TEXT;
    ALTER TABLE phylo.str_batch ADD COLUMN IF NOT EXISTS tags       TEXT[] NOT NULL DEFAULT '{}';
    ALTER TABLE phylo.str_batch ADD COLUMN IF NOT EXISTS note       TEXT;
    ALTER TABLE phylo.str_batch ADD COLUMN IF NOT EXISTS updated_by TEXT;
    ALTER TABLE phylo.str_batch ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;
    ALTER TABLE phylo.sample    ADD COLUMN IF NOT EXISTS tags       TEXT[] NOT NULL DEFAULT '{}';
    CREATE TABLE IF NOT EXISTS phylo.sample_batch (
      sample_id  INT NOT NULL REFERENCES phylo.sample(id) ON DELETE CASCADE,
      batch_id   INT NOT NULL REFERENCES phylo.str_batch(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (sample_id, batch_id));
    CREATE INDEX IF NOT EXISTS phylo_sample_batch_batch ON phylo.sample_batch (batch_id);
    -- V0.8.112 persons of the same paternal line as the tested man (phylo.sample.person_id stays « the tested person »)
    CREATE TABLE IF NOT EXISTS phylo.sample_kin (
      sample_id  INT NOT NULL REFERENCES phylo.sample(id) ON DELETE CASCADE,
      person_id  INT NOT NULL REFERENCES tree.person(id) ON DELETE CASCADE,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (sample_id, person_id));
    CREATE INDEX IF NOT EXISTS phylo_sample_kin_person ON phylo.sample_kin (person_id);
    -- V0.8.132 a kit that joined a project after the import of that project (added by hand, beside the projects of its batches)
    CREATE TABLE IF NOT EXISTS phylo.sample_project (
      sample_id  INT NOT NULL REFERENCES phylo.sample(id) ON DELETE CASCADE,
      project    TEXT NOT NULL,
      joined_on  DATE,
      added_by   TEXT,
      added_at   TIMESTAMPTZ NOT NULL DEFAULT now());
    CREATE UNIQUE INDEX IF NOT EXISTS phylo_sample_project_uq ON phylo.sample_project (sample_id, lower(project));
    CREATE INDEX IF NOT EXISTS phylo_sample_project_name ON phylo.sample_project (lower(project));
    -- V0.8.115 kits kept without Y-SNP tree (administrator), until put in a tree; a kit code once among them
    ALTER TABLE phylo.sample    ALTER COLUMN tree_id DROP NOT NULL;
    ALTER TABLE phylo.str_batch ALTER COLUMN tree_id DROP NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS phylo_sample_kit_free ON phylo.sample (lower(kit)) WHERE tree_id IS NULL AND kit IS NOT NULL;
    CREATE INDEX IF NOT EXISTS phylo_sample_free ON phylo.sample (id) WHERE tree_id IS NULL;
    -- V0.8.117 a batch taken from a scientific article (Library), the markers of its first line, the prefix of its sample codes
    ALTER TABLE phylo.str_batch ADD COLUMN IF NOT EXISTS article_id INT REFERENCES lib.article(id) ON DELETE SET NULL;
    ALTER TABLE phylo.str_batch ADD COLUMN IF NOT EXISTS markers    TEXT[];
    ALTER TABLE phylo.str_batch ADD COLUMN IF NOT EXISTS kit_prefix TEXT;
    CREATE INDEX IF NOT EXISTS phylo_str_batch_article ON phylo.str_batch (article_id) WHERE article_id IS NOT NULL;
  `);
  // once: the batches before V0.8.109 take their file name as title, and their kits are linked to them
  await pool.query(`UPDATE phylo.str_batch SET title = file_name WHERE title IS NULL AND updated_at IS NULL AND file_name IS NOT NULL`);
  await pool.query(`INSERT INTO phylo.sample_batch (sample_id, batch_id)
                    SELECT id, batch_id FROM phylo.sample WHERE batch_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM phylo.sample_batch LIMIT 1)
                    ON CONFLICT DO NOTHING`);
}

/** The trees the user may edit: { ids, trees: [{ id, slug, name }] }; nobody else comes here */
export async function editable(db, user) {
  const r = isAdmin(user)
    ? await db.query(`SELECT id, slug, root_name AS name, (full_source OR ftdna_source) AS full FROM phylo.tree ORDER BY slug`)
    : await db.query(`SELECT t.id, t.slug, t.root_name AS name, (t.full_source OR t.ftdna_source) AS full FROM phylo.tree t JOIN phylo.member_access a ON a.tree_id = t.id
                       WHERE a.user_id = $1 AND a.role = 'contributor' ORDER BY t.slug`, [user.id]);
  if (!isAdmin(user) && !r.rowCount) throw new Bad(403, "Réservé à l’administrateur et aux contributeurs");
  // V0.8.115: « 0 » stands for the kits kept without Y-SNP tree (administrator only): coalesce(tree_id, 0) = ANY(ids)
  return { ids: [...r.rows.map(t => t.id), ...(isAdmin(user) ? [0] : [])], trees: r.rows, free: isAdmin(user) };
}

const ORIGINS = ["snp", "declared", "str", "unassigned"];
const KEY_SQL = x => `regexp_replace(upper(${x}), '[[:space:]-]', '', 'g')`;
const snpKey = v => String(v ?? "").toUpperCase().replace(/[\s-]/g, "");
// V0.8.124 the « project » of an import batch (its title when the project is empty) and the key of a kit code
const PROJ_SQL = `coalesce(nullif(trim(b.project), ''), nullif(trim(b.title), ''), nullif(trim(b.file_name), ''), 'Lot ' || b.id)`;
const KIT_KEY = x => `coalesce(nullif(regexp_replace(lower(${x}.kit), '[[:space:]._/-]', '', 'g'), ''), 's' || ${x}.id)`;
const SORTS = {
  tree: "t.slug", kit: "lower(s.kit)", haplo: "lower(coalesce(pos.name, s.haplo_declared))", place: "lower(coalesce(lp.name_lat, lp.name_ar, s.place))",
  person: "lower(coalesce(p.family_name_lat, p.family_name_ar, p.first_name_lat, p.first_name_ar))",
  markers: "(SELECT count(*) FROM phylo.str_value v WHERE v.sample_id = s.id)",
  lot: "(SELECT lower(min(b.title)) FROM phylo.sample_batch sb JOIN phylo.str_batch b ON b.id = sb.batch_id WHERE sb.sample_id = s.id)",
  date: "s.created_at", dist: "hapd.dist",
};
// V0.8.134 the last prediction of a kit (phylo.sample_predict) and how it stands against the kit's position, compared in the
// tree of the prediction (the zone tree, J2): same | finer (below: it refines) | coarser | conflict (elsewhere) | new (the kit
// had no position there) | outside | few | unknown | none | gone (predicted branch deleted since)
const PRED_HASH = `(SELECT md5(string_agg(v.marker || '=' || v.value, ';' ORDER BY v.marker)) FROM phylo.str_value v WHERE v.sample_id = s.id)`;
const PRED_STALE = `(spx.values_hash IS DISTINCT FROM ${PRED_HASH} OR NOT EXISTS (SELECT 1 FROM phylo.predict_model m WHERE m.id = spx.model_id AND m.status = 'published'))`;
const PRED_JOIN = `LEFT JOIN phylo.sample_predict spx ON spx.sample_id = s.id LEFT JOIN phylo.node pnx ON pnx.id = spx.node_id
    LEFT JOIN LATERAL (SELECT CASE WHEN spx.sample_id IS NULL THEN NULL WHEN spx.status <> 'ok' THEN spx.status WHEN pnx.id IS NULL THEN 'gone'
        WHEN kq.pre IS NULL THEN 'new' WHEN pnx.id = kq.id THEN 'same' WHEN pnx.pre > kq.pre AND pnx.pre <= kq.post THEN 'finer'
        WHEN kq.pre > pnx.pre AND kq.pre <= pnx.post THEN 'coarser' ELSE 'conflict' END AS rel
      FROM (SELECT CASE WHEN pos.tree_id = pnx.tree_id THEN pid.id WHEN pos.atree = pnx.tree_id THEN pos.aid END AS id,
                   CASE WHEN pos.tree_id = pnx.tree_id THEN pos.pre WHEN pos.atree = pnx.tree_id THEN pos.apre END AS pre,
                   CASE WHEN pos.tree_id = pnx.tree_id THEN pos.post WHEN pos.atree = pnx.tree_id THEN pos.apost END AS post) kq) prx ON true`;
const PRED_FILTER = { finer: "prx.rel = 'finer'", same: "prx.rel = 'same'", coarser: "prx.rel = 'coarser'", conflict: "prx.rel = 'conflict'", new: "prx.rel = 'new'",
  outside: "prx.rel = 'outside'", fail: "prx.rel IN ('few', 'unknown', 'none', 'gone')", done: "spx.sample_id IS NOT NULL", todo: "spx.sample_id IS NULL",
  stale: `spx.sample_id IS NOT NULL AND ${PRED_STALE}`, adopted: "s.assign_source = 'predicted' AND s.evidence = 'str'" };
const TAG_OF = (x, arg) => `(EXISTS (SELECT 1 FROM unnest(s.tags) g WHERE lower(g) = lower(${arg}))
  OR EXISTS (SELECT 1 FROM phylo.sample_batch sb JOIN phylo.str_batch b ON b.id = sb.batch_id, unnest(b.tags) g WHERE sb.sample_id = s.id AND lower(g) = lower(${arg})))`;

/** V0.8.113 an haplotype typed: comma separated values in FTDNA order (non computed markers), empty ones skipped */
export function hapOf(hap, ref) {
  if (!hap || !ref) return [];
  const names = ref.markers.filter(m => m.kind !== "computed").map(m => m.name);
  return String(hap).split(",").slice(0, names.length).map((v, i) => ({ marker: names[i], value: v.trim().replace(/[\s/]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") }))
    .filter(h => /^[0-9]+(\.[0-9]+)?(-[0-9]+(\.[0-9]+)?)*$/.test(h.value));
}

/** V0.8.113 the conditions on marker values of q.mk (at most 40; unknown markers and malformed parts are dropped) */
export function markerConds(mk, ref) {
  const known = ref ? new Set(ref.markers.map(m => m.name.toLowerCase())) : null;
  const byLow = ref ? new Map(ref.markers.map(m => [m.name.toLowerCase(), m.name])) : null;
  const out = [];
  for (const part of String(mk || "").split(";").slice(0, 40)) {
    const [mRaw, op, val = ""] = part.split(":").map(x => x.trim());
    if (!mRaw || !/^[A-Za-z0-9._]{2,20}$/.test(mRaw) || (known && !known.has(mRaw.toLowerCase()))) continue;
    const marker = byLow ? byLow.get(mRaw.toLowerCase()) : mRaw;
    const value = val.replace(/[\s,/]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
    if (op === "has" || op === "no") out.push({ marker, op });
    else if ((op === "eq" || op === "ne") && /^[0-9.]+(-[0-9.]+)*$/.test(value)) out.push({ marker, op, value });
    else if (op === "rg") {
      const [a, b] = val.split("..").map(x => Number(String(x).trim()));
      if (Number.isFinite(a) && Number.isFinite(b) && String(val).includes("..")) out.push({ marker, op, min: Math.min(a, b), max: Math.max(a, b) });
    }
  }
  return out;
}

async function list(db, ids, q, { all = false, ref = null, branchOn = null, kitsOn = null, idsOnly = false, withProjects = false, refProject = "", withCountries = false } = {}) {
  const args = [ids], where = ["coalesce(s.tree_id, 0) = ANY($1::int[])", "EXISTS (SELECT 1 FROM phylo.str_value v WHERE v.sample_id = s.id)"];
  const arg = v => { args.push(v); return `$${args.length}`; };
  let sub = "", hapJoin = "", hapSel = "";
  if (q.tree === NO_TREE) where.push("s.tree_id IS NULL");            // V0.8.115 kits without tree
  else if (q.tree) where.push(`t.slug = ${arg(String(q.tree))}`);
  // V0.8.114: positions are compared in the reference tree of the kit's tree (phylo.tree.ref_tree_id; J2 for J-SK1382):
  // a placed branch through its anchor (phylo.node.anchor_id), a written haplogroup through phylo.haplo_resolve.anchor_id.
  // V0.8.113 haplogroup (docs/POSITION_HAPLOGROUPES.md): a branch X, by its name or one of its SNPs, or a haplogroup of
  // the chain of ancestors above the root. A kit's position P = its branch (placed), else the branch its written haplogroup
  // resolves to (« at least there »), the deeper of both when one is under the other. « Certain »: P under X (interval
  // test X.pre ≤ P.pre ≤ X.post). « Compatible, not refined » (q.compat=1): P above X — X's ancestors, or above the root —
  // unless placed by a SNP test (final). Writings resolved nowhere: their exact text still matches.
  const h = String(q.haplo || "").trim().slice(0, 60);
  let compat = "false";
  await ensurePositions(db);                          // only works when a tree is flagged (new writings, branches changed)
  if (h) {
    const fm = formsOf(h);
    const xs = (await db.query(`
      SELECT DISTINCT n.tree_id, n.pre, n.post FROM phylo.node n
       WHERE n.tree_id IN (SELECT id FROM phylo.tree WHERE id = ANY($1::int[]) UNION SELECT ref_tree_id FROM phylo.tree WHERE id = ANY($1::int[]))
         AND n.pre IS NOT NULL AND (lower(n.name) = ANY($2)
         OR EXISTS (SELECT 1 FROM phylo.snp sn WHERE sn.node_id = n.id AND (${KEY_SQL("sn.name")} = $3 OR EXISTS (SELECT 1 FROM unnest(sn.aliases) a WHERE ${KEY_SQL("a")} = $3))))`,
      [ids, fm.names, fm.key])).rows;
    const chains = (await db.query(`SELECT id, ancestors FROM phylo.tree WHERE id = ANY($1::int[])`, [ids])).rows.flatMap(t => {
      const i = (t.ancestors || []).map(a => formsOf(a)).findIndex(c => c.names.some(n => fm.names.includes(n)) || (fm.key && c.key === fm.key));
      return i >= 0 ? [{ tree: t.id, depth: i }] : [];
    });
    const lo = q.kids === "0" ? "x.lo" : "x.hi";
    const xa = xs.length ? [arg(xs.map(x => x.tree_id)), arg(xs.map(x => x.pre)), arg(xs.map(x => x.post))] : null;
    // V0.8.115: a kit is compared in its own tree when its position is there (a branch missing from the reference tree, such as
    // J-SK1382*, keeps its meaning: never « under J-L192 » nor compatible with it); the reference tree only for an X its own tree
    // does not have (J-L25, J2, J-Z435), through the anchor of its position — « compatible » only when that anchor is exact
    const hit = xs.length ? arg([...new Set(xs.map(x => x.tree_id))]) : null;
    const viaRef = (cmp) => `x.t = pos.atree AND x.t <> pos.tree_id AND NOT (pos.tree_id = ANY(${hit}::int[])) AND ${cmp}`;
    const ca = chains.length ? [arg(chains.map(c => c.tree)), arg(chains.map(c => c.depth))] : null;
    const certain = [
      xa && `EXISTS (SELECT 1 FROM unnest(${xa[0]}::int[], ${xa[1]}::int[], ${xa[2]}::int[]) x(t, lo, hi) WHERE x.t = pos.tree_id AND pos.pre BETWEEN x.lo AND ${lo} OR ${viaRef(`pos.apre BETWEEN x.lo AND ${lo}`)})`,
      ca && `EXISTS (SELECT 1 FROM unnest(${ca[0]}::int[], ${ca[1]}::int[]) c(t, d) WHERE c.t = s.tree_id AND (pos.pre IS NOT NULL AND (NOT pid.host OR pos.pre BETWEEN t.ref_pre AND t.ref_post) OR (hr.kind = 'upstream' AND hr.depth >= c.d)))`,
      `(pos.pre IS NULL AND lower(s.haplo_declared) = ANY(${arg(fm.names)}))`].filter(Boolean);
    const loose = [
      xa && `EXISTS (SELECT 1 FROM unnest(${xa[0]}::int[], ${xa[1]}::int[], ${xa[2]}::int[]) x(t, lo, hi) WHERE (x.t = pos.tree_id AND pos.pre < x.lo AND pos.post >= x.hi
               OR ${viaRef("pos.aexact AND pos.apre < x.lo AND pos.apost >= x.hi")}
               OR x.t IN (s.tree_id, t.ref_tree_id) AND pos.pre IS NULL AND hr.kind = 'upstream'))`,
      ca && `EXISTS (SELECT 1 FROM unnest(${ca[0]}::int[], ${ca[1]}::int[]) c(t, d) WHERE c.t = s.tree_id AND hr.kind = 'upstream' AND (pos.pre IS NULL AND hr.depth < c.d OR hr.how = 'host'))`].filter(Boolean);
    compat = loose.length ? `(NOT (${certain.join(" OR ")}) AND coalesce(pos.kind, '') <> 'snp' AND (${loose.join(" OR ")}))` : "false";
    where.push(q.compat === "1" ? `((${certain.join(" OR ")}) OR ${compat})` : `(${certain.join(" OR ")})`);
  }
  // V0.8.113 marker values: « DYS393:eq:13;DYS390:rg:23..24;DYS19:ne:15;DYS458:has;DYS456:no » (all conditions together)
  for (const c of markerConds(q.mk, ref)) {
    const m = arg(c.marker), V = `FROM phylo.str_value v WHERE v.sample_id = s.id AND v.marker = ${m}`;
    if (c.op === "has") where.push(`EXISTS (SELECT 1 ${V})`);
    else if (c.op === "no") where.push(`NOT EXISTS (SELECT 1 ${V})`);
    else if (c.op === "eq") where.push(`EXISTS (SELECT 1 ${V} AND v.value = ${arg(c.value)})`);
    else if (c.op === "ne") where.push(`EXISTS (SELECT 1 ${V} AND v.value <> ${arg(c.value)})`);
    else if (c.op === "rg") where.push(`EXISTS (SELECT 1 ${V} AND (CASE WHEN v.value ~ '^[0-9]+(\\.[0-9]+)?$' THEN v.value::numeric END) BETWEEN ${arg(c.min)} AND ${arg(c.max)})`);
  }  // V0.8.113 an haplotype typed (q.hap: values in FTDNA order, comma separated, empty = not compared), tolerance per marker
  // (q.tol 0/1/2: every copy within ±tol, same number of copies), optional cap on the total difference (q.gd), q.miss=1:
  // kits without some of these markers compared on the common ones (at least 12, or all typed if fewer). One pass over
  // the values of the typed markers (index on marker), grouped by kit: shared markers, markers within tolerance, total.
  const hq = hapOf(q.hap, ref);
  if (hq.length) {
    const tol = Math.min(2, Math.max(0, Number(q.tol) || 0)), N = hq.length;
    const RE = "'^[0-9]+(\\.[0-9]+)?(-[0-9]+(\\.[0-9]+)?)*$'";
    sub = `WITH hq(marker, qv) AS (SELECT * FROM unnest(${arg(hq.map(h => h.marker))}::text[], ${arg(hq.map(h => h.value))}::text[])),
      hapd AS (SELECT v.sample_id, count(*)::int AS shared, count(*) FILTER (WHERE d.mx <= ${tol})::int AS ok, sum(d.dist)::int AS dist
                 FROM phylo.str_value v JOIN hq ON hq.marker = v.marker
                 CROSS JOIN LATERAL (SELECT sum(abs(x::numeric - y::numeric)) AS dist, max(abs(x::numeric - y::numeric)) AS mx
                                       FROM unnest(string_to_array(v.value, '-'), string_to_array(hq.qv, '-')) z(x, y)
                                      WHERE v.value ~ ${RE} AND cardinality(string_to_array(v.value, '-')) = cardinality(string_to_array(hq.qv, '-'))) d
                WHERE v.sample_id IN (SELECT id FROM phylo.sample WHERE coalesce(tree_id, 0) = ANY($1::int[]))
                GROUP BY v.sample_id) `;
    hapJoin = "LEFT JOIN hapd ON hapd.sample_id = s.id";
    hapSel = `hapd.dist AS "hapDist", hapd.shared AS "hapShared", ${N} AS "hapTyped",`;
    where.push(q.miss === "1" ? `hapd.ok = hapd.shared AND hapd.shared >= ${Math.min(12, N)}` : `hapd.ok = ${N}`);
    if (q.gd !== undefined && q.gd !== "" && Number.isFinite(Number(q.gd))) where.push(`hapd.dist <= ${arg(Math.max(0, Math.floor(Number(q.gd))))}`);
  }

  if (q.origin === "unassigned") where.push("s.node_id IS NULL");
  else if (ORIGINS.includes(q.origin)) where.push(`s.node_id IS NOT NULL AND s.evidence = ${arg(q.origin)}`);
  const anyPerson = "(s.person_id IS NOT NULL OR EXISTS (SELECT 1 FROM phylo.sample_kin k WHERE k.sample_id = s.id))";
  if (q.person === "linked") where.push(anyPerson);
  else if (q.person === "unlinked") where.push(`NOT ${anyPerson}`);
  if (q.place === "none") where.push("s.place_id IS NULL AND s.place IS NULL");
  else if (q.place === "set") where.push("(s.place_id IS NOT NULL OR s.place IS NOT NULL)");
  else if (Number(q.place)) where.push(`s.place_id = ${arg(Number(q.place))}`);
  if (Number(q.lot)) where.push(`EXISTS (SELECT 1 FROM phylo.sample_batch sb WHERE sb.sample_id = s.id AND sb.batch_id = ${arg(Number(q.lot))})`);
  if (q.src) where.push(`EXISTS (SELECT 1 FROM phylo.sample_batch sb JOIN phylo.str_batch b ON b.id = sb.batch_id WHERE sb.sample_id = s.id AND lower(b.origin) = lower(${arg(String(q.src))}))`);
  if (q.project) { const pa = arg(String(q.project));                  // V0.8.132 also the kits that joined the project later
    where.push(`(EXISTS (SELECT 1 FROM phylo.sample_batch sb JOIN phylo.str_batch b ON b.id = sb.batch_id WHERE sb.sample_id = s.id AND lower(b.project) = lower(${pa}))
                 OR EXISTS (SELECT 1 FROM phylo.sample_project sp WHERE sp.sample_id = s.id AND lower(sp.project) = lower(${pa})))`); }
  if (q.tag) where.push(TAG_OF("s", arg(String(q.tag))));
  if (PRED_FILTER[q.pred]) where.push(PRED_FILTER[q.pred]);              // V0.8.134
  // V0.8.124 projects of a kit: the « project » of each of its import batches (the batch title when it has none), the same kit
  // code imported several times counting once (code without case, spaces, dots, dashes). CTE kp, joined only when needed:
  // « absent » = kits found in at least one project but not in this one; the synthesis by branch counts kits per project.
  const wantKp = Boolean(q.absent) || Boolean(branchOn && (withProjects || refProject));
  if (wantKp) {
    // V0.8.132 + the projects a kit joined after their import (phylo.sample_project)
    const kp = `kp AS (SELECT key, array_agg(DISTINCT pj) AS projs FROM (
                 SELECT ${KIT_KEY("s2")} AS key, ${PROJ_SQL} AS pj
                   FROM phylo.sample s2 JOIN phylo.sample_batch sb ON sb.sample_id = s2.id JOIN phylo.str_batch b ON b.id = sb.batch_id
                  WHERE coalesce(s2.tree_id, 0) = ANY($1::int[])
                 UNION ALL
                 SELECT ${KIT_KEY("s2")}, sp.project FROM phylo.sample s2 JOIN phylo.sample_project sp ON sp.sample_id = s2.id
                  WHERE coalesce(s2.tree_id, 0) = ANY($1::int[])) z GROUP BY 1)`;
    sub = sub ? `${sub.trimEnd()}, ${kp} ` : `WITH ${kp} `;
    hapJoin = `${hapJoin} LEFT JOIN kp ON kp.key = ${KIT_KEY("s")}`;
  }
  // V0.8.125 country of the kit (ISO code), « none » = without country
  if (q.country === "none") where.push("nullif(trim(s.country), '') IS NULL");
  else if (/^[A-Za-z]{2}$/.test(String(q.country || ""))) where.push(`upper(s.country) = ${arg(String(q.country).toUpperCase())}`);
  if (q.absent) where.push(`kp.projs IS NOT NULL AND NOT (${arg(String(q.absent).slice(0, 200))} = ANY(kp.projs))`);
  // V0.8.123 kits imported on or after a date (to evaluate a predictor on kits its version never saw)
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(q.after || ""))) where.push(`s.created_at >= ${arg(String(q.after))}::date`);
  // V0.8.117 kits of the batches of a scientific article; « artfull »: with every marker of the first line of their batch
  if (Number(q.article)) where.push(`EXISTS (SELECT 1 FROM phylo.sample_batch sb JOIN phylo.str_batch b ON b.id = sb.batch_id WHERE sb.sample_id = s.id AND b.article_id = ${arg(Number(q.article))}${
    q.artfull ? " AND b.markers IS NOT NULL AND NOT EXISTS (SELECT 1 FROM unnest(b.markers) mk WHERE NOT EXISTS (SELECT 1 FROM phylo.str_value v WHERE v.sample_id = s.id AND v.marker = mk))" : ""})`);
  const text = String(q.q || "").trim().slice(0, 60);
  if (text) {
    const t = arg(esc(text));
    where.push(`(s.kit ILIKE ${t} OR s.label ILIKE ${t} OR s.name_ar ILIKE ${t} OR s.haplo_declared ILIKE ${t} OR nd.name ILIKE ${t}
      OR lp.name_lat ILIKE ${t} OR lp.name_ar ILIKE ${t} OR s.place ILIKE ${t}
      OR p.first_name_lat ILIKE ${t} OR p.first_name_ar ILIKE ${t} OR p.family_name_lat ILIKE ${t} OR p.family_name_ar ILIKE ${t}
      OR EXISTS (SELECT 1 FROM unnest(s.tags) g WHERE g ILIKE ${t})
      OR EXISTS (SELECT 1 FROM phylo.sample_batch sb JOIN phylo.str_batch b ON b.id = sb.batch_id WHERE sb.sample_id = s.id
                   AND (b.title ILIKE ${t} OR b.origin ILIKE ${t} OR b.project ILIKE ${t} OR b.file_name ILIKE ${t} OR EXISTS (SELECT 1 FROM unnest(b.tags) g WHERE g ILIKE ${t})))
      OR s.id::text = ${arg(text.replace(/^s/i, ""))})`);
  }
  const FROM = w => `FROM phylo.sample s LEFT JOIN phylo.tree t ON t.id = s.tree_id LEFT JOIN phylo.node nd ON nd.id = s.node_id ${hapJoin}
    LEFT JOIN phylo.haplo_resolve hr ON hr.tree_id = s.tree_id AND hr.declared = s.haplo_declared LEFT JOIN phylo.node rn ON rn.id = hr.anchor_id LEFT JOIN phylo.node nda ON nda.id = nd.anchor_id
    LEFT JOIN phylo.node onn ON onn.id = hr.node_id
    LEFT JOIN LATERAL (SELECT CASE WHEN hr.how = 'host'
          THEN CASE WHEN rn.id IS NOT NULL AND (nda.id IS NULL OR rn.tree_id = nda.tree_id AND rn.pre > nda.pre AND rn.pre <= nda.post) THEN rn.id ELSE nda.id END
          ELSE CASE WHEN onn.id IS NOT NULL AND (nd.id IS NULL OR onn.pre > nd.pre AND onn.pre <= nd.post) THEN onn.id ELSE nd.id END END AS id,
          coalesce(hr.how = 'host', false) AS host) pid ON true
    LEFT JOIN LATERAL (SELECT p2.pre, p2.post, p2.name, p2.tree_id, CASE WHEN p2.id IN (nd.id, nda.id) THEN s.evidence WHEN p2.id IS NOT NULL THEN 'declared' END AS kind,
                                pa.tree_id AS atree, pa.pre AS apre, pa.post AS apost, lower(pa.name) = lower(p2.name) AS aexact, pa.id AS aid
                         FROM (SELECT 1) one LEFT JOIN phylo.node p2 ON p2.id = pid.id LEFT JOIN phylo.node pa ON pa.id = p2.anchor_id) pos ON true
    ${PRED_JOIN}
    LEFT JOIN lib.place lp ON lp.id = s.place_id LEFT JOIN tree.person p ON p.id = s.person_id WHERE ${w.join(" AND ")}`;
  // V0.8.111 synthesis by panel: on the rows of every other filter (not the panel one)
  const panels = all || !ref || branchOn || kitsOn ? null : await panelStats(db, sub, FROM(where), args, ref);
  const pc = ref && panelCond(ref, q, arg);
  if (pc) where.push(pc);
  const from = FROM(where);
  if (branchOn) return branchStats(db, sub, from, args, branchOn, { projects: wantKp, refProject, countries: withCountries });      // V0.8.122 synthesis by branch, same filters
  if (kitsOn) return kitRows(db, sub, from, args, kitsOn);        // V0.8.133 sub-groups of a project
  if (idsOnly) return (await db.query(`${sub}SELECT s.id, s.created_at AS at ${from} ORDER BY s.id`, args)).rows;   // V0.8.123
  const total = (await db.query(`${sub}SELECT count(*)::int AS n ${from}`, args)).rows[0].n;
  const size = all ? 100000 : Math.min(200, Math.max(10, Number(q.size) || 50));
  const pages = Math.max(1, Math.ceil(total / size));
  const page = all ? 1 : Math.min(pages, Math.max(1, Math.floor(Number(q.page)) || 1));
  const order = SORTS[q.sort] && (q.sort !== "dist" || hq.length) ? `${SORTS[q.sort]} ${q.dir === "desc" ? "DESC" : "ASC"} NULLS LAST, ` : hq.length ? "hapd.dist ASC NULLS LAST, " : "";
  const rows = (await db.query(`${sub}
    SELECT s.id, t.slug AS tree, t.root_name AS "treeName", s.kit, s.node_id AS "nodeId", nd.name AS branch, s.haplo_declared AS declared, s.evidence,
           ${hapSel} pid.id AS "posId", pos.name AS "posName", pt.slug AS "posTree", pt.root_name AS "posTreeName",
           CASE WHEN pid.id IS NULL THEN (CASE WHEN hr.kind IN ('upstream', 'unknown') AND nd.id IS NULL THEN hr.kind END)
                WHEN pos.tree_id = t.ref_tree_id AND t.ref_pre IS NOT NULL AND NOT (pos.pre BETWEEN t.ref_pre AND t.ref_post)
                  THEN CASE WHEN pos.pre < t.ref_pre AND pos.post >= t.ref_post THEN 'upstream' ELSE 'outside' END
                WHEN pid.id IS DISTINCT FROM nd.id AND pid.id IS DISTINCT FROM nda.id THEN 'declared' END AS "posKind",
           CASE WHEN pid.host THEN (nda.id IS NOT NULL AND rn.id IS NOT NULL AND rn.tree_id = nda.tree_id AND NOT (rn.pre BETWEEN nda.pre AND nda.post OR nda.pre BETWEEN rn.pre AND rn.post))
                ELSE (nd.id IS NOT NULL AND onn.id IS NOT NULL AND NOT (onn.pre BETWEEN nd.pre AND nd.post OR nd.pre BETWEEN onn.pre AND onn.post)) END AS conflict,
           coalesce(onn.name, rn.name) AS "declaredBranch", ${compat} AS compat,
           s.assign_source AS "assignSource", s.assign_score AS "assignScore", s.label AS "nameLat", s.name_ar AS "nameAr", s.country,
           s.place_id AS "placeId", coalesce(lp.name_lat, lp.name_ar, s.place) AS place, lp.name_ar AS "placeAr", lp.lat AS "placeLat", lp.lng AS "placeLng",
           s.person_id AS "personId", p.first_name_lat AS "personLat", p.first_name_ar AS "personAr", p.family_name_lat AS "familyLat", p.family_name_ar AS "familyAr",
           f.first_name_lat AS "fatherLat", f.first_name_ar AS "fatherAr", p.birth_year AS "birthYear",
           (SELECT fm.slug FROM tree.family_person fp JOIN tree.family fm ON fm.id = fp.family_id WHERE fp.person_id = p.id ORDER BY fm.id LIMIT 1) AS "personTree",
           s.tags, s.created_at AS "createdAt",
           CASE WHEN spx.sample_id IS NOT NULL THEN json_build_object('status', spx.status, 'name', coalesce(pnx.name, spx.name), 'nodeId', pnx.id,
             'tree', (SELECT slug FROM phylo.tree WHERE id = pnx.tree_id), 'p', spx.p, 'probable', spx.probable, 'zone', spx.zone, 'compared', spx.compared,
             'rel', prx.rel, 'at', spx.created_at, 'stale', ${PRED_STALE}) END AS predicted,
           (s.assign_source = 'predicted' AND s.evidence = 'str') AS adopted,
           coalesce((SELECT json_agg(json_build_object('id', kp.id, 'personLat', kp.first_name_lat, 'personAr', kp.first_name_ar, 'familyLat', kp.family_name_lat,
                       'familyAr', kp.family_name_ar, 'fatherLat', kf.first_name_lat, 'fatherAr', kf.first_name_ar, 'birthYear', kp.birth_year,
                       'tree', (SELECT fm.slug FROM tree.family_person fp JOIN tree.family fm ON fm.id = fp.family_id WHERE fp.person_id = kp.id ORDER BY fm.id LIMIT 1)) ORDER BY k.created_at)
                       FROM phylo.sample_kin k JOIN tree.person kp ON kp.id = k.person_id LEFT JOIN tree.person kf ON kf.id = kp.father_id WHERE k.sample_id = s.id), '[]') AS kin,
           coalesce((SELECT json_agg(json_build_object('id', b.id, 'title', coalesce(b.title, b.file_name), 'origin', b.origin, 'project', b.project, 'tags', b.tags, 'articleId', b.article_id) ORDER BY b.id)
                       FROM phylo.sample_batch sb JOIN phylo.str_batch b ON b.id = sb.batch_id WHERE sb.sample_id = s.id), '[]') AS lots,
           coalesce((SELECT json_agg(json_build_object('project', sp.project, 'joinedOn', sp.joined_on, 'by', sp.added_by, 'at', sp.added_at) ORDER BY lower(sp.project))
                       FROM phylo.sample_project sp WHERE sp.sample_id = s.id), '[]') AS joined,
           coalesce((SELECT json_object_agg(v.marker, v.value) FROM phylo.str_value v WHERE v.sample_id = s.id), '{}') AS values
      FROM phylo.sample s LEFT JOIN phylo.tree t ON t.id = s.tree_id LEFT JOIN phylo.node nd ON nd.id = s.node_id ${hapJoin}
      LEFT JOIN phylo.haplo_resolve hr ON hr.tree_id = s.tree_id AND hr.declared = s.haplo_declared LEFT JOIN phylo.node rn ON rn.id = hr.anchor_id LEFT JOIN phylo.node nda ON nda.id = nd.anchor_id
    LEFT JOIN phylo.node onn ON onn.id = hr.node_id
    LEFT JOIN LATERAL (SELECT CASE WHEN hr.how = 'host'
          THEN CASE WHEN rn.id IS NOT NULL AND (nda.id IS NULL OR rn.tree_id = nda.tree_id AND rn.pre > nda.pre AND rn.pre <= nda.post) THEN rn.id ELSE nda.id END
          ELSE CASE WHEN onn.id IS NOT NULL AND (nd.id IS NULL OR onn.pre > nd.pre AND onn.pre <= nd.post) THEN onn.id ELSE nd.id END END AS id,
          coalesce(hr.how = 'host', false) AS host) pid ON true
    LEFT JOIN LATERAL (SELECT p2.pre, p2.post, p2.name, p2.tree_id, CASE WHEN p2.id IN (nd.id, nda.id) THEN s.evidence WHEN p2.id IS NOT NULL THEN 'declared' END AS kind,
                                pa.tree_id AS atree, pa.pre AS apre, pa.post AS apost, lower(pa.name) = lower(p2.name) AS aexact, pa.id AS aid
                         FROM (SELECT 1) one LEFT JOIN phylo.node p2 ON p2.id = pid.id LEFT JOIN phylo.node pa ON pa.id = p2.anchor_id) pos ON true
      ${PRED_JOIN}
      LEFT JOIN phylo.tree pt ON pt.id = pos.tree_id
      LEFT JOIN lib.place lp ON lp.id = s.place_id LEFT JOIN tree.person p ON p.id = s.person_id LEFT JOIN tree.person f ON f.id = p.father_id
     WHERE ${where.join(" AND ")}
     ORDER BY ${order}t.slug, nd.name NULLS FIRST, s.kit NULLS LAST, s.id LIMIT ${size} OFFSET ${(page - 1) * size}`, args)).rows;
  // V0.8.113 synthesis by project of the matching kits (a kit of several batches of a project counts once; no batch: no project)
  const projects = all ? null : (await db.query(`${sub}
    SELECT project, count(DISTINCT sid)::int AS kits, count(DISTINCT lot)::int AS lots, min(at) AS first, max(at) AS last,
           array_agg(DISTINCT origin) FILTER (WHERE origin IS NOT NULL) AS origins, count(DISTINCT sid) FILTER (WHERE manual)::int AS joined
      FROM (SELECT b.project, x.id AS sid, b.id AS lot, b.created_at AS at, b.origin, false AS manual
              FROM (SELECT s.id ${from}) x LEFT JOIN phylo.sample_batch sb ON sb.sample_id = x.id LEFT JOIN phylo.str_batch b ON b.id = sb.batch_id
            UNION ALL
            SELECT sp.project, x.id, NULL, NULL, NULL, true FROM (SELECT s.id ${from}) x JOIN phylo.sample_project sp ON sp.sample_id = x.id) z
     GROUP BY project ORDER BY project NULLS LAST`, args)).rows;
  const kits = all ? null : (await db.query(`SELECT count(*)::int AS n FROM phylo.sample s WHERE coalesce(s.tree_id, 0) = ANY($1::int[]) AND EXISTS (SELECT 1 FROM phylo.str_value v WHERE v.sample_id = s.id)`, [ids])).rows[0].n;
  return { total, page, pages, size, rows, panels, projects, kits };
}

// ---------------------------------------------------------------------------------------------------------------
// V0.8.122 — synthesis by branch: the kits of the current filters counted on the branches of one Y-SNP tree (J2…). A kit
// counts at its position (placed branch, else the branch of its written haplogroup: « at least there », never below it),
// in its own tree or through the anchor of a tree that takes this one for reference (J-SK1382 → J2), and in every
// ancestor of that branch. Writings without a position are looked up by name or SNP in this tree. One grouped query, sums
// of subtrees in one pass; only the branches with at least one kit are sent.
// ---------------------------------------------------------------------------------------------------------------
async function branchStats(db, sub, from, args, tree, { projects = false, refProject = "", countries = false } = {}) {
  const t0 = Date.now();
  const a = [...args, tree.id], D = `$${a.length}`;
  const rows = (await db.query(`${sub}
    SELECT CASE WHEN pos.tree_id = ${D} THEN pid.id WHEN pos.atree = ${D} THEN pos.aid END AS node,
           CASE WHEN pid.id IS NULL THEN nullif(trim(s.haplo_declared), '') END AS declared,
           (pid.id IS NULL) AS nopos, ${projects ? "kp.projs" : "NULL::text[]"} AS projs,
           ${countries ? "upper(nullif(trim(s.country), ''))" : "NULL::text"} AS cc, count(*)::int AS n, count(*) FILTER (WHERE pos.kind = 'snp')::int AS snp
      ${from} GROUP BY 1, 2, 3, 4, 5`, a)).rows;
  // V0.8.124 kits per project (a kit of 2 projects counts in both; « » = without project) and, for a reference project, the
  // kits found in other projects but not in it, with the projects they are in
  const bump = (m, k, n) => m.set(k, (m.get(k) || 0) + n);
  const projOf = new Map(), add = (x, r) => {
    if (!projects) return;
    for (const p of r.projs?.length ? r.projs : [""]) bump(x.pHere, p, r.n);
    if (refProject && r.projs?.length && !r.projs.includes(refProject)) { x.absHere += r.n; for (const p of r.projs) bump(x.aHere, p, r.n); }
  };
  // V0.8.125 kits per country (ISO code; « » = without country), summed up the tree like the totals
  const ccOf = new Map(), addCc = (x, r) => { if (countries) bump(x.cHere, r.cc || "", r.n); };
  const nodes = (await db.query(`SELECT id, name, parent_id AS parent FROM phylo.node WHERE tree_id = $1 ORDER BY pre NULLS LAST, id`, [tree.id])).rows;
  const byId = new Map(nodes.map(x => [x.id, { ...x, here: 0, total: 0, snp: 0, snpHere: 0, pHere: new Map(), aHere: new Map(), absHere: 0, cHere: new Map() }]));
  const resolver = await resolverOf(db, tree.id, tree.ancestors || []);
  const outside = { upstream: 0, unknown: 0, none: 0, other: 0 };
  let total = 0;
  for (const r of rows) {
    total += r.n;
    if (projects) for (const p of r.projs?.length ? r.projs : [""]) bump(projOf, p, r.n);
    if (countries) bump(ccOf, r.cc || "", r.n);
    let id = r.node;
    if (id == null && r.nopos && r.declared) {
      const x = resolver.node(r.declared);
      if (x) id = x.node_id;
      else if (resolver.chain(r.declared)) { outside.upstream += r.n; continue; }
    }
    const b = id != null && byId.get(id);
    if (b) { b.here += r.n; b.snpHere += r.snp; add(b, r); addCc(b, r); continue; }
    outside[!r.nopos ? "other" : r.declared ? "unknown" : "none"] += r.n;
  }
  // sums of subtrees: children come after their parent in the pre-order, so one pass from the end
  const all = [...byId.values()];
  for (const x of all) { x.total += x.here; x.snp += x.snpHere; x.pTot = x.pHere; x.aTot = x.aHere; x.abs = x.absHere; x.cTot = x.cHere; }
  const merge = (to, from) => { for (const [k, n] of from) bump(to, k, n); };
  for (let i = all.length - 1; i >= 0; i--) {
    const x = all[i], p = byId.get(x.parent);
    if (p) { p.total += x.total; p.snp += x.snp; if (projects) { merge(p.pTot, x.pTot); merge(p.aTot, x.aTot); p.abs += x.abs; } if (countries) merge(p.cTot, x.cTot); }
  }
  const sorted = m => [...m].sort((u, v) => v[1] - u[1] || u[0].localeCompare(v[0]));
  const depth = new Map(), out = [];
  for (const x of all) {
    const d = byId.has(x.parent) ? (depth.get(x.parent) ?? 0) + 1 : 0;
    depth.set(x.id, d);
    if (x.total > 0) out.push({ id: x.id, name: x.name, parent: byId.has(x.parent) ? x.parent : null, depth: d, total: x.total, here: x.here, snp: x.snp,
                                ...(projects ? { projects: sorted(x.pTot), ...(refProject ? { absent: x.abs, absentBy: sorted(x.aTot) } : {}) } : {}),
                                ...(countries ? { countries: sorted(x.cTot) } : {}) });
  }
  const off = outside.upstream + outside.unknown + outside.none + outside.other;
  return { tree: { slug: tree.slug, name: tree.root_name }, total, placed: total - off, outside, nodes: out, ms: Date.now() - t0,
           ...(projects ? { projects: sorted(projOf).filter(([k]) => k), refProject: refProject || null } : {}),
           ...(countries ? { countries: sorted(ccOf) } : {}) };
}

// ---------------------------------------------------------------------------------------------------------------
// V0.8.133 — the kits of the filters, one row each, with their branch in one Y-SNP tree (same position rules as the
// synthesis by branch): kind placed | upstream (above the root) | unknown (writing found nowhere) | none (no haplogroup) |
// other (placed in a tree that is not this one nor refers to it)
// ---------------------------------------------------------------------------------------------------------------
async function kitRows(db, sub, from, args, tree) {
  const a = [...args, tree.id], D = `$${a.length}`;
  const rows = (await db.query(`${sub}
    SELECT s.id, s.kit, nullif(trim(s.haplo_declared), '') AS declared, upper(nullif(trim(s.country), '')) AS cc, t.slug AS tree,
           CASE WHEN pos.tree_id = ${D} THEN pid.id WHEN pos.atree = ${D} THEN pos.aid END AS node,
           (pid.id IS NULL) AS nopos, pos.kind AS ev, ${KIT_KEY("s")} AS key, pos.name AS pname
      ${from}`, a)).rows;
  // V0.9.3 a whole tree (YFull, FTDNA: up to 875 000 SNPs): the writings by targeted queries, nothing loaded in memory
  const full = Boolean(tree.full);
  const resolver = full ? null : await resolverOf(db, tree.id, tree.ancestors || []);
  const found = full ? await resolveWritings(db, tree.id, rows.filter(r => r.node == null && r.nopos && r.declared).map(r => r.declared)) : null;
  const memo = new Map();
  for (const r of rows) {
    if (r.node == null && r.nopos && r.declared) {
      if (!memo.has(r.declared)) {
        const x = full ? (found.get(String(r.declared).trim()) != null ? { node_id: found.get(String(r.declared).trim()) } : null) : resolver.node(r.declared);
        memo.set(r.declared, x ? { node: x.node_id } : { kind: !full && resolver.chain(r.declared) ? "upstream" : "unknown" });
      }
      const m = memo.get(r.declared);
      if (m.node) { r.node = m.node; r.ev = "declared"; } else r.kind = m.kind;
    }
    r.kind = r.node != null ? "placed" : r.kind || (!r.nopos ? "other" : r.declared ? "unknown" : "none");
    delete r.nopos;
  }
  return rows;
}

/** V0.8.139 the trees offered for a synthesis or the sub-groups: the trees the user may edit and their reference trees, the
 *  whole trees (YFull, FTDNA) last, the one of the « Arbre de référence » setting first among them */
async function offeredTrees(db, ids) {
  const pref = await referenceSource(db);
  const rows = (await db.query(`SELECT t.id, t.slug, t.root_name, t.ancestors, (SELECT count(*) FROM phylo.node n WHERE n.tree_id = t.id)::int AS size,
                                       (t.full_source OR t.ftdna_source) AS full, CASE WHEN t.ftdna_source THEN 'ftdna' WHEN t.full_source THEN 'yfull' END AS whole FROM phylo.tree t
                                  WHERE t.id = ANY($1::int[]) OR t.id IN (SELECT ref_tree_id FROM phylo.tree WHERE id = ANY($1::int[])) ORDER BY 5 DESC, 2`, [ids])).rows;
  const rank = x => (!x.full ? 0 : x.whole === pref ? 1 : 2);
  return rows.sort((a, b) => rank(a) - rank(b));
}

/** V0.8.133 the trees offered for a synthesis (those the user may edit and their reference trees, biggest first) and the
 *  kits of the filters q placed in the chosen one (q null: the trees only) */
export async function kitsOnTree(db, user, q, on) {
  const { ids } = await editable(db, user);
  const trees = await offeredTrees(db, ids);
  const offered = trees.map(x => ({ slug: x.slug, name: x.root_name, size: x.size, full: x.full, whole: x.whole }));
  if (!trees.length || !q) return { tree: null, trees: offered, kits: [] };
  let tree = trees.find(x => x.slug === on);
  if (!tree && q.project) {                                               // V0.8.134 by default the tree holding most kits of the project
    const n = new Map((await db.query(`
      SELECT t.id, count(*)::int AS n FROM phylo.sample s JOIN phylo.tree k ON k.id = s.tree_id JOIN phylo.tree t ON t.id IN (k.id, k.ref_tree_id)
       WHERE s.tree_id = ANY($1::int[])
         AND (EXISTS (SELECT 1 FROM phylo.sample_batch sb JOIN phylo.str_batch b ON b.id = sb.batch_id WHERE sb.sample_id = s.id AND lower(b.project) = lower($2))
              OR EXISTS (SELECT 1 FROM phylo.sample_project sp WHERE sp.sample_id = s.id AND lower(sp.project) = lower($2)))
       GROUP BY t.id`, [ids, String(q.project)])).rows.map(x => [x.id, x.n]));
    tree = [...trees].sort((a, b) => (n.get(b.id) > 0) - (n.get(a.id) > 0) || a.full - b.full || (n.get(b.id) || 0) - (n.get(a.id) || 0) || trees.indexOf(a) - trees.indexOf(b))[0];   // V0.8.139 ties: the reference whole tree first   // V0.8.135 the whole YFull tree only when no other tree has kits of the project
  }
  tree ||= trees[0];
  return { tree, trees: offered, kits: await list(db, ids, q, { ref: await reference(db), kitsOn: tree }) };
}

/** V0.8.123 — the kits (id, import date) the filters of the STR page select, for the evaluation of a predictor */
export async function selectKits(db, user, q) {
  const { ids } = await editable(db, user);
  return list(db, ids, q || {}, { ref: await reference(db), idsOnly: true });
}

// ---------------------------------------------------------------------------------------------------------------
// V0.9.3 — window « Haplotypes » of a branch, in every Y-SNP tree (J2, whole YFull, whole FTDNA…): the kits of the trees the
// user may edit placed on that tree as in the synthesis by branch (kitRows: position in the tree or through its anchor, else
// the written haplogroup); a kit whose position is in another tree only is looked up there by the name of that branch.
// Kept in memory a while per tree (1 to 3 s for 16 000 kits), computed again when kits, branches or imports changed.
// GENETIC DATA: editors only (editable) — never in a shared view nor on the public site.
// ---------------------------------------------------------------------------------------------------------------
const placedCache = new Map();
const PLACED_TTL_MS = 15 * 60_000;
async function placedStamp(db, treeId) {
  return (await db.query(`SELECT concat_ws('|', (SELECT count(*) FROM phylo.sample), (SELECT max(updated_at) FROM phylo.sample), (SELECT max(created_at) FROM phylo.sample),
      (SELECT max(id) FROM phylo.change_log), (SELECT imported_at FROM phylo.tree WHERE id = $1), (SELECT count(*) FROM phylo.node WHERE tree_id = $1)) AS s`, [treeId])).rows[0].s;
}
/** { tree, kits: [{ id, node, ev }] } — the kits placed on the tree `slug` (403 when the user may not see it) */
export async function kitsPlaced(db, user, slug) {
  const { ids } = await editable(db, user);
  const tree = (await offeredTrees(db, ids)).find(x => x.slug === slug);
  if (!tree) throw new Bad(403, "Réservé aux éditeurs de cet arbre");
  const key = `${tree.id}|${ids.join(",")}`, stamp = await placedStamp(db, tree.id), hit = placedCache.get(key);
  if (hit && hit.stamp === stamp && Date.now() - hit.at < PLACED_TTL_MS) return { tree, kits: hit.kits };
  const rows = await list(db, ids, {}, { kitsOn: tree });
  // a position in another tree only: the name of its branch looked up in this one
  const other = rows.filter(r => r.node == null && r.pname);
  if (other.length) {
    const names = [...new Set(other.map(r => r.pname))];
    let get;
    if (tree.full) { const m = await resolveWritings(db, tree.id, names); get = h => m.get(String(h).trim()) ?? null; }
    else { const rs = await resolverOf(db, tree.id, tree.ancestors || []); get = h => rs.node(h)?.node_id ?? null; }
    for (const r of other) { const x = get(r.pname); if (x != null) { r.node = x; r.ev = "branch"; } }
  }
  const kits = rows.filter(r => r.node != null).map(r => ({ id: r.id, node: r.node, ev: r.ev || null }));
  placedCache.set(key, { stamp, at: Date.now(), kits });
  if (placedCache.size > 20) placedCache.delete(placedCache.keys().next().value);
  return { tree, kits };
}

const NK_SORT = {
  kit: (a, b) => String(a.kit || "").localeCompare(String(b.kit || ""), undefined, { numeric: true }),
  branch: (a, b) => String(a.at || "").localeCompare(String(b.at || "")),
  country: (a, b) => String(a.country || "~").localeCompare(String(b.country || "~")),
  place: (a, b) => String(a.place || "~").localeCompare(String(b.place || "~")),
  tribe: (a, b) => String(a.tribe || "~").localeCompare(String(b.tribe || "~")),
  markers: (a, b) => a.markers - b.markers,
  tree: (a, b) => String(a.tree || "").localeCompare(String(b.tree || "")),
};
/** GET /api/phylo/trees/:slug/nodes/:id/kits?sub=1&count=1&q&country&sort&dir&page — V0.9.3 the kits of a branch
 *  (sub=1: with its sub-branches); count=1: the two numbers only */
const nodeKits = tx(async (db, req) => {
  const { tree, kits } = await kitsPlaced(db, req.user, String(req.params.slug));
  const n = (await db.query(`SELECT id, name, pre, post FROM phylo.node WHERE tree_id = $1 AND id = $2`, [tree.id, Number(req.params.id) || 0])).rows[0];
  if (!n) throw new Bad(404, "Branche introuvable");
  const names = n.pre == null ? new Map([[n.id, n.name]])
    : new Map((await db.query(`SELECT id, name FROM phylo.node WHERE tree_id = $1 AND pre BETWEEN $2 AND $3`, [tree.id, n.pre, n.post])).rows.map(r => [r.id, r.name]));
  const here = kits.filter(k => k.node === n.id), under = kits.filter(k => names.has(k.node));
  if (req.query.count === "1") return { here: here.length, under: under.length };
  const sub = req.query.sub === "1", sel = sub ? under : here;
  const at = new Map(sel.map(k => [k.id, k]));
  let rows = sel.length ? (await db.query(`
    SELECT s.id, s.kit, t.slug AS tree, t.root_name AS "treeName", nd.name AS "ownBranch", nullif(trim(s.haplo_declared), '') AS declared,
           CASE WHEN s.node_id IS NULL THEN 'unassigned' ELSE s.evidence END AS origin, upper(nullif(trim(s.country), '')) AS country,
           nullif(trim(s.region), '') AS region, coalesce(lp.name_lat, lp.name_ar, nullif(trim(s.place), '')) AS place,
           coalesce(lt.name_lat, lt.name_ar, nullif(trim(s.tribe), '')) AS tribe, nullif(trim(s.source), '') AS source,
           nullif(trim(s.lab), '') AS lab, nullif(trim(s.test), '') AS test,
           (SELECT count(*) FROM phylo.str_value v WHERE v.sample_id = s.id)::int AS markers
      FROM phylo.sample s LEFT JOIN phylo.tree t ON t.id = s.tree_id LEFT JOIN phylo.node nd ON nd.id = s.node_id
      LEFT JOIN lib.place lp ON lp.id = s.place_id LEFT JOIN lib.tribe lt ON lt.id = s.tribe_id
     WHERE s.id = ANY($1::int[])`, [[...at.keys()]])).rows : [];
  for (const r of rows) { const k = at.get(r.id); r.at = names.get(k.node) || n.name; r.atId = k.node; r.how = k.ev; }
  const countries = {};
  for (const r of rows) countries[r.country || ""] = (countries[r.country || ""] || 0) + 1;
  if (/^[A-Za-z]{2}$|^none$/.test(String(req.query.country || ""))) { const c = req.query.country === "none" ? null : String(req.query.country).toUpperCase(); rows = rows.filter(r => r.country === c); }
  const text = String(req.query.q || "").trim().toLowerCase().slice(0, 60);
  if (text) rows = rows.filter(r => [r.kit, r.declared, r.ownBranch, r.at, r.place, r.tribe, r.region, r.source, r.lab, r.test].some(v => v && String(v).toLowerCase().includes(text)));
  const cmp = NK_SORT[req.query.sort] || ((a, b) => NK_SORT.branch(a, b) || NK_SORT.kit(a, b));
  rows.sort(req.query.dir === "desc" ? (a, b) => cmp(b, a) || a.id - b.id : (a, b) => cmp(a, b) || a.id - b.id);
  const size = 50, total = rows.length, pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(req.query.page)) || 1));
  const cut = rows.slice((page - 1) * size, page * size);
  if (cut.length) {
    const ref = await reference(db);
    const vals = new Map((await db.query(`SELECT sample_id, json_object_agg(marker, value) AS v FROM phylo.str_value WHERE sample_id = ANY($1::int[]) GROUP BY 1`, [cut.map(r => r.id)])).rows.map(r => [r.sample_id, r.v]));
    for (const r of cut) r.panel = panelOf(ref, vals.get(r.id) || {});
  }
  return { tree: { slug: tree.slug, name: tree.root_name, whole: tree.whole }, node: { id: n.id, name: n.name }, sub, here: here.length, under: under.length,
           countries, total, page, pages, size, rows: cut };
});

export const haplos = Router();
haplos.use("/phylo", requireUser);
haplos.get("/phylo/trees/:slug/nodes/:id/kits", nodeKits);   // V0.9.3

/** GET /api/phylo/haplotypes?tree&haplo&kids&origin&min&person&place&lot&src&project&tag&q&sort&dir&page&size */
haplos.get("/phylo/haplotypes", tx(async (db, req) => {
  const { ids } = await editable(db, req.user);
  const ref = await reference(db);
  const r = await list(db, ids, req.query, { ref });
  for (const x of r.rows) { x.markers = Object.keys(x.values).length; x.panel = panelOf(ref, x.values); }
  const used = ref.markers.filter(m => m.kind !== "computed" && r.rows.some(x => x.values[m.name] != null)).map(m => m.name);
  return { ...r, used, markerNames: ref.markers.filter(m => m.kind !== "computed").map(m => m.name),
    markerList: ref.markers.filter(m => m.kind !== "computed").map(m => ({ name: m.name, panel: m.panel, copies: m.copies })), modal: modal(r.rows, ref.markers.filter(m => used.includes(m.name))), admin: isAdmin(req.user) };
}));

/** GET /api/phylo/haplotypes/by-branch?on=<tree slug>&(filters of the list) — V0.8.122 synthesis by branch. The trees offered:
 *  those the user may edit and their reference trees (J2 for J-SK1382); default: the tree of the filter, else the biggest. */
haplos.get("/phylo/haplotypes/by-branch", tx(async (db, req) => {
  const { ids } = await editable(db, req.user);
  const trees = await offeredTrees(db, ids);
  if (!trees.length) return { tree: null, trees: [], total: 0, placed: 0, outside: {}, nodes: [] };
  const want = String(req.query.on || req.query.tree || "");
  const tree = trees.find(x => x.slug === want) || trees[0];
  const ref = await reference(db);
  const r = await list(db, ids, req.query, { ref, branchOn: tree, withProjects: req.query.projects === "1", withCountries: req.query.countries === "1", refProject: String(req.query.pref || "").slice(0, 200) });
  return { ...r, trees: trees.map(x => ({ slug: x.slug, name: x.root_name, size: x.size, full: x.full, whole: x.whole })) };
}));

/** GET /api/phylo/haplotypes/meta — trees, import batches, origins, projects, tags and places used (for the filters) */
haplos.get("/phylo/haplotypes/meta", tx(async (db, req) => {
  const { ids, trees } = await editable(db, req.user);
  const batches = (await db.query(`
    SELECT b.id, t.slug AS tree, coalesce(b.title, b.file_name) AS title, b.file_name AS "fileName", b.origin, b.project, b.tags, b.note,
           b.rows, b.created, b.updated, b.created_by AS "by", b.created_at AS "at", b.updated_by AS "editedBy", b.updated_at AS "editedAt",
           (SELECT count(*)::int FROM phylo.sample_batch sb WHERE sb.batch_id = b.id) AS kits,
           b.article_id AS "articleId", b.markers, b.kit_prefix AS "kitPrefix",
           b.report IS NOT NULL AS "hasReport", coalesce((b.report->>'approx')::boolean, false) AS "reportApprox"
      FROM phylo.str_batch b LEFT JOIN phylo.tree t ON t.id = b.tree_id WHERE coalesce(b.tree_id, 0) = ANY($1::int[]) ORDER BY b.id DESC LIMIT 500`, [ids])).rows;
  const tags = (await db.query(`
    SELECT g AS tag, count(DISTINCT sid)::int AS n FROM (
      SELECT s.id AS sid, unnest(s.tags) AS g FROM phylo.sample s WHERE coalesce(s.tree_id, 0) = ANY($1::int[])
      UNION ALL SELECT sb.sample_id, unnest(b.tags) FROM phylo.str_batch b JOIN phylo.sample_batch sb ON sb.batch_id = b.id WHERE coalesce(b.tree_id, 0) = ANY($1::int[])) x
     GROUP BY g ORDER BY lower(g)`, [ids])).rows;
  const places = (await db.query(`
    SELECT lp.id, coalesce(lp.name_lat, lp.name_ar) AS name, lp.name_ar AS "nameAr", count(*)::int AS n
      FROM phylo.sample s JOIN lib.place lp ON lp.id = s.place_id
     WHERE coalesce(s.tree_id, 0) = ANY($1::int[]) AND EXISTS (SELECT 1 FROM phylo.str_value v WHERE v.sample_id = s.id)
     GROUP BY lp.id ORDER BY 2`, [ids])).rows;
  // V0.8.111 synthesis by project: distinct kits (a kit of several batches of a project counts once), batches, first and last import
  const projects = (await db.query(`
    SELECT project, count(DISTINCT sid)::int AS kits, count(DISTINCT lot)::int AS lots, min(at) AS first, max(at) AS last,
           array_agg(DISTINCT origin) FILTER (WHERE origin IS NOT NULL) AS origins, count(DISTINCT sid) FILTER (WHERE manual)::int AS joined
      FROM (SELECT b.project, sb.sample_id AS sid, b.id AS lot, b.created_at AS at, b.origin, false AS manual
              FROM phylo.str_batch b LEFT JOIN phylo.sample_batch sb ON sb.batch_id = b.id WHERE coalesce(b.tree_id, 0) = ANY($1::int[])
            UNION ALL
            SELECT sp.project, sp.sample_id, NULL, NULL, NULL, true FROM phylo.sample_project sp JOIN phylo.sample s ON s.id = sp.sample_id
             WHERE coalesce(s.tree_id, 0) = ANY($1::int[])) z
     GROUP BY project ORDER BY project NULLS LAST`, [ids])).rows;
  // V0.8.132 every project name a kit can join: projects of the batches (the batch title when it has none) and those joined by hand
  const projectNames = (await db.query(`
    SELECT DISTINCT ${PROJ_SQL} AS p FROM phylo.str_batch b WHERE coalesce(b.tree_id, 0) = ANY($1::int[])
    UNION SELECT DISTINCT sp.project FROM phylo.sample_project sp JOIN phylo.sample s ON s.id = sp.sample_id WHERE coalesce(s.tree_id, 0) = ANY($1::int[])
    ORDER BY 1`, [ids])).rows.map(r => r.p);
  // V0.8.117 the scientific articles of the batches (filter, links)
  const articles = (await db.query(`
    SELECT a.id, a.title, a.authors, a.year, a.journal, a.doi, a.url, a.summary, count(DISTINCT sb.sample_id)::int AS kits, count(DISTINCT b.id)::int AS lots
      FROM phylo.str_batch b JOIN lib.article a ON a.id = b.article_id LEFT JOIN phylo.sample_batch sb ON sb.batch_id = b.id
     WHERE coalesce(b.tree_id, 0) = ANY($1::int[]) GROUP BY a.id ORDER BY a.year DESC NULLS LAST, a.title`, [ids])).rows;
  const uniq = k => [...new Map(batches.filter(b => b[k]).map(b => [b[k].toLowerCase(), b[k]])).values()].sort((a, b) => a.localeCompare(b));
  const free = isAdmin(req.user) ? (await db.query(`SELECT count(*)::int AS n FROM phylo.sample WHERE tree_id IS NULL`)).rows[0].n : null;
  const projs = [...new Map([...uniq("project"), ...projects.filter(r => r.joined && r.project).map(r => r.project)].map(p => [p.toLowerCase(), p])).values()].sort((a, b) => a.localeCompare(b));
  return { trees, batches, articles, origins: uniq("origin"), projects: projs, projectNames, projectStats: projects, tags, places, admin: isAdmin(req.user), free };
}));

// ---------------------------------------------------------------------------------------------------------------
// V0.8.115 — kits kept without Y-SNP tree (administrator): the haplogroups written, the tree proposed for each
// (the smallest tree that has it among its branches), and « Ranger dans un arbre »
// ---------------------------------------------------------------------------------------------------------------
haplos.get("/phylo/haplotypes/free", tx(async (db, req) => {
  if (!isAdmin(req.user)) throw new Bad(403, "Les kits sans arbre sont réservés à l’administrateur");
  const groups = (await db.query(`SELECT nullif(trim(haplo_declared), '') AS haplo, count(*)::int AS n FROM phylo.sample WHERE tree_id IS NULL
                                   GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 500`)).rows;
  const sug = await suggestTrees(db, groups.map(g => g.haplo));
  return { groups: groups.map(g => ({ ...g, suggest: g.haplo ? sug.get(g.haplo) || null : null })),
           trees: (await db.query(`SELECT slug, root_name AS name FROM phylo.tree ORDER BY slug`)).rows };
}));

/** POST /api/phylo/haplotypes/free/place { tree, haplos: [writing | null], ids?: [] } — the kits go into the tree, on the
 *  branch of their haplogroup when the tree has it (else « à classer »); a kit code already in that tree is left out */
haplos.post("/phylo/haplotypes/free/place", tx(async (db, req) => {
  if (!isAdmin(req.user)) throw new Bad(403, "Les kits sans arbre sont réservés à l’administrateur");
  const t = (await db.query(`SELECT id, slug FROM phylo.tree WHERE slug = $1`, [String(req.body?.tree || "")])).rows[0];
  if (!t) throw new Bad(404, "Arbre introuvable");
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Boolean) : null;
  const haplos = Array.isArray(req.body?.haplos) ? req.body.haplos.map(h => (h == null || h === "" ? null : String(h))) : null;
  if (!ids?.length && !haplos?.length) throw new Bad(400, "Choisissez les kits à ranger");
  const kits = (await db.query(`SELECT id, kit, haplo_declared FROM phylo.sample WHERE tree_id IS NULL
                                   AND (id = ANY($1::int[]) OR nullif(trim(haplo_declared), '') = ANY($2::text[]) OR ($3 AND nullif(trim(haplo_declared), '') IS NULL))
                                 ORDER BY id FOR UPDATE`, [ids || [], (haplos || []).filter(Boolean), Boolean(haplos?.includes(null))])).rows;
  const there = new Set((await db.query(`SELECT kit FROM phylo.sample WHERE tree_id = $1 AND kit IS NOT NULL`, [t.id])).rows.map(r => kitKey(r.kit)));
  const memo = new Map();
  let moved = 0, placed = 0;
  const skipped = [];
  for (const k of kits) {
    if (k.kit && there.has(kitKey(k.kit))) { skipped.push(k.kit); continue; }
    const h = (k.haplo_declared || "").trim();
    if (!memo.has(h)) memo.set(h, h ? await branchOf(db, t.id, h) : null);
    const b = memo.get(h);
    await db.query(`UPDATE phylo.sample SET tree_id = $2, node_id = $3, assign_source = $4, assigned_at = CASE WHEN $3::int IS NULL THEN NULL ELSE now() END,
                           assigned_by = CASE WHEN $3::int IS NULL THEN NULL ELSE $5 END, updated_at = now(), updated_by = $5 WHERE id = $1`,
                   [k.id, t.id, b?.id ?? null, b ? b.from : null, req.user.email]);
    await log(db, t.id, b?.id ?? null, "sample-place", { sampleId: k.id }, req.user.email);
    if (k.kit) there.add(kitKey(k.kit));
    moved++; if (b) placed++;
  }
  // the batches whose kits all went into this tree follow them
  await db.query(`UPDATE phylo.str_batch b SET tree_id = $1 WHERE b.tree_id IS NULL AND EXISTS (SELECT 1 FROM phylo.sample_batch sb WHERE sb.batch_id = b.id)
                    AND NOT EXISTS (SELECT 1 FROM phylo.sample_batch sb JOIN phylo.sample s ON s.id = sb.sample_id WHERE sb.batch_id = b.id AND s.tree_id IS DISTINCT FROM $1)`, [t.id]);
  return { ok: true, moved, placed, unassigned: moved - placed, skipped };
}));

/** GET /api/phylo/haplotypes/branches?tree=slug&q= — branches of a tree by name (start) or by one of their SNPs */
haplos.get("/phylo/haplotypes/branches", tx(async (db, req) => {
  const t = (await db.query(`SELECT id FROM phylo.tree WHERE slug = $1`, [String(req.query.tree || "")])).rows[0];
  if (!t) throw new Bad(404, "Arbre introuvable");
  await mayEdit(db, req.user, t.id);
  const q = String(req.query.q || "").trim().slice(0, 60);
  if (!q) return { branches: [] };
  const r = await db.query(`
    SELECT n.id, n.name, NULL AS snp, 0 AS rank FROM phylo.node n WHERE n.tree_id = $1 AND lower(n.name) = lower($2)
    UNION ALL SELECT n.id, n.name, sn.name, 1 FROM phylo.snp sn JOIN phylo.node n ON n.id = sn.node_id
     WHERE sn.tree_id = $1 AND (${KEY_SQL("sn.name")} = $3 OR EXISTS (SELECT 1 FROM unnest(sn.aliases) a WHERE ${KEY_SQL("a")} = $3))
    UNION ALL SELECT n.id, n.name, NULL, 2 FROM phylo.node n WHERE n.tree_id = $1 AND n.name ILIKE $4 AND lower(n.name) <> lower($2)
    ORDER BY 4, 2 LIMIT 12`, [t.id, q, snpKey(q), `${q.replace(/[\\%_]/g, m => "\\" + m)}%`]);
  const seen = new Set();
  return { branches: r.rows.filter(b => !seen.has(b.id) && seen.add(b.id)).map(b => ({ id: b.id, name: b.name, snp: b.snp })) };
}));

/** PATCH /api/phylo/str-batches/:id { title, origin, project, tags, note } — editors of its tree */
haplos.patch("/phylo/str-batches/:id", tx(async (db, req) => {
  const b = (await db.query(`SELECT * FROM phylo.str_batch WHERE id = $1 FOR UPDATE`, [Number(req.params.id) || 0])).rows[0];
  if (!b) throw new Bad(404, "Lot introuvable");
  await mayEdit(db, req.user, b.tree_id);
  const x = req.body || {};
  const v = {
    title: x.title !== undefined ? String(x.title ?? "").replace(/\s+/g, " ").trim().slice(0, 160) || null : b.title,
    origin: x.origin !== undefined ? String(x.origin ?? "").replace(/\s+/g, " ").trim().slice(0, 60) || null : b.origin,
    project: x.project !== undefined ? String(x.project ?? "").replace(/\s+/g, " ").trim().slice(0, 120) || null : b.project,
    tags: x.tags !== undefined ? cleanTags(x.tags) : b.tags,
    note: x.note !== undefined ? String(x.note ?? "").trim().slice(0, 1000) || null : b.note,
    articleId: x.articleId !== undefined ? Math.max(0, Math.floor(Number(x.articleId) || 0)) || null : b.article_id,
  };
  if (v.articleId !== b.article_id) {                          // V0.8.117 the article of a batch: administrator only
    if (!isAdmin(req.user)) throw new Bad(403, "Seul l’administrateur relie un article scientifique");
    await checkArticle(db, req.user, v.articleId);
  }
  await db.query(`UPDATE phylo.str_batch SET title = $2, origin = $3, project = $4, tags = $5, note = $6, article_id = $8, updated_by = $7, updated_at = now() WHERE id = $1`,
    [b.id, v.title, v.origin, v.project, v.tags, v.note, req.user.email, v.articleId]);
  const was = { title: b.title, origin: b.origin, project: b.project, tags: b.tags, note: b.note, articleId: b.article_id };
  await log(db, b.tree_id, null, "str-batch-edit", { batchId: b.id, before: Object.fromEntries(Object.entries(was).filter(([k, x]) => JSON.stringify(x) !== JSON.stringify(v[k]))) }, req.user.email);
  return { ok: true, ...v };
}));

// ---------------------------------------------------------------------------------------------------------------
// V0.8.117 — information of the kits of an import batch (never their STR values nor their haplogroups): laboratory,
// country, region, city, tribe (fill the empty ones by default, or replace), visibility, and the prefix of the sample
// codes (the codes that carry the old prefix are renamed). Preview first; each change is logged with the values before
// and can be undone (latest first).
// ---------------------------------------------------------------------------------------------------------------
const KIT_COLS = ["kit", "lab", "country", "region", "place", "place_id", "tribe", "tribe_id", "visibility"];
async function batchFor(db, user, id, lock = true) {
  const b = (await db.query(`SELECT * FROM phylo.str_batch WHERE id = $1 ${lock ? "FOR UPDATE" : ""}`, [Number(id) || 0])).rows[0];
  if (!b) throw new Bad(404, "Lot introuvable");
  if (b.tree_id == null) { if (!isAdmin(user)) throw new Bad(403, "Les kits sans arbre sont réservés à l’administrateur"); }
  else await mayEdit(db, user, b.tree_id);
  return b;
}
const emptyOf = { lab: k => !k.lab, country: k => !k.country, region: k => !k.region, place: k => !k.place_id && !k.place, tribe: k => !k.tribe_id && !k.tribe };
const swapPrefix = (kit, from, to) => {
  if (!kit) return null;
  if (from && kit.startsWith(from)) return to + kit.slice(from.length);
  if (!from && to && !kitKey(kit).startsWith(kitKey(to))) return to + kit;
  return null;
};

/** POST /api/phylo/str-batches/:id/kits { fields: { lab|country|region|place|tribe: { value, mode: "empty"|"replace" }, visibility },
 *  prefix, apply } — without apply: what would change; with apply: done, logged (batch-kits-edit) */
haplos.post("/phylo/str-batches/:id/kits", tx(async (db, req) => {
  const b = await batchFor(db, req.user, req.params.id);
  const body = req.body || {}, F = body.fields && typeof body.fields === "object" ? body.fields : {};
  const kits = (await db.query(`SELECT s.id, s.tree_id, ${KIT_COLS.map(c => `s.${c}`).join(", ")}, s.consent_at FROM phylo.sample s JOIN phylo.sample_batch sb ON sb.sample_id = s.id
                                 WHERE sb.batch_id = $1 ORDER BY s.id FOR UPDATE OF s`, [b.id])).rows;
  // the new values, as at import: country code, city and tribe of the Library when the name is found (else kept as text)
  const want = {};
  for (const f of ["lab", "country", "region", "place", "tribe"]) {
    const x = F[f];
    if (!x || typeof x !== "object" || x.value === undefined) continue;
    const mode = x.mode === "replace" ? "replace" : "empty";
    const v = String(x.value ?? "").replace(/\s+/g, " ").trim().slice(0, f === "lab" ? 40 : 120);
    if (!v && mode === "empty") continue;
    const set = {};
    if (f === "country") { if (v && !countryCode(v)) throw new Bad(400, "Pays non reconnu"); set.country = v ? countryCode(v) : null; }
    else if (f === "place" || f === "tribe") {
      const cc = want.country?.set.country || null;
      const m = v ? await matchLib(db, f, v, f === "place" ? cc : null) : null;
      set[`${f}_id`] = m ? m.id : null; set[f] = m ? null : v || null;
      want[f] = { mode, set, label: m ? m.name : v, lib: Boolean(m) };
      continue;
    } else set[f] = v || null;
    want[f] = { mode, set, label: v };
  }
  const vis = ["private", "members"].includes(F.visibility) ? F.visibility : null;
  const prefix = body.prefix !== undefined ? kitPrefixOf(body.prefix) : b.kit_prefix;
  const renaming = body.prefix !== undefined && prefix !== b.kit_prefix && prefix;
  // per kit: the columns that change
  const plan = [], noConsent = [], conflicts = [];
  const counts = Object.fromEntries([...Object.keys(want), ...(vis ? ["visibility"] : [])].map(k => [k, 0]));
  const taken = new Set();
  if (renaming) {
    const news = kits.map(k => swapPrefix(k.kit, b.kit_prefix, prefix)).filter(Boolean).map(kitKey);
    const ids = kits.map(k => k.id);
    for (const r of (await db.query(`SELECT kit FROM phylo.sample WHERE tree_id IS NOT DISTINCT FROM $1 AND NOT (id = ANY($2::int[])) AND ${"lower(regexp_replace(kit, '[\\s._\\-/]', '', 'g'))"} = ANY($3::text[])`,
                                    [b.tree_id, ids, news])).rows) taken.add(kitKey(r.kit));
  }
  for (const k of kits) {
    const set = {};
    for (const [f, w] of Object.entries(want)) {
      if (w.mode === "empty" && !emptyOf[f](k)) continue;
      const diff = Object.entries(w.set).some(([c, v]) => String(k[c] ?? "") !== String(v ?? ""));
      if (diff) { Object.assign(set, w.set); counts[f]++; }
    }
    if (vis && k.visibility !== vis) {
      if (vis === "members" && !k.consent_at) noConsent.push(k.kit || `#${k.id}`);
      else { set.visibility = vis; counts.visibility++; }
    }
    if (renaming) {
      const nk = swapPrefix(k.kit, b.kit_prefix, prefix);
      if (nk && nk !== k.kit) { if (taken.has(kitKey(nk))) conflicts.push({ from: k.kit, to: nk }); else set.kit = nk; }
    }
    if (Object.keys(set).length) plan.push({ k, set });
  }
  const summary = { batch: b.id, kits: kits.length, changed: plan.length, counts, renamed: plan.filter(p => p.set.kit).length, conflicts: conflicts.slice(0, 50),
                    noConsent: noConsent.length, noConsentKits: noConsent.slice(0, 20), prefix: { from: b.kit_prefix, to: prefix },
                    lib: Object.fromEntries(Object.entries(want).filter(([f]) => f === "place" || f === "tribe").map(([f, w]) => [f, w.lib])), samples: plan.slice(0, 8).map(p => ({ kit: p.k.kit, set: p.set })) };
  if (!body.apply) return summary;
  if (!plan.length && !renaming) throw new Bad(400, "Rien à modifier");
  const before = [];
  for (const { k, set } of plan) {
    const cols = Object.keys(set);
    before.push({ id: k.id, ...Object.fromEntries(cols.map(c => [c, k[c] ?? null])) });
    await db.query(`UPDATE phylo.sample SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(", ")}, updated_at = now(), updated_by = $${cols.length + 2} WHERE id = $1`,
                   [k.id, ...cols.map(c => set[c]), req.user.email]);
  }
  if (renaming) await db.query(`UPDATE phylo.str_batch SET kit_prefix = $2, updated_by = $3, updated_at = now() WHERE id = $1`, [b.id, prefix, req.user.email]);
  const e = (await db.query(`INSERT INTO phylo.change_log (tree_id, node_id, action, changes, user_email) VALUES ($1, NULL, 'batch-kits-edit', $2, $3) RETURNING id`,
    [b.tree_id, { batchId: b.id, counts, renamed: summary.renamed, prefix: renaming ? { from: b.kit_prefix, to: prefix } : undefined,
                  fields: Object.fromEntries(Object.entries(want).map(([f, w]) => [f, { value: w.label, mode: w.mode }])), visibility: vis || undefined, before }, req.user.email])).rows[0];
  return { ...summary, ok: true, logId: e.id };
}));

/** GET /api/phylo/str-batches/:id/edits — the changes made to the kits of a batch (latest first) */
haplos.get("/phylo/str-batches/:id/edits", tx(async (db, req) => {
  const b = await batchFor(db, req.user, req.params.id, false);
  const r = await db.query(`SELECT id, at, user_email AS "by", undone_at AS "undoneAt", undone_by AS "undoneBy", changes - 'before' AS changes, jsonb_array_length(coalesce(changes->'before', '[]')) AS kits
                              FROM phylo.change_log WHERE action = 'batch-kits-edit' AND (changes->>'batchId')::int = $1 ORDER BY id DESC LIMIT 50`, [b.id]);
  return { edits: r.rows };
}));

/** V0.8.131 GET /api/phylo/str-batches/:id/report — the report of the import, saved with the batch (null for a batch
 *  imported before V0.8.131: « Reconstituer le rapport ») */
haplos.get("/phylo/str-batches/:id/report", tx(async (db, req) => {
  const b = await batchFor(db, req.user, req.params.id, false);
  return { batch: { id: b.id, title: b.title || null, fileName: b.file_name || null, at: b.created_at }, report: b.report || null };
}));

/** V0.8.131 POST /api/phylo/str-batches/:id/report — rebuilds the report of an old batch: its kits, with their values of
 *  today, compared with the kits created before it (approximate) */
haplos.post("/phylo/str-batches/:id/report", tx(async (db, req) => {
  const b = await batchFor(db, req.user, req.params.id);
  if (b.report && !b.report.approx) throw new Bad(409, "Ce lot a déjà son rapport d’import");
  const report = await rebuildReport(db, b);
  return { batch: { id: b.id, title: b.title || null, fileName: b.file_name || null, at: b.created_at }, report };
}));

/** POST /api/phylo/str-batches/edits/:logId/undo — puts back the values before (latest change of the batch first) */
haplos.post("/phylo/str-batches/edits/:logId/undo", tx(async (db, req) => {
  const e = (await db.query(`SELECT * FROM phylo.change_log WHERE id = $1 AND action = 'batch-kits-edit' FOR UPDATE`, [Number(req.params.logId) || 0])).rows[0];
  if (!e) throw new Bad(404, "Modification introuvable");
  if (e.undone_at) throw new Bad(409, "Cette modification est déjà annulée");
  const b = await batchFor(db, req.user, e.changes.batchId);
  const later = (await db.query(`SELECT 1 FROM phylo.change_log WHERE action = 'batch-kits-edit' AND (changes->>'batchId')::int = $1 AND id > $2 AND undone_at IS NULL`, [b.id, e.id])).rowCount;
  if (later) throw new Bad(409, "Annulez d’abord la modification plus récente de ce lot");
  const before = e.changes.before || [];
  const back = before.filter(x => x.kit).map(x => kitKey(x.kit));
  if (back.length) {
    const clash = (await db.query(`SELECT kit FROM phylo.sample WHERE tree_id IS NOT DISTINCT FROM $1 AND NOT (id = ANY($2::int[])) AND lower(regexp_replace(kit, '[\\s._\\-/]', '', 'g')) = ANY($3::text[]) LIMIT 5`,
                                   [b.tree_id, before.map(x => x.id), back])).rows;
    if (clash.length) throw new Bad(409, "Un ancien code de kit est repris par un autre kit : annulation impossible", { kits: clash.map(r => r.kit) });
  }
  let n = 0;
  for (const x of before) {
    const cols = Object.keys(x).filter(c => KIT_COLS.includes(c));
    if (!cols.length) continue;
    const r = await db.query(`UPDATE phylo.sample SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(", ")}, updated_at = now(), updated_by = $${cols.length + 2} WHERE id = $1`,
                             [x.id, ...cols.map(c => x[c]), req.user.email]);
    n += r.rowCount;
  }
  if (e.changes.prefix) await db.query(`UPDATE phylo.str_batch SET kit_prefix = $2, updated_by = $3, updated_at = now() WHERE id = $1`, [b.id, e.changes.prefix.from ?? null, req.user.email]);
  await db.query(`UPDATE phylo.change_log SET undone_at = now(), undone_by = $2 WHERE id = $1`, [e.id, req.user.email]);
  await log(db, b.tree_id, null, "batch-kits-undo", { batchId: b.id, undoOf: Number(e.id), kits: n }, req.user.email);
  return { ok: true, kits: n };
}));

/** V0.8.112 POST /api/phylo/members/:id/kin { personId } — a person of the same paternal line (administrator, as for the tested person) */
haplos.post("/phylo/members/:id/kin", tx(async (db, req) => {
  if (!isAdmin(req.user)) throw new Bad(403, "Seul l’administrateur relie une personne de l’arbre généalogique");
  const s = (await db.query(`SELECT id, tree_id, node_id, person_id FROM phylo.sample WHERE id = $1 FOR UPDATE`, [Number(req.params.id) || 0])).rows[0];
  if (!s) throw new Bad(404, "Membre introuvable");
  const pid = Number(req.body?.personId) || 0;
  const per = (await db.query(`SELECT id, gender FROM tree.person WHERE id = $1`, [pid])).rows[0];
  if (!per) throw new Bad(400, "Personne introuvable");
  if (per.gender === "F") throw new Bad(400, "Lignée paternelle : choisissez un homme");
  if (s.person_id === pid) throw new Bad(409, "Cette personne est déjà la personne testée de ce kit");
  const r = await db.query(`INSERT INTO phylo.sample_kin (sample_id, person_id, created_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [s.id, pid, req.user.email]);
  if (r.rowCount) await log(db, s.tree_id, s.node_id, "sample-kin-add", { sampleId: s.id, personId: pid }, req.user.email);
  return { ok: true };
}));
haplos.delete("/phylo/members/:id/kin/:personId", tx(async (db, req) => {
  if (!isAdmin(req.user)) throw new Bad(403, "Seul l’administrateur relie une personne de l’arbre généalogique");
  const s = (await db.query(`SELECT id, tree_id, node_id FROM phylo.sample WHERE id = $1`, [Number(req.params.id) || 0])).rows[0];
  if (!s) throw new Bad(404, "Membre introuvable");
  const r = await db.query(`DELETE FROM phylo.sample_kin WHERE sample_id = $1 AND person_id = $2`, [s.id, Number(req.params.personId) || 0]);
  if (r.rowCount) await log(db, s.tree_id, s.node_id, "sample-kin-remove", { sampleId: s.id, personId: Number(req.params.personId) }, req.user.email);
  return { ok: true };
}));

/** V0.8.112 GET /api/phylo/persons/:id/haplotypes — the kits of a person of a family tree: tested, or same paternal line.
 *  Only the kits of the Y-SNP trees the user may edit (none for the others: genetic data) */
haplos.get("/phylo/persons/:id/haplotypes", tx(async (db, req) => {
  let ids;
  try { ({ ids } = await editable(db, req.user)); } catch { return { kits: [] }; }
  const pid = Number(req.params.id) || 0;
  const kits = (await db.query(`
    SELECT s.id, s.kit, t.slug AS tree, nd.name AS branch, s.node_id AS "nodeId", s.haplo_declared AS declared,
           CASE WHEN s.person_id = $2 THEN 'tested' ELSE 'line' END AS role,
           (SELECT count(*)::int FROM phylo.str_value v WHERE v.sample_id = s.id) AS markers
      FROM phylo.sample s LEFT JOIN phylo.tree t ON t.id = s.tree_id LEFT JOIN phylo.node nd ON nd.id = s.node_id
     WHERE coalesce(s.tree_id, 0) = ANY($1::int[]) AND (s.person_id = $2 OR EXISTS (SELECT 1 FROM phylo.sample_kin k WHERE k.sample_id = s.id AND k.person_id = $2))
     ORDER BY role DESC, s.id`, [ids, pid])).rows;
  return { kits };
}));

/** PATCH /api/phylo/members/:id/tags { tags } — the kit's own tags (editors of its tree) */
// ---------------------------------------------------------------------------------------------------------------
// V0.8.132 — a kit that joined a project after that project was imported: added by hand (phylo.sample_project), counted
// with the projects of its batches everywhere (filter « Projet », synthesis by project, column Projets and « Absents de … »
// of the synthesis by branch). Editors of the kit's tree; logged (kit-project-join / kit-project-leave) and undone by op.
// ---------------------------------------------------------------------------------------------------------------
const cleanProject = v => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
async function projectKits(db, user, body, project) {
  const ids = [...new Set((Array.isArray(body?.ids) ? body.ids : []).map(Number).filter(n => Number.isInteger(n) && n > 0))];
  if (!ids.length) throw new Bad(400, "Aucun kit choisi");
  if (ids.length > 5000) throw new Bad(400, "Trop de kits à la fois (5 000 au plus)");
  const kits = (await db.query(`
    SELECT s.id, s.tree_id,
           EXISTS (SELECT 1 FROM phylo.sample_batch sb JOIN phylo.str_batch b ON b.id = sb.batch_id WHERE sb.sample_id = s.id AND lower(${PROJ_SQL}) = lower($2)) AS inbatch,
           EXISTS (SELECT 1 FROM phylo.sample_project sp WHERE sp.sample_id = s.id AND lower(sp.project) = lower($2)) AS manual
      FROM phylo.sample s WHERE s.id = ANY($1::int[])`, [ids, project])).rows;
  if (kits.length !== ids.length) throw new Bad(404, "Kit introuvable");
  for (const tid of new Set(kits.map(k => k.tree_id))) {
    if (tid == null) { if (!isAdmin(user)) throw new Bad(403, "Les kits sans arbre sont réservés à l’administrateur"); }
    else await mayEdit(db, user, tid);
  }
  return kits;
}
const logOp = async (db, kits, action, changes, email) => {
  for (const tid of new Set(kits.map(k => k.tree_id)))
    await db.query(`INSERT INTO phylo.change_log (tree_id, node_id, action, changes, user_email) VALUES ($1, NULL, $2, $3, $4)`,
                   [tid, action, JSON.stringify({ ...changes, ids: kits.filter(k => k.tree_id === tid).map(k => k.id) }), email]);
};

/** POST /api/phylo/str-projects/join { ids, project, joinedOn? } — these kits joined the project (after its import) */
haplos.post("/phylo/str-projects/join", tx(async (db, req) => {
  const project = cleanProject(req.body?.project);
  if (!project) throw new Bad(400, "Indiquez le projet");
  const joinedOn = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body?.joinedOn || "")) ? req.body.joinedOn : null;
  const kits = await projectKits(db, req.user, req.body, project);
  const add = kits.filter(k => !k.inbatch && !k.manual);
  const op = randomUUID();
  if (add.length) {
    await db.query(`INSERT INTO phylo.sample_project (sample_id, project, joined_on, added_by) SELECT unnest($1::int[]), $2, $3, $4 ON CONFLICT DO NOTHING`,
                   [add.map(k => k.id), project, joinedOn, req.user.email]);
    await logOp(db, add, "kit-project-join", { op, project, joinedOn }, req.user.email);
  }
  return { ok: true, op: add.length ? op : null, added: add.length, already: kits.length - add.length, project };
}));

/** POST /api/phylo/str-projects/leave { ids, project } — removes a project added by hand (the projects of the batches stay) */
haplos.post("/phylo/str-projects/leave", tx(async (db, req) => {
  const project = cleanProject(req.body?.project);
  if (!project) throw new Bad(400, "Indiquez le projet");
  const kits = await projectKits(db, req.user, req.body, project);
  const gone = (await db.query(`DELETE FROM phylo.sample_project WHERE sample_id = ANY($1::int[]) AND lower(project) = lower($2)
                                RETURNING sample_id, project, joined_on::text AS joined_on, added_by, added_at`, [kits.map(k => k.id), project])).rows;
  const op = randomUUID();
  if (gone.length) await logOp(db, kits.filter(k => gone.some(g => g.sample_id === k.id)), "kit-project-leave", { op, project, rows: gone }, req.user.email);
  return { ok: true, op: gone.length ? op : null, removed: gone.length, project };
}));

/** POST /api/phylo/str-projects/undo/:op — undoes a « joined » or « removed » operation (all its kits) */
haplos.post("/phylo/str-projects/undo/:op", tx(async (db, req) => {
  const logs = (await db.query(`SELECT * FROM phylo.change_log WHERE action IN ('kit-project-join', 'kit-project-leave') AND changes->>'op' = $1 ORDER BY id FOR UPDATE`,
                               [String(req.params.op).slice(0, 60)])).rows;
  if (!logs.length) throw new Bad(404, "Modification introuvable");
  if (logs.some(l => l.undone_at)) throw new Bad(409, "Cette modification est déjà annulée");
  for (const l of logs) { if (l.tree_id == null) { if (!isAdmin(req.user)) throw new Bad(403, "Les kits sans arbre sont réservés à l’administrateur"); } else await mayEdit(db, req.user, l.tree_id); }
  const c = logs[0].changes;
  let n = 0;
  if (logs[0].action === "kit-project-join") {
    const ids = logs.flatMap(l => l.changes.ids || []);
    n = (await db.query(`DELETE FROM phylo.sample_project WHERE sample_id = ANY($1::int[]) AND lower(project) = lower($2)`, [ids, c.project])).rowCount;
  } else {
    const rows = c.rows || [];
    n = (await db.query(`INSERT INTO phylo.sample_project (sample_id, project, joined_on, added_by, added_at)
                         SELECT x.sample_id, x.project, x.joined_on::date, x.added_by, x.added_at FROM jsonb_to_recordset($1::jsonb) AS x(sample_id int, project text, joined_on text, added_by text, added_at timestamptz)
                          WHERE EXISTS (SELECT 1 FROM phylo.sample s WHERE s.id = x.sample_id) ON CONFLICT DO NOTHING`, [JSON.stringify(rows)])).rowCount;
  }
  await db.query(`UPDATE phylo.change_log SET undone_at = now(), undone_by = $2 WHERE id = ANY($1::bigint[])`, [logs.map(l => l.id), req.user.email]);
  return { ok: true, kits: n, action: logs[0].action, project: c.project };
}));

haplos.patch("/phylo/members/:id/tags", tx(async (db, req) => {
  const s = (await db.query(`SELECT id, tree_id, node_id, tags FROM phylo.sample WHERE id = $1 FOR UPDATE`, [Number(req.params.id) || 0])).rows[0];
  if (!s) throw new Bad(404, "Membre introuvable");
  await mayEdit(db, req.user, s.tree_id);
  const tags = cleanTags(req.body?.tags);
  await db.query(`UPDATE phylo.sample SET tags = $2, updated_at = now(), updated_by = $3 WHERE id = $1`, [s.id, tags, req.user.email]);
  await log(db, s.tree_id, s.node_id, "sample-tags", { sampleId: s.id }, req.user.email);
  return { ok: true, tags };
}));

/** GET /api/phylo/haplotypes.csv — the table with names, places, persons, lots and values (administrator; logged) */
haplos.get("/phylo/haplotypes.csv", tx(async (db, req, res) => {
  if (!isAdmin(req.user)) throw new Bad(403, "Export réservé à l’administrateur");
  const { ids } = await editable(db, req.user);
  const ref = await reference(db);
  const { rows } = await list(db, ids, req.query, { all: true, ref });
  const used = ref.markers.filter(m => m.kind !== "computed" && rows.some(x => x.values[m.name] != null));
  const person = x => [x.personLat || x.personAr, (x.fatherLat || x.fatherAr) && `ben ${x.fatherLat || x.fatherAr}`, x.familyLat || x.familyAr].filter(Boolean).join(" ");
  const lines = [["Tree", "Kit", "Name", "Name (ar)", "Haplogroup", "Position", "Predicted haplogroup", "Prediction probability", "Prediction vs position", "Origin", "Place", "Country", "Person", "Same paternal line", "Import batches", "Batch origin", "Project", "Tags", "Markers", "Panel", ...used.map(m => m.name)].map(csvCell).join(",")];
  for (const x of rows) lines.push([x.tree, x.kit, x.nameLat, x.nameAr, x.branch || x.declared || "", x.posName ? (x.posKind === "declared" ? `>= ${x.posName}` : x.posName) : x.posKind || "",
    x.predicted?.name || x.predicted?.status || "", x.predicted?.p != null ? Math.round(x.predicted.p * 1000) / 10 : "", x.predicted ? `${x.predicted.rel || ""}${x.predicted.stale ? " (stale)" : ""}` : "",
    x.nodeId ? x.evidence : "unassigned", x.place, x.country, person(x), (x.kin || []).map(person).join(" | "),
    x.lots.map(l => l.title).filter(Boolean).join(" | "), [...new Set(x.lots.map(l => l.origin).filter(Boolean))].join(" | "),
    [...new Set([...x.lots.map(l => l.project), ...(x.joined || []).map(j => j.project)].filter(Boolean))].join(" | "), [...new Set([...x.tags, ...x.lots.flatMap(l => l.tags)])].join(" | "),
    Object.keys(x.values).length, panelOf(ref, x.values) || "", ...used.map(m => x.values[m.name])].map(csvCell).join(","));
  const byTree = new Map();
  for (const x of rows) byTree.set(x.tree, (byTree.get(x.tree) || 0) + 1);
  for (const [slug, n] of byTree) {
    const id = slug ? (await db.query(`SELECT id FROM phylo.tree WHERE slug = $1`, [slug])).rows[0].id : null;
    await log(db, id, null, "str-export-full", { rows: n }, req.user.email);
  }
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="haplotypes-str.csv"`);
  res.send("\ufeff" + lines.join("\r\n") + "\r\n");
  return undefined;
}));
