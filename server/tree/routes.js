import { Router } from "express";
import { pool } from "../db.js";
import { requireUser, requireAdmin } from "../roles.js";
import { cleanArabic, transliterate } from "./translit.js";
import { parseSource, analyse, commitImport, keepRootTree } from "./importer.js";
import { queryTokens, matchChain, searchKey } from "./namesearch.js";
import { journal, treeSpec } from "../changelog.js";
import { listPersonImports, undoPersonImport } from "./personsImport.js";
import { similarTrees, latinOf, forgetTrees } from "../popnames.js";

// ---------------------------------------------------------------------------------------------------------------
// Members: read the trees they were given access to (admin: every tree). V0.6.6: only a member whose request was
// approved AND linked to a person of the tree sees trees; he sees them whole, read-only, except the persons the admin
// hid from members (masked server-side: the browser never receives their names).
// ---------------------------------------------------------------------------------------------------------------
export const tree = Router();
tree.use("/tree", requireUser);

const isAdmin = u => u.role === "admin";

// V0.8.39 the town or village and the tribe of a tree (Library entries), read with the tree
export const FAMILY_PLACE = `f.place_id AS "placeId", pl.name_lat AS "placeLat", pl.name_ar AS "placeAr", pl.country AS "placeCountry",
           f.tribe_id AS "tribeId", tr.name_lat AS "tribeLat", tr.name_ar AS "tribeAr"`;
export const FAMILY_PLACE_JOIN = `LEFT JOIN lib.place pl ON pl.id = f.place_id LEFT JOIN lib.tribe tr ON tr.id = f.tribe_id`;

export async function familiesFor(user) {
  const r = await pool.query(`
    SELECT f.id, f.slug, f.name_ar AS "nameAr", f.name_lat AS "nameLat", ${FAMILY_PLACE},
           (SELECT count(*)::int FROM tree.family_person fp WHERE fp.family_id = f.id) AS persons
      FROM tree.family f ${FAMILY_PLACE_JOIN}
     WHERE $1 OR (EXISTS (SELECT 1 FROM tree.member_access m WHERE m.family_id = f.id AND m.user_id = $2)
                  AND EXISTS (SELECT 1 FROM signup_request s WHERE s.user_id = $2 AND s.status = 'approved' AND s.person_id IS NOT NULL))
     ORDER BY f.name_lat NULLS LAST, f.slug`, [isAdmin(user), user.id]);
  return r.rows;
}

// V0.6.6: the person the member is linked to (null for the admin, a guest or a member waiting to be linked)
export async function linkedPerson(user) {   // V0.8.47 also read by kinship.js
  if (isAdmin(user)) return null;
  return (await pool.query(`SELECT person_id FROM signup_request WHERE user_id = $1 AND status = 'approved' AND person_id IS NOT NULL`, [user.id])).rows[0]?.person_id ?? null;
}

tree.get("/tree/families", async (req, res) => {
  const [families, me, favs] = await Promise.all([familiesFor(req.user), linkedPerson(req.user),
    pool.query(`SELECT f.slug FROM tree.favorite v JOIN tree.family f ON f.id = v.family_id WHERE v.user_id = $1 ORDER BY v.created_at`, [req.user.id])]);
  // V0.8.55: favourite trees of the account, among those it may open
  const open = new Set(families.map(f => f.slug));
  res.json({ families, admin: isAdmin(req.user), me, linked: isAdmin(req.user) || me !== null, favorites: favs.rows.map(r => r.slug).filter(s => open.has(s)) });
});

