// Helpers for the family-tree page (pure functions, no React).
import { tr } from "../i18n/index.js";

/**
 * Build lookup structures from the flat list of persons returned by the API.
 * V0.6.4: `marriages` and `extra` (persons usable as spouses / mothers but not part of this tree: spouses from
 * elsewhere, or the whole family when the tree is partial) give `spouses` (id → [{ marriage, person }]) and `all`.
 */
export function buildTree(persons, { marriages = [], extra = [] } = {}) {
  const byId = new Map(persons.map(p => [p.id, p]));
  const all = new Map([...extra.map(p => [p.id, p]), ...byId]);
  const spouses = new Map();
  const rankM = m => [m.order ?? 99, m.year ?? 9999, m.id];
  const sorted = [...marriages].sort((a, b) => { const x = rankM(a), y = rankM(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; });
  for (const m of sorted) {
    const h = all.get(m.husbandId), w = all.get(m.wifeId);
    if (!h || !w) continue;
    (spouses.get(h.id) || spouses.set(h.id, []).get(h.id)).push({ marriage: m, person: w });
    (spouses.get(w.id) || spouses.set(w.id, []).get(w.id)).push({ marriage: m, person: h });
  }
  // a spouse without a father in this tree is shown next to her / his spouse, not as an extra root
  const attached = p => (p.fatherId == null || !byId.has(p.fatherId)) && (spouses.get(p.id) || []).some(s => byId.has(s.person.id) && s.person.fatherId != null && byId.has(s.person.fatherId));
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
  const roots = persons.filter(p => (p.fatherId == null || !byId.has(p.fatherId)) && !attached(p));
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
  // V0.6.5: children of a woman of this tree recorded outside it (her husband's tree…), by mother
  const mkids = new Map();
  // (recorded in this tree under their father, or elsewhere)
  for (const p of all.values()) {
    if (p.motherId == null || !byId.has(p.motherId) || byId.get(p.motherId).gender !== "F") continue;
    (mkids.get(p.motherId) || mkids.set(p.motherId, []).get(p.motherId)).push(p);
  }
  // V0.6.8: order chosen by the admin (↑ Avant / ↓ Après), then year of birth, then creation
  for (const list of mkids.values()) list.sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || (a.birthYear ?? 9999) - (b.birthYear ?? 9999) || a.id - b.id);
  // V0.8.13: children of two persons outside this tree (descendants of a woman of this tree whose line is in no tree)
  const okids = new Map();
  for (const p of all.values()) {
    if (byId.has(p.id)) continue;
    for (const par of new Set([p.fatherId, p.motherId])) if (par != null && !byId.has(par)) (okids.get(par) || okids.set(par, []).get(par)).push(p);
  }
  for (const list of okids.values()) list.sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || (a.birthYear ?? 9999) - (b.birthYear ?? 9999) || a.id - b.id);
  // V0.8.15: their descendant count (shown on the card, like for the persons of the tree)
  const odesc = (id, seen = new Set()) => (okids.get(id) || []).reduce((n, c) => (seen.has(c.id) ? n : (seen.add(c.id), n + 1 + odesc(c.id, seen))), 0);
  for (const id of okids.keys()) if (!desc.has(id)) desc.set(id, odesc(id));
  const main = roots.filter((r, i) => i === 0 || (desc.get(r.id) || 0) > 0);
  const loose = roots.filter(r => !main.includes(r));
  // V0.8.51: the whole descent, through sons AND daughters. `kin`: each person once, under his father when the father
  // is in this descent, otherwise under his mother; the persons of this tree keep their place (under their father).
  const desc_ = new Set(byId.keys());
  const byParent = new Map();
  for (const p of all.values()) for (const par of new Set([p.fatherId, p.motherId])) if (par != null) (byParent.get(par) || byParent.set(par, []).get(par)).push(p);
  for (const queue = [...desc_]; queue.length; ) for (const c of byParent.get(queue.pop()) || []) if (!desc_.has(c.id)) { desc_.add(c.id); queue.push(c.id); }
  const kin = new Map([...children].map(([k, v]) => [k, [...v]]));
  const up = new Map();      // person outside the tree → the parent he is shown under
  for (const id of desc_) {
    if (byId.has(id)) continue;
    const p = all.get(id);
    const par = p.fatherId != null && desc_.has(p.fatherId) ? p.fatherId : p.motherId;
    if (par == null || !desc_.has(par)) continue;
    up.set(id, par);
    (kin.get(par) || kin.set(par, []).get(par)).push(p);
  }
  for (const [par, list] of kin) if (!children.has(par)) list.sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || (a.birthYear ?? 9999) - (b.birthYear ?? 9999) || a.id - b.id);
  // mixed lists (children of a man of the tree + none): keep the tree order; under a woman: order, year, id (done above)
  // V0.8.52: a woman of this descent whose children are shown under their father (he is in the descent too: a cousin…)
  // shows them again under her (`dup`: copies, the same persons)
  const dup = new Map();
  for (const id of desc_) {
    const w = all.get(id);
    if (!w || w.gender !== "F") continue;
    const own = new Set((kin.get(id) || []).map(c => c.id));
    const list = (byParent.get(id) || []).filter(c => c.motherId === id && !own.has(c.id) && desc_.has(c.id));
    if (list.length) dup.set(id, list.sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || (a.birthYear ?? 9999) - (b.birthYear ?? 9999) || a.id - b.id));
  }
  // descendants of each person (copies under the mother included), memoised; a guard against a loop in bad data
  const descAll = new Map(), busy = new Set();
  const count = id => {
    if (descAll.has(id)) return descAll.get(id);
    if (busy.has(id)) return 0;
    busy.add(id);
    let n = 0;
    for (const c of [...(kin.get(id) || []), ...(dup.get(id) || [])]) n += 1 + count(c.id);
    busy.delete(id); descAll.set(id, n);
    return n;
  };
  for (const id of desc_) count(id);
  return { byId, all, spouses, children, mkids, okids, roots: main, loose, desc, kin, up, dup, descAll };
}

