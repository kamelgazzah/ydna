// V0.8.89 — import of a whole population file into a LOCAL database (millions of rows: too many for the import screen).
// Usage (never against the online database):
//   DATABASE_URL=postgresql://…@localhost:…/dna_pop node --env-file=.env.local-docker scripts/pop-bulk-import.mjs <file.tsv>
// The file: one person per line, 11 columns separated by tabs, no header:
//   id, full name, first name, father, grandfather, family name, wilaya, delegation, imada, sex (M / F / empty), death date (YYYY-MM-DD / empty)
// Each row is cleaned as at every import (cleanRow: presentation forms, « ـ » removed, « عبد » glued, spaces); a person
// already in the database is left as it is (its corrections kept); then, once for the whole file, the kept starts of
// family names and the wider families (finishBulk). The file holds personal data: keep it on this computer, never commit it.
import fs from "node:fs";
import readline from "node:readline";
import { pool } from "../server/db.js";
import { cleanRow, finishBulk } from "../server/population.js";

const file = process.argv[2];
const url = String(process.env.DATABASE_URL || "");
if (!file || !fs.existsSync(file)) { console.error("Fichier introuvable :", file); process.exit(1); }
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) { console.error("Base locale seulement (localhost) : import refusé."); process.exit(1); }

const PACKET = 20000;
const COLS = ["id", "name", "prenom", "prenom_pere", "prenom_grandpere", "fam_name", "wilaya", "delegation", "imada", "sexe", "death_date"];
const t0 = Date.now();
const batch = (await pool.query(`INSERT INTO pop.import_batch (file_name, created_by) VALUES ($1, NULL) RETURNING id`, [`bulk: ${file.split(/[\\/]/).pop()}`])).rows[0].id;
let read = 0, added = 0, kept = 0, rejected = 0, rows = [];
const seen = new Set();

async function flush() {
  if (!rows.length) return;
  const col = i => rows.map(x => x[i]);
  const r = await pool.query(`
    INSERT INTO pop.person (src_id, full_name, first_name, father, grandfather, family, wilaya, delegation, imada, gender, death_date, batch_id)
    SELECT *, $12::int FROM unnest($1::bigint[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[],
                                   $8::text[], $9::text[], $10::char(1)[], $11::date[])
    ON CONFLICT (src_id) DO NOTHING`, [...Array.from({ length: 11 }, (_, i) => col(i)), batch]);
  added += r.rowCount; kept += rows.length - r.rowCount;
  rows = [];
  const s = (Date.now() - t0) / 1000;
  process.stdout.write(`\r${read.toLocaleString("fr-FR")} lues · ${added.toLocaleString("fr-FR")} ajoutées · ${kept.toLocaleString("fr-FR")} déjà là · ${rejected} refusées · ${Math.round(read / s)} /s   `);
}

const rl = readline.createInterface({ input: fs.createReadStream(file, { encoding: "utf8" }), crlfDelay: Infinity });
for await (const line of rl) {
  if (!line) continue;
  read++;
  const f = line.split("\t");
  const r = Object.fromEntries(COLS.map((k, i) => [k, f[i]]));
  const src = Number(String(r.id ?? "").trim());
  if (f.length !== 11 || !Number.isSafeInteger(src) || src <= 0 || seen.has(src)) { rejected++; continue; }
  seen.add(src);
  rows.push(cleanRow(src, r));
  if (rows.length >= PACKET) await flush();
}
await flush();
console.log("\nGrandes familles et débuts de noms…");
const clans = await finishBulk(pool, batch);
await pool.query(`UPDATE pop.import_batch SET rows_read = $2, added = $3, kept = $4, rejected = $5, finished_at = now() WHERE id = $1`, [batch, read, added, kept, rejected]);
console.log(`Terminé en ${Math.round((Date.now() - t0) / 60000)} min : ${added.toLocaleString("fr-FR")} ajoutées, ${kept.toLocaleString("fr-FR")} déjà là, ${rejected} refusées, ${clans.toLocaleString("fr-FR")} grandes familles posées (import n° ${batch}).`);
await pool.end();
