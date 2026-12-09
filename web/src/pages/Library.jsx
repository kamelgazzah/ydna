import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { authClient } from "../lib/auth-client.js";
import { locale } from "../i18n/index.js";
import { countryList, countryName } from "../lib/countries.js";
import { flagUrl } from "../components/ysnp/Flags.jsx";
import { HelpLink } from "../components/help/Help.jsx";
import PlaceMap, { forgetMap } from "../components/library/PlaceMap.jsx";
import { StoryList, StoriesOf } from "../components/library/Stories.jsx";
import { ArticleList, ArticlesOf } from "../components/library/Articles.jsx";

// V0.8.2 — Library: reference lists of tribes and places. Every signed-in member reads and searches them; the admin
// adds, edits, merges duplicates, deletes, and imports the populated places of a country from GeoNames (CC BY 4.0).
// /library#tribes, /library#places, ?id=<n> opens an entry.
const TABS = [{ id: "tribes", label: "Tribus" }, { id: "places", label: "Lieux" }, { id: "stories", label: "Récits" }, { id: "articles", label: "Articles" }];   // V0.8.3 stories, V0.8.5 articles
const PAGE = 50;
const HOME = "TN";                    // country proposed first (M’saken)
const [PATCH, POST] = ["PATCH", "POST"];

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

