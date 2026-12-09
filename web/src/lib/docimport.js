import { markdownify } from "./markdown.js";
import { tr } from "../i18n/index.js";

// V0.8.4 — a story imported from a file, read in the browser (nothing is sent before the author agrees):
// text (.txt, .md: UTF-8, UTF-16 or an old Windows code page), Word (.docx: its own small ZIP reader, headings,
// lists, bold, italic, links, tables, images) and PDF (pdf.js, loaded only when a PDF is opened; lines grouped
// into paragraphs, large lines become headings, page numbers and repeated headers dropped).

export const MAX_READ = 30 * 1024 * 1024;     // bytes a file may have to be read here (its text only is kept)

const fail = msg => { throw new Error(tr(msg)); };

/** Which reader: by the bytes first, then by the name */
export function kindOf(u8, name = "") {
  const s = String.fromCharCode(...u8.subarray(0, 8));
  if (s.startsWith("%PDF-")) return "pdf";
  if (u8[0] === 0x50 && u8[1] === 0x4b && u8[2] === 0x03 && u8[3] === 0x04) return /\.docx$/i.test(name) || !/\.(zip|odt|xlsx|pptx)$/i.test(name) ? "docx" : null;
  if (u8[0] === 0xd0 && u8[1] === 0xcf && u8[2] === 0x11 && u8[3] === 0xe0) return "doc";   // Word 97–2003
  if (/\.(txt|md|markdown|text)$/i.test(name) || !u8.subarray(0, 4096).includes(0) || (u8[0] === 0xff && u8[1] === 0xfe) || (u8[0] === 0xfe && u8[1] === 0xff)) return "txt";
  return null;
}

// ---------- text ----------
export function decodeText(u8) {
  if (u8[0] === 0xff && u8[1] === 0xfe) return new TextDecoder("utf-16le").decode(u8.subarray(2));
  if (u8[0] === 0xfe && u8[1] === 0xff) return new TextDecoder("utf-16be").decode(u8.subarray(2));
  try { return new TextDecoder("utf-8", { fatal: true }).decode(u8).replace(/^﻿/, ""); } catch { /* an old code page */ }
  // Arabic (Windows-1256) or Western (Windows-1252): the one that gives Arabic letters wins when it gives many
  const ar = new TextDecoder("windows-1256").decode(u8), la = new TextDecoder("windows-1252").decode(u8);
  const arabic = (ar.match(/[ء-ي]/g) || []).length, letters = (la.match(/[A-Za-zÀ-ÿ]/g) || []).length;
  return arabic > letters * 0.4 ? ar : la;
}

// ---------- ZIP (the container of a .docx) ----------
async function inflateRaw(u8) {
  const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
export function readZip(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 22 - 65535); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) fail("Fichier Word illisible");
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true), total = 0;
  const entries = new Map();
  for (let k = 0; k < count; k++) {
    if (p + 46 > u8.length || dv.getUint32(p, true) !== 0x02014b50) fail("Fichier Word illisible");
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    entries.set(new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen)), { method, csize, usize, off });
    total += usize;
    p += 46 + nlen + elen + clen;
  }
  if (total > 200 * 1024 * 1024) fail("Fichier Word illisible");      // not a real document (a « zip bomb »)
  const get = async name => {
    const e = entries.get(name);
    if (!e) return null;
    const start = e.off + 30 + dv.getUint16(e.off + 26, true) + dv.getUint16(e.off + 28, true);
    const data = u8.subarray(start, start + e.csize);
    if (e.method === 0) return data;
    if (e.method === 8) return inflateRaw(data);
    return fail("Fichier Word illisible");
  };
  return { names: [...entries.keys()], get };
}

