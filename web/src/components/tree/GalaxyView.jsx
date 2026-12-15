import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toHierarchy, lines, branchColorer, lineageIds, GOLD, SURFACE } from "../../lib/treeviz.js";

// View 5 — 3D galaxy: every person is a star, generations are concentric shells; the selected lineage glows.
// The 3D engine (three.js) is loaded only when this view is opened.
export default function GalaxyView({ t, family, script, selected, onSelect, girls = false }) {
  const { t: tt, i18n } = useTranslation();     // "t" is the tree here
  const ref = useRef(null), graph = useRef(null);
  const [status, setStatus] = useState("Chargement du moteur 3D…");

  useEffect(() => {
    let disposed = false;
    import("3d-force-graph").then(({ default: ForceGraph3D }) => {
      if (disposed) return;
      const root = toHierarchy(t, family, { girls }).sum(d => (d.virtual ? 0 : 1));
      const top = root.children?.[0] && root.children[0].value > root.value * 0.8 ? root.children[0] : root;
      const colorOf = branchColorer(top);
      // V0.8.52: a force graph links a child to his mother too, instead of drawing him twice
      const nodes = root.descendants().filter(d => !d.data.virtual && !d.data.dupKey).map(d => ({
        id: d.data.id, p: d.data, depth: d.depth, val: 1 + Math.sqrt((girls ? t.descAll : t.desc).get(d.data.id) || 0) / 3,
        color: d.data.masked ? "#56677a" : colorOf(d),
      }));
      const links = root.links().filter(l => !l.source.data.virtual && (!l.target.data.dupKey || l.target.data.dup) && !l.source.data.dupKey)
        .map(l => ({ source: l.source.data.id, target: l.target.data.id }));
      const el = ref.current;
      const g = ForceGraph3D({ controlType: "orbit" })(el)
        .width(el.clientWidth).height(el.clientHeight)
        .backgroundColor(SURFACE)
        .graphData({ nodes, links })
        .dagMode("radialout").dagLevelDistance(38)
        .nodeRelSize(2.4).nodeVal("val").nodeColor(n => n.color).nodeOpacity(0.92).nodeResolution(10)
        .nodeLabel(n => {
          const s = document.createElement("div");
          s.className = "g3-tip";
          s.textContent = `${lines(n.p, script).join(" · ")} — ${tt("génération {{g}}", { g: n.depth })}`;
          return s.outerHTML;
        })
        .linkColor(() => "rgba(159,178,196,0.35)").linkWidth(0.4)
        .linkDirectionalParticleColor(() => GOLD).linkDirectionalParticleWidth(2.2)
        .onNodeClick(n => { onSelect(n.p); fly(n); })
        .d3AlphaDecay(0.03).cooldownTicks(220);
      graph.current = { g, nodes };
      setStatus("");
      setTimeout(() => g.zoomToFit(800, 40), 1800);
    }).catch(e => setStatus(tt("Vue 3D indisponible : {{msg}}", { msg: e.message })));
    const onResize = () => graph.current?.g.width(ref.current.clientWidth).height(ref.current.clientHeight);
    window.addEventListener("resize", onResize);
    return () => { disposed = true; window.removeEventListener("resize", onResize); graph.current?.g._destructor?.(); graph.current = null; };
  }, [t, family, script, i18n.language, girls]);   // eslint-disable-line react-hooks/exhaustive-deps

  function fly(n) {
    const g = graph.current?.g;
    if (!g || n.x === undefined) return;
    const dist = 260, r =1 + dist / Math.hypot(n.x || 1, n.y || 1, n.z || 1);
    g.cameraPosition({ x: n.x * r, y: n.y * r, z: n.z * r }, n, 1500);
  }

  // selected lineage: golden particles flowing along the path to the ancestor
  useEffect(() => {
    const cur = graph.current;
    if (!cur) return;
    const ids = selected ? lineageIds(t, selected) : new Set();
    cur.g.linkDirectionalParticles(l => (ids.has(l.target.id ?? l.target) && ids.has(l.source.id ?? l.source) ? 3 : 0))
      .nodeColor(n => (ids.has(n.id) ? GOLD : n.color));
    const n = cur.nodes.find(x => x.id === selected);
    if (n) fly(n);
  }, [selected, status]);   // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="viz-wrap galaxy">
      <div className="viz-tools">
        <button className="btn btn-ghost btn-sm" onClick={() => graph.current?.g.zoomToFit(800, 40)}>{tt("Vue d’ensemble")}</button>
        <span className="muted small">{tt("Chaque étoile est une personne · coquilles = générations · taille = descendants · glisser pour tourner, molette pour zoomer")}</span>
      </div>
      {status && <p className="g3-status muted">{tt(status)}</p>}
      <div ref={ref} className="viz g3" />
    </div>
  );
}
