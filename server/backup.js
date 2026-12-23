import { Router } from "express";
import { pool } from "./db.js";
import { requireAdmin } from "./roles.js";
import { VERSION } from "./version.js";
import { forgetTrees } from "./popnames.js";

// V0.8.96 — backup of ONE tree as a JSON file, and restore from that file (admin only).
//   family tree: the tree, its persons, spouses from other trees (« outside »), marriages. No accounts, access, favourites,
//                history, proposals nor population links.
//   Y-SNP tree:  the tree, branches, SNPs, countries, external sources, haplogroup aliases. NEVER samples, kits, STR values
//                or members (genetic data).
// Restore never merges into an existing tree and never changes an existing person: a person of the file whose id exists
// with the same names is reused as it is; a free id is kept (restore into an empty database keeps links and addresses);
// a taken id gets a new one. Every restore is a batch that can be undone while nothing was changed since.

export const backup = Router();
backup.use("/admin/backup", requireAdmin);

const FAMILY_FORMAT = "smartdna-tree", PHYLO_FORMAT = "smartdna-ysnp", FORMAT_VERSION = 1;
const MAX_ITEMS = 100000;
const SLUG = /^[a-z0-9][a-z0-9-]{1,40}$/;

class Bad extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const send = fn => async (req, res, next) => {
  try { res.json(await fn(req, res)); } catch (e) {
    if (e instanceof Bad) return res.status(e.status).json({ error: e.message });
    next(e);
  }
};
async function inTx(fn) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const out = await fn(db);
    await db.query("COMMIT");
    return out;
  } catch (e) { await db.query("ROLLBACK").catch(() => {}); throw e; } finally { db.release(); }
}

