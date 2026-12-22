// V0.8.109 — menu « Haplotypes STR »: every kit with STR values of every Y-SNP tree the user may edit (administrator,
// contributors), one row per kit: its branch (link to the Y-SNP tree), its place (link to the map), the person of a
// family tree (link), its import batches with their title, origin, project and tags, the number of markers, then the
// values (differences with the modal value of the rows shown). Filters, search and sort live in the address (a link
// opens the same list); CSV export for the administrator. Inline editing: branch, place, tags; person: administrator.
// Import batches (« lots »): title, origin, project, tags and note, editable afterwards.
// GENETIC DATA: administrator and contributors only (the server checks it); nothing reaches the public side.
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { locale } from "../i18n/index.js";
import { HelpLink } from "../components/help/Help.jsx";
import { memberName } from "../components/ysnp/Members.jsx";
import { diffOf, cls, sign, BatchLists, StrImport } from "../components/ysnp/Str.jsx";
import { buildTree } from "./Ysnp.jsx";
import { Person, personName } from "../components/ysnp/Haplotypes.jsx";
import { LinkSearch } from "../components/library/Stories.jsx";

const ORIGINS = [
  ["", "Toutes"], // i18n
  ["snp", "Test SNP"], // i18n
  ["declared", "Déclaré"], // i18n
  ["str", "Prédit (STR)"], // i18n
  ["unassigned", "À classer"], // i18n
];
const ORIGIN_LABEL = { snp: "Test SNP", declared: "Déclaré", str: "Prédit (STR)", unassigned: "À classer" };
const MINS = [0, 12, 25, 37, 67, 111];
const SIZES = [25, 50, 100, 200];
const KEYS = ["tree", "haplo", "kids", "compat", "mk", "origin", "min", "person", "place", "lot", "src", "project", "tag", "q", "sort", "dir", "size", "page"];
const tagsOf = x => [...new Set([...(x.tags || []), ...x.lots.flatMap(l => l.tags || [])])];

