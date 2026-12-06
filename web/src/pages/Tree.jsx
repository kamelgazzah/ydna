import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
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

const SCRIPTS = [{ id: "ar", label: "عربي" }, { id: "lat", label: "Latin" }, { id: "both", label: "عربي + Latin" }];
const VIEWS = [
  { id: "graph", label: "Arbre" },
  { id: "sunburst", label: "Éventail" },
  { id: "lineage", label: "Ma lignée" },
  { id: "poster", label: "Poster" },
  { id: "galaxy", label: "Galaxie 3D" },
  { id: "list", label: "Liste" },
];

export default function Tree() {
  const [params, setParams] = useSearchParams();
  const [families, setFamilies] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [script, setScript] = useState(() => localStorage.getItem("tree.script") || "both");
  const [expanded, setExpanded] = useState(new Set());
  const [selected, setSelected] = useState(null);
  const [query, setQuery] = useState("");
  const [view, setView] = useState(() => (VIEWS.some(v => v.id === localStorage.getItem("tree.view")) ? localStorage.getItem("tree.view") : "graph"));
  const [focusReq, setFocusReq] = useState(null);      // { id, n } asks the graphical views to centre on a person
  const slug = params.get("f") || families?.[0]?.slug;
  useEffect(() => { localStorage.setItem("tree.view", view); }, [view]);

  useEffect(() => { api("/api/tree/families").then(d => setFamilies(d.families)).catch(e => setError(e.message)); }, []);

  useEffect(() => {
    if (!slug) return;
    setData(null); setSelected(null); setError("");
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

  const results = useMemo(() => {
    const q = searchKey(query.trim());
    if (!t || q.length < 2) return [];
    return data.persons.filter(p => !p.masked && (searchKey(p.nameAr).includes(q) || searchKey(p.nameLat).includes(q))).slice(0, 40);
  }, [query, t, data]);

  const focus = p => {
    const open = new Set(expanded);
    for (const a of ancestors(t.byId, p)) open.add(a.id);
    setExpanded(open);
    setSelected(p.id);
    setQuery("");
    setFocusReq(r => ({ id: p.id, n: (r?.n || 0) + 1 }));
    setTimeout(() => document.getElementById(`node-${p.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 50);
  };
  const selectPerson = p => setSelected(p.id);
  const toggle = id => setExpanded(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const expandAll = () => setExpanded(new Set(data.persons.filter(p => t.children.has(p.id)).map(p => p.id)));
  const collapse = () => setExpanded(new Set(t.roots.map(r => r.id)));

  const onSaved = person => setData(d => ({ ...d, persons: d.persons.map(p => (p.id === person.id ? { ...p, ...person } : p)) }));

  if (error) return <section className="container page"><h1>Arbre généalogique</h1><p className="error">{error}</p></section>;
  if (!families) return <div className="center muted">Chargement…</div>;
  if (!families.length) {
    return (
      <section className="container page">
        <p className="kicker">Arbre généalogique</p>
        <h1>Accès en attente</h1>
        <div className="card"><p>Votre accès à l’arbre de votre famille n’a pas encore été validé par l’administrateur.</p>
          <p className="muted small">Dès qu’il sera accordé, l’arbre apparaîtra sur cette page.</p></div>
      </section>
    );
  }

  const sel = selected && t?.byId.get(selected);
  const fam = families.find(f => f.slug === slug);

  return (
    <section className="container page tree-page">
      <div className="admin-head">
        <div>
          <p className="kicker">Arbre généalogique</p>
          <h1>{fam?.nameLat || slug} {fam?.nameAr && <bdi className="ar-title" dir="rtl">{fam.nameAr}</bdi>}</h1>
        </div>
        {families.length > 1 && (
          <select className="search" value={slug} onChange={e => setParams({ f: e.target.value })} aria-label="Famille">
            {families.map(f => <option key={f.slug} value={f.slug}>{f.nameLat || f.slug}</option>)}
          </select>
        )}
      </div>

      <div className="tree-views" role="tablist" aria-label="Affichage">
        {VIEWS.map(v => (
          <button key={v.id} role="tab" aria-selected={view === v.id} className={view === v.id ? "tab active" : "tab"} onClick={() => setView(v.id)}>{v.label}</button>
        ))}
      </div>

      <div className="tree-toolbar card">
        <div className="seg" role="group" aria-label="Écriture des noms">
          {SCRIPTS.map(s => <button key={s.id} className={script === s.id ? "seg-btn active" : "seg-btn"} onClick={() => setScript(s.id)}>{s.label}</button>)}
        </div>
        <div className="tree-search">
          <input className="search" placeholder="Rechercher un prénom (arabe ou latin)…" value={query} onChange={e => setQuery(e.target.value)} />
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
        {view === "list" && (
          <div className="actions">
            <button className="btn btn-ghost btn-sm" onClick={collapse} disabled={!t}>Replier</button>
            <button className="btn btn-ghost btn-sm" onClick={expandAll} disabled={!t}>Tout déplier</button>
          </div>
        )}
      </div>

      {!t ? <p className="muted">Chargement de l’arbre…</p> : view !== "list" ? (
        <div className={view === "lineage" ? "tree-layout" : "tree-layout viz-layout"}>
          <div className="viz-main">
            <ViewBoundary view={view}><Suspense fallback={<div className="card center muted">Chargement de la vue…</div>}>
              {view === "graph" && <GraphView t={t} family={fam} script={script} selected={selected} onSelect={selectPerson} focus={focusReq} />}
              {view === "sunburst" && <SunburstView t={t} family={fam} script={script} selected={selected} onSelect={selectPerson} focus={focusReq} />}
              {view === "lineage" && <LineageView t={t} persons={data.persons} script={script} selected={selected} onSelect={selectPerson} />}
              {view === "poster" && <PosterView t={t} family={fam} script={script} selected={selected} onSelect={selectPerson} />}
              {view === "galaxy" && <GalaxyView t={t} family={fam} script={script} selected={selected} onSelect={selectPerson} />}
            </Suspense></ViewBoundary>
          </div>
          <aside className="tree-side">
            {sel
              ? <PersonCard p={sel} t={t} admin={data.admin} script={script} onSelect={focus} onSaved={onSaved} />
              : <div className="card muted">Cliquez sur une personne pour voir sa fiche.</div>}
          </aside>
        </div>
      ) : (
        <div className="tree-layout">
          <div className="card tree-box" dir={script === "ar" ? "rtl" : "ltr"}>
            <p className="muted small">{data.persons.length} personnes · {data.persons.filter(p => p.masked).length} masquées (personnes vivantes sans consentement)</p>
            <ul className="tree-list root">
              {t.roots.map(r => <Node key={r.id} p={r} t={t} script={script} expanded={expanded} toggle={toggle} selected={selected} select={setSelected} />)}
            </ul>
            {t.loose.length > 0 && (
              <details className="tree-loose">
                <summary>{t.loose.length} personnes non rattachées (père absent des données)</summary>
                <ul className="tree-list">
                  {t.loose.map(r => <Node key={r.id} p={r} t={t} script={script} expanded={expanded} toggle={toggle} selected={selected} select={setSelected} />)}
                </ul>
              </details>
            )}
          </div>
          <aside className="tree-side">
            {sel
              ? <PersonCard p={sel} t={t} admin={data.admin} script={script} onSelect={focus} onSaved={onSaved} />
              : <div className="card muted">Cliquez sur une personne pour voir sa fiche.</div>}
          </aside>
        </div>
      )}
    </section>
  );
}

function Label({ p, script }) {
  if (script === "both" && !p.masked) {
    return <><bdi dir="rtl" className="n-ar">{p.nameAr}</bdi> <span className="n-lat">{p.nameLat}</span></>;
  }
  return <bdi dir={script === "ar" ? "rtl" : "auto"} className={script === "ar" ? "n-ar" : "n-lat"}>{nameOf(p, script === "ar" ? "ar" : "lat")}</bdi>;
}

function Node({ p, t, script, expanded, toggle, selected, select }) {
  const kids = t.children.get(p.id) || [];
  const open = expanded.has(p.id);
  const count = t.desc.get(p.id) || 0;
  return (
    <li id={`node-${p.id}`}>
      <div className={`tree-node ${selected === p.id ? "sel" : ""} ${p.gender === "F" ? "g-f" : p.gender === "M" ? "g-m" : ""} ${p.masked ? "masked" : ""}`}>
        {kids.length
          ? <button className="caret" aria-label={open ? "Replier" : "Déplier"} aria-expanded={open} onClick={() => toggle(p.id)}>{open ? "▾" : script === "ar" ? "◂" : "▸"}</button>
          : <span className="caret leaf">•</span>}
        <button className="tree-name" onClick={() => select(p.id)}>
          {p.masked && <span aria-hidden="true">👤 </span>}
          <Label p={p} script={script} />
        </button>
        {count > 0 && <span className="tree-count" title="Descendants">{count}</span>}
      </div>
      {open && kids.length > 0 && (
        <ul className="tree-list">
          {kids.map(c => <Node key={c.id} p={c} t={t} script={script} expanded={expanded} toggle={toggle} selected={selected} select={select} />)}
        </ul>
      )}
    </li>
  );
}
