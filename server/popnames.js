import { pool } from "./db.js";
import { transliterate, fromDictionary, reverseDictionary, latinKey, cleanArabic } from "./tree/translit.js";

// V0.8.56 — names of the population list: script of each cell (Arabic, Latin, mixed, empty), Arabic → Latin
// transliteration (cells in Arabic only), Arabic spellings proposed for the cells still in Latin (dictionaries only,
// never a letter-by-letter guess), and the family trees where a person may already be.
export const NAME_FIELDS = [
  { key: "first", col: "first_name", lat: "first_lat" },
  { key: "father", col: "father", lat: "father_lat" },
  { key: "grandfather", col: "grandfather", lat: "grandfather_lat" },
  { key: "family", col: "family", lat: "family_lat" },
  { key: "clan", col: "clan", lat: "clan_lat" },
];
// family names (the family and the wider family, « grande famille »): written as a man's name, « al » left optional
export const isFamily = k => k === "family" || k === "clan";
const AR = /[؀-ۿ]/, LAT = /[A-Za-zÀ-ɏ]/;
export function script(s) {
  const v = String(s || "").trim();
  if (!v) return "empty";
  const a = AR.test(v), l = LAT.test(v);
  return a && l ? "mixed" : a ? "ar" : l ? "lat" : "other";
}
// cells to write again in Arabic: Latin letters in them (SQL, for the filter and the counts)
export const LATIN_SQL = c => `${c} ~ '[A-Za-z\\u00C0-\\u024F]'`;

// Arabic key: same folding as the search (hamza forms, ta marbuta, alif maqsura, short vowels, tatweel), no spaces
export const arKey = s => cleanArabic(s).replace(/[ً-ٰٟ]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه")
  .replace(/ى/g, "ي").replace(/\s+/g, "");
// V0.8.69: titles before a name (الحاج, الشيخ, السيد…) are not part of it when names are compared
const AR_TITLES = new Set(["الحاج", "الحاجه", "حاج", "حاجه", "الحج", "الشيخ", "شيخ", "السيد", "سيد", "سي", "المرحوم", "المرحومه", "الفقيه", "فقيه"].map(w => arKey(w)));
const LAT_TITLES = ["el hajja", "el haja", "el hadja", "el hajj", "el hadj", "el haj", "hajja", "hadja", "hajj", "hadj", "haj", "cheikh", "cheik", "sheikh", "si", "feu", "el fekih"];
/** { name without its leading titles, titled: true when one was dropped } — at least one word kept */
export function untitle(v) {
  let w = String(v ?? "").normalize("NFKC").trim().split(/\s+/).filter(Boolean), titled = false;
  for (;;) {
    if (w.length < 2) break;
    if (AR_TITLES.has(arKey(w[0]))) { w = w.slice(1); titled = true; continue; }
    const low = w.map(x => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, ""));
    const t = LAT_TITLES.find(x => { const n = x.split(" ").length; return n < w.length && low.slice(0, n).join(" ") === x; });
    if (!t) break;
    w = w.slice(t.split(" ").length); titled = true;
  }
  return { name: w.join(" "), titled };
}
/** « محمد بن علي بن صالح » → [محمد, علي, صالح]; without « بن », one name per word (« عبد … » kept with the next word) */
function names(text) {
  const w = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (w.some(x => /^(بن|ابن|بنت|ben|bent|ibn)$/i.test(x))) return w.join(" ").split(/\s+(?:بن|ابن|بنت|ben|bent|ibn)\s+/i).map(x => x.trim()).filter(Boolean);
  const out = [];
  for (let i = 0; i < w.length; i++) out.push(/^(عبد|abd|abdel|abdul)$/i.test(w[i]) && w[i + 1] ? `${w[i]} ${w[++i]}` : w[i]);
  return out;
}
/** keys of a name for the comparisons: [Arabic key, Latin key], its titles left out; titles left out */
const keysOf = (ar, lat) => {
  const a = untitle(ar), l = untitle(lat);
  return { k: [arKey(a.name), latinKey(l.name)], titled: a.titled || l.titled };
};
export const noAl = k => (k.startsWith("ال") && k.length > 3 ? k.slice(2) : k);
export const latNoEl = k => k.replace(/^(el|al|ben|ibn)(?=[a-z]{3,})/, "");

