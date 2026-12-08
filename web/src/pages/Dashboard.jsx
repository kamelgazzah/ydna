import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { authClient } from "../lib/auth-client.js";
import { api } from "../lib/api.js";
import { locale } from "../i18n/index.js";
import { countryList, countryName, flag } from "../lib/countries.js";

const fmt = d => new Date(d).toLocaleString(locale(), { dateStyle: "short", timeStyle: "medium" });
// V0.6.1: the admin opens this site to locate an IP (nothing is sent before the click)
export const IP_LOOKUP = ip => `https://ipinfo.io/${encodeURIComponent(ip).replace(/%3A/gi, ":")}`;
const SITES = [{ id: "all", label: "Tout" }, { id: "public", label: "Site public" }, { id: "ydna", label: "Espace ydna" }];
const WHO = [{ id: "all", label: "Tous" }, { id: "member", label: "Membres" }, { id: "anon", label: "Sans compte" }];   // V0.6.14

export default function Dashboard() {
  const { t } = useTranslation();
  const { data: session } = authClient.useSession();
  const [site, setSite] = useState("all");
  const [who, setWho] = useState("all");
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");

  const load = () => api(`/api/visits/stats?site=${site}&who=${site === "public" ? "all" : who}`).then(s => { setStats(s); setError(""); })
    .catch(() => setError("Impossible de charger les statistiques."));
  useEffect(() => { setStats(null); load(); }, [site, who]);   // eslint-disable-line react-hooks/exhaustive-deps

  const max = stats ? Math.max(1, ...stats.byDay.map(d => d.views)) : 1;
  const all = site === "all";
  const siteLabel = s => (s === "ydna" ? t("Espace ydna") : t("Site public"));

  return (
    <section className="container dash">
      <div className="dash-head">
        <div>
          <p className="kicker">{t("Tableau de bord")}</p>
          <h1>{t("Bonjour {{name}}", { name: session?.user?.name?.split(" ")[0] || "" })}</h1>
        </div>
        <div className="seg" role="group" aria-label={t("Site")}>
          {SITES.map(s => (
            <button key={s.id} type="button" className={site === s.id ? "seg-btn active" : "seg-btn"} aria-pressed={site === s.id}
                    onClick={() => setSite(s.id)}>{t(s.label)}</button>
          ))}
        </div>
        {site !== "public" && (
          <div className="seg" role="group" aria-label={t("Visiteurs")}>
            {WHO.map(s => (
              <button key={s.id} type="button" className={who === s.id ? "seg-btn active" : "seg-btn"} aria-pressed={who === s.id}
                      onClick={() => setWho(s.id)}>{t(s.label)}</button>
            ))}
          </div>
        )}
      </div>

      {error && <p className="error">{t(error)}</p>}
      {!stats && !error && <p className="muted">{t("Chargement…")}</p>}

      {stats && (
        <>
          <div className="kpis">
            <Kpi label={t("Visites (total)")} value={stats.totals.total} />
            <Kpi label={t("7 derniers jours")} value={stats.totals.last7} />
            <Kpi label={t("24 dernières heures")} value={stats.totals.last24h} />
            {!(site === "ydna" && who === "member") && <Kpi label={t("Adresses IP distinctes")} value={stats.totals.unique_ips} />}
            {site !== "public" && who !== "anon" && <Kpi label={t("Membres actifs (7 jours)")} value={stats.totals.active_users7} />}
          </div>
          {site === "ydna" && <p className="muted small">{t("Espace ydna : écrans ouverts par les membres connectés (sans adresse IP) et, depuis V0.6.14, par les visiteurs sans compte (accueil, connexion, formulaire d’inscription, liens partagés publics ; avec adresse IP). Les comptes admin ne sont pas comptés.")}</p>}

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
                    <tr key={p.site + p.page}>
                      <td><bdi>{p.page}</bdi>{all && <span className={`site-tag site-${p.site}`}>{siteLabel(p.site)}</span>}</td>
                      <td className="num">{p.views}</td>
                    </tr>
                  ))}
                  {stats.byPage.length === 0 && <tr><td className="muted">{t("Pas encore de données.")}</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          {!(site === "ydna" && who === "member") && <Countries rows={stats.byCountry} />}

          <div className="card">
            <h2>{t("Dernières visites")}</h2>
            <DetectMissing onDone={load} />
            <div className="table-scroll">
              <table className="table visits-table">
                <thead><tr>
                  <th>{t("Date")}</th>{all && <th>{t("Site")}</th>}<th>{t("IP / compte")}</th><th>{t("Pays")}</th>
                  <th>{t("Page")}</th><th>{t("Langue")}</th><th>{t("Provenance")}</th>
                </tr></thead>
                <tbody>
                  {stats.recent.map(v => (
                    <tr key={v.id}>
                      <td className="nowrap">{fmt(v.created_at)}</td>
                      {all && <td><span className={`site-tag site-${v.site}`}>{siteLabel(v.site)}</span></td>}
                      <td className="nowrap">{v.ip
                        ? <>{v.site === "ydna" && <span className="anon-tag">{t("sans compte")}</span>} <bdi dir="ltr">{v.ip}</bdi> <a className="ip-lookup" href={IP_LOOKUP(v.ip)} target="_blank" rel="noreferrer noopener"
                            title={t("Localiser cette IP (ipinfo.io, nouvel onglet)")} aria-label={t("Localiser cette IP (ipinfo.io, nouvel onglet)")}>🔍</a></>
                        : <bdi dir="ltr" title={v.user_email || ""}>{v.user_name || v.user_email || t("compte supprimé")}</bdi>}</td>
                      <td>{v.ip ? <CountryPick ip={v.ip} value={v.country} onSaved={load} /> : "—"}</td>
                      <td><bdi>{v.page}</bdi></td><td>{v.lang}</td>
                      <td className="ellipsis" title={v.referrer || ""}><bdi>{v.referrer || "—"}</bdi></td>
                    </tr>
                  ))}
                  {stats.recent.length === 0 && <tr><td colSpan={all ? 7 : 6} className="muted">{t("Aucune visite enregistrée pour l’instant.")}</td></tr>}
                </tbody>
              </table>
            </div>
            <p className="muted small">{t("Le pays choisi pour une IP s’applique à toutes ses visites, passées et futures.")}</p>
          </div>

          <Purge retention={stats.retentionDays} onDone={load} />
        </>
      )}
    </section>
  );
}

