import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { authClient } from "../lib/auth-client.js";
import { locale } from "../i18n/index.js";
import { countryList, countryName } from "../lib/countries.js";
import { flagUrl } from "../components/ysnp/Flags.jsx";
import { HelpLink } from "../components/help/Help.jsx";
import PlaceMap, { forgetMap } from "../components/library/PlaceMap.jsx";
import EntryForm, { Names, nameOf, nameFields, HOME } from "../components/library/EntryForm.jsx";
import { StoryList, StoriesOf, LinkSearch } from "../components/library/Stories.jsx";
import { famLabel } from "../lib/treeLabel.js";
import { ArticleList, ArticlesOf } from "../components/library/Articles.jsx";

// V0.8.2 — Library: reference lists of tribes and places. Every signed-in member reads and searches them; the admin
// adds, edits, merges duplicates, deletes, and imports the populated places of a country from GeoNames (CC BY 4.0).
// /library#tribes, /library#places, ?id=<n> opens an entry.
const TABS = [{ id: "tribes", label: "Tribus" }, { id: "places", label: "Lieux" }, { id: "stories", label: "Récits" }, { id: "articles", label: "Articles" }];   // V0.8.3 stories, V0.8.5 articles
const PAGE = 50;

export default function Library() {
  const { t } = useTranslation();
  const location = useLocation(), navigate = useNavigate();
  const { data: session } = authClient.useSession();
  const admin = session?.user?.role === "admin";
  const tab = TABS.some(x => x.id === location.hash.slice(1)) ? location.hash.slice(1) : "tribes";
  const [stats, setStats] = useState(null);
  const loadStats = useCallback(() => api("/api/library/stats").then(setStats).catch(() => {}), []);
  useEffect(() => { loadStats(); }, [loadStats]);
  return (
    <section className="container page library">
      <h1>📚 {t("Bibliothèque")}<HelpLink topic="bibliotheque" section={0} /></h1>
      <p className="muted">{t("Les tribus et les lieux de référence, avec leurs noms en arabe et en lettres latines et leurs variantes d’écriture, les récits transmis dans les familles et les articles scientifiques.")}</p>
      <div className="tabs" role="tablist">
        {TABS.map(x => (
          <button key={x.id} role="tab" aria-selected={tab === x.id} className={tab === x.id ? "tab active" : "tab"} onClick={() => navigate(`/library#${x.id}`, { replace: true })}>
            {t(x.label)}{stats && <span className="tab-count muted">{x.id === "tribes" ? stats.tribes : x.id === "places" ? stats.places : x.id === "articles" ? stats.articles : stats.stories}</span>}
          </button>
        ))}
      </div>
      {tab === "stories" ? <StoryList /> : tab === "articles" ? <ArticleList onChange={loadStats} /> : <Entries key={tab} entity={tab} admin={admin} stats={stats} onChange={loadStats} />}
      {tab === "places" && admin && <GeonamesImport onDone={loadStats} />}
      {tab === "places" && stats?.geonames > 0 && (
        <p className="muted small lib-credit">{t("Lieux importés de GeoNames")} (<a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">geonames.org</a>), {t("licence")} <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>.</p>
      )}
    </section>
  );
}

const Flag = ({ code }) => code ? <img className="lib-flag" src={flagUrl(code)} alt="" width="16" height="16" /> : null;

/** List of one kind (tribes or places): search, country filter, pages of 50, the open entry, the admin's form */
function Entries({ entity, admin, stats, onChange }) {
  const { t } = useTranslation();
  const loc = locale();
  const location = useLocation(), navigate = useNavigate();
  const place = entity === "places";
  const [q, setQ] = useState("");
  const [country, setCountry] = useState("");
  const [source, setSource] = useState("");       // V0.8.33 "" | geonames | manual
  const [data, setData] = useState(null);          // { items, total }
  const [error, setError] = useState("");
  const [form, setForm] = useState(null);          // null | {} (new) | entry (edit)
  const openId = Number(new URLSearchParams(location.search).get("id")) || null;
  const seq = useRef(0);
  const url = (offset = 0) => `/api/library/${entity}?q=${encodeURIComponent(q)}${place && country ? `&country=${country}` : ""}${place && source ? `&source=${source}` : ""}&limit=${PAGE}&offset=${offset}`;
  const load = useCallback((offset = 0) => {
    const n = ++seq.current;
    return api(url(offset)).then(d => { if (n !== seq.current) return; setError(""); setData(prev => (offset && prev ? { ...d, items: [...prev.items, ...d.items] } : d)); })
      .catch(e => { if (n === seq.current) setError(e.message); });
  }, [entity, q, country, source]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const h = setTimeout(() => load(0), q ? 250 : 0); return () => clearTimeout(h); }, [load, q]);
  const open = id => navigate(`/library?id=${id}#${entity}`);
  const close = () => navigate(`/library#${entity}`);
  const changed = (row, how) => {
    onChange(); load(0);
    if (place && row?.country) forgetMap(row.country);
    if (how === "delete") close(); else if (row?.id) open(row.id);
    setForm(null);
  };
  const countries = stats?.countries || [];

  return (
    <div className="lib-body">
      <div className="lib-bar">
        <input className="search" type="search" value={q} onChange={e => setQ(e.target.value)} dir="auto"
               placeholder={place ? t("Chercher un lieu (premières lettres, arabe ou latin)") : t("Chercher une tribu (premières lettres, arabe ou latin)")}
               aria-label={place ? t("Chercher un lieu") : t("Chercher une tribu")} />
        {place && (
          <select className="search lib-country" value={country} onChange={e => setCountry(e.target.value)} aria-label={t("Pays")}>
            <option value="">{t("Tous les pays")}</option>
            {countries.map(c => <option key={c.country} value={c.country}>{countryName(c.country, loc)} ({c.n})</option>)}
          </select>
        )}
        {place && (
          <select className="search lib-source" value={source} onChange={e => setSource(e.target.value)} aria-label={t("Source")}>
            <option value="">{t("Toutes les sources")}</option>
            <option value="geonames">{t("Importés de GeoNames")}</option>
            <option value="manual">{t("Ajoutés à la main")}</option>
          </select>
        )}
        {admin && <button type="button" className="btn btn-primary btn-sm" onClick={() => setForm({ country: country || HOME })}>＋ {place ? t("Ajouter un lieu") : t("Ajouter une tribu")}</button>}
      </div>
      {error && <p className="error small">{error}</p>}
      {admin && !form && q.trim().length >= 2 && data && (
        <p className="small lib-addq">{data.items.length ? t("Pas dans la liste ?") : t("« {{q}} » n’est pas dans la Bibliothèque.", { q: q.trim() })}{" "}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm({ ...nameFields(q), country: country || HOME })}>＋ {t("Ajouter « {{q}} »", { q: q.trim() })}</button></p>
      )}
      {form && <EntryForm entity={entity} value={form} onCancel={() => setForm(null)} onSaved={r => changed(r)} onOpen={id => { setForm(null); open(id); }} />}
      <div className="lib-cols">
        <div className="lib-list card">
          {!data ? <p className="muted small">{t("Chargement…")}</p> : !data.items.length ? (
            <p className="muted small">{q ? t("Aucun résultat.") : place ? t("Aucun lieu pour l’instant.") : t("Aucune tribu pour l’instant.")}</p>
          ) : (
            <>
              <p className="muted small">{t("{{n}} résultat(s)", { n: data.total })}</p>
              <ul>
                {data.items.map(e => (
                  <li key={e.id}>
                    <button type="button" className={openId === e.id ? "lib-item active" : "lib-item"} onClick={() => open(e.id)} aria-current={openId === e.id || undefined}>
                      {place && <Flag code={e.country} />}
                      <Names e={e} />
                      {place && e.region && <span className="muted small"> · <bdi>{e.region}</bdi></span>}
                      {!place && e.variants.length > 0 && <span className="muted small"> · <bdi>{e.variants.slice(0, 3).join(", ")}</bdi>{e.variants.length > 3 ? "…" : ""}</span>}
                    </button>
                  </li>
                ))}
              </ul>
              {data.items.length < data.total && <button type="button" className="btn btn-ghost btn-sm" onClick={() => load(data.items.length)}>{t("Afficher plus")}</button>}
            </>
          )}
        </div>
        {openId && <Detail key={openId} entity={entity} id={openId} admin={admin} onClose={close} onEdit={e => setForm(e)} onChanged={changed} onOpen={open} />}
      </div>
    </div>
  );
}

