import { Router } from "express";
import { pool } from "../db.js";
import { requireUser } from "../roles.js";
import { Bad, log, tx, isAdmin } from "./common.js";
import { haploKey } from "./str.js";

// ---------------------------------------------------------------------------------------------------------------
// V0.8.113 — position of a written haplogroup in the Y-SNP tree (docs/POSITION_HAPLOGROUPES.md).
//
// A haplogroup written in an import file (phylo.sample.haplo_declared: « J-L192 », « J-M172 », « J-SK1382* »…) says
// that the man is AT that branch OR BELOW it: the test may not have been refined. To find « every kit at J-L192 or
// below » fast and in a way that can be explained:
//
//  A. each DISTINCT writing is resolved once per tree into phylo.haplo_resolve (not each kit), in a fixed order:
//     1 alias chosen by the administrator (phylo.haplo_alias) · 2 exact branch name · 3 SNP or SNP synonym (the part
//     after « J- », without « * ») · 4 an ancestor above the root, from the tree's chain of ancestors (phylo.tree.
//     ancestors, top first) · 5 otherwise « unknown ». The way it was found is kept (how).
//  B. the branches are numbered as intervals: pre = rank in a depth-first walk, post = rank of its last descendant;
//     « N is under X » ⇔ X.pre ≤ N.pre ≤ X.post — one comparison, no recursive query.
//  C. statement triggers set phylo.tree.shape_dirty (branches, SNPs, aliases changed → everything again) or
//     keys_dirty (new writings imported → only the new ones); ensurePositions() does the work lazily, once, before a
//     search (the first caller locks the tree row; the others then see the flags already cleared).
// ---------------------------------------------------------------------------------------------------------------
export async function migratePositions() {
  await pool.query(`
    ALTER TABLE phylo.node ADD COLUMN IF NOT EXISTS pre  INT;
    ALTER TABLE phylo.node ADD COLUMN IF NOT EXISTS post INT;
    CREATE INDEX IF NOT EXISTS phylo_node_pre ON phylo.node (tree_id, pre);
    ALTER TABLE phylo.tree ADD COLUMN IF NOT EXISTS ancestors   TEXT[] NOT NULL DEFAULT '{}';
    ALTER TABLE phylo.tree ADD COLUMN IF NOT EXISTS shape_dirty BOOLEAN NOT NULL DEFAULT true;
    ALTER TABLE phylo.tree ADD COLUMN IF NOT EXISTS keys_dirty  BOOLEAN NOT NULL DEFAULT true;
    CREATE TABLE IF NOT EXISTS phylo.haplo_resolve (
      tree_id  INT  NOT NULL REFERENCES phylo.tree(id) ON DELETE CASCADE,
      declared TEXT NOT NULL,                              -- the writing, exactly as in phylo.sample.haplo_declared
      node_id  INT  REFERENCES phylo.node(id) ON DELETE SET NULL,
      kind     TEXT NOT NULL,                              -- node | upstream | unknown
      how      TEXT,                                       -- alias | name | snp | chain
      depth    INT,                                        -- upstream: rank in the chain of ancestors (0 = top)
      PRIMARY KEY (tree_id, declared));
    CREATE INDEX IF NOT EXISTS phylo_str_value_marker ON phylo.str_value (marker, value);
    CREATE OR REPLACE FUNCTION phylo.mark_shape() RETURNS trigger LANGUAGE plpgsql AS $f$
      BEGIN UPDATE phylo.tree SET shape_dirty = true WHERE NOT shape_dirty; RETURN NULL; END $f$;
    CREATE OR REPLACE FUNCTION phylo.mark_keys() RETURNS trigger LANGUAGE plpgsql AS $f$
      BEGIN UPDATE phylo.tree SET keys_dirty = true WHERE NOT keys_dirty; RETURN NULL; END $f$;
    DROP TRIGGER IF EXISTS phylo_node_shape ON phylo.node;
    CREATE TRIGGER phylo_node_shape AFTER INSERT OR DELETE OR UPDATE OF parent_id, name, tree_id ON phylo.node FOR EACH STATEMENT EXECUTE FUNCTION phylo.mark_shape();
    DROP TRIGGER IF EXISTS phylo_snp_shape ON phylo.snp;
    CREATE TRIGGER phylo_snp_shape AFTER INSERT OR DELETE OR UPDATE OF name, aliases, node_id ON phylo.snp FOR EACH STATEMENT EXECUTE FUNCTION phylo.mark_shape();
    DROP TRIGGER IF EXISTS phylo_alias_shape ON phylo.haplo_alias;
    CREATE TRIGGER phylo_alias_shape AFTER INSERT OR DELETE OR UPDATE ON phylo.haplo_alias FOR EACH STATEMENT EXECUTE FUNCTION phylo.mark_shape();
    DROP TRIGGER IF EXISTS phylo_sample_keys ON phylo.sample;
    CREATE TRIGGER phylo_sample_keys AFTER INSERT OR UPDATE OF haplo_declared, tree_id ON phylo.sample FOR EACH STATEMENT EXECUTE FUNCTION phylo.mark_keys();
  `);
}

