import { readFile } from "node:fs/promises";
import { pool } from "../../db.js";
import { parseSource, analyse, commitImport, keepRootTree } from "../importer.js";

// One-time data migrations ("seeds"), run at server startup (so on the next Render deploy).
// Guards against double insertion:
//   1. a seed recorded in app_migrations is never run again;
//   2. a family that already exists in the database is skipped (its data is kept as is) — first seed;
//   3. a transaction-level advisory lock prevents two instances from running the same seed together;
//   4. everything happens in ONE transaction: on error nothing is written and the seed is retried at next start.
// Trees are imported like the public msaken site shows them (msaken_tree.html): the root and its descendants only.

const MSAKEN = { slug: "msaken", nameAr: "مساكن", nameLat: "Msaken", file: "msaken.json" };
const GAZZAH = { slug: "gazzah", nameAr: "القزّاح", nameLat: "El Gazzah", file: "gazzah.json" };

async function loadFamily(f) {
  const content = await readFile(new URL(`./data/${f.file}`, import.meta.url), "utf8");
  const { rows: all, errors } = parseSource(content, "json");
  const { rows, excluded } = keepRootTree(all);
  return { rows, excluded, errors };
}

async function importFamily(client, f, seedId) {
  const { rows, excluded, errors } = await loadFamily(f);
  const stats = await analyse(rows, errors, client, excluded);
  await commitImport({
    family: { slug: f.slug, nameAr: f.nameAr, nameLat: f.nameLat },
    rows, deceased: stats.deceased, filename: `seed:${f.file}`, format: "json", stats,
    userEmail: `seed:${seedId}`, db: client,
  });
  return { persons: rows.length, excluded: excluded.length, presumedDeceased: stats.presumedDeceased };
}

