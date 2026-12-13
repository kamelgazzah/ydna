import { useEffect, useRef, useState } from "react";
import { select, partition, arc as d3arc, interpolate, zoom, zoomIdentity } from "d3";
import { toHierarchy, lines, clip, exportView, SERIES, OTHER, GOLD, SURFACE } from "../../lib/treeviz.js";
import { lineage } from "../../lib/tree.js";
import { useTranslation } from "react-i18next";

// View 2 — zoomable sunburst: the whole descendance in rings; click a branch to zoom in, the centre to go back up.
const LEVELS = 6;

export default function SunburstView({ t, family, script, selected, onSelect, focus }) {
  const { t: tt, i18n } = useTranslation();     // "t" is the tree here
  const ref = useRef(null), tip = useRef(null), api = useRef({});
  const zoomT = useRef(zoomIdentity);           // V0.8.22: wheel / pinch / buttons zoom, kept across rebuilds
  const [focusName, setFocusName] = useState("");
  const [legend, setLegend] = useState([]);
  // V0.8.16: descendants of the daughters (children of a woman of the tree, father outside it) shown or not; total at the bottom
  const [girls, setGirls] = useState(() => localStorage.getItem("tree.fan.girls") === "1");
  const [total, setTotal] = useState(0);
  // V0.8.21: the centre survives a change of option (daughters, script, language), a reload of the tree and a change of
  // view: kept per tree for the session as the path centre → root (ids), restored on the nearest one still present
  const focusKey = `tree.fan.focus.${family?.slug || ""}`;

  useEffect(() => {
    let keep = [];
    try { keep = JSON.parse(sessionStorage.getItem(focusKey) || "[]"); } catch { keep = []; }
    const size = 760, radius = size / 2, ring = radius / (LEVELS + 1);
    const root = toHierarchy(t, family, { maternal: girls, maternalAll: girls }).sum(d => (d.virtual ? 0 : 1)).sort((a, b) => b.value - a.value);
    partition().size([2 * Math.PI, root.height + 1])(root);
    root.each(d => (d.current = d));

    const svg = select(ref.current).attr("viewBox", [-radius, -radius, size, size]);
    svg.selectAll("*").remove();
    const arc = d3arc()
      .startAngle(d => d.x0).endAngle(d => d.x1)
      .padAngle(d => Math.min((d.x1 - d.x0) / 2, 0.004)).padRadius(radius / 2)
      .innerRadius(d => d.y0 * ring).outerRadius(d => Math.max(d.y0 * ring, d.y1 * ring - 1.5));

    // colours: branches of the current focus, fixed order by size (validated palette), deeper = more transparent
    let colorOf = () => OTHER;
    const recolor = p => {
      const kids = p.children || [];
      const map = new Map(kids.map((k, i) => [k, i < SERIES.length ? SERIES[i] : OTHER]));
      setLegend([
        ...kids.slice(0, SERIES.length).map((k, i) => ({ color: SERIES[i], name: k.data.masked ? "👤" : lines(k.data, script === "both" ? "ar" : script)[0], n: k.value })),
        ...(kids.length > SERIES.length ? [{ color: OTHER, name: tt("Autres ({{n}})", { n: kids.length - SERIES.length }), n: kids.slice(SERIES.length).reduce((s, k) => s + k.value, 0) }] : []),
      ]);
      colorOf = d => {
        let n = d;
        while (n.parent && n.parent !== p) n = n.parent;
        return map.get(n) || OTHER;
      };
    };
    recolor(root);
    const visible = d => d.y1 <= LEVELS + 1 && d.y0 >= 1 && d.x1 > d.x0;
    const labelVisible = d => d.y1 <= LEVELS + 1 && d.y0 >= 1 && (d.y1 - d.y0) * (d.x1 - d.x0) > 0.045;
    const labelTransform = d => {
      const x = (((d.x0 + d.x1) / 2) * 180) / Math.PI, y = ((d.y0 + d.y1) / 2) * ring;
      return `rotate(${x - 90}) translate(${y},0) rotate(${x < 180 ? 0 : 180})`;
    };
    const opacity = (d, p) => (visible(d.current) ? (d.data.masked ? 0.28 : Math.max(0.35, 0.95 - (d.depth - p.depth - 1) * 0.11)) : 0);

    // V0.8.22: pan & zoom of the whole drawing (wheel, pinch, drag, − / 100 % / + buttons); double click left to the arcs
    const zg = svg.append("g").attr("data-zoom", "");
    const z = zoom().scaleExtent([0.5, 8]).on("zoom", e => { zg.attr("transform", e.transform); zoomT.current = e.transform; });
    svg.call(z).on("dblclick.zoom", null);
    svg.call(z.transform, zoomT.current);
    const g = zg.append("g");
    const path = g.append("g").selectAll("path").data(root.descendants().slice(1)).join("path")
      .attr("fill", d => (d.data.masked ? "#56677a" : colorOf(d)))
      .attr("fill-opacity", d => opacity(d, root))
      .attr("stroke", SURFACE).attr("stroke-width", 1)
      .attr("pointer-events", d => (visible(d.current) ? "auto" : "none"))
      .attr("d", d => arc(d.current))
      .style("cursor", "pointer")
      .on("click", (e, d) => { if (!d.data.virtual) onSelect(d.data); zoomTo(d.children ? d : d.parent); })
      .on("mousemove", (e, d) => showTip(e, d))
      .on("mouseleave", () => { tip.current.style.opacity = 0; });

    const label = g.append("g").attr("pointer-events", "none").attr("text-anchor", "middle").style("user-select", "none")
      .selectAll("text").data(root.descendants().slice(1)).join("text")
      .attr("class", d => (script === "lat" ? "sb-lat" : "sb-ar"))
      .attr("dy", "0.35em")
      .attr("fill-opacity", d => +labelVisible(d.current))
      .attr("transform", d => labelTransform(d.current))
      .text(d => (d.data.masked ? "" : clip(lines(d.data, script === "both" ? "ar" : script)[0], 14)));

    const centre = zg.append("g").style("cursor", "pointer").on("click", () => zoomTo(api.current.focus?.parent || root));
    centre.append("circle").attr("r", ring).attr("fill", "#12263b").attr("stroke", GOLD).attr("stroke-width", 1.5);
    const cName = centre.append("text").attr("class", "sb-centre").attr("text-anchor", "middle").attr("dy", "-0.5em");
    const cSp = centre.append("text").attr("class", "sb-centre-sub").attr("text-anchor", "middle").attr("dy", "0.9em");
    const cSub = centre.append("text").attr("class", "sb-centre-sub").attr("text-anchor", "middle").attr("dy", "2.3em");

    function setCentre(p) {
      const ls = lines(p.data, script);
      cName.text(clip(ls[0], 16));
      const sp = p.data.virtual ? [] : (t.spouses.get(p.data.id) || []).map(x => x.person).filter(x => x && !x.masked);
      cSp.text(sp.length ? "∞ " + clip(sp.map(x => lines(x, script === "both" ? "ar" : script)[0]).join(", "), 20) : "");
      setTotal(p.value - (p.data.virtual ? 0 : 1));
      cSub.text(p.data.virtual ? tt("{{n}} personnes", { n: p.value }) : tt("{{n}} descendants", { n: p.value - 1 }) + (p.parent && p.parent !== root ? " · ↑" : ""));
      setFocusName(p.data.virtual ? "" : ls.join(" · "));
    }

    function zoomTo(p, instant) {
      if (!p) return;
      api.current.focus = p;
      try { sessionStorage.setItem(focusKey, JSON.stringify(p.ancestors().map(d => d.data.id).filter(x => x != null))); } catch { /* private mode */ }
      recolor(p);
      setCentre(p);
      root.each(d => (d.target = {
        x0: Math.max(0, Math.min(1, (d.x0 - p.x0) / (p.x1 - p.x0))) * 2 * Math.PI,
        x1: Math.max(0, Math.min(1, (d.x1 - p.x0) / (p.x1 - p.x0))) * 2 * Math.PI,
        y0: Math.max(0, d.y0 - p.depth),
        y1: Math.max(0, d.y1 - p.depth),
      }));
      const tr = svg.transition().duration(instant ? 0 : 750);
      path.transition(tr)
        .tween("data", d => { const i = interpolate(d.current, d.target); return s => (d.current = i(s)); })
        .filter(function (d) { return +this.getAttribute("fill-opacity") || visible(d.target); })
        .attr("fill", d => (d.data.masked ? "#56677a" : colorOf(d)))
        .attr("fill-opacity", d => (visible(d.target) ? (d.data.masked ? 0.28 : Math.max(0.35, 0.95 - (d.depth - p.depth - 1) * 0.11)) : 0))
        .attr("pointer-events", d => (visible(d.target) ? "auto" : "none"))
        .attrTween("d", d => () => arc(d.current));
      label.filter(function (d) { return +this.getAttribute("fill-opacity") || labelVisible(d.target); }).transition(tr)
        .attr("fill-opacity", d => +labelVisible(d.target))
        .attrTween("transform", d => () => labelTransform(d.current));
    }

    function showTip(e, d) {
      const el = tip.current, box = ref.current.parentNode.getBoundingClientRect();
      const name = d.data.masked ? "👤 " + tt("Personne vivante") : lineage(t.byId, d.data, script === "ar" ? "ar" : "lat", 3);
      el.innerHTML = "";
      const b = document.createElement("strong"); b.textContent = name; b.dir = "auto"; el.appendChild(b);
      const s = document.createElement("div"); s.className = "muted small"; s.textContent = tt("{{n}} descendant(s) · génération {{g}}", { n: d.value - 1, g: d.depth }); el.appendChild(s);
      el.style.left = `${e.clientX - box.left + 14}px`; el.style.top = `${e.clientY - box.top + 14}px`; el.style.opacity = 1;
    }

    api.current = { root, zoomTo, focus: root, z, size };
    setCentre(root);
    // back to the previous centre (or its nearest ancestor still in the fan), without animation
    if (keep.length) {
      const byId = new Map(root.descendants().filter(d => d.data.id != null).map(d => [d.data.id, d]));
      const n = keep.map(id => byId.get(id)).find(Boolean);
      if (n && n !== root) zoomTo(n, true);
    }
  }, [t, family, script, i18n.language, girls]);   // eslint-disable-line react-hooks/exhaustive-deps

  // external focus (search / card links): zoom on the person's father so the person is visible in its branch
  useEffect(() => {
    if (!focus?.id || !api.current.root) return;
    const n = api.current.root.descendants().find(d => d.data.id === focus.id);
    if (n) api.current.zoomTo(n.children ? n : n.parent);
  }, [focus?.n]);   // eslint-disable-line react-hooks/exhaustive-deps

  const zoomBy = f => select(ref.current).transition().duration(250).call(api.current.z.scaleBy, f);
  const zoom100 = () => select(ref.current).transition().duration(300).call(api.current.z.transform, zoomIdentity);
  // the whole fan as drawn (centre, colours, names), whatever the zoom: the full circle of the view
  const exportImage = format => {
    const safe = s => String(s || "").replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "");
    const f = api.current.focus, who = f && !f.data.virtual ? safe(lines(f.data, "lat")[0]) : "";
    const base = ["eventail", safe(family?.nameLat || family?.slug) || "arbre", who].filter(Boolean).join("-");
    const r = api.current.size / 2;
    exportView(ref.current, `${base}.${format}`, format, SURFACE, { x: -r, y: -r, width: 2 * r, height: 2 * r });
  };

  return (
    <div className="viz-wrap sunburst">
      <div className="viz-tools">
        <div className="seg zoom-seg" role="group" aria-label={tt("Zoom")}>
          <button className="seg-btn" onClick={() => zoomBy(1 / 1.3)} title={tt("Dézoomer")} aria-label={tt("Dézoomer")}>−</button>
          <button className="seg-btn" onClick={zoom100} title={tt("Taille réelle (100 %)")}>100 %</button>
          <button className="seg-btn" onClick={() => zoomBy(1.3)} title={tt("Zoomer")} aria-label={tt("Zoomer")}>+</button>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => api.current.zoomTo(api.current.root)}>{tt("Vue d’ensemble")}</button>
        {selected && <button className="btn btn-ghost btn-sm" onClick={() => {
          const n = api.current.root.descendants().find(d => d.data.id === selected);
          if (n) api.current.zoomTo(n.children ? n : n.parent);
        }}>{tt("Zoomer sur la sélection")}</button>}
        <label className="small"><input type="checkbox" checked={girls} onChange={e => { localStorage.setItem("tree.fan.girls", e.target.checked ? "1" : "0"); setGirls(e.target.checked); }} /> {tt("Descendants des filles")}</label>
        <button className="btn btn-ghost btn-sm" onClick={() => exportImage("png")}>{tt("Exporter PNG")}</button>
        <button className="btn btn-ghost btn-sm hide-mobile" onClick={() => exportImage("svg")}>{tt("Exporter SVG (impression)")}</button>
        {focusName && <span className="muted small">{tt("Centre :")} <bdi>{focusName}</bdi></span>}
      </div>
      <svg ref={ref} className="viz sb" role="img" aria-label={tt("Éventail solaire de la descendance")} />
      <div ref={tip} className="viz-tip" role="tooltip" />
      {legend.length > 1 && (
        <ul className="viz-legend" aria-label={tt("Branches")}>
          {legend.map((l, i) => <li key={i}><span className="sw" style={{ background: l.color }} /><bdi dir="auto">{l.name}</bdi> <span className="muted">{l.n}</span></li>)}
        </ul>
      )}
      <p className="sb-total"><strong>{tt("Total : {{n}} descendant(s)", { n: total })}</strong></p>
      <p className="viz-hint muted small">{tt("Chaque anneau est une génération · la taille d’une branche = nombre de descendants · clic : zoomer · centre : remonter · couleurs = branches du centre")} · {tt("molette ou − / + : agrandir · glisser : déplacer")}</p>
    </div>
  );
}
