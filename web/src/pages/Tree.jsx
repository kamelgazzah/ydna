import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { HelpLink } from "../components/help/Help.jsx";
import { api } from "../lib/api.js";
import { buildTree, ancestors, nameOf, lineage, anchorOf, spousesOf, fatherOf } from "../lib/tree.js";
import { queryTokens, matchChain } from "../../../server/tree/namesearch.js";
import PersonCard, { useSearchScope, ScopeSeg, searchLabel, treeNames } from "../components/tree/PersonCard.jsx";
import { useSheet, SheetBar, revealAboveSheet } from "../components/Sheet.jsx";
import ViewBoundary from "../components/tree/ViewBoundary.jsx";
import { loadJson, saveJson, clearAllTreeState, forgetKeys, store, snapshot, TREE_PREFS, treeKeys, moveTreeState } from "../lib/viewstate.js";
import ShareButton from "../components/ShareDialog.jsx";
import SavedViewsButton, { useViewRemount } from "../components/SavedViews.jsx";
import ChangeJournal from "../components/ChangeJournal.jsx";
import SharedBar from "../components/SharedBar.jsx";
import ScopeWiden from "../components/ScopeWiden.jsx";
import ProposeSheet from "../components/tree/ProposeSheet.jsx";
import { exportStage, fileSafe, treeTitle } from "../lib/treeviz.js";
import { famLabel } from "../lib/treeLabel.js";

// V0.6.14: what « Partager » saves — the display preferences and every remembered key of this family (TREE_PREFS,
// treeKeys: lib/viewstate.js since V0.8.0, shared with the saved views)

// Graphical views are loaded on demand (d3; three.js only for the galaxy)
const GraphView = lazy(() => import("../components/tree/GraphView.jsx"));
const SunburstView = lazy(() => import("../components/tree/SunburstView.jsx"));
const LineageView = lazy(() => import("../components/tree/LineageView.jsx"));
const PosterView = lazy(() => import("../components/tree/PosterView.jsx"));
const GalaxyView = lazy(() => import("../components/tree/GalaxyView.jsx"));
const PublicView = lazy(() => import("../components/tree/PublicView.jsx"));

const SCRIPTS = [{ id: "ar", label: "عربي" }, { id: "lat", label: "Latin" }, { id: "both", label: "عربي + Latin" }];
const VIEWS = [
  { id: "graph", label: "Arbre" },
  { id: "public", label: "Site public" },
  { id: "sunburst", label: "Éventail" },
  { id: "lineage", label: "Ma lignée" },
  { id: "poster", label: "Poster" },
  { id: "galaxy", label: "Galaxie 3D" },
  { id: "list", label: "Liste" },
];

const SHARED_VIEWS = ["graph", "lineage", "list"];

// V0.8.0: a saved view opened (menu « Vues », or /tree?view=<id>) mounts the page again on its display
export default function Tree(props) {
  return props.shared ? <TreePage {...props} /> : <TreeWithViews {...props} />;
}
function TreeWithViews(props) {
  const { n, ready, error } = useViewRemount();
  return ready ? <>{error && <p className="error container">{error}</p>}<TreePage key={n} {...props} /></> : <div className="center muted">…</div>;
}

