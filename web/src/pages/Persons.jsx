import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { famLabel } from "../lib/treeLabel.js";
import { HelpLink } from "../components/help/Help.jsx";

// V0.8.46 — page « Personnes »: every person the user may see (admin: all, persons of no tree included; member: the
// trees he was given access to), 50 per page, filtered by tree, searched by chain of names (« Ali ben Mohamed »).
// Father and mother: the linked person (a link to her in the tree), else the name typed on the card. The state is in
// the address (?f=…&q=…&page=…): a link opens the same list.
const pick = (ar, a, b) => (ar ? a || b : b || a) || "";

export default function Persons() {
  const { t, i18n } = useTranslation();
  const ar = i18n.language === "ar";
  const [params, setParams] = useSearchParams();
  const family = params.get("f") || "all", q = params.get("q") || "", page = Math.max(1, Number(params.get("page")) || 1);
  const [text, setText] = useState(q);
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const timer = useRef(null);
  const top = useRef(null);

  const set = (next) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) { if (v === null || v === "" || (k === "f" && v === "all") || (k === "page" && v === 1)) p.delete(k); else p.set(k, String(v)); }
    setParams(p, { replace: true });
  };
  useEffect(() => {
    setLoading(true); setErr("");
    const qs = new URLSearchParams({ family, page: String(page) }); if (q) qs.set("q", q);
    let live = true;
    api(`/api/tree/persons?${qs}`).then(d => { if (live) { setData(d); setLoading(false); } }).catch(e => { if (live) { setErr(e.message); setLoading(false); } });
    return () => { live = false; };
  }, [family, q, page]);
  useEffect(() => { setText(q); }, [q]);
  const typed = v => {
    setText(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => set({ q: v.trim(), page: 1 }), 350);
  };
  const go = n => { set({ page: n }); top.current?.scrollIntoView({ block: "start", behavior: "smooth" }); };

  const fams = data?.facets?.families || [];
  const name = p => [pick(ar, p.nameAr, p.nameLat), pick(ar, p.familyAr, p.familyLat)].filter(Boolean).join(" ") || "?";
  const other = p => { const o = [ar ? p.nameLat : p.nameAr, ar ? p.familyLat : p.familyAr].filter(Boolean).join(" "); return o && o !== name(p) ? o : ""; };
  const treeLink = (p, slug) => `/tree?f=${encodeURIComponent(slug)}&p=${p.id}`;
  const parent = (x, label) => {
    if (!x) return null;
    if (x.masked) return <span><span className="muted">{label}</span> {t("Personne masquée")}</span>;
    if (x.id) return <span><span className="muted">{label}</span> {x.trees?.length ? <Link to={treeLink(x, x.trees[0].slug)}><bdi dir="auto">{name(x)}</bdi></Link> : <bdi dir="auto">{name(x)}</bdi>}</span>;
    return <span title={t("Nom écrit sur la fiche (personne non reliée)")}><span className="muted">{label}</span> <bdi dir="auto">{pick(ar, x.typedAr, x.typedLat)}</bdi> <span className="muted">✎</span></span>;
  };
  const pages = data?.pages || 0;

  return (
    <section className="container section persons-page" ref={top}>
      <div className="persons-head">
        <h1>👥 {t("Personnes")} <HelpLink topic="arbre-naviguer" section={6} /></h1>
        <p className="muted">{data?.admin ? t("Toutes les personnes de la base, arbres et hors arbre.") : t("Les personnes des arbres auxquels vous avez accès.")}</p>
        <p><Link className="btn btn-ghost btn-sm" to="/persons/relation">⚖️ {t("Parenté entre deux personnes")}</Link></p>
      </div>
      <div className="persons-tools">
        <input className="search" type="search" value={text} onChange={e => typed(e.target.value)} placeholder={t("Rechercher : prénom, « Ali ben Mohamed », nom de famille…")} aria-label={t("Rechercher une personne")} />
        <select className="search" value={family} onChange={e => set({ f: e.target.value, page: 1 })} aria-label={t("Arbre")}>
          <option value="all">{t("Tous les arbres")}</option>
          {fams.map(f => <option key={f.slug} value={f.slug}>{famLabel(f, ar)} ({f.persons})</option>)}
          {data?.admin && <option value="outside">{t("Hors arbre")} ({data.facets.outside})</option>}
        </select>
      </div>
      {err && <div className="error" role="alert">{err}</div>}
      {data && !err && (
        <p className="persons-count muted small" role="status">
          {q ? t("{{n}} personne(s) trouvée(s)", { n: data.total }) : t("{{n}} personne(s)", { n: data.total })}
          {data.capped && <> · {t("seuls les 1 000 meilleurs résultats sont listés : précisez la recherche")}</>}
          {loading && <> · {t("Chargement…")}</>}
        </p>
      )}
      {!data && !err && <p className="muted">{t("Chargement…")}</p>}
      {data && !data.admin && !fams.length && <p className="muted">{t("Aucun arbre ne vous est encore ouvert : l’administrateur vous donne l’accès après la validation de votre demande.")}</p>}
      {data && data.persons.length > 0 && (
        <ul className={loading ? "persons-list busy" : "persons-list"}>
          {data.persons.map(p => (
            <li key={p.id} className="person-row">
              <div className="pr-name">
                <span className={p.gender === "F" ? "pr-g f" : p.gender === "M" ? "pr-g m" : "pr-g"} aria-hidden="true">{p.gender === "F" ? "♀" : p.gender === "M" ? "♂" : "•"}</span>
                {p.trees.length ? <Link to={treeLink(p, p.trees[0].slug)}><strong><bdi dir="auto">{name(p)}</bdi></strong></Link> : <strong><bdi dir="auto">{name(p)}</bdi></strong>}
                {other(p) && <span className="muted"> · <bdi dir="auto">{other(p)}</bdi></span>}
                {(p.birthYear || p.deathYear) && <span className="muted small"> · {p.birthYear || "?"}{p.deathYear ? `–${p.deathYear}` : ""}</span>}
                {data.admin && p.hidden && <span className="pill small" title={t("Masquée pour les membres")}>🔒</span>}
              </div>
              <div className="pr-parents small">
                {parent(p.father, t("Père :"))}
                {parent(p.mother, t("Mère :"))}
                {!p.father && !p.mother && <span className="muted">{t("Parents inconnus")}</span>}
              </div>
              <div className="pr-trees small">
                <Link className="chip chip-kin" to={`/persons/${p.id}`} title={t("Parenté de cette personne")}>🔗 {t("Parenté")}</Link>
                {p.trees.length ? p.trees.map(tr => <Link key={tr.slug} className="chip" to={treeLink(p, tr.slug)}>🌳 <bdi dir="auto">{famLabel(tr, ar)}</bdi></Link>)
                  : <span className="chip chip-muted">{t("Hors arbre")}</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {data && !data.persons.length && data.total === 0 && (data.admin || fams.length > 0) && <p className="muted">{q ? t("Aucune personne ne correspond à cette recherche.") : t("Aucune personne.")}</p>}
      {pages > 1 && (
        <nav className="pager" aria-label={t("Pages")}>
          <button className="btn btn-ghost btn-sm" disabled={page <= 1 || loading} onClick={() => go(page - 1)}>‹ {t("Précédent")}</button>
          <span className="muted small">{t("Page {{p}} / {{n}}", { p: page, n: pages })}</span>
          <button className="btn btn-ghost btn-sm" disabled={page >= pages || loading} onClick={() => go(page + 1)}>{t("Suivant")} ›</button>
        </nav>
      )}
    </section>
  );
}
