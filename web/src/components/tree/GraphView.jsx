import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { select, zoom, zoomIdentity, tree as d3tree, linkHorizontal, linkVertical } from "d3";
import { toHierarchy, lines, clip, lineageIds, exportView, GENDER, GOLD } from "../../lib/treeviz.js";
import { ancestors, spousesOf, nameOf } from "../../lib/tree.js";
import { loadJson, saveJson } from "../../lib/viewstate.js";

// View 1 — interactive graphical tree: cards, curved links, pan/zoom, animated expand, lineage highlight, minimap.
// Compact layout (V0.5.2): narrow gaps between lines and generations; touch screens get bigger +/− buttons
const TOUCH = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
// V0.5.5: tighter rows on desktop (mouse, wide screen); touch screens keep room for the fingers
const COMPACT = !TOUCH && typeof window !== "undefined" && window.innerWidth >= 760;
const W = 160, GAP_DEPTH = COMPACT ? 28 : 40, GAP_BREADTH = COMPACT ? 3 : 6, DUR = 450;

export default function GraphView({ t, family, script, selected, onSelect, focus, openAll = false, stateKey = null, showSpouses = false }) {
  const { t: tt } = useTranslation();     // "t" is the tree here
  const svgRef = useRef(null), miniRef = useRef(null), state = useRef(null);
  const [orient, setOrient] = useState(() => localStorage.getItem("tree.orient") || (window.innerWidth < 760 ? "v" : "h"));
  const [, force] = useState(0);

  // expanded set: roots open on first display; kept when the data changes after an edit (same family)
  if (!state.current || state.current.family !== family?.slug) {
    // openAll: partial tree "up to a person" (a single line) is shown entirely
    // V0.5.5: open branches remembered in the browser (persons deleted since then are ignored)
    const saved = stateKey && loadJson(stateKey);
    const expanded = saved?.expanded
      ? new Set(saved.expanded.filter(id => t.byId.has(id)))
      : new Set(openAll ? [...t.children.keys()] : t.roots.map(r => r.id));
    state.current = { saved, t, family: family?.slug, expanded, pos: new Map(), hover: null, zoomT: state.current?.zoomT || zoomIdentity, zoom: state.current?.zoom };
  } else if (state.current.t !== t) {
    state.current.t = t;
    for (const id of state.current.expanded) if (!t.byId.has(id)) state.current.expanded.delete(id);
  }

  state.current.orient = orient;   // read by the zoom handler (set up once)
  state.current.drawMini = () => drawMini();
  state.current.remember = () => remember();
  useEffect(() => { localStorage.setItem("tree.orient", orient); }, [orient]);

  // setup zoom once
  useEffect(() => {
    const svg = select(svgRef.current);
    const z = zoom().scaleExtent([0.08, 2.5]).on("zoom", e => {
      svg.select("g[data-zoom]").attr("transform", e.transform);
      state.current.zoomT = e.transform;
      // latest versions (refreshed at every render: current orientation, selection)
      state.current.drawMini();
      state.current.remember();
    });
    svg.call(z).on("dblclick.zoom", null);
    state.current.zoom = z;
    const r = svgRef.current.getBoundingClientRect();
    svg.call(z.transform, zoomIdentity.translate(script === "ar" && orient === "h" ? r.width - 140 : 140, orient === "h" ? r.height / 2 : 60).scale(0.85));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const H = script === "both" ? (COMPACT ? 34 : 42) : (COMPACT ? 24 : 30);
  const rtl = script === "ar", dir = rtl ? -1 : 1;
  // V0.6.4: option "with spouses" — every spouse gets a card next to the person (vertical: side by side,
  // horizontal: stacked under the person); a node is then a "couple" whose size depends on its number of spouses
  const WS = W, GS = 18, GV = 12;   // spouse card width (same as a person card), side gap (vertical), stacking gap (horizontal)

  function layout() {
    const root = toHierarchy(t, family, { expanded: state.current.expanded, personRoot: true });
    root.each(d => { d.sp = showSpouses && !d.data.virtual ? spousesOf(t, d.data.id) : []; });
    // half size of a couple along the breadth axis: neighbours are spaced by their real sizes (no overlap)
    const ext = d => (orient === "h" ? H + d.sp.length * (H + GV) : W + d.sp.length * (WS + GS)) / 2;
    d3tree().nodeSize([1, orient === "h" ? W + GAP_DEPTH : H + GAP_DEPTH])
      .separation((a, b) => (ext(a) + ext(b) + GAP_BREADTH) * (a.parent === b.parent ? 1 : 1.15))(root);
    root.each(d => {
      const k = d.sp.length;
      // sx, sy: centre of the couple; px, py: centre of the person card; spPos: spouse cards, relative to the person card
      if (orient === "h") { d.sx = dir * d.y; d.sy = d.x; d.px = d.sx; d.py = d.sy - k * (H + GV) / 2; }
      else { d.sx = dir * d.x; d.sy = d.y; d.px = d.sx - dir * k * (WS + GS) / 2; d.py = d.sy; }
      d.spPos = d.sp.map((s, j) => (orient === "h" ? [0, (j + 1) * (H + GV)] : [dir * (W / 2 + GS + WS / 2 + j * (WS + GS)), 0]));
      // bounding box of the couple (framing, minimap)
      const hw = orient === "h" ? W / 2 : ext(d), hh = orient === "h" ? ext(d) : H / 2;
      d.box = [d.sx - hw, d.sx + hw, d.sy - hh, d.sy + hh];
    });
    return root;
  }

  function draw(sourceId) {
    const st = state.current;
    const root = layout();
    const nodes = root.descendants(), links = root.links();
    const svg = select(svgRef.current);
    const gLinks = svg.select("g.links"), gNodes = svg.select("g.nodes");
    const hl = new Set([...(selected ? lineageIds(t, selected) : []), ...(st.hover ? lineageIds(t, st.hover) : [])]);
    const src = st.pos.get(sourceId) || { x: 0, y: 0 };
    const linkGen = orient === "h"
      ? linkHorizontal().x(p => p[0]).y(p => p[1])
      : linkVertical().x(p => p[0]).y(p => p[1]);
    const edge = (s, d) => (orient === "h"
      ? linkGen({ source: [s.x + dir * W / 2, s.y], target: [d.x - dir * W / 2, d.y] })
      : linkGen({ source: [s.x, s.y + H / 2], target: [d.x, d.y - H / 2] }));
    // vertical, spouses shown: a child whose mother is known hangs from the middle of that couple
    const from = l => {
      const p = l.source, j = orient === "v" ? p.sp.findIndex(s => s.person.id === l.target.data.motherId) : -1;
      return { x: p.px + (j >= 0 ? p.spPos[j][0] / 2 : 0), y: p.py };
    };

    const L = gLinks.selectAll("path").data(links, l => l.target.data.id);
    L.enter().append("path").attr("class", "g-link").attr("d", () => edge(src, src))
      .merge(L)
      .classed("hl", l => hl.has(l.target.data.id) && (l.source.data.virtual || hl.has(l.source.data.id)))
      .transition().duration(DUR).attr("d", l => edge(from(l), { x: l.target.px, y: l.target.py }));
    L.exit().transition().duration(DUR).attr("d", () => { const p = posOf(root, sourceId); return edge(p, p); }).remove();

    const N = gNodes.selectAll("g.g-node").data(nodes, d => d.data.id);
    const enter = N.enter().append("g").attr("class", "g-node").attr("transform", `translate(${src.x},${src.y})`).style("opacity", 0);
    enter.append("rect").attr("class", "card");
    enter.append("rect").attr("class", "stripe");
    enter.append("g").attr("class", "txt");
    enter.append("g").attr("class", "tog");
    enter.append("g").attr("class", "sp");
    const all = enter.merge(N);
    // handlers bound again at every drawing (not only when a box first appears): they must use the CURRENT
    // orientation / script / selection — a box created in vertical mode kept redrawing the tree vertically on hover
    all.on("click", (e, d) => { if (!d.data.virtual) onSelect(d.data); })
      .on("mouseenter", (e, d) => { if (!d.data.virtual) { st.hover = d.data.id; draw(); } })
      .on("mouseleave", () => { st.hover = null; draw(); });
    all.classed("sel", d => d.data.id === selected).classed("hl", d => hl.has(d.data.id))
      .classed("virtual", d => !!d.data.virtual).classed("masked", d => !!d.data.masked);
    all.select("rect.card").attr("x", -W / 2).attr("y", -H / 2).attr("width", W).attr("height", H).attr("rx", 8);
    all.select("rect.stripe").attr("x", rtl ? W / 2 - 4 : -W / 2).attr("y", -H / 2 + (COMPACT ? 4 : 6)).attr("width", 4).attr("height", H - (COMPACT ? 8 : 12)).attr("rx", 2)
      .attr("fill", d => (d.data.virtual ? GOLD : d.data.masked ? "#56677a" : GENDER[d.data.gender] || "#56677a"));
    all.select("g.txt").each(function (d) {
      const g = select(this); g.selectAll("*").remove();
      const ls = lines(d.data, script);
      const count = d.data.virtual ? null : t.desc.get(d.data.id) || 0;
      ls.forEach((s, i) => {
        const ar = /[؀-ۿ]/.test(s);
        g.append("text").attr("class", ar ? "t-ar" : "t-lat").attr("text-anchor", "middle")
          .attr("y", ls.length === 2 ? (COMPACT ? (i === 0 ? -3 : 11) : (i === 0 ? -4 : 12)) : (COMPACT ? 4 : 5)).style("direction", ar ? "rtl" : "ltr").text(clip(s, ar ? 24 : 22));
      });
      if (count) g.append("text").attr("class", "t-count").attr("text-anchor", rtl ? "start" : "end")
        .attr("x", rtl ? -W / 2 + 7 : W / 2 - 7).attr("y", -H / 2 + 10).text(count);
    });
    all.select("g.tog").each(function (d) {
      const g = select(this); g.selectAll("*").remove();
      if (d.data.virtual || !t.children.has(d.data.id)) return;
      const open = st.expanded.has(d.data.id);
      const R = TOUCH ? 12 : 8;
      const [x, y] = orient === "h" ? [dir * (W / 2 + R + 2), 0] : [0, H / 2 + R + 2];
      g.attr("transform", `translate(${x},${y})`).style("cursor", "pointer")
        .on("click", e => { e.stopPropagation(); toggle(d.data.id); });
      g.append("circle").attr("r", R);
      g.append("text").attr("text-anchor", "middle").attr("y", 4).text(open ? "−" : "+");
    });
    // V0.6.4: spouse cards next to the person ("∞" between them); a click opens the spouse's own card
    all.select("g.sp").each(function (d) {
      const g = select(this); g.selectAll("*").remove();
      d.sp.forEach((s, j) => {
        const p = s.person, [x, y] = d.spPos[j];
        const [ix, iy] = orient === "h" ? [0, y - H / 2 - GV / 2] : [x - dir * (WS / 2 + GS / 2), 0];
        g.append("text").attr("class", "sp-inf").attr("x", ix).attr("y", iy + 4).attr("text-anchor", "middle").text("∞");
        const c = g.append("g").attr("class", "sp-card").attr("transform", `translate(${x},${y})`)
          .classed("sel", p.id === selected).classed("masked", !!p.masked).classed("g-m", !p.masked && p.gender === "M").classed("g-f", !p.masked && p.gender === "F").classed("ended", !!s.marriage?.endReason)
          .on("click", e => { e.stopPropagation(); onSelect(p); });
        c.append("rect").attr("class", "sp-bg").attr("x", -WS / 2).attr("y", -H / 2).attr("width", WS).attr("height", H).attr("rx", 8);
        c.append("rect").attr("class", "stripe").attr("x", rtl ? WS / 2 - 4 : -WS / 2).attr("y", -H / 2 + (COMPACT ? 4 : 6)).attr("width", 4)
          .attr("height", H - (COMPACT ? 8 : 12)).attr("rx", 2).attr("fill", p.masked ? "#56677a" : GENDER[p.gender] || "#56677a");
        const ls = lines(p, script);
        ls.forEach((txt, i) => {
          const ar = /[؀-ۿ]/.test(txt);
          c.append("text").attr("class", ar ? "t-ar" : "t-lat").attr("text-anchor", "middle")
            .attr("y", ls.length === 2 ? (COMPACT ? (i === 0 ? -3 : 11) : (i === 0 ? -4 : 12)) : (COMPACT ? 4 : 5))
            .style("direction", ar ? "rtl" : "ltr").text(clip(txt, ar ? 24 : 22));
        });
        c.append("title").text(nameOf(p, "lat") + (p.nameAr && !p.masked ? ` · ${p.nameAr}` : ""));
      });
    });
    all.transition().duration(DUR).style("opacity", 1).attr("transform", d => `translate(${d.px},${d.py})`);
    N.exit().transition().duration(DUR).style("opacity", 0)
      .attr("transform", () => { const p = posOf(root, sourceId); return `translate(${p.x},${p.y})`; }).remove();

    // positions of the person cards, and of the spouse cards (to centre on a spouse coming from elsewhere)
    st.pos = new Map(nodes.map(d => [d.data.id, { x: d.px, y: d.py }]));
    for (const d of nodes) d.sp.forEach((s, j) => { if (!st.pos.has(s.person.id)) st.pos.set(s.person.id, { x: d.px + d.spPos[j][0], y: d.py + d.spPos[j][1] }); });
    st.nodes = nodes;
    drawMini();
    remember();
  }

  // V0.5.5: remember open branches + zoom / position (orientation kept with them: a position only fits its layout)
  function remember() {
    const st = state.current;
    if (!stateKey || !st.ready) return;
    const z = st.zoomT;
    saveJson(stateKey, { expanded: [...st.expanded], zoom: { x: z.x, y: z.y, k: z.k }, orient: st.orient });
  }

  function posOf(root, id) {
    const n = root.descendants().find(d => d.data.id === id);
    return n ? { x: n.px, y: n.py } : { x: 0, y: 0 };
  }

  // extent of all the drawn couples, with a margin
  function bounds(nodes, mx, my) {
    return [Math.min(...nodes.map(d => d.box[0])) - mx, Math.max(...nodes.map(d => d.box[1])) + mx,
      Math.min(...nodes.map(d => d.box[2])) - my, Math.max(...nodes.map(d => d.box[3])) + my];
  }

  function drawMini() {
    const st = state.current, mini = miniRef.current, svg = svgRef.current;
    if (!mini || !st.nodes?.length) return;
    const [x0, x1, y0, y1] = bounds(st.nodes, W / 2, 60);
    const mw = 160, mh = 110, k = Math.min(mw / (x1 - x0), mh / (y1 - y0));
    const m = select(mini);
    m.selectAll("circle").data(st.nodes, d => d.data.id).join("circle")
      .attr("cx", d => (d.sx - x0) * k).attr("cy", d => (d.sy - y0) * k).attr("r", 1.4)
      .attr("fill", d => (d.data.id === selected ? GOLD : "#8fb0cc"));
    const r = svg.getBoundingClientRect(), z = st.zoomT;
    const vx = (-z.x / z.k - x0) * k, vy = (-z.y / z.k - y0) * k;
    m.selectAll("rect.vp").data([0]).join("rect").attr("class", "vp")
      .attr("x", vx).attr("y", vy).attr("width", (r.width / z.k) * k).attr("height", (r.height / z.k) * k);
  }

  function toggle(id) {
    const ex = state.current.expanded;
    ex.has(id) ? ex.delete(id) : ex.add(id);
    draw(id);
  }

  function center(id, scale) {
    const p = state.current.pos.get(id);
    if (!p) return;
    const r = svgRef.current.getBoundingClientRect();
    const k = scale || Math.max(state.current.zoomT.k, 0.8);
    select(svgRef.current).transition().duration(750)
      .call(state.current.zoom.transform, zoomIdentity.translate(r.width / 2 - p.x * k, r.height / 2 - p.y * k).scale(k));
  }

  // redraw on any change of inputs
  useEffect(() => { draw(); });   // eslint-disable-line react-hooks/exhaustive-deps

  // frame the whole visible tree when it is first shown and when the orientation changes
  // V0.5.5: on first display, the remembered zoom / position is restored instead (same orientation only)
  useEffect(() => {
    const st = state.current, z = st.saved?.zoom;
    const id = setTimeout(() => {
      if (z && st.saved.orient === orient && !st.ready) {
        select(svgRef.current).call(st.zoom.transform, zoomIdentity.translate(z.x, z.y).scale(z.k));
      } else fit(true);
      st.ready = true;     // from now on every change is remembered
      remember();
    }, 60);
    return () => clearTimeout(id);
  }, [family?.slug, orient]);   // eslint-disable-line react-hooks/exhaustive-deps

  // focus request (search, link in the person card): open the path, then centre on the person
  const firstFocus = useRef(true);
  useEffect(() => {
    // a partial line "up to a person" is framed whole (fit), not centred on the person
    if (firstFocus.current) { firstFocus.current = false; if (openAll) return; }
    if (!focus?.id) return;
    const p = t.byId.get(focus.id);
    if (!p) return;
    for (const a of ancestors(t.byId, p)) state.current.expanded.add(a.id);
    draw(focus.id);
    setTimeout(() => center(focus.id), DUR + 20);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.n]);

  const expandMore = () => {
    // open one more generation below every visible open leaf
    for (const d of state.current.nodes || []) if (!d.data.virtual && !d.children && t.children.has(d.data.id)) state.current.expanded.add(d.data.id);
    draw(); force(n => n + 1);
  };
  // zoom buttons (V0.5.5): without a wheel (laptop touchpad, mouse without wheel); zoom around the centre of the view
  const zoomBy = f => select(svgRef.current).transition().duration(250).call(state.current.zoom.scaleBy, f);
  const zoom100 = () => select(svgRef.current).transition().duration(300).call(state.current.zoom.scaleTo, 1);
  const collapse = () => { state.current.expanded = new Set(t.roots.map(r => r.id)); draw(); center(t.roots[0]?.id, 0.85); };
  function fit(instant) {
    const st = state.current, r = svgRef.current?.getBoundingClientRect();
    if (!r || !st.nodes?.length) return;
    const [x0, x1, y0, y1] = bounds(st.nodes, W / 2, H / 2);
    const k = Math.max(0.15, Math.min(1.1, 0.95 * Math.min(r.width / (x1 - x0), r.height / (y1 - y0))));
    select(svgRef.current).transition().duration(instant === true ? 0 : 750).call(st.zoom.transform,
      zoomIdentity.translate(r.width / 2 - ((x0 + x1) / 2) * k, r.height / 2 - ((y0 + y1) / 2) * k).scale(k));
  }

  // whole open tree (not only the visible part); living persons stay anonymous as on screen
  const exportImage = format => {
    const safe = s => String(s || "").replace(/[^\w-]+/g, "_");
    const root = t.roots[0], name = safe(family?.nameLat || family?.slug || "arbre");
    const base = root && t.roots.length === 1 ? `${name}-${safe(root.nameLat)}` : name;
    exportView(svgRef.current, `${base}.${format}`, format);
  };

  return (
    <div className="viz-wrap">
      <div className="viz-tools">
        <div className="seg" role="group" aria-label={tt("Orientation")}>
          <button className={orient === "h" ? "seg-btn active" : "seg-btn"} onClick={() => setOrient("h")}>⟷ {tt("Horizontal")}</button>
          <button className={orient === "v" ? "seg-btn active" : "seg-btn"} onClick={() => setOrient("v")}>↕ {tt("Vertical")}</button>
        </div>
        <div className="seg zoom-seg" role="group" aria-label={tt("Zoom")}>
          <button className="seg-btn" onClick={() => zoomBy(1 / 1.3)} title={tt("Dézoomer")} aria-label={tt("Dézoomer")}>−</button>
          <button className="seg-btn" onClick={zoom100} title={tt("Taille réelle (100 %)")}>100 %</button>
          <button className="seg-btn" onClick={() => zoomBy(1.3)} title={tt("Zoomer")} aria-label={tt("Zoomer")}>+</button>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={expandMore}>{tt("+1 génération")}</button>
        <button className="btn btn-ghost btn-sm" onClick={collapse}>{tt("Replier")}</button>
        <button className="btn btn-ghost btn-sm" onClick={() => fit()}>{tt("Tout voir")}</button>
        {selected && <button className="btn btn-ghost btn-sm" onClick={() => center(selected)}>{tt("Centrer la sélection")}</button>}
        <button className="btn btn-ghost btn-sm" onClick={() => exportImage("png")} title={tt("Image de toutes les branches ouvertes")}>{tt("Exporter PNG")}</button>
        <button className="btn btn-ghost btn-sm hide-mobile" onClick={() => exportImage("svg")}>{tt("Exporter SVG (impression)")}</button>
      </div>
      <svg ref={svgRef} className={COMPACT ? "viz graph compact" : "viz graph"} role="img" aria-label={tt("Arbre généalogique interactif")}>
        <g data-zoom=""><g className="links" /><g className="nodes" /></g>
      </svg>
      <svg ref={miniRef} className="minimap" width="160" height="110" aria-hidden="true" />
      <p className="viz-hint muted small">{tt("Glisser pour se déplacer · molette ou pincement pour zoomer · « + » pour déplier · survol : lignée en doré")}</p>
    </div>
  );
}