function Detail({ entity, id, admin, onClose, onEdit, onChanged, onOpen }) {
  const { t } = useTranslation();
  const loc = locale();
  const place = entity === "places";
  const [e, setE] = useState(null);
  const [error, setError] = useState("");
  const [merging, setMerging] = useState(false);
  useEffect(() => { api(`/api/library/${entity}/${id}`).then(setE).catch(x => setError(x.message)); }, [entity, id]);
  if (error) return <div className="lib-detail card"><p className="error small">{error}</p><button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>{t("Fermer")}</button></div>;
  if (!e) return <div className="lib-detail card"><p className="muted small">{t("Chargement…")}</p></div>;
  const remove = async () => {
    if (!confirm(t("Supprimer « {{name}} » de la Bibliothèque ?", { name: nameOf(e) }) + (e.geonamesId ? `\n${t("Ce lieu vient de GeoNames : il ne sera plus importé.")}` : ""))) return;
    try { await api(`/api/admin/library/${entity}/${id}`, { method: "DELETE" }); onChanged(e, "delete"); } catch (x) { setError(x.message); }
  };
  const osm = e.lat != null ? `https://www.openstreetmap.org/?mlat=${e.lat}&mlon=${e.lng}#map=12/${e.lat}/${e.lng}` : null;
  return (
    <div className="lib-detail card" aria-live="polite">
      <div className="lib-detail-head">
        <h2>{place && <Flag code={e.country} />}<Names e={e} big /></h2>
        <button type="button" className="help-close" onClick={onClose} aria-label={t("Fermer")}>✕</button>
      </div>
      <dl className="lib-dl">
        {e.variants.length > 0 && <><dt>{t("Variantes")}</dt><dd><bdi dir="auto">{e.variants.join(" · ")}</bdi></dd></>}
        {place && <><dt>{t("Pays")}</dt><dd>{countryName(e.country, loc)}{e.region && <> · <bdi>{e.region}</bdi></>}</dd></>}
        {place && e.population > 0 && <><dt>{t("Population")}</dt><dd>{e.population.toLocaleString(loc)}</dd></>}
        {place && <><dt>{t("Coordonnées")}</dt><dd dir="ltr">{e.lat != null ? <>{e.lat.toFixed(4)}, {e.lng.toFixed(4)} · <a href={osm} target="_blank" rel="noopener noreferrer">{t("Voir sur OpenStreetMap")} ↗</a></> : <span className="muted">{t("non renseignées")}</span>}</dd></>}
        {place && <><dt>{t("Source")}</dt><dd>{e.source === "geonames" ? <>GeoNames <a href={`https://www.geonames.org/${e.geonamesId}`} target="_blank" rel="noopener noreferrer" dir="ltr">#{e.geonamesId}</a>{e.edited && <span className="muted"> · {t("modifié à la main (gardé aux imports suivants)")}</span>}</> : t("saisie à la main")}</dd></>}
        {e.note && <><dt>{t("Note")}</dt><dd className="lib-note" dir="auto">{e.note}</dd></>}
      </dl>
      {!place && <TribeBranches e={e} admin={admin} onChange={branches => setE(o => ({ ...o, branches }))} />}
      {e.families?.length > 0 && (
        <div className="st-of">
          <h3 className="small">🌳 {t("Arbres généalogiques")} ({e.families.length})</h3>
          <ul>{e.families.map(f => <li key={f.slug}><Link to={`/tree?f=${encodeURIComponent(f.slug)}`}><bdi>{famLabel(f, loc.startsWith("ar"))}</bdi></Link></li>)}</ul>
        </div>
      )}
      <StoriesOf kind={place ? "place" : "tribe"} refId={e.id} />
      <ArticlesOf kind={place ? "place" : "tribe"} refId={e.id} />
      {place && <PlaceMap country={e.country} lat={e.lat} lng={e.lng} onSelect={x => x !== e.id && onOpen(x)} height={340} />}
      {admin && (
        <div className="lib-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onEdit(e)}>{t("Modifier")}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMerging(m => !m)} aria-expanded={merging}>{t("Fusionner avec…")}</button>
          <button type="button" className="btn btn-ghost btn-sm danger" onClick={remove}>{t("Supprimer")}</button>
        </div>
      )}
      {admin && merging && <Merge entity={entity} e={e} onDone={r => { setMerging(false); onChanged(r); }} />}
      {admin && e.log?.length > 0 && (
        <details className="lib-log">
          <summary className="small">{t("Historique")} ({e.log.length})</summary>
          <ul className="small">{e.log.map((l, i) => <li key={i}><span className="muted">{new Date(l.at).toLocaleString(loc)}</span> · {t(ACTIONS[l.action] || l.action)} · <bdi>{l.by}</bdi>{logText(l, t)}</li>)}</ul>
        </details>
      )}
    </div>
  );
}
const ACTIONS = { add: "ajout", edit: "modification", merge: "fusion", "merged-into": "fusionné dans une autre entrée", delete: "suppression", "branch-add": "branche ajoutée", "branch-remove": "branche retirée" };
function logText(l, t) {
  const c = l.changes || {};
  if (l.action === "merge" && c.merged) return <> : « <bdi>{c.merged.nameLat || c.merged.nameAr}</bdi> » {t("ajouté comme variante")}</>;
  if (l.action === "edit" && c.after) return <> : {Object.keys(c.after).join(", ")}</>;
  if (c.branch) return <> : <bdi dir="ltr">{c.branch}</bdi></>;
  return null;
}

/** Merge: search the entry to KEEP; the open one disappears into it */
function Merge({ entity, e, onDone }) {
  const { t } = useTranslation();
  const place = entity === "places";
  const [q, setQ] = useState("");
  const [list, setList] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!q.trim()) { setList([]); return; }
    const h = setTimeout(() => api(`/api/library/${entity}?q=${encodeURIComponent(q)}${place ? `&country=${e.country}` : ""}&limit=8`).then(d => setList(d.items.filter(x => x.id !== e.id))).catch(x => setError(x.message)), 250);
    return () => clearTimeout(h);
  }, [q]);   // eslint-disable-line react-hooks/exhaustive-deps
  const merge = async keep => {
    if (!confirm(t("Fusionner « {{a}} » dans « {{b}} » ? « {{a}} » disparaît ; ses noms deviennent des variantes de « {{b}} ».", { a: nameOf(e), b: nameOf(keep) }))) return;
    try { onDone(await api(`/api/admin/library/${entity}/${e.id}/merge`, { method: "POST", body: { into: keep.id } })); } catch (x) { setError(x.message); }
  };
  return (
    <div className="lib-merge">
      <p className="small">{t("Choisissez l’entrée à garder (doublon de celle-ci) :")}</p>
      <input className="search" value={q} onChange={x => setQ(x.target.value)} dir="auto" autoFocus placeholder={t("Nom de l’entrée à garder")} aria-label={t("Nom de l’entrée à garder")} />
      {error && <p className="error small">{error}</p>}
      <ul>{list.map(x => <li key={x.id}><button type="button" className="lib-item" onClick={() => merge(x)}><Names e={x} />{place && x.region && <span className="muted small"> · {x.region}</span>}</button></li>)}</ul>
    </div>
  );
}

