// V0.9.3 — « Haplotypes » of a branch, in every Y-SNP tree (J2, whole YFull, whole FTDNA…): a line in the panel of the branch
// (kits on this branch · with its sub-branches) opens a window listing them with what is known: kit, haplogroup and its
// origin, branch reached in this tree, country, region, place, tribe, source, laboratory, test, markers and full panel.
// The kits are those of the trees the user may edit, placed on this tree by the server (haplotypes.js, kitsPlaced).
// GENETIC DATA: editors only (the server answers 403 to anybody else: the line then stays hidden); never in a shared view.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { HelpLink } from "../help/Help.jsx";
import { flagUrl } from "./Flags.jsx";
import { countryName } from "../../lib/countries.js";

const num = n => new Intl.NumberFormat(locale()).format(n ?? 0);
const ORIGIN = { snp: "Test SNP", declared: "Déclaré", str: "Prédit (STR)", unassigned: "À classer" };
const COLS = [["kit", "Kit"], ["branch", "Branche dans cet arbre"], ["haplo", "Haplogroupe du kit"], ["country", "Pays"], ["region", "Région"],
  ["place", "Lieu"], ["tribe", "Tribu"], ["source", "Source"], ["lab", "Laboratoire"], ["test", "Test"], ["markers", "Marqueurs"]];
const SORTABLE = new Set(["kit", "branch", "country", "place", "tribe", "markers"]);

/** the line of the panel: numbers, and the window when asked */
export function NodeKits({ node, slug }) {
  const { t } = useTranslation();
  const [c, setC] = useState(null);
  const [open, setOpen] = useState(null);            // null | { sub }
  useEffect(() => {
    setC(null); setOpen(null);
    let live = true;
    api(`/api/phylo/trees/${encodeURIComponent(slug)}/nodes/${node.id}/kits?count=1`).then(d => { if (live) setC(d); }).catch(() => { if (live) setC(false); });
    return () => { live = false; };
  }, [node.id, slug]);
  if (!c) return null;
  return (
    <div className="nk-line small">
      <h3>🧬 {t("Haplotypes")}<HelpLink topic="ysnp-str" section={7} /></h3>
      {c.under === 0 ? <p className="muted">{t("Aucun kit sur cette branche ni sous elle.")}</p> : (
        <p>
          <button type="button" className="link-btn nk-open" onClick={() => setOpen({ sub: false })} disabled={!c.here}>{t("{{n}} kit(s) sur cette branche", { n: num(c.here) })}</button>
          {" · "}
          <button type="button" className="link-btn nk-open-sub" onClick={() => setOpen({ sub: true })}>{t("{{n}} avec les sous-branches", { n: num(c.under) })}</button>
        </p>
      )}
      {open && <NodeKitsWindow node={node} slug={slug} sub0={open.sub} onClose={() => setOpen(null)} />}
    </div>
  );
}