const PREFIX = /^[A-Za-z]{1,2}\d*[a-z0-9]*-/;            // « J- », « J2a1- », « R1b- »
const snpKey = v => String(v ?? "").toUpperCase().replace(/[\s-]/g, "");
/** the forms of a writing compared with branch names (lower case) and with SNPs (key) */
export function formsOf(h) {
  const raw = String(h ?? "").trim();
  const noStar = raw.replace(/\*+$/, "");
  const bare = noStar.replace(PREFIX, "");
  return { names: [...new Set([raw, noStar, raw.replace(PREFIX, ""), bare].map(x => x.toLowerCase()).filter(Boolean))], key: bare && bare !== noStar ? snpKey(bare) : snpKey(noStar) };
}

/** B: pre / post numbers of every branch of a tree (iterative walk; orphans are roots too) */
async function numberTree(db, treeId) {
  const nodes = (await db.query(`SELECT id, parent_id AS p, name FROM phylo.node WHERE tree_id = $1`, [treeId])).rows;
  const kids = new Map(), ids = new Set(nodes.map(n => n.id));
  for (const n of nodes) { const p = ids.has(n.p) ? n.p : 0; if (!kids.has(p)) kids.set(p, []); kids.get(p).push(n); }
  for (const l of kids.values()) l.sort((a, b) => a.name.localeCompare(b.name));
  const pre = new Map(), post = new Map();
  let k = 0;
  const stack = (kids.get(0) || []).slice().reverse().map(n => [n, false]);
  while (stack.length) {
    const [n, done] = stack.pop();
    if (done) { post.set(n.id, k); continue; }
    pre.set(n.id, ++k);
    stack.push([n, true]);
    for (const c of (kids.get(n.id) || []).slice().reverse()) stack.push([c, false]);
  }
  const list = nodes.filter(n => pre.has(n.id));
  if (list.length) await db.query(`UPDATE phylo.node n SET pre = x.pre, post = x.post FROM unnest($1::int[], $2::int[], $3::int[]) AS x(id, pre, post) WHERE n.id = x.id`,
                                  [list.map(n => n.id), list.map(n => pre.get(n.id)), list.map(n => post.get(n.id))]);
}

/** A: what the tree knows to resolve writings: aliases, branch names, SNPs and synonyms, chain of ancestors */
async function resolverOf(db, tree) {
  const alias = new Map((await db.query(`SELECT alias, node_id FROM phylo.haplo_alias WHERE tree_id = $1`, [tree.id])).rows.map(r => [r.alias, r.node_id]));
  const byName = new Map((await db.query(`SELECT id, lower(name) AS name FROM phylo.node WHERE tree_id = $1`, [tree.id])).rows.map(r => [r.name, r.id]));
  const bySnp = new Map();
  for (const r of (await db.query(`SELECT node_id, name, aliases FROM phylo.snp WHERE tree_id = $1 AND node_id IS NOT NULL ORDER BY id`, [tree.id])).rows)
    for (const s of [r.name, ...(r.aliases || [])]) { const k = snpKey(s); if (k && !bySnp.has(k)) bySnp.set(k, r.node_id); }
  const chain = (tree.ancestors || []).map(a => formsOf(a));
  return h => {
    const a = alias.get(haploKey(h));
    if (a) return { node_id: a, kind: "node", how: "alias" };
    const f = formsOf(h);
    for (const nm of f.names) if (byName.has(nm)) return { node_id: byName.get(nm), kind: "node", how: "name" };
    if (f.key && bySnp.has(f.key)) return { node_id: bySnp.get(f.key), kind: "node", how: "snp" };
    for (let i = chain.length - 1; i >= 0; i--)
      if (chain[i].names.some(n => f.names.includes(n)) || (f.key && chain[i].key === f.key)) return { node_id: null, kind: "upstream", how: "chain", depth: i };
    return { node_id: null, kind: "unknown", how: null };
  };
}

async function resolveTree(db, tree, onlyNew) {
  const rows = (await db.query(`SELECT DISTINCT s.haplo_declared AS h FROM phylo.sample s WHERE s.tree_id = $1 AND s.haplo_declared IS NOT NULL AND s.haplo_declared <> ''
                                 ${onlyNew ? "AND NOT EXISTS (SELECT 1 FROM phylo.haplo_resolve r WHERE r.tree_id = s.tree_id AND r.declared = s.haplo_declared)" : ""}`, [tree.id])).rows;
  if (!onlyNew) await db.query(`DELETE FROM phylo.haplo_resolve WHERE tree_id = $1`, [tree.id]);
  if (!rows.length) return;
  const resolve = await resolverOf(db, tree);
  const out = rows.map(r => ({ declared: r.h, ...resolve(r.h) }));
  await db.query(`INSERT INTO phylo.haplo_resolve (tree_id, declared, node_id, kind, how, depth)
                  SELECT $1, x.declared, x.node_id, x.kind, x.how, x.depth FROM jsonb_to_recordset($2::jsonb) AS x(declared text, node_id int, kind text, how text, depth int)
                  ON CONFLICT (tree_id, declared) DO UPDATE SET node_id = EXCLUDED.node_id, kind = EXCLUDED.kind, how = EXCLUDED.how, depth = EXCLUDED.depth`,
                 [tree.id, JSON.stringify(out)]);
}