/** Rules kept by the admin (a name written by hand, Arabic ↔ Latin): used first, in both directions */
export async function rules() {
  const rows = (await pool.query(`SELECT ar, lat FROM pop.name_rule ORDER BY updated_at`)).rows;
  const toLat = new Map(), toAr = new Map();
  for (const r of rows) { toLat.set(arKey(r.ar), r.lat); toAr.set(latinKey(r.lat), r.ar); }   // the latest rule wins
  return { toLat, toAr };
}

/** Latin of an Arabic name with the rules: the whole name, else word by word (the other words as usual), else null */
function byRules(v, gender, toLat) {
  const whole = toLat.get(arKey(v));
  if (whole) return whole;
  const words = cleanArabic(v).split(" ");
  if (words.length < 2 || !words.some(w => toLat.has(arKey(w)))) return null;
  return words.map(w => toLat.get(arKey(w)) || transliterate(w, gender)).join(" ");
}

/** Latin of one Arabic name typed by the admin: the rules first, then the usual transliteration */
export async function latinOf(v, gender) {
  if (script(v) !== "ar") return null;
  const { toLat } = await rules();
  return byRules(v, gender, toLat) || transliterate(v, gender) || null;
}

/** Spellings validated in the trees (Latin written or corrected by hand): Arabic key → Latin, Latin key → Arabic */
async function treePairs() {
  const rows = (await pool.query(`
    SELECT first_name_ar AS ar, first_name_lat AS lat FROM tree.person WHERE NOT name_lat_auto AND first_name_ar <> '' AND first_name_lat <> ''
    UNION ALL SELECT family_name_ar, family_name_lat FROM tree.person WHERE family_name_ar <> '' AND family_name_lat <> ''
    UNION ALL SELECT name_ar, name_lat FROM tree.family WHERE name_ar <> '' AND name_lat <> ''`)).rows;
  const count = new Map();
  for (const r of rows) {
    if (script(r.ar) !== "ar" || script(r.lat) !== "lat") continue;
    const k = `${arKey(r.ar)}\t${r.lat.trim()}`;
    count.set(k, (count.get(k) || 0) + 1);
  }
  const toLat = new Map(), toAr = new Map(), best = new Map();
  for (const [k, n] of count) {
    const [a, lat] = k.split("\t");
    if ((best.get(a) || 0) < n) { best.set(a, n); toLat.set(a, lat); }
    const lk = latinKey(lat);
    if (lk && !toAr.has(lk)) toAr.set(lk, a);
  }
  // Arabic shown with its ordinary spelling: the first one met for the key
  const spelled = new Map();
  for (const r of rows) { const a = arKey(r.ar); if (!spelled.has(a)) spelled.set(a, cleanArabic(r.ar)); }
  for (const [lk, a] of toAr) toAr.set(lk, spelled.get(a) || a);
  return { toLat, toAr };
}

/** Latin of every Arabic cell (persons whose Latin was corrected by hand are left as they are) */
export async function transliterateAll() {
  const [{ toLat }, kept] = [await treePairs(), await rules()];
  const rows = (await pool.query(`SELECT id, gender, ${NAME_FIELDS.map(f => `${f.col}, ${f.lat}`).join(", ")}
    FROM pop.person WHERE NOT lat_edited`)).rows;
  const stats = { persons: rows.length, cells: 0, rules: 0, dictionary: 0, trees: 0, letters: 0, latin: 0, empty: 0 };
  const upd = NAME_FIELDS.map(() => []), ids = [];
  const memo = new Map();
  for (const r of rows) {
    ids.push(r.id);
    NAME_FIELDS.forEach((f, i) => {
      const v = r[f.col], sc = script(v);
      if (sc !== "ar") { upd[i].push(null); if (sc === "empty") stats.empty++; else stats.latin++; return; }
      stats.cells++;
      const mk = `${isFamily(f.key) ? "F" : r.gender || ""}|${v}`;
      let hit = memo.get(mk);
      if (!hit) {
        const k = arKey(v), g = f.key === "first" ? r.gender : "M";
        const ruled = byRules(v, g, kept.toLat);
        const learned = isFamily(f.key) ? toLat.get(k) || toLat.get(noAl(k)) : toLat.get(k);
        hit = ruled ? [ruled, "rules"] : learned ? [learned, "trees"] : [transliterate(v, f.key === "first" ? r.gender : "M"), fromDictionary(v) ? "dictionary" : "letters"];
        memo.set(mk, hit);
      }
      stats[hit[1]]++;
      upd[i].push(hit[0] || null);
    });
  }
  for (let i = 0; i < ids.length; i += 5000) {
    const sl = a => a.slice(i, i + 5000);
    await pool.query(`UPDATE pop.person p SET ${NAME_FIELDS.map((f, j) => `${f.lat} = u.l${j}`).join(", ")}
      FROM unnest($1::int[], ${NAME_FIELDS.map((_, j) => `$${j + 2}::text[]`).join(", ")}) AS u(id, ${NAME_FIELDS.map((_, j) => `l${j}`).join(", ")}) WHERE p.id = u.id`,
      [sl(ids), ...upd.map(sl)]);
  }
  return stats;
}

