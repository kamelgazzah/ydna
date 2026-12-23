import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { HelpLink } from "../../components/help/Help.jsx";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { resetModules } from "../../lib/modules.js";
import { PHYLO_ROLES } from "./PhyloRoles.jsx";
import { BackupCell, RestoreCard, useBackupStatus } from "./TreeBackup.jsx";
import YfullUpdate from "../ysnp/YfullUpdate.jsx";
import YfullFullCard from "./YfullFullCard.jsx";
import FtdnaTreeCard from "./FtdnaTreeCard.jsx";
import RefSettingCard from "./RefSettingCard.jsx";
import { isFullYTree, extractSubtree } from "../../../../server/phylo/yfull-extract.js";

// V0.6.3 (lot Y1) — Administration → Phylogénie: haplogroup trees, import of a YFull extract (dry run, then commit),
// member access, last imports.
const fmt = d => (d ? new Date(d).toLocaleString(locale(), { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

export default function PhyloAdmin() {
  const { t } = useTranslation();
  const [ov, setOv] = useState(null);
  const [users, setUsers] = useState([]);
  const [msg, setMsg] = useState(null);
  const [upd, setUpd] = useState(null);   // V0.6.21: tree being updated from YFull
  const [para, setPara] = useState(null);  // V0.7.9: tree whose missing paragroups are checked
  const reload = () => Promise.all([api("/api/admin/phylo/overview"), api("/api/admin/users")])
    .then(([o, u]) => { setOv(o); setUsers(u.users); }).catch(e => setMsg({ type: "error", text: e.message }));
  useEffect(() => { reload(); }, []);
  const [bk, reloadBk] = useBackupStatus();     // V0.8.96: source and last JSON backup of each tree

  return (
    <div className="stack">
      {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}</div>}
      <div className="card">
        <h2>{t("Arbres d’haplogroupes")} {ov && <small>{ov.trees.length}</small>}</h2>
        {!ov ? <p className="muted">{t("Chargement…")}</p> : ov.trees.length === 0 ? <p className="muted">{t("Aucun arbre : importez le premier ci-dessous.")}</p> : (
          <div className="table-scroll"><table className="table">
            <thead><tr><th>{t("Haplogroupe")}</th><th>{t("Source")}</th><th className="num">{t("Branches")}</th><th className="num">{t("SNP")}</th><th className="num">{t("Paragroupes")}</th><th className="num">{t("Absentes de la source")}</th><th className="num">{t("Ajouts manuels")}</th><th>{t("Importé")}</th><th></th></tr></thead>
            <tbody>{ov.trees.map(x => (
              <tr key={x.id}>
                <td><strong><bdi dir="ltr">{x.root}</bdi></strong>{x.full && <> <span className="site-tag">🌍 {t("YFull complet")}</span></>}{x.ftdna && <> <span className="site-tag">🧭 {t("Arbre FTDNA")}</span></>}{x.upstream && <><br /><span className="muted small">{t("sous")} <bdi dir="ltr">{x.upstream}</bdi></span></>}</td>
                <td className="small">{x.source} <bdi dir="ltr">v{x.version}</bdi></td>
                <td className="num">{x.nodes}</td><td className="num">{x.snps}</td><td className="num">{x.paragroups}</td><td className="num">{x.absent}</td>
                <td className="num small" title={t("branches ajoutées · branches déplacées · SNP ajoutés")}>{x.manual} · {x.moved} · {x.manualSnps}</td>
                <td className="small">{fmt(x.importedAt)}</td>
                <td><Link to={`/ysnp/${x.slug}`} className="link-btn">{t("Voir l’arbre")}</Link>
                  {x.source === "YFull YTree" && !x.full && <><br /><button className="link-btn" aria-pressed={upd?.id === x.id} onClick={() => setUpd(upd?.id === x.id ? null : x)}>{t("Mettre à jour depuis YFull")}</button></>}
                  <br /><button className="link-btn" aria-pressed={para?.id === x.id} onClick={() => setPara(para?.id === x.id ? null : x)}>{t("Paragroupes manquants")}</button>
                  {" · "}<Link className="link-btn" to={`/ysnp/${encodeURIComponent(x.slug)}?journal=1`}>🕘 {t("Journal")}</Link>
                  {!x.full && !x.ftdna && <BackupCell kind="phylo" id={x.id} slug={x.slug} status={bk} onSaved={reloadBk} />}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {upd && <YfullUpdate key={upd.id} treeId={upd.id} root={upd.root} onClose={() => setUpd(null)}
                             onDone={text => { setMsg({ type: "ok", text }); reload(); }} />}
        {para && <ParagroupFix key={para.id} tree={para} onClose={() => setPara(null)} onDone={text => { setMsg({ type: "ok", text }); setPara(null); reload(); }} />}
      </div>
      <RefSettingCard />
      <YfullFullCard onDone={() => { resetModules(); reload(); }} />
      <FtdnaTreeCard onDone={() => { resetModules(); reload(); }} />
      <Importer onDone={text => { setMsg({ type: "ok", text }); resetModules(); reload(); }} />
      <RestoreCard kind="phylo" onDone={() => { resetModules(); reload(); reloadBk(); }} />
      <Access ov={ov} users={users} onChange={reload} setMsg={setMsg} />
      {ov?.batches?.length > 0 && (
        <div className="card">
          <h2>{t("Derniers imports")}</h2>
          <div className="table-scroll"><table className="table">
            <thead><tr><th>{t("Date")}</th><th>{t("Haplogroupe")}</th><th>{t("Fichier")}</th><th className="num">{t("Branches")}</th><th>{t("Par")}</th></tr></thead>
            <tbody>{ov.batches.map(b => <tr key={b.id}><td className="small">{fmt(b.createdAt)}</td><td><bdi dir="ltr">{b.root}</bdi></td><td className="small"><bdi>{b.filename}</bdi> <bdi dir="ltr" className="muted">v{b.version}</bdi></td><td className="num">{b.nodes}</td><td className="small"><bdi>{b.createdBy}</bdi></td></tr>)}</tbody>
          </table></div>
        </div>
      )}
      {ov?.trees?.length > 0 && <DangerZone trees={ov.trees} onDone={text => { setMsg({ type: "ok", text }); resetModules(); reload(); }} />}
    </div>
  );
}

// V0.7.9 — branches with sub-branches but no « X* » (made before V0.7.9), and manual « X* » left alone: preview, then fix
function ParagroupFix({ tree, onClose, onDone }) {
  const { t } = useTranslation();
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { api(`/api/admin/phylo/trees/${tree.id}/paragroups`).then(setD).catch(e => setError(e.message)); }, [tree.id]);
  const apply = async () => {
    setBusy(true); setError("");
    try {
      const r = await api(`/api/admin/phylo/trees/${tree.id}/paragroups`, { method: "POST", body: { confirm: true } });
      onDone(t("Paragroupes : {{a}} ajouté(s), {{r}} retiré(s).", { a: r.added.length, r: r.removed.length }));
    } catch (e) { setError(e.message); }
    setBusy(false);
  };
  return (
    <div className="ph-edit form ph-parafix">
      <h3>{t("Paragroupes manquants")} — <bdi dir="ltr">{tree.root}</bdi></h3>
      <p className="muted small">{t("Une branche qui a des sous-branches a son paragroupe « * » (échantillons de la branche dans aucune de ses sous-branches), sans SNP, avec pour âges le TMRCA de la branche. Depuis la V0.7.9 il est créé ou retiré automatiquement ; ceci répare les branches faites avant.")}</p>
      {error && <p className="error">{error}</p>}
      {!d && !error && <p className="muted small">{t("Chargement…")}</p>}
      {d && !d.add.length && !d.remove.length && <p className="success small">{t("Rien à réparer : chaque branche qui a des sous-branches a son paragroupe.")}</p>}
      {d?.add.length > 0 && <><p className="small">{t("À ajouter ({{n}}) :", { n: d.add.length })}</p>
        <ul className="plain small" dir="ltr">{d.add.map(x => <li key={x.name}>+ <strong>{x.name}</strong> <span className="muted">↳ {x.branch}</span></li>)}</ul></>}
      {d?.remove.length > 0 && <><p className="small">{t("À retirer, la branche n’a plus de sous-branche ({{n}}) :", { n: d.remove.length })}</p>
        <ul className="plain small" dir="ltr">{d.remove.map(x => <li key={x.name}>− {x.name}</li>)}</ul></>}
      <div className="actions">
        {(d?.add.length > 0 || d?.remove.length > 0) && <button className="btn btn-primary btn-sm" disabled={busy} onClick={apply}>{t("Réparer")}</button>}
        <button className="btn btn-ghost btn-sm" onClick={onClose}>{t("Fermer")}</button>
      </div>
    </div>
  );
}

// V0.6.9 — delete a whole tree: the exact root name must be typed (checked again by the server)
function DangerZone({ trees, onDone }) {
  const { t } = useTranslation();
  const [id, setId] = useState("");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const tree = trees.find(x => String(x.id) === String(id));
  const ok = tree && typed.trim() === tree.root;
  const del = async e => {
    e.preventDefault();
    if (!ok) return;
    setBusy(true); setError("");
    try {
      const d = await api(`/api/admin/phylo/trees/${tree.id}`, { method: "DELETE", body: { confirm: typed.trim() } });
      onDone(t("Arbre {{root}} supprimé ({{n}} branches). Il peut être réimporté.", { root: tree.root, n: d.deleted.nodes }));
      setId(""); setTyped("");
    } catch (err) { setError(err.message); }
    setBusy(false);
  };
  return (
    <div className="card form danger-zone">
      <h2>{t("Zone danger")}<HelpLink topic="admin-phylogenie" section={4} /></h2>
      <p className="small">{t("Supprimer un arbre d’haplogroupe efface définitivement ses branches, ses SNP, vos notes, vos ajouts manuels, les accès des membres et les personnes rattachées. L’historique des modifications et la liste des imports sont conservés ; l’arbre pourra être réimporté.")}</p>
      <form className="stack" onSubmit={del}>
        <label>{t("Arbre")}<select value={id} onChange={e => { setId(e.target.value); setTyped(""); setError(""); }}>
          <option value="">{t("— choisir —")}</option>
          {trees.map(x => <option key={x.id} value={x.id}>{x.root} ({x.nodes} {t("branches")})</option>)}
        </select></label>
        {tree && <>
          <label>{t("Pour confirmer, écrivez le nom de la racine : {{root}}", { root: tree.root })}
            <input dir="ltr" value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" spellCheck={false} placeholder={tree.root} /></label>
          {error && <p className="error">{error}</p>}
          <div className="actions"><button className="btn danger-solid" disabled={!ok || busy}>{busy ? t("Suppression…") : t("Supprimer définitivement cet arbre")}</button></div>
        </>}
      </form>
    </div>
  );
}

// V0.6.11 — two ways to import: directly from YFull (the server downloads the current YFull YTree from GitHub and
// keeps the haplogroup subtree), or a JSON file: an extract (npm run yfull:extract) or the full current_tree.json,
// whose subtree is extracted in the browser (only the extract is sent). Same analysis, then import.
const MAX_EXTRACT = 7 * 1024 * 1024, MAX_FULL = 80 * 1024 * 1024;

function Importer({ onDone }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState("yfull");      // yfull | file
  const [root, setRoot] = useState("");
  const [file, setFile] = useState(null);         // { name, content } (extract) or { name, full } (whole YFull tree)
  const [fileRoot, setFileRoot] = useState("");
  const [fileVersion, setFileVersion] = useState("");
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const reset = () => { setPreview(null); setError(""); };

  const choose = e => {
    const f = e.target.files?.[0];
    reset(); setFile(null);
    if (!f) return;
    if (f.size > MAX_FULL) return setError(t("Fichier trop volumineux (80 Mo maximum)."));
    const reader = new FileReader();
    reader.onload = () => {
      let d;
      try { d = JSON.parse(String(reader.result)); } catch { return setError(t("Fichier JSON illisible")); }
      if (isFullYTree(d)) return setFile({ name: f.name, full: d });
      if (f.size > MAX_EXTRACT) return setError(t("Fichier trop volumineux (7 Mo maximum)."));
      setFile({ name: f.name, content: String(reader.result) });
    };
    reader.readAsText(f, "utf-8");
  };

  // the body sent to the server: an extract (file mode); the full tree is reduced to the subtree first, here
  const fileBody = () => {
    if (!file.full) return { filename: file.name, content: file.content };
    const { extract } = extractSubtree(file.full, fileRoot, fileVersion.trim() || "local");
    return { filename: `${file.name} : ${extract.root}`, content: JSON.stringify(extract) };
  };

  const send = async commit => {
    setBusy(commit ? "commit" : "preview"); setError("");
    try {
      const d = mode === "yfull"
        ? await api("/api/admin/phylo/import-yfull", { method: "POST", body: { root: root.trim(), commit } })
        : await api("/api/admin/phylo/import", { method: "POST", body: { ...fileBody(), commit } });
      setPreview(d.preview);
      if (commit) {
        onDone(t("Import terminé : {{n}} branches dans l’arbre {{root}}.", { n: d.preview.nodes, root: d.preview.root }));
        setFile(null); setPreview(null); setRoot(""); setFileRoot("");
      }
    } catch (e) {
      setError(e.message + (e.data?.errors?.length ? " — " + e.data.errors.slice(0, 5).join(" ; ") : ""));
    }
    setBusy("");
  };
  const ready = mode === "yfull" ? root.trim().length >= 2 : file && (!file.full || fileRoot.trim().length >= 2);

  return (
    <div className="card form">
      <h2>{t("Importer un arbre YFull")}<HelpLink topic="admin-phylogenie" section={0} /></h2>
      <p className="muted small">{t("Source : arbre YFull YTree publié sur GitHub (licence CC BY 4.0). Seuls les branches, les SNP et les âges sont gardés : aucun échantillon. Réimporter une nouvelle version met à jour les branches sans effacer vos notes ni vos ajouts manuels ; une branche absente de la nouvelle version est signalée, pas supprimée.")}</p>
      <div className="tree-views" role="tablist" aria-label={t("Importer un arbre YFull")}>
        {[["yfull", "Depuis YFull (direct)"], ["file", "Fichier JSON"]].map(([v, label]) =>
          <button key={v} type="button" role="tab" aria-selected={mode === v} className={mode === v ? "tab active" : "tab"} onClick={() => { setMode(v); reset(); }}>{t(label)}</button>)}
      </div>
      {mode === "yfull" ? <>
        <label>{t("Haplogroupe (nom YFull)")}<input dir="ltr" value={root} onChange={e => { setRoot(e.target.value); reset(); }} placeholder="J-SK1382" autoComplete="off" spellCheck={false} /></label>
        <p className="muted small">{t("Le serveur télécharge la version actuelle de l’arbre YFull (environ 15 Mo, quelques secondes) et garde la sous-branche de cet haplogroupe.")}</p>
      </> : <>
        <label>{t("Fichier")}<input type="file" accept=".json,application/json" onChange={choose} /></label>
        <p className="muted small">{t("Extrait produit par l’outil (npm run yfull:extract -- J-SK1382) ou fichier YFull complet current_tree.json téléchargé depuis GitHub : dans ce cas, indiquez l’haplogroupe à garder.")}</p>
        {file?.full && <div className="row3">
          <label>{t("Haplogroupe (nom YFull)")}<input dir="ltr" value={fileRoot} onChange={e => { setFileRoot(e.target.value); reset(); }} placeholder="J-SK1382" autoComplete="off" spellCheck={false} /></label>
          <label>{t("Version YFull (facultatif)")}<input dir="ltr" value={fileVersion} onChange={e => { setFileVersion(e.target.value); reset(); }} placeholder="14.06.0" /></label>
        </div>}
      </>}
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button className="btn btn-ghost" disabled={!ready || !!busy} onClick={() => send(false)}>{busy === "preview" ? (mode === "yfull" ? t("Téléchargement et analyse…") : t("Analyse…")) : t("1. Analyser")}</button>
        <button className="btn btn-primary" disabled={!preview || !!busy} onClick={() => send(true)}>{busy === "commit" ? t("Import…") : t("2. Importer")}</button>
      </div>
      {preview && (
        <div className="import-preview">
          <p><strong><bdi dir="ltr">{preview.root}</bdi></strong> {preview.upstream && <span className="muted">({t("sous")} <bdi dir="ltr">{preview.upstream}</bdi>)</span>} — YFull YTree <bdi dir="ltr">v{preview.version}</bdi>
            {" "}· {preview.exists ? t("arbre déjà présent : mise à jour") : t("nouvel arbre")}</p>
          <div className="kpis">
            <div className="kpi"><span className="kpi-value">{preview.nodes}</span><span className="kpi-label">{t("branches")}</span></div>
            <div className="kpi"><span className="kpi-value">{preview.snps}</span><span className="kpi-label">{t("SNP")}</span></div>
            <div className="kpi"><span className="kpi-value">{preview.newNodes}</span><span className="kpi-label">{t("nouvelles")}</span></div>
            <div className="kpi"><span className="kpi-value">{preview.agesChanged}</span><span className="kpi-label">{t("âges modifiés")}</span></div>
            <div className="kpi"><span className="kpi-value">{preview.moved}</span><span className="kpi-label">{t("déplacées")}</span></div>
            <div className="kpi"><span className="kpi-value">{preview.absent}</span><span className="kpi-label">{t("absentes (signalées)")}</span></div>
          </div>
          <ul className="small">
            <li>{t("{{p}} paragroupes (*), {{d}} niveaux ; {{s}} branche(s) dont la liste de SNP change.", { p: preview.paragroups, d: preview.depth + 1, s: preview.snpChanged })}</li>
            {preview.newSamples.length > 0 && preview.exists && <li>{t("Nouvelles")} : <bdi dir="ltr">{preview.newSamples.join(", ")}</bdi></li>}
            {preview.movedSamples.length > 0 && <li>{t("Déplacées")} : <bdi dir="ltr">{preview.movedSamples.join(" ; ")}</bdi></li>}
            {preview.dropped > 0 && <li>{t("{{n}} nœud(s) écarté(s) (identifiants d’échantillon).", { n: preview.dropped })}</li>}
            {preview.absentSamples.length > 0 && <li>{t("Absentes")} : <bdi dir="ltr">{preview.absentSamples.join(", ")}</bdi></li>}
            {(preview.keptManualNodes > 0 || preview.keptMoved > 0 || preview.keptManualSnps > 0) &&
              <li>{t("Conservé : {{n}} branche(s) ajoutée(s) à la main, {{m}} branche(s) déplacée(s) à la main, {{s}} SNP ajouté(s) à la main.", { n: preview.keptManualNodes, m: preview.keptMoved, s: preview.keptManualSnps })}</li>}
            {preview.manualNowInSource > 0 &&
              <li>{t("La source contient désormais {{n}} branche(s) ajoutée(s) à la main : elles restent telles quelles (position, SNP, âges ; seuls les âges vides sont remplis).", { n: preview.manualNowInSource })}</li>}
            {preview.keptSnpMoves > 0 && <li>{t("Découpages et insertions conservés : {{n}} SNP restent dans les branches créées à la main.", { n: preview.keptSnpMoves })}</li>}
            {[...(preview.manualSnpsAgainst || []), ...(preview.snpMovesAgainst || [])].length > 0 && <li className="warn">{t("Vos choix l’emportent sur la source pour ces SNP :")}
              <ul className="plain small" dir="ltr">{[...(preview.manualSnpsAgainst || []), ...(preview.snpMovesAgainst || [])].map(x =>
                <li key={x.snp}>{t("YFull place {{snp}} sur {{yfull}}, gardé sur {{kept}} (votre choix)", { snp: x.snp, yfull: x.yfull, kept: x.kept })}</li>)}</ul></li>}
            {preview.removedCount > 0 && <li>{t("{{n}} branche(s) supprimée(s) à la main ne seront pas recréées", { n: preview.removedCount })} : <bdi dir="ltr">{preview.removedSkipped.join(", ")}</bdi></li>}
            {preview.droppedSnpMoves?.length > 0 && <li className="warn">{t("La source n’a plus {{n}} SNP déplacé(s) à la main : déplacement oublié", { n: preview.droppedSnpMoves.length })} : <bdi dir="ltr">{preview.droppedSnpMoves.join(", ")}</bdi></li>}
          </ul>
          {preview.warningCount > 0 && <div className="warn">{t("{{n}} avertissement(s) :", { n: preview.warningCount })}<ul className="small">{preview.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div>}
        </div>
      )}
    </div>
  );
}

function Access({ ov, users, onChange, setMsg }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ userId: "", treeId: "", role: "reader" });
  const trees = ov?.trees || [];
  const grant = async e => {
    e.preventDefault();
    try {
      await api("/api/admin/phylo/access", { method: "POST", body: { userId: form.userId, treeId: Number(form.treeId || trees[0]?.id), role: form.role } });
      setMsg({ type: "ok", text: t("Accès accordé.") }); setForm({ userId: "", treeId: "", role: "reader" }); onChange();
    } catch (err) { setMsg({ type: "error", text: err.message }); }
  };
  const revoke = async g => {
    if (!confirm(t("Retirer l’accès de {{email}} à l’arbre {{family}} ?", { email: g.email, family: g.root }))) return;
    try { await api(`/api/admin/phylo/access/${encodeURIComponent(g.userId)}/${g.treeId}`, { method: "DELETE" }); onChange(); }
    catch (err) { setMsg({ type: "error", text: err.message }); }
  };
  // V0.6.10: change the role of an existing access (reader ↔ contributor)
  const changeRole = async (g, role) => {
    try { await api("/api/admin/phylo/access", { method: "POST", body: { userId: g.userId, treeId: g.treeId, role } }); onChange(); }
    catch (err) { setMsg({ type: "error", text: err.message }); }
  };
  const members = users.filter(u => u.role !== "admin");
  return (
    <div className="card form">
      <h2>{t("Accès des membres")}<HelpLink topic="admin-phylogenie" section={2} /></h2>
      <p className="muted small">{t("Lecteur : consulte l’arbre. Contributeur : peut aussi ajouter, modifier et déplacer des branches, des SNP et des notes (la suppression reste à l’administrateur).")}</p>
      <p className="muted small">{t("Un membre ne voit que les arbres d’haplogroupes auxquels vous lui avez donné accès (l’administrateur voit tout). À la connexion, un membre qui a accès à l’espace Généalogie et à un arbre d’haplogroupe choisit son espace.")}</p>
      {trees.length === 0 ? <p className="muted">{t("Importez d’abord un arbre.")}</p> : (
        <form className="row4" onSubmit={grant}>
          <label>{t("Membre")}<select required value={form.userId} onChange={e => setForm({ ...form, userId: e.target.value })}>
            <option value="">{t("— choisir —")}</option>
            {members.map(u => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
          </select></label>
          <label>{t("Haplogroupe")}<select value={form.treeId || trees[0]?.id} onChange={e => setForm({ ...form, treeId: e.target.value })}>
            {trees.map(x => <option key={x.id} value={x.id}>{x.root}</option>)}
          </select></label>
          <label>{t("Rôle")}<select value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}>
            {PHYLO_ROLES.filter(([v]) => v !== "none").map(([v, label]) => <option key={v} value={v}>{t(label)}</option>)}
          </select></label>
          <div className="actions" style={{ alignSelf: "end" }}><button className="btn btn-primary">{t("Donner l’accès")}</button></div>
        </form>
      )}
      {ov?.grants?.length > 0 && (
        <div className="table-scroll"><table className="table">
          <thead><tr><th>{t("Membre")}</th><th>{t("Haplogroupe")}</th><th>{t("Rôle")}</th><th>{t("Accordé")}</th><th></th></tr></thead>
          <tbody>{ov.grants.map(g => (
            <tr key={`${g.userId}-${g.treeId}`}>
              <td><strong>{g.name}</strong><br /><bdi className="muted small">{g.email}</bdi></td>
              <td><bdi dir="ltr">{g.root}</bdi></td>
              <td><select value={g.role} onChange={e => changeRole(g, e.target.value)} aria-label={t("Rôle")}>
                {PHYLO_ROLES.filter(([v]) => v !== "none").map(([v, label]) => <option key={v} value={v}>{t(label)}</option>)}
              </select></td>
              <td className="small">{fmt(g.grantedAt)} · <bdi>{g.grantedBy}</bdi></td>
              <td><button className="link-btn danger" onClick={() => revoke(g)}>{t("Retirer")}</button></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}
