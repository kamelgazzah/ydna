import { useState } from "react";
import { authClient } from "../lib/auth-client.js";
import { APP_VERSION, ROLE_LABELS } from "../lib/version.js";

export default function Profile() {
  const { data: session, refetch } = authClient.useSession();
  const user = session.user;
  const [form, setForm] = useState({ name: user.name || "", about: user.about || "" });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const save = async e => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const { error } = await authClient.updateUser({ name: form.name.trim(), about: form.about.trim() });
    setBusy(false);
    if (error) return setMsg({ type: "error", text: error.message || "Enregistrement impossible." });
    await refetch?.();
    setMsg({ type: "ok", text: "Profil enregistré." });
  };

  return (
    <section className="container page">
      <p className="kicker">Compte</p>
      <h1>Mon profil et paramètres</h1>

      <div className="grid2">
        <form className="card form" onSubmit={save}>
          <h2>Profil</h2>
          <label>Nom affiché
            <input value={form.name} maxLength={100} required onChange={e => setForm({ ...form, name: e.target.value })} />
          </label>
          <label>À propos <small className="muted">({form.about.length}/500)</small>
            <textarea rows={5} maxLength={500} value={form.about}
                      placeholder="Quelques mots sur vous et vos recherches"
                      onChange={e => setForm({ ...form, about: e.target.value })} />
          </label>
          {msg && <p className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}</p>}
          <button className="btn btn-primary" disabled={busy}>{busy ? "…" : "Enregistrer"}</button>
        </form>

        <div className="card">
          <h2>Compte</h2>
          <dl className="kv">
            <dt>Identifiant (e-mail)</dt><dd>{user.email}</dd>
            <dt>Rôle</dt><dd>{ROLE_LABELS[user.role] || ROLE_LABELS.user}</dd>
            <dt>E-mail vérifié</dt><dd>{user.emailVerified ? "Oui" : "Non — utilisez « Mot de passe oublié » pour recevoir un lien de validation"}</dd>
            <dt>Créé le</dt><dd>{new Date(user.createdAt).toLocaleDateString("fr-FR")}</dd>
            <dt>Version</dt><dd>YDNA {APP_VERSION}</dd>
          </dl>
        </div>
      </div>
    </section>
  );
}
