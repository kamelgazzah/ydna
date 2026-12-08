// V0.7.0 — renders the managed pages of the dna repository from <dna>/content/site.json (local use; SmartDNA
// does the same when the admin publishes). Only the region between the markers changes.
//   node scripts/site-render.mjs ../dna            shows which pages would change
//   node scripts/site-render.mjs ../dna --write    writes them
//   --demo   pretend 3 links were added recently (preview of « Nouveautés » only, never with --write on real data)
import fs from "node:fs";
import path from "node:path";
import { renderPage, spliceRegion, readRegion } from "../server/site/render.js";

const dir = process.argv[2];
if (!dir) { console.error("usage: node scripts/site-render.mjs <dossier du dépôt dna> [--write] [--demo]"); process.exit(2); }
const write = process.argv.includes("--write"), demo = process.argv.includes("--demo");
const site = JSON.parse(fs.readFileSync(path.join(dir, "content", "site.json"), "utf8"));
if (demo) {
  const day = k => new Date(Date.now() - k * 86400000).toISOString().slice(0, 10);
  const links = site.pages[0].blocks.filter(b => b.type === "links").flatMap(b => b.items);
  links[3].added = day(2); links[9].added = day(20); links[15].added = day(90);
}
for (const page of site.pages.filter(p => !p.external)) {
  for (const lang of site.langs) {
    const file = path.join(dir, page.files[lang]);
    const html = fs.readFileSync(file, "utf8");
    const region = renderPage(site, page, lang, new Date());
    const changed = readRegion(html) !== region || !html.includes("smartdna:content");
    console.log(`${page.files[lang].padEnd(22)} ${changed ? "modifiée" : "inchangée"}`);
    if (write && changed) fs.writeFileSync(file, spliceRegion(html, region));
  }
}
