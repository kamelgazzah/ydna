import express from "express";
import { pool } from "./db.js";
import { requireAdmin } from "./roles.js";
import { clip, glueAbd, FOLD_SQL, VKEY_SQL, PREFIX_MATCH, PREFIX_NEW } from "./population.js";

// V0.8.90 — Administration → Population → « Données de synthèse »: totals by imada and family name (CSV exported from a local
// population base, « Exporter la synthèse »), without any person. Imported in lots; the names put right afterwards by kept
// rules (a name replaced by another, in a scope: everywhere, a wilaya, a delegation or an imada), and the wider family of a
// name chosen in a scope (the most precise rule wins). The rules are applied again to each new lot. The statistics of the
// wider families read either the persons (existing) or a lot of synthesis (same charts, same publication rule).
const router = express.Router();
router.use("/admin/pop/synth", requireAdmin);
export const SYNTH_PACKET = 5000;
const LEVELS = ["global", "wilaya", "delegation", "imada"];
const RANK = { global: 0, wilaya: 1, delegation: 2, imada: 3 };
const fail = (res, status, error) => res.status(status).json({ error });
const name = (v, n = 200) => glueAbd(clip(v, n) || "").trim();
const place = v => clip(v, 100) || "";
const journal = (db, action, changes, email) => db.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES (NULL, $1, $2, $3)`, [action, changes, email || null]);

export async function migrateSynth() {
  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS pop;
    CREATE TABLE IF NOT EXISTS pop.synth_lot (
      id         SERIAL PRIMARY KEY,
      name       TEXT NOT NULL,
      file_name  TEXT,
      status     TEXT NOT NULL DEFAULT 'loading',
      replaces   INT,
      lines      INT NOT NULL DEFAULT 0,
      persons    BIGINT NOT NULL DEFAULT 0,
      refused    INT NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS pop.synth (
      id         BIGSERIAL PRIMARY KEY,
      lot_id     INT NOT NULL REFERENCES pop.synth_lot(id) ON DELETE CASCADE,
      wilaya     TEXT NOT NULL DEFAULT '',
      delegation TEXT NOT NULL DEFAULT '',
      imada      TEXT NOT NULL DEFAULT '',
      family_src TEXT NOT NULL DEFAULT '',
      clan_src   TEXT NOT NULL DEFAULT '',
      family     TEXT NOT NULL DEFAULT '',
      clan       TEXT NOT NULL DEFAULT '',
      others     BOOLEAN NOT NULL DEFAULT false,
      n          INT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS pop_synth_lot_place ON pop.synth (lot_id, wilaya, delegation, imada);
    CREATE INDEX IF NOT EXISTS pop_synth_family ON pop.synth (family);
    CREATE INDEX IF NOT EXISTS pop_synth_clan ON pop.synth (lot_id, clan);
    -- a name replaced by another (spelling, one name written two ways), in a scope; applied in order, to every lot
    CREATE TABLE IF NOT EXISTS pop.synth_fix (
      id         SERIAL PRIMARY KEY,
      from_name  TEXT NOT NULL,
      to_name    TEXT NOT NULL,
      level      TEXT NOT NULL DEFAULT 'global',
      wilaya     TEXT NOT NULL DEFAULT '',
      delegation TEXT NOT NULL DEFAULT '',
      imada      TEXT NOT NULL DEFAULT '',
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    -- the wider family of a name, in a scope: the most precise rule wins (imada, then delegation, wilaya, everywhere)
    CREATE TABLE IF NOT EXISTS pop.synth_clan (
      id         SERIAL PRIMARY KEY,
      family     TEXT NOT NULL,
      clan       TEXT NOT NULL,
      level      TEXT NOT NULL DEFAULT 'global',
      rank       INT NOT NULL DEFAULT 0,
      wilaya     TEXT NOT NULL DEFAULT '',
      delegation TEXT NOT NULL DEFAULT '',
      imada      TEXT NOT NULL DEFAULT '',
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (family, level, wilaya, delegation, imada)
    );
  `);
}