// ---------- Word (.docx) ----------
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const RNS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const IMG = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
const xml = async (zip, name) => { const b = await zip.get(name); return b ? new DOMParser().parseFromString(new TextDecoder().decode(b), "application/xml") : null; };
const wa = (el, name) => el?.getAttributeNS(W, name) ?? el?.getAttribute(`w:${name}`) ?? null;
const kids = (el, name) => [...(el?.children || [])].filter(c => c.localName === name);
const kid = (el, name) => kids(el, name)[0] || null;
const on = el => !!el && !["0", "false", "off", "none"].includes(String(wa(el, "val") ?? "true"));
const escMd = s => s.replace(/([\\`*_[\]])/g, "\\$1");
const wrapMark = (s, m) => { const a = s.match(/^\s*/)[0], z = s.match(/\s*$/)[0], core = s.trim(); return core ? `${a}${m}${core}${m}${z}` : s; };

export async function docxToMarkdown(buf) {
  const zip = readZip(buf);
  const doc = await xml(zip, "word/document.xml");
  if (!doc || doc.getElementsByTagName("parsererror").length) fail("Fichier Word illisible");
  const styles = new Map(), quoteStyles = new Set();
  const st = await xml(zip, "word/styles.xml");
  for (const s of st ? [...st.getElementsByTagNameNS(W, "style")] : []) {
    const id = wa(s, "styleId"), name = String(wa(kid(s, "name"), "val") || "").toLowerCase();
    const lvl = wa(kid(kid(s, "pPr"), "outlineLvl"), "val");
    const m = name.match(/^(?:heading|titre)\s*(\d)/);
    styles.set(id, name === "title" || name === "titre" ? 0 : m ? Number(m[1]) : lvl != null ? Number(lvl) + 1 : null);
    if (/quote|citation/.test(name)) quoteStyles.add(id);
  }
  // numbering: numId → level → bullet | decimal
  const nums = new Map();
  const nb = await xml(zip, "word/numbering.xml");
  if (nb) {
    const abs = new Map([...nb.getElementsByTagNameNS(W, "abstractNum")].map(a => [wa(a, "abstractNumId"), new Map(kids(a, "lvl").map(l => [wa(l, "ilvl"), wa(kid(l, "numFmt"), "val")]))]));
    for (const n of nb.getElementsByTagNameNS(W, "num")) nums.set(wa(n, "numId"), abs.get(wa(kid(n, "abstractNumId"), "val")) || new Map());
  }
  const rels = new Map();
  const rx = await xml(zip, "word/_rels/document.xml.rels");
  for (const r of rx ? [...rx.getElementsByTagName("Relationship")] : []) rels.set(r.getAttribute("Id"), { target: r.getAttribute("Target") || "", external: r.getAttribute("TargetMode") === "External" });
  const images = [], byRel = new Map();
  const image = async rid => {
    if (byRel.has(rid)) return byRel.get(rid);
    const rel = rels.get(rid);
    let key = null;
    const ext = (rel?.target.split(".").pop() || "").toLowerCase();
    if (rel && !rel.external && IMG[ext]) {
      const path = rel.target.startsWith("/") ? rel.target.slice(1) : `word/${rel.target.replace(/^\.\//, "")}`;
      const data = await zip.get(path);
      if (data) { key = `img${images.length + 1}`; images.push({ key, name: path.split("/").pop(), mime: IMG[ext], data: new Uint8Array(data) }); }
    }
    byRel.set(rid, key);
    return key;
  };

  // the text of a paragraph, with bold / italic / links / images
  const inline = async p => {
    const segs = [];
    const run = async (r, link) => {
      const rPr = kid(r, "rPr");
      const b = on(kid(rPr, "b")), i = on(kid(rPr, "i"));
      for (const c of r.children) {
        if (c.localName === "t") segs.push({ t: escMd(c.textContent), b, i, link });
        else if (c.localName === "tab") segs.push({ t: " ", b, i, link });
        else if (c.localName === "br" && wa(c, "type") !== "page") segs.push({ t: "  \n", b: false, i: false, raw: true });
        else if (c.localName === "drawing" || c.localName === "pict") {
          for (const bl of c.getElementsByTagNameNS(A, "blip")) {
            const key = await image(bl.getAttributeNS(RNS, "embed") || bl.getAttribute("r:embed"));
            if (key) segs.push({ t: `![${key}](docx-image:${key})`, raw: true });
          }
        }
      }
    };
    const walk = async (el, link) => {
      for (const c of el.children) {
        if (c.localName === "r") await run(c, link);
        else if (c.localName === "hyperlink") {
          const rel = rels.get(c.getAttributeNS(RNS, "id") || c.getAttribute("r:id"));
          await walk(c, rel?.external && /^https?:\/\//i.test(rel.target) ? rel.target : link);
        } else if (!["pPr", "del", "moveFrom", "rPr", "proofErr", "bookmarkStart", "bookmarkEnd"].includes(c.localName)) await walk(c, link);
      }
    };
    await walk(p, null);
    // neighbouring pieces with the same marks are joined before the marks are written
    const out = [];
    for (const s of segs) {
      const last = out[out.length - 1];
      if (last && !s.raw && !last.raw && last.b === s.b && last.i === s.i && last.link === s.link) last.t += s.t; else out.push({ ...s });
    }
    let text = "";
    for (const s of out) {
      if (s.raw) { text += s.t; continue; }
      let t = s.t;
      if (s.i) t = wrapMark(t, "*");
      if (s.b) t = wrapMark(t, "**");
      if (s.link && t.trim()) t = `[${t.trim()}](${s.link})`;
      text += t;
    }
    return text.replace(/[ \t]+/g, " ").trim();
  };

  const lines = [];
  let title = null, n = new Map();
  const cell = async tc => (await Promise.all(kids(tc, "p").map(inline))).filter(Boolean).join(" ").replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");
  const body = doc.getElementsByTagNameNS(W, "body")[0];
  for (const el of body ? body.children : []) {
    if (el.localName === "tbl") {
      const rows = [];
      for (const tr of kids(el, "tr")) rows.push(await Promise.all(kids(tr, "tc").map(cell)));
      if (rows.length) {
        const w = Math.max(...rows.map(r => r.length));
        const line = r => `| ${[...r, ...Array(w - r.length).fill("")].join(" | ")} |`;
        lines.push("", line(rows[0]), `| ${Array(w).fill("---").join(" | ")} |`, ...rows.slice(1).map(line), "");
      }
      continue;
    }
    if (el.localName !== "p") continue;
    const pPr = kid(el, "pPr");
    const style = wa(kid(pPr, "pStyle"), "val");
    const outline = wa(kid(pPr, "outlineLvl"), "val");
    const level = styles.get(style) ?? (outline != null ? Number(outline) + 1 : null);
    const text = await inline(el);
    if (!text) { lines.push(""); continue; }
    const numPr = kid(pPr, "numPr");
    if (level === 0 || (level === 1 && !title && !lines.some(Boolean))) {
      if (!title) { title = text.replace(/\\([\\`*_[\]])/g, "$1").replace(/\*/g, ""); if (level === 0) continue; }
    }
    if (level != null && level >= 0 && level <= 9 && !numPr) { lines.push("", `${"#".repeat(Math.min(Math.max(level, 1) + 1, 4))} ${text.replace(/^\*\*(.*)\*\*$/, "$1")}`, ""); continue; }
    if (numPr) {
      const id = wa(kid(numPr, "numId"), "val"), ilvl = wa(kid(numPr, "ilvl"), "val") || "0";
      const fmt = nums.get(id)?.get(ilvl) || "bullet";
      const k = `${id}:${ilvl}`;
      const num = fmt !== "bullet" && fmt !== "none";
      if (num) n.set(k, (n.get(k) || 0) + 1);
      lines.push(`${"   ".repeat(Number(ilvl) || 0)}${num ? `${n.get(k)}.` : "-"} ${text}`);
      continue;
    }
    n = new Map();
    const quote = quoteStyles.has(style);
    lines.push("", quote ? `> ${text}` : /^(#|>|-|\+|\d+\.)\s/.test(text) ? `\\${text}` : text, "");
  }
  const markdown = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  const core = await xml(zip, "docProps/core.xml");
  const docTitle = core?.getElementsByTagNameNS("http://purl.org/dc/elements/1.1/", "title")[0]?.textContent?.trim();
  return { markdown, raw: markdown, title: title || docTitle || null, images };
}

// ---------- PDF ----------
let pdfjs = null;
async function loadPdf() {
  if (pdfjs) return pdfjs;
  const [lib, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
  lib.GlobalWorkerOptions.workerSrc = worker.default;
  pdfjs = lib;
  return lib;
}
const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const BULLET = /^\s*([-*•–—▪◦·]|\d{1,3}[.)])\s+/;

export async function pdfToMarkdown(buf, onProgress) {
  const lib = await loadPdf();
  const task = lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, verbosity: 0 });
  const doc = await task.promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    const lines = [];
    let cur = null;
    for (const it of tc.items) {
      if (typeof it.str !== "string") continue;
      const y = it.transform[5], size = Math.round(Math.hypot(it.transform[2], it.transform[3]) * 10) / 10 || it.height || 0;
      if (!cur || Math.abs(cur.y - y) > Math.max(2, size * 0.5)) { if (cur && cur.text.trim()) lines.push(cur); cur = { text: "", y, size: 0 }; }
      cur.text += it.str;
      if (it.str.trim()) cur.size = Math.max(cur.size, size);
      if (it.hasEOL) { if (cur.text.trim()) lines.push(cur); cur = null; }
    }
    if (cur && cur.text.trim()) lines.push(cur);
    pages.push(lines.map(l => ({ ...l, text: l.text.replace(/\s+/g, " ").trim() })));
    onProgress?.(i, doc.numPages);
    page.cleanup();
  }
  const numPages = doc.numPages;
  await task.destroy();
  const all = pages.flat();
  if (!all.length) fail("Ce PDF ne contient pas de texte (document scanné ?) : il faudrait une reconnaissance de caractères.");
  // a line found at the top or the bottom of at least 3 pages (header, footer) and page numbers are dropped
  const edge = new Map();
  for (const p of pages) for (const l of [p[0], p[p.length - 1]]) if (l) { const k = l.text.replace(/\d+/g, "#"); edge.set(k, (edge.get(k) || 0) + 1); }
  const noise = l => /^(page\s*)?\d{1,4}(\s*(\/|sur|of)\s*\d{1,4})?$/i.test(l.text) || (pages.length >= 3 && (edge.get(l.text.replace(/\d+/g, "#")) || 0) >= 3);
  const body = median(all.map(l => l.size).filter(Boolean)) || 10;
  const out = [];
  let para = "";
  const flush = () => { if (para.trim()) out.push(para.trim()); para = ""; };
  for (const lines of pages) {
    // the usual line spacing: the short gaps between two lines of ordinary text (a paragraph break is wider)
    const gaps = [];
    const plain = l => l.size < body * 1.25;
    for (let k = 1; k < lines.length; k++) { const g = Math.abs(lines[k - 1].y - lines[k].y); if (g > 0 && plain(lines[k - 1]) && plain(lines[k])) gaps.push(g); }
    gaps.sort((x, y) => x - y);
    const lineGap = gaps[Math.floor((gaps.length - 1) / 4)] || body * 1.2;
    let prev = null;
    for (const l of lines) {
      if (noise(l)) { prev = null; continue; }
      const big = l.size >= body * 1.25 && l.text.length <= 120;
      const gap = prev ? Math.abs(prev.y - l.y) : 0;
      if (big) { flush(); out.push(`## ${l.text}`); prev = l; continue; }
      if (!prev || gap > lineGap * 1.45 || Math.abs(l.size - prev.size) > body * 0.15) flush();
      if (BULLET.test(l.text)) para += (para ? "\n" : "") + l.text;
      else if (/[A-Za-zÀ-ÿ]-$/.test(para) && /^[a-zà-ÿ]/.test(l.text)) para = para.slice(0, -1) + l.text;    // a word cut at the end of the line
      else para += (para ? (para.endsWith("\n") ? "" : " ") : "") + l.text;
      prev = l;
    }
    flush();
  }
  const raw = out.join("\n\n");
  return { markdown: markdownify(raw), raw: pages.map(p => p.map(l => l.text).join("\n")).join("\n\n"), title: null, images: [], pages: numPages };
}

/** Reads a File: { kind, markdown, raw, title, images } */
export async function readDocument(file, onProgress) {
  if (file.size > MAX_READ) fail("Fichier trop gros pour être lu (30 Mo au plus)");
  const u8 = new Uint8Array(await file.arrayBuffer());
  const kind = kindOf(u8, file.name);
  if (kind === "doc") fail("Ancien format Word (.doc) : enregistrez-le en .docx ou en PDF, puis importez-le.");
  if (!kind) fail("Format non reconnu : texte (.txt), Word (.docx) ou PDF seulement");
  if (kind === "pdf") return { kind, bytes: u8, ...(await pdfToMarkdown(u8, onProgress)) };
  if (kind === "docx") return { kind, bytes: u8, ...(await docxToMarkdown(u8)) };
  const text = decodeText(u8);
  return { kind, bytes: u8, markdown: markdownify(text), raw: text, title: null, images: [] };
}

/** Sends one file to the Library (raw bytes); returns { id, url, name, size, kind } */
export async function uploadFile(bytes, { kind, name, story }) {
  const q = new URLSearchParams({ kind, name: name || "" });
  if (story) q.set("story", String(story));
  const r = await fetch(`/api/library/files?${q}`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/octet-stream" }, body: bytes });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error ? tr(data.error) : tr("Erreur {{status}}", { status: r.status }));
  return data;
}
