// V0.8.109 — menu « Haplotypes STR »: every kit with STR values of every Y-SNP tree the user may edit (administrator,
// contributors), one row per kit: its branch (link to the Y-SNP tree), its place (link to the map), the person of a
// family tree (link), its import batches with their title, origin, project and tags, the number of markers, then the
// values (differences with the modal value of the rows shown). Filters, search and sort live in the address (a link
// opens the same list); CSV export for the administrator. Inline editing: branch, place, tags; person: administrator.
// Import batches (« lots »): title, origin, project, tags and note, editable afterwards.
// GENETIC DATA: administrator and contributors only (the server checks it); nothing reaches the public side.
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { locale } from "../i18n/index.js";
import { HelpLink } from "../components/help/Help.jsx";
import { memberName } from "../components/ysnp/Members.jsx";
import { diffOf, cls, sign, BatchLists, StrImport } from "../components/ysnp/Str.jsx";
import BranchSynth from "../components/ysnp/BranchSynth.jsx";
import PredictEval from "../components/ysnp/PredictEval.jsx";
import PredictKits, { PredCell, AdoptBar, PRED_OPTS, KitPredict, hapText, copyText } from "../components/ysnp/PredictKits.jsx";
import { flagUrl } from "../components/ysnp/Flags.jsx";
import { countryName } from "../lib/countries.js";
import { buildTree } from "./Ysnp.jsx";
import { Person, personName } from "../components/ysnp/Haplotypes.jsx";
const NO_TREE = "_none";                               // V0.8.115 the « tree » of the kits kept without Y-SNP tree
import { LinkSearch } from "../components/library/Stories.jsx";
import ArticlePick, { citation } from "../components/ysnp/ArticlePick.jsx";
import BatchKits from "../components/ysnp/BatchKits.jsx";
import { BatchReport } from "../components/ysnp/ImportReport.jsx";

const ORIGINS = [
  ["", "Toutes"], // i18n
  ["snp", "Test SNP"], // i18n
  ["declared", "Déclaré"], // i18n
  ["str", "Prédit (STR)"], // i18n
  ["unassigned", "À classer"], // i18n
];
const ORIGIN_LABEL = { snp: "Test SNP", declared: "Déclaré", str: "Prédit (STR)", unassigned: "À classer" };
const MINS = [0, 12, 25, 37, 67, 111];
const COLS = [["origin", "Origine"], ["pred", "Haplogroupe prédit"], ["place", "Lieu"], ["person", "Personne de l’arbre"], ["lots", "Lots et étiquettes"]];   // i18n: the labels exist
const SIZES = [25, 50, 100, 200];
const KEYS = ["tree", "haplo", "kids", "compat", "mk", "hap", "tol", "gd", "miss", "origin", "min", "person", "place", "lot", "src", "project", "article", "artfull", "tag", "after", "absent", "country", "pred", "q", "sort", "dir", "size", "page"];
const tagsOf = x => [...new Set([...(x.tags || []), ...x.lots.flatMap(l => l.tags || [])])];

