import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { countryList } from "../../lib/countries.js";
import PlaceMap, { forgetMap } from "./PlaceMap.jsx";

// V0.8.33 — the add / edit form of a tribe or a place of the Library, used by the Library page and, for the admin, by the
// place pickers of the other forms (a village missing from the imported list is added without leaving the form).
export const HOME = "TN";                    // country proposed first (M’saken)
const [PATCH, POST] = ["PATCH", "POST"];
/** The text typed in a search box, as the name of a new entry: in Arabic letters → Arabic name, otherwise Latin name */
export const nameFields = q => (/[\u0600-\u06FF]/.test(q) ? { nameAr: q.trim() } : { nameLat: q.trim() });
export const nameOf = e => e.nameLat || e.nameAr || "";
export function Names({ e, big }) {
  return (
    <span className={big ? "lib-names big" : "lib-names"}>
      {e.nameLat && <bdi className="lib-lat">{e.nameLat}</bdi>}
      {e.nameLat && e.nameAr && <span className="muted"> · </span>}
      {e.nameAr && <bdi className="lib-ar" dir="rtl" lang="ar">{e.nameAr}</bdi>}
    </span>
  );
}

/** Add or edit (admin). A name already there is refused by the server (409): open it, or save anyway.
 *  onOpen(id, name) opens an existing entry (Library) or picks it (pick: a place picker of another form). */
