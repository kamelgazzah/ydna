import { tr } from "../i18n/index.js";

// Small JSON helper for the app's own API (session cookie included).
// Server messages are written in French: they are translated here with the interface dictionaries.
export async function api(path, { method = "GET", body } = {}) {
  const r = await fetch(path, {
    method,
    credentials: "include",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = data.error ? tr(data.error)
      : (data.errors || []).length ? data.errors.map(e => tr(e)).join(" · ")
      : data.message ? tr(data.message) : tr("Erreur {{status}}", { status: r.status });
    const err = new Error(msg);
    Object.assign(err, { status: r.status, data });
    throw err;
  }
  return data;
}
