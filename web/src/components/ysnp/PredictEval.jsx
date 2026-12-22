import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";

// V0.8.123 — « 🧪 Évaluer un prédicteur » from the STR page (administrators): the kits of the current filters (or of a branch
// of the synthesis) are predicted by a chosen version, compared with their recorded haplogroup and the evaluation is saved
// (note /10, date, filters). Results: Administration → Prédiction STR → Évaluations. Server: server/phylo/predictEval.js.
const ROUTER = "*";
const num = n => (n == null ? "—" : Number(n).toLocaleString(locale()));
const STEP = { read: "Lecture des kits et de leur haplogroupe enregistré", predict: "Prédictions", score: "Comparaison et note", save: "Enregistrement", done: "Terminé" };

export default function PredictEval({ filters, branch, onClose }) {
  const { t } = useTranslation();
  const [versions, setVersions] = useState(null);
  const [model, setModel] = useState("");
  const [viaRouter, setViaRouter] = useState(true);
  const [title, setTitle] = useState(branch ? branch : "");
  const [fresh, setFresh] = useState(false);
  const [size, setSize] = useState("");
  const [seed, setSeed] = useState("1");
  const [prev, setPrev] = useState(null);
  const [job, setJob] = useState(null);
  const [error, setError] = useState("");
  const f = { ...filters, ...(branch ? { haplo: branch, kids: "" } : {}) };
  const fKey = JSON.stringify(f);

  useEffect(() => {
    const k = e => { if (e.key === "Escape" && !job?.running) onClose(); };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onClose, job]);
  useEffect(() => {
    api("/api/phylo/predict").then(d => {
      const vs = d.versions.filter(v => !v.stats?.trial || v.status === "draft");
      setVersions(vs);
      const live = vs.filter(v => v.status === "published");
      setModel(String((live.find(v => v.zone === ROUTER) || live[0] || vs[0])?.id || ""));
    }).catch(e => setError(e.message));
    api("/api/phylo/predict/evals/status").then(d => { if (d.job?.running) setJob(d.job); }).catch(() => {});
  }, []);
  const v = versions?.find(x => String(x.id) === model);
  const hasRouter = versions?.some(x => x.zone === ROUTER && x.status === "published");
  const body = { model: Number(model), filters: f, fresh, sample: Number(size) || 0, seed, viaRouter: v?.zone !== ROUTER && hasRouter && viaRouter };
  useEffect(() => {
    if (!model) return;
    let off = false;
    const h = setTimeout(() => api("/api/phylo/predict/evals/preview", { method: "POST", body }).then(d => !off && setPrev(d)).catch(e => !off && setError(e.message)), 250);
    return () => { off = true; clearTimeout(h); };
  }, [model, fresh, size, seed, fKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!job?.running) return;
    const h = setInterval(() => api("/api/phylo/predict/evals/status").then(d => setJob(d.job)).catch(() => {}), 700);
    return () => clearInterval(h);
  }, [job?.running]);
  const run = async () => {
    setError("");
    try { const d = await api("/api/phylo/predict/evals", { method: "POST", body: { ...body, title } }); setJob(d.job); }
    catch (e) { setError(e.message); }
  };
  const share = prev && prev.used ? Math.round((prev.usedBefore / prev.used) * 100) : 0;
  const res = job && !job.running ? job.result?.evaluation : null;
  const label = x => `${x.zone === ROUTER ? t("Aiguillage") : x.zone} v${x.version} — ${x.status === "published" ? t("En service") : x.status === "archived" ? t("Archivée") : t("Brouillon")}`;

  return (
    <>
      <div className="help-backdrop" onClick={() => !job?.running && onClose()} />
      <div className="share-dialog card pev-dialog" role="dialog" aria-modal="true" aria-labelledby="pev-title">
        <div className="share-head">
          <h2 id="pev-title">🧪 {t("Évaluer un prédicteur")}</h2>
          <button type="button" className="help-close" onClick={onClose} disabled={job?.running} aria-label={t("Fermer")}>✕</button>
        </div>
        <p className="muted small">{t("Chaque kit choisi est prédit par la version choisie, puis comparé avec son haplogroupe enregistré (branche où il est placé, sinon haplogroupe écrit). Note sur 10 : exact ou plus fin compatible 1 point, moins précis = niveau prédit ÷ niveau enregistré, indéterminé 0,2, faux 0 ; les kits sans haplogroupe connu ne comptent pas.")}</p>
        {branch && <p className="small">{t("Kits de la branche {{b}} et de ses sous-branches, avec les autres filtres de la page.", { b: branch })}</p>}
        {versions && !versions.length && <p className="error">{t("Aucune version du prédicteur : construisez-en une dans Administration → Prédiction STR.")}</p>}
        {versions?.length > 0 && !res && <div className="pev-form">
          <label>{t("Prédicteur")}
            <select value={model} onChange={e => setModel(e.target.value)} disabled={job?.running}>
              {versions.map(x => <option key={x.id} value={x.id}>{label(x)}</option>)}
            </select></label>
          {v && v.zone !== ROUTER && hasRouter && <label className="check small"><input type="checkbox" checked={viaRouter} onChange={e => setViaRouter(e.target.checked)} disabled={job?.running} />
            {t("Passer par l’aiguillage en service (choix de la zone d’abord)")}</label>}
          <label>{t("Titre (facultatif)")}<input value={title} maxLength={200} onChange={e => setTitle(e.target.value)} disabled={job?.running} /></label>
          <label className="check small"><input type="checkbox" checked={fresh} onChange={e => setFresh(e.target.checked)} disabled={job?.running} />
            {t("Seulement les kits importés après la construction de cette version")}</label>
          <div className="pev-row">
            <label>{t("Échantillon au hasard")}<input type="number" min="0" step="10" value={size} placeholder={t("tous")} onChange={e => setSize(e.target.value)} disabled={job?.running} /></label>
            <label>{t("Graine")}<input value={seed} maxLength={40} onChange={e => setSeed(e.target.value)} disabled={job?.running} title={t("La même graine donne le même échantillon")} /></label>
          </div>
          {prev && <div className="pev-count">
            <p><b>{t("{{n}} kit(s) évalué(s)", { n: num(prev.used) })}</b> <span className="muted small">{t("sur {{n}} choisis par les filtres ; {{f}} importés après la construction de la version", { n: num(prev.selected), f: num(prev.fresh) })}</span></p>
            {share > 0 && <p className="pred-worse small">⚠ {t("{{p}} % de ces kits étaient déjà importés quand la version a été construite : ils ont pu servir à l’apprendre, la note sera trop flatteuse pour eux. La note des seuls kits nouveaux est donnée à part.", { p: share })}</p>}
          </div>}
        </div>}
        {job?.running && <div className="pred-progress">
          <div className="pred-progress-bar" role="progressbar" aria-valuenow={job.pct} aria-valuemin={0} aria-valuemax={100} aria-label={t("Évaluation")}><span style={{ width: `${job.pct}%` }} /></div>
          <p className="small"><b>{job.pct} %</b> · {t(STEP[job.step] || STEP.read)} <span className="muted">· {t("lancée par {{who}}", { who: job.by })}</span></p>
        </div>}
        {job && !job.running && job.error && <p className="error">{job.error}</p>}
        {error && <p className="error">{error}</p>}
        {res && <div className="pev-done">
          <p className="pev-note"><b>{res.note == null ? "—" : String(res.note).replace(".", locale().startsWith("fr") ? "," : ".")}</b> / 10</p>
          <p className="small">{t("{{n}} kits comparés · bonne lignée {{l}} % · erreurs {{e}} % · indéterminés {{u}} %", { n: num(res.summary.compared), l: res.summary.lineage ?? "—", e: res.summary.errors ?? "—", u: res.summary.undetermined ?? "—" })}</p>
          {res.summary.snp > 0 && <p className="small">{t("Kits testés SNP : {{n}}/10 ({{k}} kits)", { n: res.summary.noteSnp, k: res.summary.snp })}</p>}
          <p><Link className="btn btn-primary btn-sm" to={`/admin?eval=${res.id}#prediction`} onClick={onClose}>{t("Voir le détail de l’évaluation")}</Link></p>
        </div>}
        {!res && <div className="share-form">
          <button type="button" className="btn btn-primary pev-run" disabled={!model || job?.running || !prev?.used} onClick={run}>{job?.running ? t("Évaluation en cours…") : t("Lancer l’évaluation")}</button>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={job?.running}>{t("Annuler")}</button>
        </div>}
      </div>
    </>);
}
