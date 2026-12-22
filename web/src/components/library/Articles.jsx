import { useEffect, useRef, useState, Fragment } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { Chip, LinkSearch } from "./Stories.jsx";

// V0.8.5 — scientific articles of the Library (tab « Articles »). Every member reads them; the admin adds them (the DOI
// fills the form from Crossref), links them to branches, tribes, places and stories, and may put them on the page
// « Scientific articles » of the public site. ArticlesOf: the articles linked to an entry, on its card.
const ALANGS = [["en", "English"], ["fr", "Français"], ["ar", "العربية"], ["de", "Deutsch"], ["es", "Español"], ["it", "Italiano"], ["zh", "中文"], ["tr", "Türkçe"], ["other", "…"]];
const [PATCH, POST] = ["PATCH", "POST"];
const dirOf = lang => (lang === "ar" ? "rtl" : "ltr");
const dots = list => list.filter(Boolean).map((x, i) => <Fragment key={i}>{i > 0 && " · "}<bdi>{x}</bdi></Fragment>);
const EMPTY = { doi: "", title: "", authors: "", journal: "", year: "", url: "", summary: "", lang: "en", visibility: "members", siteSection: "", links: [] };

export function ArticleList({ onChange }) {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [vis, setVis] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState(null);              // null | EMPTY | an article
  const [msg, setMsg] = useState("");
  const seq = useRef(0);
  const load = (offset = 0) => {
    const n = ++seq.current;
    const p = new URLSearchParams({ q, limit: "30", offset: String(offset) });
    if (vis) p.set("visibility", vis);
    api(`/api/library/articles?${p}`).then(d => { if (n === seq.current) { setError(""); setData(prev => (offset && prev ? { ...d, items: [...prev.items, ...d.items] } : d)); } })
      .catch(e => n === seq.current && setError(e.message));
  };
  useEffect(() => { const h = setTimeout(() => load(0), q ? 250 : 0); return () => clearTimeout(h); }, [q, vis]);   // eslint-disable-line react-hooks/exhaustive-deps
  const admin = data?.admin;
  const saved = text => { setForm(null); setMsg(text); load(0); onChange?.(); };
  return (
    <div className="lib-body">
      <div className="lib-bar">
        <input className="search" type="search" value={q} onChange={e => setQ(e.target.value)} dir="auto" placeholder={t("Chercher un article (titre, auteur, revue, DOI…)")} aria-label={t("Chercher un article")} />
        {admin && (
          <select className="search st-small" value={vis} onChange={e => setVis(e.target.value)} aria-label={t("Visibilité")}>
            <option value="">{t("Tous les articles")}</option>
            <option value="public">{t("Sur le site public")}</option>
            <option value="members">{t("Membres seulement")}</option>
          </select>
        )}
        {admin && !form && <button type="button" className="btn btn-primary btn-sm" onClick={() => { setMsg(""); setForm(EMPTY); }}>＋ {t("Ajouter un article")}</button>}
      </div>
      {form && <ArticleForm a={form} onSaved={saved} onCancel={() => setForm(null)} />}
      {msg && <p className="success small" role="status">{msg}</p>}
      {error && <p className="error small">{error}</p>}
      {!data ? <p className="muted small">{t("Chargement…")}</p> : !data.items.length ? <p className="muted small">{q || vis ? t("Aucun résultat.") : t("Aucun article pour l’instant.")}</p> : (
        <>
          <p className="muted small">{t("{{n}} résultat(s)", { n: data.total })}</p>
          <ul className="st-list ar-list">
            {data.items.map(a => <ArticleCard key={a.id} a={a} admin={admin} onEdit={() => { setMsg(""); setForm(a); window.scrollTo(0, 0); }} />)}
          </ul>
          {data.items.length < data.total && <button type="button" className="btn btn-ghost btn-sm" onClick={() => load(data.items.length)}>{t("Afficher plus")}</button>}
        </>
      )}
    </div>
  );
}

function ArticleCard({ a, admin, onEdit }) {
  const { t } = useTranslation();
  return (
    <li className="card st-card ar-card" id={`article-${a.id}`}>
      {a.url ? <a className="st-title" href={a.url} target="_blank" rel="noopener noreferrer" lang={a.lang === "other" ? undefined : a.lang} dir={dirOf(a.lang)}>{a.title} <span aria-hidden="true">↗</span></a>
        : <strong className="st-title" dir={dirOf(a.lang)}>{a.title}</strong>}
      {a.visibility === "public" && <span className="st-status s-public" title={t("Publié aussi sur la page « Articles scientifiques » du site public")}>🌐 {t("Site public")}</span>}
      <p className="muted small" dir="auto">{dots([a.authors, a.journal, a.year])}</p>
      {a.doi && <p className="small ar-doi" dir="ltr">DOI <a href={`https://doi.org/${a.doi}`} target="_blank" rel="noopener noreferrer">{a.doi}</a></p>}
      {a.str?.lots > 0 && <p className="small muted">🧬 {t("{{n}} haplotype(s) STR importé(s) de cet article ({{l}} lot(s))", { n: a.str.haplotypes, l: a.str.lots })}</p>}
      {a.summary && <details className="ar-sum"><summary className="small">{t("Résumé")}</summary><p className="small" dir="auto">{a.summary}</p></details>}
      {a.links.length > 0 && <p className="st-chips">{a.links.map(l => <Chip key={`${l.kind}:${l.ref}`} l={l} />)}</p>}
      {admin && <p className="lib-actions"><button type="button" className="btn btn-ghost btn-sm" onClick={onEdit}>{t("Modifier")}</button></p>}
    </li>
  );
}

