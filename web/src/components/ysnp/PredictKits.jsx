// V0.8.134 — predicted haplogroup of STR kits (page 🧬 STR): the dialog « 🔮 Prédire l’haplogroupe » (administrator: a project,
// the branches where its kits still are far from the final branches of the tree, options, run in the background), the cell
// of the column « Haplogroupe prédit » and the bar « Adopter la prédiction » for the ticked kits (logged, undoable).
// Server: server/phylo/predictKits.js. The haplogroup written is never changed; adopting moves the kit to the predicted branch.
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { HelpLink } from "../help/Help.jsx";

export const PRED_OPTS = [
  ["", "Toutes (prédiction)"], // i18n
  ["done", "Avec une prédiction"], // i18n
  ["todo", "Sans prédiction"], // i18n
  ["finer", "Prédiction plus précise que la position"], // i18n
  ["same", "Prédiction identique à la position"], // i18n
  ["coarser", "Prédiction moins précise que la position"], // i18n
  ["conflict", "Prédiction contraire à la position"], // i18n
  ["new", "Prédiction d’un kit sans position"], // i18n
  ["outside", "Prédits hors des zones"], // i18n
  ["fail", "Prédiction impossible"], // i18n
  ["stale", "Prédiction périmée"], // i18n
  ["adopted", "Prédiction adoptée"], // i18n
];
const REL = {
  finer: ["✓", "affine la position", "ok"], // i18n
  same: ["=", "identique à la position", "same"], // i18n
  coarser: ["↑", "moins précise que la position", "same"], // i18n
  conflict: ["✗", "contraire à la position : à vérifier", "bad"], // i18n
  new: ["＋", "le kit n’avait pas de position", "ok"], // i18n
  gone: ["?", "branche prédite supprimée depuis", "bad"], // i18n
};
const FAIL = { outside: "Hors des zones prédites", few: "Trop peu de marqueurs", unknown: "Haplotype inhabituel : pas de prédiction", none: "Aucun modèle" }; // i18n
const pctOf = p => (p == null ? "" : `${Math.round(p * 1000) / 10} %`);
const adoptable = x => x.predicted?.status === "ok" && !x.predicted.stale && !x.adopted && ["finer", "new"].includes(x.predicted.rel);

/** the cell of the column « Haplogroupe prédit » */
export function PredCell({ x, admin, onChanged }) {
  const { t } = useTranslation();
  const [msg, setMsg] = useState(null);
  const p = x.predicted;
  if (!p) return <span className="muted">—</span>;
  const adopt = async () => {
    if (p.rel === "conflict" && !window.confirm(t("La prédiction {{p}} est contraire à la position actuelle du kit. L’adopter quand même ?", { p: p.name }))) return;
    try {
      const r = await api("/api/phylo/kit-predictions/adopt", { method: "POST", body: { ids: [x.id] } });
      if (!r.adopted) setMsg({ error: r.skipped?.[0]?.why ? t(r.skipped[0].why) : "—" });
      else { setMsg({ op: r.op }); onChanged(); }
    } catch (e) { setMsg({ error: e.message }); }
  };
  const undo = async () => { try { await api(`/api/phylo/kit-predictions/undo/${msg.op}`, { method: "POST" }); setMsg(null); onChanged(); } catch (e) { setMsg({ error: e.message }); } };
  const rel = REL[p.rel];
  return (
    <span className="hpg-pred">
      {p.status === "ok"
        ? <>{p.tree && p.nodeId ? <Link className="link" to={`/ysnp/${p.tree}?n=${p.nodeId}`} target="_blank" rel="noopener"><bdi dir="ltr">{p.name}</bdi></Link> : <bdi dir="ltr">{p.name}</bdi>}
            {" "}<small className="muted">{pctOf(p.p)}</small>
            {rel && <span className={`hpg-pred-rel ${rel[2]}`} title={t(rel[1])}> {rel[0]}</span>}
            {p.probable && <small className="muted hpg-pred-prob" title={t("Chemin probable, jamais donné pour sûr")}> → {t("probablement")} <bdi dir="ltr">{p.probable}</bdi></small>}</>
        : <span className="muted">{t(FAIL[p.status] || p.status)}</span>}
      {p.stale && <span className="hpg-pred-stale" title={t("Les valeurs STR du kit ou le modèle en service ont changé depuis cette prédiction")}> · {t("périmée")}</span>}
      {x.adopted && <span className="hpg-pred-adopted"> · {t("adoptée")}</span>}
      {admin && p.status === "ok" && !p.stale && !x.adopted && ["finer", "new", "conflict"].includes(p.rel) && !msg?.op &&
        <> <button type="button" className="link-btn hpg-pred-adopt" onClick={adopt} title={t("Ranger le kit sur la branche prédite (origine « Prédit (STR) ») ; l’haplogroupe écrit ne change pas")}>{t("Adopter")}</button></>}
      {msg?.op && <span className="ok"> {t("Adoptée")} · <button type="button" className="link-btn" onClick={undo}>↶ {t("Annuler")}</button></span>}
      {msg?.error && <span className="error"> {t(msg.error)}</span>}
    </span>);
}

