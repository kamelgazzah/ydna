import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { APP_VERSION } from "../lib/version.js";
import EmailSettings from "../components/admin/EmailSettings.jsx";
import UsersAdmin from "../components/admin/UsersAdmin.jsx";
import TreeAdmin from "../components/admin/TreeAdmin.jsx";
import PhyloAdmin from "../components/admin/PhyloAdmin.jsx";
import SystemAdmin from "../components/admin/SystemAdmin.jsx";
import { DbBadge } from "../components/admin/TreeBackup.jsx";
import SignupsAdmin from "../components/admin/SignupsAdmin.jsx";
import { api } from "../lib/api.js";
import SharesAdmin from "../components/admin/SharesAdmin.jsx";
import ProposalsAdmin from "../components/admin/ProposalsAdmin.jsx";
import SiteAdmin from "../components/admin/SiteAdmin.jsx";
import SurnamesAdmin from "../components/admin/SurnamesAdmin.jsx";
import SiteMessages from "../components/admin/SiteMessages.jsx";
import PopulationAdmin from "../components/admin/PopulationAdmin.jsx";
import PredictAdmin from "../components/admin/PredictAdmin.jsx";

const TABS = [
  { id: "signups", label: "Demandes d’inscription" },
  { id: "users", label: "Utilisateurs" },
  { id: "trees", label: "Arbres" },
  { id: "phylo", label: "Phylogénie" },
  { id: "population", label: "Population" },
  { id: "prediction", label: "Prédiction STR" },
  { id: "site", label: "Site public" },
  { id: "surnames", label: "Noms de famille" },
  { id: "messages", label: "Messages du site" },
  { id: "proposals", label: "Propositions" },
  { id: "shares", label: "Partages" },
  { id: "system", label: "Base de données et application" },
  { id: "email", label: "E-mail" },
  { id: "roadmap", label: "Roadmap" },
  { id: "changelog", label: "Changelog" },
  { id: "manuel", label: "Manuel technique" },
];

export default function Admin() {
  const { t } = useTranslation();
  const [tab, setTab] = useState(() => (TABS.some(x => x.id === location.hash.slice(1)) ? location.hash.slice(1) : "users"));
  const choose = id => { setTab(id); history.replaceState(null, "", `/admin#${id}`); };
  // a link to /admin#signups (notification) while already on this page switches the tab
  const loc = useLocation();
  useEffect(() => { const h = loc.hash.slice(1); if (TABS.some(x => x.id === h)) setTab(h); }, [loc.hash, loc.key]);
  const [pending, setPending] = useState(0);      // sign-up requests waiting (badge on the tab)
  useEffect(() => { api("/api/admin/signups?status=pending").then(d => setPending(d.counts.pending)).catch(() => {}); }, []);
  const [mailOff, setMailOff] = useState(false);   // V0.8.34: no e-mail can be sent (banner)
  useEffect(() => { api("/api/admin/email/ready").then(d => setMailOff(!d.ready)).catch(() => {}); }, [tab]);
  const [messages, setMessages] = useState(0);    // V0.8.37: new messages of the public site (badge on the tab)
  useEffect(() => { api("/api/admin/site/inquiries/count").then(d => setMessages(d.new)).catch(() => {}); }, []);
  const [proposals, setProposals] = useState(0);  // V0.6.17: proposals to handle (badge on the tab)
  useEffect(() => { api("/api/admin/proposals?status=open").then(d => setProposals((d.counts.pending || 0) + (d.counts.info || 0))).catch(() => {}); }, []);

  return (
    <section className="container page">
      <div className="admin-head">
        <div>
          <p className="kicker">{t("Administration")}</p>
          <h1>{t("Pilotage de la plateforme")}</h1>
        </div>
        <div className="admin-pills">
          <DbBadge onOpen={() => choose("system")} />
          <span className="version-pill" dir="ltr">YDNA {APP_VERSION}</span>
        </div>
      </div>

      {mailOff && tab !== "email" && (
        <p className="warn admin-mail-off" role="status">✉ {t("Aucun e-mail ne part (invitations, mots de passe, alertes) : configurez l’envoi.")}{" "}
          <button type="button" className="link-btn" onClick={() => choose("email")}>{t("Configurer l’envoi d’e-mails")}</button></p>
      )}
      <div className="tabs" role="tablist">
        {TABS.map(x => (
          <button key={x.id} role="tab" aria-selected={tab === x.id} className={tab === x.id ? "tab active" : "tab"}
                  onClick={() => choose(x.id)}>{t(x.label)}{x.id === "signups" && pending > 0 && <span className="tab-count">{pending}</span>}{x.id === "proposals" && proposals > 0 && <span className="tab-count">{proposals}</span>}{x.id === "messages" && messages > 0 && <span className="tab-count">{messages}</span>}</button>
        ))}
      </div>

      {tab === "signups" ? <SignupsAdmin onCount={setPending} /> : tab === "users" ? <UsersAdmin /> : tab === "trees" ? <TreeAdmin /> : tab === "phylo" ? <PhyloAdmin /> : tab === "population" ? <PopulationAdmin /> : tab === "prediction" ? <PredictAdmin /> : tab === "site" ? <SiteAdmin /> : tab === "surnames" ? <SurnamesAdmin /> : tab === "messages" ? <SiteMessages onCount={setMessages} /> : tab === "shares" ? <SharesAdmin /> : tab === "proposals" ? <ProposalsAdmin onCount={setProposals} /> :tab === "system" ? <SystemAdmin /> : tab === "email" ? <EmailSettings /> : <MarkdownDoc name={tab} />}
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