function ArticleForm({ a, onSaved, onCancel }) {
  const { t } = useTranslation();
  const [v, setV] = useState(() => ({ ...EMPTY, ...a, year: a.year ?? "", journal: a.journal || "", url: a.url || "", summary: a.summary || "", doi: a.doi || "", siteSection: a.siteSection || "", links: a.links || [] }));
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [found, setFound] = useState("");
  const [sections, setSections] = useState([]);
  useEffect(() => { api("/api/admin/library/sections").then(d => setSections(d.items)).catch(() => {}); }, []);
  const set = (k, x) => setV(o => ({ ...o, [k]: x }));
  const addLink = l => setV(o => (o.links.some(x => x.kind === l.kind && x.ref === l.ref) ? o : { ...o, links: [...o.links, l] }));
  const lookup = async () => {
    setBusy("doi"); setError(""); setFound("");
    try {
      const r = await api(`/api/admin/library/doi?doi=${encodeURIComponent(v.doi)}`);
      setV(o => ({ ...o, doi: r.doi, title: r.title || o.title, authors: r.authors || o.authors, journal: r.journal || o.journal, year: r.year ?? o.year, url: r.url || o.url, summary: o.summary || r.summary || "", lang: r.lang || o.lang }));
      setFound(r.existing && r.existing !== a.id ? t("Attention : cet article est déjà dans la Bibliothèque.") : t("Formulaire rempli depuis Crossref : vérifiez-le."));
    } catch (e) { setError(e.message); }
    setBusy("");
  };
  const save = async e => {
    e.preventDefault(); setBusy("save"); setError("");
    const body = { doi: v.doi || null, title: v.title, authors: v.authors, journal: v.journal, year: v.year === "" ? null : Number(v.year), url: v.url, summary: v.summary, lang: v.lang,
      visibility: v.visibility, siteSection: v.siteSection || null, links: v.links.map(({ kind, ref }) => ({ kind, ref })) };
    try {
      await api(a.id ? `/api/admin/library/articles/${a.id}` : "/api/admin/library/articles", { method: a.id ? PATCH : POST, body });
      onSaved(a.id ? t("Article enregistré.") : t("Article ajouté."));
    } catch (x) { setError(x.message); setBusy(""); }
  };
  const remove = async () => {
    if (!confirm(t("Supprimer l’article « {{name}} » de la Bibliothèque ?", { name: a.title }))) return;
    try { await api(`/api/admin/library/articles/${a.id}`, { method: "DELETE" }); onSaved(t("Article supprimé.")); } catch (x) { setError(x.message); }
  };
  const secTitle = s => (typeof s.title === "object" && s.title ? s.title.fr || s.title.en || s.key : s.title || s.key);
  return (
    <form className="card lib-form ar-form" onSubmit={save}>
      <h2 className="small">{a.id ? t("Modifier l’article") : t("Ajouter un article")}</h2>
      <div className="ar-doi-row">
        <label><span className="small muted">DOI</span><input className="search" value={v.doi} onChange={e => set("doi", e.target.value)} placeholder="10.1234/…" dir="ltr" autoFocus={!a.id} /></label>
        <button type="button" className="btn btn-ghost btn-sm" onClick={lookup} disabled={!v.doi.trim() || !!busy}>{busy === "doi" ? "…" : `🔎 ${t("Remplir depuis le DOI")}`}</button>
      </div>
      <p className="muted small">{t("Seul le DOI est envoyé à Crossref (base publique des publications) ; sans DOI, remplissez le formulaire à la main.")}</p>
      {found && <p className="small success" role="status">{found}</p>}
      <div className="lib-grid">
        <label className="wide"><span className="small muted">{t("Titre")}</span><input className="search" value={v.title} maxLength={500} onChange={e => set("title", e.target.value)} dir="auto" required /></label>
        <label className="wide"><span className="small muted">{t("Auteurs")}</span><input className="search" value={v.authors} maxLength={1000} onChange={e => set("authors", e.target.value)} dir="auto" /></label>
        <label><span className="small muted">{t("Revue")}</span><input className="search" value={v.journal} maxLength={300} onChange={e => set("journal", e.target.value)} dir="auto" /></label>
        <label><span className="small muted">{t("Année")}</span><input className="search" value={v.year} onChange={e => set("year", e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" dir="ltr" /></label>
        <label className="wide"><span className="small muted">{t("Adresse de l’article")}</span><input className="search" value={v.url} onChange={e => set("url", e.target.value)} placeholder="https://…" dir="ltr" /></label>
        <label><span className="small muted">{t("Langue de l’article")}</span>
          <select className="search" value={v.lang} onChange={e => set("lang", e.target.value)}>{ALANGS.map(([id, name]) => <option key={id} value={id}>{id === "other" ? t("Autre") : name}</option>)}</select></label>
        <label className="wide"><span className="small muted">{t("Résumé (pour les membres)")}</span><textarea className="search" rows={4} maxLength={3000} value={v.summary} onChange={e => set("summary", e.target.value)} dir="auto" /></label>
      </div>
      <div className="st-links">
        <h3 className="small">{t("L’article parle de")}</h3>
        <p className="st-chips">{v.links.length ? v.links.map(l => <Chip key={`${l.kind}:${l.ref}`} l={l} onRemove={() => set("links", v.links.filter(x => x !== l))} />) : <span className="muted small">{t("Aucun lien pour l’instant.")}</span>}</p>
        <div className="st-add">
          <LinkSearch kind="branch" url={q => `/api/library/branches?q=${encodeURIComponent(q)}`} map={x => ({ ref: x.ref, label: x.label, sub: x.tree })} onPick={addLink} placeholder={t("Ajouter une branche (SNP)")} />
          <LinkSearch kind="tribe" url={q => `/api/library/tribes?q=${encodeURIComponent(q)}&limit=6`} map={x => ({ ref: String(x.id), label: x.nameLat || x.nameAr })} onPick={addLink} placeholder={t("Ajouter une tribu")} />
          <LinkSearch kind="place" url={q => `/api/library/places?q=${encodeURIComponent(q)}&limit=6`} map={x => ({ ref: String(x.id), label: x.nameLat || x.nameAr, sub: x.region })} onPick={addLink} placeholder={t("Ajouter un lieu")} />
          <LinkSearch kind="story" url={q => `/api/stories?q=${encodeURIComponent(q)}&limit=6`} map={x => ({ ref: String(x.id), label: x.title })} onPick={addLink} placeholder={t("Ajouter un récit")} />
        </div>
      </div>
      <fieldset className="ar-public">
        <label className="check"><input type="checkbox" checked={v.visibility === "public"} onChange={e => set("visibility", e.target.checked ? "public" : "members")} /> {t("Publier aussi sur le site public (page « Articles scientifiques »)")}</label>
        {v.visibility === "public" && (
          <label><span className="small muted">{t("Rubrique de la page")}</span>
            <select className="search" value={v.siteSection} onChange={e => set("siteSection", e.target.value)}>
              <option value="">{t("Autres études")}</option>
              {sections.map(s => <option key={s.key} value={s.key}>{secTitle(s)}</option>)}
            </select></label>
        )}
        {v.visibility === "public" && <p className="muted small">{t("L’article apparaîtra à la prochaine publication du site (Administration → Site public → Publier).")}</p>}
      </fieldset>
      {error && <p className="error small">{error}</p>}
      <div className="lib-actions">
        <button type="submit" className="btn btn-primary btn-sm" disabled={!!busy}>{busy === "save" ? "…" : t("Enregistrer")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Annuler")}</button>
        {a.id && <button type="button" className="btn btn-ghost btn-sm danger" onClick={remove}>{t("Supprimer")}</button>}
      </div>
    </form>
  );
}

/** Articles linked to an entry (card of a tribe, a place, a branch, a story) */
export function ArticlesOf({ kind, refId }) {
  const { t } = useTranslation();
  const [items, setItems] = useState(null);
  useEffect(() => {
    let live = true;
    api(`/api/library/articles?${kind}=${encodeURIComponent(refId)}&limit=20`).then(d => live && setItems(d.items)).catch(() => live && setItems([]));
    return () => { live = false; };
  }, [kind, refId]);
  if (!items?.length) return null;
  return (
    <div className="st-of">
      <h3 className="small">🔬 {t("Articles scientifiques")} ({items.length})</h3>
      <ul>{items.map(a => <li key={a.id}>{a.url ? <a href={a.url} target="_blank" rel="noopener noreferrer" dir={dirOf(a.lang)}>{a.title}</a> : <bdi>{a.title}</bdi>} <span className="muted small">{dots([a.authors.split(",")[0], a.year])}</span></li>)}</ul>
    </div>
  );
}
