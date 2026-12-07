import { pool } from "../db.js";
import { cleanArabic, transliterate } from "./translit.js";

// Bulk import of a family tree: JSON (array of {id, nom, genre, id_pere, photourl, comments}) or CSV exported from
// SQL Server. Minimal columns: id, first name, father id. Everything is analysed first (preview), then committed.

const COLS = {
  id: ["id", "legacy_id", "person_id"],
  nameAr: ["nom", "prenom", "prénom", "first_name", "first_name_ar", "prenom_ar", "name", "name_ar", "nom_ar"],
  nameLat: ["first_name_lat", "prenom_lat", "nom_lat", "name_lat", "latin"],
  father: ["id_pere", "idpere", "father_id", "id_father", "pere_id", "parent_id"],
  gender: ["genre", "gender", "sexe", "sex"],
  familyAr: ["famille", "family_name", "family_name_ar", "nom_famille"],
  familyLat: ["family_name_lat", "famille_lat", "nom_famille_lat"],
  motherAr: ["mere", "mère", "mother", "mother_name", "mother_name_ar", "nom_mere"],
  motherLat: ["mother_name_lat", "mere_lat"],
  birth: ["birth_year", "annee_naissance", "naissance"],
  death: ["death_year", "annee_deces", "deces", "décès"],
  notes: ["comments", "commentaire", "commentaires", "notes", "note"],
  photo: ["photourl", "photo", "photo_url"],
};

/** Minimal RFC 4180 CSV parser (quotes, doubled quotes, newlines in quotes); delimiter auto-detected. */
export function parseCsv(text) {
  const firstLine = text.split(/\r?\n/, 1)[0];
  const delim = [";", ",", "\t", "|"].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
  const rows = [];
  let row = [], field = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some(v => v !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some(v => v !== "")) rows.push(row);
  if (!rows.length) return [];
  const head = rows[0].map(h => h.trim().toLowerCase());
  return rows.slice(1).map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ""])));
}

function pick(obj, names) {
  for (const n of names) {
    const k = Object.keys(obj).find(k => k.toLowerCase() === n);
    if (k !== undefined && obj[k] !== null && obj[k] !== undefined && String(obj[k]).trim() !== "") return obj[k];
  }
  return null;
}
const toInt = v => (v === null || v === undefined || String(v).trim() === "" || String(v).trim().toUpperCase() === "NULL"
  ? null : /^-?\d+$/.test(String(v).trim()) ? Number(String(v).trim()) : NaN);
const text = (v, max = 2000) => { const s = cleanArabic(v); return s && s.toUpperCase() !== "NULL" ? s.slice(0, max) : null; };

/** Parse the file content into normalized rows; returns { rows, errors }. */
export function parseSource(content, format) {
  const raw = String(content || "").replace(/^﻿/, "");
  let records;
  if (format === "csv") records = parseCsv(raw);
  else {
    const j = JSON.parse(raw);
    records = Array.isArray(j) ? j : j.persons || j.data || [];
  }
  const errors = [], rows = [], seen = new Set();
  records.forEach((r, i) => {
    const line = format === "csv" ? i + 2 : i + 1;
    const id = toInt(pick(r, COLS.id));
    if (id === null || Number.isNaN(id)) return errors.push(`Ligne ${line} : identifiant manquant ou non numérique`);
    if (seen.has(id)) return errors.push(`Ligne ${line} : identifiant ${id} en double`);
    seen.add(id);
    let father = toInt(pick(r, COLS.father));
    if (Number.isNaN(father)) { errors.push(`Ligne ${line} : identifiant du père invalide (ignoré)`); father = null; }
    if (father === id) father = null;          // 0 is a real id (gazzah: محمّد id 1 → father حسن id 0)
    const nameAr = text(pick(r, COLS.nameAr), 200);
    if (!nameAr) errors.push(`Ligne ${line} (id ${id}) : prénom vide`);
    const g = String(pick(r, COLS.gender) || "").trim().toUpperCase();
    const gender = ["M", "H", "MALE"].includes(g) ? "M" : ["F", "FEMALE"].includes(g) ? "F" : null;
    const nameLat = text(pick(r, COLS.nameLat), 200);
    rows.push({
      legacy_id: id,
      legacy_father_id: father,
      first_name_ar: nameAr,
      first_name_lat: nameLat || transliterate(nameAr, gender),
      name_lat_auto: !nameLat,
      gender,
      family_name_ar: text(pick(r, COLS.familyAr), 200),
      family_name_lat: text(pick(r, COLS.familyLat), 200),
      mother_name_ar: text(pick(r, COLS.motherAr), 200),
      mother_name_lat: text(pick(r, COLS.motherLat), 200),
      birth_year: toInt(pick(r, COLS.birth)) || null,
      death_year: toInt(pick(r, COLS.death)) || null,
      notes: text(pick(r, COLS.notes)),
      photo_url: text(pick(r, COLS.photo), 500),
    });
  });
  return { rows, errors };
}

