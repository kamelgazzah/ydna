import { Fragment, useState } from "react";
import { useTranslation } from "react-i18next";
import { locale } from "../../i18n/index.js";

// V0.8.71 — charts of the wider families: horizontal bars, columns, donut, pie, proportional rectangles (treemap);
// flat or « relief » style (gradient and a soft shadow, the proportions kept: no perspective); one colour chosen,
// or the categorical palette for the charts of shares. Everything drawn in one SVG (intro text included), so the
// PNG / SVG export shows what the screen shows.

/** V0.8.87 — published data (top 100 since V0.8.87) seen as its first n: the rest and the composition follow */
export const TOPS = [10, 20, 30, 50, 100];
export function topView(data, n) {
  if (!data || !(n > 0) || data.items.length <= n) return data;
  const items = data.items.slice(0, n), keep = new Set(items.map(x => x.clan));
  return { ...data, items, parts: (data.parts || []).filter(p => keep.has(p.clan)), rest: data.total - items.reduce((s, x) => s + x.n, 0) };
}
/** the tops a published chart offers: up to the top it was published with (100 since V0.8.87) */
export const topsOf = (data, spec) => TOPS.filter(n => n <= Math.max(Number(data?.topMax) || 0, Number(spec?.top) || 20));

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
  if (m === "p1k") return total ? (n * 1000) / total : 0;   // V0.8.78: rectangles only
  return n;
}
export const showMeasure = (v, m) => (m === "pct" ? `${one(v)} %` : m === "p10k" || m === "p1k" ? one(v) : num(v));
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
const mix = (a, b, k) => {   // a → b, k in [0, 1]
  const A = parseInt(a.slice(1), 16), B = parseInt(b.slice(1), 16);
  return `#${[16, 8, 0].map(sh => Math.round(((A >> sh) & 255) + ((((B >> sh) & 255) - ((A >> sh) & 255)) * k)).toString(16).padStart(2, "0")).join("")}`;
};
export const TILE_VALUES = [["pct", "% du total"], ["p1k", "Pour 1 000"], ["p10k", "Pour 10 000"]];   // V0.8.78: the one figure written in the rectangles
export const TILE_COLORS = [["shade", "Nuances (plus foncé = plus grand)"], ["cat", "Une couleur par famille (8 premières)"]];
/** V0.8.78 — the number of family names, worded in Arabic as the grammar wants: 1 « لقب واحد », 2 « لقبان اثنان »,
 * 3–10 « 3 ألقاب », 11–99 « 11 لقبًا », 100… « 100 لقب » (the last two digits decide); other languages: « n nom(s) » */
const AR_NAMES = { one: "لقب واحد", two: "لقبان اثنان", few: "ألقاب", many: "لقبًا", hundred: "لقب" };
export function namesLabel(n, t, lang) {
  if (lang !== "ar") return t("{{n}} nom(s)", { n: num(n) });
  const m = n % 100;
  return n === 1 ? AR_NAMES.one : n === 2 ? AR_NAMES.two : `${n} ${m >= 3 && m <= 10 ? AR_NAMES.few : m >= 11 ? AR_NAMES.many : AR_NAMES.hundred}`;
}
/** the longest start of text that fits in maxW pixels, with « … » */
function fit(text, px, maxW, weight) {
  const s = String(text);
  if (width(s, px, weight) <= maxW) return s;
  for (let n = s.length - 1; n > 0; n--) { const c = s.slice(0, n).trimEnd() + "…"; if (width(c, px, weight) <= maxW) return c; }
  return "";
}
const textOn = hex => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 ? "#0b0b0b" : "#ffffff"; };

/** V0.8.78 — rectangles in rows (largest first, along the width) or in columns (along the length): the same number of
 * rectangles in each strip, in the order of the ranking; strip size after its total, so every area stays proportional.
 * rtl: the rows and the columns start on the right. k = 0: a number of strips that keeps the rectangles not too far from squares. */
