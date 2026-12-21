import { yfullUrl } from "./importer.js";
import { sourceRenames, applyRenames, removedNames, pruneRemoved } from "./common.js";
const snpKey = v => String(v ?? "").toUpperCase().replace(/[\s-]/g, "");   // V0.8.108 (same as routes.js)

// V0.6.21 — controlled update of an existing Y-SNP tree from YFull (whole tree, or one branch and what is under it).
// diffUpdate() lists the changes the current YFull version brings, each with a stable id; the admin ticks some, then
// applyUpdate() applies only those, in one transaction. Never: deletion (a branch YFull no longer has is only
// listed), change of anything done by hand (branch / SNP added by hand, branch moved by hand, split, notes, persons
// attached) — such cases are listed as conflicts and kept as they are. Every applied change is logged on its branch.
//
// Kinds: add-node (new branch, with its new SNPs and the SNPs YFull takes from other branches for it — ticked),
//        add-snp (new SNP on an existing branch — ticked), ages, node-move, snp-move (YFull moved an existing branch
//        or SNP — proposed, not ticked). Info only: conflicts, absent.

const AGE_KEYS = ["formed", "formedLow", "formedHigh", "tmrca", "tmrcaLow", "tmrcaHigh"];
const AGE_COL = { formed: "formed", formedLow: "formed_low", formedHigh: "formed_high", tmrca: "tmrca", tmrcaLow: "tmrca_low", tmrcaHigh: "tmrca_high" };

async function loadTree(db, treeId) {
  const nodes = (await db.query(`
    SELECT n.id, n.name, n.parent_id, p.name AS parent, n.manual, n.manual_parent, n.in_source, n.split,
           n.formed, n.formed_low, n.formed_high, n.tmrca, n.tmrca_low, n.tmrca_high
      FROM phylo.node n LEFT JOIN phylo.node p ON p.id = n.parent_id WHERE n.tree_id = $1`, [treeId])).rows;
  const snps = (await db.query(`
    SELECT s.id, s.name, s.aliases, s.manual, n.name AS node,
           EXISTS (SELECT 1 FROM phylo.snp_move m WHERE m.tree_id = s.tree_id AND m.snp_name = s.name) AS moved
      FROM phylo.snp s JOIN phylo.node n ON n.id = s.node_id WHERE s.tree_id = $1`, [treeId])).rows;
  return { byName: new Map(nodes.map(n => [n.name, n])), byUpper: new Map(nodes.map(n => [n.name.toUpperCase(), n])),
           snps: new Map(snps.map(s => [s.name, s])), nodes,
           // V0.8.108: a SNP is also found by an alias (case, spaces and hyphens ignored)
           byKey: new Map(snps.flatMap(s => [s.name, ...(s.aliases || [])].map(k => [snpKey(k), s]))) };
}

const snpOf = (cur, s) => cur.snps.get(s.name) || [s.name, ...(s.aliases || [])].map(k => cur.byKey.get(snpKey(k))).find(Boolean);

/** DB branches at and under `root` (by the current parent links, manual moves included) */
function subtree(cur, rootName) {
  const kids = new Map();
  for (const n of cur.nodes) if (n.parent) (kids.get(n.parent) || kids.set(n.parent, []).get(n.parent)).push(n);
  const out = new Set(), stack = [rootName];
  while (stack.length) { const x = stack.pop(); if (out.has(x)) continue; out.add(x); for (const k of kids.get(x) || []) stack.push(k.name); }
  return out;
}

