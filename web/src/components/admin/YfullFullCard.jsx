// V0.8.135 — Administration → Phylogénie: « 🌍 Inclure YFull complet » (first time) and « Mettre à jour » (later): the whole
// YFull YTree (≈ 70 000 branches) downloaded from GitHub by the server (or the file current_tree.json chosen here), read
// and compared with the tree in the database in the background (preview), then imported after confirmation, in one
// transaction (a stop writes nothing). Changes made by hand are kept. Server: server/phylo/yfullFull.js.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { HelpLink } from "../help/Help.jsx";

const STEP = { start: "Préparation", download: "Téléchargement depuis GitHub", read: "Lecture du fichier", compare: "Comparaison avec l’arbre de la base",
               write: "Écriture des branches et des SNP", positions: "Positions des haplogroupes", done: "Terminé" }; // i18n
const num = n => new Intl.NumberFormat(locale()).format(n ?? 0);
const fmt = d => (d ? new Date(d).toLocaleString(locale(), { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

export default function YfullFullCard({ onDone }) {
  const { t } = useTranslation();
  const [d, setD] = useState(null);
  const [source, setSource] = useState("github");
  const [file, setFile] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const timer = useRef(null);
  const load = () => api("/api/admin/phylo/yfull-full").then(r => { setD(r); if (r.job?.running) watch(); }).catch(e => setError(e.message));
  useEffect(() => { load(); return () => clearTimeout(timer.current); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const watch = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const r = await api("/api/admin/phylo/yfull-full/status");
        setD(x => ({ ...x, job: r.job }));
        if (r.job?.running) watch();
        else if (r.job?.mode === "commit" && r.job.result) { load(); onDone?.(); }
      } catch (e) { setError(e.message); }
    }, 1000);
  };
  const check = async () => {
    setError(""); setBusy(true);
    try {
      const body = { source };
      if (source === "file") {
        if (!file) throw new Error(t("Choisissez le fichier current_tree.json"));
        body.text = await file.text();
        body.filename = file.name;
      }
      const r = await api("/api/admin/phylo/yfull-full/check", { method: "POST", body });
      setD(x => ({ ...x, job: r.job })); watch();
    } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const commit = async () => {
    setError(""); setBusy(true);
    try { const r = await api("/api/admin/phylo/yfull-full/commit", { method: "POST", body: { job: d.job.id } }); setD(x => ({ ...x, job: r.job })); watch(); }
    catch (e) { setError(e.message); }
    setBusy(false);
  };
  const stop = async () => { try { const r = await api("/api/admin/phylo/yfull-full/stop", { method: "POST" }); setD(x => ({ ...x, job: r.job })); } catch (e) { setError(e.message); } };

  const tree = d?.tree, job = d?.job, res = job?.result;
  const previewed = job && !job.running && job.mode === "check" && res;
  const imported = job && !job.running && job.mode === "commit" && res;
  return (
    <div className="card yff-card">
      <h2>🌍 {t("YFull complet")} <HelpLink topic="admin-yfull-complet" /></h2>
      <p className="muted small">{t("L’arbre YFull entier (tous les haplogroupes, de A à T, environ 70 000 branches) devient l’arbre de référence des autres arbres : chaque haplogroupe écrit dans les kits y trouve sa position. Il est modifiable par l’administrateur ; une mise à jour garde toujours les modifications faites à la main. Il ne s’affiche jamais en entier : on le parcourt branche par branche.")}</p>
      {tree
        ? <p className="small yff-state">✓ {t("Importé : version {{v}} · {{n}} branches · {{s}} SNP · {{m}} ajout(s) manuel(s) · le {{d}}", { v: tree.version, n: num(tree.nodes), s: num(tree.snps), m: num(tree.manual), d: fmt(tree.importedAt) })}
            {" · "}<Link className="link-btn" to={`/ysnp/${encodeURIComponent(tree.slug)}`}>{t("Voir l’arbre")}</Link></p>
        : d && <p className="small">{t("Pas encore importé.")}</p>}
      {!job?.running && !previewed && <div className="yff-form">
        <fieldset className="yff-src"><legend className="small">{t("Source")}</legend>
          <label className="check"><input type="radio" name="yff-src" checked={source === "github"} onChange={() => setSource("github")} /> {t("Télécharger depuis GitHub (YFullTeam/YTree, dernière version)")}</label>
          <label className="check"><input type="radio" name="yff-src" checked={source === "file"} onChange={() => setSource("file")} /> {t("Fichier current_tree.json de mon ordinateur")}</label>
          {source === "file" && <input type="file" accept=".json,application/json" onChange={e => setFile(e.target.files?.[0] || null)} />}
        </fieldset>
        <button type="button" className="btn btn-primary btn-sm yff-check" disabled={busy || !d} onClick={check}>
          {tree ? `🔄 ${t("Mettre à jour depuis YFull : aperçu")}` : `🌍 ${t("Inclure YFull complet : aperçu")}`}</button>
      </div>}
      {job?.running && <div className="pred-progress yff-progress">
        <div className="pred-progress-bar" role="progressbar" aria-valuenow={job.pct} aria-valuemin={0} aria-valuemax={100} aria-label={t("YFull complet")}><span style={{ width: `${job.pct}%` }} /></div>
        <p className="small"><b>{job.pct} %</b> · {t(STEP[job.step] || STEP.start)} <span className="muted">· {t("lancé par {{who}}", { who: job.by })}</span>
          {" "}<button type="button" className="btn btn-ghost btn-sm" onClick={stop}>{t("Arrêter")}</button></p>
        <p className="muted small">{t("Vous pouvez quitter cette page : le travail continue sur le serveur.")}</p>
      </div>}
      {job && !job.running && job.error && <p className="error">{t(job.error)}</p>}
      {error && <p className="error">{t(error)}</p>}
      {(previewed || imported) && <div className="yff-res">
        <h3>{imported ? t("Import terminé") : t("Aperçu")} — <bdi dir="ltr">YFull {res.version}</bdi></h3>
        <table className="table small yff-table"><tbody>
          <tr><th>{t("Branches")}</th><td className="num">{num(res.nodes)}</td></tr>
          <tr><th>{t("SNP")}</th><td className="num">{num(res.snps)}</td></tr>
          <tr><th>{t("Nouvelles branches")}</th><td className="num">{num(res.newNodes)}</td></tr>
          {res.exists && <>
            <tr><th>{t("Branches déplacées par YFull")}</th><td className="num">{num(res.moved)}</td></tr>
            <tr><th>{t("Âges modifiés")}</th><td className="num">{num(res.agesChanged)}</td></tr>
            <tr><th>{t("SNP modifiés")}</th><td className="num">{num(res.snpChanged)}</td></tr>
            <tr><th>{t("Absentes de la nouvelle version (gardées, signalées)")}</th><td className="num">{num(res.absent)}</td></tr>
            <tr><th>{t("Gardé tel quel : branches ajoutées, déplacées, SNP ajoutés à la main")}</th><td className="num">{num(res.keptManualNodes)} · {num(res.keptMoved)} · {num(res.keptManualSnps)}</td></tr>
            <tr><th>{t("Branches supprimées à la main, non remises")}</th><td className="num">{num(res.removedCount)}</td></tr>
          </>}
        </tbody></table>
        {res.movedSamples?.length > 0 && <p className="muted small" dir="ltr">{res.movedSamples.join(" · ")}</p>}
        {imported && <p className="success small">{t("Fait en {{s}} s. L’arbre de référence des autres arbres est mis à jour.", { s: Math.round((res.ms || 0) / 1000) })}
          {" "}<Link className="link-btn" to={`/ysnp/${encodeURIComponent(res.slug || d.slug)}`}>{t("Voir l’arbre")}</Link></p>}
        {previewed && <div className="actions">
          <button type="button" className="btn btn-primary btn-sm yff-commit" disabled={busy} onClick={commit}>{tree ? t("Appliquer la mise à jour") : t("Importer cet arbre")}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setD(x => ({ ...x, job: null }))}>{t("Annuler")}</button>
        </div>}
      </div>}
    </div>
  );
}
