import { useEffect, useMemo, useRef, useState, Fragment } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { renderMarkdown, markdownify } from "../../lib/markdown.js";
import { HelpLink } from "../help/Help.jsx";
import ImportDoc, { size } from "./ImportDoc.jsx";
import { ArticlesOf } from "./Articles.jsx";
import { authClient } from "../../lib/auth-client.js";
import EntryForm, { nameFields, nameOf, HOME } from "./EntryForm.jsx";
import { countryList, countryName } from "../../lib/countries.js";
import { flagUrl } from "../ysnp/Flags.jsx";

// V0.8.3 — stories of the Library: list (tab « Récits »), reading page, editor. Written by the admin or a contributor
// of a Y-SNP tree; a contributor's story waits for the admin (« à valider »). Links to branches, tribes, places,
// families and deceased persons; the stories linked to an entry are listed on its card (StoriesOf).
const LANGS = [{ id: "fr", name: "Français" }, { id: "en", name: "English" }, { id: "ar", name: "العربية" }];   // names in their own language
const [PATCH, POST] = ["PATCH", "POST"];
/** « a · b · c », each part isolated (Arabic page, Latin name, date) */
const dots = list => list.filter(Boolean).map((x, i) => <Fragment key={i}>{i > 0 && " · "}<bdi>{x}</bdi></Fragment>);
const STATUS = { draft: "Brouillon", review: "À valider", published: "Publié" };
const MESSAGES = { branch: "Branche", tribe: "Tribu", place: "Lieu", family: "Famille", person: "Personne", story: "Récit", country: "Pays", branches: "Branches", tribes: "Tribus", places: "Lieux", families: "Familles" };
export const KIND_ICON = { branch: "🧬", tribe: "🏕", place: "📍", family: "🌳", person: "👤", story: "📖", country: "🌍" };
const dirOf = lang => (lang === "ar" ? "rtl" : "ltr");

/** Where a link of a story leads */
export function linkHref(l) {
  if (l.kind === "tribe") return `/library?id=${l.ref}#tribes`;
  if (l.kind === "place") return `/library?id=${l.ref}#places`;
  if (l.kind === "family") return `/tree?f=${encodeURIComponent(l.ref)}`;
  if (l.kind === "story") return `/library/stories/${l.ref}`;            // V0.8.5 links of an article
  if (l.kind === "country") return `/library?country=${l.ref}#stories`;   // V0.8.39 the stories of that country
  if (l.kind === "person") return null;                   // shown as a name (the tree opens with its own search)
  return null;
}
export function Chip({ l, onRemove }) {
  const { t } = useTranslation();
  const href = linkHref(l);
  const label = l.kind === "country" ? countryName(l.ref, locale()) : l.label;     // V0.8.39 in the reader's language
  const body = l.kind === "country"
    ? <><img className="lib-flag" src={flagUrl(l.ref)} alt="" width="14" height="14" /> <bdi>{label}</bdi></>
    : <><span aria-hidden="true">{KIND_ICON[l.kind]} </span><bdi>{label}</bdi></>;
  return (
    <span className={`st-chip k-${l.kind}`} title={t(MESSAGES[l.kind])}>
      {href ? <Link to={href}>{body}</Link> : body}
      {onRemove && <button type="button" className="st-chip-x" onClick={onRemove} aria-label={t("Retirer « {{name}} »", { name: label })}>✕</button>}
    </span>
  );
}
const period = (s, t) => (s.periodFrom == null && s.periodTo == null ? "" : s.periodFrom === s.periodTo || s.periodTo == null ? `${s.periodFrom}` : s.periodFrom == null ? `→ ${s.periodTo}` : `${s.periodFrom} – ${s.periodTo}`);

