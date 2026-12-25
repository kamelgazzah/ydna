// V0.9.5 — Administration → Noms de famille: the cards of the family names of Msaken (public site, page
// surnames_<lang>.html). A card is made from the population list (most frequent names of the city of Msaken) or typed by
// hand, completed (qsar from a fixed list, writings, associated names, description, public figures, links), validated, then
// published with the others as static files on the site. Only validated cards are published; the numbers published are
// rounded estimates computed from the population list (never a person).
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { HelpLink } from "../help/Help.jsx";

const num = n => Number(n || 0).toLocaleString(locale());
const fmt = d => (d ? new Date(d).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }) : "");
const STATUS = { draft: "Brouillon", validated: "Validée", hidden: "Masquée" };
const KINDS = { clan: "Même grande famille", branch: "Branche", variant: "Autre forme du nom", other: "Autre lien" };
const LINKS = { wikipedia: "Wikipédia", article: "Article", video: "Vidéo", site: "Site", other: "Autre" };
const LANGS = [["fr", "Français"], ["en", "Anglais"], ["ar", "Arabe"]];
const EMPTY = { nameAr: "", nameLat: "", slug: "", qsarId: null, data: { writings: { ar: [], lat: [] }, related: [], about: {}, famous: [], links: [], count: {}, note: "", genetics: { publish: false, exclude: [] } } };
const estText = (e, t) => (!e?.est ? "—" : e.est.lt ? t("moins de {{n}}", { n: e.est.lt }) : `≈ ${num(e.est.n)}`);
const lines = s => String(s || "").split(/\n|،|,|;/).map(x => x.trim()).filter(Boolean);

