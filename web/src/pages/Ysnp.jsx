import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useParams, Link, useNavigate, useSearchParams } from "react-router-dom";
import ChangeJournal from "../components/ChangeJournal.jsx";
import { store, snapshot, ysnpKeys, saveJson } from "../lib/viewstate.js";
import ShareButton from "../components/ShareDialog.jsx";
import SavedViewsButton, { useViewRemount } from "../components/SavedViews.jsx";
import SharedBar from "../components/SharedBar.jsx";
import ScopeWiden from "../components/ScopeWiden.jsx";
import { exportStage, fileSafe } from "../lib/treeviz.js";
import { useTranslation } from "react-i18next";
import { HelpLink } from "../components/help/Help.jsx";
import { api } from "../lib/api.js";
import { locale } from "../i18n/index.js";
import { useSheet, SheetBar, revealAboveSheet } from "../components/Sheet.jsx";
import PhyloGraph from "../components/ysnp/PhyloGraph.jsx";
import PhyloTimeline from "../components/ysnp/PhyloTimeline.jsx";
const PhyloMap = lazy(() => import("../components/ysnp/PhyloMap.jsx"));   // V0.8.9: MapLibre loaded with the map only
import { PhyloElbow, PhyloRadial, PhyloLadder } from "../components/ysnp/PhyloViews.jsx";
import PhyloFan from "../components/ysnp/PhyloFan.jsx";
import { BranchResults } from "../components/ysnp/BranchResults.jsx";
import { findBranches, snpKey, snpOwners } from "../lib/snpFind.js";
import { NodeAdminActions, SnpAdd, removeSnp, removeRecurrent } from "../components/ysnp/NodeAdmin.jsx";
import { Members, membersUnder } from "../components/ysnp/Members.jsx";
import { StrBlock } from "../components/ysnp/Str.jsx";
import { NodeKits } from "../components/ysnp/NodeKits.jsx";   // V0.9.3
import Classify from "../components/ysnp/Classify.jsx";
import Haplotypes from "../components/ysnp/Haplotypes.jsx";
import FtdnaScan from "../components/ysnp/FtdnaScan.jsx";
import { FlagsCtx, useFlagsValue, FlagStack, CountryPicker, CountriesBlock, StrCountries, flagUrl } from "../components/ysnp/Flags.jsx";
import { useModules } from "../lib/modules.js";
import { countryName } from "../lib/countries.js";
import { StoriesOf } from "../components/library/Stories.jsx";
import { ArticlesOf } from "../components/library/Articles.jsx";

// V0.6.3 (lot Y1) — Y-SNP phylogeny of a haplogroup (J-SK1382 first), imported from the YFull YTree (CC BY 4.0).
// Collapsible tree, search by branch or SNP (aliases included), card of a branch: SNPs, ages, path, sources, notes.
// V0.6.7: three views of the same tree — List, Tree (graphical) and Timeline — sharing selection, opening and filters.
// V0.6.12: as in the family tree, « From this branch » (the branch and all its sub-branches, + n branches above) and
// « Up to this branch » (the path from the root): every view shows only that part.
// V0.6.13: four phylogenetic views — Chronogram, SNP phylogram, Circular tree, Lineage path (components/ysnp/PhyloViews.jsx)
const VIEWS = [["list", "Liste"], ["graph", "Arbre"], ["timeline", "Frise"], ["chrono", "Chronogramme"], ["phylo", "Phylogramme SNP"], ["radial", "Circulaire"], ["fan", "Éventail"], ["path", "Chemin de lignée"], ["map", "Carte"]];

export default function Ysnp() {
  const { slug } = useParams();
  return slug ? <PhyloTree slug={slug} /> : <TreeList />;
}

function TreeList() {
  const { t } = useTranslation();
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { api("/api/phylo/trees").then(setD).catch(e => setError(e.message)); }, []);
  if (error) return <section className="container page"><p className="error">{error}</p></section>;
  if (!d) return <div className="center muted">{t("Chargement…")}</div>;
  const trees = d.trees.filter(x => x.nodes > 0);
  if (trees.length === 1) return <Navigate to={`/ysnp/${trees[0].slug}`} replace />;
  return (
    <section className="container page">
      <div><p className="kicker">{t("Phylogénie Y-SNP")}</p><h1>{t("Arbres d’haplogroupes")}</h1></div>
      {trees.length === 0
        ? <div className="card muted">{d.admin ? t("Aucun arbre importé : utilisez Administration → Phylogénie.") : t("Votre accès à un arbre d’haplogroupe n’a pas encore été donné par l’administrateur.")}</div>
        : <div className="module-grid">{trees.map(x => (
            <Link key={x.slug} to={`/ysnp/${x.slug}`} className="card module-card ysnp">
              <span className="module-title"><bdi dir="ltr">{x.root}</bdi></span>
              <span className="muted">{t("{{n}} branches", { n: x.nodes })}</span>
            </Link>))}</div>}
    </section>
  );
}

const nf = n => new Intl.NumberFormat(locale()).format(n);
const ROUND = n => Math.round(n / 100) * 100;

export function buildTree(nodes, rootName) {
  const byId = new Map(nodes.map(n => [n.id, { ...n, children: [] }]));
  let root = null;
  for (const n of byId.values()) {
    const p = n.parentId != null ? byId.get(n.parentId) : null;
    if (p) p.children.push(n); else if (!root || n.name === rootName) root = n;
  }
  const depth = (n, d) => { n.depth = d; n.children.forEach(c => depth(c, d + 1)); };
  if (root) depth(root, 0);
  return { byId, root };
}

/** The part of the tree to show: { mode: "from" | "to", id, up, wide } (null = whole tree);
 *  wide (V0.6.16): "near" adds the sister branches along the path (and their sub-branches, one level), "all" = whole tree */
function scoped(tree, nodes, scope) {
  const at = scope && tree.byId.get(scope.id);
  if (!at || scope.wide === "all") return tree;
  const chain = [];
  for (let p = tree.byId.get(at.parentId); p; p = tree.byId.get(p.parentId)) chain.push(p);
  const keep = new Set([at.id]);
  if (scope.mode === "from") {
    chain.slice(0, scope.up || 0).forEach(a => keep.add(a.id));
    const stack = [at];
    while (stack.length) { const n = stack.pop(); n.children.forEach(c => { keep.add(c.id); stack.push(c); }); }
  } else chain.forEach(a => keep.add(a.id));
  if (scope.wide === "near") chain.forEach(a => { keep.add(a.id); a.children.forEach(c => { keep.add(c.id); c.children.forEach(g => keep.add(g.id)); }); });
  const top = scope.wide === "near" ? (chain[chain.length - 1] || at) : scope.mode === "from" ? (chain[(scope.up || 0) - 1] || at) : (chain[chain.length - 1] || at);
  return buildTree(nodes.filter(n => keep.has(n.id)), top.name);
}

// V0.6.14: « Partager » saves the view, the scope, the orientation and the live state (selection, open branches, filter)

const SHARED_VIEWS = ["list", "graph", "chrono", "radial", "fan", "path"];   // V0.8.44: + Circulaire, Éventail

// V0.8.0: a saved view opened (menu « Vues », or /ysnp/<slug>?view=<id>) mounts the page again on its display
export function PhyloTree(props) {
  return props.shared ? <PhyloTreePage {...props} /> : <PhyloWithViews {...props} />;
}
function PhyloWithViews(props) {
  const { n, ready, error } = useViewRemount();
  return ready ? <>{error && <p className="error container">{error}</p>}<PhyloTreePage key={`${props.slug}#${n}`} {...props} /></> : <div className="center muted">…</div>;
}