export default function HaplotypesPage() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const f = Object.fromEntries(KEYS.map(k => [k, params.get(k) || ""]));
  const page = Math.max(1, Number(f.page) || 1);
  const [meta, setMeta] = useState(null);
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [n, setN] = useState(0);                     // reload the rows
  const [m, setM] = useState(0);                     // reload the batches, tags, places
  const [typed, setTyped] = useState(f.q);
  const [haplo, setHaplo] = useState(f.haplo);
  const [lots, setLots] = useState(false);
  const [mkOpen, setMkOpen] = useState(false);       // V0.8.113 marker values
  const [posOpen, setPosOpen] = useState(false);     // V0.8.113 positions of the written haplogroups
  // V0.8.109b: « ⇪ Importer des STR » from this page, into the chosen tree (lines without a known haplogroup: « à classer »)
  const [impSlug, setImpSlug] = useState("");
  const [imp, setImp] = useState(null);              // { slug, tree } while the import window is open
  const [impBusy, setImpBusy] = useState(false);
  const openImport = async () => {
    const slug = impSlug || f.tree || meta?.trees[0]?.slug;
    if (!slug) return;
    setImpBusy(true); setError("");
    try { const r = await api(`/api/phylo/trees/${encodeURIComponent(slug)}`); setImp({ slug, tree: buildTree(r.nodes, r.tree.root) }); }
    catch (e) { setError(e.message); }
    setImpBusy(false);
  };
  // « Classer maintenant » after an import: here, the kits « à classer » of that tree
  useEffect(() => {
    const o = () => { if (imp) { setImp(null); set({ tree: imp.slug, origin: "unassigned" }); } };
    window.addEventListener("ysnp:classify", o); return () => window.removeEventListener("ysnp:classify", o);
  });
  const num = x => Number(x || 0).toLocaleString(locale());
  const set = next => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) { if (v === null || v === "" || v === undefined) p.delete(k); else p.set(k, String(v)); }
    if (!("page" in next)) p.delete("page");
    setParams(p, { replace: true });
  };
  const query = (extra = {}) => { const q = new URLSearchParams(); for (const k of KEYS) if (f[k]) q.set(k, f[k]); for (const [k, v] of Object.entries(extra)) q.set(k, v); return q; };
  const qs = query().toString();
  useEffect(() => { api("/api/phylo/haplotypes/meta").then(setMeta).catch(e => setError(e.message)); }, [m]);
  useEffect(() => {
    let live = true;
    setLoading(true);
    api(`/api/phylo/haplotypes?${qs}`).then(r => { if (live) { setD(r); setError(""); setLoading(false); } }).catch(e => { if (live) { setError(e.message); setLoading(false); } });
    return () => { live = false; };
  }, [qs, n]);
  useEffect(() => { const h = setTimeout(() => { if (typed !== f.q) set({ q: typed }); }, 400); return () => clearTimeout(h); }, [typed]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const h = setTimeout(() => { if (haplo !== f.haplo) set({ haplo: haplo.trim() }); }, 500); return () => clearTimeout(h); }, [haplo]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setTyped(f.q); setHaplo(f.haplo); }, [f.q, f.haplo]);   // eslint-disable-line react-hooks/exhaustive-deps
  const sortBy = k => set({ sort: k, dir: f.sort === k && f.dir !== "desc" ? "desc" : "" , page: "" });
  const arrow = k => (f.sort === k ? (f.dir === "desc" ? " ▼" : " ▲") : "");
  const reset = () => { setParams(new URLSearchParams(), { replace: true }); setTyped(""); setHaplo(""); };
  const filtered = KEYS.some(k => f[k] && !["sort", "dir", "size", "page"].includes(k));
  const many = (meta?.trees.length || 0) > 1;
  const H = ({ k, children, title }) => <th title={title}><button type="button" className="link-btn" onClick={() => sortBy(k)}>{children}{arrow(k)}</button></th>;
  const pager = d && d.pages > 1 && (
    <nav className="vl-pager" aria-label={t("Pages")}>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => set({ page: 1 })} aria-label={t("Première page")}>«</button>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => set({ page: page - 1 })}>{t("‹ Précédente")}</button>
      <span className="small">{t("Page {{p}} sur {{n}}", { p: num(d.page), n: num(d.pages) })}</span>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page >= d.pages} onClick={() => set({ page: page + 1 })}>{t("Suivante ›")}</button>
      <button type="button" className="btn btn-ghost btn-sm" disabled={page >= d.pages} onClick={() => set({ page: d.pages })} aria-label={t("Dernière page")}>»</button>
    </nav>
  );
  return (
    <div className="container hpg" dir={i18n.dir()}>
      <h1>🧬 {t("Haplotypes STR")} {d && <small className="muted">{t("{{n}} kit(s)", { n: num(d.total) })}</small>}<HelpLink topic="ysnp-str" section={6} /></h1>
      <p className="muted small">{t("Tous les kits avec des valeurs STR des arbres Y-SNP que vous pouvez modifier : leur haplogroupe, leur lieu, la personne de l’arbre généalogique et les lots d’import d’où ils viennent. Données génétiques : visibles seulement par l’administrateur et les contributeurs.")}</p>

      <div className="seg hp-origins" role="group" aria-label={t("Origine de l’haplogroupe")}>
        {ORIGINS.map(([o, l]) => <button key={o} type="button" className={f.origin === o ? "seg-btn active" : "seg-btn"} aria-pressed={f.origin === o} onClick={() => set({ origin: o })}>{t(l)}</button>)}
      </div>
      <div className="jr-filters hp-filters">
        {many && <select value={f.tree} onChange={e => set({ tree: e.target.value })} aria-label={t("Arbre Y-SNP")}>
          <option value="">{t("Tous les arbres")}</option>{meta.trees.map(x => <option key={x.slug} value={x.slug}>{x.name || x.slug}</option>)}</select>}
        <input className="str-branch" dir="ltr" value={haplo} onChange={e => setHaplo(e.target.value)} placeholder={t("Haplogroupe ou SNP…")} aria-label={t("Haplogroupe ou SNP")} />
        <label className="check small"><input type="checkbox" checked={f.kids !== "0"} onChange={e => set({ kids: e.target.checked ? "" : "0" })} /> {t("Inclure les sous-branches")}</label>
        {f.haplo && <label className="check small" title={t("Aussi les kits dont l’haplogroupe est plus haut (ancêtre de cette branche, ou au-dessus de la racine) : le test n’a peut-être pas été affiné, ils peuvent appartenir à cette branche sans que ce soit prouvé")}>
          <input type="checkbox" checked={f.compat === "1"} onChange={e => set({ compat: e.target.checked ? "1" : "" })} /> {t("Inclure les moins précis (compatibles)")}</label>}
        <select value={f.min} onChange={e => set({ min: e.target.value === "0" ? "" : e.target.value })} aria-label={t("Panel complet")}>
          {MINS.map(x => <option key={x} value={x || ""}>{x ? t("Panel Y-{{n}} complet", { n: x }) : t("Tous les kits")}</option>)}
        </select>
        <select value={f.person} onChange={e => set({ person: e.target.value })} aria-label={t("Personne de l’arbre généalogique")}>
          <option value="">{t("Reliés ou non à une personne")}</option>
          <option value="linked">{t("Reliés à une personne")}</option>
          <option value="unlinked">{t("Non reliés")}</option>
        </select>
        <select value={f.place} onChange={e => set({ place: e.target.value })} aria-label={t("Lieu")}>
          <option value="">{t("Tous les lieux")}</option>
          <option value="set">{t("Avec un lieu")}</option>
          <option value="none">{t("Sans lieu")}</option>
          {meta?.places.map(p => <option key={p.id} value={p.id}>{(i18n.language === "ar" && p.nameAr) || p.name} ({num(p.n)})</option>)}
        </select>
        <select value={f.lot} onChange={e => set({ lot: e.target.value })} aria-label={t("Lot d’import")}>
          <option value="">{t("Tous les lots d’import")}</option>
          {meta?.batches.map(b => <option key={b.id} value={b.id}>{b.title || t("Lot n° {{n}}", { n: b.id })} ({num(b.kits)})</option>)}
        </select>
        {meta?.origins.length > 0 && <select value={f.src} onChange={e => set({ src: e.target.value })} aria-label={t("Origine des données")}>
          <option value="">{t("Toutes les origines")}</option>{meta.origins.map(x => <option key={x} value={x}>{t(x)}</option>)}</select>}
        {meta?.projects.length > 0 && <select value={f.project} onChange={e => set({ project: e.target.value })} aria-label={t("Projet")}>
          <option value="">{t("Tous les projets")}</option>{meta.projects.map(x => <option key={x} value={x}>{x}</option>)}</select>}
        {meta?.tags.length > 0 && <select value={f.tag} onChange={e => set({ tag: e.target.value })} aria-label={t("Étiquette")}>
          <option value="">{t("Toutes les étiquettes")}</option>{meta.tags.map(x => <option key={x.tag} value={x.tag}>{x.tag} ({num(x.n)})</option>)}</select>}
        <input value={typed} onChange={e => setTyped(e.target.value)} placeholder={t("Kit, nom, lieu, lot, étiquette…")} aria-label={t("Rechercher")} />
        {filtered && <button type="button" className="btn btn-ghost btn-sm" onClick={reset}>↺ {t("Effacer les filtres")}</button>}
      </div>
      <div className="hpg-tools">
        {meta?.trees.length > 0 && <span className="hpg-imp">
          {meta.trees.length > 1 && <select value={impSlug || f.tree || meta.trees[0].slug} onChange={e => setImpSlug(e.target.value)} aria-label={t("Arbre Y-SNP de l’import")}>
            {meta.trees.map(x => <option key={x.slug} value={x.slug}>{x.name || x.slug}</option>)}</select>}
          <button type="button" className="btn btn-primary btn-sm" disabled={impBusy} onClick={openImport}
            title={t("Fichier CSV, TSV ou texte collé ; les lignes sans haplogroupe reconnu dans l’arbre sont mises « à classer »")}>⇪ {t("Importer des STR")}</button>
          <small className="muted hpg-imp-max">{t("max 10 Mo · 20 000 lignes")}</small>
        </span>}
        <button type="button" className={lots ? "btn btn-ghost btn-sm active" : "btn btn-ghost btn-sm"} aria-expanded={lots} onClick={() => setLots(v => !v)}>
          📦 {t("Lots d’import")}{meta && ` (${num(meta.batches.length)})`}</button>
        <button type="button" className={mkOpen || f.mk ? "btn btn-ghost btn-sm active" : "btn btn-ghost btn-sm"} aria-expanded={mkOpen} onClick={() => setMkOpen(v => !v)}
          title={t("Chercher les haplotypes par valeurs de marqueurs")}>🧪 {t("Valeurs de marqueurs")}{f.mk && ` (${f.mk.split(";").filter(Boolean).length})`}</button>
        {meta?.trees.length > 0 && <button type="button" className={posOpen ? "btn btn-ghost btn-sm active" : "btn btn-ghost btn-sm"} aria-expanded={posOpen} onClick={() => setPosOpen(v => !v)}
          title={t("Comment les haplogroupes importés sont placés dans l’arbre Y-SNP ; chaîne des ancêtres ; haplogroupes non reconnus")}>📍 {t("Positions des haplogroupes")}</button>}
        <label className="small">{t("Par page")} <select value={f.size || 50} onChange={e => set({ size: e.target.value === "50" ? "" : e.target.value })}>{SIZES.map(s => <option key={s} value={s}>{s}</option>)}</select></label>
        {d?.admin && <a className="btn btn-ghost btn-sm" href={`/api/phylo/haplotypes.csv?${query()}`} download
          title={t("Les lignes filtrées, avec noms, lieux, personnes, lots et valeurs ; l’export est noté dans le journal")}>⤓ {t("Exporter (CSV)")}</a>}
      </div>
      {imp && <StrImport slug={imp.slug} tree={imp.tree} onClose={() => setImp(null)} onDone={() => { setImp(null); setN(k => k + 1); setM(k => k + 1); }} />}
      {mkOpen && <Markers value={f.mk} names={d?.markerNames || d?.used || []} onApply={mk => set({ mk })} />}
      {posOpen && meta && <Positions trees={meta.trees} current={f.tree} onChanged={() => setN(k => k + 1)} />}
      {lots && meta && <Lots meta={meta} onFilter={id => { set({ lot: id }); setLots(false); }} onChanged={() => { setM(k => k + 1); setN(k => k + 1); }} />}
      {meta?.projectStats?.length > 0 && <Projects rows={meta.projectStats} current={f.project} onPick={x => set({ project: x })} />}
      {d?.panels && <Panels panels={d.panels} current={f.min} onPick={x => set({ min: x })} />}
      {error && <p className="error">{t(error)}</p>}
      {pager}
      {!d ? <p className="muted">{t("Chargement…")}</p> : !d.rows.length ? <p className="muted">{t("Aucun kit ne correspond à ces filtres.")}</p> : (
        <div className={loading ? "str-scroll hpg-scroll is-loading" : "str-scroll hpg-scroll"} dir="ltr">
          <table className="str-table hp-table">
            <thead>
              <tr>
                <H k="kit">{t("Identifiant")}</H>
                {many && <H k="tree">{t("Arbre")}</H>}
                <H k="haplo">{t("Haplogroupe")}</H><th>{t("Origine")}</th>
                <H k="place">{t("Lieu")}</H><H k="person">{t("Personne de l’arbre")}</H>
                <H k="lot">{t("Lots et étiquettes")}</H><H k="markers">{t("Marqueurs")}</H>
                {d.used.map(x => <th key={x} className="str-mk">{x}</th>)}
              </tr>
              <tr className="str-modal">
                <th className="str-sticky">{t("Modal")}</th>{many && <th />}<th /><th /><th /><th /><th /><th />
                {d.used.map(x => <td key={x}>{d.modal[x] ?? ""}</td>)}
              </tr>
            </thead>
            <tbody>{d.rows.map(x => <Row key={x.id} x={x} many={many} used={d.used} modal={d.modal} admin={d.admin} tags={meta?.tags || []}
              onLike={mk => { set({ mk }); setMkOpen(true); }}
              onChanged={() => { setN(k => k + 1); setM(k => k + 1); }} />)}</tbody>
          </table>
        </div>
      )}
      {pager}
      <p className="muted small str-legend">{t("Première ligne : valeur modale (la plus fréquente). Écarts :")} <span className="str-sw d-m2">−2</span><span className="str-sw d-m1">−1</span><span className="str-sw d-p1">+1</span><span className="str-sw d-p2">+2</span><span className="str-sw d-x">≠</span> {t("(nombre de copies différent)")}</p>
    </div>
  );
}

