// V0.8.47 — kinship: the relatives of a person (parents, grandparents, siblings, children, uncles and aunts, cousins by
// degree) and the relation between two persons (nearest common ancestors, name of the relation, the two branches).
// Common numbering of cousins: 1st degree = first cousins (same grandparents), 2nd degree = same great-grandparents…
// Each cousin carries his side (paternal: through the father of the person, maternal: through the mother) and his
// lineage: patrilineal (only through fathers on both branches: same Y-DNA expected between two men), matrilineal (only
// through mothers) or mixed.
// Visibility: the admin sees every person; a member the persons of the trees given to him (except those hidden from
// members; his own card always) and, as in the tree view, the persons of no tree linked to them (spouses, parents of
// spouses and their ancestors). The computation walks the whole graph; a person the member may not see never leaves
// the server: she is left out of the lists and shown as « masked » on a path.
import { Router } from "express";
import { pool } from "../db.js";
import { requireUser } from "../roles.js";
import { familiesFor, linkedPerson } from "./routes.js";

export const kinship = Router();
kinship.use("/tree/kin", requireUser);

const isAdmin = u => u.role === "admin";
const MAX_DEGREE = 6, MAX_LIST = 400;

// ---- the graph, read at once and kept a few seconds (a page asks for several things in a row)
let graph = null, graphAt = 0;
async function loadGraph() {
  if (graph && Date.now() - graphAt < 15_000) return graph;
  const [persons, fams, marriages] = await Promise.all([
    pool.query(`SELECT p.id, p.father_id AS f, p.mother_id AS m, p.gender AS g, p.first_name_ar AS "nameAr", p.first_name_lat AS "nameLat",
        p.family_name_ar AS "familyAr", p.family_name_lat AS "familyLat", p.birth_year AS "birthYear", p.death_year AS "deathYear",
        p.hidden_from_members AS hidden, coalesce((SELECT array_agg(x.family_id) FROM tree.family_person x WHERE x.person_id = p.id), '{}') AS fams
      FROM tree.person p`),
    pool.query(`SELECT id, slug, name_ar AS "nameAr", name_lat AS "nameLat" FROM tree.family`),
    pool.query(`SELECT husband_id AS h, wife_id AS w FROM tree.marriage`),
  ]);
  const byId = new Map(persons.rows.map(p => [p.id, p]));
  const children = new Map(), spouses = new Map();
  for (const p of persons.rows) for (const par of [p.f, p.m]) if (par && byId.has(par)) (children.get(par) || children.set(par, []).get(par)).push(p.id);
  for (const { h, w } of marriages.rows) { (spouses.get(h) || spouses.set(h, []).get(h)).push(w); (spouses.get(w) || spouses.set(w, []).get(w)).push(h); }
  graph = { byId, children, spouses, fams: new Map(fams.rows.map(f => [f.id, f])) };
  graphAt = Date.now();
  return graph;
}

/** the persons this user may see (null: all) and the trees he may open */
async function scopeOf(user, G) {
  if (isAdmin(user)) return { visible: null, famIds: null };
  const fams = await familiesFor(user);
  const famIds = new Set(fams.map(f => f.id));
  const me = await linkedPerson(user);
  const visible = new Set();
  for (const p of G.byId.values()) if (p.fams.some(f => famIds.has(f)) && (!p.hidden || p.id === me)) visible.add(p.id);
  // persons of no tree linked to them (spouses, parents), then the ancestors of these, as in the tree view
  const front = [];
  const take = id => { const p = G.byId.get(id); if (p && !p.fams.length && !p.hidden && !visible.has(id)) { visible.add(id); front.push(id); } };
  for (const id of [...visible]) { const p = G.byId.get(id); take(p.f); take(p.m); for (const s of G.spouses.get(id) || []) take(s); }
  while (front.length) { const p = G.byId.get(front.pop()); take(p.f); take(p.m); }
  return { visible, famIds };
}

function brief(G, S, id) {
  const p = G.byId.get(id);
  if (!p) return null;
  if (S.visible && !S.visible.has(id)) return { masked: true };
  return { id, nameAr: p.nameAr, nameLat: p.nameLat, familyAr: p.familyAr, familyLat: p.familyLat, gender: p.g, birthYear: p.birthYear, deathYear: p.deathYear,
    trees: p.fams.filter(f => !S.famIds || S.famIds.has(f)).map(f => G.fams.get(f)).filter(Boolean).map(f => ({ slug: f.slug, nameAr: f.nameAr, nameLat: f.nameLat })) };
}
const seen = (S, id) => !S.visible || S.visible.has(id);
const parentsOf = (G, id) => { const p = G.byId.get(id); return [p?.f, p?.m].filter(x => x && G.byId.has(x)); };

/** ancestors of a person: id → { gen, path } (path: the sexes of the links, « F » father / « M » mother, from the person up);
 *  the first path found at the smallest generation is kept (the father's side first) */
