import { Fragment, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { HelpLink } from "../help/Help.jsx";
import SiteConnect from "./SiteConnect.jsx";
import SiteComments from "./SiteComments.jsx";

// V0.7.0 — Administration → Site public: links and article cards of the public static site (dna repository on
// GitHub Pages). Search, filters, add / edit / move / hide / archive (nothing is deleted), duplicates, link check,
// history; « Publier » regenerates the pages of the 5 languages and commits them (preview first, then confirm).
const LANGS = [["fr", "Français"], ["en", "English"], ["ar", "العربية"], ["cn", "中文"], ["tur", "Türkçe"]];
const CONTENT_LANGS = [["", "—"], ["en", "EN"], ["fr", "FR"], ["ar", "AR"], ["zh", "ZH"], ["tr", "TR"], ["de", "DE"], ["es", "ES"], ["it", "IT"]];
const STATUS = { published: "Publiée", hidden: "Masquée", archived: "Archivée" };
const fmt = d => (d ? new Date(d).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }) : "—");
const day = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString(locale()) : "");
const txt = (l, lang = "fr") => (l && typeof l === "object" ? l[lang] || l.fr || l.en || Object.values(l)[0] || "" : l || "");
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[ً-ْـ]/g, "");
/** L value as an object for the form ({ fr: "…" } when the stored value is one string for every language) */
const asL = l => (l && typeof l === "object" ? { ...l } : l ? { fr: l } : {});

