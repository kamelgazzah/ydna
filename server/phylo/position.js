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
    -- V0.8.114 reference tree (« host »): a bigger tree that holds this tree's root (J2 holds J-SK1382); positions are
    -- compared in the reference tree, so a writing missing from the small tree is still placed (or seen as another lineage)
    ALTER TABLE phylo.node ADD COLUMN IF NOT EXISTS anchor_id INT;          -- the same branch in the reference tree (or itself)
    ALTER TABLE phylo.tree ADD COLUMN IF NOT EXISTS host_mode TEXT NOT NULL DEFAULT 'auto';   -- auto | none | manual
    ALTER TABLE phylo.tree ADD COLUMN IF NOT EXISTS host_id   INT;          -- manual reference tree
    ALTER TABLE phylo.tree ADD COLUMN IF NOT EXISTS ref_tree_id INT;        -- computed: the reference tree (or itself)
    ALTER TABLE phylo.tree ADD COLUMN IF NOT EXISTS ref_pre  INT;           -- computed: interval of the root in the reference tree
    ALTER TABLE phylo.tree ADD COLUMN IF NOT EXISTS ref_post INT;
    ALTER TABLE phylo.haplo_resolve ADD COLUMN IF NOT EXISTS anchor_id INT; -- the branch in the reference tree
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

/** A: what a tree knows to resolve writings: aliases, branch names, SNPs and synonyms (and its chain of ancestors) */
export async function resolverOf(db, treeId, ancestors = []) {
  const alias = new Map((await db.query(`SELECT alias, node_id FROM phylo.haplo_alias WHERE tree_id = $1`, [treeId])).rows.map(r => [r.alias, r.node_id]));
  const byName = new Map((await db.query(`SELECT id, lower(name) AS name FROM phylo.node WHERE tree_id = $1`, [treeId])).rows.map(r => [r.name, r.id]));
  const bySnp = new Map();
  for (const r of (await db.query(`SELECT node_id, name, aliases FROM phylo.snp WHERE tree_id = $1 AND node_id IS NOT NULL ORDER BY id`, [treeId])).rows)
    for (const x of [r.name, ...(r.aliases || [])]) { const k = snpKey(x); if (k && !bySnp.has(k)) bySnp.set(k, r.node_id); }
  const chain = (ancestors || []).map(a => formsOf(a));
  return {
    node(h) {
      const a = alias.get(haploKey(h));
      if (a) return { node_id: a, how: "alias" };
      const f = formsOf(h);
      for (const nm of f.names) if (byName.has(nm)) return { node_id: byName.get(nm), how: "name" };
      if (f.key && bySnp.has(f.key)) return { node_id: bySnp.get(f.key), how: "snp" };
      return null;
    },
    chain(h) {
      const f = formsOf(h);
      for (let i = chain.length - 1; i >= 0; i--)
        if (chain[i].names.some(n => f.names.includes(n)) || (f.key && chain[i].key === f.key)) return { depth: i };
      return null;
    },
  };
}

/** V0.8.136 — the same answers as resolverOf().node() for a list of writings, by targeted queries: for the whole YFull tree
 *  (70 000 branches, 450 000 SNPs) nothing is loaded in memory beyond the writings asked. → Map(writing → node id | null) */
export async function resolveWritings(db, treeId, writings) {
  const list = [...new Set((writings || []).map(h => String(h ?? "").trim()).filter(Boolean))];
  const out = new Map(list.map(h => [h, null]));
  if (!list.length) return out;
  const forms = list.map(h => ({ h, a: haploKey(h), f: formsOf(h) }));
  const alias = new Map((await db.query(`SELECT alias, node_id FROM phylo.haplo_alias WHERE tree_id = $1 AND alias = ANY($2::text[])`,
    [treeId, [...new Set(forms.map(x => x.a))]])).rows.map(r => [r.alias, r.node_id]));
  const names = [...new Set(forms.flatMap(x => x.f.names))];
  const byName = new Map((await db.query(`SELECT lower(name) AS name, min(id) AS id FROM phylo.node WHERE tree_id = $1 AND upper(name) = ANY($2::text[]) GROUP BY 1`,
    [treeId, names.map(x => x.toUpperCase())])).rows.map(r => [r.name, r.id]));
  const keys = [...new Set(forms.map(x => x.f.key).filter(Boolean))];
  const bySnp = new Map();                                 // the first SNP (by id) holding the key, as its name or an alias
  if (keys.length) {
    const rows = (await db.query(`
      SELECT id, node_id, upper(replace(replace(name, '-', ''), ' ', '')) AS k, phylo.snp_keys(aliases) AS ks FROM phylo.snp
       WHERE tree_id = $1 AND node_id IS NOT NULL AND upper(replace(replace(name, '-', ''), ' ', '')) = ANY($2::text[])
      UNION
      SELECT id, node_id, upper(replace(replace(name, '-', ''), ' ', '')), phylo.snp_keys(aliases) FROM phylo.snp
       WHERE tree_id = $1 AND node_id IS NOT NULL AND phylo.snp_keys(aliases) && $2::text[]
      ORDER BY 1`, [treeId, keys])).rows;
    const want = new Set(keys);
    for (const r of rows) for (const k of [r.k, ...(r.ks || [])]) if (want.has(k) && !bySnp.has(k)) bySnp.set(k, r.node_id);
  }
  for (const { h, a, f } of forms) {
    let id = alias.get(a) ?? null;
    if (id == null) for (const nm of f.names) if (byName.has(nm)) { id = byName.get(nm); break; }
    if (id == null && f.key && bySnp.has(f.key)) id = bySnp.get(f.key);
    out.set(h, id);
  }
  return out;
}

