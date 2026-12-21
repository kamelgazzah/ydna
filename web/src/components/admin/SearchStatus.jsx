import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { locale } from "../../i18n/index.js";

// V0.8.102 — the state of a search, always shown above its results, so that what is on screen is never ambiguous:
//   typing   : the filters typed are not searched yet (they will be at the pause, or at once with Enter);
//   loading  : the search runs (filters named, time elapsed, « Annuler »);
//   done     : n results FOR these filters, in x s; empty: none for these filters (« Effacer les filtres »);
//   canceled : the search was stopped (the results shown are those of the previous filters, named);
//   error    : the message, « Réessayer » (a too long search says so);
//   pending  : (manual mode) filters changed but not applied: « Appliquer » / « Annuler les modifications », and which
//              results are on screen; counting: the rows are shown, the total is being counted;
//   done from memory (s.cached): « résultat d’il y a x » + « ↻ Actualiser ».
// `label` names the filters (« ahmed » · nom de famille = X …). Read by screen readers (aria-live).
const secs = ms => (ms / 1000).toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const ago = (ms, t) => { const x = Math.round(ms / 1000); return x < 60 ? t("{{n}} s", { n: x }) : t("{{n}} min", { n: Math.round(x / 60) }); };

export default function SearchStatus({ s, onCancel, onRetry, onClear, onApply, onDiscard, onRefresh }) {
  const { t } = useTranslation();
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (s.phase !== "loading" && s.phase !== "counting" && !s.cached) return;
    const id = setInterval(() => setNow(performance.now()), s.cached ? 5000 : 200);
    return () => clearInterval(id);
  }, [s.phase, s.start]);
  const what = s.label ? <bdi className="ss-filters" dir="auto">{s.label}</bdi> : <span className="ss-filters">{t("toutes les personnes")}</span>;
  return (
    <div className={`search-status ss-${s.phase}`} role="status" aria-live="polite" aria-atomic="true">
      {s.phase === "typing" && <><span className="ss-icon" aria-hidden="true">✎</span>
        <span>{t("Saisie… la recherche partira dès que vous marquez une pause (ou Entrée pour la lancer tout de suite).")}</span></>}
      {s.phase === "loading" && <><span className="ss-spin" aria-hidden="true" />
        <span>{t("Recherche en cours :")} {what} <span className="ss-time">· {t("{{s}} s", { s: secs(Math.max(0, now - s.start)) })}</span></span>
        {onCancel && <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Annuler")}</button>}</>}
      {s.phase === "pending" && <><span className="ss-icon ss-pend" aria-hidden="true">✎</span>
        <span className="ss-two"><span>{t("Filtres modifiés, pas encore appliqués :")} {what}</span>
          {s.shownLabel != null && <small className="ss-time">{t("Résultats affichés :")} {s.shownLabel ? <bdi dir="auto">{s.shownLabel}</bdi> : t("toutes les personnes")}
            {s.total != null && <> ({t("{{n}} résultat(s)", { n: Number(s.total).toLocaleString(locale()) })})</>}</small>}</span>
        <span className="ss-acts">
          {onApply && <button type="button" className="btn btn-primary btn-sm" onClick={onApply} title={t("Entrée")}>{t("Appliquer")}</button>}
          {onDiscard && <button type="button" className="btn btn-ghost btn-sm" onClick={onDiscard}>{t("Annuler les modifications")}</button>}</span></>}
      {s.phase === "counting" && <><span className="ss-spin" aria-hidden="true" />
        <span>{t("Lignes affichées pour")} {what} <span className="ss-time">· {t("total en calcul…")} {t("{{s}} s", { s: secs(Math.max(0, now - s.start)) })}</span></span>
        {onCancel && <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Annuler")}</button>}</>}
      {s.phase === "done" && <><span className="ss-icon ss-ok" aria-hidden="true">✓</span>
        <span>{t("{{n}} résultat(s) pour", { n: Number(s.total).toLocaleString(locale()) })} {what} <span className="ss-time">— {s.cached
          ? t("résultat gardé en mémoire, d’il y a {{a}}", { a: ago(Date.now() - s.at, t) }) : t("en {{s}} s", { s: secs(s.ms) })}</span></span>
        {s.cached && onRefresh && <button type="button" className="btn btn-ghost btn-sm" onClick={onRefresh}>↻ {t("Actualiser")}</button>}</>}
      {s.phase === "empty" && <><span className="ss-icon" aria-hidden="true">∅</span>
        <span>{t("Aucun résultat pour")} {what}{s.cached && <span className="ss-time"> — {t("résultat gardé en mémoire, d’il y a {{a}}", { a: ago(Date.now() - s.at, t) })}</span>}</span>
        {s.cached && onRefresh && <button type="button" className="btn btn-ghost btn-sm" onClick={onRefresh}>↻ {t("Actualiser")}</button>}
        {onClear && s.label && <button type="button" className="btn btn-ghost btn-sm" onClick={onClear}>{t("Effacer les filtres")}</button>}</>}
      {s.phase === "canceled" && <><span className="ss-icon" aria-hidden="true">■</span>
        <span>{t("Recherche annulée.")} {s.shownLabel != null && <>{t("Résultats affichés :")} {s.shownLabel ? <bdi className="ss-filters" dir="auto">{s.shownLabel}</bdi> : <span className="ss-filters">{t("toutes les personnes")}</span>}</>}</span>
        {onRetry && <button type="button" className="btn btn-ghost btn-sm" onClick={onRetry}>{t("Relancer")}</button>}</>}
      {s.phase === "error" && <><span className="ss-icon ss-err" aria-hidden="true">!</span>
        <span>{s.message}</span>
        {onRetry && <button type="button" className="btn btn-ghost btn-sm" onClick={onRetry}>{t("Réessayer")}</button>}</>}
    </div>
  );
}