function PhyloTreePage({ slug, shared = null }) {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(() => new Set());
  const [sel, setSel] = useState(null);
  const [hidePara, setHidePara] = useState(false);
  // V0.8.133 the FTDNA name of each branch under its YFull name (shown or not)
  const [showFtdna, setShowFtdna] = useState(() => store.get("ysnp.ftdna") !== "0");
  useEffect(() => { store.set("ysnp.ftdna", showFtdna ? "1" : "0"); }, [showFtdna]);
  // V0.7.10: countries of the branches (flags) shown or not; « Pays » filter (ISO code) lighting up the branches found there
  const [showFlags, setShowFlags] = useState(() => store.get("ysnp.flags") !== "0");
  const [country, setCountry] = useState(null);
  useEffect(() => { store.set("ysnp.flags", showFlags ? "1" : "0"); }, [showFlags]);
  const [query, setQuery] = useState("");
  const [view, setView] = useState(() => (VIEWS.some(([v]) => v === store.get("ysnp.view")) ? store.get("ysnp.view") : "list"));
  // V0.6.15: a shared page offers only Liste, Arbre, Chronogramme and Chemin de lignée (plus the view of the link)
  const sharedFirstView = useRef(view);
  const shownViews = shared ? VIEWS.filter(([v]) => SHARED_VIEWS.includes(v) || v === sharedFirstView.current) : VIEWS;   // V0.8.11: the map only on a link shared from the map
  const [focusN, setFocusN] = useState(0);
  const [scope, setScopeRaw] = useState(null);
  const sharedWide = useRef(null);       // V0.6.16: on a shared link, the display never widens beyond this
  const sharedScoped = useRef(false);    // V0.7.6: a shared link limited to a part: no « Racine » (it would show more)
  const setScope = s => { setScopeRaw(s); try { s ? store.set(`ysnp.scope.${slug}`, JSON.stringify(s)) : store.remove(`ysnp.scope.${slug}`); } catch { /* private mode */ } };
  const [sheet, setSheet] = useSheet(sel);       // V0.6.8: card as a bottom panel on phones        // bumped by a search / a link: the graphical views centre on the selection
  useEffect(() => { store.set("ysnp.view", view); }, [view]);
  const cardRef = useRef(null);
  // V0.6.21: enlarging the tree window, as in the family tree (V0.5.5): drag handle for the height (remembered), "Agrandir" = full page width
  const stageRef = useRef(null);
  // V0.7.11: full screen (as in the family tree, V0.5.2): tabs, toolbar, tree and card; native when the browser allows
  // it, a fixed overlay otherwise (iPhone). Échap or the button leaves it.
  const fullRef = useRef(null);
  // V0.7.12: journal of the whole tree (admin, contributors); /ysnp/<slug>?journal=1 opens it (Administration → Phylogénie)
  const [params, setParams] = useSearchParams();
  const [journal, setJournal] = useState(() => params.get("journal") === "1");
  const [ftdnaAt, setFtdnaAt] = useState(null);       // V0.8.137 « 🧭 Balayage FTDNA » of a branch
  const [haplos, setHaplos] = useState(false);       // V0.8.42: every STR haplotype of the tree
  const [classify, setClassify] = useState(false);   // V0.8.10: members imported without a branch
  useEffect(() => { const o = () => setClassify(true); window.addEventListener("ysnp:classify", o); return () => window.removeEventListener("ysnp:classify", o); }, []);
  const closeJournal = () => { setJournal(false); if (params.get("journal")) { params.delete("journal"); setParams(params, { replace: true }); } };
  const [full, setFull] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => window.dispatchEvent(new Event("resize")), 120);
    if (!full) return () => clearTimeout(id);
    const onKey = e => { if (e.key === "Escape" && !document.fullscreenElement) setFull(false); };
    const onFs = () => { if (!document.fullscreenElement) setFull(false); };
    document.addEventListener("keydown", onKey); document.addEventListener("fullscreenchange", onFs);
    document.body.classList.add("no-scroll");
    return () => { clearTimeout(id); document.removeEventListener("keydown", onKey); document.removeEventListener("fullscreenchange", onFs); document.body.classList.remove("no-scroll"); };
  }, [full]);
  const toggleFull = () => {
    if (full) { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); setFull(false); return; }
    setFull(true);
    fullRef.current?.requestFullscreen?.().catch(() => {});   // iPhone: no element full screen → CSS overlay only
  };
  const [treeH, setTreeH] = useState(() => Number(store.get("ysnp.height")) || null);
  const [wide, setWide] = useState(() => store.get("ysnp.wide") === "1");
  useEffect(() => { treeH ? store.set("ysnp.height", String(treeH)) : store.remove("ysnp.height"); }, [treeH]);
  useEffect(() => { store.set("ysnp.wide", wide ? "1" : "0"); }, [wide]);
  useEffect(() => { const id = setTimeout(() => window.dispatchEvent(new Event("resize")), 60); return () => clearTimeout(id); }, [treeH, wide]);
  const treeBox = () => stageRef.current?.querySelector(".viz, .ph-tl-scroll, .ph-tree");
  const clampH = h => Math.round(Math.min(4000, Math.max(240, h)));
  const startResize = e => {
    const box = treeBox();
    if (!box) return;
    e.preventDefault();
    const y0 = e.clientY, h0 = box.getBoundingClientRect().height, handle = e.currentTarget;
    handle.setPointerCapture?.(e.pointerId);
    const move = ev => setTreeH(clampH(h0 + ev.clientY - y0));
    const up = () => { handle.removeEventListener("pointermove", move); handle.removeEventListener("pointerup", up); handle.removeEventListener("pointercancel", up); };
    handle.addEventListener("pointermove", move); handle.addEventListener("pointerup", up); handle.addEventListener("pointercancel", up);
  };
  const keyResize = e => {
    const step = e.shiftKey ? 200 : 60, h = treeH || treeBox()?.getBoundingClientRect().height || 600;
    if (e.key === "ArrowDown") { e.preventDefault(); setTreeH(clampH(h + step)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setTreeH(clampH(h - step)); }
    else if (e.key === "Home" || e.key === "Escape") setTreeH(null);
  };

  const liveReady = useRef(null);       // V0.8.1: slug whose remembered display has been read
  useEffect(() => {
    setData(null); setError(""); liveReady.current = null;
    // V0.8.135 a big tree (the whole YFull tree) comes by window: around ?n= / ?name= of the address, else the branch
    // selected last time in this browser; the server never sends it whole
    const sp0 = new URLSearchParams(window.location.search);
    let last = null;
    try { last = JSON.parse(store.get(`ysnp.live.${slug}`) || "null")?.sel ?? null; } catch { /* ignore */ }
    const at0 = Number(sp0.get("n")) || null, name0 = sp0.get("name");
    const q0 = shared ? "" : at0 ? `?n=${at0}` : name0 ? `?name=${encodeURIComponent(name0)}` : Number(last) ? `?n=${Number(last)}` : "";
    (shared?.viaPublic ? Promise.resolve(shared.data) : api(`/api/phylo/trees/${encodeURIComponent(slug)}${q0}`)).then(d => {   // V0.6.14 public link: its own data
      setData(d);
      const { byId, root } = buildTree(d.nodes, d.tree.root);
      setOpen(new Set([...byId.values()].filter(n => (d.window ? n.children.length > 0 : n.depth < 3)).map(n => n.id)));
      setSel(d.window ? d.window.at : root?.id ?? null);
      if (d.window) { setScopeRaw(null); setFocusN(n => n + 1); liveReady.current = slug; return; }
      let saved = null;
      try { saved = JSON.parse(store.get(`ysnp.scope.${slug}`) || "null"); } catch { /* ignore */ }
      if (saved && byId.has(saved.id) && ["from", "to"].includes(saved.mode)) { setScopeRaw(saved); setSel(saved.id); sharedWide.current = saved.wide || null; sharedScoped.current = !!shared; } else setScopeRaw(null);
      // selection, open branches and filter as they were left (V0.8.1: remembered in this browser, like the family trees),
      // as they were shared, or as a saved view keeps them; the graphical views centre on the selection
      let live = null;
      try { live = JSON.parse(store.get(`ysnp.live.${slug}`) || "null"); } catch { /* ignore */ }
      if (live) {
        if (Array.isArray(live.open)) setOpen(new Set(live.open.filter(id => byId.has(id))));
        if (byId.has(live.sel)) setSel(live.sel);
        setHidePara(!!live.hidePara);
        setCountry(typeof live.country === "string" && /^[A-Z]{2}$/.test(live.country) ? live.country : null);
        if (typeof live.flags === "boolean") setShowFlags(live.flags);
        setFocusN(n => n + 1);
      }
      // V0.8.39 ?n=<branch>: a link from the Library (haplogroups of a tribe) opens that branch
      const want = Number(new URLSearchParams(window.location.search).get("n"));
      if (!shared && byId.has(want)) {
        setOpen(o => { const next = new Set(o); for (let p = byId.get(want); p; p = byId.get(p.parentId)) next.add(p.id); return next; });
        setSel(want); setFocusN(n => n + 1);
      }
      liveReady.current = slug;
    }).catch(e => setError(e.message));
  }, [slug]);
  // V0.8.1: the display is remembered as it changes (nothing is written before it has been read back)
  useEffect(() => {
    if (!data || liveReady.current !== slug) return;
    saveJson(`ysnp.live.${slug}`, { sel, open: [...open], hidePara, country, flags: showFlags });
  }, [sel, open, hidePara, country, showFlags, data, slug]);

  // « Partager » / « Vues »: the display of this tree as it is now (the live state written first)
  const liveState = () => { store.set(`ysnp.live.${slug}`, JSON.stringify({ sel, open: [...open], hidePara, country, flags: showFlags })); return { store: snapshot([], ysnpKeys(slug)) }; };
  const tree = useMemo(() => (data ? buildTree(data.nodes, data.tree.root) : null), [data]);
  const tv = useMemo(() => (tree ? scoped(tree, data.nodes, scope) : null), [tree, scope]);   // eslint-disable-line react-hooks/exhaustive-deps
  // V0.8.135 a big tree: only a window is in the browser, the search runs on the server
  const big = !!data?.window;
  const local = useMemo(() => (big ? null : findBranches(tree, query)), [tree, query, big]);   // V0.8.106 lib/snpFind.js
  const [remote, setRemote] = useState({ results: [], more: 0 });
  useEffect(() => {
    if (!big || snpKey(query).length < 2) { setRemote({ results: [], more: 0 }); return; }
    let live = true;
    const id = setTimeout(() => api(`/api/phylo/trees/${encodeURIComponent(slug)}/find?q=${encodeURIComponent(query)}`).then(r => live && setRemote(r)).catch(() => {}), 250);
    return () => { live = false; clearTimeout(id); };
  }, [big, query, slug]);
  const found = local || remote;
  // V0.8.125: countries of the STR kits under each branch (same numbers as the STR synthesis by branch), off by default,
  // only for users with STR rights and never on a shared view
  const mods = useModules();
  const strOk = !shared && !!mods?.str;
  const [showStr, setShowStr] = useState(() => store.get("ysnp.strflags") === "1");
  useEffect(() => { store.set("ysnp.strflags", showStr ? "1" : "0"); }, [showStr]);
  const [strCc, setStrCc] = useState(null);
  useEffect(() => {
    if (!strOk || !showStr) { setStrCc(null); return; }
    let live = true;
    api(`/api/phylo/haplotypes/by-branch?on=${encodeURIComponent(slug)}&countries=1`)
      .then(r => live && setStrCc(new Map(r.tree?.slug === slug ? (r.nodes || []).map(x => [x.id, x.countries || []]) : [])))
      .catch(() => live && setStrCc(new Map()));
    return () => { live = false; };
  }, [strOk, showStr, slug]);
  const flags0 = useFlagsValue(tree, showFlags, country, strOk && showStr ? strCc : null);
  // V0.8.137: rings of the FTDNA scan (found at FTDNA / known by the tree only / not swept yet), editors only, off by default
  const fxOk = !shared && !!data?.canEdit;   // V0.8.141 on the FTDNA tree too: its comparison with the whole YFull tree
  const fxYf = !!data?.tree?.ftdna;
  const [showFx, setShowFx] = useState(() => store.get("ysnp.ftdnamarks") === "1");
  useEffect(() => { store.set("ysnp.ftdnamarks", showFx ? "1" : "0"); }, [showFx]);
  const [fx, setFx] = useState(null);
  const [fxN, setFxN] = useState(0);
  useEffect(() => {
    if (!fxOk || !showFx || !data) { setFx(null); return; }
    let live = true;
    const ids = data.window ? `&ids=${data.nodes.map(n => n.id).join(",")}` : "";
    api(`/api/phylo/ftdna/marks?tree=${encodeURIComponent(slug)}${ids}`).then(r => live && setFx(r)).catch(() => live && setFx({ any: false, marks: {} }));
    return () => { live = false; };
  }, [fxOk, showFx, data, slug, fxN]);
  const flags = useMemo(() => (fx?.any ? { ...flags0, mark: id => [flags0.mark(id), fx.marks[id] && `fx-${fx.marks[id]}`].filter(Boolean).join(" ") } : flags0), [flags0, fx]);

  if (error) return <section className="container page"><p className="kicker">{t("Phylogénie Y-SNP")}</p><p className="error">{error}</p></section>;
  if (!data || !tree) return <div className="center muted">{t("Chargement…")}</div>;
  const info = data.tree, node = sel != null ? tree.byId.get(sel) : null;
  const rtl = i18n.dir() === "rtl";

  // V0.8.135 a big tree: another window (a branch, its ancestors and its sub-branches, loaded from the server)
  const goTo = (id, keepSel = null) => api(`/api/phylo/trees/${encodeURIComponent(slug)}${id ? `?n=${id}` : ""}`).then(d => {
    setData(d); setScopeRaw(null); setQuery("");
    const b = buildTree(d.nodes, d.tree.root);
    setOpen(new Set([...b.byId.values()].filter(n => n.children.length > 0).map(n => n.id)));
    setSel(keepSel != null && b.byId.has(keepSel) ? keepSel : d.window?.at ?? null); setFocusN(n => n + 1);
    const p = new URLSearchParams(window.location.search);
    p.delete("name"); if (d.window?.at) p.set("n", d.window.at); else p.delete("n");
    setParams(p, { replace: true });
  }).catch(e => setError(e.message));
  const cut = n => big && (n.kids || 0) > n.children.length;     // sub-branches outside the window
  const focus = id => {
    if (big && !tree.byId.has(id)) { goTo(id); return; }
    if (scope && !tv.byId.has(id)) setScope(null);           // a branch outside the part shown: back to the whole tree
    const next = new Set(open);
    for (let p = tree.byId.get(tree.byId.get(id).parentId); p; p = tree.byId.get(p.parentId)) next.add(p.id);
    setOpen(next); setSel(id); setQuery(""); setFocusN(n => n + 1); setSheet("half"); revealAboveSheet(".ysnp-layout");
    setTimeout(() => {
      document.getElementById(`ph-${id}`)?.scrollIntoView({ block: "nearest" });
    }, 50);
  };
  // V0.6.9: after an admin change, reload the tree and keep the opened branches; select (and reveal) a branch
  const reload = selectId => api(`/api/phylo/trees/${encodeURIComponent(slug)}${big ? `?n=${data.window.at}` : ""}`).then(d => {
    setData(d);
    const b = buildTree(d.nodes, d.tree.root), next = new Set(open);
    const target = selectId != null && b.byId.get(selectId) ? selectId : sel != null && b.byId.get(sel) ? sel : b.root?.id ?? null;
    for (let p = target != null ? b.byId.get(b.byId.get(target).parentId) : null; p; p = b.byId.get(p.parentId)) next.add(p.id);
    setOpen(next); setSel(target);
  }).catch(e => setError(e.message));
  // V0.7.10: choosing a country opens the path to every branch found there
  const pickCountry = code => {
    setCountry(code);
    if (!code) return;
    const next = new Set(open);
    for (const n of tree.byId.values()) if ((n.countries || []).some(c => c.code === code) || flags.str(n.id)?.own.has(code))
      for (let p = tree.byId.get(n.parentId); p; p = tree.byId.get(p.parentId)) next.add(p.id);
    setOpen(next);
  };
  const toggle = id => { const x = tree.byId.get(id); if (x && cut(x)) { goTo(id); return; } const next = new Set(open); next.has(id) ? next.delete(id) : next.add(id); setOpen(next); };
  // V0.7.6 « Racine »: the whole tree, only the root and its direct sub-branches open, the root selected and centred
  const goRoot = () => {
    if (big) { goTo(null); return; }
    const r = tree.root;
    setScope(null); setQuery("");
    setOpen(new Set([r.id])); setSel(r.id); setFocusN(n => n + 1);
    setTimeout(() => document.getElementById(`ph-${r.id}`)?.scrollIntoView({ block: "nearest" }), 80);
  };
  const all = on => setOpen(on ? new Set([...tv.byId.values()].filter(n => n.children.length).map(n => n.id)) : new Set([tv.root.id]));
  const scopeAt = scope && tree.byId.get(scope.id);
  const chainOf = n => { const c = []; for (let p = tree.byId.get(n.parentId); p; p = tree.byId.get(p.parentId)) c.push(p); return c; };
  const upMax = scopeAt && scope.mode === "from" ? chainOf(scopeAt).length : 0;
  const applyScope = s => {
    setScope(s);
    if (!s) return;
    const at = tree.byId.get(s.id), next = new Set(open);
    chainOf(at).forEach(a => next.add(a.id));
    next.add(at.id);
    if (s.mode === "from") { const walk = (n, d) => { if (d > 1) return; next.add(n.id); n.children.forEach(c => walk(c, d + 1)); }; walk(at, 0); }
    if (s.wide === "near") chainOf(at).forEach(a => a.children.forEach(c => next.add(c.id)));   // sister branches open (their sub-branches shown)
    setOpen(next); setSel(s.id); setFocusN(n => n + 1);
  };
  const stats = big ? { nodes: data.window.size, snps: data.window.snps } : { nodes: data.nodes.length, snps: data.nodes.reduce((a, n) => a + n.snps.length, 0) };

  const rows = [];
  const walk = n => {
    if (hidePara && n.paragroup) return;
    rows.push(n);
    if (open.has(n.id)) n.children.forEach(walk);
  };
  if (tv.root) walk(tv.root);

  // V0.8.44: on a shared link, the tabs are in the bar of the share (except in full screen)
  const viewTabs = (
    <div className="tree-views" role="tablist" aria-label={t("Affichage")}>
      {shownViews.map(([v, label]) => <button key={v} role="tab" aria-selected={view === v} className={view === v ? "tab active" : "tab"} onClick={() => setView(v)}>{t(label)}</button>)}
      <HelpLink topic="ysnp-vues" section={{ list: 1, graph: 2, timeline: 3, chrono: 7, phylo: 8, radial: 9, path: 10 }[view] ?? 0} label={t("Aide sur cette vue")} />
    </div>
  );
  return (
    <section className={["container page ysnp", shared && "shared-lite", shared && !full && "views-in-bar", wide && !shared && "tree-wide"].filter(Boolean).join(" ")}>
      <div className="ysnp-head">
        <div>
          <p className="kicker">{t("Phylogénie Y-SNP")}</p>
          <h1><bdi dir="ltr">{info.root}</bdi></h1>
          <p className="muted small">
            {info.upstream && <>{t("Sous-branche de")} <bdi dir="ltr">{info.upstream}</bdi> · </>}
            {t("{{nodes}} branches · {{snps}} SNP", { nodes: nf(stats.nodes), snps: nf(stats.snps) })}
          </p>
        </div>
      </div>

      {shared && <SharedBar share={shared} title={info.root} map={view === "map"} views={full ? null : viewTabs} onExport={view === "map" ? null : format => {
        // V0.6.14: image of the shared display; the list (no drawing) shows the "Arbre" view first
        const file = `${fileSafe(info.root)}-${fileSafe(shared.label) || "partage"}.${format}`;
        const box = () => document.querySelector(".ysnp-layout");
        const title = t("Arbre Y-SNP de {{name}}", { name: tv?.root?.name || info.root });
        if (exportStage(box(), file, format, title)) return;
        setView("graph");
        return new Promise(done => setTimeout(() => { exportStage(box(), file, format, title); done(); }, 1500));
      }} />}

      <div ref={fullRef} className={["ph-full", full && "full"].filter(Boolean).join(" ")}>
      {(!shared || full) && viewTabs}

      <div className="tree-toolbar card">
        <div className="tree-search">
          <input className="search" dir="ltr" placeholder={t("Rechercher une branche ou un SNP (ex. L192, FGC30642)…")} value={query}
                 onChange={e => setQuery(e.target.value)} aria-label={t("Rechercher une branche ou un SNP")}
                 onKeyDown={e => { if (e.key === "Enter" && found.results.length) { e.preventDefault(); focus(found.results[0].n.id); } }} />
          <BranchResults query={query} found={found} onPick={n => focus(n.id)} />
        </div>
        <div className="actions">
          {data.canEdit && !shared && data.unassigned > 0 && <button className="btn btn-ghost btn-sm cls-btn" onClick={() => setClassify(true)}
            title={t("Membres importés sans branche")}>📥 <span className="btn-label">{t("À classer")}</span> <span className="ph-badge">{data.unassigned}</span></button>}
          {data.canEdit && !shared && <button className="btn btn-ghost btn-sm hp-btn" onClick={() => setHaplos(true)}
            title={t("Tous les haplotypes STR de cet arbre, avec leur haplogroupe")}>🧬 <span className="btn-label">{t("Haplotypes")}</span></button>}
          {data.canEdit && !shared && <button className="btn btn-ghost btn-sm jr-btn" onClick={() => setJournal(true)} aria-pressed={journal}
            title={t("Toutes les modifications de cet arbre")}>🕘 <span className="btn-label">{t("Journal")}</span></button>}
          {(view !== "path" || full) && <button className="btn btn-ghost btn-sm full-btn ph-full-btn" onClick={toggleFull} aria-pressed={full}
            title={full ? t("Quitter le plein écran") : t("Plein écran")}>{full ? "⤡" : "⛶"} <span className="btn-label">{full ? t("Quitter le plein écran") : t("Plein écran")}</span></button>}
          {view !== "path" && !sharedScoped.current && <button className="btn btn-ghost btn-sm root-btn" onClick={goRoot}
            title={t("Revenir à la racine : arbre entier, la racine et ses sous-branches directes")}>⤒ {t("Racine")}</button>}
          <button className="btn btn-ghost btn-sm" onClick={() => all(true)}>{t("Tout déplier")}</button>
          <button className="btn btn-ghost btn-sm" onClick={() => all(false)}>{t("Tout replier")}</button>
          {!shared && !full && <button className="btn btn-ghost btn-sm wide-btn hide-mobile" onClick={() => setWide(w => !w)} aria-pressed={wide}
            title={wide ? t("Revenir à la largeur normale") : t("Afficher l’arbre sur toute la largeur de la fenêtre")}>
            {wide ? "⇥⇤" : "⇤⇥"} {wide ? t("Réduire") : t("Agrandir")}</button>}
        </div>
        <label className="check small"><input type="checkbox" checked={hidePara} onChange={e => setHidePara(e.target.checked)} /> {t("Masquer les paragroupes *")}</label>
        <label className="check small" title={t("Nom de la même branche chez FTDNA (un autre SNP équivalent), sous le nom YFull")}><input type="checkbox" checked={showFtdna} onChange={e => setShowFtdna(e.target.checked)} /> {t("Noms FTDNA")}</label>
        {strOk && <label className="check small ph-strflags" title={t("Drapeaux des pays des kits STR placés dans chaque branche (sous-branches comprises), avec le nombre de kits et le %")}>
          <input type="checkbox" checked={showStr} onChange={e => setShowStr(e.target.checked)} /> 🧬 {t("Pays des kits STR")}
          {showStr && strCc && !strCc.size && <span className="muted"> — {t("aucun kit STR placé dans cet arbre")}</span>}</label>}
        {fxOk && <label className="check small ph-fxmarks" title={t("Couleur des branches d’après le balayage FTDNA : retrouvées chez FTDNA, connues de l’arbre seulement, pas encore balayées")}>
          <input type="checkbox" checked={showFx} onChange={e => setShowFx(e.target.checked)} /> {fxYf ? <>⇄ {t("Comparaison avec YFull")}</> : <>🧭 {t("Balayage FTDNA")}</>}
          {showFx && fx && (fx.any ? <span className="fx-legend-inline"> <span className="fx-key fx-same" aria-hidden="true" />{t("retrouvée")} <span className="fx-key fx-only" aria-hidden="true" />{t("arbre seulement")} <span className="fx-key fx-todo" aria-hidden="true" />{t("non balayée")}</span>
                                    : <span className="muted"> — {fxYf ? t("aucune comparaison avec YFull pour cet arbre") : t("aucun balayage FTDNA pour cet arbre")}</span>)}</label>}
        {flags.any && <>
          {flags.pub && <label className="check small"><input type="checkbox" checked={showFlags} onChange={e => setShowFlags(e.target.checked)} /> {t("Afficher les pays")}</label>}
          {country
            ? <span className="country-filter on" role="status">
                <img src={flagUrl(country)} alt="" className="flag" /> <b>{countryName(country, locale())}</b>
                <span className="muted small">{t("{{n}} branche(s)", { n: flags.hits.size })}</span>
                <button type="button" className="link-btn" onClick={() => setCountry(null)} aria-label={t("Enlever le filtre par pays")} title={t("Enlever le filtre par pays")}>✕</button>
              </span>
            : <CountryPicker className="country-filter" keepOpen={false} onPick={pickCountry} placeholder={t("Pays…")} label={t("Mettre en lumière les branches trouvées dans un pays")} />}
        </>}
        {!shared?.viaPublic && !big && <ShareButton kind="phylo" target={slug} defaultLabel={view === "map" ? t("{{name}} — carte des membres", { name: (node || tv.root).name }) : node ? node.name : ""}
          getState={liveState} note={view === "map" ? t("Carte : un lien privé montre à chaque personne connectée les membres qu’elle a le droit de voir. Un lien public (administrateur) ne montre que les membres dont la visibilité est « Public », comptés par ville et par branche, sans nom, kit, point exact ni STR, et les récits publiés sur le site public.") : null} />}
        {!shared && !big && <SavedViewsButton kind="phylo" target={slug} defaultName={node ? node.name : ""}
          getState={liveState} />}
      </div>

      {big && (
        <div className="scope-bar ph-window" role="status">
          <span>🔭 {t("Fenêtre")} : <bdi dir="ltr"><b>{tree.byId.get(data.window.at)?.name}</b></bdi>
            {" · "}{t("{{n}} branches affichées sur {{total}}", { n: nf(data.nodes.length), total: nf(data.window.size) })}</span>
          <span className="muted small">{t("Arbre trop grand pour être affiché en entier : on le parcourt branche par branche (▸ ou +n charge les sous-branches ; la recherche trouve toute branche ou tout SNP).")}</span>
        </div>
      )}
      {scopeAt && (
        <div className="scope-bar" role="status">
          <span>{scope.mode === "from" ? "↧ " : "↥ "}{scope.mode === "from" ? t("Sous-branches de") : t("Chemin jusqu’à")} <bdi dir="ltr"><b>{scopeAt.name}</b></bdi>
            {" · "}{t("{{n}} branches", { n: nf(tv.byId.size) })}{scope.up > 0 && <> · {t("{{n}} niveau(x) au-dessus", { n: scope.up })}</>}</span>
          <ScopeWiden value={scope.wide} onChange={w => applyScope({ ...scope, wide: w })} kind="phylo"
                      shared={shared && { wide: sharedWide.current, signedIn: shared.signedIn }} appLink={shared && !shared.viaPublic ? `/ysnp/${encodeURIComponent(slug)}` : null} />
          {scope.mode === "from" && !shared && !scope.wide && <>
            <button className="btn btn-ghost btn-sm" onClick={() => applyScope({ ...scope, up: (scope.up || 0) + 1 })} disabled={(scope.up || 0) >= upMax}
                    title={t("Afficher la branche parente de la branche du haut")}>↥ {t("+1 niveau au-dessus")}</button>
            {scope.up > 0 && <button className="btn btn-ghost btn-sm" onClick={() => applyScope({ ...scope, up: scope.up - 1 })} title={t("Retirer le niveau du haut")}>↧ {t("Retirer")}</button>}
          </>}
          {!shared && <button className="btn btn-ghost btn-sm scope-close" onClick={() => setScope(null)} title={t("Enlever la limite « À partir de / Jusqu’à »")} aria-label={t("Enlever la limite « À partir de / Jusqu’à »")}>✕</button>}
        </div>
      )}

      <FlagsCtx.Provider value={flags}>
      <div className={["tree-layout ysnp-layout", country && "c-filtered"].filter(Boolean).join(" ")}>
        <div ref={stageRef} className={["ph-stage", treeH && !shared && view !== "path" && "sized"].filter(Boolean).join(" ")}
             style={treeH && !shared && view !== "path" ? { "--tree-h": `${treeH}px` } : undefined}>
        {view === "graph" && <PhyloGraph key={scope ? `${scope.mode}-${scope.id}-${scope.up || 0}-${scope.wide || ""}` : "all"} tree={tv} open={open} toggle={toggle} sel={sel} onSelect={id => { setSel(id); setSheet("half"); if (window.matchMedia("(max-width: 900px)").matches) { revealAboveSheet(".ysnp-layout"); setFocusN(n => n + 1); } }} focusN={focusN} hidePara={hidePara} info={info} />}
        {(view === "chrono" || view === "phylo") && <PhyloElbow key={view + (scope ? `-${scope.mode}-${scope.id}-${scope.up || 0}-${scope.wide || ""}` : "")} mode={view} tree={tv} open={open} toggle={toggle} sel={sel} onSelect={id => { setSel(id); setSheet("half"); }} focusN={focusN} hidePara={hidePara} info={info} />}
        {view === "radial" && <PhyloRadial key={scope ? `${scope.mode}-${scope.id}-${scope.up || 0}-${scope.wide || ""}` : "all"} tree={tv} open={open} toggle={toggle} sel={sel} onSelect={id => { setSel(id); setSheet("half"); }} focusN={focusN} hidePara={hidePara} info={info} />}
        {view === "map" && <Suspense fallback={<p className="muted">…</p>}><PhyloMap tree={tv} sel={sel} slug={slug} admin={data.admin && !shared}
          pub={shared?.viaPublic ? shared.data.publicMap || { places: [], stories: [] } : null} canEdit={data.canEdit && !shared} onReload={() => reload(sel)} onSelect={id => { setSel(id); setSheet("half"); }} /></Suspense>}
        {view === "fan" && <PhyloFan tree={tv} slug={slug} sel={sel} onSelect={id => { setSel(id); setSheet("half"); }} focusN={focusN} hidePara={hidePara} />}
        {view === "path" && <PhyloLadder tree={tree} sel={sel} onSelect={id => { setSel(id); setSheet("half"); }} />}
        {view === "timeline" && <PhyloTimeline tree={tv} rows={rows} open={open} toggle={toggle} sel={sel} onSelect={id => { setSel(id); setSheet("half"); }} focusN={focusN} />}
        {view === "list" && <div className="card ph-tree" role="tree" aria-label={info.root}>
          {rows.map(n => (
            <div key={n.id} id={`ph-${n.id}`} role="treeitem" aria-expanded={n.children.length ? open.has(n.id) : cut(n) ? false : undefined} aria-selected={sel === n.id}
                 className={["ph-row", sel === n.id && "sel", n.paragroup && "para", !n.inSource && "gone", flags.mark(n.id)].filter(Boolean).join(" ")}
                 style={{ paddingInlineStart: `${0.4 + n.depth * 1.1}rem` }}>
              {cut(n) && !n.children.length
                ? <button className="ph-tog ph-load" onClick={() => goTo(n.id)} aria-label={t("Afficher ses sous-branches")}>{rtl ? "◂" : "▸"}</button>
                : n.children.length > 0
                ? <button className="ph-tog" onClick={() => toggle(n.id)} aria-label={open.has(n.id) ? t("Replier") : t("Déplier")}>{open.has(n.id) ? "▾" : rtl ? "◂" : "▸"}</button>
                : <span className="ph-tog" aria-hidden="true">·</span>}
              <button className="ph-name" onClick={() => focus(n.id)}>
                <bdi dir="ltr">{n.name}</bdi>
                {showFtdna && n.ftdna && <small className={n.ftdna.auto ? "ph-ftdna-name auto" : "ph-ftdna-name"} title={n.ftdna.auto ? t("Nom FTDNA déduit des haplogroupes écrits de {{n}} kit(s)", { n: n.ftdna.n }) : t("Nom FTDNA")}>FTDNA <bdi dir="ltr">{n.ftdna.name}</bdi></small>}
                <span className="ph-meta">{[n.snps.length > 0 && t("{{n}} SNP", { n: n.snps.length }), n.tmrca > 0 && t("≈ {{n}} ans", { n: nf(ROUND(n.tmrca)) })]
                  .filter(Boolean).map((x, i) => <span key={i}>{i > 0 && " · "}<bdi>{x}</bdi></span>)}</span>
                {flags.show && <FlagStack items={flags.of(n.id, !open.has(n.id) || !n.children.length)} max={flags.max} size={flags.phone ? 14 : 18} />}
              </button>
              {cut(n) && <button type="button" className="ph-more" onClick={() => goTo(n.id)}
                title={t("{{n}} sous-branche(s) hors de la fenêtre : afficher cette branche et ses sous-branches", { n: nf(n.kids - n.children.length) })}>+{nf(n.kids - n.children.length)}</button>}
            </div>
          ))}
        </div>}
        {!shared && !full && view !== "path" && (
          <div className="tree-resize-row">
            <div className="tree-resize" role="separator" aria-orientation="horizontal" tabIndex={0}
                 aria-label={t("Hauteur de l’arbre : tirer vers le bas pour agrandir")} title={t("Tirer pour changer la hauteur · double-clic : taille par défaut")}
                 onPointerDown={startResize} onKeyDown={keyResize} onDoubleClick={() => setTreeH(null)}>
              <span aria-hidden="true" />
            </div>
            {treeH && <button className="btn btn-ghost btn-sm" onClick={() => setTreeH(null)}>{t("Hauteur par défaut")}</button>}
          </div>
        )}
        </div>
        {!shared && <div ref={cardRef} className={`ph-side sheet sheet-${node ? sheet : "closed"}`}>{node && <SheetBar state={sheet} setState={setSheet} title={node.name} />}
          {node && <div className="scope-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => applyScope({ mode: "from", id: node.id })} disabled={!node.children.length}
                    title={t("Afficher cette branche et toutes ses sous-branches")}>↧ {t("À partir de cette branche")}</button>
            <button className="btn btn-ghost btn-sm" onClick={() => applyScope({ mode: "to", id: node.id })} disabled={node.parentId == null || !tree.byId.get(node.parentId)}
                    title={t("Afficher le chemin depuis la racine jusqu’à cette branche")}>↥ {t("Jusqu’à cette branche")}</button>
            <HelpLink topic="ysnp-vues" section={6} />
          </div>}
          {node ? <NodeCard node={node} shared={!!shared} tree={tree} info={info} big={big} goTo={goTo} cut={cut(node)} fullTree={shared ? null : data.fullTree} onCountry={pickCountry} strCc={flags.strOn ? flags.str(node.id) : null} admin={data.admin && !shared} canEdit={data.canEdit && !shared} focus={focus} onReload={reload}
                                              onFtdna={() => setFtdnaAt(node)} fxYf={!!data.tree.ftdna} onNotes={notes => setData({ ...data, nodes: data.nodes.map(x => (x.id === node.id ? { ...x, notes } : x)) })} />
                                  : <div className="card muted">{t("Cliquez sur une branche pour voir sa fiche.")}</div>}</div>}
      </div>
      </FlagsCtx.Provider>
      {haplos && data.canEdit && !shared && <Haplotypes slug={slug} tree={tree} onClose={() => setHaplos(false)} />}
      {classify && data.canEdit && !shared && <Classify slug={slug} tree={tree} onClose={() => setClassify(false)} onReload={() => reload(sel)} />}
      {ftdnaAt && data.canEdit && !shared && <FtdnaScan slug={slug} node={ftdnaAt} admin={data.admin} yf={!!data.tree.ftdna} onClose={() => { setFtdnaAt(null); setFxN(n => n + 1); }}
        onFocus={id => { setFtdnaAt(null); focus(id); }} onReload={() => { reload(sel); setFxN(n => n + 1); }} />}
      {journal && data.canEdit && !shared && <ChangeJournal kind="phylo" url={`/api/phylo/trees/${encodeURIComponent(slug)}/log`} title={info.root} admin={data.admin}
        onClose={closeJournal} onOpen={r => { if (tree.byId.has(r.nodeId)) { closeJournal(); focus(r.nodeId); } }} onChanged={id => reload(id ?? sel)} />}
      </div>

      <Attribution info={info} flags={flags.any} />
    </section>
  );
}