/** V0.6.4: spouses of a person, in order (rank, then year) — [{ marriage, person }] */
export const spousesOf = (t, id) => t.spouses?.get(id) || [];
/** V0.6.4: the mother of a person when known (linked person), else null */
export const motherOf = (t, p) => (p.motherId != null ? t.all?.get(p.motherId) || null : null);
/** V0.6.5: the father, also when he is outside this tree (father of a spouse…) */
export const fatherOf = (t, p) => (p.fatherId != null ? t.all?.get(p.fatherId) || null : null);
/**
 * V0.6.5: person of the displayed tree next to whom an outside person is drawn (spouse, or parent of a spouse…):
 * walks through spouses and children; null when none.
 */
export function anchorOf(t, id) {
  const seen = new Set([id]), queue = [id];
  while (queue.length) {
    const cur = queue.shift();
    if (t.byId.has(cur) && cur !== id) return t.byId.get(cur);
    const me = t.all.get(cur);
    const next = [...spousesOf(t, cur).map(x => x.person.id), ...(me ? [me.motherId, me.fatherId].filter(x => x != null) : []),
      ...[...t.all.values()].filter(x => x.fatherId === cur || x.motherId === cur).map(x => x.id)];
    for (const n of next) if (!seen.has(n)) { seen.add(n); queue.push(n); }
  }
  return null;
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
  // V0.6.4: father not in the trees but his name is known (spouse from elsewhere): "bent Ali"
  const last = chain[chain.length - 1];
  const free = chain.length === shown.length && !last.masked && (script === "ar" ? last.fatherNameAr || last.fatherNameLat : last.fatherNameLat || last.fatherNameAr);
  if (free) parts.push(`${script === "ar" ? (last.gender === "F" ? "بنت" : "بن") : (last.gender === "F" ? "bent" : "ben")} ${free}`);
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
