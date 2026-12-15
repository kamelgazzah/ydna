import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { famLabel } from "../../lib/treeLabel.js";
import PersonsImport from "./PersonsImport.jsx";
import LibPick from "./LibPick.jsx";

// V0.8.28 — Administration → Arbres → « Personnes hors arbre »: the persons of no tree (spouses, mothers, fathers of
// spouses… created from a card), why they exist, and the tree of their family name: join it, create it, or choose
// another tree. Grouped by family name: one button for the whole group.
// V0.8.40 also the persons of an imported list (filter by import), with their town, and a form to correct each one.
const fmt = d => (d ? new Date(d).toLocaleDateString(locale(), { day: "2-digit", month: "short", year: "numeric" }) : "");
const key = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9؀-ۿ]+/g, "");
const PAGE = 40;

export default function OutsidePersons({ onChanged }) {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [shown, setShown] = useState(PAGE);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => api("/api/admin/tree/outside").then(setData).catch(e => setMsg({ type: "error", text: e.message }));
  useEffect(() => { load(); }, []);

  const famName = x => (x.familyLat || "").trim() || (x.familyAr || "").trim();
  const groups = useMemo(() => {
    if (!data) return [];
    const words = key(q);
    const list = data.persons.filter(x => {
      if (filter === "noname" && famName(x)) return false;
      if (filter === "match" && !x.match) return false;
      if (filter === "create" && (x.match || !famName(x))) return false;
      if (filter === "import" && !x.importId) return false;
      if (filter.startsWith("imp:") && String(x.importId) !== filter.slice(4)) return false;
      return !words || key([x.nameAr, x.nameLat, x.familyAr, x.familyLat, x.fatherNameAr, x.fatherNameLat, x.placeText, x.placeLat, x.placeAr, ...x.links.flatMap(l => [l.nameAr, l.nameLat])].join(" ")).includes(words);
    });
    const m = new Map();
    for (const x of list) {
      const k = x.match ? `t:${x.match.slug}` : famName(x) ? `n:${key(x.familyLat) || key(x.familyAr)}` : "none";
      const g = m.get(k) || m.set(k, { k, name: x.match ? x.match.nameLat || x.match.nameAr || x.match.slug : famName(x), match: x.match, persons: [] }).get(k);
      g.persons.push(x);
    }
    return [...m.values()].sort((a, b) => (a.k === "none") - (b.k === "none") || b.persons.length - a.persons.length || a.name.localeCompare(b.name));
  }, [data, q, filter]);

  const join = async (ids, slug) => {
    setBusy(true); setMsg(null);
    try {
      const r = await api("/api/admin/tree/outside/join", { method: "POST", body: { ids, slug } });
      const trees = [...new Set(r.results.filter(x => x.added).map(x => x.nameLat || x.nameAr || x.slug))];
      setMsg({ type: "ok", text: [t("{{n}} personne(s) ajoutée(s) à un arbre.", { n: r.done }), trees.length ? `(${trees.join(", ")})` : "",
        r.created.length ? t("Arbre(s) créé(s) : {{list}}.", { list: r.created.join(", ") }) : ""].filter(Boolean).join(" ") });
      await load(); onChanged?.();
    } catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
  };
  const save = async (id, body) => {
    setBusy(true); setMsg(null);
    let ok = false;
    try { await api(`/api/admin/tree/persons/${id}`, { method: "PATCH", body }); await load(); ok = true; }
    catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
    return ok;
  };
  const setName = (id, familyAr, familyLat) => save(id, { familyAr, familyLat });
  const imports = (data?.imports || []).filter(b => data.persons.some(x => x.importId === b.id));

  const total = data?.persons.length ?? 0;
  let left = shown;
  return (
    <>
    <PersonsImport imports={data?.imports} onChanged={() => { load(); onChanged?.(); }} />
    <div className="card outside-persons">
      <h2>{t("Personnes hors arbre")} {data && <small>{total}</small>}</h2>
      <p className="muted small">{t("Épouses, époux, mères, pères… ajoutés depuis une fiche et rattachés à aucun arbre. Chaque arbre correspond à un nom de famille : rejoignez l’arbre de ce nom, créez-le, ou choisissez un autre arbre. La personne y entre comme racine, à côté de son conjoint ; un nouvel arbre n’est visible des membres qu’après l’attribution de l’accès.")}</p>
      {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}</div>}
      <div className="row-tools">
        <input className="search" value={q} onChange={e => { setQ(e.target.value); setShown(PAGE); }} placeholder={t("Rechercher un nom…")} aria-label={t("Rechercher un nom…")} />
        <select className="search" value={filter} onChange={e => { setFilter(e.target.value); setShown(PAGE); }} aria-label={t("Filtre")}>
          <option value="all">{t("Toutes")}</option>
          <option value="match">{t("Un arbre de ce nom existe")}</option>
          <option value="create">{t("Arbre à créer")}</option>
          <option value="noname">{t("Sans nom de famille")}</option>
          {imports.length > 0 && <option value="import">{t("Importées d’une liste")}</option>}
          {imports.map(b => <option key={b.id} value={`imp:${b.id}`}>{t("Import « {{name}} »", { name: b.filename || `#${b.id}` })} ({b.persons - b.inTrees})</option>)}
        </select>
      </div>
      {!data ? <p className="muted">{t("Chargement…")}</p> : !total ? <p className="muted">{t("Toutes les personnes font partie d’un arbre.")}</p> : !groups.length ? <p className="muted">{t("Aucun résultat")}</p> : (
        <div className="op-groups">
          {groups.map(g => {
            if (left <= 0) return null;
            const persons = g.persons.slice(0, left); left -= persons.length;
            return (
              <section key={g.k} className="op-group">
                <header>
                  <h3>{g.k === "none" ? t("Sans nom de famille") : <bdi dir="auto">{g.name}</bdi>} <small className="muted">{g.persons.length}</small></h3>
                  {g.k !== "none" && (g.match
                    ? <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => join(g.persons.map(x => x.id), g.match.slug)}>{t("Rejoindre l’arbre « {{name}} » ({{n}})", { name: g.name, n: g.persons.length })}</button>
                    : <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => join(g.persons.map(x => x.id))}>{t("Créer l’arbre « {{name}} » et y ajouter ({{n}})", { name: g.name, n: g.persons.length })}</button>)}
                  {g.match && <Link className="link small" to={`/tree?f=${g.match.slug}`}>{t("Voir l’arbre")}</Link>}
                </header>
                <ul className="op-list">
                  {persons.map(x => <Row key={x.id} x={x} families={data.families} busy={busy} join={join} setName={setName} save={save} />)}
                </ul>
              </section>
            );
          })}
          {left <= 0 && <button className="btn btn-ghost btn-sm" onClick={() => setShown(s => s + PAGE)}>{t("Afficher plus")}</button>}
        </div>
      )}
    </div>
    </>
  );
}

