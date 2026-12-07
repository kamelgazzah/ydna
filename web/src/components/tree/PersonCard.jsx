import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { lineage, nameOf, searchKey } from "../../lib/tree.js";
import { locale } from "../../i18n/index.js";

const LIVING = { unknown: "Inconnu (masqué)", living: "Vivant", deceased: "Décédé" };

export default function PersonCard({ p, t, admin, script, slug, onSelect, onSaved, onCreated, onDeleted, onReordered }) {
  const { t: tt } = useTranslation();     // "t" is the tree here
  const [mode, setMode] = useState(null);   // null | edit | child | sibling | father | history
  useEffect(() => setMode(null), [p.id]);
  const father = p.fatherId != null ? t.byId.get(p.fatherId) : null;
  const kids = t.children.get(p.id) || [];
  const scr = script === "ar" ? "ar" : "lat";

  if (p.masked) {
    return (
      <div className="card person-card">
        <h2>👤 {tt("Personne vivante")}</h2>
        <p className="muted small">{tt("Les informations des personnes vivantes ne sont affichées qu’avec leur consentement.")}</p>
        {father && <p>{tt("Père")} : <PersonLink p={father} script={scr} onSelect={onSelect} /></p>}
        {kids.length > 0 && <p className="muted small">{tt("{{n}} enfant(s)", { n: kids.length })}</p>}
      </div>
    );
  }

  const shared = admin && (p.families || []).length > 1;
  const create = async (body, label) => {
    const d = await api(`/api/admin/tree/families/${encodeURIComponent(slug)}/persons`, { method: "POST", body });
    onCreated(d.person, label);
    setMode(null);
  };

  return (
    <div className="card person-card">
      <h2>
        {(script !== "lat") && <bdi dir="rtl" className="n-ar big">{p.nameAr}</bdi>}
        {script !== "ar" && <bdi dir="ltr" className="n-lat big"> {p.nameLat}{admin && p.nameLatAuto && <small className="muted" title={tt("Translittération automatique")}> ≈</small>}</bdi>}
      </h2>
      {script !== "lat" && <p className="lineage" dir="rtl"><bdi>{lineage(t.byId, p, "ar", 8)}</bdi></p>}
      {script !== "ar" && <p className="lineage" dir="ltr">{lineage(t.byId, p, "lat", 8)}</p>}

      {shared && <p className="warn small">{tt("Ancêtre commun à plusieurs arbres ({{list}}) : toute modification apparaît dans chacun.", { list: p.families.join(", ") })}</p>}

      <dl className="kv">
        <dt>{tt("Genre")}</dt><dd>{p.gender === "F" ? tt("Femme") : p.gender === "M" ? tt("Homme") : "—"}</dd>
        {father && <><dt>{tt("Père")}</dt><dd><PersonLink p={father} script={scr} onSelect={onSelect} /></dd></>}
        {(p.motherAr || p.motherLat) && <><dt>{tt("Mère")}</dt><dd><bdi dir="rtl">{p.motherAr}</bdi> <bdi>{p.motherLat}</bdi></dd></>}
        {(p.birthYear || p.deathYear) && <><dt>{tt("Années")}</dt><dd dir="ltr">{p.birthYear || "?"} – {p.deathYear || (p.living === "deceased" ? "?" : "")}</dd></>}
        {kids.length > 0 && <><dt>{tt("Enfants ({{n}})", { n: kids.length })}</dt><dd className="kids">{kids.map(k => <PersonLink key={k.id} p={k} script={scr} onSelect={onSelect} />)}</dd></>}
        {p.notes && <><dt>{tt("Notes")}</dt><dd><bdi dir="auto" className="notes">{p.notes}</bdi></dd></>}
        {admin && <><dt>{tt("Statut")}</dt><dd>{tt(LIVING[p.living])}{p.livingSource === "import" ? ` ${tt("(présumé à l’import)")}` : ""}{p.consent ? ` · ${tt("consentement donné")}` : ""}</dd></>}
        {admin && p.legacyId != null && <><dt>{tt("Id d’origine")}</dt><dd className="small">{p.legacyId}</dd></>}
      </dl>

      {admin && father && <SiblingOrder p={p} father={father} siblings={t.children.get(father.id) || []} script={scr} onReordered={onReordered} />}
      {admin && !mode && (
        <div className="actions wrap">
          <button className="btn btn-ghost btn-sm" onClick={() => setMode("edit")}>{tt("Modifier")}</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setMode("child")}>{tt("+ Enfant")}</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setMode("sibling")}>{tt("+ Frère / sœur")}</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setMode("father")}>{tt("Changer le père")}</button>
          <DeceasedUp p={p} onSaved={onSaved} />
          <button className="btn btn-ghost btn-sm" onClick={() => setMode("history")}>{tt("Historique")}</button>
          <DeletePerson p={p} kids={kids.length} onDeleted={onDeleted} />
        </div>
      )}
      {admin && mode === "edit" && <PersonForm p={p} onCancel={() => setMode(null)}
        onSubmit={async body => { const d = await api(`/api/admin/tree/persons/${p.id}`, { method: "PATCH", body }); onSaved(d.person); setMode(null); }} />}
      {admin && mode === "child" && <PersonForm title={tt("Nouvel enfant de {{name}}", { name: nameOf(p, scr) })} onCancel={() => setMode(null)}
        onSubmit={body => create({ ...body, fatherId: p.id }, "child")} />}
      {admin && mode === "sibling" && <PersonForm title={father ? tt("Nouveau frère ou sœur (enfant de {{name}})", { name: nameOf(father, scr) }) : tt("Nouvelle personne sans père (racine)")}
        onCancel={() => setMode(null)} onSubmit={body => create({ ...body, fatherId: p.fatherId ?? null }, "sibling")} />}
      {admin && mode === "father" && <FatherPicker p={p} t={t} script={scr} onCancel={() => setMode(null)}
        onSubmit={async fatherId => { const d = await api(`/api/admin/tree/persons/${p.id}`, { method: "PATCH", body: { fatherId } }); onSaved(d.person, true); setMode(null); }} />}
      {admin && mode === "history" && <History p={p} onClose={() => setMode(null)} />}
    </div>
  );
}