export async function migrateBackup() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS backup_restore (
      id          SERIAL PRIMARY KEY,
      kind        TEXT NOT NULL CHECK (kind IN ('family', 'phylo')),
      target_id   INTEGER NOT NULL,
      slug        TEXT NOT NULL,
      name        TEXT,
      file_name   TEXT,
      exported_at TIMESTAMPTZ,
      stats       JSONB NOT NULL DEFAULT '{}',
      ids         JSONB NOT NULL DEFAULT '{}',
      created_by  TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
      undone_at   TIMESTAMPTZ,
      undone_by   TEXT
    );
    CREATE TABLE IF NOT EXISTS backup_export (
      id          SERIAL PRIMARY KEY,
      kind        TEXT NOT NULL CHECK (kind IN ('family', 'phylo')),
      target_id   INTEGER NOT NULL,
      slug        TEXT NOT NULL,
      counts      JSONB NOT NULL DEFAULT '{}',
      created_by  TEXT,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS backup_export_target_idx ON backup_export (kind, target_id, created_at DESC);`);
}
const noteExport = (kind, id, slug, counts, user) =>
  pool.query(`INSERT INTO backup_export (kind, target_id, slug, counts, created_by) VALUES ($1, $2, $3, $4, $5)`, [kind, id, slug, counts, user?.email || null]);

const stamp = () => new Date().toISOString().slice(0, 10);
const head = (format, kind) => ({ format, formatVersion: FORMAT_VERSION, kind, app: "SmartDNA", appVersion: VERSION, exportedAt: new Date().toISOString() });
const attach = (res, name, data) => {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
  res.send(JSON.stringify(data, null, 1));
};

// ---------------------------------------------------------------------------------------------------------------
// Family tree
// ---------------------------------------------------------------------------------------------------------------
const PERSON_COLS = ["id", "legacy_id", "legacy_father_id", "father_id", "mother_id", "first_name_ar", "first_name_lat", "name_lat_auto",
  "family_name_ar", "family_name_lat", "gender", "mother_name_ar", "mother_name_lat", "father_name_ar", "father_name_lat",
  "birth_year", "death_year", "living", "living_source", "consent", "notes", "photo_url", "manual_edit", "sibling_order",
  "hidden_from_members", "place_id", "place_text"];

async function famBySlug(db, slug) {
  return (await db.query(`SELECT f.* FROM tree.family f WHERE f.slug = $1
                           UNION ALL SELECT f.* FROM tree.family f JOIN tree.family_alias a ON a.family_id = f.id WHERE a.slug = $1 LIMIT 1`,
    [String(slug || "").toLowerCase()])).rows[0];
}

export async function familyFile(db, slug) {
  const fam = await famBySlug(db, slug);
  if (!fam) throw new Bad(404, "Arbre introuvable");
  const cols = PERSON_COLS.map(c => `p.${c}`).join(", ");
  const persons = (await db.query(`SELECT ${cols} FROM tree.person p JOIN tree.family_person fp ON fp.person_id = p.id
                                     WHERE fp.family_id = $1 ORDER BY p.id`, [fam.id])).rows;
  const ids = persons.map(p => p.id);
  const marriages = (await db.query(`SELECT id, husband_id, wife_id, sort_order, marriage_year, end_reason, notes FROM tree.marriage
                                       WHERE husband_id = ANY($1) OR wife_id = ANY($1) ORDER BY id`, [ids])).rows;
  const inSet = new Set(ids), outIds = [...new Set(marriages.flatMap(m => [m.husband_id, m.wife_id]).filter(x => !inSet.has(x)))];
  const outside = outIds.length ? (await db.query(`SELECT ${cols} FROM tree.person p WHERE p.id = ANY($1) ORDER BY p.id`, [outIds])).rows : [];
  const aliases = (await db.query(`SELECT slug FROM tree.family_alias WHERE family_id = $1 ORDER BY slug`, [fam.id])).rows.map(r => r.slug);
  const lib = async (table, id) => id ? (await db.query(`SELECT id, name_ar, name_lat FROM lib.${table} WHERE id = $1`, [id])).rows[0] || null : null;
  const places = (await db.query(`SELECT DISTINCT pl.id, pl.name_ar, pl.name_lat FROM lib.place pl WHERE pl.id = ANY($1)`,
    [[...persons, ...outside].map(p => p.place_id).filter(Boolean)])).rows;
  return {
    ...head(FAMILY_FORMAT, "family"), familyId: fam.id,
    note: "Arbre généalogique SmartDNA : personnes réelles, dont des vivants. À garder en lieu sûr ; ne pas publier.",
    family: { slug: fam.slug, name_ar: fam.name_ar, name_lat: fam.name_lat, description: fam.description, aliases,
      place: await lib("place", fam.place_id), tribe: await lib("tribe", fam.tribe_id) },
    counts: { persons: persons.length, outside: outside.length, marriages: marriages.length },
    persons, outside, marriages, places,
  };
}

backup.get("/admin/backup/family/:slug", async (req, res, next) => {
  try {
    const f = await familyFile(pool, req.params.slug);
    await noteExport("family", f.familyId, f.family.slug, f.counts, req.user);
    delete f.familyId;
    attach(res, `smartdna-arbre-${f.family.slug}-${stamp()}.json`, f);
  } catch (e) { if (e instanceof Bad) return res.status(e.status).json({ error: e.message }); next(e); }
});

const clean = (v, n = 2000) => (v === null || v === undefined || v === "" ? null : String(v).slice(0, n));
const int = v => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Math.trunc(Number(v)));
const same = (a, b) => (clean(a) || "").trim() === (clean(b) || "").trim();

function checkFile(f) {
  if (!f || typeof f !== "object") throw new Bad(400, "Fichier illisible : ce n’est pas un objet JSON");
  if (f.format === FAMILY_FORMAT && f.kind === "family") {
    if (!f.family || !Array.isArray(f.persons)) throw new Bad(400, "Fichier d’arbre incomplet (famille ou personnes manquantes)");
    if (f.persons.length + (f.outside?.length || 0) > MAX_ITEMS) throw new Bad(413, "Fichier trop grand");
    return "family";
  }
  if (f.format === PHYLO_FORMAT && f.kind === "phylo") {
    if (!f.tree || !Array.isArray(f.nodes)) throw new Bad(400, "Fichier d’arbre Y-SNP incomplet (arbre ou branches manquants)");
    if (f.nodes.length + (f.snps?.length || 0) > 4 * MAX_ITEMS) throw new Bad(413, "Fichier trop grand");
    return "phylo";
  }
  throw new Bad(400, "Ce fichier n’est pas une sauvegarde SmartDNA (arbre généalogique ou arbre Y-SNP)");
}
if (FORMAT_VERSION !== 1) throw new Error("format version");

async function freeSlug(db, base, kind) {
  const taken = kind === "family"
    ? async s => (await db.query(`SELECT 1 FROM tree.family WHERE slug = $1 UNION ALL SELECT 1 FROM tree.family_alias WHERE slug = $1`, [s])).rowCount > 0
    : async s => (await db.query(`SELECT 1 FROM phylo.tree WHERE slug = $1`, [s])).rowCount > 0;
  let s = String(base || "arbre").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 36) || "arbre";
  if (s.length < 2) s = `${s}-1`;
  const free = !(await taken(s));
  if (free) return { slug: s, taken: false };
  for (let n = 2; n < 1000; n++) if (!(await taken(`${s}-${n}`))) return { slug: `${s}-${n}`, taken: true };
  throw new Bad(409, "Aucun identifiant libre");
}

/** Plan of a family restore: for each person of the file, reuse / keep its id / new id. */
async function planFamily(db, f) {
  const all = [...f.persons.map(p => ({ ...p, member: true })), ...(f.outside || []).map(p => ({ ...p, member: false }))]
    .filter(p => Number.isInteger(Number(p?.id)));
  const ids = all.map(p => Number(p.id));
  const existing = new Map((await db.query(`SELECT id, first_name_ar, first_name_lat, family_name_ar, family_name_lat FROM tree.person WHERE id = ANY($1)`, [ids]))
    .rows.map(r => [r.id, r]));
  const plan = new Map();   // file id → { how: reuse|keep|new, p }
  for (const p of all) {
    if (plan.has(Number(p.id))) continue;
    const e = existing.get(Number(p.id));
    const how = !e ? "keep" : same(e.first_name_ar, p.first_name_ar) && same(e.family_name_ar, p.family_name_ar)
      && same(e.first_name_lat, p.first_name_lat) && same(e.family_name_lat, p.family_name_lat) ? "reuse" : "new";
    plan.set(Number(p.id), { how, p });
  }
  const inFile = new Set(plan.keys());
  const lostParents = all.filter(p => (p.father_id && !inFile.has(Number(p.father_id))) || (p.mother_id && !inFile.has(Number(p.mother_id)))).length;
  const count = h => [...plan.values()].filter(x => x.how === h).length;
  return { plan, stats: { persons: f.persons.length, outside: (f.outside || []).length, marriages: (f.marriages || []).length,
    reuse: count("reuse"), keep: count("keep"), new: count("new"), lostParents } };
}

/** Redundancy with the existing trees: persons of the file already stored (same id and names), per tree, and
 *  persons not stored whose first name + father's first name + family name (Arabic) exist in a tree (probable twins
 *  under another id). relation: same | child (the file is a part of that tree) | parent (the file holds that tree) | partial. */
async function familyOverlap(db, f, plan) {
  const members = [...plan.values()].filter(x => x.p.member);
  const reused = members.filter(x => x.how === "reuse").map(x => Number(x.p.id));
  const fileN = members.length;
  const fams = reused.length ? (await db.query(`
      SELECT f.id, f.slug, f.name_ar AS "nameAr", f.name_lat AS "nameLat", count(*)::int AS shared,
             (SELECT count(*)::int FROM tree.family_person x WHERE x.family_id = f.id) AS size
        FROM tree.family_person fp JOIN tree.family f ON f.id = fp.family_id
       WHERE fp.person_id = ANY($1) GROUP BY f.id ORDER BY shared DESC LIMIT 10`, [reused])).rows : [];
  for (const x of fams) x.relation = x.shared === fileN && x.shared === x.size ? "same" : x.shared === fileN ? "child" : x.shared === x.size ? "parent" : "partial";
  const byId = new Map(members.map(x => [Number(x.p.id), x.p]));
  const triples = members.filter(x => x.how !== "reuse").map(x => ({ i: Number(x.p.id), a: clean(x.p.first_name_ar), b: clean(x.p.family_name_ar),
    c: clean(byId.get(Number(x.p.father_id))?.first_name_ar) })).filter(x => x.a && x.b && x.c);
  const twins = triples.length ? (await db.query(`
      SELECT f.slug, count(DISTINCT x.i)::int AS n
        FROM jsonb_to_recordset($1) AS x(i int, a text, b text, c text)
        JOIN tree.person p ON p.first_name_ar = x.a AND p.family_name_ar = x.b
        JOIN tree.person pf ON pf.id = p.father_id AND pf.first_name_ar = x.c
        JOIN tree.family_person fp ON fp.person_id = p.id JOIN tree.family f ON f.id = fp.family_id
       GROUP BY f.slug ORDER BY n DESC LIMIT 5`, [JSON.stringify(triples)])).rows : [];
  return { families: fams, twins };
}

/** Solutions offered, the recommended one first: never two trees holding the same persons without the admin's say. */
function familySolutions(ov, stats) {
  const top = ov.families[0];
  if (!top) return [{ action: "new", recommended: true }];
  if (top.relation === "same" || top.relation === "child")
    return [{ action: "open", slug: top.slug, recommended: true }, { action: "into", slug: top.slug }, { action: "new", confirm: true }];
  if (top.relation === "parent") return [{ action: "into", slug: top.slug, recommended: true }, { action: "new", confirm: true }];
  const most = top.shared * 2 >= stats.persons;
  return [{ action: "into", slug: top.slug, recommended: most }, { action: "new", recommended: !most, confirm: most }]
    .sort((a, b) => Number(Boolean(b.recommended)) - Number(Boolean(a.recommended)));
}

async function previewFamily(db, f) {
  const { plan, stats } = await planFamily(db, f);
  const s = await freeSlug(db, f.family.slug, "family");
  const overlap = await familyOverlap(db, f, plan);
  return { kind: "family", name: f.family.name_lat || f.family.name_ar || f.family.slug, nameAr: f.family.name_ar, fileSlug: f.family.slug,
    slug: s.slug, slugTaken: s.taken, exportedAt: f.exportedAt || null, appVersion: f.appVersion || null, stats,
    overlap, solutions: familySolutions(overlap, stats) };
}

// mode « new »: a new tree named slug; mode « into »: the persons missing from the existing tree `into` are added to it
// (its name and its persons stay as they are). « new » next to a tree holding the same persons needs force.
async function restoreFamily(db, f, { slug, into, force }, user, fileName) {
  await db.query(`SELECT pg_advisory_xact_lock(hashtext('backup-restore-family'))`);
  const { plan, stats } = await planFamily(db, f);
  const overlap = await familyOverlap(db, f, plan);
  let fam;
  if (into) {
    fam = await famBySlug(db, into);
    if (!fam) throw new Bad(404, "Arbre à compléter introuvable");
    slug = fam.slug;
  } else {
    if (await famBySlug(db, slug)) throw new Bad(409, "Un autre arbre porte déjà cet identifiant");
    const top = overlap.families[0];
    if (top && !force) throw new Bad(409, `Ces personnes sont déjà dans l’arbre « ${top.slug} » : choisissez de le compléter, ou confirmez la création d’un second arbre`);
    const libId = async (table, id) => id && (await db.query(`SELECT 1 FROM lib.${table} WHERE id = $1`, [int(id)])).rowCount ? int(id) : null;
    fam = (await db.query(`INSERT INTO tree.family (slug, name_ar, name_lat, description, place_id, tribe_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, slug`,
      [slug, clean(f.family.name_ar, 100), clean(f.family.name_lat, 100), clean(f.family.description, 4000),
       await libId("place", f.family.place?.id), await libId("tribe", f.family.tribe?.id)])).rows[0];
  }
  // final ids
  const map = new Map();
  const fresh = [...plan.values()].filter(x => x.how === "new");
  const seq = fresh.length ? (await db.query(`SELECT nextval('tree.person_id_seq')::int AS id FROM generate_series(1, $1)`, [fresh.length])).rows.map(r => r.id) : [];
  // a kept id may be handed out later by the sequence: draw the new ones first, then move the sequence past every id
  let k = 0;
  for (const [id, x] of plan) map.set(id, x.how === "new" ? seq[k++] : id);
  const created = [...plan.values()].filter(x => x.how !== "reuse");
  const legacyTaken = new Set((await db.query(`SELECT legacy_id FROM tree.person WHERE legacy_id = ANY($1)`,
    [created.map(x => int(x.p.legacy_id)).filter(v => v !== null)])).rows.map(r => String(r.legacy_id)));
  const places = new Set((await db.query(`SELECT id FROM lib.place WHERE id = ANY($1)`, [created.map(x => int(x.p.place_id)).filter(Boolean)])).rows.map(r => r.id));
  const rows = created.map(({ p }) => ({
    id: map.get(Number(p.id)),
    legacy_id: int(p.legacy_id) !== null && !legacyTaken.has(String(int(p.legacy_id))) ? String(int(p.legacy_id)) : null,
    legacy_father_id: int(p.legacy_father_id) !== null ? String(int(p.legacy_father_id)) : null,
    first_name_ar: clean(p.first_name_ar, 200), first_name_lat: clean(p.first_name_lat, 200), name_lat_auto: p.name_lat_auto !== false,
    family_name_ar: clean(p.family_name_ar, 200), family_name_lat: clean(p.family_name_lat, 200),
    gender: p.gender === "M" || p.gender === "F" ? p.gender : null,
    mother_name_ar: clean(p.mother_name_ar, 200), mother_name_lat: clean(p.mother_name_lat, 200),
    father_name_ar: clean(p.father_name_ar, 200), father_name_lat: clean(p.father_name_lat, 200),
    birth_year: int(p.birth_year), death_year: int(p.death_year),
    living: ["unknown", "living", "deceased"].includes(p.living) ? p.living : "unknown", living_source: clean(p.living_source, 40) || "import",
    consent: p.consent === true, notes: clean(p.notes, 8000), photo_url: clean(p.photo_url, 1000), manual_edit: p.manual_edit === true,
    sibling_order: int(p.sibling_order), hidden_from_members: p.hidden_from_members === true,
    place_id: places.has(int(p.place_id)) ? int(p.place_id) : null, place_text: clean(p.place_text, 300),
  }));
  if (rows.length) {
    await db.query(`
      INSERT INTO tree.person (id, legacy_id, legacy_father_id, first_name_ar, first_name_lat, name_lat_auto, family_name_ar, family_name_lat,
             gender, mother_name_ar, mother_name_lat, father_name_ar, father_name_lat, birth_year, death_year, living, living_source, consent,
             notes, photo_url, manual_edit, sibling_order, hidden_from_members, place_id, place_text, updated_by)
      SELECT id, legacy_id::bigint, legacy_father_id::bigint, first_name_ar, first_name_lat, name_lat_auto, family_name_ar, family_name_lat,
             gender, mother_name_ar, mother_name_lat, father_name_ar, father_name_lat, birth_year, death_year, living, living_source, consent,
             notes, photo_url, manual_edit, sibling_order, hidden_from_members, place_id, place_text, $2
        FROM jsonb_to_recordset($1) AS x(id int, legacy_id text, legacy_father_id text, first_name_ar text, first_name_lat text, name_lat_auto boolean,
             family_name_ar text, family_name_lat text, gender char(1), mother_name_ar text, mother_name_lat text, father_name_ar text,
             father_name_lat text, birth_year int, death_year int, living text, living_source text, consent boolean, notes text, photo_url text,
             manual_edit boolean, sibling_order int, hidden_from_members boolean, place_id int, place_text text)`,
      [JSON.stringify(rows), user.email]);
    // parents: only towards persons of the file (others are unknown here); the written names of the parents stay
    const links = created.map(({ p }) => ({ id: map.get(Number(p.id)),
      f: p.father_id && map.has(Number(p.father_id)) ? map.get(Number(p.father_id)) : null,
      m: p.mother_id && map.has(Number(p.mother_id)) ? map.get(Number(p.mother_id)) : null })).filter(x => x.f || x.m);
    if (links.length) await db.query(`UPDATE tree.person p SET father_id = x.f, mother_id = x.m
                                        FROM jsonb_to_recordset($1) AS x(id int, f int, m int) WHERE p.id = x.id`, [JSON.stringify(links)]);
    await db.query(`SELECT setval('tree.person_id_seq', GREATEST((SELECT max(id) FROM tree.person), (SELECT last_value FROM tree.person_id_seq)))`);
  }
  const members = [...plan.values()].filter(x => x.p.member).map(x => map.get(Number(x.p.id)));
  const added = (await db.query(`INSERT INTO tree.family_person (family_id, person_id) SELECT $1, unnest($2::int[]) ON CONFLICT DO NOTHING RETURNING person_id`,
    [fam.id, members])).rows.map(r => r.person_id);
  const marr = (f.marriages || []).map(m => ({ h: map.get(Number(m.husband_id)), w: map.get(Number(m.wife_id)), o: int(m.sort_order), y: int(m.marriage_year),
    e: ["divorce", "widowhood"].includes(m.end_reason) ? m.end_reason : null, n: clean(m.notes, 4000) })).filter(m => m.h && m.w && m.h !== m.w);
  const marriageIds = marr.length ? (await db.query(`
      INSERT INTO tree.marriage (husband_id, wife_id, sort_order, marriage_year, end_reason, notes, created_by)
      SELECT h, w, o, y, e, n, $2 FROM jsonb_to_recordset($1) AS x(h int, w int, o int, y int, e text, n text)
      ON CONFLICT (husband_id, wife_id) DO NOTHING RETURNING id`, [JSON.stringify(marr), user.email])).rows.map(r => r.id) : [];
  const aliases = [];
  for (const a of (into ? [] : f.family.aliases || []).map(x => String(x).toLowerCase()).filter(x => SLUG.test(x) && x !== slug)) {
    const r = await db.query(`INSERT INTO tree.family_alias (slug, family_id) SELECT $1, $2
                                WHERE NOT EXISTS (SELECT 1 FROM tree.family WHERE slug = $1) ON CONFLICT (slug) DO NOTHING RETURNING slug`, [a, fam.id]);
    if (r.rowCount) aliases.push(a);
  }
  const out = { ...stats, mode: into ? "into" : "new", added: added.length, marriagesCreated: marriageIds.length, aliases: aliases.length };
  const r = (await db.query(`INSERT INTO backup_restore (kind, target_id, slug, name, file_name, exported_at, stats, ids, created_by)
      VALUES ('family', $1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, created_at`,
    [fam.id, slug, clean(f.family.name_lat || f.family.name_ar, 100), clean(fileName, 200), f.exportedAt || null, out,
     { into: Boolean(into), persons: created.map(x => map.get(Number(x.p.id))), members, added, marriages: marriageIds }, user.email])).rows[0];
  await db.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES (NULL, 'family-restore', $1, $2)`,
    [{ family: slug, from: f.family.slug, file: clean(fileName, 200), restore: r.id, ...out }, user.email]);
  return { id: r.id, slug, stats: out };
}

async function undoFamily(db, r, user) {
  const fam = (await db.query(`SELECT id, slug FROM tree.family WHERE id = $1 FOR UPDATE`, [r.target_id])).rows[0];
  const created = r.ids.persons || [], members = new Set(r.ids.members || []);
  if (fam && !r.ids.into) {
    const now = (await db.query(`SELECT person_id FROM tree.family_person WHERE family_id = $1`, [fam.id])).rows.map(x => x.person_id);
    if (now.some(id => !members.has(id))) throw new Bad(409, "Des personnes ont été ajoutées à cet arbre depuis la restauration : annulation impossible");
  }
  const changed = (await db.query(`SELECT count(*)::int AS n FROM tree.person WHERE id = ANY($1) AND updated_at > $2::timestamptz + interval '5 seconds'`,
    [created, r.created_at])).rows[0].n;
  if (changed) throw new Bad(409, `${changed} personne(s) restaurée(s) modifiée(s) depuis : annulation impossible`);
  const elsewhere = (await db.query(`SELECT count(DISTINCT person_id)::int AS n FROM tree.family_person WHERE person_id = ANY($1) AND family_id <> $2`,
    [created, r.target_id])).rows[0].n;
  if (elsewhere) throw new Bad(409, `${elsewhere} personne(s) restaurée(s) ajoutée(s) depuis à un autre arbre : annulation impossible`);
  const children = (await db.query(`SELECT count(*)::int AS n FROM tree.person WHERE (father_id = ANY($1) OR mother_id = ANY($1)) AND NOT (id = ANY($1))`,
    [created])).rows[0].n;
  if (children) throw new Bad(409, `${children} enfant(s) ajouté(s) depuis sous des personnes restaurées : annulation impossible`);
  await db.query(`DELETE FROM tree.marriage WHERE id = ANY($1)`, [r.ids.marriages || []]);
  if (fam && r.ids.into) await db.query(`DELETE FROM tree.family_person WHERE family_id = $1 AND person_id = ANY($2)`, [fam.id, r.ids.added || []]);
  else if (fam) {
    await db.query(`DELETE FROM app_view WHERE kind = 'tree' AND target = $1`, [fam.slug]);
    await db.query(`DELETE FROM app_share WHERE kind = 'tree' AND target = $1`, [fam.slug]);
    await db.query(`DELETE FROM tree.family WHERE id = $1`, [fam.id]);
  }
  await db.query(`DELETE FROM tree.person WHERE id = ANY($1)`, [created]);
  await db.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES (NULL, 'family-restore-undo', $1, $2)`,
    [{ family: r.slug, restore: r.id, persons: created.length }, user.email]);
}

// ---------------------------------------------------------------------------------------------------------------
// Y-SNP tree
// ---------------------------------------------------------------------------------------------------------------
const NODE_COLS = ["id", "name", "parent_id", "is_paragroup", "formed", "formed_low", "formed_high", "tmrca", "tmrca_low", "tmrca_high",
  "in_source", "notes", "manual", "manual_parent", "split", "inserted", "source_name"];   // source_name: V0.8.98

export async function phyloFile(db, id) {
  const t = (await db.query(`SELECT * FROM phylo.tree WHERE id = $1`, [Number(id) || 0])).rows[0];
  if (!t) throw new Bad(404, "Arbre introuvable");
  const nodes = (await db.query(`SELECT ${NODE_COLS.join(", ")} FROM phylo.node WHERE tree_id = $1 ORDER BY id`, [t.id])).rows;
  const snps = (await db.query(`SELECT node_id, name, aliases, manual FROM phylo.snp WHERE tree_id = $1 ORDER BY id`, [t.id])).rows;
  const countries = (await db.query(`SELECT node_id, country, source FROM phylo.node_country WHERE tree_id = $1 ORDER BY node_id, country`, [t.id])).rows;
  const sources = (await db.query(`SELECT s.node_id, s.source, s.ext_name, s.url, s.version, s.retrieved_at FROM phylo.node_source s
                                     JOIN phylo.node n ON n.id = s.node_id WHERE n.tree_id = $1 ORDER BY s.node_id, s.source`, [t.id])).rows;
  const aliases = (await db.query(`SELECT alias, node_id FROM phylo.haplo_alias WHERE tree_id = $1 ORDER BY alias`, [t.id])).rows;
  // V0.8.106: recurrent SNPs (also on another branch, by hand)
  const recurrent = (await db.query(`SELECT node_id, name, aliases FROM phylo.snp_recurrent WHERE tree_id = $1 ORDER BY id`, [t.id])).rows;
  return {
    ...head(PHYLO_FORMAT, "phylo"),
    note: "Arbre Y-SNP SmartDNA : structure seulement (branches, SNP, pays, sources). Aucun échantillon, kit, valeur STR ni membre.",
    tree: { slug: t.slug, root_name: t.root_name, upstream: t.upstream, title: t.title, source: t.source, source_version: t.source_version,
      license: t.license, license_url: t.license_url, source_url: t.source_url, repo_url: t.repo_url, imported_at: t.imported_at },
    counts: { nodes: nodes.length, snps: snps.length, countries: countries.length, sources: sources.length, aliases: aliases.length, recurrent: recurrent.length },
    nodes, snps, countries, sources, aliases, recurrent,
  };
}

/** V0.8.140 the FTDNA tree (tens of thousands of branches): the same file, written piece by piece (5 000 branches at a time)
 *  so that the whole tree is never held in memory. The flag « ftdna » lets a restore give back the FTDNA tree. */
const CHUNK = 5000;
async function streamPhylo(t, res, user) {
  const db = await pool.connect();
  try {
    const ids = (await db.query(`SELECT id FROM phylo.node WHERE tree_id = $1 ORDER BY id`, [t.id])).rows.map(r => r.id);
    const counts = (await db.query(`SELECT (SELECT count(*)::int FROM phylo.snp WHERE tree_id = $1) AS snps,
        (SELECT count(*)::int FROM phylo.node_country WHERE tree_id = $1) AS countries,
        (SELECT count(*)::int FROM phylo.node_source s JOIN phylo.node n ON n.id = s.node_id WHERE n.tree_id = $1) AS sources,
        (SELECT count(*)::int FROM phylo.haplo_alias WHERE tree_id = $1) AS aliases,
        (SELECT count(*)::int FROM phylo.snp_recurrent WHERE tree_id = $1) AS recurrent`, [t.id])).rows[0];
    const head0 = {
      ...head(PHYLO_FORMAT, "phylo"),
      note: "Arbre Y-SNP SmartDNA : structure seulement (branches, SNP, pays, sources). Aucun échantillon, kit, valeur STR ni membre.",
      tree: { slug: t.slug, root_name: t.root_name, upstream: t.upstream, title: t.title, source: t.source, source_version: t.source_version,
        license: t.license, license_url: t.license_url, source_url: t.source_url, repo_url: t.repo_url, imported_at: t.imported_at, ftdna: true },
      counts: { nodes: ids.length, ...counts },
    };
    await noteExport("phylo", t.id, t.slug, head0.counts, user);
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="smartdna-ysnp-${t.slug}-${stamp()}.json"`);
    const w = s => (res.write(s) ? null : new Promise(r => res.once("drain", r)));
    const section = async (key, sql, chunked) => {
      await w(`,\n"${key}": [`);
      let first = true;
      const put = async rows => { for (const r of rows) { const p = w((first ? "\n" : ",\n") + JSON.stringify(r)); first = false; if (p) await p; } };
      if (!chunked) await put((await db.query(sql, [t.id])).rows);
      else for (let i = 0; i < ids.length; i += CHUNK) await put((await db.query(sql, [ids.slice(i, i + CHUNK)])).rows);
      await w("\n]");
    };
    await w(JSON.stringify(head0, null, 1).replace(/\n}$/, ""));
    await section("nodes", `SELECT ${NODE_COLS.join(", ")} FROM phylo.node WHERE id = ANY($1) ORDER BY id`, true);
    await section("snps", `SELECT node_id, name, aliases, manual FROM phylo.snp WHERE node_id = ANY($1) ORDER BY node_id, id`, true);
    await section("countries", `SELECT node_id, country, source FROM phylo.node_country WHERE node_id = ANY($1) ORDER BY node_id, country`, true);
    await section("sources", `SELECT node_id, source, ext_name, url, version, retrieved_at FROM phylo.node_source WHERE node_id = ANY($1) ORDER BY node_id, source`, true);
    await section("aliases", `SELECT alias, node_id FROM phylo.haplo_alias WHERE tree_id = $1 ORDER BY alias`, false);
    await section("recurrent", `SELECT node_id, name, aliases FROM phylo.snp_recurrent WHERE tree_id = $1 ORDER BY id`, false);
    res.end("\n}\n");
  } finally { db.release(); }
}

