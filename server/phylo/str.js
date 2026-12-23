import { Router } from "express";
import { createHash, randomUUID } from "node:crypto";
import { pool } from "../db.js";
import { requireUser } from "../roles.js";
import { Bad, log, tx, mayEdit, isAdmin } from "./common.js";
import { countryCode } from "./countries.js";
import { wordsOf } from "../library.js";
import { placeWritings, suggestTrees } from "./position.js";
import { importReport, migrateStrReport } from "./strReport.js";

// V0.8.7 — Y-STR values of the members of a Y-SNP tree.
// • phylo.str_marker: the reference (FTDNA order up to Y-111, aliases, multi-copy and computed markers); markers
//   outside FTDNA (YSEQ…) are added by editors. No marker is mandatory.
// • phylo.str_value: one value per member and marker, normalised (« 13 », « 13.2 », multi-copy « 11-14 » sorted).
// • phylo.str_panel: custom panels (named lists of markers) next to the standard Y-12…Y-111.
// • phylo.str_mapping: how an unknown column header of an imported file was mapped (remembered for the next file).
// GENETIC DATA: values follow the visibility of the member (readers: « members »/« public » ones only).
/** V0.8.126 import batches remember the content (sha256 of the text) and the job that wrote them */
export async function migrateStrJobs() {
  await pool.query(`
    ALTER TABLE phylo.str_batch ADD COLUMN IF NOT EXISTS file_hash TEXT;
    ALTER TABLE phylo.str_batch ADD COLUMN IF NOT EXISTS job_id    TEXT;
    CREATE INDEX IF NOT EXISTS phylo_str_batch_fname ON phylo.str_batch (lower(file_name)) WHERE file_name IS NOT NULL;
    CREATE INDEX IF NOT EXISTS phylo_str_batch_hash  ON phylo.str_batch (file_hash) WHERE file_hash IS NOT NULL;
    CREATE INDEX IF NOT EXISTS phylo_str_batch_job   ON phylo.str_batch (job_id) WHERE job_id IS NOT NULL;
  `);
  await migrateStrReport(pool);                                 // V0.8.131 the import report
}

