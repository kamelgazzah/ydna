// V0.7.0 — public static site (repository « dna », GitHub Pages) managed from SmartDNA.
// Pure module (no I/O): content model → HTML of the managed region of a page, and splicing that region into the
// page file. SmartDNA owns only what is between the markers; head, header, footer and scripts stay as they are in
// the repository (the HTML pages there are the reference).
//
// Content model (file content/site.json in the dna repository, and the database of SmartDNA). All texts are PLAIN
// text (never HTML): they are escaped here, so nothing typed in the administration can inject HTML in the site.
//   { format: 2, langs: ["en","fr","ar","cn","tur"], ui: { key: L }, pages: [ Page ] }
//   Page   = { id, files: { lang: "j_l192_fr.html" }, layout?: "resources", h1: L, intro: L, blocks: [ Block ] }
//            (external: true = page not managed here, only the target of internal links)
//   Block  = { id, type: "articles" | "text" | "links" | "contact", title: L, gap?: bool, ... }
//     articles: { intro: L, read: L, items: [ { id, url, icon (svg inner, from a fixed list), tag: L, title: L,
//                 titleLang, sum: L, badge, keepCase, added, status } ] }
//     text:     { text: L }
//     links:    { items: [ { id, url | page, title: L, titleLang?, label?: L, sum?: L (V0.9.0 summary), added?, status? } ] }
//     contact:  { href, button: L }
//   L = { en, fr, ar, cn, tur } or one string for every language. French is required for new texts; a missing
//   language falls back to English, then French (and the text is then marked with its own language).

import { renderStories } from "./library.js";

export const LANGS = ["en", "fr", "ar", "cn", "tur"];
export const START = "<!-- smartdna:content -->";
export const END = "<!-- /smartdna:content -->";
export const NEW_DAYS = 60;
const FALLBACK = ["en", "fr"];
const RTL = new Set(["ar"]);

