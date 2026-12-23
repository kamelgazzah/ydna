import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { countryName } from "../../lib/countries.js";
import { flagUrl } from "./Flags.jsx";
import { HelpLink } from "../help/Help.jsx";
import { memberName, membersUnder } from "./Members.jsx";
import ArticlePick, { ARTICLE_ORIGIN, prefixOf } from "./ArticlePick.jsx";
import { ImportProgress, useImportJob, saveJob, savedJob, showInDialog, doneText } from "./ImportWatch.jsx";
import ImportReport from "./ImportReport.jsx";

// V0.8.7 — Y-STR values: grid of one member, STR table of a branch (modal value, differences), flexible import.
// GENETIC DATA: values follow the visibility of the member (the server only sends what this account may see).
const OTHER = "Autres";
const IGNORE = "@ignore", FIRST_PANEL = "Y-37";
const ACTIONS = { create: "Nouveau membre", update: "Membre existant", refused: "Refusé", nothing: "Rien à importer", skipped: "Ignorée (pas d’haplotype)", existing: "Déjà présent : ignoré", declined: "Gardé tel quel (non accepté)" };
// V0.8.109: origins proposed for an import batch (free text too); the batch forms share these suggestions
export const LOT_ORIGINS = ["FTDNA", "YSEQ", "YFull", "Nebula", "FGC", "23andMe", "Saisie manuelle", ARTICLE_ORIGIN];

const REASONS = [
  "valeur calculée, non importée", // i18n
  "valeur non numérique", // i18n
  "plusieurs valeurs pour un marqueur simple", // i18n
  "trop de copies", // i18n
  "marqueur inconnu", // i18n
  "kit en double dans le fichier", // i18n
  "ni kit ni nom pour créer le membre", // i18n
  "choisissez la branche du nouveau membre", // i18n
  "haplogroupe inconnu dans cet arbre", // i18n
  "pays non reconnu", // i18n
];
void REASONS;
const ROLE_LABELS = { "@kit": "Code du kit", "@nameLat": "Nom (lettres latines)", "@firstName": "Prénom", "@familyName": "Nom de famille", "@nameAr": "Nom (arabe)",
  "@country": "Pays", "@region": "Région", "@place": "Ville ou village", "@tribe": "Tribu", "@lab": "Laboratoire", "@haplogroup": "Haplogroupe ou SNP",
  "@personId": "N° SmartDNA de la personne", "@role": "Rôle de la personne (testé / même lignée)", "@ignore": "Ignorer cette colonne" };
// V0.8.115 the three kinds of import (persons: administrator)
const KINDS = [["str", "STR seuls", "Le kit et ses valeurs : une colonne haplogroupe est ignorée, les kits arrivent « à classer »."],
  ["haplo", "Avec haplogroupe", "La colonne haplogroupe place chaque kit sur sa branche ; l’aperçu montre la position trouvée."],
  ["persons", "Avec personnes", "En plus, chaque ligne est reliée à une personne d’un arbre généalogique : par son N° SmartDNA, sinon par son nom."]];
const PERSON_STATUS = { sure: "sûr (N°)", probable: "probable (nom)", chosen: "choisi", choose: "à choisir", none: "aucune" };
const FIELD_LABELS = {
  label: "Nom (lettres latines)", // i18n
  first_name: "Prénom", // i18n
  family_name: "Nom de famille", // i18n
  name_ar: "Nom (arabe)", // i18n
  country: "Pays", // i18n
  region: "Région", // i18n
  place: "Ville (texte)", // i18n
  place_id: "Ville de la Bibliothèque", // i18n
  tribe: "Tribu (texte)", // i18n
  tribe_id: "Tribu de la Bibliothèque", // i18n
  lab: "Laboratoire", // i18n
  haplo_declared: "Haplogroupe déclaré", // i18n
};
/** Opens the « À classer » panel of the Y-SNP page (V0.8.10) */
export const openClassify = () => window.dispatchEvent(new Event("ysnp:classify"));
const LAYOUT_LABELS = {
  "": "Détection automatique", // i18n
  rows: "Un kit par ligne (en-tête de marqueurs)", // i18n
  columns: "Un marqueur par ligne (tableau transposé)", // i18n
  values: "Valeurs seules, dans l’ordre d’un panel", // i18n
};
const LAYOUTS = Object.entries(LAYOUT_LABELS);

let refPromise = null;
/** The marker reference (cached; reset after a marker or a panel is added) */
export function useStrRef() {
  const [ref, setRef] = useState(null);
  useEffect(() => {
    let live = true;
    (refPromise ||= api("/api/phylo/str/markers").catch(e => { refPromise = null; throw e; })).then(r => live && setRef(r)).catch(() => {});
    return () => { live = false; };
  }, []);
  const reload = async () => { refPromise = null; const r = await (refPromise = api("/api/phylo/str/markers")); setRef(r); return r; };
  return [ref, reload];
}
const groupsOf = ref => {
  const g = [...ref.standard.map(p => [p, ref.markers.filter(m => m.panel === p)]), [OTHER, ref.markers.filter(m => !m.panel)]];
  return g.filter(([, l]) => l.length);
};
const num = v => v.split("-").map(Number);
/** Difference with the modal value: a number (sum of the copies), or "x" when the number of copies differs */
export function diffOf(v, mod) {
  if (v == null || mod == null || v === mod) return 0;
  const a = num(v), b = num(mod);
  if (a.length !== b.length) return "x";
  return Math.round(a.reduce((s, x, i) => s + (x - b[i]), 0) * 10) / 10;
}
const dist = (v, mod) => { const d = diffOf(v, mod); return d === "x" ? 1 : Math.abs(d); };
const computed = (m, values) => {
  if (m.kind !== "computed" || !m.formula) return null;
  const [a, b] = m.formula.split("-");
  return values[a] != null && values[b] != null && !values[a].includes("-") ? String(Number(values[a]) - Number(values[b])) : null;
};
export const cls = d => (d === "x" ? "d-x" : d > 0 ? (d >= 2 ? "d-p2" : "d-p1") : d < 0 ? (d <= -2 ? "d-m2" : "d-m1") : "");
export const sign = d => (d === "x" ? "≠" : d > 0 ? `+${d}` : d < 0 ? `−${-d}` : "");

