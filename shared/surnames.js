// SmartDNA V0.9.5 — family names of Msaken: keys and search, the same in SmartDNA (server, administration) and on the
// public site (published as js/surnames-core.js with the files of the names). No dependency, runs in a browser and in Node.
//
// A name is found from any of its writings, in Arabic or in Latin letters:
//  - Arabic: short vowels and tatweel ignored, أ إ آ ٱ = ا, ة = ه, ى = ي, « عبد » glued to the next word, spaces ignored,
//    article « ال » at the start optional;
//  - Latin: case and accents ignored, spaces, hyphens and apostrophes ignored, usual equivalences of the transcriptions of
//    Tunisian names (ou / w / u, ch / sh, kh / k, q / k, dh / d, th / t, ph / f, y / i, doubled letters), article « el / al »
//    at the start optional.
// Ranking: the whole key, then the start of a key, then inside a key, then the consonants (« Mhamed » for « Mohamed »),
// then one or two letters different.

export const FORMAT = "smartdna-surnames";
export const FORMAT_VERSION = 1;

const AR_RE = /[\u0600-\u06FF]/;
export const isArabic = s => AR_RE.test(String(s || ""));

const FOLD_FROM = "أإآٱىة", FOLD_TO = "اااايه";
/** an Arabic writing reduced to its key */
export function arKey(s) {
  return String(s || "").normalize("NFKC").replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱىة]/g, c => FOLD_TO[FOLD_FROM.indexOf(c)])
    .replace(/[^\u0621-\u064A\s]/g, "").replace(/\s+/g, "");
}
/** a Latin writing reduced to its key */
export function latKey(s) {
  let k = String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "");
  k = k.replace(/ph/g, "f").replace(/sh|sch/g, "ch").replace(/kh/g, "k").replace(/dh/g, "d").replace(/th/g, "t")
    .replace(/q|ck|c(?!h)/g, "k").replace(/ou|oo|w/g, "u").replace(/ee|y/g, "i").replace(/(.)\1+/g, "$1");
  return k;
}
/** the key of a writing in its own script */
export const keyOf = s => (isArabic(s) ? arKey(s) : latKey(s));
/** the keys of a writing: the key, and without the article at the start (« الخياري » → « خياري », « El Gazzah » → « gazah ») */
export function keysOf(s) {
  const k = keyOf(s);
  if (!k) return [];
  const out = [k];
  if (isArabic(s)) { if (k.startsWith("ال") && k.length > 3) out.push(k.slice(2)); }
  else { const m = k.match(/^(el|al)(.{3,})$/); if (m) out.push(m[2]); }
  return out;
}
/** consonants only (the first letter kept): the vowels of the transcriptions vary (Mohamed, Mhamed, Muhammad) */
export function skeleton(k) {
  if (!k) return "";
  return isArabic(k) ? k[0] + k.slice(1).replace(/[اوي]/g, "") : k[0] + k.slice(1).replace(/[aeiou]/g, "");
}
/** every search key of a name from its writings (Arabic and Latin), without duplicates */
export function nameKeys(writings) {
  const set = new Set();
  for (const w of writings || []) for (const k of keysOf(w)) set.add(k);
  return [...set];
}

/** Levenshtein distance, given up above max (returns max + 1) */
export function distance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** the rank of a name for a typed text (lower is better), null when it does not match */
function rankOf(keys, skels, q, qs) {
  let r = null;
  const take = x => { if (r == null || x < r) r = x; };
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k === q) return 0;
    if (k.startsWith(q)) take(1 + (k.length - q.length) / 100);
    else if (q.length >= 2 && k.includes(q)) take(2);
    else if (qs.length >= 3 && skels[i] === qs) take(3);
    else if (qs.length >= 3 && skels[i].startsWith(qs) && q.length >= 4) take(3.5);
    else if (q.length >= 4) {
      const max = q.length >= 7 ? 2 : 1;
      let d = max + 1;   // the whole key, or its start (a name typed in part)
      for (let L = q.length - max; L <= q.length + max && d > 0; L++) if (L >= 3 && L <= k.length) d = Math.min(d, distance(q, L === k.length ? k : k.slice(0, L), max));
      if (d <= max) take(4 + d);
    }
  }
  return r;
}

/** prepares the names of the index for the search (once): their keys of the script typed and their consonants */
export function prepare(index) {
  for (const n of index?.names || []) {
    if (n._ar) continue;
    const ks = n.k || [];
    n._ar = ks.filter(isArabic); n._lat = ks.filter(k => !isArabic(k));
    n._sar = n._ar.map(skeleton); n._slat = n._lat.map(skeleton);
  }
  return index;
}

/** the names of the index matching a typed text, best first: [{ name, rank }] */
export function find(index, text, { limit = 20 } = {}) {
  prepare(index);
  const ar = isArabic(text);
  const qs = keysOf(text);
  if (!qs.length) return [];
  const out = [];
  for (const n of index.names) {
    const keys = ar ? n._ar : n._lat, skels = ar ? n._sar : n._slat;
    let best = null;
    for (const q of qs) { const r = rankOf(keys, skels, q, skeleton(q)); if (r != null && (best == null || r < best)) best = r; }
    if (best != null) out.push({ name: n, rank: best });
  }
  out.sort((a, b) => a.rank - b.rank || (b.name.f || 0) - (a.name.f || 0) || String(a.name.lat || a.name.ar).localeCompare(String(b.name.lat || b.name.ar)));
  return out.slice(0, limit);
}

/** a count shown rounded: fewer than 20, tens up to 1000, then two significant digits */
export function roundCount(n) {
  n = Math.round(Number(n) || 0);
  if (n < 20) return { lt: 20 };
  if (n < 1000) return { n: Math.round(n / 10) * 10 };
  const p = 10 ** (String(n).length - 2);
  return { n: Math.round(n / p) * p };
}

/** a slug for the address of a card: Latin letters, digits and hyphens */
export function slugOf(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}
