import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { HelpLink } from "../../components/help/Help.jsx";
import { api } from "../../lib/api.js";
import { Link } from "react-router-dom";
import { lineage, nameOf, spousesOf, motherOf, fatherOf } from "../../lib/tree.js";
import { locale } from "../../i18n/index.js";
import { revealInSheet } from "../Sheet.jsx";
import { StoriesOf } from "../library/Stories.jsx";

const LIVING = { unknown: "Inconnu (masqué)", living: "Vivant", deceased: "Décédé" };

export default function PersonCard({ p, t, admin, script, slug, onSelect, onSaved, onCreated, onDeleted, onReordered, onMarriage, onParents, onLineage, onJoined = () => {}, onTrees = () => {}, families = [], initialMode = null, onInitialUsed = () => {} }) {
  const { t: tt } = useTranslation();     // "t" is the tree here
  const [mode, setMode] = useState(null);   // null | edit | child | sibling | father | history
  const [pInit, setPInit] = useState(null);   // V0.8.62: father form opened from « Modifier » (tab, search in this tree)
  useEffect(() => setMode(null), [p.id]);
  useEffect(() => { if (mode !== "p-father") setPInit(null); }, [mode]);
  useEffect(() => { if (initialMode) { setMode(initialMode); onInitialUsed(); } }, [p.id, initialMode]);   // eslint-disable-line react-hooks/exhaustive-deps
  // V0.6.5: a person outside this tree (spouse from elsewhere, parent of a spouse…) has her parents outside too
  const outside = !t.byId.has(p.id);
  const father = fatherOf(t, p);
  const scr = script === "ar" ? "ar" : "lat";
  // V0.6.4: spouses, mother, and children of a woman (through mother_id)
  const spouses = spousesOf(t, p.id);
  const mother = motherOf(t, p);
  const kids = useMemo(() => {
    const own = t.children.get(p.id) || [];
    // V0.6.8: same order as under the mother (order chosen by the admin, then year of birth)
    return [...own, ...[...t.all.values()].filter(x => (x.motherId === p.id || x.fatherId === p.id) && !own.includes(x))
      .sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || (a.birthYear ?? 9999) - (b.birthYear ?? 9999) || a.id - b.id)];
  }, [t, p.id, p.gender]);   // eslint-disable-line react-hooks/exhaustive-deps
  const fatherWives = father ? spousesOf(t, father.id).filter(x => x.person.gender === "F").map(x => x.person) : [];
  const myWives = p.gender === "M" ? spouses.map(x => x.person) : [];
  // V0.8.53: family name proposed for a new child / father: that of the father (or of the child), else the tree's name
  const treeFam = families.find(f => f.slug === slug);
  const famOf = (x, useTree = true) => (x && (x.familyAr || x.familyLat) ? { ar: x.familyAr || "", lat: x.familyLat || "" }
    : useTree && treeFam ? { ar: treeFam.nameAr || "", lat: treeFam.nameLat || "" } : { ar: "", lat: "" });

  if (p.masked) {
    return (
      <div className="card person-card">
        <h2>👤 {tt("Personne masquée")}</h2>
        <p className="muted small">{tt("Les informations de cette personne ne sont pas affichées aux membres.")}</p>
        {father && <p>{tt("Père")} : <PersonLink p={father} script={scr} onSelect={onSelect} /></p>}
        {mother && <p>{tt("Mère")} : <PersonLink p={mother} script={scr} onSelect={onSelect} /></p>}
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
      {script !== "lat" && <p className="lineage" dir="rtl"><bdi>{lineage(t.all, p, "ar", 8)}</bdi></p>}
      {script !== "ar" && <p className="lineage" dir="ltr">{lineage(t.all, p, "lat", 8)}</p>}

      {p.outside && <OutsideNote p={p} families={families} spouse={spouses.some(x => t.byId.has(x.person.id))} mother={mother && t.byId.has(mother.id) ? mother : null} script={scr} descent={t.up?.has(p.id)} />}
      {shared && <p className="warn small">{tt("Ancêtre commun à plusieurs arbres ({{list}}) : toute modification apparaît dans chacun.", { list: p.families.join(", ") })}</p>}

      <dl className="kv">
        {admin && <><dt>{tt("N° SmartDNA")}</dt><dd><code dir="ltr" title={tt("Numéro de la personne, à utiliser dans un import STR « avec personnes »")}>{p.id}</code></dd></>}
        <dt>{tt("Genre")}</dt><dd>{p.gender === "F" ? tt("Femme") : p.gender === "M" ? tt("Homme") : "—"}</dd>
        {father && <><dt>{tt("Père")}</dt><dd><PersonLink p={father} script={scr} onSelect={onSelect} /></dd></>}
        {mother ? <><dt>{tt("Mère")}</dt><dd><PersonLink p={mother} script={scr} onSelect={onSelect} /></dd></>
          : (p.motherAr || p.motherLat) && <><dt>{tt("Mère")}</dt><dd><bdi dir="rtl">{p.motherAr}</bdi> <bdi>{p.motherLat}</bdi></dd></>}
        {spouses.length > 0 && <><dt>{p.gender === "F" ? tt("Époux") : spouses.length > 1 ? tt("Épouses") : tt("Épouse")}</dt><dd className="spouses">
          {spouses.map(x => <Spouse key={x.marriage.id} x={x} n={spouses.length} script={scr} onSelect={onSelect} admin={admin} t={t}
                                    open={mode === `m${x.marriage.id}`} setOpen={o => setMode(o ? `m${x.marriage.id}` : null)} onMarriage={onMarriage} />)}
        </dd></>}
        {(p.birthYear || p.deathYear) && <><dt>{tt("Années")}</dt><dd dir="ltr">{p.birthYear || "?"} – {p.deathYear || (p.living === "deceased" ? "?" : "")}</dd></>}
        {kids.length > 0 && <><dt>{tt("Enfants ({{n}})", { n: kids.length })}</dt><dd className="kids"><Children kids={kids} p={p} spouses={spouses} t={t} script={scr} onSelect={onSelect} /></dd></>}
        <HaploLinks p={p} tt={tt} />
        {p.notes && <><dt>{tt("Notes")}</dt><dd><bdi dir="auto" className="notes">{p.notes}</bdi></dd></>}
        {admin && <><dt>{tt("Statut")}</dt><dd>{tt(LIVING[p.living])}{p.livingSource === "import" ? ` ${tt("(présumé à l’import)")}` : ""}{p.hiddenFromMembers ? ` · ${tt("masquée aux membres")}` : ""}</dd></>}
        {admin && p.legacyId != null && <><dt>{tt("Id d’origine")}</dt><dd className="small">{p.legacyId}</dd></>}
      </dl>

      {admin && father && !outside && <SiblingOrder p={p} father={father} siblings={t.children.get(father.id) || []} script={scr} onReordered={onReordered} />}
      {admin && outside && mother && t.byId.has(mother.id) && !(father && (t.byId.has(father.id) || father.families?.length)) &&
        <SiblingOrder p={p} mother={mother} script={scr} onReordered={onReordered}
          siblings={(t.mkids.get(mother.id) || []).filter(k => { const f = k.fatherId != null && t.all.get(k.fatherId); return !(f && (t.byId.has(f.id) || f.families?.length)); })} />}
      {admin && !mode && (
        <div className="actions wrap">
          <button className="btn btn-ghost btn-sm" onClick={() => setMode("edit")}>{tt("Modifier")}</button>
          {!outside && <>
            <button className="btn btn-ghost btn-sm" onClick={() => setMode("child")}>{tt("+ Enfant")}</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setMode("sibling")}>{tt("+ Frère / sœur")}</button>
          </>}
          {/* V0.8.48: father and mother of every person (in this tree or not): add, change (existing or new), remove */}
          <button className="btn btn-ghost btn-sm" onClick={() => setMode("p-father")}>{p.fatherId == null ? tt("+ Père") : tt("Père…")}</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setMode("p-mother")}>{p.motherId == null ? tt("+ Mère") : tt("Mère…")}</button>
          {p.fatherId != null && <button className="btn btn-ghost btn-sm" onClick={() => setMode("rm-father")}>{tt("Retirer le père")}</button>}
          {p.motherId != null && <button className="btn btn-ghost btn-sm" onClick={() => setMode("rm-mother")}>{tt("Retirer la mère")}</button>}
          {outside && p.gender === "M" && myWives.length > 0 && <button className="btn btn-ghost btn-sm" onClick={() => setMode("child")}>{tt("+ Enfant")}</button>}
          {outside && (father || mother) && onLineage && <button className="btn btn-ghost btn-sm" onClick={() => onLineage(p)}>↥ {tt("Voir sa lignée")}</button>}
          <button className="btn btn-ghost btn-sm" onClick={() => setMode("spouse")}>{p.gender === "F" ? tt("+ Époux") : tt("+ Épouse")}</button>
          <DeceasedUp p={p} onSaved={onSaved} />
          <button className="btn btn-ghost btn-sm" onClick={() => setMode("trees")} title={tt("Retirer de cet arbre, ajouter à un autre arbre ou y déplacer la personne")}>{tt("Arbres…")}</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setMode("history")}>{tt("Historique")}</button>
          <DeletePerson p={p} kids={kids.length} onDeleted={onDeleted} />
        </div>
      )}
      {admin && mode === "edit" && <PersonForm p={p} onCancel={() => setMode(null)} canJoin={!(p.families || []).length}
        onSubmit={async body => {
          const d = await api(`/api/admin/tree/persons/${p.id}`, { method: "PATCH", body });
          onSaved(d.person); onJoined(d.joined, d.person);
          if (d.inherited || d.joinedDesc) onParents({});     // V0.8.50: descendants received the family name: reload the tree
          setMode(null);
        }} />}
      {admin && mode === "edit" && <FatherInEdit p={p} father={father} outside={outside} script={scr}
        onChoose={tab => { setPInit({ tab, here: tab === "existing" && !outside }); setMode("p-father"); }} />}
      {admin && mode === "edit" && <SpousesInEdit p={p} spouses={spouses} t={t} slug={slug} script={scr} onSelect={onSelect} onMarriage={onMarriage} onJoined={onJoined} />}
      {admin && mode === "child" && <PersonForm mothers={myWives} defaultFamily={famOf(p, !outside)} defaultMother={outside ? (myWives.find(w => t.byId.has(w.id)) || myWives[0]) : null} requireMother={outside}
        script={scr} title={tt("Nouvel enfant de {{name}}", { name: nameOf(p, scr) })} onCancel={() => setMode(null)}
        onSubmit={outside
          // V0.6.8: father in no tree (husband of a woman of the tree): the child is shown under his mother
          ? async body => { const d = await api(`/api/admin/tree/persons/${p.id}/children`, { method: "POST", body }); setMode(null); onParents({ child: d.person }); }
          : body => create({ ...body, fatherId: p.id }, "child")} />}
      {admin && mode === "sibling" && <PersonForm mothers={fatherWives} defaultFamily={famOf(father || p)} script={scr} title={father ? tt("Nouveau frère ou sœur (enfant de {{name}})", { name: nameOf(father, scr) }) : tt("Nouvelle personne sans père (racine)")}
        onCancel={() => setMode(null)} onSubmit={body => create({ ...body, fatherId: p.fatherId ?? null }, "sibling")} />}
      {slug && <StoriesOf kind="person" refId={p.id} />}   {/* only deceased persons can be linked (checked by the server) */}
      {admin && mode === "history" && <History p={p} onClose={() => setMode(null)} />}
      {admin && mode === "trees" && <PersonTrees p={p} slug={slug} families={families} kids={kids.length} script={scr} onCancel={() => setMode(null)} onDone={r => { setMode(null); onTrees(r); }} />}
      {admin && (mode === "rm-father" || mode === "rm-mother") && <RemoveParent p={p} role={mode === "rm-father" ? "father" : "mother"} open setOpen={o => !o && setMode(null)} onDone={onParents} />}
      {admin && mode === "spouse" && <SpouseForm p={p} t={t} slug={slug} script={scr} onCancel={() => setMode(null)}
        onDone={d => { onMarriage.added(d); onJoined(d.joined, d.spouse); setMode(null); }} />}
      {admin && (mode === "p-father" || mode === "p-mother") && <ParentForm p={p} slug={slug} role={mode === "p-father" ? "father" : "mother"} father={father} script={scr}
        inTree={!outside} current={mode === "p-father" ? father : mother} wives={fatherWives}
        initialTab={pInit?.tab} searchHere={Boolean(pInit?.here)} exclude={mode === "p-father" && !outside ? descendantsOf(t, p.id) : null} confirmFirst={Boolean(pInit)}
        defaultFamily={mode === "p-father" ? famOf(p, !outside) : { ar: "", lat: "" }}
        onCancel={() => setMode(null)} onDone={d => { setMode(null); onParents(d); }} />}
    </div>
  );
}

