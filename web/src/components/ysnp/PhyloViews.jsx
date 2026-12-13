import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { locale } from "../../i18n/index.js";
import { select, zoom, zoomIdentity, hierarchy, cluster, scaleLinear } from "d3";
import { exportView, SURFACE } from "../../lib/treeviz.js";
import { visibleCenter } from "../Sheet.jsx";
import { useFlags, SvgFlags, FlagDefs, FlagStack } from "./Flags.jsx";

// V0.6.13 — phylogenetic views of a Y-SNP tree, beside List / Tree / Timeline. They share the selection, the opened
// branches, the « hide paragroups » filter and the scope (from / up to a branch) with the other views.
//  - Chronogram: right-angle tree on a time axis — each branch point is placed at its TMRCA (YFull estimate), so
//    the horizontal length of a branch is time; the branches still open at the tips go on (dashed) to the present.
//  - SNP phylogram: same tree, the horizontal length of a branch is its number of SNPs (distance from the root).
//  - Circular tree: radial dendrogram, all tips on the outer circle.
//  - Lineage path: ladder from the root to the selected branch, with the ages and the SNPs of each step.
const nf = n => new Intl.NumberFormat(locale()).format(n);
const ROUND = n => Math.round(n / 100) * 100;
const year = bp => 1950 - bp;
const NOW = new Date().getFullYear();
const safe = s => String(s || "").replace(/[^\w-]+/g, "_");
const short = (s, n = 20) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

function usePath(tree, sel) {
  return useMemo(() => {
    const s = new Set();
    for (let p = tree.byId.get(sel); p; p = tree.byId.get(p.parentId)) s.add(p.id);
    return s;
  }, [tree, sel]);
}

