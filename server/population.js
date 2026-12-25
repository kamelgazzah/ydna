import express from "express";
import { pool, searchPool, ownClient } from "./db.js";
import { requireAdmin } from "./roles.js";
import { NAME_FIELDS, LATIN_SQL, script, transliterateAll, toArabicList, treeStatus, linkCandidates, searchTreePersons, arKey, latinOf, noAl, latNoEl, isFamily, forgetTrees, nearKey, softAr, softLat, treeKey, latKey, similarTrees } from "./popnames.js";
import { latinKey, transliterate, cleanArabic } from "./tree/translit.js";

// V0.8.56 — Administration → Population: persons of a population list (TSV file exported from the local population
// base, read in the browser and sent in packets). They live in their own schema « pop », apart from the trees: nothing
// enters a tree. The source id is the key: importing the same file again updates the rows, never duplicates them.
// Administrators only (list, statistics by imada and by family name, erase all).
export const PACKET = 2000;
// a field left empty in SQL Server comes out of « bcp » as a NUL byte, which PostgreSQL refuses: removed everywhere.
// Names extracted from PDF files are written with Arabic « presentation forms » (one glyph per letter position):
// NFKC turns them back into ordinary letters, as typed on a keyboard.
export const clip = (v, n = 200) => {
  const s = String(v ?? "").replace(/\u0000/g, "").normalize("NFKC").replace(/\u0640/g, "").replace(/\s+/g, " ").trim().slice(0, n);   // V0.8.75: Arabic tatweel « ـ » removed
  return s || null;
};
const day = v => { const s = String(v ?? "").replace(/\u0000/g, "").trim(); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null; };
const sex = v => { const s = String(v ?? "").replace(/\u0000/g, "").trim().toUpperCase(); return s === "M" || s === "F" ? s : null; };