export async function migrateStr() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS phylo.str_marker (
      name        TEXT PRIMARY KEY,
      ftdna_order INT,
      panel       TEXT,
      kind        TEXT NOT NULL DEFAULT 'simple' CHECK (kind IN ('simple', 'multi', 'computed')),
      copies      INT NOT NULL DEFAULT 1,
      formula     TEXT,
      aliases     TEXT[] NOT NULL DEFAULT '{}',
      builtin     BOOLEAN NOT NULL DEFAULT false,
      created_by  TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS phylo.str_value (
      sample_id  INT NOT NULL REFERENCES phylo.sample(id) ON DELETE CASCADE,
      marker     TEXT NOT NULL REFERENCES phylo.str_marker(name) ON UPDATE CASCADE ON DELETE CASCADE,
      value      TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_by TEXT,
      PRIMARY KEY (sample_id, marker));
    CREATE TABLE IF NOT EXISTS phylo.str_panel (
      id         SERIAL PRIMARY KEY,
      name       TEXT NOT NULL UNIQUE,
      markers    TEXT[] NOT NULL DEFAULT '{}',
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    CREATE TABLE IF NOT EXISTS phylo.str_mapping (
      header     TEXT PRIMARY KEY,
      target     TEXT NOT NULL,
      updated_by TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
  `);
  // the reference itself (marker names: public knowledge, not data of anyone) — added once, never overwritten
  let order = 0;
  for (const [panel, list] of FTDNA) for (const m of list) {
    const [name, copies = 1, aliases = []] = Array.isArray(m) ? m : [m];
    order += copies;
    await pool.query(`INSERT INTO phylo.str_marker (name, ftdna_order, panel, kind, copies, aliases, builtin)
                      VALUES ($1, $2, $3, $4, $5, $6, true) ON CONFLICT (name) DO NOTHING`,
                     [name, order - copies + 1, panel, copies > 1 ? "multi" : "simple", copies, aliases]);
  }
  // V0.8.117 markers of the forensic kits read in scientific articles (Yfiler Plus, PowerPlex Y23) that the FTDNA panels lack
  for (const [name, copies, aliases] of EXTRA)
    await pool.query(`INSERT INTO phylo.str_marker (name, kind, copies, aliases, builtin) VALUES ($1, $2, $3, $4, true) ON CONFLICT (name) DO NOTHING`,
                     [name, copies > 1 ? "multi" : "simple", copies, aliases]);
  await pool.query(`INSERT INTO phylo.str_marker (name, panel, kind, formula, aliases, builtin) VALUES ('DYS389ii-i', 'Y-12', 'computed', 'DYS389II-DYS389I', '{DYS389B}', true)
                    ON CONFLICT (name) DO NOTHING`);
}

// FTDNA order (Y-12 → Y-111). [name, copies, aliases]
const FTDNA = [
  ["Y-12", ["DYS393", "DYS390", ["DYS19", 1, ["DYS394"]], "DYS391", ["DYS385", 2], "DYS426", "DYS388", "DYS439", ["DYS389I", 1, ["DYS389-1", "DYS389.1"]], "DYS392",
            ["DYS389II", 1, ["DYS389-2", "DYS389.2"]]]],
  ["Y-25", ["DYS458", ["DYS459", 2], "DYS455", "DYS454", "DYS447", "DYS437", "DYS448", "DYS449", ["DYS464", 4]]],
  ["Y-37", ["DYS460", ["Y-GATA-H4", 1, ["GATA-H4", "GATAH4", "YGATAH4"]], ["YCAII", 2, ["YCA", "YCA-II"]], "DYS456", "DYS607", "DYS576", "DYS570", ["CDY", 2], "DYS442", "DYS438"]],
  ["Y-67", ["DYS531", "DYS578", ["DYF395S1", 2], "DYS590", "DYS537", "DYS641", "DYS472", "DYF406S1", "DYS511", "DYS425", ["DYS413", 2], "DYS557", "DYS594", "DYS436",
            "DYS490", "DYS534", "DYS450", "DYS444", "DYS481", "DYS520", "DYS446", "DYS617", "DYS568", "DYS487", "DYS572", "DYS640", "DYS492", "DYS565"]],
  ["Y-111", ["DYS710", "DYS485", "DYS632", "DYS495", "DYS540", "DYS714", "DYS716", "DYS717", "DYS505", "DYS556", "DYS549", "DYS589", "DYS522", "DYS494", "DYS533",
             "DYS636", "DYS575", "DYS638", "DYS462", "DYS452", "DYS445", ["Y-GATA-A10", 1, ["GATA-A10", "GATAA10", "YGATAA10"]], "DYS463", "DYS441",
             ["Y-GGAAT-1B07", 1, ["GGAAT1B07", "YGGAAT1B07", "GGAAT-1B07"]], "DYS525", "DYS712", "DYS593", "DYS650", "DYS532", "DYS715", "DYS504", "DYS513",
             "DYS561", "DYS552", "DYS726", "DYS635", "DYS587", "DYS643", "DYS497", "DYS510", "DYS434", "DYS461", "DYS435"]],
];
export const STANDARD = FTDNA.map(([p]) => p);
const EXTRA = [["DYS518", 1, []], ["DYS627", 1, []], ["DYF387S1", 2, ["DYF387"]]];

// ---------------------------------------------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------------------------------------------
const EMPTY = new Set(["", "-", "–", "—", "?", "na", "n/a", "nd", "null", "x"]);
/** Normalised value of a marker, or { error } — null when the cell is empty */
export function normValue(raw, m) {
  const s = String(raw ?? "").trim().replace(/\s+/g, " ");
  if (EMPTY.has(s.toLowerCase())) return null;
  if (m.kind === "computed") return { error: "valeur calculée, non importée" };
  const parts = s.split(/\s*[-,/; ]\s*/).filter(Boolean);
  if (!parts.every(p => /^\d{1,3}(\.\d)?$/.test(p))) return { error: "valeur non numérique" };
  if (m.kind !== "multi" && parts.length > 1) return { error: "plusieurs valeurs pour un marqueur simple" };
  if (parts.length > 8) return { error: "trop de copies" };
  return { value: parts.map(Number).sort((a, b) => a - b).map(String).join("-") };
}

const norm = h => String(h ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[\s_.\-#:()/'’°]/g, "");

/** The reference: markers, index of names/aliases, custom panels */
export async function reference(db = pool) {
  const markers = (await db.query(`SELECT name, ftdna_order AS "order", panel, kind, copies, formula, aliases, builtin FROM phylo.str_marker
                                    ORDER BY ftdna_order NULLS LAST, name`)).rows;
  const panels = (await db.query(`SELECT id, name, markers FROM phylo.str_panel ORDER BY name`)).rows;
  const index = new Map();
  for (const m of markers) {
    for (const a of [m.name, ...m.aliases]) index.set(norm(a), m);
    if (m.kind === "multi") for (let i = 0; i < Math.max(m.copies, 4); i++) index.set(norm(m.name) + "abcdefgh"[i], m);
    // V0.8.117 the writings of the articles: « DYS385a/b », « YCAII a/b », « DYF387S1a/b »
    if (m.kind === "multi") for (const s of ["ab", "abc", "abcd"]) if (!index.has(norm(m.name) + s)) index.set(norm(m.name) + s, m);
  }
  for (const a of ["gatah41", "ygatah41", "gatah4.1"]) if (!index.has(norm(a)) && markers.some(m => m.name === "Y-GATA-H4")) index.set(norm(a), markers.find(m => m.name === "Y-GATA-H4"));
  for (const [a, b] of [["dys389i", "DYS389I"], ["dys3891", "DYS389I"], ["dys389ii", "DYS389II"], ["dys3892", "DYS389II"], ["dys389iii", "DYS389ii-i"]])
    if (markers.some(m => m.name === b)) index.set(a, markers.find(m => m.name === b));
  return { markers, panels, index, byName: new Map(markers.map(m => [m.name, m])) };
}
function lookup(ref, header) {
  const n = norm(header);
  return ref.index.get(n) || (/^\d{2,3}$/.test(n) ? ref.index.get("dys" + n) : null) || null;
}
/** Markers of a panel, in order: standard (« Y-37 » = Y-12…Y-37) or custom (« c:3 ») */
export function panelMarkers(ref, panel) {
  if (STANDARD.includes(panel)) {
    const upto = STANDARD.slice(0, STANDARD.indexOf(panel) + 1);
    return ref.markers.filter(m => upto.includes(m.panel) && m.kind !== "computed");
  }
  const c = ref.panels.find(p => `c:${p.id}` === panel);
  if (!c) throw new Bad(400, "Panel introuvable");
  return c.markers.map(n => ref.byName.get(n)).filter(m => m && m.kind !== "computed");
}

// ---------------------------------------------------------------------------------------------------------------
// Import: parsing of a CSV / TSV / pasted text into records { kit, nameLat, nameAr, country, haplogroup, cells: [[header, value]] }
// ---------------------------------------------------------------------------------------------------------------
const ROLES = {
  "@kit": ["kit", "kitnumber", "kitno", "kitnr", "kitid", "kitcode", "codedukit", "numerodekit", "id", "sample", "sampleid", "yseqid", "ftdnakit", "ftdnaid", "رقمالعدة"],
  "@nameLat": ["name", "fullname", "paternalancestorname", "ancestor", "namelat", "nomlatin", "nomcomplet", "membre", "member"],
  "@firstName": ["prenom", "firstname", "givenname", "forename", "الاسمالشخصي"],
  "@familyName": ["nom", "lastname", "surname", "familyname", "nomdefamille", "اللقب", "العائلة"],
  "@nameAr": ["namear", "nomarabe", "nomenarabe", "arabicname", "الاسم", "الإسم", "اسم"],
  "@country": ["country", "pays", "origin", "origine", "countryoforigin", "paysdorigine", "البلد"],
  "@region": ["region", "province", "governorate", "gouvernorat", "wilaya", "state", "الولاية", "المنطقة"],
  "@place": ["ville", "city", "town", "village", "lieu", "place", "localite", "locality", "المدينة", "القرية"],
  "@tribe": ["tribu", "tribe", "clan", "arch", "القبيلة", "العرش"],
  "@lab": ["lab", "laboratoire", "laboratory", "company", "testingcompany", "المختبر"],
  // V0.8.115 « avec personnes »: the SmartDNA number of a person of a family tree, and its role for the kit
  "@personId": ["numerosmartdna", "nsmartdna", "smartdna", "smartdnaid", "idsmartdna", "personid", "idpersonne", "numeropersonne", "personneid", "رقمsmartdna"],
  "@role": ["role", "lien", "relation", "lienparente", "roledelapersonne", "الدور", "الصلة"],
  // V0.8.123 FTDNA project files: the test bought (« Y-DNA67 », « Big Y-700 »…) and the group of the project's results page
  "@test": ["test", "testtype", "typedetest", "typetest"],
  "@group": ["groupeftdna", "ftdnagroup", "groupeduprojet", "projectgroup", "groupe", "group"],
  "@haplogroup": ["haplogroup", "haplogroupe", "yhaplogroup", "haplo", "snp", "terminalsnp", "branch", "branche", "subclade", "yfullbranch", "clade"],
};
const ROLE_OF = new Map(Object.entries(ROLES).flatMap(([r, l]) => l.map(h => [h, r])));
export const TARGETS = [...Object.keys(ROLES), "@ignore"];

// V0.8.123 « Fichier texte projet FTDNA » (Y-DNA Classic Chart of a project, saved as text): the column names first, one per
// line (Kit Number, Paternal Ancestor Name, Country, Haplogroup, Test, DYS393…), then for each group of the project its title
// (a line without tab), its MIN / MAX / MODE lines (skipped) and its kits (tab separated, « » for a missing value). Turned
// into an ordinary table: the column names in one line, one line per kit, the group title in a last column « Groupe FTDNA ».
export function ftdnaProject(text) {
  const lines = String(text ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i++;
  const head = [];
  for (; i < lines.length && !lines[i].includes("\t"); i++) if (lines[i].trim()) head.push(lines[i].trim());
  // the title of the first group comes right after the column names, without tab: « 1. J-M102… », « ZZ. Group 33 - … »
  let group = "", groups = 0, stats = 0, empty = 0, bad = 0;
  while (head.length && (/^\S+\.\s/.test(head[head.length - 1]) || head[head.length - 1].length > 40)) { group = head.pop(); groups++; }
  if (head.length < 6 || !/^kit/i.test(head[0]) || head.some(h => /[,;]/.test(h))) return null;     // a CSV is never taken for it
  const rows = [[...head, "Groupe FTDNA"]];
  for (; i < lines.length; i++) {
    const l = lines[i];
    if (!l.trim()) continue;
    if (!l.includes("\t")) { group = l.trim(); groups++; continue; }
    const cells = l.split("\t").map(c => c.trim());
    if (/^(min|max|mode|modal)$/i.test(cells[0])) { stats++; continue; }
    if (!cells.some(Boolean)) { empty++; continue; }
    if (!cells[0]) { bad++; continue; }
    while (cells.length < head.length) cells.push("");
    rows.push([...cells.slice(0, head.length), group]);
  }
  return rows.length > 1 ? { rows, info: { columns: head.length, groups, stats, empty, bad, kits: rows.length - 1 } } : null;
}

function splitRows(text) {
  const lines = String(text ?? "").replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n").filter(l => l.trim());
  if (!lines.length) return { rows: [], delimiter: "" };
  const first = lines[0];
  const delimiter = first.includes("\t") ? "\t" : (first.split(";").length > first.split(",").length ? ";" : (first.includes(",") ? "," : " "));
  if (delimiter === " ") return { rows: lines.map(l => l.trim().split(/\s+/)), delimiter };
  const rows = [];
  for (const l of lines) {                                     // CSV with quotes ("15,16,17,17")
    const cells = []; let cur = "", q = false;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (q) { if (c === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"' && !cur.trim()) q = true;
      else if (c === delimiter) { cells.push(cur.trim()); cur = ""; }
      else cur += c;
    }
    cells.push(cur.trim());
    rows.push(cells);
  }
  return { rows, delimiter };
}

/** The target of a column header: a marker name, a role (@kit…) or @ignore; the user's mapping first, then the remembered one */
/** What the application proposes by itself for a header: a marker (name or alias) or a role */
function autoTarget(ref, header) { return lookup(ref, header)?.name || ROLE_OF.get(norm(header)) || null; }
function targetOf(ref, header, mapping, remembered) {
  if (mapping && Object.hasOwn(mapping, header)) return mapping[header];
  return remembered.get(norm(header)) || autoTarget(ref, header);
}

// V0.8.111: files up to 10 MB (about 18 000 lines of a Y-111 overview): 20 000 lines; the preview sends the details of
// the first PREVIEW_ROWS lines only (the summary counts them all); members, values and branches are read in bulk
export const MAX_LINES = 20000, PREVIEW_ROWS = 500;
export function parseImport(ref, body, remembered = new Map()) {
  // V0.8.123 format « ftdna »: the text file of an FTDNA project (also recognised by itself when the format is « autres »)
  const fp = body.layout === "values" && body.format !== "ftdna" ? null : ftdnaProject(body.text);
  if (body.format === "ftdna" && !fp) throw new Bad(400, "Ce texte n’a pas la forme d’un fichier de projet FTDNA (noms des colonnes un par ligne, puis les groupes et leurs kits)");
  const { rows, delimiter } = fp ? { rows: fp.rows, delimiter: "\t" } : splitRows(body.text);
  if (!rows.length) throw new Bad(400, "Rien à importer : collez des valeurs ou choisissez un fichier");
  if (rows.length > MAX_LINES + 1 || rows.some(r => r.length > 400)) throw new Bad(400, "Fichier trop grand (20 000 lignes et 400 colonnes au plus)");
  const mapping = body.mapping && typeof body.mapping === "object" ? body.mapping : null;
  const countMarkers = cells => cells.filter(h => lookup(ref, h)).length;
  let layout = fp ? "rows" : ["rows", "columns", "values"].includes(body.layout) ? body.layout : null;
  if (!layout) {
    // a header row (or first column) holds marker names — or at least one marker next to a kit / name column
    const score = cells => { const k = countMarkers(cells); return k >= 2 || (k && cells.some(h => ROLE_OF.get(norm(h)))) ? k : 0; };
    const a = score(rows[0]), b = score(rows.map(r => r[0]));
    layout = a && a >= b ? "rows" : b ? "columns" : "values";
  }
  if (layout === "values") return { layout, delimiter, ...parseValues(ref, rows, body) };
  let table = rows;
  if (layout === "columns") {                                  // one marker per row, one kit per column: transpose
    const w = Math.max(...rows.map(r => r.length));
    table = Array.from({ length: w }, (_, j) => rows.map(r => r[j] ?? ""));
    if (!targetOf(ref, table[0][0], mapping, remembered) || /^(markers?|marqueurs?|str|locus|loci|)$/i.test(table[0][0].trim())) table[0][0] = table[0][0] || "Kit";
  }
  const headers = table[0];
  const columns = headers.map((h, i) => {
    let target = targetOf(ref, h, mapping, remembered);
    if (layout === "columns" && i === 0 && !target) target = "@kit";
    const sample = table.slice(1).map(r => r[i]).find(x => x && x.trim()) || "";
    return { index: i, header: h, target, auto: autoTarget(ref, h), known: Boolean(autoTarget(ref, h)), sample: sample.slice(0, 40) };
  });
  const records = table.slice(1).map((r, k) => {
    const rec = { line: k + 1, cells: [] };
    columns.forEach((c, i) => {
      const v = (r[i] ?? "").trim();
      if (!c.target || c.target === "@ignore") return;
      if (c.target.startsWith("@")) { if (v) rec[c.target.slice(1)] = v; }
      else rec.cells.push([c.target, v]);
    });
    return rec;
  }).filter(rec => rec.cells.some(([, v]) => v) || rec.kit);
  return { layout, delimiter, columns, records, ...(fp ? { ftdna: fp.info } : {}) };
}

/** A bare line of values (FTDNA / YSEQ copy) read in the order of a panel */
function parseValues(ref, rows, body) {
  if (!body.panel) throw new Bad(400, "Valeurs sans en-tête : choisissez le panel (ordre des marqueurs)");
  if (rows.length > 1) throw new Bad(400, "Valeurs sans en-tête : une seule ligne (un seul kit) à la fois");
  const markers = panelMarkers(ref, body.panel);
  const tokens = rows[0].join(" ").trim().split(/[\s,;|]+/).filter(Boolean);
  const cells = []; let i = 0;
  for (const m of markers) {
    if (i >= tokens.length) break;
    if (m.kind === "multi" && !/\d-\d/.test(tokens[i]) && !EMPTY.has(tokens[i])) { cells.push([m.name, tokens.slice(i, i + m.copies).join("-")]); i += m.copies; }
    else { cells.push([m.name, tokens[i]]); i++; }
  }
  if (i !== tokens.length || cells.length !== markers.length)
    throw new Bad(400, "Le nombre de valeurs ne correspond pas au panel choisi", { expected: markers.length, got: tokens.length });
  return { columns: [], records: [{ line: 1, cells, kit: body.kit ? String(body.kit).trim() : undefined, nameLat: body.nameLat ? String(body.nameLat).trim() : undefined }] };
}

// ---------------------------------------------------------------------------------------------------------------
// Import: matching with the members of the tree and comparison with their values (preview and apply share it)
// ---------------------------------------------------------------------------------------------------------------
/** The branch a haplogroup written in a file means: a remembered alias (V0.8.10), else a branch or SNP name of the tree */
export const haploKey = h => String(h ?? "").trim().toLowerCase().replace(/\s+/g, "");
export async function branchOf(db, treeId, haplo) {
  const h = String(haplo || "").trim();
  if (!h) return null;
  const al = (await db.query(`SELECT n.id, n.name FROM phylo.haplo_alias a JOIN phylo.node n ON n.id = a.node_id WHERE a.tree_id = $1 AND a.alias = $2`, [treeId, haploKey(h)])).rows[0];
  if (al) return { ...al, from: "alias" };
  const names = [h, h.replace(/^[A-Z]{1,2}\d*[a-z0-9]*-/, ""), h.replace(/\*$/, "")];
  const r = await db.query(`
    SELECT n.id, n.name FROM phylo.node n WHERE n.tree_id = $1 AND lower(n.name) = ANY($2)
    UNION ALL
    SELECT n.id, n.name FROM phylo.snp s JOIN phylo.node n ON n.id = s.node_id
     WHERE s.tree_id = $1 AND (lower(s.name) = ANY($2) OR EXISTS (SELECT 1 FROM unnest(s.aliases) a WHERE lower(a) = ANY($2)))
    LIMIT 1`, [treeId, names.map(x => x.toLowerCase())]);
  return r.rows[0] ? { ...r.rows[0], from: "file" } : null;
}
/** A guess for an unknown haplogroup: a word of it that is the name of a SNP or of a branch of the tree (never applied by itself) */
export async function suggestBranch(db, treeId, haplo) {
  const words = [...new Set(String(haplo || "").split(/[^A-Za-z0-9.]+/).filter(w => w.length >= 3).map(w => w.toLowerCase()))];
  if (!words.length) return null;
  const r = await db.query(`
    SELECT n.id, n.name FROM phylo.snp s JOIN phylo.node n ON n.id = s.node_id
     WHERE s.tree_id = $1 AND (lower(s.name) = ANY($2) OR EXISTS (SELECT 1 FROM unnest(s.aliases) a WHERE lower(a) = ANY($2)))
    UNION ALL
    SELECT n.id, n.name FROM phylo.node n WHERE n.tree_id = $1 AND lower(split_part(n.name, '-', 2)) = ANY($2)
    LIMIT 1`, [treeId, words]);
  return r.rows[0] || null;
}

/** A place or a tribe of the Library whose name (or a variant) is exactly this text, whatever accents and case; only when unique */
export async function matchLib(db, table, text, country) {
  const glued = wordsOf(text).join("");
  if (!glued) return null;
  const r = await db.query(`SELECT id, name_lat, name_ar, variants ${table === "place" ? ", country" : ""} FROM lib.${table}
                             WHERE (keys || ' ') LIKE $1 ${table === "place" && country ? "AND country = $2" : ""} LIMIT 20`,
                           [`% ${glued} %`, ...(table === "place" && country ? [country] : [])]);
  const exact = r.rows.filter(x => [x.name_lat, x.name_ar, ...(x.variants || [])].some(n => n && wordsOf(n).join("") === glued));
  return exact.length === 1 ? { id: exact[0].id, name: exact[0].name_lat || exact[0].name_ar } : null;
}

// information about the person a row may carry (all optional) → columns of phylo.sample
const INFO = [["nameLat", "label"], ["firstName", "first_name"], ["familyName", "family_name"], ["nameAr", "name_ar"], ["country", "country"],
  ["region", "region"], ["place", "place"], ["tribe", "tribe"], ["lab", "lab"], ["haplogroup", "haplo_declared"], ["test", "test"], ["group", "notes"]];

// V0.8.112 — a kit code compared without case, spaces, dots, dashes, underscores or slashes (« B-1234 » = « b1234 »)
export const kitKey = k => String(k ?? "").toLowerCase().replace(/[\s._\-/]/g, "");
const KIT_SQL = x => `regexp_replace(lower(${x}), '[[:space:]._/-]', '', 'g')`;
const perCopy = v => String(v).split("-").length;
// V0.8.115 — « avec personnes » (administrator): the person of a family tree named on a line, by SmartDNA number, else by
// name (latin or Arabic, men only, in the chosen family tree if any): sure (number) · probable (one name) · choose · none
const PERSON_SQL = `SELECT p.id, p.first_name_lat AS "firstLat", p.family_name_lat AS "familyLat", p.first_name_ar AS "firstAr", p.family_name_ar AS "familyAr",
       p.birth_year AS "birthYear", f.first_name_lat AS "fatherLat", f.first_name_ar AS "fatherAr", p.gender,
       (SELECT fm.slug FROM tree.family_person fp JOIN tree.family fm ON fm.id = fp.family_id WHERE fp.person_id = p.id ORDER BY fm.id LIMIT 1) AS tree
  FROM tree.person p LEFT JOIN tree.person f ON f.id = p.father_id`;
export const roleOf = v => (/lign|line|kin|same|m[eê]me|famil|cousin|p[eè]re|father|fr[eè]re|brother|oncle|uncle|grand|نفس|سلال|أب|اب|أخ|اخ|عم|جد/i.test(String(v ?? "")) ? "line" : "tested");
async function findPersons(db, rec, family) {
  const conds = [], args = [];
  const a = v => { args.push(v); return `$${args.length}`; };
  const low = v => String(v).replace(/\s+/g, " ").trim().toLowerCase();
  if (rec.firstName && rec.familyName) {
    const f = a(low(rec.firstName)), g = a(low(rec.familyName));
    conds.push(`(lower(p.first_name_lat) = ${f} AND lower(p.family_name_lat) = ${g}) OR (p.first_name_ar = ${f} AND p.family_name_ar = ${g})`);
  }
  if (rec.nameLat) conds.push(`lower(concat_ws(' ', p.first_name_lat, p.family_name_lat)) = ${a(low(rec.nameLat))}`);
  if (rec.nameAr) conds.push(`concat_ws(' ', p.first_name_ar, p.family_name_ar) = ${a(low(rec.nameAr))}`);
  if (!conds.length) return [];
  const fam = family ? ` AND EXISTS (SELECT 1 FROM tree.family_person fp JOIN tree.family fm ON fm.id = fp.family_id WHERE fp.person_id = p.id AND fm.slug = ${a(String(family))})` : "";
  return (await db.query(`${PERSON_SQL} WHERE (${conds.join(" OR ")}) AND p.gender IS DISTINCT FROM 'F'${fam} ORDER BY p.id LIMIT 6`, args)).rows;
}
async function personOf(db, rec, over, family, cache) {
  const role = over?.role === "line" || over?.role === "tested" ? over.role : roleOf(rec.role);
  const one = async id => { if (!cache.has(`#${id}`)) cache.set(`#${id}`, (await db.query(`${PERSON_SQL} WHERE p.id = $1`, [id])).rows[0] || null); return cache.get(`#${id}`); };
  if (over && over.personId !== undefined) {
    const id = Number(over.personId) || 0;
    if (!id) return { status: "none", role, reason: "aucune personne (choix)" };
    const p = await one(id);
    return p ? { status: "chosen", role, ...p } : { status: "none", role, reason: "numéro introuvable" };
  }
  if (rec.personId) {
    const id = Number(String(rec.personId).replace(/[^0-9]/g, "")) || 0;
    const p = id ? await one(id) : null;
    return p ? { status: "sure", role, ...p } : { status: "none", role, reason: "numéro introuvable" };
  }
  const k = `n|${family || ""}|${rec.firstName || ""}|${rec.familyName || ""}|${rec.nameLat || ""}|${rec.nameAr || ""}`;
  if (!cache.has(k)) cache.set(k, await findPersons(db, rec, family));
  const l = cache.get(k);
  if (l.length === 1) return { status: "probable", role, ...l[0] };
  if (l.length > 1) return { status: "choose", role, candidates: l.slice(0, 5) };
  return { status: "none", role, reason: rec.firstName || rec.familyName || rec.nameLat || rec.nameAr ? "nom introuvable" : "ni numéro ni nom" };
}

async function plan(db, tree, ref, body, user) {
  // V0.8.115 three kinds of import: « str » (values only: a haplogroup column is ignored), « haplo » (with the haplogroup),
  // « persons » (with the haplogroup and the persons of the family trees, administrator); tree.id null = kits kept without tree
  const kind = ["str", "persons"].includes(body.kind) ? body.kind : "haplo";
  if (kind === "persons" && !isAdmin(user)) throw new Bad(403, "Seul l’administrateur relie une personne de l’arbre généalogique");
  const free = tree.id == null;
  const TREE = col => (free ? `${col} IS NULL AND $1::int IS NULL` : `${col} = $1`);
  const remembered = new Map((await db.query(`SELECT header, target FROM phylo.str_mapping`)).rows.map(r => [r.header, r.target]));
  const parsed = parseImport(ref, body, remembered);
  // V0.8.117 the markers named on the first line (an article's own set, kept on the batch) and the values a complete line holds;
  // minValues « header » = all of them; a prefix (« Ferri2025- ») keeps the sample codes of two articles apart
  const headerMarkers = [...new Set((parsed.columns || []).map(c => c.target).filter(x => x && !x.startsWith("@") && ref.byName.get(x)?.kind !== "computed" && ref.byName.has(x)))];
  const headerValues = headerMarkers.reduce((a, n) => a + (ref.byName.get(n).copies || 1), 0);
  const minValues = body.minValues === "header" ? headerValues
    : body.minValues === undefined || body.minValues === null || body.minValues === "" ? 12 : Math.max(0, Math.min(400, Math.floor(Number(body.minValues)) || 0));
  const prefix = kitPrefixOf(body.kitPrefix);
  if (prefix) for (const rec of parsed.records)
    rec.kit = rec.kit ? (kitKey(rec.kit).startsWith(kitKey(prefix)) ? rec.kit : prefix + rec.kit) : `${prefix}${rec.line}`;
  const over = body.rows && typeof body.rows === "object" ? body.rows : {};
  const deflt = !free && body.nodeId && body.fallback === "default"
    ? (await db.query(`SELECT id, name FROM phylo.node WHERE id = $1 AND tree_id = $2`, [Number(body.nodeId) || 0, tree.id])).rows[0] : null;
  const seenKits = new Set();
  // bulk reads (one query each instead of one per line): members of the tree by kit, their values; branches cached by haplogroup
  const kits = [...new Set(parsed.records.map(r => r.kit && kitKey(r.kit)).filter(Boolean))];
  const byKit = new Map((await db.query(`SELECT * FROM phylo.sample WHERE ${TREE("tree_id")} AND ${KIT_SQL("kit")} = ANY($2::text[])`, [tree.id, kits])).rows.map(m => [kitKey(m.kit), m]));
  // V0.8.112 the same kit in another Y-SNP tree (never created twice without the user's approval)
  const elsewhere = new Map();
  for (const x of (await db.query(`SELECT s.id, s.kit, t.slug, t.root_name AS name, (SELECT count(*)::int FROM phylo.str_value v WHERE v.sample_id = s.id) AS markers
                                     FROM phylo.sample s LEFT JOIN phylo.tree t ON t.id = s.tree_id WHERE ${free ? "s.tree_id IS NOT NULL AND $1::int IS NULL" : "s.tree_id IS DISTINCT FROM $1"} AND ${KIT_SQL("s.kit")} = ANY($2::text[])`, [tree.id, kits])).rows) {
    const k = kitKey(x.kit);
    if (!elsewhere.has(k)) elsewhere.set(k, []);
    elsewhere.get(k).push({ id: x.id, kit: x.kit, tree: x.slug, treeName: x.name, markers: x.markers });
  }
  // kits already there: « update » (all, complete / replace), « skip » (none), « decide » (kit by kit, V0.8.112)
  const existingMode = ["skip", "decide"].includes(body.existing) ? body.existing : "update";
  const approve = body.approve && typeof body.approve === "object" ? body.approve : {};
  const approveCat = body.approveCat && typeof body.approveCat === "object" ? body.approveCat : {};
  const approved = (line, cat, def) => (typeof approve[line] === "boolean" ? approve[line] : typeof approveCat[cat] === "boolean" ? approveCat[cat] : def);
  const oldOf = new Map();
  for (const v of (await db.query(`SELECT sample_id, marker, value FROM phylo.str_value WHERE sample_id = ANY($1::int[])`, [[...byKit.values()].map(m => m.id)])).rows) {
    if (!oldOf.has(v.sample_id)) oldOf.set(v.sample_id, new Map());
    oldOf.get(v.sample_id).set(v.marker, v.value);
  }
  const memo = new Map();
  const once = (k, f) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k); };
  const out = [];
  const cacheLib = new Map();
  const lib = async (table, text, cc) => { const k = `${table}|${cc}|${text}`; if (!cacheLib.has(k)) cacheLib.set(k, await matchLib(db, table, text, cc)); return cacheLib.get(k); };
  const pcache = new Map();
  for (const rec of parsed.records) {
    if (kind === "str") delete rec.haplogroup;
    if (kind !== "persons") { delete rec.personId; delete rec.role; }
    if (!rec.nameLat && (rec.firstName || rec.familyName)) rec.nameLat = [rec.firstName, rec.familyName].filter(Boolean).join(" ");
    if (!rec.lab && body.lab) rec.lab = String(body.lab);
    const row = { line: rec.line, kit: rec.kit || null, name: rec.nameLat || rec.nameAr || null, haplogroup: rec.haplogroup || null, values: [], warnings: [] };
    out.push(row);
    // the member: by kit code in this tree, or the one the import was opened for; else a new one
    let member = null;
    if (rec.kit) {
      if (seenKits.has(kitKey(rec.kit))) { row.action = "refused"; row.reason = "kit en double dans le fichier"; continue; }
      seenKits.add(kitKey(rec.kit));
      member = byKit.get(kitKey(rec.kit));
      if (member && member.kit !== rec.kit) row.warnings.push(["même kit écrit autrement dans l’arbre : {{k}}", { k: member.kit }]);   // [key, params]: translated by the client
    }
    if (!member && body.memberId && parsed.layout === "values")
      member = (await db.query(`SELECT * FROM phylo.sample WHERE ${TREE("tree_id")} AND id = $2`, [tree.id, Number(body.memberId) || 0])).rows[0];
    // V0.8.111 « ignorer les kits déjà présents »: a kit already in the tree is left as it is (values, information, batches)
    if (member && body.existing === "skip") {
      row.action = "existing"; row.memberId = member.id; row.nodeId = member.node_id;
      row.name = member.label || member.name_ar || row.name; row.kit = member.kit || row.kit;
      continue;
    }
    // information: country code, place and tribe of the Library when the name is found (else kept as text)
    const info = {};
    for (const [k, col] of INFO) if (rec[k]) info[col] = String(rec[k]).replace(/\s+/g, " ").trim().slice(0, 120);
    if (info.country) { const cc = countryCode(info.country); if (!cc) { row.warnings.push("pays non reconnu"); delete info.country; } else info.country = cc; }
    if (info.place) { const pl = await lib("place", info.place, info.country || member?.country || null); if (pl) { info.place_id = pl.id; row.place = pl.name; delete info.place; } else row.warnings.push("ville gardée en texte (absente de la Bibliothèque)"); }
    if (info.tribe) { const tr = await lib("tribe", info.tribe, null); if (tr) { info.tribe_id = tr.id; row.tribe = tr.name; delete info.tribe; } else row.warnings.push("tribu gardée en texte (absente de la Bibliothèque)"); }
    row.info = info;
    // the branch: chosen in the preview, a remembered alias or a name of the tree, the open branch if asked; else « à classer »
    const chosen = !free && over[rec.line]?.nodeId ? (await db.query(`SELECT id, name FROM phylo.node WHERE id = $1 AND tree_id = $2`, [Number(over[rec.line].nodeId) || 0, tree.id])).rows[0] : null;
    const fromFile = chosen || free ? null : await once(`b|${rec.haplogroup || ""}`, () => branchOf(db, tree.id, rec.haplogroup));
    if (rec.haplogroup && !fromFile && !chosen && !free) {
      row.warnings.push("haplogroupe inconnu dans cet arbre");
      const sg = await once(`s|${rec.haplogroup}`, () => suggestBranch(db, tree.id, rec.haplogroup));
      if (sg) row.suggestion = sg;
    }
    if (member) {
      row.action = "update"; row.memberId = member.id; row.nodeId = member.node_id;
      row.name = member.label || member.name_ar || row.name; row.kit = member.kit || row.kit;
      // a member « à classer » gets the branch found now
      const node = member.node_id ? null : chosen || fromFile;
      if (node) { row.assign = { nodeId: node.id, source: chosen ? "manual" : fromFile.from }; row.nodeId = node.id; }
      // information of the file that differs from the member's
      row.fields = [];
      for (const [col, v] of Object.entries(info)) {
        const was = member[col] == null ? null : String(member[col]);
        if (was !== String(v)) row.fields.push({ field: col, old: was, value: v });
      }
    } else {
      if (!rec.kit && !rec.nameLat && !rec.nameAr) { row.action = "refused"; row.reason = "ni kit ni nom pour créer le membre"; continue; }
      const node = chosen || fromFile || deflt;
      row.action = "create"; row.nodeId = node?.id ?? null;
      row.branchFrom = chosen ? "chosen" : fromFile ? fromFile.from : deflt ? "default" : "none";
      if (!rec.kit && row.name) {
        const same = (await db.query(`SELECT id FROM phylo.sample WHERE ${TREE("tree_id")} AND lower(label) = lower($2) LIMIT 1`, [tree.id, row.name])).rows[0];
        if (same) { row.warnings.push("même nom qu’un membre existant (pas de fusion)"); row.sameAs = same.id; }
      }
      row.create = { kit: rec.kit || null, ...Object.fromEntries(Object.entries(info)) };
    }
    row.nodeName = row.nodeId ? await once(`n|${row.nodeId}`, async () => (await db.query(`SELECT name FROM phylo.node WHERE id = $1`, [row.nodeId])).rows[0]?.name) : null;
    const old = member ? oldOf.get(member.id) || new Map() : new Map();
    if (member) row.oldValues = Object.fromEntries(old);       // the STR already there, shown next to the file's
    // the cells of one marker are joined (DYS385a + DYS385b, or two « DYS385 » columns)
    const merged = new Map();
    for (const [name, v] of rec.cells) {
      if (!String(v).trim() || EMPTY.has(String(v).trim().toLowerCase())) continue;
      merged.set(name, merged.has(name) ? `${merged.get(name)}-${v}` : v);
    }
    for (const [name, raw] of merged) {
      const m = ref.byName.get(name);
      if (!m) { row.values.push({ marker: name, raw, status: "refused", reason: "marqueur inconnu" }); continue; }
      const n = normValue(raw, m);
      if (!n) continue;
      if (n.error) { row.values.push({ marker: name, raw, status: "refused", reason: n.error }); continue; }
      const was = old.get(name);
      row.values.push({ marker: name, value: n.value, old: was ?? null, status: was == null ? "new" : was === n.value ? "same" : "changed" });
    }
    if (row.action === "update" && !row.values.some(v => v.status !== "same") && !row.fields.length && !row.assign) row.action = "nothing";
    // V0.8.112: the haplotype of the file compared with the one already there — richer, same, poorer, different
    if (member && (row.action === "update" || row.action === "nothing")) {
      const good = row.values.filter(v => v.status !== "refused");
      const nNew = good.filter(v => v.status === "new").length, nCh = good.filter(v => v.status === "changed").length;
      const oldVals = [...old.values()].reduce((a, v) => a + perCopy(v), 0), fileVals = good.reduce((a, v) => a + perCopy(v.value), 0);
      const cat = nCh ? "different" : nNew ? "richer" : fileVals < oldVals ? "poorer" : "same";
      row.compare = { cat, oldVals, fileVals, nNew, nCh, oldPanel: panelOf(ref, Object.fromEntries(old)), filePanel: panelOf(ref, Object.fromEntries(good.map(v => [v.marker, v.value]))) };
      if (existingMode === "decide" && row.action === "update" && (cat === "richer" || cat === "different")) {
        row.decide = cat; row.approved = approved(row.line, cat, cat === "richer");
        if (!row.approved) row.action = "declined";
        else if (cat === "different") row.replace = true;
      }
    }
    if (row.action === "create" && rec.kit && elsewhere.has(kitKey(rec.kit))) {
      row.elsewhere = elsewhere.get(kitKey(rec.kit));
      if (existingMode === "decide") { row.decide = "elsewhere"; row.approved = approved(row.line, "elsewhere", false); if (!row.approved) row.action = "declined"; }
    }
    // V0.8.115 the person of a family tree named on the line, and what linking it would do to the kit
    if (kind === "persons" && row.action !== "refused") {
      const ps = row.person = await personOf(db, rec, over[rec.line], body.family ? String(body.family) : null, pcache);
      if (ps.id && member) {
        const kin = ps.role === "line" ? (await db.query(`SELECT 1 FROM phylo.sample_kin WHERE sample_id = $1 AND person_id = $2`, [member.id, ps.id])).rowCount : 0;
        ps.effect = ps.role === "tested" ? (member.person_id === ps.id ? "same" : member.person_id ? "conflict" : "set")
          : member.person_id === ps.id || kin ? "same" : "add";
        if (ps.effect === "conflict") row.warnings.push("une autre personne testée est déjà reliée à ce kit (non remplacée)");
      } else if (ps.id) ps.effect = ps.role === "tested" ? "set" : "add";
    }
    // V0.8.109: a line of a file (CSV, table) without a haplotype — fewer than `minValues` readable STR values — is skipped
    // (a value of a multi-copy marker counts once per copy: DYS385 « 11-14 » = 2, so a full Y-12 panel gives 12)
    const good = row.values.filter(v => v.status !== "refused").reduce((a, v) => a + String(v.value).split("-").length, 0);
    if (parsed.layout !== "values" && minValues && good < minValues && row.action !== "refused") {
      row.action = "skipped"; row.reason = `moins de ${minValues} valeurs STR (${good})`; row.valueCount = good;
    }
  }
  const sum = k => out.filter(r => r.action === k).length;
  const vals = s => out.reduce((a, r) => a + r.values.filter(v => v.status === s).length, 0);
  // V0.8.115 where the written haplogroups go: in the tree (with its reference tree), or the tree proposed for kits without tree
  const writings = out.filter(r => r.haplogroup && r.action !== "refused").map(r => r.haplogroup);
  if (kind !== "str" && writings.length) {
    const pos = free ? await suggestTrees(db, writings) : await placeWritings(db, tree.id, writings);
    for (const r of out) if (r.haplogroup && pos.has(r.haplogroup)) r[free ? "suggestTree" : "position"] = pos.get(r.haplogroup);
      else if (r.haplogroup && !free) r.position = { kind: "unknown" };
  }
  const persons = kind === "persons" ? Object.fromEntries(["sure", "probable", "chosen", "choose", "none"].map(k => [k, out.filter(r => r.person?.status === k).length])) : null;
  if (persons) persons.conflict = out.filter(r => r.person?.effect === "conflict").length;
  return { ...parsed, records: undefined, rows: out, headerMarkers,
    summary: { ftdna: parsed.ftdna || null, headerMarkers: headerMarkers.length, headerValues, kitPrefix: prefix, create: sum("create"), update: sum("update"), refused: sum("refused"), nothing: sum("nothing"), skipped: sum("skipped"), existing: sum("existing"), declined: sum("declined"), minValues, existingMode,
               compare: Object.fromEntries(["richer", "same", "poorer", "different"].map(c => [c, out.filter(r => r.compare?.cat === c).length])),
               decide: Object.fromEntries(["richer", "different", "elsewhere"].map(c => [c, { all: out.filter(r => r.decide === c).length, approved: out.filter(r => r.decide === c && r.approved).length }])),
               unassigned: out.filter(r => (r.action === "create" || r.action === "update") && !r.nodeId).length, kind, free, persons,
               new: vals("new"), changed: vals("changed"), same: vals("same"), refusedValues: vals("refused") } };
}

