// V0.5.5: display state of each family tree, remembered in this browser (localStorage), so that reopening the page
// shows the tree exactly as it was left: selected person, "from / up to a person", open branches, zoom and position.
// Keys (the "Réinitialiser" button clears them for every family; display preferences are kept):
//   tree.state.<slug>                     page: selected person, scope, open branches of the List view
//   tree.view.<slug>.<scope>.graph        Arbre view: open branches, zoom / position, orientation
//   tree.public.hidden.<slug>.<scope>     Site public view: folded persons (since V0.5.2)
//   tree.public.scroll.<slug>.<scope>     Site public view: scroll position
// Display preferences: tree.view, tree.script, tree.spouses, tree.inlaws, tree.height, tree.wide, tree.orient, tree.girls (V0.8.51).
//
// V0.6.14 — shared views: every read and write goes through `store`. While a shared link is open, `store` works on
// an in-memory copy of the shared state (overlay): the shared display is shown exactly, the visitor can move around
// in it, and nothing of his own remembered display is read or changed.
let overlay = null;          // Map key → string while a shared view is open

export const store = {
  get: k => (overlay ? (overlay.has(k) ? overlay.get(k) : null) : localStorage.getItem(k)),
  set: (k, v) => { if (overlay) overlay.set(k, String(v)); else { try { localStorage.setItem(k, String(v)); } catch { /* full or disabled */ } } },
  remove: k => (overlay ? overlay.delete(k) : localStorage.removeItem(k)),
};
export const isSharedView = () => overlay !== null;
/** Open (object of key → string) or close (null) the in-memory store of a shared view */
export function setOverlay(entries) { flushSaves(); overlay = entries ? new Map(Object.entries(entries)) : null; }

export function loadJson(key) {
  try { return JSON.parse(store.get(key)) || null; } catch { return null; }
}

const timers = new Map(), pending = new Map();
// writes at most every 250 ms per key (zoom and scroll fire many events)
export function saveJson(key, value, delay = 250) {
  clearTimeout(timers.get(key));
  pending.set(key, value);
  timers.set(key, setTimeout(() => { timers.delete(key); pending.delete(key); store.set(key, JSON.stringify(value)); }, delay));
}
/** Write now what is waiting (before taking a snapshot of the display, or switching store) */
export function flushSaves() {
  for (const [k, id] of timers) { clearTimeout(id); store.set(k, JSON.stringify(pending.get(k))); }
  timers.clear(); pending.clear();
}

/** The display state to share: every remembered key that matches (exact names or prefixes) */
export function snapshot(exact, prefixes) {
  flushSaves();
  const keys = overlay ? [...overlay.keys()] : Object.keys(localStorage);
  const out = {};
  for (const k of keys) if (exact.includes(k) || prefixes.some(p => k.startsWith(p))) out[k] = store.get(k);
  return out;
}

// "Réinitialiser": forget everything remembered for every family (display preferences — view, script, orientation,
// height, width — are other keys and are kept)
export function clearAllTreeState() {
  const prefixes = ["tree.state.", "tree.view.", "tree.public.hidden.", "tree.public.scroll."];
  for (const [k, id] of timers) if (prefixes.some(p => k === p || k.startsWith(p))) { clearTimeout(id); timers.delete(k); pending.delete(k); }
  // list first, then remove: the order of localStorage keys may change while removing
  const keys = Object.keys(localStorage).filter(k => prefixes.some(p => k.startsWith(p)));
  for (const k of keys) localStorage.removeItem(k);
}

// V0.7.6 « Racine »: forget some remembered keys (and what is waiting to be written to them)
export function forgetKeys(keys) {
  for (const k of keys) { clearTimeout(timers.get(k)); timers.delete(k); pending.delete(k); store.remove(k); }
}

// V0.8.0 — keys of the display of one tree, as saved by « Partager » (V0.6.14) and by the saved views
// family tree: display preferences + every remembered key of that family; Y-SNP tree: view, orientation, scope and the
// « live » state (selection, open branches, paragroups, country, flags) written only at the moment of saving
export const TREE_PREFS = ["tree.view", "tree.script", "tree.spouses", "tree.inlaws", "tree.height", "tree.wide", "tree.orient", "tree.girls"];
export const treeKeys = slug => [`tree.state.${slug}`, `tree.view.${slug}.`, `tree.public.hidden.${slug}.`, `tree.public.scroll.${slug}.`];
export const ysnpKeys = slug => ["ysnp.view", "ysnp.orient", `ysnp.scope.${slug}`, `ysnp.live.${slug}`, `ysnp.map.${slug}`];   // V0.8.11: + map display

/**
 * V0.8.0 — open a saved view: the remembered display of that tree is replaced by the saved one (keys of the tree only;
 * the other trees and the language are untouched). The page is then mounted again and reads it as usual.
 */
export function applyStore(kind, target, entries) {
  flushSaves();
  const exact = kind === "tree" ? TREE_PREFS : ysnpKeys(target), prefixes = kind === "tree" ? treeKeys(target) : [];
  const own = k => exact.includes(k) || prefixes.some(p => k.startsWith(p));
  for (const k of Object.keys(localStorage).filter(own)) localStorage.removeItem(k);
  for (const [k, v] of Object.entries(entries || {})) if (own(k) && typeof v === "string") { try { localStorage.setItem(k, v); } catch { /* full */ } }
}

/** V0.8.1 — the remembered display of one tree (its own keys only), e.g. to give it back after a saved view is closed */
export function treeEntries(kind, target) {
  flushSaves();
  const exact = kind === "tree" ? TREE_PREFS : ysnpKeys(target), prefixes = kind === "tree" ? treeKeys(target) : [];
  const out = {};
  for (const k of Object.keys(localStorage)) if (exact.includes(k) || prefixes.some(p => k.startsWith(p))) out[k] = localStorage.getItem(k);
  return out;
}

/** V0.8.30: a tree renamed (its identifier, ?f=…): the display remembered under the former one follows it (if none yet
 *  under the new one), with the saved view open on it in this tab */
export function moveTreeState(from, to) {
  if (!from || !to || from === to) return;
  flushSaves();
  const olds = treeKeys(from), news = treeKeys(to);
  try {
    for (const k of Object.keys(localStorage)) {
      const i = olds.findIndex(p => (p.endsWith(".") ? k.startsWith(p) : k === p));
      if (i < 0) continue;
      const nk = news[i] + k.slice(olds[i].length);
      if (localStorage.getItem(nk) == null) localStorage.setItem(nk, localStorage.getItem(k));
      localStorage.removeItem(k);
    }
    const open = JSON.parse(sessionStorage.getItem("smartdna.view.open") || "{}") || {};
    if (open[`tree:${from}`] && !open[`tree:${to}`]) { open[`tree:${to}`] = open[`tree:${from}`]; delete open[`tree:${from}`]; sessionStorage.setItem("smartdna.view.open", JSON.stringify(open)); }
  } catch { /* private mode */ }
}