export default function SiteAdmin() {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [query, setQuery] = useState("");
  const [section, setSection] = useState("");
  const [status, setStatus] = useState("active");
  const [edit, setEdit] = useState(null);          // null | { item?, blockId }
  const [hist, setHist] = useState(null);          // item id whose history is open
  const [busy, setBusy] = useState("");
  const [pub, setPub] = useState(null);            // publication preview
  const [pageId, setPageId] = useState("");        // page shown (several resource pages since step 4)
  const [fresh, setFresh] = useState(null);        // pages of the dna repository not imported yet

  const load = () => api("/api/admin/site").then(d => { setData(d); setError(""); }).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);

  const pages = useMemo(() => (data?.model.pages || []).filter(p => !p.external && p.blocks), [data]);
  const page = pages.find(p => p.id === pageId) || pages[0];
  const count = p => (p.blocks || []).reduce((n, b) => n + (b.items || []).length, 0);
  const choosePage = id => { setPageId(id); setSection(""); setEdit(null); setHist(null); };
  const blocks = useMemo(() => (page?.blocks || []).filter(b => b.type === "links" || b.type === "articles"), [page]);
  const rows = useMemo(() => {
    const words = norm(query).split(/\s+/).filter(Boolean);
    return blocks.filter(b => !section || String(b.dbId) === section).map(b => ({
      b, items: b.items.filter(i => (status === "all" || (status === "active" ? i.status !== "archived" : status === "check" ? i.check && i.check.ok !== true : i.status === status))
        && words.every(w => norm([...LANGS.map(([l]) => txt(i.title, l)), i.url, txt(i.label), txt(i.sum), txt(i.tag)].join(" ")).includes(w))),
    })).filter(x => x.items.length);
  }, [blocks, query, section, status]);
  const total = pages.reduce((n, p) => n + count(p), 0);

  const run = async (what, fn) => { setBusy(what); setError(""); setMsg(""); try { await fn(); } catch (e) { setError(e.message); } setBusy(""); };
  const importNow = () => run("import", async () => {
    if (!confirm(t("Importer le contenu actuel du site public (content/site.json du dépôt dna) ? Cela ne se fait qu’une fois."))) return;
    const d = await api("/api/admin/site/import", { method: "POST", body: { confirm: true } });
    setMsg(t("{{n}} fiches importées.", { n: d.items })); load();
  });
  const lookNew = () => run("new", async () => { setFresh((await api("/api/admin/site/new-pages")).pages); });
  const importNew = () => run("import", async () => {
    const d = await api("/api/admin/site/import", { method: "POST", body: { confirm: true, newPages: true } });
    setFresh(null);
    setMsg(t("{{p}} page(s) importée(s), {{n}} fiche(s).", { p: d.pages.length, n: d.items })); load();
  });
  const quickStatus = (i, s) => run("status", async () => { await api(`/api/admin/site/items/${i.dbId}`, { method: "PATCH", body: { status: s } }); load(); });
  const checkLinks = () => run("check", async () => {
    const d = await api("/api/admin/site/check-links", { method: "POST" });
    setMsg(t("{{n}} liens vérifiés : {{dead}} introuvable(s), {{unsure}} à vérifier à la main.", { n: d.checked, dead: d.dead, unsure: d.unsure }));
    if (d.dead || d.unsure) setStatus("check");
    load();
  });
  const preview = () => run("preview", async () => { setPub({ ...(await api("/api/admin/site/publish", { method: "POST", body: {} })), overwrite: false, confirm: false }); });
  const publish = () => run("publish", async () => {
    const d = await api("/api/admin/site/publish", { method: "POST", body: { commit: true, confirm: true, overwrite: pub.overwrite } });
    setPub(null);
    setMsg(d.commit ? t("Publié : {{n}} fichier(s), commit {{c}}. Le site est mis à jour par GitHub Pages en une minute environ.", { n: d.files.length, c: d.commit.slice(0, 7) })
                    : t("Publié dans le dossier local : {{n}} fichier(s).", { n: d.files.length }));
    load();
  });

  if (!data) return <div className="card">{error ? <p className="error">{error}</p> : <p className="muted">…</p>}</div>;
  const tg = data.target, last = data.lastPublish;
  return (
    <div className="card site-admin">
      <h2>{t("Site public")} {!data.empty && <small>{t("{{n}} fiche(s)", { n: total })}</small>} <HelpLink topic="admin-site-public" /></h2>
      <p className="muted small">{t("Liens et articles des pages de ressources du site public (5 langues). Les changements ne sont visibles sur le site qu’après « Publier ». Rien n’est supprimé : une fiche se masque ou s’archive.")}</p>
      <div className="site-status small">
        <span>{t("Publication")} : {tg.mode === "local" ? <>{t("dossier local (tests)")} <code dir="ltr">{tg.where}</code></> : <>GitHub <code dir="ltr">{tg.where}</code></>}
          {!tg.ready && <span className="error"> — {t("jeton GITHUB_DNA_TOKEN absent : publication impossible")}</span>}</span>
        <span>{t("Dernière publication")} : {last ? <>{fmt(last.at)} · {last.by}{last.commit && tg.repo && <> · <a className="link" href={`https://github.com/${tg.repo}/commit/${last.commit}`} target="_blank" rel="noopener noreferrer" dir="ltr">{last.commit.slice(0, 7)}</a></>}</> : t("jamais")}</span>
        {data.unpublished && <span className="badge-pending">{t("Changements non publiés")}</span>}
      </div>
      <SiteConnect />
      <SiteComments />
      {error && <p className="error">{error}</p>}
      {msg && <p className="success" role="status">{msg}</p>}

      {data.empty ? (
        <div className="site-empty">
          <p>{t("Aucun contenu pour l’instant. Importez le contenu actuel du site (fichier content/site.json du dépôt dna) : les pages publiées ne changent pas.")}</p>
          <button className="btn btn-primary btn-sm" onClick={importNow} disabled={!!busy}>{busy === "import" ? "…" : t("Importer le contenu actuel du site")}</button>
        </div>
      ) : <>
        <div className="actions site-actions">
          {blocks.length > 0 && <button className="btn btn-primary btn-sm" onClick={() => setEdit({ blockId: (blocks.find(b => b.type !== "articles") || blocks[0])?.dbId })} disabled={!!edit}>+ {t("Ajouter une fiche")}</button>}
          <button className="btn btn-ghost btn-sm" onClick={checkLinks} disabled={!!busy}>{busy === "check" ? t("Vérification…") : t("Vérifier les liens")}</button>
          <button className="btn btn-ghost btn-sm" onClick={preview} disabled={!!busy || !tg.ready}>{busy === "preview" ? "…" : t("1. Aperçu de la publication")}</button>
          <button className="btn btn-ghost btn-sm" onClick={lookNew} disabled={!!busy}>{busy === "new" ? "…" : t("Nouvelles pages du dépôt ?")}</button>
        </div>

        {fresh && (
          <div className="site-publish" role="status">
            {fresh.length === 0 ? <p>{t("Aucune nouvelle page dans le dépôt dna : tout est déjà importé.")}</p> : <>
              <p>{t("Pages présentes dans content/site.json du dépôt dna mais pas encore dans SmartDNA :")}</p>
              <ul className="small">{fresh.map(f => <li key={f.id}>{f.h1 ? txt(f.h1) : <code dir="ltr">{f.id}</code>}{f.external ? ` (${t("page du site, sans fiches")})` : ` — ${t("{{n}} fiche(s)", { n: f.items })}`}</li>)}</ul>
              <p className="muted small">{t("Les pages déjà importées ne changent pas.")}</p>
            </>}
            <div className="actions">
              {fresh.length > 0 && <button className="btn btn-primary btn-sm" onClick={importNew} disabled={!!busy}>{busy === "import" ? "…" : t("Importer ces pages")}</button>}
              <button className="btn btn-ghost btn-sm" onClick={() => setFresh(null)}>{t("Fermer")}</button>
            </div>
          </div>
        )}

        {pages.length > 1 && (
          <div className="site-pages" role="tablist" aria-label={t("Pages")}>
            {pages.map(p => (
              <button key={p.id} type="button" role="tab" aria-selected={p.id === page.id} className={p.id === page.id ? "on" : ""} onClick={() => choosePage(p.id)}>
                {txt(p.h1) || p.id} <small>{count(p)}</small>
              </button>
            ))}
          </div>
        )}

        {pub && (
          <div className="site-publish" role="alertdialog" aria-label={t("Publier")}>
            {pub.files.length === 0 ? <p>{t("Rien n’a changé depuis la dernière publication.")}</p> : <>
              <p><strong>{t("{{n}} fichier(s) seront mis à jour", { n: pub.files.length })}</strong> {t("({{p}} publiée(s), {{h}} masquée(s), {{a}} archivée(s))", { p: pub.counts.published || 0, h: pub.counts.hidden || 0, a: pub.counts.archived || 0 })} :</p>
              <ul className="small" dir="ltr">{pub.files.map(f => <li key={f}><code>{f}</code></li>)}</ul>
              {pub.library && <p className="small muted">📚 {t("Depuis la Bibliothèque : {{a}} article(s) et {{s}} récit(s) publics", { a: pub.library.articles, s: pub.library.stories })}</p>}
              {pub.edited.length > 0 && <div className="error small">
                <p>{t("Ces pages ont été modifiées hors de SmartDNA depuis la dernière publication ; publier remplacera ces modifications :")} <span dir="ltr">{pub.edited.join(", ")}</span></p>
                <label className="check"><input type="checkbox" checked={pub.overwrite} onChange={e => setPub({ ...pub, overwrite: e.target.checked })} /> {t("Je confirme : remplacer ces modifications")}</label>
              </div>}
              <label className="check small"><input type="checkbox" checked={pub.confirm} onChange={e => setPub({ ...pub, confirm: e.target.checked })} /> {tg.mode === "local" ? t("Écrire ces fichiers dans le dossier local") : t("Publier sur le site public (commit dans le dépôt dna)")}</label>
            </>}
            <div className="actions">
              {pub.files.length > 0 && <button className="btn btn-primary btn-sm" onClick={publish} disabled={!pub.confirm || (pub.edited.length > 0 && !pub.overwrite) || !!busy}>{busy === "publish" ? "…" : t("2. Publier")}</button>}
              <button className="btn btn-ghost btn-sm" onClick={() => setPub(null)}>{t("Fermer")}</button>
            </div>
          </div>
        )}

        {page?.layout === "stories" && (
          <div className="site-stories-note" role="note">
            <p><strong>{t("Cette page ne reçoit pas de fiches : elle montre les récits de la Bibliothèque.")}</strong></p>
            <ol className="small">
              <li>{t("Écrivez ou ouvrez le récit dans Bibliothèque → Récits, puis publiez-le.")}</li>
              <li>{t("Sous le récit publié, cochez « 🌐 Montrer ce récit sur le site public (page « Récits ») ».")}</li>
              <li>{t("Ici : « 1. Aperçu de la publication », puis « 2. Publier ».")}</li>
            </ol>
            <p className="small">{t("{{n}} récit(s) marqué(s) pour le site public, sur {{p}} récit(s) publié(s) dans SmartDNA.", { n: data.stories?.public ?? 0, p: data.stories?.published ?? 0 })}</p>
            <Link className="btn btn-ghost btn-sm" to="/library#stories">{t("Ouvrir Bibliothèque → Récits")}</Link>
          </div>
        )}

        {edit && <ItemForm key={edit.item?.dbId || "new"} blocks={blocks} start={edit} onClose={() => setEdit(null)} onSaved={text => { setEdit(null); setMsg(text); load(); }} />}

        {blocks.length > 0 && <div className="shares-filters">
          <input className="search" placeholder={t("Rechercher (titre, adresse, résumé)…")} value={query} onChange={e => setQuery(e.target.value)} aria-label={t("Rechercher")} />
          <select value={section} onChange={e => setSection(e.target.value)} aria-label={t("Rubrique")}>
            <option value="">{t("Toutes les rubriques")}</option>
            {blocks.map(b => <option key={b.dbId} value={b.dbId}>{txt(b.title)}</option>)}
          </select>
          <select value={status} onChange={e => setStatus(e.target.value)} aria-label={t("État")}>
            <option value="active">{t("Publiées et masquées")}</option>
            <option value="published">{t("Publiées")}</option>
            <option value="hidden">{t("Masquées")}</option>
            <option value="archived">{t("Archivées")}</option>
            <option value="check">{t("Liens à vérifier")}</option>
            <option value="all">{t("Toutes")}</option>
          </select>
        </div>}

        {blocks.length > 0 && rows.length === 0 && <p className="muted">{t("Aucune fiche ne correspond.")}</p>}
        {rows.map(({ b, items }) => (
          <section key={b.dbId} className="site-block">
            <h3>{txt(b.title)} <small className="muted">{items.length}</small></h3>
            <ul className="site-items">
              {items.map(i => (
                <Fragment key={i.dbId}>
                  <li className={`site-item st-${i.status}`}>
                    <div className="site-item-main">
                      <strong dir="auto">{txt(i.title)}</strong>
                      <span className="small muted" dir="ltr">{i.page ? t("page de ce site") : hostOf(i.url)}</span>
                      <span className="site-meta small">
                        <span className={i.status === "published" ? "badge-active" : i.status === "hidden" ? "badge-private" : "badge-revoked"}>{t(STATUS[i.status])}</span>
                        {i.added && <span className="muted">{t("ajoutée le {{d}}", { d: day(i.added) })}</span>}
                        {i.check && i.check.ok === false && <span className="badge-revoked" title={i.check.note || ""}>{t("lien introuvable")} ({i.check.status})</span>}
                        {i.check && i.check.ok === null && <span className="badge-pending" title={i.check.note || ""}>{t("à vérifier")}</span>}
                        {LANGS.slice(1).filter(([l]) => !(i.title && typeof i.title === "object" && i.title[l])).length > 0 && typeof i.title === "object" && <span className="muted">{t("traductions : {{l}}", { l: LANGS.filter(([l]) => i.title[l]).map(([l]) => l).join(", ") })}</span>}
                      </span>
                    </div>
                    <div className="site-item-act">
                      {i.url && <a className="link small" href={i.url} target="_blank" rel="noopener noreferrer">{t("ouvrir")} ↗</a>}
                      {!i.page && <button className="link-btn" onClick={() => setEdit({ item: i, blockId: b.dbId })}>{t("Modifier")}</button>}
                      {!i.page && <select className="small" value={i.status} onChange={e => quickStatus(i, e.target.value)} aria-label={t("État")}>
                        {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
                      </select>}
                      <button className="link-btn" onClick={() => setHist(hist === i.dbId ? null : i.dbId)} aria-pressed={hist === i.dbId}>{t("Historique")}</button>
                    </div>
                  </li>
                  {hist === i.dbId && <History id={i.dbId} blocks={blocks} />}
                </Fragment>
              ))}
            </ul>
          </section>
        ))}
      </>}
    </div>
  );
}

