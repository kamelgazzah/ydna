// Interface languages: French (reference), English, Arabic (right to left).
// Keys are the French texts themselves (gettext style): a missing translation shows the French text, never a raw key.
// Check missing translations with: npm run i18n:check
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./en.js";
import ar from "./ar.js";
import zh from "./zh.js";

export const LANGS = [
  { id: "fr", label: "Français", short: "FR", locale: "fr-FR", dir: "ltr" },
  { id: "en", label: "English", short: "EN", locale: "en-GB", dir: "ltr" },
  { id: "ar", label: "العربية", short: "ع", locale: "ar-TN", dir: "rtl" },
];
// V0.8.27: Chinese only for the Y-SNP tree (page /ysnp and its shared links); never the language of the account
export const YSNP_LANGS = [{ id: "zh", label: "中文", short: "中", locale: "zh-CN", dir: "ltr" }];
const ALL = [...LANGS, ...YSNP_LANGS];
export const YSNP_KEY = "ydna.lang.ysnp";
export const inYsnpPath = (p = location.pathname) => /^\/ysnp(\/|$)/.test(p);
const KEY = "ydna.lang";

function initialLang() {
  if (inYsnpPath()) {
    const q = new URLSearchParams(location.search).get("lang");
    if (q === "zh") localStorage.setItem(YSNP_KEY, "zh");
    if (localStorage.getItem(YSNP_KEY) === "zh") return "zh";
  }
  const saved = localStorage.getItem(KEY);
  if (LANGS.some(l => l.id === saved)) return saved;
  const nav = (navigator.languages || [navigator.language || ""]).map(s => String(s).slice(0, 2).toLowerCase());
  return nav.find(n => LANGS.some(l => l.id === n)) || "fr";
}

const apply = lng => {
  const l = ALL.find(x => x.id === lng) || LANGS[0];
  document.documentElement.lang = l.id;
  document.documentElement.dir = l.dir;
};

i18n.use(initReactI18next).init({
  resources: { fr: { translation: {} }, en: { translation: en }, ar: { translation: ar }, zh: { translation: { ...en, ...zh } } },   // zh: English where no Chinese
  lng: initialLang(),
  fallbackLng: false,          // missing key -> the key itself, i.e. the French text
  keySeparator: false,         // keys are sentences: "." and ":" are ordinary characters
  nsSeparator: false,
  interpolation: { escapeValue: false },   // React escapes already
  returnEmptyString: false,
});
apply(i18n.language);
i18n.on("languageChanged", lng => { if (LANGS.some(l => l.id === lng)) localStorage.setItem(KEY, lng); apply(lng); });
/** The language to come back to when leaving the Y-SNP tree in Chinese. */
export const baseLang = () => { const s = localStorage.getItem(KEY); return LANGS.some(l => l.id === s) ? s : "fr"; };

export const lang = () => i18n.language;
export const locale = () => (ALL.find(l => l.id === i18n.language) || LANGS[0]).locale;
export const isRtl = () => i18n.language === "ar";
/** Translation outside React components (API errors, helpers). */
export const tr = (key, vars) => i18n.t(key, vars);

// Public static site: same language when it exists
const STATIC_BASE = "https://kamelgazzah.github.io/dna/";
export const staticSite = () => STATIC_BASE + ({ fr: "index_fr.html", en: "index.html", ar: "index_ar.html", zh: "index_cn.html" }[i18n.language] || "index_fr.html");

export default i18n;
