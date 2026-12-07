import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { HelpLink } from "../../components/help/Help.jsx";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";

// V0.6.9 — manual editing of a Y-SNP tree by the admin (V0.6.10: also by a contributor of the tree; deleting a branch stays admin only), in the card of a branch: sub-branch, edit, move, delete
// (typed confirmation, checked by the server), SNPs added by hand, history; persons attached to the branch (genetic
// data, locked in production until V0.11). Re-imports keep these changes (see server/phylo/importer.js).
const NODE_PHRASE = "supprimer cette branche";
const AGES = [["formed", "Formation"], ["formedLow", "Formation (min)"], ["formedHigh", "Formation (max)"],
              ["tmrca", "TMRCA"], ["tmrcaLow", "TMRCA (min)"], ["tmrcaHigh", "TMRCA (max)"]];
const norm = s => s.trim().toLowerCase().replace(/\s+/g, " ");

function AgeFields({ v, set }) {
  const { t } = useTranslation();
  return (
    <div className="ages">
      {AGES.map(([k, label]) => (
        <label key={k} className="small">{t(label)}
          <input type="number" min="0" max="200000" step="1" dir="ltr" value={v[k] ?? ""} onChange={e => set({ ...v, [k]: e.target.value })} /></label>
      ))}
    </div>
  );
}

const agesOf = n => Object.fromEntries(AGES.map(([k]) => [k, n?.[k] ?? ""]));
const agesBody = v => Object.fromEntries(AGES.map(([k]) => [k, v[k] === "" || v[k] == null ? null : Number(v[k])]));

/** Buttons and forms of the admin under the branch card */
export function NodeAdminActions({ node, tree, onReload, admin }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState(null);   // add | edit | move | delete | history
  const [msg, setMsg] = useState(null);
  // the message of an action stays on the branch the action selects (a new sub-branch, the parent after a deletion)
  useEffect(() => { setMode(null); setMsg(m => (m?.for === node.id ? m : null)); }, [node.id]);
  const done = (text, selectId) => { setMode(null); setMsg({ type: "ok", text, for: selectId }); onReload(selectId); };
  const isRoot = node.parentId == null;
  const btn = (m, label, cls = "btn btn-ghost btn-sm") =>
    <button className={cls} aria-pressed={mode === m} onClick={() => { setMode(mode === m ? null : m); setMsg(null); }}>{label}</button>;
  return (
    <>
      <h3>{admin ? t("Édition (administrateur)") : t("Édition (contributeur)")}<HelpLink topic="ysnp-contribuer" section={0} /></h3>
      {msg && <p className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}</p>}
      <div className="ph-admin-actions">
        {btn("add", t("+ Sous-branche"))}
        {node.manual && btn("edit", t("Modifier"))}
        {!isRoot && btn("move", t("Déplacer"))}
        {!isRoot && admin && btn("delete", t("Supprimer"), "btn btn-ghost btn-sm danger")}
        {btn("history", t("Historique"))}
      </div>
      {!node.manual && <p className="muted small">{t("Branche de la source : son nom, ses âges et ses SNP d’origine reviennent à chaque import ; vous pouvez ajouter des notes, des SNP et la déplacer.")}</p>}
      {mode === "add" && <BranchForm parent={node} onCancel={() => setMode(null)} onDone={done} />}
      {mode === "edit" && <BranchForm node={node} onCancel={() => setMode(null)} onDone={done} />}
      {mode === "move" && <MoveForm node={node} tree={tree} onCancel={() => setMode(null)} onDone={done} />}
      {mode === "delete" && <DeleteForm node={node} onCancel={() => setMode(null)} onDone={done} />}
      {mode === "history" && <History node={node} />}
    </>
  );
}

