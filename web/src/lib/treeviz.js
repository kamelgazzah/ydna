// Shared helpers for the graphical tree views (d3).
// d3-transition patches selection.prototype.transition. The "d3" barrel is marked side-effect free, so the bundler
// may drop it from views that do not use d3-zoom: import the package itself (sideEffects: true) explicitly.
import "d3-transition";
import { hierarchy } from "d3";
import { createElement, Fragment } from "react";
import { nameOf, ancestors, MASKED } from "./tree.js";
import { tr, lang as curLang } from "../i18n/index.js";

// Validated categorical palette, dark mode (dataviz reference palette), fixed order, never cycled.
export const SERIES = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"];
export const OTHER = "#6b7785";
export const GENDER = { M: "#338ced", F: "#e24d8b" };
export const GOLD = "#f3d08a";
export const SURFACE = "#0b1a2a";
const LOOSE = "Non rattachés"; // i18n

/**
 * d3 hierarchy with a virtual root (the family) above the main roots, and a group of loose persons.
 * V0.8.31: the loose persons (alone in this tree: no father, no child, no spouse of the tree) are shown in every view
 * (includeLoose is true by default), so that nobody of the tree is left out; a tree with one person and nothing else
 * starts at that person.
 * expanded: Set of person ids whose children are shown (undefined = everything); "loose" opens the unattached group.
 */
export function toHierarchy(t, family, { expanded, includeLoose = true, personRoot = false, maternal = false, maternalAll = false, girls = false } = {}) {
  // V0.8.17 (fan view): maternalAll = under a woman, ALL her children and their whole line, even when the father is in
  // this tree too (they then also stay in their father's branch)
  const byPar = maternalAll ? new Map() : null;
  if (byPar) for (const p of t.all.values()) for (const k of new Set([p.fatherId, p.motherId])) if (k != null) (byPar.get(k) || byPar.set(k, []).get(k)).push(p);
  if (byPar) for (const l of byPar.values()) l.sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || (a.birthYear ?? 9999) - (b.birthYear ?? 9999) || a.id - b.id);
  const root = { id: "root", virtual: true, nameAr: family?.nameAr || "", nameLat: family?.nameLat || family?.slug || "" };
  const loose = includeLoose && t.loose.length ? { id: "loose", virtual: true, group: true, count: t.loose.length, nameAr: "غير مرتبطين", nameLat: LOOSE } : null;
  // personRoot: a tree with a single root starts at that person, like the public site (no family box above him)
  const top = personRoot && !loose && t.roots.length === 1 ? t.roots[0] : root;
  return hierarchy(top, d => {
    if (d.id === "root") return loose ? [...t.roots, loose] : t.roots;
    // V0.8.49: the « Non rattachés » group folds like a person (key "loose" in `expanded`; folded by default)
    if (d.id === "loose") return expanded && !expanded.has("loose") ? null : t.loose;
    if (expanded && !expanded.has(d.id)) return null;
    // V0.8.51 « Descendance par les filles »: every child (sons and daughters), each person once (see buildTree `kin`)
    if (girls) {
      // V0.8.52: under a woman, also her children shown under their father (`dup`: same persons; their subtree keys get a prefix)
      const mk = x => (t.byId.has(x.id) ? x : { ...x, out: true, viaMother: t.up.get(x.id) === x.motherId && x.motherId !== x.fatherId });
      const pre = d.dupKey, copy = `${pre ? pre + "/" : ""}d${d.id}`;
      const k = [...(t.kin?.get(d.id) || []).map(x => (pre ? { ...mk(x), dupKey: pre } : mk(x))),
                 ...(t.dup?.get(d.id) || []).map(x => ({ ...mk(x), dup: true, mat: true, matOf: d.id, dupKey: copy }))];
      return k.length ? k : null;
    }
    if (byPar && (d.mat || (!t.children.has(d.id) && t.byId.get(d.id)?.gender === "F"))) {
      const k = byPar.get(d.id);
      return k?.length ? k.map(x => ({ ...x, mat: true, matOf: d.id })) : null;
    }
    // a child shown under his mother: one generation only (his own line is under his father), unless he belongs to no tree (V0.8.13)
    if (d.mat) { const k = d.families?.length ? null : t.okids?.get(d.id); return k?.length ? k.map(x => ({ ...x, mat: true, matOf: d.id })) : null; }
    const c = t.children.get(d.id) || (maternal && t.byId.get(d.id)?.gender === "F" ? t.mkids?.get(d.id)?.map(k => ({ ...k, mat: true, matOf: d.id })) : null);
    return c && c.length ? c : null;
  });
}