/** V0.8.114 the reference tree of each tree: « auto » = the biggest other tree that has a branch named like this tree's
 *  root (and is bigger); « none »; « manual » = host_id. A reference tree is never itself referred to another one. */
function hostsOf(trees, rootsIn) {
  const byId = new Map(trees.map(t => [t.id, t]));
  for (const t of trees) {
    let h = null;
    if (t.host_mode === "manual" && t.host_id && t.host_id !== t.id) h = byId.get(t.host_id) || null;
    else if (t.host_mode !== "none") h = (rootsIn.get(t.id) || []).map(id => byId.get(id)).filter(x => x && x.size > t.size).sort((a, b) => b.size - a.size)[0] || null;
    t.host = h;
  }
  for (const t of trees) if (t.host && t.host.host) t.host = null;      // one level only: no chains of references
}

/** anchors: every branch of a referred tree → the branch of the same name in the reference tree, else its nearest
 *  ancestor's; the branches of the other trees are their own anchor. The root's interval in the reference tree is kept. */
async function anchorTree(db, t) {
  if (!t.host) {
    await db.query(`UPDATE phylo.node SET anchor_id = id WHERE tree_id = $1 AND anchor_id IS DISTINCT FROM id`, [t.id]);
    const r = (await db.query(`SELECT pre, post FROM phylo.node WHERE tree_id = $1 AND lower(name) = lower($2)`, [t.id, t.root_name])).rows[0];
    await db.query(`UPDATE phylo.tree SET ref_tree_id = id, ref_pre = $2, ref_post = $3 WHERE id = $1`, [t.id, r?.pre ?? null, r?.post ?? null]);
    return;
  }
  const own = (await db.query(`SELECT id, parent_id AS p, lower(name) AS name FROM phylo.node WHERE tree_id = $1`, [t.id])).rows;
  const host = new Map((await db.query(`SELECT lower(name) AS name, id FROM phylo.node WHERE tree_id = $1`, [t.host.id])).rows.map(r => [r.name, r.id]));
  const byId = new Map(own.map(n => [n.id, n])), anchor = new Map();
  const of = n => {
    const seen = [];
    let x = n;
    while (x && !anchor.has(x.id)) { if (host.has(x.name)) { anchor.set(x.id, host.get(x.name)); break; } seen.push(x); x = byId.get(x.p); }
    const a = x ? anchor.get(x.id) ?? null : null;
    for (const y of seen) anchor.set(y.id, a);
    return anchor.get(n.id);
  };
  for (const n of own) of(n);
  await db.query(`UPDATE phylo.node n SET anchor_id = x.a FROM unnest($1::int[], $2::int[]) AS x(id, a) WHERE n.id = x.id`, [own.map(n => n.id), own.map(n => anchor.get(n.id) ?? null)]);
  const r = (await db.query(`SELECT pre, post FROM phylo.node WHERE tree_id = $1 AND lower(name) = lower($2)`, [t.host.id, t.root_name])).rows[0];
  await db.query(`UPDATE phylo.tree SET ref_tree_id = $2, ref_pre = $3, ref_post = $4 WHERE id = $1`, [t.id, t.host.id, r?.pre ?? null, r?.post ?? null]);
}