/** parsed = parseExtract() of the YFull subtree whose root is `scope` (a branch of the tree, or its root) */
export async function diffUpdate(db, tree, parsed, scope) {
  const cur = await loadTree(db, tree.id);
  parsed = { ...parsed, nodes: applyRenames(parsed.nodes, await sourceRenames(db, tree.id)) };   // V0.8.98
  const changes = [], conflicts = [], newNames = new Set();
  // V0.8.108: branches deleted by hand are never proposed again; their sub-branches hang on the nearest kept ancestor
  const pr = pruneRemoved(parsed.nodes, await removedNames(db, tree.id));
  parsed = { ...parsed, nodes: pr.nodes };
  for (const name of pr.skipped) conflicts.push({ node: name, code: "removed" });
  const why = s => (s.moved ? "split" : "manual");
  for (const n of parsed.nodes) {
    const e = cur.byName.get(n.name);
    const ages = Object.fromEntries(AGE_KEYS.map(k => [k, n[k] ?? null]));
    if (!e) {
      const same = cur.byUpper.get(n.name.toUpperCase());
      if (same) { conflicts.push({ node: n.name, code: "case", kept: same.name }); continue; }
      if (n.parent && !cur.byName.has(n.parent) && !newNames.has(n.parent)) { conflicts.push({ node: n.name, code: "no-parent", kept: n.parent }); continue; }
      const fresh = [], takes = [], kept = [];
      for (const s of n.snps) {
        const x = snpOf(cur, s);
        if (!x) fresh.push(s);
        else if (x.manual || x.moved) kept.push({ snp: s.name, node: x.node, why: why(x) });
        else takes.push({ snp: s.name, from: x.node });
      }
      newNames.add(n.name);
      changes.push({ id: `add-node:${n.name}`, kind: "add-node", node: n.name, parent: n.parent, paragroup: n.paragroup, ages,
                     snps: fresh.map(s => (s.aliases.length ? [s.name, ...s.aliases].join("/") : s.name)), takes,
                     requires: n.parent && newNames.has(n.parent) ? `add-node:${n.parent}` : null, ticked: true });
      for (const k of kept) conflicts.push({ node: n.name, code: "snp-kept", snp: k.snp, kept: k.node, why: k.why });
      continue;
    }
    if (e.manual) { conflicts.push({ node: n.name, code: "manual-name", kept: e.name }); continue; }
    const before = Object.fromEntries(AGE_KEYS.map(k => [k, e[AGE_COL[k]] ?? null]));
    if (AGE_KEYS.some(k => before[k] !== ages[k]))
      changes.push({ id: `ages:${n.name}`, kind: "ages", node: n.name, before, after: ages, ticked: false });
    if (n.name !== scope && (n.parent || null) !== (e.parent || null)) {
      if (e.manual_parent) conflicts.push({ node: n.name, code: "moved-by-hand", kept: e.parent, yfull: n.parent });
      else if (n.parent && (cur.byName.has(n.parent) || newNames.has(n.parent)))
        changes.push({ id: `node-move:${n.name}`, kind: "node-move", node: n.name, from: e.parent, to: n.parent,
                       requires: newNames.has(n.parent) ? `add-node:${n.parent}` : null, ticked: false });
    }
    for (const s of n.snps) {
      const x = snpOf(cur, s);
      if (!x) changes.push({ id: `add-snp:${s.name}`, kind: "add-snp", node: n.name, snp: s.aliases.length ? [s.name, ...s.aliases].join("/") : s.name, ticked: true });
      else if (x.node !== n.name) {
        if (x.manual || x.moved) conflicts.push({ node: n.name, code: "snp-kept", snp: s.name, kept: x.node, why: why(x) });
        else changes.push({ id: `snp-move:${s.name}`, kind: "snp-move", node: n.name, snp: s.name, from: x.node, to: n.name, ticked: false });
      }
    }
  }
  const inFile = new Set(parsed.nodes.map(n => n.name)), inScope = subtree(cur, scope);
  const absent = cur.nodes.filter(n => inScope.has(n.name) && !inFile.has(n.name) && !n.manual && n.in_source).map(n => n.name);
  const count = k => changes.filter(c => c.kind === k).length;
  return { changes, conflicts, absent,
           counts: { "add-node": count("add-node"), "add-snp": count("add-snp"), ages: count("ages"), "node-move": count("node-move"), "snp-move": count("snp-move") } };
}

