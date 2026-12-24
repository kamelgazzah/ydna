// V0.8.138 — Administration → Phylogénie: « 🧭 Arbre FTDNA »: one tree « ftdna » built from the FamilyTreeDNA branches read,
// without any tree of the app to compare with. A scan from a FTDNA branch (name or address; same rules as the scan of
// V0.8.137) updates it at its end; « Aperçu » shows what an update would change, « Mettre à jour » applies it (changes made
// by hand kept, branches FTDNA no longer has flagged). Server: server/phylo/ftdnaTree.js, server/phylo/ftdnaScan.js.
// V0.8.140: « 📂 Lire des fichiers JSON FTDNA »: branch files downloaded by hand, sent by packets (≤ 6 MB), then the
// completeness of each top branch (sub-branches still to read, with their JSON links) and the update of the FTDNA tree.
// V0.9.1: « 📦 ftdnastat »: the whole FTDNA tree compiled by ftdnastat (server/phylo/ftdnastat.js), downloaded on a click or
// sent as files; counts of tests per branch and country, YFull matches; credit « Data by FamilyTreeDNA, processing by ftdnastat ».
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
const FILE_MAX = 3 * 1024 * 1024, PACKET = 6 * 1024 * 1024, FILES_MAX = 2000;
const num = n => new Intl.NumberFormat(locale()).format(n ?? 0);
const fmt = d => (d ? new Date(d).toLocaleString(locale(), { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

export default function FtdnaTreeCard({ onDone }) {
  const { t } = useTranslation();
  const [d, setD] = useState(null);
  const [scan, setScan] = useState(null);         // the FTDNA scan running or last run
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState(false);       // V0.8.140 the panel « Lire des fichiers JSON FTDNA »
  const [startAt, setStartAt] = useState("");     // V0.8.142 a proposition chosen: the scan form opens on it
  const [planN, setPlanN] = useState(0);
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
        else { load(); setPlanN(n => n + 1); if (r.job?.built && !r.job.built.error) onDone?.(); }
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
      <p className="muted small">{t("Un seul arbre « ftdna », construit avec les branches lues chez FamilyTreeDNA : chaque balayage ajoute ou met à jour les branches lues sous sa branche de départ, rattachées à la racine de FTDNA par leurs ancêtres. Aucun arbre YFull n’est nécessaire. Les modifications faites à la main sont gardées ; une branche que FTDNA n’a plus est signalée, jamais supprimée. Lu par l’administrateur et les contributeurs, modifié par l’administrateur ; l’arbre de référence (FTDNA ou YFull) se choisit dans « Arbre de référence ».")}</p>
      {tree
        ? <p className="small fxt-state">✓ {t("Arbre FTDNA {{v}} · {{n}} branches · {{s}} SNP · {{m}} ajout(s) manuel(s) · {{a}} absente(s) de FTDNA · mis à jour le {{d}}",
            { v: tree.version || "?", n: num(tree.nodes), s: num(tree.snps), m: num(tree.manual), a: num(tree.absent), d: fmt(tree.importedAt) })}
            {" · "}<Link className="link-btn" to={`/ysnp/${encodeURIComponent(tree.slug)}`}>{t("Voir l’arbre")}</Link></p>
        : d && <p className="small">{t("Pas encore créé.")}</p>}
      {cache && <p className="muted small">{t("Branches FTDNA lues : {{n}} · introuvables : {{m}} · dernière lecture : {{d}}", { n: num(cache.read), m: num(cache.missing), d: fmt(cache.lastRead) })}</p>}

      {scanning && <Progress job={scan} admin />}
      {!scanning && <Built job={scan} />}
      {!scanning && !job?.running && (open
        ? <div className="fxt-read"><Read key={startAt} start0={startAt} slug={null} at={null} node={null} busy={scanning} onStarted={j => { setScan(j); setOpen(false); watchScan(); }} />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>{t("Fermer")}</button></div>
        : <div className="actions">
            <button type="button" className="btn btn-primary btn-sm fxt-open" onClick={() => { setStartAt(""); setOpen(true); }}>🧭 {t("Balayer FTDNA depuis une branche")}</button>
            <button type="button" className={files ? "btn btn-ghost btn-sm fxt-files active" : "btn btn-ghost btn-sm fxt-files"} aria-expanded={files} onClick={() => setFiles(v => !v)}>📂 {t("Lire des fichiers JSON FTDNA")}</button>
            <button type="button" className="btn btn-ghost btn-sm fxt-check" disabled={busy || !cache?.read} onClick={() => run("check")}>{t("Aperçu de la mise à jour")}</button>
          </div>)}

      {!open && !scanning && !job?.running && <StatPanel onDone={() => { load(); onDone?.(); }} />}
      {!open && <Plan n={planN} busy={scanning || !!job?.running} onScan={name => { setStartAt(name); setFiles(false); setOpen(true); }} />}
      {files && !scanning && <FilesPanel onClose={() => setFiles(false)} onRead={() => { load(); setPlanN(n => n + 1); }}
        onBuild={async () => { await run("commit"); }} />}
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
            <td>{s.origin === "file" && <>📂 </>}{s.origin === "yfull" && <>⇄ YFull · </>}{s.origin === "cache" && <>⇄ </>}{t(s.origin === "file" && s.status === "limit" ? "incomplet : sous-branches à lire" : STATUS[s.status] || s.status)}{s.error && <span className="error"> — {s.error}</span>}</td>
            <td className="num">{t("{{f}} lues · {{r}} réutilisées", { f: num(s.fetched), r: num(s.reused) })}</td>
            <td>{s.build ? "🧭" : ""}</td><td>{s.version}</td></tr>))}</tbody></table></div>
      </details>}
    </div>
  );
}

