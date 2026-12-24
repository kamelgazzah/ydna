// V0.9.1 — the scope of the FTDNA tree of the app taken from ftdnastat (ftdnastat.js): ftdnastat gives the whole Y tree
// (112 000 branches, 900 000 SNPs), too big for the tree of the app (worker memory, database size). The branches imported
// from ftdnastat enter the FTDNA tree only under the scope branch (J-M172 by default), with its ancestors; the branches read
// at FTDNA Discover (scans, files) enter as before. The counts per branch (phylo.ftdna_stat) stay for the whole Y.
// Setting app_settings « phylo.ftdnastat.scope » = { branch } (empty: the whole Y — only with memory to spare).
export const SCOPE_KEY = "phylo.ftdnastat.scope", SCOPE_DEFAULT = "J-M172";
// V0.9.2 the whole-tree sources of phylo.ftdna_branch.source: ftdnastat (V0.9.1) and the public FTDNA Y-DNA Haplotree (V0.9.2)
export const BULK_SOURCES = ["ftdnastat", "haplotree"];
const BULK_SQL = BULK_SOURCES.map(s => `'${s}'`).join(", ");
export const isBulk = alias => `${alias}.source IN (${BULK_SQL})`;

/** the scope branch ("" = the whole tree) */
export async function ftdnastatScope(db) {
  const r = (await db.query(`SELECT value FROM app_settings WHERE key = $1`, [SCOPE_KEY])).rows[0];
  const v = r?.value?.branch;
  return typeof v === "string" ? v : SCOPE_DEFAULT;
}

/** SQL condition (on phylo.ftdna_branch aliased `alias`) keeping the branches of the FTDNA tree: every branch not from
 *  ftdnastat, and from ftdnastat the subtree of the scope and its ancestors. $n = the scope parameter. */
export const scopeCondition = (alias, n) => `(${alias}.source IS NULL OR ${alias}.source NOT IN (${BULK_SQL}) OR $${n} = '' OR ${alias}.name IN (
    WITH RECURSIVE sub AS (SELECT name FROM phylo.ftdna_branch WHERE upper(name) = upper($${n})
                           UNION SELECT u.n FROM sub JOIN phylo.ftdna_branch b ON b.name = sub.name, unnest(b.children) AS u(n)),
                   anc AS (SELECT name, parent FROM phylo.ftdna_branch WHERE upper(name) = upper($${n})
                           UNION SELECT b.name, b.parent FROM anc JOIN phylo.ftdna_branch b ON b.name = anc.parent)
    SELECT name FROM sub UNION SELECT name FROM anc))`;