function Row({ x, many, used, modal, admin, tags, onChanged, onLike }) {
  const { t } = useTranslation();
  const origin = x.nodeId ? x.evidence : "unassigned";
  const mapUrl = `/map/${encodeURIComponent(x.tree)}${x.branch ? `?branche=${encodeURIComponent(x.branch)}&sous=0` : ""}`;
  return (
    <tr>
      <th className="str-sticky" dir="auto"><bdi dir="ltr">{x.kit || `S${x.id}`}</bdi>
        {(x.nameLat || x.nameAr) && <small className="muted"> · <bdi>{memberName({ ...x, personId: null, personLat: null, personAr: null })}</bdi></small>}
        <button type="button" className="link-btn hpg-like" onClick={() => onLike(used.filter(m => x.values[m] != null).slice(0, 12).map(m => `${m}:eq:${x.values[m]}`).join(";"))}
          aria-label={t("Haplotypes comme ce kit")} title={t("Haplotypes comme ce kit : ses 12 premiers marqueurs deviennent des conditions, à alléger ensuite")}>≈</button></th>
      {many && <td className="small"><bdi dir="ltr">{x.treeName || x.tree}</bdi></td>}
      <td className="small hpg-cell"><Branch x={x} onChanged={onChanged} /></td>
      <td className="small"><span className={`hp-origin hp-${origin}`}>{t(ORIGIN_LABEL[origin] || origin)}</span>
        {origin === "str" && x.assignScore != null && <small className="muted"> {Math.round(x.assignScore * 100)} %</small>}</td>
      <td className="small hpg-cell"><Place x={x} mapUrl={mapUrl} onChanged={onChanged} /></td>
      <td className="small hp-person"><Person x={x} admin={admin} onChanged={onChanged} />{x.personId && <small className="muted"> ({t("testé")})</small>}
        <Kin x={x} admin={admin} onChanged={onChanged} /></td>
      <td className="small hpg-cell hpg-lots"><Tags x={x} all={tags} onChanged={onChanged} /></td>
      <td className="small num">{x.markers}{x.panel && <small className="muted"> · {x.panel}</small>}</td>
      {used.map(m => { const v = x.values[m], df = v == null ? 0 : diffOf(v, modal[m]);
        return <td key={m} className={cls(df)} data-d={sign(df) || undefined} title={df ? `${m} : ${v} (${t("modal")} ${modal[m]})` : undefined}>{v ?? ""}</td>; })}
    </tr>);
}