/** Text of a node for the chosen script ("ar" | "lat" | "both" → array of lines). */
export function lines(d, script) {
  if (d.virtual) {
    const n = d.count ? ` (${d.count})` : "";
    const lat = d.group ? tr(d.nameLat) + n : d.nameLat, ar = d.nameAr && d.group ? d.nameAr + n : d.nameAr;
    return script === "lat" ? [lat] : script === "ar" ? [ar || lat] : [ar, lat].filter(Boolean);
  }
  if (d.masked) return [script === "ar" ? MASKED.ar : script === "lat" ? tr(MASKED.lat) : "👤 " + MASKED.ar];
  // V0.8.51: a descendant through a daughter (another line): his family name, when known, follows his first name
  const fa = d.out && d.familyAr ? " " + d.familyAr : "", fl = d.out && (d.familyLat || d.familyAr) ? " " + (d.familyLat || d.familyAr) : "";
  if (script === "both") return [(d.nameAr || d.nameLat) + (d.nameAr ? fa : fl), d.nameLat ? d.nameLat + fl : null].filter(Boolean);
  return [nameOf(d, script) + (script === "ar" ? fa || fl : fl)];
}
// V0.8.25 — title of an exported family tree: « Arbre généalogique de <person> <family name> » (the family alone
// when there is no single person); Arabic names when the interface or the script is Arabic, Latin names otherwise
export function treeTitle(p, family, script) {
  const ar = script === "ar" || (script !== "lat" && curLang() === "ar"), s = ar ? "ar" : "lat";
  const fam = ar ? family?.nameAr || family?.nameLat : family?.nameLat || family?.nameAr;
  if (p && !p.virtual) {
    const own = p.masked ? "" : ar ? p.familyAr || p.familyLat : p.familyLat || p.familyAr;
    const name = [lines(p, s)[0], p.masked ? "" : own || (p.gender === "M" ? fam : "")].filter(Boolean).join(" ");
    return tr("Arbre généalogique de {{name}}", { name });
  }
  return fam ? tr("Arbre généalogique de la famille {{name}}", { name: fam }) : tr("Arbre généalogique");
}
export const clip = (s, n = 22) => (s && s.length > n ? s.slice(0, n - 1) + "…" : s || "");

/** Ids on the path from a person up to the root (inclusive). */
export function lineageIds(t, id) {
  const p = t.byId.get(id);
  if (!p) return new Set();
  return new Set([id, ...ancestors(t.byId, p).map(a => a.id)]);
}

/** Branch colour: index of the branch (child of `top`) a node belongs to, in fixed order by branch size. */
export function branchColorer(topNode) {
  const kids = [...(topNode.children || [])].sort((a, b) => (b.value ?? b.descendants().length) - (a.value ?? a.descendants().length));
  const color = new Map(kids.map((k, i) => [k, i < SERIES.length ? SERIES[i] : OTHER]));
  return node => {
    let n = node;
    while (n && n.parent && n.parent !== topNode) n = n.parent;
    return color.get(n) || OTHER;
  };
}

/**
 * Relationship between two persons (patrilineal tree): { lca, upA, upB, pathA, pathB, label } or null.
 * label = what b is to a, in the interface language (fr / en / ar).
 */
export function relationship(t, a, b, lng = curLang()) {
  if (!a || !b) return null;
  const chainA = [a, ...ancestors(t.byId, a)];
  const idx = new Map(chainA.map((p, i) => [p.id, i]));
  const chainB = [b, ...ancestors(t.byId, b)];
  const j = chainB.findIndex(p => idx.has(p.id));
  if (j < 0) return { lca: null, pathA: chainA, pathB: chainB, label: tr("Aucun ancêtre commun dans les données") };
  const lca = chainB[j];
  const i = idx.get(lca.id);
  const label = (KIN[lng] || KIN.fr)(i, j, b.gender === "F");
  return { lca, upA: i, upB: j, pathA: chainA.slice(0, i + 1), pathB: chainB.slice(0, j + 1), label };
}