// V0.8.55: add / remove a favourite tree (only a tree the account may open)
tree.put("/tree/favorites/:slug", async (req, res) => {
  const fam = (await familiesFor(req.user)).find(f => f.slug === req.params.slug);
  if (!fam) return res.status(403).json({ error: "Accès à cet arbre non accordé" });
  if (req.body?.on === false) await pool.query(`DELETE FROM tree.favorite WHERE user_id = $1 AND family_id = $2`, [req.user.id, fam.id]);
  else await pool.query(`INSERT INTO tree.favorite (user_id, family_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [req.user.id, fam.id]);
  const favs = await pool.query(`SELECT f.slug FROM tree.favorite v JOIN tree.family f ON f.id = v.family_id WHERE v.user_id = $1 ORDER BY v.created_at`, [req.user.id]);
  res.json({ favorites: favs.rows.map(r => r.slug) });
});

// V0.8.28: search in every tree the user may see (or one of them); the persons hidden from members are left out
tree.get("/tree/persons-search", async (req, res) => {
  const fams = await familiesFor(req.user);
  const admin = isAdmin(req.user);
  let ids = fams.map(f => f.id);
  if (req.query.family && req.query.family !== "all") ids = fams.filter(f => f.slug === String(req.query.family)).map(f => f.id);
  if (!ids.length) return res.json({ persons: [] });
  const persons = await searchPersons(req.query.q, { familyIds: ids, member: !admin });
  res.json({ persons: persons.map(p => ({ id: p.id, nameAr: p.nameAr, nameLat: p.nameLat, gender: p.gender, familyAr: p.familyAr, familyLat: p.familyLat,
    fatherAr: p.fatherAr, fatherLat: p.fatherLat, grandAr: p.grandAr, grandLat: p.grandLat, fatherNameAr: p.fatherNameAr, fatherNameLat: p.fatherNameLat,
    birthYear: p.birthYear, trees: p.trees })) });
});

// ---------------------------------------------------------------------------------------------------------------
// V0.8.46 — page « Personnes »: every person the user may see, 50 per page, filtered by tree, with search. The admin
// sees every person (and those of no tree); a member the persons of the trees he was given access to, except those
// hidden from members (his own card always). Father and mother: the linked person, else the name typed on the card.
// Order: family name (that of the tree when the card has none), then first name.
// ---------------------------------------------------------------------------------------------------------------
const PERSONS_PAGE = 50;
const LIST_COLS = `p.id, p.first_name_ar AS "nameAr", p.first_name_lat AS "nameLat", p.family_name_ar AS "familyAr", p.family_name_lat AS "familyLat",
  p.gender, p.birth_year AS "birthYear", p.death_year AS "deathYear", p.living, p.hidden_from_members AS hidden,
  p.father_id AS "fatherId", fa.first_name_ar AS "faAr", fa.first_name_lat AS "faLat", fa.family_name_ar AS "faFamAr", fa.family_name_lat AS "faFamLat", fa.hidden_from_members AS "faHidden",
  p.father_name_ar AS "fatherNameAr", p.father_name_lat AS "fatherNameLat",
  p.mother_id AS "motherId", mo.first_name_ar AS "moAr", mo.first_name_lat AS "moLat", mo.family_name_ar AS "moFamAr", mo.family_name_lat AS "moFamLat", mo.hidden_from_members AS "moHidden",
  p.mother_name_ar AS "motherNameAr", p.mother_name_lat AS "motherNameLat"`;
const LIST_JOIN = `LEFT JOIN tree.person fa ON fa.id = p.father_id LEFT JOIN tree.person mo ON mo.id = p.mother_id`;

/** trees of these persons, restricted to the trees the user may see (null: all) */
async function treesOf(ids, familyIds) {
  if (!ids.length) return new Map();
  const r = (await pool.query(`
    SELECT x.person_id AS id, f.slug, f.name_ar AS "nameAr", f.name_lat AS "nameLat"
      FROM tree.family_person x JOIN tree.family f ON f.id = x.family_id
     WHERE x.person_id = ANY($1::int[]) AND ($2::int[] IS NULL OR f.id = ANY($2::int[])) ORDER BY f.name_lat NULLS LAST, f.slug`, [ids, familyIds])).rows;
  const m = new Map();
  for (const { id, ...t } of r) (m.get(id) || m.set(id, []).get(id)).push(t);
  return m;
}

function personRow(p, admin, own, trees) {
  const parent = (id, ar, lat, famAr, famLat, hidden, typedAr, typedLat) => {
    if (id && (admin || !hidden || own.has(id))) return { id, nameAr: ar, nameLat: lat, familyAr: famAr, familyLat: famLat, trees: trees.get(id) || [] };
    if (id) return { masked: true };
    return typedAr || typedLat ? { typedAr: typedAr || null, typedLat: typedLat || null } : null;
  };
  const out = { id: p.id, nameAr: p.nameAr, nameLat: p.nameLat, familyAr: p.familyAr, familyLat: p.familyLat, gender: p.gender,
    birthYear: p.birthYear, deathYear: p.deathYear, trees: trees.get(p.id) || [],
    father: parent(p.fatherId, p.faAr, p.faLat, p.faFamAr, p.faFamLat, p.faHidden, p.fatherNameAr, p.fatherNameLat),
    mother: parent(p.motherId, p.moAr, p.moLat, p.moFamAr, p.moFamLat, p.moHidden, p.motherNameAr, p.motherNameLat) };
  if (admin) Object.assign(out, { living: p.living, hidden: Boolean(p.hidden) });
  return out;
}

tree.get("/tree/persons", async (req, res) => {
  const admin = isAdmin(req.user);
  const [fams, me] = await Promise.all([familiesFor(req.user), linkedPerson(req.user)]);
  const own = new Set(me === null ? [] : [me]);
  const family = String(req.query.family || "all");
  const outside = family === "outside";
  if (outside && !admin) return res.status(403).json({ error: "Réservé à l’administrateur" });
  let ids = fams.map(f => f.id);
  if (!outside && family !== "all") {
    ids = fams.filter(f => f.slug === family).map(f => f.id);
    if (!ids.length) return res.status(403).json({ error: "Accès à cet arbre non accordé" });
  }
  const scope = admin && family === "all" ? null : ids;   // null: every person (admin)
  const facets = { families: fams.map(f => ({ slug: f.slug, nameAr: f.nameAr, nameLat: f.nameLat, persons: f.persons })),
    outside: admin ? (await pool.query(`SELECT count(*)::int AS n FROM tree.person p WHERE NOT EXISTS (SELECT 1 FROM tree.family_person x WHERE x.person_id = p.id)`)).rows[0].n : null };
  if (!admin && !fams.length) return res.json({ persons: [], total: 0, page: 1, pages: 0, perPage: PERSONS_PAGE, facets, admin });
  const page = Math.max(1, Math.min(100000, Number(req.query.page) || 1));
  const q = String(req.query.q || "").trim().slice(0, 120);
  let rows, total;
  if (q) {
    // search: the same chain of names as the search of the tree (« Ali ben Mohamed »), the best 1 000, paged here
    const found = await searchPersons(q, { familyIds: outside ? null : scope, member: !admin, limit: 1000, outside });
    total = found.length;
    const pageIds = found.slice((page - 1) * PERSONS_PAGE, page * PERSONS_PAGE).map(x => x.id);
    const byId = new Map((pageIds.length ? (await pool.query(`SELECT ${LIST_COLS} FROM tree.person p ${LIST_JOIN} WHERE p.id = ANY($1::int[])`, [pageIds])).rows : []).map(x => [x.id, x]));
    rows = pageIds.map(id => byId.get(id)).filter(Boolean);
  } else {
    const where = `(${outside ? "$1::int[] IS NULL AND NOT EXISTS (SELECT 1 FROM tree.family_person x WHERE x.person_id = p.id)"
      : "$1::int[] IS NULL OR EXISTS (SELECT 1 FROM tree.family_person x WHERE x.person_id = p.id AND x.family_id = ANY($1::int[]))"})
      AND ($2 OR NOT p.hidden_from_members OR p.id = $3)`;
    const args = [outside ? null : scope, admin, me ?? -1];
    total = (await pool.query(`SELECT count(*)::int AS n FROM tree.person p WHERE ${where}`, args)).rows[0].n;
    rows = (await pool.query(`SELECT ${LIST_COLS} FROM tree.person p ${LIST_JOIN} WHERE ${where}
      ORDER BY lower(coalesce(nullif(trim(p.family_name_lat), ''), (SELECT min(f.name_lat) FROM tree.family_person x JOIN tree.family f ON f.id = x.family_id WHERE x.person_id = p.id),
                 nullif(trim(p.family_name_ar), ''))) NULLS LAST,
               lower(coalesce(nullif(trim(p.first_name_lat), ''), p.first_name_ar)) NULLS LAST, p.id
      LIMIT ${PERSONS_PAGE} OFFSET $4`, [...args, (page - 1) * PERSONS_PAGE])).rows;
  }
  const trees = await treesOf([...new Set(rows.flatMap(p => [p.id, p.fatherId, p.motherId]).filter(Boolean))], admin ? null : fams.map(f => f.id));
  res.json({ persons: rows.map(p => personRow(p, admin, own, trees)), total, page, pages: Math.ceil(total / PERSONS_PAGE), perPage: PERSONS_PAGE,
    capped: Boolean(q) && total >= 1000, facets, admin });
});

tree.get("/tree/families/:slug", async (req, res) => {
  const fams = await familiesFor(req.user);
  const fam = fams.find(f => f.slug === req.params.slug);
  if (!fam) {
    // V0.8.30: former identifier of a renamed tree → its current one (the page moves to it)
    const a = (await pool.query(`SELECT f.slug FROM tree.family_alias a JOIN tree.family f ON f.id = a.family_id WHERE a.slug = $1`, [req.params.slug])).rows[0];
    if (a && fams.some(f => f.slug === a.slug)) return res.json({ moved: a.slug });
    return res.status(403).json({ error: "Accès à cet arbre non accordé" });
  }
  res.json(await familyPayload(fam, req.user));
});

const MAX_DESCENT = 20000;    // V0.8.51: safety limit of persons loaded with a tree
/** Data of a family tree as a member sees it. V0.6.14: user = null → a PUBLIC shared link: like a member (persons hidden
 *  from members stay masked: their names never leave the server), and without notes nor photos. */
export async function familyPayload(fam, user) {
  const pub = !user;
  const admin = !pub && isAdmin(user);
  const r = await pool.query(`
    SELECT p.id, p.father_id, p.first_name_ar, p.first_name_lat, p.name_lat_auto, p.family_name_ar, p.family_name_lat,
           p.gender, p.mother_name_ar, p.mother_name_lat, p.birth_year, p.death_year, p.living, p.living_source,
           p.consent, p.notes, p.photo_url, p.legacy_id, p.updated_at, p.updated_by, p.sibling_order,
           p.mother_id, p.father_name_ar, p.father_name_lat, p.hidden_from_members,
           CASE WHEN $2 THEN (SELECT array_agg(f.slug ORDER BY f.slug) FROM tree.family_person x JOIN tree.family f ON f.id = x.family_id
                               WHERE x.person_id = p.id) END AS families
      FROM tree.person p JOIN tree.family_person fp ON fp.person_id = p.id AND fp.family_id = $1
     ORDER BY p.sibling_order NULLS LAST, p.id`, [fam.id, admin]);
  // V0.6.6: the member sees every person except those hidden from members; his own card is always shown to him
  const me = pub ? null : await linkedPerson(user);
  const own = new Set(me === null ? [] : [me]);
  // V0.6.4: marriages of the persons of this tree, and spouses who are not in it (other tree, or created for the marriage)
  const ids = r.rows.map(p => p.id);
  const marriages = (await pool.query(`
    SELECT m.id, m.husband_id AS "husbandId", m.wife_id AS "wifeId", m.sort_order AS "order", m.marriage_year AS year,
           m.end_reason AS "endReason", m.notes
      FROM tree.marriage m WHERE m.husband_id = ANY($1::int[]) OR m.wife_id = ANY($1::int[])
     ORDER BY m.sort_order NULLS LAST, m.marriage_year NULLS LAST, m.id`, [ids])).rows;
  const inTree = new Set(ids);
  const spouseIds = [...new Set(marriages.flatMap(m => [m.husbandId, m.wifeId]).filter(id => !inTree.has(id)))];
  // V0.6.5: fathers and mothers of these spouses, without limit of generations (their own line, outside this tree)
  const outside = spouseIds.length ? (await pool.query(`
    WITH RECURSIVE up AS (
      SELECT id, father_id, mother_id, 0 AS depth FROM tree.person WHERE id = ANY($1::int[])
      UNION ALL
      SELECT p.id, p.father_id, p.mother_id, up.depth + 1 FROM tree.person p JOIN up ON p.id IN (up.father_id, up.mother_id) WHERE up.depth < 60)
    SELECT DISTINCT id FROM up`, [spouseIds])).rows.map(x => x.id).filter(id => !inTree.has(id)) : [];
  // V0.6.5: children of the women of this tree (mother_id), recorded elsewhere — shown under their mother on demand
  const known0 = new Set(outside);
  const mk = [];
  for (const x of (await pool.query(`SELECT id FROM tree.person WHERE mother_id = ANY($1::int[])`, [ids])).rows) if (!inTree.has(x.id)) { mk.push(x.id); if (!known0.has(x.id)) outside.push(x.id); }
  // V0.8.51: the WHOLE descent of these children (sons and daughters, every generation, whatever their tree), with their
  // spouses (the other parent); spouses are loaded but their own other children are not (they are not descendants)
  const seen = new Set([...ids, ...outside]);
  const deep = new Set();       // descendants beyond the children of the women of this tree (masked for a member without access)
  for (let front = mk, depth = 0; front.length && depth < 60 && seen.size < MAX_DESCENT; depth++) {
    const kids = (await pool.query(`SELECT id FROM tree.person WHERE father_id = ANY($1::int[]) OR mother_id = ANY($1::int[])`, [front])).rows.map(x => x.id).filter(id => !seen.has(id));
    const mates = (await pool.query(`SELECT CASE WHEN husband_id = ANY($1::int[]) THEN wife_id ELSE husband_id END AS id FROM tree.marriage
                                      WHERE husband_id = ANY($1::int[]) OR wife_id = ANY($1::int[])`, [front])).rows.map(x => x.id).filter(id => !seen.has(id));
    for (const id of mates) { seen.add(id); outside.push(id); }
    for (const id of kids) { seen.add(id); outside.push(id); deep.add(id); }
    front = kids;
  }
  if (outside.length > spouseIds.length) {
    // marriages between these ancestors (father ∞ mother of a spouse…)
    const known = new Set(marriages.map(m => m.id)), both = [...ids, ...outside];
    for (const m of (await pool.query(`
      SELECT m.id, m.husband_id AS "husbandId", m.wife_id AS "wifeId", m.sort_order AS "order", m.marriage_year AS year,
             m.end_reason AS "endReason", m.notes
        FROM tree.marriage m WHERE m.husband_id = ANY($1::int[]) AND m.wife_id = ANY($1::int[])`, [both])).rows) if (!known.has(m.id)) marriages.push(m);
  }
  const spouses = outside.length ? (await pool.query(`
    SELECT p.*, (SELECT array_agg(f.slug ORDER BY f.slug) FROM tree.family_person x JOIN tree.family f ON f.id = x.family_id
                  WHERE x.person_id = p.id) AS families
      FROM tree.person p WHERE p.id = ANY($1::int[])`, [outside])).rows : [];
  const strip = p => (pub ? { ...p, notes: undefined, photoUrl: undefined } : p);
  // V0.8.51: a member (or a public link) does not see the names of descendants who belong only to trees he has no access to
  const open = admin ? null : new Set(pub ? [fam.slug] : (await familiesFor(user)).map(f => f.slug));
  const hide = p => !admin && deep.has(p.id) && (p.families || []).length > 0 && !(p.families || []).some(f => open.has(f));
  return { family: fam, admin, me, persons: r.rows.map(p => strip(personOut(p, admin, own))),
           marriages: pub ? marriages.map(m => ({ ...m, notes: undefined })) : marriages,
           spouses: spouses.map(p => hide(p) ? { ...personOut({ ...p, hidden_from_members: true }, false, own), outside: true, deep: true, families: [] }
                                             : strip({ ...personOut(p, admin, own), outside: true, deep: deep.has(p.id) || undefined, families: pub ? [] : p.families || [] })) };
}

export function personOut(p, admin, own = null) {
  const mine = Boolean(own?.has(p.id));
  const visible = admin || !p.hidden_from_members || mine;
  const base = { id: p.id, fatherId: p.father_id, motherId: p.mother_id ?? null, gender: p.gender, order: p.sibling_order ?? null, masked: !visible };
  if (mine) base.mine = true;
  if (!visible) return base;
  const out = {
    ...base,
    nameAr: p.first_name_ar, nameLat: p.first_name_lat,
    familyAr: p.family_name_ar, familyLat: p.family_name_lat,
    motherAr: p.mother_name_ar, motherLat: p.mother_name_lat,
    birthYear: p.birth_year, deathYear: p.death_year, notes: p.notes,
    fatherNameAr: p.father_name_ar || null, fatherNameLat: p.father_name_lat || null,
    photoUrl: p.photo_url || null, sourceId: p.legacy_id === null || p.legacy_id === undefined ? null : Number(p.legacy_id),
  };
  if (admin) Object.assign(out, {
    living: p.living, livingSource: p.living_source, consent: p.consent, hiddenFromMembers: Boolean(p.hidden_from_members), nameLatAuto: p.name_lat_auto,
    legacyId: p.legacy_id === null ? null : Number(p.legacy_id), updatedAt: p.updated_at, updatedBy: p.updated_by,
    families: p.families || [],
  });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Admin: import, person editing, member access
// ---------------------------------------------------------------------------------------------------------------
export const treeAdmin = Router();
treeAdmin.use("/admin/tree", requireAdmin);

const SLUG = /^[a-z0-9][a-z0-9-]{1,40}$/;

/** POST /api/admin/tree/import — mounted in index.js with a larger body limit. commit=false → preview only. */
export async function importHandler(req, res) {
  const { slug, nameAr, nameLat, filename, format = "json", content, commit, rootOnly = true } = req.body || {};
  if (!SLUG.test(String(slug || ""))) return res.status(400).json({ error: "Identifiant de famille invalide (minuscules, chiffres, tirets)" });
  if (!["json", "csv"].includes(format)) return res.status(400).json({ error: "Format attendu : json ou csv" });
  let parsed;
  try {
    parsed = parseSource(content, format);
  } catch (e) {
    return res.status(400).json({ error: `Fichier illisible : ${e.message}` });
  }
  if (!parsed.rows.length) return res.status(400).json({ error: "Aucune personne trouvée dans le fichier", errors: parsed.errors.slice(0, 30) });
  // Default: same rule as the public site (one root and its descendants); persons outside it are listed, not imported
  const { rows, excluded } = rootOnly ? keepRootTree(parsed.rows) : { rows: parsed.rows, excluded: [] };
  const stats = await analyse(rows, parsed.errors, pool, excluded);
  const { deceased, ...preview } = stats;
  if (!commit) return res.json({ preview });
  const result = await commitImport({
    family: { slug, nameAr: cleanArabic(nameAr) || null, nameLat: String(nameLat || "").trim() || null },
    rows, deceased, filename: String(filename || "").slice(0, 200), format, stats, userEmail: req.user.email,
  });
  res.json({ preview, ...result });
}

treeAdmin.get("/admin/tree/overview", async (_req, res) => {
  const [families, grants, batches] = await Promise.all([
    pool.query(`
      SELECT f.id, f.slug, f.name_ar AS "nameAr", f.name_lat AS "nameLat", ${FAMILY_PLACE},
             count(fp.person_id)::int AS persons,
             count(*) FILTER (WHERE p.hidden_from_members)::int AS masked,
             count(*) FILTER (WHERE p.name_lat_auto)::int AS "autoLatin"
        FROM tree.family f ${FAMILY_PLACE_JOIN}
        LEFT JOIN tree.family_person fp ON fp.family_id = f.id
        LEFT JOIN tree.person p ON p.id = fp.person_id
       GROUP BY f.id, pl.id, tr.id ORDER BY f.slug`),
    pool.query(`
      SELECT m.user_id AS "userId", u.email, u.name, m.family_id AS "familyId", f.slug, f.name_lat AS "familyLat",
             m.granted_by AS "grantedBy", m.granted_at AS "grantedAt"
        FROM tree.member_access m JOIN "user" u ON u.id = m.user_id JOIN tree.family f ON f.id = m.family_id
       ORDER BY m.granted_at DESC`),
    pool.query(`
      SELECT b.id, b.filename, b.format, b.created_by AS "createdBy", b.created_at AS "createdAt", f.slug,
             b.stats->>'total' AS total
        FROM tree.import_batch b LEFT JOIN tree.family f ON f.id = b.family_id
       WHERE b.format IS DISTINCT FROM 'persons'
       ORDER BY b.created_at DESC LIMIT 10`),
  ]);
  // V0.8.31: persons alone in each tree (no father, no child, no spouse with a father in it), counted like the tree page
  // (buildTree: when no line has children, the first person is the root and the others are « non rattachées »)
  const roots = (await pool.query(`
    SELECT fp.family_id AS id,
           count(*) FILTER (WHERE NOT k.kids)::int AS alone, count(*) FILTER (WHERE k.kids)::int AS lines
      FROM tree.family_person fp JOIN tree.person p ON p.id = fp.person_id
      CROSS JOIN LATERAL (SELECT EXISTS (SELECT 1 FROM tree.person c JOIN tree.family_person y ON y.person_id = c.id AND y.family_id = fp.family_id
                                          WHERE c.father_id = p.id) AS kids) k
     WHERE NOT EXISTS (SELECT 1 FROM tree.family_person x WHERE x.family_id = fp.family_id AND x.person_id = p.father_id)
       AND NOT EXISTS (SELECT 1 FROM tree.marriage m
                         JOIN tree.person s ON s.id = CASE WHEN m.husband_id = p.id THEN m.wife_id ELSE m.husband_id END
                         JOIN tree.family_person sx ON sx.person_id = s.id AND sx.family_id = fp.family_id
                         JOIN tree.family_person sf ON sf.person_id = s.father_id AND sf.family_id = fp.family_id
                        WHERE m.husband_id = p.id OR m.wife_id = p.id)
     GROUP BY fp.family_id`)).rows;
  const loose = new Map(roots.map(r => [r.id, Math.max(0, r.alone - (r.lines === 0 ? 1 : 0))]));
  for (const f of families.rows) f.loose = loose.get(f.id) || 0;
  res.json({ families: families.rows, grants: grants.rows, batches: batches.rows });
});

treeAdmin.post("/admin/tree/access", async (req, res) => {
  const { userId, familyId } = req.body || {};
  const ok = await pool.query(`SELECT (SELECT 1 FROM "user" WHERE id = $1) AS u, (SELECT 1 FROM tree.family WHERE id = $2) AS f`,
                              [String(userId || ""), Number(familyId) || 0]);
  if (!ok.rows[0].u || !ok.rows[0].f) return res.status(400).json({ error: "Compte ou famille introuvable" });
  await pool.query(`INSERT INTO tree.member_access (user_id, family_id, granted_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
                   [userId, Number(familyId), req.user.email]);
  res.status(201).json({ ok: true });
});

treeAdmin.delete("/admin/tree/access/:userId/:familyId", async (req, res) => {
  await pool.query(`DELETE FROM tree.member_access WHERE user_id = $1 AND family_id = $2`, [req.params.userId, Number(req.params.familyId) || 0]);
  res.json({ ok: true });
});

const LIVING = ["unknown", "living", "deceased"];
const yearOrNull = v => (v === null || v === "" || v === undefined ? null : Number.isInteger(Number(v)) && Number(v) > 0 && Number(v) < 2200 ? Number(v) : NaN);

const PERSON_COLS = `p.*, (SELECT array_agg(f.slug ORDER BY f.slug) FROM tree.family_person x JOIN tree.family f ON f.id = x.family_id
                                WHERE x.person_id = p.id) AS families`;
const loadPerson = async (id, db = pool) => (await db.query(`SELECT ${PERSON_COLS} FROM tree.person p WHERE p.id = $1`, [id])).rows[0];

/**
 * New father for `id`: must exist, differ from the person and not be one of its descendants (no cycles).
 * Returns { fatherId, legacyFatherId } or { error }.
 */
async function checkFather(id, fatherId, db = pool) {
  if (fatherId === null || fatherId === "" || fatherId === undefined) return { fatherId: null, legacyFatherId: null };
  const fid = Number(fatherId);
  if (!Number.isInteger(fid) || fid <= 0) return { error: "Père invalide" };
  if (id && fid === id) return { error: "Une personne ne peut pas être son propre père" };
  const f = (await db.query(`SELECT id, legacy_id, gender FROM tree.person WHERE id = $1`, [fid])).rows[0];
  if (!f) return { error: "Père introuvable" };
  if (f.gender === "F") return { error: "Le père doit être un homme (arbre patrilinéaire)" };
  if (id) {
    const cyc = await db.query(`
      WITH RECURSIVE up AS (
        SELECT id, father_id, 0 AS depth FROM tree.person WHERE id = $1
        UNION ALL
        SELECT p.id, p.father_id, up.depth + 1 FROM tree.person p JOIN up ON p.id = up.father_id WHERE up.depth < 500
      ) SELECT 1 FROM up WHERE id = $2 LIMIT 1`, [fid, id]);
    if (cyc.rowCount) return { error: "Impossible : ce père est un descendant de la personne (boucle dans l’arbre)" };
  }
  return { fatherId: fid, legacyFatherId: f.legacy_id };
}

/**
 * V0.6.4 — mother of a child: a woman, and (when the child has a father) one of the father's wives.
 * Returns { motherId } or { error }.
 */
async function checkMother(childId, fatherId, motherId, db = pool) {
  if (motherId === null || motherId === "" || motherId === undefined) return { motherId: null };
  const mid = Number(motherId);
  if (!Number.isInteger(mid) || mid <= 0) return { error: "Mère invalide" };
  if (childId && mid === childId) return { error: "Une personne ne peut pas être sa propre mère" };
  const m = (await db.query(`SELECT id, gender FROM tree.person WHERE id = $1`, [mid])).rows[0];
  if (!m) return { error: "Mère introuvable" };
  if (m.gender !== "F") return { error: "La mère doit être une femme" };
  if (fatherId != null && !(await db.query(`SELECT 1 FROM tree.marriage WHERE husband_id = $1 AND wife_id = $2`, [fatherId, mid])).rowCount)
    return { error: "La mère doit être une épouse du père" };
  return { motherId: mid };
}

/** Reads the editable fields of a person from a request body. `cur` = current row (undefined when creating). */
function readFields(b, cur = {}) {
  const set = {};
  const str = (k, col, max = 200) => { if (b[k] !== undefined) set[col] = cleanArabic(b[k]).slice(0, max) || null; };
  str("nameAr", "first_name_ar"); str("familyAr", "family_name_ar"); str("familyLat", "family_name_lat");
  str("motherAr", "mother_name_ar"); str("motherLat", "mother_name_lat"); str("notes", "notes", 2000);
  str("fatherNameAr", "father_name_ar"); str("fatherNameLat", "father_name_lat");
  if (b.nameLat !== undefined) {
    const lat = String(b.nameLat || "").trim().slice(0, 200);
    set.first_name_lat = lat || transliterate(set.first_name_ar ?? cur.first_name_ar, b.gender ?? cur.gender) || null;
    set.name_lat_auto = !lat;
  } else if (set.first_name_ar !== undefined && cur.name_lat_auto) {
    set.first_name_lat = transliterate(set.first_name_ar, b.gender ?? cur.gender);
  }
  // V0.8.40 a first name in Arabic or in Latin letters (imported lists may have only one of them)
  if (!(set.first_name_ar !== undefined ? set.first_name_ar : cur.first_name_ar) && !(set.first_name_lat !== undefined ? set.first_name_lat : cur.first_name_lat)) return { error: "Donnez un prénom (arabe ou latin)" };
  if (b.placeText !== undefined) set.place_text = String(b.placeText || "").replace(/\s+/g, " ").trim().slice(0, 120) || null;
  if (b.placeId !== undefined) {
    const p = b.placeId === null || b.placeId === "" ? null : Number(b.placeId);
    if (p !== null && !(Number.isInteger(p) && p > 0)) return { error: "Lieu invalide" };
    set.place_id = p;
  }
  if (b.gender !== undefined) {
    if (![null, "", "M", "F"].includes(b.gender)) return { error: "Genre invalide" };
    set.gender = b.gender || null;
  }
  if (b.living !== undefined) {
    if (!LIVING.includes(b.living)) return { error: "Statut vivant/décédé invalide" };
    set.living = b.living; set.living_source = "admin";
  }
  if (b.consent !== undefined) set.consent = Boolean(b.consent);
  if (b.hiddenFromMembers !== undefined) set.hidden_from_members = Boolean(b.hiddenFromMembers);
  for (const [k, col] of [["birthYear", "birth_year"], ["deathYear", "death_year"]]) {
    if (b[k] === undefined) continue;
    const y = yearOrNull(b[k]);
    if (Number.isNaN(y)) return { error: "Année invalide" };
    set[col] = y;
  }
  return { set };
}

// ---------------------------------------------------------------------------------------------------------------
// V0.8.50 — family name handed down: the family name of a man goes to his children (sons and daughters), then to the
// children of his sons, generation by generation, as long as a card has no family name of its own (or for every card
// with `all`). A woman hands down no family name (her children bear their father's).
// ---------------------------------------------------------------------------------------------------------------
const noName = x => !String(x.family_name_ar || "").trim() && !String(x.family_name_lat || "").trim();
async function familyNameHeirs(db, id, ar, lat, all) {
  const rows = (await db.query(`
    WITH RECURSIVE d AS (
      SELECT c.id, c.father_id, c.gender, c.family_name_ar, c.family_name_lat, 1 AS depth FROM tree.person c WHERE c.father_id = $1
      UNION ALL
      SELECT c.id, c.father_id, c.gender, c.family_name_ar, c.family_name_lat, d.depth + 1 FROM tree.person c JOIN d ON c.father_id = d.id
       WHERE d.gender = 'M' AND d.depth < 60)
    SELECT * FROM d ORDER BY depth, id`, [id])).rows;
  const same = x => String(x.family_name_ar || "") === String(ar || "") && String(x.family_name_lat || "") === String(lat || "");
  const passes = new Set([id]), heirs = [];
  let other = 0;
  for (const x of rows) {
    if (!passes.has(x.father_id)) continue;          // the name stopped above (a card with its own name)
    const empty = noName(x);
    if (!empty && !same(x)) other++;
    if (empty || all || same(x)) {
      if (!same(x)) heirs.push(x);
      if (x.gender === "M") passes.add(x.id);
    }
  }
  return { heirs, other };
}
// how many cards would receive the name (preview of the edit form)
treeAdmin.get("/admin/tree/persons/:id/family-name-heirs", async (req, res) => {
  const id = Number(req.params.id) || 0;
  const ar = cleanArabic(req.query.ar || "").slice(0, 200) || null, lat = String(req.query.lat || "").trim().slice(0, 200) || null;
  const empty = await familyNameHeirs(pool, id, ar, lat, false), all = await familyNameHeirs(pool, id, ar, lat, true);
  res.json({ empty: empty.heirs.length, all: all.heirs.length, other: all.other });
});
async function handDownFamilyName(client, id, ar, lat, all, fam, email) {
  const { heirs } = await familyNameHeirs(client, id, ar, lat, all);
  let joined = 0;
  for (const x of heirs) {
    await client.query(`UPDATE tree.person SET family_name_ar = $1, family_name_lat = $2, manual_edit = true, updated_at = now(), updated_by = $3 WHERE id = $4`, [ar, lat, email, x.id]);
    await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'update', $2, $3)`,
      [x.id, { family_name_ar: { from: x.family_name_ar, to: ar }, family_name_lat: { from: x.family_name_lat, to: lat }, inheritedFrom: id }, email]);
    if (fam && (await addToFamily(client, x.id, fam, email)).added) joined++;
  }
  return { inherited: heirs.length, joinedDesc: joined };
}

treeAdmin.patch("/admin/tree/persons/:id", async (req, res) => {
  const id = Number(req.params.id) || 0;
  const cur = (await pool.query(`SELECT * FROM tree.person WHERE id = $1`, [id])).rows[0];
  if (!cur) return res.status(404).json({ error: "Personne introuvable" });
  const b = req.body || {};
  const { set, error } = readFields(b, cur);
  if (error) return res.status(400).json({ error });
  if (b.fatherId !== undefined) {
    const f = await checkFather(id, b.fatherId);
    if (f.error) return res.status(400).json({ error: f.error });
    set.father_id = f.fatherId;
    set.legacy_father_id = f.legacyFatherId;      // keeps the origin link coherent (a manual edit is never re-imported anyway)
    if (f.fatherId !== cur.father_id) set.sibling_order = null;   // new father: placed after his new brothers and sisters
  }
  const fatherAfter = set.father_id !== undefined ? set.father_id : cur.father_id;
  if (b.motherId !== undefined) {
    const m = await checkMother(id, fatherAfter, b.motherId);
    if (m.error) return res.status(400).json({ error: m.error });
    set.mother_id = m.motherId;
  } else if (set.father_id !== undefined && cur.mother_id && (await checkMother(id, fatherAfter, cur.mother_id)).error) {
    set.mother_id = null;       // the mother is not a wife of the new father
  }
  const cols = Object.keys(set);
  if (!cols.length) return res.status(400).json({ error: "Rien à modifier" });

  const changes = {};
  for (const c of cols) if (String(cur[c] ?? "") !== String(set[c] ?? "")) changes[c] = { from: cur[c], to: set[c] };
  const vals = cols.map(c => set[c]);
  await pool.query(
    `UPDATE tree.person SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(", ")}, manual_edit = true,
            updated_at = now(), updated_by = $${cols.length + 1} WHERE id = $${cols.length + 2}`,
    [...vals, req.user.email, id]);
  if (Object.keys(changes).length) {
    await pool.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'update', $2, $3)`,
                     [id, changes, req.user.email]);
  }
  // V0.8.28: a spouse whose family name is written joins the tree of that name (checkbox of the form)
  // V0.8.50: also a person of a tree whose family name is added or changed
  const joined = b.joinFamily ? await joinFamilyTree(pool, id, req.user.email) : null;
  // V0.8.50: the family name of a man goes down to his children and the children of his sons (without a name, or all)
  let heirs = { inherited: 0, joinedDesc: 0 };
  const after = { ...cur, ...set };
  if (("family_name_ar" in changes || "family_name_lat" in changes) && after.gender === "M" && !noName(after) && b.childrenFamily !== "none") {
    const fam = joined ? (await pool.query(`SELECT id, slug, name_ar, name_lat FROM tree.family WHERE slug = $1`, [joined.slug])).rows[0] : null;
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      heirs = await handDownFamilyName(client, id, after.family_name_ar, after.family_name_lat, b.childrenFamily === "all", fam, req.user.email);
      await client.query("COMMIT");
    } catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; } finally { client.release(); }
  }
  res.json({ person: personOut(await loadPerson(id), true), joined, ...heirs });
});

