import { Fragment, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { HelpLink } from "../help/Help.jsx";

// V0.8.123 — Administration → Prédiction STR → « 🧪 Évaluations »: the evaluations of a predictor started from the STR page
// (note /10, date, version, filters), their detail (results, faithfulness of the announced percentages, branches, kits),
// the comparison of two evaluations, CSV export, deletion. Server: server/phylo/predictEval.js, scoring: evalScore.js.
const ROUTER = "*";
const fmt = d => (d ? new Date(d).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }) : "—");
const dec = x => (x == null ? "—" : String(x).replace(".", locale().startsWith("fr") ? "," : "."));
const pc = x => (x == null ? "—" : `${dec(x)} %`);
const num = n => (n == null ? "—" : Number(n).toLocaleString(locale()));
export const RESULT = { exact: "Exact", finer: "Plus fin, compatible", coarser: "Moins précis", undet: "Indéterminé", wrong: "Faux", na: "Non comparable" };
const FILTER = { tree: "Arbre", haplo: "Haplogroupe", origin: "Origine", min: "Panel", person: "Personne", place: "Lieu", lot: "Lot", src: "Origine des données",
                 project: "Projet", article: "Article", tag: "Étiquette", q: "Recherche", after: "Importés après le", absent: "Absents du projet", country: "Pays", mk: "Marqueurs", hap: "Haplotype" };

function Filters({ e }) {
  const { t } = useTranslation();
  const xs = Object.entries(e.filters || {}).filter(([k]) => FILTER[k]);
  return (
    <span className="pev-filters">
      {!xs.length && <span className="muted small">{t("tous les kits")}</span>}
      {xs.map(([k, v]) => <span key={k} className="pev-chip">{t(FILTER[k])} : <bdi>{String(v).slice(0, 40)}</bdi></span>)}
      {e.options?.fresh && <span className="pev-chip">{t("kits nouveaux seulement")}</span>}
      {e.options?.sample > 0 && <span className="pev-chip">{t("échantillon {{n}} (graine {{s}})", { n: e.options.sample, s: e.options.seed })}</span>}
    </span>);
}
const who = (e, t) => `${e.zone === ROUTER ? t("Aiguillage") : e.zone} v${e.version}${e.viaRouter ? ` + ${t("aiguillage")} v${e.routerVersion}` : ""}`;
const noteCls = n => (n == null ? "" : n >= 8 ? "pev-good" : n >= 6 ? "pev-mid" : "pev-bad");

