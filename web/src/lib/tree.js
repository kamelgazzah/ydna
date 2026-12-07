// Helpers for the family-tree page (pure functions, no React).
import { tr } from "../i18n/index.js";

/** Build lookup structures from the flat list of persons returned by the API. */
export function buildTree(persons) {
  const byId = new Map(persons.map(p => [p.id, p]));
  const children = new Map();
  for (const p of persons) {
    if (p.fatherId != null && byId.has(p.fatherId)) {
      if (!children.has(p.fatherId)) children.set(p.fatherId, []);
      children.get(p.fatherId).push(p);
    }
  }
  // brothers and sisters: order chosen by the admin (V0.5.5), otherwise import order (id)
  const rank = p => (p.order == null ? Infinity : p.order);
  for (const list of children.values()) list.sort((a, b) => rank(a) - rank(b) || a.id - b.id);
  const roots = persons.filter(p => p.fatherId == null || !byId.has(p.fatherId));
  // Descendant counts (iterative post-order: depth can reach ~25+, no recursion limits involved anyway)
  const desc = new Map();
  const order = [];
  const stack = [...roots];
  while (stack.length) { const p = stack.pop(); order.push(p); for (const c of children.get(p.id) || []) stack.push(c); }
  for (let i = order.length - 1; i >= 0; i--) {
    const p = order[i];
    desc.set(p.id, (children.get(p.id) || []).reduce((n, c) => n + 1 + (desc.get(c.id) || 0), 0));
  }
  roots.sort((a, b) => (desc.get(b.id) || 0) - (desc.get(a.id) || 0));
  const main = roots.filter((r, i) => i === 0 || (desc.get(r.id) || 0) > 0);
  const loose = roots.filter(r => !main.includes(r));
  return { byId, children, roots: main, loose, desc };
}

export function ancestors(byId, p) {
  const out = [];
  let cur = p, guard = 0;
  while (cur && cur.fatherId != null && byId.has(cur.fatherId) && guard++ < 500) { cur = byId.get(cur.fatherId); out.push(cur); }
  return out;
}

export const MASKED = { ar: "شخص على قيد الحياة", lat: "Personne vivante" };

export function nameOf(p, script) {
  if (!p) return "";
  if (p.masked) return script === "ar" ? MASKED.ar : tr(MASKED.lat);
  return script === "ar" ? p.nameAr || p.nameLat || "?" : p.nameLat || p.nameAr || "?";
}

/** "محمد بن أحمد بن علي" / "Mohamed ben Ahmed ben Ali" (up to `depth` ancestors). */
export function lineage(byId, p, script, depth = 6) {
  const chain = [p, ...ancestors(byId, p)];
  const shown = chain.slice(0, depth + 1);
  const parts = shown.map((x, i) => {
    const n = nameOf(x, script);
    if (i === 0) return n;
    const prev = shown[i - 1];
    const link = script === "ar" ? (prev.gender === "F" ? "بنت" : "بن") : (prev.gender === "F" ? "bent" : "ben");
    return `${link} ${n}`;
  });
  return parts.join(" ") + (chain.length > shown.length ? " …" : "");
}

/** Search key: lower-case Latin, Arabic without diacritics and with unified letters. */
export function searchKey(s) {
  return String(s || "")
    .normalize("NFKC").toLowerCase()
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
    .normalize("NFD").replace(/[̀-ͯ]/g, "");
}