/** the scope of a rule, checked: { level, wilaya, delegation, imada } with the places above it */
function scopeOf(b) {
  const level = LEVELS.includes(b?.level) ? b.level : "global";
  const s = { level, wilaya: "", delegation: "", imada: "" };
  if (level !== "global") s.wilaya = place(b.wilaya);
  if (level === "delegation" || level === "imada") s.delegation = place(b.delegation);
  if (level === "imada") s.imada = place(b.imada);
  return s;
}
// the lines of a scope (columns of pop.synth, or of a table aliased s)
const SCOPE_SQL = (a, i) => `(${a}.level = 'global' OR (${a}.wilaya = ${i}.wilaya AND (${a}.level = 'wilaya' OR (${a}.delegation = ${i}.delegation
  AND (${a}.level = 'delegation' OR ${a}.imada = ${i}.imada)))))`;
function scopeWhere(s, args) {
  if (s.level === "global") return "true";
  const c = [];
  args.push(s.wilaya); c.push(`wilaya = $${args.length}`);
  if (s.level !== "wilaya") { args.push(s.delegation); c.push(`delegation = $${args.length}`); }
  if (s.level === "imada") { args.push(s.imada); c.push(`imada = $${args.length}`); }
  return c.join(" AND ");
}

/** the names of the lines worked out again from what was imported: starts of names (« ابن » → « بن »), corrections in
 * their order, then the wider families (rule of the most precise scope, else the one of the file, else the name itself) */
export async function recompute(db = pool, lot = null) {
  const L = lot ? `lot_id = ${Number(lot)}` : "true";
  await db.query(`UPDATE pop.synth SET family = family_src, clan = clan_src WHERE ${L} AND (family <> family_src OR clan <> clan_src)`);
  for (const p of (await db.query(`SELECT prefix, repl, word FROM pop.family_prefix ORDER BY id`)).rows) {
    const a = [p.prefix, p.repl, p.word];
    await db.query(`UPDATE pop.synth SET family = ${PREFIX_NEW("$1", "$2")} WHERE ${L} AND ${PREFIX_MATCH("$1", "$3")}`, a);
    await db.query(`UPDATE pop.synth SET clan = ${PREFIX_NEW("$1", "$2").replace(/family/g, "clan")} WHERE ${L} AND ${PREFIX_MATCH("$1", "$3").replace(/family/g, "clan")}`, a);
  }
  for (const f of (await db.query(`SELECT * FROM pop.synth_fix ORDER BY id`)).rows) {
    const args = [f.from_name, f.to_name], w = scopeWhere(f, args);
    await db.query(`UPDATE pop.synth SET family = $2 WHERE ${L} AND family = $1 AND ${w}`, args);
    await db.query(`UPDATE pop.synth SET clan = $2 WHERE ${L} AND clan = $1 AND ${w}`, args);
  }
  await db.query(`UPDATE pop.synth SET clan = family WHERE ${L} AND clan = '' AND NOT others`);
  await db.query(`UPDATE pop.synth s SET clan = r.clan FROM (
      SELECT DISTINCT ON (s.id) s.id, r.clan FROM pop.synth s JOIN pop.synth_clan r ON r.family = s.family AND ${SCOPE_SQL("r", "s")}
      WHERE ${L.replace("lot_id", "s.lot_id")} ORDER BY s.id, r.rank DESC, r.id DESC) r
    WHERE s.id = r.id AND s.clan <> r.clan`);
}

// ---- lots ----
const LOT_COLS = `id, name, file_name AS "fileName", status, lines, persons, refused, created_by AS "createdBy", created_at AS "createdAt", updated_at AS "updatedAt"`;
router.get("/admin/pop/synth/lots", async (_req, res) => {
  const lots = (await pool.query(`SELECT ${LOT_COLS},
      (SELECT count(*)::int FROM site.chart c WHERE c.spec->>'source' = 'synth' AND (c.spec->>'lot')::int = l.id) AS charts
    FROM pop.synth_lot l WHERE status = 'ready' ORDER BY id DESC`)).rows;
  res.json({ lots });
});

