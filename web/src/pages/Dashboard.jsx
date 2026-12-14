import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { authClient } from "../lib/auth-client.js";
import { api } from "../lib/api.js";
import i18n, { locale } from "../i18n/index.js";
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
  const [pick, setPick] = useState(null);          // V0.8.41 a country clicked in the chart → filter of the list
  const [tick, setTick] = useState(0);             // reload of the chart and the list (country of an IP changed…)

  const load = () => api(`/api/visits/stats?site=${site}&who=${site === "public" ? "all" : who}`).then(s => { setStats(s); setError(""); setTick(n => n + 1); })
    .catch(() => setError("Impossible de charger les statistiques."));
  const whoQ = site === "public" ? "all" : who;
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

          {!(site === "ydna" && who === "member") && <CountryChart site={site} who={whoQ} tick={tick} onPick={setPick} />}

          <VisitsList site={site} who={whoQ} tick={tick} pick={pick} all={all} siteLabel={siteLabel} onChanged={load} />

          <MyAddresses onDone={load} />
          <Purge retention={stats.retentionDays} onDone={load} />
        </>
      )}
    </section>
  );
}

// ---- V0.8.41 periods: dates « YYYY-MM-DD » of the browser's day, sent as instants (end day included) ----
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayStart = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
function range(from, to) {
  const q = new URLSearchParams();
  if (from) q.set("from", dayStart(from).toISOString());
  if (to) { const e = dayStart(to); e.setDate(e.getDate() + 1); q.set("to", e.toISOString()); }
  return q;
}
function periodDates(p) {
  const now = new Date();
  if (p.kind === "month") { const [y, m] = p.month.split("-").map(Number); return { from: ymd(new Date(y, m - 1, 1)), to: ymd(new Date(y, m, 0)) }; }
  if (p.kind === "year") return { from: `${p.year}-01-01`, to: `${p.year}-12-31` };
  if (p.kind === "range") return { from: p.from || "", to: p.to || "" };
  const f = new Date(now); f.setDate(f.getDate() - 29);
  return { from: ymd(f), to: ymd(now) };
}
const TOP = 12;
const PAGE_EX = "index_fr";

/** Visits by country over a period (30 days, a month, a year, a range): ranked bars, top 12 + Others + Unknown;
 *  hover = details, click = the list below filtered on that country and period; table view. */
