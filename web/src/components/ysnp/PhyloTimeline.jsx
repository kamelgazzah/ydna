import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { locale } from "../../i18n/index.js";
import { scaleLinear } from "d3";
import { useFlags, SvgFlags, FlagDefs } from "./Flags.jsx";

// V0.6.7 — Y-SNP tree, timeline: one row per branch shown (same order, opening and filters as the list), on a time
// axis in calendar years. Line from the formation of the branch to its common ancestor (TMRCA), 95 % confidence
// intervals in pale; thin vertical line from the parent's row; path of the selected branch to the root in gold.
// Ages are YFull's, in years before present (1950): year = 1950 − age.
const ROW = 24, LABEL = 230, AXIS = 34, PAD = 16;
const nf = n => new Intl.NumberFormat(locale()).format(n);

export default function PhyloTimeline({ tree, rows, open, toggle, sel, onSelect, focusN }) {
  const { t, i18n } = useTranslation();
  const fl = useFlags();
  const wrapRef = useRef(null), scrollRef = useRef(null);
  const [width, setWidth] = useState(900);
  const [tip, setTip] = useState(null);
  useEffect(() => {
    // width inside the scroll box (its vertical scrollbar excluded)
    const ro = new ResizeObserver(() => setWidth(Math.max(480, scrollRef.current.clientWidth)));
    ro.observe(scrollRef.current);
    return () => ro.disconnect();
  }, []);

  const year = bp => 1950 - bp;
  const yearLabel = y => (y < 0 ? t("{{y}} av. J.-C.", { y: nf(-y) }) : y === 0 ? "0" : nf(y));
  const x = useMemo(() => {
    const oldest = Math.max(1000, ...rows.map(n => n.formedHigh || n.formed || n.tmrcaHigh || n.tmrca || 0));
    return scaleLinear().domain([year(oldest * 1.03), 1950]).range([LABEL + PAD, width - PAD]).nice();
  }, [rows, width]);   // eslint-disable-line react-hooks/exhaustive-deps
  const ticks = x.ticks(Math.max(3, Math.floor((width - LABEL) / 110)));

  const rowOf = useMemo(() => new Map(rows.map((n, i) => [n.id, i])), [rows]);
  const path = useMemo(() => {
    const s = new Set();
    for (let p = tree.byId.get(sel); p; p = tree.byId.get(p.parentId)) s.add(p.id);
    return s;
  }, [tree, sel]);

  // a searched branch: bring its row into view
  useEffect(() => {
    const i = rowOf.get(sel), el = scrollRef.current;
    if (!focusN || i == null || !el) return;
    const top = i * ROW;
    if (top < el.scrollTop || top > el.scrollTop + el.clientHeight - ROW * 2) el.scrollTo({ top: top - el.clientHeight / 3, behavior: "smooth" });
  }, [focusN]);   // eslint-disable-line react-hooks/exhaustive-deps

  const H = rows.length * ROW;
  const cy = i => i * ROW + ROW / 2;
  const showTip = (e, n) => {
    const r = wrapRef.current.getBoundingClientRect();
    setTip({ n, left: Math.min(e.clientX - r.left + 14, r.width - 300), top: e.clientY - r.top + 14 });
  };
  const age = (v, lo, hi) => (v > 0 ? `≈ ${nf(v)} ${t("ans")} (${yearLabel(Math.round(year(v) / 10) * 10)})${lo > 0 && hi > 0 ? ` · ${nf(lo)} – ${nf(hi)}` : ""}` : "—");

  return (
    <div className="viz-wrap ph-viz ph-tl" ref={wrapRef} dir="ltr">
      <svg className="ph-axis" width={width} height={AXIS} dir="ltr" aria-hidden="true">
        {ticks.map(v => (
          <g key={v} transform={`translate(${x(v)},0)`}>
            <line y1={AXIS - 6} y2={AXIS} />
            <text y={AXIS - 11} textAnchor="middle">{yearLabel(v)}</text>
          </g>
        ))}
        <text className="ph-axis-cap" x={PAD} y={AXIS - 11}>{t("Années (calendrier)")}</text>
      </svg>
      <div className="ph-tl-scroll" ref={scrollRef} onMouseLeave={() => setTip(null)}>
        <svg width={width} height={H} dir="ltr" role="img" aria-label={t("Frise chronologique des branches")}>
          <FlagDefs />
          <g className="ph-grid">{ticks.map(v => <line key={v} x1={x(v)} x2={x(v)} y1={0} y2={H} />)}</g>
          {rows.map((n, i) => {
            const y = cy(i), cls = ["ph-tr", sel === n.id && "sel", sel !== n.id && path.has(n.id) && "hl", n.paragroup && "para", !n.inSource && "gone", fl.mark(n.id)].filter(Boolean).join(" ");
            const pi = rowOf.get(n.parentId);
            const start = n.formed > 0 ? x(year(n.formed)) : null, end = n.tmrca > 0 ? x(year(n.tmrca)) : null;
            const kids = n.children.length > 0;
            return (
              <g key={n.id} className={cls} onClick={() => onSelect(n.id)} onMouseMove={e => showTip(e, n)}>
                <rect className="ph-band" x={0} y={i * ROW} width={width} height={ROW} />
                {pi != null && start != null && <line className="ph-up" x1={start} x2={start} y1={cy(pi)} y2={y} />}
                {n.formedLow > 0 && n.formedHigh > 0 && <rect className="ph-ci" x={x(year(n.formedHigh))} width={Math.max(1, x(year(n.formedLow)) - x(year(n.formedHigh)))} y={y - 5} height={10} rx={3} />}
                {n.tmrcaLow > 0 && n.tmrcaHigh > 0 && <rect className="ph-ci" x={x(year(n.tmrcaHigh))} width={Math.max(1, x(year(n.tmrcaLow)) - x(year(n.tmrcaHigh)))} y={y - 5} height={10} rx={3} />}
                {start != null && end != null && <line className="ph-stem" x1={start} x2={end} y1={y} y2={y} />}
                {start != null && <circle className="ph-f" cx={start} cy={y} r={3} />}
                {end != null && <circle className="ph-t" cx={end} cy={y} r={4.5} />}
                {start == null && end == null && <text className="ph-unk" x={LABEL + PAD} y={y + 4}>{t("âge inconnu")}</text>}
                {fl.show && (() => {
                  // at the end of the bar; before it when the bar ends near the right edge (recent branches)
                  const tail = end ?? start, room = tail != null && tail + 8 + 50 <= width - PAD;
                  const head = Math.min(...[start, end, n.formedHigh > 0 ? x(year(n.formedHigh)) : null].filter(v => v != null));
                  return <SvgFlags items={fl.of(n.id, !kids || !open.has(n.id))} x={tail == null ? LABEL + PAD + 80 : room ? tail + 8 : head - 6} y={y}
                                   anchor={tail == null || room ? "start" : "end"} size={fl.phone ? 12 : 14} max={fl.max} />;
                })()}
                <g transform={`translate(${6 + Math.min(n.depth, 12) * 10},${y})`}>
                  {kids
                    ? <text className="ph-tg" y={4} onClick={e => { e.stopPropagation(); toggle(n.id); }}>{open.has(n.id) ? "▾" : "▸"}</text>
                    : <text className="ph-tg dim" y={4}>·</text>}
                  <text className="ph-lbl" x={14} y={4}>{n.name.length > 22 ? n.name.slice(0, 21) + "…" : n.name}</text>
                </g>
              </g>
            );
          })}
          <line className="ph-sep" x1={LABEL} x2={LABEL} y1={0} y2={H} />
        </svg>
      </div>
      {tip && (
        <div className="viz-tip ph-tip" style={{ left: tip.left, top: tip.top, opacity: 1 }} dir={i18n.dir()}>
          <strong>{tip.n.name}</strong>
          <div><span className="muted">{t("Formation")} :</span> {age(tip.n.formed, tip.n.formedLow, tip.n.formedHigh)}</div>
          <div><span className="muted">{t("Ancêtre commun (TMRCA)")} :</span> {age(tip.n.tmrca, tip.n.tmrcaLow, tip.n.tmrcaHigh)}</div>
          {tip.n.snps.length > 0 && <div className="muted">{t("{{n}} SNP", { n: tip.n.snps.length })}</div>}
        </div>
      )}
      <ul className="viz-legend" dir={i18n.dir()}>
        <li><span className="ph-lg stem" />{t("de la formation à l’ancêtre commun (TMRCA)")}</li>
        <li><span className="ph-lg ci" />{t("intervalle de confiance à 95 %")}</li>
        <li><span className="ph-lg up" />{t("lien vers la branche parente")}</li>
        <li className="muted">{t("Âges YFull en années avant 1950")}</li>
      </ul>
    </div>
  );
}
