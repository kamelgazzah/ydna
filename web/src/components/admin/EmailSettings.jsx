import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { authClient } from "../../lib/auth-client.js";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";

const ext = { target: "_blank", rel: "noopener noreferrer" };

export default function EmailSettings() {
  const { t } = useTranslation();
  const { data: session } = authClient.useSession();
  const [cfg, setCfg] = useState(null);
  const [form, setForm] = useState({ fromName: "YDNA", clientId: "", clientSecret: "" });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState("");
  const [testTo, setTestTo] = useState("");

  const load = c => { setCfg(c); setForm({ fromName: c.fromName, clientId: c.clientId, clientSecret: "" }); };

  useEffect(() => {
    api("/api/admin/email").then(load).catch(e => setMsg({ type: "error", text: e.message }));
    // Back from Google's consent page
    const q = new URLSearchParams(location.search);
    if (q.get("email_connected")) setMsg({ type: "ok", text: t("Compte Gmail connecté : {{email}}. Envoyez un e-mail de test pour vérifier.", { email: q.get("email_connected") }) });
    if (q.get("email_error")) setMsg({ type: "error", text: t(q.get("email_error")) });
    if (q.get("email_connected") || q.get("email_error")) history.replaceState(null, "", "/admin#email");
  }, []);
  useEffect(() => { setTestTo(session?.user?.email || ""); }, [session?.user?.email]);

  const set = k => e => setForm({ ...form, [k]: e.target.value });

  const run = async (name, fn) => {
    setBusy(name); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ type: "error", text: e.message, detail: e.data?.detail }); }
    setBusy("");
  };

  const save = e => { e.preventDefault(); run("save", async () => { load(await api("/api/admin/email", { method: "PUT", body: form })); setMsg({ type: "ok", text: t("Client OAuth enregistré.") }); }); };
  const disconnect = () => run("disc", async () => { load(await api("/api/admin/email/disconnect", { method: "POST" })); setMsg({ type: "ok", text: t("Compte Gmail déconnecté.") }); });
  const test = () => run("test", async () => {
    const r = await api("/api/admin/email/test", { method: "POST", body: { to: testTo } });
    setMsg({ type: "ok", text: t("E-mail de test envoyé de {{from}} à {{to}}. Vérifiez la boîte de réception (et les spams).", { from: r.from, to: r.to }) });
  });
  const copy = s => navigator.clipboard?.writeText(s);

  if (!cfg) return msg ? <p className="error">{msg.text}</p> : <p className="muted">{t("Chargement…")}</p>;
  const clientReady = cfg.clientId && cfg.hasClientSecret;

  return (
    <>
    <div className="warn" style={{ marginBottom: "1rem" }}>
      <strong>{t("Envoi d’e-mails en pause.")}</strong> {t("Render bloque le SMTP (ports 25, 465, 587) et le choix du fournisseur est reporté (Gmail API ci-dessous, ou Brevo/Mailjet : voir la roadmap). En attendant, les liens d’invitation et de mot de passe s’affichent dans Utilisateurs : transmettez-les vous-même.")}
    </div>
    <div className="grid2 smtp">
      <div className="stack">
        <div className="card">
          <h2>{t("État de l’envoi")}</h2>
          {cfg.connected
            ? <p className="success">✓ {t("Connecté : les e-mails partent de {{email}}", { email: cfg.email })}{cfg.connectedAt && <> ({t("depuis le {{date}}", { date: new Date(cfg.connectedAt).toLocaleDateString(locale()) })})</>}.</p>
            : <p className="error">{t("Aucun compte Gmail connecté : les e-mails (invitations, mots de passe) ne peuvent pas partir.")}</p>}
          {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}{msg.detail && <code className="detail" dir="ltr">{msg.detail}</code>}</div>}
          <div className="actions wrap">
            <a className={`btn btn-primary${clientReady ? "" : " disabled"}`} href={clientReady ? "/api/admin/email/connect" : undefined}
               aria-disabled={!clientReady}>{cfg.connected ? t("Reconnecter le compte Gmail") : t("Connecter le compte Gmail")}</a>
            {cfg.connected && <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={disconnect}>{t("Déconnecter")}</button>}
          </div>
          {!clientReady && <p className="muted small">{t("Enregistrez d’abord le client OAuth (formulaire ci-dessous).")}</p>}
        </div>

        <form className="card form" onSubmit={save}>
          <h2>{t("Client OAuth Google")}</h2>
          <label>{t("Nom de l’expéditeur")}<input value={form.fromName} onChange={set("fromName")} maxLength={100} /></label>
          <label>{t("ID client")}<input required dir="ltr" value={form.clientId} onChange={set("clientId")} placeholder="xxxx.apps.googleusercontent.com" autoComplete="off" /></label>
          <label>{t("Secret client")}
            <input type="password" dir="ltr" value={form.clientSecret} onChange={set("clientSecret")} autoComplete="new-password"
                   placeholder={cfg.hasClientSecret ? t("•••••••• enregistré — laisser vide pour le conserver") : "GOCSPX-…"} />
          </label>
          {cfg.updatedAt && <p className="muted small">{t("Modifié le {{date}} par {{who}}", { date: new Date(cfg.updatedAt).toLocaleString(locale()), who: cfg.updatedBy })}</p>}
          <div className="actions"><button className="btn btn-primary" disabled={!!busy}>{busy === "save" ? "…" : t("Enregistrer")}</button></div>
          <p className="muted small">{t("Changer d’ID client ou de secret oblige à reconnecter le compte Gmail.")}</p>
        </form>

        <div className="card form">
          <h2>{t("Tester l’envoi")}</h2>
          <label>{t("Envoyer un e-mail de test à")}<input type="email" dir="ltr" value={testTo} onChange={e => setTestTo(e.target.value)} /></label>
          <button type="button" className="btn btn-ghost" disabled={!!busy || !cfg.connected} onClick={test}>{busy === "test" ? t("Envoi…") : t("Envoyer le test")}</button>
        </div>
      </div>

      <div className="card help">
        <h2>{t("Mise en place (une seule fois)")}</h2>
        <p className="muted small">{t("Render bloque le SMTP : YDNA envoie ses e-mails par l’API Gmail (HTTPS). Utilisez un compte Gmail dédié à l’expédition.")}</p>
        <ol>
          <li><a href="https://console.cloud.google.com/projectcreate" {...ext}>Google Cloud</a> : {t("créez un projet « YDNA ».")}</li>
          <li><a href="https://console.cloud.google.com/apis/library/gmail.googleapis.com" {...ext}>{t("Activez l’API Gmail")}</a> {t("pour ce projet.")}</li>
          <li><a href="https://console.cloud.google.com/auth/overview" {...ext}>{t("Écran de consentement")}</a> : {t("type Externe, nom « YDNA », e-mail d’assistance.")}</li>
          <li>{t("Onglet Audience : cliquez sur Publier l’application (statut « En production »). Sinon l’autorisation expire au bout de 7 jours.")}</li>
          <li><a href="https://console.cloud.google.com/auth/clients" {...ext}>{t("Clients")}</a> → {t("Créer un client → Application Web, avec cette URI de redirection autorisée :")}
            <code className="copy" dir="ltr" onClick={() => copy(cfg.redirectUri)} title={t("Cliquer pour copier")}>{cfg.redirectUri}</code>
          </li>
          <li>{t("Copiez l’ID client et le secret dans le formulaire, puis Enregistrer.")}</li>
          <li>{t("Connecter le compte Gmail : choisissez le compte d’expédition. Google affiche « Application non vérifiée » → Paramètres avancés → Accéder à YDNA, puis autorisez l’envoi d’e-mails.")}</li>
          <li>{t("Envoyez un e-mail de test.")}</li>
        </ol>
        <p className="muted small">{t("Les secrets sont chiffrés en base et ne sont jamais réaffichés. Limite Gmail : environ 500 envois par jour.")}</p>
      </div>
    </div>
    </>
  );
}