export const TILE_LISTS = [[0, "Aucune"], [-1, "Noms incomplets"], [10, "Les {{n}} derniers"], [20, "Les {{n}} derniers"], [30, "Les {{n}} derniers"], [50, "Les {{n}} derniers"]];
export const TILE_LAYOUTS = [["auto", "Automatique"], ["rows", "En largeur (par lignes)"], ["cols", "En longueur (par colonnes)"]];
function strips(items, x, y, w, h, byRows, k, rtl) {
  const n = items.length, total = items.reduce((s, it) => s + it.v, 0);
  if (!n || !total) return [];
  const auto = Math.round(Math.sqrt(n * (byRows ? h / w : w / h))) || 1;
  const count = Math.max(1, Math.min(n, k || auto)), per = Math.ceil(n / count), out = [];
  let off = 0;
  for (let g = 0; g * per < n; g++) {
    const group = items.slice(g * per, (g + 1) * per), sum = group.reduce((s, it) => s + it.v, 0);
    const thick = (byRows ? h : w) * (sum / total);
    let pos = 0;
    for (const it of group) {
      const len = (byRows ? w : h) * (it.v / sum);
      out.push(byRows ? { ...it, x: rtl ? x + w - pos - len : x + pos, y: y + off, w: len, h: thick } : { ...it, x: rtl ? x + w - off - thick : x + off, y: y + pos, w: thick, h: len });
      pos += len;
    }
    off += thick;
  }
  return out;
}
/** squarified treemap: items { v } laid out in the rectangle (x, y, w, h) */
export function squarify(items, x, y, w, h) {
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
export function ClanChart({ data, measure, script, type = "bars", color = SWATCHES[0], relief = false, intro = "", svgRef, label, details = false, tile = "shade", tileValue = "pct", tileLayout = "auto", tileStrips = 0, tileFit = false, tileList = 0 }) {
  const { t, i18n } = useTranslation();
  const [hover, setHover] = useState(null);
  const rtl = i18n.language === "ar", nameRtl = script !== "lat";   // the text in the UI language, the names in their script
  const rows = data.items.map((x, i) => ({ ...x, i, v: measureOf(x.n, data.total, measure), label: (script === "lat" && x.clanLat) || x.clan }));
  const W = 1000, introPx = 14;
  const introLines = wrap(intro, introPx, W - 64);   // V0.8.87: room for the measuring gap of mixed scripts
  const showNames = details && rows.some(r => r.families > 1);   // grouped by wider family only
  const hint = showNames && type === "columns" ? t("· n = noms de famille regroupés") : "";   // bars: a headed column; the others say « n nom(s) »
  const introH = (introLines.length ? introLines.length * 20 + 14 : 0) + (hint ? 18 : 0);
  const names = r => (showNames && r.families != null ? `‎ · ${num(r.families)}` : "");   // U+200E: after an Arabic name
  const second = r => (!details ? "" : measure === "pct" ? ` · ${num(r.n)}` : ` · ${one(measureOf(r.n, data.total, "pct"))} %`);
  const sub = s => s && <tspan fill={MUTED} fontSize="0.88em">{s}</tspan>;
  const shares = type === "donut" || type === "pie";
  const dense = rows.length > 50;   // V0.8.82: top 100 — tighter rows, smaller writing (the top 10 to 50 unchanged)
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
    const lpx = dense ? 11.5 : 12.5, vpx = dense ? 10.5 : 11.5;
    const labelW = Math.min(340, Math.max(90, ...rows.map(r => width(r.label, lpx))) + 16) + famW;
    const max = Math.max(...rows.map(r => r.v), 0), tk = ticks(max), scaleMax = tk[tk.length - 1] || 1;
    const valueW = Math.max(...rows.map(r => width(showMeasure(r.v, measure) + second(r), vpx))) + 14, top = introH + 26, rowH = dense ? 18 : 24, barH = dense ? 11 : 14;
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
            {txt({ x: labelW - 10 - famW, y: y + rowH / 2 + 4, fill: INK, fontSize: lpx, textAnchor: "end" }, r.label)}
            {famW > 0 && txt({ x: labelW - 8, y: y + rowH / 2 + 4, fill: MUTED, fontSize: 11, textAnchor: "end" }, num(r.families))}
            {relief && <path d={d} transform="translate(2,2.5)" fill="#000" opacity=".35" />}
            <path d={d} fill={fillOf(color, "c")} />
            {txt({ x: labelW + w + 6, y: y + rowH / 2 + 4, fill: INK, fontSize: vpx }, <>{showMeasure(r.v, measure)}{sub(second(r))}</>)}
          </g>
        );
      })}
      <line x1={labelW} x2={labelW} y1={top - 6} y2={H - 4} stroke={MUTED} strokeWidth="1" opacity=".5" />
    </>;
    if (hover != null && rows[hover]) tip = { r: rows[hover], top: ((top + hover * rowH + rowH) / H) * 100 };
  } else if (type === "columns") {
    const max = Math.max(...rows.map(r => r.v), 0), tk = ticks(max), scaleMax = tk[tk.length - 1] || 1;
    const axisW = Math.max(...tk.map(v => width(showMeasure(v, measure), 10.5))) + 12;
    const cpx = dense ? 9 : 12;   // V0.8.82: 100 columns, smaller names; none under 8 px of column (shown on hover)
    const labelH = Math.min(190, Math.max(40, ...rows.map(r => width(r.label + names(r), cpx) * (dense ? 1 : 0.72))) + 16);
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
            {step >= 8 && txt({ x: cx, y: top + plotH + 14, fill: INK, fontSize: cpx, textAnchor: "end", transform: `rotate(${dense ? -90 : -40} ${cx + (dense ? 3 : 0)} ${top + plotH + 14})`, ...(dense ? { x: cx + 3 } : {}) }, <>{r.label}{sub(names(r))}</>)}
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
    // V0.8.78: colours by value (one hue, darker = larger share) or one per family (the first 8, the others grey);
    // smaller names (9–13 px, cut with « … »), the writing in white or dark ink after the colour of each rectangle
    const top = introH + 10, h = dense ? 640 : 460;
    const kept = rows.filter(r => r.v > 0);
    const cells = tileLayout === "rows" || tileLayout === "cols" ? strips(kept, 8, top, W - 16, h, tileLayout === "rows", Number(tileStrips) || 0, rtl) : squarify(kept, 8, top, W - 16, h).map(c => (rtl ? { ...c, x: W - c.x - c.w } : c));   // V0.8.83: Arabic page, the largest on the right (mirror)
    const vs = cells.map(c => c.v), vmax = Math.max(...vs, 0), vmin = Math.min(...vs, vmax);
    const light = shade(color, 0.55), dark = shade(color, -0.45);
    const fillAt = c => (tile === "cat" ? (c.i < SLICES ? PALETTE[c.i] : OTHERS) : mix(light, dark, vmax > vmin ? (c.v - vmin) / (vmax - vmin) : 1));
    const tv = ["p1k", "p10k"].includes(tileValue) ? tileValue : "pct";
    // first pass: what each rectangle can show (needed by the list below the chart: the names cut or not written)
    const laid = cells.map(c => {
      const inner = c.w - 14;
      // V0.8.82: top 100 — the writing down to 7 px in the small rectangles, nothing under about 22 × 12 px (the colour, the bubble on hover)
      const minPx = dense ? 7 : 9, px0 = Math.max(minPx, Math.min(13, 8 + Math.sqrt(c.w * c.h) / 22));
      let px = px0, lines = [], pad = 7;
      if (c.w >= (dense ? 22 : 40) && c.h >= px + (dense ? 5 : 10) && width(c.label, px, 500) <= inner) lines = [c.label];
      // V0.8.84: « names in full » — the font goes down to 6 px until the whole name holds, then on two lines; else cut as before
      if (!lines.length && tileFit && c.w >= 14 && c.h >= 10) {
        const in2 = c.w - 8;
        for (let p = px0; p >= 6 && !lines.length; p -= 0.5) if (c.h >= p + 4 && width(c.label, p, 500) <= in2) { px = p; lines = [c.label]; pad = 4; }
        const words = c.label.split(/\s+/);
        if (!lines.length && words.length > 1) {
          let best = null;
          for (let k = 1; k < words.length; k++) {
            const a = words.slice(0, k).join(" "), b = words.slice(k).join(" "), wmax = Math.max(width(a, 6, 500), width(b, 6, 500));
            if (!best || wmax < best.wmax) best = { a, b, wmax };
          }
          for (let p = px0; p >= 6 && !lines.length; p -= 0.5)
            if (c.h >= 2 * p + 8 && Math.max(width(best.a, p, 500), width(best.b, p, 500)) <= in2) { px = p; lines = [best.a, best.b]; pad = 4; }
        }
      }
      if (!lines.length && c.w >= (dense ? 22 : 40) && c.h >= px + (dense ? 5 : 10)) { const f = fit(c.label, px, inner, 500); if (f) lines = [f]; }
      const full = lines.length > 0 && lines.join(" ") === c.label.split(/\s+/).join(" ");
      const vpx = Math.max(px < px0 ? 6 : minPx, Math.min(Math.max(minPx, px0 - 2.5), px - 1.5));
      return { c, px, vpx, lines, pad, full, inner: c.w - 2 * pad };
    });
    // V0.8.84: list below the chart — the names cut or not written (« cut »), or the last n of the ranking
    const nList = Number(tileList) || 0;
    const listed = nList === -1 ? laid.filter(l => !l.full) : nList > 0 ? [...laid].sort((a, b) => a.c.i - b.c.i).slice(-nList) : [];
    listed.sort((a, b) => a.c.i - b.c.i);
    const inList = new Set(listed.map(l => l.c.i));
    const figOf = c => showMeasure(measureOf(c.n, data.total, tv), tv);
    const signOf = c => (tv === "p1k" ? `${figOf(c)} ‰` : tv === "p10k" ? `${figOf(c)} ‱` : figOf(c));
    // the list: columns of « rank · name · figure », in the order of the ranking (right to left on an Arabic page)
    const lpx = 11.5, lineH = 17, listTop = top + h + 14, rankW = width(num(rows.length), lpx, 600) + 10;
    const valW = listed.length ? Math.max(...listed.map(l => width(signOf(l.c), lpx - 1))) + 12 : 0;
    const listCols = listed.length ? [4, 3, 2, 1].find(k => listed.every(l => width(l.c.label, lpx) <= (W - 16) / k - rankW - valW - 10)) || 1 : 0;
    const perCol = listCols ? Math.ceil(listed.length / listCols) : 0;
    const listHead = nList === -1 ? t("Noms coupés ou non écrits dans les rectangles") : t("Les {{n}} derniers du classement", { n: Math.min(nList, laid.length) });
    H = top + h + 8 + (listed.length ? 30 + perCol * lineH + 6 : 0);
    const colW = listCols ? (W - 16) / listCols : 0;
    body = <>
      {relief && <defs>{cells.map(c => <Fragment key={c.i}>{grad(`pop-g-t${c.i}`, fillAt(c), true)}</Fragment>)}</defs>}
      {laid.map(({ c, px, vpx, lines, pad, full: whole, inner }) => {
        const i = c.i, bg = fillAt(c), fg = textOn(bg);
        // numbers only on the value line (kept left to right, also in Arabic); the family names on a line of their own, when 2 or more
        // one figure: « 3,6 % », « 36,2 par mille » (في الألف), « 362,0 pour 10 000 »; the words read in the language of the page
        const fig = figOf(c);
        const full = tv === "p1k" ? t("{{v}} par mille", { v: fig }) : tv === "p10k" ? t("{{v}} pour 10 000", { v: fig }) : fig;
        const short = signOf(c);   // no room for the words: the sign
        const nameH = lines.length * px + (lines.length - 1) * 2;
        const value = lines.length && c.h >= nameH + vpx + 18 ? [full, short].find(v => width(v, vpx) <= inner) || "" : "";
        const famTxt = value && showNames && c.families > 1 ? namesLabel(c.families, t, i18n.language) : "";
        const fam = famTxt && c.h >= nameH + 2 * vpx + 24 && width(famTxt, vpx) <= inner ? famTxt : "";
        const tx = nameRtl ? c.x + c.w - pad : c.x + pad, anchor = nameRtl ? "end" : "start";
        // V0.8.84: in the list and the name not whole: the rank instead (to find it in the list)
        const rank = inList.has(i) && !whole ? num(i + 1) : "";
        const rpx = Math.max(6, Math.min(11, c.h - 4));
        const showRank = rank && c.w >= width(rank, rpx, 600) + 4 && c.h >= rpx + 2;
        const rx = nameRtl ? c.x + c.w - 3 : c.x + 3;   // on the side of the names
        return (
          <g key={c.clan} onMouseEnter={() => setHover(i)}>
            <rect x={c.x + 1} y={c.y + 1} width={Math.max(0, c.w - 2)} height={Math.max(0, c.h - 2)} rx="4"
                  fill={relief ? `url(#pop-g-t${i})` : bg} stroke={hover === i ? INK : "none"} strokeWidth="1.5" />
            {showRank ? txt({ x: rx, y: c.y + 2 + rpx, fill: fg, fontSize: rpx, fontWeight: 600, textAnchor: nameRtl ? "end" : "start", style: { direction: "ltr", unicodeBidi: "bidi-override" } }, rank)
              : lines.map((l, k) => <Fragment key={k}>{txt({ x: tx, y: c.y + pad - 1 + px + k * (px + 2), fill: fg, fontSize: px, fontWeight: 500, textAnchor: anchor }, l)}</Fragment>)}
            {!showRank && value && txt({ x: tx, y: c.y + pad + 3 + nameH + vpx, fill: fg, fontSize: vpx, opacity: 0.8,
              ...(value !== full || tv === "pct" || !rtl ? { textAnchor: anchor, style: { direction: "ltr", unicodeBidi: value !== full || tv === "pct" ? "bidi-override" : "normal" } }
                : { textAnchor: nameRtl ? "start" : "end", style: { direction: "rtl" } }) }, value)}   {/* in SVG « start » of a right-to-left text is its right end */}   {/* digits and signs alone: left to right; with words: the language's way */}
            {!showRank && fam && txt({ x: tx, y: c.y + pad + 7 + nameH + 2 * vpx, fill: fg, fontSize: vpx, opacity: 0.7,   /* Arabic: « 13 لقبًا », the number on the right */
              ...(rtl ? { textAnchor: nameRtl ? "start" : "end", style: { direction: "rtl" } } : { textAnchor: anchor }) }, fam)}
          </g>
        );
      })}
      {listed.length > 0 && <g className="pop-tile-list">
        {txt({ x: rtl ? W - 8 : 8, y: listTop + 6, fill: MUTED, fontSize: 12, fontWeight: 600, textAnchor: "start", direction: rtl ? "rtl" : "ltr", style: { direction: rtl ? "rtl" : "ltr" } }, listHead)}
        {listed.map(({ c }, k) => {
          const col = Math.floor(k / perCol), row = k % perCol, y = listTop + 30 + row * lineH;
          const x0 = rtl ? W - 8 - col * colW : 8 + col * colW, dir = rtl ? -1 : 1;   // the start edge of the column
          const xEnd = x0 + dir * (colW - 12);
          return (
            <g key={c.clan} onMouseEnter={() => setHover(c.i)}>
              <rect x={Math.min(x0, xEnd) - 2} y={y - lpx - 2} width={colW - 8} height={lineH} fill={[TRANSPARENT, HOVER][+(hover === c.i)]} />
              {txt({ x: x0, y, fill: MUTED, fontSize: lpx, fontWeight: 600, textAnchor: rtl ? "end" : "start", style: { direction: "ltr", unicodeBidi: "bidi-override" } }, num(c.i + 1))}
              {txt({ x: x0 + dir * rankW, y, fill: INK, fontSize: lpx, textAnchor: rtl ? "end" : "start" }, fit(c.label, lpx, colW - rankW - valW - 14))}
              {txt({ x: xEnd, y, fill: MUTED, fontSize: lpx - 1, textAnchor: rtl ? "start" : "end", style: { direction: "ltr", unicodeBidi: "bidi-override" } }, signOf(c))}
            </g>
          );
        })}
      </g>}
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
          {parts.map((p, i) => <li key={i} className={p.other ? "muted" : ""}><span className="sw" style={{ background: p.color }} /><bdi>{p.label}</bdi> {one((p.n * 100) / data.total)} %{showNames && !p.other && p.families != null && <span className="muted"> · <bdi dir={rtl ? "rtl" : "ltr"}>{namesLabel(p.families, t, i18n.language)}</bdi></span>}</li>)}
        </ul>
      )}
      {tip && (
        <div className="pop-chart-tip" style={{ top: `${tip.top}%` }}>
          <b dir="auto">{tip.r.other ? t("Autres") : tip.r.clan}</b>{tip.r.clanLat && <span className="muted"> · {tip.r.clanLat}</span>}
          <div>{num(tip.r.n)} · {one(measureOf(tip.r.n, data.total, "pct"))} % · {one(measureOf(tip.r.n, data.total, "p10k"))} / {rtl ? 10000 : "10 000"}</div>
          {tip.r.families != null && <div className="muted small">{i18n.language === "ar" ? <bdi dir="rtl">{namesLabel(tip.r.families, t, "ar")}</bdi> : t("{{n}} nom(s) de famille", { n: num(tip.r.families) })}</div>}
        </div>
      )}
    </div>
  );
}