/** The branch: link to it in the Y-SNP tree; ✎ chooses another by its name or one of its SNPs */
function Branch({ x, onChanged }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [found, setFound] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open || !q.trim()) { setFound(null); return; }
    const h = setTimeout(() => api(`/api/phylo/haplotypes/branches?tree=${encodeURIComponent(x.tree)}&q=${encodeURIComponent(q.trim())}`).then(r => setFound(r.branches)).catch(e => setError(e.message)), 250);
    return () => clearTimeout(h);
  }, [q, open, x.tree]);
  const save = async nodeId => {
    setError("");
    try { await api(`/api/phylo/members/${x.id}`, { method: "PATCH", body: { nodeId } }); setOpen(false); setQ(""); onChanged(); }
    catch (e) { setError(e.message); }
  };
  return (
    <span>
      {x.nodeId ? <Link className="link" to={`/ysnp/${encodeURIComponent(x.tree)}?n=${x.nodeId}`} title={t("Ouvrir la branche dans l’arbre Y-SNP")}><bdi dir="ltr">{x.branch}</bdi></Link>
        : <><bdi dir="ltr">{x.declared || "—"}</bdi>{x.declared && <small className="muted"> ({t("déclaré")})</small>}</>}
      <Position x={x} />
      {!open && <button type="button" className="link-btn hpg-edit" onClick={() => setOpen(true)} aria-label={t("Changer la branche")} title={t("Changer la branche")}>✎</button>}
      {open && <span className="hp-link">
        <input autoFocus dir="ltr" value={q} onChange={e => setQ(e.target.value)} placeholder={t("Branche ou SNP…")} aria-label={t("Branche ou SNP")} />
        <button type="button" className="link-btn" onClick={() => { setOpen(false); setQ(""); }} aria-label={t("Annuler")}>✕</button>
        {found && (found.length ? <span className="hp-found">{found.map(b => <button type="button" key={b.id} className="link-btn" onClick={() => save(b.id)}>
          <bdi dir="ltr">{b.name}</bdi>{b.snp && <small className="muted"> ({t("SNP {{s}}", { s: b.snp })})</small>}</button>)}</span>
          : <small className="muted"> {t("Aucune branche ni SNP de ce nom dans cet arbre")}</small>)}
      </span>}
      {error && <small className="error"> {t(error)}</small>}
    </span>);
}

/** The place: name (link to the map of the tree, on the kit's branch); ✎ picks a place of the Library */
function Place({ x, mapUrl, onChanged }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const save = async placeId => {
    setError("");
    try { await api(`/api/phylo/members/${x.id}`, { method: "PATCH", body: placeId ? { placeId, place: "" } : { placeId: null } }); setOpen(false); onChanged(); }
    catch (e) { setError(e.message); }
  };
  const name = (i18n.language === "ar" && x.placeAr) || x.place;
  return (
    <span>
      {name ? <Link className="link" to={mapUrl} title={t("Voir sur la carte")}>📍 <bdi dir="auto">{name}</bdi></Link> : <span className="muted">—</span>}
      {!open && <button type="button" className="link-btn hpg-edit" onClick={() => setOpen(true)} aria-label={t("Changer le lieu")} title={t("Changer le lieu")}>✎</button>}
      {open && <span className="hpg-pop">
        <LinkSearch kind="place" url={q => `/api/library/places?q=${encodeURIComponent(q)}&limit=6`} map={p => ({ ref: String(p.id), label: p.nameLat || p.nameAr, sub: p.region })}
          onPick={l => save(Number(l.ref))} placeholder={t("Chercher dans les lieux de la Bibliothèque")} />
        {x.placeId && <button type="button" className="link-btn danger" onClick={() => save(null)}>{t("Retirer le lieu")}</button>}
        <button type="button" className="link-btn" onClick={() => setOpen(false)}>{t("Annuler")}</button>
      </span>}
      {error && <small className="error"> {t(error)}</small>}
    </span>);
}

/** The import batches of the kit (titles) and the tags (of its batches, and its own: ✎ edits them) */
function Tags({ x, all, onChanged }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState("");
  const [error, setError] = useState("");
  const own = x.tags || [];
  const fromLots = tagsOf({ tags: [], lots: x.lots });
  const save = async () => {
    setError("");
    try { await api(`/api/phylo/members/${x.id}/tags`, { method: "PATCH", body: { tags: v } }); setOpen(false); onChanged(); }
    catch (e) { setError(e.message); }
  };
  return (
    <span>
      {x.lots.map(l => <span key={l.id} className="hpg-lot" title={[l.origin, l.project].filter(Boolean).join(" · ")}>📦 <bdi dir="auto">{l.title || t("Lot n° {{n}}", { n: l.id })}</bdi></span>)}
      {fromLots.map(g => <span key={`l${g}`} className="hpg-tag" title={t("Étiquette du lot d’import")}><bdi dir="auto">{g}</bdi></span>)}
      {own.map(g => <span key={`o${g}`} className="hpg-tag own" title={t("Étiquette de ce kit")}><bdi dir="auto">{g}</bdi></span>)}
      {!open && <button type="button" className="link-btn hpg-edit" onClick={() => { setV(own.join(", ")); setOpen(true); }} aria-label={t("Étiquettes de ce kit")} title={t("Étiquettes de ce kit")}>✎</button>}
      {open && <span className="hp-link">
        <input autoFocus dir="auto" list="hpg-tags" value={v} onChange={e => setV(e.target.value)} onKeyDown={e => e.key === "Enter" && save()} placeholder={t("étiquettes séparées par des virgules")} aria-label={t("Étiquettes de ce kit")} />
        <datalist id="hpg-tags">{all.map(g => <option key={g.tag} value={g.tag} />)}</datalist>
        <button type="button" className="link-btn" onClick={save}>{t("Enregistrer")}</button>
        <button type="button" className="link-btn" onClick={() => setOpen(false)} aria-label={t("Annuler")}>✕</button>
      </span>}
      {error && <small className="error"> {t(error)}</small>}
    </span>);
}

