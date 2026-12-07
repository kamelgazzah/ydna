import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ancestors, nameOf, lineage, searchKey, motherOf } from "../../lib/tree.js";
import { relationship, fill } from "../../lib/treeviz.js";

// View 4 — "Ma lignée": the story from the founding ancestor down to the chosen person, + relationship between two people.
export default function LineageView({ t, persons, script, selected, onSelect }) {
  const { t: tt, i18n } = useTranslation();     // "t" is the tree here
  const p = selected ? t.byId.get(selected) || t.all?.get(selected) || null : null;
  const lookup = t.all || t.byId;     // V0.6.5: the line of a spouse from elsewhere goes up through persons outside this tree
  const [other, setOther] = useState(null);
  const chain = useMemo(() => (p ? [p, ...ancestors(lookup, p)].reverse() : []), [p, t]);   // eslint-disable-line react-hooks/exhaustive-deps
  const rel = useMemo(() => (p && other && t.byId.get(other) ? relationship(t, p, t.byId.get(other), i18n.language) : null), [p, other, t, i18n.language]);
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
        <h2>{tt("Ma lignée")}</h2>
        <p className="muted">{tt("Choisissez une personne (recherche en haut ou clic dans une autre vue) : sa lignée s’affiche depuis l’ancêtre fondateur jusqu’à elle, génération par génération.")}</p>
      </div>
    );
  }

  const both = script === "both";
  const sc = script === "ar" ? "ar" : "lat";

  return (
    <div className="lg">
      <div className="card lg-head">
        <p className="kicker">{tt("Ma lignée")}</p>
        <h2 dir="auto">{p.masked ? "👤" : both ? <><bdi dir="rtl" className="n-ar">{p.nameAr}</bdi> · <bdi>{p.nameLat}</bdi></> : <bdi>{nameOf(p, sc)}</bdi>}</h2>
        <p className="lineage" dir={sc === "ar" ? "rtl" : "ltr"}>{lineage(lookup, p, sc, 40)}</p>
        <p className="muted small">{tt("{{n}} générations depuis l’ancêtre fondateur.", { n: chain.length })}</p>
      </div>

      <ol className="lg-list" ref={listRef}>
        {chain.map((x, i) => {
          // V0.6.5: counted among every loaded person (a line from outside this tree too)
          const all = [...lookup.values()];
          const siblings = x.fatherId != null ? Math.max(0, all.filter(y => y.fatherId === x.fatherId).length - 1) : 0;
          const kids = all.filter(y => y.fatherId === x.id || y.motherId === x.id).length;
          const mother = motherOf(t, x);
          return (
            <li key={x.id} className={`lg-card ${x.id === p.id ? "me" : ""} ${x.masked ? "masked" : ""}`} style={{ transitionDelay: `${Math.min(i, 8) * 40}ms` }}>
              <div className="lg-gen"><span lang="ar">الجيل {i + 1}</span>{i18n.language !== "ar" && <span>{tt("Génération {{n}}", { n: i + 1 })}</span>}</div>
              <button className="lg-body" onClick={() => onSelect(x)}>
                {x.masked ? <strong>👤 {tt("Personne vivante")}</strong> : (
                  <>
                    {script !== "lat" && <bdi dir="rtl" className="n-ar lg-ar">{x.nameAr}</bdi>}
                    {script !== "ar" && <bdi dir="ltr" className="lg-lat">{x.nameLat}</bdi>}
                  </>
                )}
                <span className="muted small lg-meta">
                  {(x.birthYear || x.deathYear) && <><bdi dir="ltr">{x.birthYear || "?"} – {x.deathYear || "?"}</bdi> · </>}
                  {tt("{{kids}} enfant(s) · {{sib}} frère(s)/sœur(s)", { kids, sib: siblings })}
                </span>
                {mother && <span className="small lg-mother">{tt("Mère")} : <bdi dir="auto">{nameOf(mother, sc)}</bdi></span>}
                {x.notes && <bdi dir="auto" className="lg-notes">{x.notes}</bdi>}
              </button>
            </li>
          );
        })}
      </ol>

      <Relationship t={t} persons={persons} p={p} setOther={setOther} other={other} rel={rel} script={script} onSelect={onSelect} />
    </div>
  );
}

function Relationship({ t, persons, p, other, setOther, rel, script, onSelect }) {
  const { t: tt } = useTranslation();
  const [q, setQ] = useState("");
  const sc = script === "ar" ? "ar" : "lat";
  const results = useMemo(() => {
    const k = searchKey(q.trim());
    if (k.length < 2) return [];
    return persons.filter(x => !x.masked && x.id !== p.id && (searchKey(x.nameAr).includes(k) || searchKey(x.nameLat).includes(k))).slice(0, 20);
  }, [q, persons, p]);
  const o = other ? t.byId.get(other) : null;
  const nm = x => <bdi dir="auto">{nameOf(x, sc)}</bdi>;

  return (
    <div className="card lg-rel">
      <h2>{tt("Lien de parenté")}</h2>
      <p className="muted small">{tt("Choisissez une deuxième personne : le chemin passe par leur ancêtre commun le plus proche.")}</p>
      <div className="tree-search">
        <input className="search" placeholder={tt("Rechercher la deuxième personne…")} value={q} onChange={e => setQ(e.target.value)} />
        {results.length > 0 && (
          <ul className="tree-results">
            {results.map(x => <li key={x.id}><button onClick={() => { setOther(x.id); setQ(""); }}><bdi dir="auto">{lineage(t.byId, x, sc, 3)}</bdi></button></li>)}
          </ul>
        )}
      </div>
      {rel && o && (
        <div className="rel-out">
          <p className="rel-label">
            {rel.lca ? fill(tt("{{b}} est {{label}} de {{a}}"), { b: nm(o), label: <strong>{rel.label}</strong>, a: nm(p) })
              : <>{nm(o)} · {nm(p)} : <strong>{rel.label}</strong></>}
            {rel.lca && <> · {fill(tt("ancêtre commun : {{lca}} ({{upA}} et {{upB}} générations)"), {
              lca: <button className="link-btn" onClick={() => onSelect(rel.lca)}>{nm(rel.lca)}</button>, upA: rel.upA, upB: rel.upB,
            })}</>}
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