function Age({ label, v, low, high }) {
  const { t } = useTranslation();
  if (!(v > 0)) return <div className="ph-age"><span className="muted small">{label}</span><span>—</span></div>;
  const year = 1950 - v, y = Math.abs(ROUND(year));
  return (
    <div className="ph-age">
      <span className="muted small">{label}</span>
      <span><strong>{t("≈ {{n}} ans", { n: nf(v) })}</strong>{low > 0 && high > 0 && <span className="muted small"> ({nf(low)} – {nf(high)})</span>}</span>
      <span className="muted small">{year < 0 ? t("vers {{y}} av. J.-C.", { y: nf(y) }) : t("vers {{y}} apr. J.-C.", { y: nf(y) })}</span>
    </div>
  );
}

function NodeCard({ node, shared, tree, info, big, goTo, cut, fullTree, onCountry, strCc, admin, canEdit, focus, onNotes, onReload, onFtdna, fxYf }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [allSnps, setAllSnps] = useState(false);
  useEffect(() => setAllSnps(false), [node.id]);
  // V0.8.106: SNPs of this branch also recorded as recurrent on other branches (name → those branches)
  const alsoOn = useMemo(() => {
    const m = new Map();
    for (const x of tree.byId.values()) for (const r of x.recurrent || []) { const k = snpKey(r.name); m.set(k, [...(m.get(k) || []), x]); }
    return m;
  }, [tree]);
  const path = [];
  for (let p = node; p; p = tree.byId.get(p.parentId)) path.unshift(p);
  const parent = tree.byId.get(node.parentId);
  const snps = allSnps ? node.snps : node.snps.slice(0, 40);
  const yfull = node.sources.find(s => s.source === "yfull");
  return (
    <div className="card ph-card">
      <h2><bdi dir="ltr">{node.name}</bdi> {node.paragroup && <><span className="site-tag">{t("Paragroupe")}</span><HelpLink topic="ysnp-comprendre" section={2} /></>}
        {canEdit && node.manual && <span className="ph-badge">{node.split ? t("issue d’un découpage") : node.inserted ? t("branche parente insérée") : t("ajout manuel")}</span>}
        {canEdit && node.manualParent && <span className="ph-badge">{t("déplacée à la main")}</span>}</h2>
      {node.ftdna && <p className="ph-ftdna-line small">{t("Nom FTDNA :")} <bdi dir="ltr">{node.ftdna.name}</bdi>{node.ftdna.auto && <span className="muted"> — {t("déduit des haplogroupes écrits de {{n}} kit(s)", { n: node.ftdna.n })}</span>}</p>}
      {canEdit && !node.paragroup && onFtdna && <p className="small ph-fx-open"><button type="button" className="link-btn" onClick={onFtdna}
        title={fxYf ? t("Comparer cette branche et ses sous-branches avec l’arbre YFull complet : branches que YFull connaît et que FTDNA n’a pas") : t("Comparer cette branche et ses sous-branches avec l’arbre de FamilyTreeDNA")}>
        {fxYf ? <>⇄ {t("Comparer avec YFull")}</> : <>🧭 {t("Balayage FTDNA")}</>}</button></p>}
      {node.sourceName && node.sourceName !== node.name && <p className="muted small">{t("Nom dans la source (YFull) :")} <bdi dir="ltr">{node.sourceName}</bdi></p>}
      <p className="ph-path small">
        {info.upstream && <><bdi dir="ltr" className="muted">{info.upstream}</bdi> › </>}
        {path.map((p, i) => <span key={p.id}>{i > 0 && " › "}{p.id === node.id ? <bdi dir="ltr">{p.name}</bdi> : <button className="link-btn" onClick={() => focus(p.id)}><bdi dir="ltr">{p.name}</bdi></button>}</span>)}
      </p>
      {(big && (cut || node.children.length > 0)) && <p className="ph-win-acts"><button type="button" className="btn btn-ghost btn-sm ph-open-win" onClick={() => goTo(node.id)}>🔭 {t("Afficher cette branche et ses sous-branches")}</button>
        {node.kids > 0 && <span className="muted small"> · {t("{{n}} sous-branche(s) directe(s)", { n: nf(node.kids) })}{node.below > 0 && <> · {t("{{n}} en tout", { n: nf(node.below) })}</>}</span>}</p>}
      {fullTree && !big && <p className="small ph-in-full"><Link className="link-btn" to={`/ysnp/${encodeURIComponent(fullTree)}?name=${encodeURIComponent(node.sourceName || node.name)}`}>🌍 {t("Voir dans YFull complet")}</Link></p>}
      {node.paragroup && parent && <p className="muted small">{t("Paragroupe : lignées rattachées à {{parent}} mais à aucune de ses sous-branches connues.", { parent: parent.name })}</p>}
      {!node.inSource && !node.manual && <p className="warn">{t("Cette branche n’est plus dans la dernière version importée de la source (conservée ici).")}</p>}

      <div className="ph-ages" title={t("Années avant le présent (1950), estimation YFull avec intervalle de confiance à 95 %")}>
        <Age label={t("Formation")} v={node.formed} low={node.formedLow} high={node.formedHigh} />
        <Age label={t("Ancêtre commun (TMRCA)")} v={node.tmrca} low={node.tmrcaLow} high={node.tmrcaHigh} />
      </div>
      {!shared && <TribesOf nodeId={node.id} />}
      {!shared && <StoriesOf kind="branch" refId={node.id} />}
      {!shared && <ArticlesOf kind="branch" refId={node.id} />}

      <CountriesBlock node={node} canEdit={canEdit} onReload={onReload} onFilter={onCountry} />
      {!shared && strCc && <StrCountries node={node} data={strCc} onOpen={(n, cc) => navigate(`/haplotypes?haplo=${encodeURIComponent(n.name)}&country=${cc}`)} />}

      <h3>{t("SNP")} <small className="muted">{node.snpTotal ?? node.snps.length}</small><HelpLink topic="ysnp-comprendre" section={1} /></h3>
      {node.snps.length === 0 ? <p className="muted small">{t("Aucun SNP propre (paragroupe).")}</p> : (
        <>
          <ul className="ph-snps" dir="ltr">{snps.map(s => <li key={s.name} title={s.aliases.length ? `${t("Alias")} : ${s.aliases.join(", ")}` : undefined}>{s.name}{s.aliases.length > 0 && <span className="muted"> / {s.aliases.join(" / ")}</span>}
            {canEdit && s.moved && <span className="ph-badge" title={t("SNP de la source déplacé par un découpage ou une insertion (conservé lors des imports)")}>{t("découpage")}</span>}
            {canEdit && s.manual && <><span className="ph-badge" title={t("ajouté à la main")}>{t("main")}</span><button className="link-btn danger ph-snp-x" onClick={() => removeSnp(s, t, onReload, node.id)} aria-label={t("Retirer le SNP {{name}} ajouté à la main ?", { name: s.name })}>✕</button></>}
            {(alsoOn.get(snpKey(s.name)) || []).map(x => <button key={x.id} type="button" className="ph-badge ph-rec link-btn" onClick={() => focus(x.id)} title={t("Mutation apparue aussi dans une autre lignée")}>↻ {t("aussi sur")} {x.name}</button>)}</li>)}</ul>
          {node.snps.length > 40 && <button className="link-btn" onClick={() => setAllSnps(!allSnps)}>{allSnps ? t("Afficher moins") : t("Afficher les {{n}} SNP", { n: node.snps.length })}</button>}
          {node.snpTotal > node.snps.length && allSnps && <p className="muted small">{t("… et {{n}} autre(s) SNP, sur la fiche YFull de la branche", { n: nf(node.snpTotal - node.snps.length) })}</p>}
        </>
      )}
      {(node.recurrent || []).length > 0 && <>
        <h4 className="ph-rec-title">↻ {t("SNP récurrents")} <small className="muted">{node.recurrent.length}</small></h4>
        <p className="muted small">{t("Même mutation apparue aussi dans une autre lignée : le SNP appartient à une autre branche et est aussi présent ici.")}</p>
        <ul className="ph-snps" dir="ltr">{node.recurrent.map(s => {
          const home = snpOwners(tree, [s.name]).find(o => !o.recurrent);
          return <li key={s.id}>{s.name}{s.aliases.length > 0 && <span className="muted"> / {s.aliases.join(" / ")}</span>}
            {home && <button type="button" className="ph-badge ph-rec link-btn" onClick={() => focus(home.n.id)}>↻ {home.n.name}</button>}
            {canEdit && <button className="link-btn danger ph-snp-x" onClick={() => removeRecurrent(s, t, onReload, node.id)} aria-label={t("Retirer le SNP récurrent {{name}} de cette branche ? (il reste sur sa branche d’origine)", { name: s.name })}>✕</button>}</li>;
        })}</ul>
      </>}
      {canEdit && <SnpAdd node={node} tree={tree} onReload={onReload} />}

      {node.children.length > 0 && <>
        <h3>{t("Sous-branches")} <small className="muted">{node.children.length}</small></h3>
        <ul className="ph-kids">{node.children.map(c => <li key={c.id}><button className={c.paragroup ? "link-btn muted" : "link-btn"} onClick={() => focus(c.id)}><bdi dir="ltr">{c.name}</bdi></button>{(() => { const k = membersUnder(c, true).length; return k > 0 ? <span className="muted small" title={t("Membres rattachés (sous-branches comprises)")}> · 👤 {k}</span> : null; })()}</li>)}</ul>
      </>}

      <h3>{t("Sources")}</h3>
      <ul className="plain small">
        {node.manual && <li>{t("Ajoutée à la main par l’administrateur")}</li>}
        {yfull && <li>YFull YTree <bdi dir="ltr">v{yfull.version}</bdi> — <a className="link" href={yfull.url} target="_blank" rel="noopener noreferrer">{t("voir la branche sur YFull")} ↗</a></li>}
        <FtdnaLink key={node.id} node={node} admin={admin} onReload={onReload} />
      </ul>
      <FtdnaStat key={"st" + node.id} node={node} />

      <Notes node={node} admin={canEdit} onNotes={onNotes} />
      {!shared && <Members node={node} tree={tree} slug={info.slug} canEdit={canEdit} admin={admin} onReload={onReload} />}
      {!shared && <StrBlock node={node} tree={tree} slug={info.slug} canEdit={canEdit} admin={admin} onReload={onReload} />}
      {!shared && <NodeKits key={"nk" + node.id} node={node} slug={info.slug} />}
      {canEdit && <NodeAdminActions node={node} tree={tree} info={info} onReload={onReload} admin={admin} />}
    </div>
  );
}

