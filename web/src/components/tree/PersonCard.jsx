import { useEffect, useState } from "react";
import { api } from "../../lib/api.js";
import { lineage, nameOf } from "../../lib/tree.js";

const LIVING = { unknown: "Inconnu (masqué)", living: "Vivant", deceased: "Décédé" };

export default function PersonCard({ p, t, admin, script, onSelect, onSaved }) {
  const [edit, setEdit] = useState(false);
  useEffect(() => setEdit(false), [p.id]);
  const father = p.fatherId != null ? t.byId.get(p.fatherId) : null;
  const kids = t.children.get(p.id) || [];
  const scr = script === "ar" ? "ar" : "lat";

  if (p.masked) {
    return (
      <div className="card person-card">
        <h2>👤 Personne vivante</h2>
        <p className="muted small">Les informations des personnes vivantes ne sont affichées qu’avec leur consentement.</p>
        {father && <p>Père : <PersonLink p={father} script={scr} onSelect={onSelect} /></p>}
        {kids.length > 0 && <p className="muted small">{kids.length} enfant(s)</p>}
      </div>
    );
  }

  return (
    <div className="card person-card">
      <h2>
        {(script !== "lat") && <bdi dir="rtl" className="n-ar big">{p.nameAr}</bdi>}
        {script !== "ar" && <span className="n-lat big"> {p.nameLat}{admin && p.nameLatAuto && <small className="muted" title="Translittération automatique"> ≈</small>}</span>}
      </h2>
      {script !== "lat" && <p className="lineage" dir="rtl"><bdi>{lineage(t.byId, p, "ar", 8)}</bdi></p>}
      {script !== "ar" && <p className="lineage">{lineage(t.byId, p, "lat", 8)}</p>}

      <dl className="kv">
        <dt>Genre</dt><dd>{p.gender === "F" ? "Femme" : p.gender === "M" ? "Homme" : "—"}</dd>
        {father && <><dt>Père</dt><dd><PersonLink p={father} script={scr} onSelect={onSelect} /></dd></>}
        {(p.motherAr || p.motherLat) && <><dt>Mère</dt><dd><bdi dir="rtl">{p.motherAr}</bdi> {p.motherLat}</dd></>}
        {(p.birthYear || p.deathYear) && <><dt>Années</dt><dd>{p.birthYear || "?"} – {p.deathYear || (p.living === "deceased" ? "?" : "")}</dd></>}
        {kids.length > 0 && <><dt>Enfants ({kids.length})</dt><dd className="kids">{kids.map(k => <PersonLink key={k.id} p={k} script={scr} onSelect={onSelect} />)}</dd></>}
        {p.notes && <><dt>Notes</dt><dd><bdi dir="auto" className="notes">{p.notes}</bdi></dd></>}
        {admin && <><dt>Statut</dt><dd>{LIVING[p.living]}{p.livingSource === "import" ? " (présumé à l’import)" : ""}{p.consent ? " · consentement donné" : ""}</dd></>}
        {admin && p.legacyId != null && <><dt>Id d’origine</dt><dd className="small">{p.legacyId}</dd></>}
      </dl>

      {admin && !edit && (
        <div className="actions wrap">
          <button className="btn btn-ghost btn-sm" onClick={() => setEdit(true)}>Modifier</button>
          <DeceasedUp p={p} onSaved={onSaved} />
        </div>
      )}
      {admin && edit && <EditForm p={p} onCancel={() => setEdit(false)} onSaved={x => { onSaved(x); setEdit(false); }} />}
    </div>
  );
}

function DeceasedUp({ p, onSaved }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (!confirm("Marquer cette personne et tous ses ascendants comme décédés ? Ils deviendront visibles pour les membres de la famille.")) return;
    setBusy(true);
    try {
      const d = await api(`/api/admin/tree/persons/${p.id}/deceased-up`, { method: "POST" });
      for (const id of d.updated) onSaved({ id, living: "deceased", livingSource: "admin" });
      alert(`${d.updated.length} personne(s) marquée(s) décédée(s).`);
    } catch (e) { alert(e.message); }
    setBusy(false);
  };
  return <button className="btn btn-ghost btn-sm" disabled={busy} onClick={run}>Décédé + ascendants</button>;
}

function PersonLink({ p, script, onSelect }) {
  return <button className="link-btn" onClick={() => onSelect(p)}><bdi dir="auto">{nameOf(p, script)}</bdi></button>;
}

function EditForm({ p, onCancel, onSaved }) {
  const [f, setF] = useState({
    nameAr: p.nameAr || "", nameLat: p.nameLatAuto ? "" : p.nameLat || "", gender: p.gender || "",
    living: p.living, consent: !!p.consent, birthYear: p.birthYear || "", deathYear: p.deathYear || "",
    motherAr: p.motherAr || "", motherLat: p.motherLat || "", notes: p.notes || "",
  });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  const save = async e => {
    e.preventDefault();
    setBusy(true); setMsg("");
    try {
      const d = await api(`/api/admin/tree/persons/${p.id}`, { method: "PATCH", body: f });
      onSaved(d.person);
    } catch (err) { setMsg(err.message); }
    setBusy(false);
  };

  return (
    <form className="form person-edit" onSubmit={save}>
      <div className="row2">
        <label>Prénom (arabe)<input dir="rtl" required value={f.nameAr} onChange={set("nameAr")} /></label>
        <label>Prénom (latin)<input value={f.nameLat} placeholder={`Auto : ${p.nameLat || ""}`} onChange={set("nameLat")} /></label>
      </div>
      <div className="row3">
        <label>Genre<select value={f.gender} onChange={set("gender")}><option value="">—</option><option value="M">Homme</option><option value="F">Femme</option></select></label>
        <label>Statut<select value={f.living} onChange={set("living")}>{Object.entries(LIVING).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="check"><input type="checkbox" checked={f.consent} onChange={set("consent")} /> Consentement (vivant affiché)</label>
      </div>
      <div className="row2">
        <label>Année de naissance<input inputMode="numeric" value={f.birthYear} onChange={set("birthYear")} /></label>
        <label>Année de décès<input inputMode="numeric" value={f.deathYear} onChange={set("deathYear")} /></label>
      </div>
      <div className="row2">
        <label>Mère (arabe)<input dir="rtl" value={f.motherAr} onChange={set("motherAr")} /></label>
        <label>Mère (latin)<input value={f.motherLat} onChange={set("motherLat")} /></label>
      </div>
      <label>Notes<textarea rows={3} dir="auto" maxLength={2000} value={f.notes} onChange={set("notes")} /></label>
      <p className="muted small">Laisser « Prénom (latin) » vide pour la translittération automatique. Une fiche modifiée n’est plus écrasée par les imports.</p>
      {msg && <p className="error">{msg}</p>}
      <div className="actions">
        <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? "…" : "Enregistrer"}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>Annuler</button>
      </div>
    </form>
  );
}
