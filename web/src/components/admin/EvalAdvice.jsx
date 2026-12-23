import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

// V0.8.130 — after an evaluation: reliability per final branch (kits and different haplotypes at n, n-1, n-2, n-3,
// « reliable down to », what is missing to go one level lower) and recommendations (what exists, what to add). Data as
// they are now. Administrators only (Administration → Prédiction STR → 🧪 Évaluations → an evaluation).

const num = n => (n == null ? "—" : Number(n).toLocaleString());
const pc = n => (n == null ? "—" : `${Number(n).toLocaleString(undefined, { maximumFractionDigits: 1 })} %`);
const href = (slug, id) => `/ysnp/${encodeURIComponent(slug)}?n=${id}`;
const PAGE = 50;

function Br({ c, slug, t }) {
  if (!c) return null;
  return <a className="link pev-hap" href={href(slug, c.id)} target="_blank" rel="noopener noreferrer" title={t("Voir {{b}} dans l’arbre Y-SNP (nouvel onglet)", { b: c.name })}><bdi dir="ltr">{c.name}</bdi></a>;
}
function Counts({ c, t }) {
  return (
    <div className="small muted pev-adv-counts">
      <span title={t("Kits sous cette branche (elle et ses sous-branches), données actuelles")}>{t("{{n}} kits", { n: num(c.kits) })}</span>
      {" · "}<span title={t("Haplotypes différents : valeurs différentes sur les marqueurs communs de la zone")}>{t("{{n}} ≠", { n: num(c.distinct) })}</span>
      {c.lineage != null && <> · <span title={t("Bonne lignée mesurée jusqu’à cette branche, sur {{n}} kits évalués", { n: c.eval })}>{pc(c.lineage)}</span></>}
    </div>);
}
function Cell({ c, slug, t }) {
  if (!c) return <td />;
  return <td className={c.reliable ? "pev-adv-ok" : "pev-adv-no"}><Br c={c} slug={slug} t={t} /><Counts c={c} t={t} /></td>;
}

function Todo({ f, slug, th, t }) {
  const x = f.todo;
  if (x.kind === "done") return <span className="pev-adv-done">✓ {t("fiable jusqu’à la branche finale")}</span>;
  if (x.kind === "add") return <span>{t("+{{n}} haplotypes différents sous", { n: x.need })} <Br c={x.node} slug={slug} t={t} /></span>;
  return <span>{t("{{p}} % de bonne lignée mesurée sous", { p: x.node.lineage })} <Br c={x.node} slug={slug} t={t} /> {t("(< {{m}} %) : ajouter des kits testés SNP ou à 111 marqueurs", { m: th.minLineage })}</span>;
}