export default function HaplotypesPage() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  // V0.8.114 the last choices (filters, options, sort, page size) come back when the page opens without any in its address
  const [restored] = useState(() => {
    if ([...params.keys()].length) return false;
    try { const last = localStorage.getItem("hpg.last"); if (last) { setTimeout(() => setParams(new URLSearchParams(last), { replace: true }), 0); return true; } } catch { /* private mode */ }
    return false;
  });
  const ui0 = (() => { try { return JSON.parse(localStorage.getItem("hpg.ui") || "{}"); } catch { return {}; } })();
  const f = Object.fromEntries(KEYS.map(k => [k, params.get(k) || ""]));
  const page = Math.max(1, Number(f.page) || 1);
  const [meta, setMeta] = useState(null);
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [n, setN] = useState(0);                     // reload the rows
  const [sel, setSel] = useState(() => new Set());   // V0.8.132 kits ticked in the list « Absents du projet … » (V0.8.134: or to adopt their prediction)
  const [kp, setKp] = useState(null);                 // V0.8.144 dialog « 🔮 » of one kit
  const [pk, setPk] = useState(false);               // V0.8.134 dialog « 🔮 Prédire l’haplogroupe »
  const [m, setM] = useState(0);                     // reload the batches, tags, places
  const [typed, setTyped] = useState(f.q);
  const [haplo, setHaplo] = useState(f.haplo);
  const [lots, setLots] = useState(Boolean(ui0.lots));
  const [lotEdit, setLotEdit] = useState(null);                         // V0.8.117 the batch whose form is open (from a kit's chip or the filter)
  // V0.8.131 ?rapport=<batch> (link at the end of an import): the list of batches opens on that batch's report
  const [lotReport] = useState(() => { const v = Number(new URLSearchParams(window.location.search).get("rapport")) || null; if (v) setTimeout(() => setLots(true)); return v; });
  useEffect(() => { const h = e => { setLots(true); setLotEdit(e.detail); }; window.addEventListener("hpg-open-lot", h); return () => window.removeEventListener("hpg-open-lot", h); }, []);
  const [mkOpen, setMkOpen] = useState(Boolean(ui0.mk));   // V0.8.113 marker values
  const [mkTab, setMkTab] = useState(ui0.tab === "cond" ? "cond" : "hap");          // « hap » typed haplotype | « cond » conditions
  const [cols, setCols] = useState(Boolean(ui0.cols));            // V0.8.113 the « Colonnes » chooser
  const [hidden, setHidden] = useState(() => { try { return JSON.parse(localStorage.getItem("hpg.cols") || "[]"); } catch { return []; } });
  const show = k => !hidden.includes(k);
  const toggleCol = k => setHidden(h => { const n = h.includes(k) ? h.filter(x => x !== k) : [...h, k]; localStorage.setItem("hpg.cols", JSON.stringify(n)); return n; });
  const [posOpen, setPosOpen] = useState(Boolean(ui0.pos));   // V0.8.113 positions of the written haplogroups
  // V0.8.109b: « ⇪ Importer des STR » from this page, into the chosen tree (lines without a known haplogroup: « à classer »)
  const [impSlug, setImpSlug] = useState("");
  const [ev, setEv] = useState(null);                // V0.8.123 { branch? } while the « Évaluer un prédicteur » window is open
  const [imp, setImp] = useState(null);              // { slug, tree } while the import window is open
  const [impBusy, setImpBusy] = useState(false);
  const openImport = async () => {
    const impTrees = (meta?.trees || []).filter(x => !x.full);       // V0.8.135 never into the whole YFull tree (too big for this window)
    const want = impSlug || f.tree;
    const slug = (impTrees.some(x => x.slug === want) || want === NO_TREE ? want : null) || impTrees[0]?.slug || (meta?.admin ? NO_TREE : "");
    if (!slug) return;
    if (slug === NO_TREE) { setImp({ slug, tree: null }); return; }      // V0.8.115 kits kept without tree (administrator)
    setImpBusy(true); setError("");
    try { const r = await api(`/api/phylo/trees/${encodeURIComponent(slug)}`); setImp({ slug, tree: buildTree(r.nodes, r.tree.root) }); }
    catch (e) { setError(e.message); }
    setImpBusy(false);
  };
  // « Classer maintenant » after an import: here, the kits « à classer » of that tree
  useEffect(() => {
    const o = () => { if (imp) { setImp(null); set({ tree: imp.slug, origin: "unassigned" }); } };
    window.addEventListener("ysnp:classify", o); return () => window.removeEventListener("ysnp:classify", o);
  });
  const num = x => Number(x || 0).toLocaleString(locale());
  const set = next => {                               // V0.8.114 from the address as it is now (a delayed typing must not bring back cleared filters)
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(next)) { if (v === null || v === "" || v === undefined) p.delete(k); else p.set(k, String(v)); }
    if (!("page" in next)) p.delete("page");
    setParams(p, { replace: true });
  };
  const query = (extra = {}) => { const q = new URLSearchParams(); for (const k of KEYS) if (f[k]) q.set(k, f[k]); for (const [k, v] of Object.entries(extra)) q.set(k, v); return q; };
  const qs = query().toString();
  const qsFilters = (() => { const q = query(); for (const k of ["page", "sort", "dir", "size"]) q.delete(k); return q.toString(); })();   // V0.8.122
  useEffect(() => {                                   // V0.8.114 remember the choices (not the page number)
    try { const q = query(); q.delete("page"); localStorage.setItem("hpg.last", q.toString()); } catch { /* private mode */ }
  }, [qs]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    try { localStorage.setItem("hpg.ui", JSON.stringify({ lots, mk: mkOpen, tab: mkTab, cols, pos: posOpen })); } catch { /* private mode */ }
  }, [lots, mkOpen, mkTab, cols, posOpen]);
  useEffect(() => { api("/api/phylo/haplotypes/meta").then(setMeta).catch(e => setError(e.message)); }, [m]);
  useEffect(() => {
    if (restored && !qs && !params.toString()) return;  // V0.8.114 the saved choices are being put back: no request for the empty list
    let live = true;
    setLoading(true);
    api(`/api/phylo/haplotypes?${qs}`).then(r => { if (live) { setD(r); setError(""); setLoading(false); } }).catch(e => { if (live) { setError(e.message); setLoading(false); } });
    return () => { live = false; };
  }, [qs, n]);
  useEffect(() => { const h = setTimeout(() => { if (typed !== f.q) set({ q: typed }); }, 400); return () => clearTimeout(h); }, [typed]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const h = setTimeout(() => { if (haplo !== f.haplo) set({ haplo: haplo.trim() }); }, 500); return () => clearTimeout(h); }, [haplo]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setTyped(f.q); setHaplo(f.haplo); }, [f.q, f.haplo]);   // eslint-disable-line react-hooks/exhaustive-deps
  const sortBy = k => set({ sort: k, dir: f.sort === k && f.dir !== "desc" ? "desc" : "" , page: "" });
  const arrow = k => (f.sort === k ? (f.dir === "desc" ? " ▼" : " ▲") : "");
  const reset = () => { setParams(new URLSearchParams(), { replace: true }); setTyped(""); setHaplo(""); };
  const filtered = KEYS.some(k => f[k] && !["sort", "dir", "size", "page", "tol", "gd", "miss", "kids", "compat"].includes(k));
  const many = (meta?.trees.length || 0) > 1 || (meta?.free || 0) > 0;
  const H = ({ k, children, title }) => <th title={title}><button type="button" className="link-btn" onClick={() => sortBy(k)}>{children}{arrow(k)}</button></th>;
  const pager = d && d.pages > 1 && (
    <nav className="vl-pager" aria-label={t("Pages")}>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => set({ page: 1 })} aria-label={t("Première page")}>«</button>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => set({ page: page - 1 })}>{t("‹ Précédente")}</button>
      <span className="small">{t("Page {{p}} sur {{n}}", { p: num(d.page), n: num(d.pages) })}</span>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page >= d.pages} onClick={() => set({ page: page + 1 })}>{t("Suivante ›")}</button>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page >= d.pages} onClick={() => set({ page: d.pages })} aria-label={t("Dernière page")}>»</button>
    </nav>
  );
  return (
    <div className="container hpg" dir={i18n.dir()}>
      <h1>🧬 {t("Haplotypes STR")} {d && <small className="muted">{t("{{n}} kit(s)", { n: num(d.total) })}</small>}<HelpLink topic="ysnp-str" section={6} /></h1>
      <p className="muted small">{t("Tous les kits avec des valeurs STR des arbres Y-SNP que vous pouvez modifier : leur haplogroupe, leur lieu, la personne de l’arbre généalogique et les lots d’import d’où ils viennent. Données génétiques : visibles seulement par l’administrateur et les contributeurs.")}</p>

      {(show("origin") || f.origin) && <div className="seg hp-origins" role="group" aria-label={t("Origine de l’haplogroupe")}>
        {ORIGINS.map(([o, l]) => <button key={o} type="button" className={f.origin === o ? "seg-btn active" : "seg-btn"} aria-pressed={f.origin === o} onClick={() => set({ origin: o })}>{t(l)}</button>)}
      </div>}
      <div className="jr-filters hp-filters">
        {many && <select value={f.tree} onChange={e => set({ tree: e.target.value })} aria-label={t("Arbre Y-SNP")}>
          <option value="">{t("Tous les arbres")}</option>{meta.trees.map(x => <option key={x.slug} value={x.slug}>{x.name || x.slug}</option>)}
          {meta.admin && <option value={NO_TREE}>{t("Sans arbre")} ({meta.free || 0})</option>}</select>}
        <input className="str-branch" dir="ltr" value={haplo} onChange={e => setHaplo(e.target.value)} placeholder={t("Haplogroupe ou SNP…")} aria-label={t("Haplogroupe ou SNP")} />
        <label className="check small"><input type="checkbox" checked={f.kids !== "0"} onChange={e => set({ kids: e.target.checked ? "" : "0" })} /> {t("Inclure les sous-branches")}</label>
        {f.haplo && <label className="check small" title={t("Aussi les kits dont l’haplogroupe est plus haut (ancêtre de cette branche, ou au-dessus de la racine) : le test n’a peut-être pas été affiné, ils peuvent appartenir à cette branche sans que ce soit prouvé")}>
          <input type="checkbox" checked={f.compat === "1"} onChange={e => set({ compat: e.target.checked ? "1" : "" })} /> {t("Inclure les moins précis (compatibles)")}</label>}
        <select value={f.min} onChange={e => set({ min: e.target.value === "0" ? "" : e.target.value })} aria-label={t("Panel complet")}>
          {MINS.map(x => <option key={x} value={x || ""}>{x ? t("Panel Y-{{n}} complet", { n: x }) : t("Tous les kits")}</option>)}
        </select>
        {(show("person") || f.person) && <select value={f.person} onChange={e => set({ person: e.target.value })} aria-label={t("Personne de l’arbre généalogique")}>
          <option value="">{t("Reliés ou non à une personne")}</option>
          <option value="linked">{t("Reliés à une personne")}</option>
          <option value="unlinked">{t("Non reliés")}</option>
        </select>}
        {(show("place") || f.place) && <select value={f.place} onChange={e => set({ place: e.target.value })} aria-label={t("Lieu")}>
          <option value="">{t("Tous les lieux")}</option>
          <option value="set">{t("Avec un lieu")}</option>
          <option value="none">{t("Sans lieu")}</option>
          {meta?.places.map(p => <option key={p.id} value={p.id}>{(i18n.language === "ar" && p.nameAr) || p.name} ({num(p.n)})</option>)}
        </select>}
        {(show("lots") || f.lot) && <select value={f.lot} onChange={e => set({ lot: e.target.value })} aria-label={t("Lot d’import")}>
          <option value="">{t("Tous les lots d’import")}</option>
          {meta?.batches.map(b => <option key={b.id} value={b.id}>{b.title || t("Lot n° {{n}}", { n: b.id })} ({num(b.kits)})</option>)}
        </select>}
        {f.lot && <button type="button" className="link-btn" title={t("Modifier les informations de ce lot")} aria-label={t("Modifier les informations de ce lot")} onClick={() => { setLots(true); setLotEdit(Number(f.lot)); }}>✎</button>}
        {meta?.origins.length > 0 && (show("lots") || f.src) && <select value={f.src} onChange={e => set({ src: e.target.value })} aria-label={t("Origine des données")}>
          <option value="">{t("Toutes les origines")}</option>{meta.origins.map(x => <option key={x} value={x}>{t(x)}</option>)}</select>}
        {meta?.projects.length > 0 && (show("lots") || f.project) && <select value={f.project} onChange={e => set({ project: e.target.value })} aria-label={t("Projet")}>
          <option value="">{t("Tous les projets")}</option>{meta.projects.map(x => <option key={x} value={x}>{x}</option>)}</select>}
        {meta?.articles?.length > 0 && (show("lots") || f.article) && <select value={f.article} onChange={e => set({ article: e.target.value, artfull: e.target.value ? f.artfull : "" })} aria-label={t("Article scientifique")}>
          <option value="">{t("Tous les articles")}</option>{meta.articles.map(a => <option key={a.id} value={a.id}>📄 {citation(a).slice(0, 90)} ({num(a.kits)})</option>)}</select>}
        {f.article && <label className="check small" title={t("Kits qui ont toutes les valeurs des marqueurs de la première ligne de leur lot")}>
          <input type="checkbox" checked={f.artfull === "1"} onChange={e => set({ artfull: e.target.checked ? "1" : "" })} /> {t("Panel complet de l’article")}</label>}
        {meta?.tags.length > 0 && (show("lots") || f.tag) && <select value={f.tag} onChange={e => set({ tag: e.target.value })} aria-label={t("Étiquette")}>
          <option value="">{t("Toutes les étiquettes")}</option>{meta.tags.map(x => <option key={x.tag} value={x.tag}>{x.tag} ({num(x.n)})</option>)}</select>}
        {(show("lots") || f.after) && <label className="small hpg-after" title={t("Kits importés à partir de cette date (par exemple pour évaluer un prédicteur sur des kits qu’il n’a jamais vus)")}>{t("Importés après le")}
          <input type="date" value={f.after} onChange={e => set({ after: e.target.value })} /></label>}
        {f.country && <span className="hpg-absent-chip hpg-country-chip small">{f.country === "none" ? t("Sans pays") : <><img src={flagUrl(f.country)} alt="" className="flag" /> {countryName(f.country, locale())}</>}{" "}
          <button type="button" className="link-btn" aria-label={t("Retirer ce filtre")} title={t("Retirer ce filtre")} onClick={() => set({ country: "" })}>✕</button></span>}
        {f.absent && <span className="hpg-absent-chip small">{t("Absents du projet {{p}} (présents dans un autre)", { p: f.absent })}{" "}
          <button type="button" className="link-btn" aria-label={t("Retirer ce filtre")} title={t("Retirer ce filtre")} onClick={() => set({ absent: "" })}>✕</button></span>}
        {f.absent && d && <JoinBar project={f.absent} rows={d.rows} sel={sel} setSel={setSel} onDone={() => { setSel(new Set()); setN(k => k + 1); setM(k => k + 1); }} />}
        {(show("pred") || f.pred) && <select value={f.pred} onChange={e => set({ pred: e.target.value })} aria-label={t("Haplogroupe prédit")}>
          {PRED_OPTS.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select>}
        {f.pred && !f.absent && d?.admin && <AdoptBar rows={d.rows} sel={sel} setSel={setSel} onDone={() => { setSel(new Set()); setN(k => k + 1); }} />}
        <input value={typed} onChange={e => setTyped(e.target.value)} placeholder={t("Kit, nom, lieu, lot, étiquette…")} aria-label={t("Rechercher")} />
        {filtered && <button type="button" className="btn btn-ghost btn-sm" onClick={reset}>↺ {t("Effacer les filtres")}</button>}
      </div>
      <div className="hpg-tools">
        {(meta?.trees.length > 0 || meta?.admin) && <span className="hpg-imp">
          {(meta.trees.length > 1 || meta.admin) && <select value={impSlug === NO_TREE ? NO_TREE : [impSlug, f.tree].find(s => s && meta.trees.some(x => x.slug === s && !x.full)) || meta.trees.find(x => !x.full)?.slug || NO_TREE} onChange={e => setImpSlug(e.target.value)} aria-label={t("Arbre Y-SNP de l’import")}>
            {meta.trees.filter(x => !x.full).map(x => <option key={x.slug} value={x.slug}>{x.name || x.slug}</option>)}
            {meta.admin && <option value={NO_TREE}>{t("Sans arbre (administrateur)")}</option>}</select>}
          <button type="button" className="btn btn-primary btn-sm" disabled={impBusy} onClick={openImport}
            title={t("Fichier CSV, TSV ou texte collé ; les lignes sans haplogroupe reconnu dans l’arbre sont mises « à classer »")}>⇪ {t("Importer des STR")}</button>
          <small className="muted hpg-imp-max">{t("max 10 Mo · 20 000 lignes")}</small>
        </span>}
        <button type="button" className={lots ? "btn btn-ghost btn-sm active" : "btn btn-ghost btn-sm"} aria-expanded={lots} onClick={() => setLots(v => !v)}>
          📦 {t("Lots d’import")}{meta && ` (${num(meta.batches.length)})`}</button>
        <button type="button" className={cols ? "btn btn-ghost btn-sm active" : "btn btn-ghost btn-sm"} aria-expanded={cols} onClick={() => setCols(v => !v)}
          title={t("Afficher ou masquer des colonnes (et leurs filtres)")}>▦ {t("Colonnes du tableau")}{hidden.length > 0 && ` (−${hidden.length})`}</button>
        <button type="button" className={mkOpen || f.mk || f.hap ? "btn btn-ghost btn-sm active" : "btn btn-ghost btn-sm"} aria-expanded={mkOpen} onClick={() => setMkOpen(v => !v)}
          title={t("Chercher les haplotypes par valeurs de marqueurs")}>🧪 {t("Valeurs de marqueurs")}{(f.mk || f.hap) && ` (${f.mk.split(";").filter(Boolean).length + f.hap.split(",").filter(v => v.trim()).length})`}</button>
        {meta?.trees.length > 0 && <button type="button" className={posOpen ? "btn btn-ghost btn-sm active" : "btn btn-ghost btn-sm"} aria-expanded={posOpen} onClick={() => setPosOpen(v => !v)}
          title={t("Comment les haplogroupes importés sont placés dans l’arbre Y-SNP ; chaîne des ancêtres ; haplogroupes non reconnus")}>📍 {t("Positions des haplogroupes")}</button>}
        <label className="small">{t("Par page")} <select value={f.size || 50} onChange={e => set({ size: e.target.value === "50" ? "" : e.target.value })}>{SIZES.map(s => <option key={s} value={s}>{s}</option>)}</select></label>
        {d?.admin && d.total > 0 && <button type="button" className="btn btn-ghost btn-sm hpg-eval" onClick={() => setEv({})}
          title={t("Prédire l’haplogroupe de ces kits avec une version du prédicteur et comparer avec leur haplogroupe enregistré ; l’évaluation est enregistrée avec sa note sur 10")}>🧪 {t("Évaluer un prédicteur sur ces {{n}} kits", { n: num(d.total) })}</button>}
        {d?.admin && <button type="button" className="btn btn-ghost btn-sm hpg-predict" onClick={() => setPk(true)}
          title={t("Prédire l’haplogroupe des kits d’un projet encore loin des branches finales de l’arbre")}>🔮 {t("Prédire l’haplogroupe")}</button>}
        {d?.admin && <a className="btn btn-ghost btn-sm" href={`/api/phylo/haplotypes.csv?${query()}`} download
          title={t("Les lignes filtrées, avec noms, lieux, personnes, lots et valeurs ; l’export est noté dans le journal")}>⤓ {t("Exporter (CSV)")}</a>}
      </div>
      {f.tree === NO_TREE && meta?.admin && <FreeKits onDone={() => { setN(k => k + 1); setM(k => k + 1); }} />}
      {imp && <StrImport slug={imp.slug} tree={imp.tree} admin={!!meta?.admin} onClose={() => setImp(null)} onDone={() => { setImp(null); setN(k => k + 1); setM(k => k + 1); }} />}
      {cols && <div className="hpg-cols small" role="group" aria-label={t("Colonnes du tableau")}>{COLS.map(([k, l]) => (
        <label key={k} className="check"><input type="checkbox" checked={show(k)} onChange={() => toggleCol(k)} /> {t(l)}</label>))}
        <span className="muted">{t("Une colonne masquée cache aussi son filtre, sauf s’il est utilisé.")}</span></div>}
      {mkOpen && <div className="hpg-mk-box">
        <div className="seg" role="tablist">
          <button type="button" role="tab" aria-selected={mkTab === "hap"} className={mkTab === "hap" ? "seg-btn active" : "seg-btn"} onClick={() => setMkTab("hap")}>{t("Haplotype saisi")}</button>
          <button type="button" role="tab" aria-selected={mkTab === "cond"} className={mkTab === "cond" ? "seg-btn active" : "seg-btn"} onClick={() => setMkTab("cond")}>{t("Conditions")}</button>
        </div>
        {mkTab === "hap" ? <HapInput f={f} list={d?.markerList || []} total={d?.total} onApply={x => set(x)} />
          : <Markers value={f.mk} names={d?.markerNames || d?.used || []} total={d?.total} onApply={mk => set({ mk })} />}
      </div>}
      {posOpen && meta && <Positions trees={meta.trees} current={f.tree} onChanged={() => setN(k => k + 1)} />}
      {lots && meta && <Lots meta={meta} openId={lotEdit} reportId={lotReport} onFilter={id => { set({ lot: id }); setLots(false); }} onChanged={() => { setM(k => k + 1); setN(k => k + 1); }} />}
      {d && <p className="hpg-count" aria-live="polite">
        {filtered ? t("{{n}} haplotype(s) correspondent aux filtres, sur {{t}}", { n: num(d.total), t: num(d.kits) }) : t("{{n}} haplotype(s)", { n: num(d.total) })}
        {d.total > 0 && <span className="muted"> · {t("affichés : {{a}}–{{b}}", { a: num((d.page - 1) * d.size + 1), b: num(Math.min(d.total, d.page * d.size)) })}</span>}</p>}
      {meta && <BranchSynth qs={qsFilters} onPick={name => { setHaplo(name); set({ haplo: name, kids: "" }); }} onEvaluate={meta.admin ? name => setEv({ branch: name }) : null}
        onCountry={(name, cc) => { setHaplo(name); set({ haplo: name, kids: "", country: cc }); setTimeout(() => document.querySelector(".hp-table")?.scrollIntoView({ block: "start", behavior: "smooth" }), 400); }}
        onAbsent={(name, p) => { setHaplo(name); set({ haplo: name, kids: "", absent: p }); setTimeout(() => document.querySelector(".hp-table")?.scrollIntoView({ block: "start", behavior: "smooth" }), 400); }} />}
      {pk && <PredictKits project={f.project} onClose={() => setPk(false)} onShow={p => { setPk(false); if (!show("pred")) toggleCol("pred"); set({ project: p, pred: "done" }); setN(k => k + 1); }} />}
      {kp && <KitPredict kit={kp} onClose={() => setKp(null)} />}
      {ev && <PredictEval filters={Object.fromEntries(new URLSearchParams(qsFilters))} branch={ev.branch} onClose={() => setEv(null)} />}
      {(d?.projects || meta?.projectStats)?.length > 0 && <Projects rows={d?.projects || meta.projectStats} matches={filtered} current={f.project} onPick={x => set({ project: x })} />}
      {d?.panels && <Panels panels={d.panels} current={f.min} onPick={x => set({ min: x })} />}
      {error && <p className="error">{t(error)}</p>}
      {pager}
      {!d ? <p className="muted">{t("Chargement…")}</p> : !d.rows.length ? <p className="muted">{t("Aucun kit ne correspond à ces filtres.")}</p> : (
        <div className={loading ? "str-scroll hpg-scroll is-loading" : "str-scroll hpg-scroll"} dir="ltr">
          <table className="str-table hp-table">
            <thead>
              <tr>
                <H k="kit">{t("Identifiant")}</H>
                {many && <H k="tree">{t("Arbre")}</H>}
                {f.hap && <H k="dist" title={t("Somme des écarts avec l’haplotype saisi")}>{t("Écart")}</H>}
                <H k="haplo">{t("Haplogroupe")}</H>{show("origin") && <th>{t("Origine")}</th>}{show("pred") && <th>{t("Haplogroupe prédit")}</th>}
                {show("place") && <H k="place">{t("Lieu")}</H>}{show("person") && <H k="person">{t("Personne de l’arbre")}</H>}
                {show("lots") && <H k="lot">{t("Lots et étiquettes")}</H>}<H k="markers">{t("Marqueurs")}</H>
                {d.used.map(x => <th key={x} className="str-mk">{x}</th>)}
              </tr>
              <tr className="str-modal">
                <th className="str-sticky">{t("Modal")}</th>{many && <th />}{f.hap && <th />}<th />{COLS.filter(([k]) => show(k)).map(([k]) => <th key={k} />)}<th />
                {d.used.map(x => <td key={x}>{d.modal[x] ?? ""}</td>)}
              </tr>
            </thead>
            <tbody>{d.rows.map(x => <Row key={x.id} x={x} many={many} used={d.used} modal={d.modal} admin={d.admin} tags={meta?.tags || []} projectNames={meta?.projectNames || []}
              pick={f.absent || (f.pred && d.admin) ? { on: sel.has(x.id), toggle: () => setSel(s => { const o = new Set(s); o.has(x.id) ? o.delete(x.id) : o.add(x.id); return o; }) } : null}
              onLike={hap => { set({ hap }); setMkTab("hap"); setMkOpen(true); }} onPredict={d.admin ? () => setKp(x) : null} names={(d.markerList || []).map(m => m.name)} show={show} hap={Boolean(f.hap)}
              onChanged={() => { setN(k => k + 1); setM(k => k + 1); }} />)}</tbody>
          </table>
        </div>
      )}
      {pager}
      <p className="muted small str-legend">{t("Première ligne : valeur modale (la plus fréquente). Écarts :")} <span className="str-sw d-m2">−2</span><span className="str-sw d-m1">−1</span><span className="str-sw d-p1">+1</span><span className="str-sw d-p2">+2</span><span className="str-sw d-x">≠</span> {t("(nombre de copies différent)")}</p>
    </div>
  );
}

