import { useTranslation } from "react-i18next";
import { LinkSearch } from "../library/Stories.jsx";

/** V0.8.39 a place or a tribe of the Library for a tree: the chosen one (✕ to clear) or a search (the admin can add a missing one) */
export default function LibPick({ kind, label, value, onChange }) {
  const { t } = useTranslation();
  return (
    <div className="fam-pick small">
      <span className="muted">{label}</span>
      {value
        ? <span className={`st-chip k-${kind}`}>{kind === "place" ? "📍" : "🏕"} <bdi>{value.label}</bdi>
            <button type="button" className="st-chip-x" onClick={() => onChange(null)} aria-label={t("Retirer « {{name}} »", { name: value.label })}>✕</button></span>
        : <LinkSearch kind={kind} url={q => `/api/library/${kind === "place" ? "places" : "tribes"}?q=${encodeURIComponent(q)}&limit=6`}
            map={x => ({ ref: String(x.id), label: x.nameLat || x.nameAr, sub: kind === "place" ? [x.region, x.country].filter(Boolean).join(" · ") : undefined })}
            onPick={l => onChange({ id: Number(l.ref), label: l.label })} placeholder={kind === "place" ? t("Chercher une ville ou un village") : t("Chercher une tribu")} />}
    </div>
  );
}
