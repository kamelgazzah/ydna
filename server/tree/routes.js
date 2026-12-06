import { Router } from "express";
import { pool } from "../db.js";
import { requireUser, requireAdmin } from "../roles.js";
import { cleanArabic, transliterate } from "./translit.js";
import { parseSource, analyse, commitImport } from "./importer.js";

// ---------------------------------------------------------------------------------------------------------------
// Members: read the trees they were given access to (admin: every tree). Living persons are masked server-side
// unless they consented; the browser never receives their names.
// ---------------------------------------------------------------------------------------------------------------
export const tree = Router();
tree.use("/tree", requireUser);

const isAdmin = u => u.role === "admin";

async function familiesFor(user) {
  const r = await pool.query(`
    SELECT f.id, f.slug, f.name_ar AS "nameAr", f.name_lat AS "nameLat",
           (SELECT count(*)::int FROM tree.family_person fp WHERE fp.family_id = f.id) AS persons
      FROM tree.family f
     WHERE $1 OR EXISTS (SELECT 1 FROM tree.member_access m WHERE m.family_id = f.id AND m.user_id = $2)
     ORDER BY f.name_lat NULLS LAST, f.slug`, [isAdmin(user), user.id]);
  return r.rows;
}

tree.get("/tree/families", async (req, res) => res.json({ families: await familiesFor(req.user), admin: isAdmin(req.user) }));

tree.get("/tree/families/:slug", async (req, res) => {
  const fam = (await familiesFor(req.user)).find(f => f.slug === req.params.slug);
  if (!fam) return res.status(403).json({ error: "Accès à cet arbre non accordé" });
  const admin = isAdmin(req.user);
  const r = await pool.query(`
    SELECT p.id, p.father_id, p.first_name_ar, p.first_name_lat, p.name_lat_auto, p.family_name_ar, p.family_name_lat,
           p.gender, p.mother_name_ar, p.mother_name_lat, p.birth_year, p.death_year, p.living, p.living_source,
           p.consent, p.notes, p.legacy_id, p.updated_at, p.updated_by
      FROM tree.person p JOIN tree.family_person fp ON fp.person_id = p.id AND fp.family_id = $1
     ORDER BY p.id`, [fam.id]);
  res.json({ family: fam, admin, persons: r.rows.map(p => personOut(p, admin)) });
});