export async function migratePopulation() {
  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS pop;
    CREATE TABLE IF NOT EXISTS pop.import_batch (
      id          SERIAL PRIMARY KEY,
      file_name   TEXT,
      created_by  TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      rows_read   INT NOT NULL DEFAULT 0,
      added       INT NOT NULL DEFAULT 0,
      updated     INT NOT NULL DEFAULT 0,
      rejected    INT NOT NULL DEFAULT 0,
      finished_at TIMESTAMPTZ
    );
    CREATE TABLE IF NOT EXISTS pop.person (
      id          SERIAL PRIMARY KEY,
      src_id      BIGINT NOT NULL UNIQUE,
      full_name   TEXT,
      first_name  TEXT,
      father      TEXT,
      grandfather TEXT,
      family      TEXT,
      wilaya      TEXT,
      delegation  TEXT,
      imada       TEXT,
      gender      CHAR(1),
      death_date  DATE,
      batch_id    INT REFERENCES pop.import_batch(id) ON DELETE SET NULL,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS pop_person_family_idx ON pop.person (family);
    CREATE INDEX IF NOT EXISTS pop_person_place_idx ON pop.person (delegation, imada);
  `);
  // rows imported before the NFKC step: presentation forms turned into ordinary letters (once; then nothing matches)
  const forms = cols => cols.map(c => `${c} = normalize(${c}, NFKC)`).join(", ");
  await pool.query(`UPDATE pop.person SET ${forms(["full_name", "first_name", "father", "grandfather", "family", "wilaya", "delegation", "imada"])}
    WHERE concat(full_name, first_name, father, grandfather, family, wilaya, delegation, imada) ~ '[\\uFB50-\\uFDFF\\uFE70-\\uFEFF]'`);
  // V0.8.56 search keys computed by PostgreSQL (ways of writing folded), persons corrected by hand (kept on re-import)
  const all = ["full_name", "first_name", "father", "grandfather", "family"].map(c => `coalesce(${c}, '')`).join(" || ' ' || ");
  await pool.query(`
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS search_key TEXT GENERATED ALWAYS AS (${FOLD_SQL(all)}) STORED;
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS family_key TEXT GENERATED ALWAYS AS (${FOLD_SQL("coalesce(family, '')")}) STORED;
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS edited_by TEXT;
    ALTER TABLE pop.import_batch ADD COLUMN IF NOT EXISTS kept INT NOT NULL DEFAULT 0;
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS first_lat TEXT;
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS father_lat TEXT;
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS grandfather_lat TEXT;
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS family_lat TEXT;
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS lat_edited BOOLEAN NOT NULL DEFAULT false;
    -- rules kept by the admin: a name written by hand (Arabic ↔ Latin), used first by the transliteration and the
    -- Arabic proposals; one Latin for each Arabic name (key = Arabic folded, without spaces)
    -- sex from the first name: key of the first name (ways of writing folded, no spaces), sex set by hand (never
    -- changed by a rule), rules first name → sex (learned from the persons whose sex is known, or set by the admin)
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS first_key TEXT GENERATED ALWAYS AS (replace(${FOLD_SQL("coalesce(first_name, '')")}, ' ', '')) STORED;
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS gender_edited BOOLEAN NOT NULL DEFAULT false;
    CREATE INDEX IF NOT EXISTS pop_person_first_key_idx ON pop.person (first_key);
    CREATE TABLE IF NOT EXISTS pop.gender_rule (
      id         SERIAL PRIMARY KEY,
      first_key  TEXT NOT NULL UNIQUE,
      first      TEXT NOT NULL,
      gender     CHAR(1) NOT NULL CHECK (gender IN ('M', 'F')),
      source     TEXT NOT NULL DEFAULT 'admin' CHECK (source IN ('learned', 'admin')),
      created_by TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    -- spelling of family names corrected by the admin: the person (never changed by a correction applied to others),
    -- and the corrections kept « original → final », proposed again for the persons still carrying the original
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS family_edited BOOLEAN NOT NULL DEFAULT false;
    CREATE TABLE IF NOT EXISTS pop.family_fix (
      id         SERIAL PRIMARY KEY,
      original   TEXT NOT NULL UNIQUE,
      final      TEXT NOT NULL,
      created_by TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    -- wider family (« grande famille », a small tribe): the family name at first, then set by the admin,
    -- e.g. « باية الشطي » is a branch of « الشطي »; never in the imported file, filled after each import
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS clan TEXT;
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS clan_lat TEXT;
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS clan_edited BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS clan_key TEXT GENERATED ALWAYS AS (${FOLD_SQL("coalesce(clan, '')")}) STORED;
    CREATE INDEX IF NOT EXISTS pop_person_clan ON pop.person (clan);
    CREATE TABLE IF NOT EXISTS pop.clan_rule (
      id         SERIAL PRIMARY KEY,
      family     TEXT NOT NULL UNIQUE,
      clan       TEXT NOT NULL,
      created_by TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    UPDATE pop.person SET clan = family, clan_lat = family_lat WHERE clan IS NULL AND family IS NOT NULL AND NOT clan_edited;
    -- V0.8.60: father and grandfather pickers; persons added to a family tree (their person there, their father, the addition)
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS father_key TEXT GENERATED ALWAYS AS (${FOLD_SQL("coalesce(father, '')")}) STORED;
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS grandfather_key TEXT GENERATED ALWAYS AS (${FOLD_SQL("coalesce(grandfather, '')")}) STORED;
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS tree_person_id INTEGER REFERENCES tree.person(id) ON DELETE SET NULL;
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS tree_father_id INTEGER REFERENCES tree.person(id) ON DELETE SET NULL;
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS tree_batch_id INTEGER;
    -- V0.8.63: population lines linked to persons already in a tree (validated by the admin, undone by batch)
    CREATE TABLE IF NOT EXISTS pop.link_batch (
      id         SERIAL PRIMARY KEY,
      family     TEXT,
      linked     INT NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      undone_at  TIMESTAMPTZ
    );
    ALTER TABLE pop.person ADD COLUMN IF NOT EXISTS tree_link_batch_id INTEGER;
    -- V0.8.66: perimeter « Ville de Msaken »: the imadas of the city (table msaken_city of the source), extended by the admin
    CREATE TABLE IF NOT EXISTS pop.scope_imada (
      delegation TEXT NOT NULL DEFAULT '',
      imada      TEXT NOT NULL,
      base       BOOLEAN NOT NULL DEFAULT false,
      active     BOOLEAN NOT NULL DEFAULT true,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (delegation, imada)
    );
    -- V0.8.58: start of family names replaced (« ابن … » → « بن … »), applied again after each import
    CREATE TABLE IF NOT EXISTS pop.family_prefix (
      id         SERIAL PRIMARY KEY,
      prefix     TEXT NOT NULL UNIQUE,
      repl       TEXT NOT NULL DEFAULT '',
      word       BOOLEAN NOT NULL DEFAULT true,
      created_by TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS pop.name_rule (
      id         SERIAL PRIMARY KEY,
      ar         TEXT NOT NULL,
      lat        TEXT NOT NULL,
      ar_key     TEXT NOT NULL UNIQUE,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  await ensureLinkIndex();
  // V0.8.93: occurrences of a same first name + father + family name (homonyms), counted for the lines of a page
  await pool.query(`CREATE INDEX IF NOT EXISTS pop_person_name3 ON pop.person (family_key, first_key, father_key)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS pop_person_clan_key ON pop.person (clan_key)`);   // V0.8.103: wider family by key
  await seedCityScope();
  await migrateNameCounts();   // V0.8.103: names already counted for the suggestions
  // V0.8.104: comment of an import, shown in Population
  await pool.query(`ALTER TABLE pop.import_batch ADD COLUMN IF NOT EXISTS note TEXT;
    ALTER TABLE pop.import_batch ADD COLUMN IF NOT EXISTS note_at TIMESTAMPTZ;
    ALTER TABLE pop.import_batch ADD COLUMN IF NOT EXISTS note_by TEXT`);
}
/** V0.8.66: the 10 imadas of the city of Msaken, taken once from the lines of the file population_msaken.tsv (exported with
 *  imada IN msaken_city); kept only if they are exactly 10 imadas of the delegation of Msaken */
// V0.8.105: the 10 imadas of the city of Msaken (delegation « msaken »), written here: the perimeter « Ville de Msaken » no longer
// depends on the name of an imported file nor on persons (filters and charts work before any import). Put in place when the
// perimeter has no imada of the city at all (an imada renamed in « Lieux » is never put back under its old name).
export const CITY_DELEGATION = "msaken";
export const CITY_IMADA_NAMES = ["التوارة الجنوبية", "التوارة الشمالية", "الجبليين", "الجديديين", "الحبيب ثامر", "الغربيين", "القبليين", "المناعمة", "النجاجرة", "النور"];
async function seedCityScope() {
  if ((await pool.query(`SELECT 1 FROM pop.scope_imada WHERE base LIMIT 1`)).rowCount) return 0;
  let n = 0;
  for (const imada of CITY_IMADA_NAMES)
    n += (await pool.query(`INSERT INTO pop.scope_imada (delegation, imada, base, created_by) VALUES ($1, $2, true, 'app')
      ON CONFLICT (delegation, imada) DO UPDATE SET base = true, active = true`, [CITY_DELEGATION, imada])).rowCount;
  return n;
}

// search without caring for the ways of writing a letter: hamza forms of alif, ta marbuta / ha, alif maqsura / ya,
// short vowels and tatweel; Latin letters without case or accents
const FOLD_FROM = "أإآٱىة", FOLD_TO = "اااايه";
export const fold = s => String(s || "").normalize("NFKC").replace(/[\u064B-\u065F\u0670\u0640]/g, "")
  .replace(/[أإآٱىة]/g, c => FOLD_TO[FOLD_FROM.indexOf(c)]).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const FOLD_SQL = x => `lower(regexp_replace(normalize(translate(regexp_replace(normalize(${x}, NFKC), '[\\u064B-\\u065F\\u0670\\u0640]', '', 'g'), '${FOLD_FROM}', '${FOLD_TO}'), NFD), '[\\u0300-\\u036f]', '', 'g'))`;

// V0.8.80 — « عبد » glued to the next word (« عبد الرحمان » = « عبدالرحمان », the most frequent writing); variant key of a
// family name: folded, « عبد » glued, « ابن » at the start read « بن » (the writings of one name, for the wider families)
export const glueAbd = s => String(s ?? "").replace(/(^|\s)عبد\s+(?=\S)/g, "$1عبد");
const GLUE_SQL = x => `regexp_replace(${x}, '(^|\\s)عبد\\s+(\\S)', '\\1عبد\\2', 'g')`;
export const variantKey = s => glueAbd(fold(s).replace(/\s+/g, " ").trim()).replace(/^ابن /, "بن ");
export const VKEY_SQL = folded => `regexp_replace(${GLUE_SQL(`btrim(regexp_replace(${folded}, '\\s+', ' ', 'g'))`)}, '^ابن ', 'بن ')`;

const router = express.Router();
router.use("/admin/pop", requireAdmin);
router.use("/admin/pop", (req, _res, next) => { if (req.method !== "GET") { placesCache = null; usesCache = null; scriptsCache = null; } next(); });   // V0.9.4 places of the summary, V0.9.7 uses of the rules, V0.9.8 scripts
/** V0.8.63: one tree person for one population line at most (also checked when linking) */
async function ensureLinkIndex() {
  try { await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS pop_person_tree_one ON pop.person (tree_person_id) WHERE tree_person_id IS NOT NULL`); }
  catch (e) { console.warn("pop_person_tree_one not created:", e.message); }
}

/** one row of a file, cleaned as at every import (V0.8.89: shared with scripts/pop-bulk-import.mjs) */
export function cleanRow(src, r) {
  const g = v => v && glueAbd(v);   // V0.8.80
  return [src, g(clip(r.name, 400)), g(clip(r.prenom)), g(clip(r.prenom_pere)), g(clip(r.prenom_grandpere)), g(clip(r.fam_name)),
    clip(r.wilaya, 100), clip(r.delegation, 100), clip(r.imada, 100), sex(r.sexe), day(r.death_date)];
}

/** V0.8.89 — end of a bulk import (scripts/pop-bulk-import.mjs), once for the whole batch: the kept starts of family names
 * and the wider families (own rule, else the rule of another writing, else the family name), as each packet does */
export async function finishBulk(db, batch) {
  for (const p of (await db.query(`SELECT prefix, repl, word FROM pop.family_prefix`)).rows)
    await db.query(`UPDATE pop.person SET family = ${PREFIX_NEW("$1", "$2")} WHERE batch_id = $4 AND edited_at IS NULL
      AND ${PREFIX_MATCH("$1", "$3")} AND ${PREFIX_NEW("$1", "$2")} <> ''`, [p.prefix, p.repl, p.word, batch]);
  await db.query(`CREATE TEMP TABLE IF NOT EXISTS bulk_rule (family TEXT, clan TEXT, vk TEXT); TRUNCATE bulk_rule;
    INSERT INTO bulk_rule SELECT family, clan, ${VKEY_SQL(FOLD_SQL("family"))} FROM pop.clan_rule;`);
  const r = await db.query(`UPDATE pop.person p SET clan = coalesce(
      (SELECT b.clan FROM bulk_rule b WHERE b.family = p.family LIMIT 1),
      (SELECT b.clan FROM bulk_rule b WHERE b.vk = ${VKEY_SQL("p.family_key")} LIMIT 1), p.family), clan_lat = NULL
    WHERE p.batch_id = $1 AND p.edited_at IS NULL AND NOT p.clan_edited`, [batch]);
  return r.rowCount;
}

// a new import: one batch per file
// V0.8.104: a comment on an import (what the file holds, how it was chosen), shown in Population; line breaks kept
const NOTE_MAX = 4000;
const noteOf = v => { const s = String(v ?? "").replace(/\u0000/g, "").replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").trim().slice(0, NOTE_MAX); return s || null; };
router.post("/admin/pop/batches", async (req, res) => {
  const r = await pool.query(`INSERT INTO pop.import_batch (file_name, created_by, note) VALUES ($1, $2, $3) RETURNING id`,
    [clip(req.body?.fileName, 200), req.user?.id || null, noteOf(req.body?.note)]);
  res.json({ id: r.rows[0].id });
});
router.patch("/admin/pop/batches/:id/note", async (req, res) => {
  const r = await pool.query(`UPDATE pop.import_batch SET note = $2, note_at = now(), note_by = $3 WHERE id = $1 RETURNING id, note`,
    [Number(req.params.id) || 0, noteOf(req.body?.note), req.user?.id || null]);
  if (!r.rowCount) return res.status(404).json({ error: "Import introuvable" });
  res.json(r.rows[0]);
});

// one packet of rows (at most PACKET): inserted, or updated when the source id is already there — except the persons
// corrected by hand (edited_at), kept as they are
router.post("/admin/pop/batches/:id/rows", async (req, res) => {
  const batch = Number(req.params.id);
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : null;
  if (!Number.isInteger(batch) || !rows) return res.status(400).json({ error: "Données invalides" });
  if (rows.length > PACKET) return res.status(400).json({ error: "Paquet trop gros" });
  const ok = [], seen = new Set();
  let rejected = 0;
  for (const r of rows) {
    const src = Number(String(r?.id ?? "").replace(/\u0000/g, "").trim());
    if (!Number.isSafeInteger(src) || src <= 0 || seen.has(src)) { rejected++; continue; }
    seen.add(src);
    ok.push(cleanRow(src, r));
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const b = await client.query(`SELECT id FROM pop.import_batch WHERE id = $1 FOR UPDATE`, [batch]);
    if (!b.rowCount) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Import introuvable" }); }
    let added = 0, updated = 0, kept = 0;
    if (ok.length) {
      const col = i => ok.map(x => x[i]);
      const r = await client.query(`
        INSERT INTO pop.person (src_id, full_name, first_name, father, grandfather, family, wilaya, delegation, imada, gender, death_date, batch_id)
        SELECT *, $12::int FROM unnest($1::bigint[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[],
                                       $8::text[], $9::text[], $10::char(1)[], $11::date[])
        ON CONFLICT (src_id) DO UPDATE SET full_name = EXCLUDED.full_name, first_name = EXCLUDED.first_name,
          father = EXCLUDED.father, grandfather = EXCLUDED.grandfather, family = EXCLUDED.family, wilaya = EXCLUDED.wilaya,
          delegation = EXCLUDED.delegation, imada = EXCLUDED.imada, gender = coalesce(EXCLUDED.gender, pop.person.gender), death_date = EXCLUDED.death_date,
          batch_id = EXCLUDED.batch_id, updated_at = now(), first_lat = NULL, father_lat = NULL, grandfather_lat = NULL, family_lat = NULL
        WHERE pop.person.edited_at IS NULL
        RETURNING (xmax = 0) AS inserted`,
        [...Array.from({ length: 11 }, (_, i) => col(i)), batch]);
      added = r.rows.filter(x => x.inserted).length;
      updated = r.rowCount - added;
      kept = ok.length - r.rowCount;
      // starts of family names replaced by a kept rule (e.g. « ابن … » → « بن … »), before the wider family
      for (const p of (await client.query(`SELECT prefix, repl, word FROM pop.family_prefix`)).rows)
        await client.query(`UPDATE pop.person SET family = ${PREFIX_NEW("$1", "$2")} WHERE src_id = ANY($4::bigint[]) AND edited_at IS NULL
          AND ${PREFIX_MATCH("$1", "$3")} AND ${PREFIX_NEW("$1", "$2")} <> ''`, [p.prefix, p.repl, p.word, col(0)]);
      // the file has no wider family: the family name, or the one of a rule kept by the admin (not the persons corrected by hand)
      await client.query(`UPDATE pop.person p SET clan = coalesce((SELECT r.clan FROM pop.clan_rule r WHERE r.family = p.family),
        (SELECT r.clan FROM pop.clan_rule r WHERE ${VKEY_SQL(FOLD_SQL("r.family"))} = ${VKEY_SQL("p.family_key")} LIMIT 1), p.family),
        clan_lat = NULL WHERE p.src_id = ANY($1::bigint[]) AND p.edited_at IS NULL AND NOT p.clan_edited`, [col(0)]);
    }
    await client.query(`UPDATE pop.import_batch SET rows_read = rows_read + $2, added = added + $3, updated = updated + $4,
      rejected = rejected + $5, kept = kept + $6 WHERE id = $1`, [batch, rows.length, added, updated, rejected, kept]);
    await client.query("COMMIT");
    res.json({ added, updated, rejected, kept });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally { client.release(); }
});

router.post("/admin/pop/batches/:id/finish", async (req, res) => {
  const r = await pool.query(`UPDATE pop.import_batch SET finished_at = now() WHERE id = $1
    RETURNING id, rows_read AS "rowsRead", added, updated, rejected, kept`, [Number(req.params.id) || 0]);
  if (!r.rowCount) return res.status(404).json({ error: "Import introuvable" });
  res.json(r.rows[0]);
});

// filters shared by the list and the statistics
const like = k => k.replace(/[\\%_]/g, m => "\\" + m);
function where(q, { family = true, clan = true, father = true, grandfather = true, first = true } = {}) {
  const conds = [], args = [];
  const add = (sql, v) => { args.push(v); conds.push(sql.replaceAll("$?", `$${args.length}`)); };
  if (q.delegation) add(`delegation = $?`, String(q.delegation));
  if (q.imada) add(`imada = $?`, String(q.imada));
  if (first && q.firstKey) add(`first_key = $?`, String(q.firstKey));
  // V0.8.103: a family name (or a wider family) chosen finds all its writings: shadda and short vowels, forms of alif,
  // ة / ه, ى / ي set aside (« القزّاح » = « القزاح »); key indexed (pop_person_name3, pop_person_clan_key)
  if (family && q.family) add(`family_key = $?`, fold(String(q.family)));
  if (clan && q.clan) add(`clan_key = $?`, fold(String(q.clan)));
  // V0.8.73: family name containing a word, in Arabic or in Latin, the ways of writing a letter, case and accents ignored;
  // « whole word »: the word between spaces, hyphens or apostrophes (« علي » finds « بن علي », not « العليمي »)
  // V0.8.80: « عبد » glued to the next word on both sides (« عبد الرحمان » finds « عبدالرحمان » and the reverse)
  const has = glueAbd(fold(String(q.familyHas || "").trim()).replace(/\s+/g, " ")).slice(0, 60);
  if (has) {
    const lat = FOLD_SQL("coalesce(family_lat, '')"), fk = GLUE_SQL("family_key");
    if (q.familyWord === "1") add(`(${fk} ~ $? OR ${lat} ~ $?)`, `(^|[[:space:]'-])${has.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[[:space:]'-])`);
    else add(`(${fk} LIKE $? OR ${lat} LIKE $?)`, `%${like(has)}%`);
  }
  // V0.8.66: father and grandfather without caring for the ways of writing a letter (ا / أ / إ / آ, ة / ه, ى / ي…)
  if (father && q.father) add(`${GLUE_SQL("father_key")} = $?`, glueAbd(fold(String(q.father))));
  if (grandfather && q.grandfather) add(`${GLUE_SQL("grandfather_key")} = $?`, glueAbd(fold(String(q.grandfather))));
  // V0.8.66: perimeter « Ville de Msaken » (with the imadas added by the admin) or outside it
  if (q.scope === "city") conds.push(`(coalesce(delegation, ''), imada) IN (SELECT delegation, imada FROM pop.scope_imada WHERE active)`);
  if (q.scope === "out") conds.push(`(coalesce(delegation, ''), coalesce(imada, '')) NOT IN (SELECT delegation, imada FROM pop.scope_imada WHERE active)`);
  // V0.8.93: first name, father and family name known; the homonyms of one line (same three names, ways of writing set aside)
  if (q.named === "1") conds.push(`first_key <> '' AND father_key <> '' AND family_key <> ''`);
  if (/^\d{1,15}$/.test(String(q.homonym || ""))) add(`(family_key, first_key, father_key) = (SELECT h.family_key, h.first_key, h.father_key FROM pop.person h WHERE h.src_id = $?)`, Number(q.homonym));
  if (q.inTree === "yes") conds.push(`tree_person_id IS NOT NULL`);
  if (q.inTree === "no") conds.push(`tree_person_id IS NULL`);
  if (q.clanVs === "diff") conds.push(`coalesce(clan, '') <> coalesce(family, '')`);   // wider family other than the family name
  if (q.clanVs === "same") conds.push(`coalesce(clan, '') = coalesce(family, '')`);
  if (q.gender === "M" || q.gender === "F") add(`gender = $?`, q.gender);
  if (q.gender === "none") conds.push(`gender IS NULL`);
  if (q.script === "toar") conds.push(`(${NAME_FIELDS.map(f => LATIN_SQL(f.col)).join(" OR ")})`);   // cells to write again in Arabic
  for (const w of String(q.q || "").trim().split(/\s+/).filter(Boolean).slice(0, 6)) {
    const k = fold(w);
    if (k) add(`${GLUE_SQL("search_key")} LIKE $?`, `%${like(k)}%`);
  }
  return { sql: conds.length ? `WHERE ${conds.join(" AND ")}` : "", args };
}

// ---------------------------------------------------------------------------------------------------------------
// V0.8.102 — searches of the list that can be stopped: when the browser gives a search up (new filter, « Annuler »,
// page left), the connection closes and the queries still running in PostgreSQL are cancelled (pg_cancel_backend),
// so that the 9.6 M rows are not read for nothing. A search longer than SEARCH_TIMEOUT_MS stops with a clear message.
// A connection whose query was cancelled is never given back to the pool (a late cancel could hit another query).
// ---------------------------------------------------------------------------------------------------------------
const SEARCH_TIMEOUT_MS = Number(process.env.POP_SEARCH_TIMEOUT_MS) || 60_000;   // env: tests only
const TIMEOUT_MSG = "Recherche trop longue (plus d’une minute) : précisez un filtre puis réessayez.";
// V0.8.103: name suggestions stop sooner (the typing goes on meanwhile)
const SUGGEST_TIMEOUT_MS = Number(process.env.POP_SUGGEST_TIMEOUT_MS) || 15_000;   // env: tests only
const SUGGEST_TIMEOUT_MSG = "Suggestions trop longues : tapez quelques lettres de plus ou précisez un filtre.";
function stoppable(res, timeout = SEARCH_TIMEOUT_MS) {
  const running = new Set();
  let gone = false;
  res.on("close", () => {
    if (res.writableFinished) return;
    gone = true;
    for (const pid of running) pool.query("SELECT pg_cancel_backend($1)", [pid]).catch(() => {});
  });
  const q = async (sql, args) => {
    if (gone) throw Object.assign(new Error("search given up"), { gone: true });
    // V0.8.103: a pool of its own; a search given up while it waited for a connection gives it back at once
    const c = await searchPool.connect();
    if (gone) { c.release(); throw Object.assign(new Error("search given up"), { gone: true }); }
    running.add(c.processID);
    let bad = false;
    try {
      await c.query(`SET statement_timeout = ${Number(timeout)}`);
      return await c.query(sql, args);
    } catch (e) { bad = true; throw e; }
    finally {
      running.delete(c.processID);
      if (gone || bad) c.release(true);
      else { try { await c.query("RESET statement_timeout"); c.release(); } catch { c.release(true); } }
    }
  };
  return { q, get gone() { return gone; } };
}
/** runs a search route: nothing is sent when the browser has given up; a timeout gives a clear 503 */
const search = (fn, { timeout = SEARCH_TIMEOUT_MS, message = TIMEOUT_MSG } = {}) => async (req, res) => {
  const st = stoppable(res, timeout), t0 = Date.now();
  let end = "ok";
  try { await fn(req, res, st.q); }
  catch (e) {
    if (st.gone || e.gone) { end = "abandon"; return; }
    if (e.code === "57014") { end = "timeout"; return res.status(503).json({ error: message, timeout: true }); }
    end = "erreur";
    throw e;
  } finally { noteSlow(req, Date.now() - t0, end); }
};

// ---------------------------------------------------------------------------------------------------------------
// V0.9.4 — speed of the searches (Administration → Population → ⚡ Vitesse des recherches):
// 1. the slow searches (≥ SLOW_MS) are noted: route, duration, end (ok, abandon, timeout) and the NAMES of the filters used,
//    never their values (no name of a person in the log nor in the screen);
// 2. trigram indexes (extension pg_trgm) on the very expressions of « contient » (family name, Arabic and Latin) and of the
//    general search: the planner uses them by itself; built on demand by the administrator, CONCURRENTLY (the table stays
//    usable), never at start-up (9.6 M rows: minutes); removable to free the space;
// 3. the places of the summary (the whole table grouped, the same for every filter) kept in memory until a change.
// ---------------------------------------------------------------------------------------------------------------
const SLOW_MS = Number(process.env.POP_SLOW_MS) || 2000;
const QUIET = new Set(["page", "sort", "dir", "count", "lite", "fam"]);
const slow = [];
function noteSlow(req, ms, end) {
  if (ms < SLOW_MS) return;
  const filters = Object.keys(req.query || {}).filter(k => !QUIET.has(k) && String(req.query[k] ?? "") !== "").sort();
  slow.unshift({ at: new Date().toISOString(), route: req.path.replace(/^\/admin\/pop\/?/, "") || "/", ms, end, filters });
  slow.length = Math.min(slow.length, 30);
  console.log(`[pop] recherche lente : ${req.path} ${(ms / 1000).toFixed(1)} s, ${end}${filters.length ? ` (filtres : ${filters.join(", ")})` : ""}`);
}
export const TRGM = [
  { name: "pop_person_family_trgm", expr: GLUE_SQL("family_key"), label: "Nom de famille contient (arabe)" },
  { name: "pop_person_family_lat_trgm", expr: FOLD_SQL("coalesce(family_lat, '')"), label: "Nom de famille contient (latin)" },
  { name: "pop_person_search_trgm", expr: GLUE_SQL("search_key"), label: "Recherche générale" },
];
let speedJob = null;
const speedView = () => speedJob && { kind: speedJob.kind, step: speedJob.step, running: !speedJob.finished, error: speedJob.error || null,
  startedAt: speedJob.startedAt, finishedAt: speedJob.finishedAt || null, by: speedJob.by };
async function speedState() {
  const ext = (await pool.query(`SELECT (SELECT count(*) FROM pg_available_extensions WHERE name = 'pg_trgm')::int AS available,
                                        (SELECT extversion FROM pg_extension WHERE extname = 'pg_trgm') AS installed`)).rows[0];
  const idx = new Map((await pool.query(`SELECT c.relname AS name, i.indisvalid AS valid, pg_relation_size(c.oid)::bigint AS bytes
      FROM pg_class c JOIN pg_index i ON i.indexrelid = c.oid JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'pop' AND c.relname = ANY($1::text[])`, [TRGM.map(x => x.name)])).rows.map(r => [r.name, r]));
  let progress = null;
  if (speedJob && !speedJob.finished && speedJob.pid) {
    progress = (await pool.query(`SELECT phase, blocks_done::bigint AS "blocksDone", blocks_total::bigint AS "blocksTotal", tuples_done::bigint AS "tuplesDone", tuples_total::bigint AS "tuplesTotal"
                                    FROM pg_stat_progress_create_index WHERE pid = $1`, [speedJob.pid])).rows[0] || null;
  }
  const rows = (await pool.query(`SELECT reltuples::bigint AS n, pg_relation_size('pop.person')::bigint AS bytes FROM pg_class WHERE oid = 'pop.person'::regclass`)).rows[0];
  return { ext: { available: !!ext.available, installed: ext.installed || null },
           indexes: TRGM.map(x => ({ name: x.name, label: x.label, exists: idx.has(x.name), valid: idx.get(x.name)?.valid ?? false, bytes: Number(idx.get(x.name)?.bytes || 0) })),
           table: { rows: Number(rows?.n || 0), bytes: Number(rows?.bytes || 0) }, job: speedView(), progress, slow, slowMs: SLOW_MS,
           places: placesCache ? { at: new Date(placesCache.at).toISOString() } : null };
}
function speedRun(kind, email, work) {
  if (speedJob && !speedJob.finished) throw Object.assign(new Error("Une opération sur les index de recherche est déjà en cours"), { status: 409 });
  const j = speedJob = { kind, step: "start", by: email, startedAt: new Date().toISOString(), finished: false, pid: null, client: null };
  (async () => {
    const c = j.client = await ownClient();
    try {
      j.pid = c.processID;
      await c.query(`SET statement_timeout = 0`);
      await c.query(`SET maintenance_work_mem = '${Math.max(32, Math.min(1024, Number(process.env.POP_INDEX_MEM_MB) || 128))}MB'`);
      await work(c, j);
      j.step = "done";
    } catch (e) {
      j.error = e.code === "57014" ? "Opération arrêtée" : /pg_trgm|extension/i.test(String(e.message)) && kind === "build"
        ? "L’extension pg_trgm n’est pas disponible sur ce serveur PostgreSQL : index impossibles" : String(e.message || e).slice(0, 300);
      console.error(`[pop] index de recherche (${kind}) : ${j.error}`);
    } finally {
      j.finished = true; j.finishedAt = new Date().toISOString(); j.client = null;
      await c.end().catch(() => {});
    }
  })();
  return j;
}
/** a trigram index left invalid (stopped build) is removed before building it again */
async function dropInvalid(c) {
  for (const r of (await c.query(`SELECT c.relname FROM pg_class c JOIN pg_index i ON i.indexrelid = c.oid JOIN pg_namespace n ON n.oid = c.relnamespace
                                   WHERE n.nspname = 'pop' AND c.relname = ANY($1::text[]) AND NOT i.indisvalid`, [TRGM.map(x => x.name)])).rows)
    await c.query(`DROP INDEX CONCURRENTLY IF EXISTS pop.${r.relname}`);
}
// places of the summary (V0.9.4): kept until a change made through this module (any write request below) or 6 hours
let placesCache = null;
const PLACES_TTL_MS = 6 * 3600_000;
async function placesOf(q) {
  if (placesCache && Date.now() - placesCache.at < PLACES_TTL_MS) return placesCache.rows;
  const rows = (await q(`SELECT wilaya, delegation, imada, count(*)::int n FROM pop.person GROUP BY 1, 2, 3 ORDER BY n DESC`)).rows;
  placesCache = { at: Date.now(), rows };
  return rows;
}

/** GET /api/admin/pop/search-speed — extension, indexes (size, valid), build in progress, slow searches noted */
router.get("/admin/pop/search-speed", async (_req, res) => res.json(await speedState()));
/** POST /api/admin/pop/search-speed/build — pg_trgm and the trigram indexes (202; the state says the progress) */
router.post("/admin/pop/search-speed/build", (req, res) => {
  try {
    speedRun("build", req.user?.email, async (c, j) => {
      j.step = "extension";
      await c.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm`);
      await dropInvalid(c);
      for (const x of TRGM) {
        j.step = x.name;
        await c.query(`CREATE INDEX CONCURRENTLY IF NOT EXISTS ${x.name} ON pop.person USING gin ((${x.expr}) gin_trgm_ops)`);
      }
      j.step = "analyze";
      await c.query(`ANALYZE pop.person`);
    });
    res.status(202).json({ job: speedView() });
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});
/** POST /api/admin/pop/search-speed/drop — removes the trigram indexes (space given back; searches as before) */
router.post("/admin/pop/search-speed/drop", (req, res) => {
  try {
    speedRun("drop", req.user?.email, async (c, j) => {
      for (const x of TRGM) { j.step = x.name; await c.query(`DROP INDEX CONCURRENTLY IF EXISTS pop.${x.name}`); }
    });
    res.status(202).json({ job: speedView() });
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});
/** POST /api/admin/pop/search-speed/stop — stops a build (the index left unfinished is removed at the next build) */
router.post("/admin/pop/search-speed/stop", async (_req, res) => {
  if (speedJob && !speedJob.finished && speedJob.pid) await pool.query(`SELECT pg_cancel_backend($1)`, [speedJob.pid]);
  res.json({ job: speedView() });
});

router.get("/admin/pop/summary", search(async (req, res, q) => {
  const w = where(req.query);
  // V0.9.4 fam=0 (option « Listes à jour selon les filtres » off): the most frequent family names are not computed (null)
  const noFam = req.query.fam === "0", NOFAM = Promise.resolve({ rows: null });
  // V0.8.102: lite=1 → only what depends on the filters (the places, imports and size do not: the screen keeps them)
  if (req.query.lite === "1") {
    const [total, families] = await Promise.all([
      q(`SELECT count(*)::int n, count(gender)::int g, count(death_date)::int d FROM pop.person ${w.sql}`, w.args),
      noFam ? NOFAM : q(`SELECT mode() WITHIN GROUP (ORDER BY family) AS family, count(*)::int n FROM pop.person ${w.sql} GROUP BY family_key ORDER BY n DESC, 1 LIMIT 40`, w.args),   // V0.8.103: writings of one name together
    ]);
    return res.json({ ...total.rows[0], families: families.rows, lite: true });
  }
  const [total, places, families, batches, size] = await Promise.all([
    q(`SELECT count(*)::int n, count(gender)::int g, count(death_date)::int d FROM pop.person ${w.sql}`, w.args),
    placesOf(q).then(rows => ({ rows })),                                   // V0.9.4 kept in memory
    noFam ? NOFAM : q(`SELECT mode() WITHIN GROUP (ORDER BY family) AS family, count(*)::int n FROM pop.person ${w.sql} GROUP BY family_key ORDER BY n DESC, 1 LIMIT 40`, w.args),   // V0.8.103: writings of one name together
    q(`SELECT id, file_name AS "fileName", created_at AS "createdAt", finished_at AS "finishedAt", rows_read AS "rowsRead",
      added, updated, rejected, kept, note, note_at AS "noteAt" FROM pop.import_batch ORDER BY id DESC LIMIT 10`),
    q(`SELECT pg_total_relation_size('pop.person')::bigint AS bytes`),
  ]);
  res.json({ ...total.rows[0], all: places.rows.reduce((s, r) => s + r.n, 0), places: places.rows, families: families.rows,
    batches: batches.rows, bytes: Number(size.rows[0].bytes) });
}));

const COLS = `src_id AS "srcId", full_name AS "fullName", first_name AS "first", father, grandfather, family, wilaya,
  delegation, imada, gender, to_char(death_date, 'YYYY-MM-DD') AS "deathDate", edited_at AS "editedAt", lat_edited AS "latEdited",
  first_lat AS "firstLat", father_lat AS "fatherLat", grandfather_lat AS "grandfatherLat", family_lat AS "familyLat",
  clan, clan_lat AS "clanLat", clan_edited AS "clanEdited", tree_person_id AS "treePersonId", tree_link_batch_id IS NOT NULL AS "linkMade",
  (SELECT f.slug FROM tree.family_person fp JOIN tree.family f ON f.id = fp.family_id WHERE fp.person_id = pop.person.tree_person_id LIMIT 1) AS "treeSlug",
  (SELECT coalesce(f.name_lat, f.name_ar, f.slug) FROM tree.family_person fp JOIN tree.family f ON f.id = fp.family_id
    WHERE fp.person_id = pop.person.tree_person_id LIMIT 1) AS "treeName"`;   // V0.8.62: the tree it was really added to
const TREE_LEVELS = ["found", "probable", "tree", "none"];
const withScripts = p => ({ ...p, scripts: Object.fromEntries(NAME_FIELDS.map(f => [f.key, script(p[f.key])])) });

// sort by a column (header clicked): names compared as in the search (forms of alif, ta marbuta…), empty values last
// in both directions; ties by first name, then father, then the order of the source
const SORT = {
  fullName: FOLD_SQL("nullif(full_name, '')"), first: "nullif(first_key, '')", father: FOLD_SQL("nullif(father, '')"),
  grandfather: FOLD_SQL("nullif(grandfather, '')"), family: "nullif(family_key, '')", clan: "nullif(clan_key, '')",
  imada: FOLD_SQL("nullif(imada, '')"), gender: "CASE gender WHEN 'M' THEN 0 WHEN 'F' THEN 1 END", death: "death_date",
};
function orderBy(q) {
  const dir = q.dir === "desc" ? "DESC" : "ASC";
  const e = SORT[q.sort];
  if (!e) return `src_id ${dir}`;
  const ties = ["family", "clan", "imada"].includes(q.sort) ? `, first_key, ${SORT.father} NULLS LAST` : "";
  return `${e} ${dir} NULLS LAST${ties}, src_id`;
}
/** V0.8.93 — for some lines (a page, at most a few hundred): how many lines of the whole population have the same first name,
 * father and family name (index pop_person_name3); null when one of the three is missing */
async function occurrences(srcIds) {
  if (!srcIds.length) return new Map();
  const r = await pool.query(`SELECT p.src_id AS id, (SELECT count(*) FROM pop.person o WHERE o.family_key = p.family_key AND o.first_key = p.first_key
      AND o.father_key = p.father_key)::int AS n FROM pop.person p WHERE p.src_id = ANY($1::bigint[]) AND p.first_key <> '' AND p.father_key <> '' AND p.family_key <> ''`, [srcIds]);
  return new Map(r.rows.map(x => [String(x.id), x.n]));
}
/** V0.8.102 — the total of the list for these filters, asked apart from the rows (the rows show first) */
router.get("/admin/pop/persons/count", search(async (req, res, q) => {
  const w = where(req.query);
  res.json({ total: (await q(`SELECT count(*)::int n FROM pop.person ${w.sql}`, w.args)).rows[0].n });
}));

router.get("/admin/pop/persons", search(async (req, res, q) => {
  const w = where(req.query);
  const size = 50, page = Math.max(1, Math.min(100000, Number(req.query.page) || 1));
  const order = orderBy(req.query);
  const tree = TREE_LEVELS.includes(req.query.tree) ? req.query.tree : "";
  if (tree) {
    // the family trees are looked up for every person of the filters, then the page is cut
    const all = (await q(`SELECT ${COLS} FROM pop.person ${w.sql} ORDER BY ${order}`, w.args)).rows;
    const st = await treeStatus(all);
    const keep = all.map((p, i) => ({ ...p, tree: st[i] })).filter(p => p.tree.level === tree);
    const cut = keep.slice((page - 1) * size, page * size), occ = await occurrences(cut.map(p => p.srcId));
    return res.json({ persons: cut.map(p => withScripts({ ...p, occ: occ.get(String(p.srcId)) ?? null })), total: keep.length, page, size });
  }
  // V0.8.102: count=0 → the rows only (the screen asks the total apart, or keeps it when only the page or the sort changed)
  const noCount = req.query.count === "0";
  const [rows, n] = await Promise.all([
    q(`SELECT ${COLS} FROM pop.person ${w.sql} ORDER BY ${order} LIMIT ${size} OFFSET ${(page - 1) * size}`, w.args),
    noCount ? null : q(`SELECT count(*)::int n FROM pop.person ${w.sql}`, w.args),
  ]);
  const [st, occ] = await Promise.all([treeStatus(rows.rows), occurrences(rows.rows.map(p => p.srcId))]);
  res.json({ persons: rows.rows.map((p, i) => withScripts({ ...p, tree: st[i], occ: occ.get(String(p.srcId)) ?? null })), total: n ? n.rows[0].n : null, page, size });
}));

// script of the name cells: Arabic, Latin, mixed, empty (by column), and the Latin already written
// V0.9.8 — the scripts of the names (whole table: more than a minute on 9.6 M persons) kept until a change of the population
let scriptsCache = null;
router.get("/admin/pop/scripts", async (_req, res) => {
  if (scriptsCache && Date.now() - scriptsCache.at < PLACES_TTL_MS) return res.json(scriptsCache.data);
  const stamp = scriptsCache;
  const cnt = c => `count(*) FILTER (WHERE coalesce(${c}, '') = '')::int AS "${c}:empty",
    count(*) FILTER (WHERE ${c} ~ '[\\u0600-\\u06FF]' AND NOT ${LATIN_SQL(c)})::int AS "${c}:ar",
    count(*) FILTER (WHERE ${LATIN_SQL(c)} AND NOT ${c} ~ '[\\u0600-\\u06FF]')::int AS "${c}:lat",
    count(*) FILTER (WHERE ${LATIN_SQL(c)} AND ${c} ~ '[\\u0600-\\u06FF]')::int AS "${c}:mixed"`;
  const r = (await pool.query(`SELECT ${NAME_FIELDS.map(f => cnt(f.col)).join(", ")},
    count(*) FILTER (WHERE ${NAME_FIELDS.map(f => `${f.lat} IS NOT NULL`).join(" OR ")})::int AS "withLatin",
    count(*) FILTER (WHERE lat_edited)::int AS "latEdited",
    count(*) FILTER (WHERE ${NAME_FIELDS.map(f => LATIN_SQL(f.col)).join(" OR ")})::int AS "toArabic" FROM pop.person`)).rows[0];
  const fields = Object.fromEntries(NAME_FIELDS.map(f => [f.key, Object.fromEntries(["ar", "lat", "mixed", "empty"].map(k => [k, r[`${f.col}:${k}`]]))]));
  const data = { fields, withLatin: r.withLatin, latEdited: r.latEdited, toArabic: r.toArabic };
  if (scriptsCache === stamp) scriptsCache = { at: Date.now(), data };   // not kept when the population changed meanwhile
  res.json(data);
});

// Arabic → Latin for the cells in Arabic (the cells in Latin are left for the admin to write again in Arabic)
router.post("/admin/pop/transliterate", async (_req, res) => res.json(await transliterateAll()));

// the cells to write again in Arabic, with the proposals of the dictionaries
router.get("/admin/pop/to-arabic", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  res.json(await toArabicList({ page, field: NAME_FIELDS.some(f => f.key === req.query.field) ? req.query.field : "" }));
});
// Arabic written for some cells (a proposal accepted, or typed by the admin): only Arabic is accepted
async function writeArabic(items, user) {
  let done = 0;
  for (const it of items.slice(0, 5000)) {
    const f = NAME_FIELDS.find(x => x.key === it?.field), v = clip(it?.value);
    if (!f || !v || script(v) !== "ar") continue;
    const r = await pool.query(`UPDATE pop.person SET ${f.col} = $2, ${f.lat} = CASE WHEN lat_edited THEN ${f.lat} ELSE $3 END,
      edited_at = now(), edited_by = $4, updated_at = now() WHERE src_id = $1 AND ${LATIN_SQL(f.col)}`,
      [Number(it.srcId) || 0, v, await latinOf(v, f.key === "first" ? undefined : "M"), user]);
    done += r.rowCount;
  }
  return done;
}
router.post("/admin/pop/to-arabic", async (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : null;
  if (!items) return res.status(400).json({ error: "Données invalides" });
  res.json({ done: await writeArabic(items, req.user?.id || null) });
});
// every proposal accepted at once (one column, or all)
router.post("/admin/pop/to-arabic/all", async (req, res) => {
  const field = NAME_FIELDS.some(f => f.key === req.body?.field) ? req.body.field : "";
  const list = await toArabicList({ page: 1, size: 1e9, field });
  const items = list.items.filter(x => x.proposal).map(x => ({ srcId: x.srcId, field: x.field, value: x.proposal }));
  res.json({ done: await writeArabic(items, req.user?.id || null) });
});

// family names for the picker: most frequent first, narrowed letter by letter (names starting with the letters typed
// first, then names containing them, e.g. after « ال »); the other filters (imada, sex, search) apply
// ---------------------------------------------------------------------------------------------------------------
// V0.8.103 — name suggestions (family name, wider family, father, grandfather, first name). Without any other filter
// they are read from pop.name_count, the names already counted (a few hundred thousand rows instead of 9.6 M persons).
// A statement trigger on pop.person moves the sequence pop.name_gen at each change of a name (import, cleanup,
// correction, erase); the counts are then counted again in the background, on a connection of their own, at most once a
// minute and only when a suggestion is asked. Meanwhile the previous counts are served (« stale »). With other filters,
// or before the first counting, the persons are read directly, in a search that stops (browser gone, 15 s at most).
// ---------------------------------------------------------------------------------------------------------------
export const NAME_KINDS = {
  family: { key: "family_key", name: "mode() WITHIN GROUP (ORDER BY family)", group: "family_key" },   // the writings of one name together
  clan: { key: "clan_key", name: "mode() WITHIN GROUP (ORDER BY clan)", group: "clan_key" },
  father: { key: "father_key", name: "mode() WITHIN GROUP (ORDER BY father)", group: "father_key" },
  grandfather: { key: "grandfather_key", name: "mode() WITHIN GROUP (ORDER BY grandfather)", group: "grandfather_key" },
  first: { key: "first_key", name: "mode() WITHIN GROUP (ORDER BY first_name)", group: "first_key" },
};
export async function migrateNameCounts() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS pop.name_count (
      kind TEXT NOT NULL,
      key  TEXT NOT NULL,
      name TEXT,
      n    INT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS pop_name_count_top ON pop.name_count (kind, n DESC);
    CREATE TABLE IF NOT EXISTS pop.name_count_state (
      id         INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      built_gen  BIGINT,
      built_at   TIMESTAMPTZ,
      ms         INT
    );
    CREATE SEQUENCE IF NOT EXISTS pop.name_gen;
    CREATE OR REPLACE FUNCTION pop.name_touch() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN PERFORM nextval('pop.name_gen'); RETURN NULL; END $$;
  `);
  const has = (await pool.query(`SELECT 1 FROM pg_trigger WHERE tgname = 'pop_person_name_touch' AND tgrelid = 'pop.person'::regclass`)).rowCount;
  if (!has) await pool.query(`CREATE TRIGGER pop_person_name_touch
    AFTER INSERT OR DELETE OR TRUNCATE OR UPDATE OF family, clan, father, grandfather, first_name ON pop.person
    FOR EACH STATEMENT EXECUTE FUNCTION pop.name_touch()`);
}
const REBUILD_EVERY_MS = Number(process.env.POP_NAMES_REBUILD_MS) || 60_000;   // env: tests only
const names = { running: null, lastStart: 0 };
const genNow = async () => Number((await pool.query(`SELECT CASE WHEN is_called THEN last_value ELSE 0 END AS g FROM pop.name_gen`)).rows[0].g);
/** the state of the counts: built (a first counting done), stale (a name changed since), running */
export async function nameCountState() {
  const st = (await pool.query(`SELECT built_gen, built_at, ms FROM pop.name_count_state WHERE id = 1`)).rows[0];
  const gen = await genNow();
  return { built: st?.built_gen != null, stale: st?.built_gen == null || Number(st.built_gen) !== gen,
    builtAt: st?.built_at || null, ms: st?.ms ?? null, running: Boolean(names.running) };
}
/** counts the names again (one transaction: the suggestions keep the previous counts until it ends) */
export function rebuildNameCounts({ force = false } = {}) {
  if (names.running) return names.running;
  if (!force && Date.now() - names.lastStart < REBUILD_EVERY_MS) return null;
  names.lastStart = Date.now();
  names.running = (async () => {
    const c = await ownClient();
    const t0 = Date.now();
    try {
      const gen = Number((await c.query(`SELECT CASE WHEN is_called THEN last_value ELSE 0 END AS g FROM pop.name_gen`)).rows[0].g);
      await c.query("BEGIN");
      await c.query("DELETE FROM pop.name_count");
      for (const [kind, k] of Object.entries(NAME_KINDS))
        await c.query(`INSERT INTO pop.name_count (kind, key, name, n)
          SELECT $1, ${k.key}, ${k.name}, count(*)::int FROM pop.person GROUP BY ${k.group}`, [kind]);
      await c.query(`INSERT INTO pop.name_count_state (id, built_gen, built_at, ms) VALUES (1, $1, now(), $2)
        ON CONFLICT (id) DO UPDATE SET built_gen = $1, built_at = now(), ms = $2`, [gen, Date.now() - t0]);
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK").catch(() => {});
      console.error(`[pop] comptage des noms : ${String(e.message || e).slice(0, 200)}`);
    } finally {
      await c.end().catch(() => {});
      names.running = null;
    }
  })();
  return names.running;
}

router.get("/admin/pop/families", search(async (req, res, q) => {
  const of = ["clan", "father", "grandfather", "first"].includes(req.query.of) ? req.query.of : "family";
  const w = where(req.query, { [of]: false });
  let k = fold(String(req.query.prefix || "").trim().slice(0, 60));
  if (of === "first") k = k.replace(/\s+/g, "");
  const LIMIT = 30;
  // no other filter: the names already counted
  if (!w.sql) {
    const st = await nameCountState();
    if (st.stale) rebuildNameCounts();
    if (st.built) {
      const args = [of];
      let match = "", rank = "";
      if (k) { args.push(`${like(k)}%`, `%${like(k)}%`); match = " AND key LIKE $3"; rank = "CASE WHEN key LIKE $2 THEN 0 ELSE 1 END, "; }
      const r = await q(`SELECT key, name AS family, n FROM pop.name_count WHERE kind = $1${match}
        ORDER BY ${rank}n DESC, name NULLS LAST LIMIT ${LIMIT + 1}`, args);
      return res.json({ families: r.rows.slice(0, LIMIT), complete: r.rows.length <= LIMIT, source: "counts",
        stale: st.stale, countedAt: st.builtAt });
    }
  }
  // other filters (or no counting yet): the persons read directly
  const K = NAME_KINDS[of];
  const args = [...w.args];
  let match = "", rank = "0";
  if (k) {
    args.push(`${like(k)}%`, `%${like(k)}%`);
    const a = args.length - 1, b = args.length;
    match = `${w.sql ? " AND" : " WHERE"} ${K.key} LIKE $${b}`;
    rank = `CASE WHEN ${K.key} LIKE $${a} THEN 0 ELSE 1 END`;
  }
  // the writings of one name grouped, shown with the most frequent one (V0.8.64 / V0.8.66; family name and wider family V0.8.103)
  const r = await q(`SELECT ${K.key} AS key, ${K.name} AS family, count(*)::int n, min(${rank}) AS r
    FROM pop.person ${w.sql}${match} GROUP BY ${K.group} ORDER BY r, n DESC, 2 NULLS LAST LIMIT ${LIMIT + 1}`, args);
  res.json({ families: r.rows.slice(0, LIMIT).map(({ key, family, n }) => ({ key, family, n })), complete: r.rows.length <= LIMIT, source: "live" });
}, { timeout: SUGGEST_TIMEOUT_MS, message: SUGGEST_TIMEOUT_MSG }));

// a person corrected by hand: kept as it is when the same file is imported again
const EDIT = { fullName: ["full_name", 400], first: ["first_name", 200], father: ["father", 200], grandfather: ["grandfather", 200],
  family: ["family", 200], clan: ["clan", 200], wilaya: ["wilaya", 100], delegation: ["delegation", 100], imada: ["imada", 100] };
const EDIT_LAT = { firstLat: "first_lat", fatherLat: "father_lat", grandfatherLat: "grandfather_lat", familyLat: "family_lat", clanLat: "clan_lat" };
router.patch("/admin/pop/persons/:srcId", async (req, res) => {
  const src = Number(req.params.srcId), b = req.body || {};
  if (!Number.isSafeInteger(src)) return res.status(400).json({ error: "Données invalides" });
  const sets = [], args = [src];
  const put = (col, v) => { args.push(v); sets.push(`${col} = $${args.length}`); };
  for (const [k, [col, n]] of Object.entries(EDIT)) if (k in b) put(col, clip(b[k], n));
  if ("gender" in b) put("gender", sex(b.gender));
  if ("deathDate" in b) {
    const d = day(b.deathDate);
    if (b.deathDate && !d) return res.status(400).json({ error: "Date non reconnue" });
    put("death_date", d);
  }
  // Latin written by hand: kept from then on (never replaced by the transliteration)
  const latHand = Object.keys(EDIT_LAT).some(k => k in b);
  for (const [k, col] of Object.entries(EDIT_LAT)) if (k in b) put(col, clip(b[k]));
  if (latHand) sets.push("lat_edited = true");
  // an Arabic name changed, Latin not written by hand: its Latin follows
  for (const f of NAME_FIELDS) {
    const k = f.key;
    if (k in b && !(`${k}Lat` in b)) {
      const v = clip(b[k]);
      args.push(await latinOf(v, k === "first" ? sex(b.gender) || undefined : "M"));
      sets.push(`${f.lat} = CASE WHEN lat_edited THEN ${f.lat} ELSE $${args.length} END`);
    }
  }
  if (!sets.length) return res.status(400).json({ error: "Données invalides" });
  const before = (await pool.query(`SELECT gender, family, clan, clan_edited FROM pop.person WHERE src_id = $1`, [src])).rows[0];
  const sexChanged = before && "gender" in b && (sex(b.gender) || null) !== (before.gender || null);
  if (sexChanged) sets.push("gender_edited = true");
  const familyChanged = before && "family" in b && (clip(b.family) || null) !== (before.family || null);
  if (familyChanged) sets.push("family_edited = true");
  const clanChanged = before && "clan" in b && (clip(b.clan) || null) !== (before.clan || null);
  if (clanChanged) sets.push("clan_edited = true");
  // the wider family still equal to the family name follows it (not when set by hand)
  if (familyChanged && !("clan" in b) && !before.clan_edited && (before.clan || null) === (before.family || null)) {
    const fam = clip(b.family);
    const ruled = fam && await ruleOf(fam);
    put("clan", ruled || fam);
    args.push("familyLat" in b && !ruled ? clip(b.familyLat) : await latinOf(ruled || fam, "M"));
    sets.push(`clan_lat = CASE WHEN lat_edited AND NOT $${args.length + 1} THEN clan_lat ELSE $${args.length} END`);
    args.push("familyLat" in b);
  }
  put("edited_by", req.user?.id || null);
  const r = await pool.query(`UPDATE pop.person SET ${sets.join(", ")}, edited_at = now(), updated_at = now() WHERE src_id = $1
    RETURNING ${COLS}`, args);
  if (!r.rowCount) return res.status(404).json({ error: "Personne introuvable" });
  const [tree] = await treeStatus(r.rows);
  const out = withScripts({ ...r.rows[0], tree });
  if (sexChanged && out.gender) out.sameFirst = await sameFirst(src);
  if (familyChanged && before.family && out.family) {
    // proposed also when nobody else carries the original: the correction can still be kept for a later import
    const x = (await pool.query(`SELECT (SELECT count(*) FROM pop.person WHERE family = $1 AND NOT family_edited)::int AS n,
      EXISTS (SELECT 1 FROM pop.family_fix WHERE original = $1 AND final = $2) AS kept`, [before.family, out.family])).rows[0];
    out.sameFamily = { original: before.family, final: out.family, count: x.n, kept: x.kept };
  }
  if (clanChanged && out.family && out.clan) out.sameClan = { srcId: src, ...(await sameClan(out.family, out.clan)) };
  res.json(out);
});

// ---------- sex from the first name ----------
const KEY_SQL = c => `replace(${FOLD_SQL(`coalesce(${c}, '')`)}, ' ', '')`;
/** The persons without sex who carry the same first name as this one (and those with the other sex) */
async function sameFirst(src) {
  const r = (await pool.query(`SELECT p.first_name AS first, p.gender,
      (SELECT count(*) FROM pop.person o WHERE o.first_key = p.first_key AND o.gender IS NULL AND NOT o.gender_edited)::int AS missing,
      (SELECT count(*) FROM pop.person o WHERE o.first_key = p.first_key AND o.gender IS NOT NULL AND o.gender <> p.gender)::int AS opposite,
      EXISTS (SELECT 1 FROM pop.gender_rule r WHERE r.first_key = p.first_key AND r.gender = p.gender) AS ruled
    FROM pop.person p WHERE p.src_id = $1 AND p.first_key <> ''`, [src])).rows[0];
  return r && { srcId: src, ...r };
}
// counts of the known sexes by first name (population list and family trees), with a spelling to show
const KNOWN = `
  WITH k AS (
    SELECT first_key AS key, first_name AS first, gender FROM pop.person WHERE gender IS NOT NULL AND first_key <> ''
    UNION ALL SELECT ${KEY_SQL("first_name_ar")}, first_name_ar, gender FROM tree.person WHERE gender IS NOT NULL AND coalesce(first_name_ar, '') <> ''
  ) SELECT key, min(first) AS first, count(*) FILTER (WHERE gender = 'M')::int AS m, count(*) FILTER (WHERE gender = 'F')::int AS f FROM k GROUP BY key`;
const MISSING = `SELECT first_key AS key, count(*)::int AS missing FROM pop.person WHERE gender IS NULL AND NOT gender_edited AND first_key <> '' GROUP BY first_key`;
export const MIN_CASES = 3;

router.get("/admin/pop/gender", async (req, res) => {
  const q = fold(String(req.query.q || "")).replace(/ /g, "");
  const [rules, cand, totals] = await Promise.all([
    pool.query(`WITH miss AS (${MISSING}), opp AS (SELECT p.first_key AS key, r.id, count(*)::int AS n FROM pop.person p JOIN pop.gender_rule r
        ON r.first_key = p.first_key AND p.gender IS NOT NULL AND p.gender <> r.gender GROUP BY 1, 2)
      SELECT r.id, r.first, r.gender, r.source, coalesce(miss.missing, 0) AS missing, coalesce(opp.n, 0) AS opposite
        FROM pop.gender_rule r LEFT JOIN miss ON miss.key = r.first_key LEFT JOIN opp ON opp.id = r.id
       WHERE $1 = '' OR r.first_key LIKE '%' || $1 || '%'
       ORDER BY missing DESC, r.first LIMIT 200`, [q]),
    pool.query(`WITH c AS (${KNOWN}), miss AS (${MISSING})
      SELECT c.first, c.m, c.f, coalesce(miss.missing, 0) AS missing,
             CASE WHEN c.m > 0 AND c.f > 0 THEN 'ambiguous' WHEN c.m + c.f < ${MIN_CASES} THEN 'rare' ELSE 'clear' END AS kind
        FROM c LEFT JOIN miss ON miss.key = c.key
       WHERE NOT EXISTS (SELECT 1 FROM pop.gender_rule r WHERE r.first_key = c.key)
       ORDER BY missing DESC, c.m + c.f DESC`),
    pool.query(`WITH miss AS (${MISSING}) SELECT
        (SELECT count(*) FROM pop.person WHERE gender IS NULL)::int AS "noSex",
        (SELECT coalesce(sum(miss.missing), 0) FROM miss JOIN pop.gender_rule r ON r.first_key = miss.key)::int AS covered,
        (SELECT count(*) FROM pop.gender_rule)::int AS rules`),
  ]);
  const by = kind => cand.rows.filter(x => x.kind === kind);
  const clear = by("clear"), ambiguous = by("ambiguous");
  res.json({ ...totals.rows[0], rulesList: rules.rows,
    clear: { count: clear.length, missing: clear.reduce((s, x) => s + x.missing, 0), list: clear.slice(0, 100) },
    ambiguous: { count: ambiguous.length, missing: ambiguous.reduce((s, x) => s + x.missing, 0), list: ambiguous.slice(0, 100) },
    rare: by("rare").length });
});
// keep as rules every first name whose known sex is always the same (at least MIN_CASES persons)
// first names of the persons still without sex, grouped by their folded key (ways of writing put together), most
// frequent first; the known sexes of that first name (list and trees) and the rule kept help to decide
router.get("/admin/pop/gender/missing", async (req, res) => {
  const q = fold(String(req.query.q || "")).replace(/ /g, "");
  const size = 50, page = Math.max(1, Math.min(1000, Number(req.query.page) || 1));
  const args = [q];
  const r = await pool.query(`WITH miss AS (
      SELECT first_key AS key, count(*)::int AS missing
        FROM pop.person WHERE gender IS NULL AND NOT gender_edited AND first_key <> ''
         AND ($1 = '' OR first_key LIKE '%' || $1 || '%') GROUP BY first_key),
    known AS (${KNOWN})
    SELECT miss.key, miss.missing, coalesce(known.m, 0) AS m, coalesce(known.f, 0) AS f, r.gender AS rule,
           count(*) OVER ()::int AS names, sum(miss.missing) OVER ()::int AS persons
      FROM miss LEFT JOIN known ON known.key = miss.key LEFT JOIN pop.gender_rule r ON r.first_key = miss.key
     ORDER BY CASE WHEN miss.key LIKE $1 || '%' THEN 0 ELSE 1 END, miss.missing DESC, miss.key
     LIMIT ${size} OFFSET ${(page - 1) * size}`, args);
  const top = r.rows[0];
  // the most frequent spelling first
  const items = r.rows.map(({ names, persons, ...x }) => x);
  if (items.length) {
    const sp = (await pool.query(`SELECT first_key AS key, first_name, count(*)::int AS n FROM pop.person
      WHERE first_key = ANY($1::text[]) AND gender IS NULL AND NOT gender_edited GROUP BY 1, 2 ORDER BY n DESC`, [items.map(x => x.key)])).rows;
    for (const x of items) x.spellings = sp.filter(s => s.key === x.key).slice(0, 6).map(s => ({ first: s.first_name, n: s.n }));
  }
  res.json({ names: top?.names || 0, persons: top?.persons || 0, page, size, items });
});
// one sex given at once to every person without sex of these first names (not those set by hand); the rule kept on demand
router.post("/admin/pop/gender/bulk", async (req, res) => {
  const g = sex(req.body?.gender);
  const keys = (Array.isArray(req.body?.keys) ? req.body.keys : []).map(k => String(k || "")).filter(Boolean).slice(0, 2000);
  if (!g || !keys.length) return res.status(400).json({ error: "Données invalides" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const r = await client.query(`UPDATE pop.person SET gender = $2, updated_at = now()
      WHERE first_key = ANY($1::text[]) AND gender IS NULL AND NOT gender_edited`, [keys, g]);
    let kept = 0;
    if (req.body?.keep) {
      const k = await client.query(`INSERT INTO pop.gender_rule (first_key, first, gender, source, created_by)
        SELECT DISTINCT ON (first_key) first_key, first_name, $2, 'admin', $3 FROM (
          SELECT first_key, first_name, count(*) n FROM pop.person WHERE first_key = ANY($1::text[]) GROUP BY 1, 2) s
         ORDER BY first_key, n DESC
        ON CONFLICT (first_key) DO UPDATE SET gender = EXCLUDED.gender, source = 'admin', updated_at = now()`, [keys, g, req.user?.id || null]);
      kept = k.rowCount;
    }
    await client.query("COMMIT");
    res.json({ done: r.rowCount, kept });
  } catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; } finally { client.release(); }
});
router.post("/admin/pop/gender/learn", async (req, res) => {
  const r = await pool.query(`WITH c AS (${KNOWN})
    INSERT INTO pop.gender_rule (first_key, first, gender, source, created_by)
    SELECT key, first, CASE WHEN m > 0 THEN 'M' ELSE 'F' END, 'learned', $1 FROM c
     WHERE key <> '' AND (m = 0 OR f = 0) AND m + f >= ${MIN_CASES}
    ON CONFLICT (first_key) DO NOTHING`, [req.user?.id || null]);
  res.json({ added: r.rowCount });
});
router.post("/admin/pop/gender/rules", async (req, res) => {
  const first = clip(req.body?.first), g = sex(req.body?.gender);
  const key = fold(first || "").replace(/ /g, "");
  if (!key || !g) return res.status(400).json({ error: "Données invalides" });
  await pool.query(`INSERT INTO pop.gender_rule (first_key, first, gender, source, created_by) VALUES ($1, $2, $3, 'admin', $4)
    ON CONFLICT (first_key) DO UPDATE SET gender = EXCLUDED.gender, source = 'admin', updated_at = now()`, [key, first, g, req.user?.id || null]);
  res.json({ ok: true });
});
router.patch("/admin/pop/gender/rules/:id", async (req, res) => {
  const g = sex(req.body?.gender);
  if (!g) return res.status(400).json({ error: "Données invalides" });
  const r = await pool.query(`UPDATE pop.gender_rule SET gender = $2, source = 'admin', updated_at = now() WHERE id = $1`, [Number(req.params.id) || 0, g]);
  if (!r.rowCount) return res.status(404).json({ error: "Règle introuvable" });
  res.json({ ok: true });
});
router.delete("/admin/pop/gender/rules/:id", async (req, res) => {
  const r = await pool.query(`DELETE FROM pop.gender_rule WHERE id = $1`, [Number(req.params.id) || 0]);
  if (!r.rowCount) return res.status(404).json({ error: "Règle introuvable" });
  res.json({ ok: true });
});
// the sex of the rules given to the persons without sex (some rules, or all); a sex set by hand is never touched
router.post("/admin/pop/gender/apply", async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Number.isInteger) : null;
  const r = await pool.query(`UPDATE pop.person p SET gender = r.gender, updated_at = now() FROM pop.gender_rule r
    WHERE p.first_key = r.first_key AND p.gender IS NULL AND NOT p.gender_edited ${ids ? "AND r.id = ANY($1::int[])" : ""}`, ids ? [ids] : []);
  res.json({ done: r.rowCount });
});
// after a sex set by hand: the same sex for the persons without sex who carry the same first name (and the rule kept)
router.post("/admin/pop/gender/same", async (req, res) => {
  const src = Number(req.body?.srcId);
  const p = (await pool.query(`SELECT first_key, first_name, gender FROM pop.person WHERE src_id = $1`, [src])).rows[0];
  if (!p?.gender || !p.first_key) return res.status(400).json({ error: "Données invalides" });
  const r = await pool.query(`UPDATE pop.person SET gender = $2, updated_at = now() WHERE first_key = $1 AND gender IS NULL AND NOT gender_edited`,
    [p.first_key, p.gender]);
  if (req.body?.keep) await pool.query(`INSERT INTO pop.gender_rule (first_key, first, gender, source, created_by) VALUES ($1, $2, $3, 'admin', $4)
    ON CONFLICT (first_key) DO UPDATE SET gender = EXCLUDED.gender, source = 'admin', updated_at = now()`, [p.first_key, p.first_name, p.gender, req.user?.id || null]);
  res.json({ done: r.rowCount });
});

// ---------- wider family (« grande famille »): a branch of a larger family, e.g. « باية الشطي » of « الشطي » ----------
/** The others of the same family name whose wider family is not yet this one (not those set by hand) */
// V0.8.80: the same for the other writings of that family name (variantKey); the persons counted, the writings named
async function sameClan(family, clan) {
  const fams = await variantsOf(family);
  return (await pool.query(`SELECT $1::text AS family, $2::text AS clan, $3::text[] AS variants,
      (SELECT count(*) FROM pop.person WHERE family = ANY($3) AND NOT clan_edited AND clan IS DISTINCT FROM $2)::int AS count,
      (SELECT count(*) FROM pop.clan_rule WHERE family = ANY($3) AND clan = $2) = cardinality($3) AS kept`, [family, clan, fams])).rows[0];
}
/** the family names written in another way than « family » (itself first) */
// (the distinct family names read once, compared in JavaScript: a few thousand names, no scan of every person per name)
const familyNames = async () => (await pool.query(`SELECT DISTINCT family FROM pop.person WHERE coalesce(family, '') <> ''`)).rows.map(x => x.family);
async function variantsOf(family, names) {
  const k = variantKey(family);
  return [family, ...(names || await familyNames()).filter(f => f !== family && variantKey(f) === k).sort()];
}
/** the wider family kept for a family name, or for another writing of it */
async function ruleOf(family) {
  return (await pool.query(`SELECT clan FROM pop.clan_rule r WHERE r.family = $1 OR ${VKEY_SQL(FOLD_SQL("r.family"))} = $2
    ORDER BY (r.family = $1) DESC LIMIT 1`, [family, variantKey(family)])).rows[0]?.clan;
}
/** « family » belongs to the wider family « clan »: every person of that family name (not those set by hand) */
async function setClan(family, clan) {
  const lat = await latinOf(clan, "M");
  const r = await pool.query(`UPDATE pop.person SET clan = $2, clan_lat = CASE WHEN lat_edited THEN clan_lat ELSE $3 END, updated_at = now()
    WHERE family = $1 AND NOT clan_edited AND clan IS DISTINCT FROM $2`, [family, clan, lat]);
  return r.rowCount;
}
async function keepClan(family, clan, user) {
  await pool.query(`INSERT INTO pop.clan_rule (family, clan, created_by) VALUES ($1, $2, $3)
    ON CONFLICT (family) DO UPDATE SET clan = EXCLUDED.clan, updated_at = now()`, [family, clan, user]);
}
const clanPair = b => {
  const family = clip(b?.family), clan = clip(b?.clan);
  return family && clan ? { family, clan } : null;
};
router.post("/admin/pop/clans/apply", async (req, res) => {
  const p = clanPair(req.body);
  if (!p) return res.status(400).json({ error: "Données invalides" });
  const fams = await variantsOf(p.family);   // V0.8.80: every writing of the name
  let done = 0;
  for (const f of fams) {
    done += await setClan(f, p.clan);
    if (req.body.keep !== false) await keepClan(f, p.clan, req.user?.id || null);
  }
  res.json({ done, kept: req.body.keep !== false, variants: fams.slice(1) });
});
// several proposals accepted at once (each one kept as a rule, for the next imports)
router.post("/admin/pop/clans/apply-all", async (req, res) => {
  const items = (Array.isArray(req.body?.items) ? req.body.items : []).slice(0, 2000).map(clanPair).filter(Boolean);
  let done = 0;
  const seen = new Set(), names = await familyNames();
  for (const p of items) for (const f of await variantsOf(p.family, names)) {
    if (seen.has(f)) continue;
    seen.add(f);
    done += await setClan(f, p.clan); await keepClan(f, p.clan, req.user?.id || null);
  }
  res.json({ done, families: seen.size });
});

// proposals: a family name made of several words, one part of which is itself a family name of the list
// (Arabic compared without « ال », Latin without « el / ben »); the longest part wins, then the most frequent family
router.get("/admin/pop/clans/proposals", async (_req, res) => {
  const fams = (await pool.query(`SELECT family, max(family_lat) AS lat, count(*)::int AS n,
      count(*) FILTER (WHERE NOT clan_edited AND clan IS NOT DISTINCT FROM family)::int AS free
    FROM pop.person WHERE coalesce(family, '') <> '' GROUP BY family`)).rows;
  const ruled = new Set((await pool.query(`SELECT family FROM pop.clan_rule`)).rows.map(r => r.family));
  const keyOf = (v, sc) => (sc === "ar" ? `a:${noAl(arKey(v))}` : `l:${latNoEl(latinKey(v))}`);
  const index = new Map();   // key → most frequent family carrying it (Arabic name, or its Latin)
  const put = (k, f) => { if (k.length > 4 && (!index.get(k) || index.get(k).n < f.n)) index.set(k, f); };
  for (const f of fams) {
    const sc = script(f.family);
    if (sc === "ar") put(keyOf(f.family, "ar"), f);
    if (sc === "lat") put(keyOf(f.family, "lat"), f);
    if (f.lat && script(f.lat) === "lat") put(keyOf(f.lat, "lat"), f);
  }
  const items = [];
  for (const f of fams) {
    if (!f.free || ruled.has(f.family)) continue;
    const sc = script(f.family);
    if (sc !== "ar" && sc !== "lat") continue;
    const words = f.family.trim().split(/[\s-]+/).filter(Boolean);
    if (words.length < 2) continue;
    let best = null;
    for (let len = words.length - 1; len >= 1 && !best; len--) {
      for (let i = 0; i + len <= words.length; i++) {
        const g = index.get(keyOf(words.slice(i, i + len).join(" "), sc));
        if (g && g.family !== f.family && (!best || g.n > best.n)) best = g;
      }
    }
    if (best) items.push({ family: f.family, familyLat: f.lat, n: f.n, free: f.free, clan: best.family, clanN: best.n });
  }
  items.sort((a, b) => b.clanN - a.clanN || b.n - a.n);
  const byKey = new Map();   // V0.8.80: the other writings of each name, applied with it
  for (const f of fams) { const k = variantKey(f.family); byKey.set(k, [...(byKey.get(k) || []), f]); }
  for (const it of items.slice(0, 300)) {
    it.clanLat = await latinOf(it.clan, "M");
    it.variants = (byKey.get(variantKey(it.family)) || []).filter(f => f.family !== it.family).map(f => ({ family: f.family, n: f.free }));
  }
  res.json({ total: items.length, persons: items.reduce((s, x) => s + x.free, 0), items: items.slice(0, 300) });
});

// the wider families made of several family names, and the rules kept
// V0.8.57 — statistics of the wider families: the largest ones (top 10 to 50; 100 since V0.8.82), counts only (no person), over the whole
// list or one imada; the rest of the persons are counted together
/** V0.8.57 / V0.8.72 — totals of the wider families (or of the family names), for the statistics and the published charts (V0.8.74) */
export async function clanStats(q) {
  const top = [10, 20, 30, 50, 100].includes(Number(q.top)) ? Number(q.top) : 20;
  // V0.8.72: grouped by wider family (default) or by family name; with the family names of the wider families shown (totals only)
  const byFamily = q.group === "family";
  const key = byFamily ? "family" : "clan", keyLat = byFamily ? "family_lat" : "clan_lat";
  const args = [], conds = [];
  if (q.imada) { args.push(String(q.imada)); conds.push(`imada = $${args.length}`); }
  else if (q.scope === "city") conds.push(`(coalesce(delegation, ''), imada) IN (SELECT delegation, imada FROM pop.scope_imada WHERE active)`);
  const w = conds.length ? `WHERE ${conds.join(" AND ")}` : "";
  const and = w ? `${w} AND` : "WHERE";
  const [tot, items] = await Promise.all([
    pool.query(`SELECT count(*)::int AS total, count(DISTINCT ${key})::int AS clans, count(*) FILTER (WHERE coalesce(${key}, '') = '')::int AS "noClan"
      FROM pop.person ${w}`, args),
    pool.query(`SELECT ${key} AS clan, max(${keyLat}) AS "clanLat", count(*)::int AS n, count(DISTINCT family)::int AS families
      FROM pop.person ${and} coalesce(${key}, '') <> '' GROUP BY ${key} ORDER BY n DESC, ${key} LIMIT ${top}`, args),
  ]);
  let parts = [];
  if (!byFamily && items.rows.length) {
    const k = [...args, items.rows.map(x => x.clan)];
    parts = (await pool.query(`SELECT clan, family, max(family_lat) AS "familyLat", count(*)::int AS n
      FROM pop.person ${and} clan = ANY($${k.length}) AND coalesce(family, '') <> '' GROUP BY clan, family ORDER BY clan, n DESC, family`, k)).rows;
  }
  const t = tot.rows[0];
  const shown = items.rows.reduce((s, x) => s + x.n, 0);
  return { ...t, top, group: key, imada: q.imada || "", scope: q.imada ? "imada" : q.scope === "city" ? "city" : "all",
    items: items.rows, parts, rest: t.total - shown, at: new Date().toISOString() };
}
router.get("/admin/pop/clans/stats", async (req, res) => res.json(await clanStats(req.query)));
router.get("/admin/pop/clans", async (_req, res) => {
  const [top, n, rules] = await Promise.all([
    pool.query(`SELECT clan, max(clan_lat) AS "clanLat", count(*)::int AS n, count(DISTINCT family)::int AS families
      FROM pop.person WHERE clan IS NOT NULL GROUP BY clan HAVING count(DISTINCT family) > 1 ORDER BY n DESC LIMIT 40`),
    pool.query(`SELECT count(DISTINCT clan)::int AS clans, count(DISTINCT family)::int AS families,
      count(*) FILTER (WHERE clan IS DISTINCT FROM family)::int AS grouped, count(*) FILTER (WHERE clan_edited)::int AS hand FROM pop.person`),
    pool.query(`SELECT r.id, r.family, r.clan, r.updated_at AS "updatedAt",
      (SELECT count(*) FROM pop.person p WHERE p.family = r.family)::int AS persons,
      (SELECT count(*) FROM pop.person p WHERE p.family = r.family AND NOT p.clan_edited AND p.clan IS DISTINCT FROM r.clan)::int AS remaining
      FROM pop.clan_rule r ORDER BY r.clan, r.family`),
  ]);
  res.json({ ...n.rows[0], top: top.rows, rules: rules.rows });
});
router.post("/admin/pop/clans/rules/:id/apply", async (req, res) => {
  const r = (await pool.query(`SELECT family, clan FROM pop.clan_rule WHERE id = $1`, [Number(req.params.id) || 0])).rows[0];
  if (!r) return res.status(404).json({ error: "Règle introuvable" });
  res.json({ done: await setClan(r.family, r.clan) });
});
// a rule removed: the persons keep their wider family (« back » puts the family name again, not for those set by hand)
router.delete("/admin/pop/clans/rules/:id", async (req, res) => {
  const r = (await pool.query(`DELETE FROM pop.clan_rule WHERE id = $1 RETURNING family, clan`, [Number(req.params.id) || 0])).rows[0];
  if (!r) return res.status(404).json({ error: "Règle introuvable" });
  let back = 0;
  if (req.query.back === "1") back = (await pool.query(`UPDATE pop.person SET clan = family, clan_lat = CASE WHEN lat_edited THEN clan_lat ELSE family_lat END,
    updated_at = now() WHERE family = $1 AND clan = $2 AND NOT clan_edited`, [r.family, r.clan])).rowCount;
  res.json({ ok: true, back });
});

// ---------- spelling of family names: the same correction for the others ----------
/** « original » → « final » for every person carrying exactly the original (not those corrected by hand) */
async function fixFamily(original, final) {
  const lat = await latinOf(final, "M");
  const ruled = await ruleOf(final);
  const clanLat = ruled ? await latinOf(ruled, "M") : lat;
  const r = await pool.query(`UPDATE pop.person SET family = $2, family_lat = CASE WHEN lat_edited THEN family_lat ELSE $3 END,
      clan = CASE WHEN clan_edited OR clan IS DISTINCT FROM family THEN clan ELSE $4 END,
      clan_lat = CASE WHEN clan_edited OR clan IS DISTINCT FROM family OR lat_edited THEN clan_lat ELSE $5 END, updated_at = now()
    WHERE family = $1 AND NOT family_edited`, [original, final, lat, ruled || final, clanLat]);
  return r.rowCount;
}
// ---------- V0.8.58 — start of family names replaced (e.g. « ابن … » → « بن … »), confirmed by the admin ----------
// word: only when the start is followed by a space (« ابن علي », not « ابنية »); the new name never starts with a space
export const PREFIX_MATCH = (p, w) => `left(family, length(${p})) = ${p} AND length(family) > length(${p}) AND (NOT ${w} OR substr(family, length(${p}) + 1, 1) = ' ')`;
export const PREFIX_NEW = (p, r) => `CASE WHEN ${r} = '' THEN ltrim(substr(family, length(${p}) + 1)) ELSE ${r} || substr(family, length(${p}) + 1) END`;
const prefixArgs = b => {
  const prefix = clip(b?.prefix, 50), repl = clip(b?.repl, 50) || "";
  const word = b?.word !== false && b?.word !== "0" && b?.word !== "false";
  return prefix && prefix !== repl ? { prefix, repl, word } : null;
};
/** The family names concerned: old → new, persons (not corrected by hand), and whether the new name already exists */
async function prefixNames({ prefix, repl, word }) {
  return (await pool.query(`SELECT family AS "from", ${PREFIX_NEW("$1", "$2")} AS "to", count(*)::int AS n
      FROM pop.person WHERE NOT family_edited AND ${PREFIX_MATCH("$1", "$3")} GROUP BY 1, 2 ORDER BY n DESC, 1`, [prefix, repl, word])).rows
    .filter(x => x.to && x.to !== x.from);
}
router.get("/admin/pop/family-prefix/preview", async (req, res) => {
  const p = prefixArgs(req.query);
  if (!p) return res.status(400).json({ error: "Données invalides" });
  const names = await prefixNames(p);
  const existing = new Set(names.length ? (await pool.query(`SELECT DISTINCT family FROM pop.person WHERE family = ANY($1::text[])`, [names.map(x => x.to)])).rows.map(r => r.family) : []);
  const hand = (await pool.query(`SELECT count(*)::int AS n FROM pop.person WHERE family_edited AND ${PREFIX_MATCH("$1", "$2")}`, [p.prefix, p.word])).rows[0].n;
  res.json({ ...p, persons: names.reduce((s, x) => s + x.n, 0), names: names.length, merge: names.filter(x => existing.has(x.to)).length,
    mergePersons: names.filter(x => existing.has(x.to)).reduce((s, x) => s + x.n, 0), hand,
    examples: names.slice(0, 12).map(x => ({ ...x, exists: existing.has(x.to) })) });
});
async function applyPrefix(p) {
  let done = 0;
  for (const x of await prefixNames(p)) done += await fixFamily(x.from, x.to);   // Latin and wider family follow, as for a correction
  return done;
}
router.post("/admin/pop/family-prefix/apply", async (req, res) => {
  const p = prefixArgs(req.body);
  if (!p) return res.status(400).json({ error: "Données invalides" });
  const done = await applyPrefix(p);
  if (req.body.keep !== false) await pool.query(`INSERT INTO pop.family_prefix (prefix, repl, word, created_by) VALUES ($1, $2, $3, $4)
    ON CONFLICT (prefix) DO UPDATE SET repl = EXCLUDED.repl, word = EXCLUDED.word, updated_at = now()`, [p.prefix, p.repl, p.word, req.user?.id || null]);
  res.json({ done, kept: req.body.keep !== false });
});
router.get("/admin/pop/family-prefix", async (_req, res) => {
  const rules = (await pool.query(`SELECT id, prefix, repl, word, updated_at AS "updatedAt" FROM pop.family_prefix ORDER BY prefix`)).rows;
  for (const r of rules) r.remaining = (await prefixNames(r)).reduce((s, x) => s + x.n, 0);
  res.json({ rules });
});
router.post("/admin/pop/family-prefix/:id/apply", async (req, res) => {
  const r = (await pool.query(`SELECT prefix, repl, word FROM pop.family_prefix WHERE id = $1`, [Number(req.params.id) || 0])).rows[0];
  if (!r) return res.status(404).json({ error: "Règle introuvable" });
  res.json({ done: await applyPrefix(r) });
});
router.delete("/admin/pop/family-prefix/:id", async (req, res) => {
  const r = await pool.query(`DELETE FROM pop.family_prefix WHERE id = $1`, [Number(req.params.id) || 0]);
  if (!r.rowCount) return res.status(404).json({ error: "Règle introuvable" });
  res.json({ ok: true });
});

// ---------- V0.8.75 — names cleaned: the Arabic tatweel « ـ » (كمـال → كمال) removed from the names of the persons ----------
// Imports already drop it (clip); this cleans the rows already there, the persons corrected by hand included (only « ـ » goes),
// and the kept rules written with it. Search keys are generated columns (they ignored « ـ » already): unchanged.
const TATWEEL = "\u0640";
const TAT_COLS = { first: "first_name", father: "father", grandfather: "grandfather", family: "family", clan: "clan", fullName: "full_name" };
// V0.8.80: two cleanups — « ـ » removed (V0.8.75), « عبد » glued to the next word
const CLEAN = {
  tatweel: { has: c => `strpos(coalesce(${c}, ''), '${TATWEEL}') > 0`, fix: c => `replace(${c}, '${TATWEEL}', '')`, log: "tatweel" },
  abd: { has: c => `coalesce(${c}, '') ~ '(^|\\s)عبد\\s+\\S'`, fix: c => GLUE_SQL(c), log: "abd" },
};
const cleanOf = req => CLEAN[req.params.op || "tatweel"];
router.get(["/admin/pop/tatweel/preview", "/admin/pop/clean/:op/preview"], async (req, res) => {
  const op = cleanOf(req);
  if (!op) return res.status(404).json({ error: "Introuvable" });
  const any = Object.values(TAT_COLS).map(op.has).join(" OR ");
  const counts = (await pool.query(`SELECT count(*) FILTER (WHERE ${any})::int AS persons,
      ${Object.entries(TAT_COLS).map(([k, c]) => `count(*) FILTER (WHERE ${op.has(c)})::int AS "${k}"`).join(", ")}
    FROM pop.person`)).rows[0];
  // the distinct writings (names, never persons) with the number of persons, most frequent first
  const examples = counts.persons ? (await pool.query(`SELECT w AS "from", ${op.fix("w")} AS "to", count(*)::int AS n FROM (
      ${["first_name", "father", "grandfather", "family"].map(c => `SELECT ${c} AS w FROM pop.person WHERE ${op.has(c)}`).join(" UNION ALL ")}
    ) x GROUP BY w ORDER BY n DESC, w LIMIT 30`)).rows : [];
  const rules = (await pool.query(`SELECT (SELECT count(*) FROM pop.clan_rule WHERE ${op.has("family")} OR ${op.has("clan")})
    + (SELECT count(*) FROM pop.family_fix WHERE ${op.has("original")} OR ${op.has("final")}) AS n`)).rows[0].n;
  res.json({ ...counts, rules: Number(rules), examples });
});
router.post(["/admin/pop/tatweel/apply", "/admin/pop/clean/:op/apply"], async (req, res) => {
  const op = cleanOf(req);
  if (!op) return res.status(404).json({ error: "Introuvable" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const r = await client.query(`UPDATE pop.person SET ${Object.values(TAT_COLS).map(c => `${c} = nullif(btrim(regexp_replace(${op.fix(c)}, '\\s+', ' ', 'g')), '')`).join(", ")},
      updated_at = now() WHERE ${Object.values(TAT_COLS).map(op.has).join(" OR ")}`);
    // kept rules follow. V0.8.81: two rules may become the same name (« زقـتست » and « زقتـست » → « زقتست »): names are
    // unique, so only one stays — the one already written the new way, else the oldest — before the others are rewritten
    let rules = 0;
    const norm = c => `nullif(btrim(regexp_replace(${op.fix(c)}, '\\s+', ' ', 'g')), '')`;
    for (const [table, cols, key] of [["pop.clan_rule", ["family", "clan"], "family"], ["pop.family_fix", ["original", "final"], "original"]]) {
      rules += (await client.query(`DELETE FROM ${table} a USING ${table} b WHERE a.id <> b.id AND ${op.has(`a.${key}`)}
        AND ${norm(`a.${key}`)} = ${norm(`b.${key}`)} AND (NOT ${op.has(`b.${key}`)} OR b.id < a.id)`)).rowCount;
      rules += (await client.query(`UPDATE ${table} SET ${cols.map(c => `${c} = coalesce(${norm(c)}, ${c})`).join(", ")}
        WHERE ${cols.map(op.has).join(" OR ")}`)).rowCount;
    }
    await client.query(`DELETE FROM pop.family_fix WHERE original = final`);
    await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES (NULL, 'population-clean-names', $1, $2)`,
      [{ [op.log]: true, persons: r.rowCount, rules }, req.user?.email || null]);
    await client.query("COMMIT");
    res.json({ done: r.rowCount, rules });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally { client.release(); }
});

// ---------- V0.8.60 — persons of the same father added to a family tree (confirmed by the admin, undone as a batch) ----------
const SIB_MAX = 50;
const yearOf = d => (d instanceof Date ? d.getUTCFullYear() : d ? Number(String(d).slice(0, 4)) || null : null);   // pg gives a Date
/** The persons of the filters (father required) and the tree proposed for them */
router.get("/admin/pop/siblings", async (req, res) => {
  if (!req.query.father) return res.status(400).json({ error: "Choisissez d’abord un père" });
  if (!req.query.family) return res.status(400).json({ error: "Choisissez aussi un nom de famille" });   // never the same father across family names
  const w = where(req.query);
  const rows = (await pool.query(`SELECT ${COLS} FROM pop.person ${w.sql} ORDER BY first_name, src_id LIMIT 201`, w.args)).rows;
  const st = await treeStatus(rows);
  const count = new Map();
  for (const s of st) if (s.slug) count.set(s.slug, (count.get(s.slug) || 0) + 1);
  const trees = (await pool.query(`SELECT f.slug, f.name_ar AS "nameAr", f.name_lat AS "nameLat", count(fp.person_id)::int AS persons
    FROM tree.family f LEFT JOIN tree.family_person fp ON fp.family_id = f.id GROUP BY f.id ORDER BY coalesce(f.name_lat, f.name_ar, f.slug)`)).rows;
  res.json({ persons: rows.slice(0, 200).map((p, i) => withScripts({ ...p, tree: st[i] })), more: rows.length > 200, max: SIB_MAX,
    suggested: [...count].sort((a, b) => b[1] - a[1])[0]?.[0] || "", trees });
});
// fathers of that first name already in the tree (the ones whose own father matches the grandfather first), and grandfathers
// ---------- V0.8.66 — perimeter « Ville de Msaken » (the 10 imadas of msaken_city), extended or narrowed by the admin ----------
// V0.8.91: with a lot of synthesis (lot), the persons are counted in that lot; the list of the city stays one for both sources
const lotOf = q => Number(q?.lot) > 0 ? Number(q.lot) : 0;
const scopeOf = async (lot = 0) => {
  const count = lot
    ? `(SELECT coalesce(sum(y.n), 0) FROM pop.synth y WHERE y.lot_id = ${lot} AND y.delegation = s.delegation AND y.imada = s.imada)::int`
    : `(SELECT count(*) FROM pop.person p WHERE coalesce(p.delegation, '') = s.delegation AND p.imada = s.imada)::int`;
  const rows = (await pool.query(`SELECT s.delegation, s.imada, s.base, s.active, s.created_by AS "createdBy", s.created_at AS "createdAt",
      ${count} AS n
    FROM pop.scope_imada s ORDER BY s.base DESC, s.imada`)).rows;
  const active = rows.filter(r => r.active);
  return { imadas: active, removed: rows.filter(r => r.base && !r.active), base: rows.filter(r => r.base).length,
    added: active.filter(r => !r.base).length, total: active.reduce((t, r) => t + r.n, 0) };
};
router.get("/admin/pop/scope", async (req, res) => res.json(await scopeOf(lotOf(req.query))));
/** imadas to add: those of the same delegation first, then the most populated */
router.get("/admin/pop/scope/candidates", async (req, res) => {
  const k = fold(String(req.query.prefix || "").trim().slice(0, 60));
  const args = [];
  let match = "";
  if (k) { args.push(`%${like(k)}%`); match = `AND (${FOLD_SQL("coalesce(p.imada, '')")} LIKE $1 OR ${FOLD_SQL("coalesce(p.delegation, '')")} LIKE $1)`; }
  const lot = lotOf(req.query);
  const r = await pool.query(`SELECT coalesce(p.delegation, '') AS delegation, p.imada, max(p.wilaya) AS wilaya, ${lot ? "sum(p.n)" : "count(*)"}::int AS n,
      bool_or(lower(coalesce(p.delegation, '')) IN (SELECT lower(delegation) FROM pop.scope_imada WHERE base)) AS near
    FROM ${lot ? `pop.synth p WHERE p.lot_id = ${lot} AND` : "pop.person p WHERE"} coalesce(p.imada, '') <> '' ${match}
      AND (coalesce(p.delegation, ''), p.imada) NOT IN (SELECT delegation, imada FROM pop.scope_imada WHERE active)
    GROUP BY 1, 2 ORDER BY near DESC, n DESC LIMIT 30`, args);
  res.json({ imadas: r.rows });
});
const scopeLog = (action, x, email) => pool.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES (NULL, $1, $2, $3)`, [action, x, email]);
router.post("/admin/pop/scope/imadas", async (req, res) => {
  // V0.8.105: « free » = an imada typed by the administrator, without persons yet (counted 0 until an import)
  const free = req.body?.free === true;
  const delegation = free ? clip(req.body?.delegation, 100) || CITY_DELEGATION : String(req.body?.delegation ?? "").slice(0, 100);
  const imada = free ? clip(req.body?.imada, 100) : String(req.body?.imada ?? "").slice(0, 100);
  if (!imada) return res.status(400).json({ error: "Imada manquante" });
  const lot = lotOf(req.body);
  if (!free && !(await pool.query(lot ? `SELECT 1 FROM pop.synth WHERE lot_id = ${lot} AND delegation = $1 AND imada = $2 LIMIT 1`
    : `SELECT 1 FROM pop.person WHERE coalesce(delegation, '') = $1 AND imada = $2 LIMIT 1`, [delegation, imada])).rowCount)
    return res.status(404).json({ error: "Imada introuvable dans la population" });
  await pool.query(`INSERT INTO pop.scope_imada (delegation, imada, created_by) VALUES ($1, $2, $3) ON CONFLICT (delegation, imada) DO UPDATE SET active = true`,
    [delegation, imada, req.user?.email || null]);
  await scopeLog("population-scope-add", { delegation, imada, ...(free ? { free } : {}) }, req.user?.email || null);
  res.status(201).json(await scopeOf(lot));
});
router.post("/admin/pop/scope/imadas/remove", async (req, res) => {
  const delegation = String(req.body?.delegation ?? ""), imada = String(req.body?.imada ?? "");
  const r = await pool.query(`UPDATE pop.scope_imada SET active = false WHERE delegation = $1 AND imada = $2 AND base RETURNING 1`, [delegation, imada]);
  if (!r.rowCount) await pool.query(`DELETE FROM pop.scope_imada WHERE delegation = $1 AND imada = $2 AND NOT base`, [delegation, imada]);
  await scopeLog("population-scope-remove", { delegation, imada }, req.user?.email || null);
  res.json(await scopeOf(lotOf(req.body)));
});
/** V0.8.105: the 10 imadas of the city put in place when the perimeter has none (the imadas added are kept) */
router.post("/admin/pop/scope/fill", async (req, res) => {
  const n = await seedCityScope();
  if (n) await scopeLog("population-scope-fill", { n }, req.user?.email || null);
  res.json(await scopeOf(lotOf(req.body)));
});
/** V0.8.105: the perimeter as a TSV file (delegation, imada, ville 1/0, actif 1/0), to move it from one base to another */
const SCOPE_COLS = ["delegation", "imada", "ville", "actif"];
router.get("/admin/pop/scope/export.tsv", async (_req, res) => {
  const rows = (await pool.query(`SELECT delegation, imada, base, active FROM pop.scope_imada ORDER BY base DESC, delegation, imada`)).rows;
  const cell = v => String(v ?? "").replace(/[\t\r\n]+/g, " ");
  res.setHeader("Content-Type", "text/tab-separated-values; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="imadas_perimetre.tsv"`);
  res.send([SCOPE_COLS.join("\t"), ...rows.map(r => [cell(r.delegation), cell(r.imada), r.base ? 1 : 0, r.active ? 1 : 0].join("\t"))].join("\n") + "\n");
});
/** V0.8.105: imadas read from such a file (persons not needed): added or updated, never removed; « ville » 1 = one of the city
 *  (kept by « Revenir à la ville de Msaken »), « actif » 0 = listed but outside the perimeter; both 1 when the column is absent */