backup.get("/admin/backup/phylo/:id", async (req, res, next) => {
  try {
    const t = (await pool.query(`SELECT * FROM phylo.tree WHERE id = $1`, [Number(req.params.id) || 0])).rows[0];
    if (t?.ftdna_source) {
      try { return await streamPhylo(t, res, req.user); }
      catch (e) { if (res.headersSent) return res.destroy(e); throw e; }
    }
    const f = await phyloFile(pool, req.params.id);
    await noteExport("phylo", Number(req.params.id), f.tree.slug, f.counts, req.user);
    attach(res, `smartdna-ysnp-${f.tree.slug}-${stamp()}.json`, f);
  } catch (e) { if (e instanceof Bad) return res.status(e.status).json({ error: e.message }); next(e); }
});

async function planPhylo(db, f) {
  const ids = f.nodes.map(n => int(n.id)).filter(v => v !== null);
  const taken = new Set((await db.query(`SELECT id FROM phylo.node WHERE id = ANY($1)`, [ids])).rows.map(r => r.id));
  const keep = ids.filter(i => !taken.has(i)).length;
  return { taken, stats: { nodes: f.nodes.length, snps: (f.snps || []).length, countries: (f.countries || []).length,
    sources: (f.sources || []).length, aliases: (f.aliases || []).length, keep, new: ids.length - keep } };
}

