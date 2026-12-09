import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import "maplibre-gl/dist/maplibre-gl.css";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { loadJson, saveJson } from "../../lib/viewstate.js";
import { countryName } from "../../lib/countries.js";
import { memberName, membersUnder } from "./Members.jsx";
import { HelpLink } from "../help/Help.jsx";

// V0.8.9 — map of a Y-SNP tree (lot Y4): members of the selected branch (and its sub-branches) at their town — the
// exact point for the administrator only — and the places of the published stories. The server only sends the
// members this account may see. Background: OpenStreetMap raster tiles (attribution required); MapLibre is loaded
// with this view only. Colours: the 3 sub-branches with the most members (validated categorical slots, all-pairs
// safe on the light map), the rest grey « autres »; identity is also given by the legend and the list of places.
const COLORS = ["#257de0", "#f47230", "#00b894"], OTHER = "#7d8590";
const OSM = {
  version: 8,
  sources: { osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>' } },
  layers: [{ id: "osm", type: "raster", source: "osm" }],
};
const key = (lng, lat) => `${lng.toFixed(4)},${lat.toFixed(4)}`;
const placeOf = m => m.placeName || m.placeNameAr || m.place || "";
const tribeOf = m => m.tribeLat || m.tribeAr || m.tribe || "";

// V0.8.11 — pub: the data of a PUBLIC shared map ({ places: [{ nodeId, name, lat, lng, n }], stories }): members are only
// counts by branch and town (visibility « public »), no name. The display (filters, zoom, position) is remembered under
// ysnp.map.<slug>, so a shared link opens the map exactly as it was shared.
export default function PhyloMap({ tree, sel, onSelect, slug, admin, pub = null }) {
  const { t, i18n } = useTranslation();
  const loc = locale();
  const KEY = `ysnp.map.${slug}`;
  const saved = useRef(loadJson(KEY) || {}).current;
  const box = useRef(null), mapRef = useRef(null), labels = useRef([]), data = useRef({ places: new Map() });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [stories, setStories] = useState([]);
  const [showMembers, setShowMembers] = useState(saved.members ?? true);
  const [showStories, setShowStories] = useState(saved.stories ?? true);
  const [allStories, setAllStories] = useState(saved.allStories ?? false);
  const [tribe, setTribe] = useState(saved.tribe || "");
  const [country, setCountry] = useState(saved.country || "");
  const [from, setFrom] = useState(saved.from || "");
  const [to, setTo] = useState(saved.to || "");
  const [picked, setPicked] = useState(null);
  const cam = useRef(saved.center ? { center: saved.center, zoom: saved.zoom } : null);
  const focus = sel != null && tree.byId.has(sel) ? tree.byId.get(sel) : tree.root;
  const keepCam = useRef(cam.current ? focus.id : null);   // the remembered position wins until another branch is chosen
  const live = useRef({});
  live.current = { members: showMembers, stories: showStories, allStories, tribe, country, from, to };
  const remember = () => saveJson(KEY, { ...live.current, ...(cam.current || {}) });   // also called by the map (moveend): reads the live values
  useEffect(remember, [showMembers, showStories, allStories, tribe, country, from, to]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (pub) { setStories(pub.stories || []); return; }
    api(`/api/phylo/trees/${encodeURIComponent(slug)}/map-stories`).then(d => setStories(d.stories)).catch(() => {});
  }, [slug, pub]);

  const ids = useMemo(() => { const s = new Set(); const st = [focus]; while (st.length) { const n = st.pop(); s.add(n.id); st.push(...n.children); } return s; }, [focus]);
  const groupOf = b => { let g = b; while (g.id !== focus.id && g.parentId !== focus.id) g = tree.byId.get(g.parentId) || focus; return g; };
  // members of the branch, their group (sub-branch of the focus they belong to) and their point; public: counts per town
  const all = useMemo(() => (pub
    ? (pub.places || []).filter(x => ids.has(x.nodeId)).map(x => {
      const b = tree.byId.get(x.nodeId);
      return { id: `${x.nodeId}-${x.placeId}`, agg: true, count: x.n, branch: b, group: groupOf(b), pt: [x.lng, x.lat], country: x.country, placeName: x.name, placeNameAr: x.nameAr };
    })
    : membersUnder(focus, true).map(m => {
      const exact = admin && m.lat != null && m.lng != null;
      const pt = exact ? [m.lng, m.lat] : m.cityLng != null && m.cityLat != null ? [m.cityLng, m.cityLat] : null;
      return { ...m, group: groupOf(m.branch), pt, exact };
    })), [focus, tree, admin, pub, ids]);   // eslint-disable-line react-hooks/exhaustive-deps
  const cnt = m => m.count || 1;
  const sum = list => list.reduce((a, m) => a + cnt(m), 0);
  const members = all.filter(m => (!tribe || tribeOf(m) === tribe) && (!country || m.country === country));
  const groups = useMemo(() => {
    const c = new Map();
    for (const m of all) if (m.pt) c.set(m.group.id, { node: m.group, n: (c.get(m.group.id)?.n || 0) + cnt(m) });
    const list = [...c.values()].sort((a, b) => b.n - a.n || a.node.name.localeCompare(b.node.name));
    return new Map(list.map((x, i) => [x.node.id, { ...x, color: i < COLORS.length ? COLORS[i] : OTHER }]));
  }, [all]);
  const colorOf = m => groups.get(m.group.id)?.color || OTHER;
  const shownStories = stories.filter(s => (allStories || s.branches.some(b => ids.has(b)))
    && (!from || (s.periodTo ?? s.periodFrom ?? Infinity) >= Number(from)) && (!to || (s.periodFrom ?? s.periodTo ?? -Infinity) <= Number(to)));

  // one feature per location: members (count, colour of the most frequent group) and stories
  const places = useMemo(() => {
    const at = new Map();
    const get = (lng, lat, name) => { const k = key(lng, lat); if (!at.has(k)) at.set(k, { key: k, lng, lat, name, members: [], stories: [] }); return at.get(k); };
    if (showMembers) for (const m of members) if (m.pt) get(m.pt[0], m.pt[1], placeOf(m) || (m.country ? countryName(m.country, loc) : "")).members.push(m);
    if (showStories) for (const s of shownStories) for (const p of s.places) { const x = get(p.lng, p.lat, p.name || p.nameAr); if (!x.name) x.name = p.name || p.nameAr; x.stories.push(s); }
    return at;
  }, [members, shownStories, showMembers, showStories, loc]);   // eslint-disable-line react-hooks/exhaustive-deps
  const geo = useMemo(() => ({
    type: "FeatureCollection",
    features: [...places.values()].map(p => {
      const c = new Map(); for (const m of p.members) c.set(colorOf(m), (c.get(colorOf(m)) || 0) + cnt(m));
      const color = [...c].sort((a, b) => b[1] - a[1])[0]?.[0] || "#ffffff";
      return { type: "Feature", geometry: { type: "Point", coordinates: [p.lng, p.lat] },
        properties: { key: p.key, n: sum(p.members), s: p.stories.length, color, mixed: c.size > 1 ? 1 : 0 } };
    }),
  }), [places, groups]);   // eslint-disable-line react-hooks/exhaustive-deps
  data.current.places = places;

  // the map itself (MapLibre loaded with this view only)
  useEffect(() => {
    let map, live = true;
    import("maplibre-gl").then(({ default: maplibregl }) => {
      if (!live || !box.current) return;
      map = new maplibregl.Map({ container: box.current, style: OSM, center: cam.current?.center || [10.6, 35.7], zoom: cam.current?.zoom ?? 4, attributionControl: { compact: true }, dragRotate: false });
      map.touchZoomRotate.disableRotation();
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      mapRef.current = { map, maplibregl };
      map.on("load", () => {
        map.addSource("places", { type: "geojson", data: { type: "FeatureCollection", features: [] }, cluster: true, clusterRadius: 42, clusterMaxZoom: 11,
          clusterProperties: { n: ["+", ["get", "n"]], s: ["+", ["get", "s"]] } });
        map.addLayer({ id: "clusters", type: "circle", source: "places", filter: ["has", "point_count"],
          paint: { "circle-color": "#0b6e64", "circle-opacity": .9, "circle-stroke-color": "#ffffff", "circle-stroke-width": 2,
                   "circle-radius": ["step", ["+", ["get", "n"], ["get", "s"]], 14, 5, 18, 20, 24, 100, 30] } });
        map.addLayer({ id: "stories", type: "circle", source: "places", filter: ["all", ["!", ["has", "point_count"]], [">", ["get", "s"], 0]],
          paint: { "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": "#b8860b", "circle-stroke-width": 3,
                   "circle-radius": ["case", [">", ["get", "n"], 0], ["+", 12, ["min", 10, ["get", "n"]]], 9] } });
        map.addLayer({ id: "members", type: "circle", source: "places", filter: ["all", ["!", ["has", "point_count"]], [">", ["get", "n"], 0]],
          paint: { "circle-color": ["get", "color"], "circle-stroke-color": "#ffffff", "circle-stroke-width": 2,
                   "circle-radius": ["+", 6, ["min", 8, ["get", "n"]]] } });
        const pick = e => { const f = e.features?.[0]; if (f) setPicked(f.properties.key); };
        for (const l of ["members", "stories"]) { map.on("click", l, pick); map.on("mouseenter", l, () => { map.getCanvas().style.cursor = "pointer"; }); map.on("mouseleave", l, () => { map.getCanvas().style.cursor = ""; }); }
        map.on("click", "clusters", async e => {
          const f = e.features[0];
          const z = await map.getSource("places").getClusterExpansionZoom(f.properties.cluster_id);
          map.easeTo({ center: f.geometry.coordinates, zoom: z + .2 });
        });
        map.on("mouseenter", "clusters", () => { map.getCanvas().style.cursor = "pointer"; });
        map.on("mouseleave", "clusters", () => { map.getCanvas().style.cursor = ""; });
        // counts written on clusters and on places with several members (HTML labels: no font server needed)
        const draw = () => {
          for (const l of labels.current) l.remove();
          labels.current = [];
          for (const f of map.queryRenderedFeatures({ layers: ["clusters", "members"] })) {
            const n = f.properties.n + (f.properties.point_count ? f.properties.s : 0);
            if (!f.properties.point_count && f.properties.n < 2) continue;
            const el = document.createElement("span"); el.className = "ph-map-n"; el.textContent = n;
            labels.current.push(new maplibregl.Marker({ element: el }).setLngLat(f.geometry.coordinates).addTo(map));
          }
        };
        map.on("moveend", () => { const c = map.getCenter(); cam.current = { center: [+c.lng.toFixed(5), +c.lat.toFixed(5)], zoom: +map.getZoom().toFixed(2) }; remember(); });
        map.on("idle", draw); map.on("movestart", () => { for (const l of labels.current) l.remove(); labels.current = []; });
        setReady(true);
      });
    }).catch(e => setError(e.message));
    return () => { live = false; for (const l of labels.current) l.remove(); labels.current = []; map?.remove(); mapRef.current = null; };
  }, []);

  // data → map, and zoom on what is shown when the branch changes
  const fitted = useRef(null);
  useEffect(() => {
    const m = mapRef.current?.map;
    if (!ready || !m) return;
    m.getSource("places").setData(geo);
    const pts = geo.features.map(f => f.geometry.coordinates);
    const sig = `${focus.id}|${pts.length}`;
    if (keepCam.current === focus.id) fitted.current = sig;                  // opened as it was left (or shared)
    else keepCam.current = null;
    if (pts.length && fitted.current !== sig) {
      fitted.current = sig;
      const b = new mapRef.current.maplibregl.LngLatBounds(pts[0], pts[0]);
      for (const p of pts) b.extend(p);
      m.fitBounds(b, { padding: 50, maxZoom: 9, duration: 0 });
    }
  }, [geo, ready, focus.id]);
  // the size of the box changes (height handle, full screen)
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(() => mapRef.current?.map.resize()); ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => setPicked(null), [focus.id]);

  const noPlace = pub ? 0 : all.filter(m => !m.pt).length;
  const uniq = f => [...new Set(all.map(f).filter(Boolean))].sort();
  const p = picked && places.get(picked);
  const zoomTo = x => { setPicked(x.key); mapRef.current?.map.easeTo({ center: [x.lng, x.lat], zoom: Math.max(mapRef.current.map.getZoom(), 9) }); };
  return (
    <div className="ph-map-wrap">
      <div className="ph-map-bar">
        <strong><bdi dir="ltr">{focus.name}</bdi></strong>
        <span className="muted small">{t(pub ? "{{n}} membre(s) visibles (public, regroupés par ville)" : "{{n}} membre(s) visibles", { n: sum(all) })}{noPlace > 0 && ` · ${t("{{n}} sans lieu", { n: noPlace })}`}</span>
        <HelpLink topic="ysnp-carte" section={0} />
      </div>
      <div className="jr-filters ph-map-filters">
        <label className="check small"><input type="checkbox" checked={showMembers} onChange={e => setShowMembers(e.target.checked)} /> {t("Membres")}</label>
        <label className="check small"><input type="checkbox" checked={showStories} onChange={e => setShowStories(e.target.checked)} /> {t("Récits")}</label>
        {showStories && <label className="check small"><input type="checkbox" checked={allStories} onChange={e => setAllStories(e.target.checked)} /> {t("Tous les récits (pas seulement ceux de ces branches)")}</label>}
        {uniq(tribeOf).length > 0 && <select value={tribe} onChange={e => setTribe(e.target.value)} aria-label={t("Tribu")}><option value="">{t("Toutes les tribus")}</option>{uniq(tribeOf).map(x => <option key={x} value={x}>{x}</option>)}</select>}
        {uniq(m => m.country).length > 0 && <select value={country} onChange={e => setCountry(e.target.value)} aria-label={t("Pays")}><option value="">{t("Tous les pays")}</option>{uniq(m => m.country).map(c => <option key={c} value={c}>{countryName(c, loc)}</option>)}</select>}
        {showStories && <span className="ph-map-period small">{t("Période des récits")}
          <input type="number" value={from} onChange={e => setFrom(e.target.value)} placeholder={t("de")} aria-label={t("de (année)")} dir="ltr" />
          <input type="number" value={to} onChange={e => setTo(e.target.value)} placeholder={t("à")} aria-label={t("à (année)")} dir="ltr" /></span>}
      </div>
      {error ? <p className="error">{error}</p> : <div ref={box} className="viz ph-map" dir="ltr" role="region" aria-label={t("Carte")} />}
      <ul className="plain ph-map-legend small">
        {[...groups.values()].filter(g => g.color !== OTHER).map(g => (
          <li key={g.node.id}><span className="ph-map-dot" style={{ background: g.color }} /><button type="button" className="link-btn" onClick={() => onSelect(g.node.id)}><bdi dir="ltr">{g.node.id === focus.id ? `${g.node.name} (${t("cette branche")})` : g.node.name}</bdi></button> <span className="muted">{g.n}</span></li>))}
        {[...groups.values()].some(g => g.color === OTHER) && <li><span className="ph-map-dot" style={{ background: OTHER }} />{t("Autres sous-branches")} <span className="muted">{[...groups.values()].filter(g => g.color === OTHER).reduce((a, g) => a + g.n, 0)}</span></li>}
        {showStories && shownStories.length > 0 && <li><span className="ph-map-dot ring" />{t("Lieu d’un récit")} <span className="muted">{shownStories.length}</span></li>}
        <li><span className="ph-map-dot cl" />{t("Regroupement (cliquer pour zoomer)")}</li>
      </ul>
      {admin && <p className="muted small">{t("Les points exacts ne sont visibles que par vous ; les autres comptes voient la ville.")}</p>}
      {p && (
        <div className="card ph-map-pick" dir={i18n.dir()}>
          <div className="jr-head"><h3><bdi>{p.name || "—"}</bdi></h3><button type="button" className="help-close" onClick={() => setPicked(null)} aria-label={t("Fermer")}>✕</button></div>
          {p.members.length > 0 && <ul className="plain small">{p.members.map(m => (
            <li key={m.id}><span className="ph-map-dot" style={{ background: colorOf(m) }} />{m.agg ? t("{{n}} membre(s)", { n: m.count }) : <bdi>{memberName(m)}</bdi>} · <button type="button" className="link-btn" onClick={() => onSelect(m.branch.id)}><bdi dir="ltr">{m.branch.name}</bdi></button>
              {tribeOf(m) && <span className="muted"> · <bdi>{tribeOf(m)}</bdi></span>}{m.exact && <span className="muted"> · 📍 {t("point exact")}</span>}</li>))}</ul>}
          {p.stories.length > 0 && <ul className="plain small">{p.stories.map(s => (
            <li key={s.id}>📖 {pub ? <bdi>{s.title}</bdi> : <Link to={`/library/stories/${s.id}`}><bdi>{s.title}</bdi></Link>}{(s.periodFrom != null || s.periodTo != null) && <span className="muted"> · {[s.periodFrom, s.periodTo].filter(x => x != null).join(" – ")}</span>}</li>))}</ul>}
        </div>
      )}
      <details className="ph-map-list small">
        <summary>{t("Liste des lieux ({{n}})", { n: places.size })}</summary>
        <ul className="plain">{[...places.values()].sort((a, b) => sum(b.members) - sum(a.members) || String(a.name).localeCompare(String(b.name))).map(x => (
          <li key={x.key}><button type="button" className="link-btn" onClick={() => zoomTo(x)}><bdi>{x.name || "—"}</bdi></button>
            <span className="muted"> · {t("{{n}} membre(s)", { n: sum(x.members) })}{x.stories.length > 0 && ` · ${t("{{n}} récit(s)", { n: x.stories.length })}`}</span></li>))}</ul>
      </details>
    </div>
  );
}
