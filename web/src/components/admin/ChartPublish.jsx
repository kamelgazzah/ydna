import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { exportView, cardImage, SURFACE } from "../../lib/treeviz.js";
import { locale } from "../../i18n/index.js";
import { ClanChart, topView } from "./ClanCharts.jsx";
import { shareCard, shareCards } from "../../lib/shareCard.js";

// V0.8.74 — publication of a chart of the wider families: the panel (totals as published, title and introduction in
// fr / en / ar, composition or not, preview image for social networks) and the list of the published charts.
export const PUB_LANGS = [["fr", "Français"], ["en", "English"], ["ar", "العربية"]];
const num = n => Number(n || 0).toLocaleString(locale());
export const chartUrl = (id, lang) => `${location.origin}/g/${id}${lang && lang !== "fr" ? `?lang=${lang}` : ""}`;
const uiLang = l => (PUB_LANGS.some(([k]) => k === l) ? l : "fr");

/** the image for social networks: the chart drawn on screen (svg), with its title, on a 1200 × 630 card */
async function previewImage(svg, title) {
  const blob = await new Promise(resolve => exportView(svg, resolve, "png", SURFACE, null, title));
  return cardImage(blob);
}

/** « Publier ce graphique »: spec = the settings of the statistics; texts(lang) = automatic { title, intro } */
export function PublishPanel({ spec, texts, onClose, onPublished }) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [parts, setParts] = useState(spec.group !== "family");
  const [details, setDetails] = useState(!!spec.details);   // V0.8.77
  const [shareImage, setShareImage] = useState(spec.shareImage === "chart" ? "chart" : "card");   // V0.8.86
  const [card, setCard] = useState("");
  const [pre, setPre] = useState(null);
  const [title, setTitle] = useState(() => Object.fromEntries(PUB_LANGS.map(([l]) => [l, texts(l).title])));
  const [intro, setIntro] = useState(() => Object.fromEntries(PUB_LANGS.map(([l]) => [l, texts(l).intro])));
  const [tab, setTab] = useState(lang);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(null);
  const svgRef = useRef(null);
  useEffect(() => {
    setPre(null);
    api("/api/admin/pop/charts/preview", { method: "POST", body: { spec: { ...spec, parts } } }).then(setPre).catch(e => setError(e.message));
  }, [parts]);   // eslint-disable-line react-hooks/exhaustive-deps
  const hidden = pre?.hidden || 0;
  const view = pre ? topView(pre.data, spec.top) : null;   // V0.8.87: published top 100, first view = the top chosen
  useEffect(() => {   // V0.8.86: preview of the illustrated card, in the language of the tab
    if (!pre || shareImage !== "card") { setCard(""); return; }
    let on = true;
    shareCard({ data: view, spec: pre.spec, lang: tab }).then(u => on && setCard(u), () => on && setCard(""));
    return () => { on = false; };
  }, [pre, tab, shareImage]);
  const publish = async () => {
    if (!confirm(t("Publier ce graphique ? Il sera visible sans connexion par toute personne qui a le lien (totaux seulement)."))) return;
    setBusy(true); setError("");
    try {
      const image = await previewImage(svgRef.current, title[lang] || title.fr);
      const cards = shareImage === "card" ? await shareCards(view, pre.spec) : undefined;
      const r = await api("/api/admin/pop/charts", { method: "POST", body: { spec: { ...pre.spec, details, shareImage }, title, intro, image, cards } });
      setDone(r.id); onPublished?.();
    } catch (e) { setError(e.message); }
    setBusy(false);
  };
  return (
    <section className="card pop-publish" aria-labelledby="pop-publish-h">
      <div className="pop-parts-head">
        <h3 id="pop-publish-h">📤 {t("Publier ce graphique")}</h3>
        <button type="button" className="link-btn" onClick={onClose}>{t("Fermer")}</button>
      </div>
      {done ? (
        <div className="success" role="status">
          {t("Graphique publié.")} <a className="link" href={`/g/${done}`} target="_blank" rel="noreferrer">{chartUrl(done)}</a>{" "}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard?.writeText(chartUrl(done))}>{t("Copier le lien")}</button>
        </div>
      ) : <>
        <p className="small muted">{t("Une photographie des totaux d’aujourd’hui est publiée : elle ne change plus ensuite (« Mettre à jour » dans la liste des graphiques publiés). Une grande famille ou un nom de famille de moins de {{n}} personnes est compté dans « Autres ». Aucune personne n’est publiée.", { n: pre?.min ?? 5 })}</p>
        {spec.group !== "family" && (
          <label className="small pop-check"><input type="checkbox" checked={parts} onChange={e => setParts(e.target.checked)} /> {t("Inclure la composition des grandes familles")}</label>
        )}
        <label className="small pop-check"><input type="checkbox" checked={details} onChange={e => setDetails(e.target.checked)} /> {t("Afficher les détails (noms de famille et %) ; le visiteur peut les masquer ou les afficher")}</label>
        <label className="small">{t("Image de partage")}
          <select value={shareImage} onChange={e => setShareImage(e.target.value)}>
            <option value="card">{t("Carte illustrée")}</option><option value="chart">{t("Le graphique")}</option></select></label>
        <div className="pop-pub-tabs" role="tablist">
          {PUB_LANGS.map(([l, label]) => (
            <button key={l} type="button" role="tab" aria-selected={tab === l} className={tab === l ? "chip on" : "chip"} onClick={() => setTab(l)}>
              {label}{!title[l]?.trim() && " ⚠"}</button>
          ))}
        </div>
        <div className="pop-pub-texts" dir={tab === "ar" ? "rtl" : "ltr"} lang={tab}>
          <label className="small">{t("Titre")}<input value={title[tab] || ""} maxLength={160} onChange={e => setTitle(x => ({ ...x, [tab]: e.target.value }))} /></label>
          <label className="small">{t("Introduction")}<textarea rows={6} value={intro[tab] || ""} maxLength={6000} onChange={e => setIntro(x => ({ ...x, [tab]: e.target.value }))} /></label>
          <button type="button" className="link-btn small" onClick={() => { setTitle(x => ({ ...x, [tab]: texts(tab).title })); setIntro(x => ({ ...x, [tab]: texts(tab).intro })); }}>{t("Revenir au texte automatique")}</button>
        </div>
        {error && <div className="error" role="alert">{error}</div>}
        {!pre ? <p className="muted small">{t("Calcul…")}</p> : <>
          <p className="small muted">{t("Aperçu de ce qui sera public : {{n}} grande(s) famille(s), {{total}} personne(s) au total.", { n: num(view.items.length), total: num(view.total) })}
            {hidden > 0 && <> {t("{{n}} de moins de 5 personnes comptée(s) dans « Autres ».", { n: num(hidden) })}</>}</p>
          <h4 className="pop-chart-title" dir="auto">{title[lang] || title.fr}</h4>
          <ClanChart data={view} measure={spec.measure} script={spec.script} type={spec.type} color={spec.color} relief={spec.relief}
            intro={intro[lang] || ""} svgRef={svgRef} label={title[lang] || title.fr} details={details} tile={spec.tile} tileValue={spec.tileValue} tileLayout={spec.tileLayout} tileStrips={spec.tileStrips} tileFit={!!spec.tileFit} tileList={spec.tileList} />
          {shareImage === "card" && card && (
            <figure className="pop-share-card">
              <img src={card} alt={t("Aperçu de l’image de partage")} width="600" height="315" />
              <figcaption className="small muted">{t("Image montrée quand le lien est partagé (Facebook, WhatsApp, LinkedIn…), dans la langue du lien. Facebook garde l’ancienne image d’un lien déjà partagé : outil de débogage des partages de Facebook, « Récupérer à nouveau ».")}</figcaption>
            </figure>
          )}
          <div className="actions">
            <button type="button" className="btn btn-gold" disabled={busy || !pre.data.items.length || !PUB_LANGS.some(([l]) => title[l]?.trim())} onClick={publish}>
              {busy ? t("Publication…") : t("Publier")}</button>
          </div>
        </>}
      </>}
    </section>
  );
}

