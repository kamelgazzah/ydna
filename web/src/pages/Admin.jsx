import { useEffect, useState } from "react";
import { APP_VERSION } from "../lib/version.js";
import EmailSettings from "../components/admin/EmailSettings.jsx";
import UsersAdmin from "../components/admin/UsersAdmin.jsx";
import TreeAdmin from "../components/admin/TreeAdmin.jsx";

const TABS = [
  { id: "users", label: "Utilisateurs" },
  { id: "trees", label: "Arbres" },
  { id: "email", label: "E-mail (en pause)" },
  { id: "roadmap", label: "Roadmap" },
  { id: "changelog", label: "Changelog" },
  { id: "manuel", label: "Manuel technique" },
];

export default function Admin() {
  const [tab, setTab] = useState(() => (TABS.some(t => t.id === location.hash.slice(1)) ? location.hash.slice(1) : "users"));
  const choose = id => { setTab(id); history.replaceState(null, "", `/admin#${id}`); };

  return (
    <section className="container page">
      <div className="admin-head">
        <div>
          <p className="kicker">Administration</p>
          <h1>Pilotage de la plateforme</h1>
        </div>
        <span className="version-pill">YDNA {APP_VERSION}</span>
      </div>

      <div className="tabs" role="tablist">
        {TABS.map(t => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "tab active" : "tab"}
                  onClick={() => choose(t.id)}>{t.label}</button>
        ))}
      </div>

      {tab === "users" ? <UsersAdmin /> : tab === "trees" ? <TreeAdmin /> : tab === "email" ? <EmailSettings /> : <MarkdownDoc name={tab} />}
    </section>
  );
}

function MarkdownDoc({ name }) {
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setDoc(null); setError("");
    fetch(`/api/admin/docs/${name}`, { credentials: "include" })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setDoc)
      .catch(s => setError(s === 403 ? "Accès réservé à l’administrateur." : "Document indisponible."));
  }, [name]);
  if (error) return <p className="error">{error}</p>;
  if (!doc) return <p className="muted">Chargement…</p>;
  // Trusted content: Markdown files from the repository, rendered by the server, admin only
  return <article className="card md" dangerouslySetInnerHTML={{ __html: doc.html }} />;
}