const nameOf = e => e.nameLat || e.nameAr || "";
function Names({ e, big }) {
  return (
    <span className={big ? "lib-names big" : "lib-names"}>
      {e.nameLat && <bdi className="lib-lat">{e.nameLat}</bdi>}
      {e.nameLat && e.nameAr && <span className="muted"> · </span>}
      {e.nameAr && <bdi className="lib-ar" dir="rtl" lang="ar">{e.nameAr}</bdi>}
    </span>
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
  const [data, setData] = useState(null);          // { items, total }
  const [error, setError] = useState("");
  const [form, setForm] = useState(null);          // null | {} (new) | entry (edit)
  const openId = Number(new URLSearchParams(location.search).get("id")) || null;
  const seq = useRef(0);
  const url = (offset = 0) => `/api/library/${entity}?q=${encodeURIComponent(q)}${place && country ? `&country=${country}` : ""}&limit=${PAGE}&offset=${offset}`;
  const load = useCallback((offset = 0) => {
    const n = ++seq.current;
    return api(url(offset)).then(d => { if (n !== seq.current) return; setError(""); setData(prev => (offset && prev ? { ...d, items: [...prev.items, ...d.items] } : d)); })
      .catch(e => { if (n === seq.current) setError(e.message); });
  }, [entity, q, country]);   // eslint-disable-line react-hooks/exhaustive-deps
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
        {admin && <button type="button" className="btn btn-primary btn-sm" onClick={() => setForm({ country: country || HOME })}>＋ {place ? t("Ajouter un lieu") : t("Ajouter une tribu")}</button>}
      </div>
      {error && <p className="error small">{error}</p>}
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
const ACTIONS = { add: "ajout", edit: "modification", merge: "fusion", "merged-into": "fusionné dans une autre entrée", delete: "suppression" };
function logText(l, t) {
  const c = l.changes || {};
  if (l.action === "merge" && c.merged) return <> : « <bdi>{c.merged.nameLat || c.merged.nameAr}</bdi> » {t("ajouté comme variante")}</>;
  if (l.action === "edit" && c.after) return <> : {Object.keys(c.after).join(", ")}</>;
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

/** Add or edit (admin). A name already there is refused by the server (409): open it, or save anyway */
function EntryForm({ entity, value, onCancel, onSaved, onOpen }) {
  const { t } = useTranslation();
  const loc = locale();
  const place = entity === "places";
  const editing = !!value.id;
  const [v, setV] = useState(() => ({ nameAr: value.nameAr || "", nameLat: value.nameLat || "", variants: (value.variants || []).join("\n"), note: value.note || "",
    country: value.country || HOME, region: value.region || "", lat: value.lat ?? "", lng: value.lng ?? "" }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dup, setDup] = useState(null);            // { id, name }
  const [similar, setSimilar] = useState([]);
  const set = (k, x) => { setV(o => ({ ...o, [k]: x })); setDup(null); };
  // entries that already look like the name typed (to avoid a duplicate)
  useEffect(() => {
    const q = v.nameLat.trim() || v.nameAr.trim();
    if (q.length < 3) { setSimilar([]); return; }
    const h = setTimeout(() => api(`/api/library/${entity}?q=${encodeURIComponent(q)}${place ? `&country=${v.country}` : ""}&limit=5`).then(d => setSimilar(d.items.filter(x => x.id !== value.id))).catch(() => {}), 300);
    return () => clearTimeout(h);
  }, [v.nameLat, v.nameAr, v.country]);   // eslint-disable-line react-hooks/exhaustive-deps
  const save = async (ev, force = false) => {
    ev?.preventDefault();
    setBusy(true); setError("");
    const body = { nameAr: v.nameAr, nameLat: v.nameLat, variants: v.variants, note: v.note, ...(place ? { country: v.country, region: v.region, lat: v.lat, lng: v.lng } : {}), ...(force ? { force: true } : {}) };
    try {
      const r = await api(editing ? `/api/admin/library/${entity}/${value.id}` : `/api/admin/library/${entity}`, { method: editing ? PATCH : POST, body });
      if (place && value.country && value.country !== r.country) forgetMap(value.country);
      onSaved(r);
    } catch (x) {
      if (x.status === 409 && x.data?.existing) setDup({ id: x.data.existing, name: x.data.existingName });
      else setError(x.message);
    }
    setBusy(false);
  };
  return (
    <form className="card lib-form" onSubmit={save}>
      <h3>{editing ? t("Modifier") : place ? t("Ajouter un lieu") : t("Ajouter une tribu")}</h3>
      <div className="lib-grid">
        <label><span className="small muted">{t("Nom en lettres latines")}</span><input className="search" value={v.nameLat} maxLength={120} onChange={e => set("nameLat", e.target.value)} autoFocus /></label>
        <label><span className="small muted">{t("Nom en arabe")}</span><input className="search" value={v.nameAr} maxLength={120} onChange={e => set("nameAr", e.target.value)} dir="rtl" lang="ar" /></label>
        {place && <>
          <label><span className="small muted">{t("Pays")}</span>
            <select className="search" value={v.country} onChange={e => set("country", e.target.value)}>{countryList(loc).map(c => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
          <label><span className="small muted">{t("Région (gouvernorat, wilaya…)")}</span><input className="search" value={v.region} maxLength={120} onChange={e => set("region", e.target.value)} dir="auto" /></label>
          <label><span className="small muted">{t("Latitude")}</span><input className="search" value={v.lat} inputMode="decimal" onChange={e => set("lat", e.target.value)} dir="ltr" placeholder="35.7306" /></label>
          <label><span className="small muted">{t("Longitude")}</span><input className="search" value={v.lng} inputMode="decimal" onChange={e => set("lng", e.target.value)} dir="ltr" placeholder="10.5806" /></label>
        </>}
        <label className="wide"><span className="small muted">{t("Variantes d’écriture (une par ligne)")}</span><textarea className="search" rows={3} value={v.variants} onChange={e => set("variants", e.target.value)} dir="auto" /></label>
        <label className="wide"><span className="small muted">{t("Note (facultatif)")}</span><textarea className="search" rows={2} maxLength={2000} value={v.note} onChange={e => set("note", e.target.value)} dir="auto" /></label>
      </div>
      {place && <PlaceMap country={v.country} lat={v.lat === "" ? null : Number(v.lat)} lng={v.lng === "" ? null : Number(v.lng)} onPick={(la, lg) => { set("lat", String(la)); set("lng", String(lg)); }} height={300} />}
      <p className="muted small">{t("Seulement des noms et des lieux publics : aucune personne vivante dans la note.")}</p>
      {similar.length > 0 && !dup && (
        <p className="small lib-similar">{t("Déjà dans la Bibliothèque :")} {similar.map((x, i) => <span key={x.id}>{i > 0 && ", "}<button type="button" className="link-btn" onClick={() => onOpen(x.id)}><bdi>{nameOf(x)}</bdi></button></span>)}</p>
      )}
      {dup && (
        <div className="lib-dup small" role="alert">
          {t("Une entrée porte déjà ce nom : « {{name}} ».", { name: dup.name })}{" "}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpen(dup.id)}>{t("L’ouvrir")}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => save(null, true)} disabled={busy}>{t("Enregistrer quand même")}</button>
        </div>
      )}
      {error && <p className="error small">{error}</p>}
      <div className="lib-actions">
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{t("Enregistrer")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Annuler")}</button>
      </div>
    </form>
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
