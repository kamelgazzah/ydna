import { Fragment, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { predict, routedPredict, ROUTER, WHOLE } from "../../../../shared/predict.js";
import PredictResult from "../predict/PredictResult.jsx";
import CoverageDoc from "../predict/CoverageDoc.jsx";
import PredictEvals from "./PredictEvals.jsx";
import { HelpLink, useHelp } from "../help/Help.jsx";
import MethodDoc from "./MethodDoc.jsx";

// V0.8.116 — Administration → Prédiction STR: versions of the model that predicts the haplogroup from Y-STR values
// (shared/predict.js, docs/PREDICTION_HAPLOGROUPES.md). Build a version from the kits of the STR table, read its
// evaluation (cross-validation by family), compare it with the version in service, publish it, download it, try it.
const fmt = d => (d ? new Date(d).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }) : "—");
const pc = x => (x == null ? "—" : `${String(x).replace(".", locale().startsWith("fr") ? "," : ".")} %`);
const ko = n => (n == null ? "—" : n >= 1048576 ? `${(n / 1048576).toFixed(1)} Mo` : `${Math.round(n / 1024)} ko`);
const STATUS = { draft: "Brouillon", published: "En service", archived: "Archivée" };
const ROUTER_KEY = "__router";
/** name of a zone; « * » = the aiguillage (V0.8.119); « Y » = the whole YFull tree (V0.8.136) */
const zn = (z, t) => (z === ROUTER ? t("Aiguillage") : z === WHOLE ? t("Y entier") : z);

// V0.8.120 — prerequisites (before a build) and controls (before going into service); thresholds in shared/predict.js
const PRE = {
  zoneKits: ["Haplotypes de la zone", "Moins de 100 haplotypes : les fréquences de valeurs par branche sont trop incertaines."],
  families: ["Familles différentes", "La validation croisée met de côté une famille à la fois : il faut assez de familles indépendantes."],
  maxFamily: ["Part de la plus grande famille", "Une famille qui dépasse la moitié des kits impose ses valeurs à toute la zone."],
  rootBranches: ["Sous-branches de la racine avec au moins 5 kits", "Sans deux sous-branches, le modèle ne peut rien choisir sous la racine."],
  coreMarkers: ["Marqueurs présents chez au moins 80 % des kits", "Au moins les 12 marqueurs du panel Y-12, partagés par presque tous les kits."],
  nonZone: ["Kits hors zone (exemples « non zone »)", "Avec peu d’exemples d’autres haplogroupes, la réponse « non zone » est moins sûre."],
  snpPlaced: ["Kits placés par un test SNP", "Ils donnent les seules branches certaines (poids double) ; sans eux, tout repose sur les haplogroupes déclarés."],
  maxFamilyWarn: ["Part de la plus grande famille (conseillé)", "Au-delà de 20 %, une famille pèse fortement sur ses branches."],
  conflicts: ["Kits incohérents écartés", "Branche placée et haplogroupe écrit en désaccord : à corriger dans les haplotypes STR."],
  medianValues: ["Valeurs STR par kit (médiane)", "Moins de 25 valeurs (Y-25) : les branches fines se distinguent mal."],
  branchesSolid: ["Branches avec au moins 20 kits", "Branches à base solide."],
  branchesThin: ["Branches avec 5 à 19 kits (fragiles)", "Prédictibles, mais leurs pourcentages sont moins sûrs."],
  distinct: ["Haplotypes différents (sur les marqueurs communs)", "Les apparentés d’une même famille qui partagent un haplotype comptent une fois."],
  branchesHap: ["Branches avec au moins 5 haplotypes différents", "Les branches que le modèle saura prédire : la profondeur suit ce que les données distinguent."],
};
const CTL = {
  lineage: ["Bonne lignée (validation croisée)", "Part des kits de la zone dont la branche prédite est sur leur lignée."],
  zoneRight: ["Bonne réponse « zone / non zone »", "Part des kits reconnus dans la zone ou hors de la zone."],
  routerZone: ["Bonne zone choisie par l’aiguillage", "Part des kits envoyés vers la bonne zone (ou « autre haplogroupe »)."],
  calibration: ["Excès de confiance des pourcentages", "Dans chaque tranche d’au moins 50 étapes, écart entre le pourcentage annoncé et la part réellement juste."],
};
const PCT_KEYS = new Set(["maxFamily", "maxFamilyWarn", "conflicts", "lineage", "zoneRight", "routerZone"]);
function CheckTable({ checks, labels, controls }) {
  const { t } = useTranslation();
  const val = c => (c.value == null ? "—" : PCT_KEYS.has(c.key) ? pc(c.value) : c.key === "calibration" ? `${String(c.value).replace(".", locale().startsWith("fr") ? "," : ".")} ${t("pt")}` : c.value);
  const icon = c => (c.level === "info" ? "ℹ" : c.ok ? "✅" : c.level === "warn" ? "⚠" : controls ? "⚠" : "⛔");
  return (
    <table className="table small pred-checks">
      <thead><tr><th /><th>{t("Critère")}</th><th>{t("Mesure")}</th><th>{t("Seuil")}</th><th>{t("Type")}</th></tr></thead>
      <tbody>{checks.map(c => (
        <tr key={c.key} className={c.ok || c.level === "info" ? "" : c.level === "warn" ? "pred-check-warn" : "pred-check-ko"}>
          <td aria-hidden="true">{icon(c)}</td>
          <td>{t(labels[c.key]?.[0] || c.key)}<div className="muted small">{t(labels[c.key]?.[1] || "")}</div></td>
          <td><b>{val(c)}</b></td>
          <td>{c.need.replace(" pt", ` ${t("pt")}`)}</td>
          <td className="muted">{controls ? t("contrôle") : c.level === "block" ? t("bloquant") : c.level === "warn" ? t("avertissement") : t("information")}</td>
        </tr>))}</tbody>
    </table>
  );
}
export function Prereq({ prereq }) {
  const { t } = useTranslation();
  if (!prereq) return null;
  const warn = prereq.checks.filter(c => c.level === "warn" && !c.ok).length;
  return (
    <div className="pred-prereq">
      <p className={prereq.ok ? "success-text" : "pred-worse"}>{prereq.ok
        ? (warn ? t("Prérequis remplis, avec {{n}} avertissement(s).", { n: warn }) : t("Tous les prérequis sont remplis."))
        : t("Prérequis bloquants non remplis : un modèle construit sur ces données ne serait pas statistiquement fiable.")}</p>
      <CheckTable checks={prereq.checks} labels={PRE} />
    </div>
  );
}
function Controls({ ctl }) {
  const { t } = useTranslation();
  if (!ctl) return null;
  return (
    <div className="pred-controls">
      <h4>{t("Contrôles avant mise en service")} <HelpLink topic="admin-prediction" section={2} /></h4>
      <p className={ctl.ok ? "success-text small" : "pred-worse small"}>{ctl.ok ? t("Contrôles atteints : la version peut être mise en service.")
        : t("Contrôles non atteints : la mise en service demandera une confirmation, notée au journal.")}</p>
      <CheckTable checks={ctl.checks} labels={CTL} controls />
    </div>
  );
}