/** V0.8.140 « 📂 Lire des fichiers JSON FTDNA »: files of FTDNA branches downloaded by hand (J-L192.json…), read in the
 *  browser, sent by packets; then for each top branch sent, whether its part of the FTDNA tree is complete. */
function FilesPanel({ onClose, onRead, onBuild }) {
  const { t } = useTranslation();
  const [list, setList] = useState([]);
  const [build, setBuild] = useState(true);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  const [res, setRes] = useState(null);           // { files: [...], tops: [...], more }
  const [error, setError] = useState("");
  const go = async () => {
    setError(""); setRes(null); setBusy(true);
    try {
      if (list.length > FILES_MAX) throw new Error(t("Trop de fichiers ({{n}} au plus)", { n: num(FILES_MAX) }));
      const out = [], packets = [];
      let cur = [], size = 0;
      for (const f of list) {
        if (f.size > FILE_MAX) { out.push({ file: f.name, error: "fichier trop gros" }); continue; }
        const text = await f.text();
        if (cur.length && (size + text.length > PACKET || cur.length >= 200)) { packets.push(cur); cur = []; size = 0; }
        cur.push({ file: f.name, text }); size += text.length;
      }
      if (cur.length) packets.push(cur);
      for (const [i, p] of packets.entries()) {
        setStep(t("Envoi {{i}} / {{n}}", { i: i + 1, n: packets.length }));
        const r = await api("/api/admin/phylo/ftdna/files", { method: "POST", body: { files: p } });
        out.push(...r.files);
      }
      const names = out.filter(x => x.name).map(x => x.name);
      let done = { tops: [], more: 0 };
      if (names.length) { setStep(t("Vérification des sous-branches")); done = await api("/api/admin/phylo/ftdna/files/done", { method: "POST", body: { names, build } }); }
      setRes({ files: out, ...done });
      onRead?.();
      if (names.length && build) await onBuild?.();
    } catch (e) { setError(e.message); }
    setStep(""); setBusy(false);
  };
  const ok = res?.files.filter(x => x.name) || [], bad = res?.files.filter(x => x.error) || [];
  return (
    <div className="fxt-files-panel card-lite">
      <p className="muted small">{t("Fichiers JSON de branches FTDNA enregistrés depuis FTDNA Discover (lien « fichier JSON » de chaque branche, ou https://discover.familytreedna.com/resources/y-dna/J-L192.json). Ils sont lus comme ceux d’un balayage : SmartDNA ne lit rien chez FTDNA. Une partie de l’arbre FTDNA est complète quand toutes ses sous-branches ont été envoyées ; elle peut alors servir d’arbre de référence.")}</p>
      <input type="file" multiple accept=".json,application/json" className="fxt-input" aria-label={t("Fichiers JSON FTDNA")} disabled={busy}
        onChange={e => { setList([...e.target.files]); setRes(null); }} />
      <label className="check small"><input type="checkbox" checked={build} onChange={e => setBuild(e.target.checked)} disabled={busy} /> {t("Mettre à jour l’arbre FTDNA ensuite")}</label>
      <div className="actions">
        <button type="button" className="btn btn-primary btn-sm fxt-send" disabled={busy || !list.length} onClick={go}>{busy ? "…" : t("Lire {{n}} fichier(s)", { n: num(list.length) })}</button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={onClose}>{t("Fermer")}</button>
        {step && <span className="small muted" role="status">⏳ {step}</span>}
      </div>
      {error && <p className="error">{t(error)}</p>}
      {res && <div className="fxt-files-res small">
        <p className={ok.length ? "success" : "muted"}>{t("Branches lues : {{n}} · fichiers refusés : {{m}}", { n: num(ok.length), m: num(bad.length) })}</p>
        {bad.length > 0 && <details><summary>{t("Fichiers refusés")}</summary>
          <ul>{bad.slice(0, 100).map((x, i) => <li key={i}><bdi dir="ltr">{x.file}</bdi> — {t(x.error)}</li>)}</ul></details>}
        {res.tops?.length > 0 && <table className="table small fxt-tops"><thead><tr><th>{t("Branche de départ")}</th><th>{t("Branches lues")}</th><th>{t("État")}</th></tr></thead>
          <tbody>{res.tops.map(x => (
            <tr key={x.start}><td><bdi dir="ltr">{x.start}</bdi></td><td className="num">{num(x.read)}</td>
              <td>{x.status === "done" ? <span className="ok">✓ {t("complète")}</span>
                : <details><summary>{t("{{n}} sous-branche(s) à lire", { n: num(x.unread) })}</summary>
                    <ul dir="ltr" className="fxt-unread">{x.toRead.map(u => <li key={u.name}><a className="link" href={u.url} target="_blank" rel="noopener noreferrer">{u.name}.json ↗</a></li>)}</ul>
                    {x.unread > x.toRead.length && <p className="muted">{t("… et {{n}} autres", { n: num(x.unread - x.toRead.length) })}</p>}</details>}</td></tr>))}</tbody></table>}
        {res.more > 0 && <p className="muted">{t("… et {{n}} autres", { n: num(res.more) })}</p>}
      </div>}
    </div>
  );
}