// New person in a family: child of `fatherId` (or a new root when fatherId is empty)
treeAdmin.post("/admin/tree/families/:slug/persons", async (req, res) => {
  const fam = (await pool.query(`SELECT id FROM tree.family WHERE slug = $1`, [req.params.slug])).rows[0];
  if (!fam) return res.status(404).json({ error: "Famille introuvable" });
  const b = req.body || {};
  if (!cleanArabic(b.nameAr)) return res.status(400).json({ error: "Le prénom en arabe est obligatoire" });
  const { set, error } = readFields({ living: "unknown", ...b, nameLat: b.nameLat ?? "" });
  if (error) return res.status(400).json({ error });
  const f = await checkFather(null, b.fatherId);
  if (f.error) return res.status(400).json({ error: f.error });
  Object.assign(set, { father_id: f.fatherId, legacy_father_id: f.legacyFatherId, living_source: "admin" });
  const m = await checkMother(null, f.fatherId, b.motherId);
  if (m.error) return res.status(400).json({ error: m.error });
  if (m.motherId) set.mother_id = m.motherId;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const cols = Object.keys(set);
    const ins = await client.query(
      `INSERT INTO tree.person (${cols.join(", ")}, manual_edit, updated_by)
       VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")}, true, $${cols.length + 1}) RETURNING id`,
      [...cols.map(c => set[c]), req.user.email]);
    const id = ins.rows[0].id;
    await client.query(`INSERT INTO tree.family_person (family_id, person_id) VALUES ($1, $2)`, [fam.id, id]);
    await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'create', $2, $3)`,
                       [id, { family: req.params.slug, ...set }, req.user.email]);
    await client.query("COMMIT");
    res.status(201).json({ person: personOut(await loadPerson(id), true) });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
});

// V0.6.8: a person is deleted only when the admin typed the sentence "supprimer cette personne" (sent as body.confirm)
const DELETE_PHRASE = "supprimer cette personne";
const deleteConfirmed = req => String(req.body?.confirm || "").trim().toLowerCase().replace(/\s+/g, " ") === DELETE_PHRASE;
const DELETE_REFUSED = "Suppression refusée : tapez « supprimer cette personne » pour confirmer";

// V0.6.8: child of a man who is in no tree (a husband created for a woman of a tree). The child joins the trees of
// his father (none while the father is outside: then he is shown under his mother, in her tree)
treeAdmin.post("/admin/tree/persons/:id/children", async (req, res) => {
  const fid = Number(req.params.id) || 0;
  const b = req.body || {};
  const f = await checkFather(null, fid);
  if (f.error) return res.status(400).json({ error: f.error });
  if ((await pool.query("SELECT gender FROM tree.person WHERE id = $1", [fid])).rows[0]?.gender !== "M")
    return res.status(400).json({ error: "Le genre du père doit être « Homme »" });
  if (!cleanArabic(b.nameAr)) return res.status(400).json({ error: "Le prénom en arabe est obligatoire" });
  const { set, error } = readFields({ living: "unknown", ...b, nameLat: b.nameLat ?? "" });
  if (error) return res.status(400).json({ error });
  const m = await checkMother(null, fid, b.motherId);
  if (m.error) return res.status(400).json({ error: m.error });
  // a father in no tree: without a mother the child would be shown nowhere
  if (!m.motherId && !(await pool.query("SELECT 1 FROM tree.family_person WHERE person_id = $1", [fid])).rowCount)
    return res.status(400).json({ error: "Choisissez la mère : le père n’est dans aucun arbre, l’enfant est affiché sous sa mère" });
  Object.assign(set, { father_id: fid, legacy_father_id: f.legacyFatherId, living_source: "admin" });
  if (m.motherId) set.mother_id = m.motherId;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const cols = Object.keys(set);
    const id = (await client.query(
      `INSERT INTO tree.person (${cols.join(", ")}, manual_edit, updated_by)
       VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")}, true, $${cols.length + 1}) RETURNING id`,
      [...cols.map(c => set[c]), req.user.email])).rows[0].id;
    const fams = (await client.query(`
      INSERT INTO tree.family_person (family_id, person_id) SELECT family_id, $2 FROM tree.family_person WHERE person_id = $1
      ON CONFLICT DO NOTHING RETURNING family_id`, [fid, id])).rows.map(r => r.family_id);
    await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'create', $2, $3)`,
                       [id, { families: fams, ...set }, req.user.email]);
    await client.query("COMMIT");
    res.status(201).json({ person: personOut(await loadPerson(id), true), families: fams });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
});

// Delete a person without children (children must be re-attached first); the row is kept in the change log.
treeAdmin.delete("/admin/tree/persons/:id", async (req, res) => {
  const id = Number(req.params.id) || 0;
  const cur = await loadPerson(id);
  if (!cur) return res.status(404).json({ error: "Personne introuvable" });
  if (!deleteConfirmed(req)) return res.status(400).json({ error: DELETE_REFUSED });
  const kids = (await pool.query(`SELECT count(*)::int AS n FROM tree.person WHERE father_id = $1 OR mother_id = $1`, [id])).rows[0].n;
  if (kids) return res.status(409).json({ error: "Cette personne a des enfants : rattachez-les d’abord à un autre père ou retirez la mère" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`DELETE FROM tree.person WHERE id = $1`, [id]);
    await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'delete', $2, $3)`,
                       [id, cur, req.user.email]);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  res.json({ ok: true });
});

