// V0.8.103 — the same folding as the server (server/population.js fold): shadda and short vowels, tatweel, forms of alif,
// ى / ي, ة / ه, accents and case set aside. Used to compare names and to narrow name suggestions in the page.
const FROM = "أإآٱىة", TO = "اااايه";
export const fold = s => String(s || "").normalize("NFKC").replace(/[\u064B-\u065F\u0670\u0640]/g, "")
  .replace(/[أإآٱىة]/g, c => TO[FROM.indexOf(c)]).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** two writings of one name (« القزّاح » and « القزاح ») */
export const sameName = (a, b) => Boolean(a) && Boolean(b) && fold(String(a).trim()) === fold(String(b).trim());