/** Arabic proposed for a cell in Latin or mixed: each Latin word must be in a dictionary, else nothing is proposed */
function proposeArabic(value, dict) {
  const words = String(value || "").trim().split(/[\s-]+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (AR.test(w) && !LAT.test(w)) { out.push(w); continue; }
    const two = i + 1 < words.length ? dict.get(latinKey(w + words[i + 1])) : null;
    if (two) { out.push(two); i++; continue; }
    let a = dict.get(latinKey(w));
    if (!a && /^(el|al)$/i.test(w) && i + 1 < words.length) { const n = dict.get(latinKey(words[i + 1])); if (n) { a = n.startsWith("ال") ? n : "ال" + n; i++; } }
    if (!a && /^(ben|bin|ibn)$/i.test(w)) a = "بن";
    if (!a) return null;
    out.push(a);
  }
  return out.length ? out.join(" ") : null;
}

/** The cells still to write in Arabic, with a proposal when the dictionaries know every word */
export async function toArabicList({ page = 1, size = 50, field = "" } = {}) {
  const [{ toAr }, rev, kept] = [await treePairs(), reverseDictionary(), await rules()];
  const dict = new Map([...rev, ...toAr, ...kept.toAr]);   // the rules kept by the admin come last: they win
  const fields = NAME_FIELDS.filter(f => !field || f.key === field);
  const rows = (await pool.query(`SELECT src_id AS "srcId", full_name AS "fullName", ${fields.map(f => f.col).join(", ")} FROM pop.person
    WHERE ${fields.map(f => LATIN_SQL(f.col)).join(" OR ")} ORDER BY src_id`)).rows;
  const items = [];
  for (let i = 0; i < rows.length; i++) {
    if (i % 20_000 === 19_999) await new Promise(r => setImmediate(r));   // V0.9.8: the other requests go on meanwhile
    const r = rows[i];
    for (const f of fields) {
      if (!LAT.test(r[f.col] || "")) continue;
      items.push({ srcId: r.srcId, fullName: r.fullName, field: f.key, value: r[f.col], proposal: proposeArabic(r[f.col], dict) });
    }
  }
  const withProposal = items.filter(x => x.proposal).length;
  return { total: items.length, withProposal, page, size, items: items.slice((page - 1) * size, page * size),
    proposals: page === "all" ? items.filter(x => x.proposal) : undefined };
}

