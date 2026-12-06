import { useEffect, useState } from "react";
import { authClient } from "../lib/auth-client.js";
import { APP_VERSION } from "../lib/version.js";

const TABS = [
  { id: "roadmap", label: "Roadmap" },
  { id: "changelog", label: "Changelog" },
  { id: "manuel", label: "Manuel technique" },
  { id: "smtp", label: "E-mail (SMTP)" },
];

export default function Admin() {
  const [tab, setTab] = useState(() => (TABS.some(t => t.id === location.hash.slice(1)) ? location.hash.slice(1) : "roadmap"));
  const choose = id => { setTab(id); history.replaceState(null, "", `#${id}`); };

  return (
    <section className="container page">
      <div className="admin-head">
        <div>
          <p className="kicker">Administration</p>
          <h1>Pilotage de la plateforme</h1>
        </div>
        <span className="version-pill">YDNA {APP_VERSION}</span>
      </div>

      <div className="tabs" role="tablist">
        {TABS.map(t => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "tab active" : "tab"}
                  onClick={() => choose(t.id)}>{t.label}</button>
        ))}
      </div>

      {tab === "smtp" ? <SmtpSettings /> : <MarkdownDoc name={tab} />}
    </section>
  );
}

function MarkdownDoc({ name }) {
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setDoc(null); setError("");
    fetch(`/api/admin/docs/${name}`, { credentials: "include" })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setDoc)
      .catch(s => setError(s === 403 ? "Accès réservé à l’administrateur." : "Document indisponible."));
  }, [name]);
  if (error) return <p className="error">{error}</p>;
  if (!doc) return <p className="muted">Chargement…</p>;
  // Trusted content: Markdown files from the repository, rendered by the server, admin only
  return <article className="card md" dangerouslySetInnerHTML={{ __html: doc.html }} />;
}

const EMPTY = { fromEmail: "", fromName: "YDNA", host: "smtp.gmail.com", port: 465, security: "ssl", user: "", password: "" };

function SmtpSettings() {
  const { data: session } = authClient.useSession();
  const [form, setForm] = useState(EMPTY);
  const [meta, setMeta] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState("");
  const [testTo, setTestTo] = useState("");

  const load = data => {
    const { hasPassword, configured, updatedAt, updatedBy, ...rest } = data;
    setForm({ ...EMPTY, ...rest, password: "" });
    setMeta({ hasPassword, configured, updatedAt, updatedBy });
  };

  useEffect(() => {
    fetch("/api/admin/smtp", { credentials: "include" }).then(r => r.json()).then(load)
      .catch(() => setMsg({ type: "error", text: "Chargement impossible." }));
    setTestTo(session?.user?.email || "");
  }, [session?.user?.email]);

  const set = k => e => setForm({ ...form, [k]: k === "port" ? Number(e.target.value) : e.target.value });
  const security = e => {
    const s = e.target.value;
    setForm({ ...form, security: s, port: s === "ssl" ? 465 : s === "starttls" ? 587 : form.port });
  };

  const save = async e => {
    e.preventDefault();
    setBusy("save"); setMsg(null);
    const r = await fetch("/api/admin/smtp", {
      method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form),
    });
    const data = await r.json().catch(() => ({}));
    setBusy("");
    if (!r.ok) return setMsg({ type: "error", text: (data.errors || ["Enregistrement impossible."]).join(" · ") });
    load(data);
    setMsg({ type: "ok", text: "Configuration enregistrée." });
  };

  const test = async () => {
    setBusy("test"); setMsg(null);
    const r = await fetch("/api/admin/smtp/test", {
      method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ to: testTo }),
    });
    const data = await r.json().catch(() => ({}));
    setBusy("");
    if (r.ok && data.ok) return setMsg({ type: "ok", text: `E-mail de test envoyé à ${data.to}. Vérifiez la boîte de réception (et les spams).` });
    setMsg({ type: "error", text: data.message || data.error || "Échec du test.", detail: data.detail });
  };

  return (
    <div className="grid2 smtp">
      <form className="card form" onSubmit={save}>
        <h2>Compte d’envoi</h2>
        <p className="muted small">Utilisé pour tous les e-mails automatiques : confirmation d’inscription, réinitialisation du mot de passe, notifications.</p>
        <div className="row2">
          <label>Adresse d’expédition<input type="email" required value={form.fromEmail} onChange={set("fromEmail")} placeholder="vous@gmail.com" /></label>
          <label>Nom de l’expéditeur<input value={form.fromName} onChange={set("fromName")} /></label>
        </div>
        <div className="row3">
          <label>Serveur SMTP<input required value={form.host} onChange={set("host")} /></label>
          <label>Chiffrement
            <select value={form.security} onChange={security}>
              <option value="ssl">SSL/TLS (465)</option>
              <option value="starttls">STARTTLS (587)</option>
              <option value="none">Aucun</option>
            </select>
          </label>
          <label>Port<input type="number" min="1" max="65535" required value={form.port} onChange={set("port")} /></label>
        </div>
        <label>Identifiant<input required value={form.user} onChange={set("user")} autoComplete="off" placeholder="vous@gmail.com" /></label>
        <label>Mot de passe d’application
          <input type="password" value={form.password} onChange={set("password")} autoComplete="new-password"
                 placeholder={meta?.hasPassword ? "•••••••• enregistré — laisser vide pour le conserver" : "16 caractères fournis par Google"} />
        </label>
        {meta?.updatedAt && <p className="muted small">Modifié le {new Date(meta.updatedAt).toLocaleString("fr-FR")} par {meta.updatedBy}</p>}
        {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}{msg.detail && <code className="detail">{msg.detail}</code>}</div>}
        <div className="actions">
          <button className="btn btn-primary" disabled={!!busy}>{busy === "save" ? "…" : "Enregistrer"}</button>
        </div>
      </form>

      <div className="stack">
        <div className="card form">
          <h2>Tester la configuration</h2>
          <label>Envoyer un e-mail de test à<input type="email" value={testTo} onChange={e => setTestTo(e.target.value)} /></label>
          <button type="button" className="btn btn-ghost" disabled={!!busy || !meta?.configured} onClick={test}>
            {busy === "test" ? "Envoi…" : "Envoyer le test"}
          </button>
          {!meta?.configured && <p className="muted small">Enregistrez d’abord la configuration.</p>}
        </div>
        <div className="card help">
          <h2>Gmail : mot de passe d’application</h2>
          <ol>
            <li>Activez la validation en deux étapes sur le compte Google.</li>
            <li>Ouvrez <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer">myaccount.google.com/apppasswords</a>.</li>
            <li>Créez un mot de passe nommé « YDNA » et collez les 16 caractères ici.</li>
          </ol>
          <p className="muted small">Le mot de passe est chiffré en base et n’est jamais réaffiché ni journalisé.</p>
        </div>
      </div>
    </div>
  );
}
