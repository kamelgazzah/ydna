// Lists the interface texts that are missing from the English and Arabic dictionaries (web/src/i18n/en.js, ar.js).
// Keys are the French texts. Sources scanned:
//   - t("…"), tt("…"), tr("…") calls in web/src
//   - French labels kept in constants and translated later with t(variable): label/text properties, setError/setMsg/
//     setStatus/useState strings, values of the LIVING / ACTIONS / STATUS / ROLE_LABELS / MESSAGES tables
//   - server messages sent to the browser: error: "…" in server/
// Usage: npm run i18n:check  (exit code 1 when something is missing; --keys prints every key)
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const walk = (dir, ext) => readdirSync(dir).flatMap(f => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? (f === "node_modules" || f === "i18n" || f === "vendor" ? [] : walk(p, ext)) : ext.test(f) ? [p] : [];
});
const STR = String.raw`"((?:[^"\\\n]|\\.)*)"`;
const unescape = s => JSON.parse(`"${s}"`);
const keys = new Map();   // key -> first file
// V0.8.27: Chinese (zh) only for the Y-SNP tree: the keys of these files (page, views, header, sharing, its API messages)
const ZH_SCOPE = /^(web[\\/]src[\\/](pages[\\/](Ysnp|SharedView)\.jsx|App\.jsx|components[\\/](ysnp[\\/].*|(ScopeWiden|Sheet|SharedBar|ShareDialog|SavedViews|ChangeJournal|Notifications|UserBadge|ShareComments)\.jsx|help[\\/]Help\.jsx|library[\\/](Stories|Articles)\.jsx)|lib[\\/](treeviz|viewstate|countries|api)\.js)|server[\\/](phylo[\\/].*|shares\.js|views\.js))$/;
const zhKeys = new Map();
// strings caught by the generic patterns that are not interface texts (CSS classes, SVG, names, script labels)
const IGNORE = [/^[a-z][a-z0-9-]*( [a-z0-9-]+)*$/, /rotate\(/, /^\//, /^#[0-9a-f]{3,8}$/i, /^(Latin|El Gazzah|Kamel El Gazzah|عربي.*)$/, /^[\w.-]+\.(js|jsx|json|csv|png|svg)$/];
const add = (k, file, generic) => {
  if (!/[A-Za-zÀ-ÿ]/.test(k)) return;
  if (generic && IGNORE.some(r => r.test(k))) return;
  if (ZH_SCOPE.test(file) && !zhKeys.has(k)) zhKeys.set(k, file);
  if (!keys.has(k)) keys.set(k, file);
};

for (const file of walk(join(root, "web", "src"), /\.(jsx?|mjs)$/)) {
  const s = readFileSync(file, "utf8"), rel = file.slice(root.length + 1);
  for (const m of s.matchAll(new RegExp(String.raw`\b(?:t|tt|tr|L)\(\s*` + STR, "g"))) add(unescape(m[1]), rel, false);
  for (const m of s.matchAll(new RegExp(STR + String.raw`[;,]?\s*\/\/ i18n`, "g"))) add(unescape(m[1]), rel, false);   // marked keys
  if (/treeviz\.js$/.test(file)) continue;     // kinship terms are written per language there, not looked up
  const generic = [
    new RegExp(String.raw`\b(?:label|text|nameLat)\s*:\s*` + STR, "g"),
    new RegExp(String.raw`\b(?:setError|setStatus|useState)\(\s*` + STR, "g"),
    new RegExp(String.raw`\?\s*` + STR + String.raw`\s*:`, "g"),                          // cond ? "…" : …
    new RegExp(String.raw`\b(?:setError|setStatus)\([^\n]*:\s*` + STR + String.raw`\s*\)`, "g"),   // … : "…")
    new RegExp(String.raw`\|\|\s*` + STR, "g"),                                            // fallback: x || "…"
  ];
  for (const re of generic) for (const m of s.matchAll(re)) add(unescape(m[1]), rel, true);
  for (const tbl of s.matchAll(/const (?:LIVING|ACTIONS|STATUS|ROLE_LABELS|MESSAGES|YF)\s*=\s*\{([\s\S]*?)\n?\};/g)) {
    for (const m of tbl[1].matchAll(new RegExp(String.raw`([\w-]+|"[^"\n]*")\s*:\s*(?:\{\s*label:\s*)?` + STR, "g"))) {
      if (m[1] !== "cls") add(unescape(m[2]), rel, false);
    }
  }
}
for (const file of walk(join(root, "server"), /\.js$/)) {
  const s = readFileSync(file, "utf8"), rel = file.slice(root.length + 1);
  for (const m of s.matchAll(new RegExp(String.raw`\berror:\s*` + STR, "g"))) add(unescape(m[1]), rel, false);
  for (const m of s.matchAll(new RegExp(String.raw`\bnew (?:Bad|Refused)\(\s*\d+,\s*` + STR, "g"))) add(unescape(m[1]), rel, true);   // V0.8.2: Bad(status, "…")
}

const load = async lng => (await import(pathToFileURL(join(root, "web", "src", "i18n", `${lng}.js`)).href)).default;
let missing = 0;
if (process.argv.includes("--keys")) for (const [k, f] of keys) console.log(`${f}\t${k}`);
for (const lng of ["en", "ar"]) {
  const dict = await load(lng);
  const miss = [...keys].filter(([k]) => !dict[k]);
  const unused = Object.keys(dict).filter(k => !keys.has(k));
  missing += miss.length;
  console.log(`\n${lng}: ${keys.size - miss.length}/${keys.size} translated${unused.length ? `, ${unused.length} unused` : ""}`);
  for (const [k, f] of miss) console.log(`  missing  ${JSON.stringify(k)}   (${f})`);
  if (process.argv.includes("--unused")) for (const k of unused) console.log(`  unused   ${JSON.stringify(k)}`);
}
{
  const dict = await load("zh");
  const miss = [...zhKeys].filter(([k]) => !dict[k]);
  missing += miss.length;
  console.log(`\nzh (Y-SNP tree only): ${zhKeys.size - miss.length}/${zhKeys.size} translated`);
  if (process.argv.includes("--zh-missing")) console.log(JSON.stringify(Object.fromEntries(miss.map(([k, f]) => [k, f])), null, 1));
  else for (const [k, f] of miss.slice(0, 20)) console.log(`  missing  ${JSON.stringify(k)}   (${f})`);
  if (miss.length > 20) console.log(`  … ${miss.length - 20} more (--zh-missing lists them all)`);
}
process.exit(missing ? 1 : 0);