function Detail({ e, onClose }) {
  const { t } = useTranslation();
  const [result, setResult] = useState("");
  const [page, setPage] = useState(1);
  const [d, setD] = useState(null);
  const [all, setAll] = useState(false);
  const [why, setWhy] = useState("");                 // V0.8.127 reason of the wrong results
  useEffect(() => { api(`/api/phylo/predict/evals/${e.id}?result=${result}&page=${page}${result === "wrong" && why ? `&why=${why}` : ""}`).then(setD).catch(() => setD(null)); }, [e.id, result, page, why]);
  const s = e.summary || {};
  const branches = all ? s.byBranch || [] : (s.byBranch || []).slice(0, 15);
  return (
    <div className="pev-detail">
      <ul className="pev-kpi">
        <li className={noteCls(e.note)}><b>{dec(e.note)}</b><span>/ 10</span></li>
        <li><b>{pc(s.lineage)}</b><span>{t("bonne lignée")}</span></li>
        <li><b>{pc(s.errors)}</b><span>{t("erreurs")}</span></li>
        <li><b>{pc(s.undetermined)}</b><span>{t("indéterminés")}</span></li>
        <li><b>{s.snp ? dec(s.noteSnp) : "—"}</b><span>{t("note des kits testés SNP ({{n}})", { n: s.snp || 0 })}</span></li>
        <li><b>{s.fresh ? dec(s.noteFresh) : "—"}</b><span>{t("note des kits nouveaux ({{n}})", { n: s.fresh || 0 })}</span></li>
      </ul>
      <p className="muted small">{t("{{c}} kits comparés sur {{n}} ; {{x}} sans haplogroupe enregistré connu (non comparables). {{b}} kits étaient déjà importés quand la version a été construite.", { c: num(s.compared), n: num(s.selected), x: num(s.excluded), b: num(s.trained) })}</p>
      <div className="pred-cols">
        <div>
          <h4>{t("Résultats")}</h4>
          <table className="table pev-table"><tbody>
            {["exact", "finer", "coarser", "undet", "wrong", "na"].map(k => (
              <tr key={k}><td><span className={`pev-r pev-r-${k}`}>{t(RESULT[k])}</span></td><td className="num">{num(s.counts?.[k])}</td>
                <td className="muted small">{k === "coarser" && s.precision != null ? t("précision moyenne {{p}} %", { p: dec(s.precision) }) : k === "exact" || k === "finer" ? t("1 point") : k === "undet" ? t("0,2 point") : k === "wrong" ? t("0 point") : k === "na" ? t("hors note") : ""}</td></tr>))}
          </tbody></table>
        </div>
        <div>
          <h4>{t("Fidélité des pourcentages annoncés")}</h4>
          <table className="table pev-table">
            <thead><tr><th>{t("Annoncé")}</th><th>{t("Kits")}</th><th>{t("Moyenne annoncée")}</th><th>{t("Bonne lignée observée")}</th></tr></thead>
            <tbody>{(s.calibration?.bins || []).map(b => (
              <tr key={b.lo}><td>{Math.round(b.lo * 100)}–{Math.round(b.hi * 100)} %</td><td className="num">{num(b.n)}</td><td className="num">{pc(b.announced)}</td><td className="num">{pc(b.observed)}</td></tr>))}</tbody>
          </table>
          <p className="muted small">{t("Écart moyen entre annoncé et observé : {{g}} points (0 = parfaitement fidèle).", { g: dec(s.calibration?.gap) })}</p>
        </div>
      </div>
      <h4>{t("Par branche enregistrée (niveau {{l}} de la zone)", { l: s.detailLevel || 3 })}</h4>
      <div className="table-scroll"><table className="table pev-table">
        <thead><tr><th>{t("Branche")}</th><th>{t("Kits")}</th><th>{t("Note")}</th><th>{t("Faux")}</th><th>{t("Indéterminés")}</th></tr></thead>
        <tbody>{branches.map(b => <tr key={b.name}><td><bdi dir="ltr">{b.name === "hors zone" ? t("hors zone") : b.name}</bdi></td><td className="num">{num(b.n)}</td>
          <td className={`num ${noteCls(b.note)}`}>{dec(b.note)}</td><td className="num">{b.wrong || ""}</td><td className="num">{b.undet || ""}</td></tr>)}</tbody>
      </table></div>
      {(s.byBranch || []).length > 15 && <button type="button" className="link-btn small" onClick={() => setAll(v => !v)}>{all ? t("Moins") : t("Toutes les branches ({{n}})", { n: s.byBranch.length })}</button>}
      <h4>{t("Kits")}</h4>
      <div className="pred-row">
        <select value={result} onChange={x => { setResult(x.target.value); setWhy(""); setPage(1); }} aria-label={t("Résultat")}>
          <option value="">{t("Tous les résultats")}</option>
          {Object.keys(RESULT).map(k => <option key={k} value={k}>{t(RESULT[k])} ({num(s.counts?.[k])})</option>)}
        </select>
        {result === "wrong" && d?.whyCounts && <select className="pev-whysel" value={why} onChange={x => { setWhy(x.target.value); setPage(1); }} aria-label={t("Cause")}>
          <option value="">{t("Toutes les causes")}</option>
          {Object.keys(WHY).filter(k => d.whyCounts[k]).map(k => <option key={k} value={k}>{t(WHY[k])} ({num(d.whyCounts[k])})</option>)}
        </select>}
        <a className="btn btn-ghost btn-sm" href={`/api/phylo/predict/evals/${e.id}/csv`} download>⤓ {t("Exporter (CSV)")}</a>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>{t("Fermer")}</button>
      </div>
      {d && <div className="table-scroll"><table className="table pev-kits">
        <thead><tr><th>{t("Kit")}</th>{COL_TIPS.map(([h, tip]) => <th key={h}><span className="pev-th-tip" title={t(tip)} tabIndex={0} aria-label={`${t(h)} : ${t(tip)}`}>{t(h)}</span></th>)}<th>{t("Résultat")}</th><th>{t("Points")}</th><th>{t("Marqueurs")}</th></tr></thead>
        <tbody>{d.kits.map((k, i) => (
          <tr key={`${k.id}-${i}`}>
            <td><bdi dir="ltr">{k.kit}</bdi>{k.trained && <span className="muted small" title={t("Importé avant la construction de la version")}> ·</span>}</td>
            <td><Hap v={k.declared} l={k.links?.declared} t={t} /></td>
            <td>{k.truthZone === "outside" ? t("hors zones") : <Hap v={k.truth} l={k.links?.truth} t={t} />}{k.exact && <span className="pev-chip">SNP</span>}</td>
            <td>{k.predZone === "outside" ? t("hors zones") : k.predicted ? <Hap v={k.predicted} l={k.links?.predicted} t={t} /> : (k.predZone && k.predZone !== "outside" ? t(k.predZone === "few" ? "trop peu de marqueurs" : "inconnu") : "")}</td>
            <td><Hap v={k.probable} l={k.links?.probable} t={t} /></td>
            <td className="num">{k.p == null ? "" : pc(Math.round(k.p * 1000) / 10)}</td>
            <td><span className={`pev-r pev-r-${k.result}`}>{t(RESULT[k.result] || k.result)}</span>{k.why && <Why w={k.why} t={t} />}</td>
            <td className="num">{k.points == null ? "" : dec(Math.round(k.points * 100) / 100)}</td>
            <td className="num">{k.markers}</td>
          </tr>))}</tbody>
      </table></div>}
      {d && d.pages > 1 && <div className="pred-row small">
        <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>‹</button>
        <span>{t("Page {{p}} / {{n}}", { p: d.page, n: d.pages })}</span>
        <button type="button" className="btn btn-ghost btn-sm" disabled={page >= d.pages} onClick={() => setPage(p => p + 1)}>›</button>
      </div>}
    </div>);
}