/** V0.8.115 the « tree » « _none »: kits kept without Y-SNP tree (administrator only, until put in a tree) */
export const NO_TREE = "_none";
async function treeFor(db, slug, user) {
  if (String(slug) === NO_TREE) {
    if (!isAdmin(user)) throw new Bad(403, "Les kits sans arbre sont réservés à l’administrateur");
    return { id: null, slug: NO_TREE, root: null };
  }
  const t = (await db.query(`SELECT id, slug, root_name AS root FROM phylo.tree WHERE slug = $1`, [String(slug)])).rows[0];
  if (!t) throw new Bad(404, "Arbre introuvable");
  await mayEdit(db, user, t.id);
  return t;
}

async function writeValues(db, sampleId, values, mode, email) {
  const w = values.filter(v => v.status === "new" || (v.status === "changed" && mode === "replace"));
  if (!w.length) return 0;
  // V0.8.111: all the values of a kit in one statement
  await db.query(`INSERT INTO phylo.str_value (sample_id, marker, value, updated_by) SELECT $1, m, v, $4 FROM unnest($2::text[], $3::text[]) AS x(m, v)
                  ON CONFLICT (sample_id, marker) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by`,
                 [sampleId, w.map(v => v.marker), w.map(v => v.value), email]);
  return w.length;
}