router.post("/admin/pop/scope/import", async (req, res) => {
  const rows = Array.isArray(req.body?.rows) ? req.body.rows.slice(0, 500) : [];
  const flag = v => !/^(0|non|no|false|faux)$/i.test(String(v ?? "1").trim());
  const seen = new Set(), list = [];
  for (const r of rows) {
    const imada = clip(r?.imada, 100), delegation = clip(r?.delegation, 100) || CITY_DELEGATION;
    if (!imada || seen.has(delegation + "|" + imada)) continue;
    seen.add(delegation + "|" + imada);
    list.push({ delegation, imada, base: flag(r.ville), active: flag(r.actif) });
  }
  if (!list.length) return res.status(400).json({ error: "Aucune imada lue : colonnes attendues delegation, imada (ville, actif facultatives)" });
  let added = 0, updated = 0;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const x of list) {
      const r = await client.query(`INSERT INTO pop.scope_imada (delegation, imada, base, active, created_by) VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (delegation, imada) DO UPDATE SET base = EXCLUDED.base, active = EXCLUDED.active RETURNING (xmax = 0) AS inserted`,
        [x.delegation, x.imada, x.base, x.active, req.user?.email || null]);
      if (r.rows[0].inserted) added++; else updated++;
    }
    await client.query("COMMIT");
  } catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; }
  finally { client.release(); }
  await scopeLog("population-scope-import", { added, updated, n: list.length }, req.user?.email || null);
  res.json({ ...(await scopeOf(lotOf(req.body))), imported: { added, updated } });
});
/** back to the 10 imadas of the city */
router.post("/admin/pop/scope/reset", async (req, res) => {
  await pool.query(`DELETE FROM pop.scope_imada WHERE NOT base`);
  await pool.query(`UPDATE pop.scope_imada SET active = true WHERE base`);
  await seedCityScope();
  await scopeLog("population-scope-reset", {}, req.user?.email || null);
  res.json(await scopeOf(lotOf(req.body)));
});

