import { Link, Navigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useModules, msakenHome, phyloHome } from "../lib/modules.js";

// V0.6.3 — page opened after sign-in: one module → straight to it; several → the user chooses; none → "Mon espace".
export default function Start() {
  const { t } = useTranslation();
  const mods = useModules();
  if (!mods) return <div className="center muted">{t("Chargement…")}</div>;
  const choices = [
    ...(mods.msaken ? [{ to: msakenHome(mods.admin), title: t("SmartDNA · Généalogie"), text: t("Arbres généalogiques des familles de Msaken, votre espace et vos demandes."), cls: "msaken" }] : []),
    ...mods.phylo.map(p => ({ to: phyloHome(p.slug), title: p.root, text: t("Phylogénie Y-SNP de l’haplogroupe {{root}} : branches, SNP et âges estimés.", { root: p.root }), cls: "ysnp" })),
  ];
  if (choices.length === 0) return <Navigate to="/me" replace />;
  if (choices.length === 1) return <Navigate to={choices[0].to} replace />;
  return (
    <section className="container page start-page">
      <div>
        <p className="kicker">{t("Bienvenue")}</p>
        <h1>{t("Choisissez un espace")}</h1>
      </div>
      <div className="module-grid">
        {choices.map(c => (
          <Link key={c.to} to={c.to} className={`card module-card ${c.cls}`}>
            <span className="module-title"><bdi>{c.title}</bdi></span>
            <span className="muted">{c.text}</span>
            <span className="module-go" aria-hidden="true">→</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