// ---------- family trees where a person may already be ----------
let cache = null;
async function treeIndex() {
  if (cache && Date.now() - cache.at < 60_000) return cache;
  const fams = (await pool.query(`SELECT f.id, f.slug, f.name_ar, f.name_lat FROM tree.family f`)).rows;
  // several trees may carry the same family name: each name keeps the list of its trees
  const byName = new Map();
  const put = (k, f) => { const l = byName.get(k) || byName.set(k, []).get(k); if (!l.includes(f)) l.push(f); };
  for (const f of fams) {
    for (const k of new Set([f.name_ar && arKey(f.name_ar), f.name_ar && noAl(arKey(f.name_ar))])) if (k) put(`a:${k}`, f);
    for (const k of new Set([f.name_lat && latinKey(f.name_lat), f.name_lat && latNoEl(latinKey(f.name_lat))])) if (k) put(`l:${k}`, f);
  }
  const persons = (await pool.query(`
    SELECT fp.family_id, p.id, p.first_name_ar, p.first_name_lat, p.family_name_ar, p.family_name_lat, p.gender, p.living, p.birth_year, p.death_year,
           fa.first_name_ar AS fa_first_ar, fa.first_name_lat AS fa_first_lat, p.father_name_ar AS fa_text_ar, p.father_name_lat AS fa_text_lat,
           gf.first_name_ar AS gf_ar, gf.first_name_lat AS gf_lat
      FROM tree.family_person fp JOIN tree.person p ON p.id = fp.person_id
      LEFT JOIN tree.person fa ON fa.id = p.father_id LEFT JOIN tree.person gf ON gf.id = fa.father_id`)).rows;
  const byFamily = new Map();
  for (const p of persons) {
    const l = byFamily.get(p.family_id) || byFamily.set(p.family_id, []).get(p.family_id);
    // V0.8.69: titles left out; a father known only as text (« الحاج محمد بن علي »): its first name, then the grandfather after it
    const text = untitle(p.fa_text_ar || ""), textLat = untitle(p.fa_text_lat || "");
    const strip = w => untitle(w).name;
    const textWords = names(text.name), latWords = names(textLat.name);
    const pick = (parts, i) => (parts[i] ? strip(parts[i]) : "");
    p.fa_ar = p.fa_first_ar || pick(textWords, 0); p.fa_lat = p.fa_first_lat || pick(latWords, 0);
    if (!p.gf_ar && !p.fa_first_ar) p.gf_ar = pick(textWords, 1);
    if (!p.gf_lat && !p.fa_first_lat) p.gf_lat = pick(latWords, 1);
    const fi = keysOf(p.first_name_ar, p.first_name_lat), fa = keysOf(p.fa_ar, p.fa_lat), gr = keysOf(p.gf_ar, p.gf_lat);
    l.push({ id: p.id, first: fi.k, father: fa.k, grand: gr.k, soft: { first: soft2(fi.k), father: soft2(fa.k), grand: soft2(gr.k) }, titled: fi.titled || fa.titled || gr.titled || text.titled,
      fam: [p.family_name_ar ? noAl(arKey(p.family_name_ar)) : "", p.family_name_lat ? latNoEl(latinKey(p.family_name_lat)) : ""],
      // V0.8.63: what the admin compares before linking a population line to this person
      show: { firstAr: p.first_name_ar, firstLat: p.first_name_lat, fatherAr: p.fa_ar, fatherLat: p.fa_lat, grandAr: p.gf_ar, grandLat: p.gf_lat,
        familyAr: p.family_name_ar, familyLat: p.family_name_lat, gender: p.gender, living: p.living, birthYear: p.birth_year, deathYear: p.death_year } });
  }
  // V0.8.65: the tree names, to find a tree whose name is close to a family name (typing error)
  const trees = fams.map(f => ({ ...f, ka: f.name_ar ? noAl(arKey(f.name_ar)) : "", kl: f.name_lat ? latNoEl(latinKey(f.name_lat)) : "" }));
  cache = { at: Date.now(), byName, byFamily, trees };
  return cache;
}
export const forgetTrees = () => { cache = null; };

const same = (a, b) => Boolean((a[0] && a[0] === b[0]) || (a[1] && a[1] === b[1]));

/** For each person: { level: "found" | "probable" | "tree" | "none", slug, tree, personId } */
export async function treeStatus(rows) {
  const { byName, byFamily } = await treeIndex();
  return rows.map(r => {
    const ka = r.family && arKey(r.family), kl = latinKey(r.familyLat || r.family_lat);
    const fams = [...new Set([`a:${ka}`, `a:${noAl(ka || "")}`, `l:${kl}`, `l:${latNoEl(kl || "")}`]
      .filter(k => k.length > 2).flatMap(k => byName.get(k) || []))];
    if (!fams.length) return { level: "none" };
    const me = { first: keysOf(r.first || r.first_name, r.firstLat || r.first_lat).k,
      father: keysOf(r.father, r.fatherLat || r.father_lat).k, grand: keysOf(r.grandfather, r.grandfatherLat || r.grandfather_lat).k };
    let level = "tree", personId = null, fam = fams[0];
    search: for (const f of fams) for (const p of byFamily.get(f.id) || []) {
      if (!same(me.first, p.first) || !same(me.father, p.father)) continue;
      if ((me.grand[0] || me.grand[1]) && same(me.grand, p.grand)) { level = "found"; personId = p.id; fam = f; break search; }
      if (level !== "probable") { level = "probable"; personId = p.id; fam = f; }
    }
    return { level, slug: fam.slug, tree: fam.name_lat || fam.name_ar || fam.slug, personId };
  });
}