/** Y-SNP redundancy by branch names: the file root is a branch of an existing tree (child), or the root of an
 *  existing tree is a branch of the file (parent). */
async function phyloOverlap(db, f) {
  const names = [...new Set(f.nodes.map(n => clean(n.name, 200)).filter(Boolean))];
  const root = clean(f.tree.root_name, 100);
  const trees = (await db.query(`
      SELECT t.id, t.slug, t.root_name AS root, count(n.id)::int AS shared,
             (SELECT count(*)::int FROM phylo.node x WHERE x.tree_id = t.id) AS size,
             (SELECT count(*)::int FROM phylo.sample s WHERE s.tree_id = t.id) AS samples,
             bool_or(n.name = $2) AS "hasRoot"
        FROM phylo.tree t JOIN phylo.node n ON n.tree_id = t.id AND n.name = ANY($1)
       GROUP BY t.id ORDER BY shared DESC LIMIT 10`, [names, root])).rows;
  for (const x of trees) x.relation = x.hasRoot && names.includes(x.root) ? "same" : x.hasRoot ? "child" : names.includes(x.root) ? "parent" : "partial";
  return { trees };
}
function phyloSolutions(ov) {
  const top = ov.trees[0];
  if (!top) return [{ action: "new", recommended: true }];
  if (top.relation === "same" || top.relation === "child") return [{ action: "open", slug: top.slug, recommended: true }, { action: "new", confirm: true }];
  // the file holds a smaller existing tree: restore it, then the smaller one can be deleted (Danger zone) once its samples are moved
  return [{ action: "new", recommended: true, confirm: true, replaces: top.slug, samples: top.samples }, { action: "open", slug: top.slug }];
}

