import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { renderMarkdown } from "../../lib/markdown.js";

// V0.8.130 — the method document of the predictor (base of a future paper), French or English, administrators only:
// Administration → Prédiction STR → 📄 Document de méthode (direct link /admin?method=fr#prediction or method=en).
export const METHOD_LANGS = ["fr", "en"];

export default function MethodDoc({ lang: first, onClose }) {
  const { t } = useTranslation();
  const [lang, setLang] = useState(METHOD_LANGS.includes(first) ? first : "fr");
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let off = false;
    setD(null); setError("");
    fetch(`/api/phylo/predict/method?lang=${lang}`).then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.statusText); return j; })
      .then(j => { if (!off) setD(j); }).catch(x => { if (!off) setError(x.message); });
    const u = new URL(window.location.href); u.searchParams.set("method", lang); window.history.replaceState(null, "", u);
    return () => { off = true; };
  }, [lang]);
  const close = () => { const u = new URL(window.location.href); u.searchParams.delete("method"); window.history.replaceState(null, "", u); onClose(); };
  useEffect(() => {
    const k = x => { if (x.key === "Escape") close(); };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  });
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([d.markdown], { type: "text/markdown;charset=utf-8" }));
    a.download = d.file; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  return (
    <>
      <div className="help-backdrop" onClick={close} />
      <div className="share-dialog card method-dialog" role="dialog" aria-modal="true" aria-labelledby="method-title">
        <div className="share-head">
          <h2 id="method-title">📄 {t("Document de méthode")}</h2>
          <div className="pred-row">
            <div className="seg" role="group" aria-label={t("Langue du document")}>
              {METHOD_LANGS.map(l => <button key={l} type="button" className={`seg-btn${l === lang ? ` active` : ``}`} aria-pressed={l === lang} onClick={() => setLang(l)}>{l === "fr" ? `Français` : `English`}</button>)}
            </div>
            {d && <button type="button" className="btn btn-ghost btn-sm" onClick={download}>⤓ {t("Télécharger (.md)")}</button>}
            <button type="button" className="help-close" onClick={close} aria-label={t("Fermer")}>✕</button>
          </div>
        </div>
        <p className="small muted">{t("Méthode de prédiction et d’évaluation rédigée pour un futur article scientifique. Réservé aux administrateurs.")}</p>
        {error && <p className="error small">{error}</p>}
        {!d && !error && <p className="muted small">{t("Chargement…")}</p>}
        {d && <article className="method-doc help-sec" lang={lang} dir="ltr" dangerouslySetInnerHTML={{ __html: renderMarkdown(d.markdown) }} />}
      </div>
    </>);
}