function Row({ x, many, used, modal, admin, tags, projectNames, pick, onChanged, onLike, onPredict, names, show, hap }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(null);           // V0.8.144 📋 the haplotype copied (true) or not (false)
  const copy = async () => { const ok = await copyText(hapText(x.values, names)); setCopied(ok); setTimeout(() => setCopied(null), 1800); };
  const origin = x.nodeId ? x.evidence : "unassigned";
  const mapUrl = x.tree ? `/map/${encodeURIComponent(x.tree)}${x.branch ? `?branche=${encodeURIComponent(x.branch)}&sous=0` : ""}` : null;
  return (
    <tr>
      <th className="str-sticky hpg-kitcell" dir="auto">{pick && <input type="checkbox" className="hpg-pick" checked={pick.on} onChange={pick.toggle} aria-label={t("Cocher ce kit")} />}<bdi dir="ltr">{x.kit || `S${x.id}`}</bdi>
        <span className="hpg-acts"><button type="button" className="link-btn hpg-like" onClick={() => onLike(names.map(m => x.values[m] ?? "").join(",").replace(/,+$/, ""))}
          aria-label={t("Haplotypes comme ce kit")} title={t("Haplotypes comme ce kit : toutes ses valeurs deviennent l’haplotype saisi, à alléger ensuite")}>≈</button>
        <button type="button" className="link-btn hpg-copy" onClick={copy} aria-label={t("Copier l’haplotype")} title={t("Copier l’haplotype (« DYS393=13, DYS390=24, … », ordre FTDNA)")}>{copied ? "✓" : copied === false ? "✗" : "📋"}</button>
        {onPredict && <button type="button" className="link-btn hpg-kp" onClick={onPredict} aria-label={t("Prédire l’haplogroupe de ce kit")} title={t("Prédire l’haplogroupe de ce kit et le comparer avec l’haplogroupe déclaré")}>🔮</button>}
        {copied != null && <span className={copied ? "ok small hpg-copied" : "error small hpg-copied"} role="status"> {copied ? t("Copié") : t("Copie impossible")}</span>}</span>
        {/* V0.9.3 the name under the kit, cut with « … » (full name on hover): the buttons ≈ 📋 🔮 always stay visible */}
        {(x.nameLat || x.nameAr) && (() => { const nm = memberName({ ...x, personId: null, personLat: null, personAr: null }); return <small className="muted hpg-name" title={nm}><bdi>{nm}</bdi></small>; })()}</th>
      {many && <td className="small">{x.tree ? <bdi dir="ltr">{x.treeName || x.tree}</bdi> : <span className="ph-badge hpg-free">{t("Sans arbre")}</span>}</td>}
      {hap && <td className="small num hpg-dist" title={t("Somme des écarts sur {{n}} marqueur(s) comparés", { n: x.hapShared })}>{x.hapDist ?? "—"}{x.hapShared < x.hapTyped && <small className="muted"> ({x.hapShared}/{x.hapTyped})</small>}</td>}
      <td className="small hpg-cell"><Branch x={x} onChanged={onChanged} /></td>
      {show("origin") && <td className="small"><span className={`hp-origin hp-${origin}`}>{t(ORIGIN_LABEL[origin] || origin)}</span>
        {origin === "str" && x.assignScore != null && <small className="muted"> {Math.round(x.assignScore * 100)} %</small>}</td>}
      {show("pred") && <td className="small hpg-cell"><PredCell x={x} admin={admin} onChanged={onChanged} /></td>}
      {show("place") && <td className="small hpg-cell"><Place x={x} mapUrl={mapUrl} onChanged={onChanged} /></td>}
      {show("person") && <td className="small hp-person"><Person x={x} admin={admin} onChanged={onChanged} />{x.personId && <small className="muted"> ({t("testé")})</small>}
        <Kin x={x} admin={admin} onChanged={onChanged} /></td>}
      {show("lots") && <td className="small hpg-cell hpg-lots"><Tags x={x} all={tags} onChanged={onChanged} /> <Joined x={x} names={projectNames} onChanged={onChanged} /></td>}
      <td className="small num">{x.markers}{x.panel && <small className="muted"> · {x.panel}</small>}</td>
      {used.map(m => { const v = x.values[m], df = v == null ? 0 : diffOf(v, modal[m]);
        return <td key={m} className={cls(df)} data-d={sign(df) || undefined} title={df ? `${m} : ${v} (${t("modal")} ${modal[m]})` : undefined}>{v ?? ""}</td>; })}
    </tr>);
}

