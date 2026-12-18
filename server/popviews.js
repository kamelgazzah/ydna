import express from "express";
import { pool } from "./db.js";
import { requireAdmin } from "./roles.js";

// V0.8.91 — Administration → Population: saved views, shared by all the administrators. A view keeps only settings (the
// chart of the statistics with its introduction, or the filters, sort and columns of a list), never data. Reached by its
// name in the bar of its zone, or directly by a readable link /admin?vue=<slug>#population.
const router = express.Router();
router.use("/admin/pop/views", requireAdmin);
export const VIEW_ZONES = ["stats", "list", "synth"];
const MAX_VIEWS = 100, MAX_NAME = 80, MAX_SETTINGS = 60_000;
const fail = (res, status, error) => res.status(status).json({ error });

export async function migratePopViews() {
  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS pop;
    CREATE TABLE IF NOT EXISTS pop.saved_view (
      id         SERIAL PRIMARY KEY,
      zone       TEXT NOT NULL,
      name       TEXT NOT NULL,
      slug       TEXT NOT NULL UNIQUE,
      settings   JSONB NOT NULL DEFAULT '{}'::jsonb,
      pinned     BOOLEAN NOT NULL DEFAULT false,
      created_by TEXT,
      updated_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS pop_saved_view_name ON pop.saved_view (zone, lower(name));
  `);
}

const cleanName = v => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
/** a readable link: letters (Arabic too) and digits, words joined by « - » */
export const slugOf = s => String(s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "vue";
async function freeSlug(name, id = 0) {
  const base = slugOf(name);
  const taken = new Set((await pool.query(`SELECT slug FROM pop.saved_view WHERE (slug = $1 OR slug LIKE $1 || '-%') AND id <> $2`, [base, id])).rows.map(x => x.slug));
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
}
function settingsOf(v) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  return JSON.stringify(v).length <= MAX_SETTINGS ? v : null;
}
const COLS = `id, zone, name, slug, settings, pinned, created_by AS "createdBy", updated_by AS "updatedBy", created_at AS "createdAt", updated_at AS "updatedAt"`;
const dup = e => e?.code === "23505";

router.get("/admin/pop/views", async (req, res) => {
  const zone = VIEW_ZONES.includes(req.query.zone) ? req.query.zone : null;
  const r = await pool.query(`SELECT ${COLS} FROM pop.saved_view ${zone ? "WHERE zone = $1" : ""} ORDER BY pinned DESC, lower(name)`, zone ? [zone] : []);
  res.json({ views: r.rows });
});
router.get("/admin/pop/views/by-slug/:slug", async (req, res) => {
  const v = (await pool.query(`SELECT ${COLS} FROM pop.saved_view WHERE slug = $1`, [String(req.params.slug).toLowerCase()])).rows[0];
  return v ? res.json(v) : fail(res, 404, "Vue introuvable");
});

/** POST /admin/pop/views { zone, name, settings, pinned? } → the view */
router.post("/admin/pop/views", async (req, res) => {
  const d = req.body || {}, zone = d.zone, name = cleanName(d.name), settings = settingsOf(d.settings);
  if (!VIEW_ZONES.includes(zone)) return fail(res, 400, "Zone inconnue");
  if (!name) return fail(res, 400, "Donnez un nom à la vue");
  if (!settings) return fail(res, 400, "Réglages invalides");
  const n = (await pool.query(`SELECT count(*)::int AS n FROM pop.saved_view WHERE zone = $1`, [zone])).rows[0].n;
  if (n >= MAX_VIEWS) return fail(res, 400, "100 vues au plus par zone : supprimez-en une");
  try {
    const r = await pool.query(`INSERT INTO pop.saved_view (zone, name, slug, settings, pinned, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING ${COLS}`,
      [zone, name, await freeSlug(name), settings, !!d.pinned, req.user?.email || null]);
    res.status(201).json(r.rows[0]);
  } catch (e) { if (dup(e)) return fail(res, 409, "Une vue porte déjà ce nom"); throw e; }
});

/** PATCH /admin/pop/views/:id { name?, settings?, pinned? } (a new name gives a new link) */
router.patch("/admin/pop/views/:id", async (req, res) => {
  const d = req.body || {}, id = Number(req.params.id), sets = [], args = [id];
  if (d.name !== undefined) {
    const name = cleanName(d.name);
    if (!name) return fail(res, 400, "Donnez un nom à la vue");
    args.push(name); sets.push(`name = $${args.length}`);
    args.push(await freeSlug(name, id)); sets.push(`slug = $${args.length}`);
  }
  if (d.settings !== undefined) {
    const s = settingsOf(d.settings);
    if (!s) return fail(res, 400, "Réglages invalides");
    args.push(s); sets.push(`settings = $${args.length}`);
  }
  if (d.pinned !== undefined) { args.push(!!d.pinned); sets.push(`pinned = $${args.length}`); }
  if (!sets.length) return fail(res, 400, "Rien à changer");
  args.push(req.user?.email || null);
  try {
    const r = await pool.query(`UPDATE pop.saved_view SET ${sets.join(", ")}, updated_by = $${args.length}, updated_at = now() WHERE id = $1 RETURNING ${COLS}`, args);
    return r.rows[0] ? res.json(r.rows[0]) : fail(res, 404, "Vue introuvable");
  } catch (e) { if (dup(e)) return fail(res, 409, "Une vue porte déjà ce nom"); throw e; }
});

router.delete("/admin/pop/views/:id", async (req, res) => {
  const r = await pool.query(`DELETE FROM pop.saved_view WHERE id = $1`, [Number(req.params.id)]);
  return r.rowCount ? res.json({ ok: true }) : fail(res, 404, "Vue introuvable");
});

export const popViews = router;