/** Applies the ticked changes (ids) of a fresh diff; returns { applied, batchId }. db is inside a transaction. */
export async function applyUpdate(db, tree, parsed, scope, ids, { userEmail, version }) {
  const want = new Set(ids);
  const d = await diffUpdate(db, tree, parsed, scope);
  const chosen = d.changes.filter(c => want.has(c.id));
  if (!chosen.length) return { error: "Aucun changement choisi" };
  for (const c of chosen) if (c.requires && !want.has(c.requires)) return { error: `${c.node} a besoin de sa branche parente ${c.requires.slice(9)} : cochez-la aussi` };
  const applied = Object.fromEntries(Object.keys(d.counts).map(k => [k, 0]));
  const batch = (await db.query(`INSERT INTO phylo.import_batch (tree_id, filename, source_version, stats, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [tree.id, `Mise à jour YFull : ${scope}`, version, { kind: "update", scope, version }, userEmail])).rows[0];
  const id = async name => (await db.query(`SELECT id FROM phylo.node WHERE tree_id = $1 AND name = $2`, [tree.id, name])).rows[0]?.id;
  const log = (nodeId, changes) => db.query(`INSERT INTO phylo.change_log (tree_id, node_id, action, changes, user_email) VALUES ($1, $2, 'yfull-update', $3, $4)`,
    [tree.id, nodeId, { ...changes, version, batch: batch.id }, userEmail]);
  const touched = new Set();
  const addSnp = (nodeId, text) => {
    const [name, ...aliases] = text.split("/");
    return db.query(`INSERT INTO phylo.snp (tree_id, node_id, name, aliases) VALUES ($1, $2, $3, $4)`, [tree.id, nodeId, name, aliases]);
  };
  for (const c of chosen) {
    if (c.kind === "add-node") {
      const pid = await id(c.parent);
      const n = (await db.query(`
        INSERT INTO phylo.node (tree_id, name, parent_id, is_paragroup, formed, formed_low, formed_high, tmrca, tmrca_low, tmrca_high, in_source, import_batch_id, updated_by)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true, $11, $12) RETURNING id`,
        [tree.id, c.node, pid, Boolean(c.paragroup), ...AGE_KEYS.map(k => c.ages[k]), batch.id, userEmail])).rows[0];
      for (const s of c.snps) await addSnp(n.id, s);
      for (const tk of c.takes) await db.query(`UPDATE phylo.snp SET node_id = $3 WHERE tree_id = $1 AND name = $2`, [tree.id, tk.snp, n.id]);
      await db.query(`INSERT INTO phylo.node_source (node_id, source, ext_name, url, version, retrieved_at) VALUES ($1, 'yfull', $2, $3, $4, now())
                      ON CONFLICT (node_id, source) DO UPDATE SET version = EXCLUDED.version, retrieved_at = now()`, [n.id, c.node, yfullUrl(c.node), version]);
      await log(n.id, { kind: c.kind, name: c.node, parent: c.parent, snps: c.snps, takes: c.takes, ages: c.ages });
      for (const tk of c.takes) await log(await id(tk.from), { kind: "snp-move", snp: tk.snp, from: tk.from, to: c.node });
    } else if (c.kind === "add-snp") {
      const nid = await id(c.node);
      await addSnp(nid, c.snp); touched.add(nid);
      await log(nid, { kind: c.kind, name: c.node, snp: c.snp });
    } else if (c.kind === "ages") {
      const nid = await id(c.node);
      await db.query(`UPDATE phylo.node SET ${AGE_KEYS.map((k, i) => `${AGE_COL[k]} = $${i + 2}`).join(", ")}, updated_at = now(), updated_by = $8 WHERE id = $1`,
                     [nid, ...AGE_KEYS.map(k => c.after[k]), userEmail]);
      touched.add(nid);
      await log(nid, { kind: c.kind, name: c.node, before: c.before, after: c.after });
    } else if (c.kind === "node-move") {
      const nid = await id(c.node);
      await db.query(`UPDATE phylo.node SET parent_id = $2, updated_at = now(), updated_by = $3 WHERE id = $1`, [nid, await id(c.to), userEmail]);
      touched.add(nid);
      await log(nid, { kind: c.kind, name: c.node, from: c.from, to: c.to });
    } else if (c.kind === "snp-move") {
      const nid = await id(c.to);
      await db.query(`UPDATE phylo.snp SET node_id = $3 WHERE tree_id = $1 AND name = $2`, [tree.id, c.snp, nid]);
      touched.add(nid);
      await log(nid, { kind: c.kind, snp: c.snp, from: c.from, to: c.to });
      await log(await id(c.from), { kind: c.kind, snp: c.snp, from: c.from, to: c.to });
    }
    applied[c.kind]++;
  }
  if (touched.size) await db.query(`UPDATE phylo.node_source SET version = $2, retrieved_at = now() WHERE source = 'yfull' AND node_id = ANY($1::int[])`, [[...touched], version]);
  // whole tree updated: its YFull version becomes the new one
  if (scope === tree.root_name) await db.query(`UPDATE phylo.tree SET source_version = $2, imported_at = now() WHERE id = $1`, [tree.id, version]);
  const nodes = applied["add-node"];
  await db.query(`UPDATE phylo.import_batch SET stats = stats || $2 WHERE id = $1`,
                 [batch.id, { applied, nodes, skipped: d.changes.length - chosen.length, conflicts: d.conflicts.length, absent: d.absent.length }]);
  await db.query(`INSERT INTO phylo.change_log (tree_id, action, changes, user_email) VALUES ($1, 'yfull-update', $2, $3)`,
                 [tree.id, { batch: batch.id, version, scope, applied, skipped: d.changes.length - chosen.length }, userEmail]);
  return { applied, batchId: batch.id };
}
