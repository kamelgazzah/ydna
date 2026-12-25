import { Fragment, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { locale } from "../../i18n/index.js";
import { parseHaplotype, parseHaplotypeReport } from "../../../../shared/predict.js";
import { BRAND, THEMES, cardSvg, savePng, saveSvg, screenSvg } from "../../lib/predictSvg.js";

// V0.8.118 — result of a haplogroup prediction: the sure path, the probable path below it (never given as sure), a chart
// in three modes (bars / levels / tree, remembered) and the export of a card (SVG or PNG) with the haplotype, the date of
// the prediction and the version of the predictor. Reused by the public page (V0.8.119).
const MODES = [["bars", "Barres"], ["levels", "Étages"], ["tree", "Arbre"]];
const KEY = "pred.mode";

export default function PredictResult({ out, model, input, at }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState(() => { try { return MODES.some(m => m[0] === localStorage.getItem(KEY)) ? localStorage.getItem(KEY) : "bars"; } catch { return "bars"; } });
  const fr = locale().startsWith("fr");
  const pct = p => `${String(Math.round(p * 1000) / 10).replace(".", fr ? "," : ".")} %`;
  const zone = out.model?.zone || model?.zone || "";
  const L = {
    sure: t("sûr"), probable: t("probable"), probableLong: t("probable, sans certitude"), threshold: t("seuil"), thresholdLong: t("seuil pour être sûr"),
    notZone: t("non {{zone}}", { zone }), others: t("autres"), otherBranches: t("autres branches"), zoneOrNot: t("{{zone}} ou non ?", { zone }),
    aria: t("Graphique de la prédiction"),
    which: t("Quel haplogroupe ?"), otherHaplo: t("autre haplogroupe"),
  };
  const minConfidence = model?.params?.minConfidence ?? 0.9;
  const ok = out.status === "ok" && out.inZone;
  // V0.9.3 names typed that the model does not know (« STR12=… »): said, not silently dropped
  const ignored = useMemo(() => (input && typeof input !== "object" ? [...new Set(parseHaplotypeReport(input, model).ignored)] : []), [input, model]);
  const svg = useMemo(() => (ok ? screenSvg(out, { mode, L, pct, minConfidence, theme: THEMES.dark, width: 820 }) : ""),
    [out, mode, ok, minConfidence, t]);                                                                         // eslint-disable-line react-hooks/exhaustive-deps
  const pick = m => { setMode(m); try { localStorage.setItem(KEY, m); } catch { /* private mode */ } };

  const bestName = out.best ? `${out.best.name}${out.best.rest ? " *" : ""}` : "";
  const probableLine = (out.probable || []).length
    ? `${t("Probable, sans certitude :")} ${out.probable.map(x => `${x.name}${x.rest ? " *" : ""}`).join(" › ")} (${pct(out.probable[out.probable.length - 1].cum)})` : "";
  const exportCard = format => {
    const hap = parseHaplotype(input, model);
    const keys = new Set((out.reasons || []).map(r => r.marker));
    const haplotype = (model.markers || []).filter(m => hap[m] != null).map(m => [m, hap[m], keys.has(m)]);
    const when = (at || new Date()).toLocaleString(locale(), { dateStyle: "long", timeStyle: "short" });
    const info = {
      title: t("Prédiction de l’haplogroupe Y à partir des STR"),
      resultLine: `${bestName} — ${t("confiance {{p}}", { p: pct(out.best.cum) })}`,
      probableLine,
      predicted: t("Prédit le {{date}}", { date: when }),
      predictor: (out.model?.via ? t("Prédicteur Y entier v{{w}} puis {{zone}} v{{v}} · modèle du {{date}}", { w: out.model.via.whole ?? "?", zone: model.zone, v: model.version ?? "?", date: model.date || "—" })
        : t("Prédicteur {{zone}} v{{v}} · modèle du {{date}}", { zone: model.zone, v: model.version ?? "?", date: model.date || "—" })) + (model.app ? ` · ${model.app}` : ""),
      haplotypeTitle: t("Haplotype : {{n}} marqueurs comparés (en gras : marqueurs décisifs)", { n: haplotype.length }),
      haplotype,
      rtl: typeof document !== "undefined" && document.documentElement.dir === "rtl",
      notice: [
        t("Prédiction statistique à partir des STR : seul un test SNP confirme une branche."),
        t("Pourcentage = confiance de tout le chemin depuis {{zone}}. * = la branche sans aucune de ses sous-branches connues du modèle.", { zone }),
      ],
    };
    const text = cardSvg(out, { mode, L, pct, minConfidence }, info);
    const day = (at || new Date()).toISOString().slice(0, 10);
    const file = `prediction-${String(out.best.name).replace(/[^A-Za-z0-9-]/g, "")}-${day}.${format}`;
    if (format === "svg") saveSvg(text, file); else savePng(text, file);
  };

  return (
    <div className="pred-out">
      {out.status === "few" ? <p>{t("Trop peu de marqueurs reconnus ({{n}}) : il en faut au moins {{min}}.", { n: out.compared, min: model?.params?.minMarkers })}</p>
        : out.status === "unknown" ? <p>{t("Indéterminé : cet haplotype est loin de tous les kits utilisés par le modèle ({{n}} marqueurs comparés).", { n: out.compared })}</p>
        : out.inZone === false ? <p><b>{t("Non {{zone}}", { zone })}</b> — {t("probabilité {{zone}} : {{p}}", { zone, p: pct(out.pZone) })}</p>
        : <>
            <p><b>{bestName}</b> — {t("confiance {{p}}", { p: pct(out.best.cum) })} · {t("{{n}} marqueurs comparés", { n: out.compared })}</p>
            {out.best.rest && <p className="muted small">{t("* : {{name}}, mais aucune de ses sous-branches connues du modèle.", { name: out.best.name })}</p>}
            <p className="small">{out.path.map((x, i) => <Fragment key={x.id}>{i > 0 && " › "}{x.name} <small className="muted">{pct(x.p)}</small></Fragment>)}</p>
            {probableLine && <p className="small pred-probable">{probableLine}</p>}
            {!probableLine && out.alternatives.length > 0 && <p className="small">{t("Ensuite, sans certitude :")} {out.alternatives.map(a => `${a.name}${a.rest ? " *" : ""} ${pct(a.p)}`).join(" · ")}</p>}
          </>}
      {out.reasons?.length > 0 && <p className="muted small">{t("Marqueurs décisifs :")} {out.reasons.map(r => `${r.marker}=${r.value}`).join(", ")}</p>}
      {ignored.length > 0 && <p className="muted small pred-ignored">{t("Marqueurs non reconnus, ignorés : {{list}}", { list: ignored.slice(0, 12).join(", ") + (ignored.length > 12 ? " …" : "") })}</p>}
      {ok && (
        <>
          <div className="pred-modes" role="group" aria-label={t("Mode du graphique")}>
            {MODES.map(([m, label]) => <button key={m} type="button" className={`btn btn-sm ${mode === m ? "btn-primary" : "btn-ghost"}`} aria-pressed={mode === m} onClick={() => pick(m)}>{t(label)}</button>)}
            <span className="pred-export">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => exportCard("svg")} title={t("Fiche avec l’haplotype, la prédiction, la date et la version du prédicteur")}>⬇ SVG</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => exportCard("png")}>⬇ PNG</button>
            </span>
          </div>
          <div className="pred-chart" dangerouslySetInnerHTML={{ __html: svg }} />
          <p className="muted small">{t("Graphique : confiance de tout le chemin depuis {{zone}} ; hachuré = probable, sans certitude.", { zone })} {BRAND.name} {BRAND.by}</p>
        </>
      )}
    </div>
  );
}
