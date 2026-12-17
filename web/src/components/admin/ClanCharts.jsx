import { Fragment, useState } from "react";
import { useTranslation } from "react-i18next";
import { locale } from "../../i18n/index.js";

// V0.8.71 — charts of the wider families: horizontal bars, columns, donut, pie, proportional rectangles (treemap);
// flat or « relief » style (gradient and a soft shadow, the proportions kept: no perspective); one colour chosen,
// or the categorical palette for the charts of shares. Everything drawn in one SVG (intro text included), so the
// PNG / SVG export shows what the screen shows.

export const MEASURES = [["n", "Nombre de personnes"], ["pct", "% du total"], ["p10k", "Pour 10 000"]];
export const CHART_TYPES = [["bars", "Barres horizontales"], ["columns", "Colonnes"], ["donut", "Anneau"], ["pie", "Secteurs"], ["treemap", "Rectangles proportionnels"]];
// the categorical palette (8 hues stepped for a dark surface, checked against #0b1a2a: colour-blind separation and contrast)
export const PALETTE = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"];
export const SWATCHES = ["#3fd1bd", ...PALETTE];
const OTHERS = "#6b7c8c", GRID = "rgba(255,255,255,.09)", INK = "#e8eef4", MUTED = "#9fb2c4", HOVER = "rgba(255,255,255,.05)", TRANSPARENT = "transparent";
const FONT = "Inter, system-ui, 'Segoe UI', Tahoma, Arial, 'Noto Sans Arabic', sans-serif";
const SLICES = 8;   // a chart of shares: the first 8, then « Autres »

export const one = v => v.toLocaleString(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const num = n => Number(n || 0).toLocaleString(locale());
export function measureOf(n, total, m) {
  if (m === "pct") return total ? (n * 100) / total : 0;
  if (m === "p10k") return total ? (n * 10000) / total : 0;
  return n;
}
export const showMeasure = (v, m) => (m === "pct" ? `${one(v)} %` : m === "p10k" ? one(v) : num(v));
/** round axis steps: 1, 2, 2.5, 5 × 10^k, about 4 ticks, and always some room above the largest value */
export function ticks(max) {
  if (!(max > 0)) return [0];
  const top = max * 1.06, raw = top / 4, p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(k => k * p).find(s => s >= raw);
  const out = [];
  for (let v = 0; v < top + step - 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}
let ctx;
const width = (txt, px, weight = 400) => {
  ctx ||= document.createElement("canvas").getContext("2d");
  ctx.font = `${weight} ${px}px ${FONT}`;
  return ctx.measureText(String(txt)).width;
};
/** lines of at most maxW pixels */
function wrap(text, px, maxW) {
  const out = [];
  for (const para of String(text || "").split(/\n+/)) {
    let line = "";
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${w}` : w;
      if (line && width(next, px) > maxW) { out.push(line); line = w; } else line = next;
    }
    if (line) out.push(line);
  }
  return out;
}
const shade = (hex, k) => {   // k > 0 lighter, k < 0 darker
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255];
  return `#${c.map(v => Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)).toString(16).padStart(2, "0")).join("")}`;
};
const textOn = hex => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 ? "#0b0b0b" : "#ffffff"; };

/** squarified treemap: items { v } laid out in the rectangle (x, y, w, h) */
function squarify(items, x, y, w, h) {
  const total = items.reduce((s, it) => s + it.v, 0);
  if (!total) return [];
  const scale = (w * h) / total, out = [];
  let rest = items.map(it => ({ ...it, a: it.v * scale }));
  const worst = (row, side) => { const s = row.reduce((t, r) => t + r.a, 0), mx = Math.max(...row.map(r => r.a)), mn = Math.min(...row.map(r => r.a)); return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn)); };
  while (rest.length) {
    const side = Math.min(w, h);
    let row = [rest[0]], i = 1;
    while (i < rest.length && worst([...row, rest[i]], side) <= worst(row, side)) row.push(rest[i++]);
    const s = row.reduce((t, r) => t + r.a, 0), thick = s / side;
    let off = 0;
    for (const r of row) {
      const len = r.a / thick;
      out.push(w >= h ? { ...r, x, y: y + off, w: thick, h: len } : { ...r, x: x + off, y, w: len, h: thick });
      off += len;
    }
    if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
    rest = rest.slice(i);
  }
  return out;
}