/** POST /admin/pop/synth/lots { name, fileName, replaces? } → { id } (a lot being loaded) */
router.post("/admin/pop/synth/lots", async (req, res) => {
  const d = req.body || {}, nm = clip(d.name, 120);
  if (!nm) return fail(res, 400, "Donnez un nom au lot");
  const rep = d.replaces ? Number(d.replaces) : null;
  if (rep && !(await pool.query(`SELECT 1 FROM pop.synth_lot WHERE id = $1 AND status = 'ready'`, [rep])).rowCount) return fail(res, 404, "Lot introuvable");
  await pool.query(`DELETE FROM pop.synth_lot WHERE status = 'loading' AND updated_at < now() - interval '1 day'`);   // abandoned loads
  const r = await pool.query(`INSERT INTO pop.synth_lot (name, file_name, replaces, created_by) VALUES ($1, $2, $3, $4) RETURNING id`,
    [nm, clip(d.fileName, 200), rep, req.user?.email || null]);
  res.status(201).json({ id: r.rows[0].id, packet: SYNTH_PACKET });
});

/** POST /admin/pop/synth/lots/:id/rows { rows: [{ wilaya, delegation, imada, famille, grande_famille, nombre, autres }] } */
router.post("/admin/pop/synth/lots/:id/rows", async (req, res) => {
  const id = Number(req.params.id), rows = Array.isArray(req.body?.rows) ? req.body.rows : null;
  if (!rows || rows.length > SYNTH_PACKET) return fail(res, 400, "Paquet invalide (5000 lignes au plus)");
  if (!(await pool.query(`SELECT 1 FROM pop.synth_lot WHERE id = $1 AND status = 'loading'`, [id])).rowCount) return fail(res, 404, "Lot introuvable");
  const ok = [];
  let refused = 0;
  for (const r of rows) {
    const n = Number(String(r?.nombre ?? "").trim()), others = ["1", "true", "oui", "yes"].includes(String(r?.autres ?? "").trim().toLowerCase());
    const family = others ? "" : name(r?.famille);
    if (!Number.isInteger(n) || n <= 0 || n > 10_000_000 || !place(r?.imada) || (!others && !family)) { refused++; continue; }
    ok.push([place(r.wilaya), place(r.delegation), place(r.imada), family, others ? "" : name(r?.grande_famille) || family, others, n]);
  }
  if (ok.length) await pool.query(`INSERT INTO pop.synth (lot_id, wilaya, delegation, imada, family_src, clan_src, family, clan, others, n)
    SELECT $1, w, d, i, f, c, f, c, o, n FROM unnest($2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::bool[], $8::int[]) AS x(w, d, i, f, c, o, n)`,
    [id, ...[0, 1, 2, 3, 4, 5, 6].map(k => ok.map(x => x[k]))]);
  await pool.query(`UPDATE pop.synth_lot SET refused = refused + $2, updated_at = now() WHERE id = $1`, [id, refused]);
  res.json({ added: ok.length, refused });
});

/** POST /admin/pop/synth/lots/:id/finish → the rules applied, the lot ready (a lot replaced keeps its number: published charts follow) */
router.post("/admin/pop/synth/lots/:id/finish", async (req, res) => {
  const id = Number(req.params.id);
  const lot = (await pool.query(`SELECT * FROM pop.synth_lot WHERE id = $1 AND status = 'loading'`, [id])).rows[0];
  if (!lot) return fail(res, 404, "Lot introuvable");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    let keep = id;
    if (lot.replaces) {
      keep = lot.replaces;
      await client.query(`DELETE FROM pop.synth WHERE lot_id = $1`, [keep]);
      await client.query(`UPDATE pop.synth SET lot_id = $1 WHERE lot_id = $2`, [keep, id]);
      await client.query(`DELETE FROM pop.synth_lot WHERE id = $1`, [id]);
    }
    await recompute(client, keep);
    const t = (await client.query(`SELECT count(*)::int AS lines, coalesce(sum(n), 0)::bigint AS persons FROM pop.synth WHERE lot_id = $1`, [keep])).rows[0];
    await client.query(`UPDATE pop.synth_lot SET status = 'ready', lines = $2, persons = $3, refused = $4, file_name = coalesce($5, file_name),
      name = $6, updated_at = now() WHERE id = $1`, [keep, t.lines, t.persons, lot.refused, lot.file_name, lot.name]);
    await journal(client, "population-synth-import", { lot: keep, name: lot.name, file: lot.file_name, lines: t.lines, persons: Number(t.persons), refused: lot.refused, replaced: !!lot.replaces }, req.user?.email);
    await client.query("COMMIT");
    res.json({ id: keep, lines: t.lines, persons: Number(t.persons), refused: lot.refused });
  } catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; }
  finally { client.release(); }
});

