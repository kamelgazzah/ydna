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
 * d3 hierarchy with a virtual root (the family) above the main roots, and optionally a group of loose persons.
 * expanded: Set of person ids whose children are shown (undefined = everything).
 */
export function toHierarchy(t, family, { expanded, includeLoose = false, personRoot = false, maternal = false, maternalAll = false } = {}) {
  // V0.8.17 (fan view): maternalAll = under a woman, ALL her children and their whole line, even when the father is in
  // this tree too (they then also stay in their father's branch)
  const byPar = maternalAll ? new Map() : null;
  if (byPar) for (const p of t.all.values()) for (const k of new Set([p.fatherId, p.motherId])) if (k != null) (byPar.get(k) || byPar.set(k, []).get(k)).push(p);
  if (byPar) for (const l of byPar.values()) l.sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || (a.birthYear ?? 9999) - (b.birthYear ?? 9999) || a.id - b.id);
  const root = { id: "root", virtual: true, nameAr: family?.nameAr || "", nameLat: family?.nameLat || family?.slug || "" };
  const loose = includeLoose && t.loose.length ? { id: "loose", virtual: true, group: true, nameAr: "غير مرتبطين", nameLat: LOOSE } : null;
  // personRoot: a tree with a single root starts at that person, like the public site (no family box above him)
  const top = personRoot && !loose && t.roots.length === 1 ? t.roots[0] : root;
  return hierarchy(top, d => {
    if (d.id === "root") return loose ? [...t.roots, loose] : t.roots;
    if (d.id === "loose") return t.loose;
    if (expanded && !expanded.has(d.id)) return null;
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
    const lat = d.group ? tr(d.nameLat) : d.nameLat;
    return script === "lat" ? [lat] : script === "ar" ? [d.nameAr || lat] : [d.nameAr, lat].filter(Boolean);
  }
  if (d.masked) return [script === "ar" ? MASKED.ar : script === "lat" ? tr(MASKED.lat) : "👤 " + MASKED.ar];
  if (script === "both") return [d.nameAr || d.nameLat, d.nameLat].filter(Boolean);
  return [nameOf(d, script)];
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
export async function exportView(svg, filename, format = "png", background = SURFACE, area = null) {
  const g = svg.querySelector("g[data-zoom]") || svg;
  const box = area || g.getBBox();          // area: a fixed part of the drawing (the full circle of the fan view)
  const pad = 24, w = Math.ceil(box.width + 2 * pad), h = Math.ceil(box.height + 2 * pad);
  const clone = svg.cloneNode(true);
  const src = [svg, ...svg.querySelectorAll("*")], dst = [clone, ...clone.querySelectorAll("*")];
  src.forEach((el, i) => {
    const cs = getComputedStyle(el);
    dst[i].setAttribute("style", STYLE_PROPS.map(p => `${p}:${cs.getPropertyValue(p)}`).join(";") + ";filter:none;transition:none");
  });
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("viewBox", `${box.x - pad} ${box.y - pad} ${w} ${h}`);
  clone.setAttribute("width", w); clone.setAttribute("height", h);
  clone.removeAttribute("class");
  clone.querySelector("g[data-zoom]")?.removeAttribute("transform");
  const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  Object.entries({ x: box.x - pad, y: box.y - pad, width: w, height: h, fill: background }).forEach(([k, v]) => bg.setAttribute(k, v));
  clone.insertBefore(bg, clone.firstChild);
  await inlineImages(clone);
  const text = new XMLSerializer().serializeToString(clone);
  if (format === "svg") return deliver((new Blob([text], { type: "image/svg+xml;charset=utf-8" })), filename);
  // browsers cap canvas size (~16k px a side, ~250 M pixels): scale down very large trees
  const scale = Math.min(2, 16000 / Math.max(w, h), Math.sqrt(2.4e8 / (w * h)));
  const img = new Image();
  img.onload = () => {
    const c = document.createElement("canvas");
    c.width = Math.round(w * scale); c.height = Math.round(h * scale);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    c.toBlob(b => deliver((b), filename), "image/png");
  };
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(text);
}

/**
 * V0.6.14 — export from a shared link: the drawing of the view on screen (the largest SVG of the container), whole
 * (all open branches), as on screen. Returns false when the view draws no SVG (list, lineage, 3D galaxy).
 */
export function exportStage(container, filename, format = "png") {
  const svgs = [...(container?.querySelectorAll("svg") || [])].map(s => ({ s, r: s.getBoundingClientRect() }))
    .filter(({ r }) => r.width >= 200 && r.height >= 150).sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height);
  if (!svgs.length) return false;
  exportView(svgs[0].s, filename, format);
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
