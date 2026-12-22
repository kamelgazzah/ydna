import { Fragment, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { predict, routedPredict, ROUTER } from "../../../../shared/predict.js";
import PredictResult from "../predict/PredictResult.jsx";

// V0.8.116 — Administration → Prédiction STR: versions of the model that predicts the haplogroup from Y-STR values
// (shared/predict.js, docs/PREDICTION_HAPLOGROUPES.md). Build a version from the kits of the STR table, read its
// evaluation (cross-validation by family), compare it with the version in service, publish it, download it, try it.
const fmt = d => (d ? new Date(d).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }) : "—");
const pc = x => (x == null ? "—" : `${String(x).replace(".", locale().startsWith("fr") ? "," : ".")} %`);
const ko = n => (n == null ? "—" : n >= 1048576 ? `${(n / 1048576).toFixed(1)} Mo` : `${Math.round(n / 1024)} ko`);
const STATUS = { draft: "Brouillon", published: "En service", archived: "Archivée" };
const ROUTER_KEY = "__router";
/** name of a zone; « * » = the aiguillage (V0.8.119) */
const zn = (z, t) => (z === ROUTER ? t("Aiguillage") : z);

function Report({ v, live }) {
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
      <p className="muted small">{t("Chaque kit est prédit par un modèle construit sans sa famille (validation croisée en {{n}} parts) : les haplotypes presque identiques d’une même famille ne gonflent pas les résultats.", { n: e.folds ?? 5 })}</p>
      <ul className="pred-kpi">
        {v.zone === ROUTER && <li><b>{pc(e.zone?.consistent)}</b> {t("bonne zone choisie (zones : {{z}} ; autre haplogroupe)", { z: (v.stats?.zones || []).join(", ") })}{le && delta(e.zone?.consistent, le.zone?.consistent, t("vs version en service"))}</li>}
        {v.zone !== ROUTER && <>
        <li><b>{pc(e.root?.right)}</b> {t("bonne réponse « {{zone}} / non {{zone}} »", { zone: v.zone })}{le && delta(e.root?.right, le.root?.right, t("vs version en service"))}</li>
        <li><b>{pc(e.zone?.consistent)}</b> {t("des kits {{zone}} : branche prédite sur la bonne lignée", { zone: v.zone })}{le && delta(e.zone?.consistent, le.zone?.consistent, t("vs version en service"))}</li>
        <li><b>{pc(e.zone?.wrong)}</b> {t("branche prédite hors de la lignée du kit")}</li>
        <li><b>{pc(e.zone?.precise)}</b> {t("prédiction aussi précise que la branche connue du kit")}</li>
        <li><b>{e.zone?.meanDepth ?? "—"}</b> {t("niveaux descendus en moyenne sous {{zone}}", { zone: v.zone })}</li>
        <li><b>{pc(e.nonZone?.right)}</b> {t("des kits hors {{zone}} reconnus « non {{zone}} »", { zone: v.zone })} <small className="muted">({e.nonZone?.n ?? 0} {t("kits")})</small></li>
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
          <p className="small">{t("Au moins {{n}} kits par branche", { n: v.params?.minKits })} · τ = {v.params?.tauLevels?.length ? v.params.tauLevels.join(" / ") : v.params?.tau} · {t("confiance minimale {{p}}", { p: pc(Math.round((v.params?.minConfidence || 0) * 1000) / 10) })} · {t("au moins {{n}} marqueurs", { n: v.params?.minMarkers })} · α = {v.params?.alpha}</p>
          <p className="muted small">{t("τ essayés (erreur logarithmique, plus bas = mieux) :")} {(e.taus || []).map(x => `τ=${x.tau} (${x.logloss})`).join(" · ")}</p>
          {e.levels?.length > 0 && <>
            <h4>{t("Frein par étage (τ)")}</h4>
            <p className="muted small">{t("Chaque étage de l’arbre a son propre τ, choisi sur ses propres décisions ; un étage n’est jamais moins freiné que celui du dessus ; les étages plus profonds gardent le dernier τ.")}</p>
            <table className="table small">
              <thead><tr><th>{t("Étage")}</th><th>{t("Décisions")}</th><th>τ</th></tr></thead>
              <tbody>{e.levels.map(l => <tr key={l.level}><td>{l.level === 0 ? t("{{zone}} / non {{zone}}", { zone: v.zone }) : l.level}</td><td>{l.n}</td><td>{l.tau}{l.best != null && l.best !== l.tau && <small className="muted"> ({t("meilleur seul : {{x}}", { x: l.best })})</small>}</td></tr>)}</tbody>
            </table>
          </>}
        </div>
        <div>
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
  const pickId = id || versions.find(v => v.status === "published")?.id || versions[0]?.id || "";
  const [zoneModel, setZoneModel] = useState(null);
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
      if (v?.zone === ROUTER) {
        // aiguillage: the zone first, then the model in service of that zone (as on the public site)
        const router = await load(pickId);
        const live = versions.filter(x => x.status === "published" && x.zone !== ROUTER);
        const zoneModels = {};
        for (const z of live) zoneModels[z.zone] = await load(z.id);
        const r = routedPredict(text, router, zoneModels);
        if (r.outside || !r.result) { setOut({ routed: r }); setZoneModel(null); }
        else { setOut(r.result); setZoneModel(zoneModels[r.zone]); }
      } else {
        const m = await load(pickId);
        setOut(predict(text, m)); setZoneModel(m);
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
      <h3>{t("Site public")}</h3>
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
    if (j.error) { setError(j.error); return; }
    const r = j.result;
    if (!r) return;
    setMsg(t("Version {{zone}} v{{v}} construite (brouillon).", { zone: zn(r.version.zone, t), v: r.version.version }) + (r.worse.length ? " " + t("Attention : moins bonne que la version en service.") : ""));
    load();
    setOpenId(r.version.id); setDetail(r);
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
  const build = async () => {
    setError(""); setMsg("");
    try {
      const r = await api("/api/phylo/predict/build", { method: "POST", body: { tree: zoneTree, minConfidence: conf / 100, note } });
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
      if (e.status !== 409) { setError(e.message); return; }
      const w = (e.data?.worse || []).map(x => `${x.what}: ${x.now} % < ${x.before} %`).join(" · ");
      if (!confirm(t("Cette version est moins bonne que celle en service ({{w}}). La mettre en service quand même ?", { w }))) return;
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
      <h2>{t("Prédiction STR")} {data && <small>{t("{{n}} version(s)", { n: versions.length })}</small>}</h2>
      <p className="muted small">{t("Le modèle prédit l’haplogroupe d’un haplotype Y-STR : d’abord « dans la zone ou non » (par exemple J2 / non J2), puis la branche la plus précise atteinte avec assez de confiance. Il est appris sur les kits de la table STR placés dans l’arbre de la zone (branche, haplogroupe déclaré et sa position) ; chaque branche du modèle a au moins 5 kits. Le fichier du modèle ne contient que des fréquences de valeurs par branche, aucun kit ni nom.")}</p>
      {error && <p className="error">{error}</p>}
      <div className="pred-build">
        <label>{t("Zone (arbre Y-SNP)")}
          <select value={zoneTree} onChange={e => setTree(e.target.value)}>
            {(data?.trees || []).map(x => <option key={x.slug} value={x.slug}>{x.name} — {x.slug} ({t("{{n}} branches", { n: x.size })})</option>)}
            <option value={ROUTER_KEY}>{t("Aiguillage — choix de la zone parmi les zones en service")}</option>
          </select>
        </label>
        <label>{t("Confiance minimale pour descendre")}
          <select value={conf} onChange={e => setConf(Number(e.target.value))}>{[80, 85, 90, 95, 99].map(x => <option key={x} value={x}>{x} %</option>)}</select>
        </label>
        <label className="pred-note">{t("Note de version")}<input value={note} maxLength={1000} onChange={e => setNote(e.target.value)} placeholder={t("ce qui a changé (facultatif)")} /></label>
        <button type="button" className="btn btn-primary" disabled={busy || !zoneTree} onClick={build}>{busy ? t("Construction en cours…") : t("Construire une nouvelle version")}</button>
      </div>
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
                <td><span className={`pred-st pred-st-${v.status}`}>{t(STATUS[v.status])}</span>{v.publishedAt && <div className="muted small">{fmt(v.publishedAt)}</div>}</td>
                <td>{fmt(v.createdAt)}<div className="muted small">{v.createdBy}</div></td>
                <td>{v.stats?.haplotypes}<div className="muted small">{t("dont {{n}} hors zone", { n: v.stats?.nonZone ?? 0 })}</div>
                  {v.stats?.articles > 0 && <div className="muted small">📄 {t("{{n}} d’articles scientifiques", { n: v.stats.articles })}</div>}</td>
                <td>{v.stats?.branches}</td>
                <td>{v.stats?.markers}</td>
                <td>{pc(v.evaluation?.zone?.consistent)}</td>
                <td>{pc(v.evaluation?.root?.right)}</td>
                <td>{ko(v.size)}</td>
                <td className="pred-actions">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => open(v.id)}>{openId === v.id ? t("Fermer") : t("Rapport")}</button>
                  <a className="btn btn-ghost btn-sm" href={`/api/phylo/predict/${v.id}/model.json`} download>{t("Télécharger")}</a>
                  {v.status !== "published" && <button type="button" className="btn btn-ghost btn-sm" onClick={() => publish(v)}>{t("Mettre en service")}</button>}
                  {v.status === "draft" && <button type="button" className="btn btn-ghost btn-sm danger" onClick={() => remove(v)}>{t("Supprimer")}</button>}
                </td>
              </tr>
              {openId === v.id && <tr><td colSpan={10}>{detail ? <Report v={detail.version} live={detail.published} /> : <p className="muted">…</p>}
                {detail?.worse?.length > 0 && <p className="pred-worse small">{t("Moins bonne que la version en service sur :")} {detail.worse.map(w => `${w.what} ${w.now} % < ${w.before} %`).join(" · ")}</p>}
              </td></tr>}
            </Fragment>
          ))}
        </tbody>
      </table></div>
      <p className="small"><a href="/api/phylo/predict/predict.js" download>{t("Télécharger la fonction de prédiction (predict.js)")}</a> <span className="muted">— {t("sans dépendance ; avec un fichier de modèle, elle prédit dans n’importe quelle page, sans base de données.")}</span></p>
      {versions.length > 0 && <TryBox versions={versions} />}
      {versions.length > 0 && <SitePublish data={data} reload={load} />}
    </div>
  );
}