// V0.5.5: display order among brothers and sisters (same father). direction -1 = before the previous one, +1 = after
// the next one. The children of the father are renumbered 1..n (all of them: the order then no longer depends on ids).
treeAdmin.post("/admin/tree/persons/:id/order", async (req, res) => {
  const id = Number(req.params.id) || 0;
  const dir = Number(req.body?.direction);
  if (dir !== -1 && dir !== 1) return res.status(400).json({ error: "Sens invalide" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const p = (await client.query("SELECT id, father_id, mother_id FROM tree.person WHERE id = $1", [id])).rows[0];
    if (!p) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Personne introuvable" }); }
    // V0.6.8: "by mother" — among the children of the mother whose father is in no tree (shown only under her)
    const byMother = req.body?.by === "mother";
    if (byMother && p.mother_id == null) { await client.query("ROLLBACK"); return res.status(400).json({ error: "Cette personne n’a pas de mère indiquée" }); }
    if (!byMother && p.father_id == null) { await client.query("ROLLBACK"); return res.status(400).json({ error: "Une personne sans père n’a pas de frères et sœurs à ordonner" }); }
    const sibs = (await client.query(byMother
      ? `SELECT c.id, c.sibling_order FROM tree.person c WHERE c.mother_id = $1
           AND (c.father_id IS NULL OR NOT EXISTS (SELECT 1 FROM tree.family_person x WHERE x.person_id = c.father_id))
         ORDER BY c.sibling_order NULLS LAST, c.birth_year NULLS LAST, c.id FOR UPDATE`
      : "SELECT id, sibling_order FROM tree.person WHERE father_id = $1 ORDER BY sibling_order NULLS LAST, id FOR UPDATE",
      [byMother ? p.mother_id : p.father_id])).rows;
    if (sibs.findIndex(s => s.id === id) < 0) { await client.query("ROLLBACK"); return res.status(400).json({ error: "Cette personne n’est pas parmi les enfants affichés sous sa mère" }); }
    const i = sibs.findIndex(s => s.id === id), j = i + dir;
    if (j < 0 || j >= sibs.length) {
      await client.query("ROLLBACK");
      return res.status(400).json({ error: dir < 0 ? "Déjà en première position" : "Déjà en dernière position" });
    }
    [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
    for (let k = 0; k < sibs.length; k++) {
      if (sibs[k].sibling_order !== k + 1) await client.query("UPDATE tree.person SET sibling_order = $1 WHERE id = $2", [k + 1, sibs[k].id]);
    }
    await client.query("UPDATE tree.person SET updated_at = now(), updated_by = $1 WHERE id = $2", [req.user.email, id]);
    await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'reorder', $2, $3)`,
      [id, { ...(byMother ? { motherId: p.mother_id } : { fatherId: p.father_id }), from: i + 1, to: j + 1, of: sibs.length, swappedWith: sibs[i].id }, req.user.email]);
    await client.query("COMMIT");
    res.json({ order: sibs.map((s, k) => ({ id: s.id, order: k + 1 })) });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
});

// Bulk: this person and every ancestor -> deceased (a person's ancestors several generations up are long dead)
treeAdmin.post("/admin/tree/persons/:id/deceased-up", async (req, res) => {
  const id = Number(req.params.id) || 0;
  const r = await pool.query(`
    WITH RECURSIVE up AS (
      SELECT id, father_id, 0 AS depth FROM tree.person WHERE id = $1
      UNION ALL
      SELECT p.id, p.father_id, up.depth + 1 FROM tree.person p JOIN up ON p.id = up.father_id WHERE up.depth < 500
    )
    UPDATE tree.person t SET living = 'deceased', living_source = 'admin', manual_edit = true, updated_at = now(), updated_by = $2
      FROM up WHERE t.id = up.id AND t.living <> 'deceased'
    RETURNING t.id`, [id, req.user.email]);
  if (r.rowCount) {
    await pool.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'deceased-up', $2, $3)`,
                     [id, { ids: r.rows.map(x => x.id) }, req.user.email]);
  }
  res.json({ updated: r.rows.map(x => x.id) });
});

/** GET /api/admin/tree/log?family=slug — V0.7.12 journal of the family trees (admin) */
treeAdmin.get("/admin/tree/log", async (req, res) => {
  const slug = req.query.family ? String(req.query.family) : null;
  const families = (await pool.query(`SELECT slug, name_ar AS "nameAr", name_lat AS "nameLat" FROM tree.family ORDER BY slug`)).rows;
  if (slug && !families.some(f => f.slug === slug)) return res.status(404).json({ error: "Famille introuvable" });
  res.json({ ...(await journal(pool, treeSpec(slug), req.query, true)), families });
});

treeAdmin.get("/admin/tree/persons/:id/history", async (req, res) => {
  const r = await pool.query(`SELECT action, changes, user_email AS "userEmail", at FROM tree.change_log
                               WHERE person_id = $1 ORDER BY at DESC LIMIT 50`, [Number(req.params.id) || 0]);
  res.json({ history: r.rows });
});

// ---------------------------------------------------------------------------------------------------------------
// V0.6.4 — spouses (admin). A husband (M) and a wife (F); the spouse is an existing person (any tree) or a new
// person created for the marriage (in no family). Direct ancestors / descendants and duplicates are refused.
// ---------------------------------------------------------------------------------------------------------------
const marriageOut = m => ({ id: m.id, husbandId: m.husband_id, wifeId: m.wife_id, order: m.sort_order, year: m.marriage_year, endReason: m.end_reason, notes: m.notes });
const END = [null, "divorce", "widowhood"];

/** true when a is an ancestor of b (through fathers and mothers) */
async function isAncestor(a, b, db = pool) {
  const r = await db.query(`
    WITH RECURSIVE up AS (
      SELECT father_id, mother_id, 0 AS depth FROM tree.person WHERE id = $2
      UNION ALL
      SELECT p.father_id, p.mother_id, up.depth + 1 FROM tree.person p JOIN up ON p.id IN (up.father_id, up.mother_id) WHERE up.depth < 500
    ) SELECT 1 FROM up WHERE father_id = $1 OR mother_id = $1 LIMIT 1`, [a, b]);
  return r.rowCount > 0;
}