// ---------------------------------------------------------------------------------------------------------------
/** Tab « Récits » of the Library */
export function StoryList() {
  const { t } = useTranslation();
  const loc = locale();
  const location = useLocation();
  const [q, setQ] = useState("");
  const [country, setCountry] = useState(() => new URLSearchParams(location.search).get("country") || "");   // V0.8.39
  const [countries, setCountries] = useState([]);
  useEffect(() => { const c = new URLSearchParams(location.search).get("country"); if (c) setCountry(c); }, [location.search]);
  useEffect(() => { api("/api/stories/countries").then(d => setCountries(d.items)).catch(() => {}); }, []);
  const [lang, setLang] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const seq = useRef(0);
  const load = (offset = 0) => {
    const n = ++seq.current;
    const p = new URLSearchParams({ q, limit: "30", offset: String(offset) });
    if (lang) p.set("lang", lang);
    if (country) p.set("country", country);
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    if (status === "mine") p.set("mine", "1"); else if (status) p.set("status", status);
    api(`/api/stories?${p}`).then(d => { if (n === seq.current) { setError(""); setData(prev => (offset && prev ? { ...d, items: [...prev.items, ...d.items] } : d)); } })
      .catch(e => n === seq.current && setError(e.message));
  };
  useEffect(() => { const h = setTimeout(() => load(0), q ? 250 : 0); return () => clearTimeout(h); }, [q, lang, country, from, to, status]);   // eslint-disable-line react-hooks/exhaustive-deps
  const writer = data?.write;
  return (
    <div className="lib-body">
      <div className="lib-bar">
        <input className="search" type="search" value={q} onChange={e => setQ(e.target.value)} dir="auto" placeholder={t("Chercher dans les récits (mots, noms, SNP…)")} aria-label={t("Chercher dans les récits")} />
        <select className="search st-small" value={lang} onChange={e => setLang(e.target.value)} aria-label={t("Langue")}>
          <option value="">{t("Toutes les langues")}</option>
          {LANGS.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        {(countries.length > 0 || country) && (
          <select className="search st-small" value={country} onChange={e => setCountry(e.target.value)} aria-label={t("Pays")}>
            <option value="">{t("Tous les pays")}</option>
            {[...countries.map(c => c.code), ...(country && !countries.some(c => c.code === country) ? [country] : [])]
              .map(code => ({ code, name: countryName(code, loc), n: countries.find(c => c.code === code)?.n }))
              .sort((a, b) => a.name.localeCompare(b.name, loc))
              .map(c => <option key={c.code} value={c.code}>{c.name}{c.n ? ` (${c.n})` : ""}</option>)}
          </select>
        )}
        <label className="small st-period">{t("Période")} <input className="search" value={from} onChange={e => setFrom(e.target.value.replace(/[^\d-]/g, ""))} placeholder={t("de")} inputMode="numeric" dir="ltr" aria-label={t("Période : de l’année")} />
          <input className="search" value={to} onChange={e => setTo(e.target.value.replace(/[^\d-]/g, ""))} placeholder={t("à")} inputMode="numeric" dir="ltr" aria-label={t("Période : à l’année")} /></label>
        {writer && (
          <select className="search st-small" value={status} onChange={e => setStatus(e.target.value)} aria-label={t("Statut")}>
            <option value="">{t("Tous les récits")}</option>
            <option value="mine">{t("Mes récits")}</option>
            {writer === "admin" && <option value="review">{t("À valider")}{data?.review ? ` (${data.review})` : ""}</option>}
            {writer === "admin" && <option value="draft">{t("Brouillons")}</option>}
            <option value="published">{t("Publiés")}</option>
          </select>
        )}
        {writer && <Link className="btn btn-primary btn-sm" to="/library/stories/new">＋ {t("Écrire un récit")}</Link>}
      </div>
      {writer === "admin" && data?.review > 0 && status !== "review" && (
        <p className="small st-review-note"><button type="button" className="link-btn" onClick={() => setStatus("review")}>{t("{{n}} récit(s) à valider", { n: data.review })}</button></p>
      )}
      {error && <p className="error small">{error}</p>}
      {data?.storage && <p className="muted small st-storage">💾 {t("Fichiers joints aux récits : {{n}} ({{size}}) · base de données : {{db}}", { n: data.storage.count, size: size(data.storage.files), db: size(data.storage.db) })}</p>}
      {!data ? <p className="muted small">{t("Chargement…")}</p> : !data.items.length ? <p className="muted small">{q || lang || country || from || to || status ? t("Aucun résultat.") : t("Aucun récit pour l’instant.")}</p> : (
        <>
          <p className="muted small">{t("{{n}} résultat(s)", { n: data.total })}</p>
          <ul className="st-list">
            {data.items.map(s => (
              <li key={s.id} className="card st-card" lang={s.lang} dir={dirOf(s.lang)}>
                <Link to={`/library/stories/${s.id}`} className="st-title">{s.title}</Link>
                {s.status !== "published" && <span className={`st-status s-${s.status}`}>{t(STATUS[s.status])}</span>}
                {s.summary && <p className="st-sum">{s.summary}</p>}
                <p className="muted small" dir="auto">{dots([LANGS.find(l => l.id === s.lang)?.name, period(s, t), s.author, new Date(s.publishedAt || s.updatedAt).toLocaleDateString(loc)])}</p>
                {s.links.length > 0 && <p className="st-chips">{s.links.slice(0, 8).map(l => <Chip key={`${l.kind}:${l.ref}`} l={l} />)}{s.links.length > 8 && <span className="muted small"> +{s.links.length - 8}</span>}</p>}
              </li>
            ))}
          </ul>
          {data.items.length < data.total && <button type="button" className="btn btn-ghost btn-sm" onClick={() => load(data.items.length)}>{t("Afficher plus")}</button>}
        </>
      )}
    </div>
  );
}

/** Published stories linked to an entry (card of a tribe, a place, a branch, a person) */
export function StoriesOf({ kind, refId }) {
  const { t } = useTranslation();
  const [items, setItems] = useState(null);
  useEffect(() => {
    let live = true;
    api(`/api/stories?${kind}=${encodeURIComponent(refId)}&status=published&limit=20`).then(d => live && setItems(d.items)).catch(() => live && setItems([]));
    return () => { live = false; };
  }, [kind, refId]);
  if (!items?.length) return null;
  return (
    <div className="st-of">
      <h3 className="small">📖 {t("Récits")} ({items.length})</h3>
      <ul>{items.map(s => <li key={s.id} lang={s.lang} dir={dirOf(s.lang)}><Link to={`/library/stories/${s.id}`}>{s.title}</Link></li>)}</ul>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
/** /library/stories/:id (reading), /library/stories/:id/edit and /library/stories/new (editor) */
export default function StoryPage({ edit }) {
  const { id } = useParams();
  return edit || !id ? <StoryEditor id={id ? Number(id) : null} /> : <StoryReader id={Number(id)} />;
}

function StoryReader({ id }) {
  const { t } = useTranslation();
  const loc = locale();
  const navigate = useNavigate();
  const [s, setS] = useState(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [me, setMe] = useState(null);           // writer role
  const [version, setVersion] = useState(null); // an old version shown
  const load = () => api(`/api/stories/${id}`).then(setS).catch(e => setError(e.message));
  useEffect(() => { load(); api("/api/stories?limit=1").then(d => setMe(d.write)).catch(() => {}); }, [id]);   // eslint-disable-line react-hooks/exhaustive-deps
  const html = useMemo(() => renderMarkdown(version ? version.body : s?.body), [s, version]);
  if (error) return <section className="container page"><p className="error">{error}</p><Link to="/library#stories">← {t("Récits")}</Link></section>;
  if (!s) return <section className="container page"><p className="muted">{t("Chargement…")}</p></section>;
  const admin = me === "admin";
  const act = async (path, body, ok) => {
    setError(""); setMsg("");
    try { await api(`/api/stories/${id}/${path}`, { method: "POST", body }); setMsg(ok); setVersion(null); load(); } catch (e) { setError(e.message); }
  };
  const ret = () => { const note = prompt(t("Commentaire pour l’auteur (ce qu’il faut revoir) :")); if (note?.trim()) act("return", { note }, t("Récit renvoyé à son auteur.")); };
  const remove = async () => {
    if (!confirm(t("Supprimer le récit « {{name}} » et toutes ses versions ?", { name: s.title }))) return;
    try { await api(`/api/stories/${id}`, { method: "DELETE" }); navigate("/library#stories"); } catch (e) { setError(e.message); }
  };
  const setPublic = async on => {
    if (on && !confirm(t("Ce récit sera lisible par tout le monde sur le site public, sans compte. Il ne doit nommer ni rendre reconnaissable aucune personne vivante. Continuer ?"))) return;
    setError(""); setMsg("");
    try { await api(`/api/admin/library/stories/${id}/public`, { method: "POST", body: { public: on } }); setMsg(on ? t("Récit marqué pour le site public.") : t("Récit retiré du site public (à la prochaine publication).")); load(); } catch (e) { setError(e.message); }
  };
  const showVersion = async v => { try { setVersion(await api(`/api/stories/${id}/versions/${v}`)); window.scrollTo(0, 0); } catch (e) { setError(e.message); } };
  const shown = version || s;
  return (
    <section className="container page story">
      <p className="small"><Link to="/library#stories">← {t("Récits")}</Link></p>
      <article lang={s.lang} dir={dirOf(s.lang)}>
        <h1>{shown.title}</h1>
        <p className="muted small" dir="auto">
          {s.status !== "published" && <span className={`st-status s-${s.status}`}>{t(STATUS[s.status])}</span>}{" "}
          {dots([LANGS.find(l => l.id === s.lang)?.name, period(s, t), s.author && t("par {{name}}", { name: s.author }), s.publishedAt && t("publié le {{d}}", { d: new Date(s.publishedAt).toLocaleDateString(loc) }), t("version {{n}}", { n: version ? version.version : s.version })])}
        </p>
        {version && <p className="st-old small" role="status">{t("Vous lisez la version {{n}} (ancienne).", { n: version.version })} <button type="button" className="link-btn" onClick={() => setVersion(null)}>{t("Revenir à la version actuelle")}</button>
          {s.canEdit && <button type="button" className="btn btn-ghost btn-sm" onClick={() => confirm(t("Remplacer le texte actuel par la version {{n}} ? (une nouvelle version est créée)", { n: version.version })) && act("restore", { version: version.version }, t("Version restaurée."))}>{t("Restaurer cette version")}</button>}</p>}
        {s.reviewNote && s.status === "draft" && <p className="st-return small" role="note">💬 {t("Commentaire de l’administrateur :")} <span dir="auto">{s.reviewNote}</span></p>}
        {s.links.length > 0 && <p className="st-chips">{s.links.map(l => <Chip key={`${l.kind}:${l.ref}`} l={l} />)}</p>}
        {shown.summary && <p className="st-lead">{shown.summary}</p>}
        <div className="st-body md" dangerouslySetInnerHTML={{ __html: html }} />
        {(s.files || []).some(f => f.kind === "original") && (
          <p className="st-files small">📎 {t("Document d’origine :")} {s.files.filter(f => f.kind === "original").map((f, i) => <Fragment key={f.id}>{i > 0 && ", "}<a href={`/api/library/files/${f.id}`} download={f.name}><bdi>{f.name}</bdi></a> <span className="muted">({size(f.size)})</span></Fragment>)}</p>
        )}
        {(shown.sources || []).length > 0 && (
          <div className="st-sources"><h2>{t("Sources")}</h2><ol>{shown.sources.map((x, i) => <li key={i} dir="auto">{x.text}{x.url && <> — <a href={x.url} target="_blank" rel="noopener noreferrer" dir="ltr">{x.url.replace(/^https?:\/\//, "").slice(0, 70)}</a></>}</li>)}</ol></div>
        )}
        <ArticlesOf kind="story" refId={id} />
      </article>
      {admin && s.status === "published" && (
        <p className="small st-public"><label className="check"><input type="checkbox" checked={!!s.public} onChange={e => setPublic(e.target.checked)} /> 🌐 {t("Montrer ce récit sur le site public (page « Récits »)")}</label>
          {s.public && <span className="muted"> · {t("il y paraîtra à la prochaine publication du site (Administration → Site public → Publier).")}</span>}</p>
      )}
      {msg && <p className="success small" role="status">{msg}</p>}
      {(s.canEdit || admin || (s.mine && s.status === "draft")) && (
        <div className="lib-actions st-actions">
          {s.canEdit && <Link className="btn btn-primary btn-sm" to={`/library/stories/${id}/edit`}>{t("Modifier")}</Link>}
          {s.mine && !admin && s.status === "draft" && <button type="button" className="btn btn-primary btn-sm" onClick={() => act("submit", {}, t("Récit envoyé à l’administrateur pour validation."))}>{t("Envoyer à l’administrateur")}</button>}
          {admin && s.status !== "published" && <button type="button" className="btn btn-primary btn-sm" onClick={() => act("publish", {}, t("Récit publié : les membres peuvent le lire."))}>{t("Publier")}</button>}
          {admin && s.status === "review" && <button type="button" className="btn btn-ghost btn-sm" onClick={ret}>{t("Renvoyer à l’auteur")}</button>}
          {admin && s.status === "published" && <button type="button" className="btn btn-ghost btn-sm" onClick={() => act("unpublish", {}, t("Récit retiré : il redevient un brouillon."))}>{t("Retirer la publication")}</button>}
          {s.canEdit && <button type="button" className="btn btn-ghost btn-sm danger" onClick={remove}>{t("Supprimer")}</button>}
        </div>
      )}
      {error && <p className="error small">{error}</p>}
      {s.versions?.length > 1 && (
        <details className="lib-log">
          <summary className="small">{t("Versions")} ({s.versions.length})</summary>
          <ul className="small">{s.versions.map(v => <li key={v.version}>
            <button type="button" className="link-btn" onClick={() => showVersion(v.version)}>{t("version {{n}}", { n: v.version })}</button>
            <span className="muted"> · {new Date(v.at).toLocaleString(loc)} · <bdi>{v.by}</bdi></span>{v.note && <span dir="auto"> · {v.note}</span>}</li>)}</ul>
        </details>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------
function StoryEditor({ id }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [v, setV] = useState(null);
  const [role, setRole] = useState(null);
  const [tab, setTab] = useState("write");                 // phone: write | preview
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sugg, setSugg] = useState(null);
  const [importSlot, setImportSlot] = useState(null);     // V0.8.4 the review of an imported file, full width
  const body = useRef(null);
  useEffect(() => {
    api("/api/stories?limit=1").then(d => setRole(d.write || "none")).catch(() => setRole("none"));
    if (id) api(`/api/stories/${id}`).then(s => setV({ ...s, sources: s.sources?.length ? s.sources : [], periodFrom: s.periodFrom ?? "", periodTo: s.periodTo ?? "", summary: s.summary || "", note: "", files: s.files || [] })).catch(e => setError(e.message));
    else setV({ title: "", lang: ["fr", "en", "ar"].includes(i18n.language) ? i18n.language : "fr", summary: "", body: "", sources: [], links: [], periodFrom: "", periodTo: "", note: "", files: [] });
  }, [id]);   // eslint-disable-line react-hooks/exhaustive-deps
  const html = useMemo(() => renderMarkdown(v?.body), [v?.body]);
  if (role === "none") return <section className="container page"><p className="error">{t("Réservé à l’administrateur et aux contributeurs")}</p></section>;
  if (!v || !role) return <section className="container page">{error ? <p className="error">{error}</p> : <p className="muted">{t("Chargement…")}</p>}</section>;
  const set = (k, x) => setV(o => ({ ...o, [k]: x }));
  const addLink = l => setV(o => (o.links.some(x => x.kind === l.kind && x.ref === l.ref) ? o : { ...o, links: [...o.links, l] }));
  const save = async publish => {
    setBusy(true); setError("");
    const payload = { title: v.title, lang: v.lang, summary: v.summary, body: v.body, sources: v.sources.filter(s => s.text || s.url), links: v.links.map(({ kind, ref }) => ({ kind, ref })),
      periodFrom: v.periodFrom === "" ? null : Number(v.periodFrom), periodTo: v.periodTo === "" ? null : Number(v.periodTo), note: v.note, files: v.files.map(f => f.id), ...(id ? { version: v.version } : {}), ...(publish ? { publish: true } : {}) };
    try {
      const r = await api(id ? `/api/stories/${id}` : "/api/stories", { method: id ? PATCH : POST, body: payload });
      const sid = id || r.id;
      if (publish && id) await api(`/api/stories/${sid}/publish`, { method: "POST", body: {} });
      navigate(`/library/stories/${sid}`);
    } catch (e) { setError(e.message); setBusy(false); }
  };
  const format = () => { set("body", markdownify(v.body)); setTab("preview"); };
  // V0.8.4 a file imported: its text replaces or completes the story; its images and the file itself are joined
  const imported = ({ markdown, mode, title, files }) => {
    setV(o => ({ ...o, body: mode === "append" && o.body.trim() ? `${o.body.trim()}\n\n${markdown}` : markdown, title: o.title || title || "", files: [...o.files, ...files] }));
    setTab("preview");
  };
  const removeFile = async f => {
    if (!confirm(t("Supprimer le fichier « {{name}} » ? (il est effacé tout de suite)", { name: f.name }))) return;
    try {
      await api(`/api/library/files/${f.id}`, { method: "DELETE" });
      setV(o => ({ ...o, files: o.files.filter(x => x.id !== f.id), body: o.body.replace(new RegExp(`!\\[[^\\]]*\\]\\(/api/library/files/${f.id}\\)\\n?`, "g"), "") }));
    } catch (e) { setError(e.message); }
  };
  const suggest = async () => {
    setError("");
    try { setSugg(await api("/api/stories/suggest", { method: "POST", body: { text: `${v.title}\n${v.summary}\n${v.body}` } })); } catch (e) { setError(e.message); }
  };
  const insert = (before, after = "") => {
    const el = body.current; if (!el) return;
    const a = el.selectionStart, b = el.selectionEnd, txt = v.body;
    const next = txt.slice(0, a) + before + txt.slice(a, b) + after + txt.slice(b);
    set("body", next);
    setTimeout(() => { el.focus(); el.selectionStart = a + before.length; el.selectionEnd = b + before.length; }, 0);
  };
  const S = sugg;
  const linked = (kind, ref) => v.links.some(x => x.kind === kind && x.ref === ref);
  return (
    <section className="container page story-edit">
      <p className="small"><Link to={id ? `/library/stories/${id}` : "/library#stories"}>← {id ? t("Retour au récit") : t("Récits")}</Link></p>
      <h1>{id ? t("Modifier le récit") : t("Écrire un récit")}<HelpLink topic="recits" section={1} /></h1>
      {role === "contributor" && <p className="muted small">{t("Votre récit restera un brouillon visible de vous seul ; envoyez-le ensuite à l’administrateur, qui le publiera pour les membres.")}</p>}
      <p className="small st-charter" role="note">⚠ {t("Aucune personne vivante ne doit être nommée ou reconnaissable dans un récit ; seules des personnes décédées peuvent y être liées.")}</p>
      <div className="lib-grid">
        <label className="wide"><span className="small muted">{t("Titre")}</span><input className="search" value={v.title} maxLength={200} onChange={e => set("title", e.target.value)} dir="auto" autoFocus={!id} /></label>
        <label><span className="small muted">{t("Langue du récit")}</span>
          <select className="search" value={v.lang} onChange={e => set("lang", e.target.value)}>{LANGS.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
        <label><span className="small muted">{t("Période (années, facultatif)")}</span>
          <span className="st-period"><input className="search" value={v.periodFrom} onChange={e => set("periodFrom", e.target.value.replace(/[^\d-]/g, ""))} placeholder={t("de")} dir="ltr" inputMode="numeric" aria-label={t("Période : de l’année")} />
            <input className="search" value={v.periodTo} onChange={e => set("periodTo", e.target.value.replace(/[^\d-]/g, ""))} placeholder={t("à")} dir="ltr" inputMode="numeric" aria-label={t("Période : à l’année")} /></span></label>
        <label className="wide"><span className="small muted">{t("Résumé (une ou deux phrases)")}</span><textarea className="search" rows={2} maxLength={1000} value={v.summary} onChange={e => set("summary", e.target.value)} dir={dirOf(v.lang)} /></label>
      </div>

      <div ref={setImportSlot} />
      <div className="st-tabs tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "write"} className={tab === "write" ? "tab active" : "tab"} onClick={() => setTab("write")}>{t("Texte")}</button>
        <button type="button" role="tab" aria-selected={tab === "preview"} className={tab === "preview" ? "tab active" : "tab"} onClick={() => setTab("preview")}>{t("Aperçu")}</button>
      </div>
      <div className={`st-split show-${tab}`}>
        <div className="st-write">
          <div className="st-toolbar">
            <button type="button" className="btn btn-primary btn-sm" onClick={format} title={t("Repère les titres, les listes, les citations et les paragraphes d’un texte collé")}>✨ {t("Mettre en forme")}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => insert("\n## ", "\n")} aria-label={t("Titre de partie")}>H2</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => insert("**", "**")} aria-label={t("Gras")}><b>B</b></button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => insert("*", "*")} aria-label={t("Italique")}><i>I</i></button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => insert("\n- ")} aria-label={t("Liste")}>•</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => insert("\n> ")} aria-label={t("Citation")}>❝</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={suggest}>🏷 {t("Proposer des mots-clés")}</button>
            <ImportDoc storyId={id} hasText={!!v.body.trim()} onUse={imported} slot={importSlot} />
          </div>
          <textarea ref={body} className="search st-text" value={v.body} onChange={e => set("body", e.target.value)} dir={dirOf(v.lang)} lang={v.lang}
                    placeholder={t("Collez ou tapez le récit ici, puis « Mettre en forme ».")} aria-label={t("Texte du récit")} />
          <p className="muted small">{t("{{n}} caractères", { n: v.body.length.toLocaleString(locale()) })} · {t("Markdown : ## titre, **gras**, *italique*, - liste, > citation, [texte](https://…)")}</p>
        </div>
        <div className="st-preview card" lang={v.lang} dir={dirOf(v.lang)}>
          <h2 className="st-preview-title">{v.title || <span className="muted">{t("Titre")}</span>}</h2>
          {v.summary && <p className="st-lead">{v.summary}</p>}
          <div className="st-body md" dangerouslySetInnerHTML={{ __html: html }} />
        </div>
      </div>

      {S && (
        <div className="card st-suggest" role="region" aria-label={t("Mots-clés proposés")}>
          <h3 className="small">🏷 {t("Mots-clés proposés")} <span className="muted">· {t("un clic les lie au récit")}</span></h3>
          {["branches", "tribes", "places", "families"].map(k => S[k]?.length > 0 && (
            <p key={k} className="st-chips"><span className="muted small">{t(MESSAGES[k])} :</span>{" "}
              {S[k].map(x => { const kind = { branches: "branch", tribes: "tribe", places: "place", families: "family" }[k]; const on = linked(kind, x.ref);
                return <button key={x.ref} type="button" className={on ? "st-chip on" : "st-chip"} disabled={on} onClick={() => addLink({ kind, ref: x.ref, label: x.label })} title={x.by && x.by !== x.label ? t("trouvé : {{w}}", { w: x.by }) : undefined}>{on ? "✓ " : "＋ "}<bdi>{x.label}</bdi></button>; })}</p>
          ))}
          {S.periods?.found.length > 0 && (
            <p className="small"><span className="muted">{t("Périodes :")}</span> {S.periods.found.map(f => f.text).join(", ")}{" "}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setV(o => ({ ...o, periodFrom: String(S.periods.from), periodTo: String(S.periods.to) }))}>{t("Période {{a}} – {{b}}", { a: S.periods.from, b: S.periods.to })}</button></p>
          )}
          {!["branches", "tribes", "places", "families"].some(k => S[k]?.length) && !S.periods?.found.length && <p className="muted small">{t("Aucun nom connu trouvé dans le texte.")}</p>}
        </div>
      )}

      <div className="card st-links">
        <h3 className="small">{t("Le récit parle de")}</h3>
        <p className="st-chips">{v.links.length ? v.links.map(l => <Chip key={`${l.kind}:${l.ref}`} l={l} onRemove={() => set("links", v.links.filter(x => x !== l))} />) : <span className="muted small">{t("Aucun lien : utilisez « Proposer des mots-clés » ou les recherches ci-dessous.")}</span>}</p>
        <div className="st-add">
          <LinkSearch kind="branch" url={q => `/api/library/branches?q=${encodeURIComponent(q)}`} map={x => ({ ref: x.ref, label: x.label, sub: x.tree })} onPick={addLink} placeholder={t("Ajouter un haplogroupe (branche Y-ADN)")} />
          <LinkSearch kind="tribe" url={q => `/api/library/tribes?q=${encodeURIComponent(q)}&limit=6`} map={x => ({ ref: String(x.id), label: x.nameLat || x.nameAr })} onPick={addLink} placeholder={t("Ajouter une tribu")} />
          <LinkSearch kind="place" url={q => `/api/library/places?q=${encodeURIComponent(q)}&limit=6`} map={x => ({ ref: String(x.id), label: x.nameLat || x.nameAr, sub: x.region })} onPick={addLink} placeholder={t("Ajouter un lieu")} />
          <CountryPick onPick={addLink} taken={v.links.filter(l => l.kind === "country").map(l => l.ref)} />
          <LinkSearch kind="person" url={q => `/api/stories/persons?q=${encodeURIComponent(q)}`} map={x => ({ ref: x.ref, label: x.label, sub: [x.years, x.family].filter(Boolean).join(" · ") })} onPick={addLink} placeholder={t("Ajouter une personne décédée")} />
        </div>
      </div>

      {v.files.length > 0 && (
        <div className="card st-files-edit">
          <h3 className="small">📎 {t("Fichiers joints")}</h3>
          <ul className="small">{v.files.map(f => (
            <li key={f.id}>{f.kind === "image" ? "🖼" : "📄"} <a href={`/api/library/files/${f.id}`} target="_blank" rel="noreferrer"><bdi>{f.name}</bdi></a> <span className="muted">· {size(f.size)}{f.kind === "original" ? ` · ${t("document d’origine")}` : ""}</span>{" "}
              <button type="button" className="link-btn danger" onClick={() => removeFile(f)} aria-label={t("Retirer « {{name}} »", { name: f.name })}>✕</button></li>))}</ul>
        </div>
      )}

      <div className="card st-sources-edit">
        <h3 className="small">{t("Sources")}</h3>
        {v.sources.map((s, i) => (
          <div key={i} className="st-source">
            <input className="search" value={s.text} onChange={e => set("sources", v.sources.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} placeholder={t("Référence (livre, archive, récit oral…)")} dir="auto" aria-label={t("Référence")} />
            <input className="search" value={s.url} onChange={e => set("sources", v.sources.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} placeholder="https://…" dir="ltr" aria-label={t("Lien (facultatif)")} />
            <button type="button" className="link-btn danger" onClick={() => set("sources", v.sources.filter((_, j) => j !== i))} aria-label={t("Retirer cette source")}>✕</button>
          </div>
        ))}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => set("sources", [...v.sources, { text: "", url: "" }])}>＋ {t("Ajouter une source")}</button>
      </div>

      <div className="lib-actions st-save">
        <input className="search st-note" value={v.note} onChange={e => set("note", e.target.value)} maxLength={300} placeholder={t("Note de version (facultatif) : ce qui a changé")} dir="auto" aria-label={t("Note de version")} />
        <button type="button" className="btn btn-primary" onClick={() => save(false)} disabled={busy}>{role === "admin" ? t("Enregistrer") : t("Enregistrer le brouillon")}</button>
        {role === "admin" && v.status !== "published" && <button type="button" className="btn btn-ghost" onClick={() => save(true)} disabled={busy}>{t("Enregistrer et publier")}</button>}
        <Link className="btn btn-ghost" to={id ? `/library/stories/${id}` : "/library#stories"}>{t("Annuler")}</Link>
      </div>
      {error && <p className="error small">{error}</p>}
    </section>
  );
}

export function LinkSearch({ kind, url, map, onPick, placeholder, country }) {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [list, setList] = useState([]);
  const [done, setDone] = useState("");            // the query whose results are shown
  const [adding, setAdding] = useState(null);      // V0.8.33 the new place being typed (admin)
  const { data: session } = authClient.useSession();
  const canAdd = (kind === "place" || kind === "tribe") && session?.user?.role === "admin";   // V0.8.39 tribes too
  useEffect(() => {
    if (q.trim().length < 2) { setList([]); setDone(""); return; }
    const h = setTimeout(() => api(url(q)).then(d => { setList(d.items.map(map)); setDone(q); }).catch(() => { setList([]); setDone(q); }), 250);
    return () => clearTimeout(h);
  }, [q]);   // eslint-disable-line react-hooks/exhaustive-deps
  const pickPlace = (id, label) => { onPick({ kind, ref: String(id), label }); setAdding(null); setQ(""); setList([]); };
  if (adding) return (
    <div className="st-ls">
      <EntryForm entity={kind === "tribe" ? "tribes" : "places"} value={adding} pick onCancel={() => setAdding(null)} onSaved={r => pickPlace(r.id, nameOf(r))} onOpen={pickPlace} />
    </div>
  );
  return (
    <div className="st-ls">
      <input className="search" value={q} onChange={e => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} dir="auto" />
      {list.length > 0 && (
        <ul className="st-ls-list">{list.map(x => <li key={x.ref}><button type="button" className="lib-item" onClick={() => { onPick({ kind, ref: x.ref, label: x.label }); setQ(""); setList([]); }}>
          {KIND_ICON[kind]} <bdi>{x.label}</bdi>{x.sub && <span className="muted small"> · <bdi>{x.sub}</bdi></span>}</button></li>)}</ul>
      )}
      {q.trim().length >= 2 && !list.length && done === q && <p className="muted small">{t("Aucun résultat.")}</p>}
      {canAdd && q.trim().length >= 2 && done === q && (
        <button type="button" className="btn btn-ghost btn-sm st-ls-add" onClick={() => setAdding(kind === "tribe" ? nameFields(q) : { ...nameFields(q), country: country || HOME })}>
          ＋ {t("Ajouter « {{q}} » à la Bibliothèque", { q: q.trim() })}</button>
      )}
    </div>
  );
}

/** V0.8.39 a country of the world (stories): chosen in the list, in the interface language */
export function CountryPick({ onPick, taken = [] }) {
  const { t } = useTranslation();
  const loc = locale();
  return (
    <select className="search st-small" value="" onChange={e => e.target.value && onPick({ kind: "country", ref: e.target.value, label: countryName(e.target.value, "fr") })} aria-label={t("Ajouter un pays")}>
      <option value="">🌍 {t("Ajouter un pays")}</option>
      {countryList(loc).filter(c => !taken.includes(c.code)).map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
    </select>
  );
}