/** V0.8.142 « 🎯 Propositions de balayage »: the focus branch (J-L192 by default) and its sub-branches first, then each of
 *  its ancestors in turn (their sister branches), up to the stop branch (J-M172 by default); one click per scan. */
const PSTATE = { complete: "✓ complète", partial: "partielle", unread: "pas lue", missing: "introuvable chez FTDNA" };   // i18n
function Plan({ n, busy, onScan }) {
  const { t } = useTranslation();
  const [p, setP] = useState(null);
  const [edit, setEdit] = useState(false);
  const [focus, setFocus] = useState(""), [stop, setStop] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { api("/api/admin/phylo/ftdna/plan").then(r => { setP(r); setFocus(r.focus); setStop(r.stop); }).catch(e => setError(e.message)); }, [n]);
  const save = async () => {
    setError("");
    try { const r = await api("/api/admin/phylo/ftdna/plan", { method: "PUT", body: { focus, stop } }); setP(r); setEdit(false); } catch (e) { setError(e.message); }
  };
  if (!p) return error ? <p className="error">{t(error)}</p> : null;
  return (
    <details className="fxt-plan" open>
      <summary>🎯 {t("Propositions de balayage")} — <bdi dir="ltr">{p.focus}</bdi> → <bdi dir="ltr">{p.stop}</bdi></summary>
      <p className="muted small">{t("Par priorité : {{f}} et ses sous-branches, puis son parent (ses branches sœurs), puis chaque ancêtre à son tour jusqu’à {{s}}. Chaque balayage reste votre décision ; les branches déjà lues ne sont pas relues. Les fichiers manquants peuvent aussi être téléchargés à la main puis envoyés (📂).", { f: p.focus, s: p.stop })}
        {" "}<button type="button" className="link-btn fxt-plan-edit" onClick={() => setEdit(v => !v)}>{t("Modifier")}</button></p>
      {edit && <div className="fxt-plan-form">
        <label>{t("Branche prioritaire")} <input dir="ltr" value={focus} onChange={e => setFocus(e.target.value)} placeholder="J-L192" /></label>
        <label>{t("Remonter jusqu’à")} <input dir="ltr" value={stop} onChange={e => setStop(e.target.value)} placeholder="J-M172" /></label>
        <button type="button" className="btn btn-primary btn-sm fxt-plan-save" onClick={save}>{t("Enregistrer")}</button></div>}
      {error && <p className="error">{t(error)}</p>}
      {!p.focusRead && <p className="small">{t("{{f}} n’a pas encore été lue : balayez-la d’abord ; ses ancêtres (donnés par FTDNA) donneront les étapes suivantes.", { f: p.focus })}</p>}
      <div className="table-scroll"><table className="table small fxt-plan-table">
        <thead><tr><th>#</th><th>{t("Branche de départ")}</th><th>{t("État")}</th><th className="num">{t("Lues / annoncées")}</th><th className="num">{t("À lire")}</th><th className="num">{t("Durée")}</th><th></th></tr></thead>
        <tbody>{p.steps.map(s => (
          <tr key={s.start} className={s.next ? "fxt-next" : ""}>
            <td>{s.rank}</td>
            <td><a className="link" href={s.story} target="_blank" rel="noopener noreferrer"><bdi dir="ltr">{s.start}</bdi></a>
              {s.level > 0 && <span className="muted"> · {t("ancêtre {{n}}", { n: s.level })}</span>}
              {s.next && <span className="ph-badge">{t("prochaine étape")}</span>}</td>
            <td>{t(PSTATE[s.status] || s.status)}</td>
            <td className="num">{num(s.read)} / {s.announced != null ? num(s.announced) : "?"}</td>
            <td className="num">{s.toRead != null ? num(s.toRead) : "?"}</td>
            <td className="num">{s.minutes != null ? t("≈ {{m}} min", { m: num(s.minutes) }) : ""}</td>
            <td>{s.status !== "complete" && s.status !== "missing" && <button type="button" className="btn btn-ghost btn-sm fxt-plan-scan" disabled={busy} onClick={() => onScan(s.start)}>🧭 {t("Balayer")}</button>}
              {s.unread?.length > 0 && <details className="small"><summary>{t("Fichiers à lire ({{n}})", { n: num(s.unread.length + s.more) })}</summary>
                <ul dir="ltr" className="fxt-unread">{s.unread.map(u => <li key={u.name}><a className="link" href={u.url} target="_blank" rel="noopener noreferrer">{u.name}.json ↗</a></li>)}</ul>
                {s.more > 0 && <p className="muted">{t("… et {{n}} autres", { n: num(s.more) })}</p>}</details>}
              {s.status === "unread" && <a className="link small" href={s.url} target="_blank" rel="noopener noreferrer"> {s.start}.json ↗</a>}</td>
          </tr>))}</tbody>
      </table></div>
      {!p.stopReached && p.focusRead && <p className="muted small">{t("{{s}} n’est pas parmi les ancêtres de {{f}} chez FTDNA : la liste s’arrête à la racine.", { s: p.stop, f: p.focus })}</p>}
    </details>
  );
}

