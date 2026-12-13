import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import OutsidePersons from "./OutsidePersons.jsx";

const fmt = d => (d ? new Date(d).toLocaleString(locale(), { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

export default function TreeAdmin() {
  const { t } = useTranslation();
  const [ov, setOv] = useState(null);
  const [users, setUsers] = useState([]);
  const [msg, setMsg] = useState(null);
  const reload = () => Promise.all([api("/api/admin/tree/overview"), api("/api/admin/users")])
    .then(([o, u]) => { setOv(o); setUsers(u.users); }).catch(e => setMsg({ type: "error", text: e.message }));
  useEffect(() => { reload(); }, []);

  return (
    <div className="stack">
      {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}</div>}
      <Families ov={ov} onChange={reload} setMsg={setMsg} />
      <OutsidePersons onChanged={reload} />
      <p className="muted small">{t("Pour ajouter, modifier, déplacer ou supprimer une personne : ouvrez l’arbre, sélectionnez la personne et utilisez les boutons de sa fiche.")}</p>
      <Importer onDone={text => { setMsg({ type: "ok", text }); reload(); }} />
      <Access ov={ov} users={users} onChange={reload} setMsg={setMsg} />
      {ov?.batches?.length > 0 && (
        <div className="card">
          <h2>{t("Derniers imports")}</h2>
          <div className="table-scroll"><table className="table">
            <thead><tr><th>{t("Date")}</th><th>{t("Famille")}</th><th>{t("Fichier")}</th><th className="num">{t("Personnes")}</th><th>{t("Par")}</th></tr></thead>
            <tbody>{ov.batches.map(b => <tr key={b.id}><td className="small">{fmt(b.createdAt)}</td><td>{b.slug}</td><td className="small"><bdi>{b.filename || b.format}</bdi></td><td className="num">{b.total}</td><td className="small"><bdi>{b.createdBy}</bdi></td></tr>)}</tbody>
          </table></div>
        </div>
      )}
    </div>
  );
}

function Families({ ov, onChange, setMsg }) {
  const { t } = useTranslation();
  // V0.8.28: each tree is the tree of a family name (Arabic and Latin): editable, used to match the persons of that name
  const [edit, setEdit] = useState(null);
  const save = async e => {
    e.preventDefault();
    try { await api(`/api/admin/tree/families/${edit.slug}`, { method: "PATCH", body: { nameAr: edit.nameAr, nameLat: edit.nameLat } }); setEdit(null); onChange(); }
    catch (err) { setMsg({ type: "error", text: err.message }); }
  };
  return (
    <div className="card">
      <h2>{t("Arbres")} {ov && <small>{ov.families.length}</small>}</h2>
      {!ov ? <p className="muted">{t("Chargement…")}</p> : ov.families.length === 0 ? <p className="muted">{t("Aucun arbre : importez le premier ci-dessous.")}</p> : (
        <div className="table-scroll"><table className="table">
          <thead><tr><th>{t("Famille")}</th><th className="num">{t("Personnes")}</th><th className="num">{t("Masquées aux membres")}</th><th className="num">{t("Noms latins auto")}</th><th></th></tr></thead>
          <tbody>{ov.families.map(f => (
            <tr key={f.id}>
              <td>{edit?.slug === f.slug
                ? <form className="fam-name" onSubmit={save}>
                    <input dir="ltr" value={edit.nameLat || ""} onChange={e => setEdit({ ...edit, nameLat: e.target.value })} placeholder={t("Nom (latin)")} aria-label={t("Nom (latin)")} />
                    <input dir="rtl" value={edit.nameAr || ""} onChange={e => setEdit({ ...edit, nameAr: e.target.value })} placeholder={t("Nom (arabe)")} aria-label={t("Nom (arabe)")} />
                    <button className="btn btn-primary btn-sm">{t("Enregistrer")}</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEdit(null)}>{t("Annuler")}</button>
                  </form>
                : <><strong>{f.nameLat || f.slug}</strong> <bdi dir="rtl" className="muted">{f.nameAr}</bdi>{" "}
                    <button type="button" className="link-btn small" onClick={() => setEdit({ slug: f.slug, nameAr: f.nameAr, nameLat: f.nameLat })} title={t("Modifier le nom de famille de l’arbre")} aria-label={t("Modifier le nom de famille de l’arbre")}>✎</button>
                    <br /><span className="muted small">{f.slug}</span></>}</td>
              <td className="num">{f.persons}</td><td className="num">{f.masked}</td><td className="num">{f.autoLatin}</td>
              <td><Link to={`/tree?f=${f.slug}`} className="link-btn">{t("Voir l’arbre")}</Link></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}

function Importer({ onDone }) {
  const { t } = useTranslation();
  const [fam, setFam] = useState({ slug: "gazzah", nameAr: "القزّاح", nameLat: "El Gazzah" });
  const [file, setFile] = useState(null);       // { name, format, content }
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [rootOnly, setRootOnly] = useState(true);

  const choose = e => {
    const f = e.target.files?.[0];
    setPreview(null); setError("");
    if (!f) return setFile(null);
    if (f.size > 7 * 1024 * 1024) return setError(t("Fichier trop volumineux (7 Mo maximum)."));
    const reader = new FileReader();
    reader.onload = () => setFile({ name: f.name, format: /\.csv$/i.test(f.name) ? "csv" : "json", content: String(reader.result) });
    reader.readAsText(f, "utf-8");
  };

  const send = async commit => {
    setBusy(commit ? "commit" : "preview"); setError("");
    try {
      const d = await api("/api/admin/tree/import", { method: "POST", body: { ...fam, filename: file.name, format: file.format, content: file.content, commit, rootOnly } });
      setPreview(d.preview);
      if (commit) {
        onDone(t("Import terminé : {{n}} personnes dans l’arbre « {{name}} ».", { n: d.preview.total, name: fam.nameLat || fam.slug }));
        setFile(null); setPreview(null);
      }
    } catch (e) {
      setError(e.message + (e.data?.errors?.length ? " — " + e.data.errors.slice(0, 3).join(" ; ") : ""));
    }
    setBusy("");
  };

  return (
    <div className="card form">
      <h2>{t("Importer un arbre")}</h2>
      <p className="muted small">
        {t("Fichier JSON (format de l’arbre actuel : id, nom, genre, id_pere, photourl, comments) ou CSV exporté de SQL Server en UTF-8 (colonnes minimales : id, nom ou prenom, id_pere ; facultatif : genre, prenom_lat, mere, naissance, deces, comments). Réimporter met à jour les fiches existantes (même id) sans créer de doublons ; les fiches modifiées à la main ne sont pas écrasées.")}
      </p>
      <div className="row3">
        <label>{t("Identifiant")}<input dir="ltr" value={fam.slug} onChange={e => setFam({ ...fam, slug: e.target.value.toLowerCase() })} /></label>
        <label>{t("Nom (arabe)")}<input dir="rtl" value={fam.nameAr} onChange={e => setFam({ ...fam, nameAr: e.target.value })} /></label>
        <label>{t("Nom (latin)")}<input dir="ltr" value={fam.nameLat} onChange={e => setFam({ ...fam, nameLat: e.target.value })} /></label>
      </div>
      <label>{t("Fichier")}<input type="file" accept=".json,.csv,application/json,text/csv" onChange={choose} /></label>
      <label className="check">
        <input type="checkbox" checked={rootOnly} onChange={e => { setRootOnly(e.target.checked); setPreview(null); }} />
        {t("Seulement la racine et ses descendants (comme le site public msaken)")}
      </label>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button className="btn btn-ghost" disabled={!file || !!busy} onClick={() => send(false)}>{busy === "preview" ? t("Analyse…") : t("1. Analyser")}</button>
        <button className="btn btn-primary" disabled={!preview || !!busy} onClick={() => send(true)}>{busy === "commit" ? t("Import…") : t("2. Importer")}</button>
      </div>
      {preview && <Preview p={preview} />}
    </div>
  );
}

function Preview({ p }) {
  const { t } = useTranslation();
  return (
    <div className="import-preview">
      <div className="kpis">
        <div className="kpi"><span className="kpi-value">{p.total}</span><span className="kpi-label">{t("personnes")}</span></div>
        <div className="kpi"><span className="kpi-value">{p.newPersons}</span><span className="kpi-label">{t("nouvelles")}</span></div>
        <div className="kpi"><span className="kpi-value">{p.updatedPersons}</span><span className="kpi-label">{t("mises à jour")}</span></div>
        <div className="kpi"><span className="kpi-value">{p.presumedDeceased}</span><span className="kpi-label">{t("présumées décédées")}</span></div>
        <div className="kpi"><span className="kpi-value">{p.maskedByDefault}</span><span className="kpi-label">{t("présumées vivantes")}</span></div>
      </div>
      <ul className="small">
        <li>{t("{{men}} hommes, {{women}} femmes, {{other}} genre non renseigné ; {{notes}} avec notes.", { men: p.men, women: p.women, other: p.total - p.men - p.women, notes: p.withNotes })}</li>
        <li>{t("{{roots}} racine(s) ; {{orphans}} personne(s) dont le père est absent", { roots: p.roots, orphans: p.orphans })}{p.orphanSamples.length ? ` (${t("ex.")} ${p.orphanSamples.join(", ")})` : ""}.</li>
        {p.excluded > 0 && <li>{t("{{n}} personne(s) écartée(s) car hors de la racine (non affichées sur le site public)", { n: p.excluded })} ({t("ex.")} {p.excludedSamples.join(", ")}).</li>}
        <li>{t("{{n}} prénoms latins générés automatiquement (corrigeables sur chaque fiche). Exemples :", { n: p.autoLatin })} <bdi>{p.samples.map(s => `${s.ar} → ${s.lat}`).join(" · ")}</bdi></li>
        <li>{t("Règle « présumé décédé » : au moins 4 générations de descendants, décès mentionné dans les notes ou date ancienne. Les membres rattachés voient tout l’arbre, sauf les personnes que vous masquez (fiche → Modifier → « Masquer cette personne aux membres »).")}</li>
      </ul>
      {p.errorCount > 0 && <div className="warn">{t("{{n}} avertissement(s) :", { n: p.errorCount })}<ul className="small">{p.errors.map((e, i) => <li key={i}>{e}</li>)}</ul></div>}
    </div>
  );
}

function Access({ ov, users, onChange, setMsg }) {
  const { t } = useTranslation();
  const [form, setForm] = useState({ userId: "", familyId: "" });
  const families = ov?.families || [];
  const grant = async e => {
    e.preventDefault();
    try {
      await api("/api/admin/tree/access", { method: "POST", body: { userId: form.userId, familyId: Number(form.familyId || families[0]?.id) } });
      setMsg({ type: "ok", text: t("Accès accordé.") }); setForm({ userId: "", familyId: "" }); onChange();
    } catch (err) { setMsg({ type: "error", text: err.message }); }
  };
  const revoke = async g => {
    if (!confirm(t("Retirer l’accès de {{email}} à l’arbre {{family}} ?", { email: g.email, family: g.familyLat || g.slug }))) return;
    try { await api(`/api/admin/tree/access/${encodeURIComponent(g.userId)}/${g.familyId}`, { method: "DELETE" }); onChange(); }
    catch (err) { setMsg({ type: "error", text: err.message }); }
  };
  const members = users.filter(u => u.role !== "admin");

  return (
    <div className="card form">
      <h2>{t("Accès des membres")}</h2>
      <p className="muted small">{t("Un membre ne voit que l’arbre des familles auxquelles vous lui avez donné accès (l’administrateur voit tout), et seulement s’il est rattaché à une personne de l’arbre (Demandes d’inscription). Il voit l’arbre en entier, en lecture seule, sauf les personnes masquées aux membres.")}</p>
      {families.length === 0 ? <p className="muted">{t("Importez d’abord un arbre.")}</p> : (
        <form className="row3" onSubmit={grant}>
          <label>{t("Membre")}<select required value={form.userId} onChange={e => setForm({ ...form, userId: e.target.value })}>
            <option value="">{t("— choisir —")}</option>
            {members.map(u => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
          </select></label>
          <label>{t("Famille")}<select value={form.familyId || families[0]?.id} onChange={e => setForm({ ...form, familyId: e.target.value })}>
            {families.map(f => <option key={f.id} value={f.id}>{f.nameLat || f.slug}</option>)}
          </select></label>
          <div className="actions" style={{ alignSelf: "end" }}><button className="btn btn-primary">{t("Donner l’accès")}</button></div>
        </form>
      )}
      {ov?.grants?.length > 0 && (
        <div className="table-scroll"><table className="table">
          <thead><tr><th>{t("Membre")}</th><th>{t("Famille")}</th><th>{t("Accordé")}</th><th></th></tr></thead>
          <tbody>{ov.grants.map(g => (
            <tr key={`${g.userId}-${g.familyId}`}>
              <td><strong>{g.name}</strong><br /><bdi className="muted small">{g.email}</bdi></td>
              <td>{g.familyLat || g.slug}</td>
              <td className="small">{fmt(g.grantedAt)} · <bdi>{g.grantedBy}</bdi></td>
              <td><button className="link-btn danger" onClick={() => revoke(g)}>{t("Retirer")}</button></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  );
}