// ---------- V0.8.63 — population lines already in a family tree: candidates to link (never a new person) ----------
// V0.8.65: names compared with some tolerance for typing errors: letters often confused, spaces, a doubled letter,
// and one letter of difference for names of 5 letters or more (short names such as محمد / محمود stay apart)
const AR_SOFT = { "ث": "ت", "ذ": "د", "ص": "س", "ظ": "ض", "ز": "د", "ح": "ه", "ق": "ك" };
export const softAr = k => String(k || "").replace(/[ثذصظزحق]/g, c => AR_SOFT[c]).replace(/(.)\1+/g, "$1");
export const softLat = k => String(k || "").replace(/ou/g, "u").replace(/ch/g, "sh").replace(/y/g, "i").replace(/(.)\1+/g, "$1");
function lev1(a, b) {   // at most one letter added, missing or changed
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, d = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++d > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return d + (a.length - i) + (b.length - j) <= 1;
}
export const nearKey = (a, b, soft) => {
  if (!a || !b) return false;
  const x = soft(a), y = soft(b);
  return x === y || (Math.min(x.length, y.length) >= 5 && lev1(x, y));
};
/** "exact" (the same name, ways of writing aside), "close" (typing error possible) or "" ; a = [arKey, latinKey] */
const cmp = (a, b) => (same(a, b) ? "exact" : nearKey(a[0], b[0], softAr) || nearKey(a[1], b[1], softLat) ? "close" : "");
// V0.9.8 — the same comparison with the soft forms made once (a line against every person of a tree: the soft forms were
// made again for each pair, 80 % of the time of the links to validate)
const soft2 = k => [k[0] ? softAr(k[0]) : "", k[1] ? softLat(k[1]) : ""];
const nearSoft = (a, b, x, y) => Boolean(a && b) && (x === y || (Math.min(x.length, y.length) >= 5 && lev1(x, y)));
const cmpSoft = (a, as, b, bs) => (same(a, b) ? "exact" : nearSoft(a[0], b[0], as[0], bs[0]) || nearSoft(a[1], b[1], as[1], bs[1]) ? "close" : "");
const knownBoth = (a, b) => Boolean((a[0] || a[1]) && (b[0] || b[1]));
/** For each line: the persons of the trees with the same (or a close) first name, father and family name; at least two of
 *  the three exact, a close one marked « ~ »; the grandfather agreeing when both sides know it; sex never contradicting;
 *  issues (death) noted, never hidden */
