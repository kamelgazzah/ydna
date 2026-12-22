import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { countryName } from "../../lib/countries.js";
import { flagUrl } from "./Flags.jsx";

// V0.8.122 — « 🌳 Synthèse par branche » of the STR page: the kits of the current filters counted on the branches of a Y-SNP
// tree (root first, then level 1, level 2…), folded level by level. Counts from GET /api/phylo/haplotypes/by-branch (one
// grouped query on the server); unfolding, the minimum and the search happen in the browser without asking the server again.
// V0.8.124 « Projets » column (kits per project of import, shown on demand) and reference project (kits of the branch found
// in other projects but not in it; a click lists them in the table: filter « absent »)
const LS = { fold: "hpg.fold.branches", on: "hpg.branchOn", min: "hpg.branchMin", proj: "hpg.branchProj", pref: "hpg.branchPref", cc: "hpg.branchCountry" };

/** V0.8.125 countries of the kits of a list [[code, n]] ( « » = without country): % among the kits with a known country */
export function countryShares(list) {
  const known = (list || []).filter(([k]) => k), none = (list || []).find(([k]) => !k)?.[1] || 0;
  const sum = known.reduce((a, [, n]) => a + n, 0);
  return { rows: known.map(([code, n]) => ({ code, n, pct: sum ? (n / sum) * 100 : 0 })), known: sum, none };
}
const pctTxt = (x, loc) => `${(x >= 10 || x === 0 ? Math.round(x) : Math.round(x * 10) / 10).toLocaleString(loc)} %`;

/** the countries of a branch: flag and % (the 3 biggest, then « +n »); a click filters the table on the branch and the country */
function CountryCell({ list, t, loc, onPick }) {
  const [all, setAll] = useState(false);
  const c = countryShares(list);
  const xs = all ? c.rows : c.rows.slice(0, 3);
  const tip = [...c.rows.map(r => `${countryName(r.code, loc)} : ${r.n.toLocaleString(loc)} (${pctTxt(r.pct, loc)})`), c.none ? `${t("sans pays")} : ${c.none.toLocaleString(loc)}` : ""].filter(Boolean).join(" · ");
  return (
    <td className="hpg-br-cc" title={tip}>
      {xs.map(r => <button type="button" key={r.code} className="hpg-br-ccx link-btn" onClick={() => onPick?.(r.code)} aria-label={`${countryName(r.code, loc)} ${pctTxt(r.pct, loc)}`}>
        <img src={flagUrl(r.code)} alt="" className="flag" loading="lazy" /> <bdi dir="ltr">{pctTxt(r.pct, loc)}</bdi></button>)}
      {c.rows.length > 3 && <button type="button" className="link-btn small" onClick={() => setAll(v => !v)}>{all ? "−" : `+${c.rows.length - 3}`}</button>}
      {!c.rows.length && c.none > 0 && <small className="muted">{t("sans pays")}</small>}
    </td>);
}

/** the projects of a branch: the 3 biggest, then « +n » to see them all */
function ProjCell({ list, t, num }) {
  const [all, setAll] = useState(false);
  const xs = all ? list : list.slice(0, 3);
  return (
    <td className="hpg-br-proj">
      {xs.map(([k, n]) => <span key={k || "-"} className="hpg-br-pj"><bdi>{k || t("sans projet")}</bdi> : {num(n)}</span>)}
      {list.length > 3 && <button type="button" className="link-btn small" onClick={() => setAll(v => !v)}>{all ? "−" : `+${list.length - 3}`}</button>}
    </td>);
}
const get = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const put = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

