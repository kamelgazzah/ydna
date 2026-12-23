import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { HelpLink } from "../help/Help.jsx";

// V0.8.137 — « 🧭 Balayage FTDNA » of a branch: synthesis (branches of the tree found at FTDNA, known by the tree only,
// not swept yet; FTDNA branches by kind; files not read yet), proposals to decide, and the reading of FTDNA (administrator).
const nf = n => (n == null ? "—" : Number(n).toLocaleString());
const pct = (n, d) => (d ? (100 * n) / d : 0);
const pf = p => (p >= 10 || p === 0 ? Math.round(p) : p < 1 ? "<1" : p.toFixed(1)) + " %";
const story = name => `https://discover.familytreedna.com/y-dna/${encodeURIComponent(name)}/story`;
const SEG = [["same", "Retrouvées chez FTDNA"], ["only", "Connues de l’arbre seulement"], ["todo", "Pas encore balayées"]];
const KIND = { new: "FTDNA seulement", split: "Découpent une branche", doubt: "Douteuses", same: "Retrouvées", missing: "Introuvables (404)" };
const STATUS = { running: "en cours", done: "terminé", limit: "limite atteinte (reprendre pour continuer)", stopped: "arrêté", refused: "refusé par FTDNA", error: "erreur", interrupted: "interrompu (redémarrage du serveur)" };

// V0.8.141 the FTDNA tree is compared with the whole YFull tree: the same screens, YFull words
const YF = {   // i18n
  "Retrouvées chez FTDNA": "Retrouvées chez YFull", "Pas encore balayées": "Pas encore comparées", "FTDNA seulement": "YFull seulement",
  "Aucun balayage FTDNA pour cet arbre.": "Aucune comparaison avec YFull pour cet arbre.",
  "Lancez-en un depuis l’onglet « Lecture FTDNA ».": "Lancez-en une depuis l’onglet « Comparaison YFull ».",
  "Cette branche n’a pas encore été retrouvée chez FTDNA.": "Comparaison avec l’arbre YFull complet de SmartDNA.",
  "arbre FTDNA {{v}}": "YFull {{v}}", "Branches FTDNA placées sous {{name}}": "Branches YFull placées sous {{name}}",
  "Non balayées": "Non comparées", "Branches FTDNA absentes de l’arbre, à décider": "Branches YFull absentes de l’arbre, à décider",
  "Balayages de cet arbre": "Comparaisons de cet arbre", "Noter les noms FTDNA": "Noter les noms YFull",
  "{{n}} nom(s) FTDNA noté(s) sous les noms de l’arbre (annulable depuis le journal).": "{{n}} nom(s) YFull noté(s) sous les noms de l’arbre (annulable depuis le journal).",
  "Note le nom FTDNA des branches retrouvées sous un autre nom (affiché sous le nom de l’arbre ; un nom donné à la main n’est jamais remplacé)": "Note le nom YFull des branches retrouvées sous un autre nom (lien vers YFull sur la fiche de la branche)",
  "Refaire la comparaison avec l’arbre tel qu’il est maintenant (sans lire FTDNA)": "Refaire la comparaison avec l’arbre tel qu’il est maintenant",
  "Source : FamilyTreeDNA Discover — seuls la structure (noms, SNP, sous-branches) et les âges sont gardés.": "Source : l’arbre YFull complet importé dans SmartDNA (noms, SNP, sous-branches).",
  "Branches que FTDNA connaît et que l’arbre n’a pas. « Accepter » la crée sous la branche indiquée (branche manuelle, gardée par les mises à jour YFull) avec ses SNP absents de l’arbre ; les branches de l’arbre que FTDNA place dessous passent sous elle.":
    "Branches que YFull connaît et que l’arbre FTDNA n’a pas. « Accepter » la crée sous la branche indiquée (branche manuelle, gardée par les mises à jour de l’arbre FTDNA) avec ses SNP absents de l’arbre ; les branches que YFull place dessous passent sous elle.",
  "Branches FTDNA dont les SNP sont sur la branche du dessus dans l’arbre : FTDNA la découpe en deux. « Accepter » crée la branche et y descend ces SNP.":
    "Branches YFull dont les SNP sont sur la branche du dessus dans l’arbre FTDNA : YFull la découpe en deux. « Accepter » crée la branche et y descend ces SNP.",
  "Branches FTDNA retrouvées dans l’arbre (même branche, parfois sous un autre nom).": "Branches YFull retrouvées dans l’arbre FTDNA (même branche, parfois sous un autre nom).",
  "Nom FTDNA…": "Nom YFull…", "Nom FTDNA": "Nom YFull", "Branche FTDNA": "Branche YFull", "Parent FTDNA": "Parent YFull",
  "SNP retrouvés dans l’arbre / SNP de la branche FTDNA": "SNP retrouvés dans l’arbre / SNP de la branche YFull",
};
function useL(yf) {
  const { t } = useTranslation();
  return (s, o) => t(yf && YF[s] ? YF[s] : s, o);
}