// ---------------------------------------------------------------------------------------------------------------
// Reading: values of the members of a branch (with sub-branches), following their visibility
// ---------------------------------------------------------------------------------------------------------------
async function roleIn(db, user, treeId) {
  if (isAdmin(user)) return "admin";
  return (await db.query(`SELECT role FROM phylo.member_access WHERE user_id = $1 AND tree_id = $2`, [user.id, treeId])).rows[0]?.role || null;
}
async function branchValues(db, node, user, kids) {
  const role = await roleIn(db, user, node.tree_id);
  if (!role) throw new Bad(403, "Accès à cet arbre non accordé");
  const editor = role === "admin" || role === "contributor";
  const r = await db.query(`
    WITH RECURSIVE sub AS (SELECT id FROM phylo.node WHERE id = $1 UNION ALL SELECT n.id FROM phylo.node n JOIN sub ON n.parent_id = sub.id WHERE $2)
    SELECT s.id, s.node_id AS "nodeId", nd.name AS branch, s.kit, s.label AS "nameLat", s.name_ar AS "nameAr", s.country, s.visibility,
           p.first_name_lat AS "personLat", p.first_name_ar AS "personAr", f.first_name_lat AS "fatherLat", f.first_name_ar AS "fatherAr",
           p.family_name_lat AS "familyLat", p.family_name_ar AS "familyAr", s.person_id AS "personId",
           coalesce(lt.name_lat, lt.name_ar, s.tribe) AS tribe, coalesce(lp.name_lat, lp.name_ar, s.place) AS place,
           coalesce((SELECT json_object_agg(v.marker, v.value) FROM phylo.str_value v WHERE v.sample_id = s.id), '{}') AS values
      FROM phylo.sample s JOIN sub ON sub.id = s.node_id JOIN phylo.node nd ON nd.id = s.node_id
      LEFT JOIN tree.person p ON p.id = s.person_id LEFT JOIN tree.person f ON f.id = p.father_id
      LEFT JOIN lib.place lp ON lp.id = s.place_id LEFT JOIN lib.tribe lt ON lt.id = s.tribe_id
     WHERE ${editor ? "true" : "s.visibility IN ('members', 'public')"}
       AND EXISTS (SELECT 1 FROM phylo.str_value v WHERE v.sample_id = s.id)
     ORDER BY nd.name, s.id`, [node.id, Boolean(kids)]);
  if (!editor) for (const m of r.rows) { delete m.kit; delete m.personId; delete m.visibility; }
  return { editor, members: r.rows };
}

