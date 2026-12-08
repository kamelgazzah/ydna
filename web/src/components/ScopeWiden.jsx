import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";

// V0.6.16 — when a tree is limited (« À partir de » / « Jusqu'à »): Sélection · + Branches voisines · Tout l'arbre.
// In the app the display widens. On a shared link it never widens beyond what was shared: a click shows an
// invitation (become a member, or open the tree in the app for a member who has access).
export const WIDE = [null, "near", "all"];
const rank = w => WIDE.indexOf(w ?? null);

export default function ScopeWiden({ value, onChange, shared = null, appLink = null, kind = "tree" }) {
  const { t } = useTranslation();
  const [prompt, setPrompt] = useState(false);
  const pick = w => {
    if (shared && rank(w) > rank(shared.wide)) { setPrompt(true); return; }
    onChange(w);
  };
  const opts = [
    [null, "◎", t("Sélection"), kind === "tree" ? t("Seulement la personne choisie et sa lignée (affichage limité)") : t("Seulement la branche choisie (affichage limité)")],
    ["near", "⋔", t("Branches voisines"), kind === "tree" ? t("Ajouter les frères, oncles et cousins le long de la lignée") : t("Ajouter les branches sœurs le long du chemin")],
    ["all", "🌳", t("Tout l’arbre"), t("Afficher tout l’arbre, la sélection reste en évidence")],
  ];
  return (
    <>
      <div className="seg widen-seg" role="group" aria-label={t("Étendue de l’affichage")}>
        {opts.map(([w, icon, label, title]) => (
          <button key={w || "sel"} type="button" className={(value ?? null) === w ? "seg-btn active" : "seg-btn"} aria-pressed={(value ?? null) === w}
                  title={title} onClick={() => pick(w)}><span aria-hidden="true">{icon} </span>{label}</button>
        ))}
      </div>
      {prompt && <MemberPrompt appLink={appLink} signedIn={!!shared?.signedIn} onClose={() => setPrompt(false)} />}
    </>
  );
}

function MemberPrompt({ appLink, signedIn, onClose }) {
  const { t } = useTranslation();
  const loc = useLocation();
  useEffect(() => {
    const k = e => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onClose]);
  const next = encodeURIComponent(loc.pathname + loc.search);
  const member = signedIn && appLink;
  return (
    <>
      <div className="help-backdrop" onClick={onClose} />
      <div className="share-dialog card member-prompt" role="dialog" aria-modal="true" aria-labelledby="member-prompt-title">
        <div className="share-head">
          <h2 id="member-prompt-title">{signedIn ? t("Plus de détails dans l’application") : t("Devenez membre")}</h2>
          <button type="button" className="help-close" onClick={onClose} aria-label={t("Fermer")}>✕</button>
        </div>
        <p>{member ? t("Ce lien montre seulement ce que son auteur a partagé. Ouvrez l’arbre dans l’application pour voir plus de détails.")
            : signedIn ? t("Ce lien montre seulement ce que son auteur a partagé. Demandez l’accès à cet arbre à l’administrateur.")
            : t("Devenez membre pour voir plus de détails.")}</p>
        {!signedIn && <p className="muted small">{t("Ce lien montre seulement ce que son auteur a partagé. Les membres voient tout l’arbre de leur famille.")}</p>}
        <div className="member-prompt-actions">
          {member
            ? <Link className="btn btn-primary" to={appLink}>{t("Ouvrir l’arbre dans l’application")}</Link>
            : !signedIn && <>
                <Link className="btn btn-gold" to="/signup">{t("Créer un compte")}</Link>
                <Link className="btn btn-ghost" to={`/login?next=${next}`}>{t("Se connecter")}</Link>
              </>}
          <button type="button" className="btn btn-ghost" onClick={onClose}>{t("Fermer")}</button>
        </div>
      </div>
    </>
  );
}

/** Invitation below a shared tree, for visitors without an account */
export function JoinInvite() {
  const { t } = useTranslation();
  const loc = useLocation();
  const next = encodeURIComponent(loc.pathname + loc.search);
  return (
    <section className="container join-invite" aria-labelledby="join-title">
      <div className="card join-card">
        <div>
          <h2 id="join-title">{t("Rejoignez SmartDNA")}</h2>
          <ul className="join-list">
            <li>{t("Retrouvez votre fiche et rattachez-vous à l’arbre de votre famille.")}</li>
            <li>{t("Voyez votre lignée complète et toutes les branches de votre famille.")}</li>
            <li>{t("Proposez des corrections et des ajouts.")}</li>
            <li>{t("Suivez votre branche paternelle (Y‑SNP).")}</li>
          </ul>
          <p className="muted small">{t("Inscription gratuite, validée par l’administrateur.")}</p>
        </div>
        <div className="join-actions">
          <Link className="btn btn-gold" to="/signup">{t("Créer un compte")}</Link>
          <Link className="link small" to={`/login?next=${next}`}>{t("Déjà membre ? Se connecter")}</Link>
        </div>
      </div>
    </section>
  );
}
