import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { HelpLink } from "../../components/help/Help.jsx";
import { api } from "../../lib/api.js";

// V0.6.10 — haplogroup (Y-SNP) trees an account may open, and its role in each: none, reader (read only) or
// contributor (edits branches, SNPs and notes; deleting a branch, import and access stay with the admin).
// Pending request: the choice is sent with the approval (onChange). Approved account: saved here ("Enregistrer").
export const PHYLO_ROLES = [["none", "Aucun accès"], ["reader", "Lecteur"], ["contributor", "Contributeur"]];

export default function PhyloRoles({ userId, onChange }) {
  const { t } = useTranslation();
  const [trees, setTrees] = useState(null);
  const [roles, setRoles] = useState({});
  const [saved, setSaved] = useState({});
  const [msg, setMsg] = useState(null);
  useEffect(() => {
    api(`/api/admin/phylo/users/${encodeURIComponent(userId)}/roles`).then(d => {
      const r = Object.fromEntries(d.trees.map(x => [x.treeId, x.role]));
      setTrees(d.trees); setRoles(r); setSaved(r);
    }).catch(e => setMsg({ type: "error", text: e.message }));
  }, [userId]);
  const list = r => Object.entries(r).map(([treeId, role]) => ({ treeId: Number(treeId), role }));
  const set = (treeId, role) => { const r = { ...roles, [treeId]: role }; setRoles(r); setMsg(null); onChange?.(list(r)); };
  const save = async () => {
    try { await api(`/api/admin/phylo/users/${encodeURIComponent(userId)}/roles`, { method: "PUT", body: { roles: list(roles) } }); setSaved(roles); setMsg({ type: "ok", text: t("Accès aux arbres Y-SNP enregistrés.") }); }
    catch (e) { setMsg({ type: "error", text: e.message }); }
  };
  if (!trees) return msg ? <p className="error small">{msg.text}</p> : null;
  if (!trees.length) return <p className="muted small">{t("Aucun arbre Y-SNP importé.")}</p>;
  const dirty = trees.some(x => roles[x.treeId] !== saved[x.treeId]);
  return (
    <div className="phylo-roles">
      <h4>{t("Arbres Y-SNP")}<HelpLink topic="admin-inscriptions" section={2} /></h4>
      <p className="muted small">{t("Lecteur : consulte l’arbre. Contributeur : peut aussi ajouter, modifier et déplacer des branches, des SNP et des notes (la suppression reste à l’administrateur).")}</p>
      <ul className="plain">{trees.map(x => (
        <li key={x.treeId} className="phylo-role-row">
          <bdi dir="ltr"><strong>{x.root}</strong></bdi> <span className="muted small">({t("{{n}} branches", { n: x.nodes })})</span>
          <span className="seg" role="radiogroup" aria-label={x.root}>
            {PHYLO_ROLES.map(([v, label]) => (
              <label key={v} className={roles[x.treeId] === v ? "on" : ""}>
                <input type="radio" name={`ph-${userId}-${x.treeId}`} checked={roles[x.treeId] === v} onChange={() => set(x.treeId, v)} /> {t(label)}
              </label>))}
          </span>
        </li>))}
      </ul>
      {!onChange && <div className="actions"><button className="btn btn-primary btn-sm" disabled={!dirty} onClick={save}>{t("Enregistrer")}</button></div>}
      {msg && <p className={msg.type === "ok" ? "success small" : "error small"} role="status">{msg.text}</p>}
    </div>
  );
}
