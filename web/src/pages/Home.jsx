import { Link } from "react-router-dom";
import { authClient } from "../lib/auth-client.js";
import { STATIC_SITE } from "../App.jsx";

export default function Home() {
  const { data: session } = authClient.useSession();
  return (
    <section className="hero">
      <div className="container hero-inner">
        <p className="eyebrow"><span className="dot" />Espace privé · Msaken DNA</p>
        <h1>Le laboratoire de <span className="accent">Msaken</span></h1>
        <p className="lead">
          La partie dynamique du site de recherche sur les origines génétiques de Msaken :
          statistiques de visites aujourd’hui, outils et données demain.
        </p>
        <div className="cta">
          {session
            ? <Link to="/dashboard" className="btn btn-primary">Ouvrir le tableau de bord →</Link>
            : <Link to="/login" className="btn btn-primary">Se connecter →</Link>}
          <a href={STATIC_SITE} className="btn btn-ghost">Voir le site public</a>
        </div>
      </div>
    </section>
  );
}