function BranchForm({ parent, node, onCancel, onDone }) {
  const { t } = useTranslation();
  const [name, setName] = useState(node?.name || "");
  const [snps, setSnps] = useState("");
  const [ages, setAges] = useState(agesOf(node));
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async e => {
    e.preventDefault(); setBusy(true); setError("");
    try {
      if (node) {
        await api(`/api/phylo/nodes/${node.id}`, { method: "PATCH", body: { name: name.trim(), ...agesBody(ages) } });
        onDone(t("Branche modifiée."), node.id);
      } else {
        const d = await api(`/api/phylo/nodes/${parent.id}/children`, { method: "POST", body: { name: name.trim(), snps, notes, ...agesBody(ages) } });
        onDone(t("Sous-branche {{name}} ajoutée.", { name: name.trim() }), d.id);
      }
    } catch (err) { setError(err.message); }
    setBusy(false);
  };
  return (
    <form className="ph-edit form" onSubmit={save}>
      {parent && <p className="small">{t("Nouvelle sous-branche de")} <bdi dir="ltr"><strong>{parent.name}</strong></bdi></p>}
      <label>{t("Nom de la branche")}<input required dir="ltr" maxLength={60} value={name} onChange={e => setName(e.target.value)} placeholder="J-FT123456" /></label>
      {!node && <label>{t("SNP (séparés par des virgules ; alias après /)")}
        <input dir="ltr" value={snps} onChange={e => setSnps(e.target.value)} placeholder="FT123456/Y98765, FT123457" /></label>}
      <p className="muted small">{t("Âges en années avant le présent (1950), facultatifs.")}</p>
      <AgeFields v={ages} set={setAges} />
      {!node && <label>{t("Notes")}<textarea rows={3} maxLength={5000} value={notes} onChange={e => setNotes(e.target.value)} /></label>}
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button className="btn btn-primary btn-sm" disabled={busy || !name.trim()}>{t("Enregistrer")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Annuler")}</button>
      </div>
    </form>
  );
}

function MoveForm({ node, tree, onCancel, onDone }) {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  // the branch itself and its sub-branches cannot become its parent
  const banned = useMemo(() => {
    const s = new Set();
    const walk = n => { s.add(n.id); n.children.forEach(walk); };
    walk(tree.byId.get(node.id));
    return s;
  }, [node.id, tree]);
  const results = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (k.length < 2) return [];
    return [...tree.byId.values()].filter(n => !banned.has(n.id) && n.id !== node.parentId && n.name.toLowerCase().includes(k)).slice(0, 20);
  }, [q, tree, banned, node.parentId]);
  const move = async body => {
    setError("");
    try {
      await api(`/api/phylo/nodes/${node.id}`, { method: "PATCH", body });
      onDone(body.resetParent ? t("Position d’origine rétablie au prochain import.") : t("Branche déplacée."), node.id);
    } catch (err) { setError(err.message); }
  };
  return (
    <div className="ph-edit form">
      <label>{t("Nouvelle branche parente")}<input dir="ltr" value={q} onChange={e => setQ(e.target.value)} placeholder={t("Rechercher une branche…")} /></label>
      {results.length > 0 && <div className="ph-search-results">{results.map(n => (
        <button key={n.id} className="link-btn" onClick={() => move({ parentId: n.id })}><bdi dir="ltr">{n.name}</bdi></button>))}</div>}
      {!node.manual && <p className="muted small">{t("Une branche de la source déplacée à la main reste à sa nouvelle place lors des imports suivants.")}</p>}
      {node.manualParent && <button className="link-btn" onClick={() => move({ resetParent: true })}>{t("Rendre sa position à la source au prochain import")}</button>}
      {error && <p className="error">{error}</p>}
      <div className="actions"><button className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Annuler")}</button></div>
    </div>
  );
}

function DeleteForm({ node, onCancel, onDone }) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const ok = norm(typed) === NODE_PHRASE;
  if (node.children.length) return <div className="confirm-box"><p>{t("Cette branche a {{n}} sous-branche(s) : supprimez-les ou déplacez-les d’abord.", { n: node.children.length })}</p></div>;
  const del = async e => {
    e.preventDefault(); setError("");
    try {
      await api(`/api/admin/phylo/nodes/${node.id}`, { method: "DELETE", body: { confirm: typed } });
      onDone(t("Branche {{name}} supprimée.", { name: node.name }), node.parentId);
    } catch (err) { setError(err.message); }
  };
  return (
    <form className="confirm-box" onSubmit={del}>
      <p>{t("Supprimer la branche {{name}}, ses SNP et ses notes ?", { name: node.name })}</p>
      {!node.manual && <p className="warn small">{t("C’est une branche de la source : elle reviendra au prochain import.")}</p>}
      <label className="phrase">{t("Pour confirmer, écrivez : {{p}}", { p: NODE_PHRASE })}
        <input value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" spellCheck={false} className={typed && !ok ? "bad" : ""} /></label>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button className="btn danger-solid btn-sm" disabled={!ok}>{t("Supprimer la branche")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Annuler")}</button>
      </div>
    </form>
  );
}