// V0.9.7 run-length of a list of tau: « 0.25 ×8 · 0.15 ×4 · 0.1 »
const runs = taus => { const o = []; for (const x of taus || []) { const l = o[o.length - 1]; if (l && l[0] === x) l[1]++; else o.push([x, 1]); }
  return o.map(([x, n]) => `${x}${n > 1 ? ` ×${n}` : ""}`).join(" · "); };
/** V0.9.7 control of equal precision: the « Y entier » version under the start of each specialised model vs that model */
function Equal({ equal }) {
  const { t } = useTranslation();
  if (!equal?.length) return null;
  const d = x => (x == null ? "—" : `${x > 0 ? "+" : ""}${x}`);
  return (
    <div className="pred-controls">
      <h4>{t("Égalité de précision avec les modèles spécialisés")} <HelpLink topic="admin-prediction" section={8} /></h4>
      <p className="muted small">{t("Les kits sous le départ de chaque modèle spécialisé, prédits par cette version seule (validation croisée), comparés au modèle spécialisé en service sur ses propres kits. Un écart de plus de 2 points est signalé ; tant que le modèle spécialisé est meilleur, le passage de main garde sa réponse.")}</p>
      <table className="table small pred-checks">
        <thead><tr><th /><th>{t("Zone")}</th><th>{t("Kits")}</th><th>{t("Bonne lignée")}</th><th>{t("Aussi précise")}</th><th>{t("Profondeur moyenne")}</th><th>{t("Écart (spécialisé − Y entier)")}</th></tr></thead>
        <tbody>{equal.map(q => (
          <tr key={q.zone} className={q.ok === false ? "pred-check-warn" : ""}>
            <td aria-hidden="true">{q.ok == null ? "ℹ" : q.ok ? "✅" : "⚠"}</td>
            <td>{q.zone}{q.version != null && <span className="muted"> v{q.version}</span>}</td>
            <td>{q.whole?.n ?? "—"}{q.own && <span className="muted"> / {q.own.n}</span>}</td>
            <td>{pc(q.whole?.consistent)}{q.own && <span className="muted"> / {pc(q.own.consistent)}</span>}</td>
            <td>{pc(q.whole?.precise)}{q.own && <span className="muted"> / {pc(q.own.precise)}</span>}</td>
            <td>{q.whole?.meanDepth ?? "—"}{q.own && <span className="muted"> / {q.own.meanDepth ?? "—"}</span>}</td>
            <td>{q.gaps ? `${d(q.gaps.lineage)} / ${d(q.gaps.precise)} ${t("pt")} · ${d(q.gaps.depth)}` : <span className="muted">{t("pas de modèle spécialisé en service")}</span>}</td>
          </tr>))}</tbody>
      </table>
      <p className="muted small">{t("Chaque cellule : Y entier / modèle spécialisé.")}</p>
    </div>
  );
}