function CountryChart({ site, who, tick, onPick }) {
  const { t } = useTranslation();
  const now = new Date();
  const [p, setP] = useState({ kind: "30", month: `${now.getFullYear()}-${pad(now.getMonth() + 1)}`, year: now.getFullYear(), from: "", to: "" });
  const [rows, setRows] = useState(null);
  const [table, setTable] = useState(false);
  const [tip, setTip] = useState(null);
  const box = useRef(null);
  const { from, to } = periodDates(p);
  useEffect(() => {
    const q = range(from, to); q.set("site", site); q.set("who", who);
    setRows(null);
    api(`/api/visits/by-country?${q}`).then(r => setRows(r.rows)).catch(() => setRows([]));
  }, [site, who, from, to, tick]);
  const total = rows ? rows.reduce((n, r) => n + r.views, 0) : 0;
  const known = (rows || []).filter(r => r.country), unknown = (rows || []).find(r => !r.country);
  const bars = known.slice(0, TOP).map(r => ({ ...r, key: r.country, label: countryName(r.country, locale()), icon: flag(r.country) }));
  const rest = known.slice(TOP);
  if (rest.length) bars.push({ key: "other", label: t("Autres ({{n}} pays)", { n: rest.length }), views: rest.reduce((n, r) => n + r.views, 0), ips: rest.reduce((n, r) => n + r.ips, 0), muted: true });
  if (unknown) bars.push({ key: "unknown", label: t("Inconnu"), views: unknown.views, ips: unknown.ips, muted: true });
  const max = Math.max(1, ...bars.map(b => b.views));
  const pct = v => (total ? Math.round((v / total) * 1000) / 10 : 0);
  const years = []; for (let y = now.getFullYear(); y >= 2024; y--) years.push(y);
  const KINDS = [["30", "30 jours"], ["month", "Mois"], ["year", "Année"], ["range", "Plage"]];
  const show = (e, b) => { const r = box.current.getBoundingClientRect(), m = e.currentTarget.getBoundingClientRect(); setTip({ b, x: m.left - r.left + Math.min(m.width, 260) / 2, y: m.top - r.top }); };
  const choose = b => { if (b.key !== "other") onPick({ country: b.key === "unknown" ? "unknown" : b.key, from, to, at: Date.now() }); };
  return (
    <div className="card cc">
      <div className="cc-head">
        <h2>{t("Visites par pays")}</h2>
        <div className="seg" role="group" aria-label={t("Période")}>
          {KINDS.map(([k, l]) => <button key={k} type="button" className={p.kind === k ? "seg-btn active" : "seg-btn"} aria-pressed={p.kind === k} onClick={() => setP(o => ({ ...o, kind: k }))}>{t(l)}</button>)}
        </div>
        {p.kind === "month" && <input type="month" className="cc-in" value={p.month} max={`${now.getFullYear()}-${pad(now.getMonth() + 1)}`} onChange={e => e.target.value && setP(o => ({ ...o, month: e.target.value }))} aria-label={t("Mois")} />}
        {p.kind === "year" && <select className="cc-in" value={p.year} onChange={e => setP(o => ({ ...o, year: Number(e.target.value) }))} aria-label={t("Année")}>{years.map(y => <option key={y}>{y}</option>)}</select>}
        {p.kind === "range" && <>
          <input type="date" className="cc-in" value={p.from} max={p.to || undefined} onChange={e => setP(o => ({ ...o, from: e.target.value }))} aria-label={t("Du")} />
          <span className="muted small">→</span>
          <input type="date" className="cc-in" value={p.to} min={p.from || undefined} onChange={e => setP(o => ({ ...o, to: e.target.value }))} aria-label={t("Au")} />
        </>}
        <div className="seg cc-view" role="group" aria-label={t("Affichage")}>
          <button type="button" className={!table ? "seg-btn active" : "seg-btn"} aria-pressed={!table} onClick={() => setTable(false)}>{t("Graphique")}</button>
          <button type="button" className={table ? "seg-btn active" : "seg-btn"} aria-pressed={table} onClick={() => setTable(true)}>{t("Tableau")}</button>
        </div>
      </div>
      <p className="muted small">{rows ? t("{{n}} visite(s) avec adresse IP", { n: total.toLocaleString(locale()) }) : t("Chargement…")}
        {rows && bars.length > 0 && <> · {t("Cliquez sur un pays pour voir ses visites dans la liste ci-dessous.")}</>}</p>
      {rows && !bars.length && <p className="muted">{t("Aucune visite sur cette période.")}</p>}
      {rows && bars.length > 0 && (table ? (
        <div className="table-scroll"><table className="table">
          <thead><tr><th>{t("Pays")}</th><th className="num">{t("Visites")}</th><th className="num">{t("IP")}</th><th className="num">%</th></tr></thead>
          <tbody>{[...known.map(r => ({ ...r, key: r.country, label: countryName(r.country, locale()), icon: flag(r.country) })), ...(unknown ? [{ key: "unknown", label: t("Inconnu"), views: unknown.views, ips: unknown.ips, muted: true }] : [])].map(r => (
            <tr key={r.key}>
              <td><button type="button" className="link-btn" onClick={() => choose(r)}>{r.icon} <bdi>{r.label}</bdi></button></td>
              <td className="num">{r.views.toLocaleString(locale())}</td><td className="num">{r.ips.toLocaleString(locale())}</td><td className="num">{pct(r.views).toLocaleString(locale())}</td>
            </tr>))}</tbody>
        </table></div>
      ) : (
        <div className="cc-chart" ref={box} onMouseLeave={() => setTip(null)}>
          <ul className="cc-bars" aria-label={t("Visites par pays")}>
            {bars.map(b => (
              <li key={b.key}>
                <button type="button" className={b.muted ? "cc-row muted-bar" : "cc-row"} disabled={b.key === "other"}
                        onMouseEnter={e => show(e, b)} onFocus={e => show(e, b)} onBlur={() => setTip(null)} onClick={() => choose(b)}
                        aria-label={`${b.label} : ${t("{{n}} visite(s)", { n: b.views })}, ${pct(b.views)} %`}>
                  <span className="cc-name">{b.icon && <span aria-hidden="true">{b.icon} </span>}<bdi>{b.label}</bdi></span>
                  <span className="cc-track"><span className="cc-bar" style={{ width: `${Math.max(0.8, (b.views / max) * 100)}%` }} /></span>
                  <span className="cc-val">{b.views.toLocaleString(locale())}</span>
                </button>
              </li>
            ))}
          </ul>
          {tip && (
            <div className="cc-tip" role="status" style={{ left: tip.x, top: tip.y }}>
              <strong>{tip.b.icon} <bdi>{tip.b.label}</bdi></strong>
              <span>{t("{{n}} visite(s)", { n: tip.b.views.toLocaleString(locale()) })} · {pct(tip.b.views).toLocaleString(locale())} %</span>
              <span>{t("{{n}} adresse(s) IP", { n: tip.b.ips.toLocaleString(locale()) })}</span>
              {tip.b.key === "other" && <span className="muted">{rest.slice(0, 8).map(r => countryName(r.country, locale())).join(", ")}{rest.length > 8 ? "…" : ""}</span>}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** The visits, 50 per page (most recent first), searched by dates, country, IP address and page or member */
function VisitsList({ site, who, tick, pick, all, siteLabel, onChanged }) {
  const { t } = useTranslation();
  const [f, setF] = useState({ from: "", to: "", country: "", ip: "", q: "" });
  const [typed, setTyped] = useState({ ip: "", q: "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const top = useRef(null);
  useEffect(() => {             // a country clicked in the chart
    if (!pick) return;
    setF(o => ({ ...o, country: pick.country, from: pick.from, to: pick.to })); setPage(1);
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [pick]);
  useEffect(() => {             // typing: wait a little before searching
    const h = setTimeout(() => { setF(o => (o.ip === typed.ip && o.q === typed.q ? o : { ...o, ...typed })); setPage(1); }, 350);
    return () => clearTimeout(h);
  }, [typed]);
  const set = (k, v) => { setF(o => ({ ...o, [k]: v })); setPage(1); };
  useEffect(() => {
    const q = range(f.from, f.to);
    q.set("site", site); q.set("who", who); q.set("page", page); q.set("size", 50);
    for (const k of ["country", "ip", "q"]) if (f[k]) q.set(k, f[k]);
    api(`/api/visits/list?${q}`).then(d => { setData(d); setErr(""); }).catch(e => setErr(e.message));
  }, [site, who, f, page, tick]);
  const reset = () => { setF({ from: "", to: "", country: "", ip: "", q: "" }); setTyped({ ip: "", q: "" }); setPage(1); };
  const any = Object.values(f).some(Boolean);
  const countries = countryList(locale());
  const n = x => x.toLocaleString(locale());
  const pager = data && data.pages > 1 && (
    <nav className="vl-pager" aria-label={t("Pages")}>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(1)} aria-label={t("Première page")}>«</button>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(x => x - 1)}>{t("‹ Précédente")}</button>
      <span className="small">{t("Page {{p}} sur {{n}}", { p: n(data.page), n: n(data.pages) })}</span>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page >= data.pages} onClick={() => setPage(x => x + 1)}>{t("Suivante ›")}</button>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page >= data.pages} onClick={() => setPage(data.pages)} aria-label={t("Dernière page")}>»</button>
    </nav>
  );
  return (
    <div className="card" ref={top}>
      <h2>{t("Visites")} {data && <small>{t("{{n}} visite(s)", { n: n(data.total) })}</small>}</h2>
      <DetectMissing onDone={onChanged} />
      <div className="vl-filters">
        <label>{t("Du")}<input type="date" value={f.from} max={f.to || undefined} onChange={e => set("from", e.target.value)} /></label>
        <label>{t("Au")}<input type="date" value={f.to} min={f.from || undefined} onChange={e => set("to", e.target.value)} /></label>
        <label>{t("Pays")}<select value={f.country} onChange={e => set("country", e.target.value)}>
          <option value="">{t("Tous")}</option>
          <option value="unknown">{t("Inconnu")}</option>
          {countries.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select></label>
        <label>{t("Adresse IP")}<input dir="ltr" value={typed.ip} onChange={e => setTyped(o => ({ ...o, ip: e.target.value }))} placeholder="41.226." /></label>
        <label>{site === "public" ? t("Page") : t("Page ou membre")}<input value={typed.q} onChange={e => setTyped(o => ({ ...o, q: e.target.value }))} placeholder={site === "public" ? PAGE_EX : t("page, nom ou e-mail")} /></label>
        {any && <button type="button" className="link-btn small" onClick={reset}>{t("Effacer les filtres")}</button>}
      </div>
      {err && <p className="error">{t(err)}</p>}
      {pager}
      <div className="table-scroll">
        <table className="table visits-table">
          <thead><tr>
            <th>{t("Date")}</th>{all && <th>{t("Site")}</th>}<th>{t("IP / compte")}</th><th>{t("Pays")}</th>
            <th>{t("Page")}</th><th>{t("Langue")}</th><th>{t("Provenance")}</th>
          </tr></thead>
          <tbody>
            {data?.rows.map(v => (
              <tr key={v.id}>
                <td className="nowrap">{fmt(v.created_at)}</td>
                {all && <td><span className={`site-tag site-${v.site}`}>{siteLabel(v.site)}</span></td>}
                <td className="nowrap">{v.ip
                  ? <>{v.site === "ydna" && <span className="anon-tag">{t("sans compte")}</span>} <bdi dir="ltr">{v.ip}</bdi> <a className="ip-lookup" href={IP_LOOKUP(v.ip)} target="_blank" rel="noreferrer noopener"
                      title={t("Localiser cette IP (ipinfo.io, nouvel onglet)")} aria-label={t("Localiser cette IP (ipinfo.io, nouvel onglet)")}>🔍</a></>
                  : <bdi dir="ltr" title={v.user_email || ""}>{v.user_name || v.user_email || t("compte supprimé")}</bdi>}</td>
                <td>{v.ip ? <CountryPick ip={v.ip} value={v.country} onSaved={onChanged} /> : "—"}</td>
                <td><bdi>{v.page}</bdi></td><td>{v.lang}</td>
                <td className="ellipsis" title={v.referrer || ""}><bdi>{v.referrer || "—"}</bdi></td>
              </tr>
            ))}
            {data && data.rows.length === 0 && <tr><td colSpan={all ? 7 : 6} className="muted">{any ? t("Aucune visite ne correspond à ces filtres.") : t("Aucune visite enregistrée pour l’instant.")}</td></tr>}
            {!data && !err && <tr><td colSpan={all ? 7 : 6} className="muted">{t("Chargement…")}</td></tr>}
          </tbody>
        </table>
      </div>
      {pager}
      <p className="muted small">{t("Le pays choisi pour une IP s’applique à toutes ses visites, passées et futures.")}</p>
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

// ---- V0.7.5: the admin's own addresses and devices are not counted ----
const NOTRACK_KEY = "smartdna.noTrack";      // same key in the app's visit tracker (App.jsx)
const PRIVACY_PAGE = { fr: "privacy_fr.html", en: "privacy.html", ar: "privacy_ar.html" };
const deviceOff = () => { try { return localStorage.getItem(NOTRACK_KEY) === "1"; } catch { return false; } };

function MyAddresses({ onDone }) {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [label, setLabel] = useState("");
  const [purge, setPurge] = useState(false);
  const [other, setOther] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [off, setOff] = useState(deviceOff);
  const load = () => api("/api/visits/excluded").then(setData).catch(e => setErr(t(e.message)));
  useEffect(() => { load(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const add = async (ip, withPurge, lbl) => {
    setBusy(true); setMsg(""); setErr("");
    try {
      const r = await api("/api/visits/excluded", { method: "POST", body: { ip, label: lbl, purge: withPurge } });
      setMsg(t("Les visites de {{ip}} ne sont plus enregistrées.", { ip: r.ip }) + (r.deleted ? " " + t("{{n}} visite(s) déjà enregistrée(s) supprimée(s).", { n: r.deleted }) : ""));
      setLabel(""); setPurge(false); setOther("");
      await load(); onDone();
    } catch (e) { setErr(t(e.message)); }
    setBusy(false);
  };
  const remove = async ip => {
    if (!confirm(t("Enregistrer de nouveau les visites de {{ip}} ?", { ip }))) return;
    setBusy(true); setMsg(""); setErr("");
    try { await api(`/api/visits/excluded/${encodeURIComponent(ip)}`, { method: "DELETE" }); await load(); } catch (e) { setErr(t(e.message)); }
    setBusy(false);
  };
  const device = on => {
    try { on ? localStorage.setItem(NOTRACK_KEY, "1") : localStorage.removeItem(NOTRACK_KEY); } catch { /* private mode */ }
    setOff(on);
    // the public site keeps its own choice (?notrack / ?track on any of its pages, remembered by this browser)
    window.open(`https://kamelgazzah.github.io/dna/${PRIVACY_PAGE[i18n.language] || PRIVACY_PAGE.fr}?${on ? "notrack" : "track"}`, "_blank", "noopener");
  };

  return (
    <div className="card my-addresses">
      <h2>{t("Mes adresses et cet appareil")}</h2>
      <p className="muted small">{t("Vos propres visites faussent les statistiques. Les visites venant d’une adresse exclue ne sont plus enregistrées : site public, SmartDNA avec ou sans compte, liens partagés.")}</p>
      {err && <p className="error small">{err}</p>}
      {msg && <p className="success small" role="status">{msg}</p>}
      {data && <>
        <div className="my-ip">
          <span>{t("Votre adresse IP publique")} : <bdi dir="ltr"><b>{data.myIp}</b></bdi></span>
          {data.mine
            ? <span className="badge-ok">✓ {t("exclue")}</span>
            : <>
              <input className="search" value={label} onChange={e => setLabel(e.target.value)} maxLength={60} placeholder={t("Étiquette (ex. Maison)")} aria-label={t("Étiquette")} />
              {data.myVisits > 0 && <label className="check small"><input type="checkbox" checked={purge} onChange={e => setPurge(e.target.checked)} />
                {" "}{t("Supprimer aussi ses {{n}} visite(s) déjà enregistrée(s)", { n: data.myVisits })}</label>}
              <button className="btn btn-primary btn-sm" disabled={busy}
                      onClick={() => (!purge || confirm(t("Supprimer définitivement {{n}} visite(s) de {{ip}} ?", { n: data.myVisits, ip: data.myIp }))) && add(data.myIp, purge, label)}>
                {t("Ne plus enregistrer les visites de cette IP")}</button>
            </>}
        </div>
        {!data.mine && data.list.length > 0 && <p className="muted small">{t("Votre adresse a peut-être changé (fournisseur, 4G) : excluez la nouvelle aussi.")}</p>}
        {data.list.length > 0 && (
          <div className="table-scroll"><table className="table small excluded-table">
            <thead><tr><th>{t("Adresse exclue")}</th><th>{t("Étiquette")}</th><th className="hide-mobile">{t("Ajoutée le")}</th><th></th></tr></thead>
            <tbody>{data.list.map(x => (
              <tr key={x.ip}>
                <td><bdi dir="ltr">{x.ip}</bdi>{x.ip === data.myIp && <span className="muted"> · {t("actuelle")}</span>}</td>
                <td><bdi>{x.label || "—"}</bdi></td>
                <td className="nowrap hide-mobile">{fmt(x.added_at)}</td>
                <td><button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => remove(x.ip)}>{t("Retirer")}</button></td>
              </tr>))}
            </tbody>
          </table></div>
        )}
        <details className="small">
          <summary>{t("Exclure une autre adresse")}</summary>
          <div className="my-ip">
            <input className="search" dir="ltr" value={other} onChange={e => setOther(e.target.value)} maxLength={45} placeholder="203.0.113.7" aria-label={t("Adresse IP")} />
            <button className="btn btn-ghost btn-sm" disabled={busy || !other.trim()} onClick={() => add(other.trim(), false, "")}>{t("Exclure")}</button>
          </div>
        </details>
      </>}
      <div className="my-device">
        <b>{t("Cet appareil")}</b>
        {off
          ? <><span className="badge-ok">✓ {t("non compté")}</span>
              <button className="btn btn-ghost btn-sm" onClick={() => device(false)}>{t("Compter de nouveau cet appareil")}</button></>
          : <button className="btn btn-ghost btn-sm" onClick={() => device(true)}>{t("Ne pas compter cet appareil")}</button>}
        <p className="muted small">{t("Marche même si l’adresse IP change (téléphone en 4G). Le choix est gardé par ce navigateur, pour SmartDNA et pour le site public (une page du site s’ouvre pour l’enregistrer) ; à refaire sur chaque appareil et chaque navigateur.")}</p>
      </div>
    </div>
  );
}
