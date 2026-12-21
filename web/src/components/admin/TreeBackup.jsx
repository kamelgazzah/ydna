import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";

// V0.8.96 — JSON backup of one tree (family or Y-SNP) and restore from such a file, with a redundancy check.
const fmt = d => (d ? new Date(d).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" }) : "—");

export function useBackupStatus() {
  const [st, setSt] = useState(null);
  const load = () => api("/api/admin/backup/status").then(setSt).catch(() => setSt({ source: "db", family: {}, phylo: {} }));
  useEffect(() => { load(); }, []);
  return [st, load];
}

/** In front of a tree: where it is read from, its last JSON backup, and the download button. */
export function BackupCell({ kind, id, slug, status, onSaved }) {
  const { t } = useTranslation();
  const last = status?.[kind]?.[id];
  const href = kind === "family" ? `/api/admin/backup/family/${encodeURIComponent(slug)}` : `/api/admin/backup/phylo/${id}`;
  const warn = e => {
    if (kind === "family" && !window.confirm(t("Ce fichier contient des personnes réelles, dont des vivants. Gardez-le en lieu sûr et ne le publiez pas. Télécharger ?"))) {
      e.preventDefault(); return;
    }
    setTimeout(() => onSaved?.(), 1500);
  };
  return (
    <div className="bk-cell small">
      <span className="bk-src" title={t("Source des données de cet arbre")}>{status?.source === "json" ? "📄 " + t("Lecture : fichier JSON") : "🗄 " + t("Lecture : base de données")}</span>
      <span className="muted">{last ? t("Dernière sauvegarde JSON : {{d}}", { d: fmt(last.at) }) : t("Jamais sauvegardé en JSON")}</span>
      <a className="btn btn-ghost btn-sm" href={href} download onClick={warn}>💾 {t("Télécharger en JSON")}</a>
    </div>
  );
}

const relText = (t, r) => ({ same: t("identique à cet arbre"), child: t("déjà contenu dans cet arbre (le fichier en est une partie)"),
  parent: t("contient tout cet arbre (le fichier en est le parent)"), partial: t("en partie commun avec cet arbre") }[r] || r);

/** « Restaurer depuis un fichier JSON »: preview, redundancy and solutions, restore, then the list of restores (undo). */
export function RestoreCard({ kind, onDone }) {
  const { t } = useTranslation();
  const [file, setFile] = useState(null);       // { name, data }
  const [pv, setPv] = useState(null);
  const [choice, setChoice] = useState(null);   // index in pv.solutions
  const [slug, setSlug] = useState("");
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(null);
  const [list, setList] = useState([]);
  const loadList = () => api(`/api/admin/backup/restores?kind=${kind}`).then(r => setList(r.restores)).catch(() => {});
  useEffect(() => { loadList(); }, [kind]);

  const pick = async e => {
    const f = e.target.files?.[0]; e.target.value = "";
    setPv(null); setErr(""); setDone(null); setFile(null); setSure(false);
    if (!f) return;
    if (f.size > 40 * 1024 * 1024) return setErr(t("Fichier trop grand (40 Mo au plus)"));
    let data;
    try { data = JSON.parse(await f.text()); } catch { return setErr(t("Fichier illisible : ce n’est pas du JSON")); }
    setBusy(true);
    try {
      const p = await api("/api/admin/backup/preview", { method: "POST", body: { file: data, fileName: f.name } });
      if (p.kind !== kind) throw new Error(kind === "family" ? t("Ce fichier est un arbre Y-SNP : restaurez-le dans l’onglet Phylogénie") : t("Ce fichier est un arbre généalogique : restaurez-le dans l’onglet Arbres"));
      setFile({ name: f.name, data }); setPv(p); setSlug(p.slug); setChoice(0);
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const sol = pv?.solutions?.[choice];
  const go = async () => {
    setBusy(true); setErr("");
    try {
      const r = await api("/api/admin/backup/restore", { method: "POST", body: { file: file.data, fileName: file.name,
        slug: sol.action === "new" ? slug.trim().toLowerCase() : undefined, into: sol.action === "into" ? sol.slug : undefined, force: sol.action === "new" && Boolean(sol.confirm) } });
      setDone(r); setPv(null); setFile(null); loadList(); onDone?.();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const undo = async r => {
    if (!window.confirm(t("Annuler la restauration « {{s}} » ? Ce qu’elle a créé sera supprimé.", { s: r.slug }))) return;
    try { await api(`/api/admin/backup/restores/${r.id}/undo`, { method: "POST" }); loadList(); onDone?.(); setErr(""); }
    catch (x) { setErr(x.message); }
  };
  const solLabel = s => s.action === "open" ? t("Ne rien restaurer : l’arbre « {{s}} » contient déjà ces données", { s: s.slug })
    : s.action === "into" ? t("Compléter l’arbre « {{s}} » avec les personnes qui lui manquent (rien n’est modifié ni dupliqué)", { s: s.slug })
      : s.replaces ? t("Restaurer comme nouvel arbre, puis supprimer l’arbre « {{s}} » plus petit (Zone danger) une fois ses {{n}} échantillon(s) déplacés", { s: s.replaces, n: s.samples })
        : t("Restaurer comme nouvel arbre");
  const openHref = s => kind === "family" ? `/tree?f=${encodeURIComponent(s)}` : `/ysnp/${encodeURIComponent(s)}`;
  const st = pv?.stats;

  return (
    <div className="card form bk-restore">
      <h2>{t("Restaurer depuis un fichier JSON")}</h2>
      <p className="muted small">{kind === "family"
        ? t("Fichier téléchargé par « Télécharger en JSON ». Une personne déjà présente (même id, mêmes noms) est reprise telle quelle, jamais modifiée ; un id libre est gardé ; un id déjà pris reçoit un nouveau numéro.")
        : t("Fichier téléchargé par « Télécharger en JSON » : branches, SNP, pays et sources, sans échantillons. Un id de branche libre est gardé ; sinon un nouveau numéro est donné.")}</p>
      <label className="btn btn-primary btn-sm bk-file">{busy && !pv ? t("Analyse…") : t("Choisir un fichier JSON")}
        <input type="file" accept=".json,application/json" onChange={pick} hidden /></label>
      {err && <p className="error" role="alert">{err}</p>}
      {done && <p className="success" role="status">{done.kind === "family"
        ? t("Restauré dans « {{s}} » : {{a}} personne(s) ajoutée(s) à l’arbre, {{m}} mariage(s) créé(s).", { s: done.slug, a: done.stats.added, m: done.stats.marriagesCreated })
        : t("Arbre « {{s}} » restauré : {{n}} branches, {{p}} SNP.", { s: done.slug, n: done.stats.nodesCreated, p: done.stats.snpsCreated })}{" "}
        <Link to={openHref(done.slug)}>{t("Ouvrir l’arbre")}</Link></p>}
      {pv && (
        <div className="bk-preview">
          <p><b><bdi>{pv.name}</bdi></b> {pv.nameAr && <bdi dir="rtl" className="muted">{pv.nameAr}</bdi>} · <span dir="ltr" className="muted">{pv.fileSlug}</span>
            <br /><span className="muted small">{t("Fichier du {{d}}, SmartDNA {{v}}", { d: fmt(pv.exportedAt), v: pv.appVersion || "?" })}</span></p>
          {kind === "family" ? <ul className="small">
            <li>{t("{{n}} personne(s), {{o}} conjoint(s) d’autres arbres, {{m}} mariage(s)", { n: st.persons, o: st.outside, m: st.marriages })}</li>
            <li>{t("{{r}} déjà présente(s), reprises telles quelles · {{k}} recréée(s) avec leur id · {{w}} avec un nouvel id", { r: st.reuse, k: st.keep, w: st.new })}</li>
            {st.lostParents > 0 && <li className="warn">{t("{{n}} lien(s) de parenté vers des personnes absentes du fichier : non repris (le nom écrit du parent reste)", { n: st.lostParents })}</li>}
          </ul> : <ul className="small">
            <li>{t("{{n}} branches, {{s}} SNP, {{c}} pays, {{a}} alias", { n: st.nodes, s: st.snps, c: st.countries, a: st.aliases })}</li>
            <li>{t("{{k}} branche(s) avec leur id · {{w}} avec un nouvel id", { k: st.keep, w: st.new })}</li>
          </ul>}
          <h3>{t("Redondance avec les arbres existants")}</h3>
          {kind === "family" ? (pv.overlap.families.length ? <ul className="small">{pv.overlap.families.map(x => (
            <li key={x.slug}><b>{x.nameLat || x.slug}</b> <bdi dir="rtl" className="muted">{x.nameAr}</bdi> — {t("{{n}} personne(s) en commun sur {{s}}", { n: x.shared, s: x.size })} : {relText(t, x.relation)}</li>))}
          </ul> : <p className="small">✓ {t("Aucune personne du fichier n’est déjà dans un arbre.")}</p>)
            : (pv.overlap.trees.length ? <ul className="small">{pv.overlap.trees.map(x => (
              <li key={x.slug}><b dir="ltr">{x.root}</b> — {t("{{n}} branche(s) en commun sur {{s}}", { n: x.shared, s: x.size })} : {relText(t, x.relation)}</li>))}
            </ul> : <p className="small">✓ {t("Aucune branche du fichier n’existe déjà dans un arbre.")}</p>)}
          {kind === "family" && pv.overlap.twins?.length > 0 && <p className="small warn">⚠ {t("Doublons probables sous un autre id (même prénom, prénom du père et nom) : {{l}}. Vérifiez après la restauration.",
            { l: pv.overlap.twins.map(x => `${x.slug} (${x.n})`).join(", ") })}</p>}
          <fieldset className="bk-solutions">
            <legend>{t("Solution")}</legend>
            {pv.solutions.map((s, i) => (
              <label key={i} className="bk-sol"><input type="radio" name={`bk-sol-${kind}`} checked={choice === i} onChange={() => { setChoice(i); setSure(false); }} />{" "}
                {solLabel(s)}{s.recommended && <span className="badge"> {t("recommandé")}</span>}</label>))}
          </fieldset>
          {sol?.action === "new" && <label className="small">{t("Identifiant (adresse)")}{" "}
            <input className="search" dir="ltr" value={slug} maxLength={41} onChange={e => setSlug(e.target.value)} pattern="[a-z0-9][a-z0-9-]{1,40}" /></label>}
          {sol?.action === "new" && sol.confirm && <label className="small bk-sure"><input type="checkbox" checked={sure} onChange={e => setSure(e.target.checked)} />{" "}
            {t("Je confirme : créer un second arbre avec des données déjà présentes")}</label>}
          <div className="actions">
            {sol?.action === "open" ? <Link className="btn btn-primary btn-sm" to={openHref(sol.slug)}>{t("Ouvrir l’arbre")}</Link>
              : <button className="btn btn-primary btn-sm" disabled={busy || (sol?.action === "new" && (!slug.trim() || (sol.confirm && !sure)))} onClick={go}>{busy ? t("Restauration…") : t("Restaurer")}</button>}
            <button className="btn btn-ghost btn-sm" onClick={() => { setPv(null); setFile(null); }}>{t("Annuler")}</button>
          </div>
        </div>
      )}
      {list.length > 0 && <details className="bk-list"><summary>{t("Restaurations ({{n}})", { n: list.length })}</summary>
        <div className="table-scroll"><table className="table small">
          <thead><tr><th>{t("Date")}</th><th>{t("Arbre")}</th><th>{t("Fichier")}</th><th>{t("Par")}</th><th></th></tr></thead>
          <tbody>{list.map(r => <tr key={r.id}><td>{fmt(r.createdAt)}</td><td dir="ltr">{r.slug}{r.stats?.mode === "into" ? " (+)" : ""}</td><td><bdi>{r.fileName}</bdi></td><td><bdi>{r.createdBy}</bdi></td>
            <td>{r.undoneAt ? <span className="muted">{t("annulée le {{d}}", { d: fmt(r.undoneAt) })}</span> : <button className="link-btn danger" onClick={() => undo(r)}>{t("Annuler")}</button>}</td></tr>)}</tbody>
        </table></div></details>}
    </div>
  );
}

/** Top of Administration: database in use, space used and left (V0.8.96). */
export function DbBadge({ onOpen }) {
  const { t } = useTranslation();
  const [u, setU] = useState(null);
  useEffect(() => { api("/api/admin/system/usage").then(setU).catch(() => {}); }, []);
  if (!u) return null;
  const mb = b => `${(b / 1048576).toLocaleString(locale(), { maximumFractionDigits: b < 10 * 1048576 ? 1 : 0 })} ${t("Mo")}`;
  const name = { neon: "Neon", layerbase: "Layerbase", local: t("PostgreSQL local"), hosted: t("PostgreSQL hébergé") }[u.provider] || u.provider;
  const used = u.limitBytes ? u.bytes / u.limitBytes : null;
  const lvl = used == null ? "" : used >= 0.9 ? "critical" : used >= 0.7 ? "warning" : "good";
  return (
    <button type="button" className={`db-badge ${lvl}`} onClick={onOpen} title={t("Base de données en cours d’utilisation")}>
      🗄 <b>{name}</b> · <bdi dir="ltr">{mb(u.bytes)}{u.limitBytes ? ` / ${mb(u.limitBytes)}` : ""}</bdi>
      {u.limitBytes ? <> · {t("{{n}} libres", { n: mb(Math.max(0, u.limitBytes - u.bytes)) })}</> : null}
    </button>
  );
}
