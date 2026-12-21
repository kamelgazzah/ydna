import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { locale } from "../i18n/index.js";

// V0.8.97 — rescue mode: banner while the database is down, and the rescue sign-in page (/rescue).
const fmt = d => (d ? new Date(d).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "medium" }) : "—");

/** Database state read from /api/config; checked again every minute while it is not « up ». */
export function useDbStatus() {
  const [db, setDb] = useState("up");
  useEffect(() => {
    let stop = false, timer;
    const read = () => fetch("/api/config").then(r => r.json()).then(c => {
      if (stop) return;
      setDb(c.db || "up");
      if (c.db && c.db !== "up") timer = setTimeout(read, 60_000);
    }).catch(() => { if (!stop) timer = setTimeout(read, 60_000); });
    read();
    return () => { stop = true; clearTimeout(timer); };
  }, []);
  return db;
}

export function RescueBanner() {
  const { t } = useTranslation();
  const db = useDbStatus();
  if (db === "up") return null;
  return (
    <div className="rescue-banner" role="alert">
      ⚠ {db === "starting" ? t("Démarrage en cours : la base de données se connecte…")
        : t("Base de données indisponible : l’application fonctionne en mode secours, les données ne peuvent pas être lues pour l’instant.")}{" "}
      {db === "down" && <Link to="/rescue">{t("Connexion de secours")}</Link>}
    </div>
  );
}

export default function Rescue() {
  const { t } = useTranslation();
  const [st, setSt] = useState(null);       // /api/rescue/state
  const [info, setInfo] = useState(null);   // /api/rescue/status (signed in)
  const [form, setForm] = useState({ email: "", password: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const load = async () => {
    try {
      const s = await api("/api/rescue/state");
      setSt(s);
      if (s.signedIn) setInfo(await api("/api/rescue/status")); else setInfo(null);
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { load(); const a = setInterval(load, 15_000), b = setInterval(() => setNow(Date.now()), 1000); return () => { clearInterval(a); clearInterval(b); }; }, []);

  const login = async e => {
    e.preventDefault(); setBusy(true); setErr("");
    try { await api("/api/rescue/login", { method: "POST", body: form }); setForm({ email: form.email, password: "" }); await load(); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const retry = async () => {
    setBusy(true); setErr("");
    try { const r = await api("/api/rescue/retry", { method: "POST" }); if (!r.ok) setErr(t("La base ne répond toujours pas.")); await load(); }
    catch (x) { setErr(x.message); await load(); } finally { setBusy(false); }
  };
  const logout = async () => { await api("/api/rescue/logout", { method: "POST" }).catch(() => {}); load(); };

  if (!st) return <section className="container page"><p className="muted">{t("Chargement…")}</p></section>;
  const left = info?.db.nextAt ? Math.max(0, Math.round((new Date(info.db.nextAt) - now) / 1000)) : null;
  const prov = { neon: "Neon", layerbase: "Layerbase", local: t("PostgreSQL local"), hosted: t("PostgreSQL hébergé") };

  return (
    <section className="container page rescue-page">
      <p className="kicker">{t("Mode secours")}</p>
      <h1>{t("Connexion de secours")}</h1>
      {st.db === "up" ? (
        <div className="card"><p className="status-line good"><span aria-hidden="true">✓</span> {t("La base de données fonctionne : connectez-vous normalement.")}</p>
          <Link className="btn btn-primary" to="/login">{t("Se connecter")}</Link></div>
      ) : !st.signedIn ? (
        <form className="card form" onSubmit={login}>
          <p className="muted small">{t("Réservée à l’administrateur quand la base de données ne répond pas. Les identifiants sont ceux réglés dans Render (RESCUE_ADMIN_EMAIL, RESCUE_ADMIN_PASSWORD_HASH).")}</p>
          {!st.configured && <p className="warn">{t("Connexion de secours non configurée sur ce serveur.")}</p>}
          <label>{t("E-mail")}<input type="email" autoComplete="username" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></label>
          <label>{t("Mot de passe")}<input type="password" autoComplete="current-password" required value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} /></label>
          {err && <p className="error" role="alert">{err}</p>}
          <div className="actions"><button className="btn btn-primary" disabled={busy || !st.configured}>{busy ? t("Connexion…") : t("Se connecter en secours")}</button></div>
        </form>
      ) : info && (
        <div className="card">
          <h2>{t("Base de données")} <span className="muted small">· {prov[info.db.provider] || info.db.provider}</span></h2>
          <p className="status-line critical"><span aria-hidden="true">✕</span> {t("Indisponible depuis le {{d}}", { d: fmt(info.db.since) })}</p>
          {info.db.lastError && <p className="small"><b>{t("Dernière erreur")}</b> ({fmt(info.db.lastError.at)}) : <code dir="ltr">{[info.db.lastError.code, info.db.lastError.message].filter(Boolean).join(" · ")}</code></p>}
          <dl className="kv">
            <dt>{t("Essais")}</dt><dd>{info.db.attempts}</dd>
            <dt>{t("Prochain essai")}</dt><dd>{left === null ? "—" : t("dans {{n}} s", { n: left })}</dd>
            <dt>{t("Application")}</dt><dd dir="ltr">SmartDNA {info.app.version} · Node {info.app.node}</dd>
            <dt>{t("Session de secours")}</dt><dd><bdi>{info.session.email}</bdi> · {t("jusqu’à {{d}}", { d: fmt(info.session.exp) })}</dd>
          </dl>
          {err && <p className="error" role="alert">{err}</p>}
          <div className="actions">
            <button className="btn btn-primary" disabled={busy} onClick={retry}>{busy ? t("Essai…") : t("Réessayer maintenant")}</button>
            <button className="btn btn-ghost" onClick={logout}>{t("Se déconnecter")}</button>
          </div>
          <p className="muted small">{t("Que faire : vérifiez l’état de l’hébergeur de la base (quota, pause, panne) ; si l’adresse a changé, mettez à jour DATABASE_URL dans Render. Le serveur reprend seul dès que la base répond.")}</p>
        </div>
      )}
    </section>
  );
}