/** resolution of the writings of a tree: its own branches first, then its reference tree, then its chain of ancestors */
async function resolveTree(db, t, onlyNew, cache) {
  const rows = (await db.query(`SELECT DISTINCT s.haplo_declared AS h FROM phylo.sample s WHERE s.tree_id = $1 AND s.haplo_declared IS NOT NULL AND s.haplo_declared <> ''
                                 ${onlyNew ? "AND NOT EXISTS (SELECT 1 FROM phylo.haplo_resolve r WHERE r.tree_id = s.tree_id AND r.declared = s.haplo_declared)" : ""}`, [t.id])).rows;
  if (!onlyNew) await db.query(`DELETE FROM phylo.haplo_resolve WHERE tree_id = $1`, [t.id]);
  if (!rows.length) return;
  const own = await resolverOf(db, t.id, t.ancestors);
  const anchorOf = new Map((await db.query(`SELECT id, anchor_id FROM phylo.node WHERE tree_id = $1`, [t.id])).rows.map(r => [r.id, r.anchor_id]));
  const root = (await db.query(`SELECT ref_pre AS pre, ref_post AS post FROM phylo.tree WHERE id = $1`, [t.id])).rows[0];
  let host = null, hostPos = null;
  const out = [];
  for (const { h } of rows) {
    const o = own.node(h);
    if (o) { out.push({ declared: h, node_id: o.node_id, anchor_id: anchorOf.get(o.node_id) ?? null, kind: "node", how: o.how }); continue; }
    if (t.host) {
      if (!host) {
        if (!cache.has(t.host.id)) cache.set(t.host.id, { r: await resolverOf(db, t.host.id),
          pos: new Map((await db.query(`SELECT id, pre, post FROM phylo.node WHERE tree_id = $1`, [t.host.id])).rows.map(r => [r.id, r])) });
        ({ r: host, pos: hostPos } = cache.get(t.host.id));
      }
      const x = host.node(h);
      if (x) {
        const p = hostPos.get(x.node_id), under = p && root.pre != null && p.pre >= root.pre && p.pre <= root.post;
        const above = p && root.pre != null && p.pre < root.pre && p.post >= root.post;
        out.push({ declared: h, node_id: null, anchor_id: x.node_id, kind: under ? "node" : above ? "upstream" : "outside", how: "host" });
        continue;
      }
    }
    const c = own.chain(h);
    out.push(c ? { declared: h, node_id: null, anchor_id: null, kind: "upstream", how: "chain", depth: c.depth } : { declared: h, node_id: null, anchor_id: null, kind: "unknown", how: null });
  }
  await db.query(`INSERT INTO phylo.haplo_resolve (tree_id, declared, node_id, anchor_id, kind, how, depth)
                  SELECT $1, x.declared, x.node_id, x.anchor_id, x.kind, x.how, x.depth
                    FROM jsonb_to_recordset($2::jsonb) AS x(declared text, node_id int, anchor_id int, kind text, how text, depth int)
                  ON CONFLICT (tree_id, declared) DO UPDATE SET node_id = EXCLUDED.node_id, anchor_id = EXCLUDED.anchor_id, kind = EXCLUDED.kind, how = EXCLUDED.how, depth = EXCLUDED.depth`,
                 [t.id, JSON.stringify(out)]);
}

/** C: before a search: brings numbers, references, anchors and resolved writings up to date (only when a tree is flagged;
 *  the triggers flag every tree, since a reference tree's change concerns the trees referred to it) */
