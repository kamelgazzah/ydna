// V0.8.38 — after a deployment, a page left open still asks for the files of the previous version (lazy views such as
// GraphView-<hash>.js), which no longer exist: reload the page once to get the new version. At most once a minute,
// so that a real network failure does not reload in a loop.
const KEY = "smartdna.staleReload";
export const isStaleChunk = e => /dynamically imported module|Importing a module script failed|error loading dynamically imported|Unable to preload CSS/i.test(String(e?.message || e || ""));
export function reloadOnce() {
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch { /* private mode: reload anyway */ }
  location.reload();
  return true;
}
// Vite signals a failed preload of a lazy chunk
window.addEventListener("vite:preloadError", e => { if (reloadOnce()) e.preventDefault(); });
