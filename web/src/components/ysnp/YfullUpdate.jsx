import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { HelpLink } from "../help/Help.jsx";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";

// V0.6.21 — controlled update of a Y-SNP tree from YFull (admin): whole tree, or one branch (YFull address or name;
// on a branch card the branch is given). 1. Compare → list of changes with a box each (new branches and new SNPs
// ticked; ages and moves made by YFull proposed, not ticked), conflicts and absent branches listed, nothing done by
// hand is touched, nothing is deleted. 2. Apply → summary alert → Confirm. Logged on each branch, new version kept.

const SECTIONS = [
  ["add-node", "Nouvelles branches"], ["add-snp", "Nouveaux SNP sur des branches existantes"], ["ages", "Âges modifiés par YFull"],
  ["node-move", "Branches déplacées par YFull"], ["snp-move", "SNP déplacés par YFull"],
];
const AGE_KEYS = ["formed", "tmrca"];

function describe(c, t) {
  if (c.kind === "add-node") return <><bdi dir="ltr"><strong>{c.node}</strong></bdi> <span className="muted">↳ <bdi dir="ltr">{c.parent}</bdi>
    {c.snps.length + c.takes.length > 0 && <> · {t("{{n}} SNP", { n: c.snps.length + c.takes.length })}</>}
    {c.takes.length > 0 && <> ({t("dont {{n}} pris à", { n: c.takes.length })} <bdi dir="ltr">{[...new Set(c.takes.map(x => x.from))].join(", ")}</bdi>)</>}</span></>;
  if (c.kind === "add-snp") return <><bdi dir="ltr"><strong>{c.snp}</strong></bdi> <span className="muted">→ <bdi dir="ltr">{c.node}</bdi></span></>;
  if (c.kind === "ages") return <><bdi dir="ltr"><strong>{c.node}</strong></bdi> <span className="muted">{AGE_KEYS.map(k => `${k === "formed" ? t("Formation") : "TMRCA"} ${c.before[k] ?? "—"} → ${c.after[k] ?? "—"}`).join(" · ")}</span></>;
  if (c.kind === "node-move") return <><bdi dir="ltr"><strong>{c.node}</strong></bdi> <span className="muted"><bdi dir="ltr">{c.from} → {c.to}</bdi></span></>;
  return <><bdi dir="ltr"><strong>{c.snp}</strong></bdi> <span className="muted"><bdi dir="ltr">{c.from} → {c.to}</bdi></span></>;
}

function conflictText(c, t) {
  if (c.code === "snp-kept") return c.why === "split"
    ? t("SNP {{snp}} gardé dans {{node}} (découpage)", { snp: c.snp, node: c.kept })
    : t("SNP {{snp}} gardé dans {{node}} (ajout manuel)", { snp: c.snp, node: c.kept });
  if (c.code === "manual-name") return t("YFull a maintenant une branche de ce nom, ajoutée ici à la main : gardée telle quelle");
  if (c.code === "moved-by-hand") return t("déplacée à la main sous {{kept}} (YFull : {{yfull}}) : gardée", { kept: c.kept, yfull: c.yfull });
  if (c.code === "removed") return t("supprimée à la main : pas recréée (annulez la suppression dans le journal pour la retrouver)");
  if (c.code === "case") return t("même nom qu’une branche existante ({{kept}}) : non ajoutée", { kept: c.kept });
  return t("branche parente {{kept}} absente de l’arbre : non ajoutée", { kept: c.kept });
}