// ---------------------------------------------------------------------------------------------------------------
/** Grid of the STR values of one member (editors type them; readers see them) */
export function StrGrid({ member, canEdit, tree, slug, onSaved }) {
  const { t } = useTranslation();
  const [ref] = useStrRef();
  const [values, setValues] = useState(null);
  const [draft, setDraft] = useState({});
  const [upto, setUpto] = useState(null);
  const [invalid, setInvalid] = useState([]);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const load = () => api(`/api/phylo/members/${member.id}/str`).then(r => { setValues(r.values); setDraft({}); }).catch(e => setError(e.message));
  useEffect(() => { load(); }, [member.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!ref || !values) return <p className="muted small">{error || "…"}</p>;
  const groups = groupsOf(ref);
  const hasIn = ([, list]) => list.some(m => values[m.name] != null);
  const last = Math.max(canEdit ? 2 : 0, ...groups.map((g, i) => (hasIn(g) ? i : -1)));
  const shownUpto = upto ?? last;
  const val = m => (Object.hasOwn(draft, m.name) ? draft[m.name] : values[m.name] ?? "");
  const dirty = Object.keys(draft).filter(k => (draft[k] || "") !== (values[k] || ""));
  const save = async () => {
    setBusy(true); setError(""); setMsg(""); setInvalid([]);
    try {
      const r = await api(`/api/phylo/members/${member.id}/str`, { method: "PUT", body: { values: Object.fromEntries(dirty.map(k => [k, draft[k]])) } });
      setValues(r.values); setDraft({}); setMsg(t("{{n}} valeur(s) enregistrée(s)", { n: r.changed })); onSaved?.();
    } catch (e) { setError(e.message); setInvalid(e.data?.invalid || []); }
    setBusy(false);
  };
  const count = Object.keys(values).length;
  if (!canEdit && !count) return <p className="muted small">{t("Aucune valeur STR.")}</p>;
  return (
    <div className="str-grid-box">
      {groups.map(([p, list], i) => {
        if (i > shownUpto && !hasIn([p, list])) return null;
        const cells = canEdit ? list : list.filter(m => values[m.name] != null || computed(m, values) != null);
        if (!cells.length) return null;
        return (
          <fieldset key={p} className="str-grid">
            <legend className="small">{p === OTHER ? t("Autres marqueurs") : p}</legend>
            {cells.map(m => (
              <label key={m.name} className={invalid.includes(m.name) ? "bad" : ""} title={m.aliases.length ? `${t("Alias")} : ${m.aliases.join(", ")}` : undefined}>
                <span dir="ltr">{m.name}</span>
                {m.kind === "computed" ? <output dir="ltr" className="muted">{computed(m, { ...values, ...draft }) ?? "—"}</output>
                  : canEdit ? <input value={val(m)} dir="ltr" inputMode="decimal" maxLength={40} placeholder={m.kind === "multi" ? Array(m.copies).fill("·").join("-") : ""}
                      onChange={e => setDraft(d => ({ ...d, [m.name]: e.target.value }))} aria-label={m.name} />
                  : <output dir="ltr">{values[m.name]}</output>}
              </label>))}
          </fieldset>);
      })}
      <div className="actions small">
        {canEdit && shownUpto < groups.length - 1 && <button type="button" className="link-btn" onClick={() => setUpto(groups.length - 1)}>{t("Afficher tous les marqueurs")}</button>}
        {canEdit && <button type="button" className="btn btn-primary btn-sm" disabled={busy || !dirty.length} onClick={save}>{t("Enregistrer les STR")}{dirty.length ? ` (${dirty.length})` : ""}</button>}
        {canEdit && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setImporting(true)}>{t("Coller une ligne de valeurs")}</button>}
        {msg && <span className="ok">{msg}</span>}
      </div>
      {error && <p className="error small">{error}</p>}
      {importing && <StrImport slug={slug} tree={tree} node={member.branch} member={member} onClose={() => setImporting(false)} onDone={() => { setImporting(false); load(); onSaved?.(); }} />}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
/** Block of the branch card: how many members have values; opens the table and the import */
export function StrBlock({ node, tree, slug, canEdit, admin, onReload }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [refOpen, setRefOpen] = useState(false);
  const withStr = useMemo(() => membersUnder(node, true).filter(m => m.strCount > 0).length, [node]);
  if (!node.members || (!canEdit && !withStr)) return null;
  return (
    <div className="ph-str">
      <h3>{t("Valeurs STR")} <small className="muted">{t("{{n}} membre(s) avec des STR", { n: withStr })}</small><HelpLink topic="ysnp-str" section={0} /></h3>
      <div className="actions">
        {withStr > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>▦ {t("Tableau STR de la branche")}</button>}
        {canEdit && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setImporting(true)}>⇪ {t("Importer des STR")}</button>}
        {admin && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRefOpen(true)}>⚙ {t("Marqueurs et panels")}</button>}
      </div>
      {refOpen && <StrReference onClose={() => setRefOpen(false)} />}
      {open && <StrTable node={node} tree={tree} canEdit={canEdit} admin={admin} onClose={() => setOpen(false)} />}
      {importing && <StrImport slug={slug} tree={tree} node={node} onClose={() => setImporting(false)} onDone={() => { setImporting(false); onReload(node.id); }} />}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
/** Table of a branch: one row per member, one column per marker, modal on top, differences coloured */
function StrTable({ node, canEdit, admin, onClose }) {
  const { t, i18n } = useTranslation();
  const loc = locale();
  const [ref] = useStrRef();
  const [kids, setKids] = useState(true);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [panel, setPanel] = useState("");
  const [country, setCountry] = useState("");
  const [tribe, setTribe] = useState("");
  const [branch, setBranch] = useState("");
  const [sort, setSort] = useState({ by: "branch", dir: 1 });
  useEffect(() => {
    setData(null);
    api(`/api/phylo/nodes/${node.id}/str?kids=${kids ? 1 : 0}`).then(setData).catch(e => setError(e.message));
  }, [node.id, kids]);
  useEffect(() => { const k = e => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const rows0 = data?.members || [];
  const rows = rows0.filter(m => (!country || m.country === country) && (!tribe || m.tribe === tribe) && (!branch || m.branch === branch));
  const columns = useMemo(() => {
    if (!ref || !data) return [];
    let list = ref.markers;
    if (panel.startsWith("c:")) { const c = ref.panels.find(p => `c:${p.id}` === panel); list = c ? c.markers.map(n => ref.markers.find(m => m.name === n)).filter(Boolean) : []; }
    else if (panel) { const upto = ref.standard.slice(0, ref.standard.indexOf(panel) + 1); list = list.filter(m => upto.includes(m.panel)); }
    return list.filter(m => (m.kind === "computed" ? rows0.some(x => computed(m, x.values) != null) : rows0.some(x => x.values[m.name] != null)));
  }, [ref, data, panel, rows0]);
  const mod = useMemo(() => {
    const out = { ...(data?.modal || {}) };
    for (const m of columns) if (m.kind === "computed") out[m.name] = computed(m, out);
    return out;
  }, [data, columns]);
  const valueOf = (x, m) => (m.kind === "computed" ? computed(m, x.values) : x.values[m.name]);
  const distance = x => columns.reduce((s, m) => s + (m.kind === "computed" || x.values[m.name] == null ? 0 : dist(x.values[m.name], mod[m.name])), 0);
  const sorted = useMemo(() => {
    const key = sort.by === "name" ? x => memberName(x).toLowerCase() : sort.by === "branch" ? x => x.branch + " " + memberName(x).toLowerCase()
      : sort.by === "distance" ? distance : x => { const v = valueOf(x, columns.find(m => m.name === sort.by) || {}); return v == null ? Infinity : num(v).reduce((a, b) => a * 1000 + b, 0); };
    return [...rows].sort((a, b) => { const p = key(a), q = key(b); return (p < q ? -1 : p > q ? 1 : 0) * sort.dir; });
  }, [rows, sort, columns, mod]);   // eslint-disable-line react-hooks/exhaustive-deps
  const by = k => setSort(s => ({ by: k, dir: s.by === k ? -s.dir : 1 }));
  const arrow = k => (sort.by === k ? (sort.dir > 0 ? " ▲" : " ▼") : "");
  const groups = [];
  for (const m of columns) { const g = m.panel || OTHER; if (groups.at(-1)?.[0] === g) groups.at(-1)[1]++; else groups.push([g, 1]); }
  const uniq = f => [...new Set(rows0.map(f).filter(Boolean))].sort();
  return createPortal(
    <div className="jr-back" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="jr-panel card str-panel" role="dialog" aria-modal="true" aria-label={t("Tableau STR de la branche")} dir={i18n.dir()}>
        <div className="jr-head">
          <h2>{t("Tableau STR")} <bdi dir="ltr">{node.name}</bdi><HelpLink topic="ysnp-str" section={1} /></h2>
          <button type="button" className="help-close" onClick={onClose} aria-label={t("Fermer")}>✕</button>
        </div>
        <div className="jr-filters">
          <label className="check small"><input type="checkbox" checked={kids} onChange={e => setKids(e.target.checked)} /> {t("Inclure les sous-branches")}</label>
          <select value={panel} onChange={e => setPanel(e.target.value)} aria-label={t("Panel")}>
            <option value="">{t("Tous les marqueurs")}</option>
            {ref?.standard.map(p => <option key={p} value={p}>{p}</option>)}
            {ref?.panels.map(p => <option key={p.id} value={`c:${p.id}`}>{p.name}</option>)}
          </select>
          {kids && uniq(x => x.branch).length > 1 && <select value={branch} onChange={e => setBranch(e.target.value)} aria-label={t("Sous-branche")}><option value="">{t("Toutes les branches")}</option>{uniq(x => x.branch).map(b => <option key={b} value={b}>{b}</option>)}</select>}
          {uniq(x => x.country).length > 0 && <select value={country} onChange={e => setCountry(e.target.value)} aria-label={t("Pays")}><option value="">{t("Tous les pays")}</option>{uniq(x => x.country).map(c => <option key={c} value={c}>{countryName(c, loc)}</option>)}</select>}
          {uniq(x => x.tribe).length > 0 && <select value={tribe} onChange={e => setTribe(e.target.value)} aria-label={t("Tribu")}><option value="">{t("Toutes les tribus")}</option>{uniq(x => x.tribe).map(c => <option key={c} value={c}>{c}</option>)}</select>}
          {admin && <a className="btn btn-ghost btn-sm" href={`/api/phylo/nodes/${node.id}/str.csv?kids=${kids ? 1 : 0}`} download>⤓ {t("Exporter en CSV")}</a>}
        </div>
        <p className="muted small str-legend">{t("Première ligne : valeur modale (la plus fréquente). Écarts :")} <span className="str-sw d-m2">−2</span><span className="str-sw d-m1">−1</span><span className="str-sw d-p1">+1</span><span className="str-sw d-p2">+2</span><span className="str-sw d-x">≠</span> {t("(nombre de copies différent)")}</p>
        {error ? <p className="error">{error}</p> : !data || !ref ? <p className="muted">…</p> : !rows.length ? <p className="muted">{t("Aucun membre avec des valeurs STR.")}</p> : (
          <div className="str-scroll" dir="ltr">
            <table className="str-table">
              <thead>
                <tr><th colSpan={3} />{groups.map(([g, n], i) => <th key={i} colSpan={n} className="str-group">{g === OTHER ? t("Autres") : g}</th>)}</tr>
                <tr>
                  <th className="str-sticky"><button type="button" className="link-btn" onClick={() => by("name")}>{t("Membre")}{arrow("name")}</button></th>
                  <th><button type="button" className="link-btn" onClick={() => by("branch")}>{t("Branche")}{arrow("branch")}</button></th>
                  <th title={t("Somme des écarts au modal (un pas par répétition)")}><button type="button" className="link-btn" onClick={() => by("distance")}>{t("Écart")}{arrow("distance")}</button></th>
                  {columns.map(m => <th key={m.name} className="str-mk"><button type="button" className="link-btn" onClick={() => by(m.name)} title={m.aliases.join(", ")}>{m.name}{arrow(m.name)}</button></th>)}
                </tr>
                <tr className="str-modal">
                  <th className="str-sticky" dir="auto">{t("Modal")} <small className="muted">({rows0.length})</small></th><th /><th />
                  {columns.map(m => <td key={m.name}>{mod[m.name] ?? ""}</td>)}
                </tr>
              </thead>
              <tbody>
                {sorted.map(x => (
                  <tr key={x.id}>
                    <th className="str-sticky" dir="auto">
                      {x.country && <img className="lib-flag" src={flagUrl(x.country)} alt={countryName(x.country, loc)} width="16" height="12" />} <bdi>{memberName(x)}</bdi>
                      {canEdit && x.kit && <small className="muted"> #{x.kit}</small>}
                    </th>
                    <td className="small">{x.branch}</td>
                    <td className="small">{distance(x)}</td>
                    {columns.map(m => { const v = valueOf(x, m), d = v == null ? 0 : diffOf(v, mod[m.name]);
                      return <td key={m.name} className={cls(d)} data-d={sign(d) || undefined} title={d ? `${m.name} : ${v} (${t("modal")} ${mod[m.name]})` : undefined}>{v ?? ""}</td>; })}
                  </tr>))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small">{t("{{n}} membre(s) affiché(s)", { n: rows.length })}{!canEdit && ` · ${t("Seuls les membres partagés avec les membres de l’arbre sont affichés.")}`}</p>
      </section>
    </div>, document.body);
}

// ---------------------------------------------------------------------------------------------------------------
/** Import of STR values: a file or pasted text, one or many kits, preview line by line, then « compléter » or « remplacer » */
/** V0.8.123 the text file of an FTDNA project: column names one per line (Kit Number first), then lines with tabs */
export function looksFtdnaProject(text) {
  const lines = String(text || "").slice(0, 20000).replace(/^\uFEFF/, "").split(/\r?\n/).filter(l => l.trim());
  const i = lines.findIndex(l => l.includes("\t"));
  return i >= 6 && /^kit/i.test(lines[0].trim()) && !lines[0].includes("\t");
}
/** « J2_M201_Project.txt » → « J2-M201 » */
export const projectOfFile = name => String(name || "").replace(/\.[^.]+$/, "").replace(/[_\s-]*project$/i, "").replace(/_/g, "-").trim().slice(0, 80);

export function StrImport({ slug, tree, node, member, onClose, onDone, admin = false }) {
  const { t, i18n } = useTranslation();
  const free = slug === "_none";                                       // V0.8.115 kits kept without Y-SNP tree (administrator)
  const [kind, setKind] = useState(() => { const k = localStorage.getItem("str.import.kind"); return k === "str" || (k === "persons" && admin) ? k : "haplo"; });
  const [family, setFamily] = useState("");                             // family tree in which names are looked for
  const [families, setFamilies] = useState([]);
  const [ref, reloadRef] = useStrRef();
  const [text, setText] = useState("");
  const [file, setFile] = useState("");
  const [layout, setLayout] = useState(member ? "values" : "");
  // V0.8.123 format of the file: « ftdna » = text file of an FTDNA project (column names one per line, groups, MIN/MAX/MODE)
  const [format, setFormat] = useState(() => (!member && localStorage.getItem("str.import.format") === "ftdna" ? "ftdna" : "other"));
  const [panel, setPanel] = useState(FIRST_PANEL);
  const [kit, setKit] = useState("");
  const [lab, setLab] = useState("");
  const [existing, setExisting] = useState("decide");                   // V0.8.111 update or skip; V0.8.112 decide kit by kit (default)
  const [approve, setApprove] = useState({});                           // V0.8.112 line → accepted or not
  const [approveCat, setApproveCat] = useState({});                     // category → all accepted / refused
  const [minValues, setMinValues] = useState(12);                       // V0.8.109 a line with fewer STR values is skipped
  const [lot, setLot] = useState({ title: "", origin: "", project: "", tags: "", note: "" });   // V0.8.109 the import batch
  const [article, setArticle] = useState(null);                        // V0.8.117 the scientific article of the batch (administrator)
  const [kitPrefix, setKitPrefix] = useState("");                      // V0.8.117 prefix of the sample codes (« Ferri2025- »)
  const [minHeader, setMinHeader] = useState(false);                   // V0.8.117 « every value of the first line » instead of a number
  const [meta, setMeta] = useState(null);
  const [mapping, setMapping] = useState({});
  const [rowsNode, setRowsNode] = useState({});
  const [mode, setMode] = useState("complete");
  const [fallback, setFallback] = useState(member ? "default" : "unassigned");
  const [open, setOpen] = useState(() => new Set());
  const [prev, setPrev] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  // V0.8.126 the import runs as a job on the server: progress, stop, window locked meanwhile; same file confirmed first
  const [jobId, setJobId] = useState(() => { const j = savedJob(); return j && j.slug === slug ? j.id : null; });
  const { job, lost } = useImportJob(jobId);
  const [askSame, setAskSame] = useState(null);
  const [busySince, setBusySince] = useState(null);
  const running = !!jobId && !lost && (!job || job.status === "running");
  const lock = useRef(false);
  lock.current = running;
  const close = () => { if (!lock.current) onClose(); };
  useEffect(() => { if (!jobId) return; showInDialog(jobId, true); return () => showInDialog(jobId, false); }, [jobId]);
  useEffect(() => {
    if (!running) return;
    const warn = e => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running]);
  useEffect(() => {
    if (lost) { setError(lost); saveJob(null); setJobId(null); return; }
    if (!job || job.status === "running") return;
    if (job.status === "done") { setDone(job.result || {}); setPrev(null); }
    else setError(t(job.error || "Import arrêté : aucune donnée écrite"));
    saveJob(null); setJobId(null);
  }, [job, lost]);   // eslint-disable-line react-hooks/exhaustive-deps
  const names = useMemo(() => (tree ? [...tree.byId.values()].map(n => n.name).sort() : []), [tree]);
  const byName = useMemo(() => new Map(tree ? [...tree.byId.values()].map(n => [n.name.toLowerCase(), n.id]) : []), [tree]);
  useEffect(() => { try { localStorage.setItem("str.import.kind", kind); } catch { /* private mode */ } }, [kind]);
  useEffect(() => { try { if (!member) localStorage.setItem("str.import.format", format); } catch { /* private mode */ } }, [format, member]);
  useEffect(() => { if (kind === "persons" && !families.length) api("/api/tree/families").then(d => setFamilies(d.families || [])).catch(() => {}); }, [kind]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const k = e => e.key === "Escape" && close(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);   // eslint-disable-line react-hooks/exhaustive-deps
  const body = (extra = {}) => ({ text, format: member ? undefined : format, layout: format === "ftdna" ? "rows" : layout || undefined, panel: layout === "values" ? panel : undefined, kit: member ? undefined : kit || undefined,
    memberId: member?.id, nodeId: node?.id, fallback, fileName: file || undefined, lab: lab || undefined, mapping, rows: rowsNode,
    minValues: minHeader ? "header" : Number(minValues) || 0, existing: member ? "update" : existing, approve, approveCat,
    batchInfo: { ...lot, origin: lot.origin || (article ? ARTICLE_ORIGIN : "") || lab || "", articleId: article?.id || undefined }, kitPrefix: kitPrefix.trim() || undefined,
    kind: member ? "haplo" : kind, family: kind === "persons" ? family || undefined : undefined, ...extra });
  const preview = async (extra = {}) => {
    setBusy(true); setBusySince(Date.now()); setError(""); setDone(null); setAskSame(null);
    try { setPrev(await api(`/api/phylo/trees/${encodeURIComponent(slug)}/str/preview`, { method: "POST", body: body(extra) })); }
    catch (e) { setError(e.message + (e.data?.expected ? ` (${t("{{n}} attendues", { n: e.data.expected })}, ${t("{{n}} lues", { n: e.data.got })})` : "")); setPrev(null); }
    setBusy(false); setBusySince(null);
  };
  // V0.8.126 a file already imported (same name or same content): confirmation first; then the import starts as a job
  const apply = async (confirmSame = false) => {
    if (!confirmSame && !member && prev?.sameFile?.length) { setAskSame(prev.sameFile); return; }
    setBusy(true); setError(""); setAskSame(null);
    try {
      const j = await api(`/api/phylo/trees/${encodeURIComponent(slug)}/str/import`, { method: "POST", body: body({ mode, async: true, confirmSame: confirmSame === true }) });
      saveJob({ id: j.id, slug, file: file || "", at: Date.now() });
      setJobId(j.id);
    } catch (e) {
      if (e.status === 409 && e.data?.sameFile) setAskSame(e.data.sameFile);
      else if (e.status === 409 && e.data?.busy && e.data.job) { saveJob({ id: e.data.job, slug, file: "", at: Date.now() }); setJobId(e.data.job); }
      else setError(e.message);
    }
    setBusy(false);
  };
  const stop = async () => {
    if (!window.confirm(t("Arrêter l’import ? Rien ne sera écrit."))) return;
    try { await api(`/api/phylo/str/import-jobs/${encodeURIComponent(jobId)}/cancel`, { method: "POST" }); } catch (e) { setError(e.message); }
  };
  const fmtDate = d => new Date(d).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" });
  const sameList = list => (
    <ul className="small">{list.map(x => <li key={x.id}>
      <bdi>« {x.fileName || x.title || t("texte collé")} »</bdi> — {fmtDate(x.at)}{x.by ? ` · ${x.by}` : ""} · {x.treeName ? <bdi dir="ltr">{x.treeName}</bdi> : t("Sans arbre")}
      {" · "}{t("{{n}} ligne(s), {{c}} nouveau(x) kit(s)", { n: x.rows ?? 0, c: x.created ?? 0 })}
      {" "}{x.sameName && <span className="ph-badge">{t("même nom")}</span>}{x.sameContent && <span className="ph-badge">{t("même contenu")}</span>}</li>)}</ul>);
  const readFile = f => {
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) { setError(t("Fichier trop grand (10 Mo au plus)")); return; }
    const r = new FileReader();
    r.onload = () => {
      const txt = String(r.result);
      setText(txt); setFile(f.name); setPrev(null);
      // V0.8.123 an FTDNA project file: format chosen by itself, lot origin, laboratory and project from the file name
      if (!member && looksFtdnaProject(txt)) {
        setFormat("ftdna");
        if (!lab) setLab("FTDNA");
        setLot(l => ({ ...l, origin: l.origin || "FTDNA", project: l.project || projectOfFile(f.name), title: l.title || f.name.replace(/\.[^.]+$/, "") }));
      }
    };
    r.readAsText(f);
  };
  // reset the preview when the source changes
  useEffect(() => { setPrev(null); setApprove({}); setApproveCat({}); }, [text, format, layout, panel, fallback, minValues, minHeader, kitPrefix, existing, kind, family]);
  const pickArticle = a => {
    setArticle(a);
    if (!a) return;
    setL("origin", ARTICLE_ORIGIN); setMinHeader(true);
    if (!kitPrefix) setKitPrefix(prefixOf(a));
    if (!lot.title) setL("title", a.title.slice(0, 160));
  };
  // V0.8.117 every unknown column of the first line becomes a marker (« DYS1234a/b » → DYS1234 with 2 copies)
  const addAllMarkers = async () => {
    setError("");
    const next = {};
    for (const c of prev.columns.filter(x => !x.target)) {
      const multi = /\s*a\s*[/,]\s*b\s*$/i.test(c.header) || /^\d+(\.\d)?\s*[-,/]\s*\d+/.test(c.sample || "");
      const name = c.header.replace(/\s*a\s*[/,]\s*b\s*$/i, "").replace(/[^A-Za-z0-9.-]/g, "").slice(0, 31);
      if (!/^[A-Za-z][A-Za-z0-9.-]{1,30}$/.test(name)) continue;
      try { await api("/api/phylo/str/markers", { method: "POST", body: { name, copies: multi ? 2 : 1, aliases: name.toLowerCase() === c.header.toLowerCase() ? [] : [c.header] } }); next[c.header] = name; }
      catch (e) { if (e.status === 409) continue; setError(`${c.header} : ${e.message}`); }
    }
    await reloadRef();
    setMapping(m => ({ ...m, ...next }));
  };
  useEffect(() => { api("/api/phylo/haplotypes/meta").then(setMeta).catch(() => {}); }, []);
  const setL = (k, v) => setLot(o => ({ ...o, [k]: v }));
  const mapTo = (header, target) => setMapping(m => ({ ...m, [header]: target }));
  const addMarker = async header => {
    const name = prompt(t("Nom du nouveau marqueur (ex. DYS518)"), header.replace(/\s+/g, ""));
    if (!name) return;
    const copies = Number(prompt(t("Nombre de copies (1 pour un marqueur simple)"), "1")) || 1;
    try { await api("/api/phylo/str/markers", { method: "POST", body: { name, copies, aliases: name.toLowerCase() === header.toLowerCase() ? [] : [header] } }); await reloadRef(); mapTo(header, name); }
    catch (e) { setError(e.message); }
  };
  useEffect(() => { if (prev) preview(); }, [mapping, rowsNode]);   // eslint-disable-line react-hooks/exhaustive-deps
  const S = prev?.summary;
  return createPortal(
    <div className="jr-back" onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <section className="jr-panel card str-import" role="dialog" aria-modal="true" aria-label={t("Importer des STR")} aria-busy={running} dir={i18n.dir()}>
        <div className="jr-head">
          <h2>{t("Importer des STR")} {member ? <bdi className="muted">{memberName(member)}</bdi> : node ? <bdi dir="ltr" className="muted">{node.name}</bdi> : free ? <span className="muted">· {t("Sans arbre")}</span> : null}<HelpLink topic="ysnp-str" section={2} /></h2>
          <button type="button" className="help-close" onClick={close} disabled={running} aria-label={t("Fermer")}
                  title={running ? t("Import en cours : la fenêtre se fermera à la fin (ou arrêtez l’import)") : t("Fermer")}>✕</button>
        </div>
        <p className="muted small">🔒 {t("Données génétiques : n’importez que des résultats dont les personnes ont donné leur accord. Les nouveaux membres sont privés.")}</p>
        {!member && <fieldset className="str-mode str-kind">
          <legend className="small">{t("Type d’import")}</legend>
          {KINDS.filter(([k]) => k !== "persons" || admin).map(([k, l, d]) => <label key={k} className="check small"><input type="radio" name="str-kind" checked={kind === k} onChange={() => setKind(k)} /> <strong>{t(l)}</strong> — {t(d)}</label>)}
          {kind === "persons" && <label className="small str-family">{t("Chercher les noms dans l’arbre généalogique")}{" "}
            <select value={family} onChange={e => setFamily(e.target.value)}><option value="">{t("Tous les arbres")}</option>
              {families.map(f => <option key={f.slug} value={f.slug}>{f.nameLat || f.nameAr || f.slug}</option>)}</select></label>}
          {kind === "persons" && <p className="muted small">{t("Colonnes reconnues : « N° SmartDNA » (affiché sur la fiche de la personne), sinon prénom et nom (latin ou arabe) ; « rôle » facultatif : testé (par défaut) ou même lignée. Une personne testée déjà reliée n’est jamais remplacée.")}</p>}
          {free && <p className="muted small">{t("Sans arbre : les kits sont gardés avec leur haplogroupe écrit, visibles par les administrateurs seulement, puis rangés dans un arbre avec « Ranger dans un arbre ».")}</p>}
        </fieldset>}
        {!member && <fieldset className="str-mode str-format">
          <legend className="small">{t("Format du fichier")}</legend>
          <label className="check small"><input type="radio" name="str-format" checked={format === "ftdna"} onChange={() => setFormat("ftdna")} /> <strong>{t("Fichier texte projet FTDNA")}</strong> — {t("tableau des résultats Y-DNA d’un projet FTDNA enregistré en texte : noms des colonnes un par ligne (Kit Number, Paternal Ancestor Name, Country, Haplogroup, Test, DYS393…), puis chaque groupe du projet avec ses lignes MIN / MAX / MODE (ignorées) et ses kits. Le groupe est gardé en note de chaque kit, le test dans « Test ».")}</label>
          <label className="check small"><input type="radio" name="str-format" checked={format === "other"} onChange={() => setFormat("other")} /> <strong>{t("Autres")}</strong> — {t("CSV, TSV ou texte collé avec une ligne d’en-tête, colonnes par kit, ou une ligne de valeurs (FTDNA, YSEQ, Excel…)")}</label>
        </fieldset>}
        <div className="form str-src">
          <label>{t("Coller les valeurs (Excel, FTDNA, YSEQ…)")}<textarea rows={member ? 3 : 6} value={text} onChange={e => { setText(e.target.value); setFile(""); }} dir="ltr" spellCheck={false}
            placeholder={member ? "13 24 14 11 11-14 12 12 12 13 13 29" : "Kit, Name, Haplogroup, DYS393, DYS390, DYS19, DYS385…"} /></label>
          <div className="ph-m-grid">
            <label>{t("… ou choisir un fichier (CSV, TSV, TXT)")}<input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" onChange={e => readFile(e.target.files[0])} /></label>
            <label>{t("Disposition")}<select value={format === "ftdna" ? "rows" : layout} disabled={format === "ftdna"} onChange={e => setLayout(e.target.value)}>{LAYOUTS.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select></label>
          </div>
          {file && <p className="small muted">📄 <bdi>{file}</bdi></p>}
          <p className="muted small">{t("Limites : 20 000 lignes, 400 colonnes et 10 Mo par import. La première ligne donne les noms des colonnes (marqueurs, kit, nom, prénom, tribu, pays, ville, haplogroupe…), toutes facultatives sauf un kit ou un nom.")}</p>
          {node && !member && <fieldset className="str-mode">
            <legend className="small">{t("Lignes dont l’haplogroupe est absent ou inconnu dans l’arbre")}</legend>
            <label className="check small"><input type="radio" name="str-fb" checked={fallback === "unassigned"} onChange={() => setFallback("unassigned")} /> {t("Les importer « à classer » (branche choisie ensuite)")}</label>
            <label className="check small"><input type="radio" name="str-fb" checked={fallback === "default"} onChange={() => setFallback("default")} /> {t("Les rattacher à la branche ouverte")} <bdi dir="ltr">{node.name}</bdi></label>
          </fieldset>}
          {layout === "values" && <div className="ph-m-grid">
            <label>{t("Panel (ordre des valeurs)")}<select value={panel} onChange={e => setPanel(e.target.value)}>{ref?.standard.map(p => <option key={p} value={p}>{p}</option>)}{ref?.panels.map(p => <option key={p.id} value={`c:${p.id}`}>{p.name}</option>)}</select></label>
            {!member && <label>{t("Code du kit (membre existant ou nouveau)")}<input value={kit} maxLength={40} onChange={e => setKit(e.target.value)} dir="ltr" /></label>}
          </div>}
          {!member && <label className="str-lab">{t("Laboratoire des nouveaux membres (facultatif)")}<select value={lab} onChange={e => setLab(e.target.value)}><option value="">—</option>{["FTDNA", "YSEQ", "YFull", "Nebula", "FGC"].map(l => <option key={l}>{l}</option>)}</select></label>}
          {layout !== "values" && <label className="str-min">{t("Ignorer les lignes sans haplotype : moins de")}{" "}
            <input type="number" min={0} max={111} value={minValues} disabled={minHeader} onChange={e => setMinValues(e.target.value)} aria-label={t("Nombre minimum de valeurs STR par ligne")} />{" "}
            {t("valeurs STR lisibles (0 = tout garder)")}</label>}
          {layout !== "values" && !member && <label className="check small"><input type="checkbox" checked={minHeader} onChange={e => setMinHeader(e.target.checked)} />{" "}
            {t("… ou exiger toutes les valeurs des marqueurs de la première ligne (panel de l’article)")}{prev?.summary?.headerValues ? ` : ${prev.summary.headerValues}` : ""}</label>}
          {!member && <fieldset className="str-mode">
            <legend className="small">{t("Kits déjà présents dans l’arbre (même code de kit)")}</legend>
            <label className="check small"><input type="radio" name="str-ex" checked={existing === "decide"} onChange={() => setExisting("decide")} /> {t("Décider kit par kit : l’aperçu compare chaque haplotype (plus riche, identique, moins riche, différent) ; les plus riches sont acceptés d’office, les autres seulement si vous cochez")}</label>
            <label className="check small"><input type="radio" name="str-ex" checked={existing === "update"} onChange={() => setExisting("update")} /> {t("Les mettre à jour (compléter ou remplacer, au choix après l’analyse)")}</label>
            <label className="check small"><input type="radio" name="str-ex" checked={existing === "skip"} onChange={() => setExisting("skip")} /> {t("Les ignorer : ne rien changer aux kits déjà présents")}</label>
          </fieldset>}
          {!member && <fieldset className="str-mode str-lot">
            <legend className="small">📦 {t("Lot d’import (facultatif) : pour retrouver, filtrer et classer ces kits ensuite")}</legend>
            <BatchLists meta={meta} />
            <div className="ph-m-grid">
              <label>{t("Titre")}<input value={lot.title} maxLength={160} onChange={e => setL("title", e.target.value)} dir="auto" placeholder={file || t("ex. Projet J-L192 – export de mars")} /></label>
              <label>{t("Origine des données")}<input list="hpg-origins" value={lot.origin} maxLength={60} onChange={e => setL("origin", e.target.value)} dir="auto" placeholder={lab || "FTDNA, YSEQ…"} /></label>
              {(article || lot.origin === ARTICLE_ORIGIN || lot.origin === t(ARTICLE_ORIGIN)) && <label>{t("Préfixe des codes d’échantillon")}<input value={kitPrefix} maxLength={24} onChange={e => setKitPrefix(e.target.value)} dir="ltr" placeholder="Ferri2025-" title={t("Ajouté devant le code de chaque échantillon (1, 2, S12…) pour ne pas confondre deux articles ; une ligne sans code prend le préfixe et son numéro de ligne.")} /></label>}
              <label>{t("Projet")}<input list="hpg-projects" value={lot.project} maxLength={120} onChange={e => setL("project", e.target.value)} dir="auto" /></label>
              <label>{t("Étiquettes")}<input list="str-lot-tags" value={lot.tags} onChange={e => setL("tags", e.target.value)} dir="auto" placeholder={t("étiquettes séparées par des virgules")} />
                <datalist id="str-lot-tags">{(meta?.tags || []).map(g => <option key={g.tag} value={g.tag} />)}</datalist></label>
            </div>
            <label>{t("Commentaire")}<textarea rows={2} value={lot.note} maxLength={1000} onChange={e => setL("note", e.target.value)} dir="auto" /></label>
            {(article || lot.origin === ARTICLE_ORIGIN || lot.origin === t(ARTICLE_ORIGIN)) && (admin
              ? <><p className="small"><strong>📄 {t("Article scientifique d’origine (facultatif)")}</strong> — {t("ses marqueurs sont ceux de la première ligne du fichier, gardés comme panel de l’article.")}</p>
                  <ArticlePick value={article} onChange={pickArticle} /></>
              : <p className="muted small">{t("Seul l’administrateur relie un article scientifique")}</p>)}
          </fieldset>}
          <div className="actions"><button type="button" className="btn btn-primary btn-sm" disabled={busy || running || !text.trim()} onClick={() => preview()}>{t("Analyser")}</button></div>
        </div>
        {busy && busySince && <ImportProgress since={busySince} label={t("Analyse du fichier")} />}
        {running && <div className="str-running">
          <ImportProgress job={job} since={savedJob()?.at} label={t("Préparation…")} />
          <p className="small muted">🔒 {t("Import en cours : la fenêtre reste ouverte jusqu’à la fin. Si vous quittez la page, l’import continue sur le serveur et sa progression s’affiche en bas de l’écran.")}</p>
          <div className="actions"><button type="button" className="btn btn-ghost btn-sm danger" onClick={stop} disabled={job?.stopping}>{t("Arrêter l’import")}</button></div>
        </div>}
        {error && <p className="error small">{error}</p>}
        {done && <p className="ok">{done.values == null ? doneText(done, t) : t("Import terminé : {{c}} membre(s) créé(s), {{u}} complété(s), {{v}} valeur(s) enregistrée(s).", { c: done.created, u: done.updated, v: done.values })}
          {done.persons > 0 && ` ${t("{{n}} personne(s) reliée(s).", { n: done.persons })}`}
          {done.infos > 0 && ` ${t("{{n}} information(s) mise(s) à jour.", { n: done.infos })}`}
          {done.kept > 0 && ` ${t("{{n}} valeur(s) différente(s) conservée(s).", { n: done.kept })}`}
          {done.skipped > 0 && ` ${t("{{n}} ligne(s) sans haplotype ignorée(s).", { n: done.skipped })}`}
          {done.declined > 0 && ` ${t("{{n}} kit(s) non accepté(s) gardé(s) tel(s) quel(s).", { n: done.declined })}`}
          {done.existing > 0 && ` ${t("{{n}} kit(s) déjà présent(s) laissé(s) tel(s) quel(s).", { n: done.existing })}`}
          {done.unassigned > 0 && !free && <> {t("{{n}} membre(s) à classer.", { n: done.unassigned })} <button type="button" className="btn btn-primary btn-sm" onClick={() => { onDone(); openClassify(); }}>{t("Classer maintenant")}</button></>}
          {" "}<button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>{t("Fermer")}</button></p>}
        {done?.report && <ImportReport report={done.report} name={done.batch} />}
        {prev && <div className="str-prev">
          {prev.sameFile?.length > 0 && !askSame && <div className="str-same str-same-note" role="note">
            <p className="small"><strong>⚠ {t("Ce fichier a déjà été importé")}</strong> — {t("une confirmation sera demandée avant l’import.")}</p>
            {sameList(prev.sameFile)}
          </div>}
          <p className="small"><strong>{t("Disposition lue")} :</strong> {t(LAYOUTS.find(([k]) => k === prev.layout)?.[1] || prev.layout)}</p>
          {prev.columns.length > 0 && <>
            <p className="small"><strong>{t("Colonnes du fichier")}</strong> — {t("vérifiez et corrigez ce que l’application a reconnu (le choix est retenu pour les prochains fichiers).")}</p>
            <div className="str-cols">
            {prev.columns.map(c => (
              <span key={c.index} className={`str-col ${!c.target ? "unk" : c.target === IGNORE ? "ign" : c.target !== c.auto ? "chg" : ""}`}>
                <bdi dir="ltr">{c.header || "—"}</bdi> →
                  <select value={c.target || ""} onChange={e => (e.target.value === "+" ? addMarker(c.header) : mapTo(c.header, e.target.value ? e.target.value : IGNORE))} aria-label={c.header}>
                    <option value="">{t("? à choisir")}</option>
                    {Object.entries(ROLE_LABELS).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}
                    <option value="+">＋ {t("Nouveau marqueur…")}</option>
                    {ref?.markers.filter(m => m.kind !== "computed").map(m => <option key={m.name} value={m.name}>{m.name}</option>)}
                  </select>
                {c.sample && <small className="muted" dir="auto"> « {c.sample} »</small>}
              </span>))}
            </div>
          </>}
          {prev.columns.some(c => !c.target) && <p className="warn small">{t("Colonnes inconnues : choisissez un marqueur, un rôle ou « ignorer » (le choix est retenu pour les prochains fichiers).")}
            {" "}<button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={addAllMarkers}>＋ {t("Créer tous les marqueurs inconnus")}</button></p>}
          {S.ftdna && <p className="small str-ftdna-sum">📋 {t("Projet FTDNA : {{k}} kit(s) dans {{g}} groupe(s) ; {{s}} ligne(s) MIN / MAX / MODE ignorée(s).", { k: S.ftdna.kits, g: S.ftdna.groups, s: S.ftdna.stats })}</p>}
          {S.headerMarkers > 0 && <p className="small muted">{t("Première ligne : {{n}} marqueur(s), {{v}} valeur(s) par haplotype complet.", { n: S.headerMarkers, v: S.headerValues })}
            {S.kitPrefix && ` ${t("Codes d’échantillon préfixés par « {{p}} ».", { p: S.kitPrefix })}`}</p>}
          <p className="small">{t("{{c}} nouveau(x) membre(s), {{u}} existant(s), {{r}} ligne(s) refusée(s) · valeurs : {{n}} nouvelles, {{ch}} différentes, {{s}} identiques, {{rv}} refusées",
            { c: S.create, u: S.update, r: S.refused, n: S.new, ch: S.changed, s: S.same, rv: S.refusedValues })}{S.unassigned > 0 && ` · ${t("{{n}} à classer", { n: S.unassigned })}`}
            {S.skipped > 0 && ` · ${t("{{n}} ligne(s) ignorée(s) : moins de {{m}} valeurs STR", { n: S.skipped, m: S.minValues })}`}
            {S.existing > 0 && ` · ${t("{{n}} kit(s) déjà présent(s) ignoré(s)", { n: S.existing })}`}</p>
          {S.persons && <p className="small">{t("Personnes : {{a}} sûre(s), {{b}} probable(s), {{c}} choisie(s), {{d}} à choisir, {{e}} sans personne", { a: S.persons.sure, b: S.persons.probable, c: S.persons.chosen, d: S.persons.choose, e: S.persons.none })}
            {S.persons.conflict > 0 && <span className="warn"> · {t("{{n}} kit(s) ont déjà une autre personne testée (non remplacée)", { n: S.persons.conflict })}</span>}</p>}
          {existing === "decide" && S.decide && <Decide S={S} approveCat={approveCat} onCat={(cat, v) => { setApproveCat(o => ({ ...o, [cat]: v }));
            setApprove(o => Object.fromEntries(Object.entries(o).filter(([line]) => prev.rows.find(r => String(r.line) === line)?.decide !== cat))); }} />}
          <div className="str-scroll small">
            <table className="table str-prev-table">
              <thead><tr><th>#</th><th>{t("Membre")}</th><th>{t("Action")}</th><th>{free ? t("Arbre proposé") : t("Branche")}</th>{S.persons && <th>{t("Personne")}</th>}<th>{t("Valeurs")}</th></tr></thead>
              <tbody>{prev.rows.map(r => <PreviewRow key={r.line} r={r} open={open.has(r.line)} onToggle={() => setOpen(o => { const n = new Set(o); n.has(r.line) ? n.delete(r.line) : n.add(r.line); return n; })}
                byName={byName} onNode={id => setRowsNode(o => ({ ...o, [r.line]: { ...o[r.line], nodeId: id } }))} free={free} persons={!!S.persons} slug={slug}
                onPerson={v => setRowsNode(o => ({ ...o, [r.line]: { ...o[r.line], ...v } }))}
                accepted={r.decide ? approve[r.line] ?? approveCat[r.decide] ?? r.decide === "richer" : null} onAccept={v => setApprove(o => ({ ...o, [r.line]: v }))} />)}</tbody>
            </table>
            {prev.total > prev.rows.length && <p className="muted small">{t("Aperçu des {{n}} premières lignes sur {{t}} ; les nombres ci-dessus comptent toutes les lignes.", { n: prev.rows.length, t: prev.total })}</p>}
            <datalist id="str-branches">{names.map(n => <option key={n} value={n} />)}</datalist>
          </div>
          {existing === "update" && <fieldset className="str-mode">
            <legend className="small">{t("Valeurs déjà présentes et différentes")}</legend>
            <label className="check small"><input type="radio" name="str-mode" checked={mode === "complete"} onChange={() => setMode("complete")} /> {t("Compléter : ajouter les valeurs manquantes, garder celles déjà saisies")}</label>
            <label className="check small"><input type="radio" name="str-mode" checked={mode === "replace"} onChange={() => setMode("replace")} /> {t("Remplacer : le fichier l’emporte sur les valeurs déjà saisies")}</label>
          </fieldset>}
          {askSame && <div className="str-same" role="alertdialog" aria-labelledby="str-same-h">
            <p id="str-same-h"><strong>⚠ {t("Ce fichier a déjà été importé")}</strong></p>
            {sameList(askSame)}
            <p className="small muted">{t("Réimporter ajoute un nouveau lot ; les kits déjà présents sont traités selon le choix ci-dessus.")}</p>
            <div className="actions">
              <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => apply(true)}>{t("Importer quand même")}</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAskSame(null)}>{t("Annuler")}</button>
            </div>
          </div>}
          {!askSame && !running && <div className="actions">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || !(S.create + S.update + (S.decide ? S.decide.richer.all + S.decide.different.all + S.decide.elsewhere.all : 0))} onClick={() => apply()}>{t("Importer")}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={close}>{t("Annuler")}</button>
          </div>}
        </div>}
      </section>
    </div>, document.body);
}

/** One line of the import preview: member, information, branch (or « à classer » with a suggestion), values and the STR already there */
/** V0.8.115 where the written haplogroup goes in the tree (with its reference tree), as in the STR table */
function WherePos({ p, slug }) {
  const { t } = useTranslation();
  if (!p) return null;
  const other = p.tree && p.tree !== slug ? ` (${p.treeName || p.tree})` : "";
  if (p.kind === "node") return <small className="hpg-pos">≥ <bdi dir="ltr">{p.branch}</bdi>{other}</small>;
  if (p.kind === "upstream") return <small className="hpg-pos hpg-pos-up">↑ {t("au-dessus de la racine")}{p.branch && <> (<bdi dir="ltr">{p.branch}</bdi>)</>}</small>;
  if (p.kind === "outside") return <small className="hpg-pos-out">⤳ {t("autre lignée : {{b}} ({{t}})", { b: p.branch, t: p.treeName || p.tree })}</small>;
  return <small className="muted">? {t("non reconnu")}</small>;
}

/** V0.8.115 the person of a line (« avec personnes »): found, to choose among names, or typed by its SmartDNA number; role */
function PersonPick({ p, onPick }) {
  const { t } = useTranslation();
  const [num, setNum] = useState("");
  const name = x => [x.firstLat || x.firstAr, (x.fatherLat || x.fatherAr) && `ben ${x.fatherLat || x.fatherAr}`, x.familyLat || x.familyAr].filter(Boolean).join(" ");
  return (<span className="str-person">
    <span className={`ph-badge str-ps-${p.status}`}>{t(PERSON_STATUS[p.status])}</span>{" "}
    {p.id && <><bdi>{name(p)}</bdi> <small className="muted" dir="ltr">N° {p.id}{p.birthYear ? ` · ${p.birthYear}` : ""}{p.tree ? ` · ${p.tree}` : ""}</small>
      {p.effect === "same" && <small className="muted"> · {t("déjà relié")}</small>}</>}
    {p.status === "choose" && <select value="" onChange={e => onPick({ personId: Number(e.target.value) })} aria-label={t("Choisir la personne")}>
      <option value="">{t("Choisir…")}</option>{p.candidates.map(c => <option key={c.id} value={c.id}>{name(c)} · N° {c.id}{c.birthYear ? ` · ${c.birthYear}` : ""}</option>)}</select>}
    {p.reason && <small className="muted"> {t(p.reason)}</small>}
    <br />
    <select value={p.role} onChange={e => onPick({ role: e.target.value })} aria-label={t("Rôle de la personne")}>
      <option value="tested">{t("testé")}</option><option value="line">{t("même lignée paternelle")}</option></select>{" "}
    <input className="str-pnum" inputMode="numeric" dir="ltr" value={num} onChange={e => setNum(e.target.value.replace(/[^0-9]/g, ""))} placeholder="N°" aria-label={t("N° SmartDNA de la personne")} />
    {num && <button type="button" className="link-btn small" onClick={() => { onPick({ personId: Number(num) }); setNum(""); }}>{t("Appliquer")}</button>}
    {p.id && <button type="button" className="link-btn small" onClick={() => onPick({ personId: 0 })} aria-label={t("Aucune personne")} title={t("Aucune personne")}>✕</button>}
  </span>);
}

function PreviewRow({ r, open, onToggle, byName, onNode, accepted, onAccept, free, persons, slug, onPerson }) {
  const { t } = useTranslation();
  const loc = locale();
  const cnt = st => r.values.filter(v => v.status === st).length;
  const info = r.info || {};
  const facts = [r.place || info.place, r.tribe || info.tribe, info.country && countryName(info.country, loc), info.haplo_declared && `${t("haplogroupe")} ${info.haplo_declared}`].filter(Boolean);
  const branchEditable = r.action === "create" || (r.action === "update" && !r.nodeId) || !!r.assign;
  const all = [...new Set([...Object.keys(r.oldValues || {}), ...r.values.map(v => v.marker)])];
  const byM = new Map(r.values.map(v => [v.marker, v]));
  return (<>
    <tr className={`act-${r.action}`}>
      <td>{r.line}</td>
      <td><bdi>{r.name || "—"}</bdi>{r.kit && <small className="muted" dir="ltr"> #{r.kit}</small>}
        {r.action === "create" && facts.length > 0 && <><br /><small className="muted"><bdi>{facts.join(" · ")}</bdi></small></>}
        {r.fields?.length > 0 && <ul className="plain str-fields">{r.fields.map(f => <li key={f.field}><small>{t(FIELD_LABELS[f.field] || f.field)} : <bdi className="muted">{f.old ?? "—"}</bdi> → <bdi>{f.field === "place_id" ? r.place : f.field === "tribe_id" ? r.tribe : f.value}</bdi></small></li>)}</ul>}</td>
      <td>{r.decide ? <label className="check str-accept"><input type="checkbox" checked={!!accepted} onChange={e => onAccept(e.target.checked)} /> {t("Accepter")}</label> : t(ACTIONS[r.action])}
        {r.compare && <><br /><Compare c={r.compare} /></>}
        {r.elsewhere && <><br /><small className="warn">{t("Déjà dans : {{t}}", { t: r.elsewhere.map(e => `${e.treeName || e.tree} (${e.markers})`).join(", ") })}</small></>}
        {r.action === "skipped" ? <><br /><small className="muted">{t("{{k}} valeur(s) STR lisible(s)", { k: r.valueCount })}</small></>
        : r.reason && <><br /><small className="error">{t(r.reason)}</small></>}{r.warnings.map((w, i) => <Fragment key={i}><br /><small className="warn">{Array.isArray(w) ? t(w[0], w[1]) : t(w)}</small></Fragment>)}</td>
      {free ? <td>{r.suggestTree ? <small><bdi dir="ltr">{r.suggestTree.treeName || r.suggestTree.tree}</bdi> (<bdi dir="ltr">{r.suggestTree.branch}</bdi>)</small>
          : r.haplogroup ? <small className="muted">{t("aucun arbre ne connaît cet haplogroupe")}</small> : null}</td>
      : <td>{branchEditable && r.action !== "refused" ? <>
          {!r.nodeId && <span className="ph-badge str-todo">{t("À classer")}</span>}
          <input className="str-branch" list="str-branches" dir="ltr" defaultValue={r.nodeName || ""} placeholder={t("Branche…")} aria-label={t("Branche")}
            onBlur={e => { const id = byName.get(e.target.value.trim().toLowerCase()); if (id && id !== r.nodeId) onNode(id); }} />
          {r.suggestion && !r.nodeId && <button type="button" className="link-btn small" onClick={() => onNode(r.suggestion.id)}>{t("Suggestion")} : <bdi dir="ltr">{r.suggestion.name}</bdi></button>}
        </> : <bdi dir="ltr">{r.nodeName || (r.action === "update" ? t("À classer") : "")}</bdi>}
        {r.position && <><br /><WherePos p={r.position} slug={slug} /></>}</td>}
      {persons && <td>{r.person ? <PersonPick p={r.person} onPick={onPerson} /> : null}</td>}
      <td dir="ltr">
        {cnt("new") > 0 && <span className="str-n">+{cnt("new")}</span>}
        {cnt("same") > 0 && <span className="muted"> ={cnt("same")}</span>}
        {r.values.filter(v => v.status === "changed").map(v => <span key={v.marker} className="str-ch"> {v.marker} {v.old}→{v.value}</span>)}
        {r.values.filter(v => v.status === "refused").map(v => <span key={v.marker} className="error" title={t(v.reason)}> {v.marker} «{v.raw}» ✕</span>)}
        {all.length > 0 && <> <button type="button" className="link-btn small" aria-expanded={open} onClick={onToggle}>{open ? t("Masquer") : r.oldValues ? t("Comparer aux STR existantes") : t("Détail")}</button></>}
      </td>
    </tr>
    {open && <tr className="str-detail"><td /><td colSpan={persons ? 5 : 4}>
      <table className="str-cmp" dir="ltr"><tbody>
        <tr><th />{all.map(m => <th key={m}>{m}</th>)}</tr>
        {r.oldValues && <tr><th>{t("Existantes")}</th>{all.map(m => <td key={m}>{r.oldValues[m] ?? ""}</td>)}</tr>}
        <tr><th>{t("Fichier")}</th>{all.map(m => { const v = byM.get(m); return <td key={m} className={v?.status === "changed" ? "str-ch" : v?.status === "refused" ? "error" : v?.status === "new" ? "str-n" : ""}>{v ? v.value ?? v.raw : ""}</td>; })}</tr>
      </tbody></table>
    </td></tr>}
  </>);
}

// ---------------------------------------------------------------------------------------------------------------
/** Administrator: custom panels (named lists of markers) and the markers added outside the FTDNA reference */
function StrReference({ onClose }) {
  const { t, i18n } = useTranslation();
  const [ref, reloadRef] = useStrRef();
  const [name, setName] = useState("");
  const [list, setList] = useState("");
  const [error, setError] = useState("");
  useEffect(() => { const k = e => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const run = async f => { setError(""); try { await f(); await reloadRef(); } catch (e) { setError(e.message + (e.data?.unknown ? ` : ${e.data.unknown.join(", ")}` : "")); } };
  const addPanel = e => { e.preventDefault(); run(async () => { await api("/api/phylo/str/panels", { method: "POST", body: { name, markers: list } }); setName(""); setList(""); }); };
  const added = ref?.markers.filter(m => !m.builtin) || [];
  return createPortal(
    <div className="jr-back" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="jr-panel card str-import" role="dialog" aria-modal="true" aria-label={t("Marqueurs et panels")} dir={i18n.dir()}>
        <div className="jr-head">
          <h2>{t("Marqueurs et panels")}<HelpLink topic="ysnp-str" section={3} /></h2>
          <button type="button" className="help-close" onClick={onClose} aria-label={t("Fermer")}>✕</button>
        </div>
        <p className="muted small">{t("Référence : ordre FTDNA jusqu’au Y-111 ({{n}} marqueurs). Aucun marqueur n’est obligatoire.", { n: ref ? ref.markers.filter(m => m.builtin && m.kind !== "computed").length : "…" })}</p>
        <h3>{t("Panels personnalisés")}</h3>
        {ref?.panels.length ? <ul className="plain small">{ref.panels.map(p => <li key={p.id}><strong><bdi>{p.name}</bdi></strong> <span className="muted" dir="ltr">({p.markers.length}) {p.markers.slice(0, 12).join(", ")}{p.markers.length > 12 ? "…" : ""}</span>{" "}
          <button type="button" className="link-btn danger" onClick={() => confirm(t("Supprimer ce panel ?")) && run(() => api(`/api/phylo/str/panels/${p.id}`, { method: "DELETE" }))}>{t("Supprimer")}</button></li>)}</ul>
          : <p className="muted small">{t("Aucun panel personnalisé.")}</p>}
        <form className="form" onSubmit={addPanel}>
          <div className="ph-m-grid">
            <label>{t("Nom du panel")}<input value={name} maxLength={60} onChange={e => setName(e.target.value)} placeholder="YSEQ Alpha" dir="auto" /></label>
            <label>{t("Marqueurs, dans l’ordre (séparés par des virgules ou des espaces)")}<input value={list} onChange={e => setList(e.target.value)} dir="ltr" placeholder="DYS393, DYS390, DYS19…" /></label>
          </div>
          <div className="actions"><button className="btn btn-primary btn-sm" disabled={!name.trim() || !list.trim()}>{t("Créer le panel")}</button></div>
        </form>
        <h3>{t("Marqueurs ajoutés")}</h3>
        {added.length ? <ul className="plain small">{added.map(m => <li key={m.name}><strong dir="ltr">{m.name}</strong>{m.copies > 1 && <span className="muted"> ×{m.copies}</span>}{m.aliases.length > 0 && <span className="muted" dir="ltr"> ({m.aliases.join(", ")})</span>}{" "}
          <button type="button" className="link-btn danger" onClick={() => confirm(t("Supprimer ce marqueur ?")) && run(() => api(`/api/phylo/str/markers/${encodeURIComponent(m.name)}`, { method: "DELETE" }))}>{t("Supprimer")}</button></li>)}</ul>
          : <p className="muted small">{t("Aucun marqueur ajouté : ils s’ajoutent pendant un import (colonne inconnue → « Nouveau marqueur… »).")}</p>}
        {error && <p className="error small">{error}</p>}
      </section>
    </div>, document.body);
}

/** Suggestions shared by the batch forms (origins and projects already used) */
export function BatchLists({ meta }) {
  const { t } = useTranslation();
  const origins = [...new Set([...LOT_ORIGINS, ...(meta?.origins || [])])];
  return (<>
    <datalist id="hpg-origins">{origins.map(o => <option key={o} value={o}>{t(o)}</option>)}</datalist>
    <datalist id="hpg-projects">{(meta?.projects || []).map(p => <option key={p} value={p} />)}</datalist>
  </>);
}

// ---------------------------------------------------------------------------------------------------------------
// V0.8.112 — kits already there, decided kit by kit: the comparison of the haplotypes and the buttons per category
const CMP = { richer: "Plus riche", same: "Identique", poorer: "Moins riche (rien à ajouter)", different: "Valeurs différentes" };
function Compare({ c }) {
  const { t } = useTranslation();
  return (
    <small className={`str-cmp-chip cmp-${c.cat}`} dir="auto">{t(CMP[c.cat])} · {t("{{a}} → {{b}} valeurs", { a: c.oldVals, b: c.fileVals })}
      {(c.oldPanel || c.filePanel) && c.oldPanel !== c.filePanel && <bdi dir="ltr"> ({c.oldPanel || "—"} → {c.filePanel || "—"})</bdi>}
      {c.nNew > 0 && ` · ${t("{{n}} nouvelle(s)", { n: c.nNew })}`}{c.nCh > 0 && ` · ${t("{{n}} différente(s)", { n: c.nCh })}`}</small>);
}
const DECIDE = [["richer", "Haplotype plus riche"], ["different", "Valeurs différentes"], ["elsewhere", "Kit déjà dans un autre arbre"]];
function Decide({ S, approveCat, onCat }) {
  const { t } = useTranslation();
  const list = DECIDE.filter(([k]) => S.decide[k]?.all > 0);
  return (
    <div className="str-decide small">
      <p className="muted">{t("Kits déjà présents : {{r}} plus riche(s), {{s}} identique(s), {{p}} moins riche(s), {{d}} avec des valeurs différentes. Seuls les kits cochés « Accepter » sont modifiés (ou créés) ; les autres restent tels quels.",
        { r: S.compare.richer, s: S.compare.same, p: S.compare.poorer, d: S.compare.different })}</p>
      {list.map(([k, l]) => (
        <span key={k} className="str-decide-cat"><strong>{t(l)}</strong> ({S.decide[k].all}){" "}
          <button type="button" className={approveCat[k] === true ? "btn btn-ghost btn-sm active" : "btn btn-ghost btn-sm"} onClick={() => onCat(k, true)}>✓ {t("Tout accepter")}</button>{" "}
          <button type="button" className={approveCat[k] === false ? "btn btn-ghost btn-sm active" : "btn btn-ghost btn-sm"} onClick={() => onCat(k, false)}>✕ {t("Tout refuser")}</button>
        </span>))}
    </div>);
}