// V0.5.5: move a person before / after his brother or sister (children of the same father); every view follows
function SiblingOrder({ p, father, siblings, script, onReordered }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const i = siblings.findIndex(s => s.id === p.id), n = siblings.length;
  if (n < 2 || i < 0) return null;
  const move = async direction => {
    setBusy(true);
    try { const d = await api(`/api/admin/tree/persons/${p.id}/order`, { method: "POST", body: { direction } }); onReordered(d.order); }
    catch (e) { alert(e.message); }
    setBusy(false);
  };
  return (
    <div className="sib-order">
      <span className="small">{t("Position {{i}} sur {{n}} enfants de {{name}}", { i: i + 1, n, name: nameOf(father, script) })}</span>
      <button className="btn btn-ghost btn-sm" disabled={busy || i === 0} onClick={() => move(-1)} title={t("Placer avant le frère ou la sœur précédent")}>↑ {t("Avant")}</button>
      <button className="btn btn-ghost btn-sm" disabled={busy || i === n - 1} onClick={() => move(1)} title={t("Placer après le frère ou la sœur suivant")}>↓ {t("Après")}</button>
    </div>
  );
}

function DeceasedUp({ p, onSaved }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (!confirm(t("Marquer cette personne et tous ses ascendants comme décédés ? Ils deviendront visibles pour les membres de la famille."))) return;
    setBusy(true);
    try {
      const d = await api(`/api/admin/tree/persons/${p.id}/deceased-up`, { method: "POST" });
      for (const id of d.updated) onSaved({ id, living: "deceased", livingSource: "admin" });
      alert(t("{{n}} personne(s) marquée(s) décédée(s).", { n: d.updated.length }));
    } catch (e) { alert(e.message); }
    setBusy(false);
  };
  return <button className="btn btn-ghost btn-sm" disabled={busy} onClick={run}>{t("Décédé + ascendants")}</button>;
}

