// V0.8.138 — Administration → Phylogénie: « 🧭 Arbre FTDNA »: one tree « ftdna » built from the FamilyTreeDNA branches read,
// without any tree of the app to compare with. A scan from a FTDNA branch (name or address; same rules as the scan of
// V0.8.137) updates it at its end; « Aperçu » shows what an update would change, « Mettre à jour » applies it (changes made
// by hand kept, branches FTDNA no longer has flagged). Server: server/phylo/ftdnaTree.js, server/phylo/ftdnaScan.js.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { HelpLink } from "../help/Help.jsx";
import { Read, Progress, Built } from "../ysnp/FtdnaScan.jsx";

const STEP = { start: "Préparation", read: "Lecture des branches FTDNA", compare: "Comparaison avec l’arbre de la base",
               write: "Écriture des branches et des SNP", positions: "Positions des haplogroupes", done: "Terminé" }; // i18n
const STATUS = { running: "en cours", done: "terminé", limit: "limite atteinte (reprendre pour continuer)", stopped: "arrêté", refused: "refusé par FTDNA", error: "erreur", interrupted: "interrompu (redémarrage du serveur)" };
const num = n => new Intl.NumberFormat(locale()).format(n ?? 0);
const fmt = d => (d ? new Date(d).toLocaleString(locale(), { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

export default function FtdnaTreeCard({ onDone }) {
  const { t } = useTranslation();
  const [d, setD] = useState(null);
  const [scan, setScan] = useState(null);         // the FTDNA scan running or last run
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const timer = useRef(null), scanTimer = useRef(null);
  const load = () => api("/api/admin/phylo/ftdna-tree").then(r => { setD(r); if (r.job?.running) watch(); return r; }).catch(e => setError(e.message));
  useEffect(() => {
    load();
    api("/api/admin/phylo/ftdna/status").then(r => { if (r.job?.running) { setScan(r.job); watchScan(); } }).catch(() => {});
    return () => { clearTimeout(timer.current); clearTimeout(scanTimer.current); };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const watch = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const r = await api("/api/admin/phylo/ftdna-tree/status");
        setD(x => ({ ...x, job: r.job }));
        if (r.job?.running) watch();
        else if (r.job?.mode === "commit" && r.job.result) { load(); onDone?.(); }
      } catch (e) { setError(e.message); }
    }, 1000);
  };
  const watchScan = () => {
    clearTimeout(scanTimer.current);
    scanTimer.current = setTimeout(async () => {
      try {
        const r = await api("/api/admin/phylo/ftdna/status");
        setScan(r.job);
        if (r.job?.running) watchScan();
        else { load(); if (r.job?.built && !r.job.built.error) onDone?.(); }
      } catch (e) { setError(e.message); }
    }, 1500);
  };
  const run = async mode => {
    setError(""); setBusy(true);
    try { const r = await api(`/api/admin/phylo/ftdna-tree/${mode}`, { method: "POST", body: {} }); setD(x => ({ ...x, job: r.job })); watch(); }
    catch (e) { setError(e.message); }
    setBusy(false);
  };

  const tree = d?.tree, cache = d?.cache, job = d?.job, res = job?.result;
  const scanning = !!scan?.running;
  const previewed = job && !job.running && job.mode === "check" && res;
  const updated = job && !job.running && job.mode === "commit" && res && !job.auto;
  return (
    <div className="card fxt-card">
      <h2>🧭 {t("Arbre FTDNA")} <HelpLink topic="ysnp-ftdna" section={5} /></h2>
      <p className="muted small">{t("Un seul arbre « ftdna », construit avec les branches lues chez FamilyTreeDNA : chaque balayage ajoute ou met à jour les branches lues sous sa branche de départ, rattachées à la racine de FTDNA par leurs ancêtres. Aucun arbre YFull n’est nécessaire. Les modifications faites à la main sont gardées ; une branche que FTDNA n’a plus est signalée, jamais supprimée. Lu par l’administrateur et les contributeurs, modifié par l’administrateur ; L’arbre de référence (FTDNA ou YFull) se choisit dans « Arbre de référence ».")}</p>
      {tree
        ? <p className="small fxt-state">✓ {t("Arbre FTDNA {{v}} · {{n}} branches · {{s}} SNP · {{m}} ajout(s) manuel(s) · {{a}} absente(s) de FTDNA · mis à jour le {{d}}",
            { v: tree.version || "?", n: num(tree.nodes), s: num(tree.snps), m: num(tree.manual), a: num(tree.absent), d: fmt(tree.importedAt) })}
            {" · "}<Link className="link-btn" to={`/ysnp/${encodeURIComponent(tree.slug)}`}>{t("Voir l’arbre")}</Link></p>
        : d && <p className="small">{t("Pas encore créé.")}</p>}
      {cache && <p className="muted small">{t("Branches FTDNA lues : {{n}} · introuvables : {{m}} · dernière lecture : {{d}}", { n: num(cache.read), m: num(cache.missing), d: fmt(cache.lastRead) })}</p>}

      {scanning && <Progress job={scan} admin />}
      {!scanning && <Built job={scan} />}
      {!scanning && !job?.running && (open
        ? <div className="fxt-read"><Read slug={null} at={null} node={null} busy={scanning} onStarted={j => { setScan(j); setOpen(false); watchScan(); }} />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>{t("Fermer")}</button></div>
        : <div className="actions">
            <button type="button" className="btn btn-primary btn-sm fxt-open" onClick={() => setOpen(true)}>🧭 {t("Balayer FTDNA depuis une branche")}</button>
            <button type="button" className="btn btn-ghost btn-sm fxt-check" disabled={busy || !cache?.read} onClick={() => run("check")}>{t("Aperçu de la mise à jour")}</button>
          </div>)}

      {job?.running && <p className="small fxt-progress" role="status">⏳ {t(STEP[job.step] || STEP.start)} <span className="muted">· {t("lancé par {{who}}", { who: job.by })}</span></p>}
      {job && !job.running && job.error && <p className="error">{t(job.error)}</p>}
      {error && <p className="error">{t(error)}</p>}
      {(previewed || updated) && <div className="fxt-res">
        <h3>{updated ? t("Mise à jour terminée") : t("Aperçu")} — <bdi dir="ltr">FTDNA {res.version || ""}</bdi></h3>
        <table className="table small fxt-table"><tbody>
          <tr><th>{t("Racine")}</th><td><bdi dir="ltr">{res.root}</bdi></td></tr>
          <tr><th>{t("Branches")}</th><td className="num">{num(res.nodes)}</td></tr>
          <tr><th>{t("dont ancêtres pas encore lus (sans SNP)")}</th><td className="num">{num(res.stubs)}</td></tr>
          <tr><th>{t("SNP")}</th><td className="num">{num(res.snps)}</td></tr>
          <tr><th>{t("Nouvelles branches")}</th><td className="num">{num(res.newNodes)}</td></tr>
          {res.exists && <>
            <tr><th>{t("Branches déplacées par FTDNA")}</th><td className="num">{num(res.moved)}</td></tr>
            <tr><th>{t("Âges modifiés")}</th><td className="num">{num(res.agesChanged)}</td></tr>
            <tr><th>{t("SNP modifiés")}</th><td className="num">{num(res.snpChanged)}</td></tr>
            <tr><th>{t("Absentes de FTDNA (gardées, signalées)")}</th><td className="num">{num(res.absent)}</td></tr>
            <tr><th>{t("Gardé tel quel : branches ajoutées, déplacées, SNP ajoutés à la main")}</th><td className="num">{num(res.keptManualNodes)} · {num(res.keptMoved)} · {num(res.keptManualSnps)}</td></tr>
          </>}
          {res.detached > 0 && <tr><th>{t("Branches non rattachées à la racine (laissées de côté)")}</th><td className="num">{num(res.detached)}</td></tr>}
        </tbody></table>
        {res.warnings?.length > 0 && <details className="small"><summary>{t("Avertissements : {{n}}", { n: num(res.warningCount) })}</summary>
          <ul dir="ltr">{res.warnings.map(w => <li key={w}>{w}</li>)}</ul></details>}
        {updated && <p className="success small">{t("Fait en {{s}} s.", { s: Math.round((res.ms || 0) / 1000) })}
          {" "}<Link className="link-btn" to={`/ysnp/${encodeURIComponent(res.slug || d.slug)}`}>{t("Voir l’arbre")}</Link></p>}
        {previewed && <div className="actions">
          <button type="button" className="btn btn-primary btn-sm fxt-commit" disabled={busy} onClick={() => run("commit")}>{tree ? t("Appliquer la mise à jour") : t("Créer l’arbre FTDNA")}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setD(x => ({ ...x, job: null }))}>{t("Annuler")}</button>
        </div>}
      </div>}

      {d?.scans?.length > 0 && <details className="fx-scans">
        <summary>{t("Derniers balayages FTDNA")} ({d.scans.length})</summary>
        <div className="table-scroll"><table className="table small"><tbody>{d.scans.map(s => (
          <tr key={s.id}><td>{fmt(s.startedAt)}</td><td><bdi dir="ltr">{s.start}</bdi>{s.tree && <span className="muted"> · {t("arbre {{s}}", { s: s.tree })}</span>}</td>
            <td>{t(STATUS[s.status] || s.status)}{s.error && <span className="error"> — {s.error}</span>}</td>
            <td className="num">{t("{{f}} lues · {{r}} réutilisées", { f: num(s.fetched), r: num(s.reused) })}</td>
            <td>{s.build ? "🧭" : ""}</td><td>{s.version}</td></tr>))}</tbody></table></div>
      </details>}
    </div>
  );
}
