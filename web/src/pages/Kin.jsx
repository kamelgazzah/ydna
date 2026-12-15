import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { famLabel } from "../lib/treeLabel.js";
import { relationLabel, sideLabel, LINEAGE } from "../lib/kinText.js";
import { HelpLink } from "../components/help/Help.jsx";

// V0.8.47 — kinship. /persons/:id: the relatives of one person (parents, grandparents, siblings, children, uncles and
// aunts, nephews and nieces, cousins by degree with their side and lineage). /persons/relation?a=…&b=…: the relation
// between two persons (nearest common ancestors, name of the relation, the two branches). The server computes; only the
// persons the user may see are named (others are « masked »).
const pick = (ar, a, b) => (ar ? a || b : b || a) || "";
export const fullName = (p, ar) => (p ? [pick(ar, p.nameAr, p.nameLat), pick(ar, p.familyAr, p.familyLat)].filter(Boolean).join(" ") || "?" : "");
const treeLink = p => (p?.trees?.length ? `/tree?f=${encodeURIComponent(p.trees[0].slug)}&p=${p.id}` : null);

function Who({ p, ar, kin = true }) {
  const { t } = useTranslation();
  if (!p) return null;
  if (p.masked) return <span className="muted">{t("Personne masquée")}</span>;
  const years = p.birthYear || p.deathYear ? ` (${p.birthYear || "?"}${p.deathYear ? `–${p.deathYear}` : ""})` : "";
  return (
    <span className="kin-who">
      {kin ? <Link to={`/persons/${p.id}`} title={t("Parenté de cette personne")}><bdi dir="auto">{fullName(p, ar)}</bdi></Link> : <bdi dir="auto">{fullName(p, ar)}</bdi>}
      {years && <span className="muted small">{years}</span>}
      {treeLink(p) && <Link className="kin-tree" to={treeLink(p)} title={t("Voir dans l’arbre")} aria-label={t("Voir dans l’arbre")}>🌳</Link>}
    </span>
  );
}

function Badges({ x }) {
  const { t } = useTranslation();
  const L = LINEAGE[x.lineage];
  return (
    <span className="kin-badges">
      {x.side && <span className={`kin-b side-${x.side}`}>{t(x.side === "paternal" ? "côté paternel" : "côté maternel")}</span>}
      {x.half && <span className="kin-b">{t(x.half === "paternal" ? "demi, par le père" : "demi, par la mère")}</span>}
      {L && <span className={`kin-b lin-${x.lineage}`} title={t(L.title)}>{L.icon} {t(L.label)}</span>}
    </span>
  );
}

function Section({ title, data, ar, open = false, render, empty }) {
  const { t } = useTranslation();
  if (!data) return null;
  return (
    <details className="kin-sec" open={open || undefined}>
      <summary><span>{title}</span> <span className="kin-n">{data.n}</span></summary>
      {!data.n ? <p className="muted small">{empty || t("Aucune personne connue")}</p> : (
        <ul className="kin-list">
          {data.items.map((x, i) => <li key={x.id ?? i}><Who p={x} ar={ar} />{render?.(x)}</li>)}
          {data.n > data.items.length && <li className="muted small">{t("… et {{n}} autre(s)", { n: data.n - data.items.length })}</li>}
        </ul>
      )}
    </details>
  );
}