/** V0.8.64: the family trees, for « ➕ Ajouter à l’arbre » on one line */
router.get("/admin/pop/trees", async (_req, res) => {
  res.json({ trees: (await pool.query(`SELECT f.slug, f.name_ar AS "nameAr", f.name_lat AS "nameLat", count(fp.person_id)::int AS persons
    FROM tree.family f LEFT JOIN tree.family_person fp ON fp.family_id = f.id GROUP BY f.id ORDER BY coalesce(f.name_lat, f.name_ar, f.slug)`)).rows });
});
router.get("/admin/pop/siblings/fathers", async (req, res) => {
  const fam = (await pool.query(`SELECT id FROM tree.family WHERE slug = $1`, [String(req.query.tree || "")])).rows[0];
  if (!fam) return res.status(404).json({ error: "Arbre introuvable" });
  const kf = arKey(String(req.query.father || "")), kg = arKey(String(req.query.grandfather || ""));
  const ps = (await pool.query(`SELECT p.id, p.first_name_ar AS first, p.first_name_lat AS "firstLat", p.gender,
      coalesce(fa.first_name_ar, split_part(p.father_name_ar, ' ', 1)) AS father, p.birth_year AS "birthYear", p.death_year AS "deathYear",
      (SELECT count(*) FROM tree.person c WHERE c.father_id = p.id)::int AS children
    FROM tree.family_person fp JOIN tree.person p ON p.id = fp.person_id LEFT JOIN tree.person fa ON fa.id = p.father_id
    WHERE fp.family_id = $1 AND coalesce(p.gender, 'M') = 'M'`, [fam.id])).rows;
  // V0.8.67: a close first name too (typing error possible), marked « close », after the same ones
  const lvl = (k, v) => { const x = arKey(v || ""); return !k || !x ? "" : x === k ? "exact" : nearKey(k, x, softAr) ? "close" : ""; };
  const fathers = kf ? ps.map(p => ({ ...p, lv: lvl(kf, p.first) })).filter(p => p.lv)
    .map(p => ({ ...p, close: p.lv === "close", grandMatch: !!kg && lvl(kg, p.father) !== "" }))
    .sort((a, b) => a.close - b.close || b.grandMatch - a.grandMatch || b.children - a.children) : [];
  const grandfathers = kg ? ps.map(p => ({ ...p, lv: lvl(kg, p.first) })).filter(p => p.lv).map(p => ({ ...p, close: p.lv === "close" }))
    .sort((a, b) => a.close - b.close || b.children - a.children) : [];
  res.json({ fathers: fathers.slice(0, 30), grandfathers: grandfathers.slice(0, 30) });
});
// ---------- V0.8.67 — adding to a tree: new tree, Latin family name, father / grandfather from the population, the mother ----------
const nameKey = s => fold(String(s || "")).replace(/\s+/g, "");
const softOf = k => (/[a-z]/.test(k) ? softLat : softAr);
/** "exact", "close" (typing error possible) or "" — one asked name against the known writings of a person */
function nameLevel(want, ...got) {
  const a = nameKey(want);
  let best = "";
  for (const g of got) {
    const b = nameKey(g);
    if (!a || !b) continue;
    if (a === b || noAl(a) === noAl(b)) return "exact";
    if (nearKey(noAl(a), noAl(b), softOf(a))) best = "close";
  }
  return best;
}
async function allTrees(db = pool) {
  return (await db.query(`SELECT f.id, f.slug, f.name_ar AS "nameAr", f.name_lat AS "nameLat", count(fp.person_id)::int AS persons
    FROM tree.family f LEFT JOIN tree.family_person fp ON fp.family_id = f.id GROUP BY f.id ORDER BY coalesce(f.name_lat, f.name_ar, f.slug)`)).rows;
}
const POP_PICK = `src_id AS "srcId", first_name AS "first", father, grandfather, family, imada, gender, to_char(death_date, 'YYYY-MM-DD') AS "deathDate",
  tree_person_id AS "treePersonId"`;