// V0.9.1: tests counted by FamilyTreeDNA for this branch (aggregated public numbers compiled by ftdnastat, CC BY 4.0):
// the branch itself and its whole subtree, the 6 first countries, the YFull match and ages; nothing when not imported.
function FtdnaStat({ node }) {
  const { t } = useTranslation();
  const row = node.sources.find(s => s.source === "ftdna");
  const name = row ? row.name : node.paragroup ? null : node.sourceName || node.name;
  const [d, setD] = useState(null);
  const [all, setAll] = useState(false);
  useEffect(() => { if (name) api(`/api/phylo/ftdnastat/branch/${encodeURIComponent(name)}`).then(setD).catch(() => setD(null)); }, [name]);
  const b = d?.branch;
  if (!b) return null;
  const top = c => Object.entries(c || {}).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
  const list = top(all ? b.subtree?.countries : b.countries);
  const age = (v, ci) => v == null ? null : ci?.length === 2 ? t("{{n}} ans ({{a}}–{{b}})", { n: nf(v), a: nf(ci[1]), b: nf(ci[0]) }) : t("{{n}} ans", { n: nf(v) });
  return (
    <div className="ph-fstat small">
      <h3>{t("Tests chez FamilyTreeDNA")} <small className="muted"><bdi dir="ltr">{b.version}</bdi></small></h3>
      <p>{t("{{k}} test(s) sur cette branche (dont {{b}} Big Y) · {{s}} avec ses sous-branches ({{n}} branches)", { k: nf(b.kits), b: nf(b.bigy), s: nf(b.subtree?.kits ?? 0), n: nf(b.subtree?.branches ?? 0) })}</p>
      {(b.countries && Object.keys(b.countries).length > 0) || (b.subtree?.countries && Object.keys(b.subtree.countries).length > 0) ? <>
        <div className="ph-fstat-mode" role="group">
          <button type="button" className={all ? "link-btn" : "link-btn active"} aria-pressed={!all} onClick={() => setAll(false)}>{t("cette branche")}</button>{" · "}
          <button type="button" className={all ? "link-btn active" : "link-btn"} aria-pressed={all} onClick={() => setAll(true)}>{t("avec les sous-branches")}</button></div>
        {list.length ? <ul className="plain ph-fstat-c">{list.slice(0, 6).map(([c, n]) => <li key={c}><bdi dir="ltr">{c}</bdi> <span className="muted">{nf(n)}</span></li>)}
          {list.length > 6 && <li className="muted">{t("… et {{n}} autres", { n: nf(list.length - 6) })}</li>}</ul>
          : <p className="muted">{t("Aucun pays sur cette branche seule.")}</p>}</> : null}
      <ul className="plain">
        {b.tmrca != null && <li>{t("FTDNA Discover : ancêtre commun il y a {{a}}", { a: age(b.tmrca, b.tmrca_high != null ? [b.tmrca_high, b.tmrca_low] : null) })}</li>}
        {b.yf && <li>YFull <bdi dir="ltr">{b.yf}</bdi>{b.yf_formed != null && <> · {t("formée il y a {{a}}", { a: age(b.yf_formed, b.yf_formed_ci) })}</>}{b.yf_tmrca != null && <> · {t("ancêtre commun il y a {{a}}", { a: age(b.yf_tmrca, b.yf_ci) })}</>}</li>}
      </ul>
      <p className="muted ph-fstat-credit"><a className="link" href={d.source} target="_blank" rel="noopener noreferrer" dir="ltr">{d.credit}</a></p>
    </div>
  );
}