export async function linkCandidates(rows) {
  const { byName, byFamily, trees } = await treeIndex();
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    if (i % 250 === 249) await new Promise(r => setImmediate(r));   // V0.9.8: the other requests go on meanwhile
    out.push(linkCandidatesOf(rows[i], byName, byFamily, trees));
  }
  return out;
}
function linkCandidatesOf(r, byName, byFamily, trees) {
  {
    const ka = r.family && arKey(r.family), kl = latinKey(r.familyLat || r.family_lat);
    const exactFams = [...new Set([`a:${ka}`, `a:${noAl(ka || "")}`, `l:${kl}`, `l:${latNoEl(kl || "")}`]
      .filter(k => k.length > 2).flatMap(k => byName.get(k) || []))];
    const exactIds = new Set(exactFams.map(f => f.id));
    const fa = ka ? noAl(ka) : "", fl = kl ? latNoEl(kl) : "";
    const closeFams = trees.filter(f => !exactIds.has(f.id) && (nearKey(fa, f.ka, softAr) || nearKey(fl, f.kl, softLat)));
    const k1 = keysOf(r.first, r.firstLat), k2 = keysOf(r.father, r.fatherLat), k3 = keysOf(r.grandfather, r.grandfatherLat);
    const me = { first: k1.k, father: k2.k, grand: k3.k }, ms = { first: soft2(k1.k), father: soft2(k2.k), grand: soft2(k3.k) };
    const meTitled = k1.titled || k2.titled || k3.titled;
    const popDeath = r.deathDate ? Number(String(r.deathDate).slice(0, 4)) || null : null;
    const seen = new Map();
    for (const [f, famLevel] of [...exactFams.map(f => [f, "exact"]), ...closeFams.map(f => [f, "close"])]) for (const p of byFamily.get(f.id) || []) {
      if (seen.has(p.id)) continue;
      const lv = { first: cmpSoft(me.first, ms.first, p.first, p.soft.first), father: cmpSoft(me.father, ms.father, p.father, p.soft.father), family: famLevel };
      if (!lv.first || !lv.father) continue;
      if (!Object.values(lv).includes("exact")) continue;   // V0.8.69: one of first name, father, family name exact at least
      const bothGrand = knownBoth(me.grand, p.grand);
      const g = bothGrand ? cmpSoft(me.grand, ms.grand, p.grand, p.soft.grand) : "";
      if (bothGrand && !g) continue;   // another grandfather: another person
      const close = [...Object.keys(lv).filter(k => lv[k] === "close"), ...(g === "close" ? ["grandfather"] : [])];
      if (r.gender && p.show.gender && r.gender !== p.show.gender) continue;
      const issues = [];
      if (popDeath && p.show.living === "living") issues.push("living");
      if (popDeath && p.show.deathYear && popDeath !== p.show.deathYear) issues.push("deathYear");
      // V0.8.69: two close names or more: « to check », never ticked
      const level = close.length > 1 ? "far" : close.length ? "close" : bothGrand ? "found" : "probable";
      seen.set(p.id, { id: p.id, level, close, titled: meTitled || p.titled, slug: f.slug, tree: f.name_lat || f.name_ar || f.slug, issues, ...p.show });
    }
    const rank = { found: 0, probable: 1, close: 2, far: 3 };
    return [...seen.values()].sort((a, b) => rank[a.level] - rank[b.level] || a.id - b.id);
  }
}

/** V0.8.69 — the persons of the trees for the names typed by the admin (each one exact or close, titles left out) */
export async function searchTreePersons(q) {
  const { byFamily, trees } = await treeIndex();
  const tree = new Map(trees.map(f => [f.id, f]));
  const want = { first: keysOf(q.first, q.first).k, father: keysOf(q.father, q.father).k, grand: keysOf(q.grandfather, q.grandfather).k,
    fam: [q.family ? noAl(arKey(q.family)) : "", q.family ? latNoEl(latinKey(q.family)) : ""] };
  const asked = Object.keys(want).filter(k => want[k][0] || want[k][1]);
  const seen = new Map();
  for (const [fid, ps] of byFamily) for (const p of ps) {
    if (seen.has(p.id)) continue;
    const close = [];
    let ok = true;
    for (const k of asked) {
      const lv = cmp(want[k], p[k]);
      if (!lv) { ok = false; break; }
      if (lv === "close") close.push({ first: "first", father: "father", grand: "grandfather", fam: "family" }[k]);
    }
    if (!ok) continue;
    const f = tree.get(fid);
    seen.set(p.id, { id: p.id, level: close.length > 1 ? "far" : close.length ? "close" : "probable", close, titled: p.titled,
      slug: f.slug, tree: f.name_lat || f.name_ar || f.slug, issues: [], ...p.show });
  }
  const all = [...seen.values()].sort((a, b) => a.close.length - b.close.length || a.id - b.id);
  return { cands: all.slice(0, 30), total: all.length };
}

// V0.8.67 — trees of the same (or a close) name: used in Population and in Administration → Arbres
export const treeKey = s => noAl(arKey(String(s || "")).replace(/\s+/g, ""));
export const latKey = s => latNoEl(String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, ""));
/** trees of the same name (exact) or of a close name (typing error possible) */
export const similarTrees = (trees, nameAr, nameLat) => trees.map(f => {
  const a = treeKey(nameAr), fa = treeKey(f.nameAr), l = latKey(nameLat), fl = latKey(f.nameLat);
  const level = (a && a === fa) || (l && l === fl) ? "exact" : (a && fa && nearKey(a, fa, softAr)) || (l && fl && nearKey(l, fl, softLat)) ? "close" : "";
  return level && { slug: f.slug, nameAr: f.nameAr, nameLat: f.nameLat, persons: f.persons, level };
}).filter(Boolean).sort((x, y) => (x.level === "exact" ? 0 : 1) - (y.level === "exact" ? 0 : 1));