// Kinship terms per language. i = generations from a up to the common ancestor, j = from b; f = b is a woman.
const KIN = {
  fr(i, j, f) {
    const s = n => (n > 1 ? "s" : "");
    if (i === 0 && j === 0) return "même personne";
    if (i === 0) return j === 1 ? (f ? "fille" : "fils") : j === 2 ? (f ? "petite-fille" : "petit-fils") : `descendant${f ? "e" : ""} à la ${j}e génération`;
    if (j === 0) return i === 1 ? (f ? "mère" : "père") : i === 2 ? (f ? "grand-mère" : "grand-père")
      : i === 3 ? (f ? "arrière-grand-mère" : "arrière-grand-père") : `ancêtre (${i} générations au-dessus)`;
    if (i === 1 && j === 1) return f ? "sœur" : "frère";
    if (i === 1) return j === 2 ? (f ? "nièce" : "neveu") : `${f ? "petite-nièce" : "petit-neveu"} (${j - 1} générations plus bas)`;
    if (j === 1) return i === 2 ? (f ? "tante paternelle" : "oncle paternel") : `${f ? "grand-tante" : "grand-oncle"} (${i - 1} générations plus haut)`;
    const degree = Math.min(i, j) - 1, removed = Math.abs(i - j);
    let l = degree === 1 ? `cousin${f ? "e" : ""} germain${f ? "e" : ""}` : degree === 2 ? `cousin${f ? "e" : ""} issu${f ? "e" : ""} de germains`
      : `cousin${f ? "e" : ""} au ${degree}e degré`;
    if (removed) l += ` (décalage de ${removed} génération${s(removed)})`;
    return l;
  },
  en(i, j, f) {
    const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
    const gens = n => `${n} generation${n > 1 ? "s" : ""}`;
    if (i === 0 && j === 0) return "same person";
    if (i === 0) return j === 1 ? (f ? "daughter" : "son") : j === 2 ? (f ? "granddaughter" : "grandson") : `descendant (${gens(j)} down)`;
    if (j === 0) return i === 1 ? (f ? "mother" : "father") : i === 2 ? (f ? "grandmother" : "grandfather")
      : i === 3 ? (f ? "great-grandmother" : "great-grandfather") : `ancestor (${gens(i)} up)`;
    if (i === 1 && j === 1) return f ? "sister" : "brother";
    if (i === 1) return j === 2 ? (f ? "niece" : "nephew") : `${f ? "grandniece" : "grandnephew"} (${gens(j - 1)} down)`;
    if (j === 1) return i === 2 ? (f ? "paternal aunt" : "paternal uncle") : `${f ? "great-aunt" : "great-uncle"} (${gens(i - 1)} up)`;
    const degree = Math.min(i, j) - 1, removed = Math.abs(i - j);
    const times = removed === 1 ? "once" : removed === 2 ? "twice" : `${removed} times`;
    return `${ord(degree)} cousin${removed ? ` ${times} removed` : ""}`;
  },
  ar(i, j, f) {
    const g = n => (n === 1 ? "جيل واحد" : n === 2 ? "جيلان" : n <= 10 ? `${n} أجيال` : `${n} جيلًا`);
    if (i === 0 && j === 0) return "الشخص نفسه";
    if (i === 0) return j === 1 ? (f ? "ابنة" : "ابن") : j === 2 ? (f ? "حفيدة" : "حفيد") : `${f ? "حفيدة" : "حفيد"} (الجيل ${j})`;
    if (j === 0) return i === 1 ? (f ? "أم" : "أب") : i === 2 ? (f ? "جدّة" : "جدّ")
      : i === 3 ? (f ? "جدّة الأب" : "جدّ الأب") : `جدّ أعلى (${g(i)} فوق)`;
    if (i === 1 && j === 1) return f ? "أخت" : "أخ";
    if (i === 1) return j === 2 ? (f ? "ابنة أخ" : "ابن أخ") : `${f ? "حفيدة أخ" : "حفيد أخ"} (${g(j - 1)} تحت)`;
    if (j === 1) return i === 2 ? (f ? "عمّة" : "عمّ") : i === 3 ? (f ? "عمّة الأب" : "عمّ الأب") : `${f ? "عمّة" : "عمّ"} (${g(i - 1)} فوق)`;
    const degree = Math.min(i, j) - 1, removed = Math.abs(i - j);
    let l = degree === 1 ? (f ? "ابنة عمّ" : "ابن عمّ") : `${f ? "ابنة عمّ" : "ابن عمّ"} من الدرجة ${degree}`;
    if (removed) l += ` (فارق ${g(removed)})`;
    return l;
  },
};

