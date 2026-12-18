import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";

// V0.8.89 — a whole population in a LOCAL database (scripts/pop-bulk-import.mjs): the places put right (a wilaya, a
// delegation or an imada renamed, or merged with another of the same name) and the synthesis exported (persons counted by
// imada and family name, a threshold under which the names of an imada are counted together; totals only).
const num = n => Number(n || 0).toLocaleString(locale());
const mb = b => (b / 1048576).toLocaleString(locale(), { maximumFractionDigits: 1 });

/** Administration → Population → « Lieux » */
export function Places({ stamp, onChanged }) {
  const { t } = useTranslation();
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState({});   // wilaya / wilaya|delegation unfolded
  const [edit, setEdit] = useState(null);   // { level, from, wilaya, delegation }
  const [msg, setMsg] = useState("");
  const load = () => api("/api/admin/pop/places").then(d => { setList(d.places); setError(""); }).catch(e => setError(e.message));
  useEffect(() => { load(); }, [stamp]);
  const tree = useMemo(() => {
    const w = new Map();
    for (const p of list || []) {
      if (!w.has(p.wilaya)) w.set(p.wilaya, { n: 0, d: new Map() });
      const W = w.get(p.wilaya); W.n += p.n;
      if (!W.d.has(p.delegation)) W.d.set(p.delegation, { n: 0, i: [] });
      const D = W.d.get(p.delegation); D.n += p.n; D.i.push(p);
    }
    return w;
  }, [list]);
  if (!list) return error ? <div className="error" role="alert">{error}</div> : <p className="muted small">{t("Chargement…")}</p>;
  const k = q.trim();
  const hit = s => !k || s.includes(k);
  const toggle = key => setOpen(o => ({ ...o, [key]: !o[key] }));
  const row = (level, name, n, wilaya, delegation, key, kids) => (
    <li key={key} className="pop-place">
      <span className="pop-place-line">
        {kids ? <button type="button" className="link-btn" aria-expanded={!!open[key] || !!k} onClick={() => toggle(key)}>{open[key] || k ? "−" : "+"}</button> : <span className="pop-place-dot">·</span>}
        <bdi>{name || t("(vide)")}</bdi> <span className="small muted">{num(n)}</span>
        <button type="button" className="link-btn small" onClick={() => setEdit({ level, from: name, wilaya, delegation })}>{t("Renommer…")}</button>
      </span>
      {edit && edit.level === level && edit.from === name && edit.wilaya === wilaya && edit.delegation === delegation &&
        <Rename edit={edit} onClose={() => setEdit(null)} onDone={m => { setEdit(null); setMsg(m); load(); onChanged?.(); }} />}
      {kids && (open[key] || k) && kids}
    </li>
  );
  return (
    <div className="pop-places">
      <p className="small muted">{t("Les lieux de la population : wilaya, délégation, imada et leur nombre de personnes. Renommer un lieu le corrige pour toutes ses personnes ; s’il prend le nom d’un lieu qui existe déjà au même niveau, les deux sont fusionnés. Rien n’est écrit sans votre confirmation ; chaque changement est noté dans le journal.")}</p>
      <label className="small">{t("Chercher un lieu")} <input value={q} onChange={e => setQ(e.target.value)} dir="auto" /></label>
      {msg && <div className="success" role="status">{msg}</div>}
      <ul className="pop-place-tree">
        {[...tree].filter(([w, W]) => hit(w) || [...W.d].some(([d, D]) => hit(d) || D.i.some(i => hit(i.imada)))).map(([w, W]) =>
          row("wilaya", w, W.n, w, "", w, (
            <ul>{[...W.d].filter(([d, D]) => !k || hit(w) || hit(d) || D.i.some(i => hit(i.imada))).map(([d, D]) =>
              row("delegation", d, D.n, w, d, `${w}|${d}`, (
                <ul>{D.i.filter(i => !k || hit(w) || hit(d) || hit(i.imada)).map(i => row("imada", i.imada, i.n, w, d, `${w}|${d}|${i.imada}`, null))}</ul>
              )))}</ul>
          )))}
      </ul>
    </div>
  );
}

