import { Router } from "express";
import { requireUser } from "../roles.js";
import { Bad, log, tx, isAdmin } from "./common.js";
import { editable, kitsOnTree } from "./haplotypes.js";
import { ftdnaNames } from "./ftdna.js";

// ---------------------------------------------------------------------------------------------------------------
// V0.8.133 — menu « 👥 Sous-groupes »: the kits of a project (its import batches and the kits that joined it by hand)
// placed on the branches of one Y-SNP tree (J2 by default), sent with the branches above them; the browser groups them
// level by level (and « automatically ») without asking the server again. Same position rules as the STR page.
// GENETIC DATA: administrator and contributors of the trees (editable()); nothing reaches the public side.
// ---------------------------------------------------------------------------------------------------------------
export const subgroups = Router();
subgroups.use("/phylo/subgroups", requireUser);

/** GET /api/phylo/subgroups/meta — the projects (with their number of kits) and the trees offered */
subgroups.get("/phylo/subgroups/meta", tx(async (db, req) => {
  const { ids } = await editable(db, req.user);
  const projects = (await db.query(`
    SELECT min(p) AS name, count(DISTINCT sid)::int AS kits FROM (
      SELECT trim(b.project) AS p, sb.sample_id AS sid FROM phylo.str_batch b JOIN phylo.sample_batch sb ON sb.batch_id = b.id JOIN phylo.sample s ON s.id = sb.sample_id
       WHERE nullif(trim(b.project), '') IS NOT NULL AND coalesce(s.tree_id, 0) = ANY($1::int[])
      UNION ALL
      SELECT trim(sp.project), sp.sample_id FROM phylo.sample_project sp JOIN phylo.sample s ON s.id = sp.sample_id
       WHERE coalesce(s.tree_id, 0) = ANY($1::int[])) z
     GROUP BY lower(p) ORDER BY lower(min(p))`, [ids])).rows;
  const { trees } = await kitsOnTree(db, req.user, null, "");
  return { projects, trees, admin: isAdmin(req.user) };
}));

/** GET /api/phylo/subgroups?project=&on=<tree slug> — the kits of the project with their branch, and the branches above them */
subgroups.get("/phylo/subgroups", tx(async (db, req) => {
  const t0 = Date.now();
  const project = String(req.query.project || "").trim().slice(0, 200);
  if (!project) throw new Bad(400, "Choisissez un projet");
  const r = await kitsOnTree(db, req.user, { project }, String(req.query.on || ""));
  if (!r.tree) return { tree: null, trees: [], nodes: [], kits: [], dupes: 0 };
  const all = (await db.query(`SELECT id, name, parent_id AS parent, tmrca, formed FROM phylo.node WHERE tree_id = $1 ORDER BY pre NULLS LAST, id`, [r.tree.id])).rows;
  const byId = new Map(all.map(n => [n.id, n]));
  const subs = new Map();                                 // number of sub-branches in the whole tree
  for (const n of all) if (n.parent != null) subs.set(n.parent, (subs.get(n.parent) || 0) + 1);
  const depth = new Map();
  const depthOf = id => {
    if (depth.has(id)) return depth.get(id);
    const chain = [];
    let x = byId.get(id);
    while (x && !depth.has(x.id)) { chain.push(x); x = byId.get(x.parent); }
    let d = x ? depth.get(x.id) : -1;
    for (let i = chain.length - 1; i >= 0; i--) depth.set(chain[i].id, ++d);
    return depth.get(id);
  };
  // the same kit code imported in several batches or trees counts once: its deepest position is kept
  const best = new Map();
  for (const k of r.kits) {
    if (k.node != null && !byId.has(k.node)) { k.node = null; k.kind = "other"; }
    const d = k.node != null ? depthOf(k.node) : -1;
    const had = best.get(k.key);
    if (!had || d > had.d) best.set(k.key, { k, d });
  }
  const kits = [...best.values()].map(x => x.k);
  // V0.8.134 the predicted haplogroup of the kits (option of the page: kits left higher grouped after it), on this tree:
  // the same branch, else the branch of the same name, else (V0.8.136) the branch it is attached to in this tree when this
  // tree is the reference of the predicted one (J2 → YFull complet)
  const byName = new Map(all.map(n => [n.name.toLowerCase(), n.id])), predOf = new Map();
  for (const x of (await db.query(`SELECT sp.sample_id AS id, sp.node_id, pn.anchor_id, coalesce(pn.name, sp.name) AS name, sp.p FROM phylo.sample_predict sp
                                     LEFT JOIN phylo.node pn ON pn.id = sp.node_id WHERE sp.sample_id = ANY($1::int[]) AND sp.status = 'ok'`, [kits.map(k => k.id)])).rows) {
    const id = byId.has(x.node_id) ? x.node_id : byName.get(String(x.name || "").toLowerCase()) ?? (byId.has(x.anchor_id) ? x.anchor_id : undefined);
    if (id) predOf.set(x.id, { node: id, p: x.p });
  }
  const keep = new Set();
  for (const k of kits) for (const start of [k.node, predOf.get(k.id)?.node]) for (let x = byId.get(start); x && !keep.has(x.id); x = byId.get(x.parent)) keep.add(x.id);
  const ft = await ftdnaNames(db, r.tree.id, { auto: true });
  const nodes = all.filter(n => keep.has(n.id)).map(n => ({ id: n.id, name: n.name, parent: keep.has(n.parent) ? n.parent : null, depth: depthOf(n.id),
    tmrca: n.tmrca, formed: n.formed, subs: subs.get(n.id) || 0, ftdna: ft.get(n.id) || null }));
  return { tree: { slug: r.tree.slug, name: r.tree.root_name }, trees: r.trees, nodes, dupes: r.kits.length - kits.length, admin: isAdmin(req.user),
           kits: kits.map(k => ({ id: k.id, kit: k.kit, declared: k.declared, cc: k.cc, tree: k.tree, node: k.node, ev: k.ev, kind: k.kind, pred: predOf.get(k.id) || null })), ms: Date.now() - t0 };
}));

/** POST /api/phylo/subgroups/export { project, tree, mode, groups, kits } — the CSV is made in the browser; the export
 *  is reserved to the administrator and written in the journal of the tree */
subgroups.post("/phylo/subgroups/export", tx(async (db, req) => {
  if (!isAdmin(req.user)) throw new Bad(403, "Export réservé à l’administrateur");
  const b = req.body || {};
  const t = (await db.query(`SELECT id FROM phylo.tree WHERE slug = $1`, [String(b.tree || "")])).rows[0];
  if (!t) throw new Bad(404, "Arbre introuvable");
  await log(db, t.id, null, "subgroups-export", { project: String(b.project || "").slice(0, 200), mode: String(b.mode || "").slice(0, 20),
    groups: Number(b.groups) || 0, kits: Number(b.kits) || 0 }, req.user.email);
  return { ok: true };
}));
