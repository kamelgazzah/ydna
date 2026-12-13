import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";

// V0.8.18 — Administration → Site public → Connexion: address of this API as the public site must call it (written in
// site-config.json of the site), and the sites allowed to call it besides those of the server's environment.
export default function SiteConnect() {
  const { t } = useTranslation();
  const [s, setS] = useState(null);
  const [form, setForm] = useState({ api: "", origins: "" });
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [confirm, setConfirm] = useState(false);

  const load = () => api("/api/admin/site/connect").then(d => {
    setS(d);
    setForm({ api: d.api || d.suggested || "", origins: (d.origins || []).join("\n") });
  }).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);

  const run = async (what, fn) => {
    setBusy(what); setErr(""); setMsg("");
    try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(""); }
  };
  const save = () => run("save", async () => {
    await api("/api/admin/site/connect", { method: "PUT", body: { api: form.api, origins: form.origins.split(/[\s,]+/).filter(Boolean) } });
    setMsg(t("Connexion enregistrée. Publiez-la pour que le site l’utilise."));
    await load();
  });
  const publish = () => run("publish", async () => {
    const r = await api("/api/admin/site/connect/publish", { method: "POST", body: { confirm: true } });
    setMsg(r.unchanged ? t("Le site utilise déjà cette adresse.") : t("Adresse publiée dans le site (site-config.json)."));
    setConfirm(false);
    await load();
  });
  if (!s) return err ? <p className="error">{err}</p> : null;
  const dirty = form.api !== (s.api || "") || form.origins.split(/[\s,]+/).filter(Boolean).join("\n") !== (s.origins || []).join("\n");

  return (
    <details className="site-connect" open={!s.api}>
      <summary><strong>{t("Connexion du site à SmartDNA")}</strong> <span className="muted small">{s.publishedApi ? `${s.publishedApi} · ${new Date(s.publishedAt).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" })}` : t("pas encore publiée")}</span></summary>
      <p className="muted small">{t("Adresse publique de cette application, utilisée par le site public pour les visites, le nombre de vues, les commentaires et les réactions. Après un changement d’hébergeur : saisissez la nouvelle adresse puis publiez — rien d’autre à modifier dans le site.")}</p>
      <label className="field">{t("Adresse de l’API")}
        <input dir="ltr" value={form.api} onChange={e => setForm({ ...form, api: e.target.value })} placeholder="https://…" />
      </label>
      <label className="field">{t("Autres sites autorisés (une adresse par ligne)")}
        <textarea dir="ltr" rows={3} value={form.origins} onChange={e => setForm({ ...form, origins: e.target.value })} placeholder="https://www.example.org" />
      </label>
      {s.envOrigins?.length > 0 && <p className="muted small">{t("Toujours autorisés (configuration du serveur) :")} <span dir="ltr">{s.envOrigins.join(", ")}</span></p>}
      <div className="actions">
        <button className="btn btn-primary btn-sm" onClick={save} disabled={!!busy || !dirty}>{busy === "save" ? "…" : t("Enregistrer")}</button>
        <label className="check small"><input type="checkbox" checked={confirm} onChange={e => setConfirm(e.target.checked)} /> {s.target?.mode === "local" ? t("Écrire site-config.json dans le dossier local") : t("Publier site-config.json dans le dépôt du site (un commit)")}</label>
        <button className="btn btn-ghost btn-sm" onClick={publish} disabled={!!busy || dirty || !s.api || !confirm || !s.target?.ready}>{busy === "publish" ? "…" : t("Publier la connexion")}</button>
      </div>
      {err && <p className="error">{err}</p>}
      {msg && <p className="success" role="status">{msg}</p>}
    </details>
  );
}
