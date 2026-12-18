// V0.8.86 — the image shown when the link of a published chart is shared (Facebook, WhatsApp, LinkedIn, X…): a card
// 1200 × 630 that says what the chart is about — « Msaken · Population », the wider families (or family names), the
// perimeter, the first three with their share — beside a drawing: a mosaic of proportional rectangles in the colour of
// the chart, a minaret and an olive branch for Msaken. Drawn on a canvas in the language of the link (fr / en / ar,
// right to left in Arabic) and sent as a JPEG: Facebook takes no SVG. Totals only, as on the published chart.
import { squarify } from "../components/admin/ClanCharts.jsx";

const W = 1200, H = 630;
const BG1 = "#0b1a2a", BG2 = "#123049", INK = "#ffffff", MUTED = "#9fb2c4", GOLD = "#f3d08a";
const FONT = "Inter, system-ui, 'Segoe UI', Tahoma, Arial, 'Noto Sans Arabic', sans-serif";
const TXT = {
  fr: { title: "Msaken · Population", clan: "Les grandes familles", family: "Les noms de famille", city: "Ville de Msaken", all: "Toute la population",
        persons: n => `${n} personnes · totaux seulement`, num: "fr-FR" },
  en: { title: "Msaken · Population", clan: "The wider families", family: "Family names", city: "City of Msaken", all: "Whole population",
        persons: n => `${n} persons · totals only`, num: "en-GB" },
  ar: { title: "مساكن · السكان", clan: "العائلات الكبرى", family: "الألقاب", city: "مدينة مساكن", all: "كل السكان",
        persons: (n, v) => [n, `${v % 100 >= 3 && v % 100 <= 10 ? "أشخاص" : v % 100 >= 11 ? "شخصًا" : "شخص"} · مجاميع فقط`], num: "fr-FR" },
};
const SITE = "kamelgazzah.github.io/dna";
const LEAVES = ["rgba(143,191,106,.9)", "rgba(186,214,150,.9)"];

const hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mix = (a, b, k) => `rgb(${hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * k)).join(",")})`;
const shade = (h, k) => `#${hex(h).map(v => Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)).toString(16).padStart(2, "0")).join("")}`;

function roundRect(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
/** the text cut with « … » to hold in maxW pixels */
function fitText(ctx, s, maxW) {
  s = String(s || "");
  if (ctx.measureText(s).width <= maxW) return s;
  for (let n = s.length - 1; n > 0; n--) { const c = s.slice(0, n).trimEnd() + "…"; if (ctx.measureText(c).width <= maxW) return c; }
  return "";
}

/** a minaret (shaft, balcony, upper shaft, dome, crescent), base centred on (x, y), height about h */
function minaret(ctx, x, y, h) {
  const k = h / 190, s = v => v * k;
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,.10)"; ctx.strokeStyle = "rgba(255,255,255,.6)"; ctx.lineWidth = 2;
  const part = (w, top, bottom) => { ctx.beginPath(); ctx.rect(x - s(w) / 2, y - s(top), s(w), s(top - bottom)); ctx.fill(); ctx.stroke(); };
  part(40, 120, 0);                 // shaft
  part(58, 130, 120);               // balcony
  part(30, 162, 130);               // upper shaft
  ctx.beginPath(); ctx.arc(x, y - s(162), s(15), Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();   // dome
  ctx.beginPath(); ctx.moveTo(x, y - s(177)); ctx.lineTo(x, y - s(186)); ctx.stroke();                     // finial
  ctx.beginPath(); ctx.arc(x, y - s(192), s(6), 0.25 * Math.PI, 1.75 * Math.PI); ctx.stroke();            // crescent
  for (const [w, top] of [[12, 100], [12, 60], [10, 152]]) {                                               // arched windows
    ctx.beginPath(); ctx.moveTo(x - s(w) / 2, y - s(top) + s(18)); ctx.lineTo(x - s(w) / 2, y - s(top) + s(w) / 2);
    ctx.arc(x, y - s(top) + s(w) / 2, s(w) / 2, Math.PI, 0); ctx.lineTo(x + s(w) / 2, y - s(top) + s(18)); ctx.stroke();
  }
  ctx.restore();
}

/** an olive branch from (x0, y0), going right (dir 1) or left (dir -1), length len */
function olive(ctx, x0, y0, len, dir) {
  ctx.save();
  const x1 = x0 + dir * len, y1 = y0 - len * 0.18, cx = x0 + dir * len * 0.5, cy = y0 + len * 0.08;
  ctx.strokeStyle = "#a7c98a"; ctx.lineWidth = 3; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cx, cy, x1, y1); ctx.stroke();
  const at = t => ({ x: (1 - t) ** 2 * x0 + 2 * (1 - t) * t * cx + t * t * x1, y: (1 - t) ** 2 * y0 + 2 * (1 - t) * t * cy + t * t * y1 });
  for (let i = 1; i <= 7; i++) {
    const t = i / 8, p = at(t), side = i % 2 ? -1 : 1, a = Math.atan2(y1 - y0, x1 - x0) + side * 0.75;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(a);
    ctx.fillStyle = LEAVES[i % 3 ? 0 : 1];
    ctx.beginPath(); ctx.ellipse(dir * 17, 0, 18, 6, 0, 0, 2 * Math.PI); ctx.fill(); ctx.restore();
  }
  for (const t of [0.38, 0.72]) { const p = at(t); ctx.fillStyle = "#4d6b33"; ctx.beginPath(); ctx.ellipse(p.x, p.y + 11, 6, 8, 0, 0, 2 * Math.PI); ctx.fill(); }
  ctx.restore();
}