function Bar({ c, total, yf }) {
  const t = useL(yf);
  return (
    <div className="fx-bar" role="img" aria-label={SEG.map(([k, l]) => `${t(l)} ${pf(pct(c[k], total))}`).join(", ")}>
      {SEG.map(([k]) => c[k] > 0 && <span key={k} className={`fx-seg fx-${k}`} style={{ width: `${pct(c[k], total)}%` }} />)}
    </div>
  );
}

export default function FtdnaScan({ slug, node, admin, onClose, onFocus, onReload, yf }) {
  const { t, i18n } = useTranslation();
  const [stack, setStack] = useState([{ id: node.id, name: node.name }]);
  const at = stack[stack.length - 1];
  const [tab, setTab] = useState("synth");
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [job, setJob] = useState(null);
  const [msg, setMsg] = useState("");

  const load = useCallback(() => {
    setError("");
    return api(`/api/phylo/ftdna/synth?tree=${encodeURIComponent(slug)}&node=${at.id}`)
      .then(r => { setD(r); if (r.job?.running) setJob(r.job); return r; })
      .catch(e => setError(e.message));
  }, [slug, at.id]);
  useEffect(() => { load().then(r => { if (r && !r.anyScan && admin) setTab("read"); }); }, [load]);   // eslint-disable-line react-hooks/exhaustive-deps

  // the scan running: followed every 1.5 s
  useEffect(() => {
    if (!job?.running && !job?.matching) return;
    const id = setInterval(() => api("/api/admin/phylo/ftdna/status").then(r => {
      setJob(r.job);
      if (r.job && !r.job.running && !r.job.matching) { load(); onReload?.(); }
    }).catch(() => {}), 1500);
    return () => clearInterval(id);
  }, [job?.running, job?.matching]);   // eslint-disable-line react-hooks/exhaustive-deps

  const busy = !!(job?.running || job?.matching);
  return (
    <>
      <div className="help-backdrop" onClick={onClose} />
      <div className="share-dialog card fx-dialog" role="dialog" aria-modal="true" aria-labelledby="fx-title" dir={i18n.dir()}>
        <div className="share-head">
          <h2 id="fx-title">{yf ? <>⇄ {t("Comparaison avec YFull")}</> : <>🧭 {t("Balayage FTDNA")}</>} — <bdi dir="ltr">{at.name}</bdi> <HelpLink topic="ysnp-ftdna" section={yf ? 6 : undefined} /></h2>
          <button type="button" className="help-close" onClick={onClose} aria-label={t("Fermer")}>✕</button>
        </div>
        {stack.length > 1 && <p className="fx-crumbs small">{stack.map((s, i) => <span key={s.id}>{i > 0 && " › "}
          {i < stack.length - 1 ? <button type="button" className="link-btn" onClick={() => setStack(stack.slice(0, i + 1))}><bdi dir="ltr">{s.name}</bdi></button> : <bdi dir="ltr"><b>{s.name}</b></bdi>}</span>)}</p>}
        <div className="fx-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "synth"} className={tab === "synth" ? "on" : ""} onClick={() => setTab("synth")}>{t("Synthèse")}</button>
          <button type="button" role="tab" aria-selected={tab === "props"} className={tab === "props" ? "on" : ""} onClick={() => setTab("props")} disabled={!d?.anyScan}>
            {t("Propositions")}{d?.ftdna?.pending > 0 && <span className="ph-badge">{nf(d.ftdna.pending)}</span>}</button>
          {admin && <button type="button" role="tab" aria-selected={tab === "read"} className={tab === "read" ? "on" : ""} onClick={() => setTab("read")}>{yf ? t("Comparaison YFull") : t("Lecture FTDNA")}</button>}
        </div>
        {error && <p className="error">{error}</p>}
        {msg && <p className="fx-msg small" role="status">{msg}</p>}
        {busy && <Progress job={job} admin={admin} />}
        {!busy && <Built job={job} />}
        {tab === "synth" && d && <Synth d={d} admin={admin} busy={busy} onDrill={k => setStack([...stack, k])} onProps={() => setTab("props")} onFocus={onFocus}
                                        slug={slug} onDone={m => { setMsg(m); load(); onReload?.(); }} />}
        {tab === "props" && d && <Proposals slug={slug} at={at} admin={admin} busy={busy} yf={yf} onFocus={onFocus} onDone={m => { setMsg(m); load(); onReload?.(); }} />}
        {tab === "read" && admin && <Compare slug={slug} at={at} node={node} yf={yf} busy={busy} onDone={m => { setMsg(m); load().then(() => setTab("synth")); onReload?.(); }} />}
        {tab === "read" && admin && !yf && <Read slug={slug} at={at} node={node} busy={busy} onStarted={j => { setJob(j); setMsg(""); }} />}
      </div>
    </>
  );
}