// V0.5.5: move a person before / after his brother or sister (children of the same father); every view follows
function SiblingOrder({ p, father, mother, siblings, script, onReordered }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const i = siblings.findIndex(s => s.id === p.id), n = siblings.length;
  if (n < 2 || i < 0) return null;
  const move = async direction => {
    setBusy(true);
    try { const d = await api(`/api/admin/tree/persons/${p.id}/order`, { method: "POST", body: mother ? { direction, by: "mother" } : { direction } }); onReordered(d.order); }
    catch (e) { alert(e.message); }
    setBusy(false);
  };
  return (
    <div className="sib-order">
      <span className="small">{t("Position {{i}} sur {{n}} enfants de {{name}}", { i: i + 1, n, name: nameOf(mother || father, script) })}</span>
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

// V0.6.8: a person is deleted only after the admin typed the sentence (checked again by the server)
export const DELETE_PHRASE = "supprimer cette personne";
const phraseOk = s => s.trim().toLowerCase().replace(/\s+/g, " ") === DELETE_PHRASE;

function PhraseInput({ value, onChange, label }) {
  const { t } = useTranslation();
  return (
    <label className="phrase">{label || t("Pour confirmer, tapez : {{phrase}}", { phrase: DELETE_PHRASE })}
      <input dir="ltr" lang="fr" autoComplete="off" spellCheck={false} value={value} onChange={e => onChange(e.target.value)} placeholder={DELETE_PHRASE}
             className={value && !phraseOk(value) ? "bad" : undefined} />
    </label>
  );
}

function DeletePerson({ p, kids, onDeleted }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => { setOpen(false); setText(""); setMsg(""); }, [p.id]);
  const run = async () => {
    setBusy(true); setMsg("");
    try { await api(`/api/admin/tree/persons/${p.id}`, { method: "DELETE", body: { confirm: text } }); onDeleted(p); }
    catch (e) { setMsg(e.message); setBusy(false); }
  };
  if (!open) return (
    <button className="btn btn-ghost btn-sm danger" disabled={kids > 0} onClick={() => setOpen(true)}
            title={kids ? t("Cette personne a des enfants : rattachez-les d’abord à un autre père") : undefined}>{t("Supprimer")}</button>
  );
  return (
    <div className="confirm-box">
      <p><strong>{t("Supprimer définitivement {{name}} ?", { name: p.nameLat || p.nameAr })}</strong><HelpLink topic="arbre-editer" section={5} /><br />
        <span className="small muted">{t("La fiche disparaît de tous les arbres ; son contenu reste consultable dans le journal des modifications.")}</span></p>
      <PhraseInput value={text} onChange={setText} />
      {msg && <p className="error">{msg}</p>}
      <div className="actions">
        <button className="btn btn-sm danger-solid" disabled={busy || !phraseOk(text)} onClick={run}>{t("Supprimer définitivement")}</button>
        <button className="btn btn-ghost btn-sm" onClick={() => { setOpen(false); setText(""); }}>{t("Annuler")}</button>
      </div>
    </div>
  );
}

function PersonLink({ p, script, onSelect }) {
  return <button className="link-btn" onClick={() => onSelect(p)}><bdi dir="auto">{nameOf(p, script)}</bdi></button>;
}

/** Edit (p given) or create (p undefined) a person. onSubmit(body) may throw: the message is shown. */
function PersonForm({ p, title, onCancel, onSubmit, mothers = [], script = "lat", defaultMother = null, requireMother = false, canJoin = false, defaultFamily = null }) {
  const { t } = useTranslation();
  const [f, setF] = useState(p ? {
    nameAr: p.nameAr || "", nameLat: p.nameLatAuto ? "" : p.nameLat || "", gender: p.gender || "",
    living: p.living, hiddenFromMembers: !!p.hiddenFromMembers, birthYear: p.birthYear || "", deathYear: p.deathYear || "",
    motherAr: p.motherAr || "", motherLat: p.motherLat || "", notes: p.notes || "",
    fatherNameAr: p.fatherNameAr || "", fatherNameLat: p.fatherNameLat || "",
    familyAr: p.familyAr || "", familyLat: p.familyLat || "",   // V0.8.24: the family name is shown (and kept) when editing
    joinFamily: true,                                             // V0.8.28: a spouse in no tree joins the tree of his / her family name
    childrenAll: false,                                           // V0.8.50: also replace the family name of descendants who have one
  } : { nameAr: "", nameLat: "", gender: "M", living: "unknown", hiddenFromMembers: false, birthYear: "", deathYear: "", motherAr: "", motherLat: "", notes: "",
        familyAr: defaultFamily?.ar || "", familyLat: defaultFamily?.lat || "",      // V0.8.53: the father's family name, editable
        motherId: defaultMother ? String(defaultMother.id) : mothers.length === 1 ? String(mothers[0].id) : "" });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  // V0.8.50: family name added or changed: tree of that name, and the descendants who will receive it (man only)
  const famChanged = !!p && (f.familyAr.trim() !== (p.familyAr || "").trim() || f.familyLat.trim() !== (p.familyLat || "").trim()) && Boolean(f.familyAr.trim() || f.familyLat.trim());
  const [heirs, setHeirs] = useState(null);
  useEffect(() => {
    setHeirs(null);
    if (!famChanged || f.gender !== "M") return;
    const id = setTimeout(() => api(`/api/admin/tree/persons/${p.id}/family-name-heirs?ar=${encodeURIComponent(f.familyAr.trim())}&lat=${encodeURIComponent(f.familyLat.trim())}`)
      .then(setHeirs).catch(() => setHeirs(null)), 350);
    return () => clearTimeout(id);
  }, [famChanged, f.familyAr, f.familyLat, f.gender]);   // eslint-disable-line react-hooks/exhaustive-deps

  const save = async e => {
    e.preventDefault();
    setBusy(true); setMsg("");
    const body = { ...f };
    if (!p) body.motherId = f.motherId ? Number(f.motherId) : null;
    if (p && p.fatherId != null) { delete body.fatherNameAr; delete body.fatherNameLat; }
    if (p) body.joinFamily = (canJoin || famChanged) && f.joinFamily && Boolean(f.familyAr.trim() || f.familyLat.trim());
    if (p) { body.childrenFamily = f.childrenAll ? "all" : "empty"; delete body.childrenAll; }
    try { await onSubmit(body); } catch (err) { setMsg(err.message); setBusy(false); }
  };

  return (
    <form className="form person-edit" onSubmit={save}>
      {title && <h3><bdi>{title}</bdi></h3>}
      <div className="row2">
        <label>{t("Prénom (arabe)")}<input dir="rtl" required value={f.nameAr} onChange={set("nameAr")} autoFocus={!p} /></label>
        <label>{t("Prénom (latin)")}<input dir="ltr" value={f.nameLat} placeholder={p ? t("Auto : {{name}}", { name: p.nameLat || "" }) : t("Auto")} onChange={set("nameLat")} /></label>
        <label>{t("Nom de famille (arabe)")}<input dir="rtl" value={f.familyAr} onChange={set("familyAr")} /></label>
        <label>{t("Nom de famille (latin)")}<input dir="ltr" value={f.familyLat} onChange={set("familyLat")} /></label>
      </div>
      {p && (canJoin || famChanged) && <JoinFamily f={f} set={set} />}
      {famChanged && f.gender === "M" && heirs && (heirs.empty > 0 || heirs.other > 0) && (
        <div className="heirs-note small">
          <p>{f.childrenAll ? t("{{n}} enfant(s) et descendant(s) recevront ce nom de famille.", { n: heirs.all }) : t("{{n}} enfant(s) et descendant(s) sans nom de famille le recevront.", { n: heirs.empty })}
            {f.joinFamily && <> {t("Ils entrent aussi dans l’arbre de ce nom.")}</>}</p>
          {heirs.other > 0 && <label className="check"><input type="checkbox" checked={f.childrenAll} onChange={set("childrenAll")} />{" "}
            {t("Mettre aussi à jour le nom de famille des enfants qui en ont déjà un ({{n}})", { n: heirs.other })}</label>}
        </div>
      )}
      {famChanged && f.gender === "F" && <p className="muted small">{t("Le nom de famille d’une femme n’est pas transmis à ses enfants (ils portent celui de leur père).")}</p>}
      <div className="row3">
        <label>{t("Genre")}<select value={f.gender} onChange={set("gender")}><option value="">—</option><option value="M">{t("Homme")}</option><option value="F">{t("Femme")}</option></select></label>
        <label>{t("Statut")}<select value={f.living} onChange={set("living")}>{Object.entries(LIVING).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></label>
        <label className="check"><input type="checkbox" checked={f.hiddenFromMembers} onChange={set("hiddenFromMembers")} /> {t("Masquer cette personne aux membres")}</label>
      </div>
      <div className="row2">
        <label>{t("Année de naissance")}<input inputMode="numeric" dir="ltr" value={f.birthYear} onChange={set("birthYear")} /></label>
        <label>{t("Année de décès")}<input inputMode="numeric" dir="ltr" value={f.deathYear} onChange={set("deathYear")} /></label>
      </div>
      {!p && mothers.length > 0 && (
        <label>{t("Mère")}<select value={f.motherId} onChange={set("motherId")} required={requireMother}>
          {!requireMother && <option value="">{t("— non indiquée —")}</option>}
          {mothers.map(m => <option key={m.id} value={m.id}>{nameOf(m, script)}</option>)}
        </select></label>
      )}
      {p && p.fatherId == null && (
        <div className="row2">
          <label>{t("Nom du père (arabe), s’il n’est pas dans l’arbre")}<input dir="rtl" value={f.fatherNameAr} onChange={set("fatherNameAr")} /></label>
          <label>{t("Nom du père (latin)")}<input dir="ltr" value={f.fatherNameLat} onChange={set("fatherNameLat")} /></label>
        </div>
      )}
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

/** V0.8.50: spouses shown while editing a person; « + Épouse / + Époux » (new or existing) when there is none or more */
function SpousesInEdit({ p, spouses, t: tree, slug, script, onSelect, onMarriage, onJoined }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(false);
  const label = p.gender === "F" ? t("Époux") : spouses.length > 1 ? t("Épouses") : t("Épouse");
  return (
    <div className="form person-edit spouses-edit">
      <h4>{label}</h4>
      {spouses.length > 0
        ? spouses.map(x => <Spouse key={x.marriage.id} x={x} n={spouses.length} script={script} onSelect={onSelect} admin t={tree}
                                    open={open === x.marriage.id} setOpen={o => setOpen(o ? x.marriage.id : null)} onMarriage={onMarriage} />)
        : <p className="muted small">{p.gender === "F" ? t("Aucun époux enregistré.") : t("Aucune épouse enregistrée.")}</p>}
      {!p.gender && <p className="muted small">{t("Choisissez d’abord le genre ci-dessus et enregistrez, pour ajouter un conjoint.")}</p>}
      {p.gender && !adding && (p.gender === "M" || spouses.length === 0) &&
        <div className="actions"><button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdding(true)}>{p.gender === "F" ? t("+ Époux") : t("+ Épouse")}</button></div>}
      {adding && <SpouseForm p={p} t={tree} slug={slug} script={script} onCancel={() => setAdding(false)}
        onDone={d => { onMarriage.added(d); onJoined(d.joined, d.spouse); setAdding(false); }} />}
    </div>
  );
}

export const ACTIONS = { update: "Modification", create: "Création", "deceased-up": "Décédé + ascendants", delete: "Suppression", reorder: "Ordre parmi les frères et sœurs", reimport: "Réimport",
                  "marriage-add": "Mariage ajouté", "marriage-update": "Mariage modifié", "marriage-remove": "Mariage retiré",
                  "parent-add": "Parent ajouté", "parent-change": "Parent changé", "parent-remove": "Parent retiré",
                  "family-join": "Ajout à un arbre", "family-leave": "Retrait d’un arbre", "family-rename": "Arbre renommé", "family-delete": "Arbre supprimé", "family-create": "Arbre créé" };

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

// ---------------------------------------------------------------------------------------------------------------
// V0.6.4 — spouses
// ---------------------------------------------------------------------------------------------------------------
const END = { divorce: "divorcés", widowhood: "veuvage" };
const GENDER_OPPOSITE = Object.fromEntries([["M", "F"], ["F", "M"]]);

/** V0.8.28: « Ajouter à l’arbre « X » (créé s’il n’existe pas) », shown when a family name is written, checked by default */
function JoinFamily({ f, set }) {
  const { t } = useTranslation();
  const name = (f.familyLat || "").trim() || (f.familyAr || "").trim();
  if (!name) return null;
  return (
    <label className="check join-family"><input type="checkbox" checked={f.joinFamily} onChange={set("joinFamily")} />{" "}
      {t("Ajouter à l’arbre « {{name}} » (créé s’il n’existe pas)", { name })}</label>
  );
}
/** V0.8.28: where « Personne existante » searches: this tree or every tree (remembered) */
export function useSearchScope(key = "tree.pick.scope", def = "all") {
  const [scope, setScope] = useState(() => (["here", "all"].includes(localStorage.getItem(key)) ? localStorage.getItem(key) : def));
  const choose = v => { localStorage.setItem(key, v); setScope(v); };
  return [scope, choose];
}
export function ScopeSeg({ scope, setScope }) {
  const { t } = useTranslation();
  return (
    <div className="seg scope-seg" role="group" aria-label={t("Où chercher")}>
      <button type="button" className={scope === "here" ? "seg-btn active" : "seg-btn"} aria-pressed={scope === "here"} onClick={() => setScope("here")}>{t("Cet arbre")}</button>
      <button type="button" className={scope === "all" ? "seg-btn active" : "seg-btn"} aria-pressed={scope === "all"} onClick={() => setScope("all")}>{t("Tous les arbres")}</button>
    </div>
  );
}
export const treeNames = (x, script) => (x.trees || []).map(f => (script === "ar" ? f.nameAr || f.nameLat : f.nameLat || f.nameAr) || f.slug).join(", ");

/** V0.6.20: « Fatma bent Ali ben Salah » — a result of the persons search, up to the grandfather */
export function searchLabel(x, script) {
  const ar = script === "ar";
  const chain = [ar ? x.nameAr || x.nameLat : x.nameLat || x.nameAr, ar ? x.fatherAr || x.fatherNameAr : x.fatherLat || x.fatherNameLat || x.fatherAr || x.fatherNameAr, ar ? x.grandAr : x.grandLat || x.grandAr].filter(Boolean);
  const link = " " + (ar ? (x.gender === "F" ? "بنت" : "بن") : (x.gender === "F" ? "bent" : "ben")) + " ";
  return chain[0] + (chain[1] ? link + chain[1] : "") + (chain[2] ? (ar ? " بن " : " ben ") + chain[2] : "");
}
/** V0.6.20: on a phone, the card takes the whole screen and the search field goes to its top (keyboard below) */
const revealSearch = e => revealInSheet(e.currentTarget);

/** V0.8.30 — the trees of a person: take her out of one, add her to another, move her there from this tree; with her
 *  descendants (those of the tree she leaves) and their spouses if asked. She stays in the database in any case. */
function PersonTrees({ p, slug, families, kids, script, onCancel, onDone }) {
  const { t } = useTranslation();
  const mine = p.families || [];
  const others = families.filter(f => !mine.includes(f.slug));
  const [to, setTo] = useState(others[0]?.slug || "");
  const [desc, setDesc] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = s => { const f = families.find(x => x.slug === s); return (f && (script === "ar" ? f.nameAr || f.nameLat : f.nameLat || f.nameAr)) || s; };
  const here = mine.includes(slug);
  const run = async body => {
    setBusy(true); setError("");
    try { onDone(await api(`/api/admin/tree/persons/${p.id}/trees`, { method: "POST", body: { ...body, descendants: desc } })); }
    catch (e) { setError(e.message); setBusy(false); }
  };
  const remove = s => {
    if (!confirm(t("Retirer {{name}} de l’arbre « {{tree}} » ? La personne reste dans la base (et dans ses autres arbres).", { name: nameOf(p, script), tree: name(s) }))) return;
    run({ from: s });
  };
  return (
    <div className="person-edit person-trees">
      <h3>{t("Arbres de cette personne")}</h3>
      {mine.length === 0 ? <p className="muted small">{t("Dans aucun arbre.")}</p> : (
        <ul className="pt-list">{mine.map(s => (
          <li key={s}><strong><bdi>{name(s)}</bdi></strong> <span className="muted small" dir="ltr">{s}</span>
            <button type="button" className="btn btn-ghost btn-sm danger" disabled={busy} onClick={() => remove(s)}>{t("Retirer")}</button></li>
        ))}</ul>
      )}
      {others.length > 0 && (
        <div className="pt-row">
          <select className="search" value={to} onChange={e => setTo(e.target.value)} aria-label={t("Autre arbre")}>
            {others.map(f => <option key={f.slug} value={f.slug}>{name(f.slug)}</option>)}
          </select>
          {here && <button type="button" className="btn btn-primary btn-sm" disabled={busy || !to} onClick={() => run({ from: slug, to })}>{t("Déplacer vers cet arbre")}</button>}
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy || !to} onClick={() => run({ to })}>{t("Ajouter à cet arbre")}</button>
        </div>
      )}
      <label className="pt-desc"><input type="checkbox" checked={desc} onChange={e => setDesc(e.target.checked)} /> {t("Avec ses descendants (et leurs conjoints)")}</label>
      {here && kids > 0 && !desc && <p className="muted small">{t("Sans cette case, ses {{n}} enfant(s) restent dans l’arbre « {{tree}} » si elle ou il le quitte.", { n: kids, tree: name(slug) })}</p>}
      {error && <p className="error small">{error}</p>}
      <div className="actions"><button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Fermer")}</button></div>
    </div>
  );
}

function OutsideNote({ p, families, spouse, mother, script, descent = false }) {
  const { t } = useTranslation();
  const mine = (p.families || []).filter(slug => families.some(f => f.slug === slug));
  // V0.6.8: child of a woman of this tree and of a father in no tree
  if (!mine.length && mother && !spouse) return <p className="muted small">{t("Enfant de {{name}} et d’un père qui n’est dans aucun arbre : affiché sous sa mère (bouton « + » de sa case).", { name: nameOf(mother, script) })}</p>;
  if (!mine.length && descent && !spouse) return <p className="muted small">{t("Descendant(e) d’une fille de cet arbre (autre lignée) : ne fait partie d’aucun arbre.")}</p>;   // V0.8.51
  if (!mine.length) return <p className="muted small">{spouse ? t("Conjoint(e) ajouté(e) depuis cette fiche : ne fait partie d’aucun arbre.") : t("Ascendant d’un conjoint, ajouté depuis une fiche : ne fait partie d’aucun arbre.")}</p>;
  return (
    <p className="small">{t("Fait partie de l’arbre")} {mine.map((slug, i) => {
      const f = families.find(x => x.slug === slug);
      return <span key={slug}>{i > 0 && ", "}<Link className="link" to={`/tree?f=${slug}&p=${p.id}`} reloadDocument>{f.nameLat || f.nameAr || slug}</Link></span>;
    })}</p>
  );
}

function Spouse({ x, n, script, onSelect, admin, open, setOpen, onMarriage, t: tree }) {
  const { t } = useTranslation();
  const m = x.marriage;
  const bits = [n > 1 && m.order ? (m.order === 1 ? (x.person.gender === "F" ? t("1re") : t("1er")) : t("{{n}}ᵉ", { n: m.order })) : null, m.year ? String(m.year) : null, m.endReason ? t(END[m.endReason]) : null].filter(Boolean);
  return (
    <div className="spouse">
      <span>∞ <PersonLink p={x.person} script={script} onSelect={onSelect} />{bits.length > 0 && <span className="muted small"> ({bits.join(" · ")})</span>}
        {admin && !open && <button className="link-btn small" onClick={() => setOpen(true)}>{t("Modifier")}</button>}</span>
      {admin && !open && <AttachChildren m={m} tree={tree} script={script} onMarriage={onMarriage} />}
      {admin && open && <MarriageEdit m={m} onClose={() => setOpen(false)} onMarriage={onMarriage} />}
    </div>
  );
}

/** Children, grouped by mother when the person has spouses or when a mother is known */
function Children({ kids, p, spouses, t, script, onSelect }) {
  const { t: tt } = useTranslation();
  const groups = new Map();
  for (const k of kids) {
    const key = p.gender === "F" ? (k.fatherId ?? "?") : (k.motherId ?? "?");
    (groups.get(key) || groups.set(key, []).get(key)).push(k);
  }
  if (groups.size === 1 && groups.has("?") && !spouses.length) return kids.map(k => <PersonLink key={k.id} p={k} script={script} onSelect={onSelect} />);
  const other = id => t.all.get(id);
  return (
    <div className="kid-groups">
      {[...groups].map(([key, list]) => (
        <div key={key}>
          <span className="muted small">{key === "?" ? (p.gender === "F" ? tt("Père non indiqué") : tt("Mère non indiquée"))
            : <>{tt("Avec")} <bdi dir="auto">{nameOf(other(key), script)}</bdi></>} :</span>{" "}
          {list.map(k => <PersonLink key={k.id} p={k} script={script} onSelect={onSelect} />)}
        </div>
      ))}
    </div>
  );
}

// V0.6.5: the husband's children with no mother given → children of this couple (one explicit click, logged)
function AttachChildren({ m, tree, script, onMarriage }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const orphans = tree ? [...tree.all.values()].filter(x => x.fatherId === m.husbandId && x.motherId == null && x.id !== m.wifeId) : [];
  if (!orphans.length) return null;
  const husband = tree.all.get(m.husbandId), wife = tree.all.get(m.wifeId);
  const attach = async () => {
    if (!confirm(t("Indiquer {{wife}} comme mère des {{n}} enfant(s) de {{husband}} dont la mère n’est pas indiquée ?", { wife: nameOf(wife, script), n: orphans.length, husband: nameOf(husband, script) }))) return;
    setBusy(true);
    try { onMarriage.children(await api(`/api/admin/tree/marriages/${m.id}/children`, { method: "POST", body: {} })); }
    catch (err) { alert(err.message); }
    setBusy(false);
  };
  return (
    <button type="button" className="btn btn-ghost btn-sm attach-kids" disabled={busy} onClick={attach}>
      ↳ {t("Rattacher à ce couple les {{n}} enfant(s) de {{name}} sans mère indiquée", { n: orphans.length, name: nameOf(husband, script) })}</button>
  );
}

function MarriageEdit({ m, onClose, onMarriage }) {
  const { t } = useTranslation();
  const [f, setF] = useState({ year: m.year || "", order: m.order || "", endReason: m.endReason || "", notes: m.notes || "" });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const save = async e => {
    e.preventDefault(); setBusy(true); setMsg("");
    try { const d = await api(`/api/admin/tree/marriages/${m.id}`, { method: "PATCH", body: f }); onMarriage.updated(d.marriage); onClose(); }
    catch (err) { setMsg(err.message); setBusy(false); }
  };
  const [removing, setRemoving] = useState(false);
  const [text, setText] = useState("");
  const remove = async () => {
    setBusy(true);
    try { const d = await api(`/api/admin/tree/marriages/${m.id}`, { method: "DELETE", body: text ? { confirm: text } : undefined }); onMarriage.removed(m.id, d); }
    catch (err) { setMsg(err.message); setBusy(false); }
  };
  return (
    <form className="form person-edit" onSubmit={save}>
      <div className="row3">
        <label>{t("Année du mariage")}<input inputMode="numeric" dir="ltr" value={f.year} onChange={set("year")} /></label>
        <label>{t("Rang")}<input inputMode="numeric" dir="ltr" value={f.order} onChange={set("order")} placeholder="1, 2…" /></label>
        <label>{t("Fin")}<select value={f.endReason} onChange={set("endReason")}>
          <option value="">—</option><option value="divorce">{t("divorcés")}</option><option value="widowhood">{t("veuvage")}</option>
        </select></label>
      </div>
      <label>{t("Notes")}<textarea rows={2} dir="auto" maxLength={1000} value={f.notes} onChange={set("notes")} /></label>
      {msg && <p className="error">{msg}</p>}
      <div className="actions wrap">
        <button className="btn btn-primary btn-sm" disabled={busy}>{t("Enregistrer")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>{t("Annuler")}</button>
        {!removing && <button type="button" className="btn btn-ghost btn-sm danger" disabled={busy} onClick={() => setRemoving(true)}>{t("Retirer ce mariage")}</button>}
      </div>
      {removing && (
        <div className="confirm-box">
          <p><strong>{t("Retirer ce mariage ?")}</strong><br />
            <span className="small muted">{t("Les enfants du couple n’auront plus de mère indiquée. Un conjoint qui n’est dans aucun arbre et n’a pas d’enfant est gardé (retrouvable par « Personne existante »), sauf si vous tapez la phrase ci-dessous pour le supprimer aussi.")}</span></p>
          <PhraseInput value={text} onChange={setText} label={t("Facultatif — pour supprimer aussi ce conjoint, tapez : {{phrase}}", { phrase: DELETE_PHRASE })} />
          <div className="actions">
            <button type="button" className="btn btn-sm danger-solid" disabled={busy || (text !== "" && !phraseOk(text))} onClick={remove}>
              {phraseOk(text) ? t("Retirer le mariage et supprimer le conjoint") : t("Retirer le mariage")}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setRemoving(false); setText(""); }}>{t("Annuler")}</button>
          </div>
        </div>
      )}

    </form>
  );
}

/** Add a spouse: a person of any tree (search on the server) or a new person created for the marriage */
function SpouseForm({ p, t: tree, slug, script, onCancel, onDone }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState("existing");
  const [q, setQ] = useState("");
  const [found, setFound] = useState([]);
  const [f, setF] = useState({ nameAr: "", nameLat: "", familyAr: "", familyLat: "", fatherNameAr: "", fatherNameLat: "", living: "unknown", birthYear: "", joinFamily: true });
  const [year, setYear] = useState("");
  const [scope, setScope] = useSearchScope();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const want = GENDER_OPPOSITE[p.gender];
  const set = k => e => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  useEffect(() => {
    if (tab !== "existing" || q.trim().length < 2) { setFound([]); return; }
    const within = scope === "here" && slug ? `&family=${encodeURIComponent(slug)}` : "";
    const id = setTimeout(() => api(`/api/admin/tree/persons-search?gender=${want}&q=${encodeURIComponent(q.trim())}${within}`)
      .then(d => setFound(d.persons.filter(x => x.id !== p.id && !spousesOf(tree, p.id).some(s => s.person.id === x.id)))).catch(e => setMsg(e.message)), 250);
    return () => clearTimeout(id);
  }, [q, tab, scope]);   // eslint-disable-line react-hooks/exhaustive-deps
  const label = x => searchLabel(x, script);
  const send = async body => {
    setBusy(true); setMsg("");
    try { onDone(await api(`/api/admin/tree/persons/${p.id}/marriages`, { method: "POST", body: { ...body, year } })); }
    catch (e) { setMsg(e.message); setBusy(false); }
  };
  if (!p.gender) return <div className="person-edit"><p className="warn">{t("Indiquez d’abord le genre de cette personne (Modifier)")}</p><button className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Fermer")}</button></div>;
  return (
    <div className="form person-edit">
      <h3>{p.gender === "M" ? t("Ajouter une épouse à {{name}}", { name: nameOf(p, script) }) : t("Ajouter un époux à {{name}}", { name: nameOf(p, script) })}</h3>
      <div className="seg" role="tablist">
        <button type="button" className={tab === "existing" ? "seg-btn active" : "seg-btn"} onClick={() => setTab("existing")}>{t("Personne existante")}</button>
        <button type="button" className={tab === "new" ? "seg-btn active" : "seg-btn"} onClick={() => setTab("new")}>{t("Nouvelle personne")}</button>
      </div>
      {tab === "existing" && (
        // V0.6.20: the search comes first and its results stay in the page (no floating list cut by the screen)
        <div className="tree-search inline">
          <ScopeSeg scope={scope} setScope={setScope} />
          <input className="search" autoFocus placeholder={t("Prénom, puis père, grand-père… (arabe ou latin)")} value={q}
                 onChange={e => { setQ(e.target.value); revealSearch(e); }} onFocus={revealSearch} />
          {found.length > 0 && (
            <ul className="tree-results">
              {found.map(x => <li key={x.id}><button disabled={busy} onClick={() => send({ spouseId: x.id })}>
                <bdi dir="auto">{label(x)}</bdi>
                <span className="muted small"> · <bdi dir="auto">{treeNames(x, script) || t("hors arbre")}</bdi>{x.birthYear ? ` · ${x.birthYear}` : ""}</span>
              </button></li>)}
            </ul>
          )}
          {q.trim().length >= 2 && !found.length && <p className="muted small">{t("Aucun résultat : essayez le prénom seul, ou le prénom et le père.")}</p>}
        </div>
      )}
      <label>{t("Année du mariage (facultatif)")}<input inputMode="numeric" dir="ltr" value={year} onChange={e => setYear(e.target.value)} /></label>
      {tab === "existing" ? null : (
        <form onSubmit={e => { e.preventDefault(); const { joinFamily, ...spouse } = f; send({ spouse: { ...spouse, gender: want }, joinFamily: joinFamily && Boolean(f.familyAr.trim() || f.familyLat.trim()) }); }} className="form">
          <div className="row2">
            <label>{t("Prénom (arabe)")}<input dir="rtl" required value={f.nameAr} onChange={set("nameAr")} autoFocus /></label>
            <label>{t("Prénom (latin)")}<input dir="ltr" value={f.nameLat} placeholder={t("Auto")} onChange={set("nameLat")} /></label>
          </div>
          <div className="row2">
            <label>{t("Nom du père (arabe)")}<input dir="rtl" value={f.fatherNameAr} onChange={set("fatherNameAr")} /></label>
            <label>{t("Nom du père (latin)")}<input dir="ltr" value={f.fatherNameLat} onChange={set("fatherNameLat")} /></label>
          </div>
          <div className="row2">
            <label>{t("Nom de famille (arabe)")}<input dir="rtl" value={f.familyAr} onChange={set("familyAr")} /></label>
            <label>{t("Nom de famille (latin)")}<input dir="ltr" value={f.familyLat} onChange={set("familyLat")} /></label>
          </div>
          <div className="row2">
            <label>{t("Statut")}<select value={f.living} onChange={set("living")}>{Object.entries(LIVING).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></label>
            <label>{t("Année de naissance")}<input inputMode="numeric" dir="ltr" value={f.birthYear} onChange={set("birthYear")} /></label>
          </div>
          <JoinFamily f={f} set={set} />
          {!(f.joinFamily && (f.familyAr.trim() || f.familyLat.trim())) && <p className="muted small">{t("La nouvelle personne n’est ajoutée à aucun arbre : elle apparaît à côté de son conjoint.")}</p>}
          <div className="actions"><button className="btn btn-primary btn-sm" disabled={busy}>{busy ? "…" : t("Ajouter")}</button></div>
        </form>
      )}
      {msg && <p className="error">{msg}</p>}
      <div className="actions"><button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Annuler")}</button></div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// V0.6.5 — father / mother of a person outside the trees (spouse from elsewhere, then her parents, without limit)
// ---------------------------------------------------------------------------------------------------------------
const PARENT_GENDER = Object.fromEntries([["father", "M"], ["mother", "F"]]);

// V0.8.62 — the father in the « Modifier » form: shown, and changed for a person of this tree or a new one
function FatherInEdit({ p, father, outside, script, onChoose }) {
  const { t } = useTranslation();
  return (
    <div className="form person-edit father-in-edit">
      <h3>{t("Père")}</h3>
      <p className="small">{father ? <bdi dir="auto">{nameOf(father, script)}</bdi>
        : <span className="muted">{outside ? t("Aucun") : t("Aucun : branche rattachée directement au nom de famille")}</span>}</p>
      <div className="actions wrap">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChoose("existing")}>{outside ? t("Choisir une personne existante") : t("Choisir dans cet arbre")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChoose("new")}>{t("Créer le père")}</button>
      </div>
      {!outside && <p className="muted small">{t("{{name}} passe sous le père choisi avec toute sa descendance ; ses descendants ne peuvent pas être choisis.", { name: nameOf(p, script) })}</p>}
    </div>
  );
}
/** ids of the descendants of a person in this tree (by father), the person included */
function descendantsOf(t, id) {
  const out = new Set([id]), todo = [id];
  while (todo.length) for (const k of t.children.get(todo.pop()) || []) if (!out.has(k.id)) { out.add(k.id); todo.push(k.id); }
  return out;
}

function ParentForm({ p, slug, role, father, script, onCancel, onDone, inTree = false, current = null, wives = [], defaultFamily = null,
                      initialTab = null, searchHere = false, exclude = null, confirmFirst = false }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState(initialTab || (inTree ? "existing" : "new"));
  const [q, setQ] = useState("");
  const [found, setFound] = useState([]);
  // V0.8.53: a new father bears the family name of his child (else the tree's); a new mother none (another family)
  const [f, setF] = useState({ nameAr: "", nameLat: "", familyAr: defaultFamily ? defaultFamily.ar : p.familyAr || "", familyLat: defaultFamily ? defaultFamily.lat : p.familyLat || "", fatherNameAr: "", fatherNameLat: "", living: "deceased", birthYear: "", deathYear: "" });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const gender = PARENT_GENDER[role];
  const [savedScope, saveScope] = useSearchScope();
  const [scopeHere, setScopeHere] = useState(searchHere);   // from « Modifier »: this tree first, without changing the remembered choice
  const scope = scopeHere ? "here" : savedScope;
  const setScope = v => { setScopeHere(false); saveScope(v); };
  const set = k => e => setF({ ...f, [k]: e.target.value });
  useEffect(() => {
    if (tab !== "existing" || q.trim().length < 2) { setFound([]); return; }
    const within = scope === "here" && slug ? `&family=${encodeURIComponent(slug)}` : "";
    const id = setTimeout(() => api(`/api/admin/tree/persons-search?gender=${gender}&q=${encodeURIComponent(q.trim())}${within}`)
      .then(d => setFound(d.persons.filter(x => x.id !== p.id))).catch(e => setMsg(e.message)), 250);
    return () => clearTimeout(id);
  }, [q, tab, scope]);   // eslint-disable-line react-hooks/exhaustive-deps
  const send = async (body, label = "") => {
    if (confirmFirst && role === "father" && !confirm(body.personId
      ? t("Placer {{name}} (et sa descendance) sous le père « {{f}} » ?", { name: who, f: label })
      : t("Créer le père « {{f}} » et placer {{name}} (et sa descendance) dessous ?", { name: who, f: label }))) return;
    setBusy(true); setMsg("");
    try { onDone(await api(`/api/admin/tree/persons/${p.id}/parents`, { method: "POST", body: { role, ...body, replace: current != null || (role === "father" ? p.fatherId : p.motherId) != null } })); }
    catch (e) { setMsg(e.message); setBusy(false); }
  };
  const who = nameOf(p, script);
  return (
    <div className="form person-edit">
      <h3>{role === "father" ? t("Père de {{name}}", { name: who }) : t("Mère de {{name}}", { name: who })}<HelpLink topic="arbre-editer" section={3} /></h3>
      {current && <p className="muted small">{role === "father" ? t("Père actuel : {{name}} — le choix ci-dessous le remplace.", { name: nameOf(current, script) })
                                                                 : t("Mère actuelle : {{name}} — le choix ci-dessous la remplace.", { name: nameOf(current, script) })}</p>}
      {role === "mother" && wives.filter(w => w.id !== current?.id).length > 0 && (
        <div className="actions wrap"><span className="muted small">{t("Parmi les épouses du père")} :</span>
          {wives.filter(w => w.id !== current?.id).map(w => <button key={w.id} type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => send({ personId: w.id })}><bdi dir="auto">{nameOf(w, script)}</bdi></button>)}
        </div>
      )}
      <div className="seg" role="tablist">
        <button type="button" className={tab === "new" ? "seg-btn active" : "seg-btn"} onClick={() => setTab("new")}>{t("Nouvelle personne")}</button>
        <button type="button" className={tab === "existing" ? "seg-btn active" : "seg-btn"} onClick={() => setTab("existing")}>{t("Personne existante")}</button>
      </div>
      {tab === "existing" ? (
        <div className="tree-search inline">
          <ScopeSeg scope={scope} setScope={setScope} />
          <input className="search" autoFocus placeholder={t("Prénom, puis père, grand-père… (arabe ou latin)")} value={q}
                 onChange={e => { setQ(e.target.value); revealSearch(e); }} onFocus={revealSearch} />
          {found.length > 0 && (
            <ul className="tree-results">
              {found.map(x => <li key={x.id}><button disabled={busy || Boolean(exclude?.has(x.id))} title={exclude?.has(x.id) ? t("Descendant de cette personne") : undefined}
                onClick={() => send({ personId: x.id }, searchLabel(x, script))}>
                <bdi dir="auto">{searchLabel(x, script)}</bdi>
                <span className="muted small"> · <bdi dir="auto">{treeNames(x, script) || t("hors arbre")}</bdi>{x.birthYear ? ` · ${x.birthYear}` : ""}</span>
              </button></li>)}
            </ul>
          )}
          {q.trim().length >= 2 && !found.length && <p className="muted small">{t("Aucun résultat : essayez le prénom seul, ou le prénom et le père.")}</p>}
          {role === "father" && inTree && <p className="muted small">{t("{{name}} passe sous ce père avec toute sa descendance ; s’il n’est pas encore dans cet arbre, il y entre (ses descendants ne peuvent pas être choisis).", { name: who })}</p>}
          {role === "father" && <p className="muted small">{t("Si ce père fait partie d’un arbre, {{name}} y est ajouté(e) parmi ses enfants.", { name: who })}</p>}
        </div>
      ) : (
        <form onSubmit={e => { e.preventDefault(); send({ person: { ...f, gender } }, [f.nameAr || f.nameLat, f.familyAr || f.familyLat].filter(Boolean).join(" ")); }} className="form">
          <div className="row2">
            <label>{t("Prénom (arabe)")}<input dir="rtl" required value={f.nameAr} onChange={set("nameAr")} autoFocus /></label>
            <label>{t("Prénom (latin)")}<input dir="ltr" value={f.nameLat} placeholder={t("Auto")} onChange={set("nameLat")} /></label>
          </div>
          <div className="row2">
            <label>{t("Nom du père (arabe)")}<input dir="rtl" value={f.fatherNameAr} onChange={set("fatherNameAr")} /></label>
            <label>{t("Nom du père (latin)")}<input dir="ltr" value={f.fatherNameLat} onChange={set("fatherNameLat")} /></label>
          </div>
          <div className="row2">
            <label>{t("Nom de famille (arabe)")}<input dir="rtl" value={f.familyAr} onChange={set("familyAr")} /></label>
            <label>{t("Nom de famille (latin)")}<input dir="ltr" value={f.familyLat} onChange={set("familyLat")} /></label>
          </div>
          <div className="row3">
            <label>{t("Statut")}<select value={f.living} onChange={set("living")}>{Object.entries(LIVING).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</select></label>
            <label>{t("Année de naissance")}<input inputMode="numeric" dir="ltr" value={f.birthYear} onChange={set("birthYear")} /></label>
            <label>{t("Année de décès")}<input inputMode="numeric" dir="ltr" value={f.deathYear} onChange={set("deathYear")} /></label>
          </div>
          <p className="muted small">{role === "father" && inTree
            ? t("Le nouveau père entre dans cet arbre et en devient la racine, au-dessus de {{name}} et de toute sa descendance ; sa fiche permet d’ajouter à son tour son père.", { name: who })
            : t("La nouvelle personne n’entre dans aucun arbre ; sa fiche permet d’ajouter à son tour son père et sa mère.")}</p>
          <div className="actions"><button className="btn btn-primary btn-sm" disabled={busy}>{busy ? "…" : t("Ajouter")}</button></div>
        </form>
      )}
      {father && role === "mother" && <p className="muted small">{t("Elle devient aussi l’épouse de {{name}} (si ce n’est pas déjà le cas).", { name: nameOf(father, script) })}</p>}
      {msg && <p className="error">{msg}</p>}
      <div className="actions"><button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Annuler")}</button></div>
    </div>
  );
}

function RemoveParent({ p, role, onDone, open, setOpen }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const run = async () => {
    setBusy(true); setMsg("");
    try { onDone(await api(`/api/admin/tree/persons/${p.id}/parents/${role}`, { method: "DELETE", body: text ? { confirm: text } : undefined })); setOpen(false); }
    catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  const label = role === "father" ? t("Retirer le père") : t("Retirer la mère");
  if (!open) return <button className="btn btn-ghost btn-sm" onClick={() => { setText(""); setMsg(""); setOpen(true); }}>{label}</button>;
  return (
    <div className="confirm-box">
      <p><strong>{role === "father" ? t("Retirer le père de cette fiche ?") : t("Retirer la mère de cette fiche ?")}</strong><br />
        <span className="small muted">{t("Un parent qui n’est dans aucun arbre et n’a pas d’autre enfant est gardé (retrouvable par « Personne existante »), sauf si vous tapez la phrase ci-dessous pour le supprimer aussi. Tout reste dans le journal.")}</span></p>
      <PhraseInput value={text} onChange={setText} label={t("Facultatif — pour supprimer aussi ce parent, tapez : {{phrase}}", { phrase: DELETE_PHRASE })} />
      {msg && <p className="error">{msg}</p>}
      <div className="actions">
        <button className="btn btn-sm danger-solid" disabled={busy || (text !== "" && !phraseOk(text))} onClick={run}>
          {phraseOk(text) ? t("Retirer et supprimer ce parent") : label}</button>
        <button className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>{t("Annuler")}</button>
      </div>
    </div>
  );
}

/** V0.8.112 « 🧬 Haplotype »: the STR kits of this person (tested, or same paternal line), for the administrator and the
 *  contributors of a Y-SNP tree only (the server answers an empty list to the others: genetic data) */
function HaploLinks({ p, tt }) {
  const [kits, setKits] = useState([]);
  useEffect(() => {
    let live = true;
    setKits([]);
    api(`/api/phylo/persons/${p.id}/haplotypes`).then(d => live && setKits(d.kits)).catch(() => {});
    return () => { live = false; };
  }, [p.id]);
  if (!kits.length) return null;
  return (<>
    <dt>🧬 {tt("Haplotype")}</dt>
    <dd className="haplo-links">{kits.map(k => (
      <span key={k.id}>
        <Link className="link" to={`/haplotypes?q=${encodeURIComponent(k.kit || `S${k.id}`)}`}><bdi dir="ltr">{k.kit || `S${k.id}`}</bdi></Link>
        {" "}<small className="muted">{k.role === "tested" ? tt("testé") : tt("même lignée paternelle")}{" · "}<bdi dir="ltr">{k.branch || k.declared || tt("à classer")}</bdi>{" · "}{tt("{{n}} marqueurs", { n: k.markers })}</small>
      </span>))}</dd>
  </>);
}
