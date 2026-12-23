// V0.8.133 — menu « 👥 Sous-groupes »: the kits of a project (its import batches and the kits that joined it by hand)
// grouped after the Y-SNP phylogeny. The server sends the kits with their branch in one tree (J2 by default) and the
// branches above them (GET /api/phylo/subgroups); the browser proposes groupings: level 1, 2, 3… under the starting branch
// (the lowest branch holding every placed kit, or one chosen), and « automatic » (a branch is split only when at least two
// of its sub-branches hold the minimum size). Groups smaller than the minimum go up into their parent branch.
// Nothing is saved; CSV export for the administrator (logged). GENETIC DATA: editors of the trees only.
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { locale } from "../i18n/index.js";
import { HelpLink } from "../components/help/Help.jsx";
import { flagUrl } from "../components/ysnp/Flags.jsx";
import { countryName } from "../lib/countries.js";
import { prepare, grouping, isUnder } from "../lib/subgroups.js";

const EV = { snp: "Test SNP", declared: "Déclaré", str: "Prédit (STR)" };   // i18n: the labels exist
const OUT = [
  ["away", "Hors de la branche de départ"], // i18n
  ["upstream", "Au-dessus de la racine de l’arbre"], // i18n
  ["unknown", "Haplogroupe inconnu de l’arbre"], // i18n
  ["none", "Sans haplogroupe"], // i18n
  ["other", "Placés dans un autre arbre"], // i18n
];
const MAX_LEVELS = 25;
const get = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const put = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const csvCell = v => { const s = v == null ? "" : String(v); return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

function Kits({ kits, byId, t, loc }) {
  return (
    <table className="table sg-kits">
      <thead><tr><th>{t("Kit")}</th><th>{t("Haplogroupe écrit")}</th><th>{t("Position")}</th><th>{t("Origine")}</th><th>{t("Pays")}</th></tr></thead>
      <tbody>{kits.map(k => (
        <tr key={k.id}>
          <td><bdi dir="ltr">{k.kit || `s${k.id}`}</bdi>{k.predicted && <span className="sg-pred" title={t("Placé d’après son haplogroupe prédit")}> 🔮</span>}</td>
          <td><bdi dir="ltr">{k.declared || "—"}</bdi></td>
          <td>{k.node && byId.get(k.node) ? <bdi dir="ltr">{byId.get(k.node).name}</bdi> : "—"}</td>
          <td>{k.ev ? t(EV[k.ev] || k.ev) : "—"}</td>
          <td>{k.cc ? <span title={countryName(k.cc, loc)}><img src={flagUrl(k.cc)} alt="" className="flag" loading="lazy" /> {k.cc}</span> : "—"}</td>
        </tr>))}</tbody>
    </table>);
}

export default function SubgroupsPage() {
  const { t } = useTranslation();
  const loc = locale();
  const num = x => Number(x || 0).toLocaleString(loc);
  const pct = (a, b) => (b ? `${(Math.round((a / b) * 1000) / 10).toLocaleString(loc)} %` : "");
  const [sp, setSp] = useSearchParams();
  const project = sp.get("project") || get("sg.project", "");
  const on = sp.get("on") || get("sg.on", "");
  const min = Math.min(100, Math.max(1, Number(sp.get("min") || get("sg.min", "2")) || 2));
  const modeRaw = sp.get("mode") || "auto";
  const set = (patch) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) { if (v === "" || v == null) next.delete(k); else next.set(k, String(v)); }
    setSp(next, { replace: true });
  };
  const [meta, setMeta] = useState(null);
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [openG, setOpenG] = useState(() => new Set());
  const [startTxt, setStartTxt] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => { api("/api/phylo/subgroups/meta").then(setMeta).catch(e => setError(e.message)); }, []);
  useEffect(() => {
    if (!project) { setD(null); return; }
    let live = true;
    setLoading(true); setError("");
    api(`/api/phylo/subgroups?project=${encodeURIComponent(project)}${on ? `&on=${encodeURIComponent(on)}` : ""}`)
      .then(r => { if (live) { setD(r); setLoading(false); setOpenG(new Set()); } })
      .catch(e => { if (live) { setError(e.message); setLoading(false); } });
    put("sg.project", project); if (on) put("sg.on", on);
    return () => { live = false; };
  }, [project, on]);
  useEffect(() => { put("sg.min", String(min)); }, [min]);

  const usePred = sp.get("pred") === "1";                    // V0.8.134 kits left higher grouped after their predicted haplogroup
  const P = useMemo(() => (d ? prepare(d, { usePred }) : null), [d, usePred]);
  const nPred = d ? d.kits.filter(k => k.pred).length : 0;
  const startId = useMemo(() => {
    if (!P) return null;
    const want = sp.get("start");
    const x = want && [...P.byId.values()].find(n => n.name.toLowerCase() === want.toLowerCase());
    return x ? x.id : P.mrca;
  }, [P, sp]);
  const start = P && startId != null ? P.byId.get(startId) : null;
  useEffect(() => { setStartTxt(start?.name || ""); }, [start?.id]);
  const maxLevel = useMemo(() => {
    if (!P || !start) return 0;
    let m = 0;
    for (const k of P.placed) if (isUnder(P.byId, k.node, start.id)) m = Math.max(m, P.byId.get(k.node).depth - start.depth);
    return Math.min(MAX_LEVELS, m);
  }, [P, start]);
  const proposals = useMemo(() => {
    if (!P || !start) return [];
    const out = [{ mode: "auto", ...grouping(P, start.id, "auto", min) }];
    for (let l = 1; l <= maxLevel; l++) out.push({ mode: l, ...grouping(P, start.id, l, min) });
    return out;
  }, [P, start, min, maxLevel]);
  const mode = modeRaw === "auto" ? "auto" : Math.min(maxLevel, Math.max(1, Number(modeRaw) || 1));
  const cur = proposals.find(p => p.mode === mode) || proposals[0];
  const outside = useMemo(() => {
    if (!d || !cur) return [];
    const by = { away: cur.away, upstream: [], unknown: [], none: [], other: [] };
    for (const k of P.kits) if (k.kind !== "placed" && by[k.kind]) by[k.kind].push(k);
    return OUT.map(([k, label]) => ({ key: k, label, kits: by[k] })).filter(x => x.kits.length);
  }, [d, P, cur]);
  const total = d ? d.kits.length : 0;
  const toggle = id => setOpenG(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const modeName = m => (m === "auto" ? t("Automatique") : t("Niveau {{n}}", { n: m }));
  const strLink = name => `/haplotypes?project=${encodeURIComponent(project)}&haplo=${encodeURIComponent(name)}`;

  const exportCsv = async () => {
    setMsg("");
    try {
      await api("/api/phylo/subgroups/export", { method: "POST", body: { project, tree: d.tree.slug, mode: String(mode), groups: cur.groups.length, kits: total } });
      const lines = [["Project", "Proposal", "Group", "Group FTDNA", "Group TMRCA", "Kit", "Haplogroup written", "Branch", "Evidence", "Country"].map(csvCell).join(",")];
      const row = (g, gf, age, k) => lines.push([project, modeName(mode), g, gf, age, k.kit || `s${k.id}`, k.declared, k.node && P.byId.get(k.node)?.name, k.predicted ? "predicted (STR)" : k.ev, k.cc].map(csvCell).join(","));
      for (const g of cur.groups) for (const k of g.kits) row(g.node.name + (g.rest ? ` (others)` : ""), g.node.ftdna?.name, g.node.tmrca, k);
      for (const o of outside) for (const k of o.kits) row(t(o.label), "", "", k);
      const blob = new Blob(["\ufeff" + lines.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `sous-groupes-${project.replace(/[^\w.-]+/g, "_")}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (e) { setMsg(e.message); }
  };

  const pickStart = v => {
    const x = P && [...P.byId.values()].find(n => n.name.toLowerCase() === v.trim().toLowerCase());
    if (x) set({ start: x.id === P.mrca ? "" : x.name });
  };

  return (
    <section className="container sg-page">
      <h1>👥 {t("Sous-groupes d’un projet")} <HelpLink topic="ysnp-sous-groupes" /></h1>
      <p className="muted">{t("Les kits d’un projet rangés d’après la phylogénie Y-SNP : choisissez le niveau des sous-groupes, de branches hautes (peu de grands groupes) à des branches basses (beaucoup de petits groupes). Rien n’est enregistré.")}</p>
      {error && <p className="error">{error}</p>}
      <div className="sg-bar">
        <label>{t("Projet")} <select value={project} onChange={e => set({ project: e.target.value, start: "", mode: "" })}>
          <option value="">{t("— choisir —")}</option>
          {(meta?.projects || []).map(p => <option key={p.name} value={p.name}>{p.name} ({num(p.kits)})</option>)}
        </select></label>
        {meta?.trees?.length > 1 && <label>{t("Arbre")} <select value={d?.tree?.slug || on} onChange={e => set({ on: e.target.value, start: "" })}>
          {meta.trees.map(x => <option key={x.slug} value={x.slug}>{x.name} ({num(x.size)})</option>)}
        </select></label>}
        <label title={t("Un groupe plus petit remonte dans sa branche mère")}>{t("Taille minimale d’un groupe")}
          <input type="number" min={1} max={100} value={min} onChange={e => set({ min: Math.min(100, Math.max(1, Number(e.target.value) || 1)) })} className="sg-min" /></label>
        {d?.admin && cur && <button type="button" className="btn btn-ghost btn-sm" onClick={exportCsv}>⇩ CSV</button>}
        {nPred > 0 && <label className="check sg-usepred" title={t("Un kit dont l’haplogroupe prédit est plus bas que sa branche (ou qui n’en avait pas) est rangé sur la branche prédite ; il est marqué 🔮")}>
          <input type="checkbox" checked={usePred} onChange={e => set({ pred: e.target.checked ? 1 : "" })} /> 🔮 {t("Utiliser l’haplogroupe prédit ({{n}} kit(s))", { n: num(nPred) })}</label>}
      </div>
      {msg && <p className="error">{msg}</p>}
      {meta && !meta.projects.length && <p className="muted">{t("Aucun projet : indiquez le projet d’un lot d’import, ou ajoutez des kits à un projet, dans le menu 🧬 STR.")}</p>}
      {loading && <p className="muted">…</p>}
      {d && !loading && (
        <>
          <p className="sg-sum">
            {t("{{n}} kit(s) dans le projet", { n: num(total) })} · {t("{{n}} placé(s) dans l’arbre {{tree}}", { n: num(P.placed.length), tree: d.tree.name })}
            {d.dupes > 0 && <> · <span className="muted">{t("{{n}} doublon(s) de code de kit comptés une fois", { n: num(d.dupes) })}</span></>}
          </p>
          {start && <div className="sg-bar">
            <label>{t("Branche de départ")} <input dir="ltr" list="sg-nodes" value={startTxt} onChange={e => { setStartTxt(e.target.value); pickStart(e.target.value); }} className="sg-start" /></label>
            <datalist id="sg-nodes">{[...P.byId.values()].map(n => <option key={n.id} value={n.name} />)}</datalist>
            {startId !== P.mrca && <button type="button" className="btn btn-ghost btn-sm" onClick={() => set({ start: "" })}>↺ {t("Branche commune du projet")}</button>}
            {startId === P.mrca && <span className="muted small">{t("branche commune la plus basse des kits placés")}</span>}
          </div>}
          {proposals.length > 0 && <>
            <h2>{t("Propositions")}</h2>
            <table className="table sg-props">
              <thead><tr><th>{t("Proposition")}</th><th>{t("Groupes")}</th><th>{t("Plus grand groupe")}</th><th>{t("Groupes d’un seul kit")}</th>
                <th title={t("Kits restés sur une branche plus haute : test moins affiné, ou sous-branche trop petite remontée")}>{t("Kits restés plus haut")}</th></tr></thead>
              <tbody>{proposals.map(p => (
                <tr key={p.mode} className={p.mode === mode ? "sel" : ""}>
                  <td><label className="check"><input type="radio" name="sg-mode" checked={p.mode === mode} onChange={() => set({ mode: p.mode === "auto" ? "" : p.mode })} /> {modeName(p.mode)}</label></td>
                  <td>{num(p.stats.groups)}</td><td>{num(p.stats.largest)}</td><td>{num(p.stats.singles)}</td><td>{num(p.stats.high)}</td>
                </tr>))}</tbody>
            </table>
            <p className="muted small">{t("Automatique : une branche n’est partagée que si au moins deux de ses sous-branches ont la taille minimale ; les groupes n’ont donc pas tous le même niveau.")}</p>
          </>}
          {cur && <>
            <h2>{modeName(mode)} — {t("{{n}} groupe(s)", { n: num(cur.groups.length) })}</h2>
            <table className="table sg-groups">
              <thead><tr><th>{t("Groupe")}</th><th>{t("Âge (TMRCA)")}</th><th>{t("Kits")}</th><th>{t("Détail")}</th><th /></tr></thead>
              <tbody>{cur.groups.map(g => (
                <SgRow key={g.node.id} g={g} total={total} open={openG.has(g.node.id)} onToggle={() => toggle(g.node.id)} t={t} num={num} pct={pct}
                  slug={d.tree.slug} strLink={strLink} byId={P.byId} loc={loc} />))}
                {outside.map(o => (
                  <SgOut key={o.key} o={o} total={total} open={openG.has(o.key)} onToggle={() => toggle(o.key)} t={t} num={num} pct={pct} byId={P.byId} loc={loc} />))}
              </tbody>
            </table>
          </>}
          {!P.placed.length && <p className="muted">{t("Aucun kit de ce projet n’est placé dans cet arbre.")}</p>}
        </>
      )}
    </section>
  );
}

function SgRow({ g, total, open, onToggle, t, num, pct, slug, strLink, byId, loc }) {
  const n = g.node;
  return (
    <>
      <tr className="sg-g">
        <td><bdi dir="ltr" className="sg-name">{n.name}</bdi>{g.rest && <span className="muted"> {t("(autres)")}</span>}
          {n.ftdna && <small className={n.ftdna.auto ? "ph-ftdna-name auto" : "ph-ftdna-name"}>FTDNA <bdi dir="ltr">{n.ftdna.name}</bdi></small>}</td>
        <td>{n.tmrca > 0 ? t("≈ {{n}} ans", { n: num(Math.round(n.tmrca / 100) * 100) }) : "—"}</td>
        <td><b>{num(g.kits.length)}</b> <span className="muted small">{pct(g.kits.length, total)}</span></td>
        <td className="small">{g.here > 0 && <span>{t("{{n}} sur la branche même", { n: num(g.here) })}</span>}
          {g.here > 0 && g.kits.length > g.here && " · "}{g.kits.length > g.here && <span>{t("{{n}} plus bas", { n: num(g.kits.length - g.here) })}</span>}
          {g.kits.some(k => k.predicted) && <span className="sg-pred"> · 🔮 {t("{{n}} d’après la prédiction", { n: num(g.kits.filter(k => k.predicted).length) })}</span>}</td>
        <td className="sg-act">
          <button type="button" className="link-btn" onClick={onToggle} aria-expanded={open}>{open ? "▾" : "▸"} {t("Kits")}</button>
          {" · "}<Link className="link" to={`/ysnp/${slug}?n=${n.id}`}>{t("Arbre Y-SNP")}</Link>
          {" · "}<Link className="link" to={strLink(n.name)}>🧬 STR</Link>
        </td>
      </tr>
      {open && <tr className="sg-detail"><td colSpan={5}><Kits kits={g.kits} byId={byId} t={t} loc={loc} /></td></tr>}
    </>);
}

function SgOut({ o, total, open, onToggle, t, num, pct, byId, loc }) {
  return (
    <>
      <tr className="sg-g sg-out">
        <td colSpan={2}><i>{t(o.label)}</i></td>
        <td><b>{num(o.kits.length)}</b> <span className="muted small">{pct(o.kits.length, total)}</span></td>
        <td />
        <td className="sg-act"><button type="button" className="link-btn" onClick={onToggle} aria-expanded={open}>{open ? "▾" : "▸"} {t("Kits")}</button></td>
      </tr>
      {open && <tr className="sg-detail"><td colSpan={5}><Kits kits={o.kits} byId={byId} t={t} loc={loc} /></td></tr>}
    </>);
}