export function Progress({ job, admin }) {
  const { t } = useTranslation();
  const p = job.announced ? Math.min(100, pct(job.done, job.announced)) : 0;
  return (
    <div className="fx-progress" role="status">
      <div className="pred-progress-bar" role="progressbar" aria-valuenow={Math.round(p)} aria-valuemin={0} aria-valuemax={100} aria-label={t("Lecture FTDNA")}><span style={{ width: `${p}%` }} /></div>
      <p className="small">{job.building ? t("Mise à jour de l’arbre FTDNA…") : job.matching ? t("Comparaison avec l’arbre…") : t("{{done}} / {{n}} branches FTDNA · {{f}} lues · {{r}} déjà connues · {{m}} introuvables · {{e}} erreurs",
        { done: nf(job.done), n: nf(job.announced), f: nf(job.fetched), r: nf(job.reused), m: nf(job.missing), e: nf(job.failed) })}
        {job.current && <> · <bdi dir="ltr">{job.current}</bdi></>}</p>
      {admin && job.running && <button type="button" className="btn btn-ghost btn-sm" onClick={() => api("/api/admin/phylo/ftdna/stop", { method: "POST", body: {} })}>{t("Arrêter")}</button>}
    </div>
  );
}

/** V0.8.138: the update of the FTDNA tree at the end of the scan */
export function Built({ job }) {
  const { t } = useTranslation();
  if (!job || job.running || !job.built) return null;
  const b = job.built;
  return b.error ? <p className="error small">{t("Arbre FTDNA non mis à jour : {{e}}", { e: t(b.error) })}</p>
    : <p className="success small fx-built">✓ {t("Arbre FTDNA mis à jour : {{n}} branches, dont {{k}} nouvelle(s) · {{a}} absente(s) de FTDNA (gardées, signalées)", { n: nf(b.nodes), k: nf(b.newNodes), a: nf(b.absent) })}
        {" · "}<Link className="link-btn" to={`/ysnp/${encodeURIComponent(b.slug || "ftdna")}`}>{t("Voir l’arbre")}</Link></p>;
}

