import { useEffect, useState } from "react";
import { authClient } from "../lib/auth-client.js";

const fmt = d => new Date(d).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "medium" });

export default function Dashboard() {
  const { data: session } = authClient.useSession();
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/visits/stats", { credentials: "include" })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setStats)
      .catch(() => setError("Impossible de charger les statistiques."));
  }, []);

  const max = stats ? Math.max(1, ...stats.byDay.map(d => d.views)) : 1;

  return (
    <section className="container dash">
      <div className="dash-head">
        <div>
          <p className="kicker">Tableau de bord</p>
          <h1>Bonjour {session?.user?.name?.split(" ")[0] || ""}</h1>
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {!stats && !error && <p className="muted">Chargement…</p>}

      {stats && (
        <>
          <div className="kpis">
            <Kpi label="Visites (total)" value={stats.totals.total} />
            <Kpi label="7 derniers jours" value={stats.totals.last7} />
            <Kpi label="24 dernières heures" value={stats.totals.last24h} />
            <Kpi label="Adresses IP distinctes" value={stats.totals.unique_ips} />
          </div>

          <div className="grid2">
            <div className="card">
              <h2>Visites par jour <small>30 jours</small></h2>
              {stats.byDay.length === 0 ? <p className="muted">Pas encore de données.</p> : (
                <div className="bars" role="img" aria-label="Visites par jour">
                  {stats.byDay.map(d => (
                    <div key={d.day} className="bar" title={`${d.day} : ${d.views}`}>
                      <span style={{ height: `${(d.views / max) * 100}%` }} />
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="card">
              <h2>Pages les plus vues <small>30 jours</small></h2>
              <table className="table">
                <tbody>
                  {stats.byPage.map(p => (
                    <tr key={p.page}><td>{p.page}</td><td className="num">{p.views}</td></tr>
                  ))}
                  {stats.byPage.length === 0 && <tr><td className="muted">Pas encore de données.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <h2>Dernières visites</h2>
            <div className="table-scroll">
              <table className="table">
                <thead><tr><th>Date</th><th>IP</th><th>Page</th><th>Langue</th><th>Provenance</th></tr></thead>
                <tbody>
                  {stats.recent.map((v, i) => (
                    <tr key={i}>
                      <td>{fmt(v.created_at)}</td><td>{v.ip}</td><td>{v.page}</td><td>{v.lang}</td>
                      <td className="ellipsis" title={v.referrer}>{v.referrer || "—"}</td>
                    </tr>
                  ))}
                  {stats.recent.length === 0 && <tr><td colSpan="5" className="muted">Aucune visite enregistrée pour l’instant.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

function Kpi({ label, value }) {
  return (
    <div className="kpi">
      <div className="kpi-value">{value}</div>
      <div className="kpi-label">{label}</div>
    </div>
  );
}
