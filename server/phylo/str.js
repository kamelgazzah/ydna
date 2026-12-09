import { Router } from "express";
import { pool } from "../db.js";
import { requireUser } from "../roles.js";
import { Bad, log, tx, getNode, mayEdit, isAdmin } from "./common.js";
import { insertMember } from "./members.js";
import { countryCode } from "./countries.js";

// V0.8.7 — Y-STR values of the members of a Y-SNP tree.
// • phylo.str_marker: the reference (FTDNA order up to Y-111, aliases, multi-copy and computed markers); markers
//   outside FTDNA (YSEQ…) are added by editors. No marker is mandatory.
// • phylo.str_value: one value per member and marker, normalised (« 13 », « 13.2 », multi-copy « 11-14 » sorted).
// • phylo.str_panel: custom panels (named lists of markers) next to the standard Y-12…Y-111.
// • phylo.str_mapping: how an unknown column header of an imported file was mapped (remembered for the next file).
// GENETIC DATA: values follow the visibility of the member (readers: « members »/« public » ones only).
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

const norm = h => String(h ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[\s_.\-#:()/'’]/g, "");

/** The reference: markers, index of names/aliases, custom panels */
export async function reference(db = pool) {
  const markers = (await db.query(`SELECT name, ftdna_order AS "order", panel, kind, copies, formula, aliases, builtin FROM phylo.str_marker
                                    ORDER BY ftdna_order NULLS LAST, name`)).rows;
  const panels = (await db.query(`SELECT id, name, markers FROM phylo.str_panel ORDER BY name`)).rows;
  const index = new Map();
  for (const m of markers) {
    for (const a of [m.name, ...m.aliases]) index.set(norm(a), m);
    if (m.kind === "multi") for (let i = 0; i < Math.max(m.copies, 4); i++) index.set(norm(m.name) + "abcdefgh"[i], m);
  }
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
  "@nameLat": ["name", "nom", "fullname", "lastname", "surname", "familyname", "nomdefamille", "paternalancestorname", "ancestor", "namelat", "nomlatin", "membre", "member"],
  "@nameAr": ["namear", "nomarabe", "nomenarabe", "arabicname", "الاسم", "الإسم", "اسم"],
  "@country": ["country", "pays", "origin", "origine", "countryoforigin", "paysdorigine", "البلد"],
  "@haplogroup": ["haplogroup", "haplogroupe", "yhaplogroup", "haplo", "snp", "terminalsnp", "branch", "branche", "subclade", "yfullbranch", "clade"],
};
const ROLE_OF = new Map(Object.entries(ROLES).flatMap(([r, l]) => l.map(h => [h, r])));
export const TARGETS = [...Object.keys(ROLES), "@ignore"];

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
function targetOf(ref, header, mapping, remembered) {
  if (mapping && Object.hasOwn(mapping, header)) return mapping[header];
  const m = lookup(ref, header);
  if (m) return m.name;
  const r = ROLE_OF.get(norm(header));
  if (r) return r;
  return remembered.get(norm(header)) || null;
}

export function parseImport(ref, body, remembered = new Map()) {
  const { rows, delimiter } = splitRows(body.text);
  if (!rows.length) throw new Bad(400, "Rien à importer : collez des valeurs ou choisissez un fichier");
  if (rows.length > 2001 || rows.some(r => r.length > 400)) throw new Bad(400, "Fichier trop grand (2 000 lignes et 400 colonnes au plus)");
  const mapping = body.mapping && typeof body.mapping === "object" ? body.mapping : null;
  const countMarkers = cells => cells.filter(h => lookup(ref, h)).length;
  let layout = ["rows", "columns", "values"].includes(body.layout) ? body.layout : null;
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
    return { index: i, header: h, target, known: Boolean(lookup(ref, h) || ROLE_OF.get(norm(h))), sample: sample.slice(0, 40) };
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
  return { layout, delimiter, columns, records };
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
async function branchOf(db, treeId, haplo) {
  const h = String(haplo || "").trim();
  if (!h) return null;
  const names = [h, h.replace(/^[A-Z]{1,2}\d*[a-z0-9]*-/, ""), h.replace(/\*$/, "")];
  const r = await db.query(`
    SELECT n.id, n.name FROM phylo.node n WHERE n.tree_id = $1 AND lower(n.name) = ANY($2)
    UNION ALL
    SELECT n.id, n.name FROM phylo.snp s JOIN phylo.node n ON n.id = s.node_id
     WHERE s.tree_id = $1 AND (lower(s.name) = ANY($2) OR EXISTS (SELECT 1 FROM unnest(s.aliases) a WHERE lower(a) = ANY($2)))
    LIMIT 1`, [treeId, names.map(x => x.toLowerCase())]);
  return r.rows[0] || null;
}

async function plan(db, tree, ref, body, user) {
  const remembered = new Map((await db.query(`SELECT header, target FROM phylo.str_mapping`)).rows.map(r => [r.header, r.target]));
  const parsed = parseImport(ref, body, remembered);
  const over = body.rows && typeof body.rows === "object" ? body.rows : {};
  const deflt = body.nodeId ? (await db.query(`SELECT id, name FROM phylo.node WHERE id = $1 AND tree_id = $2`, [Number(body.nodeId) || 0, tree.id])).rows[0] : null;
  const seenKits = new Set();
  const out = [];
  for (const rec of parsed.records) {
    const row = { line: rec.line, kit: rec.kit || null, name: rec.nameLat || rec.nameAr || null, haplogroup: rec.haplogroup || null, values: [], warnings: [] };
    out.push(row);
    // the member: by kit code in this tree, or the one the import was opened for; else a new one
    let member = null;
    if (rec.kit) {
      if (seenKits.has(rec.kit.toLowerCase())) { row.action = "refused"; row.reason = "kit en double dans le fichier"; continue; }
      seenKits.add(rec.kit.toLowerCase());
      member = (await db.query(`SELECT id, node_id, kit, label, name_ar FROM phylo.sample WHERE tree_id = $1 AND lower(kit) = lower($2)`, [tree.id, rec.kit])).rows[0];
    }
    if (!member && body.memberId && parsed.layout === "values")
      member = (await db.query(`SELECT id, node_id, kit, label, name_ar FROM phylo.sample WHERE tree_id = $1 AND id = $2`, [tree.id, Number(body.memberId) || 0])).rows[0];
    if (member) {
      row.action = "update"; row.memberId = member.id; row.nodeId = member.node_id;
      row.name = member.label || member.name_ar || row.name; row.kit = member.kit || row.kit;
    } else {
      if (!rec.kit && !rec.nameLat && !rec.nameAr) { row.action = "refused"; row.reason = "ni kit ni nom pour créer le membre"; continue; }
      const chosen = over[rec.line]?.nodeId ? (await db.query(`SELECT id, name FROM phylo.node WHERE id = $1 AND tree_id = $2`, [Number(over[rec.line].nodeId) || 0, tree.id])).rows[0] : null;
      const fromFile = chosen ? null : await branchOf(db, tree.id, rec.haplogroup);
      const node = chosen || fromFile || deflt;
      if (rec.haplogroup && !fromFile && !chosen) row.warnings.push("haplogroupe inconnu dans cet arbre");
      if (!node) { row.action = "refused"; row.reason = "choisissez la branche du nouveau membre"; continue; }
      row.action = "create"; row.nodeId = node.id; row.branchFrom = chosen ? "chosen" : fromFile ? "file" : "default";
      const cc = rec.country ? countryCode(rec.country) : null;
      if (rec.country && !cc) row.warnings.push("pays non reconnu");
      row.create = { kit: rec.kit || null, nameLat: rec.nameLat || null, nameAr: rec.nameAr || null, country: cc, lab: body.lab || null };
    }
    row.nodeName = (await db.query(`SELECT name FROM phylo.node WHERE id = $1`, [row.nodeId])).rows[0]?.name;
    const old = member ? new Map((await db.query(`SELECT marker, value FROM phylo.str_value WHERE sample_id = $1`, [member.id])).rows.map(r => [r.marker, r.value])) : new Map();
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
    if (!row.values.length && row.action === "update") { row.action = "nothing"; }
  }
  const sum = k => out.filter(r => r.action === k).length;
  const vals = s => out.reduce((a, r) => a + r.values.filter(v => v.status === s).length, 0);
  return { ...parsed, records: undefined, rows: out,
    summary: { create: sum("create"), update: sum("update"), refused: sum("refused"), nothing: sum("nothing"),
               new: vals("new"), changed: vals("changed"), same: vals("same"), refusedValues: vals("refused") } };
}

async function treeFor(db, slug, user) {
  const t = (await db.query(`SELECT id, slug, root_name AS root FROM phylo.tree WHERE slug = $1`, [String(slug)])).rows[0];
  if (!t) throw new Bad(404, "Arbre introuvable");
  await mayEdit(db, user, t.id);
  return t;
}

async function writeValues(db, sampleId, values, mode, email) {
  let n = 0;
  for (const v of values) {
    if (v.status === "new" || (v.status === "changed" && mode === "replace")) {
      await db.query(`INSERT INTO phylo.str_value (sample_id, marker, value, updated_by) VALUES ($1, $2, $3, $4)
                      ON CONFLICT (sample_id, marker) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by`,
                     [sampleId, v.marker, v.value, email]);
      n++;
    }
  }
  return n;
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

const csvCell = v => { const s = String(v ?? ""); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

// ---------------------------------------------------------------------------------------------------------------
export const str = Router();
str.use("/phylo", requireUser);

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

/** POST /api/phylo/trees/:slug/str/preview — what an import would do, line by line (editors of the tree) */
export const strPreviewHandler = tx(async (db, req) => {
  const tree = await treeFor(db, req.params.slug, req.user);
  return plan(db, tree, await reference(db), req.body || {}, req.user);
});

/** POST /api/phylo/trees/:slug/str/import — applies it: mode « complete » (keeps the values already there) or « replace » */
export const strImportHandler = tx(async (db, req) => {
  const tree = await treeFor(db, req.params.slug, req.user);
  const body = req.body || {};
  const mode = body.mode === "replace" ? "replace" : "complete";
  const ref = await reference(db);
  const p = await plan(db, tree, ref, body, req.user);
  // the mapping chosen by hand for unknown columns is remembered (markers and « ignore » only)
  if (body.mapping && typeof body.mapping === "object")
    for (const [h, target] of Object.entries(body.mapping)) {
      if (!norm(h) || lookup(ref, h) || ROLE_OF.get(norm(h))) continue;
      if (target !== "@ignore" && !ref.byName.has(target)) continue;
      await db.query(`INSERT INTO phylo.str_mapping (header, target, updated_by) VALUES ($1, $2, $3)
                      ON CONFLICT (header) DO UPDATE SET target = EXCLUDED.target, updated_by = EXCLUDED.updated_by, updated_at = now()`, [norm(h), target, req.user.email]);
    }
  let created = 0, updated = 0, values = 0;
  for (const row of p.rows) {
    if (row.action === "create") {
      const node = await getNode(db, row.nodeId);
      const id = await insertMember(db, node, { ...row.create, evidence: "declared", visibility: "private" }, req.user);
      row.memberId = id; created++;
      values += await writeValues(db, id, row.values, mode, req.user.email);
      if (row.values.some(v => v.status === "new")) await log(db, tree.id, row.nodeId, "str-import", { sampleId: id }, req.user.email);
    } else if (row.action === "update") {
      const n = await writeValues(db, row.memberId, row.values, mode, req.user.email);
      if (n) { updated++; values += n; await log(db, tree.id, row.nodeId, "str-import", { sampleId: row.memberId }, req.user.email); }
    }
  }
  return { ok: true, mode, created, updated, values, refused: p.summary.refused, kept: mode === "complete" ? p.summary.changed : 0 };
});