function Synth({ d, admin, busy, onDrill, onProps, onFocus, slug, onDone }) {
  const L = useL(d.src === "yfull");
  const [err, setErr] = useState("");
  const b = d.branches, ft = d.ftdna;
  if (!d.anyScan) return <p className="muted">{L("Aucun balayage FTDNA pour cet arbre.")} {admin ? L("Lancez-en un depuis l’onglet « Lecture FTDNA ».") : L("Un administrateur peut en lancer un.")}</p>;
  const act = async (url, body, ok) => {
    setErr("");
    try { const r = await api(url, { method: "POST", body }); onDone(ok(r)); } catch (e) { setErr(e.message); }
  };
  return (
    <div className="fx-synth">
      <h3>{L("Branches de l’arbre sous {{name}}", { name: d.node.name })} <small className="muted">{nf(b.total)}</small></h3>
      <Bar c={b} total={b.total} yf={d.src === "yfull"} />
      <ul className="fx-legend">
        {SEG.map(([k, l]) => <li key={k}><span className={`fx-key fx-${k}`} aria-hidden="true" /> {L(l)} : <b>{nf(b[k])}</b> <span className="muted">({pf(pct(b[k], b.total))})</span></li>)}
      </ul>
      <p className="small">
        {d.reading ? L("Lecture FTDNA depuis {{name}} : {{r}} branches lues sur {{n}} annoncées ({{p}})", { name: d.reading.ftdna, r: nf(d.reading.read), n: nf(d.reading.announced), p: pf(pct(d.reading.read, d.reading.announced || 0)) })
                   : L("Cette branche n’a pas encore été retrouvée chez FTDNA.")}
        {d.versions.length > 0 && <> · {L("arbre FTDNA {{v}}", { v: d.versions.join(", ") })}</>}
      </p>
      <h3>{L("Branches FTDNA placées sous {{name}}", { name: d.node.name })}</h3>
      <ul className="fx-chips">
        {["same", "new", "split", "doubt", "missing"].filter(k => !(d.src === "yfull" && k === "missing")).map(k => <li key={k} className={`fx-chip k-${k}`}>{L(KIND[k])} <b>{nf(ft[k] || 0)}</b></li>)}
      </ul>
      <p className="small">{L("{{p}} à décider · {{a}} ajoutées · {{r}} refusées", { p: nf(ft.pending), a: nf(ft.accepted), r: nf(ft.refused) })}
        {ft.pending > 0 && <> · <button type="button" className="link-btn" onClick={onProps}>{L("Voir les propositions")}</button></>}</p>
      {d.kids.length > 0 && <div className="fx-scroll">
        <table className="table fx-kids">
          <thead><tr><th>{L("Sous-branche")}</th><th className="num">{L("Branches")}</th><th>{L("Répartition")}</th>
            <th className="num">{L("Retrouvées")}</th><th className="num">{L("Arbre seulement")}</th><th className="num">{L("Non balayées")}</th>
            <th className="num" title={L("Branches FTDNA absentes de l’arbre, à décider")}>{L("FTDNA seulement")}</th></tr></thead>
          <tbody>{d.kids.map(k => (
            <tr key={k.id}>
              <td><button type="button" className="link-btn" onClick={() => onDrill({ id: k.id, name: k.name })} title={L("Détailler cette sous-branche")}><bdi dir="ltr">{k.name}</bdi></button>
                <button type="button" className="link-btn muted fx-go" onClick={() => onFocus(k.id)} title={L("Voir dans l’arbre")} aria-label={L("Voir dans l’arbre")}>↗</button></td>
              <td className="num">{nf(k.total)}</td><td className="fx-mini"><Bar c={k} total={k.total} yf={d.src === "yfull"} /></td>
              <td className="num">{pf(pct(k.same, k.total))}</td><td className="num">{pf(pct(k.only, k.total))}</td><td className="num">{pf(pct(k.todo, k.total))}</td>
              <td className="num">{k.ftNew ? nf(k.ftNew) : ""}</td>
            </tr>))}</tbody>
        </table>
      </div>}
      {d.frontier.n > 0 && <details className="fx-front">
        <summary>{L("Fichiers FTDNA pas encore lus : {{n}}", { n: nf(d.frontier.n) })}</summary>
        <p className="muted small">{L("Sous-branches annoncées par FTDNA et pas encore lues (limite atteinte, arrêt ou erreur). Relancez la lecture depuis la même branche pour les lire : les branches déjà lues ne sont pas redemandées.")}</p>
        <ul className="fx-front-list small">{d.frontier.list.map(f => <li key={f.name}><bdi dir="ltr">{f.name}</bdi> <span className="muted">— {L("sous {{p}}, à placer sous {{h}}", { p: f.parent, h: f.host })}</span></li>)}</ul>
        {d.frontier.n > d.frontier.list.length && <p className="muted small">{L("… et {{n}} autre(s)", { n: nf(d.frontier.n - d.frontier.list.length) })}</p>}
      </details>}
      {d.scans.length > 0 && <details className="fx-scans">
        <summary>{L("Balayages de cet arbre")} ({d.scans.length})</summary>
        <table className="table small"><tbody>{d.scans.map(s => (
          <tr key={s.id}><td>{new Date(s.startedAt).toLocaleString()}</td><td>{s.origin === "yfull" || s.origin === "cache" ? "⇄ " : s.origin === "file" ? "📂 " : ""}<bdi dir="ltr">{s.start}</bdi>{s.node && <> → <bdi dir="ltr">{s.node}</bdi></>}</td>
            <td>{L(STATUS[s.status] || s.status)}{s.error && <span className="error"> — {s.error}</span>}</td>
            <td className="num">{L("{{f}} lues · {{r}} réutilisées", { f: nf(s.fetched), r: nf(s.reused) })}</td><td>{s.version}</td></tr>))}</tbody></table>
      </details>}
      {admin && <div className="actions fx-acts">
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy || !ft.same}
          onClick={() => act("/api/admin/phylo/ftdna/names", { tree: slug, node: d.node.id }, r => L("{{n}} nom(s) FTDNA noté(s) sous les noms de l’arbre (annulable depuis le journal).", { n: nf(r.noted) }))}
          title={L("Note le nom FTDNA des branches retrouvées sous un autre nom (affiché sous le nom de l’arbre ; un nom donné à la main n’est jamais remplacé)")}>{L("Noter les noms FTDNA")}</button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy}
          onClick={() => act("/api/admin/phylo/ftdna/rematch", { tree: slug }, () => L("Comparaison refaite."))}
          title={L("Refaire la comparaison avec l’arbre tel qu’il est maintenant (sans lire FTDNA)")}>↻ {L("Recomparer")}</button>
      </div>}
      {err && <p className="error">{err}</p>}
      <p className="muted small fx-src">{L("Source : FamilyTreeDNA Discover — seuls la structure (noms, SNP, sous-branches) et les âges sont gardés.")}</p>
    </div>
  );
}

