// V0.7.12 — journal of a whole tree: every change of a Y-SNP tree (phylo.change_log) or of the family trees
// (tree.change_log), newest first, in pages. One operation writes several rows at the same instant (same transaction:
// same now()), by the same user and with the same action (an insertion logs B2, B1, B0 and the sisters; a YFull update
// one row per change + a summary): they form ONE group, shown as one line that unfolds. Filters: period, author, type,
// name. The admin sees the e-mail of the authors; a contributor sees only their name.

/** action → types used by the « Type » filter (an action may be in two types) */
export const PHYLO_TYPES = {
  add: ["node-add", "snp-add", "country-add", "sample-add"],
  edit: ["node-edit", "notes", "ftdna-link", "sample-edit"],
  move: ["node-move"],
  structure: ["node-split", "node-insert", "paragroup-sync"],
  delete: ["node-delete", "snp-remove", "country-remove", "sample-remove"],
  snp: ["snp-add", "snp-remove", "snp-sync"],   // V0.8.99 snp-sync: branch made to agree with a list
  country: ["country-add", "country-remove"],
  import: ["import", "yfull-update"],
  undo: ["node-unsplit", "node-uninsert", "undo"],   // V0.8.98 undo from the journal
};
export const TREE_TYPES = {
  add: ["create", "marriage-add", "parent-add"],
  edit: ["update", "marriage-update", "deceased-up", "reorder"],
  delete: ["delete", "marriage-remove", "parent-remove"],
  marriage: ["marriage-add", "marriage-update", "marriage-remove"],
  parents: ["parent-add", "parent-remove"],
  import: ["import", "reimport"],
  trees: ["family-join", "family-leave", "family-rename", "family-delete", "family-create"],   // V0.8.30, V0.8.67 created
};

const MAX_ITEMS = 300;       // rows shown when a group unfolds
const like = q => `%${String(q).replace(/[\\%_]/g, m => "\\" + m)}%`;
const day = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : null);

/**
 * Reads the authors of the journal and resolves the « user » filter: a user id (any viewer) or, for the admin, an
 * e-mail of an author without an account. Returns { authors, email (filter, or undefined) }.
 */
async function authorsOf(db, table, where, params, admin, userKey) {
  const r = await db.query(`
    SELECT c.user_email AS email, u.id, u.name, count(*)::int AS n
      FROM ${table} c LEFT JOIN "user" u ON lower(u.email) = lower(c.user_email)
     WHERE ${where} GROUP BY c.user_email, u.id, u.name ORDER BY count(*) DESC`, params);
  const authors = r.rows.map(a => ({
    key: a.id || (admin ? `email:${a.email ?? ""}` : null),
    name: a.name || null,
    ...(admin ? { email: a.email } : {}),
    n: a.n,
  })).filter(a => a.key);
  let email;
  if (userKey) {
    const hit = r.rows.find(a => a.id === userKey) || (admin && userKey.startsWith("email:") ? { email: userKey.slice(6) || null } : null);
    email = hit ? hit.email : false;     // unknown author (false): nothing matches
  }
  const byEmail = new Map(r.rows.map(a => [a.email, a]));
  const who = e => {
    const a = byEmail.get(e);
    return admin ? { name: a?.name || null, email: e } : { name: a?.name || null };
  };
  return { authors, email, who };
}

/**
 * Generic page of groups.
 *  spec: { table, scope (SQL on c, uses $1…), scopeParams, nameJoin (LEFT JOIN … AS x), nameCols (SELECT list on x),
 *          search (SQL fragment on c and x with the q placeholder written {q}), types, targetCol }
 *  query: { from, to, user, type, q, before, limit, all }
 */
