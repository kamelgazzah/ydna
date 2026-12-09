// V0.8.5 — what the public site shows from the Library of SmartDNA (pure module, no I/O):
//  - the « public » scientific articles, added as links to the « Scientific articles » page (in the section the admin
//    chose, or in a section « Other studies » made for them);
//  - the stories the admin put on the public site, on the page « Stories » (layout "stories").
// These items are generated at each publication: they are NOT written into content/site.json (the Library stays
// their only source), so importing the site again never duplicates them.
import { Marked } from "marked";
import { escText, escAttr, pick } from "./render.js";

export const ARTICLES_PAGE = "scientific_articles";
export const STORIES_PAGE = "stories";
const RTL = new Set(["ar"]);
const LANG_OF = { en: "en", fr: "fr", ar: "ar", zh: "cn", tr: "tur" };   // language of a text → language of the site

// texts of the public pages (the site's own « ui » texts override them when they exist)
export const LIB_UI = {
  moreStudies: { en: "Other studies", fr: "Autres études", ar: "دراسات أخرى", cn: "其他研究", tur: "Diğer çalışmalar" },
  storiesSearch: { en: "Search the stories…", fr: "Rechercher dans les récits…", ar: "ابحث في الروايات…", cn: "搜索故事…", tur: "Hikâyelerde ara…" },
  storiesNone: { en: "No story has been published yet.", fr: "Aucun récit n’est encore publié.", ar: "لم تُنشر أي رواية بعد.", cn: "尚未发布任何故事。", tur: "Henüz yayımlanmış hikâye yok." },
  storiesList: { en: "The stories", fr: "Les récits", ar: "الروايات", cn: "故事目录", tur: "Hikâyeler" },
  storySources: { en: "Sources", fr: "Sources", ar: "المصادر", cn: "来源", tur: "Kaynaklar" },
  storyPeriod: { en: "Period", fr: "Période", ar: "الفترة", cn: "时期", tur: "Dönem" },
  storyPublished: { en: "published on", fr: "publié le", ar: "نُشر في", cn: "发布于", tur: "yayımlanma" },
  storyTop: { en: "Back to the list", fr: "Retour à la liste", ar: "العودة إلى القائمة", cn: "返回目录", tur: "Listeye dön" },
  storyStoriesOne: { en: "{n} story", fr: "{n} récit", ar: "رواية واحدة", cn: "{n} 个故事", tur: "{n} hikâye" },
  storyStoriesMany: { en: "{n} stories", fr: "{n} récits", ar: "{n} روايات", cn: "{n} 个故事", tur: "{n} hikâye" },
  storyNoMatch: { en: "No story matches.", fr: "Aucun récit ne correspond.", ar: "لا توجد رواية مطابقة.", cn: "没有匹配的故事。", tur: "Eşleşen hikâye yok." },
};
const U = (site, k, lang) => escText(pick(site.ui?.[k] || LIB_UI[k], lang));
const UA = (site, k, lang) => escAttr(pick(site.ui?.[k] || LIB_UI[k], lang));

// Markdown of a story, for the public site: links only http(s) / mailto (the links into SmartDNA are kept as their
// text), no image (the files of the Library are for the members), titles two levels down (h1 of the page, h2 of the story)
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const pub = new Marked({
  gfm: true, breaks: false,
  renderer: {
    html(t) { return esc(t.text); },
    heading(t) { const n = Math.min(t.depth + 2, 6); return `<h${n}>${this.parser.parseInline(t.tokens)}</h${n}>\n`; },
    link(t) {
      const inner = this.parser.parseInline(t.tokens);
      return /^(https?:|mailto:)/i.test(t.href || "") ? `<a href="${esc(t.href)}" target="_blank" rel="noopener">${inner}</a>` : inner;
    },
    image() { return ""; },
  },
});
export const publicMarkdown = text => pub.parse(String(text || "")).replace(/<p>\s*<\/p>\n?/g, "");
const plain = html => html.replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();