function Compare({ a, b, onClose }) {
  const { t } = useTranslation();
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { api(`/api/phylo/predict/evals/compare?a=${a}&b=${b}`).then(setD).catch(e => setError(e.message)); }, [a, b]);
  if (error) return <p className="error">{error}</p>;
  if (!d) return <p className="muted">…</p>;
  const rows = [["Note", x => dec(x.note)], ["Kits comparés", x => num(x.summary?.compared)], ["Bonne lignée", x => pc(x.summary?.lineage)], ["Erreurs", x => pc(x.summary?.errors)],
                ["Indéterminés", x => pc(x.summary?.undetermined)], ["Note des kits testés SNP", x => dec(x.summary?.noteSnp)], ["Écart annoncé / observé", x => dec(x.summary?.calibration?.gap)]];
  return (
    <div className="pev-detail pev-compare">
      <div className="pred-row"><h4>{t("Comparaison")}</h4><button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>{t("Fermer")}</button></div>
      <table className="table pev-table">
        <thead><tr><th /><th>A · {who(d.a, t)} · {fmt(d.a.createdAt)}</th><th>B · {who(d.b, t)} · {fmt(d.b.createdAt)}</th></tr></thead>
        <tbody>{rows.map(([l, f]) => <tr key={l}><td>{t(l)}</td><td className="num">{f(d.a)}</td><td className="num">{f(d.b)}</td></tr>)}</tbody>
      </table>
      <p className="small">{d.common
        ? t("{{n}} kits dans les deux : note {{a}} → {{b}} sur ces kits ; {{up}} mieux, {{down}} moins bien, {{same}} pareil.", { n: num(d.common), a: dec(d.noteA), b: dec(d.noteB), up: d.better, down: d.worse, same: d.same })
        : t("Aucun kit commun aux deux évaluations : seules les notes globales se comparent.")}</p>
      {d.changed.length > 0 && <div className="table-scroll"><table className="table pev-kits">
        <thead><tr><th>{t("Kit")}</th><th>{t("Enregistré")}</th><th>A</th><th>B</th></tr></thead>
        <tbody>{d.changed.map(k => <tr key={k.id ?? k.kit}><td><bdi dir="ltr">{k.kit}</bdi></td><td><bdi dir="ltr">{k.truth || ""}</bdi></td>
          <td><bdi dir="ltr">{k.aPredicted || "—"}</bdi> <span className={`pev-r pev-r-${k.aResult}`}>{t(RESULT[k.aResult])}</span></td>
          <td><bdi dir="ltr">{k.bPredicted || "—"}</bdi> <span className={`pev-r pev-r-${k.bResult}`}>{t(RESULT[k.bResult])}</span></td></tr>)}</tbody>
      </table></div>}
      {d.more > 0 && <p className="muted small">{t("… et {{n}} autres kits changés (export CSV de chaque évaluation pour tout voir).", { n: d.more })}</p>}
    </div>);
}

