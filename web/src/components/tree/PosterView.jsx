import { useEffect, useRef } from "react";
import { select, cluster, linkRadial, zoom, zoomIdentity } from "d3";
import { useTranslation } from "react-i18next";
import { toHierarchy, lines, clip, branchColorer, lineageIds, exportView, treeTitle, GOLD, SURFACE } from "../../lib/treeviz.js";

// View 3 — radial "poster": every person on one circular tree, leaves labelled around; hover = lineage; PNG/SVG export.
export default function PosterView({ t, family, script, selected, onSelect, girls = false }) {
  const { t: tt, i18n } = useTranslation();     // "t" is the tree here
  const ref = useRef(null), api = useRef({});

  useEffect(() => {
    const root = toHierarchy(t, family, { includeLoose: true, girls }).sum(d => (d.virtual ? 0 : 1));
    const leaves = root.leaves().length;
    const R = Math.max(520, (leaves * 13) / (2 * Math.PI));
    const pad = script === "both" ? 300 : 190;
    const size = 2 * (R + pad);
    cluster().size([2 * Math.PI, R]).separation((a, b) => (a.parent === b.parent ? 1 : 1.6))(root);

    // colour by branch below the main ancestor (or the family root if several roots)
    const top = root.children?.length === 1 || (root.children?.[0] && root.children[0].value > root.value * 0.8) ? root.children[0] : root;
    const colorOf = branchColorer(top);

    const svg = select(ref.current).attr("viewBox", [-size / 2, -size / 2, size, size]);
    svg.selectAll("*").remove();
    svg.append("rect").attr("x", -size / 2).attr("y", -size / 2).attr("width", size).attr("height", size).attr("fill", SURFACE);
    const g = svg.append("g").attr("data-zoom", "");
    const radial = (x, y) => [y * Math.cos(x - Math.PI / 2), y * Math.sin(x - Math.PI / 2)];

    const link = g.append("g").attr("fill", "none").attr("stroke-width", 1.1)
      .selectAll("path").data(root.links().filter(l => !l.source.data.virtual || l.target.data.id !== "loose")).join("path")
      .attr("stroke", l => colorOf(l.target)).attr("stroke-opacity", 0.55)
      .attr("d", linkRadial().angle(d => d.x).radius(d => d.y));

    const node = g.append("g").selectAll("circle").data(root.descendants().filter(d => !d.data.virtual)).join("circle")
      .attr("transform", d => `translate(${radial(d.x, d.y)})`)
      .attr("r", d => (d.children ? 2.2 : 1.6)).attr("fill", d => (d.data.masked ? "#56677a" : colorOf(d)))
      .style("cursor", "pointer")
      .on("click", (e, d) => onSelect(d.data))
      .on("mouseenter", (e, d) => highlight(d.data.id))
      .on("mouseleave", () => highlight(api.current.selected));
    node.append("title").text(d => lines(d.data, script).join(" · "));

    const label = g.append("g").selectAll("text").data(root.leaves().filter(d => !d.data.virtual)).join("text")
      .attr("class", d => (script === "lat" ? "ps-lat" : "ps-ar"))
      .attr("transform", d => `rotate(${(d.x * 180) / Math.PI - 90}) translate(${d.y + 6},0)${d.x >= Math.PI ? " rotate(180)" : ""}`)
      .attr("dy", "0.32em")
      .attr("text-anchor", d => (d.x < Math.PI ? "start" : "end"))
      .style("cursor", "pointer")
      .text(d => (d.data.masked ? "·" : clip(lines(d.data, script).join(" · "), script === "both" ? 34 : 20)))
      .on("click", (e, d) => onSelect(d.data))
      .on("mouseenter", (e, d) => highlight(d.data.id))
      .on("mouseleave", () => highlight(api.current.selected));

    // centre title
    const c = g.append("g").attr("text-anchor", "middle");
    c.append("circle").attr("r", 70).attr("fill", "#12263b").attr("stroke", GOLD).attr("stroke-width", 1.5);
    c.append("text").attr("class", "ps-title-ar").attr("dy", "-0.15em").text(family?.nameAr || "");
    c.append("text").attr("class", "ps-title").attr("dy", "1.2em").text(family?.nameLat || family?.slug || "");
    c.append("text").attr("class", "ps-sub").attr("dy", "2.9em").text(tt("{{n}} personnes", { n: new Set(root.descendants().filter(d => !d.data.virtual).map(d => d.data.id)).size }));   // V0.8.52: each person once

    function highlight(id) {
      const ids = id ? lineageIds(t, id) : new Set();
      link.attr("stroke", l => (ids.has(l.target.data.id) ? GOLD : colorOf(l.target)))
        .attr("stroke-opacity", l => (ids.size ? (ids.has(l.target.data.id) ? 1 : 0.18) : 0.55))
        .attr("stroke-width", l => (ids.has(l.target.data.id) ? 2.6 : 1.1));
      label.attr("fill-opacity", d => (ids.size && !ids.has(d.data.id) ? 0.35 : 1)).classed("hl", d => ids.has(d.data.id));
    }

    // pan & zoom, initial fit
    const z = zoom().scaleExtent([0.1, 6]).on("zoom", e => g.attr("transform", e.transform));
    svg.call(z);
    api.current = { highlight, z, svg, selected };
    highlight(selected);
  }, [t, family, script, i18n.language, girls]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { api.current.selected = selected; api.current.highlight?.(selected); }, [selected]);

  const reset = () => api.current.svg.transition().duration(600).call(api.current.z.transform, zoomIdentity);
  const name = `arbre-${family?.slug || "famille"}`;

  return (
    <div className="viz-wrap poster">
      <div className="viz-tools">
        <button className="btn btn-ghost btn-sm" onClick={reset}>{tt("Recentrer")}</button>
        <button className="btn btn-ghost btn-sm" onClick={() => exportView(ref.current, `${name}.png`, "png", SURFACE, null, treeTitle(null, family, script))}>{tt("Exporter PNG")}</button>
        <button className="btn btn-ghost btn-sm" onClick={() => exportView(ref.current, `${name}.svg`, "svg", SURFACE, null, treeTitle(null, family, script))}>{tt("Exporter SVG (impression)")}</button>
        <span className="muted small">{tt("Les personnes vivantes restent anonymes dans l’export.")}</span>
      </div>
      <svg ref={ref} className="viz poster-svg" role="img" aria-label={tt("Arbre radial de toute la famille")} />
      <p className="viz-hint muted small">{tt("Survol : lignée jusqu’au centre · clic : fiche · molette : zoom")}</p>
    </div>
  );
}