function DeletePerson({ p, kids, onDeleted }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (!confirm(t("Supprimer définitivement {{name}} de l’arbre ? La fiche reste consultable dans le journal des modifications.", { name: p.nameLat || p.nameAr }))) return;
    setBusy(true);
    try { await api(`/api/admin/tree/persons/${p.id}`, { method: "DELETE" }); onDeleted(p); }
    catch (e) { alert(e.message); setBusy(false); }
  };
  return (
    <button className="btn btn-ghost btn-sm danger" disabled={busy || kids > 0} onClick={run}
            title={kids ? t("Cette personne a des enfants : rattachez-les d’abord à un autre père") : undefined}>{t("Supprimer")}</button>
  );
}

function PersonLink({ p, script, onSelect }) {
  return <button className="link-btn" onClick={() => onSelect(p)}><bdi dir="auto">{nameOf(p, script)}</bdi></button>;
}

/** Edit (p given) or create (p undefined) a person. onSubmit(body) may throw: the message is shown. */
function PersonForm({ p, title, onCancel, onSubmit }) {
  const { t } = useTranslation();
  const [f, setF] = useState(p ? {
    nameAr: p.nameAr || "", nameLat: p.nameLatAuto ? "" : p.nameLat || "", gender: p.gender || "",
    living: p.living, consent: !!p.consent, birthYear: p.birthYear || "", deathYear: p.deathYear || "",
    motherAr: p.motherAr || "", motherLat: p.motherLat || "", notes: p.notes || "",
  } : { nameAr: "", nameLat: "", gender: "M", living: "unknown", consent: false, birthYear: "", deathYear: "", motherAr: "", motherLat: "", notes: "" });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });

  const save = async e => {
    e.preventDefault();
    setBusy(true); setMsg("");
    try { await onSubmit(f); } catch (err) { setMsg(err.message); setBusy(false); }
  };

  return (
    <form className="form person-edit" onSubmit={save}>
      {title && <h3><bdi>{title}</bdi></h3>}
      <div className="row2">
        <label>{t("Prénom (arabe)")}<input dir="rtl" required value={f.nameAr} onChange={set("nameAr")} autoFocus={!p} /></label>
        <label>{t("Prénom (latin)")}<input dir="ltr" value={f.nameLat} placeholder={p ? t("Auto : {{name}}", { name: p.nameLat || "" }) : t("Auto")} onChange={set("nameLat")} /></label>
      </div>
      <div className="row3">
        <label>{t("Genre")}<select value={f.gender} onChange={set("gender")}><option value="">—</option><option value="M">{t("Homme")}</option><option value="F">{t("Femme")}</option></select></label>
        <label>{t("Statut")}<select value={f.living} onChange={set("living")}>{Object.entries(LIVING).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></label>
        <label className="check"><input type="checkbox" checked={f.consent} onChange={set("consent")} /> {t("Consentement (vivant affiché)")}</label>
      </div>
      <div className="row2">
        <label>{t("Année de naissance")}<input inputMode="numeric" dir="ltr" value={f.birthYear} onChange={set("birthYear")} /></label>
        <label>{t("Année de décès")}<input inputMode="numeric" dir="ltr" value={f.deathYear} onChange={set("deathYear")} /></label>
      </div>
      <div className="row2">
        <label>{t("Mère (arabe)")}<input dir="rtl" value={f.motherAr} onChange={set("motherAr")} /></label>
        <label>{t("Mère (latin)")}<input dir="ltr" value={f.motherLat} onChange={set("motherLat")} /></label>
      </div>
      <label>{t("Notes")}<textarea rows={3} dir="auto" maxLength={2000} value={f.notes} onChange={set("notes")} /></label>
      <p className="muted small">{t("Laisser « Prénom (latin) » vide pour la translittération automatique. Une fiche modifiée n’est plus écrasée par les imports.")}</p>
      {msg && <p className="error">{msg}</p>}
      <div className="actions">
        <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? "…" : p ? t("Enregistrer") : t("Ajouter")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Annuler")}</button>
      </div>
    </form>
  );
}

