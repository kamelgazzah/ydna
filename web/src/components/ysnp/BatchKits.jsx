import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";

// V0.8.117 — the information of the kits of an import batch (never their STR values nor their haplogroups): laboratory,
// country, region, city, tribe (fill only the empty ones by default, or replace), visibility, prefix of the sample codes.
// « Aperçu » counts what would change; « Appliquer » writes it; each change can be undone (latest first).
const FIELDS = [["lab", "Laboratoire"], ["country", "Pays"], ["region", "Région"], ["place", "Ville"], ["tribe", "Tribu"]];
const EMPTY = Object.fromEntries(FIELDS.map(([k]) => [k, { value: "", mode: "empty" }]));

export default function BatchKits({ batch, onChanged }) {
  const { t } = useTranslation();
  const [f, setF] = useState(EMPTY);
  const [vis, setVis] = useState("");
  const [prefix, setPrefix] = useState(batch.kitPrefix || "");
  const [prev, setPrev] = useState(null);
  const [edits, setEdits] = useState([]);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const loc = locale();

  const loadEdits = () => api(`/api/phylo/str-batches/${batch.id}/edits`).then(d => setEdits(d.edits || [])).catch(() => {});
  useEffect(() => { loadEdits(); setPrefix(batch.kitPrefix || ""); }, [batch.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPrev(null); }, [f, vis, prefix]);
  const set = (k, p) => setF(o => ({ ...o, [k]: { ...o[k], ...p } }));
  const body = apply => ({
    fields: { ...Object.fromEntries(FIELDS.filter(([k]) => f[k].value.trim() || f[k].mode === "replace" && f[k].touched).map(([k]) => [k, { value: f[k].value, mode: f[k].mode }])), ...(vis ? { visibility: vis } : {}) },
    ...(prefix.trim() !== (batch.kitPrefix || "") ? { prefix } : {}), apply,
  });
  const run = async apply => {
    setError(""); setMsg(""); setBusy(true);
    try {
      if (apply && !confirm(t("Modifier les informations de {{n}} kit(s) du lot ? (les valeurs STR ne changent pas ; annulable)", { n: prev?.changed ?? 0 }))) return;
      const r = await api(`/api/phylo/str-batches/${batch.id}/kits`, { method: "POST", body: body(apply) });
      if (apply) { setMsg(t("{{n}} kit(s) modifié(s).", { n: r.changed })); setF(EMPTY); setVis(""); setPrev(null); loadEdits(); onChanged?.(); }
      else setPrev(r);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const undo = async id => {
    setError(""); setMsg("");
    if (!confirm(t("Remettre les valeurs d’avant cette modification ?"))) return;
    try { const r = await api(`/api/phylo/str-batches/edits/${id}/undo`, { method: "POST", body: {} }); setMsg(t("Annulé : {{n}} kit(s) remis comme avant.", { n: r.kits })); loadEdits(); onChanged?.(); }
    catch (e) { setError(e.message + (e.data?.kits ? ` : ${e.data.kits.join(", ")}` : "")); }
  };
  const what = c => [...Object.entries(c.fields || {}).map(([k, x]) => `${t(FIELDS.find(([f]) => f === k)?.[1] || k)} = ${x.value || "∅"} (${x.mode === "replace" ? t("remplacer") : t("vides seulement")})`),
    c.visibility && `${t("Visibilité")} = ${t(c.visibility === "members" ? "Membres" : "Privé")}`, c.prefix && `${t("Préfixe")} ${c.prefix.from || "∅"} → ${c.prefix.to}`].filter(Boolean).join(" · ");

  return (
    <div className="bk-box">
      <p className="small"><strong>🧬 {t("Informations des kits du lot ({{n}})", { n: batch.kits })}</strong> — <span className="muted">{t("les valeurs STR et les haplogroupes ne sont jamais modifiés ici.")}</span></p>
      <div className="bk-grid">
        {FIELDS.map(([k, l]) => (
          <label key={k} className="small">{t(l)}
            <span className="bk-field">
              <input value={f[k].value} onChange={e => set(k, { value: e.target.value, touched: true })} dir="auto" maxLength={k === "lab" ? 40 : 120} />
              <select value={f[k].mode} onChange={e => set(k, { mode: e.target.value, touched: true })} aria-label={t("Mode")}>
                <option value="empty">{t("vides seulement")}</option><option value="replace">{t("remplacer")}</option>
              </select>
            </span>
          </label>))}
        <label className="small">{t("Visibilité")}
          <select value={vis} onChange={e => setVis(e.target.value)}><option value="">{t("inchangée")}</option><option value="private">{t("Privé")}</option><option value="members">{t("Membres")}</option></select></label>
        <label className="small" title={t("Les codes qui portent l’ancien préfixe sont renommés ; sans ancien préfixe, il est ajouté devant les codes.")}>{t("Préfixe des codes d’échantillon")}
          <input value={prefix} onChange={e => setPrefix(e.target.value)} dir="ltr" maxLength={24} placeholder="Ferri2025-" /></label>
      </div>
      <p className="muted small">{t("« vides seulement » remplit les kits où l’information manque ; « remplacer » l’écrit pour tous les kits du lot (un champ vide efface). La ville et la tribu sont reliées à la Bibliothèque quand le nom y est trouvé.")}</p>
      <div className="actions">
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run(false)}>{t("Aperçu")}</button>
        <button type="button" className="btn btn-primary btn-sm" disabled={busy || !prev || (!prev.changed && !prev.renamed)} onClick={() => run(true)}>{t("Appliquer aux kits")}</button>
      </div>
      {prev && <div className="bk-prev small">
        <p>{t("{{c}} kit(s) sur {{n}} seront modifiés.", { c: prev.changed, n: prev.kits })}
          {Object.entries(prev.counts).filter(([, n]) => n).map(([k, n]) => ` · ${t(FIELDS.find(([f]) => f === k)?.[1] || (k === "visibility" ? "Visibilité" : k))} : ${n}`).join("")}
          {prev.renamed > 0 && ` · ${t("{{n}} code(s) renommé(s)", { n: prev.renamed })}`}</p>
        {Object.entries(prev.lib || {}).map(([k, ok]) => <p key={k} className="muted">{t(k === "place" ? "Ville" : "Tribu")} : {ok ? t("trouvée dans la Bibliothèque") : t("gardée en texte (absente de la Bibliothèque)")}</p>)}
        {prev.samples.length > 0 && <p className="muted">{t("Exemples :")} {prev.samples.map(s => `${s.kit || "—"} → ${Object.entries(s.set).map(([c, v]) => `${c}=${v ?? "∅"}`).join(", ")}`).join(" ; ")}</p>}
        {prev.noConsent > 0 && <p className="warn">{t("{{n}} kit(s) sans date de consentement restent privés : {{k}}", { n: prev.noConsent, k: prev.noConsentKits.join(", ") })}</p>}
        {prev.conflicts.length > 0 && <p className="warn">{t("Codes déjà pris par un autre kit, non renommés : {{k}}", { k: prev.conflicts.map(c => `${c.from} → ${c.to}`).join(", ") })}</p>}
      </div>}
      {msg && <p className="success-text small">{msg}</p>}
      {error && <p className="error small">{error}</p>}
      {edits.length > 0 && <details className="bk-edits small"><summary>{t("Modifications des kits de ce lot ({{n}})", { n: edits.length })}</summary>
        <ul>{edits.map((e, i) => <li key={e.id} className={e.undoneAt ? "muted" : undefined}>
          {new Date(e.at).toLocaleString(loc, { dateStyle: "short", timeStyle: "short" })} · <bdi>{e.by}</bdi> · {t("{{n}} kit(s)", { n: e.kits })} · <bdi dir="auto">{what(e.changes)}</bdi>
          {e.undoneAt ? ` · ${t("annulée")}` : i === edits.findIndex(x => !x.undoneAt) && <> · <button type="button" className="link-btn" onClick={() => undo(e.id)}>↶ {t("Annuler")}</button></>}
        </li>)}</ul></details>}
    </div>
  );
}