/** V0.9.1 « 📦 ftdnastat »: import of the whole FTDNA tree published by ftdnastat (daily, CC BY 4.0): download on a click
 *  (never automatic), or the three files sent by the administrator; then, if asked, the update of the FTDNA tree. */
const SSTEP = { start: "Préparation", package: "Description des fichiers", download: "Téléchargement", tree: "Lecture de l’arbre",
                snps: "Lecture de l’index des SNP", merge: "Écriture des branches et des comptes", build: "Mise à jour de l’arbre FTDNA", done: "Terminé", error: "Erreur" };  // i18n
const ISTATUS = { running: "en cours", done: "importé", same: "déjà à jour", error: "erreur", interrupted: "interrompu (redémarrage du serveur)" };  // i18n
const SFILES = ["ydna_tree.json.gz", "snp_index.tsv.gz", "datapackage.json"], HFILE = "y-dna-haplotree.json";
const SRC = { ftdnastat: "ftdnastat (avec âges et synonymes YFull)", haplotree: "FTDNA directement (Y-DNA Haplotree, sans âges)" };   // i18n
const ACCEPT = { "ydna_tree.json.gz": ".gz", "snp_index.tsv.gz": ".gz", "datapackage.json": "application/json", "y-dna-haplotree.json": ".json,.gz,application/json" }, acceptOf = name => ACCEPT[name];
function StatPanel({ onDone }) {
  const { t } = useTranslation();
  const [d, setD] = useState(null);
  const [snps, setSnps] = useState(true), [build, setBuild] = useState(true), [force, setForce] = useState(false);
  const [src, setSrc] = useState("ftdnastat");     // V0.9.2 ftdnastat | haplotree (the public FTDNA Y-DNA Haplotree)
  const [sent, setSent] = useState({});            // file name → File chosen
  const [step, setStep] = useState("");
  const [error, setError] = useState("");
  const timer = useRef(null);
  const load = () => api("/api/admin/phylo/ftdnastat").then(r => { setD(r); if (r.job?.running) watch(); }).catch(e => setError(e.message));
  useEffect(() => { load(); return () => clearTimeout(timer.current); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const watch = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const r = await api("/api/admin/phylo/ftdnastat/status");
        setD(x => ({ ...x, job: r.job }));
        if (r.job?.running) watch(); else { load(); if (r.job?.result && !r.job.result.same) onDone?.(); }
      } catch (e) { setError(e.message); }
    }, 1500);
  };
  const go = async () => {
    setError("");
    try { const r = await api("/api/admin/phylo/ftdnastat/import", { method: "POST", body: { source: src, snps, build, force } }); setD(x => ({ ...x, job: r.job })); watch(); }
    catch (e) { setError(e.message); }
  };
  const upload = async () => {
    setError("");
    try {
      for (const name of src === "haplotree" ? [HFILE] : SFILES) {
        const f = sent[name]; if (!f) continue;
        setStep(t("Envoi de {{f}}", { f: name }));
        const r = await fetch(`/api/admin/phylo/ftdnastat/upload?file=${encodeURIComponent(name)}`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/octet-stream" }, body: f });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || t("Erreur {{status}}", { status: r.status }));
      }
      setStep(""); setSent({});
      const r = await api("/api/admin/phylo/ftdnastat/import-files", { method: "POST", body: { source: src, build } });
      setD(x => ({ ...x, job: r.job })); watch();
    } catch (e) { setStep(""); setError(e.message); }
  };
  if (!d) return error ? <p className="error">{t(error)}</p> : null;
  const job = d.job, running = !!job?.running, last = d.imports.find(i => i.status === "done");
  const hap = src === "haplotree", first = hap ? HFILE : SFILES[0];
  const res = job && !running ? job.result : null;
  return (
    <details className="fxt-stat" open={!!job}>
      <summary>📦 {t("Arbre FTDNA complet (ftdnastat ou FTDNA)")}{last && <span className="muted"> — <bdi dir="ltr">{last.version}</bdi> · {t(SRC[last.source] || last.source)}</span>}</summary>
      <div className="fxs-src small" role="radiogroup" aria-label={t("Source de l’arbre complet")}>
        {Object.keys(SRC).map(k => <label key={k} className="check"><input type="radio" name="fxs-src" className={`fxs-src-${k}`} checked={src === k} disabled={running} onChange={() => setSrc(k)} /> {t(SRC[k])}</label>)}
      </div>
      {hap
        ? <><p className="muted small fxs-hap-info">{t("SmartDNA lit directement l’arbre public Y-DNA Haplotree de FamilyTreeDNA : une seule requête, la même que celle de la page de FTDNA, seulement quand vous cliquez (environ 10 minutes, le serveur de FTDNA envoie lentement). On y trouve les branches, leurs SNP et le nombre de tests par pays, mais aucun âge ni synonyme de SNP : les âges et les synonymes déjà connus (FTDNA Discover, ftdnastat) sont gardés. Les noms de famille, positions et allèles ne sont pas lus. Vous pouvez aussi envoyer la réponse enregistrée depuis votre navigateur.")}
            {" "}<a className="link" href={d.haplo?.page} target="_blank" rel="noopener noreferrer">Y-DNA Haplotree ↗</a></p>
          <p className="small fxt-credit" dir="ltr">{d.haplo?.credit}</p></>
        : <><p className="muted small">{t("ftdnastat publie chaque jour tout l’arbre Y de FamilyTreeDNA (branches, SNP, nombre de tests par pays, correspondances et âges YFull) sous licence CC BY 4.0. SmartDNA télécharge ces fichiers seulement quand vous cliquez (rien d’automatique), vérifie leur taille et leur empreinte SHA-256, puis met à jour les branches FTDNA. Une branche lue chez FTDNA Discover dans une version plus récente est gardée. Vous pouvez aussi envoyer les fichiers téléchargés vous-même.")}
        {" "}<a className="link" href={d.source} target="_blank" rel="noopener noreferrer">ftdnastat ↗</a></p>
      <p className="small fxt-credit" dir="ltr">{d.credit}</p></>}
      {d.scope && <Scope v={d.scope} onSaved={scope => { setD(x => ({ ...x, scope })); }} />}
      {d.stat?.branches > 0 && <p className="small fxt-stat-state">✓ {t("{{n}} branches · {{k}} tests comptés · version {{v}}", { n: num(d.stat.branches), k: num(d.stat.kits), v: d.stat.version || "?" })}</p>}
      {running
        ? <p className="small fxt-stat-progress" role="status">⏳ {t(SSTEP[job.step] || SSTEP.start)}{job.n > 0 && <> · {num(job.n)}</>} <span className="muted">· {t("lancé par {{who}}", { who: job.by })}</span></p>
        : <>
          <div className="fxt-stat-opts small">
            {!hap && <label className="check"><input type="checkbox" className="fxs-snps" checked={snps} onChange={e => setSnps(e.target.checked)} /> {t("Avec l’index des SNP (10 Mo : noms YFull des SNP)")}</label>}
            <label className="check"><input type="checkbox" className="fxs-build" checked={build} onChange={e => setBuild(e.target.checked)} /> {t("Mettre à jour l’arbre FTDNA ensuite")}</label>
            <label className="check"><input type="checkbox" className="fxs-force" checked={force} onChange={e => setForce(e.target.checked)} /> {t("Importer même si la version est déjà importée")}</label>
          </div>
          <div className="actions"><button type="button" className="btn btn-primary btn-sm fxs-go" onClick={go}>📦 {hap ? t("Lire l’arbre chez FTDNA") : t("Mettre à jour depuis ftdnastat")}</button>
            <span className="small fxs-links">{t("Fichiers lus :")}{" "}
              {(hap ? [[d.haplo?.url, "y-dna-haplotree/get"]] : SFILES.map(f => [d.base + f, f])).map(([href, label], i) =>
                <span key={label}>{i > 0 && " · "}<a className="link" href={href} target="_blank" rel="noopener noreferrer" dir="ltr">{label} ↗</a></span>)}</span></div>
          <details className="small fxs-files-box"><summary>{t("Envoyer les fichiers téléchargés")}</summary>
            <p className="muted">{hap ? t("La réponse de {{u}} enregistrée depuis votre navigateur (JSON, ou compressée en .gz).", { u: d.haplo?.url })
              : t("Les trois fichiers de {{u}} : ydna_tree.json.gz (obligatoire), snp_index.tsv.gz et datapackage.json (pour vérifier l’empreinte et connaître la version).", { u: "ftdnastat.github.io/data/latest/" })}</p>
            {(hap ? [HFILE] : SFILES).map(name => <label key={name} className="fxs-file"><bdi dir="ltr">{name}</bdi>{" "}
              <input type="file" data-file={name} accept={acceptOf(name)} disabled={!!step}
                onChange={e => setSent(x => ({ ...x, [name]: e.target.files[0] }))} /></label>)}
            {d.files.length > 0 && <p className="muted">{t("Déjà envoyés : {{f}}", { f: d.files.map(f => f.name).join(", ") })}</p>}
            <div className="actions"><button type="button" className="btn btn-ghost btn-sm fxs-send" disabled={!!step || (!sent[first] && !d.files.some(f => f.name === first))} onClick={upload}>{t("Importer les fichiers envoyés")}</button>
              {step && <span className="muted" role="status">⏳ {step}</span>}</div>
          </details>
        </>}
      {job && !running && job.error && <p className="error">{t(job.error)}</p>}
      {res?.same && <p className="small fxs-same">✓ {t("Version {{v}} déjà importée : rien à faire.", { v: res.version })}</p>}
      {res && !res.same && <p className="success small fxs-done">{t("Import {{v}} : {{n}} branches lues, {{w}} écrites, {{k}} gardées (lues chez Discover, plus récentes), {{g}} disparues · {{t}} tests", { v: res.version, n: num(res.nodes), w: num(res.written), k: num(res.kept), g: num(res.gone), t: num(res.kits) })}
        {res.build?.error && <span className="error"> — {t(res.build.error)}</span>}</p>}
      {res && !res.same && res.snpCount != null && <p className="small muted fxs-check">{t("Contrôles : {{s}} SNP · {{d}} noms en double · {{o}} parents introuvables · {{c}} enfants incohérents · {{p}} SNP sur plusieurs branches · âges connus : {{a}} branches", { s: num(res.snpCount), d: num(res.dupNames), o: num(res.orphans), c: num(res.childMismatch), p: num(res.dupSnps), a: num(res.ages?.tmrca) })}</p>}
      {error && <p className="error">{t(error)}</p>}
      {d.imports.length > 0 && <div className="table-scroll"><table className="table small fxs-imports"><tbody>{d.imports.map(i => (
        <tr key={i.id}><td>{fmt(i.startedAt)}</td><td><bdi dir="ltr">{i.version || "—"}</bdi></td><td>{i.origin === "upload" ? "📂 " : "📦 "}{t(SRC[i.source] || i.source)} · {t(ISTATUS[i.status] || i.status)}{i.error && <span className="error"> — {i.error}</span>}</td>
          <td className="num">{i.counts?.nodes != null ? t("{{n}} branches", { n: num(i.counts.nodes) }) : ""}</td></tr>))}</tbody></table></div>}
    </details>
  );
}

