import MiniSearch from "minisearch";

// V0.6.12 — in-app help. Topics are Markdown files in docs/help/<lang>/*.md (one topic per file, "## " sections),
// with a small header: id, title, audience (all | member | contributor | admin), page (any | account | tree | ysnp |
// admin), order, keywords and questions (separated by " | "). They are bundled at build time and loaded on the first
// opening of the help. Search without AI: each "## " section is a document; the question is normalised (case,
// accents, Arabic letter forms), stripped of question words, reduced to light stems, expanded with synonyms, matched
// with typo tolerance and prefixes, and ranked (title, keywords and headings weigh more; the current page and the
// user's role count). Checked by scripts/help-check.mjs, required by npm run release.
const FILES = import.meta.glob("../../../docs/help/*/*.md", { query: "?raw", import: "default" });
export const HELP_LANGS = ["fr", "en", "ar"];

// ---------- text processing ----------
const ARABIC_MARKS = /[ً-ٰٟـ]/g;
export function normalise(s) {
  return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(ARABIC_MARKS, "").replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
    .replace(/[’`´]/g, "'");
}
const tokenise = s => normalise(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

const STOP = {
  fr: "a au aux avec ce ces cet cette comment combien d de des du dans elle en est et il je j la le les leur l lui ma me mes mon ne n ni nous on ou où par pas pour qu que quel quelle quels quelles qui quoi sa se ses si son sur ta te tes ton tu un une vos votre vous y faire fait peut puis peux veux voudrais savoir sont suis c s t m pourquoi quand moi".split(" "),
  en: "a an and are as at be by can could do does for from how i in is it its me my of on or the this that to what when where which who why will with you your would want get".split(" "),
  ar: "في من على الى إلى عن مع هل كيف لماذا متى اين أين ما ماذا هذا هذه ذلك التي الذي او أو ثم انا أنا هو هي كل قد لا لم لن ان أن إن يمكن يمكنني اريد أريد".split(" ").map(normalise),
};
const FR_ELISION = /^(l|d|j|qu|n|s|c|m|t)'/;
function stem(w, lang) {
  if (/\d/.test(w)) return w;                       // SNP and haplogroup names stay as they are
  if (lang === "fr") {
    w = w.replace(FR_ELISION, "");
    for (const suf of ["issements", "issement", "ations", "ation", "ements", "ement", "ments", "ment", "euses", "euse", "eurs", "eur", "ees", "ee", "es", "er", "ez", "e", "s", "x"])
      if (w.length - suf.length >= 4 && w.endsWith(suf)) return w.slice(0, -suf.length);
    return w;
  }
  if (lang === "en") {
    if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
    for (const suf of ["ing", "ed", "es", "s"]) if (w.length - suf.length >= 3 && w.endsWith(suf)) return w.slice(0, -suf.length);
    return w;
  }
  if (lang === "ar") {
    for (const pre of ["وال", "بال", "كال", "فال", "لل", "ال"]) if (w.length - pre.length >= 3 && w.startsWith(pre)) { w = w.slice(pre.length); break; }
    if (w.length >= 4 && /^[ايتن]/.test(w)) w = w.slice(1);             // verb forms: أحذف / يحذف / نحذف → حذف
    for (const suf of ["ات", "ون", "ين", "ها", "هم", "ه", "ا"]) if (w.length - suf.length >= 3 && w.endsWith(suf)) return w.slice(0, -suf.length);
    return w;
  }
  return w;
}
export const terms = (s, lang) => tokenise(s).filter(w => !STOP[lang]?.includes(w)).map(w => stem(w, lang)).filter(w => w.length > 1 || /\d/.test(w));

// Words people use for the same thing (expanded at search time, weighted a little less than the typed word)
const SYNONYMS = {
  fr: ["supprimer suppression effacer enlever retirer detruire", "ajouter creer nouveau nouvelle inserer", "modifier changer corriger editer mettre a jour",
       "chercher rechercher trouver recherche localiser", "voir vois voit voyez vu afficher affiche montrer visualiser", "imprimer impression poster exporter export",
       "ancetre aieul grand-pere arriere ascendant ancetres", "enfant fils fille enfants descendant", "epouse epoux mari femme conjoint mariage",
       "snp mutation marqueur", "branche clade haplogroupe noeud", "age date anciennete annees formation tmrca", "telephone mobile portable smartphone",
       "compte inscription inscrire enregistrer", "connexion connecter identifier login", "acces autoriser permission droit role", "lien parente cousin relation"],
  en: ["delete remove erase destroy", "add create new insert", "edit modify change correct update", "search find look locate", "see show display view",
       "print poster export", "ancestor grandfather forefather ancestors", "child son daughter children descendant", "wife husband spouse marriage married",
       "snp mutation marker", "branch clade haplogroup node", "age date years old formed tmrca", "phone mobile smartphone", "account sign register signup",
       "login sign signin connect", "access permission right role allow", "relationship related cousin kinship"],
  ar: ["حذف مسح ازاله سحب", "اضافه انشاء جديد اضف", "تعديل تغيير تصحيح تحديث", "بحث ابحث العثور ايجاد", "عرض اظهار رؤيه", "طباعه ملصق تصدير",
       "جد اجداد سلف اصول", "ابن بنت ابناء اولاد ذريه", "زوجه زوج زواج ازواج", "snp طفره طفرات واسم", "فرع فروع مجموعه", "عمر تاريخ سنوات تكون",
       "هاتف جوال محمول", "حساب تسجيل", "دخول", "وصول صلاحيه دور", "قرابه صله"],
};
const synIndex = {};
for (const lang of HELP_LANGS) {
  synIndex[lang] = new Map();
  for (const g of SYNONYMS[lang]) {
    const stems = [...new Set(tokenise(g).map(w => stem(w, lang)))];
    for (const s of stems) synIndex[lang].set(s, [...new Set([...(synIndex[lang].get(s) || []), ...stems])]);
  }
}

// ---------- Markdown topics ----------
const slug = s => normalise(s).replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
export function parseTopic(raw, lang, file) {
  const text = raw.replace(/\r\n/g, "\n");
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return null;
  const meta = {};
  for (const line of m[1].split("\n")) { const i = line.indexOf(":"); if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
  const list = v => String(v || "").split("|").map(x => x.trim()).filter(Boolean);
  const parts = ("\n" + m[2]).split(/\n## /).slice(1);
  return {
    id: meta.id, lang, file, title: meta.title, order: Number(meta.order) || 99,
    audience: meta.audience || "all", pages: list(String(meta.page || "any").replace(/\s+/g, "|")), keywords: list(meta.keywords), questions: list(meta.questions),
    sections: parts.map(p => { const nl = p.indexOf("\n"); const heading = (nl < 0 ? p : p.slice(0, nl)).trim(); return { heading, anchor: slug(heading), body: (nl < 0 ? "" : p.slice(nl + 1)).trim() }; }),
  };
}

const cache = new Map();
/** Topics of one language (French for a topic missing in that language) */
export async function loadTopics(lang) {
  if (cache.has(lang)) return cache.get(lang);
  const load = async l => (await Promise.all(Object.entries(FILES).filter(([p]) => p.includes(`/help/${l}/`)).map(async ([p, f]) => parseTopic(await f(), l, p)))).filter(Boolean);
  const own = await load(lang), fr = lang === "fr" ? own : await load("fr");
  const ids = new Set(own.map(t => t.id));
  const topics = [...own, ...fr.filter(t => !ids.has(t.id))].sort((a, b) => a.order - b.order);
  cache.set(lang, topics);
  return topics;
}

const LEVEL = { all: 0, member: 1, contributor: 2, admin: 3 };
/** Topics the user may read: visitor (all), signed-in member, contributor (has a Y-SNP tree), admin (everything) */
export const visible = (topics, level) => topics.filter(t => (LEVEL[t.audience] ?? 3) <= level);

// ---------- index and search ----------
const plain = md => md.replace(/\*\*|__|`/g, "").replace(/\\\*/g, "*").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/^[-*] /gm, "");

export function buildIndex(topics, lang) {
  const ms = new MiniSearch({
    fields: ["title", "keywords", "heading", "questions", "text"],
    storeFields: ["topic", "anchor"],
    tokenize: s => tokenise(s),
    processTerm: w => (STOP[lang]?.includes(w) ? null : stem(w, lang)),
    searchOptions: {
      boost: { title: 1.5, keywords: 1.2, heading: 3.5, questions: 2.5, text: 1 },
      prefix: t => t.length > 3, fuzzy: t => (t.length > 4 ? 0.25 : false),
      processTerm: w => w, tokenize: s => s.split(" "), combineWith: "OR",
    },
  });
  // Each suggested question goes to the section that shares the most words with it (not always the first one)
  const bag = s => new Set(terms(s, lang));
  ms.addAll(topics.flatMap(t => {
    const heads = t.sections.map(s => bag(s.heading));
    const words = t.sections.map(s => bag(plain(s.body)));
    const qs = t.sections.map(() => []);
    for (const q of t.questions) {
      const qw = [...bag(q)];
      let best = 0, bestN = -1;
      words.forEach((w, i) => { const n = qw.filter(x => w.has(x)).length + 3 * qw.filter(x => heads[i].has(x)).length; if (n > bestN) { best = i; bestN = n; } });
      qs[best].push(q);
    }
    return t.sections.map((s, i) => ({
      id: `${t.id}#${i}`, topic: t.id, anchor: s.anchor, title: t.title, keywords: t.keywords.join(" "), heading: s.heading,
      questions: qs[i].join(" "), text: plain(s.body),
    }));
  }));
  return ms;
}

/** At most one letter added, removed or changed (typos in a synonym: « efacer » → effacer) */
function near(a, b) {
  if (a === b) return true;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}

/** Results for a question: [{ topic, section, score, matched }] — the current page and the role weigh in */
export function search(ms, topics, question, lang, page) {
  const typed = [...new Set(terms(question, lang))];
  if (!typed.length) return [];
  const syn = new Set();
  const dict = synIndex[lang] || new Map();
  const synOf = t => dict.get(t) || (t.length >= 4 ? [...dict.keys()].find(k => Math.abs(k.length - t.length) <= 1 && near(k, t)) : null);
  const synsOf = new Map(typed.map(t => { const k = synOf(t); return [t, (typeof k === "string" ? dict.get(k) : k) || []]; }));
  const expanded = typed.flatMap(t => { const s = synsOf.get(t); s.forEach(x => x !== t && syn.add(x)); return [t, ...s]; });
  const queries = [...new Set(expanded)];
  const res = ms.search(queries.join(" "), { boostTerm: term => (syn.has(term) && !typed.includes(term) ? 0.6 : 1) });
  const byId = new Map(topics.map(t => [t.id, t]));
  const out = [];
  for (const r of res) {
    const topic = byId.get(r.topic);
    if (!topic) continue;
    const section = topic.sections.find(s => s.anchor === r.anchor);
    const coverage = typed.filter(t => Object.keys(r.match).some(m => m.startsWith(t.slice(0, Math.max(3, t.length - 1))))).length / typed.length;
    const onPage = topic.pages.includes(page) || topic.pages.includes("any") ? 1.2 : 1;
    // A section whose heading says what was asked comes first (« supprimer une branche » → « Supprimer une branche »)
    const head = new Set(terms(section.heading, lang));
    const inHead = typed.filter(t => [...head].some(h => near(h, t) || synsOf.get(t).includes(h))).length / typed.length;
    out.push({ topic, section, score: r.score * onPage * (0.3 + coverage) ** 2 * (1 + inHead), matched: Object.keys(r.match) });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 8);
}

/** A short extract of the section around the words found, with <mark> on them (HTML-escaped) */
export function snippet(section, matched, lang, size = 170) {
  const text = plain(section.body).replace(/\s+/g, " ");
  const words = text.split(" ");
  const hit = w => { const s = stem(normalise(w).replace(/[^\p{L}\p{N}]/gu, ""), lang); return s && matched.some(m => s.startsWith(m.slice(0, Math.max(3, m.length - 1))) || m.startsWith(s) && s.length > 3); };
  let best = 0, bestScore = -1;
  for (let i = 0; i < words.length; i++) { const sc = words.slice(i, i + 22).filter(hit).length; if (sc > bestScore) { best = i; bestScore = sc; } }
  let start = Math.max(0, best - 4), piece = words.slice(start, start + 28);
  let html = piece.map(w => (hit(w) ? `<mark>${esc(w)}</mark>` : esc(w))).join(" ");
  if (start > 0) html = "… " + html;
  if (start + 28 < words.length) html += " …";
  return html;
}

// ---------- Markdown → HTML (only what the help files use; text is escaped first) ----------
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const inline = s => esc(s).replace(/\\\*/g, "&#42;").replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
  .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
export function mdToHtml(md) {
  const out = [];
  let list = null, tag = "ul";                       // V0.8.11: « 1. » lines make a numbered list (steps)
  const close = () => { if (list) out.push(`<${tag}>${list.join("")}</${tag}>`); list = null; };
  for (const line of md.split("\n")) {
    const li = line.match(/^\s*[-*] (.*)$/), ol = line.match(/^\s*\d+\. (.*)$/);
    if (li || ol) {
      const want = ol ? "ol" : "ul";
      if (list && tag !== want) close();
      tag = want; (list ||= []).push(`<li>${inline((li || ol)[1])}</li>`); continue;
    }
    close();
    if (line.trim()) out.push(`<p>${inline(line.trim())}</p>`);
  }
  close();
  return out.join("");
}

export async function helpRevision() {
  const f = import.meta.glob("../../../docs/help/revision.txt", { query: "?raw", import: "default" });
  const load = Object.values(f)[0];
  return load ? String(await load()).trim() : "";
}
