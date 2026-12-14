// V0.8.39 — the name of a family tree, with its town or village and its tribe (two trees can carry the same family name)
const pick = (ar, a, b) => (ar ? a || b : b || a) || "";
export const famName = (f, ar) => pick(ar, f.nameAr, f.nameLat) || f.slug;
export const famWhere = (f, ar) => [pick(ar, f.placeAr, f.placeLat), pick(ar, f.tribeAr, f.tribeLat)].filter(Boolean).join(" · ");
export function famLabel(f, ar) {
  const w = famWhere(f, ar);
  return w ? `${famName(f, ar)} (${w})` : famName(f, ar);
}