const SEEDS = [
  {
    id: "2026-12-06-tree-msaken-gazzah",
    description: "Import initial des arbres Msaken et El Gazzah (dépôt msaken, noms arabes)",
    async run(client, log, details) {
      // Msaken first: the common ancestor and the qsour founders, shared with El Gazzah (same ids → stored once)
      for (const f of [MSAKEN, GAZZAH]) {
        const exists = await client.query("SELECT id FROM tree.family WHERE slug = $1", [f.slug]);
        if (exists.rowCount) {
          details.families.push({ slug: f.slug, status: "skipped-exists" });
          log(`[seed] ${this.id}: famille « ${f.slug} » déjà présente — conservée, non réimportée`);
          continue;
        }
        const r = await importFamily(client, f, this.id);
        details.families.push({ slug: f.slug, status: "imported", ...r });
        log(`[seed] ${this.id}: famille « ${f.slug} » importée (${r.persons} personnes)`);
      }
    },
  },
  {
    // V0.5.1: the first import cut the branch of محمّد (id 1, father حسن id 0: "0" was read as "no father") and kept
    // 41 persons the public site never shows. El Gazzah is deleted and imported again; Msaken keeps its 8 displayed
    // persons (علي id 255, whose father is not in msaken.json, leaves it). Persons shared by both trees are kept.
    id: "2026-12-07-tree-gazzah-reimport",
    description: "Suppression et réimport de l'arbre El Gazzah tel qu'affiché sur le site public msaken",
    async run(client, log, details) {
      const fams = (await client.query("SELECT id, slug FROM tree.family WHERE slug = ANY($1)", [[MSAKEN.slug, GAZZAH.slug]])).rows;
      const famId = Object.fromEntries(fams.map(f => [f.slug, f.id]));
      const scope = Object.values(famId);
      // Safety: never erase work done by hand in the application.
      // V0.5.4: one kind of hand work is tolerated and carried over: the "Décédé + ascendants" action (persons
      // marked deceased by the admin, nothing else changed). Production had 5 such persons (sources 97–101), which
      // blocked this seed. Any other edit (update, create, delete, consent, person without source id) still blocks.
      const edited = (await client.query(`
        SELECT DISTINCT p.id, p.first_name_ar, p.legacy_id, p.living, p.living_source, p.consent,
               (SELECT count(*) FROM tree.change_log l WHERE l.person_id = p.id AND l.action <> 'deceased-up')::int AS other_logs
          FROM tree.person p JOIN tree.family_person fp ON fp.person_id = p.id
         WHERE fp.family_id = ANY($1) AND (p.manual_edit OR p.consent OR p.living_source <> 'import' OR p.legacy_id IS NULL)`,
        [scope])).rows;
      const onlyDeceased = p => p.living === "deceased" && p.living_source === "admin" && !p.consent
        && p.legacy_id != null && p.other_logs === 0;
      const manual = edited.filter(p => !onlyDeceased(p));
      const otherLogs = (await client.query(
        "SELECT count(*)::int AS n FROM tree.change_log WHERE action IN ('update', 'create', 'delete')")).rows[0].n;
      if (manual.length || otherLogs) {
        return { blocked: `${Math.max(manual.length, otherLogs)} modification(s) faite(s) à la main dans Msaken/El Gazzah `
          + `(ex. ${manual.slice(0, 5).map(p => `${p.first_name_ar} #${p.id}`).join(", ") || "historique : modification, ajout ou suppression"})`
          + ` — réimport non fait, rien n'a été changé` };
      }
      const keepDeceased = edited.map(p => ({ oldId: p.id, legacyId: Number(p.legacy_id) }));
      const before = (await client.query(
        "SELECT DISTINCT person_id FROM tree.family_person WHERE family_id = ANY($1)", [scope])).rows.map(r => r.person_id);

      // Msaken: keep only the persons displayed by the public site
      if (famId.msaken) {
        const keep = (await loadFamily(MSAKEN)).rows.map(r => r.legacy_id);
        const out = await client.query(`
          DELETE FROM tree.family_person fp USING tree.person p
           WHERE fp.person_id = p.id AND fp.family_id = $1 AND NOT (p.legacy_id = ANY($2::bigint[]))
          RETURNING p.legacy_id`, [famId.msaken, keep]);
        details.families.push({ slug: "msaken", status: "trimmed", removedLegacyIds: out.rows.map(r => Number(r.legacy_id)) });
      }
      // El Gazzah: unlink everyone, then delete the persons that no longer belong to any tree
      if (famId.gazzah) await client.query("DELETE FROM tree.family_person WHERE family_id = $1", [famId.gazzah]);
      const deleted = (await client.query(`
        DELETE FROM tree.person p WHERE p.id = ANY($1::int[])
           AND NOT EXISTS (SELECT 1 FROM tree.family_person fp WHERE fp.person_id = p.id)
        RETURNING p.legacy_id`, [before])).rows.map(r => Number(r.legacy_id));

      const { excluded } = await loadFamily(GAZZAH);
      const r = await importFamily(client, GAZZAH, this.id);

      // carry over the persons the admin had marked deceased, and move their history to the new records
      const restored = [];
      for (const k of keepDeceased) {
        const p = (await client.query(`
          SELECT DISTINCT p.id FROM tree.person p JOIN tree.family_person fp ON fp.person_id = p.id
           WHERE fp.family_id = ANY($1) AND p.legacy_id = $2`, [scope, k.legacyId])).rows[0];
        if (!p) continue;   // no longer in the displayed tree
        await client.query(`UPDATE tree.person SET living = 'deceased', living_source = 'admin', manual_edit = true
                             WHERE id = $1`, [p.id]);
        if (p.id !== k.oldId) await client.query("UPDATE tree.change_log SET person_id = $1 WHERE person_id = $2", [p.id, k.oldId]);
        restored.push(k.legacyId);
      }

      await client.query(`INSERT INTO tree.change_log (action, changes, user_email) VALUES ('reimport', $1, $2)`, [{
        family: "gazzah", deletedPersons: deleted.length, imported: r.persons, keptDeceasedByAdmin: restored,
        excluded: excluded.map(x => ({ id: x.legacy_id, nom: x.first_name_ar, pere: x.legacy_father_id })),
      }, `seed:${this.id}`]);
      details.families.push({ slug: "gazzah", status: "reimported", deletedPersons: deleted.length, keptDeceasedByAdmin: restored, ...r });
      log(`[seed] ${this.id}: arbre « gazzah » supprimé (${deleted.length} personnes) et réimporté (${r.persons} personnes, ${r.excluded} écartées)`);
    },
  },
];

// result of the last run at startup, shown in Administration → Base de données et application
export const lastSeedRun = { at: null, results: [] };
export const SEED_LIST = () => SEEDS.map(s => ({ id: s.id, description: s.description }));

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
      const out = await seed.run(client, log, details);
      if (out?.blocked) {
        await client.query("ROLLBACK");
        console.warn(`[seed] ${seed.id} bloqué : ${out.blocked}`);
        results.push({ id: seed.id, status: "blocked", reason: out.blocked });
        continue;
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
  lastSeedRun.at = new Date().toISOString();
  lastSeedRun.results = results.map(({ details, ...r }) => r);
  return results;
}
