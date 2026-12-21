import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { moveTreeState } from "../../lib/viewstate.js";
import OutsidePersons from "./OutsidePersons.jsx";
import LibPick from "./LibPick.jsx";
import { famLabel } from "../../lib/treeLabel.js";
import { BackupCell, RestoreCard, useBackupStatus } from "./TreeBackup.jsx";

const fmt = d => (d ? new Date(d).toLocaleString(locale(), { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");

export default function TreeAdmin() {
  const { t } = useTranslation();
  const [ov, setOv] = useState(null);
  const [users, setUsers] = useState([]);
  const [msg, setMsg] = useState(null);
  const [outsideN, setOutsideN] = useState(0);      // V0.8.30: « Personnes hors arbre » reloaded after a tree is deleted
  const reload = () => Promise.all([api("/api/admin/tree/overview"), api("/api/admin/users")])
    .then(([o, u]) => { setOv(o); setUsers(u.users); }).catch(e => setMsg({ type: "error", text: e.message }));
  useEffect(() => { reload(); }, []);
  const [bk, reloadBk] = useBackupStatus();     // V0.8.96: source and last JSON backup of each tree

  return (
    <div className="stack">
      {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}{msg.slug && <> <Link to={`/tree?f=${msg.slug}`}>{t("Ouvrir l’arbre")}</Link></>}</div>}
      <Families ov={ov} bk={bk} onBackup={reloadBk} onChange={reload} setMsg={setMsg} onDeleted={() => { reload(); setOutsideN(n => n + 1); }} />
      <OutsidePersons key={outsideN} onChanged={reload} />
      <p className="muted small">{t("Pour ajouter, modifier, déplacer ou supprimer une personne : ouvrez l’arbre, sélectionnez la personne et utilisez les boutons de sa fiche.")}</p>
      <Importer onDone={text => { setMsg({ type: "ok", text }); reload(); }} />
      <RestoreCard kind="family" onDone={() => { reload(); reloadBk(); }} />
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

function Families({ ov, bk, onBackup, onChange, setMsg, onDeleted }) {
  const { t } = useTranslation();
  // V0.8.28: each tree is the tree of a family name (Arabic and Latin): editable, used to match the persons of that name.
  // V0.8.30: its identifier (the ?f= of the address) too — the former one keeps working; and a tree can be deleted
  // without its persons.
  const [edit, setEdit] = useState(null);         // { from, slug, nameAr, nameLat, place: {id,label}|null, tribe: {id,label}|null }
  const [del, setDel] = useState(null);           // { slug, name, impact, typed, busy }
  const [mk, setMk] = useState(null);             // V0.8.67 new empty tree: { nameAr, nameLat, slug, check, latTouched, slugTouched }
  const save = async e => {
    e.preventDefault();
    try {
      let slug = edit.from;
      const to = edit.slug.trim().toLowerCase();
      if (to !== edit.from) {
        const r = await api(`/api/admin/tree/families/${encodeURIComponent(edit.from)}/rename`, { method: "POST", body: { slug: to } });
        moveTreeState(r.from, r.slug);
        slug = r.slug;
      }
      const body = { nameAr: edit.nameAr, nameLat: edit.nameLat, placeId: edit.place?.id ?? null, tribeId: edit.tribe?.id ?? null };
      try { await api(`/api/admin/tree/families/${encodeURIComponent(slug)}`, { method: "PATCH", body }); }
      catch (err) {
        // V0.8.39 same name, place and tribe as another tree: usually the same family (a tree to merge)
        if (err.status !== 409 || !confirm(`${err.message}${err.data?.duplicate ? ` (?f=${err.data.duplicate})` : ""}.\n${t("Enregistrer quand même ?")}`)) throw err;
        await api(`/api/admin/tree/families/${encodeURIComponent(slug)}`, { method: "PATCH", body: { ...body, force: true } });
      }
      if (slug !== edit.from) setMsg({ type: "ok", text: t("Arbre renommé : son adresse est maintenant « ?f={{slug}} » ; les anciens liens restent valables.", { slug }) });
      setEdit(null); onChange();
    } catch (err) { setMsg({ type: "error", text: err.message }); }
  };
  const askDelete = async f => {
    setEdit(null);
    try { setDel({ slug: f.slug, name: f.nameLat || f.nameAr || f.slug, impact: await api(`/api/admin/tree/families/${encodeURIComponent(f.slug)}/impact`), typed: "" }); }
    catch (err) { setMsg({ type: "error", text: err.message }); }
  };
  const doDelete = async () => {
    setDel({ ...del, busy: true });
    try {
      const r = await api(`/api/admin/tree/families/${encodeURIComponent(del.slug)}?confirm=${encodeURIComponent(del.typed)}`, { method: "DELETE" });
      setMsg({ type: "ok", text: t("Arbre « {{name}} » supprimé : ses {{n}} personne(s) sont gardées ({{only}} désormais hors arbre).", { name: del.name, n: r.persons, only: r.only }) });
      setDel(null); onDeleted();
    } catch (err) { setMsg({ type: "error", text: err.message }); setDel({ ...del, busy: false }); }
  };
  const im = del?.impact;
  // V0.8.67: the Latin name and the identifier proposed from the names typed (until written by hand); same / close names shown
  useEffect(() => {
    if (!mk) return;
    const h = setTimeout(() => {
      api(`/api/admin/tree/families/new-check?${new URLSearchParams({ nameAr: mk.nameAr, nameLat: mk.latTouched ? mk.nameLat : "", slug: mk.slugTouched ? mk.slug : "" })}`)
        .then(c => setMk(o => o && ({ ...o, check: c, nameLat: o.latTouched ? o.nameLat : c.nameLat, slug: o.slugTouched ? o.slug : c.slug }))).catch(() => {});
    }, 350);
    return () => clearTimeout(h);
  }, [mk?.nameAr, mk?.latTouched && mk?.nameLat, mk?.slugTouched && mk?.slug]);
  const create = async e => {
    e.preventDefault();
    try {
      const r = await api("/api/admin/tree/families", { method: "POST", body: { nameAr: mk.nameAr, nameLat: mk.nameLat, slug: mk.slug.trim().toLowerCase() } });
      setMk(null); setMsg({ type: "ok", text: t("Arbre « {{name}} » créé, vide : ajoutez-y des personnes depuis l’arbre ou depuis Population.", { name: mk.nameLat || mk.nameAr }), slug: r.slug }); onChange();
    } catch (err) { setMsg({ type: "error", text: err.message }); }
  };
  const twin = mk?.check?.similar.find(x => x.level === "exact");
  return (
    <div className="card">
      <h2>{t("Arbres")} {ov && <small>{ov.families.length}</small>}
        {!mk && <button type="button" className="btn btn-ghost btn-sm fam-new-btn" onClick={() => { setEdit(null); setDel(null); setMk({ nameAr: "", nameLat: "", slug: "" }); }}>➕ {t("Nouvel arbre")}</button>}</h2>
      {mk && (
        <form className="fam-new" onSubmit={create} aria-label={t("Nouvel arbre")}>
          <h3>➕ {t("Nouvel arbre (vide)")}</h3>
          <input className="search" dir="rtl" value={mk.nameAr} onChange={e => setMk({ ...mk, nameAr: e.target.value })} placeholder={t("Nom (arabe)")} aria-label={t("Nom (arabe)")} maxLength={100} autoFocus />
          <input className="search" dir="ltr" value={mk.nameLat} onChange={e => setMk({ ...mk, nameLat: e.target.value, latTouched: true })} placeholder={t("Nom (latin)")} aria-label={t("Nom (latin)")} maxLength={100} />
          <label className="fam-slug small muted">{t("Identifiant (adresse)")} <span dir="ltr">?f=</span>
            <input className="search" dir="ltr" value={mk.slug} maxLength={41} onChange={e => setMk({ ...mk, slug: e.target.value, slugTouched: true })} aria-label={t("Identifiant (adresse)")} pattern="[a-z0-9][a-z0-9-]{1,40}" title={t("Lettres minuscules sans accents, chiffres et tirets")} required /></label>
          {mk.check?.slugTaken && <p className="small error">{t("Un autre arbre porte déjà cet identifiant")}</p>}
          {mk.check?.similar.length > 0 && (
            <p className={twin ? "small error" : "small pop-maybe"}>⚠ {twin ? t("Un arbre de ce nom existe déjà : choisissez-le.") : t("Un arbre au nom approchant existe déjà :")}{" "}
              {mk.check.similar.map(x => <Link key={x.slug} to={`/tree?f=${x.slug}`} className="link-btn">{x.nameLat || x.nameAr || x.slug} ({x.persons})</Link>)}</p>
          )}
          <div className="actions">
            <button className="btn btn-primary btn-sm" disabled={!(mk.nameAr.trim() || mk.nameLat.trim()) || !mk.slug || twin || mk.check?.slugTaken}>{t("Créer l’arbre")}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMk(null)}>{t("Annuler")}</button>
          </div>
        </form>
      )}
      {!ov ? <p className="muted">{t("Chargement…")}</p> : ov.families.length === 0 ? <p className="muted">{t("Aucun arbre : importez le premier ci-dessous.")}</p> : (
        <div className="table-scroll"><table className="table">
          <thead><tr><th>{t("Famille")}</th><th>{t("Ville / village")}</th><th>{t("Tribu")}</th><th className="num">{t("Personnes")}</th><th className="num">{t("Masquées aux membres")}</th><th className="num">{t("Noms latins auto")}</th><th className="num" title={t("Personnes seules dans cet arbre : sans père, sans enfant ni conjoint dans cet arbre")}>{t("Non rattachées")}</th><th></th></tr></thead>
          <tbody>{ov.families.map(f => (
            <tr key={f.id}>
              <td>{edit?.from === f.slug
                ? <form className="fam-name" onSubmit={save}>
                    <input className="search" dir="ltr" value={edit.nameLat || ""} onChange={e => setEdit({ ...edit, nameLat: e.target.value })} placeholder={t("Nom (latin)")} aria-label={t("Nom (latin)")} />
                    <input className="search" dir="rtl" value={edit.nameAr || ""} onChange={e => setEdit({ ...edit, nameAr: e.target.value })} placeholder={t("Nom (arabe)")} aria-label={t("Nom (arabe)")} />
                    <label className="fam-slug small muted">{t("Identifiant (adresse)")} <span dir="ltr">?f=</span>
                      <input className="search" dir="ltr" value={edit.slug} maxLength={41} onChange={e => setEdit({ ...edit, slug: e.target.value })} aria-label={t("Identifiant (adresse)")} pattern="[a-z0-9][a-z0-9-]{1,40}" title={t("Lettres minuscules sans accents, chiffres et tirets")} /></label>
                    {edit.slug.trim().toLowerCase() !== edit.from && <span className="muted small fam-slug-note">{t("L’adresse de l’arbre change ; les anciens liens, vues et liens de partage restent valables.")}</span>}
                    <LibPick kind="place" label={t("Ville / village")} value={edit.place} onChange={place => setEdit(o => ({ ...o, place }))} />
                    <LibPick kind="tribe" label={t("Tribu (ksar, ‘arch…)")} value={edit.tribe} onChange={tribe => setEdit(o => ({ ...o, tribe }))} />
                    <button className="btn btn-primary btn-sm">{t("Enregistrer")}</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEdit(null)}>{t("Annuler")}</button>
                  </form>
                : <><strong>{f.nameLat || f.slug}</strong> <bdi dir="rtl" className="muted">{f.nameAr}</bdi>{" "}
                    <button type="button" className="link-btn small" onClick={() => { setDel(null); setEdit({ from: f.slug, slug: f.slug, nameAr: f.nameAr, nameLat: f.nameLat,
                      place: f.placeId ? { id: f.placeId, label: f.placeLat || f.placeAr } : null, tribe: f.tribeId ? { id: f.tribeId, label: f.tribeLat || f.tribeAr } : null }); }} title={t("Modifier le nom de famille ou l’identifiant de l’arbre")} aria-label={t("Modifier le nom de famille ou l’identifiant de l’arbre")}>✎</button>
                    <br /><span className="muted small" dir="ltr">{f.slug}</span></>}</td>
              <td>{f.placeId ? <Link to={`/library?id=${f.placeId}#places`}><bdi>{f.placeLat || f.placeAr}</bdi></Link> : <span className="muted">—</span>}</td>
              <td>{f.tribeId ? <Link to={`/library?id=${f.tribeId}#tribes`}><bdi>{f.tribeLat || f.tribeAr}</bdi></Link> : <span className="muted">—</span>}</td>
              <td className="num">{f.persons}</td><td className="num">{f.masked}</td><td className="num">{f.autoLatin}</td><td className="num">{f.loose ? <span className="warn-num">{f.loose}</span> : 0}</td>
              <td className="fam-actions"><Link to={`/tree?f=${f.slug}`} className="link-btn">{t("Voir l’arbre")}</Link>
                <button type="button" className="link-btn danger small" onClick={() => askDelete(f)}>{t("Supprimer")}</button>
                <BackupCell kind="family" id={f.id} slug={f.slug} status={bk} onSaved={onBackup} /></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {del && (
        <div className="fam-delete" role="alertdialog" aria-label={t("Supprimer l’arbre « {{name}} »", { name: del.name })}>
          <h3>{t("Supprimer l’arbre « {{name}} »", { name: del.name })}</h3>
          <p>{t("Les personnes ne sont pas supprimées : {{n}} personne(s) quittent cet arbre, dont {{only}} qui ne sont dans aucun autre arbre (elles apparaîtront dans « Personnes hors arbre »).", { n: im.persons, only: im.only })}</p>
          <p className="small">{t("Disparaissent avec l’arbre :")}</p>
          <ul className="small">
            <li>{t("accès de {{n}} membre(s) à cet arbre", { n: im.members })}</li>
            <li>{t("{{n}} vue(s) enregistrée(s) et {{s}} lien(s) de partage de cet arbre", { n: im.views, s: im.shares })}</li>
            <li>{t("{{n}} proposition(s) de modification (historique compris)", { n: im.proposals })}</li>
            <li>{t("{{n}} lien(s) d’histoires vers cet arbre", { n: im.stories })}</li>
          </ul>
          {im.signups > 0 && <p className="small muted">{t("{{n}} demande(s) d’inscription gardent leur contenu, sans arbre choisi.", { n: im.signups })}</p>}
          <label className="small">{t("Pour confirmer, tapez l’identifiant de l’arbre : {{slug}}", { slug: del.slug })}
            <input className="search" dir="ltr" value={del.typed} onChange={e => setDel({ ...del, typed: e.target.value })} autoFocus /></label>
          <div className="actions">
            <button type="button" className="btn btn-sm danger-solid" disabled={del.busy || del.typed !== del.slug} onClick={doDelete}>{t("Supprimer l’arbre")}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDel(null)}>{t("Annuler")}</button>
          </div>
        </div>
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
            {families.map(f => <option key={f.id} value={f.id}>{famLabel(f)}</option>)}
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