/** C: before a search: brings the numbers and the resolved writings of these trees up to date (only when flagged) */
export async function ensurePositions(db, ids) {
  const trees = (await db.query(`SELECT id, ancestors, shape_dirty AS shape, keys_dirty AS keys FROM phylo.tree
                                  WHERE id = ANY($1::int[]) AND (shape_dirty OR keys_dirty) ORDER BY id FOR UPDATE`, [ids])).rows;
  for (const t of trees) {
    if (t.shape) await numberTree(db, t.id);
    await resolveTree(db, t, !t.shape);
    await db.query(`UPDATE phylo.tree SET shape_dirty = false, keys_dirty = false WHERE id = $1`, [t.id]);
  }
}

/** The chain of ancestors written by the administrator: « J-M172 > J-M410 > … » (top first), up to the root's parent */
export const parseChain = v => (Array.isArray(v) ? v : String(v ?? "").split(/[>\n,;]+/)).map(x => String(x).trim()).filter(Boolean).slice(0, 60).map(x => x.slice(0, 60));

export const positions = Router();
positions.use("/phylo", requireUser);

/** GET /api/phylo/haplotypes/positions?tree=slug — the chain of ancestors, how the writings of the tree were resolved
 *  (writings and kits per kind) and the unknown writings with their number of kits (counts only) */
positions.get("/phylo/haplotypes/positions", tx(async (db, req) => {
  const t = (await db.query(`SELECT id, slug, root_name AS root, upstream, ancestors FROM phylo.tree WHERE slug = $1`, [String(req.query.tree || "")])).rows[0];
  if (!t) throw new Bad(404, "Arbre introuvable");
  if (!isAdmin(req.user)) {
    const ok = (await db.query(`SELECT 1 FROM phylo.member_access WHERE tree_id = $1 AND user_id = $2 AND role = 'contributor'`, [t.id, req.user.id])).rowCount;
    if (!ok) throw new Bad(403, "Réservé à l’administrateur et aux contributeurs");
  }
  await ensurePositions(db, [t.id]);
  const kinds = (await db.query(`
    SELECT r.kind, r.how, count(DISTINCT r.declared)::int AS writings, count(s.id)::int AS kits
      FROM phylo.haplo_resolve r JOIN phylo.sample s ON s.tree_id = r.tree_id AND s.haplo_declared = r.declared
     WHERE r.tree_id = $1 GROUP BY r.kind, r.how ORDER BY r.kind, r.how`, [t.id])).rows;
  const unknown = (await db.query(`
    SELECT r.declared AS haplo, count(s.id)::int AS n FROM phylo.haplo_resolve r JOIN phylo.sample s ON s.tree_id = r.tree_id AND s.haplo_declared = r.declared
     WHERE r.tree_id = $1 AND r.kind = 'unknown' GROUP BY r.declared ORDER BY count(s.id) DESC, r.declared LIMIT 100`, [t.id])).rows;
  const none = (await db.query(`SELECT count(*)::int AS n FROM phylo.sample WHERE tree_id = $1 AND node_id IS NULL AND (haplo_declared IS NULL OR haplo_declared = '')`, [t.id])).rows[0].n;
  return { tree: t.slug, root: t.root, upstream: t.upstream, ancestors: t.ancestors, kinds, unknown, none, admin: isAdmin(req.user) };
}));

/** PATCH /api/phylo/trees/:slug/ancestors { ancestors: "J-M172 > … " | [..] } — administrator; logged */
positions.patch("/phylo/trees/:slug/ancestors", tx(async (db, req) => {
  if (!isAdmin(req.user)) throw new Bad(403, "Réservé à l’administrateur");
  const chain = parseChain(req.body?.ancestors);
  const t = (await db.query(`SELECT id, ancestors FROM phylo.tree WHERE slug = $1 FOR UPDATE`, [req.params.slug])).rows[0];
  if (!t) throw new Bad(404, "Arbre introuvable");
  await db.query(`UPDATE phylo.tree SET ancestors = $2, shape_dirty = true WHERE id = $1`, [t.id, chain]);
  await log(db, t.id, null, "tree-ancestors", { from: t.ancestors, to: chain }, req.user.email);
  return { ok: true, ancestors: chain };
}));