// V0.6.23: link to the branch story on FTDNA Discover. Default: built from the branch name (none for a paragroup *);
// the admin may give the FTDNA name or hide it (row node_source 'ftdna'). The app never reads FTDNA pages.
const FTDNA = name => `https://discover.familytreedna.com/y-dna/${encodeURIComponent(name)}/story`;
const FTDNA_JSON = name => `https://discover.familytreedna.com/resources/y-dna/${encodeURIComponent(name)}.json`;   // V0.8.140 opened by the user, never read by the app
function FtdnaLink({ node, admin, onReload }) {
  const { t } = useTranslation();
  const row = node.sources.find(s => s.source === "ftdna");
  const name = row ? row.name : node.paragroup ? null : node.sourceName || node.name;   // V0.8.98: renamed → source name
  const [edit, setEdit] = useState(false);
  const [mode, setMode] = useState(row ? (row.name ? "name" : "hidden") : "default");
  const [val, setVal] = useState(row?.name || node.name.replace(/\*+$/, ""));
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async e => {
    e.preventDefault(); setBusy(true); setMsg("");
    try { await api(`/api/admin/phylo/nodes/${node.id}/ftdna`, { method: "PUT", body: { mode, name: val } }); setEdit(false); onReload?.(); }
    catch (err) { setMsg(err.message); }
    setBusy(false);
  };
  if (!name && !admin) return null;
  return (
    <li>
      {name
        ? <>FTDNA Discover{row?.name && row.name !== node.name && <> (<bdi dir="ltr">{row.name}</bdi>)</>} — <a className="link" href={FTDNA(name)} target="_blank" rel="noopener noreferrer">{t("histoire de la branche sur FTDNA Discover")} ↗</a>
            {" · "}<a className="link ph-ftdna-json" href={FTDNA_JSON(name)} target="_blank" rel="noopener noreferrer" title={t("Fichier JSON de la branche chez FTDNA : à enregistrer, puis à envoyer dans Administration → Phylogénie → Arbre FTDNA → Lire des fichiers JSON FTDNA")}>{t("fichier JSON")} ↗</a></>
        : <span className="muted">FTDNA Discover — {row ? t("lien masqué") : t("pas de lien pour un paragroupe")}</span>}
      {admin && !edit && <> <button className="link-btn" onClick={() => setEdit(true)}>{t("Modifier")}</button></>}
      {admin && !edit && !row && node.ftdna?.auto && <> · <button className="link-btn" disabled={busy} title={t("Enregistrer ce nom FTDNA déduit des kits comme nom saisi")}
        onClick={async () => { setBusy(true); setMsg(""); try { await api(`/api/admin/phylo/nodes/${node.id}/ftdna`, { method: "PUT", body: { mode: "name", name: node.ftdna.name } }); onReload?.(); } catch (err) { setMsg(err.message); } setBusy(false); }}>
        {t("Adopter {{name}}", { name: node.ftdna.name })}</button>{msg && <span className="error"> {msg}</span>}</>}
      {admin && edit && (
        <form className="form ph-ftdna" onSubmit={save}>
          <label className="check"><input type="radio" name="ftdna" checked={mode === "default"} onChange={() => setMode("default")} /> {t("Nom de la branche (par défaut)")}</label>
          <label className="check"><input type="radio" name="ftdna" checked={mode === "name"} onChange={() => setMode("name")} /> {t("Autre nom chez FTDNA")}</label>
          {mode === "name" && <input dir="ltr" value={val} onChange={e => setVal(e.target.value)} placeholder="J-L192" aria-label={t("Nom de la branche chez FTDNA")} required />}
          <label className="check"><input type="radio" name="ftdna" checked={mode === "hidden"} onChange={() => setMode("hidden")} /> {t("Masquer le lien (branche inconnue de FTDNA)")}</label>
          <p className="muted small">{t("La page s’ouvre chez FamilyTreeDNA ; son contenu n’est pas copié dans SmartDNA.")}</p>
          {msg && <p className="error">{msg}</p>}
          <div className="actions">
            <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? "…" : t("Enregistrer")}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEdit(false)}>{t("Annuler")}</button>
          </div>
        </form>
      )}
    </li>
  );
}