// Search persons of every tree (admin), to choose an existing spouse or parent. V0.6.20: by the chain of names
// (« محمد بن علي بن صالح », « Mohamed ben Ali Salah », mixed scripts, link words optional) — see namesearch.js.
// SQL keeps the persons whose first name contains the first word; the chain is checked and ranked here.
// V0.8.28: a spouse with a family name joins the tree of that name, created when it does not exist yet (same name:
// Latin letters compared without accents, spaces, dashes and a leading « El / Al / Ben … » kept; Arabic without diacritics)
const famKey = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const famKeyAr = s => cleanArabic(String(s || "")).replace(/[\u064B-\u0652\u0670\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, "");
export async function joinFamilyTree(client, personId, email) {
  const p = (await client.query(`SELECT id, gender, family_name_ar, family_name_lat FROM tree.person WHERE id = $1`, [personId])).rows[0];
  if (!p) return null;
  const nameAr = cleanArabic(p.family_name_ar || "") || null;
  const nameLat = String(p.family_name_lat || "").trim() || (nameAr ? transliterate(nameAr) : "") || null;
  if (!nameAr && !nameLat) return null;
  const all = (await client.query(`SELECT id, slug, name_ar, name_lat FROM tree.family`)).rows;
  let fam = all.find(f => (nameLat && famKey(f.name_lat) && famKey(f.name_lat) === famKey(nameLat)) || (nameAr && famKeyAr(f.name_ar) && famKeyAr(f.name_ar) === famKeyAr(nameAr)));
  let created = false;
  if (!fam) {
    const base = (famKey(nameLat).length >= 2 ? String(nameLat).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") : `famille-${personId}`).slice(0, 36);
    let slug = SLUG.test(base) ? base : `famille-${personId}`, n = 2;
    while (all.some(f => f.slug === slug)) slug = `${base}-${n++}`;
    fam = (await client.query(`INSERT INTO tree.family (slug, name_ar, name_lat) VALUES ($1, $2, $3) RETURNING id, slug, name_ar, name_lat`, [slug, nameAr, nameLat])).rows[0];
    created = true;
  }
  return addToFamily(client, personId, fam, email, created);
}
async function addToFamily(client, personId, fam, email, created = false) {
  const added = (await client.query(`INSERT INTO tree.family_person (family_id, person_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [fam.id, personId])).rowCount > 0;
  if (added || created) await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'family-join', $2, $3)`,
    [personId, { family: fam.slug, created }, email]);
  return { slug: fam.slug, nameAr: fam.name_ar, nameLat: fam.name_lat, created, added };
}
/** The tree of a family name, if one exists (same comparison as joinFamilyTree) */
const familyOfName = (all, nameAr, nameLat) => all.find(f => (nameLat && famKey(f.name_lat) && famKey(f.name_lat) === famKey(nameLat)) || (nameAr && famKeyAr(f.name_ar) && famKeyAr(f.name_ar) === famKeyAr(nameAr))) || null;

// ---------------------------------------------------------------------------------------------------------------
// V0.8.28 — Administration → Arbres → « Personnes hors arbre »: the persons of no tree (spouses, mothers, fathers of
// spouses… created from a card), why they were created, and the tree of their family name to join or to create.
// ---------------------------------------------------------------------------------------------------------------
treeAdmin.get("/admin/tree/outside", async (_req, res) => {
  const rows = (await pool.query(`
    SELECT p.id, p.first_name_ar AS "nameAr", p.first_name_lat AS "nameLat", p.family_name_ar AS "familyAr", p.family_name_lat AS "familyLat",
           p.gender, p.birth_year AS "birthYear", p.death_year AS "deathYear", p.created_at AS "createdAt", p.notes,
           p.father_name_ar AS "fatherNameAr", p.father_name_lat AS "fatherNameLat", p.living,
           p.father_id AS "fatherId", p.mother_id AS "motherId", p.mother_name_ar AS "motherNameAr", p.mother_name_lat AS "motherNameLat",
           p.place_id AS "placeId", p.place_text AS "placeText", pl.name_lat AS "placeLat", pl.name_ar AS "placeAr", pl.country AS "placeCountry",
           ib.id AS "importId", ib.filename AS "importFile",
           c.user_email AS "createdBy", c.changes AS created
      FROM tree.person p
      LEFT JOIN lib.place pl ON pl.id = p.place_id
      LEFT JOIN tree.import_batch ib ON ib.id = p.import_batch_id AND ib.format = 'persons'
      LEFT JOIN LATERAL (SELECT user_email, changes FROM tree.change_log WHERE person_id = p.id AND action = 'create' ORDER BY id LIMIT 1) c ON true
     WHERE NOT EXISTS (SELECT 1 FROM tree.family_person x WHERE x.person_id = p.id)
     ORDER BY p.created_at DESC, p.id DESC LIMIT 6000`)).rows;
  const ids = rows.map(r => r.id);
  // links of today: spouses, children (as mother or father); with the trees of these relatives
  const rel = ids.length ? (await pool.query(`
    SELECT m.wife_id AS id, 'spouse' AS kind, m.husband_id AS other FROM tree.marriage m WHERE m.wife_id = ANY($1::int[])
    UNION ALL SELECT m.husband_id, 'spouse', m.wife_id FROM tree.marriage m WHERE m.husband_id = ANY($1::int[])
    UNION ALL SELECT c.mother_id, 'mother', c.id FROM tree.person c WHERE c.mother_id = ANY($1::int[])
    UNION ALL SELECT c.father_id, 'father', c.id FROM tree.person c WHERE c.father_id = ANY($1::int[])
    UNION ALL SELECT p.id, 'pfather', p.father_id FROM tree.person p WHERE p.id = ANY($1::int[]) AND p.father_id IS NOT NULL
    UNION ALL SELECT p.id, 'pmother', p.mother_id FROM tree.person p WHERE p.id = ANY($1::int[]) AND p.mother_id IS NOT NULL`, [ids])).rows : [];
  const others = [...new Set(rel.map(r => r.other))];
  const info = new Map(others.length ? (await pool.query(`
    SELECT p.id, p.first_name_ar AS "nameAr", p.first_name_lat AS "nameLat", p.family_name_ar AS "familyAr", p.family_name_lat AS "familyLat",
           (SELECT array_agg(f.slug ORDER BY f.slug) FROM tree.family_person x JOIN tree.family f ON f.id = x.family_id WHERE x.person_id = p.id) AS trees
      FROM tree.person p WHERE p.id = ANY($1::int[])`, [others])).rows.map(x => [x.id, x]) : []);
  const all = (await pool.query(`SELECT id, slug, name_ar, name_lat FROM tree.family ORDER BY name_lat NULLS LAST, slug`)).rows;
  const hints = await attachHints(rows);
  const persons = rows.map(r => {
    const mine = rel.filter(x => x.id === r.id);
    const parent = kind => { const x = mine.find(l => l.kind === kind); return x ? info.get(x.other) || null : null; };
    const links = mine.filter(x => x.kind !== "pfather" && x.kind !== "pmother").map(x => ({ kind: x.kind, ...info.get(x.other) })).filter(x => x.id);
    const fam = familyOfName(all, r.familyAr, r.familyLat);
    const why = r.created?.spouseOf ? "spouse" : r.created?.parentOf ? (r.created.role === "father" ? "father" : "mother") : r.importId ? "import" : null;
    return { ...r, created: undefined, why, links: links.slice(0, 6), father: parent("pfather"), mother: parent("pmother"), hints: hints.get(r.id) || null,
      match: fam ? { slug: fam.slug, nameAr: fam.name_ar, nameLat: fam.name_lat } : null };
  });
  res.json({ persons, families: all.map(f => ({ slug: f.slug, nameAr: f.name_ar, nameLat: f.name_lat })), imports: await listPersonImports() });
});

// V0.8.46 — possible attachments of the persons of no tree, from the persons of the trees with the same family name:
//   « same »: same first name and same father's first name (the same person entered twice?)
//   « father »: first name = the father's first name of the person (her father, to link?)
// Names compared without accents, Arabic letters unified (searchKey); the father's first name is the linked father's,
// else the first word of the typed filiation (« Mohamed ben Ali » → Mohamed).
async function attachHints(rows) {
  const keyOf = (ar, lat) => [searchKey(lat), searchKey(ar)].filter(Boolean);
  const famKeys = r => [famKey(r.familyLat), famKeyAr(r.familyAr)].filter(Boolean);
  // a person of a tree often carries no family name of her own: the name of her tree(s) stands for it
  const candKeys = c => [...famKeys(c), ...(c.treeLat || []).map(famKey), ...(c.treeAr || []).map(famKeyAr)].filter(Boolean);
  const wanted = new Set(rows.flatMap(famKeys));
  if (!wanted.size) return new Map();
  const cands = (await pool.query(`
    SELECT p.id, p.first_name_ar AS "nameAr", p.first_name_lat AS "nameLat", p.family_name_ar AS "familyAr", p.family_name_lat AS "familyLat",
           p.birth_year AS "birthYear", f.first_name_ar AS "fatherAr", f.first_name_lat AS "fatherLat",
           (SELECT array_agg(fa.slug ORDER BY fa.slug) FROM tree.family_person x JOIN tree.family fa ON fa.id = x.family_id WHERE x.person_id = p.id) AS trees,
           (SELECT array_agg(fa.name_lat) FROM tree.family_person x JOIN tree.family fa ON fa.id = x.family_id WHERE x.person_id = p.id) AS "treeLat",
           (SELECT array_agg(fa.name_ar) FROM tree.family_person x JOIN tree.family fa ON fa.id = x.family_id WHERE x.person_id = p.id) AS "treeAr"
      FROM tree.person p LEFT JOIN tree.person f ON f.id = p.father_id
     WHERE EXISTS (SELECT 1 FROM tree.family_person x WHERE x.person_id = p.id)`)).rows.filter(c => candKeys(c).some(k => wanted.has(k)));
  const byFam = new Map();
  for (const c of cands) for (const k of new Set(candKeys(c))) (byFam.get(k) || byFam.set(k, []).get(k)).push(c);
  const fathers = new Map((await pool.query(`SELECT id, first_name_ar AS ar, first_name_lat AS lat FROM tree.person WHERE id = ANY($1::int[])`,
    [rows.map(r => r.fatherId).filter(Boolean)])).rows.map(f => [f.id, f]));
  const firstWord = s => String(s || "").trim().split(/\s+/)[0] || "";
  const out = new Map();
  for (const r of rows) {
    const pool_ = [...new Set(famKeys(r).flatMap(k => byFam.get(k) || []))];
    if (!pool_.length) continue;
    const f = fathers.get(r.fatherId);
    const fk = new Set(f ? keyOf(f.ar, f.lat) : keyOf(firstWord(r.fatherNameAr), firstWord(r.fatherNameLat)));
    const nk = new Set(keyOf(r.nameAr, r.nameLat));
    const hit = (a, set) => a.some(k => set.has(k));
    const brief = c => ({ id: c.id, nameAr: c.nameAr, nameLat: c.nameLat, familyAr: c.familyAr, familyLat: c.familyLat, fatherAr: c.fatherAr, fatherLat: c.fatherLat,
      birthYear: c.birthYear, trees: c.trees || [] });
    const same = fk.size ? pool_.filter(c => hit(keyOf(c.nameAr, c.nameLat), nk) && hit(keyOf(c.fatherAr, c.fatherLat), fk)).slice(0, 3).map(brief) : [];
    const father = fk.size && !r.fatherId ? pool_.filter(c => hit(keyOf(c.nameAr, c.nameLat), fk) && !same.some(s => s.id === c.id)).slice(0, 3).map(brief) : [];
    if (same.length || father.length) out.set(r.id, { same, father });
  }
  return out;
}

// V0.8.40 imports of lists of persons: the list, and undo (persons still outside any tree and linked to nobody)
treeAdmin.get("/admin/tree/persons-imports", async (_req, res) => res.json({ imports: await listPersonImports() }));
treeAdmin.delete("/admin/tree/persons-imports/:id", async (req, res) => {
  const r = await undoPersonImport(Number(req.params.id) || 0, req.user.email);
  if (!r) return res.status(404).json({ error: "Import introuvable" });
  res.json(r);
});

// join: { ids, slug } → into that tree; { ids } alone → each into the tree of his / her family name (created if needed)
treeAdmin.post("/admin/tree/outside/join", async (req, res) => {
  const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(Number).filter(n => n > 0))].slice(0, 500);
  if (!ids.length) return res.status(400).json({ error: "Aucune personne choisie" });
  const slug = req.body?.slug ? String(req.body.slug) : null;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const fam = slug ? (await client.query(`SELECT id, slug, name_ar, name_lat FROM tree.family WHERE slug = $1`, [slug])).rows[0] : null;
    if (slug && !fam) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Arbre introuvable" }); }
    const out = [];
    for (const id of ids) {
      const r = fam ? await addToFamily(client, id, fam, req.user.email) : await joinFamilyTree(client, id, req.user.email);
      out.push({ id, ...(r || { error: "Nom de famille manquant" }) });
    }
    await client.query("COMMIT");
    res.json({ results: out, done: out.filter(r => r.added).length, created: [...new Set(out.filter(r => r.created).map(r => r.slug))] });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
});

// the family name of a tree (Arabic and Latin): used to match the persons of that name.
// V0.8.39 and its town or village and its tribe (Library entries; null clears them). Another tree with the same name,
// place and tribe is reported (409) unless force: two trees of the same family are usually one tree to merge.
treeAdmin.patch("/admin/tree/families/:slug", async (req, res) => {
  const b = req.body || {};
  const nameAr = b.nameAr !== undefined ? cleanArabic(String(b.nameAr || "")) || null : undefined;
  const nameLat = b.nameLat !== undefined ? String(b.nameLat || "").trim().slice(0, 120) || null : undefined;
  if (nameAr === null && nameLat === null) return res.status(400).json({ error: "Donnez un nom de famille (arabe ou latin)" });
  const idOrNull = v => (v === null || v === "" ? null : Number(v));
  const placeId = b.placeId !== undefined ? idOrNull(b.placeId) : undefined;
  const tribeId = b.tribeId !== undefined ? idOrNull(b.tribeId) : undefined;
  for (const [v, table, msg] of [[placeId, "place", "Lieu introuvable dans la Bibliothèque"], [tribeId, "tribe", "Tribu introuvable dans la Bibliothèque"]]) {
    if (v === undefined || v === null) continue;
    if (!Number.isInteger(v) || v < 1 || !(await pool.query(`SELECT 1 FROM lib.${table} WHERE id = $1`, [v])).rowCount) return res.status(400).json({ error: msg });
  }
  const old = (await pool.query(`SELECT id, name_ar, name_lat, place_id, tribe_id FROM tree.family WHERE slug = $1`, [req.params.slug])).rows[0];
  if (!old) return res.status(404).json({ error: "Arbre introuvable" });
  const next = { name_ar: nameAr !== undefined ? nameAr : old.name_ar, name_lat: nameLat !== undefined ? nameLat : old.name_lat,
    place_id: placeId !== undefined ? placeId : old.place_id, tribe_id: tribeId !== undefined ? tribeId : old.tribe_id };
  if (!next.name_ar && !next.name_lat) return res.status(400).json({ error: "Donnez un nom de famille (arabe ou latin)" });
  if (!b.force) {
    const names = [next.name_ar, next.name_lat].filter(Boolean).map(searchKey);
    const same = (await pool.query(`SELECT slug, name_ar, name_lat FROM tree.family WHERE id <> $1 AND place_id IS NOT DISTINCT FROM $2 AND tribe_id IS NOT DISTINCT FROM $3`,
      [old.id, next.place_id, next.tribe_id])).rows.find(x => [x.name_ar, x.name_lat].some(n => n && names.includes(searchKey(n))));
    if (same) return res.status(409).json({ error: "Un autre arbre porte déjà ce nom, dans le même lieu et la même tribu", duplicate: same.slug });
  }
  const r = await pool.query(`UPDATE tree.family SET name_ar = $2, name_lat = $3, place_id = $4, tribe_id = $5 WHERE id = $1 RETURNING slug, name_ar AS "nameAr", name_lat AS "nameLat"`,
                             [old.id, next.name_ar, next.name_lat, next.place_id, next.tribe_id]);
  res.json({ family: r.rows[0] });
});

// ---------------------------------------------------------------------------------------------------------------
// V0.8.30 — rename a tree (its identifier: the ?f= of the address), delete a tree without deleting its persons,
// move persons from a tree to another.
// ---------------------------------------------------------------------------------------------------------------
/** What depends on a tree: shown before it is deleted (persons stay; the rest goes with the tree) */
async function treeUses(client, fam) {
  const n = async (sql, args) => (await client.query(sql, args)).rows[0].n;
  return {
    persons: await n(`SELECT count(*)::int AS n FROM tree.family_person WHERE family_id = $1`, [fam.id]),
    only: await n(`SELECT count(*)::int AS n FROM tree.family_person fp WHERE fp.family_id = $1
                     AND NOT EXISTS (SELECT 1 FROM tree.family_person o WHERE o.person_id = fp.person_id AND o.family_id <> $1)`, [fam.id]),
    members: await n(`SELECT count(*)::int AS n FROM tree.member_access WHERE family_id = $1`, [fam.id]),
    views: await n(`SELECT count(*)::int AS n FROM app_view WHERE kind = 'tree' AND target = $1`, [fam.slug]),
    shares: await n(`SELECT count(*)::int AS n FROM app_share WHERE kind = 'tree' AND target = $1`, [fam.slug]),
    proposals: await n(`SELECT count(*)::int AS n FROM tree.proposal WHERE family_id = $1`, [fam.id]),
    stories: await n(`SELECT count(*)::int AS n FROM lib.story_link WHERE kind = 'family' AND ref = $1`, [fam.slug]),
    signups: await n(`SELECT count(*)::int AS n FROM signup_request WHERE family_slug = $1`, [fam.slug]),
  };
}
const famBySlug = async (client, slug) => (await client.query(`SELECT id, slug, name_ar, name_lat FROM tree.family WHERE slug = $1`, [slug])).rows[0] || null;
async function inTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
class Refused extends Error { constructor(status, message) { super(message); this.status = status; } }
const send = (res, fn) => fn().catch(e => { if (e instanceof Refused) return res.status(e.status).json({ error: e.message }); throw e; });

// V0.8.67 — an empty tree created by the admin: names checked against the other trees (same or close name)
const slugOf = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 36);
async function newTreeCheck(client, { nameAr, nameLat, slug }) {
  const trees = (await client.query(`SELECT f.slug, f.name_ar AS "nameAr", f.name_lat AS "nameLat", count(fp.person_id)::int AS persons
    FROM tree.family f LEFT JOIN tree.family_person fp ON fp.family_id = f.id GROUP BY f.id`)).rows;
  const lat = nameLat || (nameAr ? (await latinOf(nameAr, "M")) || "" : "");
  let free = slugOf(lat), n = 2;
  const taken = async x => (await famBySlug(client, x)) || (await client.query(`SELECT 1 FROM tree.family_alias WHERE slug = $1`, [x])).rowCount > 0;
  if (free.length >= 2) { const base = free; while (await taken(free)) free = `${base}-${n++}`; } else free = "";
  return { nameLat: lat, slug: free, similar: similarTrees(trees, nameAr, lat), slugTaken: slug ? Boolean(await taken(slug)) : false };
}
treeAdmin.get("/admin/tree/families/new-check", async (req, res) => {
  const q = { nameAr: cleanArabic(String(req.query.nameAr || "")).slice(0, 100), nameLat: String(req.query.nameLat || "").trim().slice(0, 100), slug: String(req.query.slug || "").trim().toLowerCase() };
  res.json(await newTreeCheck(pool, q));
});
treeAdmin.post("/admin/tree/families", (req, res) => send(res, async () => {
  const nameAr = cleanArabic(String(req.body?.nameAr || "")).slice(0, 100) || null, nameLat = String(req.body?.nameLat || "").trim().slice(0, 100) || null;
  const slug = String(req.body?.slug || "").trim().toLowerCase();
  if (!nameAr && !nameLat) throw new Refused(400, "Donnez un nom à l’arbre");
  if (!SLUG.test(slug)) throw new Refused(400, "Identifiant invalide : lettres minuscules sans accents, chiffres et tirets (2 à 41 caractères)");
  const out = await inTransaction(async client => {
    const c = await newTreeCheck(client, { nameAr, nameLat, slug });
    if (c.slugTaken) throw new Refused(409, "Un autre arbre porte déjà cet identifiant");
    if (c.similar.some(x => x.level === "exact")) throw new Refused(409, "Un arbre de ce nom existe déjà : choisissez-le");
    const fam = (await client.query(`INSERT INTO tree.family (slug, name_ar, name_lat) VALUES ($1, $2, $3) RETURNING id, slug`, [slug, nameAr, nameLat])).rows[0];
    await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES (NULL, 'family-create', $1, $2)`, [{ family: slug, from: "admin" }, req.user.email]);
    return fam;
  });
  forgetTrees();
  res.status(201).json({ slug: out.slug });
}));

// rename: the identifier changes everywhere it is written; the former one stays as an alias (old links still work)
treeAdmin.post("/admin/tree/families/:slug/rename", (req, res) => send(res, async () => {
  const to = String(req.body?.slug || "").trim().toLowerCase();
  if (!SLUG.test(to)) throw new Refused(400, "Identifiant invalide : lettres minuscules sans accents, chiffres et tirets (2 à 41 caractères)");
  const out = await inTransaction(async client => {
    const fam = await famBySlug(client, req.params.slug);
    if (!fam) throw new Refused(404, "Arbre introuvable");
    if (to === fam.slug) throw new Refused(400, "C’est déjà l’identifiant de cet arbre");
    if (await famBySlug(client, to)) throw new Refused(409, "Un autre arbre porte déjà cet identifiant");
    const alias = (await client.query(`SELECT family_id FROM tree.family_alias WHERE slug = $1`, [to])).rows[0];
    if (alias && alias.family_id !== fam.id) throw new Refused(409, "Cet identifiant est l’ancien nom d’un autre arbre (ses anciens liens y mènent)");
    const from = fam.slug;
    await client.query(`DELETE FROM tree.family_alias WHERE slug = $1`, [to]);                 // back to a former name
    await client.query(`UPDATE tree.family SET slug = $2 WHERE id = $1`, [fam.id, to]);
    await client.query(`INSERT INTO tree.family_alias (slug, family_id) VALUES ($1, $2) ON CONFLICT (slug) DO UPDATE SET family_id = EXCLUDED.family_id`, [from, fam.id]);
    await client.query(`UPDATE app_view SET target = $2 WHERE kind = 'tree' AND target = $1`, [from, to]);
    await client.query(`UPDATE app_share SET target = $2 WHERE kind = 'tree' AND target = $1`, [from, to]);
    await client.query(`UPDATE lib.story_link SET ref = $2 WHERE kind = 'family' AND ref = $1
                          AND NOT EXISTS (SELECT 1 FROM lib.story_link o WHERE o.story_id = lib.story_link.story_id AND o.kind = 'family' AND o.ref = $2)`, [from, to]);
    await client.query(`UPDATE signup_request SET family_slug = $2 WHERE family_slug = $1`, [from, to]);
    // the journal follows the tree (its filter by tree reads changes.family); the renames themselves keep their history
    await client.query(`UPDATE tree.change_log SET changes = jsonb_set(changes, '{family}', to_jsonb($2::text)) WHERE changes->>'family' = $1 AND action <> 'family-rename'`, [from, to]);
    await client.query(`UPDATE tree.change_log SET changes = jsonb_set(changes, '{moved}', to_jsonb($2::text)) WHERE changes->>'moved' = $1`, [from, to]);
    await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES (NULL, 'family-rename', $1, $2)`,
      [{ family: to, from }, req.user.email]);
    return { from, slug: to };
  });
  res.json(out);
}));

