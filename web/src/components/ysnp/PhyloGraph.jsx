import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { locale } from "../../i18n/index.js";
import { select, zoom, zoomIdentity, hierarchy, tree as d3tree, linkHorizontal, linkVertical } from "d3";
import { exportView, SURFACE } from "../../lib/treeviz.js";
import { store } from "../../lib/viewstate.js";
import { visibleCenter } from "../Sheet.jsx";
import { useFlags, SvgFlags, FlagDefs } from "./Flags.jsx";

// V0.6.7 — Y-SNP tree, graphical view: one card per branch (name, SNP count, TMRCA), curved links, pan / zoom,
// "+ / −" to open a branch (same open set as the list), path of the selected branch to the root in gold.
const W = 150, H = 40, GAP_H = 56, GAP_V = 46, GAP_B = 12;
const nf = n => new Intl.NumberFormat(locale()).format(n);
const ROUND = n => Math.round(n / 100) * 100;

export default function PhyloGraph({ tree, open, toggle, sel, onSelect, focusN, hidePara, info }) {
  const { t } = useTranslation();
  const fl = useFlags();
  const gapB = GAP_B + (fl.show ? 8 : 0);     // V0.7.10: room for the flags under the cards
  const svgRef = useRef(null), gRef = useRef(null), zoomRef = useRef(null), fitted = useRef("");
  const [orient, setOrient] = useState(() => store.get("ysnp.orient") || "h");
  useEffect(() => { store.set("ysnp.orient", orient); }, [orient]);
  const horiz = orient === "h";

  const kidsOf = n => n.children.filter(c => !(hidePara && c.paragroup));
  const layout = useMemo(() => {
    const root = hierarchy(tree.root, n => (open.has(n.id) ? kidsOf(n) : null));
    d3tree().nodeSize(horiz ? [H + gapB, W + GAP_H] : [W + gapB, H + GAP_V]).separation((a, b) => (a.parent === b.parent ? 1 : 1.25))(root);
    const pos = new Map();
    root.each(d => pos.set(d.data.id, horiz ? { x: d.y, y: d.x } : { x: d.x, y: d.y }));
    return { root, pos };
  }, [tree, open, hidePara, horiz, gapB]);   // eslint-disable-line react-hooks/exhaustive-deps

  const path = useMemo(() => {
    const s = new Set();
    for (let p = tree.byId.get(sel); p; p = tree.byId.get(p.parentId)) s.add(p.id);
    return s;
  }, [tree, sel]);

  // zoom behaviour (once)
  useEffect(() => {
    const z = zoom().scaleExtent([0.15, 2.5]).on("zoom", e => gRef.current.setAttribute("transform", e.transform));
    select(svgRef.current).call(z).on("dblclick.zoom", null);
    zoomRef.current = z;
  }, []);

  const fit = (dur = 500) => {
    const svg = svgRef.current, box = gRef.current.getBBox(), r = svg.getBoundingClientRect();
    if (!box.width || !r.width) return;
    const k = Math.max(0.15, Math.min(1.2, (r.width - 40) / box.width, (r.height - 40) / box.height));
    const tr = zoomIdentity.translate(r.width / 2 - (box.x + box.width / 2) * k, r.height / 2 - (box.y + box.height / 2) * k).scale(k);
    select(svg).transition().duration(dur).call(zoomRef.current.transform, tr);
  };
  const center = (id, dur = 600) => {
    const p = layout.pos.get(id), svg = svgRef.current;
    if (!p || !svg) return;
    const c = visibleCenter(svg), k = Math.max(select(svg).property("__zoom")?.k || 1, 0.8);
    select(svg).transition().duration(dur).call(zoomRef.current.transform, zoomIdentity.translate(c.x - p.x * k, c.y - p.y * k).scale(k));
  };
  const zoomBy = f => select(svgRef.current).transition().duration(250).call(zoomRef.current.scaleBy, f);

  // frame the whole tree when first shown and when the orientation changes; centre on a searched branch
  useEffect(() => { if (fitted.current !== orient) { fitted.current = orient; fit(0); } });   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (focusN) center(sel); }, [focusN]);   // eslint-disable-line react-hooks/exhaustive-deps

  const link = horiz ? linkHorizontal().x(d => d.x).y(d => d.y) : linkVertical().x(d => d.x).y(d => d.y);
  const nodes = layout.root.descendants();
  const safe = s => String(s || "").replace(/[^\w-]+/g, "_");

  return (
    <div className="viz-wrap ph-viz">
      <div className="viz-tools">
        <div className="seg orient-seg" role="group" aria-label={t("Orientation")}>
          <button className={horiz ? "seg-btn active" : "seg-btn"} onClick={() => setOrient("h")}>⟷ {t("Horizontal")}</button>
          <button className={!horiz ? "seg-btn active" : "seg-btn"} onClick={() => setOrient("v")}>↕ {t("Vertical")}</button>
        </div>
        <div className="seg zoom-seg" role="group" aria-label={t("Zoom")}>
          <button className="seg-btn" onClick={() => zoomBy(1 / 1.3)} aria-label={t("Zoom arrière")}>−</button>
          <button className="seg-btn" onClick={() => zoomBy(1.3)} aria-label={t("Zoom avant")}>+</button>
        </div>
        <button className="btn btn-ghost btn-sm fit-btn" onClick={() => fit()}>{t("Tout voir")}</button>
        <button className="btn btn-ghost btn-sm" onClick={() => center(sel)} disabled={sel == null}>{t("Centrer la sélection")}</button>
        <button className="btn btn-ghost btn-sm" onClick={() => exportView(svgRef.current, `${safe(info.root)}.png`, "png", SURFACE, null, t("Arbre Y-SNP de {{name}}", { name: tree.root.name }))} title={t("Image de toutes les branches ouvertes")}>{t("Exporter PNG")}</button>
        <button className="btn btn-ghost btn-sm hide-mobile" onClick={() => exportView(svgRef.current, `${safe(info.root)}.svg`, "svg", SURFACE, null, t("Arbre Y-SNP de {{name}}", { name: tree.root.name }))}>{t("Exporter SVG (impression)")}</button>
      </div>
      <svg ref={svgRef} className="viz graph ph-graph" dir="ltr" role="img" aria-label={t("Arbre Y-SNP interactif")}>
        <FlagDefs />
        <g data-zoom="" ref={gRef}>
          <g className="links">
            {nodes.filter(d => d.parent).map(d => {
              const a = layout.pos.get(d.parent.data.id), b = layout.pos.get(d.data.id);
              const src = horiz ? { x: a.x + W / 2, y: a.y } : { x: a.x, y: a.y + H / 2 };
              const dst = horiz ? { x: b.x - W / 2, y: b.y } : { x: b.x, y: b.y - H / 2 };
              return <path key={d.data.id} className={path.has(d.data.id) ? "g-link hl" : "g-link"} d={link({ source: src, target: dst })} />;
            })}
          </g>
          <g className="nodes">
            {nodes.map(d => {
              const n = d.data, p = layout.pos.get(n.id), kids = kidsOf(n).length, isOpen = open.has(n.id);
              const meta = [n.snps.length > 0 && t("{{n}} SNP", { n: n.snps.length }), n.tmrca > 0 && t("≈ {{n}} ans", { n: nf(ROUND(n.tmrca)) })].filter(Boolean).join(" · ");
              const cls = ["g-node", "ph-node", sel === n.id && "sel", sel !== n.id && path.has(n.id) && "hl", n.paragroup && "para", !n.inSource && "gone", fl.mark(n.id)].filter(Boolean).join(" ");
              return (
                <g key={n.id} className={cls} transform={`translate(${p.x},${p.y})`} data-id={n.id} onClick={() => onSelect(n.id)}>
                  <title>{n.name}{n.ftdna ? ` (FTDNA ${n.ftdna.name})` : ""}{meta ? ` — ${meta}` : ""}</title>
                  <rect className="card" x={-W / 2} y={-H / 2} width={W} height={H} rx={9} />
                  <text className="t-lat ph-n" x={0} y={meta ? -3 : 4} textAnchor="middle">{n.name.length > 20 ? n.name.slice(0, 19) + "…" : n.name}</text>
                  {meta && <text className="t-count" x={0} y={12} textAnchor="middle">{meta}</text>}
                  {fl.show && <SvgFlags items={fl.of(n.id, !isOpen || !kids)} x={-W / 2 + 8} y={H / 2 + 3} size={fl.phone ? 12 : 14} max={fl.max} />}
                  {kids > 0 && (
                    <g className="tog" transform={horiz ? `translate(${W / 2 + 10},0)` : `translate(0,${H / 2 + 10})`}
                       onClick={e => { e.stopPropagation(); toggle(n.id); }}>
                      <circle r={8} /><text y={4.5} textAnchor="middle">{isOpen ? "−" : "+"}</text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </g>
      </svg>
      <p className="viz-hint muted small">{t("Glisser pour se déplacer · molette ou pincement pour zoomer · « + » pour déplier · en doré : chemin de la branche sélectionnée")}</p>
    </div>
  );
}
