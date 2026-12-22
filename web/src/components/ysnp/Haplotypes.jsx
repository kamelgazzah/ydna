// V0.8.42 — « Haplotypes STR »: every member of the tree with STR values, one row per kit: identifier, haplogroup and
// its origin (SNP test, declared, predicted from STR, « à classer »), number of markers and complete panel, the values
// (differences with the modal value of the rows shown), and the optional person of a family tree (linked by the admin).
// The learning set of the STR → haplogroup prediction (CSV export without name, kit nor place: administrator).
// GENETIC DATA: editors of the tree only (the server checks it).
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { HelpLink } from "../help/Help.jsx";
import { memberName } from "./Members.jsx";
import { diffOf, cls, sign } from "./Str.jsx";
import { BranchHint } from "./BranchResults.jsx";
import { resolveBranch } from "../../lib/snpFind.js";

const ORIGINS = [
  ["", "Toutes"], // i18n
  ["snp", "Test SNP"], // i18n
  ["declared", "Déclaré"], // i18n
  ["str", "Prédit (STR)"], // i18n
  ["unassigned", "À classer"], // i18n
];
const ORIGIN_LABEL = { snp: "Test SNP", declared: "Déclaré", str: "Prédit (STR)", unassigned: "À classer" };
const MINS = [0, 12, 25, 37, 67, 111];
export const personName = x => [x.personLat || x.personAr, (x.fatherLat || x.fatherAr) && `ben ${x.fatherLat || x.fatherAr}`, x.familyLat || x.familyAr].filter(Boolean).join(" ");