/** V0.8.115 kits kept without tree (administrator): their written haplogroups, the tree proposed for each (the smallest
 *  tree that has it among its branches), and « Ranger dans un arbre » (on the branch of the haplogroup, else « à classer ») */
function FreeKits({ onDone }) {
  const { t } = useTranslation();
  const [d, setD] = useState(null);
  const [pick, setPick] = useState({});            // writing → tree slug
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const load = () => api("/api/phylo/haplotypes/free").then(r => { setD(r); setPick(Object.fromEntries(r.groups.map(g => [g.haplo ?? "", g.suggest?.tree || ""]))); }).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);
  const place = async list => {
    const byTree = new Map();
    for (const g of list) { const slug = pick[g.haplo ?? ""]; if (slug) { if (!byTree.has(slug)) byTree.set(slug, []); byTree.get(slug).push(g.haplo ?? null); } }
    if (!byTree.size) return;
    const n = list.filter(g => pick[g.haplo ?? ""]).reduce((a, g) => a + g.n, 0);
    if (!confirm(t("Ranger {{n}} kit(s) dans l’arbre choisi pour chacun ?", { n }))) return;
    setBusy(true); setError(""); setMsg("");
    try {
      let moved = 0, placed = 0, skipped = [];
      for (const [tree, haplos] of byTree) { const r = await api("/api/phylo/haplotypes/free/place", { method: "POST", body: { tree, haplos } }); moved += r.moved; placed += r.placed; skipped = skipped.concat(r.skipped); }
      setMsg(t("{{m}} kit(s) rangé(s), dont {{p}} sur la branche de leur haplogroupe ; les autres sont « à classer ».", { m: moved, p: placed })
        + (skipped.length ? ` ${t("{{n}} kit(s) laissé(s) sans arbre : même code déjà dans l’arbre ({{k}}).", { n: skipped.length, k: skipped.slice(0, 10).join(", ") })}` : ""));
      await load(); onDone();
    } catch (e) { setError(e.message); }
    setBusy(false);
  };
  if (!d) return error ? <p className="error small">{error}</p> : null;
  return (
    <div className="card hpg-free-panel">
      <h3>🗂 {t("Ranger dans un arbre")}</h3>
      <p className="muted small">{t("Kits sans arbre Y-SNP (visibles par les administrateurs seulement). Pour chaque haplogroupe écrit, l’arbre proposé est le plus petit qui le contient parmi ses branches ; les kits y vont sur la branche de leur haplogroupe, sinon « à classer ». Un kit dont le code est déjà dans cet arbre reste sans arbre.")}</p>
      {d.groups.length ? <table className="table small"><thead><tr><th>{t("Haplogroupe écrit")}</th><th>{t("Kits")}</th><th>{t("Arbre")}</th><th /></tr></thead>
        <tbody>{d.groups.map(g => <tr key={g.haplo ?? ""}>
          <td>{g.haplo ? <bdi dir="ltr">{g.haplo}</bdi> : <span className="muted">{t("sans haplogroupe")}</span>}</td><td className="num">{g.n}</td>
          <td><select value={pick[g.haplo ?? ""] || ""} onChange={e => setPick(o => ({ ...o, [g.haplo ?? ""]: e.target.value }))} aria-label={t("Arbre")}>
            <option value="">{t("— laisser sans arbre")}</option>{d.trees.map(x => <option key={x.slug} value={x.slug}>{x.name || x.slug}</option>)}</select>
            {g.suggest && <small className="muted"> {t("proposé")} : <bdi dir="ltr">{g.suggest.branch}</bdi></small>}</td>
          <td><button type="button" className="btn btn-ghost btn-sm" disabled={busy || !pick[g.haplo ?? ""]} onClick={() => place([g])}>{t("Ranger")}</button></td></tr>)}</tbody></table>
        : <p className="muted small">{t("Aucun kit sans arbre.")}</p>}
      {d.groups.length > 1 && <button type="button" className="btn btn-primary btn-sm" disabled={busy || !d.groups.some(g => pick[g.haplo ?? ""])} onClick={() => place(d.groups)}>{t("Tout ranger selon les choix")}</button>}
      {msg && <p className="ok small">{msg}</p>}
      {error && <p className="error small">{t(error)}</p>}
    </div>);
}

/** The branch: link to it in the Y-SNP tree; ✎ chooses another by its name or one of its SNPs */
function Branch({ x, onChanged }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [found, setFound] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open || !q.trim()) { setFound(null); return; }
    const h = setTimeout(() => api(`/api/phylo/haplotypes/branches?tree=${encodeURIComponent(x.tree)}&q=${encodeURIComponent(q.trim())}`).then(r => setFound(r.branches)).catch(e => setError(e.message)), 250);
    return () => clearTimeout(h);
  }, [q, open, x.tree]);
  const save = async nodeId => {
    setError("");
    try { await api(`/api/phylo/members/${x.id}`, { method: "PATCH", body: { nodeId } }); setOpen(false); setQ(""); onChanged(); }
    catch (e) { setError(e.message); }
  };
  return (
    <span>
      {x.nodeId ? <Link className="link" to={`/ysnp/${encodeURIComponent(x.tree)}?n=${x.nodeId}`} title={t("Ouvrir la branche dans l’arbre Y-SNP")}><bdi dir="ltr">{x.branch}</bdi></Link>
        : <><bdi dir="ltr">{x.declared || "—"}</bdi>{x.declared && <small className="muted"> ({t("déclaré")})</small>}</>}
      <Position x={x} />
      {!open && x.tree && <button type="button" className="link-btn hpg-edit" onClick={() => setOpen(true)} aria-label={t("Changer la branche")} title={t("Changer la branche")}>✎</button>}
      {open && <span className="hp-link">
        <input autoFocus dir="ltr" value={q} onChange={e => setQ(e.target.value)} placeholder={t("Branche ou SNP…")} aria-label={t("Branche ou SNP")} />
        <button type="button" className="link-btn" onClick={() => { setOpen(false); setQ(""); }} aria-label={t("Annuler")}>✕</button>
        {found && (found.length ? <span className="hp-found">{found.map(b => <button type="button" key={b.id} className="link-btn" onClick={() => save(b.id)}>
          <bdi dir="ltr">{b.name}</bdi>{b.snp && <small className="muted"> ({t("SNP {{s}}", { s: b.snp })})</small>}</button>)}</span>
          : <small className="muted"> {t("Aucune branche ni SNP de ce nom dans cet arbre")}</small>)}
      </span>}
      {error && <small className="error"> {t(error)}</small>}
    </span>);
}

/** The place: name (link to the map of the tree, on the kit's branch); ✎ picks a place of the Library */
function Place({ x, mapUrl, onChanged }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const save = async placeId => {
    setError("");
    try { await api(`/api/phylo/members/${x.id}`, { method: "PATCH", body: placeId ? { placeId, place: "" } : { placeId: null } }); setOpen(false); onChanged(); }
    catch (e) { setError(e.message); }
  };
  const name = (i18n.language === "ar" && x.placeAr) || x.place;
  return (
    <span>
      {name ? (mapUrl ? <Link className="link" to={mapUrl} title={t("Voir sur la carte")}>📍 <bdi dir="auto">{name}</bdi></Link> : <span>📍 <bdi dir="auto">{name}</bdi></span>) : <span className="muted">—</span>}
      {!open && <button type="button" className="link-btn hpg-edit" onClick={() => setOpen(true)} aria-label={t("Changer le lieu")} title={t("Changer le lieu")}>✎</button>}
      {open && <span className="hpg-pop">
        <LinkSearch kind="place" url={q => `/api/library/places?q=${encodeURIComponent(q)}&limit=6`} map={p => ({ ref: String(p.id), label: p.nameLat || p.nameAr, sub: p.region })}
          onPick={l => save(Number(l.ref))} placeholder={t("Chercher dans les lieux de la Bibliothèque")} />
        {x.placeId && <button type="button" className="link-btn danger" onClick={() => save(null)}>{t("Retirer le lieu")}</button>}
        <button type="button" className="link-btn" onClick={() => setOpen(false)}>{t("Annuler")}</button>
      </span>}
      {error && <small className="error"> {t(error)}</small>}
    </span>);
}

/** The import batches of the kit (titles) and the tags (of its batches, and its own: ✎ edits them) */
function Tags({ x, all, onChanged }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState("");
  const [error, setError] = useState("");
  const own = x.tags || [];
  const fromLots = tagsOf({ tags: [], lots: x.lots });
  const save = async () => {
    setError("");
    try { await api(`/api/phylo/members/${x.id}/tags`, { method: "PATCH", body: { tags: v } }); setOpen(false); onChanged(); }
    catch (e) { setError(e.message); }
  };
  return (
    <span>
      {x.lots.map(l => <button type="button" key={l.id} className="hpg-lot link-btn" title={[l.origin, l.project, t("Modifier les informations de ce lot")].filter(Boolean).join(" · ")}
        onClick={() => window.dispatchEvent(new CustomEvent("hpg-open-lot", { detail: l.id }))}>{l.articleId ? "📄" : "📦"} <bdi dir="auto">{l.title || t("Lot n° {{n}}", { n: l.id })}</bdi></button>)}
      {fromLots.map(g => <span key={`l${g}`} className="hpg-tag" title={t("Étiquette du lot d’import")}><bdi dir="auto">{g}</bdi></span>)}
      {own.map(g => <span key={`o${g}`} className="hpg-tag own" title={t("Étiquette de ce kit")}><bdi dir="auto">{g}</bdi></span>)}
      {!open && <button type="button" className="link-btn hpg-edit" onClick={() => { setV(own.join(", ")); setOpen(true); }} aria-label={t("Étiquettes de ce kit")} title={t("Étiquettes de ce kit")}>✎</button>}
      {open && <span className="hp-link">
        <input autoFocus dir="auto" list="hpg-tags" value={v} onChange={e => setV(e.target.value)} onKeyDown={e => e.key === "Enter" && save()} placeholder={t("étiquettes séparées par des virgules")} aria-label={t("Étiquettes de ce kit")} />
        <datalist id="hpg-tags">{all.map(g => <option key={g.tag} value={g.tag} />)}</datalist>
        <button type="button" className="link-btn" onClick={save}>{t("Enregistrer")}</button>
        <button type="button" className="link-btn" onClick={() => setOpen(false)} aria-label={t("Annuler")}>✕</button>
      </span>}
      {error && <small className="error"> {t(error)}</small>}
    </span>);
}

