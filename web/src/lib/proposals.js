// V0.6.17 — labels shared by the proposal form, « Mes propositions » and Administration → Propositions.
// They are French keys, translated where they are shown (t()).
export const KINDS = {
  add: { icon: "➕", label: "Ajouter un enfant" },
  edit: { icon: "✏️", label: "Corriger" },
  info: { icon: "ℹ️", label: "Ajouter une information" },
  delete: { icon: "🗑", label: "Signaler à supprimer" },
};
export const FIELDS = {
  nameAr: "Prénom en arabe", nameLat: "Prénom en latin", gender: "Sexe", living: "Statut",
  birthYear: "Année de naissance", deathYear: "Année de décès", motherName: "Mère", text: "Information", reason: "Motif", notes: "Notes",
};
export const REASONS = {
  duplicate: "Doublon d’une autre fiche", notexist: "Cette personne n’existe pas", wrongparent: "Mauvais rattachement (mauvais père)", other: "Autre motif",
};
export const STATUS = {
  pending: "En attente", info: "Précision demandée", approved: "Validée", rejected: "Refusée",
};
/** a value as shown to people (already translated) */
export function showValue(t, key, v) {
  if (v === null || v === undefined || v === "") return "—";
  if (key === "gender") return v === "M" ? t("Homme") : v === "F" ? t("Femme") : v;
  if (key === "living") return v === "living" ? t("Vivant(e)") : v === "deceased" ? t("Décédé(e)") : t("Je ne sais pas");
  if (key === "reason") return t(REASONS[v] || v);
  return String(v);
}