function Rename({ edit, onClose, onDone }) {
  const { t } = useTranslation();
  const [to, setTo] = useState(edit.from);
  const [prev, setPrev] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const level = { wilaya: t("la wilaya"), delegation: t("la délégation"), imada: t("l’imada") }[edit.level];
  useEffect(() => {
    setPrev(null);
    if (!to.trim() || to.trim() === edit.from) return;
    const id = setTimeout(() => api(`/api/admin/pop/places/preview?${new URLSearchParams({ level: edit.level, from: edit.from, to: to.trim(), wilaya: edit.wilaya, delegation: edit.delegation })}`)
      .then(setPrev).catch(e => setError(e.message)), 300);
    return () => clearTimeout(id);
  }, [to]);   // eslint-disable-line react-hooks/exhaustive-deps
  const go = async () => {
    const text = prev.existing ? t("Fusionner {{what}} « {{from}} » avec « {{to}} » ({{n}} personne(s) déplacée(s)) ?", { what: level, from: edit.from, to: to.trim(), n: num(prev.persons) })
      : t("Renommer {{what}} « {{from}} » en « {{to}} » ({{n}} personne(s)) ?", { what: level, from: edit.from, to: to.trim(), n: num(prev.persons) });
    if (!confirm(text)) return;
    setBusy(true); setError("");
    try {
      const r = await api("/api/admin/pop/places/rename", { method: "POST", body: { level: edit.level, from: edit.from, to: to.trim(), wilaya: edit.wilaya, delegation: edit.delegation } });
      onDone(t("{{n}} personne(s) mise(s) à jour.", { n: num(r.persons) }));
    } catch (e) { setError(e.message); }
    setBusy(false);
  };
  return (
    <div className="pop-place-edit">
      <label className="small">{t("Nouveau nom")} <input value={to} onChange={e => setTo(e.target.value)} dir="auto" autoFocus /></label>
      {prev && <span className="small muted">{prev.existing ? t("Fusion : « {{to}} » existe déjà ({{n}} personne(s)).", { to: to.trim(), n: num(prev.existing) }) : t("{{n}} personne(s) concernée(s).", { n: num(prev.persons) })}</span>}
      <button type="button" className="btn btn-primary btn-sm" disabled={busy || !prev} onClick={go}>{prev?.existing ? t("Fusionner") : t("Renommer")}</button>
      <button type="button" className="link-btn small" onClick={onClose}>{t("Annuler")}</button>
      {error && <div className="error" role="alert">{error}</div>}
    </div>
  );
}

/** Administration → Population → « Exporter la synthèse » */
export function SynthExport() {
  const { t } = useTranslation();
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [min, setMin] = useState(5);
  const calc = async () => {
    setBusy(true); setError("");
    try { setRows((await api("/api/admin/pop/synth/thresholds")).thresholds); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const FREE = 360 * 1048576;   // place left online (Neon) told by the admin; a rough guide only
  return (
    <div className="pop-synth">
      <p className="small muted">{t("La synthèse compte les personnes par imada et par nom de famille (wilaya, délégation, imada, nom de famille, grande famille, nombre) : aucune personne n’y figure. Sous le seuil choisi, les noms d’une imada sont comptés ensemble sur une ligne « autres » : les totaux restent exacts. Le fichier CSV s’importe ensuite dans SmartDNA en ligne.")}</p>
      <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={calc}>{busy ? t("Calcul…") : rows ? t("Recalculer") : t("Comparer les seuils")}</button>
      {error && <div className="error" role="alert">{error}</div>}
      {rows && (
        <div className="pop-table-wrap">
          <table className="table small">
            <thead><tr><th></th><th className="num">{t("Seuil")}</th><th className="num">{t("Lignes")}</th><th className="num">{t("Noms gardés")}</th>
              <th className="num">{t("Lignes « autres »")}</th><th className="num">{t("Personnes nommées")}</th><th className="num">{t("Fichier CSV")}</th><th className="num">{t("Place en ligne")}</th></tr></thead>
            <tbody>{rows.map(r => (
              <tr key={r.min} className={min === r.min ? "on" : ""}>
                <td><input type="radio" name="synth-min" checked={min === r.min} onChange={() => setMin(r.min)} aria-label={t("Seuil {{n}}", { n: r.min })} /></td>
                <td className="num">{t("≥ {{n}}", { n: r.min })}</td><td className="num">{num(r.lines)}</td><td className="num">{num(r.names)}</td><td className="num">{num(r.others)}</td>
                <td className="num">{num(r.named)} ({((r.named * 100) / (r.total || 1)).toLocaleString(locale(), { maximumFractionDigits: 1 })} %)</td>
                <td className="num">{t("{{n}} Mo", { n: mb(r.csvBytes) })}</td>
                <td className={r.dbBytes > FREE * 0.5 ? "num pop-warn" : "num"}>{t("~{{n}} Mo", { n: mb(r.dbBytes) })}</td>
              </tr>
            ))}</tbody>
          </table>
          <p className="small muted">{t("Place en ligne : estimation grossière (environ 130 octets par ligne, index compris), à comparer à la place libre de la base en ligne.")}</p>
        </div>
      )}
      <p><a className="btn btn-primary btn-sm" href={`/api/admin/pop/synth/export.csv?min=${min}`} download>{t("Exporter la synthèse (seuil {{n}})", { n: min })}</a></p>
    </div>
  );
}
