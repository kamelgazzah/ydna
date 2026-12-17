// V0.8.45 — preview of SmartDNA links on Facebook, WhatsApp, LinkedIn, X…: the page served for every address of the
// app gets Open Graph / Twitter tags (title, description, image web/public/og/smartdna.jpg). A PUBLIC shared link
// (/tree/s/:id, /ysnp/s/:id) is described: its label, its tree, who shared it and when; a private, revoked or unknown
// link only gets the generic SmartDNA tags (nothing about its content). The React app reads none of this.
import fs from "node:fs";
import { pool } from "./db.js";
import { config } from "./config.js";

const TXT = {
  fr: { site: "SmartDNA — Kamel El Gazzah", desc: "Arbres Y-SNP, arbres généalogiques et cartes : la généalogie génétique de Msaken au monde (J-SK1382 · J-L192).",
        ysnp: "Arbre Y-SNP {{name}}", map: "Carte Y-SNP {{name}}", tree: "Arbre généalogique {{name}}",
        by: "Partagé par {{by}} le {{date}} · lecture seule.", alt: "SmartDNA — arbres Y-SNP, arbres généalogiques et cartes", locale: "fr_FR" },
  en: { site: "SmartDNA — Kamel El Gazzah", desc: "Y-SNP trees, family trees and maps: genetic genealogy from Msaken to the world (J-SK1382 · J-L192).",
        ysnp: "Y-SNP tree {{name}}", map: "Y-SNP map {{name}}", tree: "Family tree {{name}}",
        by: "Shared by {{by}} on {{date}} · read only.", alt: "SmartDNA — Y-SNP trees, family trees and maps", locale: "en_GB" },
  ar: { site: "SmartDNA — Kamel El Gazzah", desc: "أشجار Y-SNP وأشجار العائلة والخرائط: علم الأنساب الجيني من مساكن إلى العالم (J-SK1382 · J-L192).",
        ysnp: "شجرة Y-SNP {{name}}", map: "خريطة Y-SNP {{name}}", tree: "شجرة عائلة {{name}}",
        by: "شاركها {{by}} في {{date}} · للقراءة فقط.", alt: "SmartDNA — أشجار Y-SNP وأشجار العائلة والخرائط", locale: "ar_AR" },
  zh: { site: "SmartDNA — Kamel El Gazzah", desc: "Y-SNP 树、家谱树和地图：从姆萨肯走向世界的遗传谱系学（J-SK1382 · J-L192）。",
        ysnp: "Y-SNP 树 {{name}}", map: "Y-SNP 地图 {{name}}", tree: "家谱树 {{name}}",
        by: "由 {{by}} 于 {{date}} 分享 · 只读。", alt: "SmartDNA — Y-SNP 树、家谱树和地图", locale: "zh_CN" },
};
const DATE_LOCALE = { fr: "fr-FR", en: "en-GB", ar: "ar-TN", zh: "zh-CN" };
const fill = (s, v) => s.replace(/\{\{(\w+)\}\}/g, (_, k) => v[k] ?? "");
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const clip = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };

/** language of the preview: ?lang=…, else French (the language of the app) */
function langOf(req) {
  const l = String(req.query.lang || "").toLowerCase();
  return TXT[l] ? l : "fr";
}

/** title and description of a public shared link, or null (private, revoked, unknown: generic tags) */
async function shareInfo(kind, id, L, lang) {
  if (!/^[\w-]{6,40}$/.test(id)) return null;
  const s = (await pool.query(`SELECT s.kind, s.target, s.label, s.state, s.public, s.revoked_at, s.created_at, u.name AS by_name
      FROM app_share s LEFT JOIN "user" u ON u.id = s.created_by WHERE s.id = $1`, [id])).rows[0];
  if (!s || !s.public || s.revoked_at || s.kind !== kind) return null;
  let name;
  if (kind === "tree") name = (await pool.query(`SELECT coalesce(nullif(name_lat, ''), slug) AS n FROM tree.family WHERE slug = $1`, [s.target])).rows[0]?.n;
  else name = (await pool.query(`SELECT root_name AS n FROM phylo.tree WHERE slug = $1`, [s.target])).rows[0]?.n;
  if (!name) return null;
  const what = fill(kind === "tree" ? L.tree : s.state?.store?.["ysnp.view"] === "map" ? L.map : L.ysnp, { name });
  const date = new Date(s.created_at).toLocaleDateString(DATE_LOCALE[lang], { day: "numeric", month: "long", year: "numeric" });
  return { title: clip(s.label ? `${s.label} — ${what}` : what, 110) + " · SmartDNA",
           desc: clip(`${what}. ${fill(L.by, { by: s.by_name || "SmartDNA", date })} ${L.desc}`, 290) };
}