/** The import batches: title, origin, project, tags, note (editable), kits, date and author; « Filtrer » shows its kits */
function Lots({ meta, onFilter, onChanged }) {
  const { t } = useTranslation();
  const [edit, setEdit] = useState(null);
  const [error, setError] = useState("");
  const loc = locale();
  const tags = useMemo(() => meta.tags.map(g => g.tag), [meta]);
  const save = async () => {
    setError("");
    try { await api(`/api/phylo/str-batches/${edit.id}`, { method: "PATCH", body: { title: edit.title, origin: edit.origin, project: edit.project, tags: edit.tags, note: edit.note } }); setEdit(null); onChanged(); }
    catch (e) { setError(e.message); }
  };
  if (!meta.batches.length) return <p className="muted small hpg-lots-box">{t("Aucun lot d’import pour l’instant : chaque import de valeurs STR en crée un.")}</p>;
  return (
    <section className="card hpg-lots-box">
      <BatchLists meta={meta} />
      <table className="hpg-lot-table">
        <thead><tr><th>{t("Titre")}</th><th>{t("Origine des données")}</th><th>{t("Projet")}</th><th>{t("Étiquettes")}</th><th>{t("Kits")}</th><th>{t("Importé le")}</th><th /></tr></thead>
        <tbody>{meta.batches.map(b => edit?.id === b.id ? (
          <tr key={b.id} className="hpg-lot-edit"><td colSpan={7}>
            <div className="hpg-lot-form">
              <label>{t("Titre")}<input value={edit.title} onChange={e => setEdit({ ...edit, title: e.target.value })} dir="auto" /></label>
              <label>{t("Origine des données")}<input list="hpg-origins" value={edit.origin} onChange={e => setEdit({ ...edit, origin: e.target.value })} dir="auto" /></label>
              <label>{t("Projet")}<input list="hpg-projects" value={edit.project} onChange={e => setEdit({ ...edit, project: e.target.value })} dir="auto" /></label>
              <label>{t("Étiquettes")}<input list="hpg-tags-lot" value={edit.tags} onChange={e => setEdit({ ...edit, tags: e.target.value })} dir="auto" placeholder={t("étiquettes séparées par des virgules")} />
                <datalist id="hpg-tags-lot">{tags.map(g => <option key={g} value={g} />)}</datalist></label>
              <label className="wide">{t("Commentaire")}<textarea rows={2} value={edit.note} onChange={e => setEdit({ ...edit, note: e.target.value })} dir="auto" /></label>
            </div>
            <p className="muted small">{t("Fichier : {{f}}", { f: b.fileName || "—" })}</p>
            <button type="button" className="btn btn-primary btn-sm" onClick={save}>{t("Enregistrer")}</button>{" "}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEdit(null)}>{t("Annuler")}</button>
            {error && <p className="error small">{t(error)}</p>}
          </td></tr>
        ) : (
          <tr key={b.id}>
            <td><bdi dir="auto">{b.title || t("Lot n° {{n}}", { n: b.id })}</bdi>{b.note && <small className="muted hpg-note"><bdi dir="auto">{b.note}</bdi></small>}</td>
            <td>{b.origin ? t(b.origin) : "—"}</td><td><bdi dir="auto">{b.project || "—"}</bdi></td>
            <td>{b.tags.map(g => <span key={g} className="hpg-tag"><bdi dir="auto">{g}</bdi></span>)}</td>
            <td className="num">{b.kits.toLocaleString(loc)}</td>
            <td className="small">{new Date(b.at).toLocaleDateString(loc)} · <bdi>{b.by}</bdi></td>
            <td className="nowrap">
              <button type="button" className="link-btn" onClick={() => onFilter(b.id)}>{t("Voir ses kits")}</button>{" · "}
              <button type="button" className="link-btn" onClick={() => setEdit({ id: b.id, title: b.title || "", origin: b.origin || "", project: b.project || "", tags: b.tags.join(", "), note: b.note || "" })}>✎ {t("Modifier")}</button>
            </td>
          </tr>))}</tbody>
      </table>
    </section>);
}

/** V0.8.111 synthesis by panel (rows of the other filters): kits with a complete panel (this one or larger), kits whose
 *  largest complete panel it is, the markers (and values: multi-copy markers count once per copy) — and the markers it adds */