/** a chart drawn out of sight, to make the new preview image of « Mettre à jour » */
function HiddenChart({ c, data, onImage }) {
  const { i18n } = useTranslation();
  const lang = uiLang(i18n.language), ref = useRef(null);
  useEffect(() => {
    const id = setTimeout(() => Promise.all([previewImage(ref.current, c.title?.[lang] || c.title?.fr || "").catch(() => null),
      c.spec.shareImage === "chart" ? null : shareCards(topView(data, c.spec.top), c.spec).catch(() => null)]).then(([image, cards]) => onImage(image, cards)), 50);   // V0.8.86: new cards too
    return () => clearTimeout(id);
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="pop-offscreen" aria-hidden="true">
      <ClanChart data={topView(data, c.spec.top)} measure={c.spec.measure} script={c.spec.script} type={c.spec.type} color={c.spec.color} relief={c.spec.relief}
        intro={c.intro?.[lang] || ""} svgRef={ref} label="" details={!!c.spec.details} tile={c.spec.tile} tileValue={c.spec.tileValue} tileLayout={c.spec.tileLayout} tileStrips={c.spec.tileStrips} tileFit={!!c.spec.tileFit} tileList={c.spec.tileList} />
    </div>
  );
}

/** Administration → Population → « Graphiques publiés » */
export function PublishedCharts({ stamp }) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [redo, setRedo] = useState(null);   // { c, data } being refreshed
  const load = () => api("/api/admin/pop/charts").then(d => setList(d.charts)).catch(e => setError(e.message));
  useEffect(() => { load(); }, [stamp]);
  const act = async (c, action, extra = {}) => {
    setBusy(c.id); setError(""); setMsg("");
    try {
      if (action === "delete") await api(`/api/admin/pop/charts/${c.id}`, { method: "DELETE" });
      else await api(`/api/admin/pop/charts/${c.id}`, { method: "POST", body: { action, ...extra } });
      setMsg({ unpublish: t("Graphique dépublié : son lien n’affiche plus rien."), publish: t("Graphique publié de nouveau."),
        refresh: t("Graphique mis à jour avec les totaux d’aujourd’hui."), delete: t("Graphique supprimé, avec ses commentaires et réactions.") }[action]);
      load();
    } catch (e) { setError(e.message); }
    setBusy("");
  };
  const refresh = async c => {
    setBusy(c.id); setError("");
    try { const p = await api("/api/admin/pop/charts/preview", { method: "POST", body: { spec: c.spec } }); setRedo({ c, data: p.data }); }
    catch (e) { setError(e.message); setBusy(""); }
  };
  const pick = o => o?.[lang] || o?.fr || o?.en || o?.ar || "—";
  const fmt = d => new Date(d).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
  if (!list) return error ? <div className="error" role="alert">{error}</div> : <p className="muted small">{t("Chargement…")}</p>;
  return (
    <>
      {redo && <HiddenChart c={redo.c} data={redo.data} onImage={(image, cards) => { const c = redo.c; setRedo(null); act(c, "refresh", { ...(image ? { image } : {}), ...(cards ? { cards } : {}) }); }} />}
      {error && <div className="error" role="alert">{error}</div>}
      {msg && <div className="success" role="status">{msg}</div>}
      {!list.length ? <p className="muted small">{t("Aucun graphique publié. Publiez-en un depuis les statistiques des grandes familles (📤 Publier ce graphique).")}</p> : (
        <div className="pop-table-wrap">
          <table className="table small pop-pub-list">
            <thead><tr><th>{t("Graphique")}</th><th>{t("Publié le")}</th><th>{t("État")}</th><th className="num">{t("Vues")}</th>
              <th className="num" title={t("Réactions")}>👍</th><th className="num">{t("Commentaires")}</th><th className="num">{t("Suggestions")}</th><th></th></tr></thead>
            <tbody>{list.map(c => (
              <tr key={c.id} className={c.status === "published" ? "" : "muted"}>
                <td dir="auto">{c.status === "published" ? <a className="link" href={`/g/${c.id}`} target="_blank" rel="noreferrer">{pick(c.title)}</a> : pick(c.title)}
                  <div className="small muted">{t("{{n}} grande(s) famille(s)", { n: num(c.items) })} · {t("{{n}} personne(s)", { n: num(c.total) })}
                    {c.updatedAt !== c.createdAt && <> · {t("mis à jour le {{d}}", { d: fmt(c.updatedAt) })}</>}</div></td>
                <td>{fmt(c.createdAt)}</td>
                <td>{c.status === "published" ? <span className="badge-ok">{t("Publié")}</span> : <span className="muted">{t("Dépublié")}</span>}</td>
                <td className="num">{num(c.views)}</td><td className="num">{num(c.reactions)}</td><td className="num">{num(c.comments)}</td><td className="num">{num(c.suggestions)}</td>
                <td className="pop-pub-actions">
                  {c.status === "published" && <button type="button" className="link-btn" onClick={() => { navigator.clipboard?.writeText(chartUrl(c.id)); setMsg(t("Lien copié.")); }}>{t("Copier le lien")}</button>}
                  {c.status === "published" && <button type="button" className="link-btn" disabled={!!busy} onClick={() => refresh(c)}>{busy === c.id && redo ? t("Mise à jour…") : t("Mettre à jour")}</button>}
                  {c.status === "published"
                    ? <button type="button" className="link-btn" disabled={!!busy} onClick={() => confirm(t("Dépublier ce graphique ? Son lien n’affichera plus rien (les commentaires sont gardés).")) && act(c, "unpublish")}>{t("Dépublier")}</button>
                    : <button type="button" className="link-btn" disabled={!!busy} onClick={() => act(c, "publish")}>{t("Republier")}</button>}
                  <button type="button" className="link-btn danger" disabled={!!busy} onClick={() => confirm(t("Supprimer ce graphique, ses commentaires, suggestions et réactions ? Cette action est définitive.")) && act(c, "delete")}>{t("Supprimer")}</button>
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </>
  );
}