export function KinPage() {
  const { t, i18n } = useTranslation();
  const ar = i18n.language === "ar";
  const { id } = useParams();
  const nav = useNavigate();
  const [degree, setDegree] = useState(3);
  const [filter, setFilter] = useState("all");
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true; setErr("");
    api(`/api/tree/kin/${id}?degree=${degree}`).then(x => live && setD(x)).catch(e => live && setErr(e.message));
    return () => { live = false; };
  }, [id, degree]);
  if (err) return <section className="container section"><div className="error" role="alert">{err}</div><p><Link to="/persons">‹ {t("Personnes")}</Link></p></section>;
  if (!d || String(d.person?.id) !== String(id)) return <section className="container section"><p className="muted">{t("Calcul de la parenté…")}</p></section>;
  const p = d.person;
  const keep = x => filter === "all" || (filter === "patri" ? x.lineage === "patri" : x.side === filter);
  const parentOf = x => x.parent && !x.parent.masked ? <span className="muted small"> · {t(x.gender === "F" ? "fille de {{name}}" : "fils de {{name}}", { name: fullName(x.parent, ar) })}</span> : null;
  return (
    <section className="container section kin-page">
      <p className="small"><Link to="/persons">‹ {t("Personnes")}</Link></p>
      <h1 className="kin-title">🔗 {t("Parenté de {{name}}", { name: fullName(p, ar) })} <HelpLink topic="arbre-naviguer" section={7} /></h1>
      <p className="kin-sub">
        {p.father && <span>{t("Père :")} <Who p={p.father} ar={ar} /></span>}
        {p.mother && <span>{t("Mère :")} <Who p={p.mother} ar={ar} /></span>}
        {treeLink(p) && <Link className="btn btn-ghost btn-sm" to={treeLink(p)}>🌳 {t("Voir dans l’arbre")}</Link>}
        {/* V0.8.48: the admin opens the card in the tree with the father / mother form */}
        {d.admin && treeLink(p) && <Link className="btn btn-ghost btn-sm" to={`${treeLink(p)}&edit=father`}>{p.father ? t("Père…") : t("+ Père")}</Link>}
        {d.admin && treeLink(p) && <Link className="btn btn-ghost btn-sm" to={`${treeLink(p)}&edit=mother`}>{p.mother ? t("Mère…") : t("+ Mère")}</Link>}
        <button className="btn btn-ghost btn-sm" onClick={() => nav(`/persons/relation?a=${p.id}`)}>⚖️ {t("Comparer avec une autre personne")}</button>
      </p>
      {d.motherUnknown && <p className="muted small kin-note">ℹ️ {t("La mère n’est pas reliée à une personne de la base : le côté maternel ne peut pas être suivi.")}</p>}
      <div className="kin-grid">
        <Section title={t("Parents")} data={d.parents} ar={ar} open render={x => <Badges x={{ side: null, lineage: null }} />} />
        <Section title={t("Grands-parents")} data={d.grandparents} ar={ar} open render={x => <Badges x={{ side: x.side, lineage: x.lineage }} />} />
        <Section title={t("Arrière-grands-parents")} data={d.greatGrandparents} ar={ar} render={x => <Badges x={{ side: x.side, lineage: x.lineage }} />} />
        <Section title={t("Frères et sœurs")} data={d.siblings} ar={ar} open render={x => <Badges x={{ half: x.half }} />} />
        <Section title={t("Enfants")} data={d.children} ar={ar} open render={x => x.otherParent && !x.otherParent.masked ? <span className="muted small"> · {t(p.gender === "F" ? "père : {{name}}" : "mère : {{name}}", { name: fullName(x.otherParent, ar) })}</span> : null} />
        <Section title={t("Oncles et tantes")} data={d.uncles} ar={ar} render={x => <Badges x={{ side: x.side, lineage: x.lineage }} />} />
        <Section title={t("Neveux et nièces")} data={d.nephews} ar={ar} render={x => parentOf(x)} />
      </div>
      <div className="kin-cousins-head">
        <h2>{t("Cousins")}</h2>
        <label className="small">{t("Jusqu’au degré")} <select className="search" value={degree} onChange={e => setDegree(Number(e.target.value))}>
          {Array.from({ length: d.maxDegree }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}</select></label>
        <div className="seg" role="group" aria-label={t("Filtre")}>
          {[["all", "Tous"], ["paternal", "Côté paternel"], ["maternal", "Côté maternel"], ["patri", "👨 Lignée paternelle"]].map(([k, l]) =>
            <button key={k} className={filter === k ? "seg-btn active" : "seg-btn"} aria-pressed={filter === k} onClick={() => setFilter(k)}>{t(l)}</button>)}
        </div>
      </div>
      <p className="muted small">{t("1er degré : cousins germains (mêmes grands-parents) ; 2e degré : mêmes arrière-grands-parents ; et ainsi de suite.")}</p>
      {d.cousins.map(c => {
        const items = c.items.filter(keep);
        return (
          <Section key={c.degree} title={c.degree === 1 ? t("Cousins germains (1er degré)") : t("Cousins du {{n}}e degré", { n: c.degree })}
            data={{ n: filter === "all" ? c.n : items.length, items }} ar={ar} open={c.degree === 1}
            render={x => <>{parentOf(x)}<Badges x={{ side: x.side, lineage: x.lineage }} /></>} />
        );
      })}
    </section>
  );
}

