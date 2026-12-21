import { useTranslation } from "react-i18next";
import { snpKey, resolveBranch } from "../../lib/snpFind.js";

// V0.8.106 — results of the Y-SNP tree search (lib/snpFind.js), the same on every screen: a SNP is shown with the
// branch that carries it (« SNP FGC30642 → J-L192 »), a recurrent SNP once per branch.
export function BranchResults({ query, found, onPick }) {
  const { t, i18n } = useTranslation();
  if (snpKey(query).length < 2) return null;
  if (!found.results.length) return <p className="muted small ph-noresult">{t("« {{q}} » : aucune branche ni aucun SNP de cet arbre ne porte ce nom.", { q: query.trim() })}</p>;
  const arrow = i18n.dir() === "rtl" ? "←" : "→";
  return (
    <ul className="tree-results">
      {found.results.map(({ n, via, was, recurrent }) => (
        <li key={n.id}><button type="button" onClick={() => onPick(n)}>
          {via
            ? <><span className="muted small">SNP </span><bdi dir="ltr">{via}</bdi> <span aria-hidden="true">{arrow}</span> <b><bdi dir="ltr">{n.name}</bdi></b>
                {recurrent && <span className="ph-badge ph-rec" title={t("Mutation apparue aussi dans une autre lignée")}>↻ {t("récurrent")}</span>}</>
            : <bdi dir="ltr">{n.name}</bdi>}
          {was && <span className="muted small"> · {t("anciennement")} <bdi dir="ltr">{was}</bdi></span>}
        </button></li>
      ))}
      {found.more > 0 && <li className="muted small tree-results-more">{t("… et {{n}} autre(s) : précisez la recherche", { n: found.more })}</li>}
    </ul>
  );
}

/** under a « Branche » field: the branch found when a SNP was typed, or « not found » */
export function BranchHint({ tree, text }) {
  const { t } = useTranslation();
  if (!text.trim()) return null;
  const r = resolveBranch(tree, text);
  if (!r) return <small className="error ph-branch-hint">{t("Ni branche ni SNP de cet arbre")}</small>;
  if (!r.via && r.n.name.toLowerCase() === text.trim().toLowerCase()) return null;
  return <small className="muted ph-branch-hint">→ <bdi dir="ltr">{r.n.name}</bdi>{r.via && <> ({t("SNP")} <bdi dir="ltr">{r.via}</bdi>)</>}</small>;
}
