// V0.8.74 — charts of the wider families published by an admin (Administration → Population → Statistiques des grandes
// familles → « Publier ce graphique »). The server computes the totals itself (never trusts the browser), keeps a frozen
// snapshot of TOTALS ONLY — a wider family or a family name of fewer than MIN persons goes into « Autres » — with the
// title and introduction in each language and a preview image for social networks. Public page /g/<id> (React,
// ChartPage.jsx) while published; its comments, suggestions and reactions are those of the public site (page "g-<id>",
// server/site/social.js), moderated in Administration → Site public → Commentaires et réactions.
import express, { Router } from "express";
import crypto from "node:crypto";
import { pool } from "../db.js";
import { requireAdmin } from "../roles.js";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import { clanStats } from "../population.js";
import { synthStats, perimeter } from "../popsynth.js";
import { clientIp } from "../client-ip.js";

export const charts = Router();
export const chartsAdmin = Router();
chartsAdmin.use("/admin/pop/charts", requireAdmin);

export const MIN = 5;                                       // fewer persons: never shown alone
const LANGS = ["fr", "en", "ar"];
const TYPES = ["bars", "columns", "donut", "pie", "treemap"], MEASURES = ["n", "pct", "p10k"];
const MAX_IMAGE = 1_500_000;   // each image
const fail = (res, status, error) => res.status(status).json({ error });
const clip = (v, n) => String(v ?? "").trim().slice(0, n);
const log = (email, action, changes) => pool.query(`INSERT INTO site.change_log (item_id, block_id, action, changes, user_email) VALUES (NULL, NULL, $1, $2, $3)`, [action, changes, email]);

/** what the admin chose, checked: only known values are kept */
export function cleanSpec(s = {}) {
  const where = ["city", "all", "imada"].includes(s.where) ? s.where : "city";
  // V0.8.90: source « synthèse »: a lot, a perimeter (all, city, wilayas, delegations or imadas chosen) and its label
  const synth = s.source === "synth" ? { source: "synth", lot: Number(s.lot) || 0, ...perimeter(s), placeLabel: clip(s.placeLabel, 300) } : {};
  return {
    ...synth,
    top: [10, 20, 30, 50, 100].includes(Number(s.top)) ? Number(s.top) : 20,
    group: s.group === "family" ? "family" : "clan",
    where, imada: where === "imada" ? clip(s.imada, 100) : "",
    measure: MEASURES.includes(s.measure) ? s.measure : "n",
    type: TYPES.includes(s.type) ? s.type : "bars",
    relief: !!s.relief,
    color: /^#[0-9a-f]{6}$/i.test(String(s.color || "")) ? String(s.color).toLowerCase() : "#3fd1bd",
    script: s.script === "lat" ? "lat" : "ar",
    parts: s.group !== "family" && !!s.parts,
    details: !!s.details,
    tile: s.tile === "cat" ? "cat" : "shade",
    tileValue: ["p1k", "p10k"].includes(s.tileValue) ? s.tileValue : "pct",
    tileLayout: ["rows", "cols"].includes(s.tileLayout) ? s.tileLayout : "auto",   // V0.8.78: rectangles in rows or columns
    shareImage: s.shareImage === "chart" ? "chart" : "card",   // V0.8.86: image of the shared link: illustrated card (default) or the chart
    tileFit: s.tileFit === true,   // V0.8.84: names in full (smaller writing in the small rectangles)
    tileList: [-1, 10, 20, 30, 50].includes(Number(s.tileList)) ? Number(s.tileList) : 0,   // V0.8.84: list below the chart
    tileStrips: Number.isInteger(Number(s.tileStrips)) && Number(s.tileStrips) >= 1 && Number(s.tileStrips) <= 8 ? Number(s.tileStrips) : 0,   // V0.8.78: % or for 10 000 written in the rectangles   // V0.8.78: colours of the proportional rectangles   // V0.8.77: number of family names and % shown in the chart (the visitor can hide or show them)
  };
}