async function previewPhylo(db, f) {
  const { stats } = await planPhylo(db, f);
  const s = await freeSlug(db, f.tree.slug, "phylo");
  const overlap = await phyloOverlap(db, f);
  return { kind: "phylo", name: f.tree.root_name, fileSlug: f.tree.slug, slug: s.slug, slugTaken: s.taken,
    exportedAt: f.exportedAt || null, appVersion: f.appVersion || null, stats, overlap, solutions: phyloSolutions(overlap) };
}

async function restorePhylo(db, f, { slug, force }, user, fileName) {
  await db.query(`SELECT pg_advisory_xact_lock(hashtext('backup-restore-phylo'))`);
  if ((await db.query(`SELECT 1 FROM phylo.tree WHERE slug = $1`, [slug])).rowCount) throw new Bad(409, "Un autre arbre porte déjà cet identifiant");
  const top = (await phyloOverlap(db, f)).trees[0];
  if (top && !force) throw new Bad(409, `Ces branches existent déjà dans l’arbre « ${top.slug} » : confirmez la création d’un second arbre`);
  const root = clean(f.tree.root_name, 100);
  if (!root) throw new Bad(400, "Nom de la racine manquant dans le fichier");
  const { taken, stats } = await planPhylo(db, f);
  // V0.8.140: a backup of the FTDNA tree gives back the FTDNA tree (slug « ftdna », when there is none)
  const ftdna = f.tree.ftdna === true && slug === "ftdna" && !(await db.query(`SELECT 1 FROM phylo.tree WHERE ftdna_source`)).rowCount;
  const t = (await db.query(`INSERT INTO phylo.tree (slug, root_name, upstream, title, source, source_version, license, license_url, source_url, repo_url, imported_at, ftdna_source)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
    [slug, root, clean(f.tree.upstream, 100), clean(f.tree.title, 300), clean(f.tree.source, 100), clean(f.tree.source_version, 100),
     clean(f.tree.license, 100), clean(f.tree.license_url, 500), clean(f.tree.source_url, 500), clean(f.tree.repo_url, 500), f.tree.imported_at || null, ftdna])).rows[0];
  const nodes = f.nodes.filter(n => int(n.id) !== null && clean(n.name, 200));
  const fresh = nodes.filter(n => taken.has(int(n.id)));
  const seq = fresh.length ? (await db.query(`SELECT nextval('phylo.node_id_seq')::int AS id FROM generate_series(1, $1)`, [fresh.length])).rows.map(r => r.id) : [];
  const map = new Map(); let k = 0;
  for (const n of nodes) if (!map.has(int(n.id))) map.set(int(n.id), taken.has(int(n.id)) ? seq[k++] : int(n.id));
  const seen = new Set();
  const rows = nodes.filter(n => { const key = String(n.name); if (seen.has(key)) return false; seen.add(key); return true; }).map(n => ({
    id: map.get(int(n.id)), name: clean(n.name, 200), is_paragroup: n.is_paragroup === true,
    formed: int(n.formed), formed_low: int(n.formed_low), formed_high: int(n.formed_high),
    tmrca: int(n.tmrca), tmrca_low: int(n.tmrca_low), tmrca_high: int(n.tmrca_high), in_source: n.in_source !== false,
    notes: clean(n.notes, 8000), manual: n.manual === true, manual_parent: n.manual_parent === true, split: n.split === true, inserted: n.inserted === true,
    source_name: clean(n.source_name, 200) || null }));
  await db.query(`
    INSERT INTO phylo.node (id, tree_id, name, is_paragroup, formed, formed_low, formed_high, tmrca, tmrca_low, tmrca_high, in_source, notes,
                            manual, manual_parent, split, inserted, source_name, updated_by)
    SELECT id, $2, name, is_paragroup, formed, formed_low, formed_high, tmrca, tmrca_low, tmrca_high, in_source, notes, manual, manual_parent, split, inserted, source_name, $3
      FROM jsonb_to_recordset($1) AS x(id int, name text, is_paragroup boolean, formed int, formed_low int, formed_high int, tmrca int, tmrca_low int,
           tmrca_high int, in_source boolean, notes text, manual boolean, manual_parent boolean, split boolean, inserted boolean, source_name text)`,
    [JSON.stringify(rows), t.id, user.email]);
  const kept = new Set(rows.map(r => r.id));
  const parents = nodes.map(n => ({ id: map.get(int(n.id)), p: n.parent_id != null && map.has(int(n.parent_id)) ? map.get(int(n.parent_id)) : null }))
    .filter(x => x.p && kept.has(x.id) && kept.has(x.p));
  if (parents.length) await db.query(`UPDATE phylo.node n SET parent_id = x.p FROM jsonb_to_recordset($1) AS x(id int, p int) WHERE n.id = x.id`, [JSON.stringify(parents)]);
  await db.query(`SELECT setval('phylo.node_id_seq', GREATEST((SELECT max(id) FROM phylo.node), (SELECT last_value FROM phylo.node_id_seq)))`);
  const nodeOf = v => { const id = map.get(int(v)); return id && kept.has(id) ? id : null; };
  const snps = (f.snps || []).map(s => ({ n: nodeOf(s.node_id), name: clean(s.name, 200), a: Array.isArray(s.aliases) ? s.aliases.map(x => String(x).slice(0, 200)).slice(0, 200) : [], m: s.manual === true }))
    .filter(s => s.n && s.name);
  if (snps.length) await db.query(`INSERT INTO phylo.snp (tree_id, node_id, name, aliases, manual)
      SELECT $2, n, name, ARRAY(SELECT jsonb_array_elements_text(a)), m FROM jsonb_to_recordset($1) AS x(n int, name text, a jsonb, m boolean)
      ON CONFLICT (tree_id, name) DO NOTHING`, [JSON.stringify(snps), t.id]);
  const countries = (f.countries || []).map(c => ({ n: nodeOf(c.node_id), c: String(c.country || "").trim().toUpperCase().slice(0, 2), s: clean(c.source, 100) }))
    .filter(c => c.n && /^[A-Z]{2}$/.test(c.c));
  if (countries.length) await db.query(`INSERT INTO phylo.node_country (node_id, tree_id, country, source, added_by)
      SELECT n, $2, c, s, $3 FROM jsonb_to_recordset($1) AS x(n int, c text, s text) ON CONFLICT DO NOTHING`, [JSON.stringify(countries), t.id, user.email]);
  const sources = (f.sources || []).map(s => ({ n: nodeOf(s.node_id), s: clean(s.source, 100), e: clean(s.ext_name, 200), u: clean(s.url, 1000), v: clean(s.version, 100), r: s.retrieved_at || null }))
    .filter(s => s.n && s.s);
  if (sources.length) await db.query(`INSERT INTO phylo.node_source (node_id, source, ext_name, url, version, retrieved_at)
      SELECT n, s, e, u, v, COALESCE(r, now()) FROM jsonb_to_recordset($1) AS x(n int, s text, e text, u text, v text, r timestamptz) ON CONFLICT DO NOTHING`,
    [JSON.stringify(sources)]);
  const aliases = (f.aliases || []).map(a => ({ a: clean(a.alias, 200), n: nodeOf(a.node_id) })).filter(a => a.a && a.n);
  if (aliases.length) await db.query(`INSERT INTO phylo.haplo_alias (tree_id, alias, node_id, created_by)
      SELECT $2, a, n, $3 FROM jsonb_to_recordset($1) AS x(a text, n int) ON CONFLICT DO NOTHING`, [JSON.stringify(aliases), t.id, user.email]);
  const recurrent = (f.recurrent || []).map(s => ({ n: nodeOf(s.node_id), name: clean(s.name, 200), a: Array.isArray(s.aliases) ? s.aliases.map(x => String(x).slice(0, 200)).slice(0, 200) : [] }))
    .filter(s => s.n && s.name);
  if (recurrent.length) await db.query(`INSERT INTO phylo.snp_recurrent (tree_id, node_id, name, aliases, created_by)
      SELECT $2, n, name, ARRAY(SELECT jsonb_array_elements_text(a)), $3 FROM jsonb_to_recordset($1) AS x(n int, name text, a jsonb)
      ON CONFLICT (node_id, name) DO NOTHING`, [JSON.stringify(recurrent), t.id, user.email]);
  const out = { ...stats, nodesCreated: rows.length, snpsCreated: snps.length };
  const r = (await db.query(`INSERT INTO backup_restore (kind, target_id, slug, name, file_name, exported_at, stats, ids, created_by)
      VALUES ('phylo', $1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [t.id, slug, root, clean(fileName, 200), f.exportedAt || null, out, { nodes: rows.length }, user.email])).rows[0];
  await db.query(`INSERT INTO phylo.change_log (tree_id, node_id, action, changes, user_email) VALUES ($1, NULL, 'tree-restore', $2, $3)`,
    [t.id, { slug, from: f.tree.slug, file: clean(fileName, 200), restore: r.id, ...out }, user.email]);
  return { id: r.id, slug, stats: out };
}

async function undoPhylo(db, r, user) {
  const t = (await db.query(`SELECT id, slug, root_name FROM phylo.tree WHERE id = $1 FOR UPDATE`, [r.target_id])).rows[0];
  if (t) {
    const c = (await db.query(`SELECT (SELECT count(*)::int FROM phylo.sample WHERE tree_id = $1) AS samples,
                                      (SELECT count(*)::int FROM phylo.member_access WHERE tree_id = $1) AS grants,
                                      (SELECT count(*)::int FROM phylo.node WHERE tree_id = $1) AS nodes,
                                      (SELECT count(*)::int FROM phylo.node WHERE tree_id = $1 AND updated_at > $2::timestamptz + interval '5 seconds') AS changed`,
      [t.id, r.created_at])).rows[0];
    if (c.samples) throw new Bad(409, `${c.samples} échantillon(s) rattaché(s) depuis à cet arbre : annulation impossible`);
    if (c.grants) throw new Bad(409, "Des membres ont reçu l’accès à cet arbre depuis : annulation impossible");
    if (c.changed || c.nodes !== r.ids.nodes) throw new Bad(409, "Des branches ont été modifiées, ajoutées ou supprimées depuis : annulation impossible");
    await db.query(`DELETE FROM phylo.tree WHERE id = $1`, [t.id]);
  }
  await db.query(`INSERT INTO phylo.change_log (tree_id, node_id, action, changes, user_email) VALUES (NULL, NULL, 'tree-restore-undo', $1, $2)`,
    [{ slug: r.slug, restore: r.id }, user.email]);
}

// ---------------------------------------------------------------------------------------------------------------
// Routes: preview, restore, list, undo (body: { file, fileName, slug? })
// ---------------------------------------------------------------------------------------------------------------
backup.post("/admin/backup/preview", send(async req => {
  const f = req.body?.file, kind = checkFile(f);
  return kind === "family" ? previewFamily(pool, f) : previewPhylo(pool, f);
}));

backup.post("/admin/backup/restore", send(async req => {
  const f = req.body?.file, kind = checkFile(f);
  const slug = String(req.body?.slug || "").trim().toLowerCase(), into = kind === "family" && req.body?.into ? String(req.body.into) : null;
  const force = req.body?.force === true;
  if (!into && !SLUG.test(slug)) throw new Bad(400, "Identifiant invalide : lettres minuscules sans accents, chiffres et tirets (2 à 41 caractères)");
  const out = await inTx(db => kind === "family" ? restoreFamily(db, f, { slug, into, force }, req.user, req.body?.fileName)
    : restorePhylo(db, f, { slug, force }, req.user, req.body?.fileName));
  if (kind === "family") forgetTrees();
  return { kind, ...out };
}));

backup.get("/admin/backup/restores", send(async req => {
  const kind = req.query.kind === "phylo" ? "phylo" : "family";
  const rows = (await pool.query(`SELECT id, kind, slug, name, file_name AS "fileName", exported_at AS "exportedAt", stats, created_by AS "createdBy",
                                         created_at AS "createdAt", undone_at AS "undoneAt", undone_by AS "undoneBy"
                                    FROM backup_restore WHERE kind = $1 ORDER BY id DESC LIMIT 20`, [kind])).rows;
  return { restores: rows };
}));

backup.post("/admin/backup/restores/:id/undo", send(async req => {
  await inTx(async db => {
    const r = (await db.query(`SELECT * FROM backup_restore WHERE id = $1 FOR UPDATE`, [Number(req.params.id) || 0])).rows[0];
    if (!r) throw new Bad(404, "Restauration introuvable");
    if (r.undone_at) throw new Bad(409, "Restauration déjà annulée");
    if (r.kind === "family") await undoFamily(db, r, req.user); else await undoPhylo(db, r, req.user);
    await db.query(`UPDATE backup_restore SET undone_at = now(), undone_by = $2 WHERE id = $1`, [r.id, req.user.email]);
  });
  forgetTrees();
  return { ok: true };
}));

// Source of each tree (database for now; JSON files come with V0.8.98) and its last JSON backup
backup.get("/admin/backup/status", send(async () => {
  const last = (await pool.query(`SELECT DISTINCT ON (kind, target_id) kind, target_id AS id, created_at AS at, created_by AS by, counts
                                     FROM backup_export ORDER BY kind, target_id, created_at DESC`)).rows;
  const of = k => Object.fromEntries(last.filter(x => x.kind === k).map(x => [x.id, { at: x.at, by: x.by, counts: x.counts }]));
  return { source: "db", family: of("family"), phylo: of("phylo") };
}));