/** Modal value of each marker over the rows (ties: the smallest) */
export function modal(members, markers) {
  const out = {};
  for (const m of markers) {
    const c = new Map();
    for (const x of members) { const v = x.values[m.name]; if (v != null) c.set(v, (c.get(v) || 0) + 1); }
    let best = null, n = 0;
    for (const [v, k] of c) if (k > n || (k === n && cmp(v, best) < 0)) { best = v; n = k; }
    if (best != null) out[m.name] = best;
  }
  return out;
}
const cmp = (a, b) => { const x = a.split("-").map(Number), y = b.split("-").map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? -1) !== (y[i] ?? -1)) return (x[i] ?? -1) - (y[i] ?? -1); return 0; };

export const csvCell = v => { const s = String(v ?? ""); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

// ---------------------------------------------------------------------------------------------------------------
export const str = Router();
str.use("/phylo", requireUser);

/** V0.8.126 GET /api/phylo/str/import-jobs — the user's import jobs, running or ended within the hour */
str.get("/phylo/str/import-jobs", (req, res) => {
  purgeJobs();
  res.json({ jobs: [...JOBS.values()].filter(j => j.userId === req.user.id).map(jobView).sort((a, b) => b.startedAt - a.startedAt) });
});
/** GET /api/phylo/str/import-jobs/:id — progress and result; a job no longer in memory is found again by its batch */
str.get("/phylo/str/import-jobs/:id", async (req, res) => {
  const j = JOBS.get(String(req.params.id));
  if (ownJob(j, req.user)) return res.json(jobView(j));
  const b = (await pool.query(`SELECT b.id, b.created, b.updated, b.unassigned, b.created_at AS at, b.report, t.slug FROM phylo.str_batch b LEFT JOIN phylo.tree t ON t.id = b.tree_id
                                WHERE b.job_id = $1 AND (b.created_by = $2 OR $3)`, [String(req.params.id).slice(0, 60), req.user.email, isAdmin(req.user)])).rows[0];
  if (b) return res.json({ id: req.params.id, status: "done", recovered: true, slug: b.slug || NO_TREE, phase: "commit", done: 0, total: 0,
                           result: { ok: true, batch: b.id, created: b.created, updated: b.updated, unassigned: b.unassigned, values: null, report: b.report || null } });
  res.status(404).json({ error: "Import interrompu : aucune donnée écrite. Relancez l’import.", lost: true });
});
/** POST /api/phylo/str/import-jobs/:id/cancel — stop a running import (rolled back: nothing written) */
str.post("/phylo/str/import-jobs/:id/cancel", (req, res) => {
  const j = JOBS.get(String(req.params.id));
  if (!ownJob(j, req.user)) return res.status(404).json({ error: "Import introuvable" });
  if (j.status === "running") j.cancel = true;
  res.json(jobView(j));
});

/** GET /api/phylo/str/markers — the reference and the panels (signed in) */
str.get("/phylo/str/markers", async (_req, res) => {
  const ref = await reference();
  res.json({ markers: ref.markers, panels: ref.panels, standard: STANDARD, targets: TARGETS });
});

async function mayEditSome(db, user) {
  if (isAdmin(user)) return;
  if (!(await db.query(`SELECT 1 FROM phylo.member_access WHERE user_id = $1 AND role = 'contributor'`, [user.id])).rowCount)
    throw new Bad(403, "Réservé à l’administrateur et aux contributeurs");
}
const NAME_RE = /^[A-Za-z][A-Za-z0-9.\-]{1,30}$/;
const cleanAliases = a => [...new Set((Array.isArray(a) ? a : String(a ?? "").split(/[\s,;]+/)).map(x => String(x).trim()).filter(x => NAME_RE.test(x)))].slice(0, 12);

/** POST /api/phylo/str/markers — a marker outside the reference (YSEQ…): admin or contributors */
str.post("/phylo/str/markers", tx(async (db, req, res) => {
  await mayEditSome(db, req.user);
  const ref = await reference(db);
  const name = String(req.body?.name || "").trim();
  if (!NAME_RE.test(name)) throw new Bad(400, "Nom de marqueur invalide (lettres, chiffres, point, tiret)");
  if (lookup(ref, name)) throw new Bad(409, "Ce marqueur existe déjà (nom ou alias)");
  const copies = Math.min(8, Math.max(1, Number(req.body?.copies) || 1));
  const aliases = cleanAliases(req.body?.aliases).filter(a => !lookup(ref, a));
  await db.query(`INSERT INTO phylo.str_marker (name, kind, copies, aliases, created_by) VALUES ($1, $2, $3, $4, $5)`,
                 [name, copies > 1 ? "multi" : "simple", copies, aliases, req.user.email]);
  res.status(201);
  return { ok: true, name };
}));

/** PATCH /api/phylo/str/markers/:name — aliases (admin) */
str.patch("/phylo/str/markers/:name", tx(async (db, req) => {
  if (!isAdmin(req.user)) throw new Bad(403, "Réservé à l’administrateur");
  const ref = await reference(db);
  const m = ref.byName.get(req.params.name);
  if (!m) throw new Bad(404, "Marqueur introuvable");
  const aliases = cleanAliases(req.body?.aliases).filter(a => { const o = lookup(ref, a); return !o || o.name === m.name; });
  await db.query(`UPDATE phylo.str_marker SET aliases = $2 WHERE name = $1`, [m.name, aliases]);
  return { ok: true, aliases };
}));

/** DELETE /api/phylo/str/markers/:name — a marker added by hand and without any value (admin) */
str.delete("/phylo/str/markers/:name", tx(async (db, req) => {
  if (!isAdmin(req.user)) throw new Bad(403, "Réservé à l’administrateur");
  const m = (await db.query(`SELECT builtin FROM phylo.str_marker WHERE name = $1`, [req.params.name])).rows[0];
  if (!m) throw new Bad(404, "Marqueur introuvable");
  if (m.builtin) throw new Bad(400, "Marqueur de référence : il ne peut pas être supprimé");
  if ((await db.query(`SELECT 1 FROM phylo.str_value WHERE marker = $1 LIMIT 1`, [req.params.name])).rowCount) throw new Bad(409, "Des valeurs utilisent ce marqueur");
  await db.query(`DELETE FROM phylo.str_marker WHERE name = $1`, [req.params.name]);
  await db.query(`DELETE FROM phylo.str_mapping WHERE target = $1`, [req.params.name]);
  return { ok: true };
}));

/** POST /api/phylo/str/panels — a custom panel { name, markers } (admin) ; DELETE /api/phylo/str/panels/:id */
str.post("/phylo/str/panels", tx(async (db, req, res) => {
  if (!isAdmin(req.user)) throw new Bad(403, "Réservé à l’administrateur");
  const ref = await reference(db);
  const name = String(req.body?.name || "").trim().slice(0, 60);
  if (!name || STANDARD.includes(name)) throw new Bad(400, "Nom de panel invalide");
  const list = (Array.isArray(req.body?.markers) ? req.body.markers : String(req.body?.markers ?? "").split(/[\s,;]+/)).filter(Boolean);
  const markers = [], unknown = [];
  for (const x of list) { const m = lookup(ref, x); if (!m || m.kind === "computed") unknown.push(x); else if (!markers.includes(m.name)) markers.push(m.name); }
  if (unknown.length) throw new Bad(400, "Marqueurs inconnus dans la liste", { unknown: unknown.slice(0, 20) });
  if (!markers.length) throw new Bad(400, "Donnez la liste des marqueurs du panel, dans l’ordre");
  if ((await db.query(`SELECT 1 FROM phylo.str_panel WHERE lower(name) = lower($1)`, [name])).rowCount) throw new Bad(409, "Ce panel existe déjà");
  const r = await db.query(`INSERT INTO phylo.str_panel (name, markers, created_by) VALUES ($1, $2, $3) RETURNING id`, [name, markers, req.user.email]);
  res.status(201);
  return { ok: true, id: r.rows[0].id, markers };
}));
str.delete("/phylo/str/panels/:id", tx(async (db, req) => {
  if (!isAdmin(req.user)) throw new Bad(403, "Réservé à l’administrateur");
  await db.query(`DELETE FROM phylo.str_panel WHERE id = $1`, [Number(req.params.id) || 0]);
  return { ok: true };
}));

/** GET /api/phylo/members/:id/str — values of one member (editors, or readers when the member is shared with them) */
str.get("/phylo/members/:id/str", tx(async (db, req) => {
  const s = (await db.query(`SELECT id, tree_id, visibility FROM phylo.sample WHERE id = $1`, [Number(req.params.id) || 0])).rows[0];
  if (!s) throw new Bad(404, "Membre introuvable");
  const role = await roleIn(db, req.user, s.tree_id);
  if (!role || (role === "reader" && s.visibility === "private")) throw new Bad(404, "Membre introuvable");
  const r = await db.query(`SELECT marker, value FROM phylo.str_value WHERE sample_id = $1`, [s.id]);
  return { values: Object.fromEntries(r.rows.map(x => [x.marker, x.value])) };
}));

/** PUT /api/phylo/members/:id/str — grid entry { values: { marker: value|"" } } : "" removes the value (editors) */
str.put("/phylo/members/:id/str", tx(async (db, req) => {
  const s = (await db.query(`SELECT id, tree_id, node_id FROM phylo.sample WHERE id = $1 FOR UPDATE`, [Number(req.params.id) || 0])).rows[0];
  if (!s) throw new Bad(404, "Membre introuvable");
  await mayEdit(db, req.user, s.tree_id);
  const ref = await reference(db);
  const values = req.body?.values && typeof req.body.values === "object" ? req.body.values : {};
  const invalid = [];
  let changed = 0;
  for (const [name, raw] of Object.entries(values)) {
    const m = ref.byName.get(name);
    if (!m) { invalid.push(name); continue; }
    const n = normValue(raw, m);
    if (n?.error) { invalid.push(name); continue; }
    if (!n) changed += (await db.query(`DELETE FROM phylo.str_value WHERE sample_id = $1 AND marker = $2`, [s.id, name])).rowCount;
    else changed += (await db.query(`INSERT INTO phylo.str_value (sample_id, marker, value, updated_by) VALUES ($1, $2, $3, $4)
                                     ON CONFLICT (sample_id, marker) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by
                                     WHERE phylo.str_value.value <> EXCLUDED.value`, [s.id, name, n.value, req.user.email])).rowCount;
  }
  if (invalid.length) throw new Bad(400, "Valeurs STR refusées : corrigez les cases en rouge", { invalid });
  if (changed) await log(db, s.tree_id, s.node_id, "str-edit", { sampleId: s.id }, req.user.email);
  const r = await db.query(`SELECT marker, value FROM phylo.str_value WHERE sample_id = $1`, [s.id]);
  return { ok: true, changed, values: Object.fromEntries(r.rows.map(x => [x.marker, x.value])) };
}));

/** GET /api/phylo/nodes/:id/str?kids=1 — the STR table of a branch (members with values) and its modal values */
str.get("/phylo/nodes/:id/str", tx(async (db, req) => {
  const node = (await db.query(`SELECT * FROM phylo.node WHERE id = $1`, [Number(req.params.id) || 0])).rows[0];
  if (!node) throw new Bad(404, "Branche introuvable");
  const { editor, members } = await branchValues(db, node, req.user, req.query.kids === "1");
  const ref = await reference(db);
  return { editor, admin: isAdmin(req.user), members, modal: modal(members, ref.markers.filter(m => m.kind !== "computed")) };
}));

/** GET /api/phylo/nodes/:id/str.csv?kids=1 — CSV export of the table (administrator only) */
str.get("/phylo/nodes/:id/str.csv", async (req, res) => {
  if (!isAdmin(req.user)) return res.status(403).json({ error: "Export réservé à l’administrateur" });
  const node = (await pool.query(`SELECT * FROM phylo.node WHERE id = $1`, [Number(req.params.id) || 0])).rows[0];
  if (!node) return res.status(404).json({ error: "Branche introuvable" });
  const { members } = await branchValues(pool, node, req.user, req.query.kids === "1");
  const ref = await reference();
  const used = ref.markers.filter(m => m.kind !== "computed" && members.some(x => x.values[m.name] != null));
  const lines = [["Kit", "Name", "Name (ar)", "Country", "Branch", ...used.map(m => m.name)].map(csvCell).join(",")];
  for (const x of members) lines.push([x.kit, x.nameLat || x.personLat, x.nameAr || x.personAr, x.country, x.branch, ...used.map(m => x.values[m.name])].map(csvCell).join(","));
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="str-${node.name.replace(/[^\w.-]/g, "_")}.csv"`);
  res.send("﻿" + lines.join("\r\n") + "\r\n");
});

// ---------------------------------------------------------------------------------------------------------------
// V0.8.42 — « Haplotypes STR »: every member of a tree with STR values, one row per kit, with his haplogroup and
// where it comes from (SNP test, declared, predicted from STR, or « à classer »), the number of markers, the largest
// complete FTDNA panel, and the optional person of a family tree. Editors of the tree (admin, contributors).
// Filters: branch (+ sub-branches), origin, minimum of markers, person linked or not, text (kit, name, haplogroup).
// The CSV export (administrator) is the learning set of the STR → haplogroup prediction: no name, kit nor place.
// ---------------------------------------------------------------------------------------------------------------
const ORIGINS = ["snp", "declared", "str", "unassigned"];
export const esc = x => `%${x.replace(/[\\%_]/g, m => "\\" + m)}%`;
async function haplotypes(db, tree, q, { all = false, ref } = {}) {
  const args = [tree.id], where = ["s.tree_id = $1", "EXISTS (SELECT 1 FROM phylo.str_value v WHERE v.sample_id = s.id)"];
  const arg = v => { args.push(v); return `$${args.length}`; };
  let sub = "";
  const node = Number(q.node) || 0;
  if (node) {
    sub = `WITH RECURSIVE sub AS (SELECT id FROM phylo.node WHERE id = ${arg(node)} AND tree_id = $1
             UNION ALL SELECT n.id FROM phylo.node n JOIN sub ON n.parent_id = sub.id WHERE ${q.kids === "0" ? "false" : "true"}) `;
    where.push("s.node_id IN (SELECT id FROM sub)");
  }
  if (q.origin === "unassigned") where.push("s.node_id IS NULL");
  else if (ORIGINS.includes(q.origin)) where.push(`s.node_id IS NOT NULL AND s.evidence = ${arg(q.origin)}`);
  const pc = panelCond(ref, q, arg);
  if (pc) where.push(pc);
  if (q.person === "linked") where.push("s.person_id IS NOT NULL");
  else if (q.person === "unlinked") where.push("s.person_id IS NULL");
  const text = String(q.q || "").trim().slice(0, 60);
  if (text) { const t = arg(esc(text)); where.push(`(s.kit ILIKE ${t} OR s.label ILIKE ${t} OR s.name_ar ILIKE ${t} OR s.haplo_declared ILIKE ${t} OR nd.name ILIKE ${t} OR s.id::text = ${arg(text)})`); }
  const from = `FROM phylo.sample s LEFT JOIN phylo.node nd ON nd.id = s.node_id WHERE ${where.join(" AND ")}`;
  const total = (await db.query(`${sub}SELECT count(*)::int AS n ${from}`, args)).rows[0].n;
  const size = all ? 100000 : Math.min(200, Math.max(10, Number(q.size) || 50));
  const pages = Math.max(1, Math.ceil(total / size));
  const page = all ? 1 : Math.min(pages, Math.max(1, Math.floor(Number(q.page)) || 1));
  const rows = (await db.query(`${sub}
    SELECT s.id, s.kit, s.node_id AS "nodeId", nd.name AS branch, s.haplo_declared AS declared, s.evidence, s.assign_source AS "assignSource",
           s.assign_score AS "assignScore", s.label AS "nameLat", s.name_ar AS "nameAr", s.person_id AS "personId",
           p.first_name_lat AS "personLat", p.first_name_ar AS "personAr", p.family_name_lat AS "familyLat", p.family_name_ar AS "familyAr",
           f.first_name_lat AS "fatherLat", f.first_name_ar AS "fatherAr", p.birth_year AS "birthYear",
           (SELECT fm.slug FROM tree.family_person fp JOIN tree.family fm ON fm.id = fp.family_id WHERE fp.person_id = p.id ORDER BY fm.id LIMIT 1) AS "personTree",
           coalesce((SELECT json_object_agg(v.marker, v.value) FROM phylo.str_value v WHERE v.sample_id = s.id), '{}') AS values
      FROM phylo.sample s LEFT JOIN phylo.node nd ON nd.id = s.node_id
      LEFT JOIN tree.person p ON p.id = s.person_id LEFT JOIN tree.person f ON f.id = p.father_id
     WHERE ${where.join(" AND ")}
     ORDER BY nd.name NULLS FIRST, s.kit NULLS LAST, s.id LIMIT ${size} OFFSET ${(page - 1) * size}`, args)).rows;
  return { total, page, pages, size, rows };
}
/** V0.8.111 — filter « panel complet »: the kit has every marker of the standard panel (Y-12 … Y-111, cumulated).
 *  (Before: « at least n markers », but a full Y-111 has 102 markers — multi-copy markers count once — so 111 found nothing.)
 *  q.panel = "Y-37", or the old q.min = 12 | 25 | 37 | 67 | 111 */
export const panelOfMin = q => (STANDARD.includes(q.panel) ? q.panel : STANDARD.find(p => p === `Y-${Number(q.min) || 0}`) || null);
export const panelNames = (ref, panel) => panelMarkers(ref, panel).map(m => m.name);
export const completeSql = (namesArg, id = "s.id") =>
  `NOT EXISTS (SELECT 1 FROM unnest(${namesArg}::text[]) mk WHERE NOT EXISTS (SELECT 1 FROM phylo.str_value v WHERE v.sample_id = ${id} AND v.marker = mk))`;
export function panelCond(ref, q, arg) {
  const p = panelOfMin(q);
  return p ? completeSql(arg(panelNames(ref, p))) : null;
}
/** Synthesis: for each standard panel, kits complete for it (cumulated) and kits whose largest complete panel it is */
export async function panelStats(db, sub, from, args, ref) {
  const a = [...args];
  const cols = STANDARD.map(p => { a.push(panelNames(ref, p)); return `count(*) FILTER (WHERE ${completeSql(`$${a.length}`)})::int AS "${p}"`; });
  const r = (await db.query(`${sub}SELECT count(*)::int AS "all", ${cols.join(", ")} ${from}`, a)).rows[0];
  return STANDARD.map((p, i) => {
    const m = panelMarkers(ref, p), own = m.filter(x => x.panel === p);
    return { panel: p, complete: r[p], largest: r[p] - (STANDARD[i + 1] ? r[STANDARD[i + 1]] : 0), markers: m.length, values: m.reduce((s, x) => s + x.copies, 0),
             own: own.map(x => ({ name: x.name, copies: x.copies })) };
  }).concat([{ panel: null, complete: r.all, largest: r.all - r["Y-12"] }]);
}
/** The largest standard panel (Y-12 … Y-111) whose markers are all there */
export function panelOf(ref, values) {
  let best = null;
  for (const p of STANDARD) if (panelMarkers(ref, p).every(m => values[m.name] != null)) best = p; else break;
  return best;
}

/** GET /api/phylo/trees/:slug/haplotypes?node&kids&origin&min&person&q&page&size */
str.get("/phylo/trees/:slug/haplotypes", tx(async (db, req) => {
  const tree = await treeFor(db, req.params.slug, req.user);
  const ref = await reference(db);
  const r = await haplotypes(db, tree, req.query, { ref });
  for (const x of r.rows) { x.markers = Object.keys(x.values).length; x.panel = panelOf(ref, x.values); }
  const used = ref.markers.filter(m => m.kind !== "computed" && r.rows.some(x => x.values[m.name] != null)).map(m => m.name);
  const counts = (await db.query(`SELECT count(*) FILTER (WHERE node_id IS NOT NULL AND evidence = 'snp')::int AS snp,
      count(*) FILTER (WHERE node_id IS NOT NULL AND evidence = 'declared')::int AS declared, count(*) FILTER (WHERE node_id IS NOT NULL AND evidence = 'str')::int AS str,
      count(*) FILTER (WHERE node_id IS NULL)::int AS unassigned, count(*) FILTER (WHERE person_id IS NOT NULL)::int AS linked, count(*)::int AS all
    FROM phylo.sample s WHERE tree_id = $1 AND EXISTS (SELECT 1 FROM phylo.str_value v WHERE v.sample_id = s.id)`, [tree.id])).rows[0];
  return { ...r, used, modal: modal(r.rows, ref.markers.filter(m => used.includes(m.name))), counts, admin: isAdmin(req.user) };
}));

/** GET /api/phylo/trees/:slug/haplotypes.csv — the learning set (administrator): id, haplogroup, origin, markers; no name, kit nor place */
str.get("/phylo/trees/:slug/haplotypes.csv", tx(async (db, req, res) => {
  if (!isAdmin(req.user)) throw new Bad(403, "Export réservé à l’administrateur");
  const tree = await treeFor(db, req.params.slug, req.user);
  const ref = await reference(db);
  const { rows } = await haplotypes(db, tree, req.query, { all: true, ref });
  const used = ref.markers.filter(m => m.kind !== "computed" && rows.some(x => x.values[m.name] != null));
  const lines = [["Id", "Haplogroup", "Origin", "Score", "Markers", "Panel", ...used.map(m => m.name)].map(csvCell).join(",")];
  for (const x of rows) lines.push([`S${x.id}`, x.branch || "", x.nodeId ? x.evidence : "unassigned", x.assignScore ?? "", Object.keys(x.values).length,
    panelOf(ref, x.values) || "", ...used.map(m => x.values[m.name])].map(csvCell).join(","));
  await log(db, tree.id, null, "str-export", { rows: rows.length }, req.user.email);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="haplotypes-${tree.slug}.csv"`);
  res.send("﻿" + lines.join("\r\n") + "\r\n");
  return undefined;
}));

