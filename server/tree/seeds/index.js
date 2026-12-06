import { readFile } from "node:fs/promises";
import { pool } from "../../db.js";
import { parseSource, analyse, commitImport } from "../importer.js";

// One-time data migrations ("seeds"), run at server startup (so on the next Render deploy).
// Guards against double insertion:
//   1. a seed recorded in app_migrations is never run again;
//   2. a family that already exists in the database is skipped (its data is kept as is);
//   3. a transaction-level advisory lock prevents two instances from running the same seed together;
//   4. everything happens in ONE transaction: on error nothing is written and the seed is retried at next start.

const SEEDS = [
  {
    id: "2026-12-06-tree-msaken-gazzah",
    description: "Import initial des arbres Msaken et El Gazzah (dépôt msaken, noms arabes)",
    families: [
      // Msaken first: the common ancestor and the qsour founders, shared with El Gazzah (same ids → stored once)
      { slug: "msaken", nameAr: "مساكن", nameLat: "Msaken", file: "msaken.json" },
      { slug: "gazzah", nameAr: "القزّاح", nameLat: "El Gazzah", file: "gazzah.json" },
    ],
  },
];

const LOCK_KEY = 72_814_406;   // arbitrary constant for pg_advisory_xact_lock

export async function runSeeds({ log = console.log } = {}) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_migrations (
      id         TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      details    JSONB
    )`);
  const results = [];
  for (const seed of SEEDS) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock($1)", [LOCK_KEY]);
      const done = await client.query("SELECT applied_at FROM app_migrations WHERE id = $1", [seed.id]);
      if (done.rowCount) {
        await client.query("ROLLBACK");
        results.push({ id: seed.id, status: "already-applied" });
        continue;
      }
      const details = { description: seed.description, families: [] };
      for (const f of seed.families) {
        const exists = await client.query("SELECT id FROM tree.family WHERE slug = $1", [f.slug]);
        if (exists.rowCount) {
          details.families.push({ slug: f.slug, status: "skipped-exists" });
          log(`[seed] ${seed.id}: famille « ${f.slug} » déjà présente — conservée, non réimportée`);
          continue;
        }
        const content = await readFile(new URL(`./data/${f.file}`, import.meta.url), "utf8");
        const { rows, errors } = parseSource(content, "json");
        const stats = await analyse(rows, errors, client);
        await commitImport({
          family: { slug: f.slug, nameAr: f.nameAr, nameLat: f.nameLat },
          rows, deceased: stats.deceased, filename: `seed:${f.file}`, format: "json", stats,
          userEmail: `seed:${seed.id}`, db: client,
        });
        details.families.push({ slug: f.slug, status: "imported", persons: rows.length, presumedDeceased: stats.presumedDeceased });
        log(`[seed] ${seed.id}: famille « ${f.slug} » importée (${rows.length} personnes)`);
      }
      await client.query("INSERT INTO app_migrations (id, details) VALUES ($1, $2)", [seed.id, details]);
      await client.query("COMMIT");
      results.push({ id: seed.id, status: "applied", details });
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      console.error(`[seed] ${seed.id} a échoué (rien n'a été écrit, nouvel essai au prochain démarrage) :`, e.message);
      results.push({ id: seed.id, status: "failed", error: e.message });
    } finally {
      client.release();
    }
  }
  return results;
}
