import { pool } from "../db.js";
import { sourceRenames, applyRenames, removedNames, pruneRemoved } from "./common.js";

// Import of a haplogroup tree from an extract of the YFull YTree (CC BY 4.0) made by scripts/yfull-extract.mjs:
// { source: "YFull YTree", version, license, licenseUrl, url, repo, root, upstream?, nodes: [{ id, parent, snps[], formed,
//   formedLow, formedHigh, tmrca, tmrcaLow, tmrcaHigh }] }. Structure only: the extract never contains samples.

const MAX_NODES = 20000;
const NAME = /^[A-Za-z0-9][\w\-*~.+/]{0,79}$/;           // node names: J-SK1382, J-SK1382*, J-Y12345~ …
const SNP = /^[^\s,]{1,80}$/;
const snpKey = v => String(v ?? "").toUpperCase().replace(/[\s-]/g, "");   // V0.8.108 (same as routes.js)
const AGE_KEYS = ["formed", "formedLow", "formedHigh", "tmrca", "tmrcaLow", "tmrcaHigh"];
const age = v => (v === null || v === undefined || v === "" ? null : Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) < 1e6 ? Number(v) : NaN);
export const slugOf = root => String(root).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
export const yfullUrl = name => `https://www.yfull.com/tree/${encodeURIComponent(String(name).replace(/\*$/, ""))}/`;

/** Checks the file and returns { meta, nodes, errors, warnings }. errors → nothing can be imported. */
export function parseExtract(content, { maxNodes = MAX_NODES } = {}) {   // V0.8.135 maxNodes: the whole YFull tree
  let d;
  try { d = typeof content === "string" ? JSON.parse(content) : content; } catch { return { errors: ["Fichier JSON illisible"] }; }
  const errors = [], warnings = [];
  if (!d || typeof d !== "object" || !Array.isArray(d.nodes)) return { errors: ["Format attendu : extrait YFull (champs root et nodes)"] };
  if (!/^YFull YTree$/.test(String(d.source || ""))) errors.push("Source non prise en charge (attendu : YFull YTree)");
  if (!NAME.test(String(d.root || ""))) errors.push("Racine absente ou invalide");
  if (d.nodes.length === 0) errors.push("Aucun nœud dans le fichier");
  if (d.nodes.length > maxNodes) errors.push(`Trop de nœuds (maximum ${maxNodes})`);
  if (errors.length) return { errors };

  const nodes = [], byName = new Map(), snpOwner = new Map();
  for (const [i, raw] of d.nodes.entries()) {
    const name = String(raw?.id ?? "");
    if (!NAME.test(name)) { errors.push(`Nœud n°${i + 1} : nom invalide`); continue; }
    if (byName.has(name)) { errors.push(`Nœud en double : ${name}`); continue; }
    const ages = {};
    for (const k of AGE_KEYS) { ages[k] = age(raw[k]); if (Number.isNaN(ages[k])) { errors.push(`${name} : âge invalide (${k})`); ages[k] = null; } }
    const snps = [];
    for (const s of Array.isArray(raw.snps) ? raw.snps : []) {
      const parts = String(s).split("/").map(x => x.trim()).filter(Boolean);
      if (!parts.length || !parts.every(p => SNP.test(p))) { warnings.push(`${name} : SNP ignoré (nom invalide)`); continue; }
      const [snpName, ...aliases] = parts;
      if (snpOwner.has(snpName)) { warnings.push(`SNP ${snpName} présent dans ${snpOwner.get(snpName)} et ${name} : gardé dans ${snpOwner.get(snpName)}`); continue; }
      snpOwner.set(snpName, name);
      snps.push({ name: snpName, aliases });
    }
    const n = { name, parent: raw.parent == null ? null : String(raw.parent), paragroup: name.endsWith("*"), snps, ...ages };
    nodes.push(n); byName.set(name, n);
  }
  const root = byName.get(String(d.root));
  if (!root) errors.push(`Racine ${d.root} absente des nœuds`);
  // Every node must hang under the root: walk down from it (also rejects cycles and orphans)
  if (root) {
    const kids = new Map();
    for (const n of nodes) if (n !== root) { if (!byName.has(n.parent)) errors.push(`${n.name} : parent ${n.parent} absent du fichier`); else (kids.get(n.parent) || kids.set(n.parent, []).get(n.parent)).push(n); }
    const order = [], seen = new Set([root.name]), stack = [[root, 0]];
    let depth = 0;
    while (stack.length) {
      const [n, dpt] = stack.pop(); order.push(n); n.depth = dpt; depth = Math.max(depth, dpt);
      for (const c of kids.get(n.name) || []) if (!seen.has(c.name)) { seen.add(c.name); stack.push([c, dpt + 1]); }
    }
    if (seen.size !== nodes.length && !errors.length) errors.push(`${nodes.length - seen.size} nœud(s) non rattaché(s) à la racine`);
    root.upstream = root.parent; root.parent = null;
    return {
      errors, warnings, nodes: order, depth,
      meta: {
        root: root.name, upstream: root.upstream, slug: slugOf(root.name), source: "YFull YTree",
        version: String(d.version || "").slice(0, 40) || null, license: String(d.license || "CC BY 4.0").slice(0, 40),
        licenseUrl: String(d.licenseUrl || "https://creativecommons.org/licenses/by/4.0/").slice(0, 200),
        url: String(d.url || yfullUrl(root.name)).slice(0, 200), repo: String(d.repo || "https://github.com/YFullTeam/YTree").slice(0, 200),
      },
    };
  }
  return { errors, warnings };
}

