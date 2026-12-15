import { useEffect, useRef, useState } from "react";
import { select, partition, arc as d3arc, interpolate, zoom, zoomIdentity } from "d3";
import { toHierarchy, lines, clip, exportView, treeTitle, SERIES, OTHER, GOLD, SURFACE } from "../../lib/treeviz.js";
import { lineage } from "../../lib/tree.js";
import { useTranslation } from "react-i18next";

// View 2 — zoomable sunburst: the whole descendance in rings; click a branch to zoom in, the centre to go back up.
const LEVELS = 6;
// mother of a child: her id, else the name written at the import (same name = same mother), else unknown
const motherKey = d => (d.motherId != null ? d.motherId : (d.motherAr || d.motherLat) ? `txt:${(d.motherAr || d.motherLat).trim()}` : "none");

export default function SunburstView({ t, family, script, selected, onSelect, focus, girls = false }) {
  const { t: tt, i18n } = useTranslation();     // "t" is the tree here
  const ref = useRef(null), tip = useRef(null), api = useRef({});
  const zoomT = useRef(zoomIdentity);           // V0.8.22: wheel / pinch / buttons zoom, kept across rebuilds
  const [focusName, setFocusName] = useState("");
  const [legend, setLegend] = useState([]);
  // V0.8.16 → V0.8.51: descendants of the daughters: the common option « Descendance par les filles » of the tree page (whole descent)
  const [total, setTotal] = useState(0);
  // V0.8.21: the centre survives a change of option (daughters, script, language), a reload of the tree and a change of
  // view: kept per tree for the session as the path centre → root (ids), restored on the nearest one still present
  const focusKey = `tree.fan.focus.${family?.slug || ""}`;
  // V0.8.23: a man at the centre with children from several women → choice of the wives whose descendance is shown
  const [wives, setWives] = useState([]);       // [{ key, name, n }] of the centre (empty: one mother only)
  const [wf, setWf] = useState(null);            // { id: centre id, off: Set of mother keys left out }
  // V0.8.24: rotation of the fan (⟲ / ⟳, steps of 30°) and size of the names on the rings (A− / A+), remembered
  const rot = useRef(Number(localStorage.getItem("tree.fan.rot")) || 0);
  const [fs, setFs] = useState(() => Math.min(1.6, Math.max(0.6, Number(localStorage.getItem("tree.fan.font")) || 1)));
  // V0.8.54: the person selected when the fan opens (coming from another view) becomes its centre
  const askedCentre = useRef(selected ?? null);

  useEffect(() => {
    let keep = [];
    try { keep = JSON.parse(sessionStorage.getItem(focusKey) || "[]"); } catch { keep = []; }
    const size = 760, radius = size / 2, ring = radius / (LEVELS + 1);
    const h = toHierarchy(t, family, { girls });
    // wives filter: only the children of the checked mothers under the centre (the others are left out of the fan)
    let filtered = null, allKids = null;
    if (wf?.off.size) {
      const n = h.descendants().find(d => d.data.id === wf.id);
      const kept = n?.children?.filter(k => !wf.off.has(motherKey(k.data)));
      if (kept?.length) { allKids = n.children; n.children = kept; filtered = n; }
    }
    const root = h.sum(d => (d.virtual ? 0 : 1)).sort((a, b) => b.value - a.value);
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
    // smaller names (A−): smaller sectors get their name too, and longer names are cut later
    const labelVisible = d => d.y1 <= LEVELS + 1 && d.y0 >= 1 && (d.y1 - d.y0) * (d.x1 - d.x0) > 0.045 * fs;
    const cutAt = Math.round(14 / fs);
    // names stay readable whatever the rotation: turned over on the left half of the screen
    const labelTransform = d => {
      const x = (((d.x0 + d.x1) / 2) * 180) / Math.PI, y = ((d.y0 + d.y1) / 2) * ring;
      const seen = (((x + rot.current) % 360) + 360) % 360;
      return `rotate(${x - 90}) translate(${y},0) rotate(${seen < 180 ? 0 : 180})`;
    };
    const opacity = (d, p) => (visible(d.current) ? (d.data.masked ? 0.28 : Math.max(0.35, 0.95 - (d.depth - p.depth - 1) * 0.11)) : 0);

    // V0.8.22: pan & zoom of the whole drawing (wheel, pinch, drag, − / 100 % / + buttons); double click left to the arcs
    const zg = svg.append("g").attr("data-zoom", "");
    const z = zoom().scaleExtent([0.5, 8]).on("zoom", e => { zg.attr("transform", e.transform); zoomT.current = e.transform; });
    svg.call(z).on("dblclick.zoom", null);
    svg.call(z.transform, zoomT.current);
    const g = zg.append("g").attr("transform", `rotate(${rot.current})`);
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
      .style("font-size", `${(script === "lat" ? 10 : 12) * fs}px`)
      .attr("dy", "0.35em")
      .attr("fill-opacity", d => +labelVisible(d.current))
      .attr("transform", d => labelTransform(d.current))
      .text(d => (d.data.masked ? "" : clip(lines(d.data, script === "both" ? "ar" : script)[0], cutAt)));

    const centre = zg.append("g").style("cursor", "pointer").on("click", () => zoomTo(api.current.focus?.parent || root));
    centre.append("circle").attr("r", ring).attr("fill", "#12263b").attr("stroke", GOLD).attr("stroke-width", 1.5);
    const cText = centre.append("g").attr("pointer-events", "none");
    const one = d => lines(d, script === "both" ? "ar" : script)[0];
    // a spouse in the centre: first name and family name (V0.8.24)
    // the person in the centre too, with the family name of the tree when his own is not recorded (patrilineal tree)
    const withFamily = (d, tree) => {
      const fam = script === "lat" ? (d.familyLat || d.familyAr || (tree && (family?.nameLat || family?.nameAr)))
        : (d.familyAr || d.familyLat || (tree && (family?.nameAr || family?.nameLat)));
      return [one(d), fam].filter(Boolean);       // [first name, family name]
    };

    // the centre: the person (gold), under it each spouse on its own line, same size (teal), then the count (small)
    function setCentre(p) {
      const ls = lines(p.data, script);
      const sp = p.data.virtual ? [] : spousesOf(p.data).filter(x => !x.masked);
      const spl = sp.length > 3 ? [...sp.slice(0, 2).map(x => withFamily(x)), [`+${sp.length - 2}`]] : sp.map(x => withFamily(x));
      // 3 lines or more: a smaller size (the same for the person and the spouses) so that everything fits in the circle
      const small = spl.length >= 2, cut = 40, sz = small ? [" ", "sb-small"].join("") : "";
      const named = [{ parts: p.data.virtual ? [ls[0]] : withFamily(p.data, p.data.gender === "M"), cls: "sb-centre" + sz },
        ...spl.map(x => ({ parts: x, cls: "sb-centre sb-spouse" + sz }))];
      cText.selectAll("*").remove();
      // a name too long for one line (it would need a font under 11px): the family name goes to the next line
      const rows = [];
      for (const r of named) {
        const probe = cText.append("text").attr("class", r.cls).text(r.parts.join(" "));
        const len = probe.node().getComputedTextLength?.() || 0, px = parseFloat(getComputedStyle(probe.node()).fontSize) || 15;
        probe.remove();
        if (r.parts.length > 1 && len && (px * (2 * ring - 24)) / len < 11) rows.push(...r.parts.map(x => ({ text: clip(x, cut), cls: r.cls })));
        else rows.push({ text: clip(r.parts.join(" "), cut), cls: r.cls });
      }
      // V0.8.24: the number of descendants is shown under the fan (Total), not in the centre
      const LH = rows.length > 2 ? 16 : 19, hgt = rows.length * LH;
      // V0.8.24b: whole names (no « … »): a line too long for the circle at its height gets a smaller font, down to 8px
      rows.forEach((r, i) => {
        const y = -hgt / 2 + (i + 0.75) * LH;
        const el = cText.append("text").attr("class", r.cls).attr("text-anchor", "middle").attr("y", y).text(r.text);
        const mid = Math.abs(y - LH * 0.3), room = 2 * Math.sqrt(Math.max(0, ring * ring - mid * mid)) - 10;
        const len = el.node().getComputedTextLength?.() || 0;
        if (len > room && room > 0) {
          const px = parseFloat(getComputedStyle(el.node()).fontSize) || 15;
          el.style("font-size", `${Math.max(8, Math.floor((px * room) / len * 10) / 10)}px`);
          if (px * room / len < 8) el.text(clip(r.text, Math.max(6, Math.floor(r.text.length * (room / len) * (px / 8)))));
        }
      });
      centre.select("title").remove();
      centre.append("title").text(p.parent ? tt("Clic : remonter d’une génération") : "");
      setTotal(new Set(p.descendants().filter(d => !d.data.virtual && d !== p).map(d => d.data.id)).size);   // V0.8.52: each person once
      setFocusName(p.data.virtual ? "" : ls.join(" · "));
      // mothers of the centre's children (a man only): the checkboxes, when there is more than one
      const kids = (p === filtered ? allKids : p.children) || [];
      const groups = new Map();
      if (!p.data.virtual && p.data.gender === "M") for (const k of kids) {
        const key = motherKey(k.data);
        const nameOf = () => {
          if (key === "none") return tt("Mère non renseignée");
          const m = t.all?.get(key) || t.byId.get(key);
          if (m) return m.masked ? "👤" : one(m);
          const txt = script === "lat" ? (k.data.motherLat || k.data.motherAr) : (k.data.motherAr || k.data.motherLat);
          return txt || "?";
        };
        const g = groups.get(key) || groups.set(key, { key, n: 0, name: nameOf() }).get(key);
        g.n++;
      }
      setWives(groups.size > 1 ? [...groups.values()] : []);
      if (wf && wf.id !== p.data.id) setWf(null);   // another centre: every wife again
    }

    function spousesOf(d) {
      // spouses of the marriages, then the mothers of his children not married in the tree
      const out = new Map((t.spouses.get(d.id) || []).map(x => x.person).filter(Boolean).map(x => [x.id, x]));
      if (d.gender === "M") for (const k of t.children.get(d.id) || []) { const m = k.motherId != null && (t.all?.get(k.motherId) || t.byId.get(k.motherId)); if (m && !out.has(m.id)) out.set(m.id, m); }
      return [...out.values()];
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

    // rotation: the rings turn (animated), the centre stays; the names are turned over again where needed
    const rotate = deg => {
      rot.current = deg;
      try { localStorage.setItem("tree.fan.rot", String(deg)); } catch { /* private mode */ }
      g.transition().duration(450).attr("transform", `rotate(${deg})`);
      label.attr("transform", d => labelTransform(d.current));
    };
    api.current = { root, zoomTo, focus: root, z, size, rotate };
    // back to the previous centre (or its nearest ancestor still in the fan), without animation
    let start = root;
    const byId = new Map(root.descendants().filter(d => d.data.id != null && !d.data.dupKey && !d.data.virtual).map(d => [d.data.id, d]));
    if (askedCentre.current != null && byId.has(askedCentre.current)) start = byId.get(askedCentre.current);   // V0.8.54
    else if (keep.length) start = keep.map(id => byId.get(id)).find(Boolean) || root;
    askedCentre.current = null;      // only when the fan opens: later rebuilds keep the centre chosen in the fan
    if (start !== root) zoomTo(start, true); else setCentre(root);
  }, [t, family, script, i18n.language, girls, wf, fs]);   // eslint-disable-line react-hooks/exhaustive-deps

  // external focus (search / card links): zoom on the person's father so the person is visible in its branch
  const mounted = useRef(false);
  useEffect(() => {
    // V0.8.54: a focus request made before the fan opened is not replayed (the selected person is already the centre)
    if (!mounted.current) { mounted.current = true; return; }
    if (!focus?.id || !api.current.root) return;
    const n = api.current.root.descendants().find(d => d.data.id === focus.id && !d.data.dupKey) || api.current.root.descendants().find(d => d.data.id === focus.id);
    if (n) api.current.zoomTo(n.children ? n : n.parent);
  }, [focus?.n]);   // eslint-disable-line react-hooks/exhaustive-deps

  const toggleWife = key => {
    const id = api.current.focus?.data.id;
    const off = new Set(wf?.id === id ? wf.off : []);
    if (off.has(key)) off.delete(key);
    else { if (wives.length - off.size <= 1) return; off.add(key); }   // at least one wife stays checked
    setWf(off.size ? { id, off } : null);
  };
  const zoomBy = f => select(ref.current).transition().duration(250).call(api.current.z.scaleBy, f);
  const zoom100 = () => { select(ref.current).transition().duration(300).call(api.current.z.transform, zoomIdentity); api.current.rotate(0); };
  const turn = step => api.current.rotate(rot.current + step);
  const font = f => setFs(v => { const n = Math.round(Math.min(1.6, Math.max(0.6, v + f)) * 10) / 10; localStorage.setItem("tree.fan.font", String(n)); return n; });
  // the whole fan as drawn (centre, colours, names), whatever the zoom: the full circle of the view
  const exportImage = format => {
    const safe = s => String(s || "").replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "");
    const f = api.current.focus, who = f && !f.data.virtual ? safe(lines(f.data, "lat")[0]) : "";
    const base = ["eventail", safe(family?.nameLat || family?.slug) || "arbre", who].filter(Boolean).join("-");
    const r = api.current.size / 2;
    exportView(ref.current, `${base}.${format}`, format, SURFACE, { x: -r, y: -r, width: 2 * r, height: 2 * r }, treeTitle(f?.data, family, script));
  };

  return (
    <div className="viz-wrap sunburst">
      <div className="viz-tools">
        <div className="seg zoom-seg" role="group" aria-label={tt("Zoom")}>
          <button className="seg-btn" onClick={() => zoomBy(1 / 1.3)} title={tt("Dézoomer")} aria-label={tt("Dézoomer")}>−</button>
          <button className="seg-btn" onClick={zoom100} title={tt("Taille réelle (100 %)")}>100 %</button>
          <button className="seg-btn" onClick={() => zoomBy(1.3)} title={tt("Zoomer")} aria-label={tt("Zoomer")}>+</button>
        </div>
        <div className="seg" role="group" aria-label={tt("Rotation")}>
          <button className="seg-btn sb-turn" onClick={() => turn(-30)} title={tt("Tourner vers la gauche")} aria-label={tt("Tourner vers la gauche")}>⟲</button>
          <button className="seg-btn sb-turn" onClick={() => turn(30)} title={tt("Tourner vers la droite")} aria-label={tt("Tourner vers la droite")}>⟳</button>
        </div>
        <div className="seg" role="group" aria-label={tt("Taille des noms")}>
          <button className="seg-btn" onClick={() => font(-0.1)} disabled={fs <= 0.6} title={tt("Noms plus petits (plus de noms visibles)")} aria-label={tt("Noms plus petits (plus de noms visibles)")}><small>A</small>−</button>
          <button className="seg-btn" onClick={() => font(0.1)} disabled={fs >= 1.6} title={tt("Noms plus grands")} aria-label={tt("Noms plus grands")}>A+</button>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => api.current.zoomTo(api.current.root)}>{tt("Vue d’ensemble")}</button>
        {selected && <button className="btn btn-ghost btn-sm" onClick={() => {
          const n = api.current.root.descendants().find(d => d.data.id === selected && !d.data.dupKey) || api.current.root.descendants().find(d => d.data.id === selected);
          if (n) api.current.zoomTo(n.children ? n : n.parent);
        }}>{tt("Zoomer sur la sélection")}</button>}
        <button className="btn btn-ghost btn-sm" onClick={() => exportImage("png")}>{tt("Exporter PNG")}</button>
        <button className="btn btn-ghost btn-sm hide-mobile" onClick={() => exportImage("svg")}>{tt("Exporter SVG (impression)")}</button>
        {focusName && <span className="muted small">{tt("Centre :")} <bdi>{focusName}</bdi></span>}
      </div>
      {wives.length > 1 && (
        <div className="viz-tools sb-wives" role="group" aria-label={tt("Épouses")}>
          <span className="small"><strong>{tt("Épouses :")}</strong></span>
          {wives.map(w => (
            <label key={w.key} className="small sb-wife">
              <input type="checkbox" checked={!wf?.off.has(w.key)} onChange={() => toggleWife(w.key)} />{" "}
              <bdi dir="auto">{w.name}</bdi> <span className="muted">({tt("{{n}} enfant(s)", { n: w.n })})</span>
            </label>
          ))}
        </div>
      )}
      <svg ref={ref} className="viz sb" role="img" aria-label={tt("Éventail solaire de la descendance")} />
      <div ref={tip} className="viz-tip" role="tooltip" />
      {legend.length > 1 && (
        <ul className="viz-legend" aria-label={tt("Branches")}>
          {legend.map((l, i) => <li key={i}><span className="sw" style={{ background: l.color }} /><bdi dir="auto">{l.name}</bdi> <span className="muted">{l.n}</span></li>)}
        </ul>
      )}
      <p className="sb-total"><strong>{total === 0 && focusName ? tt("Aucun descendant affiché") : tt("Total : {{n}} descendant(s)", { n: total })}</strong></p>
      <p className="viz-hint muted small">{tt("Chaque anneau est une génération · la taille d’une branche = nombre de descendants · clic : zoomer · centre : remonter · couleurs = branches du centre")} · {tt("molette ou − / + : agrandir · glisser : déplacer")}</p>
    </div>
  );
}
