import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { HelpLink } from "../../components/help/Help.jsx";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { countryName } from "../../lib/countries.js";
import YfullUpdate from "./YfullUpdate.jsx";
import { snpKey, snpOwners } from "../../lib/snpFind.js";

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
export function NodeAdminActions({ node, tree, info, onReload, admin }) {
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
        {!node.paragroup && btn("split", t("⑂ Créer une sous-branche"))}
        {node.split && btn("unsplit", t("Annuler ce découpage"))}
        {!isRoot && !node.paragroup && btn("insert", t("⤒ Insérer une branche parente"))}
        {node.inserted && node.manual && btn("uninsert", t("Annuler cette insertion"))}
        {!node.paragroup && btn("compare", t("⇄ Comparer avec une liste"))}
        {node.manual && btn("edit", t("Modifier"))}
        {!isRoot && btn("move", t("Déplacer"))}
        {!isRoot && admin && btn("delete", t("Supprimer"), "btn btn-ghost btn-sm danger")}
        {btn("history", t("Historique"))}
        {admin && !node.manual && info?.id && btn("yfull", t("Mettre à jour depuis YFull"))}
      </div>
      {!node.manual && <p className="muted small">{t("Branche de la source : son nom, ses âges et ses SNP d’origine reviennent à chaque import ; vous pouvez ajouter des notes, des SNP et la déplacer.")}</p>}
      {mode === "add" && <BranchForm parent={node} onCancel={() => setMode(null)} onDone={done} />}
      {mode === "split" && <SplitForm node={node} tree={tree} onCancel={() => setMode(null)} onDone={done} />}
      {mode === "unsplit" && <UnsplitForm node={node} tree={tree} onCancel={() => setMode(null)} onDone={done} />}
      {mode === "insert" && <InsertParentForm node={node} tree={tree} onCancel={() => setMode(null)} onDone={done} />}
      {mode === "uninsert" && <UninsertForm node={node} tree={tree} onCancel={() => setMode(null)} onDone={done} />}
      {mode === "compare" && <SnpCompareForm node={node} tree={tree} onCancel={() => setMode(null)} onDone={done} />}
      {mode === "edit" && <BranchForm node={node} onCancel={() => setMode(null)} onDone={done} />}
      {mode === "move" && <MoveForm node={node} tree={tree} onCancel={() => setMode(null)} onDone={done} />}
      {mode === "delete" && <DeleteForm node={node} onCancel={() => setMode(null)} onDone={done} />}
      {mode === "history" && <History node={node} />}
      {mode === "yfull" && <YfullUpdate treeId={info.id} root={info.root} branch={node.name.replace(/\*+$/, "")}
                                        onClose={() => setMode(null)} onDone={text => done(text, node.id)} />}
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

// V0.6.19 — split: a new sub-branch directly under this one takes some of its SNPs and, optionally, some of its
// sub-branches. Four steps, made for a phone: SNPs → sub-branches → name → comment and summary.
const prefixOf = name => /^[^-]*-/.exec(name)?.[0] ?? "";
const toggle = (set, id) => { const s = new Set(set); s.has(id) ? s.delete(id) : s.add(id); return s; };

// V0.7.8 — tick SNPs from a pasted list ("A, B; C", spaces and new lines too), by name or alias, case ignored;
// adds to the ticked ones; names not on the branch are listed and ignored.
const parseSnpList = text => [...new Set(String(text || "").split(/[\s,;]+/).map(x => x.trim()).filter(Boolean))];
function matchSnpList(snps, text) {
  const by = new Map();
  for (const s of snps) for (const n of [s.name, ...(s.aliases || [])]) by.set(n.toUpperCase(), s.id);
  const ids = new Set(), missing = [];
  for (const w of parseSnpList(text)) { const id = by.get(w.toUpperCase()); id ? ids.add(id) : missing.push(w); }
  return { ids, missing };
}

function SnpPicker({ node, snps, setSnps }) {
  const { t } = useTranslation();
  const [list, setList] = useState("");
  const [res, setRes] = useState(null);
  const apply = () => {
    const { ids, missing } = matchSnpList(node.snps, list);
    const next = new Set([...snps, ...ids]);
    setSnps(next); setRes({ added: [...ids].filter(id => !snps.has(id)).length, found: ids.size, missing });
    if (!missing.length) setList("");
  };
  return <>
    <div className="ph-snp-paste">
      <label className="small">{t("Ou collez une liste de SNP (séparés par , ou ;)")}
        <textarea rows={2} dir="ltr" value={list} onChange={e => { setList(e.target.value); setRes(null); }}
                  placeholder="FT185296, Y185239; Z33969" spellCheck={false} autoComplete="off" /></label>
      <div className="actions">
        <button type="button" className="btn btn-ghost btn-sm" disabled={!parseSnpList(list).length} onClick={apply}>{t("Cocher ces SNP")}</button>
        {snps.size > 0 && <button type="button" className="link-btn small" onClick={() => { setSnps(new Set()); setRes(null); }}>{t("Tout décocher")}</button>}
      </div>
      {res && <p className="small" role="status">{t("{{n}} SNP reconnu(s), {{k}} nouvellement coché(s).", { n: res.found, k: res.added })}</p>}
      {res?.missing.length > 0 && <p className="warn small" role="status">{t("Introuvables sur {{name}} :", { name: node.name })} <bdi dir="ltr">{res.missing.join(", ")}</bdi></p>}
    </div>
    <div className="ph-checks" dir="ltr">{node.snps.map(s => (
      <label key={s.id} className="ph-check"><input type="checkbox" checked={snps.has(s.id)} onChange={() => setSnps(toggle(snps, s.id))} />
        <span>{s.name}{s.aliases.length > 0 && <span className="muted"> / {s.aliases.join(" / ")}</span>}</span></label>))}</div>
    <p className="muted small">{t("{{n}} SNP choisi(s) sur {{total}}", { n: snps.size, total: node.snps.length })}</p>
    {node.snps.length > 0 && snps.size === node.snps.length && <p className="error small">{t("Tous les SNP sont cochés : {{name}} doit en garder au moins un.", { name: node.name })}</p>}
  </>;
}

// V0.8.99 — compare the SNPs of a branch with a pasted list (by name or alias, case ignored) and make the branch agree
// with it: SNPs missing from the branch are added (found nowhere in the tree) or moved here (found on another branch);
// SNPs of the branch not in the list are removed (only those added by hand). Everything is ticked or unticked first.
const SNP_RE = /^[\p{L}\p{N}][\p{L}\p{N}._\-]{0,39}$/u;
const namesBranch = (s, n) => (prefixOf(n.name) + s.name).toUpperCase() === n.name.replace(/\*+$/, "").toUpperCase();
export function compareSnpList(node, nodes, text) {
  const index = new Map();
  for (const n of nodes) for (const s of n.snps) for (const k of [s.name, ...(s.aliases || [])])
    if (!index.has(k.toUpperCase())) index.set(k.toUpperCase(), { snp: s, node: n });
  const items = [], invalid = [], seen = new Set();
  for (const tok of parseSnpList(text)) {
    const names = tok.split("/").map(x => x.trim()).filter(Boolean);
    if (!names.length || !names.every(x => SNP_RE.test(x))) { invalid.push(tok); continue; }
    const hit = names.map(x => index.get(x.toUpperCase())).find(Boolean);
    const keys = hit ? [hit.snp.name, ...(hit.snp.aliases || [])] : names;
    if (keys.some(k => seen.has(k.toUpperCase())) || names.some(k => seen.has(k.toUpperCase()))) continue;
    [...keys, ...names].forEach(k => seen.add(k.toUpperCase()));
    items.push({ key: hit ? `s${hit.snp.id}` : `n${names[0].toUpperCase()}`, tok: names.join("/"), names, hit });
  }
  const common = items.filter(i => i.hit?.node.id === node.id);
  const inList = new Set(common.map(i => i.hit.snp.id));
  return { common, missing: items.filter(i => i.hit?.node.id !== node.id), extra: node.snps.filter(s => !inList.has(s.id)), invalid, total: items.length };
}

function SnpCompareForm({ node, tree, onCancel, onDone }) {
  const { t } = useTranslation();
  const [list, setList] = useState("");
  const [res, setRes] = useState(null);
  const [pick, setPick] = useState(new Set());     // keys of missing items to add / move
  const [drop, setDrop] = useState(new Set());     // ids of extra SNPs to remove
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const compare = () => {
    const r = compareSnpList(node, [...tree.byId.values()], list);
    setRes(r); setError("");
    setPick(new Set(r.missing.filter(i => !i.hit).map(i => i.key)));   // new SNPs ticked; SNPs of other branches: your choice
    setDrop(new Set());
  };
  const removable = res ? res.extra.filter(s => s.manual) : [];
  const chosen = res ? res.missing.filter(i => pick.has(i.key)) : [];
  const adds = chosen.filter(i => !i.hit), moves = chosen.filter(i => i.hit);
  // a branch a SNP leaves must keep at least one
  const emptied = useMemo(() => {
    const by = new Map();
    for (const i of moves) by.set(i.hit.node.id, [...(by.get(i.hit.node.id) || []), i]);
    return [...by.values()].filter(a => a.length >= a[0].hit.node.snps.length).map(a => a[0].hit.node.name);
  }, [moves]);
  const count = adds.length + moves.length + drop.size;
  const apply = async () => {
    setError(""); setBusy(true);
    try {
      const d = await api(`/api/phylo/nodes/${node.id}/snp-sync`, { method: "POST",
        body: { add: adds.map(i => i.tok).join(", "), moveIds: moves.map(i => i.hit.snp.id), removeIds: [...drop], comment: comment.trim() } });
      onDone(t("{{name}} : {{a}} SNP ajouté(s), {{m}} déplacé(s), {{r}} retiré(s).", { name: node.name, a: d.added, m: d.moved, r: d.removed }), node.id);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const all = (items, set, on) => set(on ? new Set(items) : new Set());
  return (
    <div className="ph-edit form ph-compare">
      <p className="muted small">{t("Collez la liste de SNP d’une source (article, YFull, FTDNA…) : elle est comparée aux SNP de {{name}} et de tout l’arbre.", { name: node.name })}</p>
      <label>{t("Liste de SNP (séparés par , ou ; — alias après /)")}
        <textarea rows={4} dir="ltr" value={list} onChange={e => { setList(e.target.value); setRes(null); }}
                  placeholder="FT185296, Y185239/FGC1234; Z33969" spellCheck={false} autoComplete="off" /></label>
      <div className="actions">
        <button type="button" className="btn btn-primary btn-sm" disabled={!parseSnpList(list).length} onClick={compare}>{t("Comparer")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Annuler")}</button>
      </div>
      {res && <>
        <p className="small" role="status">{t("{{n}} SNP dans la liste : {{c}} en commun, {{m}} manquant(s) dans la branche, {{e}} en trop dans la branche.",
          { n: res.total, c: res.common.length, m: res.missing.length, e: res.extra.length })}</p>
        {res.invalid.length > 0 && <p className="warn small">{t("Ignorés (écriture invalide) :")} <bdi dir="ltr">{res.invalid.join(", ")}</bdi></p>}
        {res.missing.length === 0 && res.extra.length === 0 && <p className="success small">{t("La branche est déjà en accord avec la liste.")}</p>}

        {res.missing.length > 0 && <fieldset className="ph-cmp-group">
          <legend>{t("Manquants dans {{name}}", { name: node.name })} <small className="muted">{res.missing.length}</small></legend>
          <div className="actions small">
            <button type="button" className="link-btn small" onClick={() => all(res.missing.map(i => i.key), setPick, true)}>{t("Tout cocher")}</button>
            <button type="button" className="link-btn small" onClick={() => all([], setPick, false)}>{t("Tout décocher")}</button>
          </div>
          {res.missing.map(i => (
            <label key={i.key} className="ph-cmp-row"><input type="checkbox" checked={pick.has(i.key)} onChange={() => setPick(toggle(pick, i.key))} />
              <bdi dir="ltr" className="ph-cmp-snp">{i.hit ? [i.hit.snp.name, ...(i.hit.snp.aliases || [])].join(" / ") : i.names.join(" / ")}</bdi>
              {!i.hit ? <span className="ph-badge">{t("à ajouter")}</span> : <>
                <span className="ph-badge ph-badge-warn">{t("déjà dans {{name}} — le déplacer ici", { name: i.hit.node.name })}</span>
                {!i.hit.snp.manual && <span className="muted small">{t("(SNP de la source : le déplacement est gardé lors des imports)")}</span>}
                {namesBranch(i.hit.snp, i.hit.node) && <span className="ph-cmp-warn">{t("c’est le SNP qui donne son nom à {{name}}", { name: i.hit.node.name })}</span>}
              </>}
            </label>))}
          {emptied.length > 0 && <p className="error small">{t("Impossible : {{names}} n’aurait plus aucun SNP. Décochez au moins un de ses SNP.", { names: emptied.join(", ") })}</p>}
        </fieldset>}

        {res.extra.length > 0 && <fieldset className="ph-cmp-group">
          <legend>{t("En trop dans {{name}} (absents de la liste)", { name: node.name })} <small className="muted">{res.extra.length}</small></legend>
          {removable.length > 0 && <div className="actions small">
            <button type="button" className="link-btn small" onClick={() => all(removable.map(s => s.id), setDrop, true)}>{t("Tout cocher")}</button>
            <button type="button" className="link-btn small" onClick={() => all([], setDrop, false)}>{t("Tout décocher")}</button>
          </div>}
          {res.extra.map(s => (
            <label key={s.id} className="ph-cmp-row"><input type="checkbox" disabled={!s.manual} checked={drop.has(s.id)} onChange={() => setDrop(toggle(drop, s.id))} />
              <bdi dir="ltr" className="ph-cmp-snp">{[s.name, ...(s.aliases || [])].join(" / ")}</bdi>
              {s.manual ? <span className="ph-badge">{t("ajouté à la main — à retirer")}</span>
                        : <span className="muted small">{t("SNP de la source YFull : il ne se retire pas (il revient à chaque import)")}</span>}
              {namesBranch(s, node) && <span className="ph-cmp-warn">{t("c’est le SNP qui donne son nom à {{name}}", { name: node.name })}</span>}
            </label>))}
        </fieldset>}

        {res.common.length > 0 && <details className="ph-cmp-group"><summary>{t("En commun")} <small className="muted">{res.common.length}</small></summary>
          <p className="small" dir="ltr">{res.common.map(i => i.hit.snp.name).join(", ")}</p></details>}

        {(res.missing.length > 0 || removable.length > 0) && <>
          <label>{t("Commentaire (obligatoire : d’où vient la liste)")}<textarea rows={2} value={comment} onChange={e => setComment(e.target.value)} /></label>
          <p className="small">{t("{{a}} ajout(s), {{m}} déplacement(s), {{r}} retrait(s).", { a: adds.length, m: moves.length, r: drop.size })}</p>
          {error && <p className="error">{error}</p>}
          <div className="actions">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || !count || emptied.length > 0 || comment.trim().length < 3} onClick={apply}>{t("Appliquer")}</button>
          </div>
        </>}
      </>}
    </div>
  );
}

// V0.7.8 — ages proposed for the branch created by a split or an insertion. YFull dates a branch by the SNPs on the
// line between its formation and its TMRCA, at a regular rate: cutting k of n SNPs off that line cuts its duration
// in the same proportion. Values rounded to 50 years, per pair (value, min, max); editable.
const PAIRS = [["formed", "tmrca"], ["formedLow", "tmrcaLow"], ["formedHigh", "tmrcaHigh"]];
const R50 = v => Math.round(v / 50) * 50;
const known = v => v != null && v !== "" && Number.isFinite(Number(v));
/** the date reached after a fraction f of the line formed → tmrca of n, per pair */
const cutAt = (n, f) => PAIRS.map(([fk, tk]) => (known(n[fk]) && known(n[tk]) ? R50(n[fk] - f * (n[fk] - n[tk])) : null));
const strAges = a => (a ? Object.fromEntries(AGES.map(([k]) => [k, a[k] == null ? "" : String(a[k])])) : agesOf(null));
const hasAny = a => Boolean(a) && AGES.some(([k]) => a[k] != null);
const numA = v => (v === "" || v == null ? null : Number(v));
const badOrder = a => numA(a.formed) != null && numA(a.tmrca) != null && numA(a.formed) < numA(a.tmrca);
/** insertion: B2 starts where B1 started; its TMRCA is k/n down B1's line */
function proposeInsert(b1, k) {
  const n = b1.snps.length, cut = cutAt(b1, k / n);
  const a = { formed: b1.formed ?? null, formedLow: b1.formedLow ?? null, formedHigh: b1.formedHigh ?? null, tmrca: cut[0], tmrcaLow: cut[1], tmrcaHigh: cut[2] };
  return hasAny(a) ? a : null;
}
/** split: the parent keeps the first n-k SNPs of its line; the new sub-branch starts there and ends at the old TMRCA */
function proposeSplit(p, k) {
  const n = p.snps.length, cut = cutAt(p, (n - k) / n);
  const a = { formed: cut[0], formedLow: cut[1], formedHigh: cut[2], tmrca: p.tmrca ?? null, tmrcaLow: p.tmrcaLow ?? null, tmrcaHigh: p.tmrcaHigh ?? null };
  return hasAny(a) ? a : null;
}

function AgesStep({ name, ages, setAges, proposal, warnings, follows, follow, setFollow }) {
  const { t } = useTranslation();
  const nf = v => (known(v) ? Number(v).toLocaleString(locale()) : "—");
  const manual = follows.filter(f => f.manual);
  return <>
    {proposal
      ? <p className="small">{t("Âges proposés pour {{name}} : estimation (les SNP sont supposés réguliers dans le temps), en années avant le présent. Modifiez-les ou videz-les.", { name })}</p>
      : <p className="muted small">{t("Aucun âge connu sur la branche d’origine : pas de proposition ; les âges de {{name}} sont facultatifs.", { name })}</p>}
    <AgeFields v={ages} set={setAges} />
    {proposal && <button type="button" className="link-btn small" onClick={() => setAges(strAges(proposal))}>{t("Reprendre la proposition")}</button>}
    {warnings.map(w => <p key={w} className="warn small">{w}</p>)}
    {follows.length > 0 && <div className="ph-follow small">
      <p>{t("Âges qui changent logiquement :")}</p>
      <ul className="plain">{follows.map(f => (
        <li key={f.name + f.label}><bdi dir="ltr"><strong>{f.name}</strong></bdi> — {t(f.label)} : {nf(f.from)} → ≈ {nf(f.to)}
          {!f.manual && <span className="muted"> ({t("branche YFull : elle garde la valeur de YFull")})</span>}</li>))}</ul>
      {manual.length > 0 && <label className="ph-check"><input type="checkbox" checked={follow} onChange={e => setFollow(e.target.checked)} />
        <span>{t("Mettre à jour les branches ajoutées à la main ({{n}})", { n: manual.length })}</span></label>}
    </div>}
  </>;
}

function AgesSummary({ ages }) {
  const { t } = useTranslation();
  const a = Object.fromEntries(AGES.map(([k]) => [k, numA(ages[k])]));
  const one = (v, lo, hi) => (v == null ? "—" : `${v.toLocaleString(locale())}${lo != null || hi != null ? ` (${lo ?? "?"}–${hi ?? "?"})` : ""}`);
  if (!AGES.some(([k]) => a[k] != null)) return <p className="muted">{t("Sans âge.")}</p>;
  return <p className="muted">{t("Formation")} {one(a.formed, a.formedLow, a.formedHigh)} · TMRCA {one(a.tmrca, a.tmrcaLow, a.tmrcaHigh)}</p>;
}

/** warnings shared by both forms: order of the new branch's own ages, and against the branches around it */
function ageWarnings(t, ages, { olderThan = [], youngerThan = [] }) {
  const a = Object.fromEntries(AGES.map(([k]) => [k, numA(ages[k])])), w = [];
  if (a.formed != null && a.tmrca != null && a.formed < a.tmrca) w.push(t("La formation doit être plus ancienne (nombre plus grand) que le TMRCA."));
  for (const [k, lo, hi] of [["formed", "formedLow", "formedHigh"], ["tmrca", "tmrcaLow", "tmrcaHigh"]])
    if (a[k] != null && ((a[lo] != null && a[lo] > a[k]) || (a[hi] != null && a[hi] < a[k]))) w.push(t("Intervalle incohérent : le minimum doit être plus petit et le maximum plus grand que la valeur."));
  for (const o of olderThan) if (a.tmrca != null && known(o.tmrca) && a.tmrca < Number(o.tmrca))
    w.push(t("Le TMRCA de la nouvelle branche ({{a}}) est plus récent que celui de {{name}} ({{b}}) qui sera dessous : impossible.", { a: a.tmrca, name: o.name, b: o.tmrca }));
  for (const o of youngerThan) if (a.formed != null && known(o.formed) && a.formed > Number(o.formed))
    w.push(t("La formation de la nouvelle branche ({{a}}) est plus ancienne que celle de {{name}} ({{b}}) qui est au-dessus : impossible.", { a: a.formed, name: o.name, b: o.formed }));
  return [...new Set(w)];
}

// V0.8.107 — SNPs typed for a new branch (split, insertion), checked in the whole tree (name or alias): new → added
// to the new branch; already on this branch → ticked above; on another branch → « Déplacer ici » or « ↻ Récurrent ».
const NO_TYPED = { text: "", items: null, choices: {} };
function typedState(typed) {
  const items = typed.items || [];
  const fresh = items.filter(i => i.status === "new"), away = items.filter(i => i.status === "away");
  const names = [...fresh.map(i => i.names[0]), ...away.filter(i => typed.choices[i.tok] === "move").map(i => i.owner.snp.name)];
  return {
    fresh, away, names, count: fresh.length + away.filter(i => typed.choices[i.tok]).length,
    ready: !typed.text.trim() || (typed.items != null && away.every(i => typed.choices[i.tok])),
    body: typed.items?.length ? { newSnps: [...fresh, ...away].map(i => i.tok).join(", "),
                                  choices: Object.fromEntries(away.map(i => [snpKey(i.names[0]), typed.choices[i.tok]])) } : {},
  };
}
function TypedSnps({ node, tree, typed, setTyped, snps, setSnps }) {
  const { t } = useTranslation();
  const [error, setError] = useState("");
  const check = () => {
    setError("");
    const items = [], invalid = [], seen = new Set(), own = [];
    for (const tok of String(typed.text).split(/[\s,;]+/).filter(Boolean)) {
      const names = tok.split("/").map(x => x.trim()).filter(Boolean);
      if (!names.length || !names.every(x => SNP_RE.test(x))) { invalid.push(tok); continue; }
      if (seen.has(snpKey(names[0]))) continue;
      seen.add(snpKey(names[0]));
      const main = snpOwners(tree, names).find(o => !o.recurrent) || null;
      if (main && main.n.id === node.id) { own.push(main.snp.id); continue; }
      items.push({ tok: names.join("/"), names, status: main ? "away" : "new", owner: main });
    }
    if (invalid.length) return setError(t("SNP invalide : {{list}}", { list: invalid.join(", ") }));
    if (own.length) setSnps(new Set([...snps, ...own]));
    setTyped({ text: items.map(i => i.tok).join(", "), items, choices: {}, own: own.length });
  };
  return (
    <div className="ph-typed">
      <label className="small">{t("Et / ou tapez des SNP nouveaux pour la nouvelle branche (séparés par des virgules ; alias après /)")}
        <input dir="ltr" value={typed.text} onChange={e => setTyped({ text: e.target.value, items: null, choices: {} })} placeholder="FT999999, Y123456/FGC1234" spellCheck={false} autoComplete="off" /></label>
      <div className="actions"><button type="button" className="btn btn-ghost btn-sm" disabled={!typed.text.trim()} onClick={check}>{t("Vérifier ces SNP")}</button></div>
      {error && <p className="error small">{error}</p>}
      {typed.own > 0 && <p className="small muted">{t("{{n}} SNP déjà sur {{name}} : cochés ci-dessus.", { n: typed.own, name: node.name })}</p>}
      {typed.text.trim() && typed.items == null && <p className="muted small">{t("Cliquez sur « Vérifier ces SNP » avant de continuer.")}</p>}
      {typed.items?.length > 0 && <ul className="ph-snp-check">{typed.items.map(i => (
        <li key={i.tok} className={`ph-snp-${i.status}`}>
          <bdi dir="ltr"><b>{i.tok}</b></bdi>{" "}
          {i.status === "new" && <span className="ok small">{t("nouveau : sera ajouté")}</span>}
          {i.status === "away" && <>
            <span className="warn-text small">{t("déjà sur la branche {{name}}", { name: i.owner.n.name })}</span>
            <span className="ph-snp-choice">
              <label className="check small"><input type="radio" name={`tc-${i.tok}`} checked={typed.choices[i.tok] === "move"} onChange={() => setTyped({ ...typed, choices: { ...typed.choices, [i.tok]: "move" } })} />
                {t("Déplacer ici")} <span className="muted">({t("il quitte {{name}}", { name: i.owner.n.name })})</span></label>
              <label className="check small"><input type="radio" name={`tc-${i.tok}`} checked={typed.choices[i.tok] === "recurrent"} onChange={() => setTyped({ ...typed, choices: { ...typed.choices, [i.tok]: "recurrent" } })} />
                ↻ {t("Récurrent")} <span className="muted">({t("reste sur {{name}} et s’ajoute ici : même mutation apparue dans une autre lignée", { name: i.owner.n.name })})</span></label>
            </span>
          </>}
        </li>))}</ul>}
    </div>
  );
}

function SplitForm({ node, tree, onCancel, onDone }) {
  const { t } = useTranslation();
  const taken = useMemo(() => new Set([...tree.byId.values()].map(n => n.name.toUpperCase())), [tree]);
  const free = s => !taken.has((prefixOf(node.name) + s.name).toUpperCase());
  const [step, setStep] = useState(0);
  const [snps, setSnps] = useState(new Set());
  const [typed, setTyped] = useState(NO_TYPED);
  const [kids, setKids] = useState(new Set());
  const [nameSnp, setNameSnp] = useState(null);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const chosen = node.snps.filter(s => snps.has(s.id));
  const ts = typedState(typed);
  const cands = [...chosen.map(s => ({ name: s.name })), ...ts.names.map(x => ({ name: x, typed: true }))];
  const named = cands.find(s => s.name === nameSnp && free(s)) || cands.find(free);
  const name = named ? prefixOf(node.name) + named.name : "";
  const proposal = useMemo(() => (snps.size && node.snps.length ? proposeSplit(node, snps.size) : null), [node, snps.size]);
  const [ages, setAges] = useState(agesOf(null));
  const [follow, setFollow] = useState(true);
  useEffect(() => { setAges(strAges(proposal)); }, [proposal]);
  // the parent's TMRCA and the formation of its other sub-branches become the new branch's formation
  const staying = node.children.filter(c => !kids.has(c.id) && !c.paragroup);
  const follows = [{ name: node.name, label: "TMRCA", from: node.tmrca, to: numA(ages.formed), manual: node.manual },
                   ...staying.map(c => ({ name: c.name, label: "Formation", from: c.formed, to: numA(ages.formed), manual: c.manual }))]
    .filter(f => f.to != null && Number(f.from) !== f.to);
  const warnings = ageWarnings(t, ages, { olderThan: node.children.filter(c => kids.has(c.id)), youngerThan: [node] });
  const movable = node.children.filter(c => !(c.paragroup && c.manual));
  const steps = [t("SNP"), ...(movable.length ? [t("Sous-branches")] : []), t("Nom"), t("Âges"), t("Commentaire")];
  const key = ["snps", ...(movable.length ? ["kids"] : []), "name", "ages", "comment"][step];
  const total = snps.size + ts.count;
  const ok = { snps: total > 0 && ts.names.length + snps.size > 0 && ts.ready && (!node.snps.length || snps.size < node.snps.length), kids: true, name: Boolean(named), ages: !badOrder(ages), comment: comment.trim().length >= 3 }[key];
  const save = async () => {
    setBusy(true); setError("");
    try {
      const d = await api(`/api/phylo/nodes/${node.id}/split`, { method: "POST",
        body: { snpIds: [...snps], ...ts.body, childIds: [...kids], nameSnp: named.name, ages: agesBody(ages), followManual: follow, comment: comment.trim() } });
      onDone(t("Sous-branche {{name}} créée.", { name: d.name }), d.id);
    } catch (err) { setError(err.message); }
    setBusy(false);
  };
  return (
    <div className="ph-edit form ph-split">
      <p className="small">{t("Nouvelle sous-branche de")} <bdi dir="ltr"><strong>{node.name}</strong></bdi></p>
      <ol className="ph-steps" aria-label={t("Étapes")}>{steps.map((s, i) => <li key={s} className={i === step ? "on" : i < step ? "done" : ""}>{s}</li>)}</ol>

      {key === "snps" && <>
        <p className="small">{t("Cochez les SNP qui passent à la nouvelle sous-branche ({{name}} doit en garder au moins un).", { name: node.name })}</p>
        <SnpPicker node={node} snps={snps} setSnps={setSnps} />
        <TypedSnps node={node} tree={tree} typed={typed} setTyped={setTyped} snps={snps} setSnps={setSnps} />
      </>}

      {key === "kids" && <>
        <p className="small">{t("Facultatif : cochez les sous-branches qui passent sous la nouvelle sous-branche.")}</p>
        <div className="ph-checks" dir="ltr">{movable.map(c => (
          <label key={c.id} className="ph-check"><input type="checkbox" checked={kids.has(c.id)} onChange={() => setKids(toggle(kids, c.id))} />
            <span>{c.name}</span></label>))}</div>
      </>}

      {key === "name" && <>
        <p className="small">{t("Choisissez le SNP qui donne son nom à la sous-branche.")}</p>
        <div className="ph-checks" dir="ltr">{cands.map(s => (
          <label key={s.name} className={free(s) ? "ph-check" : "ph-check off"}><input type="radio" name="split-name" disabled={!free(s)} checked={named?.name === s.name} onChange={() => setNameSnp(s.name)} />
            <span>{prefixOf(node.name)}{s.name}{s.typed && <span className="muted"> ({t("tapé")})</span>}{!free(s) && <span className="muted"> — {t("nom déjà pris")}</span>}</span></label>))}</div>
        {!named && <p className="error small">{t("Aucun nom libre parmi les SNP choisis : revenez à l’étape 1 et ajoutez un autre SNP.")}</p>}
      </>}

      {key === "ages" && <AgesStep name={name} ages={ages} setAges={setAges} proposal={proposal} warnings={warnings} follows={follows} follow={follow} setFollow={setFollow} />}

      {key === "comment" && <>
        <label>{t("Commentaire (obligatoire) : pourquoi ce découpage, quelle source")}
          <textarea rows={3} maxLength={2000} value={comment} onChange={e => setComment(e.target.value)} autoFocus /></label>
        <div className="ph-split-sum small">
          <p>{t("{{name}} sera créée sous {{parent}} avec {{n}} SNP et {{k}} sous-branche(s).", { name, parent: node.name, n: total, k: kids.size })}</p>
          <p dir="ltr" className="muted">{[...chosen.map(s => s.name), ...ts.fresh.map(i => `+ ${i.tok}`), ...ts.away.map(i => `${i.owner.snp.name} (${typed.choices[i.tok] === "move" ? "→" : "↻"} ${i.owner.n.name})`)].join(", ")}</p>
          {kids.size > 0 && <p dir="ltr" className="muted">↳ {node.children.filter(c => kids.has(c.id)).map(c => c.name).join(", ")}</p>}
          <AgesSummary ages={ages} />
          <p className="muted">{t("Le changement est enregistré dans l’historique, daté et signé ; il est conservé lors des imports suivants.")}</p>
        </div>
      </>}

      {error && <p className="error">{error}</p>}
      <div className="actions">
        {step > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStep(step - 1)}>{t("← Retour")}</button>}
        {step < steps.length - 1
          ? <button type="button" className="btn btn-primary btn-sm" disabled={!ok} onClick={() => setStep(step + 1)}>{t("Suivant →")}</button>
          : <button type="button" className="btn btn-primary btn-sm" disabled={!ok || busy} onClick={save}>{t("Créer")}</button>}
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Annuler")}</button>
      </div>
    </div>
  );
}

function UnsplitForm({ node, tree, onCancel, onDone }) {
  const { t } = useTranslation();
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const parent = tree.byId.get(node.parentId);
  const undo = async e => {
    e.preventDefault(); setError("");
    try {
      await api(`/api/phylo/nodes/${node.id}/unsplit`, { method: "POST", body: { comment: comment.trim() } });
      onDone(t("Découpage annulé : {{name}} est revenue dans {{parent}}.", { name: node.name, parent: parent?.name }), node.parentId);
    } catch (err) { setError(err.message); }
  };
  return (
    <form className="confirm-box ph-unsplit" onSubmit={undo}>
      <p>{t("Remettre les {{n}} SNP et les {{k}} sous-branche(s) de {{name}} dans {{parent}}, puis supprimer {{name}} ?",
        { n: node.snps.length, k: node.children.length, name: node.name, parent: parent?.name })}</p>
      <label>{t("Commentaire (obligatoire)")}<textarea rows={2} maxLength={2000} value={comment} onChange={e => setComment(e.target.value)} /></label>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button className="btn danger-solid btn-sm" disabled={comment.trim().length < 3}>{t("Annuler ce découpage")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Fermer")}</button>
      </div>
    </form>
  );
}

// V0.7.7 — insert a parent branch: a new branch between this one (B1) and its parent (B0) takes some of B1's SNPs
// and, optionally, some of B1's sisters. Same four steps as a split: SNPs → sisters → name → comment and summary.
function InsertParentForm({ node, tree, onCancel, onDone }) {
  const { t } = useTranslation();
  const parent = tree.byId.get(node.parentId);
  const sisters = (parent?.children || []).filter(c => c.id !== node.id && !c.paragroup);
  const taken = useMemo(() => new Set([...tree.byId.values()].map(n => n.name.toUpperCase())), [tree]);
  const free = s => !taken.has((prefixOf(node.name) + s.name).toUpperCase());
  // V0.8.98: the new branch may take the name of this one (its naming SNP goes up); this one is then renamed
  const freeUp = s => free(s) || (prefixOf(node.name) + s.name).toUpperCase() === node.name.toUpperCase();
  const [step, setStep] = useState(0);
  const [snps, setSnps] = useState(new Set());
  const [typed, setTyped] = useState(NO_TYPED);
  const [sis, setSis] = useState(new Set());
  const [nameSnp, setNameSnp] = useState(null);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const chosen = node.snps.filter(s => snps.has(s.id));
  const ts = typedState(typed);
  const cands = [...chosen.map(s => ({ name: s.name })), ...ts.names.map(x => ({ name: x, typed: true }))];
  const named = cands.find(s => s.name === nameSnp && freeUp(s)) || cands.find(freeUp);
  const name = named ? prefixOf(node.name) + named.name : "";
  // V0.8.98: the original branch keeps its name, or takes the name of one of the SNPs it keeps
  const [renameSnp, setRenameSnp] = useState(null);
  const keptFree = node.snps.filter(s => !snps.has(s.id) && free(s));
  const renamed = keptFree.find(s => s.id === renameSnp) || null;
  const childName = renamed ? prefixOf(node.name) + renamed.name : node.name;
  const nameGoes = chosen.some(s => (prefixOf(node.name) + s.name).toUpperCase() === node.name.toUpperCase());
  const mustRename = Boolean(named) && name.toUpperCase() === node.name.toUpperCase();
  const proposal = useMemo(() => (snps.size && node.snps.length ? proposeInsert(node, snps.size) : null), [node, snps.size]);
  const [ages, setAges] = useState(agesOf(null));
  const [follow, setFollow] = useState(true);
  useEffect(() => { setAges(strAges(proposal)); }, [proposal]);
  // the formation of the branches now under the new one becomes its TMRCA
  const under = [node, ...sisters.filter(c => sis.has(c.id))];
  const follows = under.map(c => ({ name: c.name, label: "Formation", from: c.formed, to: numA(ages.tmrca), manual: c.manual }))
    .filter(f => f.to != null && Number(f.from) !== f.to);
  const warnings = [...ageWarnings(t, ages, { olderThan: under, youngerThan: parent ? [parent] : [] }),
    ...sisters.filter(c => sis.has(c.id) && !known(c.tmrca) && !known(c.formed)).map(c => t("{{name}} n’a pas d’âge : vérifiez à la main.", { name: c.name }))];
  const steps = [t("SNP"), ...(sisters.length ? [t("Branches sœurs")] : []), t("Nom"), t("Âges"), t("Commentaire")];
  const key = ["snps", ...(sisters.length ? ["sis"] : []), "name", "ages", "comment"][step];
  const total = snps.size + ts.count;
  const ok = { snps: total > 0 && ts.names.length + snps.size > 0 && ts.ready && (!node.snps.length || snps.size < node.snps.length), sis: true, name: Boolean(named) && (!mustRename || Boolean(renamed)), ages: !badOrder(ages), comment: comment.trim().length >= 3 }[key];
  const save = async () => {
    setBusy(true); setError("");
    try {
      const d = await api(`/api/phylo/nodes/${node.id}/insert-parent`, { method: "POST",
        body: { snpIds: [...snps], ...ts.body, siblingIds: [...sis], nameSnp: named.name, renameSnpId: renamed?.id ?? null, ages: agesBody(ages), followManual: follow, comment: comment.trim() } });
      onDone(t("Branche parente {{name}} insérée.", { name: d.name }), d.id);
    } catch (err) { setError(err.message); }
    setBusy(false);
  };
  const kept = node.snps.filter(s => !snps.has(s.id));
  const few = list => list.slice(0, 6).map(s => s.name).join(", ") + (list.length > 6 ? ` … (+${list.length - 6})` : "");
  return (
    <div className="ph-edit form ph-split">
      <p className="small">{t("Nouvelle branche entre")} <bdi dir="ltr"><strong>{parent?.name}</strong></bdi> {t("et")} <bdi dir="ltr"><strong>{node.name}</strong></bdi></p>
      <ol className="ph-steps" aria-label={t("Étapes")}>{steps.map((s, i) => <li key={s} className={i === step ? "on" : i < step ? "done" : ""}>{s}</li>)}</ol>

      {key === "snps" && <>
        <p className="small">{t("Cochez les SNP qui passent à la nouvelle branche parente ({{name}} doit en garder au moins un).", { name: node.name })}</p>
        <SnpPicker node={node} snps={snps} setSnps={setSnps} />
        <TypedSnps node={node} tree={tree} typed={typed} setTyped={setTyped} snps={snps} setSnps={setSnps} />
      </>}

      {key === "sis" && <>
        <p className="small">{t("Facultatif : cochez les branches sœurs (autres sous-branches de {{parent}}) qui passent aussi sous la nouvelle branche.", { parent: parent?.name })}</p>
        <div className="ph-checks" dir="ltr">{sisters.map(c => (
          <label key={c.id} className="ph-check"><input type="checkbox" checked={sis.has(c.id)} onChange={() => setSis(toggle(sis, c.id))} />
            <span>{c.name}</span></label>))}</div>
      </>}

      {key === "name" && <>
        <p className="small">{t("Choisissez le SNP qui donne son nom à la nouvelle branche.")}</p>
        <div className="ph-checks" dir="ltr">{cands.map(s => (
          <label key={s.name} className={freeUp(s) ? "ph-check" : "ph-check off"}><input type="radio" name="insert-name" disabled={!freeUp(s)} checked={named?.name === s.name} onChange={() => setNameSnp(s.name)} />
            <span>{prefixOf(node.name)}{s.name}{s.typed && <span className="muted"> ({t("tapé")})</span>}{!freeUp(s) && <span className="muted"> — {t("nom déjà pris")}</span>}</span></label>))}</div>
        {!named && <p className="error small">{t("Aucun nom libre parmi les SNP choisis : revenez à l’étape 1 et ajoutez un autre SNP.")}</p>}
        <p className="small ph-rename-q">{t("Et la branche d’origine {{name}} ?", { name: node.name })}</p>
        {nameGoes && <p className="warn small">{t("Le SNP qui donne son nom à {{name}} passe à la nouvelle branche : vous pouvez la renommer.", { name: node.name })}</p>}
        <div className="ph-checks" dir="ltr">
          <label className={mustRename ? "ph-check off" : "ph-check"}><input type="radio" name="insert-rename" disabled={mustRename} checked={!renamed} onChange={() => setRenameSnp(null)} />
            <span>{node.name} <span className="muted">— {mustRename ? t("nom pris par la nouvelle branche") : t("garde son nom")}</span></span></label>
          {keptFree.map(s => (
            <label key={s.id} className="ph-check"><input type="radio" name="insert-rename" checked={renamed?.id === s.id} onChange={() => setRenameSnp(s.id)} />
              <span>{prefixOf(node.name)}{s.name}</span></label>))}
        </div>
        {renamed && <p className="muted small">{t("L’ancien nom {{old}} reste connu : on retrouve la branche en le cherchant, et les mises à jour YFull la reconnaissent toujours. Annuler l’insertion lui rend son nom.", { old: node.name })}</p>}
      </>}

      {key === "ages" && <AgesStep name={name} ages={ages} setAges={setAges} proposal={proposal} warnings={warnings} follows={follows} follow={follow} setFollow={setFollow} />}

      {key === "comment" && <>
        <label>{t("Commentaire (obligatoire) : pourquoi cette insertion, quelle source")}
          <textarea rows={3} maxLength={2000} value={comment} onChange={e => setComment(e.target.value)} autoFocus /></label>
        <div className="ph-split-sum small">
          <p>{t("{{name}} sera créée sous {{parent}} avec {{n}} SNP ; {{child}} et {{k}} branche(s) sœur(s) passeront dessous.",
            { name, parent: parent?.name, n: total, child: node.name, k: sis.size })}</p>
          {renamed && <p>{t("{{old}} sera renommée {{name}}.", { old: node.name, name: childName })}</p>}
          <ul className="plain ph-insert-sum" dir="ltr">
            <li><strong>{parent?.name}</strong></li>
            <li>↳ <strong>{name}</strong> <span className="muted">[{few([...chosen, ...ts.fresh.map(i => ({ name: `+${i.tok}` })), ...ts.away.map(i => ({ name: `${i.owner.snp.name} ${typed.choices[i.tok] === "move" ? "→" : "↻"}` }))])}]</span></li>
            <li className="ph-insert-l2">↳ <strong>{childName}</strong>{renamed && <span className="muted"> ({node.name})</span>} <span className="muted">[{few(kept)}]</span></li>
            {sisters.filter(c => sis.has(c.id)).map(c => <li key={c.id} className="ph-insert-l2">↳ {c.name}</li>)}
          </ul>
          <AgesSummary ages={ages} />
          <p className="muted">{t("Le changement est enregistré dans l’historique, daté et signé ; il est conservé lors des imports suivants.")}</p>
        </div>
      </>}

      {error && <p className="error">{error}</p>}
      <div className="actions">
        {step > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setStep(step - 1)}>{t("← Retour")}</button>}
        {step < steps.length - 1
          ? <button type="button" className="btn btn-primary btn-sm" disabled={!ok} onClick={() => setStep(step + 1)}>{t("Suivant →")}</button>
          : <button type="button" className="btn btn-primary btn-sm" disabled={!ok || busy} onClick={save}>{t("Insérer")}</button>}
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Annuler")}</button>
      </div>
    </div>
  );
}

function UninsertForm({ node, tree, onCancel, onDone }) {
  const { t } = useTranslation();
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const parent = tree.byId.get(node.parentId);
  const undo = async e => {
    e.preventDefault(); setError("");
    try {
      const d = await api(`/api/phylo/nodes/${node.id}/uninsert`, { method: "POST", body: { comment: comment.trim() } });
      onDone(t("Insertion annulée : {{name}} est supprimée, ses sous-branches sont revenues sous {{parent}}.", { name: node.name, parent: parent?.name }), d.childId);
    } catch (err) { setError(err.message); }
  };
  return (
    <form className="confirm-box ph-unsplit" onSubmit={undo}>
      <p>{t("Rendre les {{n}} SNP de {{name}} à la branche d’origine, remettre ses {{k}} sous-branche(s) sous {{parent}}, puis supprimer {{name}} ?",
        { n: node.snps.length, k: node.children.length, name: node.name, parent: parent?.name })}</p>
      <label>{t("Commentaire (obligatoire)")}<textarea rows={2} maxLength={2000} value={comment} onChange={e => setComment(e.target.value)} /></label>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button className="btn danger-solid btn-sm" disabled={comment.trim().length < 3}>{t("Annuler cette insertion")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Fermer")}</button>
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
      {!node.manual && <p className="warn small">{t("C’est une branche de la source : elle est mémorisée comme supprimée et ne reviendra pas aux imports YFull (« ↶ Annuler » dans le journal la fait revenir au prochain import).")}</p>}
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

export const ACTIONS = { "node-add": "Branche ajoutée", "node-edit": "Branche modifiée", "node-move": "Branche déplacée", "node-delete": "Branche supprimée",
  "snp-add": "SNP ajouté(s)", "snp-remove": "SNP retiré", notes: "Notes", "sample-add": "Personne rattachée", "sample-edit": "Personne rattachée modifiée",
  "sample-remove": "Personne rattachée retirée", import: "Import", "node-split": "Découpage", "node-unsplit": "Découpage annulé", "node-insert": "Branche parente insérée", "node-uninsert": "Insertion annulée", "paragroup-sync": "Paragroupe réparé", "yfull-update": "Mise à jour YFull", "ftdna-link": "Lien FTDNA Discover",
  "country-add": "Pays ajouté", "country-remove": "Pays retiré", undo: "Annulation", "snp-sync": "SNP mis en accord avec une liste", "snp-recurrent-remove": "SNP récurrent retiré",
  "sample-tags": "Étiquettes d’un kit", "kit-project-join": "Kits ayant rejoint un projet", "kit-project-leave": "Projet retiré de kits", "subgroups-export": "Export des sous-groupes d’un projet (CSV)", "kit-predict-adopt": "Haplogroupe prédit adopté", "str-batch-edit": "Lot d’import modifié", "str-export-full": "Export des haplotypes (CSV)",
  "sample-kin-add": "Personne de même lignée reliée", "sample-kin-remove": "Personne de même lignée retirée", "tree-ancestors": "Chaîne des ancêtres modifiée", "tree-host": "Arbre de référence modifié", "tree-reference": "Réglage de l’arbre de référence (FTDNA / YFull) modifié", "sample-person": "Personne testée reliée (import)", "sample-place": "Kit rangé dans l’arbre", "predict-build": "Version du modèle de prédiction STR construite", "predict-publish": "Modèle de prédiction STR mis en service", "predict-delete": "Brouillon du modèle de prédiction STR supprimé", "batch-kits-edit": "Informations des kits d’un lot modifiées", "batch-kits-undo": "Modification des kits d’un lot annulée", "predict-site": "Prédiction publiée sur le site public", "ftdna-scan": "Balayage FTDNA", "ftdna-apply": "Branche FTDNA ajoutée", "ftdna-decide": "Décisions du balayage FTDNA", "ftdna-names": "Noms FTDNA notés", "ftdna-compare": "Comparaison sans lecture (FTDNA déjà lu ou YFull complet)" };
/** V0.8.98: operations that « ↶ Annuler » of the journal can undo (a deleted branch: only one added by hand) */
export const UNDOABLE = ["node-add", "node-edit", "node-move", "node-delete", "snp-add", "snp-remove", "snp-sync", "node-split", "node-insert", "country-add", "country-remove", "notes", "snp-recurrent-remove", "ftdna-apply", "ftdna-names"];
// V0.8.108: a deleted source branch too (its undo lets the next import bring it back) — only if remembered (removedKept)
export const canUndo = r => UNDOABLE.includes(r.action) && !r.undoneAt && !r.changes?.undoOf && !(r.action === "node-delete" && !r.changes?.manual && !r.changes?.removedKept);

export function summary(h) {
  const c = h.changes || {};
  const st = c.paragroups && [...(c.paragroups.added || []).map(x => `+ ${x}`), ...(c.paragroups.removed || []).map(x => `− ${x}`)].join(", ");
  const main = summaryOf(h, c);
  const moved = c.countries?.length && `${c.countries.map(x => countryName(x.country || x, locale())).join(", ")}`;
  return [main, st, moved].filter(Boolean).join(" · ");
}
/** V0.8.107: SNPs typed for a new branch (new ones, taken from another branch, recurrent) */
const typedSum = c => [c.newSnps?.length && `+ ${c.newSnps.join(", ")}`, c.fromOther?.length && c.fromOther.map(m => `${m.snp} : ${m.from} →`).join(", "),
  c.recurrent?.length && `↻ ${c.recurrent.map(x => `${x.snp} (${x.on})`).join(", ")}`].filter(Boolean).join(" · ");
function summaryOf(h, c) {
  if (h.action === "undo") return `↶ ${summaryOf({ action: c.action }, c.original || {})}`;
  if (h.action === "yfull-update") {
    const v = c.version ? ` (v${c.version})` : "";
    if (c.kind === "add-node") return `+ ${c.name} ↳ ${c.parent}${c.snps?.length ? " · " + c.snps.join(", ") : ""}${c.takes?.length ? " · " + c.takes.map(x => x.snp).join(", ") : ""}${v}`;
    if (c.kind === "add-snp") return `+ ${c.snp}${v}`;
    if (c.kind === "snp-move") return `${c.snp} : ${c.from} → ${c.to}${v}`;
    if (c.kind === "node-move") return `${c.from} → ${c.to}${v}`;
    if (c.kind === "ages") return Object.keys(c.after || {}).filter(k => c.before?.[k] !== c.after[k]).map(k => `${k}: ${c.before?.[k] ?? "—"} → ${c.after[k] ?? "—"}`).join(" · ") + v;
    return v.trim();
  }
  if (h.action === "country-add" || h.action === "country-remove") return [countryName(c.country, locale()), c.source].filter(Boolean).join(" — ");
  // V0.8.137 FTDNA scan
  if (h.action === "ftdna-apply") return [`${c.parent} › ${c.name}`, c.added?.length && `+ ${c.added.join(", ")}`, c.moved?.length && `${c.moved.map(m => m.snp).join(", ")} ↓`,
                                          c.adopted?.length && `↳ ${c.adopted.map(a => a.name).join(", ")}`].filter(Boolean).join(" · ");
  if (h.action === "ftdna-scan") return [c.start, c.status, c.fetched != null && `${c.fetched} / ${c.announced ?? "?"}`, c.version].filter(Boolean).join(" · ");
  if (h.action === "ftdna-names") return `${c.under} · ${c.count}${c.source === "yfull" ? " · YFull" : ""}`;
  if (h.action === "ftdna-compare") return [c.start, c.source === "yfull" ? "YFull" : "FTDNA", c.version].filter(Boolean).join(" · ");
  if (h.action === "ftdna-decide") return (c.items || []).map(x => `${x.ftdna} ${x.action}${x.node ? ` → ${x.node}` : ""}`).join(", ");
  if (h.action === "ftdna-link") { const f = x => (!x ? "—" : x.name || "✕"); return `${f(c.before)} → ${f(c.after)}`; }
  if (h.action === "node-split" || h.action === "node-unsplit")
    return [`${c.parent} › ${c.name}`, c.snps?.length && c.snps.join(", "), typedSum(c), c.children?.length && `↳ ${c.children.join(", ")}`].filter(Boolean).join(" · ");
  if (h.action === "node-insert" || h.action === "node-uninsert")
    return [`${c.parent} › ${c.name} › ${c.child}`, c.rename && `${c.rename.from} → ${c.rename.to}`, c.renamedBack && `${c.renamedBack.from} → ${c.renamedBack.to}`, c.snps?.length && c.snps.join(", "), typedSum(c),
            (c.siblings || c.children?.filter(x => x !== c.child))?.length && `↳ ${(c.siblings || c.children.filter(x => x !== c.child)).join(", ")}`].filter(Boolean).join(" · ");
  if (h.action === "node-add") return [c.parent && `↳ ${c.parent}`, c.snps?.length && c.snps.join(", ")].filter(Boolean).join(" · ");
  if (h.action === "node-delete") return [c.parent && `↳ ${c.parent}`, c.snps?.length && c.snps.join(", ")].filter(Boolean).join(" · ");
  if (h.action === "snp-add") return (c.snps || []).join(", ");
  if (h.action === "snp-remove") return c.snp;
  if (h.action === "snp-recurrent-remove") return `↻ ${c.snp}`;
  if (h.action === "snp-sync")
    return [c.added?.length && `+ ${c.added.join(", ")}`, c.moved?.length && c.moved.map(m => `${m.snp} : ${m.from} → ${c.name}`).join(", "),
            c.removed?.length && `− ${c.removed.map(x => x.snp).join(", ")}`, c.recurrent?.length && `↻ ${c.recurrent.map(x => `${x.snp} (${x.on})`).join(", ")}`].filter(Boolean).join(" · ");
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
        {x.undoneAt && <span className="ph-badge" title={new Date(x.undoneAt).toLocaleString(locale())}>{t("annulée")}</span>}
        {x.changes?.comment && <div className="ph-hist-comment">« <bdi>{x.changes.comment}</bdi> »</div>}
      </li>))}
    </ul>
  );
}

/** Admin: add SNPs by hand to a branch */
// V0.8.106 — add SNPs by hand, checked first against the whole tree (name or alias; case, spaces, hyphens ignored):
// new → added; already on this branch → left out; on another branch → added only after a choice per SNP:
// « Déplacer ici » (it leaves the other branch, as « Comparer avec une liste ») or « Récurrent » (the same mutation
// in another lineage: kept on the other branch and shown here too). Undone from the journal.
export function SnpAdd({ node, tree, onReload }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [plan, setPlan] = useState(null);        // [{ tok, names, status: "new" | "here" | "away", owner }]
  const [choices, setChoices] = useState({});
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const reset = () => { setText(""); setPlan(null); setChoices({}); setComment(""); setError(""); };
  useEffect(() => { setOpen(false); reset(); setDone(""); }, [node.id]);

  const check = () => {
    const items = [], invalid = [], seen = new Set();
    for (const tok of String(text).split(/[\s,;]+/).filter(Boolean)) {
      const names = tok.split("/").map(x => x.trim()).filter(Boolean);
      if (!names.length || !names.every(x => SNP_RE.test(x))) { invalid.push(tok); continue; }
      if (seen.has(snpKey(names[0]))) continue;
      seen.add(snpKey(names[0]));
      const owners = tree ? snpOwners(tree, names) : [];
      const main = owners.find(o => !o.recurrent) || null;
      const here = (main && main.n.id === node.id) || owners.some(o => o.recurrent && o.n.id === node.id);
      items.push({ tok: names.join("/"), names, status: here ? "here" : main ? "away" : "new", owner: main, also: owners.filter(o => o.recurrent && o.n.id !== node.id) });
    }
    return { items, invalid };
  };
  const send = async (items, ch) => {
    setBusy(true); setError("");
    try {
      const body = { snps: items.filter(i => i.status !== "here").map(i => i.tok).join(", "),
                     choices: Object.fromEntries(items.filter(i => i.status === "away").map(i => [snpKey(i.names[0]), ch[i.tok]])) };
      if (comment.trim()) body.comment = comment.trim();
      const r = await api(`/api/phylo/nodes/${node.id}/snps`, { method: "POST", body });
      const parts = [r.added && t("{{n}} ajouté(s)", { n: r.added }), r.moved && t("{{n}} déplacé(s) ici", { n: r.moved }),
                     r.recurrent && t("{{n}} récurrent(s)", { n: r.recurrent }), r.here?.length && t("{{n}} déjà sur cette branche", { n: r.here.length })].filter(Boolean);
      setDone(parts.join(" · ")); setOpen(false); reset(); onReload(node.id);
    } catch (err) { setError(err.message); }
    setBusy(false);
  };
  const submit = e => {
    e.preventDefault(); setError(""); setDone("");
    if (plan) return send(plan, choices);
    const { items, invalid } = check();
    if (invalid.length) return setError(t("SNP invalide : {{list}}", { list: invalid.join(", ") }));
    if (!items.length) return;
    if (items.every(i => i.status === "here")) return setError(t("Déjà sur {{name}} : {{list}}", { name: node.name, list: items.map(i => i.tok).join(", ") }));
    if (items.every(i => i.status === "new")) return send(items, {});
    setPlan(items);
  };
  const away = plan ? plan.filter(i => i.status === "away") : [];
  const ready = plan && away.every(i => choices[i.tok]) && plan.some(i => i.status !== "here");

  if (!open) return <>{done && <p className="ok small">{done}</p>}<button className="link-btn ph-snp-add" onClick={() => { setOpen(true); setDone(""); }}>{t("+ Ajouter des SNP")}</button></>;
  return (
    <form className="ph-edit form" onSubmit={submit}>
      <label>{t("SNP (séparés par des virgules ; alias après /)")}<input dir="ltr" autoFocus value={text} readOnly={!!plan} onChange={e => setText(e.target.value)} placeholder="FT123456/Y98765, FT123457" /></label>
      {plan && <>
        <p className="small">{t("Vérification dans tout l’arbre (nom et alias) :")}</p>
        <ul className="ph-snp-check">{plan.map(i => (
          <li key={i.tok} className={`ph-snp-${i.status}`}>
            <bdi dir="ltr"><b>{i.tok}</b></bdi>{" "}
            {i.status === "new" && <span className="ok small">{t("nouveau : sera ajouté")}</span>}
            {i.status === "here" && <span className="muted small">{t("déjà sur cette branche : ignoré")}</span>}
            {i.status === "away" && <>
              <span className="warn-text small">{t("déjà sur la branche {{name}}", { name: i.owner.n.name })}{i.owner.snp.name.toUpperCase() !== i.names[0].toUpperCase() && <> ({t("sous le nom")} <bdi dir="ltr">{i.owner.snp.name}</bdi>)</>}</span>
              <span className="ph-snp-choice">
                <label className="check small"><input type="radio" name={`c-${i.tok}`} checked={choices[i.tok] === "move"} onChange={() => setChoices(c => ({ ...c, [i.tok]: "move" }))} />
                  {t("Déplacer ici")} <span className="muted">({t("il quitte {{name}}", { name: i.owner.n.name })})</span></label>
                <label className="check small"><input type="radio" name={`c-${i.tok}`} checked={choices[i.tok] === "recurrent"} onChange={() => setChoices(c => ({ ...c, [i.tok]: "recurrent" }))} />
                  ↻ {t("Récurrent")} <span className="muted">({t("reste sur {{name}} et s’ajoute ici : même mutation apparue dans une autre lignée", { name: i.owner.n.name })})</span></label>
              </span>
            </>}
            {i.also.length > 0 && <span className="muted small"> · ↻ {t("déjà récurrent sur {{list}}", { list: i.also.map(o => o.n.name).join(", ") })}</span>}
          </li>))}</ul>
        {away.length > 0 && <label className="small">{t("Commentaire (facultatif : source, raison)")}<input value={comment} maxLength={2000} onChange={e => setComment(e.target.value)} /></label>}
      </>}
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button className="btn btn-primary btn-sm" disabled={busy || !text.trim() || (plan && !ready)}>{plan ? t("Confirmer l’ajout") : t("Ajouter")}</button>
        {plan && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setPlan(null); setChoices({}); }}>{t("Modifier la liste")}</button>}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setOpen(false); reset(); }}>{t("Annuler")}</button></div>
      {plan && away.length > 0 && !ready && <p className="muted small">{t("Choisissez « Déplacer ici » ou « Récurrent » pour chaque SNP déjà présent ailleurs.")}</p>}
    </form>
  );
}

/** V0.8.106: the SNP is no longer marked recurrent on this branch (it stays on its own branch) */
export async function removeRecurrent(snp, t, onReload, nodeId) {
  if (!confirm(t("Retirer le SNP récurrent {{name}} de cette branche ? (il reste sur sa branche d’origine)", { name: snp.name }))) return;
  try { await api(`/api/phylo/recurrent/${snp.id}`, { method: "DELETE" }); onReload(nodeId); }
  catch (e) { alert(e.message); }
}

export async function removeSnp(snp, t, onReload, nodeId) {
  if (!confirm(t("Retirer le SNP {{name}} ajouté à la main ?", { name: snp.name }))) return;
  try { await api(`/api/phylo/snps/${snp.id}`, { method: "DELETE" }); onReload(nodeId); }
  catch (e) { alert(e.message); }
}
