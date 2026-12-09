import { Router } from "express";
import { pool } from "../db.js";
import { requireUser } from "../roles.js";
import { Bad, log, tx, getNode, mayEdit, isAdmin } from "./common.js";

// V0.8.6 — members attached to a branch of a Y-SNP tree (table phylo.sample, kept from V0.6.9 and completed here).
// GENETIC DATA (GDPR art. 9): a new member is « private » (the admin and the contributors of the tree); « members »
// shows him to every reader of the tree and « public » may later be shown aggregated (counts, city) on the public
// side; both need a dated consent. The exact point is for the admin only (others get the city of the place).
// The change log keeps only the member id, never his data. No lock: the admin decided to use it in production.
export async function migrateMembers() {
  await pool.query(`
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS kit        TEXT;
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS name_ar    TEXT;
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS place_id   INT REFERENCES lib.place(id) ON DELETE SET NULL;
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS tribe_id   INT REFERENCES lib.tribe(id) ON DELETE SET NULL;
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS lat        DOUBLE PRECISION CHECK (lat BETWEEN -90 AND 90);
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS lng        DOUBLE PRECISION CHECK (lng BETWEEN -180 AND 180);
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS evidence   TEXT NOT NULL DEFAULT 'declared';
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS lab        TEXT;
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS test       TEXT;
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'private';
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS consent_at DATE;
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS consent_note TEXT;
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS story_id   INT REFERENCES lib.story(id) ON DELETE SET NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS phylo_sample_kit ON phylo.sample (tree_id, lower(kit)) WHERE kit IS NOT NULL;
    -- V0.8.10 bulk import: a member may wait « à classer » (no branch yet); names in parts; the haplogroup as written
    -- in the file, where the branch comes from (file | alias | manual | predicted, with a score) and the import batch
    CREATE TABLE IF NOT EXISTS phylo.str_batch (
      id         SERIAL PRIMARY KEY,
      tree_id    INT NOT NULL REFERENCES phylo.tree(id) ON DELETE CASCADE,
      file_name  TEXT,
      rows       INT NOT NULL DEFAULT 0,
      created    INT NOT NULL DEFAULT 0,
      updated    INT NOT NULL DEFAULT 0,
      unassigned INT NOT NULL DEFAULT 0,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    ALTER TABLE phylo.sample ALTER COLUMN node_id DROP NOT NULL;
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS first_name     TEXT;
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS family_name    TEXT;
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS haplo_declared TEXT;
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS assign_source  TEXT;
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS assign_score   REAL;
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS assigned_at    TIMESTAMPTZ;
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS assigned_by    TEXT;
    ALTER TABLE phylo.sample ADD COLUMN IF NOT EXISTS batch_id       INT REFERENCES phylo.str_batch(id) ON DELETE SET NULL;
    CREATE INDEX IF NOT EXISTS phylo_sample_unassigned ON phylo.sample (tree_id) WHERE node_id IS NULL;
    -- a haplogroup name written in files → the branch of the tree it means (remembered for the next imports)
    CREATE TABLE IF NOT EXISTS phylo.haplo_alias (
      tree_id    INT NOT NULL REFERENCES phylo.tree(id) ON DELETE CASCADE,
      alias      TEXT NOT NULL,
      node_id    INT NOT NULL REFERENCES phylo.node(id) ON DELETE CASCADE,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (tree_id, alias));
  `);
}

export const EVIDENCE = ["declared", "snp", "str"];
export const VISIBILITY = ["private", "members", "public"];
export const LABS = ["FTDNA", "YSEQ", "YFull", "Nebula", "FGC", "23andMe", "Autre"];