const yearsOf = (a, b) => (a == null ? "" : b != null && b !== a ? `${fmtYear(a)} – ${fmtYear(b)}` : fmtYear(a));
const fmtYear = y => String(y);
function fmtDate(d, lang) {
  try { return new Date(`${d}T12:00:00Z`).toLocaleDateString({ en: "en-GB", fr: "fr-FR", ar: "ar-TN", cn: "zh-CN", tur: "tr-TR" }[lang] || "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); }
  catch { return d; }
}

/** The model of the site plus the Library's public content (a copy: the model itself is not changed) */
export function withLibrary(model, lib) {
  const site = structuredClone(model);
  const arts = lib?.articles || [];
  const page = site.pages.find(p => p.id === ARTICLES_PAGE && !p.external);
  if (page && arts.length) {
    const lists = page.blocks.filter(b => b.type === "links");
    let more = null;
    for (const a of arts) {
      let b = lists.find(x => x.id === a.site_section);
      if (!b) {
        if (!more) { more = { id: "library-more", type: "links", title: site.ui?.moreStudies || LIB_UI.moreStudies, items: [], gap: true }; page.blocks.push(more); }
        b = more;
      }
      const label = [a.authors && a.authors.split(",").length > 2 ? `${a.authors.split(",")[0].trim()} et al.` : a.authors, a.journal, a.year].filter(Boolean).join(" · ");
      b.items.push({ id: `lib-${a.id}`, url: a.url, title: a.title, titleLang: LANG_OF[a.lang] || (a.lang === "other" ? null : a.lang), label: label || undefined,
        added: a.added, status: "published", library: true });
    }
  }
  const sp = site.pages.find(p => p.id === STORIES_PAGE && !p.external);
  if (sp) sp.stories = lib?.stories || [];
  return site;
}

/** Managed region of the page « Stories » (layout "stories") */
export function renderStories(site, page, lang) {
  const stories = page.stories || [];
  let out = `        <h1>${escText(pick(page.h1, lang))}</h1>
        <p class="page-intro">${escText(pick(page.intro, lang))}</p>
`;
  if (!stories.length) return out + `        <p class="story-none">${U(site, "storiesNone", lang)}</p>\n`;
  out += `
        <div class="res-tools" data-res-tools hidden>
            <input type="search" class="res-search" placeholder="${UA(site, "storiesSearch", lang)}" aria-label="${UA(site, "storiesSearch", lang)}">
            <p class="res-count" aria-live="polite" data-one="${UA(site, "storyStoriesOne", lang)}" data-many="${UA(site, "storyStoriesMany", lang)}" data-none="${UA(site, "storyNoMatch", lang)}"></p>
        </div>

        <section class="story-toc" id="stories-list">
            <h2>${U(site, "storiesList", lang)}</h2>
            <ul class="link-grid">
${stories.map(s => `                <li><a href="#story-${s.id}"${langAttr(s.lang, lang)}><strong>${escText(s.title)}</strong>${s.summary ? `<span>${escText(s.summary)}</span>` : ""}</a></li>`).join("\n")}
            </ul>
        </section>

        <section class="stories" data-res-section="stories">
`;
  for (const s of stories) {
    // texts of the interface keep the page's language inside a story written in another one
    const ui = langAttr(lang, LANG_OF[s.lang] || s.lang);
    const body = publicMarkdown(s.body);
    const tags = (s.links || []).map(l => `<span class="story-tag story-tag-${escAttr(l.kind)}"><bdi>${escText(l.label)}</bdi></span>`).join(" ");
    const years = yearsOf(s.period_from, s.period_to);
    const meta = [years ? `${U(site, "storyPeriod", lang)}${lang === "fr" ? " :" : ":"} <bdi>${escText(years)}</bdi>` : "",
      s.published ? `${U(site, "storyPublished", lang)} ${escText(fmtDate(s.published, lang))}` : ""].filter(Boolean).join(" · ");
    const sources = (Array.isArray(s.sources) ? s.sources : []).filter(x => x?.text || x?.url);
    const search = escAttr(`${s.title} ${s.summary || ""} ${(s.links || []).map(l => l.label).join(" ")} ${plain(body)}`.slice(0, 6000).toLowerCase());
    out += `            <article class="story" id="story-${s.id}" data-search="${search}"${langAttr(s.lang, lang)}>
                <h2>${escText(s.title)}</h2>
${meta ? `                <p class="story-meta story-ui"${ui}>${meta}</p>
` : ""}
${tags ? `                <p class="story-tags">${tags}</p>\n` : ""}${s.summary ? `                <p class="story-summary">${escText(s.summary)}</p>\n` : ""}                <div class="story-body">
${body.trim().split("\n").map(l => `                    ${l}`).join("\n")}
                </div>
${sources.length ? `                <h3 class="story-ui"${ui}>${U(site, "storySources", lang)}</h3>
                <ol class="story-sources">
${sources.map(x => `                    <li>${x.url && /^https?:\/\//i.test(x.url) ? `<a href="${escAttr(x.url)}" target="_blank" rel="noopener">${escText(x.text || x.url)}</a>` : escText(x.text)}</li>`).join("\n")}
                </ol>
` : ""}                <p class="story-top story-ui"${ui}><a href="#stories-list">${U(site, "storyTop", lang)} ↑</a></p>
            </article>
`;
  }
  return out + `        </section>
        <script src="js/resources.js" defer></script>
`;
}
const langAttr = (storyLang, lang) => {
  const l = LANG_OF[storyLang] || storyLang;
  return l && l !== lang ? ` lang="${l === "cn" ? "zh" : l === "tur" ? "tr" : l}" dir="${RTL.has(l) ? "rtl" : "ltr"}"` : "";
};