function Proposals({ slug, at, admin, busy, onFocus, onDone, yf }) {
  const L = useL(yf);
  const [kind, setKind] = useState("new");
  const [state, setState] = useState("pending");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [r, setR] = useState(null);
  const [pick, setPick] = useState(() => new Set());
  const [choice, setChoice] = useState({});
  const [err, setErr] = useState("");
  const [out, setOut] = useState(null);
  const load = useCallback(() => api(`/api/phylo/ftdna/proposals?tree=${encodeURIComponent(slug)}&node=${at.id}&kind=${kind}&state=${state}&q=${encodeURIComponent(q)}&page=${page}`)
    .then(x => { setR(x); setPick(new Set()); }).catch(e => setErr(e.message)), [slug, at.id, kind, state, q, page]);
  useEffect(() => { const id = setTimeout(load, 200); return () => clearTimeout(id); }, [load]);
  const decide = async items => {
    setErr(""); setOut(null);
    try {
      const x = await api("/api/admin/phylo/ftdna/decide", { method: "POST", body: { tree: slug, items } });
      setOut(x);
      onDone(L("{{n}} décision(s) enregistrée(s){{e}}.", { n: x.done.length, e: x.errors.length ? L(", {{n}} refusée(s)", { n: x.errors.length }) : "" }));
      load();
    } catch (e) { setErr(e.message); }
  };
  const can = row => admin && !busy && !row.applied && (row.decision == null || (row.kind === "doubt" && row.decision === "new"));
  const acceptable = row => can(row) && (row.kind === "new" || row.kind === "split" || (row.kind === "doubt" && row.decision === "new"));
  const rows = r?.rows || [];
  const togg = name => { const n = new Set(pick); n.has(name) ? n.delete(name) : n.add(name); setPick(n); };
  return (
    <div className="fx-props">
      <div className="fx-filters">
        <div className="fx-kinds" role="tablist">{Object.entries(KIND).filter(([k]) => !(yf && k === "missing")).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={kind === k} className={`btn btn-ghost btn-sm ${kind === k ? "on" : ""}`} onClick={() => { setKind(k); setPage(0); }}>{L(l)}</button>))}</div>
        {kind !== "same" && kind !== "missing" && <label>{L("État")} <select value={state} onChange={e => { setState(e.target.value); setPage(0); }}>
          <option value="pending">{L("À décider")}</option><option value="accepted">{L("Acceptées")}</option><option value="refused">{L("Refusées")}</option><option value="all">{L("Toutes")}</option></select></label>}
        <input className="search fx-q" dir="ltr" placeholder={L("Nom FTDNA…")} value={q} onChange={e => { setQ(e.target.value); setPage(0); }} aria-label={L("Nom FTDNA")} />
      </div>
      <p className="muted small">{{
        new: L("Branches que FTDNA connaît et que l’arbre n’a pas. « Accepter » la crée sous la branche indiquée (branche manuelle, gardée par les mises à jour YFull) avec ses SNP absents de l’arbre ; les branches de l’arbre que FTDNA place dessous passent sous elle."),
        split: L("Branches FTDNA dont les SNP sont sur la branche du dessus dans l’arbre : FTDNA la découpe en deux. « Accepter » crée la branche et y descend ces SNP."),
        doubt: L("Trop peu de SNP en commun pour décider : choisissez la branche de l’arbre qui correspond, ou « Nouvelle branche »."),
        same: L("Branches FTDNA retrouvées dans l’arbre (même branche, parfois sous un autre nom)."),
        missing: L("Sous-branches annoncées par FTDNA dont le fichier n’existe pas (404).") }[kind]}</p>
      {err && <p className="error">{err}</p>}
      {out?.errors?.length > 0 && <ul className="error small">{out.errors.map(x => <li key={x.ftdna}>{x.error}</li>)}</ul>}
      {r && !rows.length && <p className="muted">{L("Aucune branche ici.")}</p>}
      {rows.length > 0 && <div className="fx-scroll">
        <table className="table fx-ptable">
          <thead><tr>{admin && kind !== "same" && kind !== "missing" && <th></th>}<th>{L("Branche FTDNA")}</th><th>{L("Parent FTDNA")}</th><th>{L("Dans l’arbre")}</th>
            <th className="num" title={L("SNP retrouvés dans l’arbre / SNP de la branche FTDNA")}>{L("SNP")}</th><th className="num">{L("Sous-branches")}</th><th>{L("Décision")}</th></tr></thead>
          <tbody>{rows.map(row => (
            <tr key={row.ftdna} className={pick.has(row.ftdna) ? "sel" : ""}>
              {admin && kind !== "same" && kind !== "missing" && <td>{acceptable(row) && <input type="checkbox" checked={pick.has(row.ftdna)} onChange={() => togg(row.ftdna)} aria-label={row.ftdna} />}</td>}
              <td><a href={row.url} target="_blank" rel="noopener noreferrer"><bdi dir="ltr">{row.ftdna}</bdi></a>
                {row.snps.length > 0 && <div className="muted small fx-snps" dir="ltr">{row.snps.join(", ")}{row.snpCount > row.snps.length && ` … (+${row.snpCount - row.snps.length})`}</div>}</td>
              <td><bdi dir="ltr">{row.parent || "—"}</bdi></td>
              <td>{(row.node || row.host) && <button type="button" className="link-btn" onClick={() => onFocus((row.node || row.host).id)}>
                {row.node ? <bdi dir="ltr">{row.node.name}</bdi> : <>{L("sous")} <bdi dir="ltr">{row.host.name}</bdi></>}</button>}</td>
              <td className="num">{nf(row.shared)} / {nf(row.total)}</td>
              <td className="num">{nf(row.kids)}</td>
              <td className="fx-dec">
                {row.applied ? <span className="ph-badge">{L("ajoutée")}</span> : row.decision === "refused" ? <span className="ph-badge">{L("refusée")}</span>
                  : row.decision === "same" ? <span className="ph-badge">{L("même branche")}</span> : row.decision === "new" ? <span className="ph-badge">{L("nouvelle branche")}</span> : null}
                {admin && !busy && row.kind === "doubt" && row.decision == null && <span className="fx-doubt">
                  <select value={choice[row.ftdna] ?? row.candidates[0]?.id ?? ""} onChange={e => setChoice({ ...choice, [row.ftdna]: e.target.value })} aria-label={L("Branche de l’arbre")}>
                    {row.candidates.map(c => <option key={c.id} value={c.id}>{c.name} ({c.n})</option>)}</select>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={!row.candidates.length} onClick={() => decide([{ ftdna: row.ftdna, action: "same", nodeId: Number(choice[row.ftdna] ?? row.candidates[0]?.id) }])}>{L("C’est cette branche")}</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => decide([{ ftdna: row.ftdna, action: "new" }])}>{L("Nouvelle branche")}</button></span>}
                {acceptable(row) && <button type="button" className="btn btn-primary btn-sm" onClick={() => decide([{ ftdna: row.ftdna, action: "accept" }])}>{L("Accepter")}</button>}
                {can(row) && <button type="button" className="btn btn-ghost btn-sm" onClick={() => decide([{ ftdna: row.ftdna, action: "refuse" }])}>{L("Refuser")}</button>}
                {admin && !busy && !row.applied && row.decision && <button type="button" className="link-btn" onClick={() => decide([{ ftdna: row.ftdna, action: "reset" }])} title={L("Revenir à « à décider »")}>↺</button>}
              </td>
            </tr>))}</tbody>
        </table>
      </div>}
      {r && r.total > r.per && <p className="fx-pages small">
        <button type="button" className="btn btn-ghost btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>‹</button>
        {" "}{L("{{a}}–{{b}} sur {{n}}", { a: nf(page * r.per + 1), b: nf(Math.min(r.total, (page + 1) * r.per)), n: nf(r.total) })}{" "}
        <button type="button" className="btn btn-ghost btn-sm" disabled={(page + 1) * r.per >= r.total} onClick={() => setPage(page + 1)}>›</button></p>}
      {admin && pick.size > 0 && <div className="actions fx-bulk">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => decide([...pick].map(f => ({ ftdna: f, action: "accept" })))}>{L("Accepter la sélection ({{n}})", { n: pick.size })}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => decide([...pick].map(f => ({ ftdna: f, action: "refuse" })))}>{L("Refuser la sélection")}</button>
        <span className="muted small">{L("Chaque branche ajoutée s’annule depuis le journal de l’arbre (↶ Annuler).")}</span>
      </div>}
    </div>
  );
}