export default function EntryForm({ entity, value, onCancel, onSaved, onOpen, pick = false }) {
  const { t } = useTranslation();
  const loc = locale();
  const place = entity === "places";
  const editing = !!value.id;
  const [v, setV] = useState(() => ({ nameAr: value.nameAr || "", nameLat: value.nameLat || "", variants: (value.variants || []).join("\n"), note: value.note || "",
    country: value.country || HOME, region: value.region || "", lat: value.lat ?? "", lng: value.lng ?? "" }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dup, setDup] = useState(null);            // { id, name }
  const [similar, setSimilar] = useState([]);
  const [near, setNear] = useState([]);           // V0.8.33 places of the Library within 5 km of the position typed
  const set = (k, x) => { setV(o => ({ ...o, [k]: x })); setDup(null); };
  // entries that already look like the name typed (to avoid a duplicate)
  useEffect(() => {
    const q = v.nameLat.trim() || v.nameAr.trim();
    if (q.length < 3) { setSimilar([]); return; }
    const h = setTimeout(() => api(`/api/library/${entity}?q=${encodeURIComponent(q)}${place ? `&country=${v.country}` : ""}&limit=5`).then(d => setSimilar(d.items.filter(x => x.id !== value.id))).catch(() => {}), 300);
    return () => clearTimeout(h);
  }, [v.nameLat, v.nameAr, v.country]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const la = Number(String(v.lat).replace(",", ".")), lg = Number(String(v.lng).replace(",", "."));
    if (!place || v.lat === "" || v.lng === "" || !(Math.abs(la) <= 90 && Math.abs(lg) <= 180)) { setNear([]); return; }
    const h = setTimeout(() => api(`/api/library/places-near?lat=${la}&lng=${lg}&km=5&limit=6`).then(d => setNear(d.items.filter(x => x.id !== value.id))).catch(() => {}), 300);
    return () => clearTimeout(h);
  }, [v.lat, v.lng]);   // eslint-disable-line react-hooks/exhaustive-deps
  const nearOnly = near.filter(x => !similar.some(y => y.id === x.id));
  const save = async (ev, force = false) => {
    ev?.preventDefault();
    setBusy(true); setError("");
    const body = { nameAr: v.nameAr, nameLat: v.nameLat, variants: v.variants, note: v.note, ...(place ? { country: v.country, region: v.region, lat: v.lat, lng: v.lng } : {}), ...(force ? { force: true } : {}) };
    try {
      const r = await api(editing ? `/api/admin/library/${entity}/${value.id}` : `/api/admin/library/${entity}`, { method: editing ? PATCH : POST, body });
      if (place && value.country && value.country !== r.country) forgetMap(value.country);
      onSaved(r);
    } catch (x) {
      if (x.status === 409 && x.data?.existing) setDup({ id: x.data.existing, name: x.data.existingName });
      else setError(x.message);
    }
    setBusy(false);
  };
  // in a picker the form sits inside another form: a <div>, and Enter in a field saves this entry, never the outer form
  const Wrap = pick ? "div" : "form";
  const wrapProps = pick
    ? { role: "group", "aria-label": place ? t("Ajouter un lieu") : t("Ajouter une tribu"), onKeyDown: e => { if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); save(); } } }
    : { onSubmit: save };
  return (
    <Wrap className={pick ? "card lib-form lib-form-pick" : "card lib-form"} {...wrapProps}>
      <h3>{editing ? t("Modifier") : place ? t("Ajouter un lieu") : t("Ajouter une tribu")}</h3>
      <div className="lib-grid">
        <label><span className="small muted">{t("Nom en lettres latines")}</span><input className="search" value={v.nameLat} maxLength={120} onChange={e => set("nameLat", e.target.value)} autoFocus /></label>
        <label><span className="small muted">{t("Nom en arabe")}</span><input className="search" value={v.nameAr} maxLength={120} onChange={e => set("nameAr", e.target.value)} dir="rtl" lang="ar" /></label>
        {place && <>
          <label><span className="small muted">{t("Pays")}</span>
            <select className="search" value={v.country} onChange={e => set("country", e.target.value)}>{countryList(loc).map(c => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
          <label><span className="small muted">{t("Région (gouvernorat, wilaya…)")}</span><input className="search" value={v.region} maxLength={120} onChange={e => set("region", e.target.value)} dir="auto" /></label>
          <label><span className="small muted">{t("Latitude")}</span><input className="search" value={v.lat} inputMode="decimal" onChange={e => set("lat", e.target.value)} dir="ltr" placeholder="35.7306" /></label>
          <label><span className="small muted">{t("Longitude")}</span><input className="search" value={v.lng} inputMode="decimal" onChange={e => set("lng", e.target.value)} dir="ltr" placeholder="10.5806" /></label>
        </>}
        <label className="wide"><span className="small muted">{t("Variantes d’écriture (une par ligne)")}</span><textarea className="search" rows={3} value={v.variants} onChange={e => set("variants", e.target.value)} dir="auto" /></label>
        <label className="wide"><span className="small muted">{t("Note (facultatif)")}</span><textarea className="search" rows={2} maxLength={2000} value={v.note} onChange={e => set("note", e.target.value)} dir="auto" /></label>
      </div>
      {place && <PlaceMap country={v.country} lat={v.lat === "" ? null : Number(v.lat)} lng={v.lng === "" ? null : Number(v.lng)} onPick={(la, lg) => { set("lat", String(la)); set("lng", String(lg)); }} height={300} />}
      <p className="muted small">{t("Seulement des noms et des lieux publics : aucune personne vivante dans la note.")}</p>
      {similar.length > 0 && !dup && (
        <p className="small lib-similar">{pick ? t("Déjà dans la Bibliothèque (cliquez pour le choisir) :") : t("Déjà dans la Bibliothèque :")} {similar.map((x, i) => <span key={x.id}>{i > 0 && ", "}<button type="button" className="link-btn" onClick={() => onOpen(x.id, nameOf(x))}><bdi>{nameOf(x)}</bdi></button>{place && x.region && <span className="muted"> (<bdi>{x.region}</bdi>)</span>}</span>)}</p>
      )}
      {nearOnly.length > 0 && !dup && (
        <p className="small lib-similar">{t("À moins de 5 km :")} {nearOnly.map((x, i) => <span key={x.id}>{i > 0 && ", "}<button type="button" className="link-btn" onClick={() => onOpen(x.id, nameOf(x))}><bdi>{nameOf(x)}</bdi></button> <span className="muted">({x.km} km)</span></span>)}</p>
      )}
      {dup && (
        <div className="lib-dup small" role="alert">
          {t("Une entrée porte déjà ce nom : « {{name}} ».", { name: dup.name })}{" "}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpen(dup.id, dup.name)}>{pick ? t("Le choisir") : t("L’ouvrir")}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => save(null, true)} disabled={busy}>{t("Enregistrer quand même")}</button>
        </div>
      )}
      {error && <p className="error small">{error}</p>}
      <div className="lib-actions">
        <button type={pick ? "button" : "submit"} className="btn btn-primary btn-sm" disabled={busy} onClick={pick ? () => save() : undefined}>{t("Enregistrer")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Annuler")}</button>
      </div>
    </Wrap>
  );
}

