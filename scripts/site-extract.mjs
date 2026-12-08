// V0.7.0 — one-off: reads the managed region of the J-L192 resources pages of the dna repository (5 languages)
// and writes the content model (see server/site/render.js) to <dna>/content/site.json. Then checks that rendering
// that model gives back exactly the same region for every language (no data lost).
//   node scripts/site-extract.mjs ../dna            (writes content/site.json, prints the check)
//   node scripts/site-extract.mjs ../dna --check    (check only)
import fs from "node:fs";
import path from "node:path";
import { LANGS, renderRegion, readRegion } from "../server/site/render.js";

const dir = process.argv[2];
if (!dir) { console.error("usage: node scripts/site-extract.mjs <dossier du dépôt dna> [--check]"); process.exit(2); }
const checkOnly = process.argv.includes("--check");
const outArg = process.argv.indexOf("--out"), OUT = outArg > 0 ? process.argv[outArg + 1] : path.join(dir, "content", "site.json");
// texts of the pages are HTML: the model keeps plain text (render.js escapes it again)
const un = s => String(s).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&amp;/g, "&");
/** every string of the model, except the SVG icons */
const plain = (o, key) => (typeof o === "string" ? (key === "icon" ? o : un(o)) : Array.isArray(o) ? o.map(x => plain(x))
  : o && typeof o === "object" ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, plain(v, k)])) : o);
const FILES = { en: "j_l192.html", fr: "j_l192_fr.html", ar: "j_l192_ar.html", cn: "j_l192_cn.html", tur: "j_l192_tur.html" };
const MAP_FILES = { en: "jl192_map.html", fr: "jl192_map_fr.html", ar: "jl192_map_ar.html", cn: "jl192_map_cn.html", tur: "jl192_map_tur.html" };
const all = (re, s) => [...s.matchAll(re)];
const byLang = f => Object.fromEntries(LANGS.map(l => [l, f(l)]));
const same = o => new Set(Object.values(o)).size === 1;
const slug = s => s.toLowerCase().replace(/&amp;/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

const region = byLang(l => {
  const r = readRegion(fs.readFileSync(path.join(dir, FILES[l]), "utf8"));
  if (!r) throw new Error(`zone <main> introuvable : ${FILES[l]}`);
  return r;
});

// split each region into its parts: h1, intro, then <section> blocks (with the blank lines between them)
const parsed = byLang(l => {
  const r = region[l];
  const h1 = /<h1>([\s\S]*?)<\/h1>/.exec(r)[1];
  const intro = /<p class="page-intro">([\s\S]*?)<\/p>/.exec(r)[1];
  const secs = all(/(\n?)        <section( class="articles-section")?>\n([\s\S]*?)\n        <\/section>\n/g, r)
    .map(m => ({ gap: m[1] === "\n", articles: !!m[2], body: m[3] }));
  return { h1, intro, secs };
});
const n = parsed.en.secs.length;
for (const l of LANGS) if (parsed[l].secs.length !== n) throw new Error(`${l}: ${parsed[l].secs.length} sections au lieu de ${n}`);

const blocks = [];
for (let i = 0; i < n; i++) {
  const sec = byLang(l => parsed[l].secs[i]);
  const title = byLang(l => /<h2>([\s\S]*?)<\/h2>/.exec(sec[l].body)[1]);
  const base = { gap: sec.en.gap };
  if (sec.en.articles) {
    const cards = byLang(l => all(/<a class="article-card" href="([^"]*)"[\s\S]*?<svg viewBox="0 0 24 24">([\s\S]*?)<\/svg>[\s\S]*?<span class="article-tag( keep-case)?">([\s\S]*?)<\/span>[\s\S]*?<strong class="article-title"( lang="(\w+)" dir="ltr")?>([\s\S]*?)<\/strong>\s*<span class="article-sum">([\s\S]*?)<\/span>\s*<span class="article-meta"><span class="badge">([^<]*)<\/span> ([\s\S]*?) <span class="ext"/g, sec[l].body));
    const read = byLang(l => cards[l][0][10]);
    blocks.push({ ...base, id: "articles", type: "articles", title, intro: byLang(l => /<p class="page-intro">([\s\S]*?)<\/p>/.exec(sec[l].body)[1]), read,
      items: cards.en.map((c, k) => {
        const t = byLang(l => cards[l][k][7]);
        return { id: slug(c[7]), url: c[1], icon: c[2], keepCase: !!c[3], tag: byLang(l => cards[l][k][4]), title: same(t) ? t.en : t,
                 titleLang: c[6] || null, sum: byLang(l => cards[l][k][8]), badge: c[9], added: null };
      }) });
  } else if (sec.en.body.includes('<ul class="link-grid">')) {
    const lis = byLang(l => all(/<li><a href="([^"]*)"( target="_blank" rel="noopener")?( lang="(\w+)" dir="ltr")?><strong>([\s\S]*?)<\/strong><span>([\s\S]*?)<\/span><\/a><\/li>/g, sec[l].body));
    blocks.push({ ...base, id: slug(title.en), type: "links", title, items: lis.en.map((m, k) => {
      const t = byLang(l => lis[l][k][5]), lab = byLang(l => lis[l][k][6]);
      const internal = !m[2];
      const titleLang = byLang(l => lis[l][k][4] || null);
      const item = { id: slug(m[5]) || `link-${k}` };
      if (internal) {
        const fam = Object.entries(MAP_FILES).find(([, f]) => f === m[1]) ? "jl192_map" : null;
        if (!fam) throw new Error(`lien interne inconnu : ${m[1]}`);
        item.page = fam;
      } else item.url = m[1];
      item.title = same(t) ? t.en : t;
      const tl = Object.values(titleLang).find(Boolean);
      if (tl) item.titleLang = tl;
      item.label = same(lab) ? lab.en : lab;
      item.added = null;
      return item;
    }) });
  } else if (sec.en.body.includes('class="btn btn-outline"')) {
    const b = byLang(l => /<a class="btn btn-outline" href="([^"]*)">([\s\S]*?)<\/a>/.exec(sec[l].body));
    blocks.push({ ...base, id: "contact", type: "contact", title, href: b.en[1], button: byLang(l => b[l][2]) });
  } else {
    blocks.push({ ...base, id: slug(title.en), type: "text", title, text: byLang(l => /<p>([\s\S]*?)<\/p>/.exec(sec[l].body)[1]) });
  }
}

const site = plain({
  format: 2, langs: LANGS,
  pages: [
    { id: "j_l192", files: FILES, h1: byLang(l => parsed[l].h1), intro: byLang(l => parsed[l].intro), blocks },
    { id: "jl192_map", files: MAP_FILES, external: true },   // not managed yet: target of internal links only
  ],
});

let ok = true;
for (const l of LANGS) {
  const out = renderRegion(site, site.pages[0], l);
  if (out !== region[l]) {
    ok = false;
    let k = 0; while (k < out.length && out[k] === region[l][k]) k++;
    console.log(`${l}: DIFFÉRENT à ${k}\n  page  : ${JSON.stringify(region[l].slice(k - 40, k + 80))}\n  rendu : ${JSON.stringify(out.slice(k - 40, k + 80))}`);
  } else console.log(`${l}: identique (${out.length} caractères)`);
}
const count = blocks.reduce((s, b) => s + (b.items?.length || 0), 0);
console.log(`${blocks.length} blocs, ${count} fiches`);
if (!ok) process.exit(1);
if (!checkOnly) {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(site, null, 2) + "\n");
  console.log("écrit :", OUT);
}
