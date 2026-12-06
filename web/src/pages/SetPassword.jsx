import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { authClient } from "../lib/auth-client.js";

// Reached from the e-mailed link (invitation or "forgot password"): /set-password?token=… (or ?error=INVALID_TOKEN)
export default function SetPassword() {
  const { t } = useTranslation();
  const q = new URLSearchParams(location.search);
  const token = q.get("token");
  const linkError = q.get("error");
  const navigate = useNavigate();
  const [pwd, setPwd] = useState({ a: "", b: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  if (!token || linkError) {
    return (
      <section className="auth-wrap">
        <div className="card auth-card">
          <h1>{t("Lien invalide")}</h1>
          <p className="muted">{t("Ce lien a expiré ou a déjà été utilisé. Les liens sont valables 24 heures et ne servent qu’une fois.")}</p>
          <Link to="/forgot-password" className="btn btn-primary">{t("Recevoir un nouveau lien")}</Link>
        </div>
      </section>
    );
  }

  const submit = async e => {
    e.preventDefault();
    setError("");
    if (pwd.a.length < 10) return setError("Le mot de passe doit contenir au moins 10 caractères.");
    if (pwd.a !== pwd.b) return setError("Les deux mots de passe ne sont pas identiques.");
    setBusy(true);
    const { error } = await authClient.resetPassword({ newPassword: pwd.a, token });
    setBusy(false);
    if (error) return setError(error.code === "INVALID_TOKEN" ? "Ce lien a expiré ou a déjà été utilisé." : error.message || "Enregistrement impossible.");
    history.replaceState(null, "", "/set-password");    // the token is consumed: remove it from the address bar
    setDone(true);
  };

  if (done) {
    return (
      <section className="auth-wrap">
        <div className="card auth-card">
          <h1>{t("Mot de passe enregistré")}</h1>
          <p className="muted">{t("Votre compte est actif. Connectez-vous avec votre adresse e-mail et ce mot de passe.")}</p>
          <button className="btn btn-primary" onClick={() => navigate("/login")}>{t("Se connecter")}</button>
        </div>
      </section>
    );
  }

  return (
    <section className="auth-wrap">
      <form className="card auth-card form-center" onSubmit={submit}>
        <h1>{t("Définir mon mot de passe")}</h1>
        <p className="muted">{t("Choisissez un mot de passe d’au moins 10 caractères.")}</p>
        <div className="form">
          <label>{t("Nouveau mot de passe")}
            <input type="password" dir="ltr" required minLength={10} autoComplete="new-password" value={pwd.a} onChange={e => setPwd({ ...pwd, a: e.target.value })} />
          </label>
          <label>{t("Confirmer le mot de passe")}
            <input type="password" dir="ltr" required minLength={10} autoComplete="new-password" value={pwd.b} onChange={e => setPwd({ ...pwd, b: e.target.value })} />
          </label>
          {error && <p className="error" role="alert">{t(error)}</p>}
          <button className="btn btn-primary" disabled={busy}>{busy ? "…" : t("Enregistrer mon mot de passe")}</button>
        </div>
      </form>
    </section>
  );
}
