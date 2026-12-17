import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { locale } from "../i18n/index.js";
import { exportView, SURFACE } from "../lib/treeviz.js";
import { ClanChart, MEASURES, CHART_TYPES, measureOf, showMeasure, topView, topsOf } from "../components/admin/ClanCharts.jsx";
import SocialBox from "../components/SocialBox.jsx";

// V0.8.74 — public page of a published chart of the wider families (/g/<id>, no account): title, introduction,
// chart, values, composition, source; image download, sharing, reactions, comments and suggestions (SocialBox).
// Totals only, as frozen at publication (server/site/charts.js). Read in French, English or Arabic (?lang=…).
const LANGS = ["fr", "en", "ar"];
const num = n => Number(n || 0).toLocaleString(locale());

export default function ChartPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const { t, i18n } = useTranslation();
  const [c, setC] = useState(null);
  const [gone, setGone] = useState(false);
  const [shown, setShown] = useState(null);   // V0.8.77: details shown or hidden by the visitor (null = as published)
  const svgRef = useRef(null);
  useEffect(() => {
    const l = params.get("lang");
    if (LANGS.includes(l) && i18n.language !== l) i18n.changeLanguage(l);
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { api(`/api/charts/${encodeURIComponent(id)}`).then(setC).catch(() => setGone(true)); }, [id]);
  const lang = LANGS.includes(i18n.language) ? i18n.language : "fr";
  const pick = o => o?.[lang] || o?.fr || o?.en || o?.ar || "";
  useEffect(() => { if (c) document.title = `${pick(c.title)} · SmartDNA`; }, [c, lang]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (gone) return (
    <div className="card chart-page"><h1>{t("Graphique indisponible")}</h1>
      <p>{t("Ce graphique n’est plus publié, ou le lien est incorrect.")}</p><p><Link className="link" to="/">SmartDNA</Link></p></div>
  );
  if (!c) return <p className="muted">{t("Chargement…")}</p>;
  // V0.8.87: the visitor chooses the top and the type of chart (?top=…&type=…, so a copied link shows the same view)
  const tops = topsOf(c.data, c.spec), typeKeys = CHART_TYPES.map(([k]) => k);
  const top = tops.includes(Number(params.get("top"))) ? Number(params.get("top")) : (tops.includes(c.spec.top) ? c.spec.top : tops[tops.length - 1]);
  const type = typeKeys.includes(params.get("type")) ? params.get("type") : c.spec.type;
  const choose = (k, v) => { const p = new URLSearchParams(params); p.set(k, String(v)); setParams(p, { replace: true }); };
  const spec = { ...c.spec, type }, data = topView(c.data, top), title = pick(c.title), intro = pick(c.intro);
  const details = shown ?? !!spec.details;
  const byFamily = data.group === "family";
  const mLabel = t(MEASURES.find(([k]) => k === spec.measure)?.[1] || "Nombre de personnes");
  const q = new URLSearchParams([...(lang !== "fr" ? [["lang", lang]] : []), ...(top !== c.spec.top ? [["top", top]] : []), ...(type !== c.spec.type ? [["type", type]] : [])]).toString();
  const url = `${location.origin}/g/${c.id}${q ? `?${q}` : ""}`;
  const fmt = d => new Date(d).toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" });
  const name = (ar, lat) => (spec.script === "lat" && lat) || ar;
  const byClan = new Map();
  for (const p of data.parts || []) { if (!byClan.has(p.clan)) byClan.set(p.clan, []); byClan.get(p.clan).push(p); }
  return (
    <article className="card chart-page" dir={lang === "ar" ? "rtl" : "ltr"} lang={lang}>
      <div className="chart-langs" role="group" aria-label={t("Langue")}>
        {LANGS.map(l => <button key={l} type="button" className={lang === l ? "chip on" : "chip"} aria-pressed={lang === l} onClick={() => i18n.changeLanguage(l)}>
          {{ fr: "Français", en: "English", ar: "العربية" }[l]}</button>)}
      </div>
      <h1 dir="auto">{title}</h1>
      <div className="chart-view-opts">
        {tops.length > 1 && <label className="small">{t("Top")}
          <select value={top} onChange={e => choose("top", e.target.value)}>{tops.map(n => <option key={n} value={n}>{t("Top {{n}}", { n })}</option>)}</select></label>}
        <label className="small">{t("Graphique")}
          <select value={type} onChange={e => choose("type", e.target.value)}>{CHART_TYPES.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select></label>
      </div>
      <ClanChart data={data} measure={spec.measure} script={spec.script} type={spec.type} color={spec.color} relief={spec.relief} intro={intro} svgRef={svgRef} label={title} details={details} tile={spec.tile} tileValue={spec.tileValue} tileLayout={spec.tileLayout} tileStrips={spec.tileStrips} tileFit={!!spec.tileFit} tileList={spec.tileList} />
      <div className="actions">
        <button type="button" className="btn btn-ghost btn-sm" aria-pressed={details} onClick={() => setShown(!details)}>
          {details ? t("Masquer les détails") : t("Afficher les détails")}{data.group !== "family" && <span className="muted"> ({t("noms de famille et %")})</span>}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => exportView(svgRef.current, `smartdna-graphique-${c.id}.png`, "png", SURFACE, null, title)}>{t("Télécharger l’image")}</button>
      </div>
      <details className="chart-values">
        <summary>{t("Voir les valeurs")}</summary>
        <div className="pop-table-wrap">
          <table className="table small">
            <thead><tr><th className="num">#</th><th>{byFamily ? t("Nom de famille") : t("Grande famille")}</th><th className="num">{t("Personnes")}</th>
              {spec.measure !== "n" && <th className="num">{mLabel}</th>}</tr></thead>
            <tbody>
              {data.items.map((x, i) => (
                <tr key={x.clan}><td className="num muted">{i + 1}</td><td dir="auto">{name(x.clan, x.clanLat)}{spec.script !== "lat" && x.clanLat && <div className="pop-lat" dir="ltr">{x.clanLat}</div>}</td>
                  <td className="num">{num(x.n)}</td>{spec.measure !== "n" && <td className="num">{showMeasure(measureOf(x.n, data.total, spec.measure), spec.measure)}</td>}</tr>
              ))}
              <tr className="muted"><td></td><td>{t("Autres")}</td><td className="num">{num(data.rest)}</td>
                {spec.measure !== "n" && <td className="num">{showMeasure(measureOf(data.rest, data.total, spec.measure), spec.measure)}</td>}</tr>
              <tr className="pop-stats-total"><td></td><td>{t("Total")}</td><td className="num">{num(data.total)}</td>{spec.measure !== "n" && <td></td>}</tr>
            </tbody>
          </table>
        </div>
      </details>
      {byClan.size > 0 && (
        <details className="chart-values">
          <summary>{t("Composition des grandes familles")}</summary>
          <ol className="pop-parts-list">
            {data.items.map(x => (
              <li key={x.clan}><b dir="auto">{name(x.clan, x.clanLat)}</b> <span className="small muted">· {t("{{n}} personne(s)", { n: num(x.n) })}</span>
                <ul className="small">{(byClan.get(x.clan) || []).map((p, k) => (
                  <li key={k} dir="auto">{p.others ? t("Autres noms (moins de 5 personnes chacun)") : name(p.family, p.familyLat)} : {num(p.n)} ({showMeasure((p.n * 100) / (x.n || 1), "pct")})</li>
                ))}</ul></li>
            ))}
          </ol>
        </details>
      )}
      <p className="small muted">{t("Source : liste de population, totaux seulement ; les grandes familles et les noms de famille de moins de 5 personnes sont comptés dans « Autres ». Publié le {{d}}.", { d: fmt(c.createdAt) })}
        {c.updatedAt !== c.createdAt && <> {t("Mis à jour le {{d}}.", { d: fmt(c.updatedAt) })}</>} {t("Généré par SmartDNA · Kamel El Gazzah.")}</p>
      <SocialBox page={`g-${c.id}`} lang={lang} title={title} url={url} />
    </article>
  );
}