/** Choose a new father (search), or none (the person becomes a root). Descendants are excluded (no cycles). */
function FatherPicker({ p, t: tree, script, onCancel, onSubmit }) {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const excluded = useMemo(() => {
    const out = new Set([p.id]);
    const stack = [p.id];
    while (stack.length) for (const c of tree.children.get(stack.pop()) || []) { out.add(c.id); stack.push(c.id); }
    return out;
  }, [p, tree]);
  const results = useMemo(() => {
    const k = searchKey(q.trim());
    if (k.length < 2) return [];
    return [...tree.byId.values()].filter(x => !excluded.has(x.id) && x.gender !== "F" && !x.masked
      && (searchKey(x.nameAr).includes(k) || searchKey(x.nameLat).includes(k))).slice(0, 30);
  }, [q, tree, excluded]);

  const choose = async fatherId => {
    setBusy(true); setMsg("");
    try { await onSubmit(fatherId); } catch (e) { setMsg(e.message); setBusy(false); }
  };

  return (
    <div className="form person-edit">
      <h3>{t("Changer le père")}</h3>
      <p className="muted small">{t("La personne est déplacée avec toute sa descendance. Ses descendants ne peuvent pas être choisis (pas de boucle).")}</p>
      <div className="tree-search">
        <input className="search" autoFocus placeholder={t("Rechercher le nouveau père (arabe ou latin)…")} value={q} onChange={e => setQ(e.target.value)} />
        {results.length > 0 && (
          <ul className="tree-results">
            {results.map(x => <li key={x.id}><button disabled={busy} onClick={() => choose(x.id)}><bdi dir="auto">{lineage(tree.byId, x, script, 3)}</bdi></button></li>)}
          </ul>
        )}
      </div>
      {msg && <p className="error">{msg}</p>}
      <div className="actions wrap">
        {p.fatherId != null && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { if (confirm(t("Détacher cette personne de son père ? Elle deviendra une racine de l’arbre."))) choose(null); }}>{t("Aucun père (racine)")}</button>}
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Annuler")}</button>
      </div>
    </div>
  );
}

const ACTIONS = { update: "Modification", create: "Création", "deceased-up": "Décédé + ascendants", delete: "Suppression", reorder: "Ordre parmi les frères et sœurs", reimport: "Réimport" };

function History({ p, onClose }) {
  const { t } = useTranslation();
  const [rows, setRows] = useState(null);
  useEffect(() => { api(`/api/admin/tree/persons/${p.id}/history`).then(d => setRows(d.history)).catch(e => setRows([{ error: e.message }])); }, [p.id]);
  return (
    <div className="person-edit">
      <h3>{t("Historique")}</h3>
      {!rows ? <p className="muted small">{t("Chargement…")}</p> : rows.length === 0 ? <p className="muted small">{t("Aucune modification manuelle (fiche importée).")}</p> : (
        <ul className="history small">
          {rows.map((r, i) => r.error ? <li key={i} className="error">{r.error}</li> : (
            <li key={i}>
              <strong>{t(ACTIONS[r.action] || r.action)}</strong> · {new Date(r.at).toLocaleString(locale())} · <bdi>{r.userEmail}</bdi>
              {r.action === "update" && r.changes && <span className="muted"> — {Object.keys(r.changes).join(", ")}</span>}
              {r.action === "reorder" && r.changes && <span className="muted"> — {r.changes.from} → {r.changes.to} / {r.changes.of}</span>}
            </li>
          ))}
        </ul>
      )}
      <div className="actions"><button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>{t("Fermer")}</button></div>
    </div>
  );
}