export default function SurnamesAdmin() {
  const { t } = useTranslation();
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [edit, setEdit] = useState(null);         // id, or "new"
  const [filter, setFilter] = useState("");
  const [status, setStatus] = useState("");
  const [pub, setPub] = useState(null);
  const load = () => api("/api/admin/surnames").then(r => { setD(r); setError(""); return r; }).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);
  const doing = async (what, fn) => {
    setBusy(what); setError(""); setMsg("");
    try { await fn(); } catch (e) { setError(e.message); }
    setBusy("");
  };
  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return (d?.list || []).filter(x => (!status || x.status === status) && (!f || x.nameAr.includes(filter.trim()) || x.nameLat.toLowerCase().includes(f) || x.slug.includes(f)));
  }, [d, filter, status]);
  if (!d) return <div className="card">{error ? <p className="error">{error}</p> : <p className="muted">{t("Chargement…")}</p>}</div>;
  const qsarName = id => { const q = d.qsars.find(x => x.id === id); return q ? `${q.nameAr}${q.nameLat ? ` · ${q.nameLat}` : ""}` : ""; };
  const counts = { draft: 0, validated: 0, hidden: 0 };
  for (const x of d.list) counts[x.status]++;
  const tg = d.target, last = d.lastPublish;
  const publish = commit => doing(commit ? "publish" : "preview", async () => {
    const r = await api("/api/admin/surnames/publish", { method: "POST", body: { commit } });
    setPub(commit ? null : r);
    if (commit) { setMsg(r.unchanged ? t("Rien n’a changé : le site est déjà à jour.") : t("Publié : {{n}} nom(s).", { n: r.names })); await load(); }
  });
  return (
    <div className="card sn-admin">
      <h2>{t("Noms de famille de Msaken")} <small>{t("{{n}} fiche(s)", { n: d.list.length })}</small> <HelpLink topic="admin-surnames" /></h2>
      <p className="muted small">{t("Fiches des noms de famille publiées sur le site public (page « Noms de famille de Msaken », 5 langues) : seules les fiches validées sont publiées, après « Publier ». Les nombres publiés sont des estimations arrondies calculées sur la liste de population (ville de Msaken) ; aucune personne n’est publiée.")}</p>
      <div className="site-status small">
        <span>{t("Publication")} : {tg.mode === "local" ? <>{t("dossier local (tests)")} <code dir="ltr">{tg.where}</code></> : <>GitHub <code dir="ltr">{tg.where}</code></>}
          {!tg.ready && <span className="error"> — {t("jeton GITHUB_DNA_TOKEN absent : publication impossible")}</span>}</span>
        <span>{t("Dernière publication")} : {last ? <>{fmt(last.at)} · {last.by} · {t("{{n}} nom(s)", { n: last.names })}{last.commit && tg.repo && <> · <a className="link" href={`https://github.com/${tg.repo}/commit/${last.commit}`} target="_blank" rel="noopener noreferrer" dir="ltr">{last.commit.slice(0, 7)}</a></>}</> : t("jamais")}</span>
        {d.unpublished && <span className="badge-pending">{t("Changements non publiés")}</span>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {msg && <p className="success" role="status">{msg}</p>}

      <div className="actions">
        <button className="btn btn-primary btn-sm sn-new" onClick={() => setEdit("new")} disabled={!!edit}>+ {t("Nouvelle fiche")}</button>
        <button className="btn btn-ghost btn-sm sn-preview" onClick={() => publish(false)} disabled={!!busy || !tg.ready || !counts.validated}>{busy === "preview" ? "…" : t("1. Aperçu de la publication")}</button>
        <HelpLink topic="admin-surnames" section={5} label={t("Comment une fiche est publiée sur le site")} />
      </div>
      {pub && (
        <div className="site-publish sn-pub" role="status">
          <p>{t("{{n}} fiche(s) validée(s) seront publiées.", { n: pub.names })} {t("Fichiers qui changent : {{n}} sur {{m}}.", { n: pub.files.filter(f => f.changed).length, m: pub.files.length })}</p>
          <ul className="small">{pub.files.filter(f => f.changed).map(f => <li key={f.path}><code dir="ltr">{f.path}</code> · {num(Math.round(f.size / 1024))} Ko</li>)}</ul>
          {pub.pages != null && <p className="small sn-pub-pages">{t("Pages par nom (noms/<nom>_<langue>.html) : {{n}}, dont {{c}} à écrire", { n: pub.pages, c: pub.pagesChanged })}{pub.removed?.length > 0 && <> · {t("{{n}} à retirer (noms qui ne sont plus publiés)", { n: pub.removed.length })}</>}</p>}
          {pub.templates === "missing" && <p className="small error">{t("Page « Noms de famille » introuvable dans une langue du site : ses pages par nom ne sont pas fabriquées.")}</p>}
          <div className="actions">
            <button className="btn btn-primary btn-sm sn-publish" onClick={() => publish(true)} disabled={!!busy}>{busy === "publish" ? "…" : t("2. Publier sur le site")}</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setPub(null)}>{t("Fermer")}</button>
          </div>
        </div>
      )}

      {edit && <Editor id={edit} list={d.list} qsars={d.qsars} onClose={() => setEdit(null)} onSaved={async id => { await load(); setEdit(id); }} onGone={async () => { setEdit(null); await load(); }} />}

      <details className="sn-fold sn-candidates-fold">
        <summary>{t("Proposer à partir de la population")}</summary>
        <Candidates onMade={async id => { await load(); setEdit(id); }} />
      </details>
      <details className="sn-fold sn-qsars-fold">
        <summary>{t("Liste des qsours ({{n}})", { n: d.qsars.length })}</summary>
        <Qsars qsars={d.qsars} reload={load} />
      </details>
      <details className="sn-fold sn-settings-fold">
        <summary>{t("Nombres publiés : population de référence et source")}</summary>
        <Settings value={d.settings} totals={d.totals} reload={load} />
      </details>

      <div className="sn-filters">
        <input className="search sn-filter" placeholder={t("Filtrer les fiches…")} value={filter} onChange={e => setFilter(e.target.value)} dir="auto" />
        <div className="chips" role="group" aria-label={t("Statut")}>
          <button className={status === "" ? "chip on" : "chip"} onClick={() => setStatus("")}>{t("Toutes")} <b>{num(d.list.length)}</b></button>
          {Object.keys(STATUS).map(s => <button key={s} className={status === s ? "chip on" : "chip"} onClick={() => setStatus(s)}>{t(STATUS[s])} <b>{num(counts[s])}</b></button>)}
        </div>
      </div>
      {d.list.length === 0 ? <p className="muted">{t("Aucune fiche pour l’instant : créez-en une, ou partez des noms les plus fréquents de la population.")}</p> : (
        <div className="table-wrap">
          <table className="table small sn-list">
            <thead><tr><th scope="col">{t("Nom")}</th><th scope="col">{t("Qsar")}</th><th scope="col">{t("Statut")}</th>
              <th scope="col" className="num">{t("Ville de Msaken")}</th><th scope="col" className="num">{t("Toute la liste")}</th><th scope="col" className="num">{t("Publié")}</th><th scope="col">{t("Modifiée")}</th><th scope="col" /></tr></thead>
            <tbody>{shown.map(x => (
              <tr key={x.id} className={edit === x.id ? "on" : ""}>
                <td><b dir="rtl">{x.nameAr}</b>{x.nameLat && <> · {x.nameLat}</>}<br /><small className="muted" dir="ltr">#{x.slug}</small></td>
                <td>{qsarName(x.qsarId)}</td>
                <td><span className={`sn-status sn-${x.status}`}>{t(STATUS[x.status])}</span>{x.publishedAt && <small className="muted"> · {t("en ligne")}</small>}</td>
                <td className="num">{num(x.n.city)}</td><td className="num">{num(x.n.all)}</td>
                <td className="num">{estText(x.estimate, t)}{x.estimate?.freq != null && <small className="muted"> · {x.estimate.freq.toLocaleString(locale())} ‰</small>}</td>
                <td><small>{fmt(x.updatedAt)}</small></td>
                <td><button className="btn btn-ghost btn-sm sn-edit" onClick={() => setEdit(x.id)} disabled={edit === x.id}>{t("Modifier")}</button></td>
              </tr>))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Candidates({ onMade }) {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const look = () => { setError(""); api(`/api/admin/surnames/candidates?q=${encodeURIComponent(q.trim())}`).then(r => setRows(r.candidates)).catch(e => setError(e.message)); };
  useEffect(() => { look(); }, []);
  const make = async key => {
    setBusy(key); setError("");
    try { const r = await api("/api/admin/surnames/from-population", { method: "POST", body: { key } }); await onMade(r.id); look(); }
    catch (e) { setError(e.message); }
    setBusy("");
  };
  return (
    <div className="sn-candidates">
      <p className="muted small">{t("Les 100 noms de famille les plus fréquents de la ville de Msaken dans la liste de population. « Créer la fiche » remplit un brouillon : nom en arabe et en lettres latines, écritures trouvées dans la liste. À relire avant de valider.")}</p>
      <form className="sn-row" onSubmit={e => { e.preventDefault(); look(); }}>
        <input className="search sn-cand-q" dir="auto" value={q} onChange={e => setQ(e.target.value)} placeholder={t("Nom contenant…")} />
        <button className="btn btn-ghost btn-sm">{t("Chercher")}</button>
      </form>
      {error && <p className="error">{error}</p>}
      {rows == null ? <p className="muted small">{t("Chargement…")}</p> : rows.length === 0 ? <p className="muted small">{t("Aucun nom.")}</p> : (
        <table className="table small sn-cand">
          <thead><tr><th scope="col">{t("Nom")}</th><th scope="col">{t("Grande famille")}</th><th scope="col" className="num">{t("Personnes")}</th><th scope="col" /></tr></thead>
          <tbody>{rows.map(x => (
            <tr key={x.key}><td><b dir="rtl">{x.family}</b>{x.lat && <> · {x.lat}</>}</td><td dir="auto">{x.clan || ""}</td><td className="num">{num(x.n)}</td>
              <td>{x.card ? <span className="ok">✓ {t("fiche")}</span>
                : <button className="btn btn-ghost btn-sm sn-make" onClick={() => make(x.key)} disabled={!!busy}>{busy === x.key ? "…" : t("Créer la fiche")}</button>}</td></tr>))}</tbody>
        </table>
      )}
    </div>
  );
}

function Qsars({ qsars, reload }) {
  const { t } = useTranslation();
  const [add, setAdd] = useState({ nameAr: "", nameLat: "" });
  const [ed, setEd] = useState(null);
  const [error, setError] = useState("");
  const go = async fn => { setError(""); try { await fn(); await reload(); } catch (e) { setError(e.message); } };
  const move = (i, k) => go(() => { const ids = qsars.map(q => q.id); [ids[i], ids[i + k]] = [ids[i + k], ids[i]]; return api("/api/admin/surnames/qsars/order", { method: "POST", body: { ids } }); });
  return (
    <div className="sn-qsars">
      <p className="muted small">{t("Liste fixe des qsours de Msaken : chaque fiche peut en indiquer un (facultatif).")}</p>
      {error && <p className="error">{error}</p>}
      {qsars.length > 0 && (
        <table className="table small">
          <tbody>{qsars.map((q, i) => (
            <tr key={q.id}>{ed?.id === q.id ? <>
              <td><input dir="rtl" value={ed.nameAr} onChange={e => setEd({ ...ed, nameAr: e.target.value })} aria-label={t("Nom en arabe")} /></td>
              <td><input value={ed.nameLat} onChange={e => setEd({ ...ed, nameLat: e.target.value })} aria-label={t("Nom en lettres latines")} /></td>
              <td><button className="btn btn-primary btn-sm" onClick={() => go(() => api(`/api/admin/surnames/qsars/${q.id}`, { method: "PUT", body: ed })).then(() => setEd(null))}>{t("Enregistrer")}</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setEd(null)}>{t("Annuler")}</button></td></> : <>
              <td dir="rtl">{q.nameAr}</td><td>{q.nameLat}</td>
              <td><small className="muted">{t("{{n}} fiche(s)", { n: q.used })}</small>{" "}
                <button className="btn btn-ghost btn-sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t("Monter")}>↑</button>
                <button className="btn btn-ghost btn-sm" onClick={() => move(i, 1)} disabled={i === qsars.length - 1} aria-label={t("Descendre")}>↓</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setEd({ id: q.id, nameAr: q.nameAr, nameLat: q.nameLat })}>{t("Modifier")}</button>
                {!q.used && <button className="btn btn-ghost btn-sm danger" onClick={() => window.confirm(t("Supprimer ce qsar ?")) && go(() => api(`/api/admin/surnames/qsars/${q.id}`, { method: "DELETE" }))}>{t("Supprimer")}</button>}</td></>}
            </tr>))}</tbody>
        </table>
      )}
      <form className="sn-row" onSubmit={e => { e.preventDefault(); go(() => api("/api/admin/surnames/qsars", { method: "POST", body: add })).then(() => setAdd({ nameAr: "", nameLat: "" })); }}>
        <input className="sn-qsar-ar" dir="rtl" value={add.nameAr} onChange={e => setAdd({ ...add, nameAr: e.target.value })} placeholder={t("Nom en arabe")} />
        <input className="sn-qsar-lat" value={add.nameLat} onChange={e => setAdd({ ...add, nameLat: e.target.value })} placeholder={t("Nom en lettres latines")} />
        <button className="btn btn-ghost btn-sm sn-qsar-add" disabled={!add.nameAr.trim()}>+ {t("Ajouter")}</button>
      </form>
    </div>
  );
}

function Settings({ value, totals, reload }) {
  const { t } = useTranslation();
  const [v, setV] = useState({ ref: value.ref ?? "", refYear: value.refYear ?? "", source: value.source || {} });
  const [error, setError] = useState(""), [ok, setOk] = useState(false);
  const save = async e => {
    e.preventDefault(); setError(""); setOk(false);
    try { await api("/api/admin/surnames/settings", { method: "PUT", body: v }); setOk(true); await reload(); } catch (x) { setError(x.message); }
  };
  return (
    <form className="sn-settings" onSubmit={save}>
      <p className="muted small">{t("Liste de population : {{c}} personnes dans la ville de Msaken, {{a}} en tout. Nombre estimé d’un nom = personnes de la ville × population de référence ÷ personnes de la ville dans la liste (sans population de référence : le nombre de la liste). Fréquence = part des personnes de la ville, en ‰, à partir de 20 personnes. Publié arrondi : « moins de 20 », dizaines jusqu’à 1 000, puis deux chiffres.", { c: num(totals.city), a: num(totals.all) })}</p>
      <div className="sn-row">
        <label>{t("Population de référence de la ville")} <input type="number" min="0" className="sn-ref" value={v.ref} onChange={e => setV({ ...v, ref: e.target.value })} /></label>
        <label>{t("Année")} <input type="number" min="1900" max="2100" value={v.refYear} onChange={e => setV({ ...v, refYear: e.target.value })} /></label>
      </div>
      {LANGS.map(([l, name]) => (
        <label key={l} className="sn-block">{t("Source affichée ({{l}})", { l: t(name) })}
          <input dir={l === "ar" ? "rtl" : "ltr"} value={v.source[l] || ""} onChange={e => setV({ ...v, source: { ...v.source, [l]: e.target.value } })} /></label>))}
      {error && <p className="error">{error}</p>}
      {ok && <p className="success small">{t("Enregistré.")}</p>}
      <button className="btn btn-primary btn-sm">{t("Enregistrer")}</button>
    </form>
  );
}

/** V0.9.6 genetic data of a card: the members of the Y-SNP trees of this name who accepted the publication, the box
 *  « publishable », the members set aside, and the lineages as they would be published (at the last save) */
function Genetics({ g, value, onChange }) {
  const { t } = useTranslation();
  const ex = new Set(value.exclude || []);
  const toggle = id => onChange({ ...value, exclude: ex.has(id) ? [...ex].filter(x => x !== id) : [...ex, id] });
  return (
    <div className="sn-gen">
      <h4>{t("Données génétiques (ADN-Y)")} <HelpLink topic="admin-surnames" section={7} /></h4>
      <p className="muted small">{t("Membres des arbres Y-SNP dont le nom de famille correspond exactement à une écriture de la fiche, marqués « public » avec une date de consentement. Une lignée n’est publiée qu’à partir de 3 testeurs, son haplotype modal à partir de 5 ; aucun kit, aucun nom ni aucune valeur d’un testeur n’est publié.")}</p>
      <label className="sn-check"><input type="checkbox" className="sn-gen-publish" checked={!!value.publish} onChange={e => onChange({ ...value, publish: e.target.checked })} /> {t("Données génétiques publiables")}</label>
      {!g ? <p className="muted small">{t("Enregistrez la fiche pour voir les testeurs de ce nom.")}</p> : <>
        <p className="small sn-gen-count">{t("{{n}} testeur(s) publiable(s)", { n: g.eligible })} · {t("{{n}} écarté(s)", { n: g.excluded })} · {t("{{n}} autre(s) membre(s) de ce nom sans accord de publication", { n: g.notEligible })}</p>
        {g.testers.length > 0 && <div className="table-scroll"><table className="table small sn-gen-testers">
          <thead><tr><th>{t("Kit")}</th><th>{t("Nom")}</th><th>{t("Branche")}</th><th>{t("Écarter")}</th></tr></thead>
          <tbody>{g.testers.map(x => <tr key={x.id} className={ex.has(x.id) ? "muted" : ""}><td dir="ltr">{x.kit || `#${x.id}`}</td><td dir="auto">{x.label || "—"}</td><td dir="ltr">{x.branch || t("non placé")}</td>
            <td><input type="checkbox" checked={ex.has(x.id)} onChange={() => toggle(x.id)} aria-label={t("Écarter")} /></td></tr>)}</tbody>
        </table></div>}
        <p className="small"><b>{t("Publié (à la dernière sauvegarde)")}</b> : {!value.publish ? t("rien : case non cochée") : !g.lines.length ? t("rien : aucune lignée ne réunit encore 3 testeurs") : null}</p>
        {value.publish && g.lines.length > 0 && <ul className="small sn-gen-lines">{g.lines.map(l => <li key={l.hg}><b dir="ltr">{l.hg}</b> · {t("{{n}} testeurs", { n: l.n })}{l.modal ? ` · ${t("haplotype modal de {{n}} marqueurs", { n: l.modal.length })}` : ` · ${t("pas d’haplotype modal (moins de 5 testeurs)")}`}</li>)}
          {g.others && <li className="muted">{t("D’autres testeurs relèvent d’autres lignées (non nommées)")}</li>}</ul>}
      </>}
    </div>
  );
}

function Editor({ id, list, qsars, onClose, onSaved, onGone }) {
  const { t } = useTranslation();
  const [v, setV] = useState(id === "new" ? EMPTY : null);
  const [info, setInfo] = useState(null);
  const [ar, setAr] = useState(""), [lat, setLat] = useState("");
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [ok, setOk] = useState("");
  const [relPick, setRelPick] = useState("");
  useEffect(() => {
    if (id === "new") { setV(EMPTY); setInfo(null); setAr(""); setLat(""); return; }
    setV(null); setOk("");
    api(`/api/admin/surnames/${id}`).then(x => {
      setInfo(x);
      setV({ nameAr: x.nameAr, nameLat: x.nameLat, slug: x.slug, qsarId: x.qsarId, data: { ...EMPTY.data, ...x.data } });
      setAr((x.data.writings?.ar || []).join("\n")); setLat((x.data.writings?.lat || []).join("\n"));
    }).catch(e => setError(e.message));
  }, [id]);
  if (!v) return <div className="sn-editor">{error ? <p className="error">{error}</p> : <p className="muted">{t("Chargement…")}</p>}</div>;
  const data = v.data;
  const setData = o => setV(x => ({ ...x, data: { ...x.data, ...o } }));
  const others = list.filter(x => x.id !== id && !data.related.some(r => r.id === x.id));
  const nameOf = rid => { const x = list.find(y => y.id === rid); return x ? `${x.nameAr}${x.nameLat ? ` · ${x.nameLat}` : ""}` : `#${rid}`; };
  const body = () => ({ ...v, data: { ...data, writings: { ar: lines(ar), lat: lines(lat) } } });
  const save = async () => {
    setBusy(true); setError(""); setOk("");
    try {
      if (id === "new") { const r = await api("/api/admin/surnames", { method: "POST", body: body() }); await onSaved(r.id); }
      else { await api(`/api/admin/surnames/${id}`, { method: "PUT", body: body() }); setOk(t("Enregistré.")); await onSaved(id); }
    } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const setStatus = async s => {
    setBusy(true); setError("");
    try { await api(`/api/admin/surnames/${id}`, { method: "PUT", body: body() }); await api(`/api/admin/surnames/${id}/status`, { method: "POST", body: { status: s } }); await onSaved(id); setOk(t("Enregistré.")); }
    catch (e) { setError(e.message); }
    setBusy(false);
  };
  const remove = async () => {
    if (!window.confirm(t("Supprimer cette fiche ?"))) return;
    try { await api(`/api/admin/surnames/${id}`, { method: "DELETE" }); await onGone(); } catch (e) { setError(e.message); }
  };
  const row = (key, i, o) => setData({ [key]: data[key].map((x, j) => (j === i ? { ...x, ...o } : x)) });
  const drop = (key, i) => setData({ [key]: data[key].filter((_, j) => j !== i) });
  const cur = id === "new" ? null : list.find(x => x.id === id);
  return (
    <section className="sn-editor" aria-label={t("Fiche")}>
      <h3>{id === "new" ? t("Nouvelle fiche") : <>{t("Fiche")} : <span dir="rtl">{info?.nameAr}</span>{cur && <span className={`sn-status sn-${cur.status}`}>{t(STATUS[cur.status])}</span>}</>}</h3>
      <div className="sn-grid">
        <label>{t("Nom en arabe")} *<input className="sn-name-ar" dir="rtl" value={v.nameAr} onChange={e => setV({ ...v, nameAr: e.target.value })} /></label>
        <label>{t("Nom en lettres latines")}<input className="sn-name-lat" value={v.nameLat} onChange={e => setV({ ...v, nameLat: e.target.value })} /></label>
        <label>{t("Adresse de la fiche")}<input className="sn-slug" dir="ltr" value={v.slug} disabled={!!info?.publishedAt} placeholder={t("automatique")} onChange={e => setV({ ...v, slug: e.target.value })} /></label>
        <label>{t("Qsar")}<select className="sn-qsar" value={v.qsarId || ""} onChange={e => setV({ ...v, qsarId: e.target.value ? Number(e.target.value) : null })}>
          <option value="">{t("— aucun —")}</option>{qsars.map(q => <option key={q.id} value={q.id}>{q.nameAr}{q.nameLat ? ` · ${q.nameLat}` : ""}</option>)}</select></label>
      </div>
      <div className="sn-grid">
        <label>{t("Écritures en arabe (une par ligne)")}<textarea className="sn-w-ar" dir="rtl" rows={3} value={ar} onChange={e => setAr(e.target.value)} /></label>
        <label>{t("Écritures en lettres latines (une par ligne)")}<textarea className="sn-w-lat" rows={3} value={lat} onChange={e => setLat(e.target.value)} /></label>
      </div>
      {info?.keys?.length > 0 && <p className="small muted sn-keys">{t("Dans la liste de population")} : {info.keys.map(k => <span key={k.key} className="chip"><span dir="rtl">{k.key}</span> <b>{num(k.city)}</b> / {num(k.all)}</span>)}
        {" "}· {t("nombre publié")} {estText(info.estimate, t)}{info.estimate?.freq != null && <> · {info.estimate.freq.toLocaleString(locale())} ‰</>}
        {info.clans?.length > 0 && <> · {t("grande famille dans la liste")} : {info.clans.map(c => <span key={c.clan} dir="auto"> {c.clan} ({num(c.n)})</span>)}</>}</p>}

      <h4>{t("Noms associés")}</h4>
      {data.related.length > 0 && <ul className="sn-rel">{data.related.map((r, i) => (
        <li key={r.id}><span dir="auto">{nameOf(r.id)}</span>
          <select value={r.kind} onChange={e => row("related", i, { kind: e.target.value })} aria-label={t("Lien")}>{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => drop("related", i)} aria-label={t("Retirer")}>✕</button></li>))}</ul>}
      <div className="sn-row">
        <select className="sn-rel-pick" value={relPick} onChange={e => setRelPick(e.target.value)} aria-label={t("Ajouter un nom associé")}>
          <option value="">{t("Ajouter un nom associé…")}</option>{others.map(x => <option key={x.id} value={x.id}>{x.nameAr}{x.nameLat ? ` · ${x.nameLat}` : ""}</option>)}</select>
        <button type="button" className="btn btn-ghost btn-sm sn-rel-add" disabled={!relPick} onClick={() => { setData({ related: [...data.related, { id: Number(relPick), kind: "clan" }] }); setRelPick(""); }}>+ {t("Ajouter")}</button>
      </div>
      {info?.suggestions?.filter(s => !data.related.some(r => r.id === s.id)).length > 0 && (
        <p className="small sn-sugg">{t("Même grande famille dans la population")} : {info.suggestions.filter(s => !data.related.some(r => r.id === s.id)).map(s => (
          <button key={s.id} type="button" className="chip" onClick={() => setData({ related: [...data.related, { id: s.id, kind: "clan" }] })}>+ <span dir="auto">{s.nameAr}{s.nameLat ? ` · ${s.nameLat}` : ""}</span></button>))}</p>)}

      <h4>{t("Présentation (facultative)")}</h4>
      <div className="sn-grid">{LANGS.map(([l, name]) => (
        <label key={l}>{t(name)}<textarea className={`sn-about-${l}`} dir={l === "ar" ? "rtl" : "ltr"} rows={3} value={data.about[l] || ""} onChange={e => setData({ about: { ...data.about, [l]: e.target.value } })} /></label>))}</div>

      <h4>{t("Personnalités (facultatives)")}</h4>
      <p className="muted small">{t("Personnalités publiques seulement (connues par leur rôle public), avec une source : pas de personne privée.")}</p>
      {data.famous.map((f, i) => (
        <div key={i} className="sn-item">
          <div className="sn-grid">
            <label>{t("Nom en arabe")}<input dir="rtl" value={f.ar} onChange={e => row("famous", i, { ar: e.target.value })} /></label>
            <label>{t("Nom en lettres latines")}<input value={f.lat} onChange={e => row("famous", i, { lat: e.target.value })} /></label>
            <label>{t("Années")}<input value={f.years} placeholder="1920–1995" onChange={e => row("famous", i, { years: e.target.value })} /></label>
            <label>{t("Lien (source)")}<input dir="ltr" value={f.url} placeholder="https://" onChange={e => row("famous", i, { url: e.target.value })} /></label>
            {LANGS.map(([l, name]) => <label key={l}>{t("Note ({{l}})", { l: t(name) })}<input dir={l === "ar" ? "rtl" : "ltr"} value={f.note?.[l] || ""} onChange={e => row("famous", i, { note: { ...f.note, [l]: e.target.value } })} /></label>)}
          </div>
          <button type="button" className="btn btn-ghost btn-sm danger" onClick={() => drop("famous", i)}>{t("Retirer")}</button>
        </div>))}
      <button type="button" className="btn btn-ghost btn-sm sn-famous-add" onClick={() => setData({ famous: [...data.famous, { ar: "", lat: "", years: "", note: {}, url: "" }] })}>+ {t("Ajouter une personnalité")}</button>

      <h4>{t("Liens (facultatifs)")}</h4>
      {data.links.map((l, i) => (
        <div key={i} className="sn-row sn-link">
          <select value={l.kind} onChange={e => row("links", i, { kind: e.target.value })} aria-label={t("Type")}>{Object.entries(LINKS).map(([k, x]) => <option key={k} value={k}>{t(x)}</option>)}</select>
          <input value={l.label} placeholder={t("Titre du lien")} onChange={e => row("links", i, { label: e.target.value })} dir="auto" />
          <input className="sn-link-url" dir="ltr" value={l.url} placeholder="https://" onChange={e => row("links", i, { url: e.target.value })} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => drop("links", i)} aria-label={t("Retirer")}>✕</button>
        </div>))}
      <button type="button" className="btn btn-ghost btn-sm sn-link-add" onClick={() => setData({ links: [...data.links, { kind: "wikipedia", label: "", url: "" }] })}>+ {t("Ajouter un lien")}</button>

      <h4>{t("Nombres publiés")}</h4>
      <div className="sn-row">
        <label>{t("Nombre estimé saisi à la main")}<input type="number" min="0" className="sn-manual" value={data.count.manual ?? ""} placeholder={t("calculé")} onChange={e => setData({ count: { ...data.count, manual: e.target.value } })} /></label>
        <label>{t("Fréquence saisie à la main (‰)")}<input type="number" min="0" step="0.01" value={data.count.freqManual ?? ""} placeholder={t("calculée")} onChange={e => setData({ count: { ...data.count, freqManual: e.target.value } })} /></label>
      </div>
      <Genetics g={info?.genetics} value={data.genetics || EMPTY.data.genetics} onChange={genetics => setData({ genetics })} />
      <label className="sn-block">{t("Note interne (non publiée)")}<textarea rows={2} value={data.note || ""} onChange={e => setData({ note: e.target.value })} dir="auto" /></label>

      {error && <p className="error" role="alert">{error}</p>}
      {ok && <p className="success small" role="status">{ok}</p>}
      <div className="actions">
        <button className="btn btn-primary btn-sm sn-save" onClick={save} disabled={busy}>{busy ? "…" : t("Enregistrer")}</button>
        {cur && cur.status !== "validated" && <button className="btn btn-gold btn-sm sn-validate" onClick={() => setStatus("validated")} disabled={busy}>{t("Valider (publiée à la prochaine publication)")}</button>}
        {cur && cur.status !== "draft" && <button className="btn btn-ghost btn-sm sn-draft" onClick={() => setStatus("draft")} disabled={busy}>{t("Repasser en brouillon")}</button>}
        {cur && cur.status !== "hidden" && <button className="btn btn-ghost btn-sm sn-hide" onClick={() => setStatus("hidden")} disabled={busy}>{t("Masquer")}</button>}
        {cur && !cur.publishedAt && <button className="btn btn-ghost btn-sm danger sn-delete" onClick={remove} disabled={busy}>{t("Supprimer")}</button>}
        <button className="btn btn-ghost btn-sm" onClick={onClose}>{t("Fermer")}</button>
      </div>
    </section>
  );
}