function Countries({ rows }) {
  const { t } = useTranslation();
  const total = rows.reduce((n, r) => n + r.views, 0) || 1;
  return (
    <div className="card">
      <h2>{t("Visites par pays")} <small>{t("30 jours")}</small></h2>
      {rows.length === 0 ? <p className="muted">{t("Pas encore de données.")}</p> : (
        <table className="table">
          <thead><tr><th>{t("Pays")}</th><th className="num">{t("Visites")}</th><th className="num">{t("IP")}</th><th className="num">%</th></tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.country || "-"}>
                <td>{r.country ? <>{flag(r.country)} {countryName(r.country, locale())}</> : <span className="muted">{t("Non renseigné")}</span>}</td>
                <td className="num">{r.views}</td><td className="num">{r.ips}</td><td className="num">{Math.round((r.views / total) * 100)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// V0.7.4: the name comes first, so typing « t », « tu »… in the list goes to Tunisie (the flag first blocked it).
// A closed list changes its value at every key typed: the choice is saved only once typing stops (or on leaving it).
export function CountryPick({ ip, value, onSaved }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [draft, setDraft] = useState(null);     // chosen, not saved yet
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const save = async country => {
    clearTimeout(timer.current);
    if (country === (value || "")) { setDraft(null); return; }
    setBusy(true);
    try { await api("/api/visits/ip-country", { method: "PUT", body: { ip, country } }); onSaved(); }
    catch (err) { alert(t(err.message)); }
    setDraft(null); setBusy(false);
  };
  const change = e => {
    const v = e.target.value;
    setDraft(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => save(v), 1200);
  };
  const leave = () => { if (draft !== null) save(draft); };
  const detect = async () => {
    setBusy(true); setNote("");
    try {
      const r = await api("/api/visits/ip-country/detect", { method: "POST", body: { ip } });
      if (r.country) onSaved(); else setNote(t("Pays inconnu"));
    } catch (err) { setNote(t(err.message)); }
    setBusy(false);
  };
  return (
    <span className="country-cell">
      <select className="country-pick" value={draft ?? value ?? ""} onChange={change} onBlur={leave} aria-busy={busy} aria-label={t("Pays de l’IP {{ip}}", { ip })}>
        <option value="">{t("— Pays —")}</option>
        {countryList(locale()).map(c => <option key={c.code} value={c.code}>{c.name} {flag(c.code)}</option>)}
      </select>
      {!value && draft === null && lookupable(ip) && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={detect} disabled={busy}
                title={t("Détecter le pays (ipinfo.io)")}>{busy ? "…" : t("Détecter")}</button>
      )}
      {note && <span className="muted small" role="status"> {note}</span>}
    </span>
  );
}

// Same rule as the server: public IPv4 / IPv6 only (a private address cannot be located)
const lookupable = ip => /^(\d{1,3}\.){3}\d{1,3}$|:/.test(ip)
  && !/^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1?$|f[cd][0-9a-f]{2}:|fe80:)/i.test(ip);

// V0.7.4: ask ipinfo.io the country of every IP that has none (50 per click)
function DetectMissing({ onDone }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const run = async () => {
    setBusy(true); setMsg("");
    try {
      const r = await api("/api/visits/ip-country/detect-missing", { method: "POST" });
      setMsg(r.checked === 0 && !r.limited ? t("Toutes les IP ont déjà un pays.")
        : t("{{found}} pays trouvé(s) sur {{checked}} IP ; {{unknown}} inconnue(s), {{remaining}} restante(s).", r)
          + (r.limited ? " " + t("ipinfo.io limite les demandes pour aujourd’hui : réessayez plus tard.") : ""));
      onDone();
    } catch (err) { setMsg(t(err.message)); }
    setBusy(false);
  };
  return (
    <div className="detect-missing">
      <button type="button" className="btn btn-ghost btn-sm" onClick={run} disabled={busy}>
        {busy ? t("Détection…") : t("Détecter les IP sans pays")}
      </button>
      <span className="muted small"> {t("Les adresses IP sont envoyées à ipinfo.io, 50 au plus par clic ; un pays déjà choisi n’est jamais remplacé.")}</span>
      {msg && <p className="success small" role="status">{msg}</p>}
    </div>
  );
}

function Purge({ retention, onDone }) {
  const { t } = useTranslation();
  const [scope, setScope] = useState("before");
  const [before, setBefore] = useState(() => new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10));
  const [site, setSite] = useState("all");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true); setMsg("");
    try {
      const body = { scope, before, site };
      const { count } = await api("/api/visits/purge", { method: "POST", body });
      if (!count) { setMsg(t("Aucune visite ne correspond.")); setBusy(false); return; }
      if (!confirm(t("Supprimer définitivement {{n}} visite(s) ? Cette action est irréversible.", { n: count }))) { setBusy(false); return; }
      const { deleted } = await api("/api/visits/purge", { method: "POST", body: { ...body, confirm: true } });
      setMsg(t("{{n}} visite(s) supprimée(s).", { n: deleted }));
      onDone();
    } catch (err) { setMsg(t(err.message)); }
    setBusy(false);
  };

  return (
    <div className="card purge-card">
      <h2>{t("Purger le journal des visites")}</h2>
      <p className="muted small">{t("Les visites sont de toute façon effacées automatiquement après {{n}} jours.", { n: retention })}</p>
      <div className="purge-row">
        <select value={scope} onChange={e => setScope(e.target.value)} aria-label={t("Visites à supprimer")}>
          <option value="before">{t("Visites antérieures au")}</option>
          <option value="all">{t("Toutes les visites")}</option>
        </select>
        {scope === "before" && <input type="date" value={before} onChange={e => setBefore(e.target.value)} aria-label={t("Date")} />}
        <select value={site} onChange={e => setSite(e.target.value)} aria-label={t("Site")}>
          <option value="all">{t("des deux sites")}</option>
          <option value="public">{t("du site public")}</option>
          <option value="ydna">{t("de l’espace ydna")}</option>
        </select>
        <button type="button" className="btn btn-ghost btn-sm danger" disabled={busy} onClick={run}>{busy ? "…" : t("Purger…")}</button>
      </div>
      {msg && <p className="small" role="status">{msg}</p>}
    </div>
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
