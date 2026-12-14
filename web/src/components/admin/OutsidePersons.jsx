import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { famLabel } from "../../lib/treeLabel.js";

// V0.8.28 — Administration → Arbres → « Personnes hors arbre »: the persons of no tree (spouses, mothers, fathers of
// spouses… created from a card), why they exist, and the tree of their family name: join it, create it, or choose
// another tree. Grouped by family name: one button for the whole group.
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
      return !words || key([x.nameAr, x.nameLat, x.familyAr, x.familyLat, ...x.links.flatMap(l => [l.nameAr, l.nameLat])].join(" ")).includes(words);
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
  const setName = async (id, familyAr, familyLat) => {
    setBusy(true); setMsg(null);
    try { await api(`/api/admin/tree/persons/${id}`, { method: "PATCH", body: { familyAr, familyLat } }); await load(); }
    catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
  };

  const total = data?.persons.length ?? 0;
  let left = shown;
  return (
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
                  {persons.map(x => <Row key={x.id} x={x} families={data.families} busy={busy} join={join} setName={setName} />)}
                </ul>
              </section>
            );
          })}
          {left <= 0 && <button className="btn btn-ghost btn-sm" onClick={() => setShown(s => s + PAGE)}>{t("Afficher plus")}</button>}
        </div>
      )}
    </div>
  );
}

function Row({ x, families, busy, join, setName }) {
  const { t } = useTranslation();
  const [other, setOther] = useState("");
  const [ar, setAr] = useState(""), [lat, setLat] = useState("");
  const name = [x.nameLat || x.nameAr, x.familyLat || x.familyAr].filter(Boolean).join(" ");
  const nm = l => [l.nameLat || l.nameAr, l.familyLat || l.familyAr].filter(Boolean).join(" ");
  const LINK = {
    spouse: x.gender === "M" ? "Époux de {{name}}" : "Épouse de {{name}}",
    mother: "Mère de {{name}}", father: "Père de {{name}}",
  };
  const links = x.links.map(l => t(LINK[l.kind], { name: nm(l) }) + (l.trees?.length ? ` (${l.trees.join(", ")})` : ""));
  const has = Boolean((x.familyLat || "").trim() || (x.familyAr || "").trim());
  return (
    <li className="op-row">
      <div className="op-who">
        <strong><bdi dir="auto">{name}</bdi></strong>{x.nameAr && x.nameLat && <span className="muted"> · <bdi dir="rtl">{[x.nameAr, x.familyAr].filter(Boolean).join(" ")}</bdi></span>}
        <p className="muted small">
          {links.length ? links.map((l, i) => <span key={i}>{i > 0 && " · "}<bdi dir="auto">{l}</bdi></span>) : t("Aucun lien")}
          {x.createdAt && <> · {t("créée le {{d}}", { d: fmt(x.createdAt) })}{x.createdBy && <> {t("par {{name}}", { name: x.createdBy })}</>}</>}
          {x.birthYear && ` · ${x.birthYear}`}{x.notes && <> · <bdi dir="auto">{x.notes.slice(0, 80)}</bdi></>}
        </p>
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
