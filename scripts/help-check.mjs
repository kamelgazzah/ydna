#!/usr/bin/env node
// V0.6.12 — checks the in-app help (docs/help/<lang>/*.md): every language has the same topics, each with the
// same number of sections (contextual « ? » links point to a section by its index), and the front matter is complete.
//   npm run help:check
// Also run by `npm run release`, which refuses a release with errors.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const HELP_LANGS = ["fr", "en", "ar"];
const AUDIENCES = ["all", "member", "contributor", "admin"];
const PAGES = ["any", "account", "tree", "ysnp", "admin"];
const REQUIRED = ["id", "title", "audience", "page", "order", "keywords", "questions"];

function parse(text) {
  const m = text.replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return null;
  const meta = {};
  for (const line of m[1].split("\n")) { const i = line.indexOf(":"); if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
  const sections = ("\n" + m[2]).split(/\n## /).slice(1).map(p => p.split("\n")[0].trim());
  return { meta, sections };
}

/** Errors found in docs/help (empty list = all good) */
export function checkHelp(root = new URL("../", import.meta.url)) {
  const errors = [];
  const dir = new URL("docs/help/", root);
  const byLang = {};
  for (const lang of HELP_LANGS) {
    const d = new URL(`${lang}/`, dir);
    if (!existsSync(d)) { errors.push(`docs/help/${lang}/ manquant`); continue; }
    byLang[lang] = new Map();
    for (const f of readdirSync(d).filter(f => f.endsWith(".md"))) {
      const t = parse(readFileSync(new URL(f, d), "utf8"));
      const where = `docs/help/${lang}/${f}`;
      if (!t) { errors.push(`${where} : en-tête --- … --- absent`); continue; }
      for (const k of REQUIRED) if (!t.meta[k]) errors.push(`${where} : « ${k} » manquant`);
      if (t.meta.audience && !AUDIENCES.includes(t.meta.audience)) errors.push(`${where} : audience « ${t.meta.audience} » inconnue (${AUDIENCES.join(", ")})`);
      for (const p of String(t.meta.page || "").split(/\s+/).filter(Boolean)) if (!PAGES.includes(p)) errors.push(`${where} : page « ${p} » inconnue (${PAGES.join(", ")})`);
      if (!t.sections.length) errors.push(`${where} : aucune section « ## »`);
      if (byLang[lang].has(t.meta.id)) errors.push(`${where} : id « ${t.meta.id} » en double`);
      byLang[lang].set(t.meta.id, { file: f, ...t });
    }
  }
  const fr = byLang.fr || new Map();
  for (const lang of HELP_LANGS.filter(l => l !== "fr" && byLang[l])) {
    for (const [id, t] of fr) {
      const o = byLang[lang].get(id);
      if (!o) { errors.push(`docs/help/${lang} : rubrique « ${id} » absente (présente en français)`); continue; }
      if (o.sections.length !== t.sections.length) errors.push(`docs/help/${lang}/${o.file} : ${o.sections.length} sections au lieu de ${t.sections.length} (comme en français)`);
      for (const k of ["audience", "page", "order"]) if (o.meta[k] !== t.meta[k]) errors.push(`docs/help/${lang}/${o.file} : « ${k} » différent du français`);
    }
    for (const id of byLang[lang].keys()) if (!fr.has(id)) errors.push(`docs/help/${lang} : rubrique « ${id} » absente en français`);
  }
  return errors;
}

/** Version the help was last reviewed for (docs/help/revision.txt) */
export function helpRevision(root = new URL("../", import.meta.url)) {
  const f = new URL("docs/help/revision.txt", root);
  return existsSync(f) ? readFileSync(f, "utf8").trim() : "";
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const errors = checkHelp();
  if (errors.length) { console.error(`Aide : ${errors.length} erreur(s)\n- ${errors.join("\n- ")}`); process.exit(1); }
  const n = readdirSync(new URL("../docs/help/fr/", import.meta.url)).filter(f => f.endsWith(".md")).length;
  console.log(`Aide : ${n} rubriques × ${HELP_LANGS.length} langues, structure identique. Revue pour la version ${helpRevision() || "?"}.`);
}
