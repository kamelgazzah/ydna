// V0.5.5: display state of each family tree, remembered in this browser (localStorage), so that reopening the page
// shows the tree exactly as it was left: selected person, "from / up to a person", open branches, zoom and position.
// Keys (the "Réinitialiser" button clears them for every family; display preferences are kept):
//   tree.state.<slug>                     page: selected person, scope, open branches of the List view
//   tree.view.<slug>.<scope>.graph        Arbre view: open branches, zoom / position, orientation
//   tree.public.hidden.<slug>.<scope>     Site public view: folded persons (since V0.5.2)
//   tree.public.scroll.<slug>.<scope>     Site public view: scroll position
export function loadJson(key) {
  try { return JSON.parse(localStorage.getItem(key)) || null; } catch { return null; }
}

const timers = new Map();
// writes at most every 250 ms per key (zoom and scroll fire many events)
export function saveJson(key, value, delay = 250) {
  clearTimeout(timers.get(key));
  timers.set(key, setTimeout(() => {
    timers.delete(key);
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or disabled: ignore */ }
  }, delay));
}

// "Réinitialiser": forget everything remembered for every family (display preferences — view, script, orientation,
// height, width — are other keys and are kept)
export function clearAllTreeState() {
  const prefixes = ["tree.state.", "tree.view.", "tree.public.hidden.", "tree.public.scroll."];
  for (const [k, id] of timers) if (prefixes.some(p => k === p || k.startsWith(p))) { clearTimeout(id); timers.delete(k); }
  // list first, then remove: the order of localStorage keys may change while removing
  const keys = Object.keys(localStorage).filter(k => prefixes.some(p => k.startsWith(p)));
  for (const k of keys) localStorage.removeItem(k);
}
