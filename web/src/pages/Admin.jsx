import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { APP_VERSION } from "../lib/version.js";
import EmailSettings from "../components/admin/EmailSettings.jsx";
import UsersAdmin from "../components/admin/UsersAdmin.jsx";
import TreeAdmin from "../components/admin/TreeAdmin.jsx";
import SystemAdmin from "../components/admin/SystemAdmin.jsx";

const TABS = [
  { id: "users", label: "Utilisateurs" },
  { id: "trees", label: "Arbres" },
  { id: "system", label: "Base de données et application" },
  { id: "email", label: "E-mail (en pause)" },
  { id: "roadmap", label: "Roadmap" },
  { id: "changelog", label: "Changelog" },
  { id: "manuel", label: "Manuel technique" },
];

export default function Admin() {
  const { t } = useTranslation();
  const [tab, setTab] = useState(() => (TABS.some(x => x.id === location.hash.slice(1)) ? location.hash.slice(1) : "users"));
  const choose = id => { setTab(id); history.replaceState(null, "", `/admin#${id}`); };

  return (
    <section className="container page">
      <div className="admin-head">
        <div>
          <p className="kicker">{t("Administration")}</p>
          <h1>{t("Pilotage de la plateforme")}</h1>
        </div>
        <span className="version-pill" dir="ltr">YDNA {APP_VERSION}</span>
      </div>

      <div className="tabs" role="tablist">
        {TABS.map(x => (
          <button key={x.id} role="tab" aria-selected={tab === x.id} className={tab === x.id ? "tab active" : "tab"}
                  onClick={() => choose(x.id)}>{t(x.label)}</button>
        ))}
      </div>

      {tab === "users" ? <UsersAdmin /> : tab === "trees" ? <TreeAdmin /> : tab === "system" ? <SystemAdmin /> : tab === "email" ? <EmailSettings /> : <MarkdownDoc name={tab} />}
    </section>
  );
}

function MarkdownDoc({ name }) {
  const { t, i18n } = useTranslation();
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setDoc(null); setError("");
    fetch(`/api/admin/docs/${name}`, { credentials: "include" })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setDoc)
      .catch(s => setError(s === 403 ? "Accès réservé à l’administrateur." : "Document indisponible."));
  }, [name]);
  if (error) return <p className="error">{t(error)}</p>;
  if (!doc) return <p className="muted">{t("Chargement…")}</p>;
  // Trusted content: Markdown files from the repository, rendered by the server, admin only. Written in French.
  return (
    <>
      {i18n.language !== "fr" && <p className="muted small">{t("Ce document de pilotage est rédigé en français.")}</p>}
      <article className="card md" dir="ltr" lang="fr" dangerouslySetInnerHTML={{ __html: doc.html }} />
    </>
  );
}
