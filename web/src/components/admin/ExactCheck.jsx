import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";

// V0.8.93 — exact correspondences between the population and the trees, on demand, for a filtered view of at most 200 lines
// (first name, father and family name known): « sure » when the line is the only one of the population with these three names
// and one single free person of the trees has exactly them (and the same grandfather when both know it); « to decide » otherwise.
const num = n => Number(n || 0).toLocaleString(locale());
const chainOf = c => [c.firstAr || c.firstLat, c.fatherAr || c.fatherLat, c.grandAr || c.grandLat].filter(Boolean).join(" ← ");
const query = o => new URLSearchParams(Object.entries(o).filter(([k, v]) => v !== "" && v != null && !["page", "sort", "dir"].includes(k))).toString();

/** the bar above the list: check, counts, « link all the sure ones », undo of the last batch */
export function ExactBar({ filters, total, result, onResult, onLinked }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [last, setLast] = useState(null);   // batch of the links just made
  const run = async () => {
    setBusy(true); setMsg(null);
    try { onResult(await api(`/api/admin/pop/exact-check?${query(filters)}`)); }
    catch (e) { setMsg({ error: e.message }); }
    setBusy(false);
  };
  const sure = (result?.items || []).filter(x => x.status === "sure");
  const linkAll = async () => {
    if (!confirm(t("Lier {{n}} ligne(s) de la population à la personne de l’arbre qui a exactement les mêmes noms ? Rien n’est créé ni changé dans les arbres ; le lot peut être annulé.", { n: sure.length }))) return;
    setBusy(true); setMsg(null);
    try {
      const r = await api("/api/admin/pop/links/commit", { method: "POST", body: { links: sure.map(x => ({ srcId: Number(x.srcId), personId: x.choice })), family: "exact" } });
      setLast(r.batch);
      setMsg({ ok: t("{{n}} lien(s) faits.", { n: r.linked }) + (r.skipped?.length ? " " + t("{{n}} ignoré(s) (déjà liés).", { n: r.skipped.length }) : "") });
      onLinked();
      onResult(await api(`/api/admin/pop/exact-check?${query(filters)}`));
    } catch (e) { setMsg({ error: e.message }); }
    setBusy(false);
  };
  const undo = async () => {
    setBusy(true);
    try {
      const r = await api(`/api/admin/pop/links/${last}/undo`, { method: "POST", body: {} });
      setLast(null); setMsg({ ok: t("Lot annulé : {{n}} lien(s) retiré(s).", { n: r.unlinked }) });
      onLinked();
      onResult(await api(`/api/admin/pop/exact-check?${query(filters)}`));
    } catch (e) { setMsg({ error: e.message }); }
    setBusy(false);
  };
  return (
    <div className="pop-exact small">
      <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={run}
              title={t("Compare les lignes de la vue (prénom, père et nom renseignés, 200 au plus) avec les personnes des arbres")}>
        🔎 {busy ? t("Vérification…") : t("Vérifier dans les arbres")}</button>
      {result?.tooMany && <span className="pop-warn">{t("{{n}} lignes avec prénom, père et nom : affinez les filtres (200 au plus).", { n: num(result.total) })}</span>}
      {result && !result.tooMany && <>
        <span>{t("{{n}} ligne(s) vérifiée(s)", { n: num(result.total) })} · <b className="pop-exact-sure">✔ {t("{{n}} sûre(s)", { n: result.sure })}</b> · {t("{{n}} à décider", { n: result.decide })} · {t("{{n}} déjà liée(s)", { n: result.linked })} · {t("{{n}} sans correspondance", { n: result.none })}</span>
        {sure.length > 0 && <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={linkAll}>🔗 {t("Lier toutes les occurrences sûres ({{n}})", { n: sure.length })}</button>}
      </>}
      {total == null ? null : !result && total > 200 && <span className="muted">{t("La vérification porte sur 200 lignes au plus.")}</span>}
      {msg?.ok && <span className="ok">{msg.ok}{last && <> · <button type="button" className="link-btn" disabled={busy} onClick={undo}>{t("Annuler ce lot")}</button></>}</span>}
      {msg?.error && <span className="error">{msg.error}</span>}
    </div>
  );
}