export async function journal(db, spec, query, admin) {
  const params = [...spec.scopeParams];
  const p = v => { params.push(v); return `$${params.length}`; };
  const scopeWhere = spec.scope;
  const scopeParamsCount = params.length;
  const { authors, email, who } = await authorsOf(db, spec.table, scopeWhere, params.slice(0, scopeParamsCount), admin, query.user ? String(query.user) : "");
  const conds = [scopeWhere];
  const from = day(query.from), to = day(query.to);
  if (from) conds.push(`c.at >= ${p(from)}::date`);
  if (to) conds.push(`c.at < (${p(to)}::date + 1)`);
  if (email === false) conds.push("FALSE");
  else if (email !== undefined) conds.push(`c.user_email IS NOT DISTINCT FROM ${p(email)}`);
  const types = String(query.type || "").split(",").filter(k => spec.types[k]);
  if (types.length) conds.push(`c.action = ANY(${p([...new Set(types.flatMap(k => spec.types[k]))])}::text[])`);
  const q = String(query.q || "").trim().slice(0, 80);
  if (q.length >= 2) conds.push(`(${spec.search.replaceAll("{q}", p(like(q)))})`);
  const base = `SELECT c.* FROM ${spec.table} c ${spec.nameJoin} WHERE ${conds.join(" AND ")}`;
  const groups = `
    SELECT at, at::text AS "atKey", user_email, action, count(*)::int AS n, max(id) AS key,
           (array_agg(id ORDER BY (${spec.targetCol} IS NOT NULL), (changes->>'role' IS DISTINCT FROM 'new'), id))[1] AS rep
      FROM (${base}) b GROUP BY at, user_email, action`;
  const total = (await db.query(`SELECT count(*)::int AS n FROM (${groups}) g`, params)).rows[0].n;
  const limit = query.all && admin ? 5000 : Math.min(100, Math.max(1, Number(query.limit) || 50));
  const before = Number(query.before) || null;
  const pageParams = [...params, before, limit + 1];
  const rows = (await db.query(`
    SELECT g.*, c.${spec.targetCol} AS target, c.changes, ${spec.nameCols}${spec.extraCols || ""}
      FROM (${groups}) g JOIN ${spec.table} c ON c.id = g.rep ${spec.nameJoin}
     WHERE ($${pageParams.length - 1}::bigint IS NULL OR g.key < $${pageParams.length - 1})
     ORDER BY g.key DESC LIMIT $${pageParams.length}`, pageParams)).rows;
  const more = rows.length > limit;
  if (more) rows.pop();
  // the rows of each group of several (unfolded on demand in the page, sent with it)
  const multi = rows.filter(g => g.n > 1);
  const items = new Map();
  if (multi.length) {
    const ip = [...params, multi.map(g => g.atKey), multi.map(g => g.user_email), multi.map(g => g.action)];
    const n = ip.length;
    const r = await db.query(`
      SELECT c.id, c.${spec.targetCol} AS target, c.action, c.changes, c.at::text AS "atKey", c.user_email, ${spec.nameCols}${spec.extraCols || ""}
        FROM (${base}) c0 JOIN ${spec.table} c ON c.id = c0.id ${spec.nameJoin}
        JOIN unnest($${n - 2}::timestamptz[], $${n - 1}::text[], $${n}::text[]) AS k(at, u, a)
          ON c.at = k.at AND c.user_email IS NOT DISTINCT FROM k.u AND c.action = k.a
       ORDER BY c.id`, ip);
    for (const x of r.rows) {
      const k = `${x.atKey}|${x.user_email}|${x.action}`;
      if (!items.has(k)) items.set(k, []);
      if (items.get(k).length < MAX_ITEMS) items.get(k).push(spec.out(x));
    }
  }
  return {
    total, more, authors,
    rows: rows.map(g => ({
      key: Number(g.key), at: g.at, action: g.action, n: g.n, author: who(g.user_email), ...spec.out(g),
      ...(g.n > 1 ? { items: (items.get(`${g.atKey}|${g.user_email}|${g.action}`) || []).filter(x => x.id !== g.rep) } : {}),
    })),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The two journals
// ---------------------------------------------------------------------------------------------------------------
/** Y-SNP tree: target = branch (its current name, or the name written in the row when it was deleted) */
export const phyloSpec = treeId => ({
  table: "phylo.change_log",
  scope: "c.tree_id = $1",
  scopeParams: [treeId],
  nameJoin: "LEFT JOIN phylo.node x ON x.id = c.node_id",
  nameCols: `x.name AS "targetName"`,
  extraCols: `, c.undone_at AS "undoneAt"`,   // V0.8.98
  targetCol: "node_id",
  search: `x.name ILIKE {q} OR c.changes::text ILIKE {q}`,
  types: PHYLO_TYPES,
  out: r => ({ id: r.id ?? r.rep, nodeId: r.target ?? null, name: r.targetName || r.changes?.name || r.changes?.node || null,
               gone: r.target != null && !r.targetName, changes: r.changes, undoneAt: r.undoneAt ?? null }),
});

/** Family trees: target = person (current names; for a deleted person, the names kept in the row), her families */
export const treeSpec = familySlug => ({
  table: "tree.change_log",
  scope: familySlug
    ? `(c.person_id IN (SELECT fp.person_id FROM tree.family_person fp JOIN tree.family f ON f.id = fp.family_id WHERE f.slug = $1) OR c.changes->>'family' = $1)`
    : "true",
  scopeParams: familySlug ? [familySlug] : [],
  nameJoin: "LEFT JOIN tree.person x ON x.id = c.person_id",
  nameCols: `x.first_name_ar AS "firstAr", x.first_name_lat AS "firstLat", x.family_name_ar AS "famAr", x.family_name_lat AS "famLat",
             (SELECT fa.first_name_ar FROM tree.person fa WHERE fa.id = x.father_id) AS "fatherAr",
             (SELECT fa.first_name_lat FROM tree.person fa WHERE fa.id = x.father_id) AS "fatherLat",
             (SELECT array_agg(f.slug ORDER BY f.slug) FROM tree.family_person fp JOIN tree.family f ON f.id = fp.family_id WHERE fp.person_id = x.id) AS families,
             CASE WHEN x.id IS NULL AND c.person_id IS NOT NULL THEN (SELECT d.changes FROM tree.change_log d WHERE d.person_id = c.person_id AND d.action = 'delete' ORDER BY d.id DESC LIMIT 1) END AS "deleted"`,
  targetCol: "person_id",
  search: `x.first_name_ar ILIKE {q} OR x.first_name_lat ILIKE {q} OR x.family_name_ar ILIKE {q} OR x.family_name_lat ILIKE {q} OR c.changes::text ILIKE {q}`,
  types: TREE_TYPES,
  out: r => {
    // a deleted person: her names from the row written when she was deleted (or from this row)
    const alive = r.firstAr != null || r.firstLat != null, c = r.deleted || r.changes || {};
    return {
      id: r.id ?? r.rep, personId: r.target ?? null, gone: r.target != null && !alive, changes: r.changes,
      person: r.target == null ? null : {
        ar: alive ? r.firstAr : c.first_name_ar || null, lat: alive ? r.firstLat : c.first_name_lat || null,
        familyAr: alive ? r.famAr : c.family_name_ar || null, familyLat: alive ? r.famLat : c.family_name_lat || null,
        fatherAr: r.fatherAr || null, fatherLat: r.fatherLat || null, families: r.families || [],
      },
    };
  },
});