/** Dry run: what the import would change compared with the tree already in the database. */
export async function analyse(p, db = pool) {
  const tree = (await db.query(`SELECT id FROM phylo.tree WHERE slug = $1`, [p.meta.slug])).rows[0];
  const existing = new Map();
  if (tree) {
    const r = await db.query(`
      SELECT n.id, n.name, n.in_source, n.manual, n.manual_parent, pn.name AS parent, n.formed, n.formed_low, n.formed_high, n.tmrca, n.tmrca_low, n.tmrca_high,
             coalesce((SELECT array_agg(x ORDER BY x) FROM (   -- V0.6.19: a SNP moved by a split counts on its source branch
               SELECT s.name AS x FROM phylo.snp s WHERE s.node_id = n.id AND NOT s.manual
                  AND NOT EXISTS (SELECT 1 FROM phylo.snp_move m WHERE m.tree_id = n.tree_id AND m.snp_name = s.name)
               UNION SELECT m.snp_name FROM phylo.snp_move m WHERE m.tree_id = n.tree_id AND m.from_node = n.name) q), '{}') AS snps
        FROM phylo.node n LEFT JOIN phylo.node pn ON pn.id = n.parent_id WHERE n.tree_id = $1`, [tree.id]);
    for (const x of r.rows) existing.set(x.name, x);
    p = { ...p, nodes: applyRenames(p.nodes, await sourceRenames(db, tree.id)) };   // V0.8.98: branches renamed by hand
    const pr = pruneRemoved(p.nodes, await removedNames(db, tree.id));              // V0.8.108: deleted by hand
    p = { ...p, nodes: pr.nodes, removedSkipped: pr.skipped };
  }
  const s = { root: p.meta.root, upstream: p.meta.upstream, slug: p.meta.slug, version: p.meta.version, exists: Boolean(tree),
    nodes: p.nodes.length, snps: p.nodes.reduce((a, n) => a + n.snps.length, 0), paragroups: p.nodes.filter(n => n.paragroup).length,
    depth: p.depth, newNodes: 0, agesChanged: 0, moved: 0, snpChanged: 0, absent: 0, back: 0, newSamples: [], movedSamples: [], absentSamples: [],
    keptManualNodes: 0, manualNowInSource: 0, keptMoved: 0, keptManualSnps: 0, manualSnpsReplaced: 0,
    removedSkipped: (p.removedSkipped || []).slice(0, 30), removedCount: (p.removedSkipped || []).length, manualSnpsAgainst: [], snpMovesAgainst: [] };
  const inFile = new Set();
  for (const n of p.nodes) {
    inFile.add(n.name);
    const e = existing.get(n.name);
    if (!e) { s.newNodes++; if (s.newSamples.length < 8) s.newSamples.push(n.name); continue; }
    if (!e.in_source) s.back++;
    if (e.manual) s.manualNowInSource++;   // V0.8.108: a branch added by hand that the source now has: kept as it is (empty ages filled)
    if (e.manual) { if ((e.parent || null) !== (n.parent || null)) s.keptMoved++; continue; }   // V0.8.108: made by hand: parent, ages, SNPs kept
    if (e.manual_parent) { if ((e.parent || null) !== (n.parent || null)) s.keptMoved++; }   // V0.6.9: moved by hand, left there
    else if ((e.parent || null) !== (n.parent || null)) { s.moved++; if (s.movedSamples.length < 8) s.movedSamples.push(`${n.name} : ${e.parent || "—"} → ${n.parent || "—"}`); }
    if ([e.formed, e.formed_low, e.formed_high, e.tmrca, e.tmrca_low, e.tmrca_high].join() !== [n.formed, n.formedLow, n.formedHigh, n.tmrca, n.tmrcaLow, n.tmrcaHigh].join()) s.agesChanged++;
    if (e.snps.join() !== n.snps.map(x => x.name).sort().join()) s.snpChanged++;
  }
  for (const [name, e] of existing) {
    if (inFile.has(name)) continue;
    if (e.manual) s.keptManualNodes++;
    else if (e.in_source) { s.absent++; if (s.absentSamples.length < 8) s.absentSamples.push(name); }
  }
  if (tree) {
    // V0.8.108: SNPs added by hand always stay where they are, even when the source now has them (elsewhere)
    const owner = new Map(p.nodes.flatMap(n => n.snps.flatMap(x => [x.name, ...(x.aliases || [])].map(k => [snpKey(k), n.name]))));
    const man = (await db.query(`SELECT s.name, s.aliases, n.name AS node FROM phylo.snp s JOIN phylo.node n ON n.id = s.node_id
                                  WHERE s.tree_id = $1 AND s.manual`, [tree.id])).rows;
    s.keptManualSnps = man.length;
    for (const m of man) {
      const y = [m.name, ...(m.aliases || [])].map(k => owner.get(snpKey(k))).find(Boolean);
      if (y && y !== m.node) s.manualSnpsAgainst.push({ snp: m.name, kept: m.node, yfull: y });
    }
    // V0.8.108: SNPs moved by hand (split, insertion, « Déplacer ici ») stay on their branch, wherever the source puts them
    const moves = (await db.query(`SELECT m.snp_name, m.from_node, n.name AS node FROM phylo.snp_move m JOIN phylo.node n ON n.id = m.node_id WHERE m.tree_id = $1`, [tree.id])).rows;
    s.keptSnpMoves = moves.filter(x => owner.has(snpKey(x.snp_name)) && owner.get(snpKey(x.snp_name)) !== x.node).length;
    s.snpMovesAgainst = moves.filter(x => owner.has(snpKey(x.snp_name)) && ![x.from_node, x.node].includes(owner.get(snpKey(x.snp_name))))
      .map(x => ({ snp: x.snp_name, kept: x.node, yfull: owner.get(snpKey(x.snp_name)) }));
    s.droppedSnpMoves = moves.filter(x => !owner.has(snpKey(x.snp_name))).map(x => x.snp_name).slice(0, 30);
    s.manualSnpsAgainst = s.manualSnpsAgainst.slice(0, 30); s.snpMovesAgainst = s.snpMovesAgainst.slice(0, 30);
  }
  s.warnings = p.warnings.slice(0, 30); s.warningCount = p.warnings.length;
  return s;
}