/** Splits a translated sentence with {{placeholders}} into text and React nodes: fill("{{a}} is {{b}}", { a: <b/>, … }). */
export function fill(str, nodes) {
  return String(str).split(/(\{\{\w+\}\})/).map((part, k) => {
    const m = part.match(/^\{\{(\w+)\}\}$/);
    return m ? createElement(Fragment, { key: k }, nodes[m[1]]) : part;
  });
}

/** Download helpers for the poster. */
export function downloadSvg(svg, filename) {
  const blob = new Blob([serialize(svg)], { type: "image/svg+xml;charset=utf-8" });
  deliver((blob), filename);
}
export function downloadPng(svg, filename, scale = 2) {
  const { width, height } = svg.viewBox.baseVal;
  const img = new Image();
  img.onload = () => {
    const c = document.createElement("canvas");
    c.width = width * scale; c.height = height * scale;
    const ctx = c.getContext("2d");
    ctx.fillStyle = SURFACE; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    c.toBlob(b => deliver((b), filename), "image/png");
  };
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(serialize(svg));
}
/**
 * Export of an interactive view (styled by CSS, zoomed): the WHOLE drawn content (not only the visible part),
 * with the computed styles inlined so the image looks like the screen. format: "png" | "svg".
 */
const STYLE_PROPS = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-dasharray", "stroke-opacity", "opacity",
  "font-family", "font-size", "font-weight", "font-style", "direction", "display", "visibility"];
export async function exportView(svg, filename, format = "png", background = SURFACE, area = null, title = "") {
  // V0.8.74: filename may be a function, which then receives the image (Blob) instead of a download
  const give = b => (typeof filename === "function" ? filename(b) : deliver(b, filename));
  const g = svg.querySelector("g[data-zoom]") || svg;
  const box = area || g.getBBox();          // area: a fixed part of the drawing (the full circle of the fan view)
  const pad = 24, dw = Math.ceil(box.width + 2 * pad), dh = Math.ceil(box.height + 2 * pad);
  // V0.8.25: title block — title above, legend of the view, logo + « Généré par SmartDNA · Kamel El Gazzah » and date below
  const fr = frame(svg, title, dw);
  const w = fr.w, h = dh + fr.top + fr.bottom, x0 = box.x - pad - (w - dw) / 2, y0 = box.y - pad - fr.top;
  const clone = svg.cloneNode(true);
  const src = [svg, ...svg.querySelectorAll("*")], dst = [clone, ...clone.querySelectorAll("*")];
  src.forEach((el, i) => {
    const cs = getComputedStyle(el);
    dst[i].setAttribute("style", STYLE_PROPS.map(p => `${p}:${cs.getPropertyValue(p)}`).join(";") + ";filter:none;transition:none");
  });
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("viewBox", `${x0} ${y0} ${w} ${h}`);
  clone.setAttribute("width", w); clone.setAttribute("height", h);
  clone.removeAttribute("class");
  clone.querySelector("g[data-zoom]")?.removeAttribute("transform");
  const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  Object.entries({ x: x0, y: y0, width: w, height: h, fill: background }).forEach(([k, v]) => bg.setAttribute(k, v));
  clone.insertBefore(bg, clone.firstChild);
  const deco = document.createElementNS(NS, "g");
  deco.setAttribute("transform", `translate(${x0},${y0})`);
  deco.innerHTML = fr.draw(h);
  clone.appendChild(deco);
  await inlineImages(clone);
  const text = new XMLSerializer().serializeToString(clone);
  if (format === "svg") return give(new Blob([text], { type: "image/svg+xml;charset=utf-8" }));
  // browsers cap canvas size (~16k px a side, ~250 M pixels): scale down very large trees
  const scale = Math.min(2, 16000 / Math.max(w, h), Math.sqrt(2.4e8 / (w * h)));
  const img = new Image();
  img.onload = () => {
    const c = document.createElement("canvas");
    c.width = Math.round(w * scale); c.height = Math.round(h * scale);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    c.toBlob(b => give(b), "image/png");
  };
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(text);
}