export async function ensurePositions(db) {
  // V0.8.126 never wait for another transaction (an STR import holds the trees it changes until its end, a long import
  // would freeze every page that needs positions): a tree to compute locked elsewhere → computed at a later call, the
  // positions of the last computation are used meanwhile
  const want = (await db.query(`SELECT count(*)::int AS n FROM phylo.tree WHERE shape_dirty OR keys_dirty`)).rows[0].n;
  if (!want) return;
  const dirty = (await db.query(`SELECT id, shape_dirty AS shape FROM phylo.tree WHERE shape_dirty OR keys_dirty ORDER BY id FOR UPDATE SKIP LOCKED`)).rows;
  if (dirty.length < want) return;
  if (dirty.some(r => r.shape)) {                                   // the shape touches every tree (hosts, anchors)
    const all = (await db.query(`SELECT count(*)::int AS n FROM phylo.tree`)).rows[0].n;
    if ((await db.query(`SELECT id FROM phylo.tree ORDER BY id FOR UPDATE SKIP LOCKED`)).rowCount < all) return;
  }
  const trees = (await db.query(`SELECT t.id, t.slug, t.root_name, t.ancestors, t.host_mode, t.host_id, t.shape_dirty AS shape, t.keys_dirty AS keys,
                                        (SELECT count(*) FROM phylo.node n WHERE n.tree_id = t.id)::int AS size FROM phylo.tree t ORDER BY t.id`)).rows;
  const shape = trees.some(t => t.shape);
  if (shape) {
    for (const t of trees) if (t.shape) await numberTree(db, t.id);
    const rootsIn = new Map();
    for (const r of (await db.query(`SELECT t.id AS tree, n.tree_id AS other FROM phylo.tree t JOIN phylo.node n ON lower(n.name) = lower(t.root_name) AND n.tree_id <> t.id`)).rows) {
      if (!rootsIn.has(r.tree)) rootsIn.set(r.tree, []);
      rootsIn.get(r.tree).push(r.other);
    }
    hostsOf(trees, rootsIn);
    for (const t of trees) await anchorTree(db, t);
  } else {
    const ref = new Map((await db.query(`SELECT id, ref_tree_id FROM phylo.tree`)).rows.map(r => [r.id, r.ref_tree_id]));
    const byId = new Map(trees.map(t => [t.id, t]));
    for (const t of trees) { const h = ref.get(t.id); t.host = h && h !== t.id ? byId.get(h) || null : null; }
  }
  const cache = new Map();
  for (const t of trees) if (shape || t.keys) await resolveTree(db, t, !shape, cache);
  await db.query(`UPDATE phylo.tree SET shape_dirty = false, keys_dirty = false WHERE id = ANY($1::int[])`, [dirty.map(r => r.id)]);
}

/** V0.8.115 — where writings of an import file would go in a tree, before anything is written (preview): the same order
 *  as resolveTree (own branches, reference tree, chain), without the alias step for the reference tree.
 *  → Map writing → { kind: node|upstream|outside|unknown, branch, tree (slug of the tree holding the branch), treeName } */
export async function placeWritings(db, treeId, writings) {
  const out = new Map();
  const list = [...new Set(writings.filter(Boolean))];
  if (!list.length || !treeId) return out;
  await ensurePositions(db);
  const t = (await db.query(`SELECT t.id, t.slug, t.root_name, t.ancestors, t.ref_tree_id, t.ref_pre, t.ref_post, r.slug AS rslug, r.root_name AS rname
                               FROM phylo.tree t LEFT JOIN phylo.tree r ON r.id = t.ref_tree_id WHERE t.id = $1`, [treeId])).rows[0];
  if (!t) return out;
  const own = await resolverOf(db, t.id, t.ancestors);
  const names = new Map((await db.query(`SELECT id, name FROM phylo.node WHERE tree_id = $1`, [t.id])).rows.map(r => [r.id, r.name]));
  let host = null, hostPos = null;
  for (const h of list) {
    const o = own.node(h);
    if (o) { out.set(h, { kind: "node", branch: names.get(o.node_id), tree: t.slug, treeName: t.root_name }); continue; }
    if (t.ref_tree_id && t.ref_tree_id !== t.id) {
      if (!host) {
        host = await resolverOf(db, t.ref_tree_id);
        hostPos = new Map((await db.query(`SELECT id, name, pre, post FROM phylo.node WHERE tree_id = $1`, [t.ref_tree_id])).rows.map(r => [r.id, r]));
      }
      const x = host.node(h);
      if (x) {
        const p = hostPos.get(x.node_id), under = p && t.ref_pre != null && p.pre >= t.ref_pre && p.pre <= t.ref_post;
        const above = p && t.ref_pre != null && p.pre < t.ref_pre && p.post >= t.ref_post;
        out.set(h, { kind: under ? "node" : above ? "upstream" : "outside", branch: p?.name || null, tree: t.rslug, treeName: t.rname });
        continue;
      }
    }
    out.set(h, own.chain(h) ? { kind: "upstream", branch: null, tree: t.slug, treeName: t.root_name } : { kind: "unknown", branch: null, tree: null, treeName: null });
  }
  return out;
}

/** V0.8.115 — the Y-SNP tree proposed for kits kept without tree: the smallest tree that has the written haplogroup among
 *  its own branches (J-L192 → J-SK1382; J-Z435 → J2). → Map writing → { tree, treeName, branch } (absent: no tree knows it) */
