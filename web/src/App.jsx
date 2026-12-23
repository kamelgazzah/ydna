import { useEffect, useRef } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { authClient } from "./lib/auth-client.js";
import { LANGS, YSNP_LANGS, YSNP_KEY, inYsnpPath, baseLang, staticSite } from "./i18n/index.js";
import UserBadge from "./components/UserBadge.jsx";
import Home from "./pages/Home.jsx";
import Login from "./pages/Login.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Profile from "./pages/Profile.jsx";
import Admin from "./pages/Admin.jsx";
import SetPassword from "./pages/SetPassword.jsx";
import ForgotPassword from "./pages/ForgotPassword.jsx";
import Tree from "./pages/Tree.jsx";
import Persons from "./pages/Persons.jsx";
import { KinPage, RelationPage } from "./pages/Kin.jsx";
import Signup from "./pages/Signup.jsx";
import MySpace from "./pages/MySpace.jsx";
import Notifications from "./components/Notifications.jsx";
import Start from "./pages/Start.jsx";
import Ysnp from "./pages/Ysnp.jsx";
import HaplotypesPage from "./pages/HaplotypesPage.jsx";
import SubgroupsPage from "./pages/SubgroupsPage.jsx";
import MapPage from "./pages/MapPage.jsx";
import Library from "./pages/Library.jsx";
import StoryPage from "./components/library/Stories.jsx";
import SharedView from "./pages/SharedView.jsx";
import ChartPage from "./pages/ChartPage.jsx";
import Rescue, { RescueBanner } from "./pages/Rescue.jsx";
import { ImportWatch } from "./components/ysnp/ImportWatch.jsx";
import { useModules, phyloHome } from "./lib/modules.js";
import { HelpProvider } from "./components/help/Help.jsx";
import { isSharedView, setOverlay } from "./lib/viewstate.js";

function LangSwitch() {
  const { t, i18n } = useTranslation();
  const { data: session } = authClient.useSession();
  const loc = useLocation();
  const ysnp = inYsnpPath(loc.pathname);
  // V0.8.27: Chinese only in the Y-SNP tree — back to the usual language elsewhere, Chinese again when coming back
  useEffect(() => {
    const zh = localStorage.getItem(YSNP_KEY) === "zh";
    if (ysnp && zh && i18n.language !== "zh") i18n.changeLanguage("zh");
    else if (!ysnp && i18n.language === "zh") i18n.changeLanguage(baseLang());
  }, [ysnp]);   // eslint-disable-line react-hooks/exhaustive-deps
  // V0.6.0: the language is kept with the account (interface after sign-in, e-mails)
  const choose = id => {
    if (YSNP_LANGS.some(l => l.id === id)) { localStorage.setItem(YSNP_KEY, id); i18n.changeLanguage(id); return; }
    localStorage.removeItem(YSNP_KEY);
    i18n.changeLanguage(id); if (session?.user && session.user.lang !== id) authClient.updateUser({ lang: id }).catch(() => {});
  };
  return (
    <div className="lang-switch" role="group" aria-label={t("Langue")}>
      {(ysnp ? [...LANGS, ...YSNP_LANGS] : LANGS).map(l => (
        <button key={l.id} type="button" lang={l.id} title={l.label} aria-pressed={i18n.language === l.id}
                className={i18n.language === l.id ? "active" : ""} onClick={() => choose(l.id)}>
          {l.short}
        </button>
      ))}
    </div>
  );
}

const SHARE_PATH = /^\/(tree|ysnp)\/s\//;
// V0.8.77: pages opened from a shared link (trees, Y-SNP, published charts): bare header, no footer
const BARE_PATH = /^\/((tree|ysnp)\/s|g)\//;

function Header() {
  const { t } = useTranslation();
  const { data: session } = authClient.useSession();
  const user = session?.user;
  const mods = useModules();
  const loc = useLocation();
  const inYsnp = loc.pathname.startsWith("/ysnp");
  const phylo = mods?.phylo || [];
  // V0.6.14: a shared link (public or private, signed in or not) — no menu, only the brand and the languages
  const bare = BARE_PATH.test(loc.pathname);
  return (
    <header className="topbar">
      <div className="container topbar-inner">
        <Link to="/" className="brand">
          <img className="brand-logo" src="/favicon.svg" alt="" width="38" height="38" />
          <span className="brand-text">
            <span className="brand-title" dir="ltr">Smart<span className="brand-dna">DNA</span></span>
            <span className="brand-sub">{t("Kamel El Gazzah")}{(inYsnp || loc.pathname.startsWith("/map")) && <> · {t("Y-SNP")}</>}</span>{/* V0.8.85: no « Généalogie » under the logo (app and shares) */}
          </span>
        </Link>
        {bare ? <nav className="topnav"><LangSwitch /></nav> : <nav className="topnav">
          <a href={staticSite()}>{t("Site public")} ↗</a>
          {user && <Link to="/me">{t("Mon espace")}</Link>}
          {user && <Link to="/tree">{t("Arbre généalogique")}</Link>}
          {user && <Link to="/persons" className={loc.pathname.startsWith("/persons") ? "active" : undefined}>{t("Personnes")}</Link>}
          {phylo.length > 0 && <Link to={phylo.length === 1 ? phyloHome(phylo[0].slug) : "/ysnp"} className={inYsnp ? "nav-ysnp active" : "nav-ysnp"}>
            <bdi dir="ltr">{phylo.length === 1 ? phylo[0].root : t("Phylogénie Y-SNP")}</bdi></Link>}
          {mods?.str && <Link to="/haplotypes" className={loc.pathname.startsWith("/haplotypes") ? "nav-str active" : "nav-str"} title={t("Haplotypes STR")} aria-label={t("Haplotypes STR")}>🧬 STR</Link>}{/* V0.8.109 */}
          {mods?.str && <Link to="/subgroups" className={loc.pathname.startsWith("/subgroups") ? "nav-str active" : "nav-str"} title={t("Sous-groupes d’un projet")} aria-label={t("Sous-groupes d’un projet")}>👥<span className="nav-sg-txt"> {t("Sous-groupes")}</span></Link>}{/* V0.8.133 */}
          {phylo.length > 0 && <Link to="/map" className={loc.pathname.startsWith("/map") ? "nav-map active" : "nav-map"}>{t("Carte")}</Link>}
          {user && <Link to="/library" className={loc.pathname.startsWith("/library") ? "active" : undefined}>{t("Bibliothèque")}</Link>}
          {user?.role === "admin" && <Link to="/dashboard">{t("Statistiques")}</Link>}
          {user?.role === "admin" && <Link to="/admin">{t("Administration")}</Link>}
          <LangSwitch />
          {user && <Notifications />}
          {user
            ? <UserBadge user={user} />
            : <Link to="/login" className="btn btn-primary btn-sm">{t("Connexion")}</Link>}
        </nav>}
      </div>
    </header>
  );
}