/** Same rule as the public site (msaken_tree.html): the first person without a father (file order) and all of his
 *  descendants; everyone else (father missing from the file, and their descendants) is excluded. File order is kept. */
export function keepRootTree(rows) {
  const root = rows.find(r => r.legacy_father_id === null);
  if (!root) return { rows, excluded: [] };
  const kids = new Map();
  for (const r of rows) if (r.legacy_father_id !== null) {
    if (!kids.has(r.legacy_father_id)) kids.set(r.legacy_father_id, []);
    kids.get(r.legacy_father_id).push(r.legacy_id);
  }
  const keep = new Set([root.legacy_id]);
  const stack = [root.legacy_id];
  while (stack.length) for (const k of kids.get(stack.pop()) || []) if (!keep.has(k)) { keep.add(k); stack.push(k); }
  return { rows: rows.filter(r => keep.has(r.legacy_id)), excluded: rows.filter(r => !keep.has(r.legacy_id)) };
}

// Presumed deceased: >= 4 generations of descendants, a death mentioned in the notes, or an old date (< 1950 / hijri).
const DEATH_WORDS = /توفي|توفيت|توفى|المرحوم|المرحومة|رحمه الله|رحمها الله|كان حيا|décédé|décédée|deceased/i;
const OLD_YEAR = /(?<!\d)(1[0-8]\d\d|19[0-4]\d)(?!\d)|\d{3,4}\s*ه(?![؀-ۿ])/;

export function presumeDeceased(rows) {
  const ids = new Set(rows.map(r => r.legacy_id));
  const kids = new Map();
  for (const r of rows) if (r.legacy_father_id !== null && ids.has(r.legacy_father_id)) {
    if (!kids.has(r.legacy_father_id)) kids.set(r.legacy_father_id, []);
    kids.get(r.legacy_father_id).push(r.legacy_id);
  }
  const height = new Map();
  const h = id => {                       // iterative-safe enough: depth is small (tens), memoized
    if (height.has(id)) return height.get(id);
    height.set(id, 0);                    // cycle guard
    const v = (kids.get(id) || []).reduce((m, k) => Math.max(m, 1 + h(k)), 0);
    height.set(id, v);
    return v;
  };
  const byId = new Map(rows.map(r => [r.legacy_id, r]));
  const deceased = new Set();
  const markUp = id => {                  // ancestors of someone known dead long ago are dead too
    let cur = byId.get(id), guard = 0;
    while (cur && cur.legacy_father_id !== null && byId.has(cur.legacy_father_id) && guard++ < 200) {
      cur = byId.get(cur.legacy_father_id);
      deceased.add(cur.legacy_id);
    }
  };
  for (const r of rows) {
    const old = r.notes && (OLD_YEAR.test(r.notes) || /كان حيا/.test(r.notes)) || (r.death_year && r.death_year < 1950)
      || (r.birth_year && r.birth_year < 1920);
    if (h(r.legacy_id) >= 4 || (r.notes && DEATH_WORDS.test(r.notes)) || r.death_year || old) deceased.add(r.legacy_id);
    if (old) markUp(r.legacy_id);
  }
  return deceased;
}

/** Analyse rows against the database (preview). */
export async function analyse(rows, errors, db = pool, excluded = []) {
  const ids = new Set(rows.map(r => r.legacy_id));
  const fathers = [...new Set(rows.map(r => r.legacy_father_id).filter(f => f !== null && !ids.has(f)))];
  const known = fathers.length
    ? new Set((await db.query(`SELECT legacy_id FROM tree.person WHERE legacy_id = ANY($1::bigint[])`, [fathers])).rows.map(r => Number(r.legacy_id)))
    : new Set();
  const existing = rows.length
    ? (await db.query(`SELECT count(*)::int AS n FROM tree.person WHERE legacy_id = ANY($1::bigint[])`, [[...ids]])).rows[0].n
    : 0;
  const orphans = rows.filter(r => r.legacy_father_id !== null && !ids.has(r.legacy_father_id) && !known.has(r.legacy_father_id));
  const deceased = presumeDeceased(rows);
  return {
    total: rows.length,
    newPersons: rows.length - existing,
    updatedPersons: existing,
    roots: rows.filter(r => r.legacy_father_id === null).length,
    orphans: orphans.length,
    orphanSamples: orphans.slice(0, 5).map(r => `${r.first_name_ar} (id ${r.legacy_id} → père ${r.legacy_father_id})`),
    excluded: excluded.length,
    excludedSamples: excluded.slice(0, 5).map(r => `${r.first_name_ar} (id ${r.legacy_id} → père ${r.legacy_father_id})`),
    men: rows.filter(r => r.gender === "M").length,
    women: rows.filter(r => r.gender === "F").length,
    presumedDeceased: deceased.size,
    maskedByDefault: rows.length - deceased.size,
    withNotes: rows.filter(r => r.notes).length,
    autoLatin: rows.filter(r => r.name_lat_auto).length,
    errors: errors.slice(0, 30),
    errorCount: errors.length,
    samples: rows.slice(0, 6).map(r => ({ id: r.legacy_id, ar: r.first_name_ar, lat: r.first_name_lat })),
    deceased,
  };
}