/** What to propose before adding: the Latin family name, the trees of that name, the father and grandfather found in the population */
router.get("/admin/pop/add/suggest", async (req, res) => {
  const family = String(req.query.family || "").slice(0, 100), father = String(req.query.father || "").slice(0, 100), grandfather = String(req.query.grandfather || "").slice(0, 100);
  const skip = String(req.query.srcIds || "").split(",").map(Number).filter(Number.isSafeInteger);
  const trees = await allTrees();
  const fromTree = family ? trees.find(f => treeKey(f.nameAr) && treeKey(f.nameAr) === treeKey(family) && f.nameLat) : null;
  const fromPop = family ? (await pool.query(`SELECT mode() WITHIN GROUP (ORDER BY family_lat) AS l FROM pop.person WHERE family_key = $1 AND coalesce(family_lat, '') <> ''`, [fold(family)])).rows[0]?.l : null;
  const familyLat = fromTree?.nameLat || fromPop || (family ? await latinOf(family, "M") : null) || "";
  let popFathers = [], popGrandfathers = [];
  if (family && father) popFathers = (await pool.query(`SELECT ${POP_PICK} FROM pop.person WHERE first_key = $1 AND family_key = $2 AND coalesce(gender, 'M') <> 'F'
      AND ($3 = '' OR father_key = $3) AND src_id <> ALL($4::bigint[]) ORDER BY tree_person_id NULLS FIRST, src_id LIMIT 10`,
    [nameKey(father), fold(family), grandfather ? fold(grandfather) : "", skip])).rows;
  if (family && grandfather) {
    const greats = new Set(popFathers.map(p => fold(p.grandfather || "")).filter(Boolean));
    popGrandfathers = (await pool.query(`SELECT ${POP_PICK} FROM pop.person WHERE first_key = $1 AND family_key = $2 AND coalesce(gender, 'M') <> 'F'
        AND src_id <> ALL($3::bigint[]) ORDER BY src_id LIMIT 40`, [nameKey(grandfather), fold(family), skip])).rows
      .map(p => ({ ...p, match: greats.has(fold(p.father || "")) })).sort((a, b) => b.match - a.match).slice(0, 10);
  }
  res.json({ familyLat, trees, similar: family ? similarTrees(trees, family, familyLat) : [], popFathers, popGrandfathers });
});
/** The mother: wives of the father first, then women of the trees and lines of the population matching the names asked
 *  (ways of writing aside, one close name at most) */