router.patch("/admin/pop/synth/lots/:id", async (req, res) => {
  const nm = clip(req.body?.name, 120);
  if (!nm) return fail(res, 400, "Donnez un nom au lot");
  const r = await pool.query(`UPDATE pop.synth_lot SET name = $2, updated_at = now() WHERE id = $1`, [Number(req.params.id), nm]);
  res.json({ ok: r.rowCount > 0 });
});
router.delete("/admin/pop/synth/lots/:id", async (req, res) => {
  const lot = (await pool.query(`DELETE FROM pop.synth_lot WHERE id = $1 RETURNING name, lines, persons`, [Number(req.params.id)])).rows[0];
  if (!lot) return fail(res, 404, "Lot introuvable");
  await journal(pool, "population-synth-delete", { lot: Number(req.params.id), ...lot, persons: Number(lot.persons) }, req.user?.email);
  res.json({ ok: true });
});

// ---- places and perimeters ----
async function lotId(q) {
  const id = Number(q.lot);
  if (id) return id;
  return (await pool.query(`SELECT id FROM pop.synth_lot WHERE status = 'ready' ORDER BY id DESC LIMIT 1`)).rows[0]?.id || null;
}
router.get("/admin/pop/synth/places", async (req, res) => {
  const lot = await lotId(req.query);
  if (!lot) return res.json({ lot: null, places: [] });
  const r = await pool.query(`SELECT wilaya, delegation, imada, sum(n)::int AS n FROM pop.synth WHERE lot_id = $1 GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`, [lot]);
  res.json({ lot, places: r.rows });
});

const PERIM = ["all", "city", "wilaya", "delegation", "imada"];
/** a perimeter: all, city (pop.scope_imada), or wilayas / delegations / imadas chosen (values: names; « delegation›imada » for imadas) */
export function perimeter(q) {
  const level = PERIM.includes(q.level) ? q.level : "all";
  let values = q.values;
  if (typeof values === "string") { try { values = JSON.parse(values); } catch { values = []; } }
  values = (Array.isArray(values) ? values : []).map(v => String(v ?? "").slice(0, 210)).filter(Boolean).slice(0, 3000);
  return { level, values: level === "all" || level === "city" ? [] : values };
}
function perimWhere(p, args, a = "") {
  if (p.level === "city") return `(${a}delegation, ${a}imada) IN (SELECT delegation, imada FROM pop.scope_imada WHERE active)`;
  if (p.level === "all") return "true";
  args.push(p.values);
  if (p.level === "imada") return `(${a}delegation || '›' || ${a}imada) = ANY($${args.length})`;
  return `${a}${p.level} = ANY($${args.length})`;
}