function NodeKitsWindow({ node, slug, sub0, onClose }) {
  const { t, i18n } = useTranslation();
  const loc = locale();
  const [sub, setSub] = useState(sub0);
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [country, setCountry] = useState("");
  const [sort, setSort] = useState({ key: "", dir: "asc" });
  const [page, setPage] = useState(1);
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => { const id = setTimeout(() => { setQ(typed.trim()); setPage(1); }, 300); return () => clearTimeout(id); }, [typed]);
  useEffect(() => {
    const k = e => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  useEffect(() => {
    let live = true;
    setLoading(true); setError("");
    const p = new URLSearchParams({ sub: sub ? "1" : "0", page: String(page), ...(q ? { q } : {}), ...(country ? { country } : {}), ...(sort.key ? { sort: sort.key, dir: sort.dir } : {}) });
    api(`/api/phylo/trees/${encodeURIComponent(slug)}/nodes/${node.id}/kits?${p}`)
      .then(r => { if (live) setD(r); }).catch(e => { if (live) setError(e.message); }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [slug, node.id, sub, q, country, sort, page]);
  const by = key => setSort(s => ({ key, dir: s.key === key && s.dir === "asc" ? "desc" : "asc" }));
  const cname = c => (c ? countryName(c, loc) : t("Pays inconnu"));
  const top = d ? Object.entries(d.countries).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])) : [];
  const pager = d && d.pages > 1 && (
    <nav className="vl-pager" aria-label={t("Pages")}>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(1)} aria-label={t("Première page")}>«</button>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>{t("‹ Précédente")}</button>
      <span className="small">{t("Page {{p}} sur {{n}}", { p: num(d.page), n: num(d.pages) })}</span>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page >= d.pages} onClick={() => setPage(p => p + 1)}>{t("Suivante ›")}</button>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page >= d.pages} onClick={() => setPage(d.pages)} aria-label={t("Dernière page")}>»</button>
    </nav>
  );
  return createPortal(
    <div className="jr-back" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="jr-panel card str-panel nk-panel" role="dialog" aria-modal="true" aria-label={t("Haplotypes de la branche {{b}}", { b: node.name })} dir={i18n.dir()}>
        <div className="jr-head">
          <h2>🧬 {t("Haplotypes de la branche")} <bdi dir="ltr">{node.name}</bdi> {d && <small className="muted">{t("{{n}} kit(s)", { n: num(d.total) })}</small>}<HelpLink topic="ysnp-str" section={7} /></h2>
          <button type="button" className="help-close" onClick={onClose} aria-label={t("Fermer")}>✕</button>
        </div>
        <p className="muted small">{t("Les kits des arbres que vous modifiez, placés sur cet arbre : par leur branche, sinon par l’haplogroupe écrit. Réservé aux éditeurs.")}</p>
        <div className="jr-filters nk-filters">
          <label className="check small"><input type="checkbox" className="nk-sub" checked={sub} onChange={e => { setSub(e.target.checked); setPage(1); setCountry(""); }} /> {t("Inclure les sous-branches")}
            {d && <small className="muted"> ({num(d.here)} · {num(d.under)})</small>}</label>
          <input className="nk-q" value={typed} onChange={e => setTyped(e.target.value)} placeholder={t("Kit, lieu, tribu, haplogroupe…")} aria-label={t("Rechercher")} />
        </div>
        {top.length > 0 && (
          <div className="nk-countries" role="group" aria-label={t("Pays")}>
            <button type="button" className={country ? "ph-badge link-btn" : "ph-badge link-btn active"} aria-pressed={!country} onClick={() => { setCountry(""); setPage(1); }}>{t("Tous")}</button>
            {top.map(([c, n]) => (
              <button key={c || "none"} type="button" className={country === (c || "none") ? "ph-badge link-btn active" : "ph-badge link-btn"} aria-pressed={country === (c || "none")}
                onClick={() => { setCountry(country === (c || "none") ? "" : c || "none"); setPage(1); }} title={cname(c)}>
                {c && <img className="nk-flag" src={flagUrl(c)} alt="" />} {c ? <bdi dir="ltr">{c}</bdi> : "?"} <small>{num(n)}</small>
              </button>))}
          </div>
        )}
        {error && <p className="error">{t(error)}</p>}
        {pager}
        {d && !d.rows.length && !loading && <p className="muted">{t("Aucun kit.")}</p>}
        {d && d.rows.length > 0 && (
          <div className="table-wrap nk-wrap">
            <table className="table nk-table small">
              <thead><tr>{COLS.filter(([k]) => k !== "branch" || d.sub).map(([k, l]) => (
                <th key={k} scope="col">{SORTABLE.has(k)
                  ? <button type="button" className="link-btn" onClick={() => by(k)}>{t(l)}{sort.key === k ? (sort.dir === "asc" ? " ▲" : " ▼") : ""}</button> : t(l)}</th>))}</tr></thead>
              <tbody>{d.rows.map(x => (
                <tr key={x.id}>
                  <td><Link className="link" to={`/haplotypes?q=${encodeURIComponent(x.kit || `S${x.id}`)}`} title={t("Ouvrir dans Haplotypes STR")}><bdi dir="ltr">{x.kit || `S${x.id}`}</bdi></Link>
                    {x.tree && x.tree !== d.tree.slug && <small className="muted"> · <bdi dir="ltr">{x.treeName || x.tree}</bdi></small>}</td>
                  {d.sub && <td><bdi dir="ltr">{x.at}</bdi></td>}
                  <td><bdi dir="ltr">{x.ownBranch || x.declared || "—"}</bdi> <span className={`ph-badge nk-o-${x.origin}`}>{t(ORIGIN[x.origin] || ORIGIN.unassigned)}</span>
                    {x.ownBranch && x.declared && x.declared.toLowerCase() !== x.ownBranch.toLowerCase() && <small className="muted"> ({t("écrit")} <bdi dir="ltr">{x.declared}</bdi>)</small>}</td>
                  <td>{x.country ? <span title={cname(x.country)}><img className="nk-flag" src={flagUrl(x.country)} alt="" /> {cname(x.country)}</span> : <span className="muted">—</span>}</td>
                  <td dir="auto">{x.region || ""}</td>
                  <td dir="auto">{x.place || ""}</td>
                  <td dir="auto">{x.tribe || ""}</td>
                  <td dir="auto">{x.source || ""}</td>
                  <td dir="auto">{x.lab || ""}</td>
                  <td dir="auto">{x.test || ""}</td>
                  <td className="num">{num(x.markers)}{x.panel ? <small className="muted"> · <bdi dir="ltr">{x.panel}</bdi></small> : null}</td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
        {loading && <p className="muted small">{t("Chargement…")}</p>}
        {pager}
      </section>
    </div>,
    document.body
  );
}
