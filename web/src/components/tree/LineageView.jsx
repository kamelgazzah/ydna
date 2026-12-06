import { useEffect, useMemo, useRef, useState } from "react";
import { ancestors, nameOf, lineage, searchKey } from "../../lib/tree.js";
import { relationship } from "../../lib/treeviz.js";

// View 4 — "Ma lignée": the story from the founding ancestor down to the chosen person, + relationship between two people.
export default function LineageView({ t, persons, script, selected, onSelect }) {
  const p = selected ? t.byId.get(selected) : null;
  const [other, setOther] = useState(null);
  const chain = useMemo(() => (p ? [p, ...ancestors(t.byId, p)].reverse() : []), [p, t]);
  const rel = useMemo(() => (p && other ? relationship(t, p, t.byId.get(other)) : null), [p, other, t]);
  const listRef = useRef(null);

  // reveal cards while scrolling
  useEffect(() => {
    const els = listRef.current?.querySelectorAll(".lg-card") || [];
    const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && e.target.classList.add("in")), { threshold: 0.15 });
    els.forEach(el => io.observe(el));
    return () => io.disconnect();
  }, [chain]);

  if (!p) {
    return (
      <div className="card lg-empty">
        <h2>Ma lignée</h2>
        <p className="muted">Choisissez une personne (recherche en haut ou clic dans une autre vue) : sa lignée s’affiche depuis l’ancêtre fondateur jusqu’à elle, génération par génération.</p>
      </div>
    );
  }

  const both = script === "both";
  const sc = script === "ar" ? "ar" : "lat";

  return (
    <div className="lg">
      <div className="card lg-head">
        <p className="kicker">Ma lignée</p>
        <h2 dir="auto">{p.masked ? "👤" : both ? <><bdi dir="rtl" className="n-ar">{p.nameAr}</bdi> · {p.nameLat}</> : nameOf(p, sc)}</h2>
        <p className="lineage" dir={sc === "ar" ? "rtl" : "ltr"}>{lineage(t.byId, p, sc, 40)}</p>
        <p className="muted small">{chain.length} générations depuis l’ancêtre fondateur.</p>
      </div>

      <ol className="lg-list" ref={listRef}>
        {chain.map((x, i) => {
          const siblings = x.fatherId != null ? (t.children.get(x.fatherId) || []).length - 1 : 0;
          const kids = (t.children.get(x.id) || []).length;
          return (
            <li key={x.id} className={`lg-card ${x.id === p.id ? "me" : ""} ${x.masked ? "masked" : ""}`} style={{ transitionDelay: `${Math.min(i, 8) * 40}ms` }}>
              <div className="lg-gen"><span>الجيل {i + 1}</span><span>Génération {i + 1}</span></div>
              <button className="lg-body" onClick={() => onSelect(x)}>
                {x.masked ? <strong>👤 Personne vivante</strong> : (
                  <>
                    {script !== "lat" && <bdi dir="rtl" className="n-ar lg-ar">{x.nameAr}</bdi>}
                    {script !== "ar" && <span className="lg-lat">{x.nameLat}</span>}
                  </>
                )}
                <span className="muted small lg-meta">
                  {(x.birthYear || x.deathYear) && <>{x.birthYear || "?"} – {x.deathYear || "?"} · </>}
                  {kids} enfant(s) · {siblings} frère(s)/sœur(s)
                </span>
                {x.notes && <bdi dir="auto" className="lg-notes">{x.notes}</bdi>}
              </button>
            </li>
          );
        })}
      </ol>

      <Relationship t={t} persons={persons} p={p} other={other} setOther={setOther} rel={rel} script={script} onSelect={onSelect} />
    </div>
  );
}

function Relationship({ t, persons, p, other, setOther, rel, script, onSelect }) {
  const [q, setQ] = useState("");
  const sc = script === "ar" ? "ar" : "lat";
  const results = useMemo(() => {
    const k = searchKey(q.trim());
    if (k.length < 2) return [];
    return persons.filter(x => !x.masked && x.id !== p.id && (searchKey(x.nameAr).includes(k) || searchKey(x.nameLat).includes(k))).slice(0, 20);
  }, [q, persons, p]);
  const o = other ? t.byId.get(other) : null;

  return (
    <div className="card lg-rel">
      <h2>Lien de parenté</h2>
      <p className="muted small">Choisissez une deuxième personne : le chemin passe par leur ancêtre commun le plus proche.</p>
      <div className="tree-search">
        <input className="search" placeholder="Rechercher la deuxième personne…" value={q} onChange={e => setQ(e.target.value)} />
        {results.length > 0 && (
          <ul className="tree-results">
            {results.map(x => <li key={x.id}><button onClick={() => { setOther(x.id); setQ(""); }}><bdi dir="auto">{lineage(t.byId, x, sc, 3)}</bdi></button></li>)}
          </ul>
        )}
      </div>
      {rel && o && (
        <div className="rel-out">
          <p className="rel-label">
            <bdi dir="auto">{nameOf(o, sc)}</bdi> est <strong>{rel.label}</strong> de <bdi dir="auto">{nameOf(p, sc)}</bdi>
            {rel.lca && <> · ancêtre commun : <button className="link-btn" onClick={() => onSelect(rel.lca)}><bdi dir="auto">{nameOf(rel.lca, sc)}</bdi></button> ({rel.upA} et {rel.upB} générations)</>}
          </p>
          {rel.lca && (
            <div className="rel-paths">
              <Path list={rel.pathA} sc={sc} onSelect={onSelect} />
              <Path list={rel.pathB} sc={sc} onSelect={onSelect} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Path({ list, sc, onSelect }) {
  return (
    <ol className="rel-path">
      {list.map((x, i) => (
        <li key={x.id} className={i === list.length - 1 ? "lca" : ""}>
          <button className="link-btn" onClick={() => onSelect(x)}><bdi dir="auto">{x.masked ? "👤" : nameOf(x, sc)}</bdi></button>
        </li>
      ))}
    </ol>
  );
}