/** Admin: import the populated places of a country from GeoNames (download from geonames.org, CC BY 4.0) */
function GeonamesImport({ onDone }) {
  const { t } = useTranslation();
  const loc = locale();
  const [country, setCountry] = useState(HOME);
  const [minPop, setMinPop] = useState("0");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [past, setPast] = useState([]);
  const loadPast = () => api("/api/admin/library/geonames").then(d => setPast(d.imports)).catch(() => {});
  useEffect(() => { loadPast(); }, []);
  const run = async () => {
    if (!confirm(t("Télécharger depuis geonames.org les lieux habités de « {{c}} » et les ajouter à la Bibliothèque ? Les lieux modifiés à la main, supprimés ou fusionnés ne sont pas touchés.", { c: countryName(country, loc) }))) return;
    setBusy(true); setError(""); setResult(null);
    try { const r = await api("/api/admin/library/geonames", { method: "POST", body: { country, minPopulation: Number(minPop) || 0 } }); setResult(r); forgetMap(country); onDone(); loadPast(); }
    catch (x) { setError(x.message); }
    setBusy(false);
  };
  return (
    <details className="card lib-geo">
      <summary><strong>{t("Importer des lieux depuis GeoNames")}</strong> <span className="muted small">({t("administrateur")})</span></summary>
      <p className="muted small">{t("GeoNames publie librement (licence CC BY 4.0) les villes et villages de chaque pays, avec leurs noms arabes et latins et leurs coordonnées. L’import ajoute ou met à jour les lieux habités du pays choisi ; il peut être relancé sans créer de doublon.")}</p>
      <div className="lib-bar">
        <select className="search lib-country" value={country} onChange={e => setCountry(e.target.value)} aria-label={t("Pays")}>{countryList(loc).map(c => <option key={c.code} value={c.code}>{c.name}</option>)}</select>
        <label className="small">{t("Population au moins")} <input className="search lib-pop" value={minPop} inputMode="numeric" onChange={e => setMinPop(e.target.value.replace(/\D/g, ""))} dir="ltr" /></label>
        <button type="button" className="btn btn-primary btn-sm" onClick={run} disabled={busy}>{busy ? t("Import en cours…") : t("Importer")}</button>
      </div>
      {error && <p className="error small">{error}</p>}
      {result && <p className="success small" role="status">{t("{{found}} lieux trouvés : {{added}} ajoutés, {{updated}} mis à jour, {{kept}} gardés (modifiés à la main), {{skipped}} ignorés (supprimés ou fusionnés).", result)}</p>}
      {past.length > 0 && (
        <ul className="small muted lib-past">{past.slice(0, 5).map((p, i) => <li key={i}>{new Date(p.at).toLocaleString(loc)} · {countryName(p.country, loc)} · {t("{{added}} ajoutés, {{updated}} mis à jour", p)}</li>)}</ul>
      )}
    </details>
  );
}

