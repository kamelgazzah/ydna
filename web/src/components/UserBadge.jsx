import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { authClient } from "../lib/auth-client.js";
import { APP_VERSION, ROLE_LABELS } from "../lib/version.js";
import { locale } from "../i18n/index.js";
import { useModules, phyloHome } from "../lib/modules.js";

export function initials(user) {
  const src = (user?.name || "").trim() || (user?.email || "").split("@")[0];
  const parts = src.split(/[\s._-]+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : src.slice(0, 2);
  return letters.toUpperCase() || "?";
}

export default function UserBadge({ user }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();
  const phylo = useModules()?.phylo || [];

  useEffect(() => {
    if (!open) return;
    const close = e => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = e => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const signOut = async () => {
    setOpen(false);
    await authClient.signOut();
    navigate("/");
  };
  const since = user.createdAt ? new Date(user.createdAt).toLocaleDateString(locale(), { year: "numeric", month: "long" }) : "";

  return (
    <div className="ub" ref={ref}>
      <button className="ub-badge" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)}
              title={user.name || user.email}>
        {initials(user)}
      </button>

      {open && (
        <div className="ub-panel" role="menu">
          <div className="ub-head">
            <span className="ub-badge ub-badge-lg" aria-hidden="true">{initials(user)}</span>
            <div className="ub-id">
              <strong>{user.name || user.email.split("@")[0]}</strong>
              <span className="ub-role">{t(ROLE_LABELS[user.role] || ROLE_LABELS.user)}</span>
            </div>
          </div>

          <p className={user.about ? "ub-about" : "ub-about muted"}>
            {user.about || t("Ajoutez quelques mots sur vous dans votre profil.")}
          </p>

          <dl className="ub-info">
            <dt>{t("E-mail")}</dt><dd><bdi>{user.email}</bdi></dd>
            {since && (<><dt>{t("Membre depuis")}</dt><dd>{since}</dd></>)}
          </dl>

          <nav className="ub-links" onClick={() => setOpen(false)}>
            <Link to="/me">{t("Mon espace")}</Link>
            <Link to="/profile">{t("Mon profil et paramètres")}</Link>
            <Link to="/tree">{t("Arbre généalogique")}</Link>
            <Link to="/persons">{t("Personnes")}</Link>
            {/* V0.6.18: one line whatever the number of Y-SNP trees (the list would keep growing): the trees page, or the tree itself when there is only one */}
            {phylo.length > 0 && <Link to={phylo.length === 1 ? phyloHome(phylo[0].slug) : "/ysnp"}>{t("Phylogénie Y-SNP")}</Link>}
            {phylo.length > 0 && <Link to="/map">{t("Carte")}</Link>}
            <Link to="/library">{t("Bibliothèque")}</Link>
            {user.role === "admin" && <Link to="/dashboard">{t("Statistiques de visites")}</Link>}
            {user.role === "admin" && <Link to="/admin">{t("Administration")}</Link>}
            <button type="button" onClick={signOut}>{t("Déconnexion")}</button>
          </nav>

          <div className="ub-version" dir="ltr">YDNA <strong>{APP_VERSION}</strong></div>
        </div>
      )}
    </div>
  );
}
