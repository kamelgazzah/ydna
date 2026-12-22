// V0.8.127 — kits of a predictor evaluation: links to the Y-SNP tree for each haplogroup shown (written, recorded,
// predicted, probable) and the reason of the result (why wrong: other branch with the common ancestor, other zone,
// outside the zones, finer than a SNP test; how many levels for « coarser » / « finer »). Computed when shown, from the
// zone trees as they are now: the evaluation itself is never changed. Names only, no STR value.

/** zone → { id, slug, name, byId, byName } of the zone trees used by an evaluation (the evaluated model's tree first) */
export async function zoneTrees(db, e, zones) {
  const list = [...new Set(zones.filter(z => z && z !== "outside" && z !== "few" && z !== "unknown"))];
  if (!list.length) return new Map();
  const rows = (await db.query(`
    SELECT DISTINCT ON (m.zone) m.zone, t.id, t.slug, t.root_name AS name
      FROM phylo.predict_model m JOIN phylo.tree t ON t.id = m.tree_id
     WHERE m.zone = ANY($1::text[]) ORDER BY m.zone, (m.id = $2) DESC, m.id DESC`, [list, e.model_id ?? e.modelId ?? 0])).rows;
  const out = new Map();
  for (const r of rows) {
    const nodes = (await db.query(`SELECT id, name, parent_id AS parent FROM phylo.node WHERE tree_id = $1`, [r.id])).rows;
    out.set(r.zone, { id: r.id, slug: r.slug, name: r.name, byId: new Map(nodes.map(n => [n.id, n])), byName: new Map(nodes.map(n => [n.name.toLowerCase(), n])) });
  }
  return out;
}

/** the written haplogroups → a branch: the name itself in a zone tree, else its resolution (alias, SNP…) in any tree */
export async function resolveWritten(db, writings, Z) {
  const out = new Map(), rest = [];
  for (const w of new Set(writings.filter(Boolean))) {
    let hit = null;
    for (const z of Z.values()) { const n = z.byName.get(w.toLowerCase()); if (n) { hit = { slug: z.slug, id: n.id, name: n.name }; break; } }
    if (hit) out.set(w, hit); else rest.push(w);
  }
  if (rest.length) {
    const ids = [...Z.values()].map(z => z.id);
    const rows = (await db.query(`
      SELECT r.declared, r.kind, n.id, n.name, t.slug, (t.id = ANY($2::int[])) AS zone
        FROM phylo.haplo_resolve r JOIN phylo.tree t ON t.id = r.tree_id LEFT JOIN phylo.node n ON n.id = r.node_id
       WHERE r.declared = ANY($1::text[]) ORDER BY (t.id = ANY($2::int[])) DESC, (r.kind = 'node') DESC`, [rest, ids])).rows;
    for (const r of rows) {
      if (out.has(r.declared)) continue;
      if (r.kind === "node" && r.id) {
        // the same branch in a zone tree (J-SK1382 → J2) when it is there, else in its own tree
        let hit = null;
        for (const z of Z.values()) { const n = z.byName.get(r.name.toLowerCase()); if (n) { hit = { slug: z.slug, id: n.id, name: n.name }; break; } }
        out.set(r.declared, hit || { slug: r.slug, id: r.id, name: r.name });
      } else out.set(r.declared, { none: r.kind === "upstream" ? "upstream" : "unknown" });
    }
  }
  return out;
}

const lineOf = (z, n) => { const out = []; for (let x = n; x; x = z.byId.get(x.parent)) out.unshift(x); return out; };
const link = (z, name) => { const n = z && name ? z.byName.get(String(name).toLowerCase()) : null; return n ? { slug: z.slug, id: n.id, name: n.name } : null; };

/** links of the four haplogroups and the reason of the result of one kit */
export function explain(k, Z, written) {
  const tz = Z.get(k.truthZone), pz = Z.get(k.predZone);
  const links = { declared: k.declared ? written.get(k.declared) || { none: "unknown" } : null,
                  truth: link(tz, k.truth), predicted: link(pz, k.predicted), probable: link(pz, k.probable) || link(tz, k.probable) };
  let why = null;
  const tn = links.truth && tz.byId.get(links.truth.id), pn = links.predicted && pz?.byId.get(links.predicted.id);
  if (k.result === "wrong") {
    if (k.truthZone === "outside" && k.predZone && k.predZone !== "outside") why = { kind: "outside-truth", predZone: k.predZone };
    else if (k.predZone === "outside" && k.truthZone && k.truthZone !== "outside") why = { kind: "outside-pred", truthZone: k.truthZone };
    else if (k.predZone && k.truthZone && k.predZone !== k.truthZone) why = { kind: "zone", predZone: k.predZone, truthZone: k.truthZone };
    else if (!k.predicted) why = { kind: "none" };
    else if (tn && pn) {
      const tl = lineOf(tz, tn), pl = lineOf(tz, pn);
      if (pl.some(x => x.id === tn.id)) why = { kind: "snp", truth: k.truth, levels: pl.length - tl.length };
      else {
        let i = 0;
        while (i < tl.length && i < pl.length && tl[i].id === pl[i].id) i++;
        const m = tl[i - 1];
        why = { kind: "branch", mrca: m ? { slug: tz.slug, id: m.id, name: m.name } : null, truthDown: tl.length - i, predDown: pl.length - i };
      }
    } else why = { kind: "branch", mrca: null };
  } else if ((k.result === "coarser" || k.result === "finer") && tn && pn) {
    why = { kind: k.result, levels: Math.abs(lineOf(tz, pn).length - lineOf(tz, tn).length) };
  }
  return { links, why };
}

export const WHY_KINDS = ["branch", "zone", "outside-truth", "outside-pred", "snp", "none"];

/** the reason in French (CSV) */
export function whyText(why) {
  if (!why) return "";
  switch (why.kind) {
    case "branch": return why.mrca ? `pas la même branche : ancêtre commun ${why.mrca.name} (enregistré ${why.truthDown} niveau(x) en dessous, prédit ${why.predDown} niveau(x) en dessous)` : "pas la même branche";
    case "zone": return `autre zone : prédit ${why.predZone}, enregistré ${why.truthZone}`;
    case "outside-truth": return `enregistré hors zones, prédit dans la zone ${why.predZone}`;
    case "outside-pred": return `prédit hors zones, enregistré dans ${why.truthZone}`;
    case "snp": return `plus fin qu’un SNP testé : le test SNP place le kit en ${why.truth}`;
    case "none": return "aucune branche prédite";
    case "coarser": return `${why.levels} niveau(x) au-dessus de l’enregistré`;
    case "finer": return `${why.levels} niveau(x) en dessous de l’enregistré`;
    default: return "";
  }
}