// what a deletion would take away
treeAdmin.get("/admin/tree/families/:slug/impact", async (req, res) => {
  const fam = await famBySlug(pool, req.params.slug);
  if (!fam) return res.status(404).json({ error: "Arbre introuvable" });
  res.json({ slug: fam.slug, nameAr: fam.name_ar, nameLat: fam.name_lat, ...(await treeUses(pool, fam)) });
});

// delete a tree: its persons are kept (those of no other tree are listed in « Personnes hors arbre »); members' access,
// saved views, shared links, proposals and links of stories to that tree go with it. ?confirm=<identifier> required.
treeAdmin.delete("/admin/tree/families/:slug", (req, res) => send(res, async () => {
  if (req.query.confirm !== req.params.slug) throw new Refused(400, "Confirmation manquante : retapez l’identifiant de l’arbre");
  const out = await inTransaction(async client => {
    const fam = await famBySlug(client, req.params.slug);
    if (!fam) throw new Refused(404, "Arbre introuvable");
    const uses = await treeUses(client, fam);
    await client.query(`DELETE FROM app_view WHERE kind = 'tree' AND target = $1`, [fam.slug]);
    await client.query(`DELETE FROM app_share WHERE kind = 'tree' AND target = $1`, [fam.slug]);
    await client.query(`DELETE FROM lib.story_link WHERE kind = 'family' AND ref = $1`, [fam.slug]);
    await client.query(`UPDATE signup_request SET family_slug = NULL WHERE family_slug = $1`, [fam.slug]);
    await client.query(`DELETE FROM tree.family WHERE id = $1`, [fam.id]);   // + persons' membership, access, proposals, aliases
    await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES (NULL, 'family-delete', $1, $2)`,
      [{ family: fam.slug, nameAr: fam.name_ar, nameLat: fam.name_lat, ...uses }, req.user.email]);
    return { slug: fam.slug, ...uses };
  });
  res.json(out);
}));

// move a person (and, if asked, her descendants of that tree with their spouses) to another tree, add her to a tree,
// or take her out of one: { from?, to?, descendants? } — from + to: move; to: add; from: remove.
treeAdmin.post("/admin/tree/persons/:id/trees", (req, res) => send(res, async () => {
  const id = Number(req.params.id);
  const b = req.body || {};
  if (!b.from && !b.to) throw new Refused(400, "Choisissez un arbre");
  if (b.from && b.from === b.to) throw new Refused(400, "Choisissez un autre arbre");
  const out = await inTransaction(async client => {
    if (!(await client.query(`SELECT 1 FROM tree.person WHERE id = $1`, [id])).rowCount) throw new Refused(404, "Personne introuvable");
    const from = b.from ? await famBySlug(client, String(b.from)) : null, to = b.to ? await famBySlug(client, String(b.to)) : null;
    if ((b.from && !from) || (b.to && !to)) throw new Refused(404, "Arbre introuvable");
    if (from && !(await client.query(`SELECT 1 FROM tree.family_person WHERE family_id = $1 AND person_id = $2`, [from.id, id])).rowCount)
      throw new Refused(400, "Cette personne n’est pas dans cet arbre");
    let ids = [id];
    if (b.descendants) {
      // descendants (by father or mother); with a source tree, only those of that tree; then their spouses (same rule)
      const d = (await client.query(`
        WITH RECURSIVE d(id) AS (SELECT $1::int UNION SELECT c.id FROM tree.person c JOIN d ON c.father_id = d.id OR c.mother_id = d.id)
        SELECT id FROM d WHERE $2::int IS NULL OR EXISTS (SELECT 1 FROM tree.family_person x WHERE x.person_id = d.id AND x.family_id = $2)`, [id, from?.id ?? null])).rows.map(r => r.id);
      const sp = (await client.query(`
        SELECT s.id FROM (SELECT wife_id AS id FROM tree.marriage WHERE husband_id = ANY($1::int[]) UNION SELECT husband_id FROM tree.marriage WHERE wife_id = ANY($1::int[])) s
         WHERE $2::int IS NULL OR EXISTS (SELECT 1 FROM tree.family_person x WHERE x.person_id = s.id AND x.family_id = $2)`, [d, from?.id ?? null])).rows.map(r => r.id);
      ids = [...new Set([id, ...d, ...sp])];
    }
    let added = 0, removed = 0;
    for (const pid of ids) {
      if (to && (await client.query(`INSERT INTO tree.family_person (family_id, person_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [to.id, pid])).rowCount) {
        added += 1;
        await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'family-join', $2, $3)`, [pid, { family: to.slug, ...(from ? { moved: from.slug } : {}) }, req.user.email]);
      }
      if (from && (await client.query(`DELETE FROM tree.family_person WHERE family_id = $1 AND person_id = $2`, [from.id, pid])).rowCount) {
        removed += 1;
        await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'family-leave', $2, $3)`, [pid, { family: from.slug, ...(to ? { moved: to.slug } : {}) }, req.user.email]);
      }
    }
    const families = (await client.query(`SELECT array_agg(f.slug ORDER BY f.slug) AS s FROM tree.family_person x JOIN tree.family f ON f.id = x.family_id WHERE x.person_id = $1`, [id])).rows[0].s || [];
    return { persons: ids.length, added, removed, from: from?.slug || null, to: to?.slug || null, families };
  });
  res.json(out);
}));