export default function Haplotypes({ slug, tree, onClose }) {
  const { t, i18n } = useTranslation();
  const [f, setF] = useState({ origin: "", branch: "", kids: true, min: 0, person: "", q: "" });
  const [typed, setTyped] = useState("");
  const [page, setPage] = useState(1);
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [n, setN] = useState(0);                     // reload
  const names = useMemo(() => [...tree.byId.values()].map(x => x.name).sort(), [tree]);
  // V0.8.106: a branch name or a SNP (its branch)
  const nodeId = useMemo(() => (f.branch.trim() ? resolveBranch(tree, f.branch)?.n.id ?? -1 : 0), [f.branch, tree]);
  const query = () => {
    const q = new URLSearchParams();
    if (f.origin) q.set("origin", f.origin);
    if (nodeId > 0) { q.set("node", nodeId); if (!f.kids) q.set("kids", "0"); }
    if (f.min) q.set("min", f.min);
    if (f.person) q.set("person", f.person);
    if (f.q) q.set("q", f.q);
    return q;
  };
  useEffect(() => { const h = setTimeout(() => { setF(o => (o.q === typed ? o : { ...o, q: typed })); setPage(1); }, 350); return () => clearTimeout(h); }, [typed]);
  useEffect(() => {
    if (nodeId === -1) return;
    const q = query(); q.set("page", page);
    api(`/api/phylo/trees/${encodeURIComponent(slug)}/haplotypes?${q}`).then(r => { setD(r); setError(""); }).catch(e => setError(e.message));
  }, [f, page, n, nodeId]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const k = e => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const set = (k, v) => { setF(o => ({ ...o, [k]: v })); setPage(1); };
  const num = x => x.toLocaleString(locale());
  const c = d?.counts;
  const countOf = o => (!c ? "" : o === "" ? c.all : c[o]);
  const pager = d && d.pages > 1 && (
    <nav className="vl-pager" aria-label={t("Pages")}>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(1)} aria-label={t("Première page")}>«</button>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>{t("‹ Précédente")}</button>
      <span className="small">{t("Page {{p}} sur {{n}}", { p: num(d.page), n: num(d.pages) })}</span>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page >= d.pages} onClick={() => setPage(p => p + 1)}>{t("Suivante ›")}</button>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page >= d.pages} onClick={() => setPage(d.pages)} aria-label={t("Dernière page")}>»</button>
    </nav>
  );
  return createPortal(
    <div className="jr-back" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="jr-panel card str-panel hp-panel" role="dialog" aria-modal="true" aria-label={t("Haplotypes STR")} dir={i18n.dir()}>
        <div className="jr-head">
          <h2>🧬 {t("Haplotypes STR")} {d && <small className="muted">{t("{{n}} kit(s)", { n: num(d.total) })}</small>}<HelpLink topic="ysnp-str" section={5} /></h2>
          <button type="button" className="help-close" onClick={onClose} aria-label={t("Fermer")}>✕</button>
        </div>
        <p className="muted small">{t("Chaque kit avec des valeurs STR, son haplogroupe et l’origine de celui-ci. Pour apprendre à prédire l’haplogroupe à partir des STR, seuls les haplogroupes confirmés par un test SNP servent de référence.")}</p>
        <div className="seg hp-origins" role="group" aria-label={t("Origine de l’haplogroupe")}>
          {ORIGINS.map(([o, l]) => <button key={o} type="button" className={f.origin === o ? "seg-btn active" : "seg-btn"} aria-pressed={f.origin === o} onClick={() => set("origin", o)}>
            {t(l)}{c && <small> {num(countOf(o))}</small>}</button>)}
        </div>
        <div className="jr-filters hp-filters">
          <input className="str-branch" list="hp-branches" dir="ltr" value={f.branch} onChange={e => set("branch", e.target.value)} placeholder={t("Branche ou SNP…")} aria-label={t("Branche")} />
          <BranchHint tree={tree} text={f.branch} />
          <label className="check small"><input type="checkbox" checked={f.kids} onChange={e => set("kids", e.target.checked)} /> {t("Inclure les sous-branches")}</label>
          <select value={f.min} onChange={e => set("min", Number(e.target.value))} aria-label={t("Panel complet")}>
            {MINS.map(m => <option key={m} value={m}>{m ? t("Panel Y-{{n}} complet", { n: m }) : t("Tous les kits")}</option>)}
          </select>
          <select value={f.person} onChange={e => set("person", e.target.value)} aria-label={t("Personne de l’arbre généalogique")}>
            <option value="">{t("Reliés ou non à une personne")}</option>
            <option value="linked">{t("Reliés à une personne")}{c ? ` (${num(c.linked)})` : ""}</option>
            <option value="unlinked">{t("Non reliés")}</option>
          </select>
          <input value={typed} onChange={e => setTyped(e.target.value)} placeholder={t("Kit, nom, haplogroupe…")} aria-label={t("Rechercher")} />
          {d?.admin && <a className="btn btn-ghost btn-sm" href={`/api/phylo/trees/${encodeURIComponent(slug)}/haplotypes.csv?${query()}`} download
            title={t("Identifiant, haplogroupe, origine et valeurs ; sans nom, kit ni lieu")}>⤓ {t("Exporter le jeu d’apprentissage (CSV)")}</a>}
        </div>
        {nodeId === -1 && <p className="error small">{t("Branche introuvable dans cet arbre")}</p>}
        <datalist id="hp-branches">{names.map(x => <option key={x} value={x} />)}</datalist>
        {error && <p className="error">{t(error)}</p>}
        {nodeId !== -1 && pager}
        {nodeId === -1 ? null : !d ? <p className="muted">{t("Chargement…")}</p> : !d.rows.length ? <p className="muted">{t("Aucun kit ne correspond à ces filtres.")}</p> : (
          <div className="str-scroll" dir="ltr">
            <table className="str-table hp-table">
              <thead>
                <tr>
                  <th className="str-sticky">{t("Identifiant")}</th><th>{t("Haplogroupe")}</th><th>{t("Origine")}</th><th>{t("Marqueurs")}</th><th>{t("Personne de l’arbre")}</th>
                  {d.used.map(m => <th key={m} className="str-mk">{m}</th>)}
                </tr>
                <tr className="str-modal">
                  <th className="str-sticky">{t("Modal")}</th><th /><th /><th /><th />
                  {d.used.map(m => <td key={m}>{d.modal[m] ?? ""}</td>)}
                </tr>
              </thead>
              <tbody>{d.rows.map(x => <Row key={x.id} x={x} used={d.used} modal={d.modal} admin={d.admin} onChanged={() => setN(k => k + 1)} />)}</tbody>
            </table>
          </div>
        )}
        {nodeId !== -1 && pager}
        <p className="muted small str-legend">{t("Première ligne : valeur modale (la plus fréquente). Écarts :")} <span className="str-sw d-m2">−2</span><span className="str-sw d-m1">−1</span><span className="str-sw d-p1">+1</span><span className="str-sw d-p2">+2</span><span className="str-sw d-x">≠</span> {t("(nombre de copies différent)")}</p>
      </section>
    </div>, document.body);
}