const NS = "http://www.w3.org/2000/svg";
const LOGO = `<defs><linearGradient id="sd-logo-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#12a594"/><stop offset="1" stop-color="#0d6f86"/></linearGradient></defs><rect width="120" height="120" rx="32" fill="url(#sd-logo-g)"/><g fill="none" stroke-linecap="round"><path d="M38 16c0 22 44 22 44 44S38 82 38 104" stroke="#fff" stroke-width="7"/><path d="M82 16c0 22-44 22-44 44s44 22 44 44" stroke="#fff" stroke-width="7" opacity=".55"/><path d="M46 26h28M50 44h20M50 76h20M46 94h28" stroke="#f3d08a" stroke-width="5"/><path d="M67 60h14q6 0 8-6l3-14M81 60q6 0 8 6l3 14" stroke="#fff" stroke-width="3"/></g><circle cx="60" cy="60" r="7" fill="#f3d08a" stroke="#0d6f86" stroke-width="3"/><circle cx="94" cy="34" r="5" fill="#fff"/><circle cx="94" cy="86" r="5" fill="#fff"/>`;
const FONT = "system-ui, 'Segoe UI', Tahoma, Arial, 'Noto Sans Arabic', 'Microsoft YaHei', sans-serif";
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
let measureCtx;
const textWidth = (txt, px, weight = 400) => {
  measureCtx ||= document.createElement("canvas").getContext("2d");
  measureCtx.font = `${weight} ${px}px ${FONT}`;
  return measureCtx.measureText(txt).width;
};
// the legend shown under the view (and the fan's total), read from the page: each view keeps its own
function legendOf(svg) {
  let el = svg.parentElement, ul = null;
  for (let i = 0; el && i < 4 && !ul; i++, el = el.parentElement) ul = el.querySelector(".viz-legend");
  const items = [...(ul?.querySelectorAll("li") || [])].map(li => {
    const sw = li.querySelector(".sw, .ph-lg"), cs = sw && getComputedStyle(sw);
    let mark = null;
    if (cs) {
      const bgc = cs.backgroundColor, dashed = cs.borderTopStyle === "dashed";
      if (dashed) mark = { kind: "dash", color: cs.borderTopColor };
      else if (sw.classList.contains("stem")) mark = { kind: "line", color: bgc };
      else if (sw.classList.contains("up")) mark = { kind: "up", color: bgc };
      else if (bgc && bgc !== "rgba(0, 0, 0, 0)" && bgc !== "transparent") mark = { kind: sw.classList.contains("ph-lg") ? "band" : "box", color: bgc };
    }
    // names keep their own direction (an Arabic name followed by a number), as the <bdi> on screen
    const text = [...li.childNodes].map(c => (c.nodeName === "BDI" ? `\u2068${c.textContent}\u2069` : c.textContent)).join("");
    return { mark, text: text.replace(/\s+/g, " ").trim(), muted: li.classList.contains("muted") };
  }).filter(x => x.text);
  let p = svg.parentElement, tot = null;
  for (let i = 0; p && i < 3 && !tot; i++, p = p.parentElement) tot = p.querySelector(".sb-total");
  if (tot?.textContent.trim()) items.push({ mark: null, text: tot.textContent.trim(), strong: true });
  return items;
}
function frame(svg, title, dw) {
  const rtl = (curLang() || "fr") === "ar";
  const w = Math.max(dw, 640), k = Math.min(4, Math.max(1, w / 1000));
  const items = legendOf(svg);
  const credit = `${tr("Généré par SmartDNA")} · Kamel El Gazzah`;
  const loc = { fr: "fr-FR", en: "en-GB", ar: "ar-TN", zh: "zh-CN" }[curLang()] || "fr-FR";
  const date = tr("Créé le {{date}}", { date: new Date().toLocaleDateString(loc, { day: "numeric", month: "long", year: "numeric" }) });
  const M = 20 * k, fs = 13 * k, tfs = 22 * k, rowH = 20 * k;
  // legend laid out in rows, from the start side (right in Arabic)
  const rows = [[]]; let x = 0;
  for (const it of items) {
    const iw = (it.mark ? 30 * k : 0) + textWidth(it.text, 13, it.strong ? 700 : 400) * k + 22 * k;
    if (x + iw > w - 2 * M && rows[rows.length - 1].length) { rows.push([]); x = 0; }
    rows[rows.length - 1].push({ ...it, x, iw }); x += iw;
  }
  const legH = items.length ? rows.length * rowH + 10 * k : 0;
  const top = title ? 52 * k : 0, bottom = legH + 52 * k;
  const ax = v => (rtl ? w - v : v), anchor = "start", anchorEnd = "end";      // with direction="rtl", « start » is the right side
  const draw = h => {
    const out = [`<g font-family="${esc(FONT)}" fill="#e6edf3" direction="${rtl ? "rtl" : "ltr"}">`];
    if (title) out.push(`<text x="${w / 2}" y="${34 * k}" text-anchor="middle" font-size="${tfs}" font-weight="700">${esc(title)}</text>`);
    let y = h - bottom + 14 * k;
    rows.forEach(r => {
      r.forEach(it => {
        let tx = M + it.x;
        if (it.mark) {
          const mx = rtl ? w - tx - 22 * k : tx, my = y + rowH / 2 - 5 * k, c = it.mark.color;
          if (it.mark.kind === "box") out.push(`<rect x="${mx + 8 * k}" y="${my}" width="${10 * k}" height="${10 * k}" rx="${3 * k}" fill="${c}"/>`);
          else if (it.mark.kind === "band") out.push(`<rect x="${mx}" y="${my}" width="${22 * k}" height="${10 * k}" rx="${3 * k}" fill="${c}"/>`);
          else if (it.mark.kind === "line") out.push(`<rect x="${mx}" y="${my + 3.5 * k}" width="${22 * k}" height="${3 * k}" fill="${c}"/>`);
          else if (it.mark.kind === "up") out.push(`<rect x="${mx + 10 * k}" y="${my - k}" width="${2 * k}" height="${12 * k}" fill="${c}"/>`);
          else out.push(`<line x1="${mx}" x2="${mx + 22 * k}" y1="${my + 5 * k}" y2="${my + 5 * k}" stroke="${c}" stroke-width="${2 * k}" stroke-dasharray="${5 * k} ${3 * k}"/>`);
          tx += 30 * k;
        }
        out.push(`<text x="${ax(tx)}" y="${y + rowH / 2 + 4.5 * k}" text-anchor="${anchor}" font-size="${fs}"${it.strong ? ' font-weight="700"' : ""}${it.muted ? ' fill="#9fb2c4"' : ""}>${esc(it.text)}</text>`);
      });
      y += rowH;
    });
    const fy = h - 32 * k, ls = 24 * k;
    out.push(`<line x1="${M}" x2="${w - M}" y1="${fy - 8 * k}" y2="${fy - 8 * k}" stroke="#9fb2c4" stroke-opacity=".35" stroke-width="${k}"/>`);
    out.push(`<svg x="${rtl ? w - M - ls : M}" y="${fy}" width="${ls}" height="${ls}" viewBox="0 0 120 120">${LOGO}</svg>`);
    out.push(`<text x="${ax(M + ls + 8 * k)}" y="${fy + 16.5 * k}" text-anchor="${anchor}" font-size="${fs}" fill="#9fb2c4">${esc(credit)}</text>`);
    out.push(`<text x="${ax(w - M)}" y="${fy + 16.5 * k}" text-anchor="${anchorEnd}" font-size="${fs}" fill="#9fb2c4">${esc(date)}</text>`);
    out.push("</g>");
    return out.join("");
  };
  return { w, top, bottom, draw };
}