// V0.8.28: search of persons by chain of names, in one tree (familyId), in a list of trees (familyIds: what a member may
// see) or everywhere (admin). Each result carries its trees (slug and names) so that a click opens the right tree.
// V0.8.46: limit (50 by default; the « Personnes » page takes more and pages them) and outside (persons of no tree)
async function searchPersons(q, { gender = null, familyId = null, familyIds = null, member = false, limit = 50, outside = false } = {}) {
  const tokens = queryTokens(String(q || "").trim().slice(0, 120));
  if (!tokens.length || tokens.join("").length < 2) return [];
  // same unification as searchKey(): Arabic letters and diacritics, Latin accents
  const norm = "translate(regexp_replace(lower(coalesce(%s, '')), '[ً-ٰٟـ]', '', 'g'), 'أإآٱةىéèêëàâäîïôöûüùç', 'ااااهيeeeeaaaiioouuuc')";
  const r = await pool.query(`
    SELECT p.id, p.first_name_ar AS "nameAr", p.first_name_lat AS "nameLat", p.gender, p.living, p.birth_year AS "birthYear",
           f.first_name_ar AS "fatherAr", f.first_name_lat AS "fatherLat", g.first_name_ar AS "grandAr", g.first_name_lat AS "grandLat",
           gg.first_name_ar AS "ggAr", gg.first_name_lat AS "ggLat",
           p.father_name_ar AS "fatherNameAr", p.father_name_lat AS "fatherNameLat", f.father_name_ar AS "fFatherNameAr", f.father_name_lat AS "fFatherNameLat",
           g.father_name_ar AS "gFatherNameAr", g.father_name_lat AS "gFatherNameLat",
           p.family_name_ar AS "familyAr", p.family_name_lat AS "familyLat",
           (SELECT array_agg(fa.slug ORDER BY fa.slug) FROM tree.family_person x JOIN tree.family fa ON fa.id = x.family_id WHERE x.person_id = p.id) AS families
      FROM tree.person p LEFT JOIN tree.person f ON f.id = p.father_id LEFT JOIN tree.person g ON g.id = f.father_id
           LEFT JOIN tree.person gg ON gg.id = g.father_id
     WHERE ($2::char IS NULL OR p.gender = $2)
       AND ($3::int IS NULL OR EXISTS (SELECT 1 FROM tree.family_person y WHERE y.person_id = p.id AND y.family_id = $3))
       AND ($4::int[] IS NULL OR EXISTS (SELECT 1 FROM tree.family_person y WHERE y.person_id = p.id AND y.family_id = ANY($4::int[])))
       AND (NOT $5 OR NOT p.hidden_from_members)
       AND (NOT $6 OR NOT EXISTS (SELECT 1 FROM tree.family_person y WHERE y.person_id = p.id))
       AND (replace(${norm.replace("%s", "p.first_name_ar")}, ' ', '') LIKE '%' || $1 || '%'
            OR replace(replace(replace(${norm.replace("%s", "p.first_name_lat")}, ' ', ''), '-', ''), '''', '') LIKE '%' || $1 || '%')
     LIMIT 5000`, [tokens[0], gender, familyId, familyIds, member, outside]);
  const scored = [];
  for (const x of r.rows) {
    // levels: the person, then the father in the tree or, beyond the known ancestors, the father's name typed by hand
    const levels = [[x.nameAr, x.nameLat]];
    if (x.fatherAr || x.fatherLat) {
      levels.push([x.fatherAr, x.fatherLat]);
      if (x.grandAr || x.grandLat) {
        levels.push([x.grandAr, x.grandLat]);
        if (x.ggAr || x.ggLat) levels.push([x.ggAr, x.ggLat]);
        else if (x.gFatherNameAr || x.gFatherNameLat) levels.push([x.gFatherNameAr, x.gFatherNameLat]);
      } else if (x.fFatherNameAr || x.fFatherNameLat) levels.push([x.fFatherNameAr, x.fFatherNameLat]);
    } else if (x.fatherNameAr || x.fatherNameLat) levels.push([x.fatherNameAr, x.fatherNameLat]);
    const s = matchChain(tokens, levels, [x.familyAr, x.familyLat, ...(x.families || [])]);
    if (s) scored.push([s, x]);
  }
  scored.sort((a, b) => b[0] - a[0] || String(a[1].nameLat || "").localeCompare(String(b[1].nameLat || "")) || a[1].id - b[1].id);
  const top = scored.slice(0, limit).map(([, x]) => x);
  const trees = top.length ? (await pool.query(`
    SELECT x.person_id AS id, f.slug, f.name_ar AS "nameAr", f.name_lat AS "nameLat"
      FROM tree.family_person x JOIN tree.family f ON f.id = x.family_id
     WHERE x.person_id = ANY($1::int[]) AND ($2::int[] IS NULL OR f.id = ANY($2::int[])) ORDER BY f.name_lat NULLS LAST, f.slug`,
    [top.map(x => x.id), familyIds])).rows : [];
  return top.map(x => {
    const { ggAr, ggLat, fFatherNameAr, fFatherNameLat, gFatherNameAr, gFatherNameLat, ...rest } = x;   // eslint-disable-line no-unused-vars
    return { ...rest, trees: trees.filter(t => t.id === x.id).map(({ id, ...t }) => t) };   // eslint-disable-line no-unused-vars
  });
}

treeAdmin.get("/admin/tree/persons-search", async (req, res) => {
  const gender = ["M", "F"].includes(req.query.gender) ? req.query.gender : null;
  // V0.8.28: « Cet arbre » (family=<slug>) or « Tous les arbres » (no family)
  let familyId = null;
  if (req.query.family) {
    familyId = (await pool.query(`SELECT id FROM tree.family WHERE slug = $1`, [String(req.query.family)])).rows[0]?.id ?? -1;
  }
  res.json({ persons: await searchPersons(req.query.q, { gender, familyId }) });
});

treeAdmin.post("/admin/tree/persons/:id/marriages", async (req, res) => {
  const id = Number(req.params.id) || 0;
  const b = req.body || {};
  const me = (await pool.query(`SELECT id, gender, father_id, mother_id FROM tree.person WHERE id = $1`, [id])).rows[0];
  if (!me) return res.status(404).json({ error: "Personne introuvable" });
  if (!["M", "F"].includes(me.gender)) return res.status(400).json({ error: "Indiquez d’abord le genre de cette personne (Modifier)" });
  const year = yearOrNull(b.year);
  if (Number.isNaN(year)) return res.status(400).json({ error: "Année invalide" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    let spouseId, created = false;
    if (b.spouseId != null) {
      spouseId = Number(b.spouseId) || 0;
      const sp = (await client.query(`SELECT id, gender, father_id, mother_id FROM tree.person WHERE id = $1`, [spouseId])).rows[0];
      if (!sp) { await client.query("ROLLBACK"); return res.status(400).json({ error: "Conjoint introuvable" }); }
      if (sp.id === id) { await client.query("ROLLBACK"); return res.status(400).json({ error: "Une personne ne peut pas être son propre conjoint" }); }
      if (sp.gender !== (me.gender === "M" ? "F" : "M")) { await client.query("ROLLBACK"); return res.status(400).json({ error: "Un mariage unit un homme et une femme : vérifiez le genre des deux personnes" }); }
      // brother and sister (same father or same mother, half-siblings included)
      if ((sp.father_id != null && sp.father_id === me.father_id) || (sp.mother_id != null && sp.mother_id === me.mother_id)) { await client.query("ROLLBACK"); return res.status(400).json({ error: "Impossible : frère et sœur" }); }
      if (await isAncestor(id, spouseId, client) || await isAncestor(spouseId, id, client)) { await client.query("ROLLBACK"); return res.status(400).json({ error: "Impossible : l’un est l’ancêtre de l’autre" }); }
    } else {
      // new person created for the marriage (in no family)
      const nb = b.spouse || {};
      if (!cleanArabic(nb.nameAr)) { await client.query("ROLLBACK"); return res.status(400).json({ error: "Le prénom en arabe est obligatoire" }); }
      const { set, error } = readFields({ living: "unknown", ...nb, gender: me.gender === "M" ? "F" : "M", nameLat: nb.nameLat ?? "" });
      if (error) { await client.query("ROLLBACK"); return res.status(400).json({ error }); }
      set.living_source = "admin";
      const cols = Object.keys(set);
      spouseId = (await client.query(
        `INSERT INTO tree.person (${cols.join(", ")}, manual_edit, updated_by) VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")}, true, $${cols.length + 1}) RETURNING id`,
        [...cols.map(c => set[c]), req.user.email])).rows[0].id;
      await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'create', $2, $3)`,
                         [spouseId, { spouseOf: id, ...set }, req.user.email]);
      created = true;
    }
    // V0.8.28: the new spouse joins the tree of his / her family name (checkbox, checked by default)
    const joined = created && b.joinFamily ? await joinFamilyTree(client, spouseId, req.user.email) : null;
    const [husband, wife] = me.gender === "M" ? [id, spouseId] : [spouseId, id];
    if ((await client.query(`SELECT 1 FROM tree.marriage WHERE husband_id = $1 AND wife_id = $2`, [husband, wife])).rowCount) {
      await client.query("ROLLBACK"); return res.status(409).json({ error: "Ce mariage existe déjà" });
    }
    const m = (await client.query(`
      INSERT INTO tree.marriage (husband_id, wife_id, sort_order, marriage_year, notes, created_by)
      VALUES ($1, $2, (SELECT count(*) + 1 FROM tree.marriage WHERE husband_id = $1), $3, $4, $5) RETURNING *`,
      [husband, wife, year, String(b.notes || "").trim().slice(0, 1000) || null, req.user.email])).rows[0];
    for (const pid of [husband, wife]) {
      await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'marriage-add', $2, $3)`,
                         [pid, { marriage: m.id, husband, wife, created }, req.user.email]);
    }
    await client.query("COMMIT");
    res.status(201).json({ marriage: marriageOut(m), spouse: personOut(await loadPerson(spouseId), true), created, joined });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
});