function Row({ x, used, modal, admin, onChanged }) {
  const { t } = useTranslation();
  const origin = x.nodeId ? x.evidence : "unassigned";
  return (
    <tr>
      <th className="str-sticky" dir="auto"><bdi dir="ltr">{x.kit || `S${x.id}`}</bdi>
        {(x.nameLat || x.nameAr) && <small className="muted"> · <bdi>{memberName({ ...x, personId: null, personLat: null, personAr: null })}</bdi></small>}</th>
      <td className="small"><bdi dir="ltr">{x.branch || x.declared || "—"}</bdi>{!x.nodeId && x.declared && <small className="muted"> ({t("déclaré")})</small>}</td>
      <td className="small"><span className={`hp-origin hp-${origin}`}>{t(ORIGIN_LABEL[origin] || origin)}</span>
        {origin === "str" && x.assignScore != null && <small className="muted"> {Math.round(x.assignScore * 100)} %</small>}</td>
      <td className="small num">{x.markers}{x.panel && <small className="muted"> · {x.panel}</small>}</td>
      <td className="small hp-person"><Person x={x} admin={admin} onChanged={onChanged} /></td>
      {used.map(m => { const v = x.values[m], df = v == null ? 0 : diffOf(v, modal[m]);
        return <td key={m} className={cls(df)} data-d={sign(df) || undefined} title={df ? `${m} : ${v} (${t("modal")} ${modal[m]})` : undefined}>{v ?? ""}</td>; })}
    </tr>);
}

/** The person of a family tree linked to this kit: link to the tree, and for the admin: link / unlink */
export function Person({ x, admin, onChanged }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [found, setFound] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return; }
    const h = setTimeout(() => api(`/api/admin/tree/persons-search?gender=M&q=${encodeURIComponent(q.trim())}`).then(r => setFound(r.persons.slice(0, 8))).catch(() => {}), 250);
    return () => clearTimeout(h);
  }, [q]);
  const save = async personId => {
    setBusy(true); setError("");
    try { await api(`/api/phylo/members/${x.id}`, { method: "PATCH", body: { personId } }); setOpen(false); setQ(""); onChanged(); }
    catch (e) { setError(e.message); }
    setBusy(false);
  };
  const label = p => [p.nameLat || p.nameAr, (p.fatherLat || p.fatherAr) && `ben ${p.fatherLat || p.fatherAr}`, p.familyLat || p.familyAr].filter(Boolean).join(" ");
  if (x.personId) return (
    <span>
      {x.personTree ? <Link className="link" to={`/tree?f=${encodeURIComponent(x.personTree)}&p=${x.personId}`} reloadDocument><bdi dir="auto">{personName(x)}</bdi></Link> : <bdi dir="auto">{personName(x)}</bdi>}
      {x.birthYear && <small className="muted"> ({x.birthYear})</small>}
      {admin && <button type="button" className="link-btn danger" disabled={busy} onClick={() => save(null)} aria-label={t("Délier la personne de l’arbre")} title={t("Délier la personne de l’arbre")}>✕</button>}
    </span>);
  if (!admin) return <span className="muted">—</span>;
  return (
    <span className="hp-link">
      {!open ? <button type="button" className="link-btn" onClick={() => setOpen(true)}>＋ {t("Relier")}</button> : <>
        <input autoFocus dir="auto" value={q} onChange={e => setQ(e.target.value)} placeholder={t("Chercher une personne…")} aria-label={t("Chercher une personne de l’arbre généalogique")} />
        <button type="button" className="link-btn" onClick={() => { setOpen(false); setQ(""); }} aria-label={t("Annuler")}>✕</button>
        {found.length > 0 && <span className="hp-found">{found.map(p => (
          <button type="button" key={p.id} className="link-btn" disabled={busy} onClick={() => save(p.id)}><bdi dir="auto">{label(p)}</bdi>{p.birthYear && <span className="muted"> ({p.birthYear})</span>}</button>))}</span>}
        {q.trim().length >= 2 && !found.length && <small className="muted"> {t("Aucun résultat.")}</small>}
      </>}
      {error && <small className="error"> {t(error)}</small>}
    </span>);
}