/** the card of a published chart in one language → data URL (JPEG) */
export async function shareCard({ data, spec, lang }) {
  const L = TXT[lang] || TXT.fr, rtl = lang === "ar";
  await document.fonts?.ready;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d");
  const color = /^#[0-9a-f]{6}$/i.test(spec.color || "") ? spec.color : "#3fd1bd";
  const nf = n => Number(n || 0).toLocaleString(L.num);
  const pct = n => (data.total ? ((n * 100) / data.total) : 0).toLocaleString(L.num, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + (lang === "en" ? "%" : " %");

  // background: night blue, a soft glow of the chart colour behind the drawing
  const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, BG1); g.addColorStop(1, BG2);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const gx = rtl ? 300 : 900, glow = ctx.createRadialGradient(gx, 300, 20, gx, 300, 380);
  glow.addColorStop(0, shade(color, -0.2) + "55"); glow.addColorStop(1, BG1 + "00");
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);

  // the drawing: mosaic of the first families (largest on the side of the reading start), minaret, olive branch
  const ix = rtl ? 70 : 650, iw = 480, iy = 200, ih = 270;
  const items = data.items.filter(x => x.n > 0).slice(0, 14).map((x, i) => ({ ...x, i, v: x.n }));
  let cells = squarify(items, ix, iy, iw, ih);
  if (rtl) cells = cells.map(q => ({ ...q, x: 2 * ix + iw - q.x - q.w }));
  const vmax = Math.max(...cells.map(q => q.v), 1), vmin = Math.min(...cells.map(q => q.v), vmax);
  const light = shade(color, 0.55), dark = shade(color, -0.45);
  for (const q of cells) {
    ctx.fillStyle = mix(light, dark, vmax > vmin ? (q.v - vmin) / (vmax - vmin) : 1);
    roundRect(ctx, q.x + 2, q.y + 2, q.w - 4, q.h - 4, 7); ctx.fill();
  }
  minaret(ctx, rtl ? ix + 40 : ix + iw - 40, iy - 6, 150);
  olive(ctx, rtl ? ix + iw : ix, iy + ih + 52, 250, rtl ? -1 : 1);

  // the text: brand, title, subject and perimeter, the first three, total; right-aligned in Arabic
  const tx = rtl ? W - 70 : 70, tw = 520;
  // the canvas does not always take its direction: a right-to-left isolate around each Arabic line (number on the right)
  const bidi = s => (rtl ? `\u2067${s}\u2069` : s);
  ctx.direction = rtl ? "rtl" : "ltr"; ctx.textAlign = rtl ? "right" : "left"; ctx.textBaseline = "alphabetic";
  ctx.font = `700 30px ${FONT}`;
  ctx.save(); ctx.direction = "ltr";
  const smart = "Smart", sw = ctx.measureText(smart).width, dw = ctx.measureText("DNA").width, bx = rtl ? tx - sw - dw : tx;
  ctx.textAlign = "left"; ctx.fillStyle = INK; ctx.fillText(smart, bx, 78); ctx.fillStyle = GOLD; ctx.fillText("DNA", bx + sw, 78);
  ctx.restore();
  let tp = 64;   // the title on one line: smaller rather than cut
  do { ctx.font = `800 ${tp}px ${FONT}`; } while (ctx.measureText(L.title).width > tw + 40 && (tp -= 2) > 40);
  ctx.fillStyle = INK; ctx.fillText(bidi(fitText(ctx, L.title, tw + 40)), tx, 170);
  const lv = spec.source === "synth" ? spec.level : spec.where;   // V0.8.90: a lot of synthesis names its own perimeter
  const where = spec.source === "synth" && spec.placeLabel ? spec.placeLabel : lv === "imada" ? spec.imada || "" : lv === "all" ? L.all : L.city;
  ctx.fillStyle = GOLD; ctx.font = `600 30px ${FONT}`; ctx.fillText(bidi(fitText(ctx, spec.group === "family" ? L.family : L.clan, tw)), tx, 226);
  ctx.fillStyle = MUTED; ctx.font = `500 26px ${FONT}`; ctx.fillText(bidi(fitText(ctx, where, tw)), tx, 266);
  const top = data.items.filter(x => x.n > 0).slice(0, 3), first = top[0]?.n || 1;
  top.forEach((x, k) => {
    const y = 330 + k * 72, name = (spec.script === "lat" && x.clanLat) || x.clan;
    const cx = rtl ? tx - 20 : tx + 20;
    ctx.fillStyle = shade(color, 0.15); ctx.beginPath(); ctx.arc(cx, y - 11, 20, 0, 2 * Math.PI); ctx.fill();
    ctx.save(); ctx.direction = "ltr"; ctx.textAlign = "center"; ctx.fillStyle = "#0b1a2a"; ctx.font = `800 22px ${FONT}`; ctx.fillText(String(k + 1), cx, y - 3); ctx.restore();
    const p = pct(x.n);
    ctx.font = `600 26px ${FONT}`; const pw = ctx.measureText(p).width;
    ctx.fillStyle = INK; ctx.font = `700 32px ${FONT}`;
    ctx.fillText(fitText(ctx, name, tw - 60 - pw - 24), rtl ? tx - 56 : tx + 56, y);
    ctx.save(); ctx.direction = "ltr"; ctx.textAlign = rtl ? "left" : "right"; ctx.fillStyle = "#cfe3f1"; ctx.font = `600 26px ${FONT}`;
    ctx.fillText(p, rtl ? tx - tw : tx + tw, y); ctx.restore();
    const bw = Math.max(6, ((tw - 56) * x.n) / first);   // a thin bar, the first at full length
    ctx.fillStyle = color + "cc"; roundRect(ctx, rtl ? tx - 56 - bw : tx + 56, y + 12, bw, 6, 3); ctx.fill();
  });
  ctx.fillStyle = MUTED; ctx.font = `500 22px ${FONT}`;
  const pers = L.persons(nf(data.total), Number(data.total) || 0);
  if (Array.isArray(pers)) {   // Arabic: the number on the right, the words on its left
    ctx.save(); ctx.direction = "ltr"; ctx.textAlign = "right"; ctx.fillText(pers[0], tx, 560); const nw = ctx.measureText(pers[0]).width; ctx.restore();
    ctx.fillText(bidi(pers[1]), tx - nw - 8, 560);
  } else ctx.fillText(pers, tx, 560);
  ctx.save(); ctx.direction = "ltr"; ctx.textAlign = rtl ? "left" : "right"; ctx.fillStyle = MUTED; ctx.font = `500 20px ${FONT}`;
  ctx.fillText(SITE, rtl ? 70 : W - 70, 600); ctx.restore();
  return c.toDataURL("image/jpeg", 0.9);
}

export const SHARE_LANGS = ["fr", "en", "ar"];
/** the three cards { fr, en, ar } */
export async function shareCards(data, spec) {
  const out = {};
  for (const l of SHARE_LANGS) out[l] = await shareCard({ data, spec, lang: l });
  return out;
}