/** POST /api/phylo/trees/:slug/str/preview — what an import would do, line by line (editors of the tree) */
export const strPreviewHandler = tx(async (db, req) => {
  const tree = await treeFor(db, req.params.slug, req.user);
  const p = await plan(db, tree, await reference(db), req.body || {}, req.user);
  // V0.8.126 the same file (name or content) already imported: shown before the import, confirmed at the click
  p.sameFile = req.body?.memberId ? [] : await sameFiles(db, req.user, req.body?.fileName, textHash(req.body?.text));
  // a big file: the details (values) of the first lines only; the summary counts every line
  p.total = p.rows.length;
  p.rows = p.rows.slice(0, PREVIEW_ROWS);
  return p;
});

/** POST /api/phylo/trees/:slug/str/import — applies it: mode « complete » (keeps the values already there) or « replace » */
const BODY_KEY = { label: "nameLat", first_name: "firstName", family_name: "familyName", name_ar: "nameAr", haplo_declared: "haploDeclared",
  place_id: "placeId", tribe_id: "tribeId", country: "country", region: "region", place: "place", tribe: "tribe", lab: "lab", kit: "kit" };
/** V0.8.109 — title, origin, project, tags and note of an import batch (all optional; the title defaults to the file name) */
export const cleanTags = a => [...new Set((Array.isArray(a) ? a : String(a ?? "").split(/[,;\n]+/)).map(x => String(x).replace(/\s+/g, " ").trim().slice(0, 40)).filter(Boolean))].slice(0, 20);
const line = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max) || null;
export function batchInfo(b, fileName) {
  b = b && typeof b === "object" ? b : {};
  return { title: line(b.title, 160) || line(fileName, 160), origin: line(b.origin, 60), project: line(b.project, 120), tags: cleanTags(b.tags),
           note: String(b.note ?? "").trim().slice(0, 1000) || null, articleId: Math.max(0, Math.floor(Number(b.articleId) || 0)) || null };
}
/** V0.8.117 prefix of the sample codes of an article (« Ferri2025- »): letters, digits, point, dash, underscore; 24 characters at most */
export const kitPrefixOf = v => String(v ?? "").trim().replace(/[^A-Za-z0-9._-]/g, "").slice(0, 24) || null;
/** V0.8.117 a batch is linked to an article of the Library by the administrator only */
export async function checkArticle(db, user, id) {
  if (!id) return null;
  if (!isAdmin(user)) throw new Bad(403, "Seul l’administrateur relie un article scientifique");
  if (!(await db.query(`SELECT 1 FROM lib.article WHERE id = $1`, [id])).rowCount) throw new Bad(404, "Article introuvable ou supprimé");
  return id;
}
const toBody = info => Object.fromEntries(Object.entries(info).filter(([, v]) => v != null).map(([k, v]) => [BODY_KEY[k] || k, v]));