/** V0.8.132 the projects a kit joined after their import (added by hand): chips with ✕, « ＋ Projet » with the date it joined;
 *  the projects of its import batches stay as they are (chips 📦). Each change can be undone (↶) right after. */
function Joined({ x, names, onChanged }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [p, setP] = useState("");
  const [day, setDay] = useState("");
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState("");
  const loc = locale();
  const run = async (path, body, text) => {
    setError("");
    try { const r = await api(`/api/phylo/str-projects/${path}`, { method: "POST", body }); setMsg(r.op ? { op: r.op, text: text(r) } : { text: text(r) }); setOpen(false); onChanged(); }
    catch (e) { setError(e.message); }
  };
  const undo = async () => { setError(""); try { await api(`/api/phylo/str-projects/undo/${msg.op}`, { method: "POST" }); setMsg(null); onChanged(); } catch (e) { setError(e.message); } };
  const join = () => p.trim() && run("join", { ids: [x.id], project: p.trim(), joinedOn: day || null }, r => (r.added ? t("Ajouté au projet {{p}}", { p: r.project }) : t("Ce kit est déjà dans le projet {{p}}", { p: r.project })));
  const leave = j => window.confirm(t("Retirer ce kit du projet {{p}} ? (seul l’ajout à la main est retiré)", { p: j.project }))
    && run("leave", { ids: [x.id], project: j.project }, () => t("Retiré du projet {{p}}", { p: j.project }));
  return (
    <span className="hpg-joined">
      {(x.joined || []).map(j => <span key={j.project} className="hpg-tag hpg-proj"
        title={[t("A rejoint ce projet après son import"), j.joinedOn && t("le {{d}}", { d: new Date(j.joinedOn).toLocaleDateString(loc) }), j.by].filter(Boolean).join(" · ")}>
        🏷 <bdi dir="auto">{j.project}</bdi> <button type="button" className="link-btn" onClick={() => leave(j)} aria-label={t("Retirer ce projet")} title={t("Retirer ce projet")}>✕</button></span>)}
      {!open && <button type="button" className="link-btn hpg-join-btn" onClick={() => { setP(""); setDay(""); setOpen(true); }} title={t("Ce kit a rejoint un projet après son import")}>＋ {t("Projet")}</button>}
      {open && <span className="hp-link hpg-join-form">
        <input autoFocus dir="auto" list="hpg-project-names" value={p} onChange={e => setP(e.target.value)} onKeyDown={e => e.key === "Enter" && join()} placeholder={t("Projet rejoint")} aria-label={t("Projet rejoint")} maxLength={120} />
        <datalist id="hpg-project-names">{names.map(n => <option key={n} value={n} />)}</datalist>
        <input type="date" value={day} onChange={e => setDay(e.target.value)} aria-label={t("Date (facultative)")} title={t("Date (facultative)")} />
        <button type="button" className="link-btn" onClick={join} disabled={!p.trim()}>{t("Enregistrer")}</button>
        <button type="button" className="link-btn" onClick={() => setOpen(false)} aria-label={t("Annuler")}>✕</button>
      </span>}
      {msg && <small className="ok hpg-join-msg"> {msg.text}{msg.op && <> · <button type="button" className="link-btn" onClick={undo}>↶ {t("Annuler")}</button></>}</small>}
      {error && <small className="error"> {t(error)}</small>}
    </span>);
}