function Panels({ panels, current, onPick }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useFold("hpg.fold.panels");
  const loc = locale();
  const n = x => Number(x || 0).toLocaleString(loc);
  const std = panels.filter(p => p.panel), none = panels.find(p => !p.panel);
  return (
    <section className="card hpg-panels">
      <div className="hpg-panels-head">
        <button type="button" className="link-btn hpg-fold" aria-expanded={shown} onClick={() => setShown(!shown)}>{shown ? "▾" : "▸"} <strong>{t("Synthèse par panel")}</strong></button>
        <small className="muted">{t("{{n}} kit(s) avec ces filtres", { n: n(none?.complete) })}</small>
        {!shown && <small className="muted hpg-fold-sum">{std.map(p => <bdi key={p.panel} dir="ltr">{p.panel} : {n(p.complete)}</bdi>)}</small>}
        {shown && <button type="button" className="link-btn small" aria-expanded={open} onClick={() => setOpen(v => !v)}>{open ? t("Masquer les marqueurs") : t("Afficher les marqueurs de chaque panel")}</button>}
      </div>
      {shown && <>
      <table className="hpg-lot-table hpg-panel-table">
        <thead><tr><th>{t("Panel")}</th><th title={t("Kits qui ont tous les marqueurs de ce panel (et des panels plus petits)")}>{t("Complet")}</th>
          <th title={t("Kits dont c’est le plus grand panel complet")}>{t("Plus grand panel complet")}</th><th>{t("Marqueurs")}</th></tr></thead>
        <tbody>
          {std.map(p => {
            const v = p.panel.slice(2);
            return (<tr key={p.panel} className={current === v ? "active" : undefined}>
              <td><button type="button" className="link-btn" onClick={() => onPick(current === v ? "" : v)} title={t("Filtrer : panel {{p}} complet", { p: p.panel })}><bdi dir="ltr">{p.panel}</bdi></button></td>
              <td className="num">{n(p.complete)}</td><td className="num">{n(p.largest)}</td>
              <td className="small">{t("{{m}} marqueurs, {{v}} valeurs", { m: p.markers, v: p.values })}
                {open && <div className="hpg-mk" dir="ltr">{p.own.map(m => <span key={m.name} className="hpg-tag">{m.name}{m.copies > 1 && <small> ×{m.copies}</small>}</span>)}</div>}</td>
            </tr>);
          })}
          {none?.largest > 0 && <tr><td className="muted">{t("Moins que Y-12")}</td><td /><td className="num">{n(none.largest)}</td><td /></tr>}
        </tbody>
      </table>
      {open && <p className="muted small">{t("Chaque panel comprend aussi les marqueurs des panels plus petits ; « ×2 » : marqueur à plusieurs copies (DYS385 a/b…), qui compte pour une valeur par copie.")}</p>}
      </>}
    </section>);
}

/** A section folded or not, remembered in this browser (open by default) */
function useFold(key) {
  const [shown, setShownRaw] = useState(() => localStorage.getItem(key) !== "0");
  const setShown = v => { setShownRaw(v); try { localStorage.setItem(key, v ? "1" : "0"); } catch { /* private mode */ } };
  return [shown, setShown];
}

/** V0.8.111 synthesis by project (import batches): distinct kits, batches, origins, first and last import; click = filter */
function Projects({ rows, current, onPick }) {
  const { t } = useTranslation();
  const [shown, setShown] = useFold("hpg.fold.projects");
  const loc = locale();
  const n = x => Number(x || 0).toLocaleString(loc);
  const day = x => (x ? new Date(x).toLocaleDateString(loc) : "");
  return (
    <section className="card hpg-panels hpg-projects">
      <div className="hpg-panels-head">
        <button type="button" className="link-btn hpg-fold" aria-expanded={shown} onClick={() => setShown(!shown)}>{shown ? "▾" : "▸"} <strong>{t("Synthèse par projet")}</strong></button>
        <small className="muted">{t("{{n}} projet(s)", { n: rows.filter(r => r.project).length })}</small>
      </div>
      {shown && <table className="hpg-lot-table hpg-panel-table">
        <thead><tr><th>{t("Projet")}</th><th>{t("Kits")}</th><th>{t("Lots d’import")}</th><th>{t("Origine des données")}</th><th>{t("Date d’import")}</th></tr></thead>
        <tbody>{rows.map(r => (
          <tr key={r.project || ""} className={r.project && current === r.project ? "active" : undefined}>
            <td>{r.project ? <button type="button" className="link-btn" onClick={() => onPick(current === r.project ? "" : r.project)} title={t("Filtrer sur ce projet")}><bdi dir="auto">{r.project}</bdi></button>
              : <span className="muted">{t("Sans projet")}</span>}</td>
            <td className="num">{n(r.kits)}</td><td className="num">{n(r.lots)}</td>
            <td className="small">{(r.origins || []).map(o => t(o)).join(", ") || "—"}</td>
            <td className="small">{day(r.first)}{day(r.last) !== day(r.first) && ` → ${day(r.last)}`}</td>
          </tr>))}</tbody>
      </table>}
    </section>);
}

/** V0.8.112 persons of the same paternal line as the tested man (links to the family tree); administrator: add / remove */
function Kin({ x, admin, onChanged }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [found, setFound] = useState([]);
  const [error, setError] = useState("");
  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return; }
    const h = setTimeout(() => api(`/api/admin/tree/persons-search?gender=M&q=${encodeURIComponent(q.trim())}`).then(r => setFound(r.persons.slice(0, 8))).catch(() => {}), 250);
    return () => clearTimeout(h);
  }, [q]);
  const run = async f => { setError(""); try { await f(); setOpen(false); setQ(""); onChanged(); } catch (e) { setError(e.message); } };
  const label = p => [p.nameLat || p.nameAr, (p.fatherLat || p.fatherAr) && `ben ${p.fatherLat || p.fatherAr}`, p.familyLat || p.familyAr].filter(Boolean).join(" ");
  return (
    <span className="hpg-kin">
      {x.kin.map(k => (
        <span key={k.id} className="hpg-kin-one">
          {k.tree ? <Link className="link" to={`/tree?f=${encodeURIComponent(k.tree)}&p=${k.id}`} reloadDocument><bdi dir="auto">{personName(k)}</bdi></Link> : <bdi dir="auto">{personName(k)}</bdi>}
          {k.birthYear && <small className="muted"> ({k.birthYear})</small>} <small className="muted">· {t("même lignée paternelle")}</small>
          {admin && <button type="button" className="link-btn danger" onClick={() => run(() => api(`/api/phylo/members/${x.id}/kin/${k.id}`, { method: "DELETE" }))}
            aria-label={t("Retirer cette personne de même lignée")} title={t("Retirer cette personne de même lignée")}>✕</button>}
        </span>))}
      {admin && !open && <button type="button" className="link-btn" onClick={() => setOpen(true)} title={t("Relier une autre personne de la même lignée paternelle (frère, cousin, ancêtre…)")}>＋ {t("Même lignée")}</button>}
      {admin && open && <span className="hp-link">
        <input autoFocus dir="auto" value={q} onChange={e => setQ(e.target.value)} placeholder={t("Chercher une personne…")} aria-label={t("Personne de la même lignée paternelle")} />
        <button type="button" className="link-btn" onClick={() => { setOpen(false); setQ(""); }} aria-label={t("Annuler")}>✕</button>
        {found.length > 0 && <span className="hp-found">{found.map(p => (
          <button type="button" key={p.id} className="link-btn" onClick={() => run(() => api(`/api/phylo/members/${x.id}/kin`, { method: "POST", body: { personId: p.id } }))}>
            <bdi dir="auto">{label(p)}</bdi>{p.birthYear && <span className="muted"> ({p.birthYear})</span>}</button>))}</span>}
        {q.trim().length >= 2 && !found.length && <small className="muted"> {t("Aucun résultat.")}</small>}
      </span>}
      {error && <small className="error"> {t(error)}</small>}
    </span>);
}