const SELECT = `
  SELECT s.id, s.tree_id AS "treeId", s.node_id AS "nodeId", s.person_id AS "personId", s.kit, s.label AS "nameLat", s.name_ar AS "nameAr",
         s.country, s.region, s.place, s.tribe, s.source, s.notes, s.place_id AS "placeId", s.tribe_id AS "tribeId", s.lat, s.lng,
         s.evidence, s.lab, s.test, s.visibility, to_char(s.consent_at, 'YYYY-MM-DD') AS "consentAt", s.consent_note AS "consentNote", s.story_id AS "storyId",
         s.created_at AS "createdAt", s.updated_at AS "updatedAt", s.first_name AS "firstName", s.family_name AS "familyName",
         s.haplo_declared AS "haploDeclared", s.assign_source AS "assignSource", s.batch_id AS "batchId",
         (SELECT count(*)::int FROM phylo.str_value v WHERE v.sample_id = s.id) AS "strCount",
         p.first_name_ar AS "personAr", p.first_name_lat AS "personLat", f.first_name_ar AS "fatherAr", f.first_name_lat AS "fatherLat",
         p.family_name_ar AS "familyAr", p.family_name_lat AS "familyLat",
         lp.name_lat AS "placeName", lp.name_ar AS "placeNameAr", lp.lat AS "cityLat", lp.lng AS "cityLng",
         lt.name_lat AS "tribeLat", lt.name_ar AS "tribeAr", st.title AS "storyTitle", st.status AS "storyStatus"
    FROM phylo.sample s
    LEFT JOIN tree.person p ON p.id = s.person_id LEFT JOIN tree.person f ON f.id = p.father_id
    LEFT JOIN lib.place lp ON lp.id = s.place_id LEFT JOIN lib.tribe lt ON lt.id = s.tribe_id
    LEFT JOIN lib.story st ON st.id = s.story_id`;

/** What a user may see of a member: editors (admin, contributors of the tree) everything but the exact point
 *  (admin only); readers the « members » and « public » ones, without kit, notes, consent or source. */
function shape(m, user, editor) {
  const out = { ...m, lat: null, lng: null };
  if (isAdmin(user)) { out.lat = m.lat; out.lng = m.lng; }
  if (m.storyStatus !== "published" && !editor) { out.storyId = null; out.storyTitle = null; }
  delete out.storyStatus;
  if (!editor) for (const k of ["kit", "notes", "source", "consentAt", "consentNote", "personId", "treeId", "haploDeclared", "assignSource", "batchId"]) delete out[k];
  return out;
}

/** The members of a tree this user may see, by branch id (user null: a public shared link → none) */
export async function membersOf(treeId, user, role) {
  if (!user) return new Map();
  const editor = isAdmin(user) || role === "contributor";
  const r = await pool.query(`${SELECT} WHERE s.tree_id = $1 ${editor ? "" : "AND s.visibility IN ('members', 'public')"} ORDER BY s.id`, [treeId]);
  const by = new Map();
  for (const m of r.rows) {
    if (!by.has(m.nodeId)) by.set(m.nodeId, []);
    by.get(m.nodeId).push(shape(m, user, editor));
  }
  return by;
}

