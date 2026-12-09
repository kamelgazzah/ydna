// V0.8.12 — « Carte » menu: /map (choice of the Y-SNP tree) and /map/<tree>?branche=<haplogroup>&sous=0|1.
// The members who have a geographic position (town of the Library, exact point for the administrator) for the chosen
// haplogroup, with its sub-branches or alone; editors add a person by clicking the map, or place a member. Same rights as
// the Y-SNP page (V0.8.13 will add rights of their own). « Partager » makes a link to the Y-SNP map view (V0.8.11).
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { useModules } from "../lib/modules.js";
import { snapshot } from "../lib/viewstate.js";
import { buildTree } from "./Ysnp.jsx";
import ShareButton from "../components/ShareDialog.jsx";
import { HelpLink } from "../components/help/Help.jsx";

const PhyloMap = lazy(() => import("../components/ysnp/PhyloMap.jsx"));

export default function MapPage() {
  const { slug } = useParams();
  const { t } = useTranslation();
  const mods = useModules();
  if (slug) return <MapOf key={slug} slug={slug} />;
  if (!mods) return <div className="center muted">{t("Chargement…")}</div>;
  const trees = mods.phylo || [];
  if (trees.length === 1) return <Navigate to={`/map/${encodeURIComponent(trees[0].slug)}`} replace />;
  return (
    <section className="container page">
      <p className="kicker">{t("Carte")}</p>
      <h1>{t("Choisissez un arbre Y-SNP")}</h1>
      {trees.length ? <ul className="plain map-trees">{trees.map(x => <li key={x.slug}><Link className="btn btn-ghost" to={`/map/${encodeURIComponent(x.slug)}`}><bdi dir="ltr">{x.root}</bdi></Link></li>)}</ul>
        : <p className="card muted">{t("Aucun arbre Y-SNP ne vous est ouvert. Demandez l’accès à l’administrateur.")}</p>}
    </section>
  );
}

function MapOf({ slug }) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const load = () => api(`/api/phylo/trees/${encodeURIComponent(slug)}`).then(setData).catch(e => setError(e.message));
  useEffect(() => { load(); }, [slug]);   // eslint-disable-line react-hooks/exhaustive-deps
  const tree = useMemo(() => (data ? buildTree(data.nodes, data.tree.root) : null), [data]);
  const byName = useMemo(() => new Map(tree ? [...tree.byId.values()].map(n => [n.name.toLowerCase(), n]) : []), [tree]);
  const focus = (tree && byName.get(String(params.get("branche") || "").toLowerCase())) || tree?.root || null;
  const withKids = params.get("sous") !== "0";
  const go = (node, kids = withKids) => {
    const p = new URLSearchParams();
    if (node && node !== tree.root) p.set("branche", node.name);
    if (!kids) p.set("sous", "0");
    setParams(p, { replace: false }); setQuery("");
  };
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!tree || q.length < 2) return [];
    const out = [];
    for (const n of tree.byId.values()) {
      if (n.name.toLowerCase().includes(q)) out.push({ n, via: null });
      else { const s = n.snps.find(x => x.name.toLowerCase() === q || (x.aliases || []).some(a => a.toLowerCase() === q)); if (s) out.push({ n, via: s.name }); }
      if (out.length >= 12) break;
    }
    return out;
  }, [tree, query]);
  if (error) return <section className="container page"><p className="error">{error}</p></section>;
  if (!tree) return <div className="center muted">{t("Chargement…")}</div>;
  // the shared link opens the map view of the Y-SNP page on this branch, with this display
  const shareState = () => ({ store: { ...snapshot([], [`ysnp.map.${slug}`]), "ysnp.view": "map",
    [`ysnp.live.${slug}`]: JSON.stringify({ sel: focus.id, open: [], hidePara: false, country: null, flags: true }) } });
  return (
    <section className="container page map-page">
      <div className="map-head">
        <div>
          <p className="kicker">{t("Carte")} · <bdi dir="ltr">{data.tree.root}</bdi></p>
          <h1><bdi dir="ltr">{focus.name}</bdi><HelpLink topic="ysnp-carte" section={2} /></h1>
        </div>
        <div className="actions">
          <ShareButton kind="phylo" target={slug} getState={shareState} defaultLabel={t("{{name}} — carte des membres", { name: focus.name })}
            note={t("Carte : un lien privé montre à chaque personne connectée les membres qu’elle a le droit de voir. Un lien public (administrateur) ne montre que les membres dont la visibilité est « Public », comptés par ville et par branche, sans nom, kit, point exact ni STR, et les récits publiés sur le site public.")} />
          <Link className="btn btn-ghost btn-sm" to={`/ysnp/${encodeURIComponent(slug)}`}>{t("Ouvrir l’arbre")}</Link>
        </div>
      </div>
      <div className="tree-toolbar card map-pickbar">
        <div className="tree-search">
          <input className="search" dir="ltr" value={query} onChange={e => setQuery(e.target.value)}
                 placeholder={t("Haplogroupe : branche ou SNP (ex. J-L192, FGC30642)…")} aria-label={t("Choisir l’haplogroupe")} />
          {results.length > 0 && <ul className="tree-results">{results.map(({ n, via }) => (
            <li key={n.id}><button onClick={() => go(n)}><bdi dir="ltr">{n.name}</bdi>{via && <span className="muted small"> · SNP <bdi dir="ltr">{via}</bdi></span>}</button></li>))}</ul>}
          {query.trim().length >= 2 && !results.length && <p className="muted small ph-noresult">{t("Aucun résultat.")}</p>}
        </div>
        <label className="check small"><input type="checkbox" checked={withKids} onChange={e => go(focus, e.target.checked)} /> {t("Inclure les sous-branches")}</label>
        {focus !== tree.root && <button type="button" className="btn btn-ghost btn-sm" onClick={() => go(tree.root)}>⤒ {t("Racine")}</button>}
        {focus.parentId != null && tree.byId.get(focus.parentId) && <button type="button" className="btn btn-ghost btn-sm" onClick={() => go(tree.byId.get(focus.parentId))}>↑ <bdi dir="ltr">{tree.byId.get(focus.parentId).name}</bdi></button>}
      </div>
      <Suspense fallback={<p className="muted">…</p>}>
        <PhyloMap tree={tree} sel={focus.id} slug={slug} admin={data.admin} canEdit={data.canEdit} withKids={withKids} onReload={load}
                  onSelect={id => go(tree.byId.get(id))} />
      </Suspense>
    </section>
  );
}
