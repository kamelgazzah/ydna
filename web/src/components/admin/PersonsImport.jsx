import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";

// V0.8.40 — Administration → Arbres → « Importer une liste de personnes »: a CSV or JSON file read in the browser,
// each column given a meaning (first name, father, grandfather, family name, sex, years, town, notes; any other column
// kept in the notes), checked by the server (errors, persons already there, towns of the Library), then imported:
// the persons go to « Personnes hors arbre », from where they join a tree. An import can be undone.
const FIELDS = [
  { id: "first", label: "Prénom" }, { id: "father", label: "Prénom du père" }, { id: "grandfather", label: "Prénom du grand-père" },
  { id: "family", label: "Nom de famille" }, { id: "gender", label: "Sexe" }, { id: "birth", label: "Année de naissance" },
  { id: "death", label: "Année de décès" }, { id: "place", label: "Ville / village" }, { id: "notes", label: "Notes" },
  { id: "other", label: "Autre (gardé dans les notes)" }, { id: "", label: "Ignorer" },
];
const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
/** The meaning of a column from its title (French, English, Arabic, Turkish) */
export function guess(h) {
  const k = norm(h);
  const has = (...w) => w.some(x => k.includes(x));
  if (has("grand", "جد", "dede")) return "grandfather";
  if (has("pere", "father", "الأب", "الاب", "والد", "baba")) return "father";
  if (has("famille", "family", "surname", "last", "اللقب", "لقب", "العائلة", "soyad") || k === "nom" || k === "name2") return "family";
  if (has("prenom", "first", "given", "الاسم", "اسم", "isim") || k === "ad" || k === "name" || k === "nom complet") return "first";
  if (has("sexe", "genre", "gender", "sex", "الجنس", "cinsiyet")) return "gender";
  if (has("naiss", "birth", "born", "ولادة", "الميلاد", "dogum")) return "birth";
  if (has("deces", "death", "died", "وفاة", "olum")) return "death";
  if (has("ville", "village", "lieu", "city", "town", "place", "origine", "المدينة", "القرية", "مكان", "البلدة", "sehir", "koy")) return "place";
  if (has("note", "remarque", "comment", "ملاحظ", "aciklama")) return "notes";
  return "other";
}

/** Text of a file: UTF-8, otherwise the old Windows code pages (Arabic, then Western) */
export function decode(buf) {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf).replace(/^﻿/, ""); } catch { /* not UTF-8 */ }
  const ar = new TextDecoder("windows-1256").decode(buf);
  return /[ء-ي]{3}/.test(ar) ? ar : new TextDecoder("windows-1252").decode(buf);
}
/** CSV with quotes; separator found on the first line: ; , tab or | */
export function parseCsv(text) {
  const first = text.split(/\r?\n/, 1)[0] || "";
  const sep = [";", "\t", ",", "|"].map(c => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"' && cell === "") q = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.some(x => x.trim())) rows.push(row); row = []; }
    else cell += c;
  }
  row.push(cell); if (row.some(x => x.trim())) rows.push(row);
  const head = (rows.shift() || []).map((h, i) => h.trim() || `#${i + 1}`);
  return { head, rows: rows.map(r => head.map((_, i) => (r[i] ?? "").trim())) };
}
function parseJson(text) {
  let d = JSON.parse(text.replace(/^﻿/, ""));
  if (!Array.isArray(d)) d = Array.isArray(d?.persons) ? d.persons : Object.values(d || {}).find(Array.isArray) || [];
  const list = d.filter(x => x && typeof x === "object");
  const head = [...new Set(list.flatMap(Object.keys))];
  const val = v => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
  return { head, rows: list.map(x => head.map(h => val(x[h]).trim())) };
}

