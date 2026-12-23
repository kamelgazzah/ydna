import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { lang as uiLang } from "../../i18n/index.js";
import { coverageHtml, printCoverage, COVERAGE_CSS, DOC_LANGS } from "../../../../shared/predictDoc.js";

// V0.8.136 — the coverage document of a version of the predictor: the data used, the haplogroups covered and the depth of
// each, the limits, the hand-over to a specialised model and what changed since the version before (shared/predictDoc.js,
// the same drawing as on the public site). Opened from Administration → Prédiction STR (📄 on each version) and from
// « Essayer » under a result. Props: id (version) or coverage (already loaded), onClose.
const NAMES = { fr: "Français", en: "English", ar: "العربية", zh: "中文", tr: "Türkçe" };

export default function CoverageDoc({ id, coverage: given, onClose }) {
  const { t } = useTranslation();
  const [lang, setLang] = useState(() => (DOC_LANGS.includes(uiLang()) ? uiLang() : "fr"));
  const [d, setD] = useState(given ? { coverage: given, rebuilt: false } : null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (given || !id) return undefined;
    let off = false;
    fetch(`/api/phylo/predict/${id}/coverage`, { credentials: "include" })
      .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.statusText); return j; })
      .then(j => { if (!off) setD(j); }).catch(x => { if (!off) setError(x.message); });
    return () => { off = true; };
  }, [id, given]);
  useEffect(() => {
    const k = x => { if (x.key === "Escape") onClose(); };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onClose]);
  const html = useMemo(() => (d ? coverageHtml(d.coverage, { lang, rebuilt: d.rebuilt }) : ""), [d, lang]);
  return (
    <>
      <div className="help-backdrop" onClick={onClose} />
      <div className="share-dialog card method-dialog pcov-dialog" role="dialog" aria-modal="true" aria-labelledby="pcov-title">
        <style>{COVERAGE_CSS}</style>
        <div className="share-head">
          <h2 id="pcov-title">📄 {t("Couverture du modèle")}</h2>
          <div className="pred-row">
            <div className="seg" role="group" aria-label={t("Langue du document")}>
              {DOC_LANGS.map(l => <button key={l} type="button" className={`seg-btn${l === lang ? ` active` : ``}`} aria-pressed={l === lang} onClick={() => setLang(l)}>{NAMES[l]}</button>)}
            </div>
            {d && <button type="button" className="btn btn-ghost btn-sm" onClick={() => printCoverage(d.coverage, { lang, rebuilt: d.rebuilt })}>🖨 {t("Imprimer / PDF")}</button>}
            <button type="button" className="help-close" onClick={onClose} aria-label={t("Fermer")}>✕</button>
          </div>
        </div>
        {error && <p className="error small">{error}</p>}
        {!d && !error && <p className="muted small">{t("Chargement…")}</p>}
        {d && <div className="pcov-body" dangerouslySetInnerHTML={{ __html: html }} />}
      </div>
    </>);
}