/** the cell of a line once checked */
export function ExactCell({ x, onPick }) {
  const { t } = useTranslation();
  if (!x) return <td className="muted">·</td>;
  if (x.status === "linked") return <td className="muted">{t("déjà liée")}</td>;
  if (x.status === "none") return <td className="muted">—</td>;
  if (x.status === "sure") {
    const c = x.cands.find(k => k.id === x.choice);
    return <td><span className="pop-exact-sure">✔ {t("Sûr")}</span> <Link to={`/tree?f=${encodeURIComponent(c.slug)}&p=${c.id}`}><bdi dir="auto">{c.tree}</bdi></Link></td>;
  }
  return <td><button type="button" className="link-btn pop-linkbtn" onClick={onPick}>🔗 {t("Choisir")}</button>
    <span className="muted"> · {x.occ > 1 ? t("{{n}} occurrences", { n: x.occ }) : ""}{x.occ > 1 && x.cands.length ? " · " : ""}{t("{{n}} dans les arbres", { n: x.cands.length })}</span></td>;
}

/** « 🔗 Choisir »: the homonyms of the population and the persons of the trees with exactly these names; the admin pairs them */
export function ExactPick({ srcId, onDone, onClose }) {
  const { t } = useTranslation();
  const [d, setD] = useState(null);
  const [pick, setPick] = useState({});   // srcId → tree person id
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    setD(null); setPick({});
    api(`/api/admin/pop/exact-check/one?srcId=${srcId}`).then(x => { setD(x); setTimeout(() => ref.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50); })
      .catch(e => setMsg({ error: e.message }));
  }, [srcId]);
  const used = useMemo(() => new Set(Object.values(pick).filter(Boolean).map(Number)), [pick]);
  const links = Object.entries(pick).filter(([, v]) => v).map(([s, p]) => ({ srcId: Number(s), personId: Number(p) }));
  const save = async () => {
    if (!confirm(t("Faire {{n}} lien(s) ? Rien n’est créé ni changé dans les arbres.", { n: links.length }))) return;
    setBusy(true); setMsg(null);
    try { await api("/api/admin/pop/links/commit", { method: "POST", body: { links, family: "exact" } }); onDone(); onClose(); }
    catch (e) { setMsg({ error: e.message }); setBusy(false); }
  };
  return (
    <div className="pop-link card" ref={ref} role="region" aria-label={t("Choisir les liens")}>
      <div className="pop-sib-head"><h3>🔗 {t("Choisir les liens")}</h3><button type="button" className="link-btn" onClick={onClose}>{t("Fermer")}</button></div>
      {msg?.error && <div className="error">{msg.error}</div>}
      {!d && !msg && <p className="muted small">{t("Chargement…")}</p>}
      {d && <>
        <p className="small muted">{t("Lignes de la population avec les mêmes prénom, père et nom ({{n}}) et personnes des arbres qui ont exactement ces noms ({{k}}). Une personne de l’arbre ne va qu’à une seule ligne.", { n: d.lines.length, k: d.cands.length })}</p>
        {!d.cands.length && <p className="small">{t("Aucune personne des arbres n’a exactement ces noms.")}</p>}
        <table className="table small pop-table">
          <thead><tr><th>id</th><th>{t("Nom complet")}</th><th>{t("Grand-père")}</th><th>{t("Imada")}</th><th>{t("Décès")}</th><th>{t("Personne de l’arbre")}</th></tr></thead>
          <tbody>{d.lines.map(p => (
            <tr key={p.srcId}>
              <td className="num muted">{p.srcId}</td><td dir="auto">{p.fullName}</td><td dir="auto">{p.grandfather}</td><td dir="auto">{p.imada}</td><td>{p.deathDate || ""}</td>
              <td>{p.treePersonId ? <span className="muted">{t("déjà liée")}</span> : (
                <select value={pick[p.srcId] || ""} onChange={e => setPick(x => ({ ...x, [p.srcId]: e.target.value }))} aria-label={t("Personne de l’arbre")}>
                  <option value="">{t("— pas de lien —")}</option>
                  {d.cands.map(c => <option key={c.id} value={c.id} disabled={!!c.takenBy || (used.has(c.id) && Number(pick[p.srcId]) !== c.id)}>
                    {chainOf(c)} · {c.tree}{c.deathYear ? ` · † ${c.deathYear}` : ""}{c.takenBy ? ` · ${t("déjà liée à la ligne {{id}}", { id: c.takenBy })}` : ""}</option>)}
                </select>)}</td>
            </tr>))}</tbody>
        </table>
        <div className="actions"><button className="btn btn-primary btn-sm" disabled={busy || !links.length} onClick={save}>{t("Valider {{n}} lien(s)", { n: links.length })}</button></div>
      </>}
    </div>
  );
}