/** V0.8.113 where the written haplogroup puts the kit in the Y-SNP tree: « ≥ branch » (at least there: the test may not
 *  have been refined), above the root, not recognised; ⚠ when it contradicts the branch the kit is placed on; « compatible »
 *  when the kit only may belong to the searched branch */
function Position({ x }) {
  const { t } = useTranslation();
  return (<>
    {x.posKind === "declared" && <> <Link className="link hpg-pos" to={`/ysnp/${encodeURIComponent(x.tree)}?n=${x.posId}`}
      title={t("Haplogroupe déclaré : au moins cette branche (le test n’a peut-être pas été affiné)")}>≥ <bdi dir="ltr">{x.posName}</bdi></Link></>}
    {x.posKind === "upstream" && <> <small className="hp-origin hpg-pos-up" title={t("Haplogroupe de la chaîne des ancêtres, au-dessus de la racine de l’arbre")}>↑ {t("au-dessus de la racine")}</small></>}
    {x.posKind === "unknown" && <> <small className="hp-origin hpg-pos-unk" title={t("Haplogroupe introuvable dans l’arbre et dans la chaîne des ancêtres : choisissez sa branche dans « Positions des haplogroupes »")}>? {t("non reconnu")}</small></>}
    {x.conflict && <> <small className="hp-origin hpg-pos-conf" title={t("L’haplogroupe déclaré ({{h}}) n’est ni au-dessus ni en dessous de la branche où le kit est placé", { h: x.declaredBranch || x.declared })}>⚠ {t("incohérent")}</small></>}
    {x.compat && <> <small className="hp-origin hpg-pos-compat" title={t("Haplogroupe moins précis : ce kit peut appartenir à la branche cherchée sans que ce soit prouvé")}>{t("compatible, non affiné")}</small></>}
  </>);
}

const MK_OPS = [["eq", "="], ["ne", "≠"], ["rg", "entre"], ["has", "présent"], ["no", "absent"]];   // i18n: entre, présent, absent
const parseMk = v => String(v || "").split(";").filter(Boolean).map(p => { const [marker, op = "eq", value = ""] = p.split(":"); const [min = "", max = ""] = op === "rg" ? value.split("..") : []; return { marker, op, value: op === "rg" ? "" : value, min, max }; });
const mkOf = rows => rows.filter(r => r.marker && (["has", "no"].includes(r.op) || (r.op === "rg" ? r.min !== "" && r.max !== "" : r.value.trim() !== "")))
  .map(r => r.op === "rg" ? `${r.marker}:rg:${r.min}..${r.max}` : ["has", "no"].includes(r.op) ? `${r.marker}:${r.op}` : `${r.marker}:${r.op}:${r.value.trim()}`).join(";");

/** V0.8.113 search by marker values: conditions all together (and); « 11-14 » for a marker with several copies */
function Markers({ value, names, onApply }) {
  const { t } = useTranslation();
  const [rows, setRows] = useState(() => parseMk(value));
  useEffect(() => { setRows(parseMk(value)); }, [value]);
  const put = (i, k, v) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const add = () => setRows(rs => [...rs, { marker: names[0] || "", op: "eq", value: "", min: "", max: "" }]);
  return (
    <section className="hpg-mk card-lite">
      <p className="small muted">{t("Les kits qui remplissent toutes ces conditions. Pour un marqueur à plusieurs copies, écrivez les valeurs avec un tiret (11-14) ; « entre » ne vaut que pour un marqueur à une seule copie.")}</p>
      {rows.map((r, i) => (
        <div key={i} className="hpg-mk-row">
          <select value={r.marker} onChange={e => put(i, "marker", e.target.value)} aria-label={t("Marqueur")}>
            {[...new Set([r.marker, ...names])].filter(Boolean).map(m => <option key={m} value={m}>{m}</option>)}</select>
          <select value={r.op} onChange={e => put(i, "op", e.target.value)} aria-label={t("Condition")}>
            {MK_OPS.map(([o, l]) => <option key={o} value={o}>{t(l)}</option>)}</select>
          {r.op === "rg" ? <><input className="hpg-mk-v" dir="ltr" inputMode="decimal" value={r.min} onChange={e => put(i, "min", e.target.value)} aria-label={t("Minimum")} placeholder="min" />
            <span>–</span><input className="hpg-mk-v" dir="ltr" inputMode="decimal" value={r.max} onChange={e => put(i, "max", e.target.value)} aria-label={t("Maximum")} placeholder="max" /></>
            : !["has", "no"].includes(r.op) && <input className="hpg-mk-v" dir="ltr" value={r.value} onChange={e => put(i, "value", e.target.value)} aria-label={t("Valeur")} placeholder="13" />}
          <button type="button" className="link-btn danger" onClick={() => setRows(rs => rs.filter((_, j) => j !== i))} aria-label={t("Retirer cette condition")} title={t("Retirer cette condition")}>✕</button>
        </div>))}
      <div className="actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={add} disabled={rows.length >= 40}>＋ {t("Condition")}</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => onApply(mkOf(rows))}>{t("Appliquer")}</button>
        {value && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setRows([]); onApply(""); }}>↺ {t("Effacer les conditions")}</button>}
      </div>
    </section>);
}