/** V0.8.90 — the totals of the wider families (or family names) of a lot, in a perimeter: same answer as clanStats */
export async function synthStats(q) {
  const top = [10, 20, 30, 50, 100].includes(Number(q.top)) ? Number(q.top) : 20;
  const byFamily = q.group === "family", key = byFamily ? "family" : "clan";
  const lot = await lotId(q), p = perimeter(q);
  const base = { top, group: key, imada: "", scope: p.level, level: p.level, values: p.values, lot, at: new Date().toISOString() };
  if (!lot) return { ...base, total: 0, clans: 0, noClan: 0, items: [], parts: [], rest: 0 };
  const args = [lot], w = `lot_id = $1 AND ${perimWhere(p, args)}`;
  const [tot, items] = await Promise.all([
    pool.query(`SELECT coalesce(sum(n), 0)::bigint AS total, count(DISTINCT ${key}) FILTER (WHERE NOT others)::int AS clans,
      coalesce(sum(n) FILTER (WHERE others), 0)::bigint AS "noClan" FROM pop.synth WHERE ${w}`, args),
    pool.query(`SELECT ${key} AS clan, NULL AS "clanLat", sum(n)::int AS n, count(DISTINCT family)::int AS families
      FROM pop.synth WHERE ${w} AND NOT others AND ${key} <> '' GROUP BY ${key} ORDER BY n DESC, ${key} LIMIT ${top}`, args),
  ]);
  let parts = [];
  if (!byFamily && items.rows.length) {
    const k = [...args, items.rows.map(x => x.clan)];
    parts = (await pool.query(`SELECT clan, family, NULL AS "familyLat", sum(n)::int AS n FROM pop.synth
      WHERE ${w} AND NOT others AND clan = ANY($${k.length}) GROUP BY clan, family ORDER BY clan, n DESC, family`, k)).rows;
  }
  const t = tot.rows[0], total = Number(t.total), shown = items.rows.reduce((s, x) => s + x.n, 0);
  return { ...base, total, clans: t.clans, noClan: Number(t.noClan), items: items.rows, parts, rest: total - shown };
}
router.get("/admin/pop/synth/stats", async (req, res) => res.json(await synthStats(req.query)));

// ---- names of a lot: list, places of a name, suggestions ----
const NAME_SORT = { n: "n DESC, family", family: "family", clan: "clan, n DESC", lines: "lines DESC, family" };
router.get("/admin/pop/synth/names", async (req, res) => {
  const lot = await lotId(req.query);
  if (!lot) return res.json({ lot: null, total: 0, items: [] });
  const p = perimeter(req.query), args = [lot];
  const conds = [`lot_id = $1`, `NOT others`, perimWhere(p, args)];
  const q = String(req.query.q ?? "").trim().slice(0, 100);
  if (q) { args.push(`%${q}%`); conds.push(`(${FOLD_SQL("family")} LIKE ${FOLD_SQL(`$${args.length}`)} OR ${FOLD_SQL("clan")} LIKE ${FOLD_SQL(`$${args.length}`)})`); }
  if (req.query.changed === "1") conds.push(`(family <> family_src OR clan <> family)`);
  const size = [20, 50, 100].includes(Number(req.query.size)) ? Number(req.query.size) : 50;
  const page = Math.max(1, Number(req.query.page) || 1);
  const sort = NAME_SORT[req.query.sort] || NAME_SORT.n;
  const g = `SELECT family, mode() WITHIN GROUP (ORDER BY clan) AS clan, count(DISTINCT clan)::int AS clans, sum(n)::int AS n,
      count(*)::int AS lines, array_agg(DISTINCT family_src) FILTER (WHERE family_src <> family) AS writings
    FROM pop.synth WHERE ${conds.join(" AND ")} GROUP BY family`;
  const [tot, rows] = await Promise.all([
    pool.query(`SELECT count(*)::int AS names, coalesce(sum(n), 0)::bigint AS persons FROM (${g}) x`, args),
    pool.query(`${g} ORDER BY ${sort} LIMIT ${size} OFFSET ${(page - 1) * size}`, args),
  ]);
  res.json({ lot, total: tot.rows[0].names, persons: Number(tot.rows[0].persons), page, size, items: rows.rows });
});

/** places where a name is found (to choose the scope of a correction or of a wider family) */
router.get("/admin/pop/synth/names/places", async (req, res) => {
  const lot = await lotId(req.query), family = String(req.query.family ?? "");
  const r = await pool.query(`SELECT wilaya, delegation, imada, clan, sum(n)::int AS n FROM pop.synth WHERE lot_id = $1 AND family = $2 AND NOT others
    GROUP BY 1, 2, 3, 4 ORDER BY n DESC LIMIT 500`, [lot, family]);
  res.json({ places: r.rows });
});

