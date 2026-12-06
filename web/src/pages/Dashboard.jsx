import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { authClient } from "../lib/auth-client.js";
import { locale } from "../i18n/index.js";

const fmt = d => new Date(d).toLocaleString(locale(), { dateStyle: "short", timeStyle: "medium" });

export default function Dashboard() {
  const { t } = useTranslation();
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
          <p className="kicker">{t("Tableau de bord")}</p>
          <h1>{t("Bonjour {{name}}", { name: session?.user?.name?.split(" ")[0] || "" })}</h1>
        </div>
      </div>

      {error && <p className="error">{t(error)}</p>}
      {!stats && !error && <p className="muted">{t("Chargement…")}</p>}

      {stats && (
        <>
          <div className="kpis">
            <Kpi label={t("Visites (total)")} value={stats.totals.total} />
            <Kpi label={t("7 derniers jours")} value={stats.totals.last7} />
            <Kpi label={t("24 dernières heures")} value={stats.totals.last24h} />
            <Kpi label={t("Adresses IP distinctes")} value={stats.totals.unique_ips} />
          </div>

          <div className="grid2">
            <div className="card">
              <h2>{t("Visites par jour")} <small>{t("30 jours")}</small></h2>
              {stats.byDay.length === 0 ? <p className="muted">{t("Pas encore de données.")}</p> : (
                <div className="bars" role="img" aria-label={t("Visites par jour")} dir="ltr">
                  {stats.byDay.map(d => (
                    <div key={d.day} className="bar" title={`${d.day} : ${d.views}`}>
                      <span style={{ height: `${(d.views / max) * 100}%` }} />
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="card">
              <h2>{t("Pages les plus vues")} <small>{t("30 jours")}</small></h2>
              <table className="table">
                <tbody>
                  {stats.byPage.map(p => (
                    <tr key={p.page}><td><bdi>{p.page}</bdi></td><td className="num">{p.views}</td></tr>
                  ))}
                  {stats.byPage.length === 0 && <tr><td className="muted">{t("Pas encore de données.")}</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <h2>{t("Dernières visites")}</h2>
            <div className="table-scroll">
              <table className="table">
                <thead><tr><th>{t("Date")}</th><th>{t("IP")}</th><th>{t("Page")}</th><th>{t("Langue")}</th><th>{t("Provenance")}</th></tr></thead>
                <tbody>
                  {stats.recent.map((v, i) => (
                    <tr key={i}>
                      <td>{fmt(v.created_at)}</td><td><bdi>{v.ip}</bdi></td><td><bdi>{v.page}</bdi></td><td>{v.lang}</td>
                      <td className="ellipsis" title={v.referrer}><bdi>{v.referrer || "—"}</bdi></td>
                    </tr>
                  ))}
                  {stats.recent.length === 0 && <tr><td colSpan="5" className="muted">{t("Aucune visite enregistrée pour l’instant.")}</td></tr>}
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
