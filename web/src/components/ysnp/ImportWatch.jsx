import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";

// V0.8.126 — STR import followed as a job on the server: progress bar (phase, kits n / N, time spent, time left), stop,
// and a banner on every page when the import window was left while the import runs (the job goes on on the server;
// it runs in one transaction: stopped, failed or cut, nothing is written).

const LS = "str.import.job";
export const savedJob = () => { try { return JSON.parse(localStorage.getItem(LS) || "null"); } catch { return null; } };
export const saveJob = j => { try { j ? localStorage.setItem(LS, JSON.stringify(j)) : localStorage.removeItem(LS); } catch { /* private mode */ } window.dispatchEvent(new Event("str-import-job")); };

// the jobs shown by an open import window: the banner then stays hidden
const shown = new Set();
export const showInDialog = (id, on) => { on ? shown.add(id) : shown.delete(id); window.dispatchEvent(new Event("str-import-job")); };

/** follows a job: its state every second while it runs; `lost` = no longer known (server restarted: nothing written) */
export function useImportJob(id) {
  const [job, setJob] = useState(null);
  const [lost, setLost] = useState("");
  useEffect(() => {
    setJob(null); setLost("");
    if (!id) return;
    let live = true, timer = null, fails = 0;
    const poll = async () => {
      try {
        const j = await api(`/api/phylo/str/import-jobs/${encodeURIComponent(id)}`);
        if (!live) return;
        fails = 0; setJob(j);
        if (j.status === "running") timer = setTimeout(poll, 1000);
      } catch (e) {
        if (!live) return;
        if (e.status === 404) { setLost(e.message); return; }
        if (e.status === 401 || e.status === 403) return;                     // signed out: nothing to follow here
        // the server may be restarting or the network cut: try again, slower
        fails++; timer = setTimeout(poll, Math.min(10000, 1000 * 2 ** Math.min(fails, 3)));
      }
    };
    poll();
    return () => { live = false; clearTimeout(timer); };
  }, [id]);
  return { job, lost };
}

const PHASES = {
  queued: "Préparation…", // i18n
  analyse: "Analyse du fichier", // i18n
  write: "Écriture des nouveaux kits", // i18n
  update: "Mise à jour des kits existants", // i18n
  persons: "Liens avec les personnes", // i18n
  commit: "Enregistrement final", // i18n
};
const dur = (ms, t) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? t("{{n}} s", { n: s }) : t("{{m}} min {{s}} s", { m: Math.floor(s / 60), s: s % 60 }); };

/** the bar: % when the number of kits is known, moving bar otherwise (analysis of the file) */
export function ImportProgress({ job, since, label }) {
  const { t } = useTranslation();
  const [, setNow] = useState(0);
  useEffect(() => { const k = setInterval(() => setNow(x => x + 1), 1000); return () => clearInterval(k); }, []);
  const start = useRef(null);
  const nf = n => Number(n || 0).toLocaleString(locale());
  const counted = job && job.total > 0 && ["write", "update", "persons", "commit"].includes(job.phase);
  if (counted && start.current == null) start.current = { at: Date.now(), done: job.done };
  const pct = counted ? Math.min(100, Math.round((100 * job.done) / job.total)) : null;
  const elapsed = job ? job.elapsed : Date.now() - (since || Date.now());
  let left = null;
  if (counted && start.current && job.done > start.current.done && job.done < job.total) {
    const rate = (job.done - start.current.done) / (Date.now() - start.current.at);
    left = (job.total - job.done) / rate;
  }
  const phase = job ? t(PHASES[job.phase] || PHASES.queued) : label;
  return (
    <div className="str-progress" role="status" aria-live="polite">
      <div className="str-progress-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined} aria-label={phase}>
        <span className={pct == null ? "indet" : ""} style={pct == null ? undefined : { width: `${pct}%` }} />
      </div>
      <p className="small">
        <strong>{phase}</strong>
        {pct != null && <> · <bdi dir="ltr">{pct} %</bdi> · {t("{{d}} / {{n}} kits", { d: nf(job.done), n: nf(job.total) })}</>}
        {" · "}{t("depuis {{d}}", { d: dur(elapsed, t) })}
        {left != null && <> · {t("encore environ {{d}}", { d: dur(left, t) })}</>}
        {job?.stopping && <> · <span className="warn-txt">{t("arrêt en cours…")}</span></>}
      </p>
    </div>
  );
}

/** the message at the end (window and banner) */
export function doneText(done, t) {
  const parts = [t("Import terminé : {{c}} membre(s) créé(s), {{u}} complété(s).", { c: done.created ?? 0, u: done.updated ?? 0 })];
  if (done.values != null) parts.push(t("{{n}} valeur(s) enregistrée(s).", { n: done.values }));
  return parts.join(" ");
}

/** banner (bottom of every page) for an import whose window was closed or left while it runs */
export function ImportWatch() {
  const { t } = useTranslation();
  const [saved, setSaved] = useState(savedJob);
  const [, bump] = useState(0);
  useEffect(() => {
    const on = () => { setSaved(savedJob()); bump(x => x + 1); };
    window.addEventListener("str-import-job", on); window.addEventListener("storage", on);
    return () => { window.removeEventListener("str-import-job", on); window.removeEventListener("storage", on); };
  }, []);
  const hidden = !saved || shown.has(saved.id);
  const { job, lost } = useImportJob(hidden ? null : saved?.id);
  if (hidden) return null;
  const close = () => saveJob(null);
  const stop = async () => {
    if (!window.confirm(t("Arrêter l’import ? Rien ne sera écrit."))) return;
    try { await api(`/api/phylo/str/import-jobs/${encodeURIComponent(saved.id)}/cancel`, { method: "POST" }); } catch { /* the next poll tells */ }
  };
  const running = !lost && (!job || job.status === "running");
  return (
    <aside className="card str-watch" role="status" aria-live="polite">
      <p className="str-watch-head"><strong>⇪ {running ? t("Import STR en cours") : t("Import STR")}</strong>
        {saved.file && <bdi className="muted small"> {saved.file}</bdi>}
        {!running && <button type="button" className="help-close" onClick={close} aria-label={t("Fermer")}>✕</button>}</p>
      {running && <>
        <ImportProgress job={job} since={saved.at} label={t("Préparation…")} />
        <p className="small muted">{t("L’import continue sur le serveur même si vous changez de page.")}</p>
        <div className="actions"><button type="button" className="btn btn-ghost btn-sm danger" onClick={stop} disabled={job?.stopping}>{t("Arrêter l’import")}</button></div>
      </>}
      {lost && <p className="error small">{lost}</p>}
      {job?.status === "done" && <p className="ok small">{doneText(job.result || {}, t)}{" "}
        <Link className="link" to={`/haplotypes${job.result?.batch ? `?lot=${job.result.batch}` : ""}`} onClick={close}>{t("Voir dans la page STR")}</Link></p>}
      {job?.status === "done" && job.result?.report && <p className="small">📊 {t("{{a}} nouveau(x) haplotype(s) sur {{c}} kit(s) créé(s) comparé(s).", { a: job.result.report.haplo.novel, c: job.result.report.haplo.compared })}{" "}
        <Link className="link" to={`/haplotypes?rapport=${job.result.batch}`} onClick={close}>{t("Voir le rapport d’import")}</Link></p>}
      {(job?.status === "error" || job?.status === "stopped") && <p className="error small">{t(job.error || "Import arrêté : aucune donnée écrite")}</p>}
    </aside>
  );
}