export default function PredictEvals() {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState(() => Number(new URLSearchParams(location.search).get("eval")) || null);
  const [picked, setPicked] = useState([]);
  const [cmp, setCmp] = useState(null);
  const load = () => api("/api/phylo/predict/evals").then(setData).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!data?.job?.running) return;
    const h = setTimeout(load, 1500);
    return () => clearTimeout(h);
  }, [data]);
  useEffect(() => { if (openId) document.getElementById(`pev-${openId}`)?.scrollIntoView({ block: "start" }); }, [data, openId]);
  const remove = async e => {
    if (!confirm(t("Supprimer l’évaluation du {{d}} ({{w}}, note {{n}}/10) ?", { d: fmt(e.createdAt), w: who(e, t), n: dec(e.note) }))) return;
    try { await api(`/api/phylo/predict/evals/${e.id}`, { method: "DELETE" }); if (openId === e.id) setOpenId(null); setPicked(p => p.filter(x => x !== e.id)); load(); }
    catch (x) { setError(x.message); }
  };
  const pick = id => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id].slice(-2)));
  const evals = data?.evals || [];
  return (
    <section className="pred-evals" aria-labelledby="pev-h">
      <h3 id="pev-h">🧪 {t("Évaluations")} {data && <small>({evals.length})</small>} <HelpLink topic="admin-prediction" section={6} /></h3>
      <p className="muted small">{t("Pour évaluer un prédicteur sur des haplotypes choisis : page")} <Link to="/haplotypes">🧬 STR</Link>{t(", filtrez les kits (branche de la synthèse, projet, lot, article, testés SNP, « Importés après le »…), puis « 🧪 Évaluer un prédicteur sur ces kits ». Chaque évaluation est enregistrée ici avec sa date et sa note sur 10.")}</p>
      {error && <p className="error">{error}</p>}
      {data?.job?.running && <p className="small">⏳ {t("Évaluation en cours : {{p}} %", { p: data.job.pct })}</p>}
      {picked.length === 2 && <p><button type="button" className="btn btn-ghost btn-sm" onClick={() => setCmp([...picked].sort((x, y) => x - y))}>⇄ {t("Comparer les deux évaluations cochées")}</button></p>}
      {cmp && <Compare a={cmp[0]} b={cmp[1]} onClose={() => setCmp(null)} />}
      <div className="table-scroll"><table className="table pev-list">
        <thead><tr><th aria-label={t("Comparer")} /><th>{t("Date")}</th><th>{t("Prédicteur")}</th><th>{t("Kits choisis")}</th><th>{t("Note /10")}</th><th>{t("Bonne lignée")}</th><th>{t("Erreurs")}</th><th>{t("Testés SNP")}</th><th /></tr></thead>
        <tbody>
          {data && !evals.length && <tr><td colSpan={9} className="muted">{t("Aucune évaluation pour l’instant.")}</td></tr>}
          {evals.map(e => (
            <Fragment key={e.id}>
              <tr id={`pev-${e.id}`} className={openId === e.id ? "open" : ""}>
                <td><input type="checkbox" checked={picked.includes(e.id)} onChange={() => pick(e.id)} aria-label={t("Choisir pour comparer")} /></td>
                <td>{fmt(e.createdAt)}<div className="muted small">{e.createdBy}</div></td>
                <td><b>{who(e, t)}</b>{e.title && <div className="small">{e.title}</div>}</td>
                <td>{num(e.summary?.compared)} / {num(e.n)}<div><Filters e={e} /></div></td>
                <td className={`num pev-n ${noteCls(e.note)}`}><b>{dec(e.note)}</b></td>
                <td className="num">{pc(e.summary?.lineage)}</td>
                <td className="num">{pc(e.summary?.errors)}</td>
                <td className="num">{e.summary?.snp ? `${dec(e.summary.noteSnp)} (${e.summary.snp})` : "—"}</td>
                <td className="pred-actions">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpenId(openId === e.id ? null : e.id)}>{openId === e.id ? t("Fermer") : t("Détail")}</button>
                  <a className="btn btn-ghost btn-sm" href={`/api/phylo/predict/evals/${e.id}/csv`} download>CSV</a>
                  <button type="button" className="btn btn-ghost btn-sm danger" onClick={() => remove(e)}>{t("Supprimer")}</button>
                </td>
              </tr>
              {openId === e.id && <tr><td colSpan={9}><Detail e={e} onClose={() => setOpenId(null)} /></td></tr>}
            </Fragment>))}
        </tbody>
      </table></div>
    </section>);
}

