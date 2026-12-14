import { pool } from "../db.js";
import { cleanArabic, transliterate } from "./translit.js";
import { searchKey } from "./namesearch.js";

// V0.8.40 — import of a list of persons (CSV or JSON read in the browser, columns chosen by the admin). The persons
// enter no tree: they are listed in « Personnes hors arbre », editable, and join a tree (or a new one) from there.
// Living status « inconnu » = hidden from members until the admin decides. An import is a batch (tree.import_batch,
// format 'persons'), undone as a whole for the persons still outside any tree and linked to nobody.
export const MAX_ROWS = 5000;
const AR = /[؀-ۿ]/;
const FIELDS = ["first", "father", "grandfather", "family", "gender", "birth", "death", "place", "notes"];
const clip = (v, n = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** Values of one field (several columns may feed it): split by script → { ar, lat } */
function split(values) {
  const out = { ar: null, lat: null };
  for (const v of (Array.isArray(values) ? values : [values]).map(x => clip(x)).filter(Boolean)) {
    if (AR.test(v)) out.ar = out.ar || cleanArabic(v).slice(0, 200) || null;
    else out.lat = out.lat || v;
  }
  return out;
}
const GENDER = { m: "M", h: "M", homme: "M", male: "M", man: "M", masculin: "M", "ذكر": "M", erkek: "M", "男": "M",
  f: "F", femme: "F", female: "F", woman: "F", "féminin": "F", feminin: "F", "أنثى": "F", "انثى": "F", "kadın": "F", kadin: "F", "女": "F" };
function year(v) {
  const s = clip(v, 20);
  if (!s) return { y: null };
  const m = s.match(/\b(\d{3,4})\b/);
  const y = m ? Number(m[1]) : NaN;
  return y > 0 && y < 2200 ? { y } : { y: null, bad: true };
}
const firstWord = s => searchKey(String(s || "").split(/\s+(?:ben|bin|ibn|bent|bint|بن|ابن|بنت)\s+/i)[0] || "");

/** One row of the browser → the person to create, or the errors */
export function readRow(r, i) {
  const f = Object.fromEntries(FIELDS.map(k => [k, r?.[k]]));
  const first = split(f.first), father = split(f.father), grand = split(f.grandfather), family = split(f.family);
  const errors = [];
  if (!first.ar && !first.lat) errors.push("Prénom manquant");
  const g = clip(Array.isArray(f.gender) ? f.gender[0] : f.gender, 20).toLowerCase();
  const gender = g ? GENDER[g] || GENDER[g[0]] || null : null;
  if (g && !gender) errors.push("Sexe non reconnu");
  const birth = year(Array.isArray(f.birth) ? f.birth[0] : f.birth), death = year(Array.isArray(f.death) ? f.death[0] : f.death);
  if (birth.bad || death.bad) errors.push("Année non reconnue");
  // filiation: « Hilel ben Mohamed » / « هلال بن محمد »
  const fil = (a, b, word) => (a && b ? `${a} ${word} ${b}` : a || (b ? `? ${word} ${b}` : null));
  const notes = [clip(Array.isArray(f.notes) ? f.notes.join(" · ") : f.notes, 1500),
    ...(Array.isArray(r?.other) ? r.other.filter(x => Array.isArray(x) && clip(x[1])).map(([k, v]) => `${clip(k, 60)} : ${clip(v, 300)}`) : [])].filter(Boolean).join("\n").slice(0, 2000) || null;
  const placeText = clip(Array.isArray(f.place) ? f.place.find(x => clip(x)) : f.place, 120) || null;
  return {
    i, errors,
    p: { firstAr: first.ar, firstLat: first.lat, fatherAr: fil(father.ar, grand.ar, "بن"), fatherLat: fil(father.lat, grand.lat, "ben"),
      familyAr: family.ar, familyLat: family.lat, gender, birthYear: birth.y, deathYear: death.y, placeText, notes },
    keys: [[first.ar, father.ar, family.ar], [first.lat, father.lat, family.lat]].filter(k => k[0]).map(k => `${searchKey(k[0])}|${firstWord(k[1])}|${searchKey(k[2] || "")}`),
  };
}

/** Persons already in the base, by key « first | father | family » (Arabic and Latin) */
async function knownKeys(db) {
  const rows = (await db.query(`
    SELECT p.id, p.first_name_ar, p.first_name_lat, p.family_name_ar, p.family_name_lat,
           coalesce(f.first_name_ar, p.father_name_ar) AS fa, coalesce(f.first_name_lat, p.father_name_lat) AS fl
      FROM tree.person p LEFT JOIN tree.person f ON f.id = p.father_id`)).rows;
  const m = new Map();
  for (const r of rows) {
    if (r.first_name_ar) m.set(`${searchKey(r.first_name_ar)}|${firstWord(r.fa)}|${searchKey(r.family_name_ar || "")}`, r.id);
    if (r.first_name_lat) m.set(`${searchKey(r.first_name_lat)}|${firstWord(r.fl)}|${searchKey(r.family_name_lat || "")}`, r.id);
  }
  return m;
}

/** Places of the Library by name (Arabic, Latin, variants); a name of several places → the most populated */
async function placeIndex(db, names) {
  const want = new Set(names.filter(Boolean).map(searchKey));
  if (!want.size) return new Map();
  const rows = (await db.query(`SELECT id, name_ar, name_lat, variants, country, population FROM lib.place`)).rows;
  const m = new Map();
  for (const r of rows) for (const n of [r.name_ar, r.name_lat, ...(r.variants || [])]) {
    const k = n && searchKey(n);
    if (!k || !want.has(k)) continue;
    const cur = m.get(k);
    if (!cur || (r.population || 0) > (cur.population || 0)) m.set(k, { id: r.id, label: r.name_lat || r.name_ar, country: r.country, population: r.population, many: !!cur });
    else cur.many = true;
  }
  return m;
}

/** Check the rows: errors, duplicates (base and file), places found */
async function analyse(db, rows) {
  const read = rows.slice(0, MAX_ROWS).map(readRow);
  const known = await knownKeys(db);
  const places = await placeIndex(db, read.map(r => r.p.placeText));
  const seen = new Map();
  for (const r of read) {
    r.dup = null;
    for (const k of r.keys) {
      if (known.has(k)) { r.dup = { base: known.get(k) }; break; }
      if (seen.has(k)) { r.dup = { row: seen.get(k) }; break; }
    }
    for (const k of r.keys) if (!seen.has(k)) seen.set(k, r.i);
    const pl = r.p.placeText ? places.get(searchKey(r.p.placeText)) : null;
    r.place = pl ? { id: pl.id, label: pl.label, country: pl.country, many: pl.many } : null;
  }
  return read;
}

/** POST /api/admin/tree/persons-import { rows, filename, format, commit, skipDuplicates } — mounted in index.js with a larger body */
export async function personsImportHandler(req, res) {
  const b = req.body || {};
  if (!Array.isArray(b.rows) || !b.rows.length) return res.status(400).json({ error: "Aucune ligne à importer" });
  if (b.rows.length > MAX_ROWS) return res.status(400).json({ error: `Trop de lignes : ${MAX_ROWS} au plus par import` });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const read = await analyse(client, b.rows);
    const take = read.filter(r => !r.errors.length && !(b.skipDuplicates !== false && r.dup));
    const stats = { total: read.length, ok: read.filter(r => !r.errors.length && !r.dup).length, errors: read.filter(r => r.errors.length).length,
      duplicates: read.filter(r => !r.errors.length && r.dup).length, places: read.filter(r => r.place).length, imported: 0 };
    const sample = read.slice(0, 200).map(r => ({ i: r.i, errors: r.errors, dup: r.dup, place: r.place, p: r.p }));
    const problems = read.filter(r => r.errors.length || r.dup).slice(0, 500).map(r => ({ i: r.i, errors: r.errors, dup: r.dup, p: r.p }));
    if (!b.commit) { await client.query("ROLLBACK"); return res.json({ stats, sample, problems }); }
    if (!take.length) { await client.query("ROLLBACK"); return res.status(400).json({ error: "Aucune personne à importer (lignes en erreur ou déjà présentes)", stats }); }
    const filename = clip(b.filename, 200) || null, format = b.format === "json" ? "json" : "csv";
    stats.imported = take.length;
    const batch = (await client.query(`INSERT INTO tree.import_batch (family_id, filename, format, stats, created_by) VALUES (NULL, $1, 'persons', $2, $3) RETURNING id`,
      [filename, { ...stats, source: format }, req.user.email])).rows[0].id;
    for (const r of take) {
      const p = r.p;
      const lat = p.firstLat || (p.firstAr ? transliterate(p.firstAr, p.gender) : null);
      const id = (await client.query(`
        INSERT INTO tree.person (first_name_ar, first_name_lat, name_lat_auto, family_name_ar, family_name_lat, gender, birth_year, death_year,
                                 father_name_ar, father_name_lat, notes, place_id, place_text, living, living_source, import_batch_id, updated_by)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'unknown', 'import', $14, $15) RETURNING id`,
        [p.firstAr, lat, !p.firstLat, p.familyAr, p.familyLat, p.gender, p.birthYear, p.deathYear, p.fatherAr, p.fatherLat, p.notes,
         r.place?.id ?? null, p.placeText, batch, req.user.email])).rows[0].id;
      await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'create', $2, $3)`,
        [id, { importBatch: batch, row: r.i + 1 }, req.user.email]);
    }
    await client.query("COMMIT");
    res.status(201).json({ batch, stats });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    console.error(e); res.status(500).json({ error: "server error" });
  } finally {
    client.release();
  }
}

// the imports of lists of persons, with what became of them
export async function listPersonImports() {
  return (await pool.query(`
    SELECT b.id, b.filename, b.stats, b.created_by AS "createdBy", b.created_at AS "createdAt",
           count(p.id)::int AS persons,
           count(p.id) FILTER (WHERE EXISTS (SELECT 1 FROM tree.family_person x WHERE x.person_id = p.id))::int AS "inTrees"
      FROM tree.import_batch b LEFT JOIN tree.person p ON p.import_batch_id = b.id
     WHERE b.format = 'persons' GROUP BY b.id ORDER BY b.created_at DESC LIMIT 50`)).rows;
}

/** Undo an import: deletes its persons still in no tree, without spouse, child or change made by hand */
export async function undoPersonImport(id, email) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const b = (await client.query(`SELECT id, stats FROM tree.import_batch WHERE id = $1 AND format = 'persons' FOR UPDATE`, [id])).rows[0];
    if (!b) { await client.query("ROLLBACK"); return null; }
    const del = (await client.query(`
      DELETE FROM tree.person p WHERE p.import_batch_id = $1 AND NOT p.manual_edit
         AND NOT EXISTS (SELECT 1 FROM tree.family_person x WHERE x.person_id = p.id)
         AND NOT EXISTS (SELECT 1 FROM tree.marriage m WHERE m.husband_id = p.id OR m.wife_id = p.id)
         AND NOT EXISTS (SELECT 1 FROM tree.person c WHERE c.father_id = p.id OR c.mother_id = p.id)
      RETURNING p.id`, [id])).rows.map(r => r.id);
    const kept = (await client.query(`SELECT count(*)::int AS n FROM tree.person WHERE import_batch_id = $1`, [id])).rows[0].n;
    await client.query(`UPDATE tree.import_batch SET stats = stats || $2 WHERE id = $1`, [id, { undone: del.length, undoneBy: email, undoneAt: new Date().toISOString() }]);
    await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES (NULL, 'persons-import-undo', $1, $2)`, [{ importBatch: id, deleted: del.length, kept }, email]);
    await client.query("COMMIT");
    return { deleted: del.length, kept };
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
