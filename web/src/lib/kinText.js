// V0.8.47 — words of kinship (French keys, translated by i18next). Common numbering of cousins: 1st degree = first
// cousins (« cousins germains »), 2nd degree = second cousins… g = gender of the person named (M / F / other).
const by = (g, m, f, x) => (g === "M" ? m : g === "F" ? f : x);

/** what B is to A, from the generations between each of them and their nearest common ancestor (the side, « côté
 *  paternel / maternel », is shown apart: sideLabel) */
export function relationLabel(t, { da, db, half, sideA }, g) {
  if (da === 0) {   // B descends from A
    if (db === 1) return t(by(g, "fils", "fille", "enfant"));
    if (db === 2) return t(by(g, "petit-fils", "petite-fille", "petit-enfant"));
    if (db === 3) return t(by(g, "arrière-petit-fils", "arrière-petite-fille", "arrière-petit-enfant"));
    return t(by(g, "descendant à la {{k}}e génération", "descendante à la {{k}}e génération", "descendant à la {{k}}e génération"), { k: db });
  }
  if (db === 0) {   // B is an ancestor of A
    if (da === 1) return t(by(g, "père", "mère", "parent"));
    if (da === 2) return t(by(g, "grand-père", "grand-mère", "grand-parent"));
    if (da === 3) return t(by(g, "arrière-grand-père", "arrière-grand-mère", "arrière-grand-parent"));
    return t(by(g, "ancêtre à la {{k}}e génération", "ancêtre à la {{k}}e génération", "ancêtre à la {{k}}e génération"), { k: da });
  }
  if (da === 1 && db === 1) return t(half ? by(g, "demi-frère", "demi-sœur", "demi-frère ou demi-sœur") : by(g, "frère", "sœur", "frère ou sœur"));
  if (da === 1) {   // B descends from a sibling of A
    if (db === 2) return t(by(g, "neveu", "nièce", "neveu ou nièce"));
    if (db === 3) return t(by(g, "petit-neveu", "petite-nièce", "petit-neveu ou petite-nièce"));
    return t(by(g, "descendant d’un frère ou d’une sœur ({{k}}e génération)", "descendante d’un frère ou d’une sœur ({{k}}e génération)", "descendant d’un frère ou d’une sœur ({{k}}e génération)"), { k: db - 1 });
  }
  if (db === 1) {   // B is a sibling of an ancestor of A
    if (da === 2) return sideA === "paternal" ? t(by(g, "oncle paternel", "tante paternelle", "oncle ou tante (côté paternel)"))
      : sideA === "maternal" ? t(by(g, "oncle maternel", "tante maternelle", "oncle ou tante (côté maternel)")) : t(by(g, "oncle", "tante", "oncle ou tante"));
    if (da === 3) return t(by(g, "grand-oncle", "grand-tante", "grand-oncle ou grand-tante"));
    return t(by(g, "frère ou sœur d’un ancêtre ({{k}}e génération)", "frère ou sœur d’un ancêtre ({{k}}e génération)", "frère ou sœur d’un ancêtre ({{k}}e génération)"), { k: da - 1 });
  }
  const n = Math.min(da, db) - 1, r = Math.abs(da - db);
  let s = n === 1 ? t(by(g, "cousin germain (1er degré)", "cousine germaine (1er degré)", "cousin germain (1er degré)"))
    : t(by(g, "cousin du {{n}}e degré", "cousine du {{n}}e degré", "cousin du {{n}}e degré"), { n });
  if (half) s = t("demi-{{rel}}", { rel: s });
  if (r) s += " · " + t(r === 1 ? "décalé d’une génération" : "décalé de {{r}} générations", { r });
  return s;
}
/** the side of the relation for A (through A's father or mother); none for parents, children, siblings, nephews, and
 *  for uncles and aunts (their word says it: « oncle paternel ») */
export const sideLabel = (t, { da, db, sideA }) => (da >= 2 && !(da === 2 && db === 1) && sideA ? t(sideA === "paternal" ? "côté paternel" : "côté maternel") : null);

export const LINEAGE = {
  patri: { icon: "👨", label: "lignée paternelle", title: "Uniquement par les pères : même ADN-Y attendu entre deux hommes" },
  matri: { icon: "👩", label: "lignée maternelle", title: "Uniquement par les mères : même ADN mitochondrial attendu" },
  mixed: { icon: "🔀", label: "lignée mixte", title: "Par les pères et par les mères" },
};