// ---------------------------------------------------------------------------------------------------------------
// V0.8.127 — a haplogroup of the kits table: a link to its branch in the Y-SNP tree (new tab) when the tree has it,
// otherwise plain text with the reason in a tooltip; and the reason of a result (why wrong, how many levels)
// ---------------------------------------------------------------------------------------------------------------
const WHY = {
  branch: "Pas la même branche", // i18n
  zone: "Autre zone", // i18n
  "outside-truth": "Enregistré hors zones", // i18n
  "outside-pred": "Prédit hors zones", // i18n
  snp: "Plus fin qu’un SNP testé", // i18n
  none: "Aucune branche prédite", // i18n
};
const ysnpHref = l => `/ysnp/${encodeURIComponent(l.slug)}?n=${l.id}`;

function Hap({ v, l, t }) {
  if (!v) return null;
  if (l?.id) return <a className="link pev-hap" href={ysnpHref(l)} target="_blank" rel="noopener noreferrer" title={t("Voir {{b}} dans l’arbre Y-SNP (nouvel onglet)", { b: l.name })}><bdi dir="ltr">{v}</bdi></a>;
  const tip = l?.none === "upstream" ? t("Au-dessus de la racine de l’arbre : pas de branche à ouvrir") : l?.none ? t("Absent de l’arbre Y-SNP") : undefined;
  return <bdi dir="ltr" title={tip} className={l?.none ? "pev-nohap" : undefined}>{v}</bdi>;
}

function Why({ w, t }) {
  let txt;
  switch (w.kind) {
    case "branch":
      return <div className="small pev-why">{w.mrca
        ? <>{t("Pas la même branche : ancêtre commun")} <Hap v={w.mrca.name} l={w.mrca} t={t} /> · {t("enregistré {{a}} niveau(x) en dessous, prédit {{b}} niveau(x) en dessous", { a: w.truthDown, b: w.predDown })}</>
        : t("Pas la même branche")}</div>;
    case "zone": txt = t("Autre zone : prédit {{p}}, enregistré {{e}}", { p: w.predZone, e: w.truthZone }); break;
    case "outside-truth": txt = t("Enregistré hors zones, prédit dans la zone {{z}}", { z: w.predZone }); break;
    case "outside-pred": txt = t("Prédit hors zones, enregistré dans {{z}}", { z: w.truthZone }); break;
    case "snp": txt = t("Plus fin qu’un SNP testé : le test SNP place le kit en {{b}}", { b: w.truth }); break;
    case "none": txt = t("Aucune branche prédite"); break;
    case "coarser": txt = t("{{n}} niveau(x) au-dessus de l’enregistré", { n: w.levels }); break;
    case "finer": txt = t("{{n}} niveau(x) en dessous de l’enregistré", { n: w.levels }); break;
    default: return null;
  }
  return <div className="small pev-why"><bdi>{txt}</bdi></div>;
}

// V0.8.127 what each haplogroup column means (tooltips of the headers)
const COL_TIPS = [
  [
    "Haplogroupe écrit", // i18n
    "L’haplogroupe tel qu’il est écrit dans le fichier importé, avant toute interprétation. Lien vers sa branche quand l’arbre Y-SNP la reconnaît (nom, SNP ou alias).", // i18n
  ],
  [
    "Enregistré", // i18n
    "La position du kit dans l’arbre de la zone, prise comme vérité : la branche où le kit est placé (SNP = confirmée par un test SNP), sinon celle de l’haplogroupe écrit. La prédiction est comparée à elle.", // i18n
  ],
  [
    "Prédit", // i18n
    "La réponse du prédicteur, à partir des seules valeurs STR : il descend dans l’arbre tant que sa confiance dépasse le seuil appris pour chaque niveau. « Hors zones » : le kit n’appartient à aucune zone du modèle.", // i18n
  ],
  [
    "Probable", // i18n
    "Le chemin probable, en dessous de la prédiction : à chaque niveau la sous-branche la plus probable (au moins 50 %), tant que la probabilité cumulée reste d’au moins 30 %. Proposé comme « probablement », jamais comme sûr ; n’entre pas dans la note.", // i18n
  ],
  [
    "% annoncé", // i18n
    "La probabilité annoncée par le prédicteur pour sa réponse (colonne Prédit). La fidélité de ces pourcentages est mesurée plus haut.", // i18n
  ],
];