// ---------------------------------------------------------------------------------------------------------------
// V0.6.5 — father / mother of a person who has none (typically a spouse from outside the trees, then her parents…):
// an existing person (any tree) or a new person in no tree. When both parents are known they are married (created
// if needed). A father who belongs to trees brings his child into these trees.
// ---------------------------------------------------------------------------------------------------------------
async function ensureMarriage(client, husband, wife, email) {
  if ((await client.query(`SELECT 1 FROM tree.marriage WHERE husband_id = $1 AND wife_id = $2`, [husband, wife])).rowCount) return null;
  const m = (await client.query(`
    INSERT INTO tree.marriage (husband_id, wife_id, sort_order, created_by)
    VALUES ($1, $2, (SELECT count(*) + 1 FROM tree.marriage WHERE husband_id = $1), $3) RETURNING *`, [husband, wife, email])).rows[0];
  for (const pid of [husband, wife]) await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'marriage-add', $2, $3)`,
    [pid, { marriage: m.id, husband, wife, created: false, withParent: true }, email]);
  return m;
}

treeAdmin.post("/admin/tree/persons/:id/parents", async (req, res) => {
  const id = Number(req.params.id) || 0, b = req.body || {};
  const role = b.role === "mother" ? "mother" : b.role === "father" ? "father" : null;
  if (!role) return res.status(400).json({ error: "Parent invalide" });
  const gender = role === "father" ? "M" : "F";
  const client = await pool.connect();
  const fail = async (code, error) => { await client.query("ROLLBACK"); res.status(code).json({ error }); };
  try {
    await client.query("BEGIN");
    const me = (await client.query(`SELECT id, father_id, mother_id FROM tree.person WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!me) return fail(404, "Personne introuvable");
    // V0.8.48: `replace` changes the father or the mother of a person (in a tree or not)
    const replace = b.replace === true, previous = role === "father" ? me.father_id : me.mother_id;
    if (!replace && role === "father" && me.father_id != null) return fail(409, "Cette personne a déjà un père");
    if (!replace && role === "mother" && me.mother_id != null) return fail(409, "Cette personne a déjà une mère");
    let pid, created = false;
    if (b.personId != null) {
      pid = Number(b.personId) || 0;
      if (previous != null && pid === previous) return fail(400, "Rien à modifier");
      const x = (await client.query(`SELECT id, gender FROM tree.person WHERE id = $1`, [pid])).rows[0];
      if (!x) return fail(400, role === "father" ? "Père introuvable" : "Mère introuvable");
      if (pid === id) return fail(400, "Une personne ne peut pas être son propre parent");
      if (x.gender !== gender) return fail(400, role === "father" ? "Le père doit être un homme (arbre patrilinéaire)" : "La mère doit être une femme");
      if (await isAncestor(id, pid, client)) return fail(400, "Impossible : ce parent est un descendant de la personne (boucle dans l’arbre)");
    } else {
      const nb = b.person || {};
      if (!cleanArabic(nb.nameAr)) return fail(400, "Le prénom en arabe est obligatoire");
      const { set, error } = readFields({ living: "unknown", ...nb, gender, nameLat: nb.nameLat ?? "" });
      if (error) return fail(400, error);
      set.living_source = "admin";
      const cols = Object.keys(set);
      pid = (await client.query(
        `INSERT INTO tree.person (${cols.join(", ")}, manual_edit, updated_by) VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")}, true, $${cols.length + 1}) RETURNING id`,
        [...cols.map(c => set[c]), req.user.email])).rows[0].id;
      await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'create', $2, $3)`,
                         [pid, { parentOf: id, role, ...set }, req.user.email]);
      created = true;
    }
    const other = role === "father" ? me.mother_id : me.father_id;
    if (role === "father") {
      const legacy = (await client.query(`SELECT legacy_id FROM tree.person WHERE id = $1`, [pid])).rows[0].legacy_id;
      await client.query(`UPDATE tree.person SET father_id = $1, legacy_father_id = $2, sibling_order = NULL, manual_edit = true, updated_at = now(), updated_by = $3 WHERE id = $4`,
                         [pid, legacy, req.user.email, id]);
    } else {
      await client.query(`UPDATE tree.person SET mother_id = $1, manual_edit = true, updated_at = now(), updated_by = $2 WHERE id = $3`, [pid, req.user.email, id]);
    }
    // the two parents are husband and wife
    const marriage = other != null ? await ensureMarriage(client, role === "father" ? pid : other, role === "father" ? other : pid, req.user.email) : null;
    // V0.8.48: the father joins the trees of his child, where he becomes the root above him (attached to the family name)
    const fatherJoined = [];
    if (role === "father") {
      const fams = (await client.query(`SELECT f.id, f.slug, f.name_ar, f.name_lat FROM tree.family f JOIN tree.family_person x ON x.family_id = f.id
                                         WHERE x.person_id = $1 ORDER BY f.id`, [id])).rows;
      for (const fam of fams) if ((await addToFamily(client, pid, fam, req.user.email)).added) fatherJoined.push(fam.slug);
    }
    // a father who is in trees: his child joins them (shown among his children)
    const joined = role === "father" ? (await client.query(`
      INSERT INTO tree.family_person (family_id, person_id) SELECT x.family_id, $2 FROM tree.family_person x WHERE x.person_id = $1
      ON CONFLICT DO NOTHING RETURNING family_id`, [pid, id])).rows.map(r => r.family_id) : [];
    const action = replace && previous != null ? "parent-change" : "parent-add";
    await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, $2, $3, $4)`,
                       [id, action, { role, parent: pid, previous: action === "parent-change" ? previous : undefined, created,
                                      marriage: marriage?.id ?? null, joinedFamilies: joined, fatherJoined }, req.user.email]);
    await client.query("COMMIT");
    res.status(201).json({ person: personOut(await loadPerson(id), true), parent: personOut(await loadPerson(pid), true), created,
                           marriage: marriage ? marriageOut(marriage) : null, joinedFamilies: joined, fatherJoined, previous: previous ?? null });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
});

// Unlink the father or the mother of a person. A parent created this way (in no tree, no other child, no marriage
// except with the other parent of this person) is removed; everything stays in the change log.
treeAdmin.delete("/admin/tree/persons/:id/parents/:role", async (req, res) => {
  const id = Number(req.params.id) || 0, role = req.params.role;
  if (!["father", "mother"].includes(role)) return res.status(400).json({ error: "Parent invalide" });
  const col = role === "father" ? "father_id" : "mother_id";
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const me = (await client.query(`SELECT id, father_id, mother_id FROM tree.person WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!me) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Personne introuvable" }); }
    const pid = me[col];
    if (pid == null) { await client.query("ROLLBACK"); return res.status(400).json({ error: "Rien à modifier" }); }
    await client.query(`UPDATE tree.person SET ${col} = NULL${role === "father" ? ", legacy_father_id = NULL" : ""}, updated_at = now(), updated_by = $1 WHERE id = $2`, [req.user.email, id]);
    // trees the person joined through this father (logged when he was added) are left with him
    const left = [];
    if (role === "father") {
      const log = (await client.query(`SELECT changes FROM tree.change_log WHERE person_id = $1 AND action IN ('parent-add', 'parent-change')
                                        AND changes->>'role' = 'father' AND (changes->>'parent')::int = $2 ORDER BY at DESC LIMIT 1`, [id, pid])).rows[0];
      const fams = (log?.changes?.joinedFamilies || []).map(Number).filter(Boolean);
      if (fams.length) left.push(...(await client.query(`DELETE FROM tree.family_person WHERE person_id = $1 AND family_id = ANY($2::int[]) RETURNING family_id`, [id, fams])).rows.map(r => r.family_id));
    }
    const removed = [], kept = [];
    const lone = (await client.query(`
      SELECT 1 FROM tree.person p WHERE p.id = $1
         AND NOT EXISTS (SELECT 1 FROM tree.family_person x WHERE x.person_id = p.id)
         AND NOT EXISTS (SELECT 1 FROM tree.person c WHERE c.father_id = p.id OR c.mother_id = p.id)
         AND NOT EXISTS (SELECT 1 FROM tree.marriage m WHERE (m.husband_id = p.id OR m.wife_id = p.id) AND m.husband_id <> coalesce($2, 0) AND m.wife_id <> coalesce($2, 0))`,
      [pid, role === "father" ? me.mother_id : me.father_id])).rowCount;
    if (lone && !deleteConfirmed(req)) kept.push(pid);    // V0.6.8: kept (in no tree) unless the admin typed the sentence
    else if (lone) {
      await client.query(`DELETE FROM tree.marriage WHERE husband_id = $1 OR wife_id = $1`, [pid]);
      const row = (await client.query(`DELETE FROM tree.person WHERE id = $1 RETURNING *`, [pid])).rows[0];
      await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'delete', $2, $3)`, [pid, row, req.user.email]);
      removed.push(pid);
    }
    await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'parent-remove', $2, $3)`,
                       [id, { role, parent: pid, removed, kept, leftFamilies: left }, req.user.email]);
    await client.query("COMMIT");
    res.json({ ok: true, removed, kept, leftFamilies: left });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
});

// V0.6.5: the husband's children whose mother is not given become the children of this couple (explicit admin action)
treeAdmin.post("/admin/tree/marriages/:id/children", async (req, res) => {
  const id = Number(req.params.id) || 0;
  const m = (await pool.query(`SELECT * FROM tree.marriage WHERE id = $1`, [id])).rows[0];
  if (!m) return res.status(404).json({ error: "Mariage introuvable" });
  const only = Array.isArray(req.body?.ids) ? req.body.ids.map(Number).filter(Boolean) : null;
  const r = await pool.query(`
    UPDATE tree.person SET mother_id = $2, manual_edit = true, updated_at = now(), updated_by = $3
     WHERE father_id = $1 AND mother_id IS NULL AND id <> $2 AND ($4::int[] IS NULL OR id = ANY($4::int[])) RETURNING id`,
    [m.husband_id, m.wife_id, req.user.email, only]);
  const ids = r.rows.map(x => x.id);
  for (const cid of ids) await pool.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'update', $2, $3)`,
    [cid, { mother_id: { from: null, to: m.wife_id }, marriage: id }, req.user.email]);
  res.json({ ok: true, ids, motherId: m.wife_id });
});

treeAdmin.patch("/admin/tree/marriages/:id", async (req, res) => {
  const id = Number(req.params.id) || 0, b = req.body || {};
  const cur = (await pool.query(`SELECT * FROM tree.marriage WHERE id = $1`, [id])).rows[0];
  if (!cur) return res.status(404).json({ error: "Mariage introuvable" });
  const set = {};
  if (b.year !== undefined) { const y = yearOrNull(b.year); if (Number.isNaN(y)) return res.status(400).json({ error: "Année invalide" }); set.marriage_year = y; }
  if (b.order !== undefined) { const o = b.order === null || b.order === "" ? null : Number(b.order); if (o !== null && !(Number.isInteger(o) && o > 0 && o < 100)) return res.status(400).json({ error: "Rang invalide" }); set.sort_order = o; }
  if (b.endReason !== undefined) { if (!END.includes(b.endReason || null)) return res.status(400).json({ error: "Fin de mariage invalide" }); set.end_reason = b.endReason || null; }
  if (b.notes !== undefined) set.notes = String(b.notes || "").trim().slice(0, 1000) || null;
  const cols = Object.keys(set);
  if (!cols.length) return res.status(400).json({ error: "Rien à modifier" });
  const m = (await pool.query(`UPDATE tree.marriage SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(", ")}, updated_at = now() WHERE id = $${cols.length + 1} RETURNING *`,
                              [...cols.map(c => set[c]), id])).rows[0];
  await pool.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'marriage-update', $2, $3)`,
                   [cur.husband_id, { marriage: id, ...set }, req.user.email]);
  res.json({ marriage: marriageOut(m) });
});

// Removing a marriage clears the "mother" link of the couple's children. A spouse created for this marriage
// (in no family, no other marriage, no children) is removed with it; the change log keeps both.
treeAdmin.delete("/admin/tree/marriages/:id", async (req, res) => {
  const id = Number(req.params.id) || 0;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const m = (await client.query(`SELECT * FROM tree.marriage WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!m) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Mariage introuvable" }); }
    const kids = (await client.query(`UPDATE tree.person SET mother_id = NULL, updated_at = now(), updated_by = $3 WHERE father_id = $1 AND mother_id = $2 RETURNING id`,
                                     [m.husband_id, m.wife_id, req.user.email])).rows.map(x => x.id);
    await client.query(`DELETE FROM tree.marriage WHERE id = $1`, [id]);
    const removed = [], kept = [], confirmed = deleteConfirmed(req);
    for (const pid of [m.husband_id, m.wife_id]) {
      const lone = (await client.query(`
        SELECT 1 FROM tree.person p WHERE p.id = $1
           AND NOT EXISTS (SELECT 1 FROM tree.family_person x WHERE x.person_id = p.id)
           AND NOT EXISTS (SELECT 1 FROM tree.marriage x WHERE x.husband_id = p.id OR x.wife_id = p.id)
           AND NOT EXISTS (SELECT 1 FROM tree.person c WHERE c.father_id = p.id OR c.mother_id = p.id)`, [pid])).rowCount;
      if (lone && !confirmed) kept.push(pid);     // V0.6.8: kept (in no tree) unless the admin typed the sentence
      else if (lone) {
        const row = (await client.query(`DELETE FROM tree.person WHERE id = $1 RETURNING *`, [pid])).rows[0];
        await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'delete', $2, $3)`, [pid, row, req.user.email]);
        removed.push(pid);
      }
    }
    for (const pid of [m.husband_id, m.wife_id]) {
      await client.query(`INSERT INTO tree.change_log (person_id, action, changes, user_email) VALUES ($1, 'marriage-remove', $2, $3)`,
                         [pid, { marriage: m, childrenUnlinked: kids, removed, kept }, req.user.email]);
    }
    await client.query("COMMIT");
    res.json({ ok: true, childrenUnlinked: kids, removed, kept });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
});
