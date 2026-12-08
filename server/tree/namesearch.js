// V0.6.20 — search a person by the chain of names shown in the results: « محمد بن علي بن صالح », « Mohamed ben Ali
// ben Salah », mixed scripts, link words optional, a word may be begun only. Word 1 = first name, word 2 = father,
// word 3 = grandfather…; a remaining word may match the family name. Shared by the server (persons-search) and the
// browser (search bar of the family tree): pure functions, no imports.

/** Lower-case Latin without accents, Arabic without diacritics and with unified letters (أ إ آ ٱ → ا, ة → ه, ى → ي). */
export function searchKey(s) {
  return String(s || "")
    .normalize("NFKC").toLowerCase()
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
    .normalize("NFD").replace(/[̀-ͯ]/g, "");
}

const LINKS = new Set(["بن", "بنت", "ابن", "ابنه", "ben", "bent", "ibn", "bin", "bint"]);

/** "Mohamed ben Ali, Salah" → ["mohamed", "ali", "salah"] */
export function queryTokens(q) {
  return searchKey(q).split(/[\s,;.·/\\()«»"'-]+/).filter(w => w && !LINKS.has(w));
}

const compact = s => searchKey(s).replace(/[\s\-'’.]+/g, "");

/** Score of a word (or words glued together) against the variants of one level: 3 equal, 2 start, 1 inside, 0 no. */
function score(word, variants) {
  let best = 0;
  for (const v of variants) {
    const k = compact(v);
    if (!k) continue;
    const s = k === word ? 3 : k.startsWith(word) ? 2 : k.includes(word) ? 1 : 0;
    if (s > best) best = s;
  }
  return best;
}

/**
 * levels = [[first name variants], [father variants], [grandfather variants], …]; family = [family name variants].
 * Returns 0 (no match) or a score (higher = closer). Words go level by level; a name in two words (« عبد الله »,
 * « Abdel Kader ») may be typed with or without the space; the family name may be given at any point after word 1.
 */
export function matchChain(tokens, levels, family = []) {
  if (!tokens.length) return 0;
  let best = 0;
  const rec = (ti, lj, famUsed, acc) => {
    if (ti === tokens.length) { if (acc > best) best = acc; return; }
    for (let k = 1; k <= 3 && ti + k <= tokens.length; k++) {
      const word = tokens.slice(ti, ti + k).join("");
      if (lj < levels.length) {
        const s = score(word, levels[lj]);
        if (s) rec(ti + k, lj + 1, famUsed, acc + s);
      }
      if (!famUsed && lj > 0) {
        const s = score(word, family);
        if (s) rec(ti + k, lj, true, acc + s);
      }
    }
  };
  rec(0, 0, false, 0);
  return best;
}