/** names written in nearly the same way (same letters once the forms of alef, ta marbuta, ya, spaces, « عبد », ابن/بن are set aside) */
router.get("/admin/pop/synth/suggest", async (req, res) => {
  const lot = await lotId(req.query);
  if (!lot) return res.json({ groups: [] });
  const r = await pool.query(`WITH f AS (SELECT family, sum(n)::int AS n, ${VKEY_SQL(FOLD_SQL("family"))} AS k FROM pop.synth
      WHERE lot_id = $1 AND NOT others GROUP BY family)
    SELECT k, json_agg(json_build_object('family', family, 'n', n) ORDER BY n DESC, family) AS names, sum(n)::int AS total
    FROM f GROUP BY k HAVING count(*) > 1 ORDER BY total DESC LIMIT 300`, [lot]);
  res.json({ groups: r.rows.map(x => ({ names: x.names, total: x.total })) });
});

// ---- corrections (a name replaced by another) ----
async function fixPreview(from, to, s) {
  const args = [from, to], w = scopeWhere(s, args);
  const r = await pool.query(`SELECT count(*) FILTER (WHERE family = $1)::int AS lines, coalesce(sum(n) FILTER (WHERE family = $1), 0)::bigint AS persons,
      count(DISTINCT lot_id) FILTER (WHERE family = $1)::int AS lots, count(*) FILTER (WHERE family = $2)::int AS existing
    FROM pop.synth WHERE (family = $1 OR family = $2) AND ${w}`, args);
  const x = r.rows[0];
  return { lines: x.lines, persons: Number(x.persons), lots: x.lots, existing: x.existing };
}
const fixBody = b => ({ from: String(b?.from ?? ""), to: name(b?.to), s: scopeOf(b) });
router.get("/admin/pop/synth/fix/preview", async (req, res) => {
  const { from, to, s } = fixBody(req.query);
  if (!from || !to) return fail(res, 400, "Nom manquant");
  res.json(await fixPreview(from, to, s));
});
/** POST /admin/pop/synth/fix { from, to, level, wilaya?, delegation?, imada? } — kept as a rule, applied to every lot */
router.post("/admin/pop/synth/fix", async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 200) : [req.body];
  const done = [];
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const b of items) {
      const { from, to, s } = fixBody(b);
      if (!from || !to || from === to) continue;
      const r = await client.query(`INSERT INTO pop.synth_fix (from_name, to_name, level, wilaya, delegation, imada, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [from, to, s.level, s.wilaya, s.delegation, s.imada, req.user?.email || null]);
      done.push({ id: r.rows[0].id, from, to, ...s });
    }
    if (!done.length) { await client.query("ROLLBACK"); return fail(res, 400, "Rien à corriger"); }
    await recompute(client);
    await journal(client, "population-synth-fix", { fixes: done }, req.user?.email);
    await client.query("COMMIT");
    res.json({ fixes: done.length });
  } catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; }
  finally { client.release(); }
});

// ---- wider family of a name, in a scope ----
router.get("/admin/pop/synth/clan/preview", async (req, res) => {
  const family = String(req.query.family ?? ""), s = scopeOf(req.query), args = [family], w = scopeWhere(s, args);
  const r = await pool.query(`SELECT count(*)::int AS lines, coalesce(sum(n), 0)::bigint AS persons FROM pop.synth WHERE family = $1 AND NOT others AND ${w}`, args);
  const a2 = [family, RANK[s.level]];   // rules of a more precise scope inside this one: they keep their wider family
  const more = (await pool.query(`SELECT count(*)::int AS n FROM pop.synth_clan WHERE family = $1 AND rank > $2 AND ${scopeWhere(s, a2)}`, a2)).rows[0].n;
  res.json({ lines: r.rows[0].lines, persons: Number(r.rows[0].persons), finer: more });
});
/** POST /admin/pop/synth/clan { family, clan, level, … } — the wider family of a name in a scope (replaces the rule of the same scope) */
router.post("/admin/pop/synth/clan", async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 2000) : [req.body];
  const done = [];
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const b of items) {
      const family = String(b?.family ?? ""), clan = name(b?.clan), s = scopeOf(b);
      if (!family || !clan) continue;
      await client.query(`INSERT INTO pop.synth_clan (family, clan, level, rank, wilaya, delegation, imada, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        ON CONFLICT (family, level, wilaya, delegation, imada) DO UPDATE SET clan = EXCLUDED.clan, created_by = EXCLUDED.created_by, created_at = now()`,
        [family, clan, s.level, RANK[s.level], s.wilaya, s.delegation, s.imada, req.user?.email || null]);
      done.push({ family, clan, ...s });
    }
    if (!done.length) { await client.query("ROLLBACK"); return fail(res, 400, "Grande famille manquante"); }
    await recompute(client);
    await journal(client, "population-synth-clan", { rules: done.slice(0, 200), count: done.length }, req.user?.email);
    await client.query("COMMIT");
    res.json({ rules: done.length });
  } catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; }
  finally { client.release(); }
});

/** the wider families of the persons (individual data) proposed for the synthesis: one rule « everywhere » for each name whose
 * wider family is another name, unless a rule « everywhere » exists already */
const REUSE = `SELECT p.family, mode() WITHIN GROUP (ORDER BY p.clan) AS clan FROM pop.person p
  WHERE coalesce(p.family, '') <> '' AND coalesce(p.clan, '') <> '' GROUP BY p.family`;
router.get("/admin/pop/synth/reuse", async (_req, res) => {
  const r = await pool.query(`SELECT count(*)::int AS n FROM (${REUSE}) x WHERE x.clan <> x.family
    AND EXISTS (SELECT 1 FROM pop.synth s WHERE s.family = x.family)
    AND NOT EXISTS (SELECT 1 FROM pop.synth_clan c WHERE c.family = x.family AND c.level = 'global')`);
  res.json({ rules: r.rows[0].n });
});
router.post("/admin/pop/synth/reuse", async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const r = await client.query(`INSERT INTO pop.synth_clan (family, clan, level, rank, created_by)
      SELECT x.family, x.clan, 'global', 0, $1 FROM (${REUSE}) x WHERE x.clan <> x.family
        AND EXISTS (SELECT 1 FROM pop.synth s WHERE s.family = x.family)
      ON CONFLICT (family, level, wilaya, delegation, imada) DO NOTHING RETURNING id`, [req.user?.email || null]);
    await recompute(client);
    await journal(client, "population-synth-reuse", { rules: r.rowCount, ids: r.rows.map(x => x.id) }, req.user?.email);
    await client.query("COMMIT");
    res.json({ rules: r.rowCount });
  } catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; }
  finally { client.release(); }
});

// ---- rules kept: list, delete (= undo) ----
const RULE_SCOPE = `level, wilaya, delegation, imada, created_by AS "createdBy", created_at AS "createdAt"`;
router.get("/admin/pop/synth/rules", async (_req, res) => {
  const [fixes, clans] = await Promise.all([
    pool.query(`SELECT id, from_name AS "from", to_name AS "to", ${RULE_SCOPE} FROM pop.synth_fix ORDER BY id DESC`),
    pool.query(`SELECT id, family, clan, ${RULE_SCOPE} FROM pop.synth_clan ORDER BY id DESC`),
  ]);
  res.json({ fixes: fixes.rows, clans: clans.rows });
});
router.delete("/admin/pop/synth/rules/:kind/:id", async (req, res) => {
  const table = { fix: "pop.synth_fix", clan: "pop.synth_clan" }[req.params.kind];
  if (!table) return fail(res, 400, "Règle inconnue");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const r = await client.query(`DELETE FROM ${table} WHERE id = $1 RETURNING *`, [Number(req.params.id)]);
    if (!r.rowCount) { await client.query("ROLLBACK"); return fail(res, 404, "Règle introuvable"); }
    await recompute(client);
    await journal(client, `population-synth-${req.params.kind}-undo`, r.rows[0], req.user?.email);
    await client.query("COMMIT");
    res.json({ ok: true });
  } catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; }
  finally { client.release(); }
});

export const popSynth = router;
