#!/usr/bin/env node
// Bump the version and turn the "Non publié" section of docs/CHANGELOG.md into a release.
//   npm run release              -> patch (0.2.0 -> 0.2.1)  corrections
//   npm run release -- minor     -> minor (0.2.1 -> 0.3.0)  new features
//   npm run release -- major     -> major (0.3.0 -> 1.0.0)  major platform change
//   npm run release -- patch -m "Correction de …"   adds a line if "Non publié" is empty
// Then: git add -A && git commit -m "release: vX.Y.Z" && git push
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = p => readFileSync(new URL(p, root), "utf8");
const write = (p, s) => writeFileSync(new URL(p, root), s);

const args = process.argv.slice(2);
const level = ["patch", "minor", "major"].find(l => args.includes(l)) || "patch";
const notes = args.flatMap((a, i) => (a === "-m" && args[i + 1] ? [args[i + 1]] : []));

const pkg = JSON.parse(read("package.json"));
const [x, y, z] = pkg.version.split(".").map(Number);
const next = level === "major" ? `${x + 1}.0.0` : level === "minor" ? `${x}.${y + 1}.0` : `${x}.${y}.${z + 1}`;
const today = new Date().toISOString().slice(0, 10);

// ---- CHANGELOG ----
let log = read("docs/CHANGELOG.md").replace(/\r\n/g, "\n");
const HEAD = "## [Non publié]";
const start = log.indexOf(HEAD);
if (start < 0) { console.error(`"${HEAD}" introuvable dans docs/CHANGELOG.md`); process.exit(1); }
const bodyStart = start + HEAD.length;
const nextSection = log.indexOf("\n## [", bodyStart);
let body = log.slice(bodyStart, nextSection < 0 ? undefined : nextSection).trim();
if (notes.length) body = `${body ? body + "\n\n" : ""}### ${level === "patch" ? "Corrigé" : "Ajouté"}\n${notes.map(n => `- ${n}`).join("\n")}`;
if (!body) {
  console.error('Rien à publier : complétez "## [Non publié]" dans docs/CHANGELOG.md ou passez -m "description".');
  process.exit(1);
}
log = `${log.slice(0, start)}${HEAD}\n\n## [${next}] — ${today}\n\n${body}\n${nextSection < 0 ? "" : log.slice(nextSection)}`;
write("docs/CHANGELOG.md", log);

// ---- package.json (+ lock) ----
pkg.version = next;
write("package.json", JSON.stringify(pkg, null, 2) + "\n");
try {
  const lock = JSON.parse(read("package-lock.json"));
  lock.version = next;
  if (lock.packages?.[""]) lock.packages[""].version = next;
  write("package-lock.json", JSON.stringify(lock, null, 2) + "\n");
} catch { /* no lock file */ }

// ---- ROADMAP: current version line ----
const roadmap = read("docs/ROADMAP.md").replace(/\*\*Version actuelle : V[\d.]+\*\*/, `**Version actuelle : V${next}**`);
write("docs/ROADMAP.md", roadmap);

console.log(`Version ${x}.${y}.${z} -> ${next} (${level}). Pensez à mettre à jour les statuts de docs/ROADMAP.md, puis :`);
console.log(`  git add -A && git commit -m "release: v${next}" && git push`);
