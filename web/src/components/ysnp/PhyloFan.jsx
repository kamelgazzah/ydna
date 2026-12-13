import { useEffect, useRef, useState } from "react";
import { select, hierarchy, partition, arc as d3arc, interpolate, zoom, zoomIdentity } from "d3";
import { useTranslation } from "react-i18next";
import { clip, exportView, fileSafe, SERIES, OTHER, GOLD, SURFACE } from "../../lib/treeviz.js";
import { locale } from "../../i18n/index.js";

const nf = n => new Intl.NumberFormat(locale()).format(n);

// V0.8.26 — Y-SNP « Éventail »: the sub-branches of the centre branch in rings (6 levels); the size of a branch is the
// number of its sub-branches. Same rules as the fan of the family tree: the centre is kept (per tree, for the session),
// rotation ⟲ / ⟳, size of the names A− / A+, zoom − / 100 % / +, PNG / SVG export with the title block, legend, total.
const LEVELS = 6;
const STEM = "#3d5670";     // branches above the coloured level

export default function PhyloFan({ tree, slug, sel, onSelect, focusN, hidePara }) {
  const { t, i18n } = useTranslation();
  const ref = useRef(null), tip = useRef(null), api = useRef({});
  const zoomT = useRef(zoomIdentity);
  const focusKey = `ysnp.fan.focus.${slug || ""}`;
  const rot = useRef(Number(localStorage.getItem("ysnp.fan.rot")) || 0);
  const [fs, setFs] = useState(() => Math.min(1.6, Math.max(0.6, Number(localStorage.getItem("ysnp.fan.font")) || 1)));
  const [legend, setLegend] = useState([]);
  const [total, setTotal] = useState(0);
  const [focusName, setFocusName] = useState("");

  useEffect(() => {
    if (!tree?.root) return;
    let keep = [];
    try { keep = JSON.parse(sessionStorage.getItem(focusKey) || "[]"); } catch { keep = []; }
    const size = 760, radius = size / 2, ring = radius / (LEVELS + 1);
    const root = hierarchy(tree.root, n => n.children.filter(c => !(hidePara && c.paragroup)))
      .sum(() => 1).sort((a, b) => b.value - a.value || String(a.data.name).localeCompare(String(b.data.name)));
    partition().size([2 * Math.PI, root.height + 1])(root);
    root.each(d => (d.current = d));

    const svg = select(ref.current).attr("viewBox", [-radius, -radius, size, size]);
    svg.selectAll("*").remove();
    const arc = d3arc()
      .startAngle(d => d.x0).endAngle(d => d.x1)
      .padAngle(d => Math.min((d.x1 - d.x0) / 2, 0.004)).padRadius(radius / 2)
      .innerRadius(d => d.y0 * ring).outerRadius(d => Math.max(d.y0 * ring, d.y1 * ring - 1.5));

    // colours: sub-branches of the centre, fixed order by size (validated palette), deeper = more transparent
    let colorOf = () => OTHER;
    // one sub-branch holding nearly everything (J-SK1382 → J-L192): the colours go to the first level that really divides
    const recolor = p => {
      let base = p;
      while (base.children?.[0]?.children?.length && base.children[0].value >= 0.9 * (base.value - 1)) base = base.children[0];
      const kids = base.children || [];
      const map = new Map(kids.map((k, i) => [k, i < SERIES.length ? SERIES[i] : OTHER]));
      setLegend([
        ...kids.slice(0, SERIES.length).map((k, i) => ({ color: SERIES[i], name: k.data.name, n: k.value })),
        ...(kids.length > SERIES.length ? [{ color: OTHER, name: t("Autres ({{n}})", { n: kids.length - SERIES.length }), n: kids.slice(SERIES.length).reduce((s, k) => s + k.value, 0) }] : []),
      ]);
      colorOf = d => { let n = d; while (n.parent && n.parent !== base) n = n.parent; return map.get(n) || STEM; };
    };
    recolor(root);
    const visible = d => d.y1 <= LEVELS + 1 && d.y0 >= 1 && d.x1 > d.x0;
    const labelVisible = d => d.y1 <= LEVELS + 1 && d.y0 >= 1 && (d.y1 - d.y0) * (d.x1 - d.x0) > 0.045 * fs;
    const cutAt = Math.round(14 / fs);
    const labelTransform = d => {
      const x = (((d.x0 + d.x1) / 2) * 180) / Math.PI, y = ((d.y0 + d.y1) / 2) * ring;
      const seen = (((x + rot.current) % 360) + 360) % 360;
      return `rotate(${x - 90}) translate(${y},0) rotate(${seen < 180 ? 0 : 180})`;
    };
    const opa = (d, p) => (d.data.paragroup ? 0.3 : Math.max(0.35, 0.95 - (d.depth - p.depth - 1) * 0.11));

    const zg = svg.append("g").attr("data-zoom", "");
    const z = zoom().scaleExtent([0.5, 8]).on("zoom", e => { zg.attr("transform", e.transform); zoomT.current = e.transform; });
    svg.call(z).on("dblclick.zoom", null);
    svg.call(z.transform, zoomT.current);
    const g = zg.append("g").attr("transform", `rotate(${rot.current})`);
    const path = g.append("g").selectAll("path").data(root.descendants().slice(1)).join("path")
      .attr("fill", d => colorOf(d))
      .attr("fill-opacity", d => (visible(d.current) ? opa(d, root) : 0))
      .attr("stroke", SURFACE).attr("stroke-width", 1)
      .attr("pointer-events", d => (visible(d.current) ? "auto" : "none"))
      .attr("d", d => arc(d.current))
      .style("cursor", "pointer")
      .on("click", (e, d) => { onSelect(d.data.id); zoomTo(d.children ? d : d.parent); })
      .on("mousemove", (e, d) => showTip(e, d))
      .on("mouseleave", () => { tip.current.style.opacity = 0; });

    const label = g.append("g").attr("pointer-events", "none").attr("text-anchor", "middle").style("user-select", "none")
      .selectAll("text").data(root.descendants().slice(1)).join("text")
      .attr("class", "sb-lat").attr("direction", "ltr")
      .style("font-size", `${10 * fs}px`)
      .attr("dy", "0.35em")
      .attr("fill-opacity", d => +labelVisible(d.current))
      .attr("transform", d => labelTransform(d.current))
      .text(d => clip(d.data.name, cutAt));

    const centre = zg.append("g").style("cursor", "pointer").on("click", () => zoomTo(api.current.focus?.parent || root));
    centre.append("circle").attr("r", ring).attr("fill", "#12263b").attr("stroke", GOLD).attr("stroke-width", 1.5);
    const cText = centre.append("g").attr("pointer-events", "none");

    // the centre: the branch name (gold) and, smaller, its own SNPs
    function setCentre(p) {
      cText.selectAll("*").remove();
      const el = cText.append("text").attr("class", "sb-centre").attr("text-anchor", "middle").attr("direction", "ltr").attr("y", -2).text(p.data.name);
      const len = el.node().getComputedTextLength?.() || 0, room = 2 * ring - 14;
      if (len > room) { const px = parseFloat(getComputedStyle(el.node()).fontSize) || 15; el.style("font-size", `${Math.max(8, Math.floor((px * room) / len * 10) / 10)}px`); }
      cText.append("text").attr("class", "sb-centre-sub").attr("text-anchor", "middle").attr("y", 16).text(t("{{n}} SNP", { n: nf(p.data.snps?.length || 0) }));
      centre.select("title").remove();
      centre.append("title").text(p.parent ? t("Clic : remonter d’un niveau") : "");
      setTotal(p.value - 1);
      setFocusName(p.data.name);
    }

    function zoomTo(p, instant) {
      if (!p) return;
      api.current.focus = p;
      try { sessionStorage.setItem(focusKey, JSON.stringify(p.ancestors().map(d => d.data.id))); } catch { /* private mode */ }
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
        .attr("fill", d => colorOf(d))
        .attr("fill-opacity", d => (visible(d.target) ? opa(d, p) : 0))
        .attr("pointer-events", d => (visible(d.target) ? "auto" : "none"))
        .attrTween("d", d => () => arc(d.current));
      label.filter(function (d) { return +this.getAttribute("fill-opacity") || labelVisible(d.target); }).transition(tr)
        .attr("fill-opacity", d => +labelVisible(d.target))
        .attrTween("transform", d => () => labelTransform(d.current));
    }

    function showTip(e, d) {
      const el = tip.current, box = ref.current.parentNode.getBoundingClientRect();
      el.innerHTML = "";
      const b = document.createElement("strong"); b.textContent = d.ancestors().slice(0, 3).map(a => a.data.name).join(" ← "); b.dir = "ltr"; el.appendChild(b);
      const s = document.createElement("div"); s.className = "muted small";
      s.textContent = t("{{snp}} SNP · {{n}} sous-branche(s)", { snp: nf(d.data.snps?.length || 0), n: nf(d.value - 1) });
      el.appendChild(s);
      el.style.left = `${e.clientX - box.left + 14}px`; el.style.top = `${e.clientY - box.top + 14}px`; el.style.opacity = 1;
    }

    const rotate = deg => {
      rot.current = deg;
      try { localStorage.setItem("ysnp.fan.rot", String(deg)); } catch { /* private mode */ }
      g.transition().duration(450).attr("transform", `rotate(${deg})`);
      label.attr("transform", d => labelTransform(d.current));
    };
    api.current = { root, zoomTo, focus: root, z, size, rotate };
    let start = root;
    if (keep.length) {
      const byId = new Map(root.descendants().map(d => [d.data.id, d]));
      start = keep.map(id => byId.get(id)).find(Boolean) || root;
    }
    if (start !== root) zoomTo(start, true); else setCentre(root);
  }, [tree, hidePara, i18n.language, fs]);   // eslint-disable-line react-hooks/exhaustive-deps

  // « centre on the selection » from the other parts of the page (search, list): the branch's parent at the centre
  const toSel = () => {
    const n = api.current.root?.descendants().find(d => d.data.id === sel);
    if (n) api.current.zoomTo(n.children ? n : n.parent || n);
  };
  useEffect(() => { if (focusN && sel != null) toSel(); }, [focusN]);   // eslint-disable-line react-hooks/exhaustive-deps

  const zoomBy = f => select(ref.current).transition().duration(250).call(api.current.z.scaleBy, f);
  const zoom100 = () => { select(ref.current).transition().duration(300).call(api.current.z.transform, zoomIdentity); api.current.rotate(0); };
  const turn = step => api.current.rotate(rot.current + step);
  const font = f => setFs(v => { const n = Math.round(Math.min(1.6, Math.max(0.6, v + f)) * 10) / 10; localStorage.setItem("ysnp.fan.font", String(n)); return n; });
  const exportImage = format => {
    const name = api.current.focus?.data.name || tree?.root?.name;
    const r = api.current.size / 2;
    exportView(ref.current, `eventail-${fileSafe(name)}.${format}`, format, SURFACE, { x: -r, y: -r, width: 2 * r, height: 2 * r }, t("Arbre Y-SNP de {{name}}", { name }));
  };

  return (
    <div className="viz-wrap sunburst ph-fan">
      <div className="viz-tools">
        <div className="seg zoom-seg" role="group" aria-label={t("Zoom")}>
          <button className="seg-btn" onClick={() => zoomBy(1 / 1.3)} title={t("Dézoomer")} aria-label={t("Dézoomer")}>−</button>
          <button className="seg-btn" onClick={zoom100} title={t("Taille réelle (100 %)")}>100 %</button>
          <button className="seg-btn" onClick={() => zoomBy(1.3)} title={t("Zoomer")} aria-label={t("Zoomer")}>+</button>
        </div>
        <div className="seg" role="group" aria-label={t("Rotation")}>
          <button className="seg-btn sb-turn" onClick={() => turn(-30)} title={t("Tourner vers la gauche")} aria-label={t("Tourner vers la gauche")}>⟲</button>
          <button className="seg-btn sb-turn" onClick={() => turn(30)} title={t("Tourner vers la droite")} aria-label={t("Tourner vers la droite")}>⟳</button>
        </div>
        <div className="seg" role="group" aria-label={t("Taille des noms")}>
          <button className="seg-btn" onClick={() => font(-0.1)} disabled={fs <= 0.6} title={t("Noms plus petits (plus de noms visibles)")} aria-label={t("Noms plus petits (plus de noms visibles)")}><small>A</small>−</button>
          <button className="seg-btn" onClick={() => font(0.1)} disabled={fs >= 1.6} title={t("Noms plus grands")} aria-label={t("Noms plus grands")}>A+</button>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => api.current.zoomTo(api.current.root)}>{t("Vue d’ensemble")}</button>
        {sel != null && <button className="btn btn-ghost btn-sm" onClick={toSel}>{t("Zoomer sur la sélection")}</button>}
        <button className="btn btn-ghost btn-sm" onClick={() => exportImage("png")}>{t("Exporter PNG")}</button>
        <button className="btn btn-ghost btn-sm hide-mobile" onClick={() => exportImage("svg")}>{t("Exporter SVG (impression)")}</button>
        {focusName && <span className="muted small">{t("Centre :")} <bdi dir="ltr">{focusName}</bdi></span>}
      </div>
      <svg ref={ref} className="viz sb" role="img" aria-label={t("Éventail des sous-branches")} />
      <div ref={tip} className="viz-tip" role="tooltip" />
      {legend.length > 1 && (
        <ul className="viz-legend" aria-label={t("Branches")}>
          {legend.map((l, i) => <li key={i}><span className="sw" style={{ background: l.color }} /><bdi dir="ltr">{l.name}</bdi> <span className="muted">{nf(l.n)}</span></li>)}
        </ul>
      )}
      <p className="sb-total"><strong>{t("Total : {{n}} sous-branche(s)", { n: nf(total) })}</strong></p>
      <p className="viz-hint muted small">{t("Chaque anneau est un niveau de sous-branches · la taille d’une branche = nombre de ses sous-branches · clic : zoomer · centre : remonter · couleurs = branches du centre")} · {t("molette ou − / + : agrandir · glisser : déplacer")}</p>
    </div>
  );
}