export default function YfullUpdate({ treeId, root, branch, onDone, onClose }) {
  const { t } = useTranslation();
  const [target, setTarget] = useState(branch || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [d, setD] = useState(null);           // preview
  const [on, setOn] = useState(new Set());    // ticked change ids
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState("");       // result of the last update, shown in the panel
  const [open, setOpen] = useState({ "add-node": true, "add-snp": true });
  const byId = useMemo(() => new Map((d?.changes || []).map(c => [c.id, c])), [d]);

  const compare = async e => {
    e?.preventDefault(); setBusy(true); setError(""); setD(null); setConfirm(false); setDone("");
    try {
      const r = await api(`/api/admin/phylo/trees/${treeId}/yfull-update`, { method: "POST", body: { target: target.trim() } });
      setD(r); setOn(new Set(r.changes.filter(c => c.ticked).map(c => c.id)));
    } catch (err) { setError(err.message); }
    setBusy(false);
  };
  // a new branch needs its new parent; unticking a parent unticks what needs it
  const flip = id => setOn(prev => {
    const s = new Set(prev);
    if (s.has(id)) {
      const drop = [id];
      while (drop.length) { const x = drop.pop(); s.delete(x); for (const c of d.changes) if (c.requires === x && s.has(c.id)) drop.push(c.id); }
    } else {
      for (let c = byId.get(id); c; c = c.requires ? byId.get(c.requires) : null) s.add(c.id);
    }
    return s;
  });
  const setSection = (kind, value) => setOn(prev => {
    let s = new Set(prev);
    for (const c of d.changes.filter(x => x.kind === kind)) if (value !== s.has(c.id)) { if (value) for (let x = c; x; x = x.requires ? byId.get(x.requires) : null) s.add(x.id); else s.delete(c.id); }
    if (!value) { // drop what needs a removed branch
      let again = true;
      while (again) { again = false; for (const c of d.changes) if (s.has(c.id) && c.requires && !s.has(c.requires)) { s.delete(c.id); again = true; } }
    }
    return s;
  });
  const chosen = d ? d.changes.filter(c => on.has(c.id)) : [];
  const n = k => chosen.filter(c => c.kind === k).length;
  const apply = async () => {
    setBusy(true); setError("");
    try {
      const r = await api(`/api/admin/phylo/trees/${treeId}/yfull-update`, { method: "POST", body: { target: d.scope, commit: true, confirm: true, ids: [...on] } });
      const a = r.applied;
      const text = t("Mise à jour YFull {{v}} appliquée à {{scope}} : {{b}} branche(s), {{s}} SNP, {{a}} âge(s), {{m}} déplacement(s).",
        { v: r.version, scope: r.scope, b: a["add-node"], s: a["add-snp"], a: a.ages, m: a["node-move"] + a["snp-move"] });
      setDone(text); setD(null); setConfirm(false);
      onDone?.(text);
    } catch (err) { setError(err.message); setConfirm(false); }
    setBusy(false);
  };

  return (
    <div className="ph-edit form yf-update">
      <h3>{t("Mettre à jour depuis YFull")}<HelpLink topic="admin-phylogenie" section={1} /></h3>
      {!d && <form onSubmit={compare} className="form">
        {branch ? <p className="small">{t("Branche")} <bdi dir="ltr"><strong>{branch}</strong></bdi> {t("et tout ce qui est en dessous.")}</p> : <>
          <label>{t("Adresse YFull d’une branche, ou son nom (vide = tout l’arbre {{root}})", { root })}
            <input dir="ltr" value={target} onChange={e => setTarget(e.target.value)} placeholder="https://www.yfull.com/tree/J-FT388093/" /></label>
        </>}
        <p className="muted small">{t("Rien n’est supprimé et rien de ce qui a été fait à la main n’est modifié (branches et SNP ajoutés, déplacements, découpages, notes). Chaque changement est montré avant d’être appliqué.")}</p>
        <div className="actions">
          <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? t("Téléchargement de YFull…") : t("1. Comparer avec YFull")}</button>
          {onClose && <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>{t("Fermer")}</button>}
        </div>
      </form>}
      {error && <p className="error">{error}</p>}
      {done && !d && <p className="success" role="status">{done}</p>}

      {d && <>
        <p className="small">{t("Partie mise à jour")} : <bdi dir="ltr"><strong>{d.scope}</strong></bdi>{" "}
          <a className="link" href={d.url} target="_blank" rel="noopener noreferrer">{t("voir sur YFull")} ↗</a></p>
        <div className="yf-source small">
          <p>{d.published
            ? t("Source : version ouverte de YFull sur GitHub, v{{v}} (publiée le {{date}}).", { v: d.version, date: new Date(d.published).toLocaleDateString(locale()) })
            : t("Source : version ouverte de YFull sur GitHub, v{{v}}.", { v: d.version })}
            {d.current && <> {t("Version de cet arbre : v{{v}}.", { v: d.current })}</>}{" "}
            <a className="link" href={d.repo} target="_blank" rel="noopener noreferrer">{t("dépôt GitHub")} ↗</a></p>
          <p className="muted">{t("Le site yfull.com peut afficher une version plus récente : elle sera proposée ici dès que YFull la publiera sur GitHub, en général quelques semaines plus tard.")}</p>
        </div>
        {d.changes.length === 0 && <p className="success">{t("Rien de nouveau : cette partie de l’arbre est à jour.")}</p>}
        {SECTIONS.map(([kind, label]) => {
          const list = d.changes.filter(c => c.kind === kind);
          if (!list.length) return null;
          return (
            <section key={kind} className="yf-sec">
              <div className="yf-head">
                <button type="button" className="link-btn" aria-expanded={Boolean(open[kind])} onClick={() => setOpen({ ...open, [kind]: !open[kind] })}>
                  {open[kind] ? "▾" : "▸"} {t(label)} <span className="muted">({n(kind)} / {list.length})</span></button>
                <span className="yf-all">
                  <button type="button" className="link-btn small" onClick={() => setSection(kind, true)}>{t("tout cocher")}</button>
                  <button type="button" className="link-btn small" onClick={() => setSection(kind, false)}>{t("tout décocher")}</button>
                </span>
              </div>
              {(kind === "ages" || kind === "node-move" || kind === "snp-move") && <p className="muted small">{t("Proposé mais non coché : cochez seulement ce que vous acceptez.")}</p>}
              {open[kind] && <div className="ph-checks yf-list">{list.map(c => (
                <label key={c.id} className="ph-check"><input type="checkbox" checked={on.has(c.id)} onChange={() => flip(c.id)} /><span>{describe(c, t)}</span></label>))}</div>}
            </section>
          );
        })}
        {d.conflicts.length > 0 && <details className="yf-info"><summary>{t("Gardé tel quel (changements faits à la main) : {{n}}", { n: d.conflicts.length })}</summary>
          <ul className="small">{d.conflicts.map((c, i) => <li key={i}><bdi dir="ltr">{c.node}</bdi> — {conflictText(c, t)}</li>)}</ul></details>}
        {d.absent.length > 0 && <details className="yf-info"><summary>{t("Plus dans YFull, gardées ici : {{n}} branche(s)", { n: d.absent.length })}</summary>
          <p className="small" dir="ltr">{d.absent.join(", ")}</p></details>}

        {confirm ? (
          <div className="confirm-box yf-confirm" role="alertdialog">
            <p><strong>{t("Appliquer ces changements à {{scope}} ?", { scope: d.scope })}</strong></p>
            <ul className="small">
              {n("add-node") > 0 && <li>{t("{{n}} nouvelle(s) branche(s)", { n: n("add-node") })}</li>}
              {n("add-snp") > 0 && <li>{t("{{n}} nouveau(x) SNP", { n: n("add-snp") })}</li>}
              {n("ages") > 0 && <li>{t("{{n}} âge(s) modifié(s)", { n: n("ages") })}</li>}
              {n("node-move") + n("snp-move") > 0 && <li>{t("{{n}} déplacement(s) fait(s) par YFull", { n: n("node-move") + n("snp-move") })}</li>}
            </ul>
            <p className="small">{t("Les changements faits à la main ne seront pas touchés et rien ne sera supprimé. Chaque changement sera inscrit dans l’historique de sa branche, avec la version YFull {{v}}.", { v: d.version })}</p>
            <div className="actions">
              <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={apply}>{busy ? "…" : t("Confirmer")}</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirm(false)}>{t("Annuler")}</button>
            </div>
          </div>
        ) : (
          <div className="actions">
            {d.changes.length > 0 && <button type="button" className="btn btn-primary btn-sm" disabled={!chosen.length} onClick={() => setConfirm(true)}>{t("2. Appliquer ({{n}})", { n: chosen.length })}</button>}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setD(null); setConfirm(false); }}>{t("← Retour")}</button>
            {onClose && <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>{t("Fermer")}</button>}
          </div>
        )}
      </>}
    </div>
  );
}