/** [text, language it is in (null = the page language or "any")] */
export function pickL(l, lang) {
  if (l == null) return ["", null];
  if (typeof l !== "object") return [String(l), null];
  if (l[lang]) return [l[lang], null];
  for (const f of FALLBACK) if (l[f]) return [l[f], f];
  const k = Object.keys(l).find(x => l[x]);
  return k ? [l[k], k] : ["", null];
}
export const pick = (l, lang) => pickL(l, lang)[0];
export const escText = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const escAttr = s => escText(s).replace(/"/g, "&quot;");
const T = (l, lang) => escText(pick(l, lang));
const langAttr = l => ` lang="${l}" dir="${RTL.has(l) ? "rtl" : "ltr"}"`;
/** lang attribute of a title: its declared language (titleLang) or the fallback language, when not the page's */
function titleAttr(it, lang) {
  const [, used] = pickL(it.title, lang);
  const l = it.titleLang || used;
  return l && l !== lang ? langAttr(l) : "";
}

function articleCard(a, block, lang, indent, extra = {}) {
  return `${indent}<a class="article-card"${extra.attrs || ""} href="${escAttr(a.url)}" target="_blank" rel="noopener">
${indent}    <span class="article-top">
${indent}        <span class="article-icon" aria-hidden="true"><svg viewBox="0 0 24 24">${a.icon}</svg></span>
${indent}        <span class="article-tag${a.keepCase ? " keep-case" : ""}">${T(a.tag, lang)}</span>${extra.badge || ""}
${indent}    </span>
${indent}    <span class="article-body">
${indent}        <strong class="article-title"${a.titleLang ? langAttr(a.titleLang) : titleAttr(a, lang)}>${T(a.title, lang)}</strong>
${indent}        <span class="article-sum">${T(a.sum, lang)}</span>
${indent}        <span class="article-meta"><span class="badge">${escText(a.badge)}</span> ${T(block.read, lang)} <span class="ext" aria-hidden="true">↗</span></span>
${indent}    </span>
${indent}</a>`;
}

/** V0.9.0 the summary under a link (plain text), marked with its language when it is not the page's */
function sumHtml(it, lang) {
  const [s, used] = pickL(it.sum, lang);
  if (!s) return "";
  const l = it.sum && typeof it.sum === "object" && !it.sum[lang] ? used : null;
  return `<small class="res-sum"${l && l !== lang ? langAttr(l) : ""}>${escText(s)}</small>`;
}

function pageHref(site, it, lang) {
  const target = site.pages.find(p => p.id === it.page);
  return escAttr(target?.files?.[lang] || it.page);
}

function blockHtml(b, site, lang) {
  if (b.type === "articles") return `        <section class="articles-section">
            <h2>${T(b.title, lang)}</h2>
            <p class="page-intro">${T(b.intro, lang)}</p>
            <div class="articles-grid">
${b.items.map(a => articleCard(a, b, lang, "            ")).join("\n")}
            </div>
        </section>`;
  if (b.type === "text") return `        <section>
            <h2>${T(b.title, lang)}</h2>
            <p>${T(b.text, lang)}</p>
        </section>`;
  if (b.type === "contact") return `        <section>
            <h2>${T(b.title, lang)}</h2>
            <p><a class="btn btn-outline" href="${escAttr(b.href)}">${T(b.button, lang)}</a></p>
        </section>`;
  if (b.type === "links") {
    const lis = b.items.map(it => (it.page
      ? `                <li><a href="${pageHref(site, it, lang)}"><strong>${T(it.title, lang)}</strong><span>${T(it.label, lang)}</span>${sumHtml(it, lang)}</a></li>`
      : `                <li><a href="${escAttr(it.url)}" target="_blank" rel="noopener"${titleAttr(it, lang)}><strong>${T(it.title, lang)}</strong><span>${T(it.label, lang)}</span>${sumHtml(it, lang)}</a></li>`));
    return `        <section>
            <h2>${T(b.title, lang)}</h2>
            <ul class="link-grid">
${lis.join("\n")}
            </ul>
        </section>`;
  }
  throw new Error(`Bloc inconnu : ${b.type}`);
}

/** Layout of the hand-made pages (V0.7.0 step 1: used to check that the content model loses nothing) */
export function renderRegion(site, page, lang) {
  let out = `        <h1>${T(page.h1, lang)}</h1>\n        <p class="page-intro">${T(page.intro, lang)}</p>\n`;
  page.blocks.forEach(b => { out += (b.gap ? "\n" : "") + blockHtml(b, site, lang) + "\n"; });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Layout "resources" (V0.7.0 step 2): search + section filters (js/resources.js, progressive: without JavaScript
// everything stays visible), « Nouveautés » (items added during the last NEW_DAYS days, at publication; the script
// also removes the badges once they are older), items newest first inside a section, date of addition when known.
// ---------------------------------------------------------------------------------------------------------------
const LOCALE = { en: "en-GB", fr: "fr-FR", ar: "ar-TN", cn: "zh-CN", tur: "tr-TR" };
const fmtDate = (d, lang) => new Intl.DateTimeFormat(LOCALE[lang] || "en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${d}T12:00:00Z`));
const isNew = (d, now) => Boolean(d) && (now - new Date(`${d}T12:00:00Z`)) / 86400000 <= NEW_DAYS;
const newestFirst = items => items.map((it, k) => ({ it, k }))
  .sort((a, b) => ((b.it.added || "") > (a.it.added || "") ? 1 : (b.it.added || "") < (a.it.added || "") ? -1 : a.k - b.k)).map(x => x.it);
export const shown = it => !it.status || it.status === "published";
export const host = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
/** words searched (all languages: a visitor may type the English title on the French page) */
const searchText = (it, site) => escAttr([...new Set([...(site.langs || LANGS).flatMap(l => [pick(it.title, l), pick(it.label, l), pick(it.sum, l), pick(it.tag, l)]), it.url || ""])]
  .join(" ").replace(/\s+/g, " ").trim().toLowerCase());
const newBadge = (it, ui, lang, now) => (isNew(it.added, now) ? ` <em class="res-new" data-added="${escAttr(it.added)}">${T(ui.isNew, lang)}</em>` : "");
const dateLine = (it, ui, lang) => (it.added ? `<small class="res-date">${T(ui.added, lang)} ${fmtDate(it.added, lang)}</small>` : "");

function linkLi(it, site, lang, ui, now, indent = "                ") {
  const label = pick(it.label, lang) ? T(it.label, lang) : escText(host(it.url));
  const attrs = ` data-search="${searchText(it, site)}"${it.added ? ` data-added="${escAttr(it.added)}"` : ""}`;
  const inner = `<strong>${T(it.title, lang)}${newBadge(it, ui, lang, now)}</strong><span>${label}</span>${sumHtml(it, lang)}${dateLine(it, ui, lang)}`;
  if (it.page) return `${indent}<li${attrs}><a href="${pageHref(site, it, lang)}">${inner}</a></li>`;
  return `${indent}<li${attrs}><a href="${escAttr(it.url)}" target="_blank" rel="noopener"${titleAttr(it, lang)}>${inner}</a></li>`;
}

function blockHtml2(b, site, lang, ui, now) {
  if (b.type === "articles") return `        <section class="articles-section" data-res-section="${escAttr(b.id)}">
            <h2>${T(b.title, lang)}</h2>
            <p class="page-intro">${T(b.intro, lang)}</p>
            <div class="articles-grid">
${newestFirst(b.items.filter(shown)).map(a => articleCard(a, b, lang, "            ", {
    attrs: ` data-search="${searchText(a, site)}"${a.added ? ` data-added="${escAttr(a.added)}"` : ""}`, badge: newBadge(a, ui, lang, now) })).join("\n")}
            </div>
        </section>`;
  if (b.type === "links") return `        <section data-res-section="${escAttr(b.id)}">
            <h2>${T(b.title, lang)}</h2>
${b.intro ? `            <p class="page-intro">${T(b.intro, lang)}</p>\n` : ""}            <ul class="link-grid">
${newestFirst(b.items.filter(shown)).map(it => linkLi(it, site, lang, ui, now)).join("\n")}
            </ul>
        </section>`;
  return blockHtml(b, site, lang);   // text, contact
}

/** Managed region of a page with the "resources" layout. `now` = publication date. */
export function renderResources(site, page, lang, now = new Date()) {
  const ui = site.ui || {};
  const lists = page.blocks.filter(b => (b.type === "links" || b.type === "articles") && b.items.some(shown));
  const recent = newestFirst(lists.flatMap(b => b.items.filter(it => shown(it) && isNew(it.added, now))));
  const chips = lists.map(b => `                <button type="button" class="res-chip" data-res-filter="${escAttr(b.id)}" aria-pressed="false">${T(b.title, lang)}</button>`);
  let out = `        <h1>${T(page.h1, lang)}</h1>
        <p class="page-intro">${T(page.intro, lang)}</p>

        <div class="res-tools" data-res-tools hidden>
            <input type="search" class="res-search" placeholder="${escAttr(pick(ui.search, lang))}" aria-label="${escAttr(pick(ui.search, lang))}">
            <div class="res-chips" role="group" aria-label="${escAttr(pick(ui.sections, lang))}">
                <button type="button" class="res-chip" data-res-filter="" aria-pressed="true">${T(ui.all, lang)}</button>
${chips.join("\n")}
            </div>
            <p class="res-count" aria-live="polite" data-one="${escAttr(pick(ui.one, lang))}" data-many="${escAttr(pick(ui.many, lang))}" data-none="${escAttr(pick(ui.none, lang))}"></p>
        </div>
`;
  if (recent.length) out += `
        <section class="res-recent" data-res-section="recent">
            <h2>${T(ui.recent, lang)}</h2>
            <ul class="link-grid">
${recent.map(it => linkLi(it, site, lang, ui, now)).join("\n")}
            </ul>
        </section>
`;
  page.blocks.forEach(b => {
    if ((b.type === "links" || b.type === "articles") && !b.items.some(shown)) return;
    out += (b.gap ? "\n" : "") + blockHtml2(b, site, lang, ui, now) + "\n";
  });
  return out + `        <script src="js/resources.js" defer></script>\n`;
}

/** Region of a page whatever its layout */
export function renderPage(site, page, lang, now) {
  if (page.layout === "stories") return renderStories(site, page, lang);       // V0.8.5 stories of the Library
  return page.layout === "resources" ? renderResources(site, page, lang, now) : renderRegion(site, page, lang);
}

/** Replaces the managed region of a page file. Without markers yet, the content of <main …> … </main> is the
 *  region (first publication), and the markers are added. Line endings of the file are kept. */
export function spliceRegion(fileHtml, region) {
  const crlf = fileHtml.includes("\r\n");
  const html = crlf ? fileHtml.replace(/\r\n/g, "\n") : fileHtml;
  let out;
  const s = html.indexOf(START), e = html.indexOf(END);
  if (s >= 0 && e > s) out = html.slice(0, s + START.length) + "\n" + region + "        " + html.slice(e);
  else {
    const m = /(<main\b[^>]*>\n)([\s\S]*?)(\s*<\/main>)/.exec(html);
    if (!m) throw new Error("Zone <main> introuvable");
    out = html.slice(0, m.index) + m[1] + `        ${START}\n` + region + `        ${END}` + m[3] + html.slice(m.index + m[0].length);
  }
  return crlf ? out.replace(/\n/g, "\r\n") : out;
}

/** Current region of a page file (between the markers, or the content of <main>) — for comparisons. */
export function readRegion(fileHtml) {
  const html = fileHtml.replace(/\r\n/g, "\n");
  const s = html.indexOf(START), e = html.indexOf(END);
  if (s >= 0 && e > s) return html.slice(s + START.length + 1, e - 8);
  const m = /<main\b[^>]*>\n([\s\S]*?)\s*<\/main>/.exec(html);
  return m ? m[1] + "\n" : null;
}

/** Every managed page × language: [{ page, lang, file, region }] */
export function renderAll(site, now = new Date()) {
  return site.pages.filter(p => !p.external && !p.draft).flatMap(p => site.langs.map(lang => ({ page: p.id, lang, file: p.files[lang], region: renderPage(site, p, lang, now) })));
}