const HOW = { alias: "alias choisi", name: "nom de branche", snp: "SNP ou synonyme", chain: "chaîne des ancêtres" };   // i18n
const KIND = { node: "Placés dans l’arbre (au moins cette branche)", upstream: "Au-dessus de la racine", unknown: "Non reconnus" };   // i18n

/** V0.8.113 « 📍 Positions des haplogroupes »: the chain of ancestors of a tree (administrator), how the written
 *  haplogroups were resolved (counts) and the unknown ones, each given a branch in one click (alias, as « à classer ») */
function Positions({ trees, current, onChanged }) {
  const { t } = useTranslation();
  const [slug, setSlug] = useState(current || trees[0].slug);
  const [p, setP] = useState(null);
  const [chain, setChain] = useState("");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    api(`/api/phylo/haplotypes/positions?tree=${encodeURIComponent(slug)}`).then(r => { if (live) { setP(r); setChain(r.ancestors.join(" > ")); setError(""); } }).catch(e => live && setError(e.message));
    return () => { live = false; };
  }, [slug, n]);
  const saveChain = async () => {
    setError(""); setMsg("");
    try { await api(`/api/phylo/trees/${encodeURIComponent(slug)}/ancestors`, { method: "PATCH", body: { ancestors: chain } }); setMsg(t("Chaîne des ancêtres enregistrée.")); setN(k => k + 1); onChanged(); }
    catch (e) { setError(e.message); }
  };
  const num = x => Number(x || 0).toLocaleString(locale());
  return (
    <section className="hpg-posp card-lite">
      <p className="small muted">{t("Un haplogroupe importé dit que le kit est sur cette branche ou en dessous (le test n’a peut-être pas été affiné). Chaque écriture est cherchée une fois : alias choisi, nom de branche, SNP ou synonyme, puis chaîne des ancêtres au-dessus de la racine. Le filtre « Haplogroupe » trouve les kits de la branche et de ses sous-branches ; « Inclure les moins précis » y ajoute ceux dont l’haplogroupe est plus haut.")}</p>
      {trees.length > 1 && <select value={slug} onChange={e => setSlug(e.target.value)} aria-label={t("Arbre Y-SNP")}>{trees.map(x => <option key={x.slug} value={x.slug}>{x.name || x.slug}</option>)}</select>}
      {error && <p className="error">{t(error)}</p>}
      {p && <>
        <label className="hpg-chain">{t("Chaîne des ancêtres au-dessus de la racine {{r}}, du plus ancien au parent de la racine", { r: p.root })}
          <textarea dir="ltr" rows={2} value={chain} readOnly={!p.admin} onChange={e => setChain(e.target.value)} placeholder={`J-M172 > … > ${p.upstream || "…"}`} /></label>
        {p.admin && <div className="actions"><button type="button" className="btn btn-primary btn-sm" onClick={saveChain}>{t("Enregistrer la chaîne")}</button>{msg && <span className="small ok">{msg}</span>}</div>}
        {p.upstream && <p className="small muted">{t("Parent de la racine d’après la source de l’arbre : {{u}}", { u: p.upstream })}</p>}
        <table className="hpg-pos-kinds small"><thead><tr><th>{t("Résultat")}</th><th>{t("Trouvé par")}</th><th>{t("Écritures")}</th><th>{t("Kits")}</th></tr></thead>
          <tbody>{p.kinds.map(k => <tr key={k.kind + k.how}><td>{t(KIND[k.kind])}</td><td>{k.how ? t(HOW[k.how]) : "—"}</td><td className="num">{num(k.writings)}</td><td className="num">{num(k.kits)}</td></tr>)}
            {p.none > 0 && <tr><td>{t("Sans haplogroupe écrit, non placés")}</td><td>—</td><td /><td className="num">{num(p.none)}</td></tr>}</tbody></table>
        {p.unknown.length > 0 && <>
          <h3 className="small">{t("Haplogroupes non reconnus ({{n}})", { n: num(p.unknown.length) })}</h3>
          <ul className="plain hpg-unk">{p.unknown.map(u => <UnknownRow key={u.haplo} u={u} slug={slug} onDone={() => { setN(k => k + 1); onChanged(); }} />)}</ul>
        </>}
      </>}
    </section>);
}

function UnknownRow({ u, slug, onDone }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [found, setFound] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open || !q.trim()) { setFound(null); return; }
    const h = setTimeout(() => api(`/api/phylo/haplotypes/branches?tree=${encodeURIComponent(slug)}&q=${encodeURIComponent(q.trim())}`).then(r => setFound(r.branches)).catch(e => setError(e.message)), 250);
    return () => clearTimeout(h);
  }, [q, open, slug]);
  const save = async nodeId => {
    setError("");
    try { await api(`/api/phylo/trees/${encodeURIComponent(slug)}/haplo-alias`, { method: "POST", body: { haplo: u.haplo, nodeId } }); onDone(); }
    catch (e) { setError(e.message); }
  };
  return (
    <li><bdi dir="ltr">{u.haplo}</bdi> <small className="muted">({t("{{n}} kit(s)", { n: u.n })})</small>{" "}
      {!open && <button type="button" className="link-btn" onClick={() => setOpen(true)} title={t("Dire à quelle branche correspond cette écriture (retenu pour les prochains imports)")}>{t("Choisir la branche")}</button>}
      {open && <span className="hp-link">
        <input autoFocus dir="ltr" value={q} onChange={e => setQ(e.target.value)} placeholder={t("Branche ou SNP…")} aria-label={t("Branche ou SNP")} />
        <button type="button" className="link-btn" onClick={() => { setOpen(false); setQ(""); }} aria-label={t("Annuler")}>✕</button>
        {found && (found.length ? <span className="hp-found">{found.map(b => <button type="button" key={b.id} className="link-btn" onClick={() => save(b.id)}>
          <bdi dir="ltr">{b.name}</bdi>{b.snp && <small className="muted"> ({t("SNP {{s}}", { s: b.snp })})</small>}</button>)}</span>
          : <small className="muted"> {t("Aucune branche ni SNP de ce nom dans cet arbre")}</small>)}
      </span>}
      {error && <small className="error"> {t(error)}</small>}
    </li>);
}