/** the published totals: small groups (< MIN persons) folded into « Autres », the composition only if asked */
export function publicData(raw, spec) {
  const items = raw.items.filter(x => x.n >= MIN)
    .map(x => ({ clan: x.clan, clanLat: x.clanLat || null, n: x.n, families: x.families }));
  const shown = items.reduce((s, x) => s + x.n, 0);
  const parts = [];
  if (spec.parts) for (const x of items) {
    const own = raw.parts.filter(p => p.clan === x.clan);
    for (const p of own) if (p.n >= MIN) parts.push({ clan: x.clan, family: p.family, familyLat: p.familyLat || null, n: p.n });
    const small = own.filter(p => p.n < MIN).reduce((s, p) => s + p.n, 0);
    if (small) parts.push({ clan: x.clan, family: null, familyLat: null, n: small, others: true });
  }
  return { total: raw.total, top: raw.top, topMax: raw.top, group: raw.group, scope: raw.scope, imada: raw.imada, items, parts, rest: raw.total - shown, at: raw.at,
    ...(spec.source === "synth" ? { source: "synth", place: spec.placeLabel || "" } : {}) };
}
// V0.8.87: a publication keeps the top 100 (the visitor chooses Top 10…100); the top of the admin is the first view
const pubStats = spec => statsOf({ ...spec, top: 100 });
const statsOf = spec => spec.source === "synth" ? synthStats({ top: spec.top, group: spec.group, lot: spec.lot, level: spec.level, values: spec.values })
  : clanStats({ top: spec.top, group: spec.group, ...(spec.where === "imada" ? { imada: spec.imada } : spec.where === "city" ? { scope: "city" } : {}) });

const texts = (o, n) => Object.fromEntries(LANGS.map(l => [l, clip(o?.[l], n)]).filter(([, v]) => v));
function image(dataUrl) {
  const m = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ""));
  if (!m) return null;
  const buf = Buffer.from(m[2], "base64");
  return buf.length && buf.length <= MAX_IMAGE ? { buf, type: m[1] } : null;
}
/** V0.8.86 — the illustrated cards { fr, en, ar } (data URLs) of a chart: replaced; none when the chart itself is shared */
async function saveCards(db, id, spec, cards) {
  if (spec.shareImage === "chart") return db.query(`DELETE FROM site.chart_image WHERE chart_id = $1`, [id]);
  const imgs = LANGS.map(l => [l, image(cards?.[l])]).filter(([, x]) => x);
  if (!imgs.length) return;
  await db.query(`DELETE FROM site.chart_image WHERE chart_id = $1`, [id]);
  for (const [l, x] of imgs) await db.query(`INSERT INTO site.chart_image (chart_id, lang, image, image_type) VALUES ($1, $2, $3, $4)`, [id, l, x.buf, x.type]);
}

// ---- Administration ----
/** POST /admin/pop/charts/preview { spec } → the totals exactly as they would be published */
chartsAdmin.post("/admin/pop/charts/preview", async (req, res) => {
  const spec = cleanSpec(req.body?.spec);
  if (spec.source !== "synth" && spec.where === "imada" && !spec.imada) return fail(res, 400, "Choisissez une imada");
  if (spec.source === "synth" && (!spec.lot || (spec.level !== "all" && spec.level !== "city" && !spec.values.length))) return fail(res, 400, "Choisissez un lot et un périmètre");
  const raw = await pubStats(spec), data = publicData(raw, spec);
  res.json({ spec, data, min: MIN, hidden: raw.items.length - data.items.length });
});