function Protected({ role, children }) {
  const { t } = useTranslation();
  const { data: session, isPending } = authClient.useSession();
  if (isPending) return <div className="center muted">{t("Chargement…")}</div>;
  if (!session) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  if (role && session.user.role !== role) return <Navigate to="/" replace />;
  return children;
}

// V0.6.1: visits of the protected app — one record per screen for signed-in members (admins and local
// copies are not counted; the server checks both again).
const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\])$/;
function TrackScreens() {
  const loc = useLocation();
  const { i18n } = useTranslation();
  const { data: session, isPending } = authClient.useSession();
  const last = useRef("");
  const user = session?.user;
  // V0.6.14: screens seen before signing in (home, sign-in, sign-up form, public shared link) are recorded too;
  // the server keeps the IP only for visitors without an account
  useEffect(() => {
    if (isPending || user?.role === "admin" || (LOCAL.test(location.hostname) && !import.meta.env.VITE_TRACK_LOCAL)) return;
    try { if (localStorage.getItem("smartdna.noTrack") === "1") return; } catch { /* private mode */ }   // V0.7.5: device not counted
    if (last.current === loc.pathname) return;
    const first = !last.current;
    last.current = loc.pathname;
    fetch("/api/visits/app", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ page: loc.pathname, lang: i18n.language, ref: first ? document.referrer.slice(0, 300) : "" }), keepalive: true }).catch(() => {});
  }, [loc.pathname, user?.id, isPending]);
  return null;
}

export default function App() {
  const { t } = useTranslation();
  // V0.6.14: leaving a shared view — the next page must read the visitor's own remembered display. Done here, while
  // rendering (App renders before the page), because the shared page's cleanup only runs after the next page rendered.
  const loc = useLocation();
  if (isSharedView() && !SHARE_PATH.test(loc.pathname)) setOverlay(null);
  return (
    <HelpProvider>
      <TrackScreens />
      <Header />
      <RescueBanner />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/rescue" element={<Rescue />} />{/* V0.8.97 rescue sign-in while the database is down */}
          <Route path="/set-password" element={<SetPassword />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/me" element={<Protected><MySpace /></Protected>} />
          <Route path="/profile" element={<Protected><Profile /></Protected>} />
          <Route path="/tree" element={<Protected><Tree /></Protected>} />
          <Route path="/persons" element={<Protected><Persons /></Protected>} />{/* V0.8.46 */}
          <Route path="/persons/relation" element={<Protected><RelationPage /></Protected>} />{/* V0.8.47 */}
          <Route path="/persons/:id" element={<Protected><KinPage /></Protected>} />
          {/* V0.6.14: not wrapped in Protected — a public link opens without an account; a private one sends to sign-in */}
          <Route path="/tree/s/:shareId" element={<SharedView kind="tree" />} />
          <Route path="/ysnp/s/:shareId" element={<SharedView kind="phylo" />} />
          <Route path="/g/:id" element={<ChartPage />} />{/* V0.8.74 published chart (public, no account) */}
          <Route path="/start" element={<Protected><Start /></Protected>} />
          <Route path="/ysnp" element={<Protected><Ysnp /></Protected>} />
          <Route path="/ysnp/:slug" element={<Protected><Ysnp /></Protected>} />
          <Route path="/haplotypes" element={<Protected><HaplotypesPage /></Protected>} />{/* V0.8.109 */}
          <Route path="/subgroups" element={<Protected><SubgroupsPage /></Protected>} />{/* V0.8.133 */}
          <Route path="/map" element={<Protected><MapPage /></Protected>} />
          <Route path="/map/:slug" element={<Protected><MapPage /></Protected>} />
          <Route path="/library" element={<Protected><Library /></Protected>} />
          <Route path="/library/stories/new" element={<Protected><StoryPage edit /></Protected>} />
          <Route path="/library/stories/:id" element={<Protected><StoryPage /></Protected>} />
          <Route path="/library/stories/:id/edit" element={<Protected><StoryPage edit /></Protected>} />
          <Route path="/dashboard" element={<Protected role="admin"><Dashboard /></Protected>} />
          <Route path="/admin" element={<Protected role="admin"><Admin /></Protected>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <ImportWatch />{/* V0.8.126 an STR import going on after its window was left */}
      {!BARE_PATH.test(loc.pathname) && <footer className="footer">© {new Date().getFullYear()} {t("Kamel El Gazzah — Msaken, Tunisie")}</footer>}
    </HelpProvider>
  );
}
