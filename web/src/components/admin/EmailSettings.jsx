import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { authClient } from "../../lib/auth-client.js";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import GasGuide from "./GasGuide.jsx";

// V0.8.35 — Google Apps Script relay (the admin's Gmail, called over HTTPS), first and simplest.
// V0.8.34 — Administration → E-mail: Brevo (recommended: API over HTTPS, allowed on Render's free plan), Gmail (OAuth,
// advanced) and SMTP (for a later host), a primary transport and a fallback, a test, and the last sends.
const ext = { target: "_blank", rel: "noopener noreferrer" };
const NAMES = { gas: "Google (Apps Script)", brevo: "Brevo", gmail: "Gmail", smtp: "SMTP" };
const ALL = ["gas", "brevo", "gmail", "smtp"];
const BREVO = {
  signup: "https://onboarding.brevo.com/account/register",
  senders: "https://app.brevo.com/senders/list",
  keys: "https://app.brevo.com/settings/keys/api",
  ips: "https://app.brevo.com/security/authorised_ips",
};

export default function EmailSettings() {
  const { t } = useTranslation();
  const { data: session } = authClient.useSession();
  const [cfg, setCfg] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState("");
  const [testTo, setTestTo] = useState("");
  const [testVia, setTestVia] = useState("");
  const [m, setM] = useState(null);                       // the « mail » form
  const [gform, setG] = useState({ fromName: "", clientId: "", clientSecret: "" });
  const [check, setCheck] = useState(null);
  const [script, setScript] = useState("");               // the Apps Script source, secret included (shown on demand)
  const [ping, setPing] = useState(null);
  const [guide, setGuide] = useState(null);               // step-by-step guide open (default: open while the relay is not set up)

  const load = c => {
    setCfg(c);
    setM({ primary: c.mail.primary, fallback: c.mail.fallback, fromName: c.mail.fromName, fromEmail: c.mail.fromEmail, replyTo: c.mail.replyTo, brevoKey: "", gasUrl: c.mail.gas.url,
           smtp: { host: c.mail.smtp.host, port: String(c.mail.smtp.port || 587), secure: c.mail.smtp.secure, user: c.mail.smtp.user, pass: "" } });
    setG({ fromName: c.fromName, clientId: c.clientId, clientSecret: "" });
  };
  useEffect(() => {
    api("/api/admin/email").then(load).catch(e => setMsg({ type: "error", text: e.message }));
    const q = new URLSearchParams(location.search);       // back from Google's consent page
    if (q.get("email_connected")) setMsg({ type: "ok", text: t("Compte Gmail connecté : {{email}}. Envoyez un e-mail de test pour vérifier.", { email: q.get("email_connected") }) });
    if (q.get("email_error")) setMsg({ type: "error", text: t(q.get("email_error")) });
    if (q.get("email_connected") || q.get("email_error")) history.replaceState(null, "", "/admin#email");
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setTestTo(session?.user?.email || ""); }, [session?.user?.email]);

  const run = async (name, fn) => {
    setBusy(name); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ type: "error", text: t(e.message), detail: e.data?.detail }); }
    setBusy("");
  };
  const set = k => e => setM(o => ({ ...o, [k]: e.target.value }));
  const setS = k => e => setM(o => ({ ...o, smtp: { ...o.smtp, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value } }));
  const saveMail = (ev, extra = {}) => { ev?.preventDefault(); run("mail", async () => {
    // no primary transport yet: the Google relay, or Brevo, becomes the primary one as soon as it is filled in
    const primary = m.primary || (m.gasUrl && cfg.mail.gas.hasSecret ? "gas" : (m.brevoKey || cfg.mail.hasBrevoKey) && m.fromEmail && !extra.clearBrevoKey ? "brevo" : "");
    load(await api("/api/admin/email/settings", { method: "PUT", body: { ...m, primary, fallback: m.fallback === primary ? "" : m.fallback, smtp: { ...m.smtp, port: Number(m.smtp.port) }, ...extra } }));
    setMsg({ type: "ok", text: t("Réglages d’envoi enregistrés.") });
  }); };
  const brevoCheck = () => run("check", async () => {
    setCheck(null);
    setCheck(await api("/api/admin/email/brevo/check", { method: "POST", body: { brevoKey: m.brevoKey, fromEmail: m.fromEmail } }));
  });
  const saveGmail = e => { e.preventDefault(); run("gmail", async () => { load(await api("/api/admin/email", { method: "PUT", body: gform })); setMsg({ type: "ok", text: t("Client OAuth enregistré.") }); }); };
  const disconnect = () => run("disc", async () => { load(await api("/api/admin/email/disconnect", { method: "POST" })); setMsg({ type: "ok", text: t("Compte Gmail déconnecté.") }); });
  const test = () => run("test", async () => {
    const r = await api("/api/admin/email/test", { method: "POST", body: { to: testTo, transport: testVia || undefined } });
    setMsg({ type: "ok", text: t("E-mail de test envoyé par {{via}} de {{from}} à {{to}}. Vérifiez la boîte de réception (et les spams).", { via: NAMES[r.transport] || r.transport, from: r.from, to: r.to })
      + (r.fallback ? " " + t("(par le transport de secours : le principal a échoué, voir le journal)") : "") });
    load(await api("/api/admin/email"));
  });
  const copy = s => navigator.clipboard?.writeText(s);
  const newSecret = () => {
    if (cfg.mail.gas.hasSecret && !confirm(t("Créer un nouveau secret ? Il faudra coller à nouveau le script dans Apps Script et le redéployer."))) return;
    run("secret", async () => { load(await api("/api/admin/email/gas/secret", { method: "POST" })); const d = await api("/api/admin/email/gas/script"); setScript(d.script);
      setMsg({ type: "ok", text: t("Secret créé : copiez le script ci-dessous dans Apps Script.") }); });
  };
  const showScript = () => run("script", async () => { if (script) setScript(""); else setScript((await api("/api/admin/email/gas/script")).script); });
  const gasPing = () => run("ping", async () => { setPing(null); setPing(await api("/api/admin/email/gas/ping", { method: "POST" })); });

  if (!cfg || !m) return msg ? <p className="error">{msg.text}</p> : <p className="muted">{t("Chargement…")}</p>;
  const ready = cfg.mail.ready;
  const clientReady = cfg.clientId && cfg.hasClientSecret;
  const loc = locale();
  const guideOpen = guide ?? !ready.gas;
  const openGuide = () => { setGuide(true); setTimeout(() => document.getElementById("gas-guide")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0); };
  const opt = name => <option key={name} value={name}>{NAMES[name]}{ready[name] ? "" : ` — ${t("non configuré")}`}</option>;

  return (
    <>
      {!cfg.ready && (
        <div className="warn" style={{ marginBottom: "1rem" }} role="status">
          <strong>{t("Aucun e-mail ne part pour l’instant.")}</strong> {t("Configurez le relais Google ou Brevo ci-dessous (environ 10 minutes, gratuit). En attendant, les liens d’invitation et de mot de passe s’affichent dans Utilisateurs : transmettez-les vous-même.")}
        </div>
      )}
      <div className="grid2 smtp">
        <div className="stack">
          <div className="card">
            <h2>{t("État de l’envoi")}</h2>
            {cfg.ready
              ? <p className="success">✓ {t("Les e-mails partent par {{via}}", { via: NAMES[cfg.mail.primary] || "—" })}{cfg.mail.fallback && ready[cfg.mail.fallback] ? ` · ${t("secours : {{via}}", { via: NAMES[cfg.mail.fallback] })}` : ""}.</p>
              : <p className="error">{t("Aucun transport configuré : les e-mails (invitations, mots de passe, alertes) ne peuvent pas partir.")}</p>}
            {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}{msg.detail && <code className="detail" dir="ltr">{msg.detail}</code>}</div>}
            <form className="form" onSubmit={saveMail}>
              <div className="row2">
                <label>{t("Transport principal")}
                  <select value={m.primary} onChange={set("primary")}><option value="">{t("Aucun")}</option>{ALL.map(opt)}</select></label>
                <label>{t("Secours (si le principal échoue)")}
                  <select value={m.fallback} onChange={set("fallback")}><option value="">{t("Aucun")}</option>{ALL.filter(x => x !== m.primary).map(opt)}</select></label>
              </div>
              <div className="actions"><button className="btn btn-primary" disabled={!!busy}>{busy === "mail" ? "…" : t("Enregistrer")}</button></div>
            </form>
          </div>

          <form className="card form gas-card" onSubmit={saveMail}>
            <h2>Google (Apps Script) <span className="tag-reco">{t("le plus simple")}</span></h2>
            <p className="muted small">{t("Un petit script dans votre compte Google envoie les e-mails avec votre Gmail ; SmartDNA l’appelle en HTTPS (autorisé par Render). Gratuit, environ 90 e-mails par jour.")} <button type="button" className="linklike" onClick={openGuide}>📘 {t("Guide pas à pas")}</button></p>
            <div className="actions wrap">
              <button type="button" className={cfg.mail.gas.hasSecret ? "btn btn-ghost" : "btn btn-primary"} disabled={!!busy} onClick={newSecret}>{cfg.mail.gas.hasSecret ? t("Nouveau secret") : t("1. Générer le secret")}</button>
              {cfg.mail.gas.hasSecret && <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={showScript} aria-expanded={!!script}>{script ? t("Masquer le script") : t("Afficher le script à copier")}</button>}
            </div>
            {script && (
              <div className="gas-script">
                <p className="warn small">{t("Ce script contient le secret : ne le partagez pas et ne le publiez pas.")}</p>
                <textarea className="search" readOnly rows={10} dir="ltr" value={script} onFocus={e => e.target.select()} aria-label={t("Script Apps Script")} />
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { copy(script); setMsg({ type: "ok", text: t("Script copié.") }); }}>{t("Copier le script")}</button>
              </div>
            )}
            <label>{t("Adresse de l’application Web (déploiement Apps Script)")}
              <input dir="ltr" value={m.gasUrl} onChange={set("gasUrl")} placeholder="https://script.google.com/macros/s/…/exec" autoComplete="off" /></label>
            <label>{t("Nom de l’expéditeur")}<input value={m.fromName} onChange={set("fromName")} maxLength={100} /></label>
            <div className="actions wrap">
              <button className="btn btn-primary" disabled={!!busy}>{busy === "mail" ? "…" : t("Enregistrer")}</button>
              <button type="button" className="btn btn-ghost" disabled={!!busy || !ready.gas} onClick={gasPing}>{busy === "ping" ? "…" : t("Vérifier le relais")}</button>
            </div>
            {ping && <p className="success small" role="status">✓ {t("Le relais répond : envoi depuis {{email}} ; {{n}} e-mail(s) envoyé(s) aujourd’hui sur {{max}} ; quota Google restant : {{q}}.", { email: ping.email, n: ping.sentToday, max: ping.max, q: ping.googleQuota })}</p>}
          </form>

          <GasGuide cfg={cfg} pinged={!!ping} open={guideOpen} onToggle={setGuide} />

          <form className="card form" onSubmit={saveMail}>
            <h2>Brevo</h2>
            <p className="muted small">{t("Envoi par l’API Brevo en HTTPS : autorisé par Render (offre gratuite), 300 e-mails par jour gratuits.")}</p>
            <label>{t("Clé API Brevo")}
              <input type="password" dir="ltr" value={m.brevoKey} onChange={set("brevoKey")} autoComplete="new-password"
                     placeholder={cfg.mail.hasBrevoKey ? t("•••• enregistrée (se termine par {{end}}) — laisser vide pour la conserver", { end: cfg.mail.brevoKeyEnd }) : "xkeysib-…"} /></label>
            <div className="row2">
              <label>{t("Nom de l’expéditeur")}<input value={m.fromName} onChange={set("fromName")} maxLength={100} /></label>
              <label>{t("Adresse de l’expéditeur (confirmée dans Brevo)")}<input type="email" dir="ltr" value={m.fromEmail} onChange={set("fromEmail")} placeholder="vous@exemple.com" /></label>
            </div>
            <label>{t("Adresse de réponse (facultatif)")}<input type="email" dir="ltr" value={m.replyTo} onChange={set("replyTo")} /></label>
            <div className="actions wrap">
              <button className="btn btn-primary" disabled={!!busy}>{busy === "mail" ? "…" : t("Enregistrer")}</button>
              <button type="button" className="btn btn-ghost" disabled={!!busy || (!m.brevoKey && !cfg.mail.hasBrevoKey)} onClick={brevoCheck}>{busy === "check" ? "…" : t("Vérifier la clé et l’expéditeur")}</button>
              {cfg.mail.hasBrevoKey && <button type="button" className="btn btn-ghost danger" disabled={!!busy} onClick={() => confirm(t("Effacer la clé API Brevo ?")) && saveMail(null, { clearBrevoKey: true })}>{t("Effacer la clé")}</button>}
            </div>
            {check && (
              <div className="small" role="status">
                <p className="success">✓ {t("Clé acceptée : compte Brevo {{email}}", { email: check.account.email })}</p>
                {check.sender.found === true && check.sender.active && <p className="success">✓ {t("Expéditeur {{email}} confirmé dans Brevo.", { email: m.fromEmail })}</p>}
                {check.sender.found === true && !check.sender.active && <p className="error">{t("Expéditeur {{email}} présent dans Brevo mais pas encore confirmé : cliquez sur le lien reçu par e-mail.", { email: m.fromEmail })}</p>}
                {check.sender.found === false && <p className="error">{t("Expéditeur {{email}} absent de Brevo : ajoutez-le dans Brevo → Expéditeurs.", { email: m.fromEmail || "—" })}{check.sender.list?.length > 0 && <> {t("Expéditeurs connus :")} <bdi dir="ltr">{check.sender.list.join(", ")}</bdi></>}</p>}
              </div>
            )}
          </form>

          <div className="card form">
            <h2>{t("Tester l’envoi")}</h2>
            <label>{t("Envoyer un e-mail de test à")}<input type="email" dir="ltr" value={testTo} onChange={e => setTestTo(e.target.value)} /></label>
            <label>{t("Par")}
              <select value={testVia} onChange={e => setTestVia(e.target.value)}>
                <option value="">{t("Le transport principal (puis le secours)")}</option>{ALL.map(opt)}
              </select></label>
            <button type="button" className="btn btn-ghost" disabled={!!busy || !(testVia ? ready[testVia] : cfg.ready)} onClick={test}>{busy === "test" ? t("Envoi…") : t("Envoyer le test")}</button>
          </div>

          {cfg.log.length > 0 && (
            <div className="card">
              <h2>{t("Derniers envois")}</h2>
              <ul className="plain small mail-log">{cfg.log.map((l, i) => (
                <li key={i}><span className="muted">{new Date(l.at).toLocaleString(loc)}</span> · {NAMES[l.transport] || l.transport}{l.fallback ? ` (${t("secours")})` : ""} · {l.ok ? <span className="success-text">✓ {t("envoyé")}</span> : <span className="error-text">✗ {t(l.detail || l.code)}</span>}{l.toDomain && <span className="muted"> · @<bdi dir="ltr">{l.toDomain}</bdi></span>}</li>
              ))}</ul>
              <p className="muted small">{t("Ni le contenu ni l’adresse ne sont gardés (seulement le domaine) ; le journal est vidé au bout de 90 jours.")}</p>
            </div>
          )}

          <details className="card">
            <summary><strong>{t("Gmail (avancé)")}</strong> {ready.gmail ? <span className="success-text">✓ {cfg.email}</span> : <span className="muted small">{t("non configuré")}</span>}</summary>
            <p className="muted small">{t("Envoi par l’API Gmail (OAuth Google Cloud) : configuration plus longue, en 7 étapes.")}</p>
            <div className="actions wrap">
              <a className={`btn btn-ghost${clientReady ? "" : " disabled"}`} href={clientReady ? "/api/admin/email/connect" : undefined} aria-disabled={!clientReady}>{cfg.connected ? t("Reconnecter le compte Gmail") : t("Connecter le compte Gmail")}</a>
              {cfg.connected && <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={disconnect}>{t("Déconnecter")}</button>}
            </div>
            <form className="form" onSubmit={saveGmail}>
              <label>{t("ID client")}<input dir="ltr" value={gform.clientId} onChange={e => setG({ ...gform, clientId: e.target.value })} placeholder="xxxx.apps.googleusercontent.com" autoComplete="off" /></label>
              <label>{t("Secret client")}<input type="password" dir="ltr" value={gform.clientSecret} onChange={e => setG({ ...gform, clientSecret: e.target.value })} autoComplete="new-password"
                     placeholder={cfg.hasClientSecret ? t("•••••••• enregistré — laisser vide pour le conserver") : "GOCSPX-…"} /></label>
              <div className="actions"><button className="btn btn-ghost" disabled={!!busy}>{busy === "gmail" ? "…" : t("Enregistrer")}</button></div>
              <ol className="small">
                <li><a href="https://console.cloud.google.com/projectcreate" {...ext}>Google Cloud</a> : {t("créez un projet « YDNA ».")}</li>
                <li><a href="https://console.cloud.google.com/apis/library/gmail.googleapis.com" {...ext}>{t("Activez l’API Gmail")}</a> {t("pour ce projet.")}</li>
                <li><a href="https://console.cloud.google.com/auth/overview" {...ext}>{t("Écran de consentement")}</a> : {t("type Externe, nom « YDNA », e-mail d’assistance.")}</li>
                <li>{t("Onglet Audience : cliquez sur Publier l’application (statut « En production »). Sinon l’autorisation expire au bout de 7 jours.")}</li>
                <li><a href="https://console.cloud.google.com/auth/clients" {...ext}>{t("Clients")}</a> → {t("Créer un client → Application Web, avec cette URI de redirection autorisée :")}
                  <code className="copy" dir="ltr" onClick={() => copy(cfg.redirectUri)} title={t("Cliquer pour copier")}>{cfg.redirectUri}</code></li>
                <li>{t("Copiez l’ID client et le secret dans le formulaire, puis Enregistrer.")}</li>
                <li>{t("Connecter le compte Gmail : choisissez le compte d’expédition. Google affiche « Application non vérifiée » → Paramètres avancés → Accéder à YDNA, puis autorisez l’envoi d’e-mails.")}</li>
              </ol>
            </form>
          </details>

          <details className="card">
            <summary><strong>SMTP</strong> <span className="muted small">{ready.smtp ? `✓ ${cfg.mail.smtp.host}` : t("pour un autre hébergeur")}</span></summary>
            {cfg.onRender && <p className="warn small">{t("Render (offre gratuite) bloque les ports SMTP 25, 465 et 587 : ce transport ne fonctionnera qu’après un changement d’hébergeur ou d’offre.")}</p>}
            <form className="form" onSubmit={saveMail}>
              <div className="row2">
                <label>{t("Serveur SMTP")}<input dir="ltr" value={m.smtp.host} onChange={setS("host")} placeholder="smtp-relay.brevo.com" autoComplete="off" /></label>
                <label>{t("Port")}<input dir="ltr" inputMode="numeric" value={m.smtp.port} onChange={setS("port")} /></label>
              </div>
              <label className="check"><input type="checkbox" checked={m.smtp.secure} onChange={setS("secure")} /> {t("Connexion chiffrée dès le début (port 465)")}</label>
              <div className="row2">
                <label>{t("Identifiant")}<input dir="ltr" value={m.smtp.user} onChange={setS("user")} autoComplete="off" /></label>
                <label>{t("Mot de passe")}<input type="password" dir="ltr" value={m.smtp.pass} onChange={setS("pass")} autoComplete="new-password"
                       placeholder={cfg.mail.smtp.hasPass ? t("•••••••• enregistré — laisser vide pour le conserver") : ""} /></label>
              </div>
              <p className="muted small">{t("L’expéditeur est celui de Brevo ci-dessus (nom et adresse).")}</p>
              <div className="actions"><button className="btn btn-ghost" disabled={!!busy}>{busy === "mail" ? "…" : t("Enregistrer")}</button></div>
            </form>
          </details>
          {cfg.mail.updatedAt && <p className="muted small">{t("Modifié le {{date}} par {{who}}", { date: new Date(cfg.mail.updatedAt).toLocaleString(loc), who: cfg.mail.updatedBy })}</p>}
        </div>

        <div className="card help">
          <h2>{t("Mise en place du relais Google (une seule fois)")}</h2>
          <p><button type="button" className="btn btn-primary btn-sm" onClick={openGuide}>📘 {t("Ouvrir le guide pas à pas détaillé")}</button></p>
          <ol>
            <li>{t("Ici : « 1. Générer le secret », puis « Afficher le script à copier » et « Copier le script ».")}</li>
            <li><a href="https://script.google.com/home/projects/create" {...ext}>{t("Nouveau projet Apps Script")}</a> {t("(connecté au compte Google qui enverra les e-mails) : remplacez tout le code par le script copié, puis Enregistrer (nom « SmartDNA e-mails »).")}</li>
            <li>{t("Choisissez la fonction « autoriser » puis ▶ Exécuter : Google demande l’autorisation d’envoyer des e-mails en votre nom (« Application non vérifiée » → Paramètres avancés → Accéder).")}</li>
            <li>{t("Déployer → Nouveau déploiement → type « Application Web » ; Exécuter en tant que : moi ; Qui a accès : tout le monde ; Déployer.")}</li>
            <li>{t("Copiez l’adresse de l’application Web (elle finit par /exec), collez-la ici, Enregistrer, puis « Vérifier le relais » et envoyez un e-mail de test.")}</li>
          </ol>
          <p className="muted small">{t("Si vous créez un nouveau secret ou si le script change, collez-le à nouveau puis Déployer → Gérer les déploiements → modifier → Nouvelle version (l’adresse reste la même).")}</p>
          <h2>{t("Mise en place de Brevo (une seule fois)")}</h2>
          <ol>
            <li><a href={BREVO.signup} {...ext}>{t("Créez un compte Brevo gratuit")}</a> {t("(sans carte bancaire).")}</li>
            <li><a href={BREVO.senders} {...ext}>{t("Expéditeurs")}</a> : {t("ajoutez l’adresse d’expédition, puis cliquez sur le lien de confirmation reçu par e-mail.")}</li>
            <li><a href={BREVO.keys} {...ext}>{t("Clés API")}</a> : {t("créez une clé (nom « SmartDNA ») et copiez-la : Brevo ne la montre qu’une fois.")}</li>
            <li><a href={BREVO.ips} {...ext}>{t("IP autorisées")}</a> : {t("Render change d’adresse IP ; désactivez le blocage des IP inconnues, ou ajoutez les adresses sortantes du service (Render → service → Connect → Outbound).")}</li>
            <li>{t("Ici : collez la clé, l’adresse d’expédition, Enregistrer, puis « Vérifier la clé et l’expéditeur ».")}</li>
            <li>{t("Brevo devient le transport principal (si aucun n’était choisi) : envoyez un e-mail de test.")}</li>
          </ol>
          <p className="muted small">{t("Avec une adresse Gmail comme expéditeur, les e-mails partent mais arrivent plus souvent dans les spams. Avec un nom de domaine à vous, authentifié dans Brevo (SPF, DKIM), ils arrivent mieux : il suffira de changer l’adresse ici.")}</p>
          <p className="muted small">{t("Les secrets sont chiffrés en base et ne sont jamais réaffichés.")}</p>
        </div>
      </div>
    </>
  );
}