/**
 * V0.6.14 — export from a shared link: the drawing of the view on screen (the largest SVG of the container), whole
 * (all open branches), as on screen. Returns false when the view draws no SVG (list, lineage, 3D galaxy).
 */
export function exportStage(container, filename, format = "png", title = "") {
  const svgs = [...(container?.querySelectorAll("svg") || [])].map(s => ({ s, r: s.getBoundingClientRect() }))
    .filter(({ r }) => r.width >= 200 && r.height >= 150).sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height);
  if (!svgs.length) return false;
  exportView(svgs[0].s, filename, format, SURFACE, null, title);
  return true;
}
// V0.7.10 — an exported image is drawn alone (no access to the site): the flags (<image href="/flags/xx.svg">) are
// put inside it as data URIs
const dataUris = new Map();
async function inlineImages(root) {
  const imgs = [...root.querySelectorAll("image")].filter(i => /^\/flags\//.test(i.getAttribute("href") || ""));
  await Promise.all([...new Set(imgs.map(i => i.getAttribute("href")))].map(async href => {
    if (dataUris.has(href)) return;
    try {
      const txt = await (await fetch(href)).text();
      dataUris.set(href, "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(txt))));
    } catch { /* the flag stays a link */ }
  }));
  for (const i of imgs) { const d = dataUris.get(i.getAttribute("href")); if (d) i.setAttribute("href", d); }
}
export const fileSafe = s => String(s || "").replace(/[^\p{L}\p{N}_-]+/gu, "_").replace(/^_+|_+$/g, "").slice(0, 80);   // letters of any script kept

function serialize(svg) {
  const clone = svg.cloneNode(true);
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const g = clone.querySelector("g[data-zoom]");
  if (g) g.removeAttribute("transform");
  return new XMLSerializer().serializeToString(clone);
}
// V0.6.15 — on a phone (Android Chrome…) a silent download shows nothing: open the share sheet (save to the gallery /
// files, WhatsApp…) and, if the browser refuses it, show the image in a preview with « Partager » and « Ouvrir l'image ».
const isPhone = () => (typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches) || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
function deliver(blob, filename) {
  if (!isPhone()) return trigger(URL.createObjectURL(blob), filename);
  const file = new File([blob], filename, { type: blob.type || "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    navigator.share({ files: [file], title: filename }).catch(e => { if (e?.name !== "AbortError") preview(blob, file); });
  } else preview(blob, file);
}
function preview(blob, file) {
  document.querySelector(".export-preview")?.remove();
  const url = URL.createObjectURL(blob);
  const box = document.createElement("div");
  box.className = "export-preview";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  const canShare = Boolean(navigator.canShare?.({ files: [file] }));
  box.innerHTML = `<div class="export-preview-card">
      <div class="export-preview-head"><strong></strong><button type="button" class="help-close" data-close>✕</button></div>
      <img alt="" />
      <p class="muted small"></p>
      <div class="export-preview-actions">${canShare ? '<button type="button" class="btn btn-primary btn-sm" data-share></button>' : ""}
        <a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" data-open></a>
        <a class="btn btn-ghost btn-sm" data-dl></a></div></div>`;
  box.querySelector("strong").textContent = tr("Image exportée");
  box.querySelector("img").src = url;
  box.querySelector("p").textContent = tr("Appui long sur l’image pour l’enregistrer, ou utilisez les boutons.");
  const open = box.querySelector("[data-open]"); open.href = url; open.textContent = tr("Ouvrir l’image");
  const dl = box.querySelector("[data-dl]"); dl.href = url; dl.download = file.name; dl.textContent = tr("Télécharger");
  const share = box.querySelector("[data-share]");
  if (share) { share.textContent = tr("Partager / Enregistrer"); share.onclick = () => navigator.share({ files: [file], title: file.name }).catch(() => {}); }
  const close = () => { box.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); };
  box.querySelector("[data-close]").onclick = close;
  box.addEventListener("click", e => { if (e.target === box) close(); });
  document.body.appendChild(box);
}
function trigger(url, filename) {
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** V0.8.74 — preview image for social networks: the exported chart (Blob) centred on a 1200 × 630 card → data URL */
export async function cardImage(blob, background = SURFACE, w = 1200, h = 630) {
  const img = await createImageBitmap(blob);
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");
  ctx.fillStyle = background; ctx.fillRect(0, 0, w, h);
  const k = Math.min(w / img.width, h / img.height), dw = img.width * k, dh = img.height * k;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  const png = c.toDataURL("image/png");
  return png.length < 1_900_000 ? png : c.toDataURL("image/jpeg", 0.9);
}