function Finals({ d, t }) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("kits");
  const [n, setN] = useState(PAGE);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    let xs = s ? d.finals.filter(f => [f.final, ...f.up].some(c => c.name.toLowerCase().includes(s))) : d.finals;
    const gap = f => f.depth - (f.reliableAt?.level ?? f.depth) ;
    const by = { kits: (a, b) => b.final.kits - a.final.kits, name: (a, b) => a.final.name.localeCompare(b.final.name),
                 depth: (a, b) => (b.reliableAt?.level ?? 99) - (a.reliableAt?.level ?? 99) || b.final.kits - a.final.kits,
                 reach: (a, b) => gap(b) - gap(a) || b.final.kits - a.final.kits }[sort];
    return [...xs].sort(by);
  }, [d, q, sort]);
  const csv = () => {
    const cellTxt = c => (c ? `${c.name} (${c.kits} kits, ${c.distinct} ≠${c.lineage != null ? `, ${c.lineage} %` : ""})` : "");
    const lines = [["Branche finale", "Kits", "Haplotypes différents", "n-1", "n-2", "n-3", "Fiable jusqu’à", "Niveaux au-dessus", "Mesuré", "Pour descendre"].join(";")];
    for (const f of rows) {
      const todo = f.todo.kind === "done" ? `fiable jusqu’à la finale` : f.todo.kind === "add" ? `+${f.todo.need} haplotypes différents sous ${f.todo.node.name}` : `${f.todo.node.lineage} % mesuré sous ${f.todo.node.name} : kits SNP ou Y-111`;
      lines.push([f.final.name, f.final.kits, f.final.distinct, cellTxt(f.up[0]), cellTxt(f.up[1]), cellTxt(f.up[2]), f.reliableAt?.name || "", f.reliableAt?.level ?? "", f.reliableAt?.lineage != null ? `oui` : `estimé`, todo]
        .map(v => { const s = String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(";"));
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `fiabilite-${d.zone}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  return (
    <>
      <div className="pred-row pev-kfilt">
        <label className="small">{t("Branche")}<input value={q} onChange={x => { setQ(x.target.value); setN(PAGE); }} dir="ltr" placeholder="J-L192" maxLength={60} /></label>
        <label className="small">{t("Trier par")}
          <select value={sort} onChange={x => setSort(x.target.value)}>
            <option value="kits">{t("kits de la branche finale")}</option>
            <option value="reach">{t("niveaux à gagner")}</option>
            <option value="depth">{t("fiabilité la plus haute d’abord")}</option>
            <option value="name">{t("nom")}</option>
          </select></label>
        <button type="button" className="btn btn-ghost btn-sm" onClick={csv}>⤓ {t("Exporter (CSV)")}</button>
        <span className="small muted">{t("{{n}} branche(s)", { n: num(rows.length) })}</span>
      </div>
      <div className="table-scroll"><table className="table pev-table pev-adv-table">
        <thead><tr>
          <th title={t("La branche la plus basse qui a des kits (aucune de ses sous-branches n’en a)")}>{t("Branche finale (n)")}</th>
          <th>n-1</th><th>n-2</th><th>n-3</th>
          <th title={t("Première branche, en remontant depuis la finale, qui a au moins {{d}} haplotypes différents et, si l’évaluation a au moins {{e}} kits dessous, au moins {{l}} % de bonne lignée mesurée", { d: d.thresholds.minDistinct, e: d.thresholds.minEval, l: d.thresholds.minLineage })}>{t("Fiable jusqu’à")}</th>
          <th>{t("Pour descendre d’un niveau")}</th>
        </tr></thead>
        <tbody>{rows.slice(0, n).map(f => (
          <tr key={f.final.id}>
            <Cell c={f.final} slug={d.slug} t={t} />
            {[0, 1, 2].map(i => <Cell key={i} c={f.up[i]} slug={d.slug} t={t} />)}
            <td>{f.reliableAt ? <><Br c={f.reliableAt} slug={d.slug} t={t} /> <span className="small muted">({f.reliableAt.level ? `n-${f.reliableAt.level}` : "n"})</span>
              <div className="small muted">{f.reliableAt.lineage != null ? t("mesuré : {{p}}", { p: pc(f.reliableAt.lineage) }) : t("estimé (moins de {{e}} kits évalués)", { e: d.thresholds.minEval })}</div></> : "—"}</td>
            <td className="small"><Todo f={f} slug={d.slug} th={d.thresholds} t={t} /></td>
          </tr>))}</tbody>
      </table></div>
      {rows.length > n && <button type="button" className="link-btn small" onClick={() => setN(n + PAGE)}>{t("Afficher {{n}} de plus", { n: Math.min(PAGE, rows.length - n) })}</button>}
    </>);
}

function Rec({ r, d, onShow, t }) {
  const s = d.slug, th = d.thresholds;
  switch (r.kind) {
    case "add": return (
      <li><b>{t("Ajouter au moins {{n}} haplotypes différents sous", { n: r.need })} <Br c={r.node} slug={s} t={t} /></b>
        <div className="small">{t("Existant : {{k}} kits, {{d}} haplotypes différents.", { k: num(r.node.kits), d: num(r.node.distinct) })}
          {r.parent && <> {t("Branche mère")} <Br c={r.parent} slug={s} t={t} /> : {t("{{k}} kits, {{d}} différents.", { k: num(r.parent.kits), d: num(r.parent.distinct) })}</>}
          {" "}{t("Rend la prédiction plus fine pour {{n}} branche(s) finale(s).", { n: r.finals })}
          {r.bad > 0 && <> {t("{{n}} kit(s) évalués sous cette branche ne l’atteignent pas.", { n: r.bad })}</>}
          {" "}<a className="link" href={`/haplotypes?haplo=${encodeURIComponent(r.node.name)}`} target="_blank" rel="noopener noreferrer">{t("Kits STR de cette branche")}</a></div></li>);
    case "lineage": return (
      <li><b><Br c={r.node} slug={s} t={t} /> : {t("{{p}} % de bonne lignée mesurée sur {{n}} kits évalués", { p: r.node.lineage, n: r.node.eval })}</b>
        <div className="small">{t("Existant : {{k}} kits, {{d}} haplotypes différents (assez en nombre).", { k: num(r.node.kits), d: num(r.node.distinct) })}
          {" "}{t("Ajouter des kits testés SNP ou à 111 marqueurs sous cette branche et sous ses sœurs ; visez {{s}} haplotypes différents", { s: th.solid })}{r.need > 0 ? ` (${t("encore {{n}}", { n: r.need })})` : ""}.
          {" "}{t("Rend la prédiction plus fine pour {{n}} branche(s) finale(s).", { n: r.finals })}</div></li>);
    case "confused": return (
      <li><b><Br c={r.a} slug={s} t={t} /> {t("et")} <Br c={r.b} slug={s} t={t} /> : {t("confondues {{n}} fois", { n: r.n })}</b>
        {r.mrca && <span className="small muted"> ({t("sœurs sous")} <Br c={r.mrca} slug={s} t={t} />)</span>}
        <div className="small">{t("Visez au moins {{s}} haplotypes différents chacune, de préférence à 111 marqueurs.", { s: th.solid })}
          {" "}{r.a.name} : {t("{{k}} kits, {{d}} différents", { k: num(r.a.kits), d: num(r.a.distinct) })}{r.needA > 0 ? ` (${t("encore {{n}}", { n: r.needA })})` : " ✓"} ·
          {" "}{r.b.name} : {t("{{k}} kits, {{d}} différents", { k: num(r.b.kits), d: num(r.b.distinct) })}{r.needB > 0 ? ` (${t("encore {{n}}", { n: r.needB })})` : " ✓"}</div></li>);
    case "panel": return (
      <li><b>{t("Kits à {{b}} marqueurs : {{w}} de faux, contre {{r}} à 67 marqueurs et plus", { b: r.band.label, w: pc(r.band.wrong), r: pc(r.richWrong) })}</b>
        <div className="small">{t("Pour ces kits, demander au moins 67 marqueurs (ou prendre la prédiction avec prudence).")}</div></li>);
    case "unknown": return (
      <li><b>{t("{{n}} écriture(s) d’haplogroupe absentes de l’arbre ({{k}} kits)", { n: r.count, k: r.total })}</b>
        <div className="small">{t("Ajouter la branche, un alias ou la chaîne d’ancêtres : sinon la référence de ces kits est incertaine.")}{" "}
          {r.writings.map(([w, k]) => <span key={w} className="pev-chip"><bdi dir="ltr">{w}</bdi> ({k})</span>)}</div></li>);
    case "snp": return (
      <li><b>{t("{{n}} kit(s) prédits plus bas qu’une position établie par un test SNP", { n: r.n })}</b>
        <div className="small">{t("Vérifier ces kits : le test SNP et les STR ne disent pas la même chose.")}{" "}
          <button type="button" className="link-btn" onClick={() => onShow?.("wrong", "snp")}>{t("Voir ces kits")}</button></div></li>);
    case "calibration": return (
      <li><b>{t("Tranche {{lo}}–{{hi}} % : annoncé {{a}}, juste {{o}} ({{n}} kits)", { lo: Math.round(r.bin.lo * 100), hi: Math.round(r.bin.hi * 100), a: pc(r.bin.announced), o: pc(r.bin.observed), n: r.bin.n })}</b>
        <div className="small">{t("Les pourcentages annoncés sont trop optimistes : reconstruire le modèle avec les données à jour (le frein par niveau est recalculé).")}</div></li>);
    default: return null;
  }
}

/** the two foldable sections; loaded on the first opening of either */
export default function EvalAdvice({ e, onShow }) {
  const { t } = useTranslation();
  const [want, setWant] = useState(false);
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!want || d) return;
    let off = false;
    fetch(`/api/phylo/predict/evals/${e.id}/advice`).then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.statusText); return j; })
      .then(j => { if (!off) setD(j); }).catch(x => { if (!off) setError(x.message); });
    return () => { off = true; };
  }, [want, d, e.id]);
  const open = x => { if (x.currentTarget.open) setWant(true); };
  const body = fn => (error ? <p className="error small">{error}</p> : !d ? <p className="muted small">{t("Calcul…")}</p> : d.router ? <p className="muted small">{t("Pas de synthèse pour l’aiguillage.")}</p> : fn());
  return (
    <>
      <details className="pev-bw pev-adv" onToggle={open}>
        <summary><h4>🌿 {t("Fiabilité par branche finale")}</h4></summary>
        {body(() => <>
          <p className="small muted">{t("{{f}} branches finales · {{k}} kits de la zone · {{d}} haplotypes différents (sur {{c}} marqueurs communs). Données actuelles, pas celles de la construction de la version.", { f: num(d.totals.finals), k: num(d.totals.kits), d: num(d.totals.distinct), c: d.core })}
            {" "}{t("Fiable = au moins {{d}} haplotypes différents et, quand l’évaluation a au moins {{e}} kits sous la branche, au moins {{l}} % de bonne lignée mesurée.", { d: d.thresholds.minDistinct, e: d.thresholds.minEval, l: d.thresholds.minLineage })}</p>
          <Finals d={d} t={t} /></>)}
      </details>
      <details className="pev-bw pev-adv" onToggle={open}>
        <summary><h4>💡 {t("Recommandations")}</h4></summary>
        {body(() => <>
          <p className="small muted">{t("Règles fixes, sans IA, à partir de cette évaluation et des données actuelles ; estimations prudentes, pas des garanties. Les plus utiles d’abord.")}</p>
          {d.recs.length ? <ol className="pev-recs">{d.recs.map((r, i) => <Rec key={i} r={r} d={d} onShow={onShow} t={t} />)}</ol> : <p className="small">{t("Rien à signaler.")}</p>}
          <h5>{t("Résultats selon le nombre de marqueurs")}</h5>
          <div className="table-scroll"><table className="table pev-table">
            <thead><tr><th>{t("Marqueurs")}</th><th>{t("Kits")}</th><th>{t("Bonne lignée")}</th><th>{t("Faux")}</th><th>{t("Indéterminés")}</th></tr></thead>
            <tbody>{d.bands.map(b => <tr key={b.label}><td><bdi dir="ltr">{b.label}</bdi></td><td className="num">{num(b.n)}</td><td className="num">{b.n ? pc(b.lineage) : ""}</td><td className="num">{b.n ? pc(b.wrong) : ""}</td><td className="num">{b.n ? pc(b.undet) : ""}</td></tr>)}</tbody>
          </table></div></>)}
      </details>
    </>);
}
