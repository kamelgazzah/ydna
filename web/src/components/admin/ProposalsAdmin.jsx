import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { KINDS, FIELDS, STATUS, showValue } from "../../lib/proposals.js";

// V0.6.17 — Administration → Propositions: changes proposed by members and by visitors of public links. « Valider »
// applies the change with the usual admin routes (same checks, same history), then marks the proposal approved.
const FILTERS = [["open", "À traiter"], ["approved", "Validées"], ["rejected", "Refusées"], ["all", "Toutes"]];
const EDITABLE = {
  add: ["nameAr", "nameLat", "gender", "living", "birthYear", "deathYear", "motherName"],
  edit: ["nameAr", "nameLat", "gender", "living", "birthYear", "deathYear"],
  info: ["living", "birthYear", "deathYear", "text"],
  delete: [],
};
const DELETE_PHRASE = "supprimer cette personne";
const hasArabic = s => /[؀-ۿ]/.test(s || "");

export default function ProposalsAdmin({ onCount }) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState("open");
  const [list, setList] = useState(null);
  const [counts, setCounts] = useState({});
  const [error, setError] = useState("");
  const load = () => api(`/api/admin/proposals?status=${filter}`).then(d => {
    setList(d.proposals); setCounts(d.counts);
    onCount?.((d.counts.pending || 0) + (d.counts.info || 0));
  }).catch(e => setError(e.message));
  useEffect(() => { setList(null); load(); }, [filter]);   // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="proposals-admin">
      <p className="muted small">{t("Propositions de changements dans les arbres généalogiques (membres et visiteurs des liens publics). L’arbre ne change que quand vous validez.")}</p>
      <div className="seg prop-filter" role="group" aria-label={t("Filtre")}>
        {FILTERS.map(([k, l]) => (
          <button key={k} type="button" className={filter === k ? "seg-btn active" : "seg-btn"} onClick={() => setFilter(k)}>
            {t(l)}{k === "open" && (counts.pending || 0) + (counts.info || 0) > 0 && <span className="tab-count">{(counts.pending || 0) + (counts.info || 0)}</span>}</button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      {!list && !error && <p className="muted">{t("Chargement…")}</p>}
      {list && list.length === 0 && <p className="muted">{t("Aucune proposition.")}</p>}
      <div className="prop-list">{(list || []).map(p => <ProposalCard key={p.id} p={p} onDone={load} />)}</div>
    </div>
  );
}

function ProposalCard({ p, onDone }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState(null);          // null | "edit" | "info" | "reject" | "delete"
  const [vals, setVals] = useState({});
  const [note, setNote] = useState("");
  const [phrase, setPhrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const open = p.status === "pending" || p.status === "info";
  const keys = p.kind === "add" ? EDITABLE.add.filter(k => p.data[k] !== undefined && p.data[k] !== null)
    : Object.keys(p.data).filter(k => !(p.kind === "delete" && k === "text"));
  const date = new Date(p.at).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" });

  const startEdit = () => {
    const v = {};
    for (const k of EDITABLE[p.kind]) v[k] = p.data[k] ?? (p.kind === "edit" ? p.current?.[k] ?? "" : "");
    setVals(v); setMode("edit"); setError("");
  };

  // applies the change with the admin routes, then marks the proposal approved
  const apply = async v => {
    setBusy(true); setError("");
    try {
      let resultPersonId = p.personId;
      const years = { birthYear: v.birthYear === "" ? null : v.birthYear, deathYear: v.deathYear === "" ? null : v.deathYear };
      if (p.kind === "add") {
        if (!v.nameAr) { setVals({ ...v }); setMode("edit"); throw new Error(t("Le prénom en arabe est obligatoire : complétez-le puis validez.")); }
        const body = { nameAr: v.nameAr, nameLat: v.nameLat || "", gender: v.gender, living: v.living || "unknown", ...years };
        if (v.motherName) body[{ true: "motherAr", false: "motherLat" }[hasArabic(v.motherName)]] = v.motherName;
        resultPersonId = (await api(`/api/admin/tree/persons/${p.personId}/children`, { method: "POST", body })).person.id;
      } else if (p.kind === "edit" || p.kind === "info") {
        const body = {};
        const same = k => String(v[k]) === String(p.current?.[k] ?? "");     // unchanged values are not sent
        for (const k of ["nameAr", "nameLat", "gender", "living"]) if (v[k] !== undefined && v[k] !== "" && !same(k)) body[k] = v[k];
        for (const k of ["birthYear", "deathYear"]) if (v[k] !== undefined && v[k] !== "" && v[k] !== null && !same(k)) body[k] = v[k];
        if (v.text) body.notes = [p.current?.notes, v.text].filter(Boolean).join("\n");
        if (!Object.keys(body).length) throw new Error(t("Rien à modifier"));
        await api(`/api/admin/tree/persons/${p.personId}`, { method: "PATCH", body });
      } else if (p.kind === "delete") {
        await api(`/api/admin/tree/persons/${p.personId}`, { method: "DELETE", body: { confirm: phrase } });
        resultPersonId = null;
      }
      await api(`/api/admin/proposals/${p.id}`, { method: "PATCH", body: { status: "approved", resultPersonId } });
      onDone();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const decide = async status => {
    setBusy(true); setError("");
    try { await api(`/api/admin/proposals/${p.id}`, { method: "PATCH", body: { status, note } }); onDone(); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return (
    <article className={`card prop-card st-${p.status}`}>
      <header className="prop-head">
        <span className="prop-kind"><span aria-hidden="true">{KINDS[p.kind].icon}</span> {t(KINDS[p.kind].label)}</span>
        <span className={`prop-status st-${p.status}`}>{t(STATUS[p.status])}</span>
      </header>
      <p className="prop-person">
        {p.personId
          ? <Link to={`/tree?f=${encodeURIComponent(p.family)}&p=${p.personId}`}><bdi>{p.person}</bdi></Link> : <bdi>{p.person}</bdi>}
        <span className="muted small"> · {p.familyName}</span>
      </p>
      <p className="muted small">{t("Par {{name}}", { name: p.name })}{p.email && <> · <a href={`mailto:${p.email}`} dir="ltr">{p.email}</a></>}
        {p.share && <> · {t("via le lien « {{label}} »", { label: p.shareLabel || p.share })}</>} · {date}</p>

      {p.kind === "delete"
        ? <p><b>{t("Motif")} :</b> {showValue(t, "reason", p.data.reason)}{p.data.text && <> — <bdi>{p.data.text}</bdi></>}</p>
        : (
          <table className="prop-diff">
            <thead><tr><th>{t("Champ")}</th>{p.kind !== "add" && <th>{t("Actuel")}</th>}<th>{t("Proposé")}</th></tr></thead>
            <tbody>{keys.map(k => (
              <tr key={k}><th scope="row">{t(FIELDS[k] || k)}</th>
                {p.kind !== "add" && <td data-label={t("Actuel")}><bdi>{k === "text" ? showValue(t, "notes", p.current?.notes) : showValue(t, k, (p.current || p.before)?.[k])}</bdi></td>}
                <td data-label={t("Proposé")} className="prop-new"><bdi>{showValue(t, k, p.data[k])}</bdi></td></tr>
            ))}</tbody>
          </table>
        )}
      {p.source && <p className="small"><b>{t("Source")} :</b> <bdi>{p.source}</bdi></p>}
      {p.note && <p className="small"><b>{t("Votre message")} :</b> <bdi>{p.note}</bdi></p>}
      {p.reply && <p className="small"><b>{t("Réponse")} :</b> <bdi>{p.reply}</bdi></p>}
      {open && p.changedSince && <p className="warning-note small">⚠ {t("La fiche a été modifiée depuis l’envoi de cette proposition : vérifiez avant de valider.")}</p>}
      {open && !p.personId && <p className="warning-note small">⚠ {t("La personne concernée n’existe plus dans l’arbre.")}</p>}

      {open && mode === "edit" && (
        <div className="prop-edit">
          {EDITABLE[p.kind].map(k => (
            <label key={k}>{t(FIELDS[k])}
              {k === "gender" ? <select className="search" value={vals[k] || ""} onChange={e => setVals({ ...vals, [k]: e.target.value })}>
                  <option value="">—</option><option value="M">{t("Homme")}</option><option value="F">{t("Femme")}</option></select>
                : k === "living" ? <select className="search" value={vals[k] || ""} onChange={e => setVals({ ...vals, [k]: e.target.value })}>
                  <option value="">—</option><option value="living">{t("Vivant(e)")}</option><option value="deceased">{t("Décédé(e)")}</option><option value="unknown">{t("Je ne sais pas")}</option></select>
                : k === "text" ? <textarea className="search" rows={3} value={vals[k] || ""} onChange={e => setVals({ ...vals, [k]: e.target.value })} />
                : <input className={k === "nameAr" ? "search n-ar" : "search"} dir={k === "nameAr" ? "rtl" : "auto"} value={vals[k] ?? ""} onChange={e => setVals({ ...vals, [k]: e.target.value })} />}
            </label>
          ))}
        </div>
      )}
      {open && mode === "delete" && (
        <label className="prop-edit">{t("Pour confirmer, tapez « supprimer cette personne »")}
          <input className="search" value={phrase} onChange={e => setPhrase(e.target.value)} placeholder={DELETE_PHRASE} /></label>
      )}
      {open && (mode === "info" || mode === "reject") && (
        <label className="prop-edit">{mode === "info" ? t("Votre question à l’auteur") : t("Motif du refus (facultatif)")}
          <textarea className="search" rows={3} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} /></label>
      )}
      {error && <p className="error small" role="alert">{error}</p>}

      {open && (
        <div className="prop-actions">
          {mode === null && <>
            <button className="btn btn-primary btn-sm" disabled={busy || !p.personId} onClick={() => (p.kind === "delete" ? setMode("delete") : apply(Object.fromEntries(EDITABLE[p.kind].map(k => [k, p.data[k] ?? ""]))))}>✓ {t("Valider")}</button>
            {p.kind !== "delete" && <button className="btn btn-ghost btn-sm" disabled={busy || !p.personId} onClick={startEdit}>✏️ {t("Modifier puis valider")}</button>}
            {p.userId && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { setMode("info"); setNote(""); }}>? {t("Demander une précision")}</button>}
            <button className="btn btn-ghost btn-sm danger" disabled={busy} onClick={() => { setMode("reject"); setNote(""); }}>✕ {t("Refuser")}</button>
          </>}
          {mode === "edit" && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => apply(vals)}>✓ {t("Valider")}</button>}
          {mode === "delete" && <button className="btn btn-primary btn-sm danger" disabled={busy || phrase.trim().toLowerCase() !== DELETE_PHRASE} onClick={() => apply({})}>🗑 {t("Supprimer et valider")}</button>}
          {mode === "info" && <button className="btn btn-primary btn-sm" disabled={busy || note.trim().length < 2} onClick={() => decide("info")}>{t("Envoyer la question")}</button>}
          {mode === "reject" && <button className="btn btn-primary btn-sm danger" disabled={busy} onClick={() => decide("rejected")}>{t("Refuser")}</button>}
          {mode !== null && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { setMode(null); setError(""); }}>{t("Annuler")}</button>}
        </div>
      )}
      {!open && p.reviewedAt && <p className="muted small">{t("Traitée le {{date}} par {{name}}", { date: new Date(p.reviewedAt).toLocaleDateString(locale()), name: p.reviewedBy || "—" })}</p>}
    </article>
  );
}
