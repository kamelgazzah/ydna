import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api.js";

const fmt = d => (d ? new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

export default function TreeAdmin() {
  const [ov, setOv] = useState(null);
  const [users, setUsers] = useState([]);
  const [msg, setMsg] = useState(null);
  const reload = () => Promise.all([api("/api/admin/tree/overview"), api("/api/admin/users")])
    .then(([o, u]) => { setOv(o); setUsers(u.users); }).catch(e => setMsg({ type: "error", text: e.message }));
  useEffect(() => { reload(); }, []);

  return (
    <div className="stack">
      {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}</div>}
      <Families ov={ov} />
      <Importer onDone={text => { setMsg({ type: "ok", text }); reload(); }} />
      <Access ov={ov} users={users} onChange={reload} setMsg={setMsg} />
      {ov?.batches?.length > 0 && (
        <div className="card">
          <h2>Derniers imports</h2>
          <div className="table-scroll"><table className="table">
            <thead><tr><th>Date</th><th>Famille</th><th>Fichier</th><th className="num">Personnes</th><th>Par</th></tr></thead>
            <tbody>{ov.batches.map(b => <tr key={b.id}><td className="small">{fmt(b.createdAt)}</td><td>{b.slug}</td><td className="small">{b.filename || b.format}</td><td className="num">{b.total}</td><td className="small">{b.createdBy}</td></tr>)}</tbody>
          </table></div>
        </div>
      )}
    </div>
  );
}

