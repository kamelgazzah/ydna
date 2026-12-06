import { Link, Navigate, Route, Routes } from "react-router-dom";
import { authClient } from "./lib/auth-client.js";
import UserBadge from "./components/UserBadge.jsx";
import Home from "./pages/Home.jsx";
import Login from "./pages/Login.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Profile from "./pages/Profile.jsx";
import Admin from "./pages/Admin.jsx";
import SetPassword from "./pages/SetPassword.jsx";
import ForgotPassword from "./pages/ForgotPassword.jsx";
import Tree from "./pages/Tree.jsx";

export const STATIC_SITE = "https://kamelgazzah.github.io/dna/index_fr.html";

function Header() {
  const { data: session } = authClient.useSession();
  const user = session?.user;
  return (
    <header className="topbar">
      <div className="container topbar-inner">
        <Link to="/" className="brand">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round">
              <path d="M7 2c0 5 10 5 10 10S7 17 7 22" />
              <path d="M17 2c0 5-10 5-10 10s10 5 10 10" />
              <path d="M8.5 5h7M10 8.5h4M10 15.5h4M8.5 19h7" stroke="#f3d08a" />
            </svg>
          </span>
          <span className="brand-text">
            <span className="brand-title">Kamel El Gazzah</span>
            <span className="brand-sub">Espace Msaken DNA</span>
          </span>
        </Link>
        <nav className="topnav">
          <a href={STATIC_SITE}>Site public ↗</a>
          {user && <Link to="/tree">Arbre généalogique</Link>}
          {user?.role === "admin" && <Link to="/dashboard">Statistiques</Link>}
          {user?.role === "admin" && <Link to="/admin">Administration</Link>}
          {user
            ? <UserBadge user={user} />
            : <Link to="/login" className="btn btn-primary btn-sm">Connexion</Link>}
        </nav>
      </div>
    </header>
  );
}

function Protected({ role, children }) {
  const { data: session, isPending } = authClient.useSession();
  if (isPending) return <div className="center muted">Chargement…</div>;
  if (!session) return <Navigate to="/login" replace />;
  if (role && session.user.role !== role) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <>
      <Header />
      <main>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/set-password" element={<SetPassword />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/profile" element={<Protected><Profile /></Protected>} />
          <Route path="/tree" element={<Protected><Tree /></Protected>} />
          <Route path="/dashboard" element={<Protected role="admin"><Dashboard /></Protected>} />
          <Route path="/admin" element={<Protected role="admin"><Admin /></Protected>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <footer className="footer">© {new Date().getFullYear()} Kamel El Gazzah — Msaken, Tunisia</footer>
    </>
  );
}