/** POST /admin/pop/charts { spec, title {fr,en,ar}, intro {fr,en,ar}, image (data URL) } → { id } */
chartsAdmin.post("/admin/pop/charts", async (req, res) => {
  const d = req.body || {};
  const spec = cleanSpec(d.spec), title = texts(d.title, 160), intro = texts(d.intro, 6000), img = image(d.image);
  if (spec.source !== "synth" && spec.where === "imada" && !spec.imada) return fail(res, 400, "Choisissez une imada");
  if (spec.source === "synth" && (!spec.lot || (spec.level !== "all" && spec.level !== "city" && !spec.values.length))) return fail(res, 400, "Choisissez un lot et un périmètre");
  if (!title.fr && !title.en && !title.ar) return fail(res, 400, "Donnez un titre au graphique");
  const data = publicData(await pubStats(spec), spec);
  if (!data.items.length) return fail(res, 400, "Rien à publier : aucune grande famille d’au moins 5 personnes");
  const id = crypto.randomBytes(6).toString("hex");   // letters and digits only (no « _fr » that a page name would lose)
  await pool.query(`INSERT INTO site.chart (id, title, intro, spec, data, image, image_type, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)`,
    [id, title, intro, spec, data, img?.buf || null, img?.type || null, req.user.email]);
  await saveCards(pool, id, spec, d.cards);
  await log(req.user.email, "chart-publish", { id, title: title.fr || title.en || title.ar });
  res.status(201).json({ id });
});

/** GET /admin/pop/charts → the published (and unpublished) charts with their views, reactions and messages */
chartsAdmin.get("/admin/pop/charts", async (_req, res) => {
  const rows = (await pool.query(`SELECT c.id, c.title, c.intro, c.spec, c.status, c.views, c.created_at AS "createdAt", c.created_by AS "createdBy",
      c.updated_at AS "updatedAt", c.unpublished_at AS "unpublishedAt", (c.data->>'total')::int AS total, jsonb_array_length(c.data->'items') AS items,
      (SELECT count(*)::int FROM site.reaction r WHERE r.target = 'p:g-' || c.id) AS reactions,
      (SELECT count(*)::int FROM site.comment m WHERE m.page = 'g-' || c.id AND m.kind <> 'suggestion') AS comments,
      (SELECT count(*)::int FROM site.comment m WHERE m.page = 'g-' || c.id AND m.kind = 'suggestion') AS suggestions
    FROM site.chart c ORDER BY c.created_at DESC`)).rows;
  res.json({ charts: rows });
});

/** POST /admin/pop/charts/:id { action: unpublish | publish | refresh (totals of today, new image; title / intro may change) } */
chartsAdmin.post("/admin/pop/charts/:id", async (req, res) => {
  const d = req.body || {}, id = String(req.params.id);
  const c = (await pool.query(`SELECT id, spec, title FROM site.chart WHERE id = $1`, [id])).rows[0];
  if (!c) return fail(res, 404, "Graphique introuvable");
  const who = req.user.email;
  if (d.action === "unpublish") await pool.query(`UPDATE site.chart SET status = 'unpublished', unpublished_at = now(), updated_by = $2, updated_at = now() WHERE id = $1`, [id, who]);
  else if (d.action === "publish") await pool.query(`UPDATE site.chart SET status = 'published', unpublished_at = NULL, updated_by = $2, updated_at = now() WHERE id = $1`, [id, who]);
  else if (d.action === "refresh") {
    const spec = cleanSpec(c.spec), data = publicData(await pubStats(spec), spec), img = image(d.image);
    if (!data.items.length) return fail(res, 400, "Rien à publier : aucune grande famille d’au moins 5 personnes");
    const title = d.title ? texts(d.title, 160) : null, intro = d.intro ? texts(d.intro, 6000) : null;
    await pool.query(`UPDATE site.chart SET data = $2, image = coalesce($3, image), image_type = coalesce($4, image_type),
      title = coalesce($5, title), intro = coalesce($6, intro), updated_by = $7, updated_at = now() WHERE id = $1`,
      [id, data, img?.buf || null, img?.type || null, title, intro, who]);
    await saveCards(pool, id, spec, d.cards);
  } else return fail(res, 400, "Action inconnue");
  forgetChart(id);
  await log(who, `chart-${d.action}`, { id, title: c.title?.fr || c.title?.en || c.title?.ar });
  res.json({ ok: true });
});