/** V0.9.1 the scope of the FTDNA tree of the app: the branch under which the ftdnastat branches enter it (with its ancestors) */
function Scope({ v, onSaved }) {
  const { t } = useTranslation();
  const [edit, setEdit] = useState(false);
  const [val, setVal] = useState(v.branch);
  const [error, setError] = useState("");
  const save = async e => {
    e.preventDefault(); setError("");
    try { const r = await api("/api/admin/phylo/ftdnastat/scope", { method: "PUT", body: { branch: val } }); onSaved(r.scope); setEdit(false); } catch (err) { setError(err.message); }
  };
  return (
    <div className="small fxs-scope">
      <p>{t("Portée de l’arbre FTDNA : {{b}} et ses ancêtres", { b: v.branch || t("tout le chromosome Y") })}
        {v.branches > 0 && <span className="muted"> · {t("{{n}} branches et {{s}} SNP de ftdnastat", { n: num(v.branches), s: num(v.snps) })}</span>}
        {!v.found && <span className="error"> · {t("branche pas encore importée")}</span>}
        {" "}<button type="button" className="link-btn fxs-scope-edit" onClick={() => { setVal(v.branch); setEdit(x => !x); }}>{t("Modifier")}</button></p>
      <p className="muted">{t("Tout l’arbre Y (plus de 110 000 branches et 900 000 SNP) est trop gros pour l’arbre FTDNA de l’application : seules les branches de ftdnastat sous cette branche y entrent (les branches lues chez FTDNA Discover y restent). Les nombres de tests restent disponibles pour toutes les branches. Après un changement, mettez à jour l’arbre FTDNA ; une branche sortie de la portée est signalée absente, jamais supprimée.")}</p>
      {edit && <form className="fxs-scope-form" onSubmit={save}>
        <input dir="ltr" value={val} onChange={e => setVal(e.target.value)} placeholder={v.def} aria-label={t("Branche de la portée")} />
        <button type="submit" className="btn btn-primary btn-sm fxs-scope-save">{t("Enregistrer")}</button>
        <span className="muted">{t("Vide : tout le chromosome Y (beaucoup de mémoire)")}</span></form>}
      {error && <p className="error">{t(error)}</p>}
    </div>
  );
}