function ancestors(G, id, maxGen) {
  const out = new Map([[id, { gen: 0, path: "" }]]);
  let front = [id];
  for (let gen = 1; gen <= maxGen && front.length; gen++) {
    const next = [];
    for (const x of front) {
      const p = G.byId.get(x);
      for (const [par, s] of [[p.f, "F"], [p.m, "M"]]) {
        if (!par || !G.byId.has(par) || out.has(par)) continue;
        out.set(par, { gen, path: out.get(x).path + s });
        next.push(par);
      }
    }
    front = next;
  }
  return out;
}

/** lineage of a relation: the up-path of one person and the up-path of the other (same letters) */
function lineageOf(up, down) {
  const all = up + down;
  if (!all) return null;
  if (/^F+$/.test(all)) return "patri";
  if (/^M+$/.test(all)) return "matri";
  return "mixed";
}

/** descendants of `top` exactly `gen` generations down, avoiding the branch of child `avoid`: [{ id, path }] where path
 *  is the sexes of the links read upward from the descendant to `top` (like an ancestors() path) */
function descendants(G, top, gen, avoid) {
  let front = [{ id: top, path: "" }];
  for (let i = 0; i < gen; i++) {
    const next = [];
    for (const { id, path } of front) {
      for (const c of G.children.get(id) || []) {
        if (i === 0 && c === avoid) continue;
        next.push({ id: c, path: (G.byId.get(c).f === id ? "F" : "M") + path });   // the parent's role seen from the child
      }
    }
    front = next;
  }
  return front;
}

// ---- GET /api/tree/kin/:id?degree=3 → the relatives of one person
kinship.get("/tree/kin/:id", async (req, res) => {
  const id = Number(req.params.id) || 0;
  const G = await loadGraph();
  const S = await scopeOf(req.user, G);
  if (!G.byId.has(id) || !seen(S, id)) return res.status(404).json({ error: "Personne introuvable ou non accessible" });
  const degree = Math.max(1, Math.min(MAX_DEGREE, Number(req.query.degree) || 3));
  const me = G.byId.get(id);
  const up = ancestors(G, id, degree + 1);
  const side = path => (path[0] === "F" ? "paternal" : path[0] === "M" ? "maternal" : null);
  const item = (pid, extra = {}) => { const b = brief(G, S, pid); return b && !b.masked ? { ...b, ...extra } : null; };
  const list = arr => { const items = arr.filter(Boolean); return { n: items.length, items: items.slice(0, MAX_LIST) }; };
  const taken = new Set([id]);

  // ancestors by generation (1 parents, 2 grandparents, 3 great-grandparents)
  const gen = g => list([...up].filter(([, a]) => a.gen === g).sort((a, b) => a[1].path.localeCompare(b[1].path))
    .map(([pid, a]) => item(pid, { side: side(a.path), path: a.path, lineage: lineageOf(a.path, "") })));
  for (const [pid] of up) taken.add(pid);

  // siblings: a common father or mother; full when both parents are known and the same
  const sib = new Map();
  for (const [par, s] of [[me.f, "F"], [me.m, "M"]]) {
    if (!par) continue;
    for (const c of G.children.get(par) || []) if (c !== id) (sib.get(c) || sib.set(c, new Set()).get(c)).add(s);
  }
  const siblings = list([...sib].map(([c, via]) => {
    taken.add(c);
    const full = via.has("F") && via.has("M");
    return item(c, { half: full ? null : (me.f && me.m ? (via.has("F") ? "paternal" : "maternal") : null), via: [...via].join(""), lineage: via.has("F") ? "patri" : "matri" });
  }));
  const kids = list((G.children.get(id) || []).map(c => { taken.add(c); const p = G.byId.get(c); return item(c, { otherParent: brief(G, S, me.g === "F" ? p.f : p.m) }); }));
  // uncles and aunts: the other children of the grandparents
  const pathOf = new Map([...up].map(([pid, a]) => [a.path, pid]));   // « F » → the father, « FM » → his mother…
  const uncles = new Map();
  for (const [gp, a] of up) {
    if (a.gen !== 2) continue;
    for (const c of G.children.get(gp) || []) {
      if (c === pathOf.get(a.path[0]) || taken.has(c) || uncles.has(c)) continue;
      uncles.set(c, { side: side(a.path), lineage: lineageOf(a.path, G.byId.get(c).f === gp ? "F" : "M") });
    }
  }
  const unclesList = list([...uncles].map(([c, a]) => { taken.add(c); return item(c, a); }));
  // nephews and nieces: the children of the siblings
  const nephews = list([...sib.keys()].flatMap(s => (G.children.get(s) || []).filter(c => !taken.has(c)).map(c => { taken.add(c); return item(c, { parent: brief(G, S, s) }); })));

  // cousins by degree: nearest common ancestors at generation n + 1 on both sides
  const cousins = [];
  for (let n = 1; n <= degree; n++) {
    const found = new Map();
    for (const [anc, a] of up) {
      if (a.gen !== n + 1) continue;
      const childOnPath = pathOf.get(a.path.slice(0, n));   // the ancestor's child on the person's own branch
      for (const d of descendants(G, anc, n + 1, childOnPath)) {
        if (taken.has(d.id) || found.has(d.id)) continue;
        const cp = G.byId.get(d.id);
        found.set(d.id, { side: side(a.path), lineage: lineageOf(a.path, d.path), via: anc, parent: d.path[0] === "F" ? cp.f : cp.m });
      }
    }
    for (const c of found.keys()) taken.add(c);
    const items = [...found].map(([c, x]) => item(c, { side: x.side, lineage: x.lineage, ancestor: brief(G, S, x.via), parent: brief(G, S, x.parent) }))
      .filter(Boolean).sort((a, b) => (a.side === b.side ? 0 : a.side === "paternal" ? -1 : 1) || String(a.nameLat || a.nameAr).localeCompare(String(b.nameLat || b.nameAr)));
    cousins.push({ degree: n, n: items.length, paternal: items.filter(x => x.side === "paternal").length, maternal: items.filter(x => x.side === "maternal").length,
      patri: items.filter(x => x.lineage === "patri").length, items: items.slice(0, MAX_LIST) });
  }
  res.json({ person: { ...brief(G, S, id), father: me.f ? brief(G, S, me.f) : null, mother: me.m ? brief(G, S, me.m) : null }, degree, maxDegree: MAX_DEGREE,
    parents: gen(1), grandparents: gen(2), greatGrandparents: gen(3), siblings, children: kids, uncles: unclesList, nephews, cousins,
    motherUnknown: !me.m, admin: isAdmin(req.user) });
});