/** Pan / zoom on an SVG (d3-zoom), « fit » the drawing, centre a point */
function useZoom(svgRef, gRef, fitKey) {
  const zoomRef = useRef(null), fitted = useRef(null);
  useEffect(() => {
    const z = zoom().scaleExtent([0.1, 4]).on("zoom", e => gRef.current?.setAttribute("transform", e.transform));
    select(svgRef.current).call(z).on("dblclick.zoom", null);
    zoomRef.current = z;
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const fit = (dur = 500) => {
    const svg = svgRef.current, g = gRef.current;
    if (!svg || !g) return;
    const box = g.getBBox(), r = svg.getBoundingClientRect();
    if (!box.width || !r.width) return;
    const k = Math.max(0.1, Math.min(1.4, (r.width - 40) / box.width, (r.height - 40) / box.height));
    const tr = zoomIdentity.translate(r.width / 2 - (box.x + box.width / 2) * k, r.height / 2 - (box.y + box.height / 2) * k).scale(k);
    select(svg).transition().duration(dur).call(zoomRef.current.transform, tr);
  };
  const center = (p, dur = 600) => {
    const svg = svgRef.current;
    if (!p || !svg) return;
    const c = visibleCenter(svg), k = Math.max(select(svg).property("__zoom")?.k || 1, 0.9);
    select(svg).transition().duration(dur).call(zoomRef.current.transform, zoomIdentity.translate(c.x - p.x * k, c.y - p.y * k).scale(k));
  };
  const zoomBy = f => select(svgRef.current).transition().duration(250).call(zoomRef.current.scaleBy, f);
  useEffect(() => { if (fitted.current !== fitKey) { fitted.current = fitKey; fit(0); } });   // eslint-disable-line react-hooks/exhaustive-deps
  return { fit, center, zoomBy };
}

function Tools({ t, z, sel, center, svgRef, name, root, extra }) {
  const ex = f => exportView(svgRef.current, `${safe(name)}.${f}`, f, SURFACE, null, t("Arbre Y-SNP de {{name}}", { name: root }));   // V0.8.25: title block
  return (
    <div className="viz-tools">
      {extra}
      <div className="seg zoom-seg" role="group" aria-label={t("Zoom")}>
        <button className="seg-btn" onClick={() => z.zoomBy(1 / 1.3)} aria-label={t("Zoom arrière")}>−</button>
        <button className="seg-btn" onClick={() => z.zoomBy(1.3)} aria-label={t("Zoom avant")}>+</button>
      </div>
      <button className="btn btn-ghost btn-sm fit-btn" onClick={() => z.fit()}>{t("Tout voir")}</button>
      <button className="btn btn-ghost btn-sm" onClick={center} disabled={sel == null}>{t("Centrer la sélection")}</button>
      <button className="btn btn-ghost btn-sm" onClick={() => ex("png")} title={t("Image de toutes les branches ouvertes")}>{t("Exporter PNG")}</button>
      <button className="btn btn-ghost btn-sm hide-mobile" onClick={() => ex("svg")}>{t("Exporter SVG (impression)")}</button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Chronogram and SNP phylogram: right-angle tree, x = time or number of SNPs, y = one row per tip
// ---------------------------------------------------------------------------------------------------------------
const ROW = 22;

export function PhyloElbow({ mode, tree, open, toggle, sel, onSelect, focusN, hidePara, info }) {
  const { t } = useTranslation();
  const fl = useFlags();
  const svgRef = useRef(null), gRef = useRef(null);
  const chrono = mode === "chrono";
  const kidsOf = n => (open.has(n.id) ? n.children.filter(c => !(hidePara && c.paragroup)) : []);
  const path = usePath(tree, sel);

  const lay = useMemo(() => {
    const pos = new Map(), rows = [];
    // x: chronogram = calendar year of the TMRCA (formation if unknown, else parent's); phylogram = SNPs from the root
    const val = new Map();
    const walkX = (n, pv) => {
      let v;
      if (chrono) v = n.tmrca > 0 ? year(n.tmrca) : n.formed > 0 ? year(n.formed) : pv ?? year(0);
      else v = (pv ?? 0) + n.snps.length;
      if (pv != null && chrono && v < pv) v = pv;     // a child is never older than its parent on the drawing
      val.set(n.id, v);
      kidsOf(n).forEach(c => walkX(c, v));
    };
    walkX(tree.root, null);
    const vals = [...val.values()];
    const lo = chrono ? Math.min(...vals, year(tree.root.formed || 0)) : 0;
    const hi = chrono ? NOW : Math.max(1, ...vals);
    const span = chrono ? 1100 : Math.min(1100, Math.max(500, (hi - lo) * 9));
    const x = scaleLinear().domain([lo, hi]).range([0, span]).nice();
    // y: tips one after the other, a branch point in the middle of its children
    let tip = 0;
    const walkY = n => {
      const kids = kidsOf(n);
      let y;
      if (!kids.length) y = tip++ * ROW;
      else { const ys = kids.map(walkY); y = (ys[0] + ys[ys.length - 1]) / 2; }
      pos.set(n.id, { x: x(val.get(n.id)), y, n });
      rows.push(n);
      return y;
    };
    walkY(tree.root);
    const rootX = chrono && tree.root.formed > 0 ? x(year(tree.root.formed)) : x(lo) - 20;
    return { pos, rows, x, height: Math.max(1, tip) * ROW, rootX, span };
  }, [tree, open, hidePara, chrono]);   // eslint-disable-line react-hooks/exhaustive-deps

  const z = useZoom(svgRef, gRef, `${mode}`);
  const center = () => { const p = lay.pos.get(sel); if (p) z.center(p); };
  useEffect(() => { if (focusN) center(); }, [focusN]);   // eslint-disable-line react-hooks/exhaustive-deps

  const ticks = lay.x.ticks(8);
  const yearLabel = y => (y < 0 ? t("{{y}} av. J.-C.", { y: nf(-y) }) : nf(y));
  const nodes = [...lay.pos.values()];
  const H = lay.height;

  return (
    <div className="viz-wrap ph-viz">
      <Tools t={t} z={z} sel={sel} center={center} svgRef={svgRef} root={tree.root.name} name={`${info.root}-${chrono ? "chronogramme" : "phylogramme"}`} />
      <svg ref={svgRef} className="viz graph ph-graph ph-elbow" dir="ltr" role="img"
           aria-label={chrono ? t("Chronogramme : arbre sur l’axe du temps") : t("Phylogramme : longueur des branches en nombre de SNP")}>
        <FlagDefs />
        <g data-zoom="" ref={gRef}>
          {/* axis */}
          <g className="ph-eaxis">
            {ticks.map(v => (
              <g key={v} transform={`translate(${lay.x(v)},0)`}>
                <line y1={-14} y2={H + 4} />
                <text y={-20} textAnchor="middle">{chrono ? yearLabel(v) : nf(v)}</text>
              </g>
            ))}
            <text className="ph-eaxis-cap" x={chrono ? lay.x(lay.x.domain()[0]) : 0} y={-40}>{chrono ? t("Années (calendrier) — position = ancêtre commun (TMRCA)") : t("Nombre de SNP depuis la racine")}</text>
            {chrono && <text className="ph-eaxis-cap" x={lay.x(NOW)} y={-40} textAnchor="end">{t("aujourd’hui")}</text>}
          </g>
          {/* branches: horizontal = the branch itself, vertical = the branch point of the parent */}
          <g className="ph-elinks">
            {nodes.map(({ n, x, y }) => {
              const parent = n.parentId != null ? lay.pos.get(n.parentId) : null;
              const px = parent ? parent.x : lay.rootX;
              const kids = kidsOf(n);
              const on = path.has(n.id);
              return (
                <g key={n.id} className={on ? "hl" : undefined}>
                  {parent && <line className="ph-ev" x1={px} x2={px} y1={parent.y} y2={y} />}
                  <line className="ph-eh" x1={px} x2={x} y1={y} y2={y} />
                  {chrono && !kids.length && <line className="ph-etip" x1={x} x2={lay.x(NOW)} y1={y} y2={y} />}
                  {chrono && n.tmrcaLow > 0 && n.tmrcaHigh > 0 && (
                    <rect className="ph-eci" x={lay.x(year(n.tmrcaHigh))} width={Math.max(1, lay.x(year(n.tmrcaLow)) - lay.x(year(n.tmrcaHigh)))} y={y - 4} height={8} rx={3} />
                  )}
                </g>
              );
            })}
          </g>
          <g className="ph-enodes">
            {nodes.map(({ n, x, y }) => {
              const all = n.children.filter(c => !(hidePara && c.paragroup)).length, isOpen = open.has(n.id);
              const cls = ["ph-en", sel === n.id && "sel", sel !== n.id && path.has(n.id) && "hl", n.paragroup && "para", !n.inSource && "gone",
                chrono && !(n.tmrca > 0) && "noage", fl.mark(n.id)].filter(Boolean).join(" ");
              const lx = chrono && !kidsOf(n).length ? lay.x(NOW) : x;
              const meta = chrono ? (n.tmrca > 0 ? t("≈ {{n}} ans", { n: nf(ROUND(n.tmrca)) }) : t("âge inconnu")) : t("{{n}} SNP", { n: n.snps.length });
              return (
                <g key={n.id} className={cls} onClick={() => onSelect(n.id)}>
                  <title>{n.name} — {meta}</title>
                  <rect className="ph-ehit" x={Math.min(x, lx) - 6} y={y - ROW / 2} width={Math.abs(lx - x) + 190} height={ROW} />
                  <circle className="ph-edot" cx={x} cy={y} r={sel === n.id ? 5.5 : 4} />
                  {fl.show && <SvgFlags items={fl.of(n.id, !kidsOf(n).length)} x={x - 7} y={y - 9} size={fl.phone ? 11 : 13} max={fl.max} anchor="end" />}
                  {all > 0 && (
                    <g className="ph-etog" transform={`translate(${lx + 12},${y})`} onClick={e => { e.stopPropagation(); toggle(n.id); }}>
                      <circle r={7} /><text y={4} textAnchor="middle">{isOpen ? "−" : "+"}</text>
                    </g>
                  )}
                  <text className="ph-elbl" x={lx + (all > 0 ? 24 : 9)} y={y + 4}>{short(n.name, 24)}<tspan className="ph-emeta" dx={6}>{meta}</tspan></text>
                </g>
              );
            })}
          </g>
        </g>
      </svg>
      <ul className="viz-legend">
        {chrono
          ? <>
              <li><span className="ph-lg stem" />{t("branche : de l’ancêtre commun de la branche parente au sien")}</li>
              <li><span className="ph-lg ci" />{t("intervalle de confiance à 95 %")}</li>
              <li><span className="ph-lg dash" />{t("lignées jusqu’à aujourd’hui")}</li>
              <li className="muted">{t("Âges YFull en années avant 1950")}</li>
            </>
          : <>
              <li><span className="ph-lg stem" />{t("longueur d’une branche = nombre de ses SNP")}</li>
              <li className="muted">{t("Une branche longue a accumulé beaucoup de mutations : souvent une longue période sans ramification connue.")}</li>
            </>}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Circular tree
// ---------------------------------------------------------------------------------------------------------------
export function PhyloRadial({ tree, open, toggle, sel, onSelect, focusN, hidePara, info }) {
  const { t } = useTranslation();
  const fl = useFlags();
  const svgRef = useRef(null), gRef = useRef(null);
  const path = usePath(tree, sel);
  const lay = useMemo(() => {
    const root = hierarchy(tree.root, n => (open.has(n.id) ? n.children.filter(c => !(hidePara && c.paragroup)) : null));
    const tips = root.leaves().length;
    const R = Math.max(220, (tips * 17) / (2 * Math.PI));
    cluster().size([2 * Math.PI, R]).separation((a, b) => (a.parent === b.parent ? 1 : 1.6))(root);
    const xy = d => ({ x: d.y * Math.cos(d.x - Math.PI / 2), y: d.y * Math.sin(d.x - Math.PI / 2) });
    const pos = new Map();
    root.each(d => pos.set(d.data.id, { ...xy(d), d }));
    return { root, pos, R };
  }, [tree, open, hidePara]);
  const z = useZoom(svgRef, gRef, "radial");
  const center = () => { const p = lay.pos.get(sel); if (p) z.center(p); };
  useEffect(() => { if (focusN) center(); }, [focusN]);   // eslint-disable-line react-hooks/exhaustive-deps

  // link: arc at the parent's radius, then straight out along the child's angle
  const linkPath = (p, c) => {
    const r = p.y, a0 = p.x - Math.PI / 2, a1 = c.x - Math.PI / 2;
    const s = { x: r * Math.cos(a0), y: r * Math.sin(a0) }, m = { x: r * Math.cos(a1), y: r * Math.sin(a1) }, e = { x: c.y * Math.cos(a1), y: c.y * Math.sin(a1) };
    const sweep = a1 > a0 ? 1 : 0, large = Math.abs(a1 - a0) > Math.PI ? 1 : 0;
    return r > 0 ? `M${s.x},${s.y}A${r},${r} 0 ${large} ${sweep} ${m.x},${m.y}L${e.x},${e.y}` : `M0,0L${e.x},${e.y}`;
  };
  const nodes = lay.root.descendants();
  return (
    <div className="viz-wrap ph-viz">
      <Tools t={t} z={z} sel={sel} center={center} svgRef={svgRef} root={tree.root.name} name={`${info.root}-circulaire`} />
      <svg ref={svgRef} className="viz graph ph-graph ph-radial" dir="ltr" role="img" aria-label={t("Arbre circulaire")}>
        <FlagDefs />
        <g data-zoom="" ref={gRef}>
          <circle className="ph-rring" r={lay.R} />
          <g className="ph-rlinks">
            {nodes.filter(d => d.parent).map(d => <path key={d.data.id} className={path.has(d.data.id) ? "g-link hl" : "g-link"} d={linkPath(d.parent, d)} />)}
          </g>
          <g>
            {nodes.map(d => {
              const n = d.data, p = lay.pos.get(n.id), leaf = !d.children;
              const all = n.children.filter(c => !(hidePara && c.paragroup)).length, isOpen = open.has(n.id);
              const deg = (d.x * 180) / Math.PI - 90, flip = d.x > Math.PI;
              const cls = ["ph-rn", sel === n.id && "sel", sel !== n.id && path.has(n.id) && "hl", n.paragroup && "para", !n.inSource && "gone", fl.mark(n.id)].filter(Boolean).join(" ");
              // V0.7.10: a crown of flags around the tips, between the dot and the name
              const items = fl.show && leaf ? fl.of(n.id, true) : null, fs = fl.phone ? 11 : 13;
              const fw = items ? fs + (Math.min(items.length, fl.max) - 1) * fs * 0.72 + 6 : 0, r0 = d.y + (all > 0 ? 22 : 8);
              return (
                <g key={n.id} className={cls} onClick={() => onSelect(n.id)}>
                  <title>{n.name}{n.tmrca > 0 ? ` — ${t("≈ {{n}} ans", { n: nf(ROUND(n.tmrca)) })}` : ""}</title>
                  <circle className="ph-edot" cx={p.x} cy={p.y} r={sel === n.id ? 5.5 : d.depth === 0 ? 6 : 3.5} />
                  {(leaf || sel === n.id || d.depth === 0) && (
                    <g transform={`rotate(${deg} 0 0) translate(${r0 + fw},0) ${flip ? "rotate(180)" : ""}`}>
                      <text className="ph-elbl" y={4} textAnchor={flip ? "end" : "start"}>{short(n.name, 22)}</text>
                    </g>
                  )}
                  {items && <SvgFlags items={items} size={fs} max={fl.max} ray={{ angle: d.x - Math.PI / 2, r: r0 - 2 }} />}
                  {all > 0 && (
                    <g className="ph-etog" transform={`rotate(${deg} 0 0) translate(${d.y + 12},0)`} onClick={e => { e.stopPropagation(); toggle(n.id); }}>
                      <circle r={7} /><text y={4} textAnchor="middle" transform={flip ? "rotate(180)" : undefined}>{isOpen ? "−" : "+"}</text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </g>
      </svg>
      <p className="viz-hint muted small">{t("Racine au centre, une branche par rayon ; noms affichés pour les extrémités et la sélection · « + » pour déplier · en doré : chemin de la branche sélectionnée")}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Lineage path: ladder from the root to the selected branch
// ---------------------------------------------------------------------------------------------------------------
export function PhyloLadder({ tree, sel, onSelect }) {
  const { t } = useTranslation();
  const fl = useFlags();
  const [snpsOpen, setSnpsOpen] = useState(() => new Set());
  const steps = useMemo(() => {
    const out = [];
    for (let p = tree.byId.get(sel); p; p = tree.byId.get(p.parentId)) out.unshift(p);
    return out;
  }, [tree, sel]);
  if (!steps.length) return <div className="card muted">{t("Choisissez une branche (recherche, liste ou autre vue) : son chemin depuis la racine s’affiche ici.")}</div>;
  const last = steps[steps.length - 1];
  const yl = bp => { const y = Math.round(year(bp) / 10) * 10; return y < 0 ? t("vers {{y}} av. J.-C.", { y: nf(-y) }) : t("vers {{y}} apr. J.-C.", { y: nf(y) }); };
  const totalSnps = steps.reduce((a, n) => a + n.snps.length, 0);
  return (
    <div className="card ph-ladder">
      <h2 className="ph-ladder-title"><bdi dir="ltr">{steps[0].name}</bdi> → <bdi dir="ltr">{last.name}</bdi></h2>
      <p className="muted small">{t("{{n}} branches · {{s}} SNP sur le chemin", { n: steps.length, s: nf(totalSnps) })}
        {steps[0].formed > 0 && last.tmrca > 0 && <> · {t("{{y}} ans de la formation de la racine à l’ancêtre commun de la dernière branche", { y: nf(ROUND(steps[0].formed - last.tmrca)) })}</>}</p>
      <ol className="ph-steps">
        {steps.map((n, i) => {
          const prev = steps[i - 1];
          const gap = prev && prev.tmrca > 0 && n.tmrca > 0 ? prev.tmrca - n.tmrca : null;
          const showAll = snpsOpen.has(n.id);
          return (
            <li key={n.id} className={n.id === last.id ? "ph-step sel" : "ph-step"}>
              {gap != null && gap > 0 && <span className="ph-gap">{t("≈ {{n}} ans plus tard", { n: nf(ROUND(gap)) })}</span>}
              <button type="button" className="ph-step-card" onClick={() => onSelect(n.id)}>
                <span className="ph-step-name"><bdi dir="ltr">{n.name}</bdi>{n.paragroup && <small className="site-tag">{t("Paragroupe")}</small>}
                  {fl.show && <FlagStack items={fl.of(n.id, false)} max={fl.max + 2} size={16} />}</span>
                <span className="ph-step-ages">
                  <span>{t("Formation")} : {n.formed > 0 ? <><b>{t("≈ {{n}} ans", { n: nf(ROUND(n.formed)) })}</b> <span className="muted">{yl(n.formed)}</span></> : "—"}</span>
                  <span>{t("TMRCA")} : {n.tmrca > 0 ? <><b>{t("≈ {{n}} ans", { n: nf(ROUND(n.tmrca)) })}</b> <span className="muted">{yl(n.tmrca)}</span></> : "—"}</span>
                </span>
              </button>
              {n.snps.length > 0 && (
                <div className="ph-step-snps" dir="ltr">
                  {(showAll ? n.snps : n.snps.slice(0, 8)).map(s => <code key={s.name}>{s.name}</code>)}
                  {n.snps.length > 8 && <button type="button" className="ph-more" onClick={() => setSnpsOpen(o => { const x = new Set(o); x.has(n.id) ? x.delete(n.id) : x.add(n.id); return x; })}>
                    {showAll ? t("moins") : t("+ {{n}} SNP", { n: n.snps.length - 8 })}</button>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {last.children.length > 0 && (
        <div className="ph-next">
          <span className="muted small">{t("Sous-branches suivantes")} :</span>
          {last.children.map(c => <button key={c.id} type="button" className="ph-chip" onClick={() => onSelect(c.id)}><bdi dir="ltr">{c.name}</bdi></button>)}
        </div>
      )}
    </div>
  );
}