/** V0.8.39 the Y-DNA branches (haplogroups) of a tribe, linked to the Y-SNP trees; the admin adds or removes them */
function TribeBranches({ e, admin, onChange }) {
  const { t } = useTranslation();
  const [error, setError] = useState("");
  const list = e.branches || [];
  if (!admin && !list.length) return null;
  const call = async (method, url, body) => {
    setError("");
    try { onChange((await api(url, { method, body })).branches); } catch (x) { setError(x.message); }
  };
  return (
    <div className="st-of lib-branches">
      <h3 className="small">🧬 {t("Haplogroupes Y-ADN")} {list.length > 0 && `(${list.length})`}</h3>
      {list.length > 0 ? (
        <p className="st-chips">{list.map(b => (
          <span key={b.id} className="st-chip k-branch" title={b.treeRoot}>
            <Link to={`/ysnp/${encodeURIComponent(b.tree)}?n=${b.id}`}><bdi dir="ltr">{b.name}</bdi></Link>
            {admin && <button type="button" className="st-chip-x" onClick={() => call("DELETE", `/api/admin/library/tribes/${e.id}/branches/${b.id}`)} aria-label={t("Retirer « {{name}} »", { name: b.name })}>✕</button>}
          </span>))}</p>
      ) : <p className="muted small">{t("Aucun haplogroupe rattaché à cette tribu.")}</p>}
      {admin && <div className="st-add"><LinkSearch kind="branch" url={q => `/api/library/branches?q=${encodeURIComponent(q)}`} map={x => ({ ref: x.ref, label: x.label, sub: x.tree })}
        onPick={l => call("POST", `/api/admin/library/tribes/${e.id}/branches`, { nodeId: Number(l.ref) })} placeholder={t("Ajouter un haplogroupe (branche Y-ADN)")} /></div>}
      {error && <p className="error small">{error}</p>}
    </div>
  );
}
