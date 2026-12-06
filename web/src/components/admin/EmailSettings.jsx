import { useEffect, useState } from "react";
import { authClient } from "../../lib/auth-client.js";
import { api } from "../../lib/api.js";

export default function EmailSettings() {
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
    if (q.get("email_connected")) setMsg({ type: "ok", text: `Compte Gmail connecté : ${q.get("email_connected")}. Envoyez un e-mail de test pour vérifier.` });
    if (q.get("email_error")) setMsg({ type: "error", text: q.get("email_error") });
    if (q.get("email_connected") || q.get("email_error")) history.replaceState(null, "", "/admin#email");
  }, []);
  useEffect(() => { setTestTo(session?.user?.email || ""); }, [session?.user?.email]);

  const set = k => e => setForm({ ...form, [k]: e.target.value });

  const run = async (name, fn) => {
    setBusy(name); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ type: "error", text: e.message, detail: e.data?.detail }); }
    setBusy("");
  };

  const save = e => { e.preventDefault(); run("save", async () => { load(await api("/api/admin/email", { method: "PUT", body: form })); setMsg({ type: "ok", text: "Client OAuth enregistré." }); }); };
  const disconnect = () => run("disc", async () => { load(await api("/api/admin/email/disconnect", { method: "POST" })); setMsg({ type: "ok", text: "Compte Gmail déconnecté." }); });
  const test = () => run("test", async () => {
    const r = await api("/api/admin/email/test", { method: "POST", body: { to: testTo } });
    setMsg({ type: "ok", text: `E-mail de test envoyé de ${r.from} à ${r.to}. Vérifiez la boîte de réception (et les spams).` });
  });
  const copy = t => navigator.clipboard?.writeText(t);

  if (!cfg) return msg ? <p className="error">{msg.text}</p> : <p className="muted">Chargement…</p>;
  const clientReady = cfg.clientId && cfg.hasClientSecret;

  return (
    <>
    <div className="warn" style={{ marginBottom: "1rem" }}>
      <strong>Envoi d’e-mails en pause.</strong> Render bloque le SMTP (ports 25, 465, 587) et le choix du fournisseur est reporté
      (Gmail API ci-dessous, ou Brevo/Mailjet : voir la roadmap). En attendant, les liens d’invitation et de mot de passe
      s’affichent dans <em>Utilisateurs</em> : transmettez-les vous-même.
    </div>
    <div className="grid2 smtp">
      <div className="stack">
        <div className="card">
          <h2>État de l’envoi</h2>
          {cfg.connected
            ? <p className="success">✓ Connecté : les e-mails partent de <strong>{cfg.email}</strong>{cfg.connectedAt && <> (depuis le {new Date(cfg.connectedAt).toLocaleDateString("fr-FR")})</>}.</p>
            : <p className="error">Aucun compte Gmail connecté : les e-mails (invitations, mots de passe) ne peuvent pas partir.</p>}
          {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}{msg.detail && <code className="detail">{msg.detail}</code>}</div>}
          <div className="actions wrap">
            <a className={`btn btn-primary${clientReady ? "" : " disabled"}`} href={clientReady ? "/api/admin/email/connect" : undefined}
               aria-disabled={!clientReady}>{cfg.connected ? "Reconnecter le compte Gmail" : "Connecter le compte Gmail"}</a>
            {cfg.connected && <button type="button" className="btn btn-ghost" disabled={!!busy} onClick={disconnect}>Déconnecter</button>}
          </div>
          {!clientReady && <p className="muted small">Enregistrez d’abord le client OAuth (formulaire ci-dessous).</p>}
        </div>

        <form className="card form" onSubmit={save}>
          <h2>Client OAuth Google</h2>
          <label>Nom de l’expéditeur<input value={form.fromName} onChange={set("fromName")} maxLength={100} /></label>
          <label>ID client<input required value={form.clientId} onChange={set("clientId")} placeholder="xxxx.apps.googleusercontent.com" autoComplete="off" /></label>
          <label>Secret client
            <input type="password" value={form.clientSecret} onChange={set("clientSecret")} autoComplete="new-password"
                   placeholder={cfg.hasClientSecret ? "•••••••• enregistré — laisser vide pour le conserver" : "GOCSPX-…"} />
          </label>
          {cfg.updatedAt && <p className="muted small">Modifié le {new Date(cfg.updatedAt).toLocaleString("fr-FR")} par {cfg.updatedBy}</p>}
          <div className="actions"><button className="btn btn-primary" disabled={!!busy}>{busy === "save" ? "…" : "Enregistrer"}</button></div>
          <p className="muted small">Changer d’ID client ou de secret oblige à reconnecter le compte Gmail.</p>
        </form>

        <div className="card form">
          <h2>Tester l’envoi</h2>
          <label>Envoyer un e-mail de test à<input type="email" value={testTo} onChange={e => setTestTo(e.target.value)} /></label>
          <button type="button" className="btn btn-ghost" disabled={!!busy || !cfg.connected} onClick={test}>{busy === "test" ? "Envoi…" : "Envoyer le test"}</button>
        </div>
      </div>

      <div className="card help">
        <h2>Mise en place (une seule fois)</h2>
        <p className="muted small">Render bloque le SMTP : YDNA envoie ses e-mails par l’API Gmail (HTTPS). Utilisez un compte Gmail <strong>dédié</strong> à l’expédition.</p>
        <ol>
          <li>Ouvrez <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener noreferrer">Google Cloud</a> et créez un projet « YDNA ».</li>
          <li><a href="https://console.cloud.google.com/apis/library/gmail.googleapis.com" target="_blank" rel="noopener noreferrer">Activez l’API Gmail</a> pour ce projet.</li>
          <li><a href="https://console.cloud.google.com/auth/overview" target="_blank" rel="noopener noreferrer">Écran de consentement</a> : type <em>Externe</em>, nom « YDNA », e-mail d’assistance.</li>
          <li>Onglet <em>Audience</em> : cliquez sur <strong>Publier l’application</strong> (statut « En production »). Sinon l’autorisation expire au bout de 7 jours.</li>
          <li><a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noopener noreferrer">Clients</a> → <em>Créer un client</em> → <em>Application Web</em>, avec cette URI de redirection autorisée :
            <code className="copy" onClick={() => copy(cfg.redirectUri)} title="Cliquer pour copier">{cfg.redirectUri}</code>
          </li>
          <li>Copiez l’ID client et le secret dans le formulaire, puis <strong>Enregistrer</strong>.</li>
          <li><strong>Connecter le compte Gmail</strong> : choisissez le compte d’expédition. Google affiche « Application non vérifiée » → <em>Paramètres avancés</em> → <em>Accéder à YDNA</em>, puis autorisez l’envoi d’e-mails.</li>
          <li>Envoyez un e-mail de test.</li>
        </ol>
        <p className="muted small">Les secrets sont chiffrés en base et ne sont jamais réaffichés. Limite Gmail : environ 500 envois par jour.</p>
      </div>
    </div>
    </>
  );
}