router.get("/admin/pop/mothers", async (req, res) => {
  const q = Object.fromEntries(["first", "family", "father", "grandfather"].map(k => [k, String(req.query[k] || "").trim().slice(0, 100)]));
  const asked = Object.keys(q).filter(k => q[k]);
  const fatherId = Number(req.query.fatherId) || null;
  const TREE_COLS = `p.id, p.first_name_ar AS first, p.first_name_lat AS "firstLat", p.family_name_ar AS family, p.family_name_lat AS "familyLat",
      coalesce(fa.first_name_ar, split_part(p.father_name_ar, ' ', 1)) AS father, coalesce(gf.first_name_ar, nullif(split_part(p.father_name_ar, ' ', 2), '')) AS grandfather,
      p.birth_year AS "birthYear", p.death_year AS "deathYear",
      (SELECT f.slug FROM tree.family_person fp JOIN tree.family f ON f.id = fp.family_id WHERE fp.person_id = p.id LIMIT 1) AS slug,
      (SELECT coalesce(f.name_lat, f.name_ar, f.slug) FROM tree.family_person fp JOIN tree.family f ON f.id = fp.family_id WHERE fp.person_id = p.id LIMIT 1) AS tree`;
  const FROM = `FROM tree.person p LEFT JOIN tree.person fa ON fa.id = p.father_id LEFT JOIN tree.person gf ON gf.id = fa.father_id`;
  const wives = fatherId ? (await pool.query(`SELECT ${TREE_COLS} ${FROM} JOIN tree.marriage m ON m.wife_id = p.id WHERE m.husband_id = $1 ORDER BY m.sort_order NULLS LAST, m.id`, [fatherId])).rows
    .map(p => ({ ...p, wife: true, close: [] })) : [];
  if (asked.length < 2) return res.json({ wives, tree: [], pop: [], total: 0, tooFew: true });
  const score = (p, alt = {}) => {
    const close = [];
    for (const k of asked) {
      const lv = nameLevel(q[k], p[k], alt[k]);
      if (!lv) return null;
      if (lv === "close") close.push(k);
    }
    return close.length > 1 ? null : close;
  };
  const wifeIds = new Set(wives.map(w => w.id));
  const tree = (await pool.query(`SELECT ${TREE_COLS} ${FROM} WHERE coalesce(p.gender, 'F') = 'F' AND coalesce(p.first_name_ar, p.first_name_lat) IS NOT NULL`)).rows
    .filter(p => !wifeIds.has(p.id)).map(p => ({ ...p, close: score(p, { first: p.firstLat, family: p.familyLat }) })).filter(p => p.close)
    .sort((a, b) => a.close.length - b.close.length || a.id - b.id);
  const keys = { first: "first_key", family: "family_key", father: "father_key", grandfather: "grandfather_key" };
  const args = asked.map(k => (k === "first" ? nameKey(q[k]) : fold(q[k])));
  const pop = (await pool.query(`SELECT ${POP_PICK} FROM pop.person WHERE coalesce(gender, 'F') <> 'M'
      AND (${asked.map((k, i) => `${keys[k]} = $${i + 1}`).join(" OR ")}) LIMIT 20000`, args)).rows
    .filter(p => !p.treePersonId).map(p => ({ ...p, close: score(p) })).filter(p => p.close)
    .sort((a, b) => a.close.length - b.close.length || a.srcId - b.srcId);
  res.json({ wives, tree: tree.slice(0, 20), pop: pop.slice(0, 20), total: tree.length + pop.length });
});

/** Commit: { tree | newTree: { nameAr, nameLat }, srcIds, familyLat?,
 *    fatherId | newFather: { srcId?, grandfatherId | grandfatherSrcId | newGrandfather } | root,
 *    mother?: { id } | { srcId } | { new: { first, family, father, grandfather } } } */