function Families({ ov }) {
  return (
    <div className="card">
      <h2>Arbres {ov && <small>{ov.families.length}</small>}</h2>
      {!ov ? <p className="muted">Chargement…</p> : ov.families.length === 0 ? <p className="muted">Aucun arbre : importez le premier ci-dessous.</p> : (
        <div className="table-scroll"><table className="table">
          <thead><tr><th>Famille</th><th className="num">Personnes</th><th className="num">Masquées</th><th className="num">Noms latins auto</th><th></th></tr></thead>
          <tbody>{ov.families.map(f => (
            <tr key={f.id}>
              <td><strong>{f.nameLat || f.slug}</strong> <bdi dir="rtl" className="muted">{f.nameAr}</bdi><br /><span className="muted small">{f.slug}</span></td>
              <td className="num">{f.persons}</td><td className="num">{f.masked}</td><td className="num">{f.autoLatin}</td>
              <td><Link to={`/tree?f=${f.slug}`} className="link-btn">Voir l’arbre</Link></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}

function Importer({ onDone }) {
  const [fam, setFam] = useState({ slug: "gazzah", nameAr: "القزّاح", nameLat: "El Gazzah" });
  const [file, setFile] = useState(null);       // { name, format, content }
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const choose = e => {
    const f = e.target.files?.[0];
    setPreview(null); setError("");
    if (!f) return setFile(null);
    if (f.size > 7 * 1024 * 1024) return setError("Fichier trop volumineux (7 Mo maximum).");
    const reader = new FileReader();
    reader.onload = () => setFile({ name: f.name, format: /\.csv$/i.test(f.name) ? "csv" : "json", content: String(reader.result) });
    reader.readAsText(f, "utf-8");
  };

  const send = async commit => {
    setBusy(commit ? "commit" : "preview"); setError("");
    try {
      const d = await api("/api/admin/tree/import", { method: "POST", body: { ...fam, filename: file.name, format: file.format, content: file.content, commit } });
      setPreview(d.preview);
      if (commit) {
        onDone(`Import terminé : ${d.preview.total} personnes dans l’arbre « ${fam.nameLat || fam.slug} ».`);
        setFile(null); setPreview(null);
      }
    } catch (e) {
      setError(e.message + (e.data?.errors?.length ? " — " + e.data.errors.slice(0, 3).join(" ; ") : ""));
    }
    setBusy("");
  };

  return (
    <div className="card form">
      <h2>Importer un arbre</h2>
      <p className="muted small">
        Fichier <strong>JSON</strong> (format de l’arbre actuel : <code>id, nom, genre, id_pere, photourl, comments</code>) ou <strong>CSV</strong> exporté
        de SQL Server en UTF-8 (colonnes minimales : <code>id</code>, <code>nom</code> ou <code>prenom</code>, <code>id_pere</code> ; facultatif : <code>genre</code>,
        <code>prenom_lat</code>, <code>mere</code>, <code>naissance</code>, <code>deces</code>, <code>comments</code>). Réimporter met à jour les fiches existantes
        (même <code>id</code>) sans créer de doublons ; les fiches modifiées à la main ne sont pas écrasées.
      </p>
      <div className="row3">
        <label>Identifiant<input value={fam.slug} onChange={e => setFam({ ...fam, slug: e.target.value.toLowerCase() })} /></label>
        <label>Nom (arabe)<input dir="rtl" value={fam.nameAr} onChange={e => setFam({ ...fam, nameAr: e.target.value })} /></label>
        <label>Nom (latin)<input value={fam.nameLat} onChange={e => setFam({ ...fam, nameLat: e.target.value })} /></label>
      </div>
      <label>Fichier<input type="file" accept=".json,.csv,application/json,text/csv" onChange={choose} /></label>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button className="btn btn-ghost" disabled={!file || !!busy} onClick={() => send(false)}>{busy === "preview" ? "Analyse…" : "1. Analyser"}</button>
        <button className="btn btn-primary" disabled={!preview || !!busy} onClick={() => send(true)}>{busy === "commit" ? "Import…" : "2. Importer"}</button>
      </div>
      {preview && <Preview p={preview} />}
    </div>
  );
}

function Preview({ p }) {
  return (
    <div className="import-preview">
      <div className="kpis">
        <div className="kpi"><span className="kpi-value">{p.total}</span><span className="kpi-label">personnes</span></div>
        <div className="kpi"><span className="kpi-value">{p.newPersons}</span><span className="kpi-label">nouvelles</span></div>
        <div className="kpi"><span className="kpi-value">{p.updatedPersons}</span><span className="kpi-label">mises à jour</span></div>
        <div className="kpi"><span className="kpi-value">{p.presumedDeceased}</span><span className="kpi-label">présumées décédées</span></div>
        <div className="kpi"><span className="kpi-value">{p.maskedByDefault}</span><span className="kpi-label">masquées (vivantes ?)</span></div>
      </div>
      <ul className="small">
        <li>{p.men} hommes, {p.women} femmes, {p.total - p.men - p.women} genre non renseigné ; {p.withNotes} avec notes.</li>
        <li>{p.roots} racine(s) ; {p.orphans} personne(s) dont le père est absent{p.orphanSamples.length ? ` (ex. ${p.orphanSamples.join(", ")})` : ""}.</li>
        <li>{p.autoLatin} prénoms latins générés automatiquement (corrigeables sur chaque fiche). Exemples : {p.samples.map(s => `${s.ar} → ${s.lat}`).join(" · ")}</li>
        <li>Règle « présumé décédé » : au moins 4 générations de descendants, décès mentionné dans les notes ou date ancienne ; les autres sont masqués tant qu’ils ne sont pas marqués décédés ou consentants.</li>
      </ul>
      {p.errorCount > 0 && <div className="warn">{p.errorCount} avertissement(s) :<ul className="small">{p.errors.map((e, i) => <li key={i}>{e}</li>)}</ul></div>}
    </div>
  );
}

function Access({ ov, users, onChange, setMsg }) {
  const [form, setForm] = useState({ userId: "", familyId: "" });
  const families = ov?.families || [];
  const grant = async e => {
    e.preventDefault();
    try {
      await api("/api/admin/tree/access", { method: "POST", body: { userId: form.userId, familyId: Number(form.familyId || families[0]?.id) } });
      setMsg({ type: "ok", text: "Accès accordé." }); setForm({ userId: "", familyId: "" }); onChange();
    } catch (err) { setMsg({ type: "error", text: err.message }); }
  };
  const revoke = async g => {
    if (!confirm(`Retirer l’accès de ${g.email} à l’arbre ${g.familyLat || g.slug} ?`)) return;
    try { await api(`/api/admin/tree/access/${encodeURIComponent(g.userId)}/${g.familyId}`, { method: "DELETE" }); onChange(); }
    catch (err) { setMsg({ type: "error", text: err.message }); }
  };
  const members = users.filter(u => u.role !== "admin");

  return (
    <div className="card form">
      <h2>Accès des membres</h2>
      <p className="muted small">Un membre ne voit que l’arbre des familles auxquelles vous lui avez donné accès (l’administrateur voit tout). Les personnes vivantes restent masquées sauf consentement.</p>
      {families.length === 0 ? <p className="muted">Importez d’abord un arbre.</p> : (
        <form className="row3" onSubmit={grant}>
          <label>Membre<select required value={form.userId} onChange={e => setForm({ ...form, userId: e.target.value })}>
            <option value="">— choisir —</option>
            {members.map(u => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
          </select></label>
          <label>Famille<select value={form.familyId || families[0]?.id} onChange={e => setForm({ ...form, familyId: e.target.value })}>
            {families.map(f => <option key={f.id} value={f.id}>{f.nameLat || f.slug}</option>)}
          </select></label>
          <div className="actions" style={{ alignSelf: "end" }}><button className="btn btn-primary">Donner l’accès</button></div>
        </form>
      )}
      {ov?.grants?.length > 0 && (
        <div className="table-scroll"><table className="table">
          <thead><tr><th>Membre</th><th>Famille</th><th>Accordé</th><th></th></tr></thead>
          <tbody>{ov.grants.map(g => (
            <tr key={`${g.userId}-${g.familyId}`}>
              <td><strong>{g.name}</strong><br /><span className="muted small">{g.email}</span></td>
              <td>{g.familyLat || g.slug}</td>
              <td className="small">{fmt(g.grantedAt)} · {g.grantedBy}</td>
              <td><button className="link-btn danger" onClick={() => revoke(g)}>Retirer</button></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}