function TreePage({ shared = null }) {   // V0.6.14 shared: a shared link opened (read-only display of that state)
  const { t: tt, i18n } = useTranslation();     // "t" is the tree here
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [families, setFamilies] = useState(null);
  const [linked, setLinked] = useState(true);     // V0.6.6: false = approved account not yet linked to a person of the tree
  const [data, setData] = useState(null);
  const [editAsk, setEditAsk] = useState(null);   // V0.8.48: form to open on the card asked by the URL
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [script, setScript] = useState(() => store.get("tree.script") || "both");
  const [expanded, setExpanded] = useState(new Set());
  const [selected, setSelected] = useState(null);
  const [journal, setJournal] = useState(false);   // V0.7.12: journal of the family trees (admin)
  const [sheet, setSheet] = useSheet(selected);   // V0.6.8: card as a bottom panel on phones
  const [query, setQuery] = useState("");
  // V0.8.28: the search of the tree bar in this tree or in every tree the user may see (a click opens the person's tree)
  const [searchScope, setSearchScope] = useSearchScope("tree.search.scope", "here");
  const [farResults, setFarResults] = useState([]);
  const [view, setView] = useState(() => (VIEWS.some(v => v.id === store.get("tree.view")) ? store.get("tree.view") : "graph"));
  // V0.6.15: a shared page offers only Arbre, Ma lignée and Liste (plus the view the link was made in, to stay exact)
  const sharedFirstView = useRef(view);
  const shownViews = shared ? VIEWS.filter(v => SHARED_VIEWS.includes(v.id) || v.id === sharedFirstView.current) : VIEWS;
  const [propose, setProposeRaw] = useState(null);      // V0.6.17: person on whom a change is being proposed
  const proposeN = useRef(0);                             // every opening starts again at the menu
  const setPropose = p => { if (p) proposeN.current += 1; setProposeRaw(p); };
  const [focusReq, setFocusReq] = useState(null);      // { id, n } asks the graphical views to centre on a person
  const [pendingFocus, setPendingFocus] = useState(null);   // person to focus once the rebuilt tree contains it
  const [pendingOutside, setPendingOutside] = useState(null);   // V0.6.8: same, for a person outside the tree (child shown under his mother)
  // { mode: "from" | "to", id, up, wide }: show from / up to a person (up: V0.6.5, ancestors shown above in "from");
  // wide (V0.6.16): null | "near" (brothers, uncles, cousins along the line) | "all" (whole tree, the person still selected)
  const [scope, setScope] = useState(null);
  const sharedWide = useRef(null);                 // V0.6.16: on a shared link, the display never widens beyond this
  const sharedScoped = useRef(false);              // V0.7.6: a shared link limited to a part: no « Racine » (it would show more)
  const [showSpouses, setShowSpouses] = useState(() => store.get("tree.spouses") === "1");   // V0.6.4
  useEffect(() => { store.set("tree.spouses", showSpouses ? "1" : "0"); }, [showSpouses]);
  // V0.6.5: parents of the spouses above their cards (with "Avec épouses" only)
  const [showInLaws, setShowInLaws] = useState(() => store.get("tree.inlaws") === "1");
  useEffect(() => { store.set("tree.inlaws", showInLaws ? "1" : "0"); }, [showInLaws]);
  // V0.8.51: « Descendance par les filles » — the whole descent in every view (on by default); off = the line through the fathers
  const [girls, setGirls] = useState(() => store.get("tree.girls") !== "0");
  useEffect(() => { store.set("tree.girls", girls ? "1" : "0"); }, [girls]);
  const [full, setFull] = useState(false);        // full screen (native when available, CSS overlay otherwise)
  const stageRef = useRef(null);
  // Enlarging the tree window (V0.5.5): drag handle for the height (remembered), "Agrandir" = full page width
  const [treeH, setTreeH] = useState(() => Number(store.get("tree.height")) || null);
  const [wide, setWide] = useState(() => store.get("tree.wide") === "1");
  useEffect(() => { treeH ? store.set("tree.height", String(treeH)) : store.remove("tree.height"); }, [treeH]);
  useEffect(() => { store.set("tree.wide", wide ? "1" : "0"); }, [wide]);
  // views that size themselves on window resize (3D galaxy) follow the new size
  useEffect(() => { const id = setTimeout(() => window.dispatchEvent(new Event("resize")), 60); return () => clearTimeout(id); }, [treeH, wide]);
  const treeBox = () => stageRef.current?.querySelector(".viz-main .viz, .viz-main .pub-scroll, .tree-box");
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
  // V0.8.55: without ?f=, the last tree chosen in this browser, else the first favourite, else the first tree
  const [favs, setFavs] = useState([]);
  const lastTree = useRef(localStorage.getItem("tree.last"));
  const has = s => s && families?.some(f => f.slug === s);
  const slug = shared ? shared.target : params.get("f") || (has(lastTree.current) ? lastTree.current : favs.find(has)) || families?.[0]?.slug;
  useEffect(() => { if (!shared && has(slug)) { localStorage.setItem("tree.last", slug); lastTree.current = slug; } }, [slug, families]);   // eslint-disable-line react-hooks/exhaustive-deps
  const toggleFav = () => {
    const on = !favs.includes(slug);
    api(`/api/tree/favorites/${encodeURIComponent(slug)}`, { method: "PUT", body: { on } }).then(d => setFavs(d.favorites)).catch(e => setNotice(e.message));
  };
  useEffect(() => { store.set("tree.view", view); }, [view]);

  // V0.6.14: a public link brings its own data (no account: the members' API is not called)
  const pubData = shared?.viaPublic ? shared.data : null;
  useEffect(() => {
    if (pubData) { setFamilies([pubData.family]); setLinked(true); return; }
    api("/api/tree/families").then(d => { setFavs(d.favorites || []); setFamilies(d.families); setLinked(d.linked !== false); }).catch(e => setError(e.message));
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  // V0.5.5: display state of each family remembered in the browser (lib/viewstate.js); "restored" = slug whose
  // remembered state has been applied (nothing is saved before, so loading never overwrites it)
  const restored = useRef(null);
  const [resetN, setResetN] = useState(0);        // "Réinitialiser": remounts the views with their default display
  const defaultOpen = t => {
    // open the first three generations of the main branch
    const open = new Set();
    const walk = (p, depth) => { if (depth >= 3) return; open.add(p.id); for (const c of t.children.get(p.id) || []) walk(c, depth + 1); };
    t.roots.forEach(r => walk(r, 0));
    return open;
  };
  useEffect(() => {
    if (!slug) return;
    restored.current = null;
    setData(null); setSelected(null); setError(""); setScope(null);
    (pubData ? Promise.resolve(pubData) : api(`/api/tree/families/${encodeURIComponent(slug)}`))
      .then(d => {
        // V0.8.30: former identifier of a renamed tree → its current one (remembered display moved along)
        if (d.moved) { moveTreeState(slug, d.moved); const q = new URLSearchParams(location.search); q.set("f", d.moved); setParams(q, { replace: true }); return; }
        setData(d);
        const t = buildTree(d.persons, { marriages: d.marriages, extra: d.spouses });
        const stored = loadJson(`tree.state.${slug}`);
        const saved = stored || {};
        setExpanded(Array.isArray(saved.expanded) ? new Set(saved.expanded.filter(id => t.byId.has(id))) : defaultOpen(t));
        if (t.byId.has(saved.selected)) setSelected(saved.selected);
        if (saved.scope && t.byId.has(saved.scope.id) && ["from", "to"].includes(saved.scope.mode)) { setScope(saved.scope); sharedWide.current = saved.scope.wide || null; sharedScoped.current = !!shared; }
        // V0.6.0: /tree?f=<family>&p=<person> (link from "Mon espace" or a sign-up request) opens that person
        const asked = shared ? 0 : Number(new URLSearchParams(location.search).get("p"));
        if (asked && !t.byId.has(asked) && t.up?.has(asked) && store.get("tree.girls") !== "0") setPendingOutside(asked);   // V0.8.51
        if (asked && t.byId.has(asked)) {
          setScope(null); setPendingFocus(asked);
          // V0.8.48: &edit=father|mother (from the kin page) opens the father / mother form of the card
          const edit = new URLSearchParams(location.search).get("edit");
          if (d.admin && ["father", "mother"].includes(edit)) setEditAsk({ id: asked, mode: `p-${edit}` });
        }
        else if (!shared && !stored && d.me != null && t.byId.has(d.me)) {
          // V0.6.6: a member's first visit: the tree from his great-great-grandfather (4 generations up, or the highest
          // known), his own card selected and centred; he goes further with "↥ +1 génération" / "Arbre complet"
          const up = ancestors(t.byId, t.byId.get(d.me));
          if (up.length) setScope({ mode: "from", id: up[Math.min(3, up.length - 1)].id, up: 0 });
          setPendingFocus(d.me);
        }
        restored.current = slug;
      })
      .catch(e => setError(e.message));
  }, [slug]);
  useEffect(() => {
    if (!data || restored.current !== slug) return;
    saveJson(`tree.state.${slug}`, { selected, scope, expanded: [...expanded] });
  }, [selected, scope, expanded, data, slug]);
  const resetView = () => {
    if (!confirm(tt("Réinitialiser l’affichage de tous les arbres ? Sélections, zooms, positions et branches ouvertes seront oubliés."))) return;
    clearAllTreeState();
    localStorage.removeItem("tree.last");       // V0.8.55: the last tree chosen (the favourites stay)
    setScope(null); setSelected(null); setExpanded(defaultOpen(t));
    setResetN(n => n + 1);
  };
  // V0.7.6 « Racine »: the whole tree, only the first person and his children open, him selected and centred;
  // the remembered display of the whole tree (open branches, zoom, folded persons) is forgotten, the views start again
  const goRoot = () => {
    const root = t?.roots[0];
    if (!root) return;
    forgetKeys([`tree.view.${slug}.all.graph`, `tree.public.hidden.${slug}.all`, `tree.public.scroll.${slug}.all`]);
    setScope(null); setQuery("");
    setExpanded(new Set(t.roots.map(r => r.id)));
    setSelected(root.id);
    setResetN(n => n + 1);
    setFocusReq(r => ({ id: root.id, n: (r?.n || 0) + 1 }));
    setTimeout(() => document.getElementById(`node-${root.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 80);
  };

  useEffect(() => { store.set("tree.script", script); }, [script]);

  const t = useMemo(() => (data ? buildTree(data.persons, { marriages: data.marriages, extra: data.spouses }) : null), [data]);
  // Tree actually displayed: whole family, or the descendants of a person ("from"), or his line of ancestors ("to")
  const scopePerson = scope && t?.byId.get(scope.id);
  const tv = useMemo(() => {
    if (!t || !scopePerson || scope.wide === "all") return t;
    const keep = new Set([scopePerson.id]);
    if (scope.mode === "from") {
      // V0.6.5: "up" generations of ancestors above the person, direct line only (no uncles, no cousins)
      ancestors(t.byId, scopePerson).slice(0, scope.up || 0).forEach(a => keep.add(a.id));
      const stack = [scopePerson];
      while (stack.length) for (const c of t.children.get(stack.pop().id) || []) { keep.add(c.id); stack.push(c); }
    } else for (const a of ancestors(t.byId, scopePerson)) keep.add(a.id);
    if (scope.wide === "near") {
      // V0.6.16: the whole line of ancestors with, at each generation, the brothers / uncles and their children (cousins)
      for (const a of ancestors(t.byId, scopePerson)) {
        keep.add(a.id);
        for (const c of t.children.get(a.id) || []) { keep.add(c.id); for (const g of t.children.get(c.id) || []) keep.add(g.id); }
      }
    }
    return buildTree(data.persons.filter(p => keep.has(p.id)), { marriages: data.marriages, extra: [...data.persons, ...(data.spouses || [])] });
  }, [t, scopePerson, scope?.mode, scope?.up, scope?.wide, data]);   // eslint-disable-line react-hooks/exhaustive-deps
  const upMax = scopePerson && scope.mode === "from" ? ancestors(t.byId, scopePerson).length : 0;
  const setUp = n => setScope(s => ({ ...s, up: Math.max(0, Math.min(upMax, n)) }));
  const viewKey = scopePerson ? `${scope.mode}-${scope.id}${scope.wide ? `-${scope.wide}` : ""}` : "all";
  const widen = w => { setScope(s => ({ ...s, wide: w })); setSelected(scope.id); setFocusReq(r => ({ id: scope.id, n: (r?.n || 0) + 1 })); };
  const openLine = !!scopePerson && scope.mode === "to" && scope.wide !== "all";   // a line "up to a person" is shown open
  const mountKey = `${viewKey}#${resetN}`;

  // list view: open the partial tree (whole line of ancestors, or the first generations below the person)
  useEffect(() => {
    if (!scopePerson || !tv) return;
    setExpanded(e => {
      const n = new Set(e);
      if (scope.wide === "all") { ancestors(t.byId, scopePerson).forEach(a => n.add(a.id)); n.add(scopePerson.id); return n; }
      for (const id of tv.children.keys()) if (scope.mode === "to" || scope.wide === "near" || id === scopePerson.id) n.add(id);
      return n;
    });
  }, [viewKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  // ancestors shown above the person: their line is open
  useEffect(() => {
    if (!scopePerson || scope.mode !== "from" || !scope.up) return;
    setExpanded(e => { const n = new Set(e); ancestors(t.byId, scopePerson).slice(0, scope.up).forEach(a => n.add(a.id)); return n; });
  }, [scope?.up]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!full) return;
    const onKey = e => { if (e.key === "Escape") setFull(false); };
    const onFs = () => { if (!document.fullscreenElement) setFull(false); };
    document.addEventListener("keydown", onKey); document.addEventListener("fullscreenchange", onFs);
    document.body.classList.add("no-scroll");
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("fullscreenchange", onFs); document.body.classList.remove("no-scroll"); };
  }, [full]);
  const toggleFull = () => {
    if (full) { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); setFull(false); return; }
    setFull(true);
    stageRef.current?.requestFullscreen?.().catch(() => {});   // iPhone: no element full screen → CSS overlay only
  };

  // V0.6.20: search by the chain of names (« محمد بن علي بن صالح », « Mohamed ben Ali Salah », mixed scripts)
  const results = useMemo(() => {
    const tokens = queryTokens(query);
    if (!t || tokens.join("").length < 2) return [];
    const out = [];
    for (const p of [...data.persons, ...(data.spouses || [])]) {
      if (p.masked) continue;
      const levels = [[p.nameAr, p.nameLat]];
      let cur = p;
      while (levels.length < 5) {
        const f = fatherOf(t, cur);
        if (f && !f.masked) { levels.push([f.nameAr, f.nameLat]); cur = f; continue; }
        if (!f && (cur.fatherNameAr || cur.fatherNameLat)) levels.push([cur.fatherNameAr, cur.fatherNameLat]);
        break;
      }
      const s = matchChain(tokens, levels, [p.familyAr, p.familyLat, ...(p.outside ? [] : [data.family?.nameAr, data.family?.nameLat, data.family?.slug])]);
      if (s) out.push([s, p]);
    }
    return out.sort((a, b) => b[0] - a[0]).slice(0, 50).map(x => x[1]);
  }, [query, t, data]);

  useEffect(() => {
    if (searchScope !== "all" || shared || queryTokens(query).join("").length < 2) { setFarResults([]); return; }
    const id = setTimeout(() => api(`/api/tree/persons-search?family=all&q=${encodeURIComponent(query.trim())}`)
      .then(d => setFarResults(d.persons.flatMap(x => (x.trees.length ? x.trees : [null]).filter(Boolean).map(tree => ({ ...x, tree })))))
      .catch(() => setFarResults([])), 250);
    return () => clearTimeout(id);
  }, [query, searchScope]);   // eslint-disable-line react-hooks/exhaustive-deps
  const openFar = x => {
    setQuery(""); setFarResults([]);
    const here = x.tree.slug === slug && ([...data.persons, ...(data.spouses || [])].find(p => p.id === x.id));
    if (here) return focus(here);
    setParams({ f: x.tree.slug, p: String(x.id) });
  };
  // V0.8.28: a spouse joined the tree of his / her family name (created if needed)
  const onJoined = (j, person) => {
    if (!j || (!j.added && !j.created)) return;
    const name = j.nameLat || j.nameAr || j.slug, who = person?.nameLat || person?.nameAr || "";
    setNotice(j.created ? tt("Arbre « {{tree}} » créé : {{name}} y a été ajouté(e).", { tree: name, name: who }) : tt("{{name}} a été ajouté(e) à l’arbre « {{tree}} ».", { tree: name, name: who }));
    if (person) onSaved({ ...person, families: [...new Set([...(person.families || []), j.slug])] });
    api("/api/tree/families").then(d => setFamilies(d.families)).catch(() => {});
  };

  const focus = p => {
    setSheet("half"); revealAboveSheet(".viz-main");   // V0.6.8: phones — tree above, card in the bottom panel
    // V0.8.51: a descendant through a daughter (shown in the descent): open the parents he is shown under, up to the tree
    if (!t.byId.has(p.id) && girls && t.up?.has(p.id)) {
      const open = new Set(expanded);
      let q = p.id;
      for (let n = 0; t.up.has(q) && n < 80; n++) { q = t.up.get(q); open.add(q); }
      if (t.byId.has(q)) for (const a of ancestors(t.byId, t.byId.get(q))) open.add(a.id);
      if (tv && !tv.byId.has(q)) setScope(null);
      setExpanded(open); setSelected(p.id); setQuery("");
      setFocusReq(r => ({ id: p.id, n: (r?.n || 0) + 1 }));
      setTimeout(() => document.getElementById(`node-${p.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 50);
      return;
    }
    if (!t.byId.has(p.id)) {
      // V0.6.5: spouse from elsewhere, or parent of such a spouse: centre on the person of this tree next to whom she is drawn
      const anchor = anchorOf(t, p.id);
      setSelected(p.id); setQuery("");
      if (!anchor) return;
      if (tv && !tv.byId.has(anchor.id)) setScope(null);
      const open = new Set(expanded);
      for (const a of ancestors(t.byId, anchor)) open.add(a.id);
      setExpanded(open);
      // a child recorded outside, whose mother is the anchor: her "+" opens (shown under her)
      setFocusReq(r => ({ id: anchor.id, open: p.motherId === anchor.id ? anchor.id : null, n: (r?.n || 0) + 1 }));
      return;
    }
    if (tv && !tv.byId.has(p.id)) {
      // V0.6.5: a person of the tree who can be shown in the partial view keeps it as it is: the child of a woman of
      // the view (shown under his mother: her "+" opens) or a spouse of a person of the view (card next to him / her)
      const mom = p.motherId != null ? tv.byId.get(p.motherId) : null;
      const host = mom?.gender === "F" ? mom : spousesOf(tv, p.id).map(x => x.person).find(x => tv.byId.has(x.id));
      if (host) {
        setSelected(p.id); setQuery("");
        setFocusReq(r => ({ id: host.id, open: host === mom ? mom.id : null, n: (r?.n || 0) + 1 }));
        return;
      }
      setScope(null);     // otherwise: back to the whole tree
    }
    const open = new Set(expanded);
    for (const a of ancestors(t.byId, p)) open.add(a.id);
    setExpanded(open);
    setSelected(p.id);
    setQuery("");
    setFocusReq(r => ({ id: p.id, n: (r?.n || 0) + 1 }));
    setTimeout(() => document.getElementById(`node-${p.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 50);
  };
  useEffect(() => {
    if (pendingFocus && t?.byId.has(pendingFocus)) { focus(t.byId.get(pendingFocus)); setPendingFocus(null); }
  }, [t, pendingFocus]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (pendingOutside && t?.all.has(pendingOutside)) { focus(t.all.get(pendingOutside)); setPendingOutside(null); }
  }, [t, pendingOutside]);   // eslint-disable-line react-hooks/exhaustive-deps

  const selectId = id => {
    setSelected(id); setSheet("half");
    if (shared) {   // V0.6.17: on a shared link (no card) a person touched opens « Proposer un changement »
      const p = t?.byId.get(id);
      if (p && !p.masked) setPropose(p);
      return;
    }
    if (window.matchMedia("(max-width: 900px)").matches) { revealAboveSheet(".viz-main"); setFocusReq(r => ({ id, n: (r?.n || 0) + 1 })); }
  };
  const selectPerson = p => selectId(p.id);
  const toggle = id => setExpanded(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const expandAll = () => setExpanded(new Set(girls ? [...t.kin.keys(), ...(t.dup?.keys() || [])] : data.persons.filter(p => t.children.has(p.id)).map(p => p.id)));
  const collapse = () => setExpanded(new Set(t.roots.map(r => r.id)));

  // Admin edits: update the local list (the tree and every view are rebuilt from it)
  const onSaved = (person, moved) => {
    setData(d => ({ ...d, persons: d.persons.map(p => (p.id === person.id ? { ...p, ...person } : p)),
                    spouses: (d.spouses || []).map(p => (p.id === person.id ? { ...p, ...person } : p)) }));
    if (moved) { setPendingFocus(person.id); setNotice(tt("Personne déplacée avec sa descendance.")); }
  };
  const onReordered = order => {
    const m = new Map(order.map(o => [o.id, o.order]));
    setData(d => ({ ...d, persons: d.persons.map(p => (m.has(p.id) ? { ...p, order: m.get(p.id) } : p)),
                    spouses: (d.spouses || []).map(p => (m.has(p.id) ? { ...p, order: m.get(p.id) } : p)) }));
  };
  const onCreated = person => {
    setData(d => ({ ...d, persons: [...d.persons, person] }));
    setPendingFocus(person.id);
    setNotice(tt("{{name}} a été ajouté(e) à l’arbre.", { name: person.nameLat || person.nameAr }));
  };
  const onDeleted = person => {
    setData(d => ({ ...d, persons: d.persons.filter(p => p.id !== person.id) }));
    setSelected(person.fatherId ?? null);
    setNotice(tt("{{name}} a été supprimé(e) de l’arbre.", { name: person.nameLat || person.nameAr }));
  };
  // V0.6.4: marriages added / changed / removed from the card
  const onMarriage = {
    added: ({ marriage, spouse }) => setData(d => ({ ...d, marriages: [...(d.marriages || []), marriage],
      spouses: d.persons.some(p => p.id === spouse.id) || (d.spouses || []).some(p => p.id === spouse.id) ? d.spouses : [...(d.spouses || []), { ...spouse, outside: true }] })),
    updated: m => setData(d => ({ ...d, marriages: d.marriages.map(x => (x.id === m.id ? m : x)) })),
    // V0.6.5: children attached to the couple (mother given)
    children: r => setData(d => ({ ...d, persons: d.persons.map(p => (r.ids.includes(p.id) ? { ...p, motherId: r.motherId } : p)),
      spouses: (d.spouses || []).map(p => (r.ids.includes(p.id) ? { ...p, motherId: r.motherId } : p)) })),
    removed: (id, r) => { if (r.kept?.length) setNotice(tt("Le conjoint est gardé hors arbre (retrouvable par « Personne existante »)."));
      else if (r.removed?.length) setNotice(tt("Le conjoint a été supprimé (journal conservé)."));
      setData(d => ({ ...d, marriages: d.marriages.filter(x => x.id !== id),
      persons: d.persons.map(p => (r.childrenUnlinked.includes(p.id) ? { ...p, motherId: null } : p)),
      spouses: (d.spouses || []).filter(p => !r.removed.includes(p.id)) })); },
  };
  // V0.6.5: father / mother added or removed (persons, marriages and tree membership may change): reload the family
  const onParents = r => {
    api(`/api/tree/families/${encodeURIComponent(slug)}`).then(d => {
      setData(d);
      if (r?.parent && !r.removed) setNotice(tt("{{name}} a été ajouté(e).", { name: r.parent.nameLat || r.parent.nameAr }));
      // V0.6.8: child of a husband who is in no tree (shown under his mother); parent kept (not deleted) when removed
      if (r?.child) { setPendingOutside(r.child.id); setNotice(tt("{{name}} a été ajouté(e).", { name: r.child.nameLat || r.child.nameAr })); }
      if (r?.kept?.length) setNotice(tt("Le parent retiré est gardé hors arbre (retrouvable par « Personne existante »)."));
      if (r?.removed?.length) setNotice(tt("Le parent retiré a été supprimé (journal conservé)."));
    }).catch(e => setNotice(e.message));
  };
  // V0.8.30: a person moved to another tree, added to one or taken out of this one: reload the family and the trees
  const onTrees = r => {
    const nm = x => { const f = families.find(y => y.slug === x); return (f && (f.nameLat || f.nameAr)) || x; };
    setNotice(r.from && r.to ? tt("{{n}} personne(s) déplacée(s) de l’arbre « {{from}} » vers « {{to}} ».", { n: r.removed, from: nm(r.from), to: nm(r.to) })
      : r.to ? tt("{{n}} personne(s) ajoutée(s) à l’arbre « {{to}} ».", { n: r.added, to: nm(r.to) })
      : tt("{{n}} personne(s) retirée(s) de l’arbre « {{from}} ».", { n: r.removed, from: nm(r.from) }));
    api(`/api/tree/families/${encodeURIComponent(slug)}`).then(d => setData(d)).catch(e => setNotice(e.message));
    api("/api/tree/families").then(d => setFamilies(d.families)).catch(() => {});
  };
  const onLineage = p => { setSelected(p.id); setView("lineage"); };
  useEffect(() => { if (!notice) return; const id = setTimeout(() => setNotice(""), 5000); return () => clearTimeout(id); }, [notice]);

  if (error) return <section className="container page"><h1>{tt("Arbre généalogique")}</h1><p className="error">{error}</p></section>;
  // V0.6.14: image of the shared display; a view without a drawing (list, lineage, 3D galaxy) shows the "Arbre" view first
  const exportShared = format => {
    const file = `${fileSafe(fam?.nameLat || slug)}-${fileSafe(shared?.label) || "partage"}.${format}`;
    const title = treeTitle(t?.roots.length === 1 ? t.roots[0] : null, fam, script);   // V0.8.25: title block
    if (exportStage(stageRef.current, file, format, title)) return;
    setView("graph");
    return new Promise(done => setTimeout(() => { exportStage(stageRef.current, file, format, title); done(); }, 1500));
  };
  if (!families) return <div className="center muted">{tt("Chargement…")}</div>;
  if (!families.length) {
    return (
      <section className="container page">
        <p className="kicker">{tt("Arbre généalogique")}</p>
        <h1>{tt(linked ? "Accès en attente" : "En attente de rattachement")}<HelpLink topic="demarrer" section={2} /></h1>
        <div className="card"><p>{linked ? tt("Votre accès à l’arbre de votre famille n’a pas encore été validé par l’administrateur.")
                                         : tt("Votre compte n’est pas encore rattaché à votre fiche dans l’arbre généalogique : l’administrateur doit vous rattacher à une personne de l’arbre.")}</p>
          <p className="muted small">{tt("Dès qu’il sera accordé, l’arbre apparaîtra sur cette page.")}</p></div>
      </section>
    );
  }

  const sel = selected && (t?.byId.get(selected) || t?.all.get(selected));
  const scopeBtns = sel && (
    <div className="scope-actions">
      <button className="btn btn-ghost btn-sm" onClick={() => setScope({ mode: "from", id: sel.id })} disabled={!t.children.has(sel.id)}
        title={tt("Afficher cette personne et toute sa descendance")}>↧ {tt("À partir de cette personne")}</button>
      <button className="btn btn-ghost btn-sm" onClick={() => setScope({ mode: "to", id: sel.id })} disabled={!ancestors(t.byId, sel).length}
        title={tt("Afficher la lignée des ancêtres jusqu’à cette personne")}>↥ {tt("Jusqu’à cette personne")}</button>
      {!data?.admin && t.byId.has(sel.id) && !sel.masked && (
        <button className="btn btn-primary btn-sm propose-btn" onClick={() => setPropose(sel)}
          title={tt("Proposer d’ajouter un enfant, de corriger, d’ajouter une information ou de supprimer : l’administrateur valide")}>✏️ {tt("Proposer un changement")}</button>
      )}
    </div>
  );
  // handle placed right under the tree window (before the person card on mobile)
  const resizer = !full && view !== "lineage" && (
    <div className="tree-resize-row">
      <div className="tree-resize" role="separator" aria-orientation="horizontal" tabIndex={0}
           aria-label={tt("Hauteur de l’arbre : tirer vers le bas pour agrandir")} title={tt("Tirer pour changer la hauteur · double-clic : taille par défaut")}
           onPointerDown={startResize} onKeyDown={keyResize} onDoubleClick={() => setTreeH(null)}>
        <span aria-hidden="true" />
      </div>
      {treeH && <button className="btn btn-ghost btn-sm" onClick={() => setTreeH(null)}>{tt("Hauteur par défaut")}</button>}
    </div>
  );
  const fam = families.find(f => f.slug === slug);
  const famName = f => (i18n.language === "ar" ? f.nameAr || f.nameLat : f.nameLat) || f.slug;
  const card = sel
    ? <PersonCard p={sel} t={t} admin={data.admin && !shared} script={script} slug={slug} onSelect={focus} onSaved={onSaved} onCreated={onCreated} onDeleted={onDeleted} onReordered={onReordered} onMarriage={onMarriage} onParents={onParents} onLineage={onLineage} onJoined={onJoined} onTrees={onTrees} families={families}
        initialMode={editAsk?.id === sel.id ? editAsk.mode : null} onInitialUsed={() => setEditAsk(null)} />
    : <div className="card muted">{tt("Cliquez sur une personne pour voir sa fiche.")}{data?.admin && !shared && <> {tt("Les boutons d’édition (ajouter, modifier, déplacer, supprimer) sont sur la fiche.")}</>}</div>;

  return (
    <section className={[wide || shared ? "container page tree-page tree-wide" : "container page tree-page", shared && "shared-lite"].filter(Boolean).join(" ")}>
      <div className="admin-head">
        <div>
          <p className="kicker">{tt("Arbre généalogique")}</p>
          <h1>{i18n.language === "ar"
            ? <>{fam?.nameAr && <bdi className="ar-title" dir="rtl">{fam.nameAr}</bdi>} <bdi dir="ltr">{fam?.nameLat || slug}</bdi></>
            : <><bdi>{fam?.nameLat || slug}</bdi> {fam?.nameAr && <bdi className="ar-title" dir="rtl">{fam.nameAr}</bdi>}</>}</h1>
          {(fam?.placeId || fam?.tribeId) && !shared && (   /* V0.8.39 town or village and tribe of the tree (Library) */
            <p className="tree-where small">
              {fam.placeId && <Link to={`/library?id=${fam.placeId}#places`}>📍 <bdi>{(i18n.language === "ar" ? fam.placeAr || fam.placeLat : fam.placeLat || fam.placeAr)}</bdi></Link>}
              {fam.placeId && fam.tribeId && <span className="muted"> · </span>}
              {fam.tribeId && <Link to={`/library?id=${fam.tribeId}#tribes`}>🏕 <bdi>{(i18n.language === "ar" ? fam.tribeAr || fam.tribeLat : fam.tribeLat || fam.tribeAr)}</bdi></Link>}
            </p>
          )}
        </div>
        {families.length > 1 && !shared && (
          <div className="tree-pick">
            {/* V0.8.55: favourite trees first; ☆ / ★ adds or removes the tree shown */}
            <button type="button" className={favs.includes(slug) ? "fav-btn on" : "fav-btn"} onClick={toggleFav} aria-pressed={favs.includes(slug)}
              title={favs.includes(slug) ? tt("Retirer cet arbre des favoris") : tt("Ajouter cet arbre aux favoris")}>{favs.includes(slug) ? "★" : "☆"}</button>
            <select className="search" value={slug} onChange={e => setParams({ f: e.target.value })} aria-label={tt("Famille")}>
              {favs.some(has) && <optgroup label={"★ " + tt("Favoris")}>
                {favs.filter(has).map(s => families.find(f => f.slug === s)).map(f => <option key={"fav-" + f.slug} value={f.slug}>★ {famLabel(f, i18n.language === "ar")}</option>)}
              </optgroup>}
              <optgroup label={tt("Tous les arbres")}>
                {families.filter(f => !favs.includes(f.slug)).map(f => <option key={f.slug} value={f.slug}>{famLabel(f, i18n.language === "ar")}</option>)}
              </optgroup>
            </select>
          </div>
        )}
      </div>

      {shared && <SharedBar share={shared} title={fam ? famName(fam) : slug} onExport={exportShared} />}

      <div className="tree-views" role="tablist" aria-label={tt("Affichage")}>
        {shownViews.map(v => (
          <button key={v.id} role="tab" aria-selected={view === v.id} className={view === v.id ? "tab active" : "tab"} onClick={() => setView(v.id)}>{tt(v.label)}</button>
        ))}
      </div>

      {shared && <p className="muted small shared-hint">👆 {tt("Touchez une personne pour proposer une correction ou un ajout.")}</p>}
      {propose && <ProposeSheet key={`${propose.id}-${proposeN.current}`} person={propose} t={t} family={slug} share={shared} signedIn={shared ? shared.signedIn : true} script={script} onClose={() => setPropose(null)} />}

      <div ref={stageRef} className={["tree-stage", full && "full", treeH && !full && "sized"].filter(Boolean).join(" ")}
           style={treeH && !full ? { "--tree-h": `${treeH}px` } : undefined}>
      <div className="tree-toolbar card">
        <div className="seg" role="group" aria-label={tt("Écriture des noms")}>
          {SCRIPTS.map(s => <button key={s.id} className={script === s.id ? "seg-btn active" : "seg-btn"} onClick={() => setScript(s.id)}>{s.label}</button>)}
        </div>
        <div className="tree-search">
          {!shared && <ScopeSeg scope={searchScope} setScope={setSearchScope} />}
          <input className="search" placeholder={tt("Rechercher : prénom, puis père, grand-père… (arabe ou latin)")} value={query} onChange={e => setQuery(e.target.value)} />
          {searchScope === "all" && !shared && farResults.length > 0 && (
            <ul className="tree-results">
              {farResults.map(x => (
                <li key={`${x.id}-${x.tree.slug}`}><button onClick={() => openFar(x)}>
                  <bdi dir="auto">{searchLabel(x, script === "ar" ? "ar" : "lat")}</bdi>
                  <span className="muted small"> · <bdi dir="auto">{treeNames({ trees: [x.tree] }, script === "ar" ? "ar" : "lat")}</bdi>{x.birthYear ? ` · ${x.birthYear}` : ""}</span>
                </button></li>
              ))}
            </ul>
          )}
          {(searchScope !== "all" || shared) && results.length > 0 && (
            <ul className="tree-results">
              {results.map(p => (
                <li key={p.id}><button onClick={() => focus(p)}>
                  <bdi dir={script === "ar" ? "rtl" : "auto"}>{lineage(t.byId, p, script === "ar" ? "ar" : "lat", 3)}</bdi>
                  {script === "both" && <bdi dir="rtl" className="muted small"> · {lineage(t.byId, p, "ar", 3)}</bdi>}
                </button></li>
              ))}
            </ul>
          )}
        </div>
        {/* V0.8.31: persons alone in this tree (no father, no child, no spouse here): shown in every view in « Non rattachés »;
            the list leads to them (their card gives « Père… », « + Épouse » or « Arbres… » to link them) */}
        {t && t.loose.length > 0 && (
          <details className="loose-chip">
            <summary title={tt("Personnes seules dans cet arbre : sans père, sans enfant ni conjoint dans cet arbre")}>{tt("{{n}} non rattaché(s)", { n: t.loose.length })}</summary>
            <div className="loose-pop card">
              {data?.admin && !shared && <p className="muted small">{tt("Ouvrez la fiche pour la rattacher : « Père… », « + Épouse / + Époux » ou « Arbres… ».")}</p>}
              <ul>{t.loose.map(p => (
                <li key={p.id}><button type="button" className="link-btn" onClick={e => { e.currentTarget.closest("details").open = false; focus(p); }}>
                  <bdi dir="auto">{nameOf(p, script === "ar" ? "ar" : "lat")}</bdi>{p.birthYear ? <span className="muted small"> · {p.birthYear}</span> : null}</button></li>
              ))}</ul>
            </div>
          </details>
        )}
        {(view === "graph" || view === "list") && (
          <div className="seg spouse-seg" role="group" aria-label={tt("Afficher les épouses et les époux à côté de chaque personne")}>
            <button className={showSpouses ? "seg-btn" : "seg-btn active"} aria-pressed={!showSpouses} onClick={() => setShowSpouses(false)}>{tt("Sans épouses")}</button>
            <button className={showSpouses ? "seg-btn active" : "seg-btn"} aria-pressed={showSpouses} onClick={() => setShowSpouses(true)}>∞ {tt("Avec épouses")}</button>
          </div>
        )}
        {["graph", "list", "sunburst", "poster", "galaxy"].includes(view) && (
          <label className="check girls-check" title={tt("Afficher toute la descendance : enfants des fils et des filles, quel que soit leur nom de famille. Décoché : la lignée par les pères seulement.")}>
            <input type="checkbox" checked={girls} onChange={e => setGirls(e.target.checked)} /> {tt("Descendance par les filles")}
          </label>
        )}
        {view === "graph" && showSpouses && (
          <label className="check inlaws-check" title={tt("Afficher le père et la mère de chaque épouse ou époux venu d’une autre famille, au-dessus de sa case")}>
            <input type="checkbox" checked={showInLaws} onChange={e => setShowInLaws(e.target.checked)} /> {tt("Parents des conjoints")}
          </label>
        )}
        {data?.admin && !shared && <button className="btn btn-ghost btn-sm full-btn jr-btn" onClick={() => setJournal(true)} aria-pressed={journal}
          title={tt("Toutes les modifications des arbres généalogiques")}>🕘<span className="btn-label"> {tt("Journal")}</span></button>}
        <button className="btn btn-ghost btn-sm full-btn" onClick={toggleFull} aria-pressed={full} title={full ? tt("Quitter le plein écran") : tt("Plein écran")}>
          {full ? "✕" : "⛶"}<span className="btn-label"> {full ? tt("Quitter le plein écran") : tt("Plein écran")}</span></button>
        {t && !pubData && <ShareButton kind="tree" target={slug} defaultLabel={sel ? nameOf(sel, script === "ar" ? "ar" : "lat") : ""} getState={() => ({ store: snapshot(TREE_PREFS, treeKeys(slug)) })} />}
        {t && !shared && <SavedViewsButton kind="tree" target={slug} defaultName={sel ? nameOf(sel, script === "ar" ? "ar" : "lat") : ""} getState={() => ({ store: snapshot(TREE_PREFS, treeKeys(slug)) })} />}
        {view !== "lineage" && !sharedScoped.current && <button className="btn btn-ghost btn-sm full-btn root-btn" onClick={goRoot} disabled={!t}
          title={tt("Revenir à la racine : arbre entier, la première personne et ses enfants")}>⤒<span className="btn-label"> {tt("Racine")}</span></button>}
        {!shared && <button className="btn btn-ghost btn-sm full-btn" onClick={resetView} disabled={!t} title={tt("Remettre à zéro sélections, zooms, positions et branches ouvertes de tous les arbres")}>
          ↺<span className="btn-label"> {tt("Réinitialiser")}</span></button>}
        {!full && (
          <button className="btn btn-ghost btn-sm wide-btn hide-mobile" onClick={() => setWide(w => !w)} aria-pressed={wide}
            title={wide ? tt("Revenir à la largeur normale") : tt("Afficher l’arbre sur toute la largeur de la fenêtre")}>
            {wide ? "⇥⇤" : "⇤⇥"} {wide ? tt("Réduire") : tt("Agrandir")}</button>
        )}
        {view === "list" && (
          <div className="actions">
            <button className="btn btn-ghost btn-sm" onClick={collapse} disabled={!t}>{tt("Replier")}</button>
            <button className="btn btn-ghost btn-sm" onClick={expandAll} disabled={!t}>{tt("Tout déplier")}</button>
          </div>
        )}
      </div>

      {scopePerson && (
        <div className="scope-bar" role="status">
          <span>{scope.mode === "from" ? "↧ " : "↥ "}{scope.mode === "from" ? tt("Descendance de") : tt("Lignée jusqu’à")} <bdi dir={script === "ar" ? "rtl" : "auto"}><b>{lineage(t.byId, scopePerson, script === "ar" ? "ar" : "lat", 3)}</b></bdi>
            {" · "}{tt("{{n}} personnes", { n: tv.byId.size })}{scope.up > 0 && <> · {tt("{{n}} génération(s) au-dessus", { n: scope.up })}</>}</span>
          <ScopeWiden value={scope.wide} onChange={widen} kind="tree"
                      shared={shared && { wide: sharedWide.current, signedIn: shared.signedIn }} appLink={shared && !pubData ? `/tree?f=${encodeURIComponent(slug)}` : null} />
          {scope.mode === "from" && !shared && !scope.wide && <>
            <button className="btn btn-ghost btn-sm" onClick={() => setUp((scope.up || 0) + 1)} disabled={(scope.up || 0) >= upMax}
                    title={tt("Afficher le père de la personne du haut (lignée directe)")}>↥ {tt("+1 génération au-dessus")}</button>
            {scope.up > 0 && <button className="btn btn-ghost btn-sm" onClick={() => setUp(scope.up - 1)} title={tt("Retirer la génération du haut")}>↧ {tt("Retirer")}</button>}
          </>}
          {!shared && <button className="btn btn-ghost btn-sm scope-close" onClick={() => setScope(null)} title={tt("Enlever la limite « À partir de / Jusqu’à »")} aria-label={tt("Enlever la limite « À partir de / Jusqu’à »")}>✕</button>}
        </div>
      )}
      {notice && <p className="success small" role="status">{notice}</p>}

      {!t ? <p className="muted">{tt("Chargement de l’arbre…")}</p> : view !== "list" ? (
        <div className={view === "lineage" ? "tree-layout" : "tree-layout viz-layout"}>
          <div className="viz-main">
            <ViewBoundary view={view}><Suspense fallback={<div className="card center muted">{tt("Chargement de la vue…")}</div>}>
              {view === "graph" && <GraphView upOne={!shared && !scope?.wide && scope?.mode === "from" && (scope.up || 0) < upMax ? () => setUp((scope.up || 0) + 1) : null} showSpouses={showSpouses} showInLaws={showSpouses && showInLaws} onLineage={onLineage} girls={girls} key={mountKey} stateKey={`tree.view.${slug}.${viewKey}.graph`} openAll={openLine} t={tv} family={fam} script={script} selected={selected} onSelect={selectPerson} focus={focusReq} />}
              {view === "sunburst" && <SunburstView girls={girls} key={mountKey} t={tv} family={fam} script={script} selected={selected} onSelect={selectPerson} focus={focusReq} />}
              {view === "lineage" && <LineageView t={t} persons={data.persons} script={script} selected={selected} onSelect={selectPerson} />}
              {view === "poster" && <PosterView girls={girls} key={mountKey} t={tv} family={fam} script={script} selected={selected} onSelect={selectPerson} />}
              {view === "public" && <PublicView key={mountKey} openAll={openLine} scopeKey={viewKey} full={t} t={tv} family={fam} script={script} selected={selected} onSelect={selectPerson} focus={focusReq} />}
              {view === "galaxy" && <GalaxyView girls={girls} key={mountKey} t={tv} family={fam} script={script} selected={selected} onSelect={selectPerson} />}
            </Suspense></ViewBoundary>
            {resizer}
          </div>
          {!shared && <aside className={`tree-side sheet sheet-${sel ? sheet : "closed"}`}>{sel && <SheetBar state={sheet} setState={setSheet} title={nameOf(sel, script === "ar" ? "ar" : "lat")} />}{scopeBtns}{card}</aside>}
        </div>
      ) : (
        <div className="tree-layout">
          <div className="viz-main">
          <div className="card tree-box" dir={script === "ar" ? "rtl" : "ltr"}>
            <p className="muted small">{tt("{{n}} personnes · {{m}} masquées aux membres", { n: data.persons.length, m: data.persons.filter(p => p.masked).length })}</p>
            <ul className="tree-list root">
              {tv.roots.map(r => <Node key={r.id} p={r} t={tv} script={script} expanded={expanded} toggle={toggle} selected={selected} select={selectId} showSpouses={showSpouses} girls={girls} />)}
            </ul>
            {!scopePerson && t.loose.length > 0 && (
              <details className="tree-loose">
                <summary>{tt("{{n}} personnes non rattachées (père absent des données)", { n: t.loose.length })}</summary>
                <ul className="tree-list">
                  {t.loose.map(r => <Node key={r.id} p={r} t={t} script={script} expanded={expanded} toggle={toggle} selected={selected} select={selectId} showSpouses={showSpouses} girls={girls} />)}
                </ul>
              </details>
            )}
          </div>
          {resizer}
          </div>
          {!shared && <aside className={`tree-side sheet sheet-${sel ? sheet : "closed"}`}>{sel && <SheetBar state={sheet} setState={setSheet} title={nameOf(sel, script === "ar" ? "ar" : "lat")} />}{scopeBtns}{card}</aside>}
        </div>
      )}
      {journal && data?.admin && !shared && <ChangeJournal kind="tree" url={`/api/admin/tree/log`} title={tt("Arbres généalogiques")} admin families={families}
        onClose={() => setJournal(false)} onOpen={r => {
          const id = r.personId, p = t?.all.get(id);
          if (p) { setJournal(false); focus(p); return; }
          const f = r.person?.families?.[0];
          if (f) window.location.assign(`/tree?f=${encodeURIComponent(f)}&p=${id}`);
        }} />}
      </div>
    </section>
  );
}

function Label({ p, script }) {
  if (script === "both" && !p.masked) {
    return <><bdi dir="rtl" className="n-ar">{p.nameAr}</bdi> <bdi dir="ltr" className="n-lat">{p.nameLat}</bdi></>;
  }
  return <bdi dir={script === "ar" ? "rtl" : "auto"} className={script === "ar" ? "n-ar" : "n-lat"}>{nameOf(p, script === "ar" ? "ar" : "lat")}</bdi>;
}

function Node({ p, t, script, expanded, toggle, selected, select, showSpouses, girls = false, copy = false }) {
  const { t: tt } = useTranslation();
  // V0.8.52: under a woman, also her children shown under their father (copies, marked ↪)
  const kids = girls ? [...(t.kin.get(p.id) || []), ...(t.dup?.get(p.id) || []).map(c => ({ ...c, dupOf: p.id }))] : t.children.get(p.id) || [];
  const open = expanded.has(p.id);
  const count = (girls ? t.descAll : t.desc).get(p.id) || 0;
  const out = !t.byId.has(p.id);      // V0.8.51: a descendant through a daughter (another line)
  return (
    <li id={copy ? undefined : `node-${p.id}`}>
      <div className={`tree-node ${selected === p.id ? "sel" : ""} ${p.gender === "F" ? "g-f" : p.gender === "M" ? "g-m" : ""} ${p.masked ? "masked" : ""} ${out ? "out" : ""}`}>
        {kids.length
          ? <button className="caret" aria-label={open ? tt("Replier") : tt("Déplier")} aria-expanded={open} onClick={() => toggle(p.id)}>{open ? "▾" : script === "ar" ? "◂" : "▸"}</button>
          : <span className="caret leaf">•</span>}
        <button className="tree-name" onClick={() => select(p.id)}>
          {p.masked && <span aria-hidden="true">👤 </span>}
          {p.dupOf != null && <span className="muted small" title={tt("Aussi affiché sous son père")}>↪ </span>}
          <Label p={p} script={script} />
          {out && !p.masked && (p.familyLat || p.familyAr) && <span className="muted small"> <bdi dir="auto">{script === "ar" ? p.familyAr || p.familyLat : p.familyLat || p.familyAr}</bdi></span>}
        </button>
        {count > 0 && <span className="tree-count" title={tt("Descendants")}>{count}</span>}
        {showSpouses && spousesOf(t, p.id).length > 0 && (
          <span className="tree-spouses">∞ {spousesOf(t, p.id).map((x, i) => <span key={x.marriage.id}>{i > 0 && " · "}<button className="link-btn" onClick={() => select(x.person.id)}><bdi dir="auto">{nameOf(x.person, script === "ar" ? "ar" : "lat")}</bdi></button></span>)}</span>
        )}
      </div>
      {open && kids.length > 0 && (
        <ul className="tree-list">
          {kids.map(c => <Node key={c.id} p={c} t={t} script={script} expanded={expanded} toggle={toggle} selected={selected} select={select} showSpouses={showSpouses} girls={girls} copy={copy || c.dupOf != null} />)}
        </ul>
      )}
    </li>
  );
}