const text = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max) || null;
async function memberInput(db, b, old, user, treeId) {
  const pick = (k, f, oldKey = k) => (b[k] !== undefined ? f(b[k]) : old?.[oldKey] ?? null);
  const v = {
    kit: pick("kit", x => text(x, 40)),
    label: pick("nameLat", x => text(x, 120), "label"),
    first_name: pick("firstName", x => text(x, 80), "first_name"),
    family_name: pick("familyName", x => text(x, 80), "family_name"),
    haplo_declared: pick("haploDeclared", x => text(x, 80), "haplo_declared"),
    name_ar: pick("nameAr", x => text(x, 120), "name_ar"),
    country: pick("country", x => (x ? String(x).trim().toUpperCase().slice(0, 2) : null)),
    region: pick("region", x => text(x, 120)),
    place: pick("place", x => text(x, 120)),
    tribe: pick("tribe", x => text(x, 120)),
    source: pick("source", x => text(x, 300)),
    notes: pick("notes", x => String(x ?? "").trim().slice(0, 2000) || null),
    place_id: pick("placeId", x => (x ? Number(x) || 0 : null), "place_id"),
    tribe_id: pick("tribeId", x => (x ? Number(x) || 0 : null), "tribe_id"),
    lat: pick("lat", x => (x === "" || x == null ? null : Number(x))),
    lng: pick("lng", x => (x === "" || x == null ? null : Number(x))),
    evidence: pick("evidence", x => String(x || "declared")) || "declared",
    lab: pick("lab", x => text(x, 40)),
    test: pick("test", x => text(x, 80)),
    visibility: pick("visibility", x => String(x || "private")) || "private",
    consent_at: pick("consentAt", x => (x ? String(x).slice(0, 10) : null), "consent_at"),
    consent_note: pick("consentNote", x => text(x, 300), "consent_note"),
    story_id: pick("storyId", x => (x ? Number(x) || 0 : null), "story_id"),
    person_id: old?.person_id ?? null,
  };
  if (old?.consent_at instanceof Date && b.consentAt === undefined) {               // a DATE read by pg: local midnight
    const d = old.consent_at; v.consent_at = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  // only the admin links a person of the family tree
  if (b.personId !== undefined) {
    if (!isAdmin(user)) { if ((Number(b.personId) || null) !== (old?.person_id ?? null)) throw new Bad(403, "Seul l’administrateur relie une personne de l’arbre généalogique"); }
    else v.person_id = b.personId ? Number(b.personId) || 0 : null;
  }
  if (v.person_id && !(await db.query(`SELECT 1 FROM tree.person WHERE id = $1`, [v.person_id])).rowCount) throw new Bad(400, "Personne introuvable");
  if (!v.label && (v.first_name || v.family_name)) v.label = [v.first_name, v.family_name].filter(Boolean).join(" ");
  if (!v.person_id && !v.label && !v.name_ar && !v.kit) throw new Bad(400, "Donnez un nom (arabe ou latin), un code de kit, ou choisissez une personne de l’arbre");
  if (!EVIDENCE.includes(v.evidence)) throw new Bad(400, "Niveau de preuve invalide");
  if (!VISIBILITY.includes(v.visibility)) throw new Bad(400, "Visibilité invalide");
  if (v.visibility !== "private" && !v.consent_at) throw new Bad(400, "Visible par d’autres que l’administrateur et les contributeurs : la date du consentement est obligatoire");
  if (v.consent_at && !/^\d{4}-\d{2}-\d{2}$/.test(v.consent_at)) throw new Bad(400, "Date du consentement invalide");
  if (v.country && !/^[A-Z]{2}$/.test(v.country)) throw new Bad(400, "Pays invalide (code à 2 lettres)");
  if ((v.lat == null) !== (v.lng == null) || (v.lat != null && !(Math.abs(v.lat) <= 90 && Math.abs(v.lng) <= 180))) throw new Bad(400, "Coordonnées invalides");
  if (!isAdmin(user) && (b.lat !== undefined || b.lng !== undefined)) { v.lat = old?.lat ?? null; v.lng = old?.lng ?? null; }   // the exact point: admin only
  if (v.place_id) {
    const pl = (await db.query(`SELECT name_lat, name_ar, country FROM lib.place WHERE id = $1`, [v.place_id])).rows[0];
    if (!pl) throw new Bad(400, "Lieu introuvable dans la Bibliothèque");
    if (!v.country) v.country = pl.country;
  }
  if (v.tribe_id && !(await db.query(`SELECT 1 FROM lib.tribe WHERE id = $1`, [v.tribe_id])).rowCount) throw new Bad(400, "Tribu introuvable dans la Bibliothèque");
  if (v.story_id && !(await db.query(`SELECT 1 FROM lib.story WHERE id = $1`, [v.story_id])).rowCount) throw new Bad(400, "Récit introuvable");
  if (v.kit) {
    const dup = (await db.query(`SELECT id, node_id FROM phylo.sample WHERE tree_id = $1 AND lower(kit) = lower($2) AND id <> $3`, [treeId, v.kit, old?.id || 0])).rows[0];
    if (dup) throw new Bad(409, "Ce code de kit est déjà rattaché dans cet arbre", { existing: dup.id, nodeId: dup.node_id });
  }
  return v;
}
const COLS = ["kit", "label", "first_name", "family_name", "haplo_declared", "name_ar", "country", "region", "place", "tribe", "source", "notes", "place_id", "tribe_id", "lat", "lng", "evidence", "lab", "test",
  "visibility", "consent_at", "consent_note", "story_id", "person_id"];

/** node: a branch row, or { tree_id, id: null } for a member « à classer » (V0.8.10); extra: assign_source, batch_id… */
export async function insertMember(db, node, body, user, extra = {}) {
  const v = await memberInput(db, body, null, user, node.tree_id);
  const more = Object.keys(extra);
  const s = (await db.query(`INSERT INTO phylo.sample (tree_id, node_id, ${[...COLS, ...more].join(", ")}, created_by, updated_by${node.id ? ", assigned_at, assigned_by" : ""})
                             VALUES ($1, $2, ${[...COLS, ...more].map((_, i) => `$${i + 3}`).join(", ")}, $${COLS.length + more.length + 3}, $${COLS.length + more.length + 3}${node.id ? `, now(), $${COLS.length + more.length + 3}` : ""}) RETURNING id`,
                            [node.tree_id, node.id, ...COLS.map(c => v[c]), ...more.map(k => extra[k]), user.email])).rows[0];
  await log(db, node.tree_id, node.id, "sample-add", { sampleId: s.id }, user.email);
  return s.id;
}
export async function updateMember(db, old, body, user, nodeId = old.node_id, source = "manual") {
  const v = await memberInput(db, body, old, user, old.tree_id);
  const moved = nodeId !== old.node_id;
  await db.query(`UPDATE phylo.sample SET ${COLS.map((c, i) => `${c} = $${i + 2}`).join(", ")}, node_id = $${COLS.length + 2},
                         updated_at = now(), updated_by = $${COLS.length + 3}
                         ${moved ? `, assign_source = $${COLS.length + 4}, assign_score = NULL, assigned_at = now(), assigned_by = $${COLS.length + 3}` : ""}
                   WHERE id = $1`, [old.id, ...COLS.map(c => v[c]), nodeId, user.email, ...(moved ? [nodeId ? source : null] : [])]);
  await log(db, old.tree_id, nodeId, "sample-edit", { sampleId: old.id, ...(moved ? { fromNode: old.node_id } : {}) }, user.email);
}

// ---------------------------------------------------------------------------------------------------------------
export const members = Router();
members.use("/phylo", requireUser);

members.post("/phylo/nodes/:id/members", tx(async (db, req, res) => {
  const n = await getNode(db, req.params.id);
  await mayEdit(db, req.user, n.tree_id);
  const id = await insertMember(db, n, req.body || {}, req.user);
  res.status(201);
  return { ok: true, id };
}));

/** V0.8.12 POST /api/phylo/trees/:slug/members { nodeId?, … } — a member added from the map: on a branch, or « à classer » */
members.post("/phylo/trees/:slug/members", tx(async (db, req, res) => {
  const t = (await db.query(`SELECT id FROM phylo.tree WHERE slug = $1`, [String(req.params.slug)])).rows[0];
  if (!t) throw new Bad(404, "Arbre introuvable");
  await mayEdit(db, req.user, t.id);
  let node = { tree_id: t.id, id: null };
  if (req.body?.nodeId) {
    const n = await getNode(db, req.body.nodeId);
    if (n.tree_id !== t.id) throw new Bad(400, "Branche introuvable dans cet arbre");
    node = n;
  }
  const id = await insertMember(db, node, req.body || {}, req.user, node.id ? { assign_source: "manual" } : {});
  res.status(201);
  return { ok: true, id };
}));

async function loadMember(db, id, user) {
  const old = (await db.query(`SELECT * FROM phylo.sample WHERE id = $1 FOR UPDATE`, [Number(id) || 0])).rows[0];
  if (!old) throw new Bad(404, "Membre introuvable");
  await mayEdit(db, user, old.tree_id);
  return old;
}

members.patch("/phylo/members/:id", tx(async (db, req) => {
  const old = await loadMember(db, req.params.id, req.user);
  let nodeId = old.node_id;
  if (req.body?.nodeId && Number(req.body.nodeId) !== old.node_id) {
    const n = await getNode(db, req.body.nodeId);
    if (n.tree_id !== old.tree_id) throw new Bad(400, "Branche introuvable dans cet arbre");
    nodeId = n.id;
  }
  await updateMember(db, old, req.body || {}, req.user, nodeId);
  return { ok: true };
}));

members.delete("/phylo/members/:id", tx(async (db, req) => {
  const old = await loadMember(db, req.params.id, req.user);
  await db.query(`DELETE FROM phylo.sample WHERE id = $1`, [old.id]);
  await log(db, old.tree_id, old.node_id, "sample-remove", { sampleId: old.id }, req.user.email);
  return { ok: true };
}));

/** GET /api/phylo/members/:id/history — who changed this member, when (editors) */
members.get("/phylo/members/:id/history", tx(async (db, req) => {
  const old = await loadMember(db, req.params.id, req.user);
  const r = await db.query(`SELECT action, user_email AS "by", at, node_id AS "nodeId", (SELECT name FROM phylo.node n WHERE n.id = l.node_id) AS node
                              FROM phylo.change_log l WHERE tree_id = $1 AND changes->>'sampleId' = $2 ORDER BY id DESC LIMIT 50`, [old.tree_id, String(old.id)]);
  return { history: r.rows };
}));
