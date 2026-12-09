import { Marked } from "marked";

// V0.8.3 — Markdown of the stories. renderMarkdown: safe HTML for text written by members (raw HTML shown as text,
// links only http(s) / mailto / inside the app, opened in a new tab; images only from the Library's own files).
// markdownify: a plain text (typed, pasted, imported) turned into Markdown — titles, lists, quotes, paragraphs.
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const SAFE_LINK = /^(https?:|mailto:|\/(?!\/)|#)/i, SAFE_IMG = /^\/api\/library\/files\/\d+$/;
const md = new Marked({
  gfm: true, breaks: false,
  renderer: {
    html(t) { return esc(t.text); },
    link(t) {
      const inner = this.parser.parseInline(t.tokens);
      if (!SAFE_LINK.test(t.href || "")) return inner;
      const out = /^(https?:|mailto:)/i.test(t.href);
      return `<a href="${esc(t.href)}"${t.title ? ` title="${esc(t.title)}"` : ""}${out ? ' target="_blank" rel="noopener noreferrer"' : ""}>${inner}</a>`;
    },
    image(t) { return SAFE_IMG.test(t.href || "") ? `<img src="${esc(t.href)}" alt="${esc(t.text || "")}" loading="lazy">` : esc(t.text || ""); },
  },
});
export const renderMarkdown = text => md.parse(String(text || ""));

const BULLET = /^\s*([-*•–—▪◦·]|\d{1,3}[.)])\s+/;
const QUOTE_OPEN = /^\s*[«"“„]/, QUOTE_CLOSE = /[»"”]\s*[.!?]?\s*$/;
const isTitle = (line, alone) => {
  const s = line.trim();
  if (!s || s.length > 90 || /^#/.test(s) || BULLET.test(s)) return false;
  if (/[.,;:،؛]$/.test(s)) return false;
  const caps = /[A-ZÀ-Ý]/.test(s) && s === s.toUpperCase();
  return alone && (caps || s.split(/\s+/).length <= 10);
};
const titleCase = s => (s === s.toUpperCase() && /[A-ZÀ-Ý]/.test(s) ? s.charAt(0) + s.slice(1).toLowerCase() : s);

/** Plain text → Markdown. A text that already looks like Markdown (titles #, lists) is only tidied. */
export function markdownify(input) {
  const text = String(input || "").replace(/\r\n?/g, "\n").replace(/ /g, " ").replace(/[ \t]+\n/g, "\n").trim();
  if (!text) return "";
  const blocks = text.split(/\n\s*\n+/);
  const out = [];
  for (const raw of blocks) {
    const lines = raw.split("\n").map(l => l.replace(/\s+$/, ""));
    // already Markdown, a table, or code: kept as it is
    if (/^(#{1,6}\s|>|```|\|)/.test(lines[0].trim())) { out.push(lines.join("\n")); continue; }
    // a title: one short line alone, without final punctuation
    if (lines.length === 1 && isTitle(lines[0], true)) { out.push(`## ${titleCase(lines[0].trim())}`); continue; }
    // a list: most lines begin with a bullet or a number
    const bullets = lines.filter(l => BULLET.test(l)).length;
    if (bullets && bullets >= Math.ceil(lines.length / 2)) {
      const head = [], items = [];
      let n = 0;
      for (const l of lines) {
        if (BULLET.test(l)) {
          const num = /^\s*\d{1,3}[.)]/.test(l);
          items.push(`${num ? `${++n}.` : "-"} ${l.replace(BULLET, "").trim()}`);
        } else if (items.length) items[items.length - 1] += ` ${l.trim()}`;
        else head.push(l.trim());
      }
      // the lines before the list: its title (short, without final punctuation) or a paragraph
      if (head.length) out.push(head.length === 1 && isTitle(head[0], true) ? `### ${titleCase(head[0])}` : head.join(" "));
      out.push(items.join("\n")); continue;
    }
    const para = lines.map(l => l.trim()).join(" ").replace(/\s{2,}/g, " ");
    // a quotation: the whole block between quotation marks
    if (QUOTE_OPEN.test(para) && QUOTE_CLOSE.test(para) && para.length > 20) { out.push(`> ${para}`); continue; }
    // a first short line followed by text: a title then a paragraph
    if (lines.length > 1 && isTitle(lines[0], true) && lines[0].length < 70 && lines.slice(1).join(" ").length > 80) {
      out.push(`## ${titleCase(lines[0].trim())}`, lines.slice(1).map(l => l.trim()).join(" ").replace(/\s{2,}/g, " "));
      continue;
    }
    out.push(para);
  }
  // bare addresses become links (marked links them; here only « www. » without https)
  return out.join("\n\n").replace(/(^|\s)(www\.[^\s)]+)/g, "$1<https://$2>").trim();
}