/** a person chosen by search (the same search as the « Personnes » page) */
function PersonPick({ value, onPick, label }) {
  const { t, i18n } = useTranslation();
  const ar = i18n.language === "ar";
  const [q, setQ] = useState("");
  const [res, setRes] = useState(null);
  const timer = useRef(null);
  const typed = v => {
    setQ(v); clearTimeout(timer.current);
    if (v.trim().length < 2) { setRes(null); return; }
    timer.current = setTimeout(() => api(`/api/tree/persons?q=${encodeURIComponent(v.trim())}`).then(d => setRes(d.persons.slice(0, 12))).catch(() => setRes([])), 300);
  };
  return (
    <div className="kin-pick">
      <span className="kin-pick-label">{label}</span>
      {value ? (
        <span className="kin-picked"><Who p={value} ar={ar} /> <button className="link-btn small" onClick={() => onPick(null)}>{t("Changer")}</button></span>
      ) : (
        <div className="kin-pick-box">
          <input className="search" type="search" value={q} onChange={e => typed(e.target.value)} placeholder={t("Rechercher : prénom, « Ali ben Mohamed », nom de famille…")} aria-label={label} />
          {res && (
            <ul className="kin-pick-res" role="listbox">
              {!res.length && <li className="muted small">{t("Aucun résultat")}</li>}
              {res.map(p => (
                <li key={p.id}><button type="button" onClick={() => { onPick(p); setQ(""); setRes(null); }}>
                  <bdi dir="auto">{fullName(p, ar)}</bdi>
                  <span className="muted small"> {p.father && !p.father.masked ? `· ${t(p.gender === "F" ? "fille de {{name}}" : "fils de {{name}}", { name: p.father.id ? fullName(p.father, ar) : pick(ar, p.father.typedAr, p.father.typedLat) })}` : ""}
                    {p.trees?.[0] ? ` · 🌳 ${famLabel(p.trees[0], ar)}` : ""}</span>
                </button></li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function RelationPage() {
  const { t, i18n } = useTranslation();
  const ar = i18n.language === "ar";
  const [params, setParams] = useSearchParams();
  const ids = [params.get("a"), params.get("b")];
  const [people, setPeople] = useState([null, null]);
  const [r, setR] = useState(null);
  const [err, setErr] = useState("");
  // a person given in the address: read her with the relation (or alone while the other one is missing)
  useEffect(() => {
    setErr(""); setR(null);
    const [a, b] = ids;
    if (a && b) api(`/api/tree/kin/${a}/${b}`).then(x => { setR(x); setPeople([x.a, x.b]); }).catch(e => setErr(e.message));
    else if (a || b) api(`/api/tree/kin/${a || b}?degree=1`).then(x => setPeople(a ? [x.person, null] : [null, x.person])).catch(e => setErr(e.message));
    else setPeople([null, null]);
  }, [ids[0], ids[1]]);   // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (k, p) => { const n = new URLSearchParams(params); if (p) n.set(k, p.id); else n.delete(k); setParams(n, { replace: true }); };
  const swap = () => { const n = new URLSearchParams(); if (ids[1]) n.set("a", ids[1]); if (ids[0]) n.set("b", ids[0]); setParams(n, { replace: true }); };
  const A = people[0], B = people[1];
  let sentence = null;
  if (r?.self) sentence = t("C’est la même personne.");
  else if (r?.blood) sentence = t("{{b}} est {{rel}} de {{a}}.", { b: fullName(B, ar), a: fullName(A, ar), rel: relationLabel(t, r.blood, r.blood.genderB) });
  else if (r?.alliance?.kind === "spouse") sentence = t(r.alliance.genderB === "F" ? "{{b}} est l’épouse de {{a}}." : "{{b}} est l’époux de {{a}}.", { a: fullName(A, ar), b: fullName(B, ar) });
  else if (r?.alliance) {
    const al = r.alliance, sp = fullName(al.spouse, ar);
    const rel = relationLabel(t, { da: al.da, db: al.db, half: al.half }, al.genderB);
    sentence = al.spouseOf === "a" ? t("Par alliance : {{b}} est {{rel}} de {{s}}, conjoint(e) de {{a}}.", { a: fullName(A, ar), b: fullName(B, ar), s: sp, rel })
      : t("Par alliance : {{a}} est {{rel}} de {{s}}, conjoint(e) de {{b}}.", { a: fullName(A, ar), b: fullName(B, ar), s: sp, rel });
  } else if (r?.none) sentence = t("Aucune parenté connue dans la base entre ces deux personnes (ni par le sang, ni par un mariage).");
  const bl = r?.blood, L = bl && LINEAGE[bl.lineage];
  const yDna = bl?.lineage === "patri" && A?.gender === "M" && B?.gender === "M";
  return (
    <section className="container section kin-page">
      <p className="small"><Link to="/persons">‹ {t("Personnes")}</Link></p>
      <h1 className="kin-title">⚖️ {t("Parenté entre deux personnes")} <HelpLink topic="arbre-naviguer" section={7} /></h1>
      <div className="kin-pair">
        <PersonPick label={t("Personne A")} value={A} onPick={p => choose("a", p)} />
        <button className="btn btn-ghost btn-sm kin-swap" onClick={swap} disabled={!ids[0] && !ids[1]} title={t("Inverser")} aria-label={t("Inverser")}>⇄</button>
        <PersonPick label={t("Personne B")} value={B} onPick={p => choose("b", p)} />
      </div>
      {err && <div className="error" role="alert">{err}</div>}
      {ids[0] && ids[1] && !r && !err && <p className="muted">{t("Calcul de la parenté…")}</p>}
      {sentence && (
        <div className="kin-result card">
          <p className="kin-sentence"><bdi dir="auto">{sentence}</bdi></p>
          {bl && (
            <p className="small">
              {t("Ancêtre(s) commun(s) le(s) plus proche(s) :")} {bl.common.map((c, i) => <span key={i}>{i > 0 && " & "}<Who p={c} ar={ar} /></span>)}
              {bl.da > 0 && bl.db > 0 && <>{" · "}{t("{{a}} génération(s) au-dessus de A, {{b}} au-dessus de B", { a: bl.da, b: bl.db })}</>}
              {sideLabel(t, bl) && <> · <span className={`kin-b side-${bl.sideA}`}>{sideLabel(t, bl)}</span></>}
              {L && <> · <span className={`kin-b lin-${bl.lineage}`} title={t(L.title)}>{L.icon} {t(L.label)}</span></>}
            </p>
          )}
          {yDna && <p className="small kin-note">🧬 {t("Deux hommes reliés uniquement par les pères : le même ADN-Y est attendu (sauf erreur de filiation ou mutation récente).")}</p>}
          {bl && bl.da > 0 && bl.db > 0 && (
            <div className="kin-branches">
              {[["A", bl.branchA], ["B", bl.branchB]].map(([k, br]) => (
                <ol key={k} className="kin-branch" aria-label={t(k === "A" ? "Branche de A" : "Branche de B")}>
                  {[...br].reverse().map((x, i) => <li key={i} className={i === 0 ? "top" : i === br.length - 1 ? "end" : undefined}><Who p={x} ar={ar} /></li>)}
                </ol>
              ))}
            </div>
          )}
          {bl && (bl.da === 0 || bl.db === 0) && (
            <ol className="kin-branch single">
              {[...(bl.da === 0 ? bl.branchB : bl.branchA)].reverse().map((x, i, arr) => <li key={i} className={i === 0 ? "top" : i === arr.length - 1 ? "end" : undefined}><Who p={x} ar={ar} /></li>)}
            </ol>
          )}
        </div>
      )}
      {!ids[0] || !ids[1] ? <p className="muted small">{t("Choisissez deux personnes : l’application cherche leurs ancêtres communs les plus proches et nomme la relation.")}</p> : null}
    </section>
  );
}