router.post("/admin/pop/siblings/commit", async (req, res) => {
  const b = req.body || {}, email = req.user?.email || null;
  const ids = (Array.isArray(b.srcIds) ? b.srcIds : []).map(Number).filter(Number.isSafeInteger);
  if (!ids.length) return res.status(400).json({ error: "Aucune personne choisie" });
  if (ids.length > SIB_MAX) return res.status(400).json({ error: `${SIB_MAX} personnes au plus à la fois` });
  const client = await pool.connect();
  const fail = async (code, body) => { await client.query("ROLLBACK"); res.status(code).json(body); };
  try {
    await client.query("BEGIN");
    const pops = (await client.query(`SELECT src_id, first_name, first_lat, father, father_lat, grandfather, grandfather_lat, family, family_lat,
        gender, death_date FROM pop.person WHERE src_id = ANY($1::bigint[]) AND tree_person_id IS NULL ORDER BY first_name FOR UPDATE`, [ids])).rows;
    if (!pops.length) return fail(400, { error: "Ces personnes sont déjà dans un arbre" });
    const fathers = new Set(pops.map(p => arKey(p.father || "")));
    if (fathers.size !== 1 || (!pops[0].father && b.root !== true)) return fail(400, { error: "Ces personnes n’ont pas le même père" });
    if (new Set(pops.map(p => p.family || "")).size !== 1 || !pops[0].family) return fail(400, { error: "Ces personnes n’ont pas le même nom de famille" });
    const p0 = pops[0];
    // the tree: chosen, or created now (V0.8.67)
    let fam, createdTree = null;
    if (b.newTree) {
      const nameAr = cleanArabic(String(b.newTree.nameAr || "")).slice(0, 100) || null, nameLat = String(b.newTree.nameLat || "").trim().slice(0, 100) || null;
      if (!nameAr && !nameLat) return fail(400, { error: "Donnez un nom à l’arbre" });
      const trees = await allTrees(client);
      if (similarTrees(trees, nameAr, nameLat).some(x => x.level === "exact")) return fail(409, { error: "Un arbre de ce nom existe déjà : choisissez-le" });
      const base = (latKey(nameLat).length >= 2 ? String(nameLat).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") : "famille").slice(0, 36) || "famille";
      let slug = base.length >= 2 ? base : "famille", n = 2;
      while (trees.some(f => f.slug === slug)) slug = `${base}-${n++}`;
      fam = (await client.query(`INSERT INTO tree.family (slug, name_ar, name_lat) VALUES ($1, $2, $3) RETURNING id, slug, name_ar, name_lat`, [slug, nameAr, nameLat])).rows[0];
      createdTree = fam.id;
      await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES (NULL, 'family-create', $1, $2)`, [{ family: slug, from: "population" }, email]);
    } else {
      fam = (await client.query(`SELECT id, slug, name_ar, name_lat FROM tree.family WHERE slug = $1`, [String(b.tree || "")])).rows[0];
      if (!fam) return fail(404, { error: "Arbre introuvable" });
    }
    const famLat = typeof b.familyLat === "string" && b.familyLat.trim() ? b.familyLat.trim().slice(0, 100) : null;   // V0.8.67: written by the admin
    const latOfFamily = p => (famLat && arKey(p.family || "") === arKey(p0.family) ? famLat : p.family_lat || p.familyLat || null);
    const batch = (await client.query(`INSERT INTO tree.import_batch (family_id, filename, format, stats, created_by) VALUES ($1, 'population', 'population', $2, $3) RETURNING id`,
      [fam.id, { persons: pops.length, createdTree }, email])).rows[0].id;
    const put = async (p, extra = {}, famId = fam.id) => {
      const set = { first_name_ar: p.first, first_name_lat: p.firstLat || transliterate(p.first, p.gender || "M"), name_lat_auto: !p.firstLat,
        family_name_ar: p.family || null, family_name_lat: p.familyLat || null, gender: p.gender || null, death_year: p.deathYear || null,
        living: p.deathYear ? "deceased" : "unknown", living_source: "import", import_batch_id: batch, ...extra };
      const cols = Object.keys(set);
      const id = (await client.query(`INSERT INTO tree.person (${cols.join(", ")}, updated_by) VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")}, $${cols.length + 1}) RETURNING id`,
        [...cols.map(c => set[c]), email])).rows[0].id;
      if (famId) await client.query(`INSERT INTO tree.family_person (family_id, person_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [famId, id]);
      await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'create', $2, $3)`,
        [id, { family: famId === fam.id ? fam.slug : famId, populationBatch: batch }, email]);
      return id;
    };
    // a population line taken as the father, grandfather or mother: never already in a tree, linked to the person created
    const popLine = async (srcId, check) => {
      const l = (await client.query(`SELECT src_id, first_name, first_lat, father, grandfather, family, family_lat, gender, death_date, tree_person_id
        FROM pop.person WHERE src_id = $1 FOR UPDATE`, [Number(srcId) || 0])).rows[0];
      return l && !l.tree_person_id && !ids.includes(Number(l.src_id)) && check(l) ? l : null;
    };
    const linkLine = (l, personId) => client.query(`UPDATE pop.person SET tree_person_id = $2, tree_batch_id = $3, updated_at = now() WHERE src_id = $1`, [l.src_id, personId, batch]);
    const fromLine = l => ({ first: l.first_name, firstLat: l.first_lat, family: l.family, familyLat: latOfFamily(l), gender: l.gender || "M", deathYear: yearOf(l.death_date) });
    const exists = async (id, sex) => (await client.query(`SELECT 1 FROM tree.person WHERE id = $1 AND coalesce(gender, $2) = $2`, [id, sex])).rowCount > 0;
    const sameKey = (a, c) => nameKey(a) === nameKey(c);
    let fatherId = Number(b.fatherId) || null;
    if (fatherId) {
      if (!(await exists(fatherId, "M"))) return fail(400, { error: "Père introuvable" });
    } else if (b.newFather) {
      const nf = b.newFather;
      let gid = Number(nf.grandfatherId) || null;
      if (gid && !(await exists(gid, "M"))) return fail(400, { error: "Grand-père introuvable" });
      if (!gid && nf.grandfatherSrcId) {
        const l = await popLine(nf.grandfatherSrcId, l => sameKey(l.first_name, p0.grandfather) && arKey(l.family || "") === arKey(p0.family));
        if (!l) return fail(400, { error: "Ligne du grand-père introuvable ou déjà dans un arbre" });
        gid = await put({ ...fromLine(l), gender: "M" }, { father_name_ar: [l.father, l.grandfather].filter(Boolean).join(" ") || null });
        await linkLine(l, gid);
      } else if (!gid && nf.newGrandfather && p0.grandfather)
        gid = await put({ first: p0.grandfather, firstLat: p0.grandfather_lat, family: p0.family, familyLat: latOfFamily(p0), gender: "M" });
      if (nf.srcId) {
        const l = await popLine(nf.srcId, l => sameKey(l.first_name, p0.father) && arKey(l.family || "") === arKey(p0.family));
        if (!l) return fail(400, { error: "Ligne du père introuvable ou déjà dans un arbre" });
        fatherId = await put({ ...fromLine(l), gender: "M" }, { father_id: gid, father_name_ar: gid ? null : [l.father, l.grandfather].filter(Boolean).join(" ") || null });
        await linkLine(l, fatherId);
      } else fatherId = await put({ first: p0.father, firstLat: p0.father_lat, family: p0.family, familyLat: latOfFamily(p0), gender: "M" },
        { father_id: gid, father_name_ar: gid ? null : p0.grandfather || null });
    } else if (b.root === true) fatherId = null;   // V0.8.64: no father: a root of the tree (the father's name kept as text)
    else return fail(400, { error: "Choisissez le père" });
    // V0.8.67: the mother (existing person, population line or new), in the tree of her family name when there is one
    let motherId = null, motherCreated = false;
    const m = b.mother || null;
    if (m) {
      const motherTree = async family => {
        if (!family || treeKey(family) === treeKey(p0.family)) return fam.id;
        const f = similarTrees(await allTrees(client), family, null).find(x => x.level === "exact");
        return f ? (await client.query(`SELECT id FROM tree.family WHERE slug = $1`, [f.slug])).rows[0].id : null;
      };
      if (m.id) {
        motherId = Number(m.id) || null;
        if (!motherId || !(await exists(motherId, "F"))) return fail(400, { error: "Mère introuvable" });
        if (motherId === fatherId) return fail(400, { error: "Mère introuvable" });
      } else if (m.srcId) {
        const l = await popLine(m.srcId, l => (l.gender || "F") !== "M");
        if (!l) return fail(400, { error: "Ligne de la mère introuvable ou déjà dans un arbre" });
        motherId = await put({ ...fromLine(l), familyLat: latOfFamily(l) || (await latinOf(l.family, "M")), gender: "F" },
          { father_name_ar: [l.father, l.grandfather].filter(Boolean).join(" ") || null }, await motherTree(l.family));
        await linkLine(l, motherId);
        motherCreated = true;
      } else if (m.new && String(m.new.first || "").trim()) {
        const n = Object.fromEntries(["first", "family", "father", "grandfather"].map(k => [k, cleanArabic(String(m.new[k] || "")).slice(0, 100)]));
        motherId = await put({ first: n.first, family: n.family || null, familyLat: n.family ? latOfFamily({ family: n.family }) || (await latinOf(n.family, "M")) : null, gender: "F" },
          { father_name_ar: [n.father, n.grandfather].filter(Boolean).join(" ") || null }, await motherTree(n.family));
        motherCreated = true;
      } else return fail(400, { error: "Choisissez la mère" });
    }
    const marriages = [];
    if (fatherId && motherId) {
      const r = await client.query(`INSERT INTO tree.marriage (husband_id, wife_id, created_by) VALUES ($1, $2, $3) ON CONFLICT (husband_id, wife_id) DO NOTHING RETURNING id`, [fatherId, motherId, email]);
      if (r.rowCount) marriages.push(r.rows[0].id);
    }
    const added = [];
    for (const p of pops) {
      const id = await put({ first: p.first_name, firstLat: p.first_lat, family: p.family, familyLat: latOfFamily(p), gender: p.gender, deathYear: yearOf(p.death_date) },
        { ...(fatherId ? { father_id: fatherId } : { father_id: null, father_name_ar: [p.father, p.grandfather].filter(Boolean).join(" ") || null }), ...(motherId ? { mother_id: motherId } : {}) });
      await client.query(`UPDATE pop.person SET tree_person_id = $2, tree_father_id = $3, tree_batch_id = $4, updated_at = now() WHERE src_id = $1`,
        [p.src_id, id, fatherId, batch]);
      added.push(id);
    }
    await client.query(`UPDATE tree.import_batch SET stats = stats || $2 WHERE id = $1`, [batch, { added: added.length, fatherId, motherId, motherCreated, marriages }]);
    await client.query("COMMIT");
    forgetTrees();
    res.status(201).json({ batch, added: added.length, skipped: ids.length - pops.length, fatherId, motherId, marriage: marriages.length > 0,
      tree: fam.slug, treeCreated: Boolean(createdTree) });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally { client.release(); }
});
// the last additions to a tree, with what is left of them
router.get("/admin/pop/siblings/batches", async (_req, res) => {
  res.json({ batches: (await pool.query(`SELECT b.id, b.stats, b.created_at AS "createdAt", b.created_by AS "createdBy", f.slug, coalesce(f.name_lat, f.name_ar, f.slug) AS tree,
      (SELECT count(*) FROM tree.person p WHERE p.import_batch_id = b.id)::int AS persons
    FROM tree.import_batch b LEFT JOIN tree.family f ON f.id = b.family_id WHERE b.format = 'population' ORDER BY b.id DESC LIMIT 10`)).rows });
});
/** Undo: the persons created by that addition, unless changed by hand or given a spouse or a child from elsewhere */
router.post("/admin/pop/siblings/:batch/undo", async (req, res) => {
  const id = Number(req.params.batch) || 0;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const b = (await client.query(`SELECT id, stats FROM tree.import_batch WHERE id = $1 AND format = 'population' FOR UPDATE`, [id])).rows[0];
    if (!b) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Ajout introuvable" }); }
    // V0.8.67: the marriages father ↔ mother made by this addition go first
    const mids = (b.stats?.marriages || []).map(Number).filter(Number.isSafeInteger);
    if (mids.length) await client.query(`DELETE FROM tree.marriage WHERE id = ANY($1::int[])`, [mids]);
    let deleted = 0;
    for (let round = 0; round < 4; round++) {   // children first, then the father and mother, then the grandfather created for them
      const del = (await client.query(`DELETE FROM tree.person p WHERE p.import_batch_id = $1 AND NOT p.manual_edit
          AND NOT EXISTS (SELECT 1 FROM tree.marriage m WHERE m.husband_id = p.id OR m.wife_id = p.id)
          AND NOT EXISTS (SELECT 1 FROM tree.person c WHERE c.father_id = p.id OR c.mother_id = p.id)
        RETURNING p.id`, [id])).rowCount;
      deleted += del;
      if (!del) break;
    }
    const kept = (await client.query(`SELECT count(*)::int AS n FROM tree.person WHERE import_batch_id = $1`, [id])).rows[0].n;
    await client.query(`UPDATE pop.person SET tree_father_id = NULL WHERE tree_batch_id = $1 AND tree_person_id IS NULL`, [id]);
    // V0.8.67: the tree created by this addition, when nobody is left in it
    let treeRemoved = false;
    if (b.stats?.createdTree) treeRemoved = (await client.query(`DELETE FROM tree.family f WHERE f.id = $1
        AND NOT EXISTS (SELECT 1 FROM tree.family_person fp WHERE fp.family_id = f.id)
        AND NOT EXISTS (SELECT 1 FROM tree.import_batch x WHERE x.family_id = f.id AND x.id <> $2 AND x.format <> 'population')`, [b.stats.createdTree, id])).rowCount > 0;
    await client.query(`UPDATE tree.import_batch SET stats = stats || $2 WHERE id = $1`, [id, { treeRemoved, undone: deleted, undoneBy: req.user?.email || null, undoneAt: new Date().toISOString() }]);
    await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES (NULL, 'population-undo', $1, $2)`, [{ batch: id, deleted, kept, treeRemoved }, req.user?.email || null]);
    await client.query("COMMIT");
    forgetTrees();
    res.json({ deleted, kept, treeRemoved });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally { client.release(); }
});

// ---------- V0.8.63 — population lines linked to persons already in a tree: detected, validated by the admin, never duplicated ----------
const LINK_COLS = `src_id AS "srcId", full_name AS "fullName", first_name AS "first", father, grandfather, family, imada, gender,
  to_char(death_date, 'YYYY-MM-DD') AS "deathDate", first_lat AS "firstLat", father_lat AS "fatherLat", grandfather_lat AS "grandfatherLat", family_lat AS "familyLat"`;
const LINK_SCAN = 5000;   // lines looked at in one go (a family name)
const LINK_SHOW = 300;    // lines shown per group
/** sure: one free person, same grandfather, no issue · probable: one free person, grandfather unknown on one side ·
 *  decide: the rest (several, taken, death issues, « ~ » close names) */
async function linkGroups(rows) {
  const cands = await linkCandidates(rows);
  const ids = [...new Set(cands.flat().map(c => c.id))];
  const taken = new Map((await pool.query(`SELECT tree_person_id AS id, src_id AS "srcId" FROM pop.person WHERE tree_person_id = ANY($1::int[])`, [ids])).rows.map(r => [r.id, String(r.srcId)]));
  const items = rows.map((r, i) => {
    const all = cands[i].map(c => ({ ...c, takenBy: taken.get(c.id) || null }));
    if (!all.length) return null;
    const free = all.filter(c => !c.takenBy);
    const top = ["found", "probable", "close", "far"].find(l => free.some(c => c.level === l));   // V0.8.65: « ~ » only when nothing better; V0.8.69 « ≈~ » last
    const best = free.filter(c => c.level === top);
    let group = "decide", choice = null, why = "";
    if (!best.length) why = "taken";
    else if (best.length > 1) why = "several";
    else if (best[0].issues.length) { why = best[0].issues[0]; choice = best[0].id; }
    else if (best[0].level === "close" || best[0].level === "far") { why = best[0].level; choice = best[0].id; }   // typing error possible: never ticked
    else { group = best[0].level === "found" ? "sure" : "probable"; choice = best[0].id; }
    return { pop: r, cands: all, group, choice, why };
  }).filter(Boolean);
  // one tree person proposed for several lines: the admin decides
  const uses = new Map();
  for (const x of items) if (x.group !== "decide") uses.set(x.choice, (uses.get(x.choice) || 0) + 1);
  for (const x of items) if (x.group !== "decide" && uses.get(x.choice) > 1) { x.group = "decide"; x.why = "shared"; }
  return items;
}
const unlinked = async q => {
  const { inTree, page, sort, dir, tree, ...f } = q;   // eslint-disable-line no-unused-vars
  const w = where(f);
  return (await pool.query(`SELECT ${LINK_COLS} FROM pop.person ${w.sql ? `${w.sql} AND` : "WHERE"} tree_person_id IS NULL
    ORDER BY first_key, src_id LIMIT ${LINK_SCAN + 1}`, w.args)).rows;
};
/** In the tree / not in the tree for the filters; links to validate when a family name is chosen */
router.get("/admin/pop/tree-counts", search(async (req, res, q) => {
  const { inTree, page, sort, dir, tree, ...f } = req.query;   // eslint-disable-line no-unused-vars
  const w = where(f);
  const n = (await q(`SELECT count(*)::int AS total, count(tree_person_id)::int AS "inTree" FROM pop.person ${w.sql}`, w.args)).rows[0];
  let toLink = null;
  if (f.family) {
    const rows = await unlinked(req.query);
    if (rows.length > LINK_SCAN) toLink = { tooMany: true };
    else {
      const items = await linkGroups(rows);
      toLink = { sure: 0, probable: 0, decide: 0 };
      for (const x of items) toLink[x.group]++;
    }
  }
  if (res.writableEnded || res.destroyed) return;
  res.json({ ...n, notIn: n.total - n.inTree, toLink });
}));
/** The links to validate for the filters (a family name is required) */
router.get("/admin/pop/links", async (req, res) => {
  if (!req.query.family) return res.status(400).json({ error: "Choisissez d’abord un nom de famille" });
  const rows = await unlinked(req.query);
  if (rows.length > LINK_SCAN) return res.status(400).json({ error: "Trop de personnes : ajoutez un filtre (imada, père…)" });
  const items = (await linkGroups(rows)).map(x => ({ ...x, pop: withScripts(x.pop) }));
  const out = { sure: [], probable: [], decide: [] };
  for (const x of items) out[x.group].push(x);
  res.json({ counts: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])),
    ...Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.slice(0, LINK_SHOW)])), show: LINK_SHOW });
});
/** The candidates of one line (« 🔗 Lier » in the list) */
router.get("/admin/pop/links/one", async (req, res) => {
  const r = (await pool.query(`SELECT ${LINK_COLS}, tree_person_id AS "treePersonId" FROM pop.person WHERE src_id = $1`, [Number(req.query.srcId) || 0])).rows[0];
  if (!r) return res.status(404).json({ error: "Personne introuvable" });
  if (r.treePersonId) return res.status(400).json({ error: "Cette personne est déjà liée à un arbre" });
  const [x] = await linkGroups([r]);
  res.json(x ? { ...x, pop: withScripts(x.pop) } : { pop: withScripts(r), cands: [], group: null, choice: null, why: "none" });
});
/** V0.8.69 — « 🔗 Lier » when nothing is proposed: the admin looks for the person of the tree by names (at least two) */
router.get("/admin/pop/links/search", async (req, res) => {
  const q = Object.fromEntries(["first", "father", "grandfather", "family"].map(k => [k, String(req.query[k] || "").trim().slice(0, 100)]));
  if (Object.values(q).filter(Boolean).length < 2) return res.json({ cands: [], total: 0, tooFew: true });
  const r = await searchTreePersons(q);
  const taken = new Map((await pool.query(`SELECT tree_person_id AS id, src_id AS "srcId" FROM pop.person WHERE tree_person_id = ANY($1::int[])`, [r.cands.map(c => c.id)])).rows.map(x => [x.id, String(x.srcId)]));
  res.json({ ...r, cands: r.cands.map(c => ({ ...c, takenBy: taken.get(c.id) || null })) });
});
const LINK_MAX = 500;
/** Link population lines to persons already in a tree: nothing is created or changed in the trees */
router.post("/admin/pop/links/commit", async (req, res) => {
  const email = req.user?.email || null;
  const links = (Array.isArray(req.body?.links) ? req.body.links : [])
    .map(l => ({ srcId: Number(l?.srcId), personId: Number(l?.personId) })).filter(l => Number.isSafeInteger(l.srcId) && Number.isSafeInteger(l.personId) && l.personId > 0);
  if (!links.length) return res.status(400).json({ error: "Aucun lien choisi" });
  if (links.length > LINK_MAX) return res.status(400).json({ error: "500 liens au plus à la fois" });
  if (new Set(links.map(l => l.srcId)).size !== links.length || new Set(links.map(l => l.personId)).size !== links.length)
    return res.status(400).json({ error: "Une même personne apparaît deux fois" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("LOCK TABLE pop.link_batch IN EXCLUSIVE MODE");   // two admins never link the same person twice
    const batch = (await client.query(`INSERT INTO pop.link_batch (family, created_by) VALUES ($1, $2) RETURNING id`, [String(req.body?.family || "").slice(0, 200) || null, email])).rows[0].id;
    const done = [], skipped = [];
    for (const l of links) {
      const pop = (await client.query(`SELECT tree_person_id FROM pop.person WHERE src_id = $1 FOR UPDATE`, [l.srcId])).rows[0];
      if (!pop) { skipped.push({ ...l, reason: "Ligne introuvable" }); continue; }
      if (pop.tree_person_id) { skipped.push({ ...l, reason: "Ligne déjà liée" }); continue; }
      const tp = (await client.query(`SELECT id, father_id FROM tree.person WHERE id = $1`, [l.personId])).rows[0];
      if (!tp) { skipped.push({ ...l, reason: "Personne de l’arbre introuvable" }); continue; }
      if ((await client.query(`SELECT 1 FROM pop.person WHERE tree_person_id = $1`, [l.personId])).rowCount) { skipped.push({ ...l, reason: "Personne de l’arbre déjà liée à une autre ligne" }); continue; }
      await client.query(`UPDATE pop.person SET tree_person_id = $2, tree_father_id = $3, tree_link_batch_id = $4, updated_at = now() WHERE src_id = $1`, [l.srcId, l.personId, tp.father_id, batch]);
      await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'population-link', $2, $3)`, [l.personId, { srcId: l.srcId, linkBatch: batch }, email]);
      done.push(l);
    }
    if (!done.length) { await client.query("ROLLBACK"); return res.status(400).json({ error: "Aucun lien possible : ces lignes ou ces personnes de l’arbre sont déjà liées", skipped }); }
    await client.query(`UPDATE pop.link_batch SET linked = $2 WHERE id = $1`, [batch, done.length]);
    await client.query("COMMIT");
    res.status(201).json({ batch, linked: done.length, skipped });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally { client.release(); }
});
// V0.8.93 — exact correspondences with the trees, on demand, for a filtered view of at most EXACT_MAX lines: same first name,
// father and family name (no typing error, no title), same grandfather when both know it. « Sure »: the line is the only one of
// the population with these names and one single free person of the trees has them; otherwise the admin decides.
export const EXACT_MAX = 200;
function exactCands(cands, taken) {
  return cands.filter(c => (c.level === "found" || c.level === "probable") && !c.close?.length && !c.titled)
    .map(c => ({ ...c, takenBy: taken.get(c.id) || null }));
}
async function takenOf(cands) {
  const ids = [...new Set(cands.flat().map(c => c.id))];
  if (!ids.length) return new Map();
  return new Map((await pool.query(`SELECT tree_person_id AS id, src_id AS "srcId" FROM pop.person WHERE tree_person_id = ANY($1::int[])`, [ids])).rows.map(r => [r.id, String(r.srcId)]));
}
router.get("/admin/pop/exact-check", async (req, res) => {
  const w = where({ ...req.query, named: "1" });
  const total = (await pool.query(`SELECT count(*)::int AS n FROM pop.person ${w.sql}`, w.args)).rows[0].n;
  if (total > EXACT_MAX) return res.json({ tooMany: true, total, max: EXACT_MAX });
  const rows = (await pool.query(`SELECT ${LINK_COLS}, tree_person_id AS "treePersonId" FROM pop.person ${w.sql} ORDER BY src_id`, w.args)).rows;
  const free = rows.filter(r => !r.treePersonId);
  const [cands, occ] = await Promise.all([linkCandidates(free), occurrences(rows.map(r => r.srcId))]);
  const taken = await takenOf(cands);
  const items = rows.map(r => ({ srcId: String(r.srcId), occ: occ.get(String(r.srcId)) ?? null, status: r.treePersonId ? "linked" : "none", cands: [] }));
  const at = new Map(items.map(x => [x.srcId, x]));
  free.forEach((r, i) => {
    const x = at.get(String(r.srcId)), ex = exactCands(cands[i], taken), open = ex.filter(c => !c.takenBy);
    x.cands = ex;
    if (!ex.length) return;
    x.status = x.occ === 1 && ex.length === 1 && open.length === 1 && !open[0].issues.length ? "sure" : "decide";
    if (x.status === "sure") x.choice = open[0].id;
  });
  // one person of the trees for two lines of the view: the admin decides
  const uses = new Map();
  for (const x of items) if (x.status === "sure") uses.set(x.choice, (uses.get(x.choice) || 0) + 1);
  for (const x of items) if (x.status === "sure" && uses.get(x.choice) > 1) { x.status = "decide"; delete x.choice; }
  const count = k => items.filter(x => x.status === k).length;
  res.json({ total, max: EXACT_MAX, items, sure: count("sure"), decide: count("decide"), linked: count("linked"), none: count("none") });
});
/** the homonyms of one line (same three names, 50 at most) and the persons of the trees that have exactly these names */
router.get("/admin/pop/exact-check/one", async (req, res) => {
  const src = Number(req.query.srcId) || 0;
  const lines = (await pool.query(`SELECT ${LINK_COLS}, tree_person_id AS "treePersonId" FROM pop.person
    WHERE (family_key, first_key, father_key) = (SELECT family_key, first_key, father_key FROM pop.person WHERE src_id = $1)
    ORDER BY tree_person_id NULLS FIRST, src_id LIMIT 50`, [src])).rows;
  if (!lines.length) return res.status(404).json({ error: "Personne introuvable" });
  const cands = await linkCandidates(lines), taken = await takenOf(cands);
  const byId = new Map();
  for (const list of cands) for (const c of exactCands(list, taken)) if (!byId.has(c.id)) byId.set(c.id, c);
  res.json({ lines: lines.map(withScripts), cands: [...byId.values()] });
});