function Row({ x, families, busy, join, setName, save }) {
  const { t } = useTranslation();
  const [other, setOther] = useState("");
  const [ar, setAr] = useState(""), [lat, setLat] = useState("");
  const [edit, setEdit] = useState(null);
  const name = [x.nameLat || x.nameAr, x.familyLat || x.familyAr].filter(Boolean).join(" ");
  const nm = l => [l.nameLat || l.nameAr, l.familyLat || l.familyAr].filter(Boolean).join(" ");
  const LINK = {
    spouse: x.gender === "M" ? "Époux de {{name}}" : "Épouse de {{name}}",
    mother: "Mère de {{name}}", father: "Père de {{name}}",
  };
  const father = [x.fatherNameLat, x.fatherNameAr].filter(Boolean);
  const place = x.placeId ? x.placeLat || x.placeAr : x.placeText;
  const open = () => setEdit({ nameAr: x.nameAr || "", nameLat: x.nameLat || "", fatherNameAr: x.fatherNameAr || "", fatherNameLat: x.fatherNameLat || "",
    familyAr: x.familyAr || "", familyLat: x.familyLat || "", gender: x.gender || "", birthYear: x.birthYear || "", deathYear: x.deathYear || "",
    place: x.placeId ? { id: x.placeId, label: x.placeLat || x.placeAr } : null, placeText: x.placeText || "", notes: x.notes || "" });
  const submit = async e => {
    e.preventDefault();
    const { place: pl, ...b } = edit;
    if (await save(x.id, { ...b, placeId: pl?.id ?? null })) setEdit(null);
  };
  const f = k => ({ value: edit[k], onChange: e => setEdit(o => ({ ...o, [k]: e.target.value })) });
  const links = x.links.map(l => t(LINK[l.kind], { name: nm(l) }) + (l.trees?.length ? ` (${l.trees.join(", ")})` : ""));
  const has = Boolean((x.familyLat || "").trim() || (x.familyAr || "").trim());
  const person = p => p ? (p.trees?.length ? <Link to={`/tree?f=${p.trees[0]}&p=${p.id}`}><bdi dir="auto">{nm(p)}</bdi></Link> : <bdi dir="auto">{nm(p)}</bdi>) : null;
  const cand = c => <>
    <Link to={`/tree?f=${c.trees[0]}&p=${c.id}`}><bdi dir="auto">{nm(c)}</bdi></Link>
    {(c.fatherLat || c.fatherAr) && <span className="muted"> · <bdi dir="auto">{t("père : {{name}}", { name: c.fatherLat || c.fatherAr })}</bdi></span>}
    {c.birthYear && <span className="muted"> · {c.birthYear}</span>}<span className="muted"> · 🌳 {c.trees.join(", ")}</span></>;
  return (
    <li className="op-row">
      <div className="op-who">
        <strong><bdi dir="auto">{name}</bdi></strong>{x.nameAr && x.nameLat && <span className="muted"> · <bdi dir="rtl">{[x.nameAr, x.familyAr].filter(Boolean).join(" ")}</bdi></span>}
        <p className="muted small">
          {father.length > 0 && <><bdi dir="auto">{t("Filiation : {{name}}", { name: father.join(" · ") })}</bdi> · </>}
          {links.length ? links.map((l, i) => <span key={i}>{i > 0 && " · "}<bdi dir="auto">{l}</bdi></span>) : x.importId ? <bdi>{t("Importée de « {{name}} »", { name: x.importFile || `#${x.importId}` })}</bdi> : t("Aucun lien")}
          {place && <> · <span title={x.placeId ? t("Trouvée dans la Bibliothèque") : t("Lieu non trouvé dans la Bibliothèque")}>{x.placeId ? "📍" : "❔"} <bdi dir="auto">{place}</bdi></span></>}
          {x.createdAt && <> · {t("créée le {{d}}", { d: fmt(x.createdAt) })}{x.createdBy && <> {t("par {{name}}", { name: x.createdBy })}</>}</>}
          {(x.birthYear || x.deathYear) && ` · ${x.birthYear || "?"}${x.deathYear ? `–${x.deathYear}` : ""}`}{x.notes && <> · <bdi dir="auto">{x.notes.slice(0, 80)}</bdi></>}
          {" "}<button type="button" className="link-btn small" onClick={() => (edit ? setEdit(null) : open())} aria-expanded={!!edit}>✎ {t("Modifier")}</button>
        </p>
        {/* V0.8.46: father and mother (linked person, else the name typed), and possible attachments in the trees */}
        <p className="small op-parents">
          <span><span className="muted">{t("Père :")}</span> {person(x.father) || (father.length ? <><bdi dir="auto">{father.join(" · ")}</bdi> <span className="muted" title={t("Nom écrit sur la fiche (personne non reliée)")}>✎</span></> : <span className="muted">?</span>)}</span>
          <span><span className="muted">{t("Mère :")}</span> {person(x.mother) || (x.motherNameLat || x.motherNameAr ? <><bdi dir="auto">{[x.motherNameLat, x.motherNameAr].filter(Boolean).join(" · ")}</bdi> <span className="muted" title={t("Nom écrit sur la fiche (personne non reliée)")}>✎</span></> : <span className="muted">?</span>)}</span>
        </p>
        {x.hints && (
          <div className="op-hints small">
            <strong>{t("Rattachements possibles")}</strong>
            {x.hints.same.map(c => <div key={`s${c.id}`}>🟰 {t("Même personne ?")} {cand(c)}</div>)}
            {x.hints.father.map(c => <div key={`f${c.id}`}>👤 {t("Son père ?")} {cand(c)}</div>)}
          </div>
        )}
        {edit && (
          <form className="op-edit" onSubmit={submit}>
            <label>{t("Prénom (arabe)")}<input dir="rtl" {...f("nameAr")} /></label>
            <label>{t("Prénom (latin)")}<input dir="ltr" {...f("nameLat")} /></label>
            <label>{t("Filiation (arabe)")}<input dir="rtl" {...f("fatherNameAr")} placeholder="محمد بن علي" /></label>
            <label>{t("Filiation (latin)")}<input dir="ltr" {...f("fatherNameLat")} placeholder="Mohamed ben Ali" /></label>
            <label>{t("Nom de famille (arabe)")}<input dir="rtl" {...f("familyAr")} /></label>
            <label>{t("Nom de famille (latin)")}<input dir="ltr" {...f("familyLat")} /></label>
            <label>{t("Sexe")}<select {...f("gender")}><option value="">?</option><option value="M">{t("Homme")}</option><option value="F">{t("Femme")}</option></select></label>
            <label>{t("Naissance")}<input inputMode="numeric" {...f("birthYear")} /></label>
            <label>{t("Décès")}<input inputMode="numeric" {...f("deathYear")} /></label>
            <div className="op-edit-wide"><LibPick kind="place" label={t("Ville / village (Bibliothèque)")} value={edit.place} onChange={pl => setEdit(o => ({ ...o, place: pl }))} /></div>
            <label className="op-edit-wide">{t("Lieu tel qu’écrit dans la liste")}<input dir="auto" {...f("placeText")} /></label>
            <label className="op-edit-wide">{t("Notes")}<textarea rows={3} dir="auto" {...f("notes")} /></label>
            <div className="actions op-edit-wide">
              <button className="btn btn-primary btn-sm" disabled={busy || !(edit.nameAr.trim() || edit.nameLat.trim())}>{t("Enregistrer")}</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEdit(null)}>{t("Annuler")}</button>
            </div>
          </form>
        )}
      </div>
      <div className="op-act">
        {has ? (x.match
          ? <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => join([x.id], x.match.slug)}>{t("Rejoindre « {{name}} »", { name: x.match.nameLat || x.match.nameAr || x.match.slug })}</button>
          : <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => join([x.id])}>{t("Créer l’arbre « {{name}} »", { name: (x.familyLat || x.familyAr).trim() })}</button>)
          : <form className="op-name" onSubmit={e => { e.preventDefault(); if (ar.trim() || lat.trim()) setName(x.id, ar, lat); }}>
              <input dir="rtl" value={ar} onChange={e => setAr(e.target.value)} placeholder={t("Nom de famille (arabe)")} aria-label={t("Nom de famille (arabe)")} />
              <input dir="ltr" value={lat} onChange={e => setLat(e.target.value)} placeholder={t("Nom de famille (latin)")} aria-label={t("Nom de famille (latin)")} />
              <button className="btn btn-ghost btn-sm" disabled={busy || !(ar.trim() || lat.trim())}>{t("Enregistrer")}</button>
            </form>}
        {families.length > 0 && (
          <select className="search op-other" value={other} disabled={busy} aria-label={t("Autre arbre…")} onChange={e => { const v = e.target.value; setOther(""); if (v) join([x.id], v); }}>
            <option value="">{t("Autre arbre…")}</option>
            {families.map(f => <option key={f.slug} value={f.slug}>{famLabel(f)}</option>)}
          </select>
        )}
      </div>
    </li>
  );
}