const ACTIONS = { "item-add": "Ajout", "item-edit": "Modification", "item-move": "Changement de rubrique", "item-status": "Changement d’état" };
function History({ id, blocks }) {
  const { t } = useTranslation();
  const [rows, setRows] = useState(null);
  useEffect(() => { api(`/api/admin/site/items/${id}/history`).then(d => setRows(d.history)).catch(e => setRows([{ error: e.message }])); }, [id]);
  const val = (k, v) => (k === "blockId" ? txt(blocks.find(b => b.dbId === v)?.title) || v : k === "status" ? t(STATUS[v] || v) : typeof v === "object" && v ? txt(v) : String(v ?? "—"));
  return (
    <li className="site-hist small">
      {!rows ? "…" : rows.map(r => r.error ? <p key="e" className="error">{r.error}</p> : (
        <p key={r.id}><span className="muted">{fmt(r.at)}</span> — {t(ACTIONS[r.action] || r.action)} · {r.by}
          {r.action !== "item-add" && r.changes && <> · {Object.entries(r.changes).map(([k, c]) => <span key={k}> {k} : <bdi>{val(k, c.from)}</bdi> → <bdi>{val(k, c.to)}</bdi></span>)}</>}</p>
      ))}
      {rows && rows.length === 0 && <p className="muted">{t("Aucun changement.")}</p>}
    </li>
  );
}

