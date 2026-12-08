import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { authClient } from "../lib/auth-client.js";

// Better Auth / server messages (English) -> French keys of the dictionaries
const MESSAGES = {
  "This e-mail address is not allowed on this site.": "Cette adresse e-mail n’est pas autorisée sur ce site.",
  "This account is disabled.": "Ce compte est désactivé. Contactez l’administrateur.",
  "Invalid email or password": "E-mail ou mot de passe incorrect.",
  "User already exists. Use another email.": "Un compte existe déjà avec cette adresse : connectez-vous.",
  "Your sign-up request is waiting for the administrator's approval.": "Votre demande d’inscription est en attente de validation par l’administrateur.",
  "Your sign-up request was not accepted.": "Votre demande d’inscription n’a pas été acceptée.",
};

export default function Login() {
  const { t, i18n } = useTranslation();
  const msg = err => (err?.message ? t(MESSAGES[err.message] || err.message) : t("Une erreur est survenue."));
  const { data: session } = authClient.useSession();
  const navigate = useNavigate();
  // V0.6.14: back to the page asked before sign-in (a shared link…): a path of this site only
  const nextRaw = new URLSearchParams(location.search).get("next") || "";
  const next = /^\/(?!\/)[\w\-/?=&%.]*$/.test(nextRaw) ? nextRaw : "/start";
  // Accounts are created by the admin. "?signup=1" keeps direct sign-up for the bootstrap of the first admin only.
  const bootstrap = new URLSearchParams(location.search).has("signup");
  const [mode, setMode] = useState(bootstrap ? "signup" : "signin");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [google, setGoogle] = useState(false);

  useEffect(() => {
    fetch("/api/config").then(r => r.json()).then(c => setGoogle(Boolean(c.google))).catch(() => {});
    const e = new URLSearchParams(location.search).get("error");
    if (e) setError("Connexion Google refusée : cette adresse n’est pas autorisée.");
  }, []);

  // V0.6.3: /start sends to the only module the user can open, or lets him choose (Msaken / haplogroup tree)
  if (session) return <Navigate to={next} replace />;

  const set = k => e => setForm({ ...form, [k]: e.target.value });

  const submit = async e => {
    e.preventDefault();
    setError(""); setBusy(true);
    const { data, error } = mode === "signin"
      ? await authClient.signIn.email({ email: form.email, password: form.password })
      : await authClient.signUp.email({ email: form.email, password: form.password, name: form.name || form.email });
    setBusy(false);
    if (error) return setError(msg(error));
    // V0.6.0: interface in the language of the account
    if (data?.user?.lang && data.user.lang !== i18n.language) i18n.changeLanguage(data.user.lang);
    navigate(next);
  };

  const withGoogle = () =>
    authClient.signIn.social({ provider: "google", callbackURL: "/start", errorCallbackURL: "/login" });

  return (
    <section className="auth-wrap">
      <div className="card auth-card">
        <h1>{mode === "signin" ? t("Connexion") : t("Créer le compte administrateur")}</h1>
        <p className="muted">{mode === "signin" ? t("Votre identifiant est votre adresse e-mail.") : t("Réservé à l’initialisation de la plateforme.")}</p>

        {google && mode === "signin" && (
          <>
            <button type="button" className="btn btn-google" onClick={withGoogle}>
              <svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.3-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.3-.4-3.5z"/></svg>
              {t("Continuer avec Google")}
            </button>
            <div className="sep"><span>{t("ou")}</span></div>
          </>
        )}

        <form onSubmit={submit} className="form">
          {mode === "signup" && (
            <label>{t("Nom")}<input value={form.name} onChange={set("name")} autoComplete="name" /></label>
          )}
          <label>{t("E-mail")}<input type="email" dir="ltr" required value={form.email} onChange={set("email")} autoComplete="email" /></label>
          <label>{t("Mot de passe")}
            <input type="password" dir="ltr" required minLength={10} value={form.password} onChange={set("password")}
              autoComplete={mode === "signin" ? "current-password" : "new-password"} />
          </label>
          {error && <p className="error" role="alert">{t(error)}</p>}
          <button className="btn btn-primary" disabled={busy}>
            {busy ? "…" : mode === "signin" ? t("Se connecter") : t("Créer le compte")}
          </button>
        </form>

        {mode === "signin"
          ? <Link to="/forgot-password" className="link">{t("Mot de passe oublié ?")}</Link>
          : <button type="button" className="link" onClick={() => setMode("signin")}>{t("J’ai déjà un compte : me connecter")}</button>}
        {mode === "signin" && <p className="small" style={{ marginTop: "1rem" }}>{t("Pas encore de compte ?")} <Link to="/signup" className="link">{t("Créer un compte")}</Link></p>}
      </div>
    </section>
  );
}
