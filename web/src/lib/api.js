// Small JSON helper for the app's own API (session cookie included).
export async function api(path, { method = "GET", body } = {}) {
  const r = await fetch(path, {
    method,
    credentials: "include",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error(data.error || (data.errors || []).join(" · ") || data.message || `Erreur ${r.status}`);
    Object.assign(err, { status: r.status, data });
    throw err;
  }
  return data;
}