export default function BranchSynth({ qs, onPick, onEvaluate, onAbsent, onCountry }) {
  const { t } = useTranslation();
  const [shown, setShownRaw] = useState(() => get(LS.fold, "1") !== "0");
  const setShown = v => { setShownRaw(v); put(LS.fold, v ? "1" : "0"); };
  const [on, setOnRaw] = useState(() => get(LS.on, ""));
  const setOn = v => { setOnRaw(v); put(LS.on, v); };
  const [min, setMinRaw] = useState(() => Number(get(LS.min, "1")) || 1);
  const setMin = v => { setMinRaw(v); put(LS.min, String(v)); };
  const [proj, setProjRaw] = useState(() => get(LS.proj, "0") === "1");
  const setProj = v => { setProjRaw(v); put(LS.proj, v ? "1" : "0"); };
  const [pref, setPrefRaw] = useState(() => get(LS.pref, ""));
  const setPref = v => { setPrefRaw(v); put(LS.pref, v); };
  const [cc, setCcRaw] = useState(() => get(LS.cc, "0") === "1");
  const setCc = v => { setCcRaw(v); put(LS.cc, v ? "1" : "0"); };
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(null);            // Set of unfolded branch ids (null: not decided yet → the root)
  const [q, setQ] = useState("");
  const [hits, setHits] = useState(null);            // Set of the branches found by the search
  const loc = locale();
  const num = x => Number(x || 0).toLocaleString(loc);
  const pct = x => `${(Math.round(x * 1000) / 10).toLocaleString(loc)} %`;

  useEffect(() => {
    if (!shown) return;
    let live = true;
    setLoading(true);
    api(`/api/phylo/haplotypes/by-branch?${qs}${on ? `&on=${encodeURIComponent(on)}` : ""}&projects=1${pref ? `&pref=${encodeURIComponent(pref)}` : ""}${cc ? `&countries=1` : ""}`)
      .then(r => { if (live) { setD(r); setError(""); setLoading(false); } })
      .catch(e => { if (live) { setError(e.message); setLoading(false); } });
    return () => { live = false; };
  }, [qs, on, shown, pref, cc]);

  // the tree of the branches kept (at least « min » kits), children in the order of the tree
  const T = useMemo(() => {
    const nodes = (d?.nodes || []).filter(n => n.total >= min);
    const by = new Map(nodes.map(n => [n.id, n])), kids = new Map();
    for (const n of nodes) if (by.has(n.parent)) { if (!kids.has(n.parent)) kids.set(n.parent, []); kids.get(n.parent).push(n); }
    return { nodes, by, kids, roots: nodes.filter(n => !by.has(n.parent)) };
  }, [d, min]);
  const opened = open || new Set(T.roots.map(n => n.id));             // first view: the root and its level 1
  const toggle = id => { const s = new Set(opened); s.has(id) ? s.delete(id) : s.add(id); setOpen(s); };
  const unfoldTo = level => setOpen(new Set(T.nodes.filter(n => n.depth < level).map(n => n.id)));
  const maxDepth = T.nodes.reduce((a, n) => Math.max(a, n.depth), 0);
  const rows = [];
  const walk = n => { rows.push(n); if (opened.has(n.id)) for (const c of T.kids.get(n.id) || []) walk(c); };
  T.roots.forEach(walk);
  const rootTotal = T.roots.reduce((a, n) => a + n.total, 0) || 1;

  const search = e => {
    e?.preventDefault();
    const s = q.trim().toLowerCase();
    if (!s) { setHits(null); return; }
    const found = T.nodes.filter(n => n.name.toLowerCase().includes(s));
    const o = new Set(opened);
    for (const n of found.slice(0, 50)) for (let p = T.by.get(n.parent); p; p = T.by.get(p.parent)) o.add(p.id);
    setOpen(o); setHits(new Set(found.map(n => n.id)));
    setTimeout(() => document.querySelector(".hpg-br-hit")?.scrollIntoView({ block: "center", behavior: "smooth" }), 50);
  };
  const csv = () => {
    const cell = v => (/[",;\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    const pl = l => (l || []).map(([k, n]) => `${k || t("sans projet")}: ${n}`).join("; ");
    const lines = [[t("Branche"), t("Niveau"), t("Branche parente"), t("Kits"), t("Non affinés"), t("% du parent"), t("Testés SNP"),
      ...(proj ? [t("Projets")] : []), ...(cc && d.countries ? [t("Pays")] : []), ...(d.refProject ? [t("Absents de {{p}}", { p: d.refProject }), t("Projets des absents")] : [])].map(cell).join(",")];
    for (const n of d.nodes) {
      const p = d.nodes.find(x => x.id === n.parent);
      lines.push([n.name, n.depth, p?.name || "", n.total, n.here, p ? Math.round((n.total / p.total) * 1000) / 10 : 100, n.snp,
        ...(proj ? [pl(n.projects)] : []),
        ...(cc && d.countries ? [(() => { const c = countryShares(n.countries); return [...c.rows.map(r => `${r.code} ${r.n} (${Math.round(r.pct * 10) / 10} %)`), c.none ? `${t("sans pays")} ${c.none}` : ""].filter(Boolean).join("; "); })()] : []),
        ...(d.refProject ? [n.absent || 0, pl(n.absentBy)] : [])].map(cell).join(","));
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `synthese-branches-${d.tree?.slug || "arbre"}.csv`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const o = d?.outside || {};
  return (
    <section className="card hpg-panels hpg-branches">
      <div className="hpg-panels-head">
        <button type="button" className="link-btn hpg-fold" aria-expanded={shown} onClick={() => setShown(!shown)}>{shown ? "▾" : "▸"} 🌳 <strong>{t("Synthèse par branche")}</strong></button>
        {shown && d?.tree && <small className="muted">{t("{{n}} kit(s) placés sous {{r}}", { n: num(d.placed), r: d.tree.name })}</small>}
      </div>
      {shown && <>
        <p className="muted small">{t("Nombre de kits avec des STR par branche, pour les filtres de la page. Un kit compte dans sa branche et dans toutes les branches au-dessus ; un haplogroupe déclaré peu précis (« J-L26 ») compte dans J-L26 et ses ancêtres, jamais dans ses sous-branches : ce sont les « non affinés ».")}</p>
        <div className="hpg-br-tools small">
          {d?.trees?.length > 1 && <label>{t("Arbre")} <select value={d.tree?.slug || ""} onChange={e => { setOn(e.target.value); setOpen(null); setHits(null); }}>
            {d.trees.map(x => <option key={x.slug} value={x.slug}>{x.name}</option>)}</select></label>}
          <label>{t("Déplier jusqu’au niveau")} <select className="hpg-br-level" value="" onChange={e => e.target.value && unfoldTo(Number(e.target.value))}>
            <option value="">—</option>{Array.from({ length: Math.min(maxDepth, 30) }, (_, i) => i + 1).map(i => <option key={i} value={i}>{i}</option>)}
            <option value={maxDepth + 1}>{t("tout")}</option></select></label>
          <button type="button" className="btn btn-ghost btn-sm hpg-br-foldall" onClick={() => { setOpen(new Set()); setHits(null); }}>{t("Tout replier")}</button>
          <label>{t("Masquer les branches de moins de")} <select className="hpg-br-min" value={min} onChange={e => setMin(Number(e.target.value))}>{[1, 5, 10, 20, 50].map(x => <option key={x} value={x}>{x}</option>)}</select> {t("kits")}</label>
          <form onSubmit={search} className="hpg-br-search"><input value={q} onChange={e => setQ(e.target.value)} dir="ltr" placeholder={t("Branche…")} aria-label={t("Chercher une branche")} />
            <button type="submit" className="btn btn-ghost btn-sm">{t("Chercher")}</button>
            {hits && <small className="muted"> {t("{{n}} branche(s) trouvée(s)", { n: num(hits.size) })}</small>}</form>
          <button type="button" className={proj ? "btn btn-ghost btn-sm active hpg-br-projbtn" : "btn btn-ghost btn-sm hpg-br-projbtn"} aria-pressed={proj} onClick={() => setProj(!proj)}
            title={t("Afficher ou masquer le nombre de kits de chaque projet d’import, par branche")}>🏷 {t("Projets")}</button>
          <button type="button" className={cc ? "btn btn-ghost btn-sm active hpg-br-ccbtn" : "btn btn-ghost btn-sm hpg-br-ccbtn"} aria-pressed={cc} onClick={() => setCc(!cc)}
            title={t("Afficher ou masquer les pays des kits de chaque branche (part de chaque pays parmi les kits dont le pays est connu)")}>🌍 {t("Pays")}</button>
          {(d?.projects?.length > 0 || pref) && <label>{t("Projet de référence")} <select className="hpg-br-pref" value={pref} onChange={e => setPref(e.target.value)}
            title={t("Pour chaque branche : les kits trouvés dans d’autres projets mais absents de ce projet")}>
            <option value="">—</option>
            {pref && !d?.projects?.some(([k]) => k === pref) && <option value={pref}>{pref}</option>}
            {(d?.projects || []).map(([k, n]) => <option key={k} value={k}>{k} ({num(n)})</option>)}</select></label>}
          {d?.nodes?.length > 0 && <button type="button" className="btn btn-ghost btn-sm hpg-br-csv" onClick={csv}>⤓ {t("Exporter (CSV)")}</button>}
        </div>
        {proj && <p className="muted small">{t("Projet = le champ « Projet » du lot d’import, sinon le titre du lot. Un kit présent dans plusieurs projets compte dans chacun : la somme des projets peut dépasser le nombre de kits.")}</p>}
        {cc && <p className="muted small">{t("Colonne « Pays » : part de chaque pays parmi les kits de la branche dont le pays est connu (sous-branches comprises) ; les kits sans pays sont comptés à part (info-bulle). Cliquez un pays pour voir ces kits dans le tableau.")}</p>}
        {d?.refProject && <p className="muted small">{t("Colonne « Absents de {{p}} » : kits de la branche trouvés dans au moins un autre projet mais pas dans {{p}} (les kits sans projet ne comptent pas). Cliquez le nombre pour les voir dans le tableau.", { p: d.refProject })}</p>}
        {error && <p className="error small">{t(error)}</p>}
        {!d ? <p className="muted small">{t("Chargement…")}</p> : <>
          {(o.upstream || o.unknown || o.none || o.other) > 0 && <p className="small muted hpg-br-out">{t("Hors de l’arbre {{r}} :", { r: d.tree?.name })}{" "}
            {o.upstream > 0 && <span>{t("au-dessus de la racine {{n}}", { n: num(o.upstream) })} · </span>}
            {o.unknown > 0 && <span>{t("haplogroupe non reconnu dans cet arbre {{n}}", { n: num(o.unknown) })} · </span>}
            {o.other > 0 && <span>{t("placés dans un autre arbre {{n}}", { n: num(o.other) })} · </span>}
            {o.none > 0 && <span>{t("sans haplogroupe {{n}}", { n: num(o.none) })}</span>}</p>}
          {!rows.length ? <p className="muted small">{t("Aucun kit placé dans cet arbre pour ces filtres.")}</p> : (
            <div className={loading ? "table-scroll is-loading" : "table-scroll"}>
              <table className="hpg-lot-table hpg-br-table">
                <thead><tr><th>{t("Branche")}</th><th>{t("Niveau")}</th><th>{t("Kits")}</th><th title={t("Kits dont l’haplogroupe s’arrête à cette branche (pas plus précis)")}>{t("Non affinés")}</th>
                  <th>{t("% du parent")}</th><th>{t("Testés SNP")}</th>{cc && d.countries && <th>{t("Pays")}</th>}{proj && <th>{t("Projets")}</th>}
                  {d.refProject && <th className="hpg-br-abs-h"><bdi>{t("Absents de {{p}}", { p: d.refProject })}</bdi></th>}
                  {onEvaluate && <th aria-label={t("Évaluer")} />}</tr></thead>
                <tbody>{rows.map(n => {
                  const p = T.by.get(n.parent), has = (T.kids.get(n.id) || []).length > 0;
                  return (
                    <tr key={n.id} className={hits?.has(n.id) ? "hpg-br-hit" : ""}>
                      <td style={{ paddingInlineStart: `${0.4 + Math.min(n.depth, 40) * 0.9}rem` }}>
                        {has ? <button type="button" className="link-btn hpg-br-tog" aria-expanded={opened.has(n.id)} aria-label={opened.has(n.id) ? t("Replier") : t("Déplier")} onClick={() => toggle(n.id)}>{opened.has(n.id) ? "▾" : "▸"}</button>
                          : <span className="hpg-br-tog" aria-hidden="true">·</span>}{" "}
                        <bdi dir="ltr">{n.name}</bdi>{has && !opened.has(n.id) && <small className="muted"> ({t("{{n}} sous-branche(s)", { n: (T.kids.get(n.id) || []).length })})</small>}</td>
                      <td className="num">{n.depth}</td>
                      <td className="hpg-br-kits"><button type="button" className="link-btn" title={t("Voir ces kits dans le tableau")} onClick={() => onPick(n.name)}>{num(n.total)}</button>
                        <span className="hpg-br-bar" aria-hidden="true"><span style={{ width: `${Math.max(1, (n.total / rootTotal) * 100)}%` }} /></span></td>
                      <td className="num">{n.here ? num(n.here) : ""}</td>
                      <td className="num">{p ? pct(n.total / p.total) : ""}</td>
                      <td className="num">{n.snp ? num(n.snp) : ""}</td>
                      {cc && d.countries && <CountryCell list={n.countries} t={t} loc={loc} onPick={code => onCountry?.(n.name, code)} />}
                      {proj && <ProjCell list={n.projects || []} t={t} num={num} />}
                      {d.refProject && <td className="num hpg-br-abs">{n.absent ? <button type="button" className="link-btn"
                        title={`${t("Voir ces kits dans le tableau")} — ${(n.absentBy || []).map(([k, c]) => `${k} : ${num(c)}`).join(" · ")}`}
                        onClick={() => onAbsent?.(n.name, d.refProject)}>{num(n.absent)}</button> : ""}</td>}
                      {onEvaluate && <td><button type="button" className="link-btn hpg-br-eval" title={t("Évaluer un prédicteur sur les kits de cette branche")} aria-label={t("Évaluer un prédicteur sur les kits de cette branche")} onClick={() => onEvaluate(n.name)}>🧪</button></td>}
                    </tr>);
                })}</tbody>
              </table>
            </div>)}
        </>}
      </>}
    </section>);
}