/** V0.8.94 — « Correspondances par id »: a person of a tree that kept the id of its source equal to the id of a population line,
 * same first name and same family name, both free; all linked in one undoable batch */
export function IdLinks({ onLinked }) {
  const { t } = useTranslation();
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [last, setLast] = useState(null);
  const load = () => api("/api/admin/pop/id-links").then(setD);
  const run = async () => { setBusy(true); setMsg(null); try { await load(); } catch (e) { setMsg({ error: e.message }); } setBusy(false); };
  const link = async () => {
    if (!confirm(t("Lier {{n}} ligne(s) de la population à la personne d’arbre de même id, même prénom et même nom ? Rien n’est créé ni changé dans les arbres ; le lot peut être annulé.", { n: d.sure }))) return;
    setBusy(true); setMsg(null);
    try { const r = await api("/api/admin/pop/id-links/commit", { method: "POST", body: {} }); setLast(r.batch); setMsg({ ok: t("{{n}} lien(s) faits.", { n: r.linked }) }); onLinked(); await load(); }
    catch (e) { setMsg({ error: e.message }); }
    setBusy(false);
  };
  const undo = async () => {
    setBusy(true);
    try { const r = await api(`/api/admin/pop/links/${last}/undo`, { method: "POST", body: {} }); setLast(null); setMsg({ ok: t("Lot annulé : {{n}} lien(s) retiré(s).", { n: r.unlinked }) }); onLinked(); await load(); }
    catch (e) { setMsg({ error: e.message }); }
    setBusy(false);
  };
  return (
    <div className="pop-exact pop-idlinks small">
      <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={run}
              title={t("Personnes des arbres qui ont gardé l’id de leur source, égal à l’id d’une ligne de la population")}>🔎 {busy ? t("Recherche…") : t("Correspondances par id")}</button>
      {d && <span>{t("{{n}} paire(s) de même id", { n: num(d.pairs) })} · <b className="pop-exact-sure">✔ {t("{{n}} sûre(s)", { n: num(d.sure) })}</b>
        {" · "}{t("écartées : prénom différent {{a}}, nom différent {{b}}, déjà liées {{c}}", { a: num(d.first), b: num(d.family), c: num(d.popLinked + d.taken) })}
        {d.done > 0 && <> · {t("{{n}} déjà liée(s)", { n: num(d.done) })}</>}</span>}
      {d?.sure > 0 && <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={link}>🔗 {t("Lier les {{n}} correspondances par id", { n: num(d.sure) })}</button>}
      {msg?.ok && <span className="ok">{msg.ok}{last && <> · <button type="button" className="link-btn" disabled={busy} onClick={undo}>{t("Annuler ce lot")}</button></>}</span>}
      {msg?.error && <span className="error">{msg.error}</span>}
      {d?.sample?.length > 0 && (
        <details className="pop-idlinks-sample">
          <summary>{t("Aperçu ({{n}} premières)", { n: d.sample.length })}</summary>
          <table className="table small pop-table">
            <thead><tr><th>id</th><th>{t("Population")}</th><th>{t("Imada")}</th><th>{t("Personne de l’arbre")}</th><th>{t("Arbre")}</th></tr></thead>
            <tbody>{d.sample.map(x => (
              <tr key={x.srcId}><td className="num muted">{x.srcId}</td><td dir="auto">{x.fullName}</td><td dir="auto">{x.imada}</td>
                <td dir="auto">{[x.tFirst, x.tFather].filter(Boolean).join(" ← ")}{x.tFamily ? ` · ${x.tFamily}` : ""}</td>
                <td>{x.slug ? <Link to={`/tree?f=${encodeURIComponent(x.slug)}&p=${x.id}`}><bdi dir="auto">{x.tree}</bdi></Link> : "—"}</td></tr>))}</tbody>
          </table>
        </details>
      )}
    </div>
  );
}