/** Transactional import. Updates source fields, never the notes; nodes missing from the file are flagged, not deleted. */
export async function commitImport(p, { filename, stats, userEmail }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const m = p.meta;
    const tree = (await client.query(`
      INSERT INTO phylo.tree (slug, root_name, upstream, title, source, source_version, license, license_url, source_url, repo_url, imported_at)
      VALUES ($1, $2, $3, $2, $4, $5, $6, $7, $8, $9, now())
      ON CONFLICT (slug) DO UPDATE SET root_name = EXCLUDED.root_name, upstream = EXCLUDED.upstream, source = EXCLUDED.source,
        source_version = EXCLUDED.source_version, license = EXCLUDED.license, license_url = EXCLUDED.license_url,
        source_url = EXCLUDED.source_url, repo_url = EXCLUDED.repo_url, imported_at = now()
      RETURNING id`, [m.slug, m.root, m.upstream, m.source, m.version, m.license, m.licenseUrl, m.url, m.repo])).rows[0];
    p = { ...p, nodes: applyRenames(p.nodes, await sourceRenames(client, tree.id)) };   // V0.8.98: branches renamed by hand
    const pruned = pruneRemoved(p.nodes, await removedNames(client, tree.id));             // V0.8.108: deleted by hand, not brought back
    p = { ...p, nodes: pruned.nodes };
    const batch = (await client.query(`INSERT INTO phylo.import_batch (tree_id, filename, source_version, stats, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [tree.id, String(filename || "").slice(0, 200), m.version, stats, userEmail])).rows[0];
    const col = k => p.nodes.map(n => n[k]);
    // 1. nodes (bulk upsert), 2. parents, 3. flag absent nodes, 4. SNPs replaced, 5. YFull source of each node
    const ids = new Map((await client.query(`
      INSERT INTO phylo.node (tree_id, name, is_paragroup, formed, formed_low, formed_high, tmrca, tmrca_low, tmrca_high, in_source, import_batch_id, updated_by)
      SELECT $1, x.name, x.para, x.f, x.fl, x.fh, x.t, x.tl, x.th, true, $2, $3
        FROM unnest($4::text[], $5::bool[], $6::int[], $7::int[], $8::int[], $9::int[], $10::int[], $11::int[]) AS x(name, para, f, fl, fh, t, tl, th)
      ON CONFLICT (tree_id, name) DO UPDATE SET
        -- V0.8.108: a branch made by hand that the source now has stays as it is (manual, its ages; empty ages filled)
        is_paragroup = CASE WHEN phylo.node.manual THEN phylo.node.is_paragroup ELSE EXCLUDED.is_paragroup END,
        formed = CASE WHEN phylo.node.manual THEN coalesce(phylo.node.formed, EXCLUDED.formed) ELSE EXCLUDED.formed END,
        formed_low = CASE WHEN phylo.node.manual THEN coalesce(phylo.node.formed_low, EXCLUDED.formed_low) ELSE EXCLUDED.formed_low END,
        formed_high = CASE WHEN phylo.node.manual THEN coalesce(phylo.node.formed_high, EXCLUDED.formed_high) ELSE EXCLUDED.formed_high END,
        tmrca = CASE WHEN phylo.node.manual THEN coalesce(phylo.node.tmrca, EXCLUDED.tmrca) ELSE EXCLUDED.tmrca END,
        tmrca_low = CASE WHEN phylo.node.manual THEN coalesce(phylo.node.tmrca_low, EXCLUDED.tmrca_low) ELSE EXCLUDED.tmrca_low END,
        tmrca_high = CASE WHEN phylo.node.manual THEN coalesce(phylo.node.tmrca_high, EXCLUDED.tmrca_high) ELSE EXCLUDED.tmrca_high END,
        in_source = true, import_batch_id = EXCLUDED.import_batch_id, updated_at = now(), updated_by = EXCLUDED.updated_by
      RETURNING id, name`,
      [tree.id, batch.id, userEmail, col("name"), col("paragroup"), col("formed"), col("formedLow"), col("formedHigh"), col("tmrca"), col("tmrcaLow"), col("tmrcaHigh")])).rows.map(r => [r.name, r.id]));
    await client.query(`
      UPDATE phylo.node n SET parent_id = x.pid FROM unnest($1::int[], $2::int[]) AS x(id, pid)
       WHERE n.id = x.id AND n.parent_id IS DISTINCT FROM x.pid AND NOT n.manual_parent AND NOT n.manual`,   // V0.8.108: nor a branch made by hand
      [p.nodes.map(n => ids.get(n.name)), p.nodes.map(n => (n.parent ? ids.get(n.parent) : null))]);
    const absent = await client.query(`UPDATE phylo.node SET in_source = false, updated_at = now() WHERE tree_id = $1 AND in_source AND NOT manual AND NOT (id = ANY($2::int[]))`,
      [tree.id, [...ids.values()]]);
    // V0.8.108: source SNPs are replaced; SNPs added by hand always stay where they are: a source SNP with the same
    // name or alias is not inserted
    const manKeys = new Set((await client.query(`SELECT name, aliases FROM phylo.snp WHERE tree_id = $1 AND manual`, [tree.id])).rows
      .flatMap(x => [x.name, ...(x.aliases || [])].map(snpKey)));
    const snps = p.nodes.flatMap(n => n.snps.filter(s => ![s.name, ...(s.aliases || [])].some(k => manKeys.has(snpKey(k))))
      .map(s => [ids.get(n.name), s.name, JSON.stringify(s.aliases)]));
    await client.query(`DELETE FROM phylo.snp WHERE tree_id = $1 AND NOT manual`, [tree.id]);
    for (let i = 0; i < snps.length; i += 5000) {
      const part = snps.slice(i, i + 5000);
      await client.query(`
        INSERT INTO phylo.snp (tree_id, node_id, name, aliases)
        SELECT $1, x.node_id, x.name, ARRAY(SELECT jsonb_array_elements_text(x.aliases::jsonb))
          FROM unnest($2::int[], $3::text[], $4::text[]) AS x(node_id, name, aliases)`,
        [tree.id, part.map(x => x[0]), part.map(x => x[1]), part.map(x => x[2])]);
    }
    // V0.6.19 / V0.8.108: re-apply the SNPs moved by hand (split, insertion, « Déplacer ici ») wherever the source now
    // puts them: from_node follows the source; a record whose SNP the source no longer has, or that the source now
    // puts on that same branch, goes
    // (1) the source itself now puts the SNP on the branch it was moved to: nothing to keep
    const agreed = await client.query(`
      DELETE FROM phylo.snp_move m WHERE m.tree_id = $1
         AND EXISTS (SELECT 1 FROM phylo.snp s WHERE s.tree_id = $1 AND s.name = m.snp_name AND NOT s.manual AND s.node_id = m.node_id)`, [tree.id]);
    // (2) from_node = where the source puts it now, (3) the SNP goes back to the branch chosen by hand
    await client.query(`
      UPDATE phylo.snp_move m SET from_node = f.name FROM phylo.snp s JOIN phylo.node f ON f.id = s.node_id
       WHERE m.tree_id = $1 AND s.tree_id = $1 AND s.name = m.snp_name AND NOT s.manual AND f.name <> m.from_node`, [tree.id]);
    const keptMoves = await client.query(`
      UPDATE phylo.snp s SET node_id = m.node_id FROM phylo.snp_move m
       WHERE m.tree_id = $1 AND s.tree_id = $1 AND s.name = m.snp_name AND NOT s.manual AND s.node_id <> m.node_id`, [tree.id]);
    const droppedMoves = await client.query(`
      DELETE FROM phylo.snp_move m WHERE m.tree_id = $1
         AND NOT EXISTS (SELECT 1 FROM phylo.snp s WHERE s.tree_id = $1 AND s.name = m.snp_name)
      RETURNING snp_name, from_node`, [tree.id]);
    // V0.8.138: the source of each node: YFull, or FTDNA for the tree « ftdna » (meta.sourceKey, meta.urlOf)
    const srcKey = m.sourceKey || "yfull", urlOf = m.urlOf || yfullUrl;
    await client.query(`
      INSERT INTO phylo.node_source (node_id, source, ext_name, url, version, retrieved_at)
      SELECT x.id, $5, x.name, x.url, $3, now() FROM unnest($1::int[], $2::text[], $4::text[]) AS x(id, name, url)
      ON CONFLICT (node_id, source) DO UPDATE SET ext_name = EXCLUDED.ext_name, url = EXCLUDED.url, version = EXCLUDED.version, retrieved_at = now()`,
      [p.nodes.map(n => ids.get(n.name)), p.nodes.map(n => n.srcName ?? n.name), m.version, p.nodes.map(n => urlOf(n.srcName ?? n.name)), srcKey]);
    await client.query(`INSERT INTO phylo.change_log (tree_id, action, changes, user_email) VALUES ($1, 'import', $2, $3)`,
      [tree.id, { batch: batch.id, version: m.version, nodes: p.nodes.length, flaggedAbsent: absent.rowCount,
                  keptSnpMoves: keptMoves.rowCount, droppedSnpMoves: droppedMoves.rows.map(x => x.snp_name), removedSkipped: pruned.skipped }, userEmail]);
    await client.query("COMMIT");
    return { treeId: tree.id, slug: m.slug, batchId: batch.id, flaggedAbsent: absent.rowCount,
             keptSnpMoves: keptMoves.rowCount, droppedSnpMoves: droppedMoves.rows.map(x => x.snp_name) };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