/** the bar shown with the filter « prédiction »: tick the kits of the page whose prediction refines their position, adopt */
export function AdoptBar({ rows, sel, setSel, onDone }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState("");
  const ok = rows.filter(adoptable);
  const all = ok.length > 0 && ok.every(r => sel.has(r.id));
  const tick = () => setSel(s => { const o = new Set(s); for (const r of ok) all ? o.delete(r.id) : o.add(r.id); return o; });
  const go = async () => {
    setBusy(true); setError("");
    try { const r = await api("/api/phylo/kit-predictions/adopt", { method: "POST", body: { ids: [...sel] } }); setMsg(r); onDone(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const undo = async () => { setError(""); try { await api(`/api/phylo/kit-predictions/undo/${msg.op}`, { method: "POST" }); setMsg(null); onDone(); } catch (e) { setError(e.message); } };
  const why = msg?.skipped?.length ? [...new Set(msg.skipped.map(s => t(s.why)))].join(" · ") : "";
  return (
    <div className="hpg-joinbar hpg-adoptbar small" role="group" aria-label={t("Adopter la prédiction")}>
      <span className="muted">{t("Cochez les kits dont la prédiction affine la position, puis :")}</span>
      <label className="check"><input type="checkbox" checked={all} onChange={tick} disabled={!ok.length} /> {t("Tout cocher (prédictions qui affinent, cette page)")}</label>
      <button type="button" className="btn btn-primary btn-sm" disabled={!sel.size || busy} onClick={go}>🔮 {t("Adopter la prédiction ({{n}})", { n: sel.size })}</button>
      {msg && <span className="ok"> {t("{{n}} kit(s) rangé(s) sur la branche prédite", { n: msg.adopted })}
        {msg.skipped?.length > 0 && <span className="muted" title={why}> · {t("{{n}} laissé(s) : {{why}}", { n: msg.skipped.length, why })}</span>}
        {msg.op && <> · <button type="button" className="link-btn" onClick={undo}>↶ {t("Annuler")}</button></>}</span>}
      {error && <span className="error"> {t(error)}</span>}
    </div>);
}

const STEP = { start: "Préparation", read: "Lecture des kits", predict: "Prédiction", save: "Enregistrement", done: "Terminé" }; // i18n
const APART = [["unknown", "Haplogroupe inconnu de l’arbre"], ["none", "Sans haplogroupe"], ["upstream", "Au-dessus de la racine de l’arbre"], ["other", "Placés dans un autre arbre"]]; // i18n: the labels exist

/** the dialog « 🔮 Prédire l’haplogroupe » (administrator) */
export default function PredictKits({ project: project0, onClose, onShow }) {
  const { t } = useTranslation();
  const num = x => Number(x || 0).toLocaleString(locale());
  const [meta, setMeta] = useState(null);
  const [project, setProject] = useState(project0 || "");
  const [on, setOn] = useState("");
  const [d, setD] = useState(null);
  const [min, setMin] = useState(3);
  const [picks, setPicks] = useState(() => new Set());
  const [apart, setApart] = useState({ unknown: true, none: false, upstream: false, other: false });
  const [skipSnp, setSkipSnp] = useState(true);
  const [redo, setRedo] = useState(false);
  const [job, setJob] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api("/api/phylo/subgroups/meta").then(setMeta).catch(e => setError(e.message));
    api("/api/phylo/kit-predictions/status").then(r => { if (r.job?.running) setJob(r.job); }).catch(() => {});
  }, []);
  useEffect(() => {
    const k = e => { if (e.key === "Escape" && !job?.running) onClose(); };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onClose, job]);
  useEffect(() => {
    if (!project) { setD(null); return; }
    let live = true;
    setError("");
    api(`/api/phylo/kit-predictions/candidates?project=${encodeURIComponent(project)}${on ? `&on=${encodeURIComponent(on)}` : ""}`)
      .then(r => { if (live) setD(r); }).catch(e => { if (live) { setError(e.message); setD(null); } });
    return () => { live = false; };
  }, [project, on]);
  useEffect(() => { if (d) setPicks(new Set(d.groups.filter(g => g.height >= min).map(g => g.node))); }, [d, min]);
  useEffect(() => {
    if (!job?.running) return;
    const h = setInterval(() => api("/api/phylo/kit-predictions/status").then(r => setJob(r.job)).catch(() => {}), 700);
    return () => clearInterval(h);
  }, [job?.running]);
  const count = useMemo(() => {
    if (!d) return 0;
    const of = g => Math.max(0, g.n - (skipSnp ? g.snp : 0) - (redo ? 0 : g.fresh));
    return d.groups.filter(g => picks.has(g.node)).reduce((a, g) => a + of(g), 0) + APART.filter(([k]) => apart[k]).reduce((a, [k]) => a + of(d.apart[k] || { n: 0, snp: 0, fresh: 0 }), 0);
  }, [d, picks, apart, skipSnp, redo]);
  const toggle = id => setPicks(s => { const o = new Set(s); o.has(id) ? o.delete(id) : o.add(id); return o; });
  const run = async () => {
    setError("");
    try {
      const r = await api("/api/phylo/kit-predictions/run", { method: "POST", body: { project, on: d?.tree?.slug || on, nodes: [...picks], apart, skipSnp, redo, minLevels: min } });
      setJob(r.job);
    } catch (e) { setError(e.message); }
  };
  const res = job && !job.running && !job.error ? job.result : null;
  const none = d && !d.service.zones.length && !d.service.router;   // V0.8.143 « Y entier » alone in service predicts too
  return (
    <>
      <div className="help-backdrop" onClick={() => !job?.running && onClose()} />
      <div className="share-dialog card pev-dialog pk-dialog" role="dialog" aria-modal="true" aria-labelledby="pk-title">
        <div className="share-head">
          <h2 id="pk-title">🔮 {t("Prédire l’haplogroupe")} <HelpLink topic="ysnp-sous-groupes" section={5} /></h2>
          <button type="button" className="help-close" onClick={onClose} disabled={job?.running} aria-label={t("Fermer")}>✕</button>
        </div>
        <p className="muted small">{t("Pour les kits d’un projet dont l’haplogroupe est encore loin des branches finales de l’arbre (J2, J-M172…), le prédicteur en service propose une branche plus basse d’après les STR. L’haplogroupe écrit ne change pas ; « Adopter » range ensuite le kit sur la branche prédite.")}</p>
        {!res && <div className="pev-form">
          <div className="pev-row">
            <label>{t("Projet")}<select value={project} onChange={e => setProject(e.target.value)} disabled={job?.running}>
              <option value="">{t("— choisir —")}</option>
              {(meta?.projects || []).map(p => <option key={p.name} value={p.name}>{p.name} ({num(p.kits)})</option>)}</select></label>
            {meta?.trees?.length > 1 && <label>{t("Arbre")}<select value={d?.tree?.slug || on} onChange={e => setOn(e.target.value)} disabled={job?.running}>
              {meta.trees.map(x => <option key={x.slug} value={x.slug}>{x.name}</option>)}</select></label>}
            <label title={t("Sont cochées les branches qui ont au moins ce nombre de niveaux de branches connues sous elles")}>{t("Au moins n niveaux sous l’haplogroupe")}
              <input type="number" min={0} max={60} value={min} onChange={e => setMin(Math.max(0, Math.min(60, Number(e.target.value) || 0)))} disabled={job?.running} className="pk-min" /></label>
          </div>
          {d && <>
            <p className="small">{!none
              ? t("Modèles en service : {{m}}", { m: [d.service.router && (d.service.router.zone === "Y" ? t("Y entier v{{v}}", { v: d.service.router.version }) : t("aiguillage v{{v}}", { v: d.service.router.version })), ...d.service.zones.map(z => `${z.zone} v${z.version}`)].filter(Boolean).join(", ") })
              : <span className="error">{t("Aucun modèle de prédiction en service (Administration → Prédiction STR)")}</span>}</p>
            <div className="pk-scroll">
              <table className="table pk-groups">
                <thead><tr><th /><th>{t("Haplogroupe (position)")}</th><th title={t("Niveaux de branches connues sous cet haplogroupe (0 = branche finale)")}>{t("Niveaux dessous")}</th>
                  <th>{t("Kits")}</th><th>{t("Testés SNP")}</th><th title={t("Kits dont la prédiction est à jour")}>{t("Déjà prédits")}</th></tr></thead>
                <tbody>{d.groups.map(g => (
                  <tr key={g.node} className={picks.has(g.node) ? "sel" : ""}>
                    <td><input type="checkbox" checked={picks.has(g.node)} onChange={() => toggle(g.node)} disabled={job?.running} aria-label={g.name} /></td>
                    <td><bdi dir="ltr">{g.name}</bdi>{g.writings.some(w => w.toLowerCase() !== g.name.toLowerCase()) && <small className="muted"> ({g.writings.filter(w => w.toLowerCase() !== g.name.toLowerCase()).slice(0, 3).join(", ")})</small>}</td>
                    <td className="num">{num(g.height)}</td><td className="num">{num(g.n)}</td><td className="num">{num(g.snp)}</td><td className="num">{num(g.fresh)}</td>
                  </tr>))}</tbody>
              </table>
            </div>
            <div className="pk-opts">
              {APART.filter(([k]) => d.apart[k]?.n).map(([k, l]) => <label key={k} className="check"><input type="checkbox" checked={!!apart[k]} onChange={e => setApart(a => ({ ...a, [k]: e.target.checked }))} disabled={job?.running} /> {t(l)} ({num(d.apart[k].n)})</label>)}
              <label className="check"><input type="checkbox" checked={skipSnp} onChange={e => setSkipSnp(e.target.checked)} disabled={job?.running} /> {t("Laisser les kits placés par un test SNP")}</label>
              <label className="check"><input type="checkbox" checked={redo} onChange={e => setRedo(e.target.checked)} disabled={job?.running} /> {t("Refaire les prédictions encore à jour")}</label>
            </div>
            <p className="pev-count"><b>{t("≈ {{n}} kit(s) à prédire", { n: num(count) })}</b> <span className="muted small">{t("sur {{n}} kit(s) du projet", { n: num(d.total) })}</span></p>
          </>}
        </div>}
        {job?.running && <div className="pred-progress">
          <div className="pred-progress-bar" role="progressbar" aria-valuenow={job.pct} aria-valuemin={0} aria-valuemax={100} aria-label={t("Prédiction")}><span style={{ width: `${job.pct}%` }} /></div>
          <p className="small"><b>{job.pct} %</b> · {t(STEP[job.step] || STEP.start)} <span className="muted">· {t("lancée par {{who}}", { who: job.by })}</span></p>
        </div>}
        {job && !job.running && job.error && <p className="error">{t(job.error)}</p>}
        {error && <p className="error">{t(error)}</p>}
        {res && <div className="pev-done pk-done">
          <p><b>{t("{{n}} kit(s) prédit(s)", { n: num(res.kits) })}</b></p>
          <p className="small">{t("branche prédite : {{ok}} · hors des zones : {{out}} · trop peu de marqueurs : {{few}} · sans prédiction : {{u}}", { ok: num(res.ok), out: num(res.outside), few: num(res.few), u: num(res.unknown) })}</p>
          <p><button type="button" className="btn btn-primary btn-sm" onClick={() => onShow(job.project)}>{t("Voir les prédictions dans le tableau")}</button></p>
        </div>}
        {!res && <div className="share-form">
          <button type="button" className="btn btn-primary pk-run" disabled={job?.running || !count || none} onClick={run}>{job?.running ? t("Prédiction en cours…") : t("Lancer la prédiction")}</button>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={job?.running}>{t("Annuler")}</button>
        </div>}
      </div>
    </>);
}

/** V0.8.144 the haplotype of a kit as text, markers in FTDNA order: « DYS393=13, DYS390=24, … » (the format of the
 *  prediction pages: it pastes as it is) */
export const hapText = (values, names) => names.filter(m => values?.[m] != null && values[m] !== "").map(m => `${m}=${values[m]}`).join(", ");
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const a = document.createElement("textarea"); a.value = text; a.setAttribute("readonly", ""); a.style.position = "fixed"; a.style.opacity = "0";
    document.body.appendChild(a); a.select(); let ok = false; try { ok = document.execCommand("copy"); } catch { ok = false; } a.remove(); return ok;
  }
}