/** V0.8.126 — the import itself, in the transaction of its caller; `job` (or null) receives the progress: phase, done / total,
 *  and its `cancel` flag stops it (the caller rolls back: nothing written) */
async function importCore(db, req, job = null) {
  const tree = await treeFor(db, req.params.slug, req.user);
  const body = req.body || {};
  const mode = body.mode === "replace" ? "replace" : "complete";
  const hash = body.memberId ? null : textHash(body.text);
  if (!job && !body.memberId && body.confirmSame !== true) {
    const same = await sameFiles(db, req.user, body.fileName, hash);
    if (same.length) throw new Bad(409, "Ce fichier a déjà été importé", { sameFile: same });
  }
  const step = phase => { if (!job) return; if (job.cancel) throw STOPPED; job.phase = phase; job.at = Date.now(); };
  const tick = (n = 1) => { if (!job) return; job.done += n; job.at = Date.now(); if (job.cancel) throw STOPPED; };
  step("analyse");
  const ref = await reference(db);
  const p = await plan(db, tree, ref, body, req.user);
  if (job) job.total = p.rows.filter(r => r.action === "create" || r.action === "update").length
                     + p.rows.filter(r => r.person?.id).length;
  step("write");
  // the mapping corrected by hand is remembered for the next files (markers, roles and « ignore »)
  if (body.mapping && typeof body.mapping === "object")
    for (const [h, target] of Object.entries(body.mapping)) {
      if (!norm(h) || target === autoTarget(ref, h)) continue;
      if (!TARGETS.includes(target) && !ref.byName.has(target)) continue;
      await db.query(`INSERT INTO phylo.str_mapping (header, target, updated_by) VALUES ($1, $2, $3)
                      ON CONFLICT (header) DO UPDATE SET target = EXCLUDED.target, updated_by = EXCLUDED.updated_by, updated_at = now()`, [norm(h), target, req.user.email]);
    }
  // V0.8.109: the batch (lot) carries a title, an origin, a project, tags and a note; every kit of the file is linked to it
  // (phylo.sample_batch), also the kits found again without change, so a project keeps all its kits
  const todo = p.rows.filter(r => r.action === "create" || r.action === "update" || (r.action === "nothing" && r.memberId));
  const info = batchInfo(body.batchInfo, body.fileName);
  await checkArticle(db, req.user, info.articleId);
  const batch = todo.length ? (await db.query(`INSERT INTO phylo.str_batch (tree_id, file_name, rows, created_by, title, origin, project, tags, note, article_id, markers, kit_prefix,
                                                                       file_hash, job_id)
                                               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
    [tree.id, body.fileName ? String(body.fileName).slice(0, 200) : null, p.rows.length, req.user.email, info.title, info.origin, info.project, info.tags, info.note,
     info.articleId, p.headerMarkers.length ? p.headerMarkers : null, p.summary.kitPrefix, hash, job?.id || null])).rows[0].id : null;
  const linkBatch = id => batch && id && db.query(`INSERT INTO phylo.sample_batch (sample_id, batch_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [id, batch]);
  let created = 0, updated = 0, values = 0, unassigned = 0, infos = 0;
  // V0.8.111: the new kits are written in bulk (1 000 per statement: members, values, batch links, journal) — a 10 MB file
  // holds ~18 000 kits, one statement per kit and per value would take minutes against a distant database
  const news = p.rows.filter(r => r.action === "create");
  for (let i = 0; i < news.length; i += 500) {
    const part = news.slice(i, i + 500);
    const ids = (await db.query(`SELECT nextval(pg_get_serial_sequence('phylo.sample', 'id'))::int AS id FROM generate_series(1, $1)`, [part.length])).rows.map(r => r.id);
    const cut = (v, n) => (v == null ? null : String(v).replace(/\s+/g, " ").trim().slice(0, n) || null);
    const recs = part.map((row, k) => {
      const c = row.create;
      const label = cut(c.label, 120) || ([c.first_name, c.family_name].filter(Boolean).join(" ").slice(0, 120) || null);
      const source = row.branchFrom === "chosen" || row.branchFrom === "default" ? "manual" : row.branchFrom === "none" ? null : row.branchFrom;
      row.memberId = ids[k];
      return { id: ids[k], node_id: row.nodeId || null, kit: cut(c.kit, 40), label, first_name: cut(c.first_name, 80), family_name: cut(c.family_name, 80),
               haplo_declared: cut(c.haplo_declared, 80), name_ar: cut(c.name_ar, 120), country: /^[A-Z]{2}$/.test(String(c.country || "").toUpperCase()) ? String(c.country).toUpperCase() : null,
               region: cut(c.region, 120), place: cut(c.place, 120), tribe: cut(c.tribe, 120), place_id: Number(c.place_id) || null, tribe_id: Number(c.tribe_id) || null,
               lab: cut(c.lab, 40), test: cut(c.test, 60), notes: cut(c.notes, 200), assign_source: row.nodeId ? source : null };
    });
    await db.query(`INSERT INTO phylo.sample (id, tree_id, node_id, kit, label, first_name, family_name, haplo_declared, name_ar, country, region, place, tribe,
                                              place_id, tribe_id, lab, test, notes, evidence, visibility, created_by, updated_by, assigned_at, assigned_by, batch_id, assign_source)
                    SELECT x.id, $1, x.node_id, x.kit, x.label, x.first_name, x.family_name, x.haplo_declared, x.name_ar, x.country, x.region, x.place, x.tribe,
                           x.place_id, x.tribe_id, x.lab, x.test, x.notes, 'declared', 'private', $2, $2, CASE WHEN x.node_id IS NULL THEN NULL ELSE now() END,
                           CASE WHEN x.node_id IS NULL THEN NULL ELSE $2 END, $3, x.assign_source
                      FROM jsonb_to_recordset($4::jsonb) AS x(id int, node_id int, kit text, label text, first_name text, family_name text, haplo_declared text,
                           name_ar text, country text, region text, place text, tribe text, place_id int, tribe_id int, lab text, test text, notes text, assign_source text)`,
                   [tree.id, req.user.email, batch, JSON.stringify(recs)]);
    const vs = part.flatMap(row => row.values.filter(v => v.status === "new").map(v => [row.memberId, v.marker, v.value]));
    if (vs.length) await db.query(`INSERT INTO phylo.str_value (sample_id, marker, value, updated_by) SELECT s, m, v, $4 FROM unnest($1::int[], $2::text[], $3::text[]) AS x(s, m, v)`,
                                  [vs.map(x => x[0]), vs.map(x => x[1]), vs.map(x => x[2]), req.user.email]);
    if (batch) await db.query(`INSERT INTO phylo.sample_batch (sample_id, batch_id) SELECT unnest($1::int[]), $2 ON CONFLICT DO NOTHING`, [ids, batch]);
    // journal: as before, « sample-add » for each new member, then « str-import » for those with values
    const withV = part.filter(r => r.values.some(v => v.status === "new"));
    for (const [action, rows] of [["sample-add", part], ["str-import", withV]])
      if (rows.length) await db.query(`INSERT INTO phylo.change_log (tree_id, node_id, action, changes, user_email)
                                       SELECT $1, n, $2, jsonb_build_object('sampleId', s), $5 FROM unnest($3::int[], $4::int[]) AS x(s, n)`,
                                      [tree.id, action, rows.map(r => r.memberId), rows.map(r => r.nodeId || null), req.user.email]);
    created += part.length; values += vs.length; unassigned += part.filter(r => !r.nodeId).length;
    tick(part.length);
  }
  step("update");
  const same = p.rows.filter(r => r.action === "nothing" && r.memberId).map(r => r.memberId);
  if (batch && same.length) await db.query(`INSERT INTO phylo.sample_batch (sample_id, batch_id) SELECT unnest($1::int[]), $2 ON CONFLICT DO NOTHING`, [same, batch]);
  for (const row of p.rows) {
    if (row.action === "update") {
      tick();
      await linkBatch(row.memberId);
      const rmode = row.replace ? "replace" : mode;            // V0.8.112 a kit approved with different values: the file wins
      const n = await writeValues(db, row.memberId, row.values, rmode, req.user.email);
      let f = 0;
      // information: « compléter » fills what is empty, « remplacer » takes the file's
      const set = row.fields.filter(f => rmode === "replace" || f.old == null);
      if (set.length || row.assign) {
        const cols = set.map(f => f.field);
        const vals = set.map(f => f.value);
        if (row.assign) { cols.push("node_id", "assign_source", "assigned_at", "assigned_by"); vals.push(row.assign.nodeId, row.assign.source, new Date(), req.user.email); }
        await db.query(`UPDATE phylo.sample SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(", ")}, batch_id = coalesce(batch_id, $${cols.length + 2}),
                               updated_at = now(), updated_by = $${cols.length + 3} WHERE id = $1`, [row.memberId, ...vals, batch, req.user.email]);
        await log(db, tree.id, row.nodeId, "sample-edit", { sampleId: row.memberId }, req.user.email);
        f = set.length + (row.assign ? 1 : 0);
      }
      if (n || f) { updated++; values += n; infos += f; if (n) await log(db, tree.id, row.nodeId, "str-import", { sampleId: row.memberId, ...(row.replace ? { replaced: true } : {}) }, req.user.email); }
      if (!row.nodeId) unassigned++;
    }
  }
  // V0.8.115 « avec personnes »: the tested person (only where the kit has none) or a person of the same paternal line
  let persons = 0;
  step("persons");
  for (const row of p.rows) {
    const ps = row.person;
    if (ps?.id) tick();
    if (!ps?.id || !row.memberId || !["create", "update", "nothing"].includes(row.action) || !["sure", "probable", "chosen"].includes(ps.status)) continue;
    if (ps.effect === "set") {
      const r = await db.query(`UPDATE phylo.sample SET person_id = $2, updated_at = now(), updated_by = $3 WHERE id = $1 AND person_id IS NULL`, [row.memberId, ps.id, req.user.email]);
      if (r.rowCount) { persons++; await log(db, tree.id, row.nodeId || null, "sample-person", { sampleId: row.memberId, personId: ps.id }, req.user.email); }
    } else if (ps.effect === "add") {
      const r = await db.query(`INSERT INTO phylo.sample_kin (sample_id, person_id, created_by) SELECT $1, $2, $3 WHERE NOT EXISTS (SELECT 1 FROM phylo.sample WHERE id = $1 AND person_id = $2)
                                ON CONFLICT DO NOTHING`, [row.memberId, ps.id, req.user.email]);
      if (r.rowCount) { persons++; await log(db, tree.id, row.nodeId || null, "sample-kin-add", { sampleId: row.memberId, personId: ps.id }, req.user.email); }
    }
  }
  if (batch) await db.query(`UPDATE phylo.str_batch SET created = $2, updated = $3, unassigned = $4 WHERE id = $1`, [batch, created, updated, unassigned]);
  // V0.8.131 the report of the import (totals, new haplotypes compared with the database, by haplogroup), kept with the batch
  step("report");
  const report = body.memberId ? null : await importReport(db, { tree, plan: p, batch, kind: p.summary.kind, free: p.summary.free });
  return { ok: true, mode, batch, report, created, updated, values, infos, unassigned, persons, refused: p.summary.refused, skipped: p.summary.skipped, existing: p.summary.existing, declined: p.summary.declined, kept: mode === "complete" ? p.summary.changed : 0 };
}

/** POST /api/phylo/trees/:slug/str/import — at once (as before), or with « async: true » as a followed job (V0.8.126):
 *  answer 202 { id, … } at once, then GET /api/phylo/str/import-jobs/:id for the progress and the result */
const importNow = tx((db, req) => importCore(db, req, null));
export const strImportHandler = async (req, res) => (req.body?.async === true ? startImportJob(req, res) : importNow(req, res));

// ---------------------------------------------------------------------------------------------------------------
// V0.8.126 — import jobs: progress, stop, one import at a time per tree, same file (name or content) confirmed.
// A job runs in ONE transaction: stopped, failed or cut by a restart of the server, nothing is written. Jobs are kept
// in memory one hour after their end; a finished job is also found again by its batch (str_batch.job_id).
// ---------------------------------------------------------------------------------------------------------------
export const textHash = t => (String(t ?? "").trim() ? createHash("sha256").update(String(t).replace(/\r\n?/g, "\n").trim()).digest("hex") : null);
const STOPPED = new Bad(499, "Import arrêté : aucune donnée écrite");
const JOBS = new Map(), KEEP_MS = 3600e3;
const purgeJobs = () => { const now = Date.now(); for (const [k, j] of JOBS) if (j.status !== "running" && now - j.endedAt > KEEP_MS) JOBS.delete(k); };
const jobView = j => ({ id: j.id, status: j.status, phase: j.phase, done: j.done, total: j.total, slug: j.slug, fileName: j.fileName || null,
                        startedAt: j.startedAt, endedAt: j.endedAt || null, elapsed: (j.endedAt || Date.now()) - j.startedAt,
                        stopping: j.status === "running" && j.cancel, result: j.result || null, error: j.error || null });
const ownJob = (j, user) => j && (j.userId === user.id || isAdmin(user));

/** batches of the same file (same name, case ignored, or same content) the user may see: the administrator all, a
 *  contributor those of his trees */
export async function sameFiles(db, user, fileName, hash) {
  const name = String(fileName ?? "").trim().slice(0, 200);
  if (!name && !hash) return [];
  return (await db.query(`
    SELECT b.id, b.title, b.file_name AS "fileName", b.rows, b.created, b.updated, b.created_by AS "by", b.created_at AS "at",
           t.slug, t.root_name AS "treeName", ($1 <> '' AND lower(b.file_name) = lower($1)) AS "sameName", coalesce(b.file_hash = $2, false) AS "sameContent"
      FROM phylo.str_batch b LEFT JOIN phylo.tree t ON t.id = b.tree_id
     WHERE (($1 <> '' AND lower(b.file_name) = lower($1)) OR b.file_hash = $2)
       AND ($3 OR b.tree_id IN (SELECT tree_id FROM phylo.member_access WHERE user_id = $4 AND role = 'contributor'))
     ORDER BY b.id DESC LIMIT 5`, [name, hash, isAdmin(user), user.id])).rows;
}

async function startImportJob(req, res) {
  const body = req.body || {};
  let tree;
  const db = await pool.connect();
  try {
    tree = await treeFor(db, req.params.slug, req.user);
    if (!body.memberId && body.confirmSame !== true) {
      const same = await sameFiles(db, req.user, body.fileName, textHash(body.text));
      if (same.length) return res.status(409).json({ error: "Ce fichier a déjà été importé", sameFile: same });
    }
  } catch (e) {
    if (!(e instanceof Bad)) throw e;
    return res.status(e.status).json({ error: e.message, ...(e.extra || {}) });
  } finally { db.release(); }
  purgeJobs();
  const key = String(tree.id ?? NO_TREE);
  const running = [...JOBS.values()].find(j => j.key === key && j.status === "running");
  if (running) return res.status(409).json({ error: "Un import est déjà en cours dans cet arbre", busy: true, job: ownJob(running, req.user) ? running.id : null });
  const job = { id: randomUUID(), key, slug: tree.slug, userId: req.user.id, email: req.user.email, fileName: body.fileName ? String(body.fileName).slice(0, 200) : null,
                status: "running", phase: "queued", done: 0, total: 0, startedAt: Date.now(), at: Date.now(), cancel: false };
  JOBS.set(job.id, job);
  res.status(202).json(jobView(job));
  runJob(job, req);
}

async function runJob(job, req) {
  let db;
  try {
    db = await pool.connect();
    await db.query("BEGIN");
    const out = await importCore(db, req, job);
    if (job.cancel) throw STOPPED;
    job.phase = "commit";
    await db.query("COMMIT");
    Object.assign(job, { status: "done", result: out });
    // many new rows: fresh statistics at once, or the planner may choose very slow plans until autovacuum runs
    if ((out.created || 0) + (out.updated || 0) >= 500)
      pool.query(`ANALYZE phylo.sample, phylo.str_value, phylo.sample_batch`).catch(e => console.error("ANALYZE after STR import", e.message));
  } catch (e) {
    if (db) await db.query("ROLLBACK").catch(() => {});
    if (e === STOPPED) Object.assign(job, { status: "stopped", error: e.message });
    else if (e instanceof Bad) Object.assign(job, { status: "error", error: e.message });
    else { console.error("STR import job", e); Object.assign(job, { status: "error", error: "Erreur du serveur pendant l’import : aucune donnée écrite" }); }
  } finally {
    db?.release();
    job.endedAt = Date.now();
  }
}

// ---------------------------------------------------------------------------------------------------------------
// V0.8.10 — members « à classer » and import batches (admin and contributors of the tree)
// ---------------------------------------------------------------------------------------------------------------
/** GET /api/phylo/trees/:slug/classify?batch=ID — the members without branch (or every member of a batch), their STR,
 *  the batches, the haplogroups written in the files with the number of members waiting and a suggested branch */
str.get("/phylo/trees/:slug/classify", tx(async (db, req) => {
  const tree = await treeFor(db, req.params.slug, req.user);
  const batch = Number(req.query.batch) || null;
  const members = (await db.query(`
    SELECT s.id, s.kit, s.label AS "nameLat", s.first_name AS "firstName", s.family_name AS "familyName", s.name_ar AS "nameAr", s.country, s.region,
           s.place, s.place_id AS "placeId", coalesce(lp.name_lat, lp.name_ar) AS "placeName", s.tribe, s.tribe_id AS "tribeId", coalesce(lt.name_lat, lt.name_ar) AS "tribeName",
           s.lab, s.haplo_declared AS "haploDeclared", s.node_id AS "nodeId", n.name AS "nodeName", s.assign_source AS "assignSource", s.batch_id AS "batchId",
           s.visibility, coalesce((SELECT json_object_agg(v.marker, v.value) FROM phylo.str_value v WHERE v.sample_id = s.id), '{}') AS values
      FROM phylo.sample s LEFT JOIN phylo.node n ON n.id = s.node_id
      LEFT JOIN lib.place lp ON lp.id = s.place_id LEFT JOIN lib.tribe lt ON lt.id = s.tribe_id
     WHERE s.tree_id = $1 AND ${batch ? "s.batch_id = $2" : "s.node_id IS NULL"}
     ORDER BY s.haplo_declared NULLS LAST, s.id LIMIT 3000`, batch ? [tree.id, batch] : [tree.id])).rows;
  const batches = (await db.query(`SELECT b.id, b.file_name AS "fileName", b.rows, b.created, b.updated, b.created_by AS "by", b.created_at AS "at",
                                          (SELECT count(*)::int FROM phylo.sample s WHERE s.batch_id = b.id AND s.node_id IS NULL) AS waiting
                                     FROM phylo.str_batch b WHERE b.tree_id = $1 ORDER BY b.id DESC LIMIT 50`, [tree.id])).rows;
  const declared = [];
  for (const r of (await db.query(`SELECT haplo_declared AS haplo, count(*)::int AS n FROM phylo.sample WHERE tree_id = $1 AND node_id IS NULL AND haplo_declared IS NOT NULL
                                    GROUP BY haplo_declared ORDER BY count(*) DESC, haplo_declared LIMIT 200`, [tree.id])).rows)
    declared.push({ ...r, suggestion: await suggestBranch(db, tree.id, r.haplo) });
  const aliases = (await db.query(`SELECT a.alias, a.node_id AS "nodeId", n.name AS "nodeName", a.created_by AS "by" FROM phylo.haplo_alias a JOIN phylo.node n ON n.id = a.node_id
                                    WHERE a.tree_id = $1 ORDER BY a.alias`, [tree.id])).rows;
  const waiting = (await db.query(`SELECT count(*)::int AS n FROM phylo.sample WHERE tree_id = $1 AND node_id IS NULL`, [tree.id])).rows[0].n;
  return { members, batches, declared, aliases, waiting };
}));

async function assignTo(db, tree, ids, nodeId, source, email) {
  const n = (await db.query(`SELECT id FROM phylo.node WHERE id = $1 AND tree_id = $2`, [Number(nodeId) || 0, tree.id])).rows[0];
  if (!n) throw new Bad(400, "Branche introuvable dans cet arbre");
  const r = await db.query(`UPDATE phylo.sample SET node_id = $3, assign_source = $4, assign_score = NULL, assigned_at = now(), assigned_by = $5, updated_at = now(), updated_by = $5
                             WHERE tree_id = $1 AND id = ANY($2) RETURNING id`,
                           [tree.id, ids, n.id, source, email]);
  for (const x of r.rows) await log(db, tree.id, n.id, "sample-edit", { sampleId: x.id }, email);
  return r.rowCount;
}

/** POST /api/phylo/trees/:slug/assign { ids, nodeId } — several members to one branch at once */
str.post("/phylo/trees/:slug/assign", tx(async (db, req) => {
  const tree = await treeFor(db, req.params.slug, req.user);
  const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).map(Number).filter(Boolean).slice(0, 3000);
  if (!ids.length) throw new Bad(400, "Cochez au moins un membre");
  return { ok: true, assigned: await assignTo(db, tree, ids, req.body?.nodeId, "manual", req.user.email) };
}));

/** POST /api/phylo/trees/:slug/haplo-alias { haplo, nodeId } — « this haplogroup written in the files is that branch »:
 *  remembered for the next imports, and applied now to every member waiting with it. DELETE …/haplo-alias { haplo } forgets it. */
str.post("/phylo/trees/:slug/haplo-alias", tx(async (db, req) => {
  const tree = await treeFor(db, req.params.slug, req.user);
  const alias = haploKey(req.body?.haplo);
  if (!alias) throw new Bad(400, "Haplogroupe manquant");
  const n = (await db.query(`SELECT id FROM phylo.node WHERE id = $1 AND tree_id = $2`, [Number(req.body?.nodeId) || 0, tree.id])).rows[0];
  if (!n) throw new Bad(400, "Branche introuvable dans cet arbre");
  await db.query(`INSERT INTO phylo.haplo_alias (tree_id, alias, node_id, created_by) VALUES ($1, $2, $3, $4)
                  ON CONFLICT (tree_id, alias) DO UPDATE SET node_id = EXCLUDED.node_id, created_by = EXCLUDED.created_by, created_at = now()`, [tree.id, alias, n.id, req.user.email]);
  const ids = (await db.query(`SELECT id FROM phylo.sample WHERE tree_id = $1 AND node_id IS NULL AND lower(regexp_replace(trim(haplo_declared), '\s+', '', 'g')) = $2`, [tree.id, alias])).rows.map(r => r.id);
  return { ok: true, assigned: ids.length ? await assignTo(db, tree, ids, n.id, "alias", req.user.email) : 0 };
}));
str.delete("/phylo/trees/:slug/haplo-alias", tx(async (db, req) => {
  const tree = await treeFor(db, req.params.slug, req.user);
  await db.query(`DELETE FROM phylo.haplo_alias WHERE tree_id = $1 AND alias = $2`, [tree.id, haploKey(req.body?.haplo)]);
  return { ok: true };
}));
