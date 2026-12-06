import { useState } from "react";
import { useTranslation } from "react-i18next";
import { authClient } from "../lib/auth-client.js";
import { APP_VERSION, ROLE_LABELS } from "../lib/version.js";
import { LANGS, locale } from "../i18n/index.js";

export default function Profile() {
  const { t, i18n } = useTranslation();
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
      <p className="kicker">{t("Compte")}</p>
      <h1>{t("Mon profil et paramètres")}</h1>

      <div className="grid2">
        <form className="card form" onSubmit={save}>
          <h2>{t("Profil")}</h2>
          <label>{t("Nom affiché")}
            <input value={form.name} maxLength={100} required onChange={e => setForm({ ...form, name: e.target.value })} />
          </label>
          <label>{t("À propos")} <small className="muted">({form.about.length}/500)</small>
            <textarea rows={5} maxLength={500} value={form.about} dir="auto"
                      placeholder={t("Quelques mots sur vous et vos recherches")}
                      onChange={e => setForm({ ...form, about: e.target.value })} />
          </label>
          {msg && <p className={msg.type === "ok" ? "success" : "error"} role="status">{t(msg.text)}</p>}
          <button className="btn btn-primary" disabled={busy}>{busy ? "…" : t("Enregistrer")}</button>
        </form>

        <div className="card">
          <h2>{t("Compte")}</h2>
          <dl className="kv">
            <dt>{t("Identifiant (e-mail)")}</dt><dd><bdi>{user.email}</bdi></dd>
            <dt>{t("Rôle")}</dt><dd>{t(ROLE_LABELS[user.role] || ROLE_LABELS.user)}</dd>
            <dt>{t("E-mail vérifié")}</dt><dd>{user.emailVerified ? t("Oui") : t("Non — utilisez « Mot de passe oublié » pour recevoir un lien de validation")}</dd>
            <dt>{t("Créé le")}</dt><dd>{new Date(user.createdAt).toLocaleDateString(locale())}</dd>
            <dt>{t("Version")}</dt><dd dir="ltr">YDNA {APP_VERSION}</dd>
          </dl>
          <h2>{t("Langue de l’interface")}</h2>
          <div className="seg" role="group" aria-label={t("Langue de l’interface")}>
            {LANGS.map(l => (
              <button key={l.id} type="button" lang={l.id} className={i18n.language === l.id ? "seg-btn active" : "seg-btn"}
                      onClick={() => i18n.changeLanguage(l.id)}>{l.label}</button>
            ))}
          </div>
          <p className="muted small">{t("Le choix est mémorisé sur cet appareil. Les noms des personnes de l’arbre restent en arabe et en latin.")}</p>
        </div>
      </div>
    </section>
  );
}