/** V0.8.132 list « Absents du projet X »: tick the kits that joined X after its import, then « Ont rejoint X » */
function JoinBar({ project, rows, sel, setSel, onDone }) {
  const { t } = useTranslation();
  const [day, setDay] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState("");
  const all = rows.length > 0 && rows.every(r => sel.has(r.id));
  const tick = () => setSel(s => { const o = new Set(s); for (const r of rows) all ? o.delete(r.id) : o.add(r.id); return o; });
  const go = async () => {
    setBusy(true); setError("");
    try { const r = await api(`/api/phylo/str-projects/join`, { method: "POST", body: { ids: [...sel], project, joinedOn: day || null } }); setMsg(r); onDone(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const undo = async () => { setError(""); try { await api(`/api/phylo/str-projects/undo/${msg.op}`, { method: "POST" }); setMsg(null); onDone(); } catch (e) { setError(e.message); } };
  return (
    <div className="hpg-joinbar small" role="group" aria-label={t("Kits ayant rejoint le projet {{p}}", { p: project })}>
      <span className="muted">{t("Un kit de cette liste a rejoint {{p}} après son import ? Cochez-le, puis :", { p: project })}</span>
      <label className="check"><input type="checkbox" checked={all} onChange={tick} /> {t("Tout cocher (cette page)")}</label>
      <label>{t("le")} <input type="date" value={day} onChange={e => setDay(e.target.value)} aria-label={t("Date (facultative)")} title={t("Date (facultative)")} /></label>
      <button type="button" className="btn btn-primary btn-sm" disabled={!sel.size || busy} onClick={go}>✓ {t("Ont rejoint {{p}} ({{n}})", { p: project, n: sel.size })}</button>
      {msg && <span className="ok"> {t("{{n}} kit(s) ajouté(s) au projet {{p}}", { n: msg.added, p: msg.project })}{msg.already > 0 && ` · ${t("{{n}} déjà dedans", { n: msg.already })}`}
        {msg.op && <> · <button type="button" className="link-btn" onClick={undo}>↶ {t("Annuler")}</button></>}</span>}
      {error && <span className="error"> {t(error)}</span>}
    </div>);
}

/** The import batches: title, origin, project, tags, note (editable), kits, date and author; « Filtrer » shows its kits */
function Lots({ meta, openId, reportId, onFilter, onChanged }) {
  const { t } = useTranslation();
  const [edit, setEdit] = useState(null);
  const [rep, setRep] = useState(null);                                // V0.8.131 the batch whose import report is open
  const [error, setError] = useState("");
  const [shown, setShown] = useFold("hpg.fold.lots", false);           // V0.8.121: the table of batches folds, folded by default
  const loc = locale();
  const tags = useMemo(() => meta.tags.map(g => g.tag), [meta]);
  const art = b => (b.articleId ? (meta.articles || []).find(a => a.id === b.articleId) || null : null);
  const editOf = b => ({ id: b.id, title: b.title || "", origin: b.origin || "", project: b.project || "", tags: b.tags.join(", "), note: b.note || "", article: art(b) });
  useEffect(() => {                                                    // V0.8.117 opened from a kit's chip or from the filter
    const b = openId && meta.batches.find(x => x.id === Number(openId));
    if (b) { setShown(true); setEdit(editOf(b)); setTimeout(() => document.getElementById(`hpg-lot-${b.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 50); }
  }, [openId]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!reportId || !meta.batches.some(x => x.id === reportId)) return;
    setShown(true); setRep(reportId); setTimeout(() => document.getElementById(`hpg-lot-${reportId}`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 50);
  }, [reportId, meta]);   // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    setError("");
    try { await api(`/api/phylo/str-batches/${edit.id}`, { method: "PATCH", body: { title: edit.title, origin: edit.origin, project: edit.project, tags: edit.tags, note: edit.note,
      ...(meta.admin ? { articleId: edit.article?.id || 0 } : {}) } }); setEdit(null); onChanged(); }
    catch (e) { setError(e.message); }
  };
  if (!meta.batches.length) return <p className="muted small hpg-lots-box">{t("Aucun lot d’import pour l’instant : chaque import de valeurs STR en crée un.")}</p>;
  return (
    <section className="card hpg-lots-box">
      <BatchLists meta={meta} />
      <button type="button" className="link-btn hpg-fold" aria-expanded={shown} onClick={() => setShown(!shown)}>{shown ? "▾" : "▸"} <strong>{t("Lots d’import")}</strong>
        <span className="muted"> ({meta.batches.length.toLocaleString(loc)})</span></button>
      {shown && <table className="hpg-lot-table">
        <thead><tr><th>{t("Titre")}</th><th>{t("Origine des données")}</th><th>{t("Projet")}</th><th>{t("Étiquettes")}</th><th>{t("Kits")}</th><th>{t("Importé le")}</th><th /></tr></thead>
        <tbody>{meta.batches.map(b => edit?.id === b.id ? (
          <tr key={b.id} id={`hpg-lot-${b.id}`} className="hpg-lot-edit"><td colSpan={7}>
            <div className="hpg-lot-form">
              <label>{t("Titre")}<input value={edit.title} onChange={e => setEdit({ ...edit, title: e.target.value })} dir="auto" /></label>
              <label>{t("Origine des données")}<input list="hpg-origins" value={edit.origin} onChange={e => setEdit({ ...edit, origin: e.target.value })} dir="auto" /></label>
              <label>{t("Projet")}<input list="hpg-projects" value={edit.project} onChange={e => setEdit({ ...edit, project: e.target.value })} dir="auto" /></label>
              <label>{t("Étiquettes")}<input list="hpg-tags-lot" value={edit.tags} onChange={e => setEdit({ ...edit, tags: e.target.value })} dir="auto" placeholder={t("étiquettes séparées par des virgules")} />
                <datalist id="hpg-tags-lot">{tags.map(g => <option key={g} value={g} />)}</datalist></label>
              <label className="wide">{t("Commentaire")}<textarea rows={2} value={edit.note} onChange={e => setEdit({ ...edit, note: e.target.value })} dir="auto" /></label>
            </div>
            {meta.admin && <div className="small"><strong>📄 {t("Article scientifique d’origine (facultatif)")}</strong>
              <ArticlePick value={edit.article} onChange={a => setEdit(o => ({ ...o, article: a }))} /></div>}
            {b.markers?.length > 0 && <p className="muted small">{t("Marqueurs de la première ligne ({{n}}) : {{m}}", { n: b.markers.length, m: b.markers.join(", ") })}</p>}
            <p className="muted small">{t("Fichier : {{f}}", { f: b.fileName || "—" })} · {t("{{n}} kit(s)", { n: b.kits })} · {new Date(b.at).toLocaleDateString(loc)} · <bdi>{b.by}</bdi></p>
            <button type="button" className="btn btn-primary btn-sm" onClick={save}>{t("Enregistrer")}</button>{" "}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEdit(null)}>{t("Fermer")}</button>
            {error && <p className="error small">{t(error)}</p>}
            <BatchKits batch={b} onChanged={onChanged} />
          </td></tr>
        ) : [
          <tr key={b.id} id={`hpg-lot-${b.id}`}>
            <td><bdi dir="auto">{b.title || t("Lot n° {{n}}", { n: b.id })}</bdi>{b.note && <small className="muted hpg-note"><bdi dir="auto">{b.note}</bdi></small>}
              {art(b) && <small className="hpg-art">📄 {art(b).url ? <a href={art(b).url} target="_blank" rel="noreferrer"><bdi dir="auto">{citation(art(b))}</bdi></a> : <bdi dir="auto">{citation(art(b))}</bdi>}
                {b.kitPrefix && <span className="muted"> · {t("préfixe")} <bdi dir="ltr">{b.kitPrefix}</bdi></span>}</small>}</td>
            <td>{b.origin ? t(b.origin) : "—"}</td><td><bdi dir="auto">{b.project || "—"}</bdi></td>
            <td>{b.tags.map(g => <span key={g} className="hpg-tag"><bdi dir="auto">{g}</bdi></span>)}</td>
            <td className="num">{b.kits.toLocaleString(loc)}</td>
            <td className="small">{new Date(b.at).toLocaleDateString(loc)} · <bdi>{b.by}</bdi></td>
            <td className="nowrap">
              <button type="button" className="link-btn" onClick={() => onFilter(b.id)}>{t("Voir ses kits")}</button>{" · "}
              <button type="button" className="link-btn" onClick={() => setEdit(editOf(b))}>✎ {t("Modifier")}</button>{" · "}
              <button type="button" className="link-btn hpg-rep-btn" aria-expanded={rep === b.id} onClick={() => setRep(rep === b.id ? null : b.id)}
                title={b.hasReport ? t("Rapport d’import") : t("Pas encore de rapport : il peut être reconstitué")}>📊 {t("Rapport")}{!b.hasReport ? " ?" : b.reportApprox ? " ≈" : ""}</button>
            </td>
          </tr>,
          rep === b.id && <tr key={`${b.id}-rep`} className="hpg-lot-rep"><td colSpan={7}><BatchReport batch={b} onChanged={onChanged} /></td></tr>,
        ])}</tbody>
      </table>}
    </section>);
}

/** V0.8.111 synthesis by panel (rows of the other filters): kits with a complete panel (this one or larger), kits whose
 *  largest complete panel it is, the markers (and values: multi-copy markers count once per copy) — and the markers it adds */
function Panels({ panels, current, onPick }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useFold("hpg.fold.panels");
  const loc = locale();
  const n = x => Number(x || 0).toLocaleString(loc);
  const std = panels.filter(p => p.panel), none = panels.find(p => !p.panel);
  return (
    <section className="card hpg-panels">
      <div className="hpg-panels-head">
        <button type="button" className="link-btn hpg-fold" aria-expanded={shown} onClick={() => setShown(!shown)}>{shown ? "▾" : "▸"} <strong>{t("Synthèse par panel")}</strong></button>
        <small className="muted">{t("{{n}} kit(s) avec ces filtres", { n: n(none?.complete) })}</small>
        {!shown && <small className="muted hpg-fold-sum">{std.map(p => <bdi key={p.panel} dir="ltr">{p.panel} : {n(p.complete)}</bdi>)}</small>}
        {shown && <button type="button" className="link-btn small" aria-expanded={open} onClick={() => setOpen(v => !v)}>{open ? t("Masquer les marqueurs") : t("Afficher les marqueurs de chaque panel")}</button>}
      </div>
      {shown && <>
      <table className="hpg-lot-table hpg-panel-table">
        <thead><tr><th>{t("Panel")}</th><th title={t("Kits qui ont tous les marqueurs de ce panel (et des panels plus petits)")}>{t("Complet")}</th>
          <th title={t("Kits dont c’est le plus grand panel complet")}>{t("Plus grand panel complet")}</th><th>{t("Marqueurs")}</th></tr></thead>
        <tbody>
          {std.map(p => {
            const v = p.panel.slice(2);
            return (<tr key={p.panel} className={current === v ? "active" : undefined}>
              <td><button type="button" className="link-btn" onClick={() => onPick(current === v ? "" : v)} title={t("Filtrer : panel {{p}} complet", { p: p.panel })}><bdi dir="ltr">{p.panel}</bdi></button></td>
              <td className="num">{n(p.complete)}</td><td className="num">{n(p.largest)}</td>
              <td className="small">{t("{{m}} marqueurs, {{v}} valeurs", { m: p.markers, v: p.values })}
                {open && <div className="hpg-mk" dir="ltr">{p.own.map(m => <span key={m.name} className="hpg-tag">{m.name}{m.copies > 1 && <small> ×{m.copies}</small>}</span>)}</div>}</td>
            </tr>);
          })}
          {none?.largest > 0 && <tr><td className="muted">{t("Moins que Y-12")}</td><td /><td className="num">{n(none.largest)}</td><td /></tr>}
        </tbody>
      </table>
      {open && <p className="muted small">{t("Chaque panel comprend aussi les marqueurs des panels plus petits ; « ×2 » : marqueur à plusieurs copies (DYS385 a/b…), qui compte pour une valeur par copie.")}</p>}
      </>}
    </section>);
}

/** A section folded or not, remembered in this browser (open by default, unless open = false) */
function useFold(key, open = true) {
  const [shown, setShownRaw] = useState(() => (localStorage.getItem(key) ?? (open ? "1" : "0")) !== "0");
  const setShown = v => { setShownRaw(v); try { localStorage.setItem(key, v ? "1" : "0"); } catch { /* private mode */ } };
  return [shown, setShown];
}

/** V0.8.111 synthesis by project (import batches): distinct kits, batches, origins, first and last import; click = filter */
function Projects({ rows, current, onPick, matches }) {
  const { t } = useTranslation();
  const [shown, setShown] = useFold("hpg.fold.projects");
  const loc = locale();
  const n = x => Number(x || 0).toLocaleString(loc);
  const day = x => (x ? new Date(x).toLocaleDateString(loc) : "");
  return (
    <section className="card hpg-panels hpg-projects">
      <div className="hpg-panels-head">
        <button type="button" className="link-btn hpg-fold" aria-expanded={shown} onClick={() => setShown(!shown)}>{shown ? "▾" : "▸"} <strong>{matches ? t("Synthèse par projet des correspondances") : t("Synthèse par projet")}</strong></button>
        <small className="muted">{t("{{n}} projet(s)", { n: rows.filter(r => r.project).length })}</small>
      </div>
      {shown && <table className="hpg-lot-table hpg-panel-table">
        <thead><tr><th>{t("Projet")}</th><th>{t("Kits")}</th><th>{t("Lots d’import")}</th><th>{t("Origine des données")}</th><th>{t("Date d’import")}</th></tr></thead>
        <tbody>{rows.map(r => (
          <tr key={r.project || ""} className={r.project && current === r.project ? "active" : undefined}>
            <td>{r.project ? <button type="button" className="link-btn" onClick={() => onPick(current === r.project ? "" : r.project)} title={t("Filtrer sur ce projet")}><bdi dir="auto">{r.project}</bdi></button>
              : <span className="muted">{t("Sans projet")}</span>}</td>
            <td className="num">{n(r.kits)}{r.joined > 0 && <small className="muted hpg-joined-n" title={t("Kits ayant rejoint ce projet après son import (ajoutés à la main)")}> {t("dont {{n}} ajouté(s) à la main", { n: n(r.joined) })}</small>}</td><td className="num">{n(r.lots)}</td>
            <td className="small">{(r.origins || []).map(o => t(o)).join(", ") || "—"}</td>
            <td className="small">{day(r.first)}{day(r.last) !== day(r.first) && ` → ${day(r.last)}`}</td>
          </tr>))}</tbody>
      </table>}
    </section>);
}

/** V0.8.112 persons of the same paternal line as the tested man (links to the family tree); administrator: add / remove */
function Kin({ x, admin, onChanged }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [found, setFound] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return; }
    const h = setTimeout(() => api(`/api/admin/tree/persons-search?gender=M&q=${encodeURIComponent(q.trim())}`).then(r => setFound(r.persons.slice(0, 8))).catch(() => {}), 250);
    return () => clearTimeout(h);
  }, [q]);
  const run = async f => { setError(""); try { await f(); setOpen(false); setQ(""); onChanged(); } catch (e) { setError(e.message); } };
  const label = p => [p.nameLat || p.nameAr, (p.fatherLat || p.fatherAr) && `ben ${p.fatherLat || p.fatherAr}`, p.familyLat || p.familyAr].filter(Boolean).join(" ");
  return (
    <span className="hpg-kin">
      {x.kin.map(k => (
        <span key={k.id} className="hpg-kin-one">
          {k.tree ? <Link className="link" to={`/tree?f=${encodeURIComponent(k.tree)}&p=${k.id}`} reloadDocument><bdi dir="auto">{personName(k)}</bdi></Link> : <bdi dir="auto">{personName(k)}</bdi>}
          {k.birthYear && <small className="muted"> ({k.birthYear})</small>} <small className="muted">· {t("même lignée paternelle")}</small>
          {admin && <button type="button" className="link-btn danger" onClick={() => run(() => api(`/api/phylo/members/${x.id}/kin/${k.id}`, { method: "DELETE" }))}
            aria-label={t("Retirer cette personne de même lignée")} title={t("Retirer cette personne de même lignée")}>✕</button>}
        </span>))}
      {admin && !open && <button type="button" className="link-btn" onClick={() => setOpen(true)} title={t("Relier une autre personne de la même lignée paternelle (frère, cousin, ancêtre…)")}>＋ {t("Même lignée")}</button>}
      {admin && open && <span className="hp-link">
        <input autoFocus dir="auto" value={q} onChange={e => setQ(e.target.value)} placeholder={t("Chercher une personne…")} aria-label={t("Personne de la même lignée paternelle")} />
        <button type="button" className="link-btn" onClick={() => { setOpen(false); setQ(""); }} aria-label={t("Annuler")}>✕</button>
        {found.length > 0 && <span className="hp-found">{found.map(p => (
          <button type="button" key={p.id} className="link-btn" onClick={() => run(() => api(`/api/phylo/members/${x.id}/kin`, { method: "POST", body: { personId: p.id } }))}>
            <bdi dir="auto">{label(p)}</bdi>{p.birthYear && <span className="muted"> ({p.birthYear})</span>}</button>))}</span>}
        {q.trim().length >= 2 && !found.length && <small className="muted"> {t("Aucun résultat.")}</small>}
      </span>}
      {error && <small className="error"> {t(error)}</small>}
    </span>);
}

/** V0.8.113 where the written haplogroup puts the kit in the Y-SNP tree: « ≥ branch » (at least there: the test may not
 *  have been refined), above the root, not recognised; ⚠ when it contradicts the branch the kit is placed on; « compatible »
 *  when the kit only may belong to the searched branch */
function Position({ x }) {
  const { t } = useTranslation();
  return (<>
    {x.posKind === "declared" && <> <Link className="link hpg-pos" to={`/ysnp/${encodeURIComponent(x.posTree || x.tree)}?n=${x.posId}`}
      title={t("Haplogroupe déclaré : au moins cette branche (le test n’a peut-être pas été affiné)")}>≥ <bdi dir="ltr">{x.posName}</bdi>
      {x.posTree && x.posTree !== x.tree && <small className="muted"> ({x.posTreeName || x.posTree})</small>}</Link></>}
    {x.posKind === "upstream" && <> <small className="hp-origin hpg-pos-up" title={t("Haplogroupe au-dessus de la racine de l’arbre (chaîne des ancêtres ou arbre de référence) : le kit peut appartenir à cet arbre sans que ce soit prouvé")}>
      ↑ {t("au-dessus de la racine")}{x.posName && <> (<bdi dir="ltr">{x.posName}</bdi>)</>}</small></>}
    {x.posKind === "outside" && <> <Link className="hp-origin hpg-pos-out" to={`/ysnp/${encodeURIComponent(x.posTree)}?n=${x.posId}`}
      title={t("D’après l’arbre de référence, cet haplogroupe est sur une autre lignée que la racine de cet arbre : le kit n’en fait pas partie")}>
      ⤳ {t("autre lignée : {{b}} ({{t}})", { b: x.posName, t: x.posTreeName || x.posTree })}</Link></>}
    {x.posKind === "unknown" && <> <small className="hp-origin hpg-pos-unk" title={t("Haplogroupe introuvable dans l’arbre et dans la chaîne des ancêtres : choisissez sa branche dans « Positions des haplogroupes »")}>? {t("non reconnu")}</small></>}
    {x.conflict && <> <small className="hp-origin hpg-pos-conf" title={t("L’haplogroupe déclaré ({{h}}) n’est ni au-dessus ni en dessous de la branche où le kit est placé", { h: x.declaredBranch || x.declared })}>⚠ {t("incohérent")}</small></>}
    {x.compat && <> <small className="hp-origin hpg-pos-compat" title={t("Haplogroupe moins précis : ce kit peut appartenir à la branche cherchée sans que ce soit prouvé")}>{t("compatible, non affiné")}</small></>}
  </>);
}

const MK_OPS = [["eq", "="], ["ne", "≠"], ["rg", "entre"], ["has", "présent"], ["no", "absent"]];   // i18n: entre, présent, absent
const parseMk = v => String(v || "").split(";").filter(Boolean).map(p => { const [marker, op = "eq", value = ""] = p.split(":"); const [min = "", max = ""] = op === "rg" ? value.split("..") : []; return { marker, op, value: op === "rg" ? "" : value, min, max }; });
const mkOf = rows => rows.filter(r => r.marker && (["has", "no"].includes(r.op) || (r.op === "rg" ? r.min !== "" && r.max !== "" : r.value.trim() !== "")))
  .map(r => r.op === "rg" ? `${r.marker}:rg:${r.min}..${r.max}` : ["has", "no"].includes(r.op) ? `${r.marker}:${r.op}` : `${r.marker}:${r.op}:${r.value.trim()}`).join(";");

/** V0.8.113 search by marker values: conditions all together (and); « 11-14 » for a marker with several copies */
function Markers({ value, names, total, onApply }) {
  const { t } = useTranslation();
  const [rows, setRows] = useState(() => parseMk(value));
  useEffect(() => { setRows(parseMk(value)); }, [value]);
  const put = (i, k, v) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const add = () => setRows(rs => [...rs, { marker: names[0] || "", op: "eq", value: "", min: "", max: "" }]);
  return (
    <section className="hpg-mk card-lite">
      <p className="small muted">{t("Les kits qui remplissent toutes ces conditions. Pour un marqueur à plusieurs copies, écrivez les valeurs avec un tiret (11-14) ; « entre » ne vaut que pour un marqueur à une seule copie.")}</p>
      {rows.map((r, i) => (
        <div key={i} className="hpg-mk-row">
          <select value={r.marker} onChange={e => put(i, "marker", e.target.value)} aria-label={t("Marqueur")}>
            {[...new Set([r.marker, ...names])].filter(Boolean).map(m => <option key={m} value={m}>{m}</option>)}</select>
          <select value={r.op} onChange={e => put(i, "op", e.target.value)} aria-label={t("Condition")}>
            {MK_OPS.map(([o, l]) => <option key={o} value={o}>{t(l)}</option>)}</select>
          {r.op === "rg" ? <><input className="hpg-mk-v" dir="ltr" inputMode="decimal" value={r.min} onChange={e => put(i, "min", e.target.value)} aria-label={t("Minimum")} placeholder="min" />
            <span>–</span><input className="hpg-mk-v" dir="ltr" inputMode="decimal" value={r.max} onChange={e => put(i, "max", e.target.value)} aria-label={t("Maximum")} placeholder="max" /></>
            : !["has", "no"].includes(r.op) && <input className="hpg-mk-v" dir="ltr" value={r.value} onChange={e => put(i, "value", e.target.value)} aria-label={t("Valeur")} placeholder="13" />}
          <button type="button" className="link-btn danger" onClick={() => setRows(rs => rs.filter((_, j) => j !== i))} aria-label={t("Retirer cette condition")} title={t("Retirer cette condition")}>✕</button>
        </div>))}
      <div className="actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={add} disabled={rows.length >= 40}>＋ {t("Condition")}</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => onApply(mkOf(rows))}>{t("Appliquer")}</button>
        {value && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setRows([]); onApply(""); }}>↺ {t("Effacer les conditions")}</button>}
        {total != null && <span className="hpg-now">{t("Actuellement : {{n}} haplotype(s)", { n: Number(total).toLocaleString(locale()) })}</span>}
      </div>
    </section>);
}

const HOW = { alias: "alias choisi", name: "nom de branche", snp: "SNP ou synonyme", chain: "chaîne des ancêtres", host: "arbre de référence", second: "autre arbre complet (position approchée)" };   // i18n
// V0.8.139 why this reference tree (« Arbre de référence » setting of Administration → Phylogénie)
const WHY = { pref: "arbre de référence choisi dans l’administration", fallback: "l’arbre préféré ne couvre pas encore cette racine : l’autre arbre complet sert de référence", auto: "plus grand arbre contenant la racine", manual: "choisi pour cet arbre" };   // i18n
const KIND = { node: "Placés dans l’arbre (au moins cette branche)", upstream: "Au-dessus de la racine", outside: "Autre lignée", unknown: "Non reconnus" };   // i18n

/** V0.8.113 « 📍 Positions des haplogroupes »: the chain of ancestors of a tree (administrator), how the written
 *  haplogroups were resolved (counts) and the unknown ones, each given a branch in one click (alias, as « à classer ») */
function Positions({ trees, current, onChanged }) {
  const { t } = useTranslation();
  const [slug, setSlug] = useState(current || trees[0].slug);
  const [p, setP] = useState(null);
  const [chain, setChain] = useState("");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [n, setN] = useState(0);
  const [unkShown, setUnkShown] = useFold("hpg.fold.unknown", false);
  const [tipOpen, setTipOpen] = useState(false);     // V0.8.121: long list, folded by default
  useEffect(() => {
    let live = true;
    api(`/api/phylo/haplotypes/positions?tree=${encodeURIComponent(slug)}`).then(r => { if (live) { setP(r); setChain(r.ancestors.join(" > ")); setError(""); } }).catch(e => live && setError(e.message));
    return () => { live = false; };
  }, [slug, n]);
  const saveChain = async () => {
    setError(""); setMsg("");
    try { await api(`/api/phylo/trees/${encodeURIComponent(slug)}/ancestors`, { method: "PATCH", body: { ancestors: chain } }); setMsg(t("Chaîne des ancêtres enregistrée.")); setN(k => k + 1); onChanged(); }
    catch (e) { setError(e.message); }
  };
  const saveHost = async host => {
    setError(""); setMsg("");
    try { await api(`/api/phylo/trees/${encodeURIComponent(slug)}/host`, { method: "PATCH", body: { host } }); setMsg(t("Arbre de référence enregistré.")); setN(k => k + 1); onChanged(); }
    catch (e) { setError(e.message); }
  };
  const num = x => Number(x || 0).toLocaleString(locale());
  return (
    <section className="hpg-posp card-lite">
      <p className="small muted">{t("Un haplogroupe importé dit que le kit est sur cette branche ou en dessous (le test n’a peut-être pas été affiné). Chaque écriture est cherchée une fois : alias choisi, nom de branche, SNP ou synonyme, puis chaîne des ancêtres au-dessus de la racine. Le filtre « Haplogroupe » trouve les kits de la branche et de ses sous-branches ; « Inclure les moins précis » y ajoute ceux dont l’haplogroupe est plus haut.")}</p>
      {trees.length > 1 && <select value={slug} onChange={e => setSlug(e.target.value)} aria-label={t("Arbre Y-SNP")}>{trees.map(x => <option key={x.slug} value={x.slug}>{x.name || x.slug}</option>)}</select>}
      {error && <p className="error">{t(error)}</p>}
      {p && <>
        <div className="hpg-ref small">
          <strong>{t("Arbre de référence")}</strong>{" : "}
          {p.reference.slug ? <Link className="link" to={`/ysnp/${encodeURIComponent(p.reference.slug)}`}><bdi dir="ltr">{p.reference.name || p.reference.slug}</bdi></Link> : <span className="muted">{t("aucun")}</span>}
          {" "}<span className="muted">({t(p.reference.mode === "auto" ? "automatique" : p.reference.mode === "none" ? "désactivé" : "choisi")}{p.reference.why && WHY[p.reference.why] && <> — {t(WHY[p.reference.why])}</>})</span>
          {p.admin && <select value={p.reference.mode === "manual" ? p.reference.manual : p.reference.mode} onChange={e => saveHost(e.target.value)} aria-label={t("Arbre de référence")}>
            <option value="auto">{t("Automatique")}</option><option value="none">{t("Aucun")}</option>
            {p.others.map(o => <option key={o.slug} value={o.slug}>{o.name || o.slug}</option>)}</select>}
          <p className="muted">{t("Un arbre plus grand qui contient la racine de cet arbre (par exemple J2 pour J-SK1382) : les haplogroupes absents de cet arbre y sont cherchés, pour savoir s’ils sont au-dessus de la racine, en dessous, ou sur une autre lignée.")}</p>
          {p.reference.second && <p className="muted">{t("Un haplogroupe absent aussi de l’arbre de référence est cherché dans l’autre arbre complet ({{s}}), puis placé à la branche correspondante la plus proche de l’arbre de référence (position approchée).", { s: p.reference.second })}</p>}
        </div>
        <label className="hpg-chain"><span><button type="button" className="hpg-tip" title={chainTip(t)} aria-label={t("Qu’est-ce que la chaîne des ancêtres ?")} aria-expanded={tipOpen}
            onClick={e => { e.preventDefault(); setTipOpen(v => !v); }}>ⓘ</button> {t("Chaîne des ancêtres au-dessus de la racine {{r}}, du plus ancien au parent de la racine", { r: p.root })}
          </span>
          {tipOpen && <span className="small muted hpg-tip-text">{chainTip(t)}</span>}
          <textarea dir="ltr" rows={2} value={chain} readOnly={!p.admin} onChange={e => setChain(e.target.value)} placeholder={`J-M172 > … > ${p.upstream || "…"}`} /></label>
        {p.admin && <div className="actions"><button type="button" className="btn btn-primary btn-sm" onClick={saveChain}>{t("Enregistrer la chaîne")}</button>{msg && <span className="small ok">{msg}</span>}</div>}
        {p.upstream && <p className="small muted">{t("Parent de la racine d’après la source de l’arbre : {{u}}", { u: p.upstream })}</p>}
        <table className="hpg-pos-kinds small"><thead><tr><th>{t("Résultat")}</th><th>{t("Trouvé par")}</th><th>{t("Écritures")}</th><th>{t("Kits")}</th></tr></thead>
          <tbody>{p.kinds.map(k => <tr key={k.kind + k.how}><td>{t(KIND[k.kind])}</td><td>{k.how ? t(HOW[k.how]) : "—"}</td><td className="num">{num(k.writings)}</td><td className="num">{num(k.kits)}</td></tr>)}
            {p.none > 0 && <tr><td>{t("Sans haplogroupe écrit, non placés")}</td><td>—</td><td /><td className="num">{num(p.none)}</td></tr>}</tbody></table>
        {p.outside.length > 0 && <>
          <h3 className="small">{t("Autres lignées d’après l’arbre de référence ({{n}})", { n: num(p.outside.length) })}</h3>
          <ul className="plain hpg-unk">{p.outside.map(u => <li key={u.haplo}><bdi dir="ltr">{u.haplo}</bdi> <small className="muted">({t("{{n}} kit(s)", { n: u.n })})</small>
            {u.nodeId && <> → <Link className="link" to={`/ysnp/${encodeURIComponent(p.reference.slug)}?n=${u.nodeId}`}><bdi dir="ltr">{u.branch}</bdi></Link></>}</li>)}</ul>
        </>}
        {p.unknown.length > 0 && <>
          <h3 className="small"><button type="button" className="link-btn hpg-fold" aria-expanded={unkShown} onClick={() => setUnkShown(!unkShown)}>
            {unkShown ? "▾" : "▸"} <strong>{t("Haplogroupes non reconnus ({{n}})", { n: num(p.unknown.length) })}</strong></button></h3>
          {unkShown && <ul className="plain hpg-unk">{p.unknown.map(u => <UnknownRow key={u.haplo} u={u} slug={slug} onDone={() => { setN(k => k + 1); onChanged(); }} />)}</ul>}
        </>}
      </>}
    </section>);
}

/** V0.8.121 « ⓘ » before the chain of ancestors: what it is and what uses it (tooltip, and the same text shown on click) */
const chainTip = t => t("La chaîne des ancêtres donne les haplogroupes situés au-dessus de la racine de l’arbre, du plus ancien au parent de la racine (par exemple, pour l’arbre J-SK1382 : J-M172 > J-M410 > … > J-Z7706). Elle sert à reconnaître un haplogroupe importé moins précis que la racine (« J-M410 », « J-M172 ») : il est classé « Au-dessus de la racine » au lieu de « Non reconnu ». Elle est utilisée par ce tableau des positions, par l’origine affichée des kits et par le filtre « Haplogroupe » avec « Inclure les moins précis ». Prédiction STR : ces kits ne servent pas à l’apprentissage (pas assez précis), avec ou sans chaîne ; la chaîne ne change donc pas le modèle de prédiction.");

function UnknownRow({ u, slug, onDone }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [found, setFound] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open || !q.trim()) { setFound(null); return; }
    const h = setTimeout(() => api(`/api/phylo/haplotypes/branches?tree=${encodeURIComponent(slug)}&q=${encodeURIComponent(q.trim())}`).then(r => setFound(r.branches)).catch(e => setError(e.message)), 250);
    return () => clearTimeout(h);
  }, [q, open, slug]);
  const save = async nodeId => {
    setError("");
    try { await api(`/api/phylo/trees/${encodeURIComponent(slug)}/haplo-alias`, { method: "POST", body: { haplo: u.haplo, nodeId } }); onDone(); }
    catch (e) { setError(e.message); }
  };
  return (
    <li><bdi dir="ltr">{u.haplo}</bdi> <small className="muted">({t("{{n}} kit(s)", { n: u.n })})</small>{" "}
      {!open && <button type="button" className="link-btn" onClick={() => setOpen(true)} title={t("Dire à quelle branche correspond cette écriture (retenu pour les prochains imports)")}>{t("Choisir la branche")}</button>}
      {open && <span className="hp-link">
        <input autoFocus dir="ltr" value={q} onChange={e => setQ(e.target.value)} placeholder={t("Branche ou SNP…")} aria-label={t("Branche ou SNP")} />
        <button type="button" className="link-btn" onClick={() => { setOpen(false); setQ(""); }} aria-label={t("Annuler")}>✕</button>
        {found && (found.length ? <span className="hp-found">{found.map(b => <button type="button" key={b.id} className="link-btn" onClick={() => save(b.id)}>
          <bdi dir="ltr">{b.name}</bdi>{b.snp && <small className="muted"> ({t("SNP {{s}}", { s: b.snp })})</small>}</button>)}</span>
          : <small className="muted"> {t("Aucune branche ni SNP de ce nom dans cet arbre")}</small>)}
      </span>}
      {error && <small className="error"> {t(error)}</small>}
    </li>);
}

const PANEL_ORDER = ["Y-12", "Y-25", "Y-37", "Y-67", "Y-111"];
/** V0.8.113 an haplotype typed directly: one comma separated line in FTDNA order, or one box per marker (grouped by
 *  panel, like YHRD but in FTDNA order); empty values are not compared; tolerance per marker (every copy within ±n) */
function HapInput({ f, list, total, onApply }) {
  const { t } = useTranslation();
  const names = list.map(m => m.name);
  const toVals = line => { const a = String(line || "").split(","); return names.map((_, i) => (a[i] ?? "").trim()); };
  const [vals, setVals] = useState(() => toVals(f.hap));
  const [line, setLine] = useState(f.hap);
  const [tol, setTol] = useState(f.tol || "0");
  const [gd, setGd] = useState(f.gd);
  const [miss, setMiss] = useState(f.miss === "1");
  useEffect(() => { setVals(toVals(f.hap)); setLine(f.hap); }, [f.hap, list.length]);   // eslint-disable-line react-hooks/exhaustive-deps
  const lineOf = v => v.join(",").replace(/,+$/, "");
  const putBox = (i, v) => { const n = vals.map((x, j) => (j === i ? v : x)); setVals(n); setLine(lineOf(n)); };
  const putLine = v => { setLine(v); setVals(toVals(v)); };
  const typed = vals.filter(v => v.trim()).length;
  const apply = () => onApply({ hap: lineOf(vals.map(v => v.trim())), tol: tol === "0" ? "" : tol, gd: gd === "" ? "" : gd, miss: miss ? "1" : "" });
  const clear = () => { setVals(names.map(() => "")); setLine(""); onApply({ hap: "", tol: "", gd: "", miss: "" }); };
  const groups = PANEL_ORDER.map(p => ({ p, ms: list.map((m, i) => ({ ...m, i })).filter(m => m.panel === p) })).filter(g => g.ms.length);
  const other = list.map((m, i) => ({ ...m, i })).filter(m => !PANEL_ORDER.includes(m.panel));
  if (other.length) groups.push({ p: t("Autres"), ms: other });
  return (
    <section className="hpg-mk hpg-hap">
      <p className="small muted">{t("Saisissez un haplotype : soit une ligne de valeurs séparées par des virgules dans l’ordre FTDNA (DYS393, DYS390, DYS19…), soit dans le tableau. Une valeur vide n’est pas comparée ; un marqueur à plusieurs copies s’écrit 11-14.")}</p>
      <label className="hpg-hap-line">{t("Valeurs séparées par des virgules")}
        <input dir="ltr" value={line} onChange={e => putLine(e.target.value)} placeholder="13,23,14,10,11-14,11,16,11,13,11,29" /></label>
      <div className="hpg-hap-grid" dir="ltr">{groups.map(g => (
        <fieldset key={g.p}><legend>{g.p}</legend>
          {g.ms.map(m => <label key={m.name} className={vals[m.i]?.trim() ? "hpg-hap-cell filled" : "hpg-hap-cell"}><span>{m.name}</span>
            <input value={vals[m.i] || ""} onChange={e => putBox(m.i, e.target.value)} aria-label={m.name} /></label>)}
        </fieldset>))}</div>
      <div className="hpg-hap-opts">
        <label>{t("Tolérance par marqueur")} <select value={tol} onChange={e => setTol(e.target.value)}>
          <option value="0">{t("Valeur exacte")}</option><option value="1">± 1</option><option value="2">± 2</option></select></label>
        <label>{t("Écart total au plus (facultatif)")} <input className="hpg-mk-v" dir="ltr" inputMode="numeric" value={gd} onChange={e => setGd(e.target.value.replace(/[^0-9]/g, ""))} /></label>
        <label className="check"><input type="checkbox" checked={miss} onChange={e => setMiss(e.target.checked)} /> {t("Comparer aussi les kits qui n’ont pas tous ces marqueurs (sur les marqueurs communs, 12 au moins)")}</label>
      </div>
      <div className="actions">
        <button type="button" className="btn btn-primary btn-sm" onClick={apply} disabled={!typed}>{t("Chercher ({{n}} marqueurs)", { n: typed })}</button>
        {f.hap && <button type="button" className="btn btn-ghost btn-sm" onClick={clear}>↺ {t("Effacer l’haplotype")}</button>}
        {total != null && <span className="hpg-now">{t("Actuellement : {{n}} haplotype(s)", { n: Number(total).toLocaleString(locale()) })}</span>}
      </div>
    </section>);
}
