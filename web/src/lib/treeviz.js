// Shared helpers for the graphical tree views (d3).
// d3-transition patches selection.prototype.transition. The "d3" barrel is marked side-effect free, so the bundler
// may drop it from views that do not use d3-zoom: import the package itself (sideEffects: true) explicitly.
import "d3-transition";
import { hierarchy } from "d3";
import { nameOf, ancestors } from "./tree.js";

// Validated categorical palette, dark mode (dataviz reference palette), fixed order, never cycled.
export const SERIES = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"];
export const OTHER = "#6b7785";
export const GENDER = { M: "#338ced", F: "#e24d8b" };
export const GOLD = "#f3d08a";
export const SURFACE = "#0b1a2a";

/**
 * d3 hierarchy with a virtual root (the family) above the main roots, and optionally a group of loose persons.
 * expanded: Set of person ids whose children are shown (undefined = everything).
 */
export function toHierarchy(t, family, { expanded, includeLoose = false } = {}) {
  const root = { id: "root", virtual: true, nameAr: family?.nameAr || "", nameLat: family?.nameLat || family?.slug || "" };
  const loose = includeLoose && t.loose.length ? { id: "loose", virtual: true, group: true, nameAr: "غير مرتبطين", nameLat: "Non rattachés" } : null;
  return hierarchy(root, d => {
    if (d.id === "root") return loose ? [...t.roots, loose] : t.roots;
    if (d.id === "loose") return t.loose;
    if (expanded && !expanded.has(d.id)) return null;
    const c = t.children.get(d.id);
    return c && c.length ? c : null;
  });
}

/** Text of a node for the chosen script ("ar" | "lat" | "both" → array of lines). */
export function lines(d, script) {
  if (d.virtual) return script === "lat" ? [d.nameLat] : script === "ar" ? [d.nameAr || d.nameLat] : [d.nameAr, d.nameLat].filter(Boolean);
  if (d.masked) return [script === "ar" ? "شخص حي" : script === "lat" ? "Personne vivante" : "👤 شخص حي"];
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

/** Relationship between two persons (patrilineal tree): returns { lca, upA, upB, label } or null. */
export function relationship(t, a, b) {
  if (!a || !b) return null;
  const chainA = [a, ...ancestors(t.byId, a)];
  const idx = new Map(chainA.map((p, i) => [p.id, i]));
  const chainB = [b, ...ancestors(t.byId, b)];
  const j = chainB.findIndex(p => idx.has(p.id));
  if (j < 0) return { lca: null, pathA: chainA, pathB: chainB, label: "Aucun ancêtre commun dans les données" };
  const lca = chainB[j];
  const i = idx.get(lca.id);
  const f = b.gender === "F";
  const s = n => (n > 1 ? "s" : "");
  let label;
  if (i === 0 && j === 0) label = "Même personne";
  else if (i === 0) label = j === 1 ? (f ? "fille" : "fils") : j === 2 ? (f ? "petite-fille" : "petit-fils")
    : `descendant${f ? "e" : ""} à la ${j}e génération`;
  else if (j === 0) label = i === 1 ? (f ? "mère" : "père") : i === 2 ? (f ? "grand-mère" : "grand-père")
    : i === 3 ? (f ? "arrière-grand-mère" : "arrière-grand-père") : `ancêtre (${i} générations au-dessus)`;
  else if (i === 1 && j === 1) label = f ? "sœur" : "frère";
  else if (Math.min(i, j) === 1) {
    if (i === 1) label = j === 2 ? (f ? "nièce" : "neveu") : `${f ? "petite-nièce" : "petit-neveu"} (${j - 1} générations plus bas)`;
    else label = i === 2 ? (f ? "tante paternelle" : "oncle paternel") : `${f ? "grand-tante" : "grand-oncle"} (${i - 1} générations plus haut)`;
  } else {
    const degree = Math.min(i, j) - 1, removed = Math.abs(i - j);
    label = degree === 1 ? `cousin${f ? "e" : ""} germain${f ? "e" : ""}` : degree === 2 ? `cousin${f ? "e" : ""} issu${f ? "e" : ""} de germains`
      : `cousin${f ? "e" : ""} au ${degree}e degré`;
    if (removed) label += ` (décalage de ${removed} génération${s(removed)})`;
  }
  return { lca, upA: i, upB: j, pathA: chainA.slice(0, i + 1), pathB: chainB.slice(0, j + 1), label };
}

/** Download helpers for the poster. */
export function downloadSvg(svg, filename) {
  const blob = new Blob([serialize(svg)], { type: "image/svg+xml;charset=utf-8" });
  trigger(URL.createObjectURL(blob), filename);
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
    c.toBlob(b => trigger(URL.createObjectURL(b), filename), "image/png");
  };
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(serialize(svg));
}
function serialize(svg) {
  const clone = svg.cloneNode(true);
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const g = clone.querySelector("g[data-zoom]");
  if (g) g.removeAttribute("transform");
  return new XMLSerializer().serializeToString(clone);
}
function trigger(url, filename) {
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