export async function suggestTrees(db, writings) {
  const out = new Map();
  const list = [...new Set(writings.filter(Boolean))];
  if (!list.length) return out;
  const trees = (await db.query(`SELECT t.id, t.slug, t.root_name, (SELECT count(*) FROM phylo.node n WHERE n.tree_id = t.id)::int AS size
                                   FROM phylo.tree t ORDER BY 4, t.id`)).rows;
  let left = list;
  for (const t of trees) {
    if (!left.length) break;
    const r = await resolverOf(db, t.id);
    const names = new Map((await db.query(`SELECT id, name FROM phylo.node WHERE tree_id = $1`, [t.id])).rows.map(x => [x.id, x.name]));
    left = left.filter(h => { const o = r.node(h); if (o) out.set(h, { tree: t.slug, treeName: t.root_name, branch: names.get(o.node_id) }); return !o; });
  }
  return out;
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
  await ensurePositions(db);
  const kinds = (await db.query(`
    SELECT r.kind, r.how, count(DISTINCT r.declared)::int AS writings, count(s.id)::int AS kits
      FROM phylo.haplo_resolve r JOIN phylo.sample s ON s.tree_id = r.tree_id AND s.haplo_declared = r.declared
     WHERE r.tree_id = $1 GROUP BY r.kind, r.how ORDER BY r.kind, r.how`, [t.id])).rows;
  const unknown = (await db.query(`
    SELECT r.declared AS haplo, count(s.id)::int AS n FROM phylo.haplo_resolve r JOIN phylo.sample s ON s.tree_id = r.tree_id AND s.haplo_declared = r.declared
     WHERE r.tree_id = $1 AND r.kind = 'unknown' GROUP BY r.declared ORDER BY count(s.id) DESC, r.declared LIMIT 100`, [t.id])).rows;
  const none = (await db.query(`SELECT count(*)::int AS n FROM phylo.sample WHERE tree_id = $1 AND node_id IS NULL AND (haplo_declared IS NULL OR haplo_declared = '')`, [t.id])).rows[0].n;
  // V0.8.114 the reference tree, and the writings found there in another lineage (counts only)
  const ref = (await db.query(`SELECT t.host_mode AS mode, h.slug, h.root_name AS name, (SELECT slug FROM phylo.tree WHERE id = t.host_id) AS manual
                                 FROM phylo.tree t LEFT JOIN phylo.tree h ON h.id = t.ref_tree_id AND h.id <> t.id WHERE t.id = $1`, [t.id])).rows[0];
  const outside = (await db.query(`
    SELECT r.declared AS haplo, n.name AS branch, n.id AS "nodeId", count(s.id)::int AS n
      FROM phylo.haplo_resolve r JOIN phylo.sample s ON s.tree_id = r.tree_id AND s.haplo_declared = r.declared LEFT JOIN phylo.node n ON n.id = r.anchor_id
     WHERE r.tree_id = $1 AND r.kind = 'outside' GROUP BY r.declared, n.name, n.id ORDER BY count(s.id) DESC, r.declared LIMIT 100`, [t.id])).rows;
  const others = (await db.query(`SELECT slug, root_name AS name FROM phylo.tree WHERE id <> $1 ORDER BY slug`, [t.id])).rows;
  return { tree: t.slug, root: t.root, upstream: t.upstream, ancestors: t.ancestors, kinds, unknown, outside, none, admin: isAdmin(req.user),
           reference: { mode: ref.mode, slug: ref.slug, name: ref.name, manual: ref.manual }, others };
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

/** V0.8.114 PATCH /api/phylo/trees/:slug/host { host: "auto" | "none" | <slug of another tree> } — administrator; logged */
positions.patch("/phylo/trees/:slug/host", tx(async (db, req) => {
  if (!isAdmin(req.user)) throw new Bad(403, "Réservé à l’administrateur");
  const t = (await db.query(`SELECT id, host_mode, host_id FROM phylo.tree WHERE slug = $1 FOR UPDATE`, [req.params.slug])).rows[0];
  if (!t) throw new Bad(404, "Arbre introuvable");
  const v = String(req.body?.host || "auto");
  let mode = v, hostId = null;
  if (!["auto", "none"].includes(v)) {
    const h = (await db.query(`SELECT id FROM phylo.tree WHERE slug = $1 AND id <> $2`, [v, t.id])).rows[0];
    if (!h) throw new Bad(400, "Arbre de référence introuvable");
    mode = "manual"; hostId = h.id;
  }
  await db.query(`UPDATE phylo.tree SET host_mode = $2, host_id = $3 WHERE id = $1`, [t.id, mode, hostId]);
  await db.query(`UPDATE phylo.tree SET shape_dirty = true`);
  await log(db, t.id, null, "tree-host", { from: { mode: t.host_mode, host: t.host_id }, to: { mode, host: hostId } }, req.user.email);
  return { ok: true, mode };
}));