const STATUS = { published: "en service", draft: "brouillon", archived: "archivée" }; // i18n

// V0.8.145 the prediction in the browser: one worker for the page, the models it downloaded stay in it
let worker = null, reqN = 0;
const waiting = new Map();
function inBrowser(msg) {
  if (!worker) {
    worker = new Worker(new URL("../../lib/predictWorker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => { const w = waiting.get(data.req); if (w) { waiting.delete(data.req); data.ok ? w.resolve(data) : w.reject(new Error(data.error)); } };
    worker.onerror = e => { for (const w of waiting.values()) w.reject(new Error(e.message || "worker")); waiting.clear(); worker?.terminate(); worker = null; };
  }
  const req = ++reqN;
  return new Promise((resolve, reject) => { waiting.set(req, { resolve, reject }); worker.postMessage({ ...msg, req }); });
}
const keyOf = m => `${m.id}-${m.zone}-${m.version}`;
/** the models a choice uses: { router, zones, size } (size in bytes, null when unknown) */
function planOf(list, choice) {
  if (choice === "service") {
    const s = list.service, all = [s.router, ...s.zones].filter(Boolean);
    return { router: s.router ? { id: s.router.id, key: keyOf(s.router) } : null, zones: s.zones.map(z => ({ zone: z.zone, id: z.id, key: keyOf(z) })),
             size: all.every(m => m.size != null) ? all.reduce((a, m) => a + m.size, 0) : null, used: all };
  }
  const m = list.models.find(x => String(x.id) === String(choice));
  if (!m) return null;
  return m.zone === "Y" ? { router: { id: m.id, key: keyOf(m) }, zones: [], size: m.size, used: [m] } : { router: null, zones: [{ zone: m.zone, id: m.id, key: keyOf(m) }], size: m.size, used: [m] };
}
const mbOf = (b, t) => t("{{n}} Mo", { n: Math.round((b / 1048576) * 10) / 10 });
const CMP = {
  same: ["=", "Identique à l’haplogroupe du kit ({{k}})", "same"], // i18n
  finer: ["✓", "Plus précise : {{n}} niveau(x) sous l’haplogroupe du kit ({{k}})", "ok"], // i18n
  coarser: ["↑", "Moins précise : {{n}} niveau(x) au-dessus de l’haplogroupe du kit ({{k}}), sur la même lignée", "same"], // i18n
  conflict: ["✗", "En désaccord avec l’haplogroupe du kit ({{k}}) : branche commune {{c}}", "bad"], // i18n
};

/** V0.8.144 the dialog « 🔮 Prédire l’haplogroupe » of ONE kit (button of a row of the STR page, administrator): choose the
 *  predictor (those in service, or one version, drafts included), see the prediction and how it stands against the kit's
 *  haplogroup. Nothing is saved. */
export function KitPredict({ kit, onClose }) {
  const { t } = useTranslation();
  const [list, setList] = useState(null);
  const [choice, setChoice] = useState("");
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    api("/api/phylo/kit-predictions/predictors").then(r => {
      setList(r);
      setChoice(r.service.router || r.service.zones.length ? "service" : r.models[0] ? String(r.models[0].id) : "");
    }).catch(e => setError(e.message));
  }, []);
  useEffect(() => {
    const k = e => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onClose]);
  useEffect(() => {
    if (!choice || !list) return;
    let live = true;
    setBusy(true); setError(""); setD(null);
    const server = note => api("/api/phylo/kit-predictions/one", { method: "POST", body: { sample: kit.id, model: choice === "service" ? "service" : Number(choice) } })
      .then(r => ({ ...r, where: "server", note }));
    const browser = async plan => {
      const t0 = performance.now();
      const r = await inBrowser({ values: kit.values, router: plan.router, zones: plan.zones });
      const ms = Math.round(performance.now() - t0);
      const best = r.prediction.status === "ok" && !r.prediction.outside ? r.prediction.result?.best : null;
      const c = best ? (await api("/api/phylo/kit-predictions/compare", { method: "POST", body: { sample: kit.id, best, probable: r.prediction.result.probable || [] } })).compare : null;
      return { kit: { markers: Object.keys(kit.values || {}).length }, predictor: { service: choice === "service", models: plan.used, ms }, prediction: r.prediction, compare: c, where: "browser", loadMs: r.loadMs };
    };
    (async () => {
      const plan = planOf(list, choice), w = list.where || { mode: "auto", mb: 10 };
      const here = plan && kit.values && Object.keys(kit.values).length > 0 && typeof Worker !== "undefined" &&
        (w.mode === "browser" || (w.mode === "auto" && plan.size != null && plan.size <= w.mb * 1048576));
      if (!here) return server(null);
      try { return await browser(plan); }
      catch { return server("fallback"); }          // memory, network…: the server computes it
    })().then(r => { if (live) setD(r); }).catch(e => { if (live) setError(e.message); }).finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [choice, kit.id, list]);
  const name = m => (m.zone === "Y" ? t("Y entier v{{v}}", { v: m.version }) : `${m.zone} v${m.version}`);
  const service = list ? [list.service.router, ...list.service.zones].filter(Boolean) : [];
  const p = d?.prediction, r = p?.result, c = d?.compare;
  const ok = p?.status === "ok" && !p.outside && r?.best;
  const link = (tree, id, nm) => (tree && id ? <Link className="link" to={`/ysnp/${encodeURIComponent(tree)}?n=${id}`} target="_blank" rel="noopener"><bdi dir="ltr">{nm}</bdi></Link> : <bdi dir="ltr">{nm}</bdi>);
  const cmp = c && CMP[c.rel];
  return (
    <>
      <div className="help-backdrop" onClick={onClose} />
      <div className="share-dialog card pev-dialog kp-dialog" role="dialog" aria-modal="true" aria-labelledby="kp-title">
        <div className="share-head">
          <h2 id="kp-title">🔮 {t("Prédire l’haplogroupe")} · <bdi dir="ltr">{kit.kit || `S${kit.id}`}</bdi> <HelpLink topic="ysnp-sous-groupes" section={5} /></h2>
          <button type="button" className="help-close" onClick={onClose} aria-label={t("Fermer")}>✕</button>
        </div>
        <p className="small kp-kit">{t("Haplogroupe déclaré")} : <b><bdi dir="ltr">{kit.declared || "—"}</bdi></b>
          {kit.nodeId && <> · {t("Position")} : {link(kit.tree, kit.nodeId, kit.branch)}</>}
          {d?.kit && <span className="muted"> · {t("{{n}} marqueur(s)", { n: d.kit.markers })}</span>}</p>
        <div className="pev-form">
          <label>{t("Prédicteur")}<select className="kp-model" value={choice} onChange={e => setChoice(e.target.value)} disabled={busy || !list}>
            {service.length > 0 && <option value="service">{t("En service : {{m}}", { m: service.map(name).join(" + ") })}</option>}
            {(list?.models || []).map(m => <option key={m.id} value={m.id}>{name(m)} — {t(STATUS[m.status] || m.status)}{m.tree ? ` (${m.tree})` : ""}</option>)}
          </select></label>
          {list && !list.models.length && <p className="error small">{t("Aucun modèle de prédiction (Administration → Prédiction STR)")}</p>}
        </div>
        {busy && <p className="muted kp-busy">{t("Prédiction en cours…")}</p>}
        {error && <p className="error">{t(error)}</p>}
        {d && <div className="kp-result">
          {!ok ? <p className="kp-fail"><b>{t(p?.outside ? FAIL.outside : FAIL[p?.status] || p?.status || FAIL.none)}</b>{p?.compared != null && <span className="muted small"> · {t("{{n}} marqueur(s) comparé(s)", { n: p.compared })}</span>}</p> : <>
            <p className="kp-best">{t("Haplogroupe prédit")} : <b>{link(c?.tree, r.best.id, r.best.name)}</b> <span className="muted">{pctOf(r.best.cum)}</span>
              {r.best.rest && <small className="muted"> ({t("ou une sous-branche encore inconnue du modèle")})</small>}</p>
            {r.probable?.length > 0 && <p className="small kp-prob" title={t("Chemin probable, jamais donné pour sûr")}>{t("probablement")} → {r.probable.map((x, i) => <span key={i}>{i > 0 && " → "}<bdi dir="ltr">{x.name}</bdi></span>)} <span className="muted">{pctOf(r.probable[r.probable.length - 1].cum)}</span></p>}
            {cmp ? <p className={`kp-cmp hpg-pred-rel ${cmp[2]}`}>{cmp[0]} {t(cmp[1], { k: c.kit?.name, n: c.levels, c: c.common?.name || "—" })}
                {c.probableAgrees === false && c.rel !== "conflict" && <small className="muted"> · {t("le chemin probable s’en écarte")}</small>}</p>
              : <p className="kp-cmp muted">{kit.declared || kit.branch ? t("L’haplogroupe du kit ({{k}}) n’est pas dans l’arbre de la prédiction : comparaison impossible", { k: kit.branch || kit.declared }) : t("Le kit n’a pas d’haplogroupe : rien à comparer")}</p>}
            <details className="small kp-path"><summary>{t("Chemin sûr ({{n}} branches)", { n: r.path.length })}</summary>
              <p>{r.path.map((x, i) => <span key={i}>{i > 0 && " › "}<bdi dir="ltr">{x.name}</bdi> <small className="muted">{pctOf(x.cum)}</small></span>)}</p></details>
            {r.alternatives?.length > 1 && <p className="small kp-alt">{t("Hésitation au niveau suivant")} : {r.alternatives.map((x, i) => <span key={i}>{i > 0 && " · "}<bdi dir="ltr">{x.name}</bdi>{x.rest ? "*" : ""} {pctOf(x.p)}</span>)}</p>}
            <p className="muted small">{t("{{n}} marqueur(s) comparé(s)", { n: r.compared })} · {t("Modèle : {{m}}", { m: [r.model?.zone === "Y" ? t("Y entier v{{v}}", { v: r.model.via?.whole ?? r.model.version }) : `${r.model?.zone} v${r.model?.version}`, r.model?.via && `${r.model.via.zone} v${r.model.via.version}`].filter(Boolean).join(" → ") })}
              {d.predictor?.ms != null && ` · ${Math.round(d.predictor.ms / 100) / 10} s`}</p></>}
          <p className="muted small kp-where" data-where={d.where}>{d.where === "browser" ? t("Calculé dans le navigateur") : d.note === "fallback" ? t("Calculé sur le serveur (le navigateur n’a pas pu)") : t("Calculé sur le serveur")}
            {list && planOf(list, choice)?.size != null && ` · ${t("prédicteur de {{s}}", { s: mbOf(planOf(list, choice).size, t) })}`}
            {d.where === "browser" && d.loadMs > 300 && ` · ${t("modèle téléchargé en {{s}} s", { s: Math.round(d.loadMs / 100) / 10 })}`}</p>
          <p className="muted small">{t("Consultation : rien n’est enregistré. Pour garder la prédiction, utilisez « Prédire l’haplogroupe » du projet.")}</p>
        </div>}
      </div>
    </>);
}
