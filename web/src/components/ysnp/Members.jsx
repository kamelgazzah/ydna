import { useEffect, useMemo, useState, Fragment } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { countryList, countryName } from "../../lib/countries.js";
import { flagUrl } from "./Flags.jsx";
import { HelpLink } from "../help/Help.jsx";
import { LinkSearch } from "../library/Stories.jsx";
import { StrGrid } from "./Str.jsx";
import { BranchHint } from "./BranchResults.jsx";
import { resolveBranch } from "../../lib/snpFind.js";

// V0.8.6 — members attached to a branch (table phylo.sample). GENETIC DATA (GDPR art. 9): « private » by default
// (admin and contributors of the tree), « members » / « public » need a dated consent. Editors (admin, contributors)
// add and change them; readers see the members shared with them. The exact point is for the admin only.
const EVIDENCE = { declared: "Déclaré", snp: "SNP testé", str: "Prédit (STR)" };
const VIS = { private: "Privé", members: "Membres de l’arbre", public: "Public (agrégé)" };
const LABS = ["FTDNA", "YSEQ", "YFull", "Nebula", "FGC", "23andMe", "Autre"];
const dots = list => list.filter(Boolean).map((x, i) => <Fragment key={i}>{i > 0 && " · "}<bdi>{x}</bdi></Fragment>);

/** Display name of a member: the person of the family tree, else the names typed, else the kit */
export function memberName(m) {
  if (m.personId || m.personLat || m.personAr) {
    const first = m.personLat || m.personAr || "", father = m.fatherLat || m.fatherAr || "", fam = m.familyLat || m.familyAr || "";
    return [first, father && `ben ${father}`, fam].filter(Boolean).join(" ");
  }
  return m.nameLat || [m.firstName, m.familyName].filter(Boolean).join(" ") || m.nameAr || (m.kit ? `#${m.kit}` : "—");
}
const placeOf = m => m.placeName || m.placeNameAr || m.place || "";
const tribeOf = m => m.tribeLat || m.tribeAr || m.tribe || "";

/** Members of a branch and, if asked, of its sub-branches (each with the branch it is attached to) */
export function membersUnder(node, withKids) {
  const out = (node.members || []).map(m => ({ ...m, branch: node }));
  if (withKids) {
    const stack = [...node.children];
    while (stack.length) { const c = stack.pop(); for (const m of c.members || []) out.push({ ...m, branch: c }); stack.push(...c.children); }
  }
  return out;
}

