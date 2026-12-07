import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { authClient } from "../lib/auth-client.js";
import { staticSite } from "../i18n/index.js";
import { useModules, phyloHome } from "../lib/modules.js";

export default function Home() {
  const { t, i18n } = useTranslation();
  const { data: session } = authClient.useSession();
  const arrow = i18n.dir() === "rtl" ? "←" : "→";
  const phylo = useModules()?.phylo || [];
  return (
    <section className="hero">
      <div className="container hero-inner">
        <p className="eyebrow"><span className="dot" />{t("Espace privé · Kamel El Gazzah")}</p>
        <h1 dir="ltr" className="smart-dna">Smart<span className="accent">DNA</span></h1>
        <p className="lead">
          {t("Plateforme de recherche sur les origines génétiques : arbres généalogiques des familles, phylogénie Y-SNP des haplogroupes, outils et données. Msaken en est un des espaces.")}
        </p>
        <div className="cta">
          {session
            ? <>
                <Link to="/tree" className="btn btn-primary">{t("Ouvrir l’arbre généalogique")} {arrow}</Link>
                {phylo.map(p => <Link key={p.slug} to={phyloHome(p.slug)} className="btn btn-gold">{t("Phylogénie")} <bdi dir="ltr">{p.root}</bdi></Link>)}
              </>
            : <>
                <Link to="/login" className="btn btn-primary">{t("Se connecter")} {arrow}</Link>
                <Link to="/signup" className="btn btn-gold">{t("Créer un compte")}</Link>
              </>}
          <a href={staticSite()} className="btn btn-ghost">{t("Voir le site public")}</a>
        </div>
      </div>
    </section>
  );
}