/** V0.8.74 — a published chart of the wider families: its title and introduction in the language asked, its image */
async function chartInfo(id, lang) {
  if (!/^[\w-]{6,24}$/.test(id)) return null;
  // V0.8.86: the illustrated card of the language of the link when there is one; ?v= changes with each update (caches)
  const c = (await pool.query(`SELECT c.title, c.intro, c.image IS NOT NULL AS img, c.image_type, extract(epoch FROM c.updated_at)::bigint AS v, k.image_type AS card_type
      FROM site.chart c LEFT JOIN LATERAL (SELECT i.image_type FROM site.chart_image i WHERE i.chart_id = c.id AND coalesce(c.spec->>'shareImage', 'card') <> 'chart'
        ORDER BY (i.lang = $2) DESC, (i.lang = 'fr') DESC LIMIT 1) k ON true
      WHERE c.id = $1 AND c.status = 'published'`, [id, lang])).rows[0];
  if (!c) return null;
  const pick = o => o?.[lang] || o?.fr || o?.en || o?.ar || "";
  const img = c.card_type || c.img ? `/api/charts/${id}/image?lang=${lang}&v=${c.v}` : null;
  return { title: clip(pick(c.title), 110) + " · SmartDNA", desc: clip(pick(c.intro) || TXT[lang].desc, 290), img, type: c.card_type || c.image_type || "image/png" };
}

let page = null, pageAt = 0;
function indexHtml(file) {
  const m = fs.statSync(file).mtimeMs;
  if (!page || m !== pageAt) { page = fs.readFileSync(file, "utf8"); pageAt = m; }
  return page;
}

/** the HTML page of the app, with the preview tags */
export async function servePage(req, res, file) {
  const lang = langOf(req), L = TXT[lang];
  let info = null;
  const m = /^\/(tree|ysnp)\/s\/([^/?#]+)/.exec(req.path) || /^\/(g)\/([^/?#]+)/.exec(req.path);
  if (m?.[1] === "g") info = await chartInfo(decodeURIComponent(m[2]), lang).catch(() => null);
  else if (m) info = await shareInfo(m[1] === "tree" ? "tree" : "phylo", decodeURIComponent(m[2]), L, lang).catch(() => null);
  const base = (config.baseUrl || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
  const url = base + (m ? req.path : "/") + (m && lang !== "fr" ? `?lang=${lang}` : "");
  const title = info?.title || L.site, desc = info?.desc || L.desc, img = info?.img ? base + info.img : `${base}/og/smartdna.jpg`;
  const tags = [
    ["property", "og:type", "website"], ["property", "og:site_name", "SmartDNA"], ["property", "og:locale", L.locale],
    ["property", "og:title", title], ["property", "og:description", desc], ["property", "og:url", url],
    ["property", "og:image", img], ["property", "og:image:type", info?.img ? info.type : "image/jpeg"], ["property", "og:image:width", "1200"],
    ["property", "og:image:height", "630"], ["property", "og:image:alt", L.alt],
    ["name", "twitter:card", "summary_large_image"], ["name", "twitter:title", title], ["name", "twitter:description", desc],
    ["name", "twitter:image", img], ["name", "description", desc],
  ].map(([a, k, v]) => `<meta ${a}="${k}" content="${esc(v)}" />`).join("\n  ");
  const html = indexHtml(file).replace("</head>", `  ${tags}\n</head>`);
  res.set("Cache-Control", "no-cache").type("html").send(html);
}
