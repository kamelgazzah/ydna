import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { buildTree, ancestors, nameOf, lineage, searchKey } from "../lib/tree.js";
import PersonCard from "../components/tree/PersonCard.jsx";
import ViewBoundary from "../components/tree/ViewBoundary.jsx";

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

export default function Tree() {
  const { t: tt, i18n } = useTranslation();     // "t" is the tree here
  const [params, setParams] = useSearchParams();
  const [families, setFamilies] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [script, setScript] = useState(() => localStorage.getItem("tree.script") || "both");
  const [expanded, setExpanded] = useState(new Set());
  const [selected, setSelected] = useState(null);
  const [query, setQuery] = useState("");
  const [view, setView] = useState(() => (VIEWS.some(v => v.id === localStorage.getItem("tree.view")) ? localStorage.getItem("tree.view") : "graph"));
  const [focusReq, setFocusReq] = useState(null);      // { id, n } asks the graphical views to centre on a person
  const [pendingFocus, setPendingFocus] = useState(null);   // person to focus once the rebuilt tree contains it
  const [scope, setScope] = useState(null);       // { mode: "from" | "to", id }: show from / up to a person
  const [full, setFull] = useState(false);        // full screen (native when available, CSS overlay otherwise)
  const stageRef = useRef(null);
  const slug = params.get("f") || families?.[0]?.slug;
  useEffect(() => { localStorage.setItem("tree.view", view); }, [view]);

  useEffect(() => { api("/api/tree/families").then(d => setFamilies(d.families)).catch(e => setError(e.message)); }, []);

  useEffect(() => {
    if (!slug) return;
    setData(null); setSelected(null); setError(""); setScope(null);
    api(`/api/tree/families/${encodeURIComponent(slug)}`)
      .then(d => {
        setData(d);
        const t = buildTree(d.persons);
        // open the first three generations of the main branch
        const open = new Set();
        const walk = (p, depth) => { if (depth >= 3) return; open.add(p.id); for (const c of t.children.get(p.id) || []) walk(c, depth + 1); };
        t.roots.forEach(r => walk(r, 0));
        setExpanded(open);
      })
      .catch(e => setError(e.message));
  }, [slug]);

  useEffect(() => { localStorage.setItem("tree.script", script); }, [script]);

  const t = useMemo(() => (data ? buildTree(data.persons) : null), [data]);
  // Tree actually displayed: whole family, or the descendants of a person ("from"), or his line of ancestors ("to")
  const scopePerson = scope && t?.byId.get(scope.id);
  const tv = useMemo(() => {
    if (!t || !scopePerson) return t;
    const keep = new Set([scopePerson.id]);
    if (scope.mode === "from") {
      const stack = [scopePerson];
      while (stack.length) for (const c of t.children.get(stack.pop().id) || []) { keep.add(c.id); stack.push(c); }
    } else for (const a of ancestors(t.byId, scopePerson)) keep.add(a.id);
    return buildTree(data.persons.filter(p => keep.has(p.id)));
  }, [t, scopePerson, scope?.mode, data]);   // eslint-disable-line react-hooks/exhaustive-deps
  const viewKey = scopePerson ? `${scope.mode}-${scope.id}` : "all";

  // list view: open the partial tree (whole line of ancestors, or the first generations below the person)
  useEffect(() => {
    if (!scopePerson || !tv) return;
    setExpanded(e => { const n = new Set(e); for (const id of tv.children.keys()) if (scope.mode === "to" || id === scopePerson.id) n.add(id); return n; });
  }, [viewKey]);   // eslint-disable-line react-hooks/exhaustive-deps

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

  const results = useMemo(() => {
    const q = searchKey(query.trim());
    if (!t || q.length < 2) return [];
    return data.persons.filter(p => !p.masked && (searchKey(p.nameAr).includes(q) || searchKey(p.nameLat).includes(q))).slice(0, 40);
  }, [query, t, data]);

  const focus = p => {
    if (tv && !tv.byId.has(p.id)) setScope(null);     // person outside the partial view: back to the whole tree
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

  const selectPerson = p => setSelected(p.id);
  const toggle = id => setExpanded(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const expandAll = () => setExpanded(new Set(data.persons.filter(p => t.children.has(p.id)).map(p => p.id)));
  const collapse = () => setExpanded(new Set(t.roots.map(r => r.id)));

  // Admin edits: update the local list (the tree and every view are rebuilt from it)
  const onSaved = (person, moved) => {
    setData(d => ({ ...d, persons: d.persons.map(p => (p.id === person.id ? { ...p, ...person } : p)) }));
    if (moved) { setPendingFocus(person.id); setNotice(tt("Personne déplacée avec sa descendance.")); }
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
  useEffect(() => { if (!notice) return; const id = setTimeout(() => setNotice(""), 5000); return () => clearTimeout(id); }, [notice]);

  if (error) return <section className="container page"><h1>{tt("Arbre généalogique")}</h1><p className="error">{error}</p></section>;
  if (!families) return <div className="center muted">{tt("Chargement…")}</div>;
  if (!families.length) {
    return (
      <section className="container page">
        <p className="kicker">{tt("Arbre généalogique")}</p>
        <h1>{tt("Accès en attente")}</h1>
        <div className="card"><p>{tt("Votre accès à l’arbre de votre famille n’a pas encore été validé par l’administrateur.")}</p>
          <p className="muted small">{tt("Dès qu’il sera accordé, l’arbre apparaîtra sur cette page.")}</p></div>
      </section>
    );
  }

  const sel = selected && t?.byId.get(selected);
  const scopeBtns = sel && (
    <div className="scope-actions">
      <button className="btn btn-ghost btn-sm" onClick={() => setScope({ mode: "from", id: sel.id })} disabled={!t.children.has(sel.id)}
        title={tt("Afficher cette personne et toute sa descendance")}>↧ {tt("À partir de cette personne")}</button>
      <button className="btn btn-ghost btn-sm" onClick={() => setScope({ mode: "to", id: sel.id })} disabled={!ancestors(t.byId, sel).length}
        title={tt("Afficher la lignée des ancêtres jusqu’à cette personne")}>↥ {tt("Jusqu’à cette personne")}</button>
    </div>
  );
  const fam = families.find(f => f.slug === slug);
  const famName = f => (i18n.language === "ar" ? f.nameAr || f.nameLat : f.nameLat) || f.slug;
  const card = sel
    ? <PersonCard p={sel} t={t} admin={data.admin} script={script} slug={slug} onSelect={focus} onSaved={onSaved} onCreated={onCreated} onDeleted={onDeleted} />
    : <div className="card muted">{tt("Cliquez sur une personne pour voir sa fiche.")}{data?.admin && <> {tt("Les boutons d’édition (ajouter, modifier, déplacer, supprimer) sont sur la fiche.")}</>}</div>;

  return (
    <section className="container page tree-page">
      <div className="admin-head">
        <div>
          <p className="kicker">{tt("Arbre généalogique")}</p>
          <h1>{i18n.language === "ar"
            ? <>{fam?.nameAr && <bdi className="ar-title" dir="rtl">{fam.nameAr}</bdi>} <bdi dir="ltr">{fam?.nameLat || slug}</bdi></>
            : <><bdi>{fam?.nameLat || slug}</bdi> {fam?.nameAr && <bdi className="ar-title" dir="rtl">{fam.nameAr}</bdi>}</>}</h1>
        </div>
        {families.length > 1 && (
          <select className="search" value={slug} onChange={e => setParams({ f: e.target.value })} aria-label={tt("Famille")}>
            {families.map(f => <option key={f.slug} value={f.slug}>{famName(f)}</option>)}
          </select>
        )}
      </div>

      <div className="tree-views" role="tablist" aria-label={tt("Affichage")}>
        {VIEWS.map(v => (
          <button key={v.id} role="tab" aria-selected={view === v.id} className={view === v.id ? "tab active" : "tab"} onClick={() => setView(v.id)}>{tt(v.label)}</button>
        ))}
      </div>

      <div ref={stageRef} className={full ? "tree-stage full" : "tree-stage"}>
      <div className="tree-toolbar card">
        <div className="seg" role="group" aria-label={tt("Écriture des noms")}>
          {SCRIPTS.map(s => <button key={s.id} className={script === s.id ? "seg-btn active" : "seg-btn"} onClick={() => setScript(s.id)}>{s.label}</button>)}
        </div>
        <div className="tree-search">
          <input className="search" placeholder={tt("Rechercher un prénom (arabe ou latin)…")} value={query} onChange={e => setQuery(e.target.value)} />
          {results.length > 0 && (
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
        <button className="btn btn-ghost btn-sm full-btn" onClick={toggleFull} aria-pressed={full} title={full ? tt("Quitter le plein écran") : tt("Plein écran")}>
          {full ? "✕" : "⛶"}<span className="btn-label"> {full ? tt("Quitter le plein écran") : tt("Plein écran")}</span></button>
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
            {" · "}{tt("{{n}} personnes", { n: tv.byId.size })}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setScope(null)}>{tt("Arbre complet")}</button>
        </div>
      )}
      {notice && <p className="success small" role="status">{notice}</p>}

      {!t ? <p className="muted">{tt("Chargement de l’arbre…")}</p> : view !== "list" ? (
        <div className={view === "lineage" ? "tree-layout" : "tree-layout viz-layout"}>
          <div className="viz-main">
            <ViewBoundary view={view}><Suspense fallback={<div className="card center muted">{tt("Chargement de la vue…")}</div>}>
              {view === "graph" && <GraphView key={viewKey} openAll={scope?.mode === "to"} t={tv} family={fam} script={script} selected={selected} onSelect={selectPerson} focus={focusReq} />}
              {view === "sunburst" && <SunburstView key={viewKey} t={tv} family={fam} script={script} selected={selected} onSelect={selectPerson} focus={focusReq} />}
              {view === "lineage" && <LineageView t={t} persons={data.persons} script={script} selected={selected} onSelect={selectPerson} />}
              {view === "poster" && <PosterView key={viewKey} t={tv} family={fam} script={script} selected={selected} onSelect={selectPerson} />}
              {view === "public" && <PublicView key={viewKey} openAll={scope?.mode === "to"} scopeKey={viewKey} full={t} t={tv} family={fam} script={script} selected={selected} onSelect={selectPerson} focus={focusReq} />}
              {view === "galaxy" && <GalaxyView key={viewKey} t={tv} family={fam} script={script} selected={selected} onSelect={selectPerson} />}
            </Suspense></ViewBoundary>
          </div>
          <aside className="tree-side">{scopeBtns}{card}</aside>
        </div>
      ) : (
        <div className="tree-layout">
          <div className="card tree-box" dir={script === "ar" ? "rtl" : "ltr"}>
            <p className="muted small">{tt("{{n}} personnes · {{m}} masquées (personnes vivantes sans consentement)", { n: data.persons.length, m: data.persons.filter(p => p.masked).length })}</p>
            <ul className="tree-list root">
              {tv.roots.map(r => <Node key={r.id} p={r} t={tv} script={script} expanded={expanded} toggle={toggle} selected={selected} select={setSelected} />)}
            </ul>
            {!scopePerson && t.loose.length > 0 && (
              <details className="tree-loose">
                <summary>{tt("{{n}} personnes non rattachées (père absent des données)", { n: t.loose.length })}</summary>
                <ul className="tree-list">
                  {t.loose.map(r => <Node key={r.id} p={r} t={t} script={script} expanded={expanded} toggle={toggle} selected={selected} select={setSelected} />)}
                </ul>
              </details>
            )}
          </div>
          <aside className="tree-side">{scopeBtns}{card}</aside>
        </div>
      )}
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

function Node({ p, t, script, expanded, toggle, selected, select }) {
  const { t: tt } = useTranslation();
  const kids = t.children.get(p.id) || [];
  const open = expanded.has(p.id);
  const count = t.desc.get(p.id) || 0;
  return (
    <li id={`node-${p.id}`}>
      <div className={`tree-node ${selected === p.id ? "sel" : ""} ${p.gender === "F" ? "g-f" : p.gender === "M" ? "g-m" : ""} ${p.masked ? "masked" : ""}`}>
        {kids.length
          ? <button className="caret" aria-label={open ? tt("Replier") : tt("Déplier")} aria-expanded={open} onClick={() => toggle(p.id)}>{open ? "▾" : script === "ar" ? "◂" : "▸"}</button>
          : <span className="caret leaf">•</span>}
        <button className="tree-name" onClick={() => select(p.id)}>
          {p.masked && <span aria-hidden="true">👤 </span>}
          <Label p={p} script={script} />
        </button>
        {count > 0 && <span className="tree-count" title={tt("Descendants")}>{count}</span>}
      </div>
      {open && kids.length > 0 && (
        <ul className="tree-list">
          {kids.map(c => <Node key={c.id} p={c} t={t} script={script} expanded={expanded} toggle={toggle} selected={selected} select={select} />)}
        </ul>
      )}
    </li>
  );
}