/** Add or edit an item. French required; other languages optional (the page then shows the French text). */
function ItemForm({ blocks, start, onClose, onSaved }) {
  const { t } = useTranslation();
  const it = start.item;
  const [blockId, setBlockId] = useState(String(start.blockId || blocks[0]?.dbId || ""));
  const block = blocks.find(b => String(b.dbId) === blockId);
  const articles = block?.type === "articles";
  const [f, setF] = useState({
    url: it?.url || "", title: asL(it?.title), label: asL(it?.label), tag: asL(it?.tag), sum: asL(it?.sum),
    titleLang: it?.titleLang || "", status: it?.status || "published", iconFrom: "", keepCase: !!it?.keepCase,
  });
  const [more, setMore] = useState(false);
  const [dups, setDups] = useState([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const setL = (k, l) => e => setF({ ...f, [k]: { ...f[k], [l]: e.target.value } });
  const icons = useMemo(() => {
    const seen = new Map();
    for (const b of blocks.filter(x => x.type === "articles")) for (const a of b.items) if (a.icon && !seen.has(a.icon)) seen.set(a.icon, a.dbId);
    return [...seen.entries()].map(([svg, id]) => ({ svg, id }));
  }, [blocks]);
  const allowed = it ? blocks.filter(b => b.type === (blocks.find(x => x.items.some(i => i.dbId === it.dbId))?.type)) : blocks;
  const checkDup = async () => {
    if (!/^https?:\/\//i.test(f.url.trim())) return setDups([]);
    try { setDups((await api(`/api/admin/site/duplicates?url=${encodeURIComponent(f.url.trim())}&except=${it?.dbId || 0}`)).duplicates); } catch { setDups([]); }
  };
  const save = async e => {
    e.preventDefault(); setBusy(true); setErr("");
    const body = { blockId: Number(blockId), url: f.url.trim(), title: f.title, titleLang: f.titleLang, status: f.status };
    if (articles) Object.assign(body, { tag: f.tag, sum: f.sum, keepCase: f.keepCase, ...(f.iconFrom ? { iconFrom: Number(f.iconFrom) } : {}) });
    else Object.assign(body, { label: f.label, sum: f.sum });   // V0.9.0 summary of a link (optional)
    try {
      if (it) await api(`/api/admin/site/items/${it.dbId}`, { method: "PATCH", body });
      else await api("/api/admin/site/items", { method: "POST", body });
      onSaved(it ? t("Fiche modifiée (à publier).") : t("Fiche ajoutée (à publier)."));
    } catch (x) { setErr(x.message); setBusy(false); }
  };
  const langFields = (k, label, opts = {}) => (
    <>
      <label>{label} — {t("français")}{opts.required && " *"}
        {opts.area ? <textarea rows={3} dir="auto" value={f[k].fr || ""} onChange={setL(k, "fr")} required={opts.required} maxLength={opts.max} />
                   : <input dir="auto" value={f[k].fr || ""} onChange={setL(k, "fr")} required={opts.required} maxLength={opts.max} placeholder={opts.placeholder} />}
      </label>
      {more && LANGS.slice(1).map(([l, name]) => (
        <label key={l} className="site-lang">{label} — {name}
          {opts.area ? <textarea rows={2} dir={l === "ar" ? "rtl" : "auto"} value={f[k][l] || ""} onChange={setL(k, l)} maxLength={opts.max} />
                     : <input dir={l === "ar" ? "rtl" : "auto"} value={f[k][l] || ""} onChange={setL(k, l)} maxLength={opts.max} />}
        </label>
      ))}
    </>
  );
  return (
    <form className="form site-form" onSubmit={save}>
      <h3>{it ? t("Modifier la fiche") : t("Nouvelle fiche")}</h3>
      <label>{t("Rubrique")}
        <select value={blockId} onChange={e => { setBlockId(e.target.value); }}>
          {allowed.map(b => <option key={b.dbId} value={b.dbId}>{txt(b.title)}{b.type === "articles" ? ` (${t("cartes d’articles")})` : ""}</option>)}
        </select>
      </label>
      <label>{t("Adresse")} *
        <input dir="ltr" type="url" required value={f.url} onChange={e => setF({ ...f, url: e.target.value })} onBlur={checkDup} placeholder="https://…" maxLength={1000} />
      </label>
      {dups.length > 0 && <p className="error small">{t("Cette adresse est déjà dans le site :")} {dups.map(d => <span key={d.id}> « {txt(d.title)} » ({txt(d.block)}, {t(STATUS[d.status])})</span>)}</p>}
      {langFields("title", t("Titre"), { required: true, max: 300 })}
      {articles ? <>
        {langFields("tag", t("Étiquette"), { required: true, max: 40 })}
        {langFields("sum", t("Résumé"), { required: true, max: 600, area: true })}
        <fieldset className="site-icons">
          <legend>{t("Icône")}{!it && " *"}</legend>
          {icons.map(x => (
            <label key={x.id} className="site-icon">
              <input type="radio" name="icon" value={x.id} checked={String(f.iconFrom) === String(x.id)} onChange={e => setF({ ...f, iconFrom: e.target.value })} required={!it} />
              <svg viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: x.svg }} />
            </label>
          ))}
        </fieldset>
      </> : <>
        {langFields("label", t("Libellé sous le titre (facultatif : le nom du site par défaut)"), { max: 100, placeholder: hostOf(f.url) })}
        {langFields("sum", t("Résumé (facultatif : affiché sous le lien et trouvé par la recherche)"), { max: 600, area: true })}
      </>}
      <button type="button" className="link-btn small" onClick={() => setMore(m => !m)} aria-expanded={more}>{more ? t("Masquer les autres langues") : t("Autres langues (facultatif)")}</button>
      <div className="row2">
        <label>{t("Langue du contenu lié")}
          <select value={f.titleLang} onChange={e => setF({ ...f, titleLang: e.target.value })}>{CONTENT_LANGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </label>
        <label>{t("État")}
          <select value={f.status} onChange={e => setF({ ...f, status: e.target.value })}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select>
        </label>
      </div>
      <p className="muted small">{t("Une langue non remplie affiche le texte français sur la page de cette langue.")}{!it && <> {t("La date d’ajout est celle d’aujourd’hui : la fiche apparaît dans « Nouveautés » pendant 60 jours.")}</>}</p>
      {err && <p className="error">{err}</p>}
      <div className="actions">
        <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? "…" : t("Enregistrer")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>{t("Annuler")}</button>
      </div>
    </form>
  );
}
