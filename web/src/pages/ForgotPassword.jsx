import { useState } from "react";
import { Link } from "react-router-dom";
import { authClient } from "../lib/auth-client.js";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async e => {
    e.preventDefault();
    setBusy(true); setError("");
    const { error } = await authClient.requestPasswordReset({ email: email.trim(), redirectTo: "/set-password" });
    setBusy(false);
    if (error && error.status === 429) return setError("Trop de demandes : réessayez dans quelques minutes.");
    setSent(true);   // same answer whether the address exists or not
  };

  return (
    <section className="auth-wrap">
      <div className="card auth-card">
        <h1>Mot de passe oublié</h1>
        {sent ? (
          <>
            <p className="muted">Si un compte existe pour <strong>{email}</strong>, un e-mail vient d’être envoyé avec un lien valable 24 heures. Pensez à vérifier les spams.</p>
            <Link to="/login" className="btn btn-ghost">Retour à la connexion</Link>
          </>
        ) : (
          <form className="form" onSubmit={submit}>
            <p className="muted">Indiquez l’adresse e-mail de votre compte : vous recevrez un lien pour choisir un nouveau mot de passe.</p>
            <p className="warn small">L’envoi automatique d’e-mails est momentanément suspendu. Si vous ne recevez rien, demandez un nouveau lien à l’administrateur.</p>
            <label>E-mail<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="btn btn-primary" disabled={busy}>{busy ? "…" : "Recevoir le lien"}</button>
            <Link to="/login" className="link center-text">Retour à la connexion</Link>
          </form>
        )}
      </div>
    </section>
  );
}