const ACTIONS = { "node-add": "Branche ajoutée", "node-edit": "Branche modifiée", "node-move": "Branche déplacée", "node-delete": "Branche supprimée",
  "snp-add": "SNP ajouté(s)", "snp-remove": "SNP retiré", notes: "Notes", "sample-add": "Personne rattachée", "sample-edit": "Personne rattachée modifiée",
  "sample-remove": "Personne rattachée retirée", import: "Import" };

function summary(h) {
  const c = h.changes || {};
  if (h.action === "node-add") return [c.parent && `↳ ${c.parent}`, c.snps?.length && c.snps.join(", ")].filter(Boolean).join(" · ");
  if (h.action === "snp-add") return (c.snps || []).join(", ");
  if (h.action === "snp-remove") return c.snp;
  if (h.action === "node-edit" || h.action === "node-move")
    return Object.keys(c.after || {}).map(k => `${k}: ${c.before?.[k] ?? "—"} → ${c.after[k] ?? "—"}`).join(" · ");
  return "";
}

function History({ node }) {
  const { t } = useTranslation();
  const [h, setH] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { api(`/api/phylo/nodes/${node.id}/history`).then(d => setH(d.history)).catch(e => setError(e.message)); }, [node.id]);
  if (error) return <p className="error">{error}</p>;
  if (!h) return <p className="muted small">{t("Chargement…")}</p>;
  if (!h.length) return <p className="muted small">{t("Aucune modification manuelle enregistrée.")}</p>;
  return (
    <ul className="plain ph-hist">{h.map(x => (
      <li key={x.id}>
        <span className="muted">{new Date(x.at).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" })}</span> — {t(ACTIONS[x.action] || x.action)}
        {summary(x) && <> : <bdi dir="ltr">{summary(x)}</bdi></>} <span className="muted">· <bdi>{x.user}</bdi></span>
      </li>))}
    </ul>
  );
}

/** Admin: add SNPs by hand to a branch */
export function SnpAdd({ node, onReload }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { setOpen(false); setText(""); setError(""); }, [node.id]);
  const add = async e => {
    e.preventDefault(); setError("");
    try { await api(`/api/phylo/nodes/${node.id}/snps`, { method: "POST", body: { snps: text } }); setOpen(false); setText(""); onReload(node.id); }
    catch (err) { setError(err.message); }
  };
  if (!open) return <button className="link-btn" onClick={() => setOpen(true)}>{t("+ Ajouter des SNP")}</button>;
  return (
    <form className="ph-edit form" onSubmit={add}>
      <label>{t("SNP (séparés par des virgules ; alias après /)")}<input dir="ltr" autoFocus value={text} onChange={e => setText(e.target.value)} placeholder="FT123456/Y98765, FT123457" /></label>
      {error && <p className="error">{error}</p>}
      <div className="actions"><button className="btn btn-primary btn-sm" disabled={!text.trim()}>{t("Ajouter")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>{t("Annuler")}</button></div>
    </form>
  );
}

export async function removeSnp(snp, t, onReload, nodeId) {
  if (!confirm(t("Retirer le SNP {{name}} ajouté à la main ?", { name: snp.name }))) return;
  try { await api(`/api/phylo/snps/${snp.id}`, { method: "DELETE" }); onReload(nodeId); }
  catch (e) { alert(e.message); }
}

// ---------------------------------------------------------------------------------------------------------------
// Persons attached to the branch: GENETIC DATA (GDPR art. 9). Admin only; locked in production until V0.11.
// ---------------------------------------------------------------------------------------------------------------
const FIELDS = [["country", "Pays"], ["region", "Région"], ["place", "Lieu"], ["tribe", "Tribu"], ["source", "Source"]];
const personName = p => {
  const first = p.personLat || p.personAr || p.nameLat || p.nameAr || "";
  const father = p.fatherLat || p.fatherAr || "";
  const fam = p.familyLat || p.familyAr || "";
  return [first, father && `ben ${father}`, fam].filter(Boolean).join(" ");
};