function Notes({ node, admin, onNotes }) {
  const { t } = useTranslation();
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState(node.notes || "");
  const [msg, setMsg] = useState(null);
  useEffect(() => { setEdit(false); setText(node.notes || ""); setMsg(null); }, [node.id, node.notes]);
  const save = async () => {
    try {
      const d = await api(`/api/phylo/nodes/${node.id}/notes`, { method: "PUT", body: { notes: text } });
      onNotes(d.notes); setEdit(false); setMsg({ type: "ok", text: t("Notes enregistrées.") });
    } catch (e) { setMsg({ type: "error", text: e.message }); }
  };
  if (!admin && !node.notes) return null;
  return (
    <>
      <h3>{t("Notes")}</h3>
      {msg && <p className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}</p>}
      {edit ? (
        <div className="form">
          <textarea rows={5} maxLength={5000} value={text} onChange={e => setText(e.target.value)} />
          <div className="actions"><button className="btn btn-primary btn-sm" onClick={save}>{t("Enregistrer")}</button>
            <button className="btn btn-ghost btn-sm" onClick={() => { setEdit(false); setText(node.notes || ""); }}>{t("Annuler")}</button></div>
        </div>
      ) : (
        <>
          {node.notes ? <p className="ph-notes">{node.notes}</p> : <p className="muted small">{t("Aucune note.")}</p>}
          {admin && <button className="link-btn" onClick={() => setEdit(true)}>{node.notes ? t("Modifier les notes") : t("Ajouter des notes")}</button>}
        </>
      )}
    </>
  );
}