/** Write everything in one transaction. Admin-edited persons (manual_edit) are not overwritten.
 *  With `db` (a client inside an open transaction, e.g. a one-time seed), the caller owns BEGIN/COMMIT. */
export async function commitImport({ family, rows, deceased, filename, format, stats, userEmail, db }) {
  if (db) return writeImport(db, { family, rows, deceased, filename, format, stats, userEmail });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const out = await writeImport(client, { family, rows, deceased, filename, format, stats, userEmail });
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

async function writeImport(client, { family, rows, deceased, filename, format, stats, userEmail }) {
  {
    const fam = (await client.query(
      `INSERT INTO tree.family (slug, name_ar, name_lat) VALUES ($1, $2, $3)
       ON CONFLICT (slug) DO UPDATE SET name_ar = COALESCE(EXCLUDED.name_ar, tree.family.name_ar),
                                        name_lat = COALESCE(EXCLUDED.name_lat, tree.family.name_lat)
       RETURNING id`, [family.slug, family.nameAr || null, family.nameLat || null])).rows[0];
    const { deceased: _d, ...cleanStats } = stats;
    const batch = (await client.query(
      `INSERT INTO tree.import_batch (family_id, filename, format, stats, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [fam.id, filename || null, format, cleanStats, userEmail])).rows[0];

    const payload = rows.map(r => ({ ...r, living: deceased.has(r.legacy_id) ? "deceased" : "unknown" }));
    await client.query(`
      INSERT INTO tree.person (legacy_id, legacy_father_id, first_name_ar, first_name_lat, name_lat_auto, gender,
                               family_name_ar, family_name_lat, mother_name_ar, mother_name_lat, birth_year, death_year,
                               notes, photo_url, living, living_source, import_batch_id, updated_by)
      SELECT legacy_id, legacy_father_id, first_name_ar, first_name_lat, name_lat_auto, gender,
             family_name_ar, family_name_lat, mother_name_ar, mother_name_lat, birth_year, death_year,
             notes, photo_url, living, 'import', $2, $3
        FROM jsonb_to_recordset($1::jsonb) AS x(legacy_id bigint, legacy_father_id bigint, first_name_ar text,
             first_name_lat text, name_lat_auto boolean, gender char(1), family_name_ar text, family_name_lat text,
             mother_name_ar text, mother_name_lat text, birth_year int, death_year int, notes text, photo_url text, living text)
      ON CONFLICT (legacy_id) DO UPDATE SET
             legacy_father_id = EXCLUDED.legacy_father_id, first_name_ar = EXCLUDED.first_name_ar,
             first_name_lat = CASE WHEN tree.person.name_lat_auto THEN EXCLUDED.first_name_lat ELSE tree.person.first_name_lat END,
             gender = EXCLUDED.gender,
             family_name_ar = COALESCE(EXCLUDED.family_name_ar, tree.person.family_name_ar),
             family_name_lat = COALESCE(EXCLUDED.family_name_lat, tree.person.family_name_lat),
             mother_name_ar = COALESCE(EXCLUDED.mother_name_ar, tree.person.mother_name_ar),
             mother_name_lat = COALESCE(EXCLUDED.mother_name_lat, tree.person.mother_name_lat),
             birth_year = COALESCE(EXCLUDED.birth_year, tree.person.birth_year),
             death_year = COALESCE(EXCLUDED.death_year, tree.person.death_year),
             notes = EXCLUDED.notes, photo_url = COALESCE(EXCLUDED.photo_url, tree.person.photo_url),
             -- an import may mark someone deceased, never "un-mark" it (another file may know less about shared ancestors)
             living = CASE WHEN tree.person.living_source = 'import' AND EXCLUDED.living = 'deceased' THEN 'deceased' ELSE tree.person.living END,
             import_batch_id = EXCLUDED.import_batch_id, updated_at = now(), updated_by = EXCLUDED.updated_by
       WHERE NOT tree.person.manual_edit`,
      [JSON.stringify(payload), batch.id, userEmail]);

    // Family membership, then father links resolved across every import (shared ancestors)
    await client.query(`
      INSERT INTO tree.family_person (family_id, person_id)
      SELECT $1, p.id FROM tree.person p WHERE p.legacy_id = ANY($2::bigint[])
      ON CONFLICT DO NOTHING`, [fam.id, rows.map(r => r.legacy_id)]);
    await client.query(`
      UPDATE tree.person c SET father_id = p.id
        FROM tree.person p
       WHERE c.legacy_father_id = p.legacy_id AND c.father_id IS DISTINCT FROM p.id AND NOT c.manual_edit`);
    await client.query(`
      INSERT INTO tree.change_log (action, changes, user_email) VALUES ('import', $1, $2)`,
      [{ batch: batch.id, family: family.slug, filename, total: rows.length }, userEmail]);
    return { familyId: fam.id, batchId: batch.id };
  }
}