function Report({ v, live, ctl, equal }) {
  const { t } = useTranslation();
  const e = v.evaluation || {};
  const cmp = (a, b) => (b == null || a == null ? null : Math.round((a - b) * 10) / 10);
  const delta = (a, b, label) => {
    const d = cmp(a, b);
    return d == null ? null : <span className={d < -0.5 ? "pred-worse" : d > 0.5 ? "pred-better" : "muted"}> ({d > 0 ? "+" : ""}{d} {t("pt")} {label})</span>;
  };
  const le = live?.evaluation;
  return (
    <div className="pred-report">
      {v.stats?.trial && <p className="pred-worse">{t("Version d’essai : construite alors que les prérequis n’étaient pas remplis ; elle ne peut pas être mise en service.")}</p>}
      <Controls ctl={ctl} />
      <Equal equal={equal} />
      <p className="muted small">{t("Chaque kit est prédit par un modèle construit sans sa famille (validation croisée en {{n}} parts) : les haplotypes presque identiques d’une même famille ne gonflent pas les résultats.", { n: e.folds ?? 5 })}</p>
      <ul className="pred-kpi">
        {v.zone === ROUTER && <li><b>{pc(e.zone?.consistent)}</b> {t("bonne zone choisie (zones : {{z}} ; autre haplogroupe)", { z: (v.stats?.zones || []).join(", ") })}{le && delta(e.zone?.consistent, le.zone?.consistent, t("vs version en service"))}</li>}
        {v.zone !== ROUTER && <>
        {v.zone === WHOLE && <li>{t("Modèle « Y entier » : il prédit sur tout l’arbre {{tree}} complet et passe la main au modèle spécialisé en service quand son chemin sûr en atteint le départ : {{z}}.", { tree: v.wholeTree || "YFull", z: (v.stats?.links || []).join(", ") || "—" })}</li>}
        {v.zone !== WHOLE && <li><b>{pc(e.root?.right)}</b> {t("bonne réponse « {{zone}} / non {{zone}} »", { zone: v.zone })}{le && delta(e.root?.right, le.root?.right, t("vs version en service"))}</li>}
        <li><b>{pc(e.zone?.consistent)}</b> {t("des kits {{zone}} : branche prédite sur la bonne lignée", { zone: v.zone })}{le && delta(e.zone?.consistent, le.zone?.consistent, t("vs version en service"))}</li>
        <li><b>{pc(e.zone?.wrong)}</b> {t("branche prédite hors de la lignée du kit")}</li>
        <li><b>{pc(e.zone?.precise)}</b> {t("prédiction aussi précise que la branche connue du kit")}</li>
        <li><b>{e.zone?.meanDepth ?? "—"}</b> {t("niveaux descendus en moyenne sous {{zone}}", { zone: v.zone })}</li>
        {v.zone !== WHOLE && <li><b>{pc(e.nonZone?.right)}</b> {t("des kits hors {{zone}} reconnus « non {{zone}} »", { zone: v.zone })} <small className="muted">({e.nonZone?.n ?? 0} {t("kits")})</small></li>}
        </>}
        <li><b>{pc(e.zone?.unknown)}</b> {t("indéterminé (haplotype loin de tous les kits)")} · <b>{pc(e.zone?.few)}</b> {t("trop peu de marqueurs")}</li>
      </ul>
      <div className="pred-cols">
        <div>
          <h4>{t("Fiabilité des pourcentages annoncés")}</h4>
          <table className="table small">
            <thead><tr><th>{t("Annoncé")}</th><th>{t("Étapes")}</th><th>{t("Moyenne annoncée")}</th><th>{t("Réellement justes")}</th></tr></thead>
            <tbody>{(e.calibration || []).map(c => <tr key={c.bin}><td>{c.bin}</td><td>{c.n}</td><td>{pc(c.meanP)}</td><td>{pc(c.right)}</td></tr>)}</tbody>
          </table>
          <h4>{t("Paramètres")}</h4>
          <p className="small">{v.params?.areaBy === "haplotypes" ? t("Au moins {{n}} haplotypes différents par branche", { n: v.params?.minKits }) : t("Au moins {{n}} kits par branche", { n: v.params?.minKits })} · τ = {v.params?.tauLevels?.length ? v.params.tauLevels.join(" / ") : v.params?.tau} · {t("confiance minimale {{p}}", { p: pc(Math.round((v.params?.minConfidence || 0) * 1000) / 10) })} · {t("au moins {{n}} marqueurs", { n: v.params?.minMarkers })} · α = {v.params?.alpha}</p>
          <p className="muted small">{t("τ essayés (erreur logarithmique, plus bas = mieux) :")} {(e.taus || []).map(x => `τ=${x.tau} (${x.logloss})`).join(" · ")}</p>
          {e.levels?.length > 0 && <>
            <h4>{t("Frein par étage (τ)")}</h4>
            <p className="muted small">{t("Chaque étage de l’arbre a son propre τ, choisi sur ses propres décisions ; un étage n’est jamais moins freiné que celui du dessus ; les étages plus profonds gardent le dernier τ.")}</p>
            <table className="table small">
              <thead><tr><th>{t("Étage")}</th><th>{t("Décisions")}</th><th>τ</th></tr></thead>
              <tbody>{e.levels.filter(l => l.n > 0 || l.level === 0).map(l => <tr key={l.level}><td>{l.level === 0 ? t("{{zone}} / non {{zone}}", { zone: v.zone }) : l.level}</td><td>{l.n}</td><td>{l.tau}{l.best != null && l.best !== l.tau && <small className="muted"> ({t("meilleur seul : {{x}}", { x: l.best })})</small>}</td></tr>)}</tbody>
            </table>
          </>}
          {e.groupLevels?.some(g => g.levels.some(l => l.n > 0)) && <>
            <h4>{t("Frein par haplogroupe (τ)")} <HelpLink topic="admin-prediction" section={8} /></h4>
            <p className="muted small">{t("Chaque grand haplogroupe a son propre τ, profondeur par profondeur sous lui (au moins 300 décisions) : un modèle large décide sous J2 comme un modèle de J2 seul. Les haplogroupes sans assez de décisions gardent le frein par étage.")}</p>
            <table className="table small">
              <thead><tr><th>{t("Haplogroupe")}</th><th>{t("Décisions")}</th><th>{t("τ par profondeur sous l’haplogroupe")}</th></tr></thead>
              <tbody>{e.groupLevels.filter(g => g.levels.some(l => l.n > 0)).map(g => <tr key={g.name}><td>{g.name}</td><td>{g.n}</td><td>{runs(g.levels.map(l => l.tau))}</td></tr>)}</tbody>
            </table>
          </>}
        </div>
        <div>
          {v.stats?.prereq && <><h4>{t("Prérequis à la construction")} <HelpLink topic="admin-prediction" section={1} /></h4><Prereq prereq={v.stats.prereq} /></>}
          <h4>{t("Branches atteintes (au moins 20 kits)")}</h4>
          <table className="table small">
            <thead><tr><th>{t("Branche")}</th><th>{t("Niveau")}</th><th>{t("Kits")}</th><th>{t("Atteinte")}</th></tr></thead>
            <tbody>{(e.branches || []).map(b => <tr key={b.id}><td>{b.name}</td><td>{b.depth}</td><td>{b.n}</td><td>{pc(b.reach)}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

const STEP = { read: "Lecture des kits", evaluate: "Évaluation (validation croisée par famille)", check: "Contrôle des prédictions",
               model: "Construction du modèle final", save: "Enregistrement du brouillon", done: "Terminé" };
const dur = ms => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`; };
function BuildProgress({ job }) {
  const { t } = useTranslation();
  return (
    <div className="pred-progress">
      <div className="pred-progress-bar" role="progressbar" aria-valuenow={job.pct} aria-valuemin={0} aria-valuemax={100} aria-label={t("Construction du modèle")}>
        <span style={{ width: `${job.pct}%` }} />
      </div>
      <p className="small"><b>{job.pct} %</b> · {t(STEP[job.step] || STEP.read)} · {dur(job.elapsedMs)}{job.zone ? ` · ${job.zone}` : ""}
        <span className="muted"> · {t("lancée par {{who}}", { who: job.by })}</span></p>
      <p className="muted small">{t("Le calcul se fait à part : SmartDNA reste utilisable, et vous pouvez quitter cette page puis revenir.")}</p>
    </div>
  );
}

function TryBox({ versions }) {
  const { t } = useTranslation();
  const [id, setId] = useState("");
  const [text, setText] = useState("");
  const [models, setModels] = useState({});
  const [out, setOut] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [at, setAt] = useState(null);
  const pickId = id || versions.find(v => v.status === "published" && v.zone === WHOLE)?.id || versions.find(v => v.status === "published")?.id || versions[0]?.id || "";
  const [zoneModel, setZoneModel] = useState(null);
  const [used, setUsed] = useState([]);              // V0.8.136 the versions that gave the result (« Y entier » then J2…)
  const [doc, setDoc] = useState(null);
  const load = async id => {
    if (models[id]) return models[id];
    const r = await fetch(`/api/phylo/predict/${id}/model.json`, { credentials: "include" });
    if (!r.ok) throw new Error(t("Modèle introuvable"));
    const m = await r.json();
    setModels(x => ({ ...x, [id]: m }));
    return m;
  };
  const run = async () => {
    setError(""); setOut(null); setBusy(true);
    try {
      const v = versions.find(x => String(x.id) === String(pickId));
      if (v?.zone === ROUTER || v?.zone === WHOLE) {
        // aiguillage (or V0.8.136 « Y entier »): the zone first, then the model in service of that zone (as on the public site)
        const router = await load(pickId);
        const live = versions.filter(x => x.status === "published" && x.zone !== ROUTER && x.zone !== WHOLE);
        const zoneModels = {};
        for (const z of live) zoneModels[z.zone] = await load(z.id);
        const r = routedPredict(text, router, zoneModels);
        const zv = live.find(x => x.zone === r.zone);
        if (r.outside || !r.result) { setOut({ routed: r }); setZoneModel(null); setUsed([v]); }
        else { setOut(r.result); setZoneModel(zoneModels[r.zone] || router); setUsed(v.zone === WHOLE && zv ? [v, zv] : [zv || v]); }
      } else {
        const m = await load(pickId);
        setOut(predict(text, m)); setZoneModel(m); setUsed([v]);
      }
      setAt(new Date());
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const pctR = p => `${String(Math.round(p * 1000) / 10).replace(".", locale().startsWith("fr") ? "," : ".")} %`;
  return (
    <div className="pred-try">
      <h3>{t("Essayer")}</h3>
      <p className="muted small">{t("Collez un haplotype : « DYS393=13, DYS390=23, … » ou les valeurs dans l’ordre FTDNA séparées par des virgules. Le calcul se fait dans le navigateur, avec le fichier du modèle, sans la base de données.")}</p>
      <div className="pred-row">
        <select value={pickId} onChange={e => { setId(e.target.value); setOut(null); }}>
          {versions.map(v => <option key={v.id} value={v.id}>{zn(v.zone, t)} v{v.version} — {t(STATUS[v.status])}</option>)}
        </select>
        <button type="button" className="btn btn-primary btn-sm" disabled={!pickId || !text.trim() || busy} onClick={run}>{busy ? "…" : t("Prédire")}</button>
      </div>
      <textarea rows={3} value={text} onChange={e => setText(e.target.value)} placeholder="DYS393=13, DYS390=23, DYS19=14, …" />
      {error && <p className="error">{error}</p>}
      {out?.routed && <div className="pred-out">
        {out.routed.status !== "ok" ? <p>{t("Indéterminé : cet haplotype est loin de tous les kits utilisés par le modèle ({{n}} marqueurs comparés).", { n: out.routed.compared ?? 0 })}</p>
          : <p><b>{t("Autre haplogroupe")}</b> — {t("aucune des zones en service : {{z}}", { z: out.routed.router.classes.filter(c => !c.non).map(c => `${c.name} ${pctR(c.p)}`).join(" · ") })}</p>}
      </div>}
      {out && !out.routed && <PredictResult out={out} model={zoneModel} input={text} at={at} />}
      {out && used.filter(Boolean).length > 0 && <p className="small pred-cov-links">
        {used.length > 1 && <span className="muted">{t("Prédit par {{a}}, puis {{b}} à partir de {{z}}.", { a: `${zn(used[0].zone, t)} v${used[0].version}`, b: `${used[1].zone} v${used[1].version}`, z: used[1].zone })} </span>}
        {used.filter(Boolean).map(u => <button key={u.id} type="button" className="btn btn-ghost btn-sm" onClick={() => setDoc(u.id)}>📄 {t("Couverture de {{z}} v{{v}}", { z: zn(u.zone, t), v: u.version })}</button>)}
      </p>}
      {doc && <CoverageDoc id={doc} onClose={() => setDoc(null)} />}
    </div>
  );
}

// V0.8.119: the zones in service, the aiguillage, the prediction module and the drawings, published on the public site (dna)
function SitePublish({ data, reload }) {
  const { t } = useTranslation();
  const [prev, setPrev] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const live = (data?.versions || []).filter(v => v.status === "published");
  const preview = async () => {
    setBusy(true); setError(""); setDone("");
    try { setPrev(await api("/api/phylo/predict/site", { method: "POST", body: {} })); } catch (e) { setError(e.message); setPrev(null); } finally { setBusy(false); }
  };
  const publish = async () => {
    if (!confirm(t("Publier sur le site public les modèles en service ({{z}}) ? Ces fichiers ne contiennent que des fréquences par branche (au moins 5 kits), aucun kit ni nom.", { z: live.map(v => `${zn(v.zone, t)} v${v.version}`).join(", ") }))) return;
    setBusy(true); setError("");
    try {
      const r = await api("/api/phylo/predict/site", { method: "POST", body: { commit: true } });
      setDone(r.unchanged ? t("Rien n’a changé : le site est déjà à jour.") : r.commit ? t("Publié sur le site (commit {{c}}). La page se met à jour en quelques minutes.", { c: String(r.commit).slice(0, 7) }) : t("Publié dans le dossier local du site."));
      setPrev(null); reload();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const target = data?.target;
  return (
    <div className="pred-site">
      <h3>{t("Site public")} <HelpLink topic="admin-prediction" section={3} /></h3>
      <p className="muted small">{t("La page « Prédiction d’haplogroupe » du site public calcule dans le navigateur du visiteur avec les fichiers publiés ici : la liste des zones, l’aiguillage, les modèles en service, le module de calcul. Rien de ce que le visiteur saisit n’est envoyé.")}</p>
      <p className="small">{t("Destination :")} <b>{target?.mode === "local" ? t("dossier local") : "GitHub"}</b> <span className="muted">{target?.where}</span>
        {data?.site && <> · {t("dernière publication : {{d}} par {{w}} ({{z}})", { d: fmt(data.site.at), w: data.site.by, z: (data.site.changes?.zones || []).join(", ") })}</>}</p>
      {error && <p className="error">{error}</p>}
      {done && <p className="success-text">{done}</p>}
      <div className="pred-row">
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy || !live.length || !target?.ready} onClick={preview}>{t("Aperçu de la publication")}</button>
        {prev && <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={publish}>{t("Publier sur le site")}</button>}
        {!live.length && <span className="muted small">{t("Aucune version en service.")}</span>}
        {target && !target.ready && <span className="muted small">{t("Publication impossible : le jeton GitHub du site n’est pas réglé sur le serveur.")}</span>}
      </div>
      {prev && <>
        {prev.warnings?.map(w => <p key={w} className="pred-worse small">⚠ {w}</p>)}
        <table className="table small">
          <thead><tr><th>{t("Fichier")}</th><th>{t("Taille")}</th><th>{t("État")}</th></tr></thead>
          <tbody>{prev.files.map(f => <tr key={f.path}><td><code>{f.path}</code></td><td>{ko(f.size)}</td><td>{f.changed ? <b>{t("nouveau ou modifié")}</b> : <span className="muted">{t("inchangé")}</span>}</td></tr>)}</tbody>
        </table>
      </>}
    </div>
  );
}

/** V0.8.145 where the prediction of ONE kit (page 🧬 STR, 🔮) is computed: in the browser up to a size of the predictor, else
 *  on the server */
function WhereBox() {
  const { t } = useTranslation();
  const [w, setW] = useState(null);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { api("/api/phylo/kit-predictions/where").then(setW).catch(e => setError(e.message)); }, []);
  const save = async () => {
    setMsg(""); setError("");
    try { setW(await api("/api/phylo/kit-predictions/where", { method: "PUT", body: { mode: w.mode, mb: Number(w.mb) } })); setMsg(t("Enregistré")); }
    catch (e) { setError(e.message); }
  };
  if (!w) return error ? <p className="error">{t(error)}</p> : null;
  return (
    <div className="pred-try pred-where">
      <h3>{t("Prédiction d’un kit : où calculer")}</h3>
      <p className="muted small">{t("Bouton 🔮 de la page STR. Dans le navigateur, le fichier du prédicteur est téléchargé une fois puis gardé : le serveur est déchargé et les kits suivants vont plus vite. Au-delà du seuil, le serveur calcule. En cas d’échec dans le navigateur, le serveur prend le relais.")}</p>
      <div className="pred-row">
        <select className="pw-mode" value={w.mode} onChange={e => setW({ ...w, mode: e.target.value })} aria-label={t("Où calculer")}>
          <option value="auto">{t("Automatique (selon la taille du prédicteur)")}</option>
          <option value="browser">{t("Toujours dans le navigateur")}</option>
          <option value="server">{t("Toujours sur le serveur")}</option>
        </select>
        {w.mode === "auto" && <label className="small">{t("Navigateur jusqu’à")} <input className="pw-mb" type="number" min={1} max={500} value={w.mb} onChange={e => setW({ ...w, mb: e.target.value })} /> {t("Mo")}</label>}
        <button type="button" className="btn btn-primary btn-sm pw-save" onClick={save}>{t("Enregistrer")}</button>
        {msg && <span className="ok small">{msg}</span>}{error && <span className="error small">{t(error)}</span>}
      </div>
      {w.at && <p className="muted small">{t("Modifié le {{d}} par {{u}}", { d: new Date(w.at).toLocaleString(locale()), u: w.by })}</p>}
    </div>);
}

export default function PredictAdmin() {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [tree, setTree] = useState("");
  const [conf, setConf] = useState(90);
  const [note, setNote] = useState("");
  const [openId, setOpenId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [msg, setMsg] = useState("");
  const [check, setCheck] = useState(null);          // V0.8.120: { zone, prereq } of the chosen zone
  const [checking, setChecking] = useState(false);
  const [refused, setRefused] = useState(null);      // prerequisites that refused the last build
  const help = useHelp();
  const [method, setMethod] = useState(() => new URLSearchParams(window.location.search).get("method"));   // V0.8.130 method document
  const [coverageOf, setCoverageOf] = useState(null);   // V0.8.136 coverage document of a version

  const load = () => api("/api/phylo/predict").then(d => { setData(d); setError(""); }).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);
  const zoneTree = tree || data?.trees?.[0]?.slug || "";
  const versions = data?.versions || [];

  const open = async id => {
    if (openId === id) { setOpenId(null); return; }
    setOpenId(id); setDetail(null);
    try { setDetail(await api(`/api/phylo/predict/${id}`)); } catch (e) { setError(e.message); }
  };
  // V0.8.118: the build runs on the server as a job; the page follows its progress every second (also after coming back)
  const [job, setJob] = useState(null);
  const timer = useRef(null), followed = useRef(null);
  const finished = j => {
    if (j.error) { setError(t(j.error)); if (j.extra?.prereq) setRefused(j.extra.prereq); return; }
    const r = j.result;
    if (!r) return;
    setMsg(t("Version {{zone}} v{{v}} construite (brouillon).", { zone: zn(r.version.zone, t), v: r.version.version }) + (r.worse.length ? " " + t("Attention : moins bonne que la version en service.") : ""));
    load();
    setOpenId(r.version.id); setDetail(r);
  };
  const verify = async () => {
    setChecking(true); setError(""); setCheck(null);
    try { setCheck(await api(`/api/phylo/predict/check?tree=${encodeURIComponent(zoneTree)}`)); } catch (e) { setError(e.message); } finally { setChecking(false); }
  };
  const poll = async (first = false) => {
    clearTimeout(timer.current);
    try {
      const r = await api("/api/phylo/predict/build/status");
      const j = r.job;
      setJob(j);
      if (j?.running) { if (first) followed.current = j.id; timer.current = setTimeout(() => poll(), 1000); return; }
      if (j && followed.current === j.id) { followed.current = null; finished(j); }
      else if (first && j?.error && Date.now() - (Date.parse(j.startedAt) + j.elapsedMs) < 600000) setError(j.error);
    } catch (e) { setError(e.message); }
  };
  useEffect(() => { poll(true); return () => clearTimeout(timer.current); }, []);           // eslint-disable-line react-hooks/exhaustive-deps
  const build = async (trial = false) => {
    if (trial && !confirm(t("Construire quand même une version d’essai ? Elle servira à étudier le modèle mais ne pourra jamais être mise en service."))) return;
    setError(""); setMsg(""); setRefused(null); setCheck(null);
    try {
      const r = await api("/api/phylo/predict/build", { method: "POST", body: { tree: zoneTree, minConfidence: conf / 100, note, ...(trial ? { trial: true } : {}) } });
      setNote("");
      followed.current = r.job.id; setJob(r.job);
      timer.current = setTimeout(() => poll(), 700);
    } catch (e) {
      setError(e.message);
      if (e.status === 409 && e.data?.job) { followed.current = e.data.job.id; setJob(e.data.job); poll(); }
    }
  };
  const busy = Boolean(job?.running);
  const publish = async v => {
    if (!confirm(t("Mettre en service {{zone}} v{{v}} ? La version en service actuelle sera archivée.", { zone: zn(v.zone, t), v: v.version }))) return;
    try { await api(`/api/phylo/predict/${v.id}/publish`, { method: "POST", body: {} }); }
    catch (e) {
      if (e.status !== 409 || e.data?.trial) { setError(e.message); return; }
      const w = (e.data?.worse || []).map(x => `${x.what}: ${x.now} % < ${x.before} %`).join(" · ");
      const c = (e.data?.controls || []).map(x => `${t(CTL[x.key]?.[0] || x.key)} : ${x.value ?? "—"} (${x.need})`).join(" · ");
      if (w && !confirm(t("Cette version est moins bonne que celle en service ({{w}}). La mettre en service quand même ?", { w }))) return;
      if (c && !confirm(t("Contrôles avant mise en service non atteints ({{c}}). La mettre en service quand même ? Ce choix est noté au journal.", { c }))) return;
      try { await api(`/api/phylo/predict/${v.id}/publish`, { method: "POST", body: { force: true } }); } catch (e2) { setError(e2.message); return; }
    }
    load(); if (openId === v.id) setDetail(await api(`/api/phylo/predict/${v.id}`));
  };
  const remove = async v => {
    if (!confirm(t("Supprimer le brouillon {{zone}} v{{v}} ?", { zone: zn(v.zone, t), v: v.version }))) return;
    try { await api(`/api/phylo/predict/${v.id}`, { method: "DELETE" }); if (openId === v.id) setOpenId(null); load(); } catch (e) { setError(e.message); }
  };

  return (
    <div className="card predict-admin">
      {method && <MethodDoc lang={method} onClose={() => setMethod(null)} />}
      {coverageOf && <CoverageDoc id={coverageOf} onClose={() => setCoverageOf(null)} />}
      <h2>{t("Prédiction STR")} {data && <small>{t("{{n}} version(s)", { n: versions.length })}</small>} <HelpLink topic="admin-prediction" /></h2>
      <div className="pred-guides">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => help.open("admin-prediction", 0)}>📘 {t("Méthode de prédiction")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMethod("fr")} title={t("Méthode de prédiction et d’évaluation rédigée pour un futur article scientifique (français ou anglais)")}>📄 {t("Document de méthode")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => help.open("admin-prediction", 3)}>🌐 {t("Mettre le prédicteur en ligne, étape par étape")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => help.open("admin-prediction", 5)}>💡 {t("Pistes d’amélioration")}</button>
      </div>
      <p className="muted small">{t("Le modèle prédit l’haplogroupe d’un haplotype Y-STR : d’abord « dans la zone ou non » (par exemple J2 / non J2), puis la branche la plus précise atteinte avec assez de confiance. Il est appris sur les kits de la table STR placés dans l’arbre de la zone (branche, haplogroupe déclaré et sa position) ; chaque branche du modèle réunit au moins 5 haplotypes différents (les apparentés qui partagent un haplotype comptent une fois). Le modèle « Y entier » couvre tout l’arbre YFull complet et passe la main au modèle spécialisé en service (J2…). Le fichier du modèle ne contient que des fréquences de valeurs par branche, aucun kit ni nom.")}</p>
      {error && <p className="error">{error}</p>}
      <div className="pred-build">
        <label>{t("Zone (arbre Y-SNP)")}
          <select value={zoneTree} onChange={e => setTree(e.target.value)}>
            {(data?.trees || []).map(x => <option key={x.slug} value={x.slug}>{x.full ? (x.whole === "ftdna" ? t("Y entier — arbre FTDNA ({{n}} branches)", { n: x.size }) : t("Y entier — arbre YFull complet ({{n}} branches)", { n: x.size })) : `${x.name} — ${x.slug} (${t("{{n}} branches", { n: x.size })})`}</option>)}
            <option value={ROUTER_KEY}>{t("Aiguillage — choix de la zone parmi les zones en service")}</option>
          </select>
        </label>
        <label>{t("Confiance minimale pour descendre")}
          <select value={conf} onChange={e => setConf(Number(e.target.value))}>{[80, 85, 90, 95, 99].map(x => <option key={x} value={x}>{x} %</option>)}</select>
        </label>
        <label className="pred-note">{t("Note de version")}<input value={note} maxLength={1000} onChange={e => setNote(e.target.value)} placeholder={t("ce qui a changé (facultatif)")} /></label>
        <button type="button" className="btn btn-ghost" disabled={busy || checking || !zoneTree} onClick={verify}>{checking ? t("Vérification…") : t("Vérifier les prérequis")}</button>
        <button type="button" className="btn btn-primary" disabled={busy || !zoneTree} onClick={() => build()}>{busy ? t("Construction en cours…") : t("Construire une nouvelle version")}</button>
        <HelpLink topic="admin-prediction" section={1} />
      </div>
      <p className="muted small">{t("Avant chaque construction, SmartDNA vérifie les prérequis d’une prédiction statistiquement valable : au moins {{k}} haplotypes dans la zone, {{f}} familles, aucune famille au-delà de {{m}} % des kits, deux sous-branches de la racine et {{c}} marqueurs partagés.", { k: data?.prereq?.zoneKits ?? 100, f: data?.prereq?.families ?? 20, m: Math.round((data?.prereq?.maxFamily ?? 0.5) * 100), c: data?.prereq?.coreMarkers ?? 12 })}</p>
      {check && <div className="pred-check-box"><h4>{t("Prérequis de {{zone}}", { zone: zn(check.zone, t) })}</h4><Prereq prereq={check.prereq} /></div>}
      {refused && <div className="pred-check-box">
        <h4>{t("Construction refusée")}</h4>
        <Prereq prereq={refused} />
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => build(true)}>{t("Construire quand même une version d’essai")}</button>
      </div>}
      {busy && <BuildProgress job={job} />}
      {msg && <p className="success-text">{msg}</p>}
      <div className="table-scroll"><table className="table pred-versions">
        <thead><tr><th>{t("Version")}</th><th>{t("État")}</th><th>{t("Date")}</th><th>{t("Haplotypes")}</th><th>{t("Branches")}</th><th>{t("Marqueurs")}</th><th>{t("Bonne lignée")}</th><th>{t("Zone / non")}</th><th>{t("Taille")}</th><th /></tr></thead>
        <tbody>
          {versions.length === 0 && <tr><td colSpan={10} className="muted">{t("Aucune version pour l’instant.")}</td></tr>}
          {versions.map(v => (
            <Fragment key={v.id}>
              <tr className={openId === v.id ? "open" : ""}>
                <td><b>{zn(v.zone, t)} v{v.version}</b>{v.note && <div className="muted small">{v.note}</div>}</td>
                <td><span className={`pred-st pred-st-${v.status}`}>{t(STATUS[v.status])}</span>{v.stats?.trial && <span className="pred-st pred-st-trial">{t("Essai")}</span>}{v.publishedAt && <div className="muted small">{fmt(v.publishedAt)}</div>}</td>
                <td>{fmt(v.createdAt)}<div className="muted small">{v.createdBy}</div></td>
                <td>{v.stats?.haplotypes}{v.stats?.distinct != null && <div className="muted small">{t("{{n}} différents", { n: v.stats.distinct })}</div>}
                  {v.zone !== WHOLE && <div className="muted small">{t("dont {{n}} hors zone", { n: v.stats?.nonZone ?? 0 })}</div>}
                  {v.stats?.articles > 0 && <div className="muted small">📄 {t("{{n}} d’articles scientifiques", { n: v.stats.articles })}</div>}</td>
                <td>{v.stats?.branches}</td>
                <td>{v.stats?.markers}</td>
                <td>{pc(v.evaluation?.zone?.consistent)}</td>
                <td>{pc(v.evaluation?.root?.right)}</td>
                <td>{ko(v.size)}</td>
                <td className="pred-actions">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => open(v.id)}>{openId === v.id ? t("Fermer") : t("Rapport")}</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCoverageOf(v.id)} title={t("Base de couverture, haplogroupes couverts et profondeur de chacun")}>📄 {t("Couverture")}</button>
                  <a className="btn btn-ghost btn-sm" href={`/api/phylo/predict/${v.id}/model.json`} download>{t("Télécharger")}</a>
                  {v.status !== "published" && !v.stats?.trial && <button type="button" className="btn btn-ghost btn-sm" onClick={() => publish(v)}>{t("Mettre en service")}</button>}
                  {v.status === "draft" && <button type="button" className="btn btn-ghost btn-sm danger" onClick={() => remove(v)}>{t("Supprimer")}</button>}
                </td>
              </tr>
              {openId === v.id && <tr><td colSpan={10}>{detail ? <Report v={detail.version} live={detail.published} ctl={detail.controls} equal={detail.equal} /> : <p className="muted">…</p>}
                {detail?.worse?.length > 0 && <p className="pred-worse small">{t("Moins bonne que la version en service sur :")} {detail.worse.map(w => `${w.what} ${w.now} % < ${w.before} %`).join(" · ")}</p>}
              </td></tr>}
            </Fragment>
          ))}
        </tbody>
      </table></div>
      <p className="small"><a href="/api/phylo/predict/predict.js" download>{t("Télécharger la fonction de prédiction (predict.js)")}</a> <span className="muted">— {t("sans dépendance ; avec un fichier de modèle, elle prédit dans n’importe quelle page, sans base de données.")}</span></p>
      {versions.length > 0 && <TryBox versions={versions} />}
      {versions.length > 0 && <WhereBox />}
      {versions.length > 0 && <SitePublish data={data} reload={load} />}
      {versions.length > 0 && <PredictEvals />}
    </div>
  );
}