export function Members({ node, tree, slug, canEdit, admin, onReload }) {
  const { t } = useTranslation();
  const loc = locale();
  const [edit, setEdit] = useState(null);          // null | "new" | member
  const [kids, setKids] = useState(false);
  const [strOf, setStrOf] = useState(null);         // V0.8.7 member whose STR grid is open
  useEffect(() => { setEdit(null); setStrOf(null); }, [node.id]);
  const own = node.members?.length || 0;
  const all = useMemo(() => membersUnder(node, true), [node]);
  const shown = kids ? all : membersUnder(node, false);
  if (!node.members) return null;                      // public shared link: never any member
  if (!canEdit && !all.length) return null;
  return (
    <div className="ph-members">
      <h3>{t("Membres")} <small className="muted">{own}{all.length > own ? ` (+${all.length - own} ${t("dans les sous-branches")})` : ""}</small><HelpLink topic="ysnp-membres" section={0} /></h3>
      {canEdit && <p className="muted small">🔒 {t("Données génétiques : un membre est privé (administrateur et contributeurs) tant que vous ne choisissez pas une autre visibilité, avec la date de son consentement.")}</p>}
      {all.length > own && <label className="check small"><input type="checkbox" checked={kids} onChange={e => setKids(e.target.checked)} /> {t("Inclure les sous-branches")}</label>}
      {shown.length > 0 && (
        <ul className="plain ph-members-list">
          {shown.map(m => (
            <li key={m.id} className={edit?.id === m.id ? "on" : ""}>
              <span className="ph-m-name">
                {m.country && <img className="lib-flag" src={flagUrl(m.country)} alt="" width="16" height="12" title={countryName(m.country, loc)} />}
                <strong><bdi>{memberName(m)}</bdi></strong>
                {canEdit && m.kit && <span className="muted small" dir="ltr"> #{m.kit}</span>}
                {m.branch.id !== node.id && <span className="ph-badge" dir="ltr">{m.branch.name}</span>}
                <span className={`ph-ev ev-${m.evidence}`}>{t(EVIDENCE[m.evidence] || m.evidence)}</span>
                {canEdit && m.visibility !== "private" && <span className="ph-badge">{t(VIS[m.visibility])}</span>}
              </span>
              <span className="muted small ph-m-meta">{dots([placeOf(m), m.country && !placeOf(m) ? countryName(m.country, loc) : "", tribeOf(m), [m.lab, m.test].filter(Boolean).join(" ")])}
                {m.storyId && <> · 📖 <Link to={`/library/stories/${m.storyId}`}><bdi>{m.storyTitle}</bdi></Link></>}</span>
              {canEdit && <button type="button" className="link-btn" onClick={() => setEdit(edit?.id === m.id ? null : m)}>{t("Modifier")}</button>}
              {(canEdit || m.strCount > 0) && <button type="button" className="link-btn ph-m-str" aria-expanded={strOf === m.id} onClick={() => setStrOf(strOf === m.id ? null : m.id)}>
                STR{m.strCount > 0 ? ` (${m.strCount})` : ""}</button>}
              {strOf === m.id && <StrGrid member={m} canEdit={canEdit} tree={tree} slug={slug} onSaved={() => onReload(node.id)} />}
              {edit?.id === m.id && <MemberForm key={m.id} m={m} node={m.branch} tree={tree} admin={admin} onCancel={() => setEdit(null)} onDone={() => { setEdit(null); onReload(node.id); }} />}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (edit === "new" ? <MemberForm node={node} tree={tree} admin={admin} onCancel={() => setEdit(null)} onDone={() => { setEdit(null); onReload(node.id); }} />
        : <button type="button" className="link-btn" onClick={() => setEdit("new")}>＋ {t("Rattacher un membre")}</button>)}
    </div>
  );
}

const EMPTY = { nameLat: "", nameAr: "", kit: "", country: "", region: "", place: "", tribe: "", placeId: null, placeLabel: "", tribeId: null, tribeLabel: "", lat: "", lng: "",
  evidence: "declared", lab: "", test: "", source: "", visibility: "private", consentAt: "", consentNote: "", storyId: null, storyLabel: "", notes: "" };

function MemberForm({ m, node, tree, admin, onCancel, onDone }) {
  const { t } = useTranslation();
  const loc = locale();
  const [v, setV] = useState(() => m ? { ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map(k => [k, m[k] ?? EMPTY[k]])), lat: m.lat ?? "", lng: m.lng ?? "",
    placeLabel: placeOf(m) && m.placeId ? placeOf(m) : "", tribeLabel: m.tribeId ? tribeOf(m) : "", storyLabel: m.storyTitle || "" } : EMPTY);
  const [person, setPerson] = useState(m?.personId ? { id: m.personId, name: memberName(m) } : null);
  const [q, setQ] = useState("");
  const [found, setFound] = useState([]);
  const [branch, setBranch] = useState(node.name);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [hist, setHist] = useState(null);
  const set = (k, x) => setV(o => ({ ...o, [k]: x }));
  const countries = useMemo(() => countryList(loc), [loc]);
  useEffect(() => {
    if (!admin || q.trim().length < 2) return setFound([]);
    const id = setTimeout(() => api(`/api/admin/tree/persons-search?gender=M&q=${encodeURIComponent(q.trim())}`).then(d => setFound(d.persons)).catch(() => {}), 250);
    return () => clearTimeout(id);
  }, [q, admin]);
  const names = useMemo(() => [...tree.byId.values()].map(n => n.name).sort(), [tree]);
  const save = async e => {
    e.preventDefault(); setError(""); setBusy(true);
    const target = resolveBranch(tree, branch)?.n;   // V0.8.106: a branch name or a SNP
    if (!target) { setError(t("Branche introuvable dans cet arbre")); setBusy(false); return; }
    const body = { nameLat: v.nameLat, nameAr: v.nameAr, kit: v.kit, country: v.country, region: v.region, place: v.placeId ? "" : v.place, tribe: v.tribeId ? "" : v.tribe,
      placeId: v.placeId, tribeId: v.tribeId, evidence: v.evidence, lab: v.lab, test: v.test, source: v.source, visibility: v.visibility, consentAt: v.consentAt || null,
      consentNote: v.consentNote, storyId: v.storyId, notes: v.notes, ...(admin ? { lat: v.lat, lng: v.lng, personId: person?.id || null } : {}) };
    try {
      if (m) await api(`/api/phylo/members/${m.id}`, { method: "PATCH", body: { ...body, ...(target.id !== m.nodeId ? { nodeId: target.id } : {}) } });
      else await api(`/api/phylo/nodes/${target.id}/members`, { method: "POST", body });
      onDone();
    } catch (err) { setError(err.message); setBusy(false); }
  };
  const remove = async () => {
    if (!confirm(t("Retirer ce membre de la branche ? (ses informations sont effacées)"))) return;
    try { await api(`/api/phylo/members/${m.id}`, { method: "DELETE" }); onDone(); } catch (err) { setError(err.message); }
  };
  const history = async () => { try { setHist((await api(`/api/phylo/members/${m.id}/history`)).history); } catch (err) { setError(err.message); } };
  return (
    <form className="ph-edit form ph-member-form" onSubmit={save}>
      {admin && (person ? <p className="small">{t("Personne de l’arbre")} : <strong><bdi>{person.name}</bdi></strong> <button type="button" className="link-btn" onClick={() => setPerson(null)}>{t("changer")}</button></p> : <>
        <label>{t("Personne de l’arbre familial (facultatif, recherche)")}<input value={q} onChange={e => setQ(e.target.value)} placeholder={t("Prénom…")} dir="auto" /></label>
        {found.length > 0 && <div className="ph-search-results">{found.map(p => (
          <button type="button" key={p.id} className="link-btn" onClick={() => { setPerson({ id: p.id, name: memberName({ ...p, personLat: p.nameLat, personAr: p.nameAr, personId: p.id }) }); setQ(""); }}>
            <bdi>{memberName({ ...p, personLat: p.nameLat, personAr: p.nameAr, personId: p.id })}</bdi>{p.birthYear && <span className="muted"> ({p.birthYear})</span>}</button>))}</div>}
      </>)}
      {!person && <div className="ph-m-grid">
        <label>{t("Nom (lettres latines)")}<input value={v.nameLat} maxLength={120} onChange={e => set("nameLat", e.target.value)} dir="ltr" /></label>
        <label>{t("Nom (arabe)")}<input value={v.nameAr} maxLength={120} onChange={e => set("nameAr", e.target.value)} dir="rtl" lang="ar" /></label>
      </div>}
      <div className="ph-m-grid">
        <label>{t("Code du kit (facultatif)")}<input value={v.kit} maxLength={40} onChange={e => set("kit", e.target.value)} dir="ltr" /></label>
        <label>{t("Branche")}<input value={branch} onChange={e => setBranch(e.target.value)} list="ph-branches" dir="ltr" placeholder={t("Branche ou SNP…")} /><BranchHint tree={tree} text={branch} /></label>
        <datalist id="ph-branches">{names.map(n => <option key={n} value={n} />)}</datalist>
      </div>
      <div className="ph-m-grid">
        <label>{t("Pays")}<select value={v.country} onChange={e => set("country", e.target.value)}><option value="">—</option>{countries.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}</select></label>
        <label>{t("Région")}<input value={v.region} maxLength={120} onChange={e => set("region", e.target.value)} dir="auto" /></label>
      </div>
      <div className="ph-m-grid">
        <div className="ph-m-pick"><span className="small muted">{t("Ville ou village")}</span>
          {v.placeId ? <p className="small">📍 <bdi>{v.placeLabel}</bdi> <button type="button" className="link-btn" onClick={() => setV(o => ({ ...o, placeId: null, placeLabel: "" }))}>✕</button></p>
            : <><LinkSearch kind="place" url={x => `/api/library/places?q=${encodeURIComponent(x)}&limit=6${v.country ? `&country=${v.country}` : ""}`} map={x => ({ ref: String(x.id), label: x.nameLat || x.nameAr, sub: x.region })}
                onPick={l => setV(o => ({ ...o, placeId: Number(l.ref), placeLabel: l.label }))} placeholder={t("Chercher dans les lieux de la Bibliothèque")} country={v.country || undefined} />
              <input value={v.place} maxLength={120} onChange={e => set("place", e.target.value)} placeholder={t("… ou l’écrire")} dir="auto" aria-label={t("Lieu")} /></>}
        </div>
        <div className="ph-m-pick"><span className="small muted">{t("Tribu")}</span>
          {v.tribeId ? <p className="small">🏕 <bdi>{v.tribeLabel}</bdi> <button type="button" className="link-btn" onClick={() => setV(o => ({ ...o, tribeId: null, tribeLabel: "" }))}>✕</button></p>
            : <><LinkSearch kind="tribe" url={x => `/api/library/tribes?q=${encodeURIComponent(x)}&limit=6`} map={x => ({ ref: String(x.id), label: x.nameLat || x.nameAr })}
                onPick={l => setV(o => ({ ...o, tribeId: Number(l.ref), tribeLabel: l.label }))} placeholder={t("Chercher dans les tribus de la Bibliothèque")} />
              <input value={v.tribe} maxLength={120} onChange={e => set("tribe", e.target.value)} placeholder={t("… ou l’écrire")} dir="auto" aria-label={t("Tribu")} /></>}
        </div>
      </div>
      {admin && <div className="ph-m-grid">
        <label>{t("Point exact : latitude (administrateur seul)")}<input value={v.lat} onChange={e => set("lat", e.target.value.replace(/[^\d.-]/g, ""))} inputMode="decimal" dir="ltr" placeholder={t("vide = la ville")} /></label>
        <label>{t("Longitude")}<input value={v.lng} onChange={e => set("lng", e.target.value.replace(/[^\d.-]/g, ""))} inputMode="decimal" dir="ltr" /></label>
      </div>}
      <div className="ph-m-grid">
        <label>{t("Niveau de preuve")}<select value={v.evidence} onChange={e => set("evidence", e.target.value)}>{Object.entries(EVIDENCE).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select></label>
        <label>{t("Laboratoire")}<select value={v.lab} onChange={e => set("lab", e.target.value)}><option value="">—</option>{LABS.map(l => <option key={l} value={l}>{l === "Autre" ? t("Autre") : l}</option>)}</select></label>
      </div>
      <div className="ph-m-grid">
        <label>{t("Test")}<input value={v.test} maxLength={80} onChange={e => set("test", e.target.value)} placeholder="Big Y-700, Y-111…" dir="ltr" /></label>
        <label>{t("Source")}<input value={v.source} maxLength={300} onChange={e => set("source", e.target.value)} dir="auto" /></label>
      </div>
      <div className="ph-m-pick"><span className="small muted">{t("Récit lié (facultatif)")}</span>
        {v.storyId ? <p className="small">📖 <bdi>{v.storyLabel}</bdi> <button type="button" className="link-btn" onClick={() => setV(o => ({ ...o, storyId: null, storyLabel: "" }))}>✕</button></p>
          : <LinkSearch kind="story" url={x => `/api/stories?q=${encodeURIComponent(x)}&limit=6`} map={x => ({ ref: String(x.id), label: x.title })} onPick={l => setV(o => ({ ...o, storyId: Number(l.ref), storyLabel: l.label }))} placeholder={t("Chercher un récit")} />}
      </div>
      <fieldset className="ph-m-vis">
        <legend className="small">{t("Visibilité")}</legend>
        {Object.entries(VIS).map(([k, l]) => <label key={k} className="check small"><input type="radio" name="vis" checked={v.visibility === k} onChange={() => set("visibility", k)} /> {t(l)}</label>)}
        <p className="muted small">{v.visibility === "private" ? t("Visible par l’administrateur et les contributeurs de cet arbre seulement.") : v.visibility === "members" ? t("Visible par tous les membres qui ont accès à cet arbre (sans le kit, les notes ni le consentement).") : t("Visible par les membres ; plus tard, compté et placé à la ville sur les pages publiques, jamais nommé.")}</p>
        <div className="ph-m-grid">
          <label>{t("Date du consentement")}{v.visibility !== "private" && " *"}<input type="date" value={v.consentAt} onChange={e => set("consentAt", e.target.value)} required={v.visibility !== "private"} /></label>
          <label>{t("Consentement : comment (facultatif)")}<input value={v.consentNote} maxLength={300} onChange={e => set("consentNote", e.target.value)} placeholder={t("formulaire signé, message…")} dir="auto" /></label>
        </div>
      </fieldset>
      <label>{t("Notes")}<textarea rows={2} maxLength={2000} value={v.notes} onChange={e => set("notes", e.target.value)} dir="auto" /></label>
      {error && <p className="error small">{error}</p>}
      <div className="actions">
        <button className="btn btn-primary btn-sm" disabled={busy}>{t("Enregistrer")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Annuler")}</button>
        {m && <button type="button" className="btn btn-ghost btn-sm" onClick={history}>{t("Historique")}</button>}
        {m && <button type="button" className="btn btn-ghost btn-sm danger" onClick={remove}>{t("Retirer")}</button>}
      </div>
      {hist && <ul className="plain small ph-m-hist">{hist.length ? hist.map((h, i) => <li key={i}>{new Date(h.at).toLocaleString(loc)} · <bdi>{h.by}</bdi> · {t(h.action === "sample-add" ? "Rattaché" : h.action === "sample-edit" ? "Modifié" : h.action === "str-import" ? "STR importés" : h.action === "str-edit" ? "STR modifiés" : h.action)} <bdi dir="ltr" className="muted">{h.node}</bdi></li>) : <li className="muted">—</li>}</ul>}
    </form>
  );
}