export default function PersonsImport({ imports, onChanged }) {
  const { t } = useTranslation();
  const [file, setFile] = useState(null);          // { name, format, head, rows }
  const [map, setMap] = useState([]);
  const [skipDup, setSkipDup] = useState(true);
  const [check, setCheck] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

  const read = async f => {
    setMsg(null); setCheck(null); setFile(null);
    if (!f) return;
    try {
      const text = decode(await f.arrayBuffer());
      const json = /\.json$/i.test(f.name) || /^\s*[[{]/.test(text);
      const d = json ? parseJson(text) : parseCsv(text);
      if (!d.rows.length) throw new Error(t("Aucune ligne trouvée dans ce fichier."));
      if (d.rows.length > 5000) throw new Error(t("Trop de lignes : {{n}} au plus par import", { n: 5000 }));
      setFile({ name: f.name, format: json ? "json" : "csv", ...d });
      setMap(d.head.map(guess));
    } catch (e) { setMsg({ type: "error", text: e instanceof SyntaxError ? t("Fichier JSON illisible.") : e.message }); }
  };
  const rowsOut = useMemo(() => !file ? [] : file.rows.map(r => {
    const o = { other: [] };
    file.head.forEach((h, i) => {
      const f = map[i], v = r[i];
      if (!f || !v) return;
      if (f === "other") o.other.push([h, v]); else (o[f] = o[f] || []).push(v);
    });
    return o;
  }), [file, map]);
  const send = async commit => {
    setBusy(true); setMsg(null);
    try {
      const r = await api("/api/admin/tree/persons-import", { method: "POST", body: { rows: rowsOut, filename: file.name, format: file.format, commit, skipDuplicates: skipDup } });
      if (commit) {
        setMsg({ type: "ok", text: t("{{n}} personne(s) importée(s) : elles sont dans « Personnes hors arbre » ci-dessous, prêtes à rejoindre un arbre.", { n: r.stats.imported }) });
        setFile(null); setCheck(null); onChanged?.();
      } else setCheck(r);
    } catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
  };
  const undo = async b => {
    if (!confirm(t("Annuler l’import « {{name}} » ? Ses personnes encore hors arbre, sans conjoint ni enfant et non modifiées à la main, seront supprimées.", { name: b.filename || `#${b.id}` }))) return;
    setBusy(true);
    try { const r = await api(`/api/admin/tree/persons-imports/${b.id}`, { method: "DELETE" }); setMsg({ type: "ok", text: t("Import annulé : {{n}} personne(s) supprimée(s), {{k}} gardée(s).", { n: r.deleted, k: r.kept }) }); onChanged?.(); }
    catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
  };
  const named = map.includes("first");
  const toImport = check ? check.stats.ok + (skipDup ? 0 : check.stats.duplicates) : 0;
  const status = r => r.errors.length ? <span className="pi-bad">{r.errors.map(e => t(e)).join(" · ")}</span>
    : r.dup?.base ? <span className="pi-dup">{t("Déjà présente (fiche n° {{id}})", { id: r.dup.base })}</span>
    : r.dup ? <span className="pi-dup">{t("Doublon de la ligne {{n}}", { n: r.dup.row + 1 })}</span> : <span className="pi-ok">{t("À importer")}</span>;
  const nm = (a, l) => [l, a].filter(Boolean).join(" · ");

  return (
    <div className="card persons-import">
      <h2>{t("Importer une liste de personnes")}</h2>
      <p className="muted small">{t("Fichier CSV (séparateur ; , ou tabulation, première ligne = titres des colonnes) ou JSON (liste d’objets). Toutes les colonnes sont facultatives sauf le prénom ; une valeur en lettres arabes va dans le champ arabe, les autres dans le champ latin. Les personnes importées n’entrent dans aucun arbre : elles apparaissent dans « Personnes hors arbre », où vous pouvez les modifier et les ajouter à un arbre existant ou nouveau. Statut « inconnu » : masquées aux membres tant que vous ne décidez pas.")}</p>
      {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}</div>}
      <label className="btn btn-ghost btn-sm pi-file">📄 {t("Choisir un fichier (.csv, .json)")}
        <input type="file" accept=".csv,.tsv,.txt,.json,text/csv,application/json" onChange={e => { read(e.target.files[0]); e.target.value = ""; }} hidden /></label>

      {file && (
        <>
          <p className="small"><bdi>{file.name}</bdi> · {t("{{n}} ligne(s)", { n: file.rows.length.toLocaleString(locale()) })} · {t("Indiquez le sens de chaque colonne :")}</p>
          <div className="table-scroll"><table className="table small pi-map">
            <thead><tr><th>{t("Colonne du fichier")}</th><th>{t("Exemples")}</th><th>{t("Champ")}</th></tr></thead>
            <tbody>{file.head.map((h, i) => (
              <tr key={i}>
                <td><bdi>{h}</bdi></td>
                <td className="muted"><bdi dir="auto">{file.rows.slice(0, 3).map(r => r[i]).filter(Boolean).join(" · ").slice(0, 80)}</bdi></td>
                <td><select className="search" value={map[i]} aria-label={t("Champ de « {{name}} »", { name: h })} onChange={e => { setMap(m => m.map((x, j) => (j === i ? e.target.value : x))); setCheck(null); }}>
                  {FIELDS.map(f => <option key={f.id} value={f.id}>{t(f.label)}</option>)}
                </select></td>
              </tr>))}</tbody>
          </table></div>
          {!named && <p className="error small">{t("Choisissez au moins une colonne « Prénom ».")}</p>}
          <label className="small"><input type="checkbox" checked={skipDup} onChange={e => setSkipDup(e.target.checked)} /> {t("Ne pas importer les personnes déjà présentes (même prénom, même père et même nom) ni les doublons du fichier")}</label>
          <div className="actions">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || !named} onClick={() => send(false)}>{t("Vérifier")}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setFile(null); setCheck(null); }}>{t("Annuler")}</button>
          </div>
        </>
      )}

      {check && (
        <div className="pi-check">
          <p className="pi-stats">
            <span className="pi-ok">{t("{{n}} à importer", { n: check.stats.ok })}</span>
            {check.stats.duplicates > 0 && <span className="pi-dup">{t("{{n}} déjà présente(s) ou en double", { n: check.stats.duplicates })}</span>}
            {check.stats.errors > 0 && <span className="pi-bad">{t("{{n}} ligne(s) en erreur", { n: check.stats.errors })}</span>}
            <span className="muted">{t("{{n}} ville(s) trouvée(s) dans la Bibliothèque", { n: check.stats.places })}</span>
          </p>
          <div className="table-scroll"><table className="table small pi-preview">
            <thead><tr><th>#</th><th>{t("Prénom")}</th><th>{t("Filiation")}</th><th>{t("Nom de famille")}</th><th>{t("Sexe")}</th><th>{t("Années")}</th><th>{t("Ville / village")}</th><th>{t("État")}</th></tr></thead>
            <tbody>{[...check.problems.slice(0, 50), ...check.sample.filter(r => !r.errors.length && !r.dup)].slice(0, 80).sort((a, b) => a.i - b.i).map(r => (
              <tr key={r.i}>
                <td className="num">{r.i + 1}</td>
                <td><bdi dir="auto">{nm(r.p.firstAr, r.p.firstLat)}</bdi></td>
                <td><bdi dir="auto">{nm(r.p.fatherAr, r.p.fatherLat)}</bdi></td>
                <td><bdi dir="auto">{nm(r.p.familyAr, r.p.familyLat)}</bdi></td>
                <td>{r.p.gender || ""}</td>
                <td className="nowrap">{[r.p.birthYear, r.p.deathYear].some(Boolean) ? `${r.p.birthYear || "?"}–${r.p.deathYear || ""}` : ""}</td>
                <td>{r.place ? <span title={t("Trouvée dans la Bibliothèque")}>📍 <bdi>{r.place.label}</bdi></span> : <bdi dir="auto">{r.p.placeText || ""}</bdi>}</td>
                <td>{status(r)}</td>
              </tr>))}</tbody>
          </table></div>
          <p className="muted small">{t("Aperçu : les lignes à problème d’abord, puis les premières lignes à importer.")}</p>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy || !toImport} onClick={() => send(true)}>{t("Importer {{n}} personne(s)", { n: toImport })}</button>
        </div>
      )}

      {imports?.length > 0 && (
        <details className="pi-history">
          <summary className="small">{t("Imports précédents")} ({imports.length})</summary>
          <div className="table-scroll"><table className="table small">
            <thead><tr><th>{t("Date")}</th><th>{t("Fichier")}</th><th className="num">{t("Personnes")}</th><th className="num">{t("Dans un arbre")}</th><th>{t("Par")}</th><th></th></tr></thead>
            <tbody>{imports.map(b => (
              <tr key={b.id}>
                <td className="nowrap">{new Date(b.createdAt).toLocaleString(locale(), { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                <td><bdi>{b.filename || `#${b.id}`}</bdi></td>
                <td className="num">{b.persons}{b.stats?.undone ? <span className="muted"> ({t("{{n}} supprimée(s)", { n: b.stats.undone })})</span> : null}</td>
                <td className="num">{b.inTrees}</td>
                <td><bdi>{b.createdBy}</bdi></td>
                <td>{b.persons > b.inTrees && <button type="button" className="link-btn danger small" disabled={busy} onClick={() => undo(b)}>{t("Annuler l’import")}</button>}</td>
              </tr>))}</tbody>
          </table></div>
        </details>
      )}
    </div>
  );
}
