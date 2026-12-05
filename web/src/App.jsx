import { Link, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { authClient } from "./lib/auth-client.js";
import Home from "./pages/Home.jsx";
import Login from "./pages/Login.jsx";
import Dashboard from "./pages/Dashboard.jsx";

export const STATIC_SITE = "https://kamelgazzah.github.io/dna/index_fr.html";

function Header() {
  const { data: session } = authClient.useSession();
  const navigate = useNavigate();
  const signOut = async () => {
    await authClient.signOut();
    navigate("/");
  };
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
          {session ? (
            <>
              <Link to="/dashboard">Tableau de bord</Link>
              <button className="btn btn-ghost btn-sm" onClick={signOut}>Déconnexion</button>
            </>
          ) : (
            <Link to="/login" className="btn btn-primary btn-sm">Connexion</Link>
          )}
        </nav>
      </div>
    </header>
  );
}

function RequireAuth({ children }) {
  const { data: session, isPending } = authClient.useSession();
  if (isPending) return <div className="center muted">Chargement…</div>;
  if (!session) return <Navigate to="/login" replace />;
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
          <Route path="/dashboard" element={<RequireAuth><Dashboard /></RequireAuth>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <footer className="footer">© {new Date().getFullYear()} Kamel El Gazzah — Msaken, Tunisia</footer>
    </>
  );
}