/** V0.8.77 — details: the number of family names of each wider family and the share of the total (or the persons when the
 * value is already a %), small and grey, so the chart stays readable; optional (option of the chart, kept when published) */
export function ClanChart({ data, measure, script, type = "bars", color = SWATCHES[0], relief = false, intro = "", svgRef, label, details = false }) {
  const { t, i18n } = useTranslation();
  const [hover, setHover] = useState(null);
  const rtl = i18n.language === "ar", nameRtl = script !== "lat";   // the text in the UI language, the names in their script
  const rows = data.items.map((x, i) => ({ ...x, i, v: measureOf(x.n, data.total, measure), label: (script === "lat" && x.clanLat) || x.clan }));
  const W = 1000, introPx = 14;
  const introLines = wrap(intro, introPx, W - 40);
  const showNames = details && rows.some(r => r.families > 1);   // grouped by wider family only
  const hint = showNames && type === "columns" ? t("· n = noms de famille regroupés") : "";   // bars: a headed column; the others say « n nom(s) »
  const introH = (introLines.length ? introLines.length * 20 + 14 : 0) + (hint ? 18 : 0);
  const names = r => (showNames && r.families != null ? `‎ · ${num(r.families)}` : "");   // U+200E: after an Arabic name
  const second = r => (!details ? "" : measure === "pct" ? ` · ${num(r.n)}` : ` · ${one(measureOf(r.n, data.total, "pct"))} %`);
  const sub = s => s && <tspan fill={MUTED} fontSize="0.88em">{s}</tspan>;
  const shares = type === "donut" || type === "pie";
  // a chart of shares: the first SLICES, then « Autres » (the rest of the reference total)
  const parts = shares ? (() => {
    const first = rows.slice(0, SLICES), other = data.total - first.reduce((s, r) => s + r.n, 0);
    return [...first.map((r, i) => ({ ...r, color: PALETTE[i] })), ...(other > 0 ? [{ clan: "", label: t("Autres"), n: other, i: SLICES, other: true, color: OTHERS }] : [])];
  })() : [];
  const grad = (id, c, vertical = true) => (
    <linearGradient id={id} x1="0" y1="0" x2={vertical ? "0" : "1"} y2={vertical ? "1" : "0"}>
      <stop offset="0" stopColor={shade(c, 0.28)} /><stop offset=".55" stopColor={c} /><stop offset="1" stopColor={shade(c, -0.28)} />
    </linearGradient>
  );
  const fillOf = (c, key) => (relief ? `url(#pop-g-${key})` : c);
  const txt = (props, children) => <text fontFamily={FONT} {...props}>{children}</text>;
  let body = null, H = 0, tip = null;

  if (type === "bars") {
    // V0.8.77: the number of family names in a narrow grey column of its own, next to the axis (aligned, headed « noms »)
    const famW = showNames ? Math.max(width(t("noms"), 10.5), ...rows.map(r => width(num(r.families), 11))) + 14 : 0;
    const labelW = Math.min(340, Math.max(90, ...rows.map(r => width(r.label, 12.5))) + 16) + famW;
    const max = Math.max(...rows.map(r => r.v), 0), tk = ticks(max), scaleMax = tk[tk.length - 1] || 1;
    const valueW = Math.max(...rows.map(r => width(showMeasure(r.v, measure) + second(r), 11.5))) + 14, top = introH + 26, rowH = 24, barH = 14;
    const plotW = W - labelW - valueW - 8;
    H = top + rows.length * rowH + 6;
    const x = v => labelW + (v / scaleMax) * plotW;
    body = <>
      {relief && <defs>{grad("pop-g-c", color, true)}</defs>}
      {tk.map(v => <g key={v}><line x1={x(v)} x2={x(v)} y1={top - 6} y2={H - 4} stroke={GRID} strokeWidth="1" />
        {txt({ x: x(v), y: top - 11, fill: MUTED, fontSize: 10.5, textAnchor: "middle" }, showMeasure(v, measure))}</g>)}
      {famW > 0 && txt({ x: labelW - 8, y: top - 11, fill: MUTED, fontSize: 10.5, textAnchor: "end" }, t("noms"))}
      {rows.map((r, i) => {
        const y = top + i * rowH, w = Math.max(1, x(r.v) - labelW), by = y + (rowH - barH) / 2;
        const d = `M${labelW},${by} h${Math.max(0, w - 4)} a4,4 0 0 1 4,4 v${barH - 8} a4,4 0 0 1 -4,4 h${-Math.max(0, w - 4)} z`;
        return (
          <g key={r.clan} onMouseEnter={() => setHover(i)}>
            <rect x="0" y={y} width={W} height={rowH} fill={[TRANSPARENT, HOVER][+(hover === i)]} />
            {txt({ x: labelW - 10 - famW, y: y + rowH / 2 + 4, fill: INK, fontSize: 12.5, textAnchor: "end" }, r.label)}
            {famW > 0 && txt({ x: labelW - 8, y: y + rowH / 2 + 4, fill: MUTED, fontSize: 11, textAnchor: "end" }, num(r.families))}
            {relief && <path d={d} transform="translate(2,2.5)" fill="#000" opacity=".35" />}
            <path d={d} fill={fillOf(color, "c")} />
            {txt({ x: labelW + w + 6, y: y + rowH / 2 + 4, fill: INK, fontSize: 11.5 }, <>{showMeasure(r.v, measure)}{sub(second(r))}</>)}
          </g>
        );
      })}
      <line x1={labelW} x2={labelW} y1={top - 6} y2={H - 4} stroke={MUTED} strokeWidth="1" opacity=".5" />
    </>;
    if (hover != null && rows[hover]) tip = { r: rows[hover], top: ((top + hover * rowH + rowH) / H) * 100 };
  } else if (type === "columns") {
    const max = Math.max(...rows.map(r => r.v), 0), tk = ticks(max), scaleMax = tk[tk.length - 1] || 1;
    const axisW = Math.max(...tk.map(v => width(showMeasure(v, measure), 10.5))) + 12;
    const labelH = Math.min(190, Math.max(40, ...rows.map(r => width(r.label + names(r), 12) * 0.72)) + 16);
    const top = introH + 24, plotH = 300, plotW = W - axisW - 16, step = plotW / Math.max(1, rows.length), bw = Math.min(46, step * 0.66);
    H = top + plotH + labelH;
    const y = v => top + plotH - (v / scaleMax) * plotH;
    const showValues = rows.length <= 20;
    body = <>
      {relief && <defs>{grad("pop-g-c", color, false)}</defs>}
      {tk.map(v => <g key={v}><line x1={axisW} x2={W - 8} y1={y(v)} y2={y(v)} stroke={GRID} strokeWidth="1" />
        {txt({ x: axisW - 6, y: y(v) + 4, fill: MUTED, fontSize: 10.5, textAnchor: "end" }, showMeasure(v, measure))}</g>)}
      {rows.map((r, i) => {
        const cx = axisW + step * i + step / 2, h = Math.max(1, top + plotH - y(r.v)), bx = cx - bw / 2, by = top + plotH - h;
        const d = `M${bx},${top + plotH} v${-Math.max(0, h - 4)} a4,4 0 0 1 4,-4 h${bw - 8} a4,4 0 0 1 4,4 v${Math.max(0, h - 4)} z`;
        return (
          <g key={r.clan} onMouseEnter={() => setHover(i)}>
            <rect x={cx - step / 2} y={top - 10} width={step} height={plotH + labelH} fill={[TRANSPARENT, HOVER][+(hover === i)]} />
            {relief && <path d={d} transform="translate(2.5,0)" fill="#000" opacity=".35" />}
            <path d={d} fill={fillOf(color, "c")} />
            {showValues && txt({ x: cx, y: by - 5, fill: INK, fontSize: 10.5, textAnchor: "middle" }, showMeasure(r.v, measure))}
            {txt({ x: cx, y: top + plotH + 14, fill: INK, fontSize: 12, textAnchor: "end", transform: `rotate(-40 ${cx} ${top + plotH + 14})` }, <>{r.label}{sub(names(r))}</>)}
          </g>
        );
      })}
      <line x1={axisW} x2={W - 8} y1={top + plotH} y2={top + plotH} stroke={MUTED} strokeWidth="1" opacity=".5" />
    </>;
    if (hover != null && rows[hover]) tip = { r: rows[hover], top: 30 };
  } else if (shares) {
    const top = introH + 16, R = 165, cx = W / 2, cy = top + R + 30, inner = type === "donut" ? R * 0.56 : 0;
    H = cy + R + 40;
    let a0 = -Math.PI / 2;
    const arcs = parts.map(p => {
      const a = (p.n / data.total) * Math.PI * 2, s = a0; a0 += a;
      return { ...p, s, e: a0, mid: s + a / 2 };
    });
    const pt = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    // labels of the slices of 2.5 % or more, pushed apart on each side (16 px at least), with an elbow line
    const tags = {};
    for (const right of [true, false]) {
      const side = arcs.map((p, i) => ({ i, pct: (p.n * 100) / data.total, y: pt(R + 18, p.mid)[1], p }))
        .filter(l => l.pct >= 2.5 && (Math.cos(l.p.mid) >= 0) === right).sort((a, b) => a.y - b.y);
      let last = top - 8;
      for (const l of side) { l.y = Math.max(l.y, last + 16); last = l.y; }
      const over = last - (H - 12);
      if (over > 0) side.forEach(l => { l.y -= over; });
      for (const l of side) tags[l.i] = { y: l.y, x: cx + (right ? 1 : -1) * (R + 34), right, pct: l.pct };
    }
    const path = (s, e, r1, r0) => {
      const big = e - s > Math.PI ? 1 : 0, [x1, y1] = pt(r1, s), [x2, y2] = pt(r1, e);
      if (e - s >= Math.PI * 2 - 1e-6) return r0 ? `M${cx - r1},${cy} a${r1},${r1} 0 1 0 ${2 * r1},0 a${r1},${r1} 0 1 0 ${-2 * r1},0 M${cx - r0},${cy} a${r0},${r0} 0 1 1 ${2 * r0},0 a${r0},${r0} 0 1 1 ${-2 * r0},0`
        : `M${cx - r1},${cy} a${r1},${r1} 0 1 0 ${2 * r1},0 a${r1},${r1} 0 1 0 ${-2 * r1},0`;
      if (!r0) return `M${cx},${cy} L${x1},${y1} A${r1},${r1} 0 ${big} 1 ${x2},${y2} Z`;
      const [x3, y3] = pt(r0, e), [x4, y4] = pt(r0, s);
      return `M${x1},${y1} A${r1},${r1} 0 ${big} 1 ${x2},${y2} L${x3},${y3} A${r0},${r0} 0 ${big} 0 ${x4},${y4} Z`;
    };
    body = <>
      {relief && <defs>{arcs.map((p, i) => <Fragment key={i}>{grad(`pop-g-s${i}`, p.color, true)}</Fragment>)}</defs>}
      {relief && <ellipse cx={cx + 3} cy={cy + 6} rx={R} ry={R} fill="#000" opacity=".3" />}
      {arcs.map((p, i) => {
        const tag = tags[i], [ex, ey] = pt(R + 14, p.mid);
        return (
          <g key={i} onMouseEnter={() => setHover(i)}>
            <path d={path(p.s, p.e, hover === i ? R + 6 : R, inner)} fill={relief ? `url(#pop-g-s${i})` : p.color} stroke="#0b1a2a" strokeWidth="2" />
            {tag && <>
              <polyline points={`${pt(R + 2, p.mid).join(",")} ${ex},${ey} ${tag.x},${tag.y}`} fill="none" stroke={MUTED} strokeWidth="1" />
              {/* U+200E keeps « name · value » in this order when the name is written in Arabic */}
              {txt({ x: tag.x + (tag.right ? 4 : -4), y: tag.y + 4, fill: INK, fontSize: 12, textAnchor: tag.right ? "start" : "end" }, `${p.label}‎ · ${one(tag.pct)} %`)}
            </>}
          </g>
        );
      })}
      {inner > 0 && <>
        {txt({ x: cx, y: cy - 2, fill: INK, fontSize: 22, fontWeight: 700, textAnchor: "middle" }, num(data.total))}
        {txt({ x: cx, y: cy + 18, fill: MUTED, fontSize: 12, textAnchor: "middle" }, t("personne(s)"))}
      </>}
    </>;
    if (hover != null && parts[hover]) tip = { r: parts[hover], top: 20 };
  } else {   // treemap
    const top = introH + 10, h = 460;
    H = top + h + 8;
    const cells = squarify(rows.filter(r => r.v > 0), 8, top, W - 16, h);
    body = <>
      {relief && <defs>{grad("pop-g-c", color, true)}</defs>}
      {cells.map(c => {
        const i = c.i, big = c.w > 70 && c.h > 34, fg = textOn(color);
        return (
          <g key={c.clan} onMouseEnter={() => setHover(i)}>
            <rect x={c.x + 1} y={c.y + 1} width={Math.max(0, c.w - 2)} height={Math.max(0, c.h - 2)} rx="4"
                  fill={fillOf(color, "c")} opacity={hover === i ? 1 : 0.78 + 0.22 * (1 - i / Math.max(1, rows.length))} />
            {big && txt({ x: nameRtl ? c.x + c.w - 8 : c.x + 8, y: c.y + 20, fill: fg, fontSize: Math.min(15, 10 + c.w / 40), fontWeight: 600, textAnchor: nameRtl ? "end" : "start" }, c.label)}
            {big && c.h > 50 && txt({ x: nameRtl ? c.x + c.w - 8 : c.x + 8, y: c.y + 38, fill: fg, fontSize: 11.5, textAnchor: nameRtl ? "end" : "start", opacity: 0.85 }, showMeasure(c.v, measure) + second(c) + (showNames && c.families != null ? ` · ${t("{{n}} nom(s)", { n: num(c.families) })}` : ""))}
          </g>
        );
      })}
    </>;
    if (hover != null && rows[hover]) tip = { r: rows[hover], top: 20 };
  }

  return (
    <div className="pop-chart-wrap">
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} width="100%" role="img" className="pop-chart" direction="ltr" style={{ direction: "ltr" }} aria-label={label} onMouseLeave={() => setHover(null)}>
        {introLines.map((l, i) => <Fragment key={i}>{txt({ x: rtl ? W - 20 : 20, y: 22 + i * 20, fill: MUTED, fontSize: introPx, textAnchor: "start", direction: rtl ? "rtl" : "ltr" }, l)}</Fragment>)}
        {hint && txt({ x: rtl ? W - 20 : 20, y: 22 + introLines.length * 20 + (introLines.length ? 4 : 0), fill: MUTED, fontSize: 11.5, textAnchor: "start", direction: rtl ? "rtl" : "ltr" }, hint)}
        {body}
      </svg>
      {shares && (
        <ul className="viz-legend pop-chart-legend">
          {parts.map((p, i) => <li key={i} className={p.other ? "muted" : ""}><span className="sw" style={{ background: p.color }} /><bdi>{p.label}</bdi> {one((p.n * 100) / data.total)} %{showNames && !p.other && p.families != null && <span className="muted"> · {t("{{n}} nom(s)", { n: num(p.families) })}</span>}</li>)}
        </ul>
      )}
      {tip && (
        <div className="pop-chart-tip" style={{ top: `${tip.top}%` }}>
          <b dir="auto">{tip.r.other ? t("Autres") : tip.r.clan}</b>{tip.r.clanLat && <span className="muted"> · {tip.r.clanLat}</span>}
          <div>{num(tip.r.n)} · {one(measureOf(tip.r.n, data.total, "pct"))} % · {one(measureOf(tip.r.n, data.total, "p10k"))} / {rtl ? 10000 : "10 000"}</div>
          {tip.r.families != null && <div className="muted small">{t("{{n}} nom(s) de famille", { n: num(tip.r.families) })}</div>}
        </div>
      )}
    </div>
  );
}