function Attribution({ info, flags }) {
  const { t } = useTranslation();
  return (
    <p className="muted small ph-attrib">
      {t("Données :")} <a className="link" href={info.sourceUrl} target="_blank" rel="noopener noreferrer">YFull YTree</a> <bdi dir="ltr">v{info.version}</bdi> (© YFull),{" "}
      {t("licence")} <a className="link" href={info.licenseUrl} target="_blank" rel="noopener noreferrer">{info.license}</a> —{" "}
      {t("extrait (sous-arbre {{root}}) et réorganisé pour ce site ; YFull n’est pas associé à ce site et ne l’approuve pas.", { root: info.root })}
      {flags && <> · {t("Drapeaux :")} <a className="link" href="https://github.com/lipis/flag-icons" target="_blank" rel="noopener noreferrer">flag-icons</a> ({t("licence")} MIT)</>}
    </p>
  );
}

/** V0.8.39 the tribes of the Library linked to this branch */
function TribesOf({ nodeId }) {
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  useEffect(() => {
    let live = true;
    api(`/api/library/branch-tribes/${nodeId}`).then(d => live && setItems(d.items)).catch(() => live && setItems([]));
    return () => { live = false; };
  }, [nodeId]);
  if (!items.length) return null;
  return (
    <div className="st-of">
      <h3 className="small">🏕 {t("Tribus")} ({items.length})</h3>
      <ul>{items.map(x => <li key={x.id}><Link to={`/library?id=${x.id}#tribes`}><bdi>{x.nameLat || x.nameAr}</bdi>{x.nameLat && x.nameAr && <> · <bdi dir="rtl" lang="ar">{x.nameAr}</bdi></>}</Link></li>)}</ul>
    </div>
  );
}