export function personOut(p, admin) {
  const visible = admin || p.living === "deceased" || p.consent;
  const base = { id: p.id, fatherId: p.father_id, gender: p.gender, masked: !visible };
  if (!visible) return base;
  const out = {
    ...base,
    nameAr: p.first_name_ar, nameLat: p.first_name_lat,
    familyAr: p.family_name_ar, familyLat: p.family_name_lat,
    motherAr: p.mother_name_ar, motherLat: p.mother_name_lat,
    birthYear: p.birth_year, deathYear: p.death_year, notes: p.notes,
  };
  if (admin) Object.assign(out, {
    living: p.living, livingSource: p.living_source, consent: p.consent, nameLatAuto: p.name_lat_auto,
    legacyId: p.legacy_id === null ? null : Number(p.legacy_id), updatedAt: p.updated_at, updatedBy: p.updated_by,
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
  const { slug, nameAr, nameLat, filename, format = "json", content, commit } = req.body || {};
  if (!SLUG.test(String(slug || ""))) return res.status(400).json({ error: "Identifiant de famille invalide (minuscules, chiffres, tirets)" });
  if (!["json", "csv"].includes(format)) return res.status(400).json({ error: "Format attendu : json ou csv" });
  let parsed;
  try {
    parsed = parseSource(content, format);
  } catch (e) {
    return res.status(400).json({ error: `Fichier illisible : ${e.message}` });
  }
  if (!parsed.rows.length) return res.status(400).json({ error: "Aucune personne trouvée dans le fichier", errors: parsed.errors.slice(0, 30) });
  const stats = await analyse(parsed.rows, parsed.errors);
  const { deceased, ...preview } = stats;
  if (!commit) return res.json({ preview });
  const result = await commitImport({
    family: { slug, nameAr: cleanArabic(nameAr) || null, nameLat: String(nameLat || "").trim() || null },
    rows: parsed.rows, deceased, filename: String(filename || "").slice(0, 200), format, stats, userEmail: req.user.email,
  });
  res.json({ preview, ...result });
}

treeAdmin.get("/admin/tree/overview", async (_req, res) => {
  const [families, grants, batches] = await Promise.all([
    pool.query(`
      SELECT f.id, f.slug, f.name_ar AS "nameAr", f.name_lat AS "nameLat",
             count(fp.person_id)::int AS persons,
             count(*) FILTER (WHERE p.living <> 'deceased' AND NOT p.consent)::int AS masked,
             count(*) FILTER (WHERE p.name_lat_auto)::int AS "autoLatin"
        FROM tree.family f
        LEFT JOIN tree.family_person fp ON fp.family_id = f.id
        LEFT JOIN tree.person p ON p.id = fp.person_id
       GROUP BY f.id ORDER BY f.slug`),
    pool.query(`
      SELECT m.user_id AS "userId", u.email, u.name, m.family_id AS "familyId", f.slug, f.name_lat AS "familyLat",
             m.granted_by AS "grantedBy", m.granted_at AS "grantedAt"
        FROM tree.member_access m JOIN "user" u ON u.id = m.user_id JOIN tree.family f ON f.id = m.family_id
       ORDER BY m.granted_at DESC`),
    pool.query(`
      SELECT b.id, b.filename, b.format, b.created_by AS "createdBy", b.created_at AS "createdAt", f.slug,
             b.stats->>'total' AS total
        FROM tree.import_batch b LEFT JOIN tree.family f ON f.id = b.family_id
       ORDER BY b.created_at DESC LIMIT 10`),
  ]);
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

treeAdmin.patch("/admin/tree/persons/:id", async (req, res) => {
  const id = Number(req.params.id) || 0;
  const cur = (await pool.query(`SELECT * FROM tree.person WHERE id = $1`, [id])).rows[0];
  if (!cur) return res.status(404).json({ error: "Personne introuvable" });
  const b = req.body || {}, set = {};
  const str = (k, col, max = 200) => { if (b[k] !== undefined) set[col] = cleanArabic(b[k]).slice(0, max) || null; };
  str("nameAr", "first_name_ar"); str("familyAr", "family_name_ar"); str("familyLat", "family_name_lat");
  str("motherAr", "mother_name_ar"); str("motherLat", "mother_name_lat"); str("notes", "notes", 2000);
  if (b.nameLat !== undefined) {
    const lat = String(b.nameLat || "").trim().slice(0, 200);
    set.first_name_lat = lat || transliterate(set.first_name_ar ?? cur.first_name_ar, b.gender ?? cur.gender);
    set.name_lat_auto = !lat;
  } else if (set.first_name_ar !== undefined && cur.name_lat_auto) {
    set.first_name_lat = transliterate(set.first_name_ar, b.gender ?? cur.gender);
  }
  if (set.first_name_ar === null) return res.status(400).json({ error: "Le prénom en arabe est obligatoire" });
  if (b.gender !== undefined) {
    if (![null, "", "M", "F"].includes(b.gender)) return res.status(400).json({ error: "Genre invalide" });
    set.gender = b.gender || null;
  }
  if (b.living !== undefined) {
    if (!LIVING.includes(b.living)) return res.status(400).json({ error: "Statut vivant/décédé invalide" });
    set.living = b.living; set.living_source = "admin";
  }
  if (b.consent !== undefined) set.consent = Boolean(b.consent);
  for (const [k, col] of [["birthYear", "birth_year"], ["deathYear", "death_year"]]) {
    if (b[k] === undefined) continue;
    const y = yearOrNull(b[k]);
    if (Number.isNaN(y)) return res.status(400).json({ error: "Année invalide" });
    set[col] = y;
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
  const p = (await pool.query(`SELECT * FROM tree.person WHERE id = $1`, [id])).rows[0];
  res.json({ person: personOut(p, true) });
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

treeAdmin.get("/admin/tree/persons/:id/history", async (req, res) => {
  const r = await pool.query(`SELECT action, changes, user_email AS "userEmail", at FROM tree.change_log
                               WHERE person_id = $1 ORDER BY at DESC LIMIT 50`, [Number(req.params.id) || 0]);
  res.json({ history: r.rows });
});