/** V0.8.141 a comparison without any reading at FTDNA: the FTDNA tree with the whole YFull tree (yf), any other tree with
 *  the FTDNA branches already read (scans, files sent) */
function Compare({ slug, at, node, yf, busy, onDone }) {
  const { t } = useTranslation();
  const [start, setStart] = useState(yf ? node.sourceName || node.name.replace(/\*+$/, "") : node.ftdna?.name || node.sourceName || node.name.replace(/\*+$/, ""));
  const [err, setErr] = useState("");
  const [wait, setWait] = useState(false);
  const go = async () => {
    setErr(""); setWait(true);
    try {
      const r = await api("/api/admin/phylo/ftdna/compare", { method: "POST", body: { tree: slug, node: at.id, start } });
      onDone(t("Comparaison faite depuis {{s}} ({{n}} branche(s) comparées).", { s: r.start, n: nf(r.matches) }));
    } catch (e) { setErr(e.message); }
    setWait(false);
  };
  return (
    <div className={yf ? "fx-compare" : "fx-compare fx-compare-cache"}>
      <p className="small">{yf ? t("L’arbre FTDNA est comparé avec l’arbre YFull complet de SmartDNA, à partir de la branche YFull de même nom : les branches que YFull connaît et que FTDNA n’a pas deviennent des propositions à accepter dans l’arbre FTDNA. Rien n’est lu sur Internet.")
                                : t("Comparer avec les branches FTDNA déjà lues (balayages et fichiers envoyés), sans rien lire chez FTDNA.")}</p>
      <label className="fx-start">{yf ? t("Branche YFull de départ") : t("Branche FTDNA de départ (déjà lue)")}
        <input dir="ltr" value={start} onChange={e => setStart(e.target.value)} disabled={busy || wait} /></label>
      <div className="actions"><button type="button" className={yf ? "btn btn-primary btn-sm fx-cmp" : "btn btn-ghost btn-sm fx-cmp"} onClick={go} disabled={busy || wait || !start.trim()}>
        {wait ? "…" : yf ? `⇄ ${t("Comparer avec YFull")}` : `⇄ ${t("Comparer sans lire FTDNA")}`}</button></div>
      {err && <p className="error">{t(err)}</p>}
      {!yf && <hr />}
    </div>
  );
}

