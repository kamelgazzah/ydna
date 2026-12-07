import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { resetModules } from "../../lib/modules.js";

// V0.6.3 (lot Y1) — Administration → Phylogénie: haplogroup trees, import of a YFull extract (dry run, then commit),
// member access, last imports.
const fmt = d => (d ? new Date(d).toLocaleString(locale(), { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

export default function PhyloAdmin() {
  const { t } = useTranslation();
  const [ov, setOv] = useState(null);
  const [users, setUsers] = useState([]);
  const [msg, setMsg] = useState(null);
  const reload = () => Promise.all([api("/api/admin/phylo/overview"), api("/api/admin/users")])
    .then(([o, u]) => { setOv(o); setUsers(u.users); }).catch(e => setMsg({ type: "error", text: e.message }));
  useEffect(() => { reload(); }, []);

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
                <td><strong><bdi dir="ltr">{x.root}</bdi></strong>{x.upstream && <><br /><span className="muted small">{t("sous")} <bdi dir="ltr">{x.upstream}</bdi></span></>}</td>
                <td className="small">{x.source} <bdi dir="ltr">v{x.version}</bdi></td>
                <td className="num">{x.nodes}</td><td className="num">{x.snps}</td><td className="num">{x.paragroups}</td><td className="num">{x.absent}</td>
                <td className="num small" title={t("branches ajoutées · branches déplacées · SNP ajoutés")}>{x.manual} · {x.moved} · {x.manualSnps}</td>
                <td className="small">{fmt(x.importedAt)}</td>
                <td><Link to={`/ysnp/${x.slug}`} className="link-btn">{t("Voir l’arbre")}</Link></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
      <Importer onDone={text => { setMsg({ type: "ok", text }); resetModules(); reload(); }} />
      <Access ov={ov} users={users} onChange={reload} setMsg={setMsg} />
      {ov && !ov.samplesEnabled && <p className="muted small">🔒 {t("Personnes rattachées aux branches : fonction verrouillée jusqu’à la conformité (V0.11).")}</p>}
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
      <h2>{t("Zone danger")}</h2>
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

function Importer({ onDone }) {
  const { t } = useTranslation();
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const choose = e => {
    const f = e.target.files?.[0];
    setPreview(null); setError("");
    if (!f) return setFile(null);
    if (f.size > 7 * 1024 * 1024) return setError(t("Fichier trop volumineux (7 Mo maximum)."));
    const reader = new FileReader();
    reader.onload = () => setFile({ name: f.name, content: String(reader.result) });
    reader.readAsText(f, "utf-8");
  };
  const send = async commit => {
    setBusy(commit ? "commit" : "preview"); setError("");
    try {
      const d = await api("/api/admin/phylo/import", { method: "POST", body: { filename: file.name, content: file.content, commit } });
      setPreview(d.preview);
      if (commit) {
        onDone(t("Import terminé : {{n}} branches dans l’arbre {{root}}.", { n: d.preview.nodes, root: d.preview.root }));
        setFile(null); setPreview(null);
      }
    } catch (e) {
      setError(e.message + (e.data?.errors?.length ? " — " + e.data.errors.slice(0, 5).join(" ; ") : ""));
    }
    setBusy("");
  };

  return (
    <div className="card form">
      <h2>{t("Importer un arbre YFull")}</h2>
      <p className="muted small">{t("Fichier produit par l’outil d’extraction, sur votre ordinateur, dans le dossier de l’application :")}</p>
      <pre className="ph-cmd" dir="ltr">npm run yfull:extract -- J-SK1382</pre>
      <p className="muted small">{t("L’outil télécharge l’arbre YFull (licence CC BY 4.0) et ne garde que les branches, les SNP et les âges : aucun échantillon. Réimporter une nouvelle version met à jour les branches sans effacer vos notes ; une branche absente de la nouvelle version est signalée, pas supprimée.")}</p>
      <label>{t("Fichier")}<input type="file" accept=".json,application/json" onChange={choose} /></label>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button className="btn btn-ghost" disabled={!file || !!busy} onClick={() => send(false)}>{busy === "preview" ? t("Analyse…") : t("1. Analyser")}</button>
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
            {preview.absentSamples.length > 0 && <li>{t("Absentes")} : <bdi dir="ltr">{preview.absentSamples.join(", ")}</bdi></li>}
            {(preview.keptManualNodes > 0 || preview.keptMoved > 0 || preview.keptManualSnps > 0) &&
              <li>{t("Conservé : {{n}} branche(s) ajoutée(s) à la main, {{m}} branche(s) déplacée(s) à la main, {{s}} SNP ajouté(s) à la main.", { n: preview.keptManualNodes, m: preview.keptMoved, s: preview.keptManualSnps })}</li>}
            {(preview.manualNowInSource > 0 || preview.manualSnpsReplaced > 0) &&
              <li>{t("La source contient désormais {{n}} branche(s) et {{s}} SNP ajoutés à la main : la version de la source les remplace.", { n: preview.manualNowInSource, s: preview.manualSnpsReplaced })}</li>}
          </ul>
          {preview.warningCount > 0 && <div className="warn">{t("{{n}} avertissement(s) :", { n: preview.warningCount })}<ul className="small">{preview.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div>}
        </div>
      )}
    </div>
  );
}

function Access({ ov, users, onChange, setMsg }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ userId: "", treeId: "" });
  const trees = ov?.trees || [];
  const grant = async e => {
    e.preventDefault();
    try {
      await api("/api/admin/phylo/access", { method: "POST", body: { userId: form.userId, treeId: Number(form.treeId || trees[0]?.id) } });
      setMsg({ type: "ok", text: t("Accès accordé.") }); setForm({ userId: "", treeId: "" }); onChange();
    } catch (err) { setMsg({ type: "error", text: err.message }); }
  };
  const revoke = async g => {
    if (!confirm(t("Retirer l’accès de {{email}} à l’arbre {{family}} ?", { email: g.email, family: g.root }))) return;
    try { await api(`/api/admin/phylo/access/${encodeURIComponent(g.userId)}/${g.treeId}`, { method: "DELETE" }); onChange(); }
    catch (err) { setMsg({ type: "error", text: err.message }); }
  };
  const members = users.filter(u => u.role !== "admin");
  return (
    <div className="card form">
      <h2>{t("Accès des membres")}</h2>
      <p className="muted small">{t("Un membre ne voit que les arbres d’haplogroupes auxquels vous lui avez donné accès (l’administrateur voit tout). À la connexion, un membre qui a accès à l’espace Msaken et à un arbre d’haplogroupe choisit son espace.")}</p>
      {trees.length === 0 ? <p className="muted">{t("Importez d’abord un arbre.")}</p> : (
        <form className="row3" onSubmit={grant}>
          <label>{t("Membre")}<select required value={form.userId} onChange={e => setForm({ ...form, userId: e.target.value })}>
            <option value="">{t("— choisir —")}</option>
            {members.map(u => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
          </select></label>
          <label>{t("Haplogroupe")}<select value={form.treeId || trees[0]?.id} onChange={e => setForm({ ...form, treeId: e.target.value })}>
            {trees.map(x => <option key={x.id} value={x.id}>{x.root}</option>)}
          </select></label>
          <div className="actions" style={{ alignSelf: "end" }}><button className="btn btn-primary">{t("Donner l’accès")}</button></div>
        </form>
      )}
      {ov?.grants?.length > 0 && (
        <div className="table-scroll"><table className="table">
          <thead><tr><th>{t("Membre")}</th><th>{t("Haplogroupe")}</th><th>{t("Accordé")}</th><th></th></tr></thead>
          <tbody>{ov.grants.map(g => (
            <tr key={`${g.userId}-${g.treeId}`}>
              <td><strong>{g.name}</strong><br /><bdi className="muted small">{g.email}</bdi></td>
              <td><bdi dir="ltr">{g.root}</bdi></td>
              <td className="small">{fmt(g.grantedAt)} · <bdi>{g.grantedBy}</bdi></td>
              <td><button className="link-btn danger" onClick={() => revoke(g)}>{t("Retirer")}</button></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}