// V0.8.94 — links by id: a person of a tree that kept the id of its source (legacy_id) equal to the id of a population line, with
// the same first name and the same family name (ways of writing set aside; the family name of the person, else that of its tree);
// both still free. The same id alone is not enough (two sources may number in the same range).
const firstK = v => glueAbd(fold(v)).replace(/\s+/g, "");
const arFam = v => (v ? noAl(arKey(glueAbd(String(v)))).replace(/\s+/g, "") : "");
const latFam = v => (v ? latNoEl(latinKey(v) || "").replace(/(.)\1/g, "$1") : "");
async function idPairs() {
  const rows = (await pool.query(`SELECT p.src_id AS "srcId", p.full_name AS "fullName", p.first_name AS "first", p.first_lat AS "firstLat", p.father, p.family,
      p.family_lat AS "familyLat", p.imada, p.tree_person_id AS "popLinked", t.id, t.first_name_ar AS "tFirst", t.first_name_lat AS "tFirstLat",
      t.father_name_ar AS "tFather", t.father_name_lat AS "tFatherLat", t.family_name_ar AS "tFamily", t.family_name_lat AS "tFamilyLat",
      f.slug, f.name_ar AS "treeAr", f.name_lat AS "treeLat", (SELECT o.src_id FROM pop.person o WHERE o.tree_person_id = t.id LIMIT 1) AS "takenBy"
    FROM tree.person t JOIN pop.person p ON p.src_id = t.legacy_id
    LEFT JOIN LATERAL (SELECT f.slug, f.name_ar, f.name_lat FROM tree.family_person fp JOIN tree.family f ON f.id = fp.family_id WHERE fp.person_id = t.id ORDER BY f.id LIMIT 1) f ON true
    ORDER BY p.src_id`)).rows;
  return rows.map(r => {
    const first = (r.first && r.tFirst && firstK(r.first) === firstK(r.tFirst)) || (!!r.firstLat && !!r.tFirstLat && latFam(r.firstLat) === latFam(r.tFirstLat));
    const popA = [r.family].map(arFam).filter(Boolean), popL = [r.familyLat, r.family].map(latFam).filter(k => /^[a-z]{2,}$/.test(k));
    const tA = (r.tFamily ? [r.tFamily] : [r.treeAr]).map(arFam).filter(Boolean), tL = (r.tFamilyLat || r.tFamily ? [r.tFamilyLat] : [r.treeLat]).map(latFam).filter(Boolean);
    const family = popA.some(k => tA.includes(k)) || popL.some(k => tL.includes(k));
    const why = r.popLinked ? (Number(r.popLinked) === r.id ? "done" : "popLinked") : r.takenBy ? "taken" : !first ? "first" : !family ? "family" : "";
    return { ...r, srcId: String(r.srcId), takenBy: r.takenBy ? String(r.takenBy) : null, why, sure: !why };
  });
}
router.get("/admin/pop/id-links", async (_req, res) => {
  const pairs = await idPairs(), count = k => pairs.filter(x => x.why === k).length;
  const sure = pairs.filter(x => x.sure);
  res.json({ pairs: pairs.length, sure: sure.length, done: count("done"), popLinked: count("popLinked"), taken: count("taken"), first: count("first"), family: count("family"),
    sample: sure.slice(0, 50).map(x => ({ srcId: x.srcId, fullName: x.fullName, imada: x.imada, id: x.id, tFirst: x.tFirst || x.tFirstLat, tFather: x.tFather || x.tFatherLat,
      tFamily: x.tFamily || x.tFamilyLat || "", tree: x.treeLat || x.treeAr || x.slug || "", slug: x.slug || "" })) });
});
/** POST /admin/pop/id-links/commit → all the sure pairs linked in one batch (undo: « Annuler ce lot ») */
router.post("/admin/pop/id-links/commit", async (req, res) => {
  const email = req.user?.email || null;
  const sure = (await idPairs()).filter(x => x.sure);
  if (!sure.length) return res.status(400).json({ error: "Aucune correspondance sûre par id" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("LOCK TABLE pop.link_batch IN EXCLUSIVE MODE");
    const batch = (await client.query(`INSERT INTO pop.link_batch (family, created_by) VALUES ('id', $1) RETURNING id`, [email])).rows[0].id;
    let linked = 0;
    for (const x of sure) {
      const r = await client.query(`UPDATE pop.person p SET tree_person_id = t.id, tree_father_id = t.father_id, tree_link_batch_id = $3, updated_at = now()
        FROM tree.person t WHERE p.src_id = $1 AND t.id = $2 AND p.tree_person_id IS NULL
          AND NOT EXISTS (SELECT 1 FROM pop.person o WHERE o.tree_person_id = t.id)`, [x.srcId, x.id, batch]);
      if (!r.rowCount) continue;
      await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'population-link', $2, $3)`, [x.id, { srcId: Number(x.srcId), linkBatch: batch, by: "id" }, email]);
      linked++;
    }
    await client.query(`UPDATE pop.link_batch SET linked = $2 WHERE id = $1`, [batch, linked]);
    await client.query("COMMIT");
    res.status(201).json({ batch, linked });
  } catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; }
  finally { client.release(); }
});

router.get("/admin/pop/links/batches", async (_req, res) => {
  res.json({ batches: (await pool.query(`SELECT b.id, b.family, b.linked, b.created_by AS "createdBy", b.created_at AS "createdAt", b.undone_at AS "undoneAt",
      (SELECT count(*) FROM pop.person p WHERE p.tree_link_batch_id = b.id)::int AS still FROM pop.link_batch b ORDER BY b.id DESC LIMIT 10`)).rows });
});
/** Undo a series of links (the lines only; the trees were never touched) */
router.post("/admin/pop/links/:batch/undo", async (req, res) => {
  const id = Number(req.params.batch) || 0;
  const n = (await pool.query(`UPDATE pop.person SET tree_person_id = NULL, tree_father_id = NULL, tree_link_batch_id = NULL, updated_at = now() WHERE tree_link_batch_id = $1`, [id])).rowCount;
  const b = await pool.query(`UPDATE pop.link_batch SET undone_at = now() WHERE id = $1`, [id]);
  if (!b.rowCount) return res.status(404).json({ error: "Série introuvable" });
  await pool.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES (NULL, 'population-unlink', $1, $2)`, [{ linkBatch: id, unlinked: n }, req.user?.email || null]);
  res.json({ unlinked: n });
});
/** Remove one link made by « Lier » (a person created from the population keeps its link: undo that addition instead) */
router.post("/admin/pop/links/unlink", async (req, res) => {
  const r = await pool.query(`UPDATE pop.person SET tree_person_id = NULL, tree_father_id = NULL, tree_link_batch_id = NULL, updated_at = now()
    WHERE src_id = $1 AND tree_link_batch_id IS NOT NULL RETURNING src_id`, [Number(req.body?.srcId) || 0]);
  if (!r.rowCount) return res.status(400).json({ error: "Aucun lien à retirer pour cette personne" });
  await pool.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES (NULL, 'population-unlink', $1, $2)`, [{ srcId: Number(req.body.srcId) }, req.user?.email || null]);
  res.json({ ok: true });
});

async function keepFix(original, final, user) {
  await pool.query(`INSERT INTO pop.family_fix (original, final, created_by) VALUES ($1, $2, $3)
    ON CONFLICT (original) DO UPDATE SET final = EXCLUDED.final, updated_at = now()`, [original, final, user]);
}
const fixPair = b => {
  const original = clip(b?.original), final = clip(b?.final);
  return original && final && original !== final ? { original, final } : null;
};
router.post("/admin/pop/family-fix/apply", async (req, res) => {
  const p = fixPair(req.body);
  if (!p) return res.status(400).json({ error: "Données invalides" });
  const done = await fixFamily(p.original, p.final);
  if (req.body?.keep) await keepFix(p.original, p.final, req.user?.id || null);
  res.json({ done });
});
router.get("/admin/pop/family-fix", async (_req, res) => {
  const r = await pool.query(`SELECT x.id, x.original, x.final, x.updated_at AS "updatedAt",
      (SELECT count(*) FROM pop.person p WHERE p.family = x.original AND NOT p.family_edited)::int AS remaining
    FROM pop.family_fix x ORDER BY remaining DESC, x.original`);
  res.json({ fixes: r.rows });
});
router.post("/admin/pop/family-fix", async (req, res) => {
  const p = fixPair(req.body);
  if (!p) return res.status(400).json({ error: "Données invalides" });
  await keepFix(p.original, p.final, req.user?.id || null);
  res.json({ ok: true });
});
router.patch("/admin/pop/family-fix/:id", async (req, res) => {
  const p = fixPair(req.body);
  if (!p) return res.status(400).json({ error: "Données invalides" });
  try {
    const r = await pool.query(`UPDATE pop.family_fix SET original = $2, final = $3, updated_at = now() WHERE id = $1`, [Number(req.params.id) || 0, p.original, p.final]);
    if (!r.rowCount) return res.status(404).json({ error: "Correction introuvable" });
  } catch (e) {
    if (e.code === "23505") return res.status(400).json({ error: "Une correction existe déjà pour ce nom" });
    throw e;
  }
  res.json({ ok: true });
});
router.delete("/admin/pop/family-fix/:id", async (req, res) => {
  const r = await pool.query(`DELETE FROM pop.family_fix WHERE id = $1`, [Number(req.params.id) || 0]);
  if (!r.rowCount) return res.status(404).json({ error: "Correction introuvable" });
  res.json({ ok: true });
});
router.post("/admin/pop/family-fix/:id/apply", async (req, res) => {
  const x = (await pool.query(`SELECT original, final FROM pop.family_fix WHERE id = $1`, [Number(req.params.id) || 0])).rows[0];
  if (!x) return res.status(404).json({ error: "Correction introuvable" });
  res.json({ done: await fixFamily(x.original, x.final) });
});

// ---------- rules kept by the admin ----------
function rulePair(b) {
  const ar = clip(b?.ar), lat = clip(b?.lat);
  if (!ar || script(ar) !== "ar") throw Object.assign(new Error("Le nom arabe doit être écrit en lettres arabes"), { status: 400 });
  if (!lat || script(lat) !== "lat") throw Object.assign(new Error("Le nom latin doit être écrit en lettres latines"), { status: 400 });
  return { ar, lat };
}
const ruleError = (e, res) => { if (e.status === 400) return res.status(400).json({ error: e.message }); throw e; };
// V0.9.7 — how many name cells each rule applies to (the whole name or one of its words). Before, every cell of the
// population was read into the server at each opening of the page (9.6 M persons × 5 names: the server blocked for
// more than an hour). Now: the database groups the cells into distinct names with their count, the keys are made on
// those names only (giving way to the other requests now and then), on demand (rules unfolded), and the result is kept
// until a change of the population (any write request of this module) or 6 hours.
const USES_TIMEOUT_MS = Number(process.env.POP_RULE_USES_TIMEOUT_MS) || 120_000;   // env: tests only
let usesCache = null;
const ruleList = async () => (await pool.query(`SELECT id, ar, lat, ar_key AS key, updated_at AS "updatedAt" FROM pop.name_rule ORDER BY ar`)).rows;
const cachedUses = keys => (usesCache && Date.now() - usesCache.at < PLACES_TTL_MS && keys.every(k => usesCache.byKey.has(k)) ? usesCache.byKey : null);
async function ruleUses(q, keys) {
  const hit = cachedUses(keys);
  if (hit) return hit;
  const stamp = usesCache;
  const rows = (await q(`SELECT v, count(*)::int AS n FROM (SELECT unnest(ARRAY[${NAME_FIELDS.map(f => f.col).join(", ")}]) AS v FROM pop.person) x
    WHERE coalesce(v, '') <> '' GROUP BY v`)).rows;
  const byKey = new Map(keys.map(k => [k, 0]));
  for (let i = 0; i < rows.length; i++) {
    const { v, n } = rows[i];
    for (const k of new Set([arKey(v), ...v.split(" ").map(arKey)])) if (byKey.has(k)) byKey.set(k, byKey.get(k) + n);
    if (i % 20_000 === 19_999) await new Promise(r => setImmediate(r));   // the other requests go on meanwhile
  }
  if (usesCache === stamp) usesCache = { at: Date.now(), byKey };       // not kept when the population changed meanwhile
  return byKey;
}
router.get("/admin/pop/rules", async (_req, res) => {
  const list = await ruleList(), uses = cachedUses(list.map(r => r.key));
  res.json({ rules: list.map(({ key, ...r }) => ({ ...r, uses: uses ? uses.get(key) || 0 : null })) });
});
/** V0.9.7 — the uses of the rules (asked when the rules are unfolded); a timeout gives a clear 503, the rules stay usable */
router.get("/admin/pop/rules/uses", search(async (req, res, q) => {
  const list = await ruleList();
  const uses = list.length ? await ruleUses(q, list.map(r => r.key)) : new Map();
  if (res.writableEnded || res.destroyed) return;
  res.json({ uses: Object.fromEntries(list.map(r => [r.id, uses.get(r.key) || 0])) });
}, { timeout: USES_TIMEOUT_MS, message: "Comptage trop long : les règles restent utilisables, réessayez plus tard." }));
// keep a rule (a new one, or the new Latin of an Arabic name already kept)
router.post("/admin/pop/rules", async (req, res) => {
  try {
    const { ar, lat } = rulePair(req.body);
    const r = await pool.query(`INSERT INTO pop.name_rule (ar, lat, ar_key, created_by) VALUES ($1, $2, $3, $4)
      ON CONFLICT (ar_key) DO UPDATE SET ar = EXCLUDED.ar, lat = EXCLUDED.lat, updated_at = now() RETURNING id`, [ar, lat, arKey(ar), req.user?.id || null]);
    res.json({ id: r.rows[0].id });
  } catch (e) { ruleError(e, res); }
});
router.patch("/admin/pop/rules/:id", async (req, res) => {
  try {
    const { ar, lat } = rulePair(req.body);
    const r = await pool.query(`UPDATE pop.name_rule SET ar = $2, lat = $3, ar_key = $4, updated_at = now() WHERE id = $1`, [Number(req.params.id) || 0, ar, lat, arKey(ar)]);
    if (!r.rowCount) return res.status(404).json({ error: "Règle introuvable" });
    res.json({ ok: true });
  } catch (e) {
    if (e.code === "23505") return res.status(400).json({ error: "Une règle existe déjà pour ce nom arabe" });
    ruleError(e, res);
  }
});
router.delete("/admin/pop/rules/:id", async (req, res) => {
  const r = await pool.query(`DELETE FROM pop.name_rule WHERE id = $1`, [Number(req.params.id) || 0]);
  if (!r.rowCount) return res.status(404).json({ error: "Règle introuvable" });
  res.json({ ok: true });
});

// erase everything (persons and imports), on the admin's explicit request
router.delete("/admin/pop", async (req, res) => {
  if (req.query.confirm !== "1") return res.status(400).json({ error: "Confirmation manquante" });
  const r = await pool.query(`DELETE FROM pop.person`);
  await pool.query(`DELETE FROM pop.import_batch`);
  res.json({ deleted: r.rowCount });
});

// ---- V0.8.89 — places and synthesis (a whole population imported in a LOCAL database, scripts/pop-bulk-import.mjs) ----
const LEVELS = { wilaya: "wilaya", delegation: "delegation", imada: "imada" };
const placeName = v => clip(v, 100);

/** GET /admin/pop/places → the places with their number of persons: wilaya, delegation, imada */
router.get("/admin/pop/places", async (_req, res) => {
  const r = await pool.query(`SELECT coalesce(wilaya, '') AS wilaya, coalesce(delegation, '') AS delegation, coalesce(imada, '') AS imada, count(*)::int AS n
    FROM pop.person GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`);
  res.json({ places: r.rows });
});

/** where a place is: a wilaya; a delegation in its wilaya; an imada in its delegation and wilaya */
function placeWhere(level, q, from) {
  const args = [from], conds = [`coalesce(${LEVELS[level]}, '') = $1`];
  if (level !== "wilaya") { args.push(String(q.wilaya ?? "")); conds.push(`coalesce(wilaya, '') = $${args.length}`); }
  if (level === "imada") { args.push(String(q.delegation ?? "")); conds.push(`coalesce(delegation, '') = $${args.length}`); }
  return { sql: conds.join(" AND "), args };
}

/** GET /admin/pop/places/preview?level&from&to&wilaya&delegation → persons concerned, and whether « to » already exists (merge) */
router.get("/admin/pop/places/preview", async (req, res) => {
  const level = LEVELS[req.query.level] ? req.query.level : null, from = String(req.query.from ?? ""), to = placeName(req.query.to);
  if (!level || !to) return res.status(400).json({ error: "Lieu ou nouveau nom manquant" });
  const w = placeWhere(level, req.query, from), t = placeWhere(level, req.query, to);
  const [a, b] = await Promise.all([pool.query(`SELECT count(*)::int AS n FROM pop.person WHERE ${w.sql}`, w.args),
    pool.query(`SELECT count(*)::int AS n FROM pop.person WHERE ${t.sql}`, t.args)]);
  res.json({ persons: a.rows[0].n, existing: b.rows[0].n });
});

/** POST /admin/pop/places/rename { level, from, to, wilaya?, delegation? } — rename or merge a place (persons and the
 * perimeter « Ville de Msaken »), one transaction, written in the journal */
router.post("/admin/pop/places/rename", async (req, res) => {
  const d = req.body || {}, level = LEVELS[d.level] ? d.level : null, from = String(d.from ?? ""), to = placeName(d.to);
  if (!level || !to) return res.status(400).json({ error: "Lieu ou nouveau nom manquant" });
  if (to === from) return res.status(400).json({ error: "Le nouveau nom est le même" });
  const w = placeWhere(level, d, from), col = LEVELS[level];
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const r = await client.query(`UPDATE pop.person SET ${col} = $${w.args.length + 1}, updated_at = now() WHERE ${w.sql}`, [...w.args, to]);
    let scope = 0;
    if (level === "delegation") scope = (await client.query(`UPDATE pop.scope_imada s SET delegation = $2 WHERE s.delegation = $1
      AND NOT EXISTS (SELECT 1 FROM pop.scope_imada x WHERE x.delegation = $2 AND x.imada = s.imada)`, [from, to])).rowCount;
    if (level === "imada") scope = (await client.query(`UPDATE pop.scope_imada s SET imada = $3 WHERE s.delegation = $1 AND s.imada = $2
      AND NOT EXISTS (SELECT 1 FROM pop.scope_imada x WHERE x.delegation = $1 AND x.imada = $3)`, [String(d.delegation ?? ""), from, to])).rowCount;
    await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES (NULL, 'population-place-rename', $1, $2)`,
      [{ level, from, to, wilaya: d.wilaya ?? null, delegation: d.delegation ?? null, persons: r.rowCount, scope }, req.user?.email || null]);
    await client.query("COMMIT");
    res.json({ persons: r.rowCount, scope });
  } catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; }
  finally { client.release(); }
});

// the synthesis: persons counted by imada and family name, with the wider family (the most frequent one of the group)
const SYNTH_G = `SELECT coalesce(wilaya, '') AS wilaya, coalesce(delegation, '') AS delegation, coalesce(imada, '') AS imada,
    coalesce(family, '') AS family, mode() WITHIN GROUP (ORDER BY clan) AS clan, count(*)::int AS n FROM pop.person GROUP BY 1, 2, 3, 4`;
export const SYNTH_THRESHOLDS = [1, 2, 3, 5, 10];

/** GET /admin/pop/synth/thresholds → for each threshold: lines, persons named, estimated sizes (CSV, online database) */
router.get("/admin/pop/synth/thresholds", async (_req, res) => {
  const r = await pool.query(`WITH g AS (${SYNTH_G}), t AS (SELECT unnest($1::int[]) AS t)
    SELECT t.t AS min, count(*) FILTER (WHERE g.n >= t.t AND g.family <> '')::int AS names,
      count(DISTINCT (g.wilaya, g.delegation, g.imada)) FILTER (WHERE g.n < t.t OR g.family = '')::int AS others,
      coalesce(sum(g.n) FILTER (WHERE g.n >= t.t AND g.family <> ''), 0)::bigint AS named,
      sum(g.n)::bigint AS total,
      coalesce(avg(octet_length(concat_ws(',', g.wilaya, g.delegation, g.imada, g.family, g.clan, g.n)) + 6) FILTER (WHERE g.n >= t.t), 60)::int AS line
    FROM g CROSS JOIN t GROUP BY t.t ORDER BY t.t`, [SYNTH_THRESHOLDS]);
  res.json({ thresholds: r.rows.map(x => { const lines = x.names + x.others;
    return { min: x.min, lines, names: x.names, others: x.others, named: Number(x.named), total: Number(x.total),
      csvBytes: lines * x.line, dbBytes: lines * 130 }; }) });
});

const csvCell = v => { const s = v == null ? "" : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
/** GET /admin/pop/synth/export.csv?min=5 → the synthesis: one line by imada and family name (n ≥ min), the others of
 * each imada together (« autres » = 1); exact totals, no person */
router.get("/admin/pop/synth/export.csv", async (req, res) => {
  const min = Math.max(1, Math.min(100, Number(req.query.min) || 5));
  const r = await pool.query(`WITH g AS (${SYNTH_G})
    SELECT wilaya, delegation, imada, family, clan, n, 0 AS others FROM g WHERE n >= $1 AND family <> ''
    UNION ALL SELECT wilaya, delegation, imada, '', '', sum(n)::int, 1 FROM g WHERE n < $1 OR family = '' GROUP BY 1, 2, 3
    ORDER BY 1, 2, 3, 7, 6 DESC, 4`, [min]);
  const day = new Date().toISOString().slice(0, 10);
  res.set("Content-Type", "text/csv; charset=utf-8").set("Content-Disposition", `attachment; filename="synthese_imada_min${min}_${day}.csv"`);
  const out = ["\uFEFFwilaya,delegation,imada,famille,grande_famille,nombre,autres"];
  for (const x of r.rows) out.push([x.wilaya, x.delegation, x.imada, x.family, x.clan || x.family, x.n, x.others].map(csvCell).join(","));
  await pool.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES (NULL, 'population-synthesis-export', $1, $2)`,
    [{ min, lines: r.rows.length }, req.user?.email || null]);
  res.send(out.join("\n") + "\n");
});

export const population = router;