export function Samples({ node, enabled, onReload }) {
  const { t } = useTranslation();
  const [edit, setEdit] = useState(null);   // null | "new" | sample
  useEffect(() => setEdit(null), [node.id]);
  return (
    <>
      <h3>{t("Personnes rattachées")} {enabled && <small className="muted">{node.samples?.length || 0}</small>}<HelpLink topic="admin-phylogenie" section={5} /></h3>
      {!enabled ? <p className="ph-lock muted">🔒 {t("Fonction verrouillée jusqu’à la conformité (V0.11) : rattacher des personnes à une branche revient à enregistrer des données génétiques.")}</p> : <>
        <p className="warn small">{t("Données génétiques (RGPD art. 9) : visibles par l’administrateur seul. En développement, personnes fictives uniquement.")}</p>
        {node.samples?.length > 0 && <ul className="plain ph-samples">{node.samples.map(s => (
          <li key={s.id}>
            <strong><bdi>{s.personId ? personName(s) : s.label}</bdi></strong>{s.personId && <span className="site-tag">{t("arbre")}</span>}
            <span className="muted small"> {[s.place, s.region, s.country].filter(Boolean).join(", ")}{s.tribe && ` · ${s.tribe}`}{s.source && ` · ${s.source}`}</span>
            {" "}<button className="link-btn" onClick={() => setEdit(s)}>{t("Modifier")}</button>
          </li>))}</ul>}
        {edit ? <SampleForm node={node} sample={edit === "new" ? null : edit} onCancel={() => setEdit(null)} onDone={() => { setEdit(null); onReload(node.id); }} />
              : <button className="link-btn" onClick={() => setEdit("new")}>{t("+ Rattacher une personne")}</button>}
      </>}
    </>
  );
}

function SampleForm({ node, sample, onCancel, onDone }) {
  const { t } = useTranslation();
  const [v, setV] = useState(() => ({ label: sample?.label || "", notes: sample?.notes || "", ...Object.fromEntries(FIELDS.map(([k]) => [k, sample?.[k] || ""])) }));
  const [person, setPerson] = useState(sample?.personId ? { id: sample.personId, name: personName(sample) } : null);
  const [q, setQ] = useState("");
  const [found, setFound] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => {
    if (q.trim().length < 2) return setFound([]);
    const id = setTimeout(() => api(`/api/admin/tree/persons-search?gender=M&q=${encodeURIComponent(q.trim())}`).then(d => setFound(d.persons)).catch(() => {}), 250);
    return () => clearTimeout(id);
  }, [q]);
  const save = async e => {
    e.preventDefault(); setError("");
    const body = { ...v, personId: person?.id || null, ...(person ? { label: "" } : {}) };
    try {
      if (sample) await api(`/api/admin/phylo/samples/${sample.id}`, { method: "PATCH", body });
      else await api(`/api/admin/phylo/nodes/${node.id}/samples`, { method: "POST", body });
      onDone();
    } catch (err) { setError(err.message); }
  };
  const remove = async () => {
    if (!confirm(t("Retirer cette personne de la branche ?"))) return;
    try { await api(`/api/admin/phylo/samples/${sample.id}`, { method: "DELETE" }); onDone(); } catch (err) { setError(err.message); }
  };
  return (
    <form className="ph-edit form" onSubmit={save}>
      {person ? <p className="small">{t("Personne de l’arbre")} : <strong><bdi>{person.name}</bdi></strong> <button type="button" className="link-btn" onClick={() => setPerson(null)}>{t("changer")}</button></p> : <>
        <label>{t("Personne de l’arbre familial (recherche)")}<input value={q} onChange={e => setQ(e.target.value)} placeholder={t("Prénom…")} /></label>
        {found.length > 0 && <div className="ph-search-results">{found.map(p => (
          <button type="button" key={p.id} className="link-btn" onClick={() => { setPerson({ id: p.id, name: personName({ ...p, fatherLat: p.fatherLat, fatherAr: p.fatherAr }) }); setQ(""); }}>
            <bdi>{personName(p)}</bdi>{p.birthYear && <span className="muted"> ({p.birthYear})</span>}</button>))}</div>}
        <label>{t("… ou un nom libre")}<input value={v.label} maxLength={120} onChange={e => setV({ ...v, label: e.target.value })} /></label>
      </>}
      <div className="row3">{FIELDS.map(([k, label]) => <label key={k}>{t(label)}<input value={v[k]} maxLength={120} onChange={e => setV({ ...v, [k]: e.target.value })} /></label>)}</div>
      <label>{t("Notes")}<textarea rows={2} maxLength={2000} value={v.notes} onChange={e => setV({ ...v, notes: e.target.value })} /></label>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button className="btn btn-primary btn-sm" disabled={!person && !v.label.trim()}>{t("Enregistrer")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Annuler")}</button>
        {sample && <button type="button" className="btn btn-ghost btn-sm danger" onClick={remove}>{t("Retirer")}</button>}
      </div>
    </form>
  );
}