// ---- GET /api/tree/kin/:a/:b → the relation between two persons
function relation(G, a, b) {
  if (a === b) return { kind: "self" };
  const A = ancestors(G, a, 60), B = ancestors(G, b, 60);
  let best = Infinity;
  const common = [];
  for (const [id, x] of A) { const y = B.get(id); if (!y) continue; const d = x.gen + y.gen; if (d < best) { best = d; common.length = 0; } if (d === best) common.push(id); }
  if (!common.length) return null;
  const x = A.get(common[0]), y = B.get(common[0]);
  const up = x.path, down = y.path;
  // half (« demi- »): one common ancestor only, and the two children of this ancestor on the two branches have each a
  // known other parent, different; unknown when one of them is missing (then the relation is given without « demi »)
  let half = false;
  if (common.length === 1 && x.gen > 0 && y.gen > 0) {
    const ca = chain(G, a, up)[x.gen - 1], cb = chain(G, b, down)[y.gen - 1];
    const other = c => { const p = G.byId.get(c); return p.f === common[0] ? p.m : p.f; };
    half = Boolean(other(ca) && other(cb) && other(ca) !== other(cb));
  }
  return { da: x.gen, db: y.gen, common, half, lineage: lineageOf(up, down), sideA: up[0] === "F" ? "paternal" : up[0] === "M" ? "maternal" : null,
    sideB: down[0] === "F" ? "paternal" : down[0] === "M" ? "maternal" : null };
}
/** chain from a person up to an ancestor (path letters followed) */
function chain(G, from, path) {
  const out = [from];
  let cur = from;
  for (const s of path) { const p = G.byId.get(cur); cur = s === "F" ? p.f : p.m; out.push(cur); }
  return out;
}

kinship.get("/tree/kin/:a/:b", async (req, res) => {
  const a = Number(req.params.a) || 0, b = Number(req.params.b) || 0;
  const G = await loadGraph();
  const S = await scopeOf(req.user, G);
  for (const id of [a, b]) if (!G.byId.has(id) || !seen(S, id)) return res.status(404).json({ error: "Personne introuvable ou non accessible" });
  const out = { a: brief(G, S, a), b: brief(G, S, b) };
  const r = relation(G, a, b);
  if (r?.kind === "self") return res.json({ ...out, self: true });
  if (r) {
    const A = ancestors(G, a, 60), B = ancestors(G, b, 60);
    out.blood = { ...r, common: r.common.map(id => brief(G, S, id)), genderB: G.byId.get(b).g,
      branchA: chain(G, a, A.get(r.common[0]).path).map(id => brief(G, S, id)),
      branchB: chain(G, b, B.get(r.common[0]).path).map(id => brief(G, S, id)) };
    return res.json(out);
  }
  // no common ancestor: a marriage, or a relation of one person with the spouse of the other
  if ((G.spouses.get(a) || []).includes(b)) return res.json({ ...out, alliance: { kind: "spouse", genderB: G.byId.get(b).g } });
  for (const [x, y, who] of [[a, b, "a"], [b, a, "b"]]) {
    for (const s of G.spouses.get(x) || []) {
      const rs = relation(G, s, y);
      if (rs && !rs.kind) return res.json({ ...out, alliance: { kind: "in-law", spouseOf: who, spouse: brief(G, S, s), da: rs.da, db: rs.db, half: rs.half, genderB: G.byId.get(y).g, genderS: G.byId.get(s).g } });
    }
  }
  res.json({ ...out, none: true });
});