/** DELETE /admin/pop/charts/:id — the chart, its comments, suggestions and reactions */
chartsAdmin.delete("/admin/pop/charts/:id", async (req, res) => {
  const id = String(req.params.id);
  const c = (await pool.query(`DELETE FROM site.chart WHERE id = $1 RETURNING title`, [id])).rows[0];
  if (!c) return fail(res, 404, "Graphique introuvable");
  const ids = (await pool.query(`DELETE FROM site.comment WHERE page = $1 RETURNING id`, [`g-${id}`])).rows.map(r => `c:${r.id}`);
  await pool.query(`DELETE FROM site.reaction WHERE target = ANY($1)`, [[`p:g-${id}`, ...ids]]);
  forgetChart(id);
  await log(req.user.email, "chart-delete", { id, title: c.title?.fr || c.title?.en || c.title?.ar });
  res.json({ ok: true });
});

// ---- Public ----
const readLimit = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false, keyGenerator: req => ipKeyGenerator(clientIp(req)) });
const idOk = id => /^[\w-]{6,24}$/.test(String(id || ""));
let known = new Map();                                       // id → [published, at]: checked by the comments too
export async function chartPublished(id) {
  if (!idOk(id)) return false;
  const k = known.get(id);
  if (k && Date.now() - k[1] < 30_000) return k[0];
  const ok = !!(await pool.query(`SELECT 1 FROM site.chart WHERE id = $1 AND status = 'published'`, [id])).rowCount;
  if (known.size > 2000) known = new Map();
  known.set(id, [ok, Date.now()]);
  return ok;
}
export const forgetChart = id => known.delete(id);

/** GET /api/charts/:id → the published chart (404 when unpublished or unknown: nothing of its content) */
charts.get("/charts/:id", readLimit, async (req, res) => {
  if (!idOk(req.params.id)) return fail(res, 404, "not found");
  const c = (await pool.query(`SELECT id, title, intro, spec, data, created_at AS "createdAt", updated_at AS "updatedAt", image IS NOT NULL AS "hasImage"
    FROM site.chart WHERE id = $1 AND status = 'published'`, [req.params.id])).rows[0];
  if (!c) return fail(res, 404, "not found");
  if (req.query.count !== "0") pool.query(`UPDATE site.chart SET views = views + 1 WHERE id = $1`, [c.id]).catch(() => {});
  res.set("Cache-Control", "no-store").json(c);
});

/** GET /api/charts/:id/image → preview image for social networks (published charts only) */
charts.get("/charts/:id/image", readLimit, async (req, res) => {
  if (!idOk(req.params.id)) return res.status(404).end();
  // V0.8.86: the illustrated card of the language asked (else French), unless the chart itself is shared; else the chart
  const lang = LANGS.includes(String(req.query.lang)) ? String(req.query.lang) : "fr";
  const c = (await pool.query(`SELECT coalesce(k.image, c.image) AS image, coalesce(k.image_type, c.image_type) AS image_type FROM site.chart c
      LEFT JOIN LATERAL (SELECT i.image, i.image_type FROM site.chart_image i WHERE i.chart_id = c.id AND coalesce(c.spec->>'shareImage', 'card') <> 'chart'
        ORDER BY (i.lang = $2) DESC, (i.lang = 'fr') DESC LIMIT 1) k ON true
      WHERE c.id = $1 AND c.status = 'published' AND (c.image IS NOT NULL OR k.image IS NOT NULL)`, [req.params.id, lang])).rows[0];
  if (!c) return res.status(404).end();
  res.set("Cache-Control", "public, max-age=600").type(c.image_type).send(c.image);
});

export const chartBody = express.json({ limit: "8mb" });   // V0.8.86: the chart image and three cards