/** the reading of FTDNA from a branch; without slug (V0.8.138, « 🧭 Arbre FTDNA »): for the FTDNA tree only */
export function Read({ slug, at, node, busy, onStarted, start0 }) {
  const { t } = useTranslation();
  const [start, setStart] = useState(start0 || (node ? node.ftdna?.name || node.sourceName || node.name : ""));   // V0.8.142 start0: a proposition
  const [p, setP] = useState(null);
  const [max, setMax] = useState(2000);
  const [refresh, setRefresh] = useState(false);
  const [build, setBuild] = useState(true);
  const [accept, setAccept] = useState(false);
  const [err, setErr] = useState("");
  const [wait, setWait] = useState(false);
  const where = slug ? { tree: slug, node: at.id } : {};
  const probe = async () => {
    setErr(""); setP(null); setWait(true);
    try { const r = await api("/api/admin/phylo/ftdna/probe", { method: "POST", body: { ...where, start } }); setP(r); setMax(Math.min(r.maxDefault, Math.max(1, r.toRead))); }
    catch (e) { setErr(e.message); }
    setWait(false);
  };
  const run = async () => {
    setErr("");
    try { const r = await api("/api/admin/phylo/ftdna/scan", { method: "POST", body: { ...where, start: p.start, max, refresh, build: slug ? build : true, accept } }); onStarted(r.job); }
    catch (e) { setErr(e.message); }
  };
  const minutes = p ? Math.ceil((Math.min(max, refresh ? p.announced : p.toRead) * p.delayMs) / 60000) : 0;
  return (
    <div className="fx-read">
      <p className="warn small">{t("FamilyTreeDNA demande aux programmes de ne pas lire ces fichiers (robots.txt) et ne publie pas son arbre sous licence libre. La lecture se fait à votre demande et sous votre responsabilité : un fichier par seconde au plus, sous le nom de l’application, arrêt immédiat si FTDNA refuse. Seuls la structure et les âges sont gardés (noms, SNP, sous-branches, âges).")}</p>
      <label className="fx-start">{t("Branche FTDNA de départ (nom ou adresse)")}
        <input dir="ltr" value={start} onChange={e => { setStart(e.target.value); setP(null); }} placeholder="J-L192 · https://discover.familytreedna.com/y-dna/J-L192/story" disabled={busy} /></label>
      <p className="muted small">{slug ? t("Elle doit correspondre à la branche {{name}} de cet arbre : la comparaison part d’elles deux.", { name: at.name })
                                         : t("Les branches lues s’ajoutent à l’arbre FTDNA ; leurs ancêtres les rattachent à la racine de FTDNA.")}</p>
      <button type="button" className="btn btn-ghost btn-sm" onClick={probe} disabled={busy || wait || !start.trim()}>{wait ? "…" : t("Estimer (1 fichier lu)")}</button>
      {p && <div className="fx-probe">
        <p><bdi dir="ltr"><b>{p.start}</b></bdi>{p.parent && <span className="muted"> ({t("sous")} <bdi dir="ltr">{p.parent}</bdi>)</span>} · {t("arbre FTDNA {{v}}", { v: p.version || "?" })}</p>
        <ul className="small">
          <li>{t("{{n}} branches annoncées (elle comprise), {{k}} sous-branches directes", { n: nf(p.announced), k: nf(p.children) })}</li>
          <li>{t("Déjà lues dans cette version : {{n}} · à lire : ≈ {{r}}", { n: nf(p.reusable), r: nf(p.toRead) })}</li>
          {p.node ? <li className={p.sharedWithNode ? "" : "error"}>{p.sharedWithNode ? t("{{n}} SNP en commun avec {{name}}", { n: p.sharedWithNode, name: p.node.name })
                                                                          : t("Aucun SNP en commun avec {{name}} : vérifiez que c’est bien la même branche.", { name: p.node.name })}</li>
                  : <li>{t("{{n}} ancêtre(s) jusqu’à la racine de FTDNA", { n: nf(p.ancestors) })}</li>}
        </ul>
        <div className="fx-row">
          <label>{t("Fichiers à lire au plus")} <input type="number" min={1} max={p.maxLimit} value={max} onChange={e => setMax(Math.max(1, Math.min(p.maxLimit, Number(e.target.value) || 1)))} disabled={busy} /></label>
          <label className="check"><input type="checkbox" checked={refresh} onChange={e => setRefresh(e.target.checked)} disabled={busy} /> {t("Relire aussi les branches déjà lues")}</label>
          <label className="check fx-build"><input type="checkbox" checked={slug ? build : true} onChange={e => setBuild(e.target.checked)} disabled={busy || !slug} /> {t("Mettre à jour l’arbre FTDNA à la fin du balayage")}</label>
        </div>
        <p className="small">{t("Durée estimée : ≈ {{m}} min. Au-delà de la limite, la lecture s’arrête et reprend plus tard là où elle s’est arrêtée.", { m: nf(minutes) })}</p>
        <label className="check"><input type="checkbox" checked={accept} onChange={e => setAccept(e.target.checked)} disabled={busy} /> {t("J’ai lu l’avertissement ci-dessus et je décide de lire FTDNA")}</label>
        <div className="actions"><button type="button" className="btn btn-primary btn-sm" onClick={run} disabled={busy || !accept}>{t("Lancer le balayage")}</button></div>
      </div>}
      {err && <p className="error">{err}</p>}
    </div>
  );
}
