import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { Link } from "react-router-dom";
import { locale } from "../../i18n/index.js";
import { exportView, SURFACE } from "../../lib/treeviz.js";
import { ClanChart, MEASURES, CHART_TYPES, SWATCHES, TILE_COLORS, TILE_VALUES, TILE_LAYOUTS, TILE_LISTS, measureOf, showMeasure, one } from "./ClanCharts.jsx";
import { PublishPanel, PublishedCharts } from "./ChartPublish.jsx";
import { Places, SynthExport } from "./PopSynth.jsx";
import ViewBar from "./ViewBar.jsx";
import PopSpeed from "./PopSpeed.jsx";   // V0.9.4
import SearchStatus from "./SearchStatus.jsx";
import { fold, sameName } from "../../lib/fold.js";
import { ExactBar, ExactCell, ExactPick, IdLinks } from "./ExactCheck.jsx";
import SynthData, { PerimeterPick, perimLabel, useLots, usePlaces } from "./PopSynthData.jsx";

// V0.8.56 — Administration → Population: import of a population list (TSV file: one person a line, columns separated
// by a tab, first line = column names) into the separate schema « pop », sent in packets of 2000 lines; then the
// persons imported: count by place, most frequent family names, list with search and filters. Nothing enters a tree.
const COLUMNS = ["id", "name", "prenom", "prenom_pere", "prenom_grandpere", "fam_name", "wilaya", "delegation", "imada", "sexe", "death_date"];
const PACKET = 2000;
const fmt = d => (d ? new Date(d).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }) : "—");
const num = n => Number(n || 0).toLocaleString(locale());
const mb = b => `${(Number(b || 0) / 1048576).toLocaleString(locale(), { maximumFractionDigits: 1 })} Mo`;

/** TSV text → { columns, rows, unknown }; rows are objects keyed by the known column names */
export function readTsv(text) {
  // empty fields exported by « bcp » are NUL bytes: removed
  const lines = text.replace(/^\uFEFF/, "").replace(/\u0000/g, "").split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) return { columns: [], rows: [], unknown: [] };
  const head = lines[0].split("\t").map(h => h.trim().toLowerCase());
  const rows = lines.slice(1).map(l => {
    const v = l.split("\t"), o = {};
    head.forEach((h, i) => { if (COLUMNS.includes(h)) o[h] = v[i] ?? ""; });
    return o;
  });
  return { columns: head.filter(h => COLUMNS.includes(h)), rows, unknown: head.filter(h => !COLUMNS.includes(h)) };
}

function Import({ onDone }) {
  const { t } = useTranslation();
  const [file, setFile] = useState(null);
  const [data, setData] = useState(null);
  const [progress, setProgress] = useState(null);
  const [msg, setMsg] = useState(null);
  const [note, setNote] = useState("");   // V0.8.104: comment of the import, shown in Population
  const input = useRef(null);

  const choose = async f => {
    setMsg(null); setProgress(null); setData(null); setFile(f || null);
    if (!f) return;
    const d = readTsv(await f.text());
    if (!d.columns.includes("id")) setMsg({ type: "error", text: t("Colonne « id » absente : la première ligne doit donner les noms des colonnes, séparés par une tabulation.") });
    setData(d);
  };
  const run = async () => {
    setMsg(null);
    const total = { added: 0, updated: 0, rejected: 0, kept: 0 };
    try {
      const { id } = await api("/api/admin/pop/batches", { method: "POST", body: { fileName: file.name, note } });
      for (let i = 0; i < data.rows.length; i += PACKET) {
        setProgress({ done: i, total: data.rows.length });
        const r = await api(`/api/admin/pop/batches/${id}/rows`, { method: "POST", body: { rows: data.rows.slice(i, i + PACKET) } });
        total.added += r.added; total.updated += r.updated; total.rejected += r.rejected; total.kept += r.kept || 0;
      }
      await api(`/api/admin/pop/batches/${id}/finish`, { method: "POST", body: {} });
      setProgress({ done: data.rows.length, total: data.rows.length });
      setMsg({ type: "ok", text: t("Import terminé : {{added}} ajoutée(s), {{updated}} mise(s) à jour, {{rejected}} rejetée(s).", { added: num(total.added), updated: num(total.updated), rejected: num(total.rejected) })
        + (total.kept ? ` ${t("{{n}} personne(s) modifiée(s) à la main conservée(s) telle(s) quelle(s).", { n: num(total.kept) })}` : "") });
      setData(null); setFile(null); setNote(""); if (input.current) input.current.value = "";
      onDone();
    } catch (e) {
      setMsg({ type: "error", text: `${e.message} — ${t("Relancez l’import avec le même fichier : les lignes déjà reçues sont mises à jour, sans doublon.")}` });
    }
  };
  const busy = progress && progress.done < progress.total && !msg;

  return (
    <div className="pop-import">
      <p className="muted small">{t("Fichier TSV en UTF-8 : une personne par ligne, colonnes séparées par une tabulation, première ligne = noms des colonnes. Colonnes lues : {{cols}}. Les personnes vont dans une table séparée et n’entrent dans aucun arbre. La colonne id (identifiant de la source) évite les doublons : réimporter le même fichier met les lignes à jour.", { cols: COLUMNS.join(", ") })}</p>
      <input ref={input} type="file" accept=".tsv,.txt,text/tab-separated-values,text/plain" disabled={busy} onChange={e => choose(e.target.files[0])} />
      {data && (
        <p className="small">
          {t("{{n}} ligne(s) lue(s) dans {{file}}.", { n: num(data.rows.length), file: file?.name })}{" "}
          {t("Colonnes reconnues : {{list}}.", { list: data.columns.join(", ") || "—" })}{" "}
          {data.unknown.length > 0 && t("Colonnes ignorées : {{list}}.", { list: data.unknown.join(", ") })}
        </p>
      )}
      <label className="pop-note-field">
        <span>{t("Commentaire sur ce fichier (facultatif) : ce qu’il contient, comment les personnes ont été choisies. Il s’affiche en tête de Population et dans le journal des imports.")}</span>
        <textarea rows={4} dir="auto" value={note} maxLength={4000} disabled={busy} onChange={e => setNote(e.target.value)} />
      </label>
      <label className="small pop-note-file">{t("ou le lire dans un fichier texte :")}{" "}
        <input type="file" accept=".txt,.md,text/plain" disabled={busy} onChange={async e => { const f = e.target.files[0]; if (f) setNote((await f.text()).replace(/^\uFEFF/, "").slice(0, 4000)); e.target.value = ""; }} />
      </label>
      {progress && <progress className="pop-progress" max={progress.total} value={progress.done} aria-label={t("Progression")} />}
      {progress && <span className="small muted"> {num(progress.done)} / {num(progress.total)}</span>}
      {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}</div>}
      <div className="actions">
        <button className="btn btn-primary" disabled={!data || !data.rows.length || !data.columns.includes("id") || busy} onClick={run}>{t("Importer")}</button>
      </div>
    </div>
  );
}

/** V0.8.104 — comment of an import: shown, edited by the administrator (line breaks kept) */
function BatchNote({ batch, onSaved, compact = false }) {
  const { t } = useTranslation();
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState("");
  const save = async () => {
    setErr("");
    try { await api(`/api/admin/pop/batches/${batch.id}/note`, { method: "PATCH", body: { note: edit } }); setEdit(null); onSaved(); }
    catch (e) { setErr(e.message); }
  };
  if (edit != null) return (
    <div className="pop-note-edit">
      <textarea rows={compact ? 4 : 7} dir="auto" value={edit} maxLength={4000} onChange={e => setEdit(e.target.value)} aria-label={t("Commentaire")} />
      {err && <div className="error small">{err}</div>}
      <div className="actions"><button className="btn btn-primary btn-sm" onClick={save}>{t("Enregistrer")}</button>
        <button className="btn btn-ghost btn-sm" onClick={() => setEdit(null)}>{t("Annuler")}</button></div>
    </div>
  );
  return (
    <div className={compact ? "pop-note pop-note-compact" : "pop-note"}>
      {batch.note ? <div className="pop-note-text" dir="auto" title={compact ? batch.note : undefined}>{batch.note}</div> : <span className="muted">—</span>}
      <button className="btn btn-ghost btn-sm" onClick={() => setEdit(batch.note || "")} title={t("Modifier le commentaire")}>✎{!compact && ` ${t("Modifier")}`}</button>
    </div>
  );
}

/** Family name picker: most frequent names first, narrowed at each letter typed (the server folds the ways of writing).
 *  V0.8.103: one request at a time (a new letter cancels the previous one, in the page and in the database), from 2 letters,
 *  300 ms after the last one; answers kept a few minutes; a complete list is narrowed in the page when the typing goes on;
 *  the state shown in the list (searching, n names, too long + retry, counts being updated). */
const PICK_FILTERS = ["delegation", "imada", "firstKey", "family", "clan", "familyHas", "familyWord", "father", "grandfather",
  "scope", "named", "homonym", "inTree", "clanVs", "gender", "script", "q"];
const PICK_OWN = { first: PICK_FILTERS[2] };   // the filter of the picker itself (first name: firstKey), left out
const PICK_TTL = 3 * 60_000, PICK_MAX = 100, PICK_DELAY = 300;
const pickCache = new Map();   // base|prefix → { at, data }
const pickGet = key => { const x = pickCache.get(key); return x && Date.now() - x.at < PICK_TTL ? x.data : null; };
const pickPut = (key, data) => { pickCache.delete(key); pickCache.set(key, { at: Date.now(), data }); if (pickCache.size > PICK_MAX) pickCache.delete(pickCache.keys().next().value); };
function pickNarrow(base, k) {
  // a complete answer for a shorter typing of the same filters: narrowed here (names beginning with it first, then the others)
  for (let n = k.length - 1; n >= 2; n--) {
    const d = pickGet(`${base}|${k.slice(0, n)}`);
    if (!d || !d.complete) continue;
    const keep = d.families.filter(x => (x.key || "").includes(k));
    const starts = keep.filter(x => x.key.startsWith(k)), inside = keep.filter(x => !x.key.startsWith(k));
    return { ...d, families: [...starts, ...inside], local: true };
  }
  return null;
}
// V0.9.4 live = false (option « Listes à jour selon les filtres » off): no list asked to the server, the value typed is applied
// with Entrée (ways of writing set aside as for a name chosen)
function FamilyPick({ value, filters, onPick, of = "family", shown = "", live = true }) {
  const { t } = useTranslation();
  const label = { family: [t("Nom de famille…"), t("Nom de famille")], clan: [t("Grande famille…"), t("Grande famille")],
    father: [t("Père…"), t("Père")], grandfather: [t("Grand-père…"), t("Grand-père")], first: [t("Prénom…"), t("Prénom")] }[of];
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [active, setActive] = useState(0);
  const [st, setSt] = useState({ phase: "idle" });   // idle | short | loading | done | error
  const [retry, setRetry] = useState(0);
  const box = useRef(null);
  const base = useMemo(() => new URLSearchParams([["of", of], ...PICK_FILTERS.filter(k => k !== (PICK_OWN[of] || of) && filters[k])
    .map(k => [k, String(filters[k])])]).toString(), [of, ...PICK_FILTERS.map(k => filters[k])]);
  let k = fold(text.trim());
  if (of === "first") k = k.replace(/\s+/g, ""); else k = k.replace(/\s+/g, " ");
  useEffect(() => {
    if (!open || !live) return;
    if (k.length === 1) { setSt({ phase: "short" }); return; }
    const key = `${base}|${k}`;
    const show = d => { setItems(d.families); setActive(0); setSt({ phase: "done", complete: d.complete, stale: d.stale }); };
    const hit = pickGet(key) || pickNarrow(base, k);
    if (hit) { show(hit); return; }
    setSt(s => ({ ...s, phase: "loading" }));
    const ctl = new AbortController();
    const id = setTimeout(() => {
      api(`/api/admin/pop/families?${base}&prefix=${encodeURIComponent(text.trim())}`, { signal: ctl.signal })
        .then(d => { pickPut(key, d); show(d); })
        .catch(e => { if (e.name !== "AbortError" && !ctl.signal.aborted) setSt({ phase: "error", error: e.message }); });
    }, k ? PICK_DELAY : 0);
    return () => { clearTimeout(id); ctl.abort(); };
  }, [open, k, base, retry, live]);
  useEffect(() => {
    const out = e => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", out);
    return () => document.removeEventListener("mousedown", out);
  }, []);
  const pick = x => { if (of === "first") onPick(x.key || "", x.family || ""); else onPick(x.family || ""); setText(""); setOpen(false); };   // first name: its folded key
  const list = st.phase === "short" ? [] : items;
  const typed = () => { const v = text.trim(); if (!v) return; if (of === "first") onPick(k, v); else onPick(v); setText(""); setOpen(false); };
  const key = e => {
    if (!live) { if (e.key === "Enter") { e.preventDefault(); typed(); } else if (e.key === "Escape") setOpen(false); return; }
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive(a => Math.min(a + 1, list.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive(a => Math.max(a - 1, 0)); }
    else if (e.key === "Enter" && open && st.phase === "done" && list[active]) { e.preventDefault(); pick(list[active]); }
    else if (e.key === "Escape") setOpen(false);
  };
  if (value) return <button type="button" className="chip on pop-fam-chosen" onClick={() => onPick("")} title={t("Retirer le filtre")}>{of !== "family" && <small>{label[1]} : </small>}<span dir="auto">{shown || value}</span> ✕</button>;
  const loading = st.phase === "loading";
  return (
    <div className="pop-fam" ref={box}>
      <input className={loading && open ? "search pop-fam-busy" : "search"} dir="auto" value={text} placeholder={label[0]} aria-label={label[1]}
             role="combobox" aria-expanded={open} aria-autocomplete="list" aria-busy={loading}
             onFocus={() => setOpen(true)} onChange={e => { setText(e.target.value); setOpen(true); }} onKeyDown={key} />
      {open && !live && (
        <ul className="pop-fam-list pop-fam-typed" role="listbox">
          {text.trim()
            ? <li role="option" aria-selected="true" className="on" onMouseDown={e => { e.preventDefault(); typed(); }}><span dir="auto">{t("Appliquer « {{v}} »", { v: text.trim() })}</span></li>
            : <li className="muted pop-fam-note">{t("Listes non mises à jour : tapez la valeur puis Entrée.")}</li>}
        </ul>
      )}
      {open && live && (
        <ul className={loading ? "pop-fam-list pop-fam-loading" : "pop-fam-list"} role="listbox" aria-busy={loading}>
          {st.phase === "short" && <li className="muted pop-fam-note">{t("Tapez au moins 2 lettres.")}</li>}
          {loading && <li className="muted pop-fam-note" role="status"><span className="ss-spin" aria-hidden="true" /> {t("Recherche des noms…")}</li>}
          {st.phase === "error" && (
            <li className="pop-fam-note pop-fam-err" role="alert">
              <span>{st.error}</span>
              <button type="button" className="btn btn-ghost btn-sm" onMouseDown={e => { e.preventDefault(); setRetry(r => r + 1); }}>{t("Réessayer")}</button>
            </li>
          )}
          {st.phase !== "error" && list.map((x, i) => (
            <li key={x.key ?? (x.family || "-")} role="option" aria-selected={i === active} className={i === active ? "on" : ""}
                onMouseEnter={() => setActive(i)} onMouseDown={e => { e.preventDefault(); if (!loading) pick(x); }}>
              <span dir="auto">{x.family || t("(sans nom)")}</span><b>{num(x.n)}</b>
            </li>
          ))}
          {st.phase === "done" && !list.length && <li className="muted">{t("Aucun nom.")}</li>}
          {st.phase === "done" && list.length > 0 && (
            <li className="muted pop-fam-foot" aria-live="polite">
              {st.complete ? t("{{n}} nom(s)", { n: num(list.length) }) : t("{{n}} noms les plus fréquents : tapez la suite pour préciser", { n: num(list.length) })}
              {st.stale && <> · {t("comptes en cours de mise à jour")}</>}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/** V0.8.68 — imada picker: the list narrowed at each letter (beginning first, then inside), ways of writing aside;
 *  a name typed in full (ways of writing aside) is applied at once. One entry per imada name (the filter is by name):
 *  its delegations and its number of persons shown. */
const foldName = s => String(s || "").normalize("NFKC").replace(/[ً-ٰٟـ]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه")
  .replace(/ى/g, "ي").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
function ImadaPick({ value, places, onPick, placeholder }) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef(null);
  const all = useMemo(() => {
    const m = new Map();
    for (const p of places || []) {
      if (!p.imada) continue;
      const x = m.get(p.imada) || { imada: p.imada, k: foldName(p.imada), n: 0, dels: new Set() };
      x.n += p.n; if (p.delegation) x.dels.add(p.delegation);
      m.set(p.imada, x);
    }
    return [...m.values()].map(x => ({ ...x, dels: [...x.dels] }));
  }, [places]);
  const k = foldName(text);
  const items = useMemo(() => {
    if (!k) return [...all].sort((a, b) => b.n - a.n).slice(0, 100);
    const starts = all.filter(x => x.k.startsWith(k) || x.k.split(" ").some(w => w.startsWith(k)));
    const inside = all.filter(x => !starts.includes(x) && x.k.includes(k));
    const rank = x => (x.k === k ? 0 : x.k.startsWith(k) ? 1 : 2);   // the name itself, then the names that begin with it, then a later word
    const byName = (a, b) => rank(a) - rank(b) || b.n - a.n;
    return [...starts.sort(byName), ...inside.sort((a, b) => b.n - a.n)].slice(0, 100);
  }, [all, k]);
  useEffect(() => { setActive(0); }, [k]);
  useEffect(() => {
    const out = e => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", out);
    return () => document.removeEventListener("mousedown", out);
  }, []);
  const pick = x => { onPick(x.imada); setText(""); setOpen(false); };
  // the full name typed: applied at once, unless a longer name begins with it (then Enter, it is first in the list)
  useEffect(() => {
    if (!k) return;
    const same = all.filter(x => x.k === k);
    if (same.length === 1 && !all.some(x => x.k !== k && x.k.startsWith(k))) pick(same[0]);
  }, [k, all]);
  const key = e => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive(a => Math.min(a + 1, items.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive(a => Math.max(a - 1, 0)); }
    else if (e.key === "Enter" && items[active]) { e.preventDefault(); pick(items[active]); }
    else if (e.key === "Escape") setOpen(false);
  };
  if (value) return <button type="button" className="chip on pop-fam-chosen" onClick={() => onPick("")} title={t("Retirer le filtre")}><small>{t("Imada")} : </small><span dir="auto">{value}</span> ✕</button>;
  return (
    <div className="pop-fam" ref={box}>
      <input className="search" dir="auto" value={text} placeholder={placeholder || t("Imada…")} aria-label={t("Imada")}
             role="combobox" aria-expanded={open} aria-autocomplete="list"
             onFocus={() => setOpen(true)} onChange={e => { setText(e.target.value); setOpen(true); }} onKeyDown={key} />
      {open && (
        <ul className="pop-fam-list" role="listbox">
          {items.map((x, i) => (
            <li key={x.imada} role="option" aria-selected={i === active} className={i === active ? "on" : ""}
                onMouseEnter={() => setActive(i)} onMouseDown={e => { e.preventDefault(); pick(x); }}>
              <span dir="auto">{x.imada}{x.dels.length > 0 && <small className="muted"> · {x.dels.join(", ")}</small>}</span><b>{num(x.n)}</b>
            </li>
          ))}
          {!items.length && <li className="muted">{t("Aucune imada.")}</li>}
        </ul>
      )}
    </div>
  );
}

const EDIT_FIELDS = [["fullName", "Nom complet"], ["first", "Prénom"], ["father", "Père"], ["grandfather", "Grand-père"], ["family", "Nom de famille"],
  ["clan", "Grande famille"], ["wilaya", "Wilaya"], ["delegation", "Délégation"], ["imada", "Imada"]];
const LAT_FIELDS = [["firstLat", "Prénom (latin)"], ["fatherLat", "Père (latin)"], ["grandfatherLat", "Grand-père (latin)"], ["familyLat", "Nom de famille (latin)"],
  ["clanLat", "Grande famille (latin)"]];
const NAME_KEYS = ["first", "father", "grandfather", "family", "clan"];
const NAME_LABEL = { first: "Prénom", father: "Père", grandfather: "Grand-père", family: "Nom de famille", clan: "Grande famille" };
// the wider family still equal to the family name follows it (not once set by hand)
const clanFollows = p => !p.clanEdited && (p.clan || "") === (p.family || "");
const TO_AR = new Set(["lat", "mixed"]);   // a cell with Latin letters: to write again in Arabic

/** Correction of one person of the population; kept as it is when the same file is imported again */
function EditRow({ person, cols, onSaved, onCancel }) {
  const { t } = useTranslation();
  const [v, setV] = useState(() => ({ ...person, gender: person.gender || "", deathDate: person.deathDate || "" }));
  const [keep, setKeep] = useState({});   // Latin fields whose pair Arabic ↔ Latin becomes a rule
  const isAr = x => /[\u0600-\u06FF]/.test(x || "") && !/[A-Za-z]/.test(x || "");
  const ruleable = k => (v[k] || "") !== (person[k] || "") && v[k] && isAr(v[k.replace("Lat", "")]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async e => {
    e.preventDefault(); setBusy(true); setError("");
    const body = Object.fromEntries([...EDIT_FIELDS.map(([k]) => k), "gender", "deathDate"].map(k => [k, v[k] ?? ""]));
    // the Latin is sent only when changed by hand: from then on the transliteration leaves it as it is
    for (const [k] of LAT_FIELDS) if ((v[k] || "") !== (person[k] || "")) body[k] = v[k] || "";
    // the wider family is sent only when set by hand (when it only follows the family name, the server makes it follow)
    if ((v.clan || "") === (person.clan || "") || (clanFollows(person) && (v.clan || "") === (v.family || ""))) delete body.clan;
    if (!("clan" in body) && (v.clanLat || "") !== (person.clanLat || "") && clanFollows(person) && (v.clanLat || "") === (v.familyLat || "")) delete body.clanLat;
    try {
      const saved = await api(`/api/admin/pop/persons/${person.srcId}`, { method: "PATCH", body });
      for (const [k] of LAT_FIELDS) if (keep[k] && ruleable(k)) await api("/api/admin/pop/rules", { method: "POST", body: { ar: v[k.replace("Lat", "")], lat: v[k] } });
      onSaved(saved);
    }
    catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <tr className="pop-edit">
      <td colSpan={cols}>
        <form className="form pop-edit-form" onSubmit={save}>
          {EDIT_FIELDS.map(([k, label]) => (
            <label key={k} className={TO_AR.has(person.scripts?.[k]) ? "to-ar" : ""}>{t(label)}{TO_AR.has(person.scripts?.[k]) && <em> · {t("à remettre en arabe")}</em>}
              <input dir="auto" value={v[k] || ""} onChange={e => { const val = e.target.value;
                setV(x => ({ ...x, [k]: val, ...(k === "family" && clanFollows(person) && (x.clan || "") === (x.family || "") ? { clan: val } : {}) })); }} /></label>
          ))}
          {LAT_FIELDS.map(([k, label]) => (
            <label key={k}>{t(label)}<input dir="ltr" value={v[k] || ""} onChange={e => { const val = e.target.value;
              setV(x => ({ ...x, [k]: val, ...(k === "familyLat" && clanFollows(person) && (x.clanLat || "") === (x.familyLat || "") ? { clanLat: val } : {}) })); }} />
              {ruleable(k) && <span className="pop-keep"><input type="checkbox" checked={!!keep[k]} onChange={e => setKeep(o => ({ ...o, [k]: e.target.checked }))} /> {t("Retenir cette règle")} <span dir="auto">({v[k.replace("Lat", "")]} → {v[k]})</span></span>}
            </label>
          ))}
          <label>{t("Sexe")}
            <select value={v.gender} onChange={e => setV(x => ({ ...x, gender: e.target.value }))}>
              <option value="">{t("Sexe inconnu")}</option><option value="M">{t("Homme")}</option><option value="F">{t("Femme")}</option>
            </select>
          </label>
          <label>{t("Décès")}<input type="date" value={v.deathDate} onChange={e => setV(x => ({ ...x, deathDate: e.target.value }))} /></label>
          {error && <div className="error" role="alert">{error}</div>}
          <div className="actions">
            <button className="btn btn-primary btn-sm" disabled={busy}>{t("Enregistrer")}</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{t("Annuler")}</button>
            <span className="small muted">{t("Une personne modifiée à la main n’est plus remplacée quand le même fichier est réimporté.")}</span>
          </div>
        </form>
      </td>
    </tr>
  );
}

/** Cells still in Latin: write them again in Arabic, by hand or with the proposal of the dictionaries */
function ToArabic({ count, onChanged }) {
  const { t } = useTranslation();
  const [field, setField] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [typed, setTyped] = useState({});
  const [keep, setKeep] = useState({});
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => api(`/api/admin/pop/to-arabic?page=${page}${field ? `&field=${field}` : ""}`).then(setData).catch(e => setMsg({ type: "error", text: e.message }));
  useEffect(() => { load(); }, [page, field, count]);
  const k = x => `${x.srcId}|${x.field}`;
  const save = async (items, rule) => {
    setBusy(true); setMsg(null);
    try {
      const r = await api("/api/admin/pop/to-arabic", { method: "POST", body: { items } });
      if (rule && r.done) await api("/api/admin/pop/rules", { method: "POST", body: rule });
      setMsg({ type: "ok", text: t("{{n}} cellule(s) écrite(s) en arabe.", { n: num(r.done) }) });
      if (!r.done) setMsg({ type: "error", text: t("Rien n’a été enregistré : écrivez le nom en lettres arabes.") });
      setTyped({}); onChanged();
    } catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
  };
  const acceptAll = async () => {
    if (!confirm(t("Écrire en arabe toutes les cellules qui ont une proposition ({{n}}) ?", { n: num(data.withProposal) }))) return;
    setBusy(true); setMsg(null);
    try { const r = await api("/api/admin/pop/to-arabic/all", { method: "POST", body: { field } }); setMsg({ type: "ok", text: t("{{n}} cellule(s) écrite(s) en arabe.", { n: num(r.done) }) }); onChanged(); }
    catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
  };
  const pages = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1;
  const label = NAME_LABEL;
  return (
    <>
      <p className="muted small">{t("Ces noms sont écrits en lettres latines : ils ne sont pas translittérés. Écrivez-les en arabe à la main, ou acceptez la proposition. Une proposition n’est faite que si chaque mot est connu du dictionnaire des prénoms ou des noms déjà écrits dans vos arbres ; sinon la case reste vide.")}</p>
      <div className="pop-filters">
        <select value={field} onChange={e => { setField(e.target.value); setPage(1); }} aria-label={t("Colonne")}>
          <option value="">{t("Toutes les colonnes")}</option>
          {NAME_KEYS.map(x => <option key={x} value={x}>{t(label[x])}</option>)}
        </select>
        {data && <span className="small muted">{t("{{n}} cellule(s), dont {{p}} avec une proposition", { n: num(data.total), p: num(data.withProposal) })}</span>}
        {data?.withProposal > 0 && <button className="btn btn-gold btn-sm" disabled={busy} onClick={acceptAll}>{t("Accepter toutes les propositions")}</button>}
      </div>
      {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}</div>}
      {data && (
        <div className="pop-table-wrap">
          <table className="table small pop-table">
            <thead><tr><th>{t("Nom complet")}</th><th>{t("Colonne")}</th><th>{t("Écrit en latin")}</th><th>{t("En arabe")}</th><th></th></tr></thead>
            <tbody>
              {data.items.map(x => {
                const val = typed[k(x)] ?? x.proposal ?? "";
                return (
                  <tr key={k(x)}>
                    <td dir="auto">{x.fullName}</td><td>{t(label[x.field])}</td><td dir="ltr">{x.value}</td>
                    <td><input className="pop-ar-input" dir="rtl" lang="ar" value={val} placeholder={t("à écrire")}
                               onChange={e => setTyped(o => ({ ...o, [k(x)]: e.target.value }))} />
                      {x.proposal && typed[k(x)] === undefined && <span className="small muted"> {t("proposé")}</span>}</td>
                    <td className="pop-save-cell">
                      <button className="btn btn-ghost btn-sm" disabled={busy || !val.trim()}
                              onClick={() => save([{ srcId: x.srcId, field: x.field, value: val }], keep[k(x)] ? { ar: val, lat: x.value } : null)}>{t("Enregistrer")}</button>
                      <label className="pop-keep"><input type="checkbox" checked={!!keep[k(x)]} onChange={e => setKeep(o => ({ ...o, [k(x)]: e.target.checked }))} /> {t("Retenir cette règle")}</label>
                    </td>
                  </tr>
                );
              })}
              {!data.items.length && <tr><td colSpan={5} className="muted">{t("Plus aucun nom à remettre en arabe.")}</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <nav className="pager" aria-label={t("Pages")}>
          <button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>‹ {t("Précédent")}</button>
          <span className="small">{t("Page {{p}} sur {{n}}", { p: num(page), n: num(pages) })}</span>
          <button className="btn btn-ghost btn-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>{t("Suivant")} ›</button>
        </nav>
      )}
    </>
  );
}

/** Script of the name cells and the Arabic → Latin transliteration */
function Scripts({ stamp, onChanged }) {
  const { t } = useTranslation();
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  useEffect(() => { api("/api/admin/pop/scripts").then(setD).catch(e => setMsg({ type: "error", text: e.message })); }, [stamp]);
  const run = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api("/api/admin/pop/transliterate", { method: "POST", body: {} });
      setMsg({ type: "ok", text: t("Translittération faite : {{cells}} nom(s) en arabe → latin ({{rules}} d’après vos règles, {{trees}} d’après vos arbres, {{dict}} d’après le dictionnaire, {{letters}} lettre par lettre, à vérifier). {{lat}} nom(s) écrit(s) en latin laissé(s) à remettre en arabe.", { cells: num(r.cells), rules: num(r.rules), trees: num(r.trees), dict: num(r.dictionary), letters: num(r.letters), lat: num(r.latin) }) });
      onChanged();
    } catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
  };
  if (!d) return msg ? <div className="error">{msg.text}</div> : null;
  const label = NAME_LABEL;
  return (
    <section className="pop-scripts">
      <h3>{t("Écriture des noms")}</h3>
      <table className="table small">
        <thead><tr><th>{t("Colonne")}</th><th className="num">{t("Arabe")}</th><th className="num">{t("Latin")}</th><th className="num">{t("Mélangé")}</th><th className="num">{t("Vide")}</th></tr></thead>
        <tbody>{NAME_KEYS.map(k => (
          <tr key={k}><td>{t(label[k])}</td><td className="num">{num(d.fields[k].ar)}</td>
            <td className={d.fields[k].lat ? "num to-ar" : "num"}>{num(d.fields[k].lat)}</td><td className={d.fields[k].mixed ? "num to-ar" : "num"}>{num(d.fields[k].mixed)}</td>
            <td className="num muted">{num(d.fields[k].empty)}</td></tr>
        ))}</tbody>
      </table>
      <p className="small muted">{t("{{n}} personne(s) ont déjà des noms en latin ; {{e}} avec un latin corrigé à la main (jamais remplacé).", { n: num(d.withLatin), e: num(d.latEdited) })}</p>
      {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}</div>}
      <div className="actions">
        <button className="btn btn-primary btn-sm" disabled={busy} onClick={run}>{busy ? t("Translittération…") : t("Translittérer en latin")}</button>
        <span className="small muted">{t("Seuls les noms écrits en arabe sont translittérés ; ceux écrits en latin sont signalés « à remettre en arabe ».")}</span>
      </div>
      <Rules stamp={stamp} />
    </section>
  );
}

/** Rules kept by the admin (Arabic ↔ Latin), used first by the transliteration and the Arabic proposals */
function Rules({ stamp }) {
  const { t } = useTranslation();
  const [list, setList] = useState(null);
  const [edit, setEdit] = useState(null);
  const [add, setAdd] = useState({ ar: "", lat: "" });
  const [msg, setMsg] = useState(null);
  // V0.9.7: the names concerned are counted only when the rules are unfolded (the whole population is read), then kept by the server
  const [open, setOpen] = useState(false);
  const [uses, setUses] = useState({ state: "idle" });   // idle | busy | done (by: rule id → count) | error
  const askUses = () => {
    setUses({ state: "busy" });
    api("/api/admin/pop/rules/uses").then(d => setUses({ state: "done", by: d.uses })).catch(e => setUses({ state: "error", message: e.message }));
  };
  const load = () => api("/api/admin/pop/rules").then(d => {
    setList(d.rules);
    if (d.rules.every(r => r.uses != null)) setUses({ state: "done", by: Object.fromEntries(d.rules.map(r => [r.id, r.uses])) });
    else setUses(u => (u.state === "busy" ? u : { state: "idle" }));
  }).catch(e => setMsg({ type: "error", text: e.message }));
  useEffect(() => { load(); }, [stamp]);
  useEffect(() => { if (open && uses.state === "idle" && list?.length) askUses(); }, [open, uses.state, list]);
  const act = async (fn, after) => { setMsg(null); try { await fn(); after?.(); load(); } catch (e) { setMsg({ type: "error", text: e.message }); } };
  const usesOf = r => (uses.state === "done" ? num(uses.by?.[r.id] ?? 0) : uses.state === "busy" ? <span className="muted" aria-busy="true">…</span>
    : uses.state === "error" ? <span className="muted" title={t(uses.message)}>—</span> : "");
  if (!list) return null;
  return (
    <details className="pop-rules pop-name-rules" onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>{t("Règles retenues ({{n}})", { n: num(list.length) })}</summary>
      <p className="small muted">{t("Une règle donne l’écriture latine d’un nom arabe (nom entier ou un mot). Elle passe avant les arbres, le dictionnaire et le lettre par lettre, et sert aussi aux propositions en arabe. Relancez « Translittérer en latin » pour l’appliquer aux noms déjà traités.")}</p>
      {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}</div>}
      {uses.state === "busy" && <p className="small muted" role="status">{t("Comptage des noms concernés dans toute la population…")}</p>}
      {uses.state === "error" && <p className="small muted" role="status">{t(uses.message)} <button type="button" className="link-btn" onClick={askUses}>{t("Réessayer")}</button></p>}
      <table className="table small">
        <thead><tr><th>{t("Arabe")}</th><th>{t("Latin")}</th><th className="num">{t("Noms concernés")}</th><th></th></tr></thead>
        <tbody>
          {list.map(r => edit?.id === r.id ? (
            <tr key={r.id}>
              <td><input className="pop-ar-input" dir="rtl" value={edit.ar} onChange={e => setEdit(x => ({ ...x, ar: e.target.value }))} /></td>
              <td><input className="pop-ar-input" dir="ltr" value={edit.lat} onChange={e => setEdit(x => ({ ...x, lat: e.target.value }))} /></td>
              <td className="num">{usesOf(r)}</td>
              <td><button className="btn btn-ghost btn-sm" onClick={() => act(() => api(`/api/admin/pop/rules/${r.id}`, { method: "PATCH", body: edit }), () => setEdit(null))}>{t("Enregistrer")}</button>
                <button className="link-btn small" onClick={() => setEdit(null)}>{t("Annuler")}</button></td>
            </tr>
          ) : (
            <tr key={r.id}>
              <td dir="rtl">{r.ar}</td><td dir="ltr">{r.lat}</td><td className="num">{usesOf(r)}</td>
              <td><button className="link-btn" onClick={() => setEdit({ id: r.id, ar: r.ar, lat: r.lat })}>{t("Modifier")}</button>{" · "}
                <button className="link-btn danger" onClick={() => confirm(t("Supprimer la règle {{ar}} → {{lat}} ?", { ar: r.ar, lat: r.lat })) && act(() => api(`/api/admin/pop/rules/${r.id}`, { method: "DELETE" }))}>{t("Supprimer")}</button></td>
            </tr>
          ))}
          <tr>
            <td><input className="pop-ar-input" dir="rtl" lang="ar" placeholder={t("Nom en arabe")} value={add.ar} onChange={e => setAdd(x => ({ ...x, ar: e.target.value }))} /></td>
            <td><input className="pop-ar-input" dir="ltr" placeholder={t("Nom en latin")} value={add.lat} onChange={e => setAdd(x => ({ ...x, lat: e.target.value }))} /></td>
            <td></td>
            <td><button className="btn btn-ghost btn-sm" disabled={!add.ar.trim() || !add.lat.trim()} onClick={() => act(() => api("/api/admin/pop/rules", { method: "POST", body: add }), () => setAdd({ ar: "", lat: "" }))}>{t("Ajouter la règle")}</button></td>
          </tr>
        </tbody>
      </table>
    </details>
  );
}

/** Sex from the first name: rules learned from the persons whose sex is known (or set by the admin), applied on click */
/** First names of the persons still without sex, grouped (ways of writing put together): one sex for all at once */
function MissingFirst({ stamp, onChanged, onShow }) {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [sel, setSel] = useState(new Map());   // key → persons without sex (kept across the pages)
  const [keep, setKeep] = useState(true);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => api(`/api/admin/pop/gender/missing?${new URLSearchParams({ q, page })}`).then(setData)
      .catch(e => setMsg({ type: "error", text: e.message })), 200);
    return () => clearTimeout(id);
  }, [q, page, stamp]);
  const go = async (keys, gender, n) => {
    if (!confirm(t("Mettre « {{g}} » pour {{n}} personne(s) sans sexe ({{k}} prénom(s)) ?", { g: gender === "M" ? t("Homme") : t("Femme"), n: num(n), k: num(keys.length) }))) return;
    setBusy(true); setMsg(null);
    try {
      const r = await api("/api/admin/pop/gender/bulk", { method: "POST", body: { keys, gender, keep } });
      setMsg({ type: "ok", text: [t("Sexe mis pour {{n}} personne(s).", { n: num(r.done) }), r.kept ? t("{{n}} règle(s) retenue(s).", { n: num(r.kept) }) : ""].filter(Boolean).join(" ") });
      setSel(new Map()); onChanged();
    } catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
  };
  const toggle = (x, on) => setSel(m => { const n = new Map(m); on ? n.set(x.key, x.missing) : n.delete(x.key); return n; });
  const selN = [...sel.values()].reduce((s, n) => s + n, 0);
  const pages = data ? Math.max(1, Math.ceil(data.names / data.size)) : 1;
  const hint = x => (x.m && !x.f ? 1 : x.f && !x.m ? 2 : 0);   // 1: always a man, 2: always a woman
  return (
    <section className="pop-missing">
      <h3>{t("Prénoms sans sexe")} {data && <small className="muted">{t("{{k}} prénom(s) · {{n}} personne(s)", { k: num(data.names), n: num(data.persons) })}</small>}</h3>
      <p className="small muted">{t("Les écritures d’un même prénom sont regroupées. « Homme » ou « Femme » donne ce sexe à toutes les personnes de ce prénom encore sans sexe ; un sexe connu ou réglé à la main n’est jamais changé. Les colonnes M et F comptent les personnes de ce prénom dont le sexe est déjà connu (liste et arbres).")}</p>
      <div className="pop-filters">
        <input className="search" dir="auto" placeholder={t("Rechercher un prénom…")} value={q} onChange={e => { setQ(e.target.value); setPage(1); }} />
        <label className="pop-keep small"><input type="checkbox" checked={keep} onChange={e => setKeep(e.target.checked)} /> {t("Retenir aussi la règle prénom → sexe")}</label>
      </div>
      {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}</div>}
      {sel.size > 0 && (
        <div className="actions pop-missing-sel">
          <span className="small">{t("{{k}} prénom(s) choisi(s) · {{n}} personne(s)", { k: num(sel.size), n: num(selN) })}</span>
          <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => go([...sel.keys()], "M", selN)}>{t("Homme pour la sélection")}</button>
          <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => go([...sel.keys()], "F", selN)}>{t("Femme pour la sélection")}</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setSel(new Map())}>{t("Vider la sélection")}</button>
        </div>
      )}
      {data && (
        <div className="pop-table-wrap">
          <table className="table small">
            <thead><tr>
              <th><input type="checkbox" aria-label={t("Choisir la page")} checked={data.items.length > 0 && data.items.every(x => sel.has(x.key))}
                         onChange={e => data.items.forEach(x => toggle(x, e.target.checked))} /></th>
              <th>{t("Prénom")}</th><th className="num">{t("Sans sexe")}</th><th className="num">M</th><th className="num">F</th><th>{t("Règle")}</th><th></th>
            </tr></thead>
            <tbody>
              {data.items.map(x => (
                <tr key={x.key} className={sel.has(x.key) ? "active" : ""}>
                  <td><input type="checkbox" checked={sel.has(x.key)} onChange={e => toggle(x, e.target.checked)} aria-label={x.spellings[0]?.first} /></td>
                  <td dir="auto">{x.spellings.map((s, i) => <span key={s.first} className={i ? "muted small" : ""}>{i ? " · " : ""}{s.first}{x.spellings.length > 1 && <small className="muted"> ({num(s.n)})</small>}</span>)}</td>
                  <td className="num">{num(x.missing)}</td>
                  <td className={["num", hint(x) === 1 && "pop-hint"].filter(Boolean).join(" ")}>{x.m ? num(x.m) : ""}</td>
                  <td className={["num", hint(x) === 2 && "pop-hint"].filter(Boolean).join(" ")}>{x.f ? num(x.f) : ""}</td>
                  <td>{x.rule ? (x.rule === "M" ? t("Homme") : t("Femme")) : ""}</td>
                  <td className="pop-missing-act">
                    <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => go([x.key], "M", x.missing)}>{t("Homme")}</button>
                    <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => go([x.key], "F", x.missing)}>{t("Femme")}</button>
                    <button className="link-btn small" onClick={() => onShow(x.key, x.spellings[0]?.first)}>{t("voir")}</button>
                  </td>
                </tr>
              ))}
              {!data.items.length && <tr><td colSpan={7} className="muted">{t("Plus aucun prénom sans sexe.")}</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {data && pages > 1 && (
        <nav className="pager" aria-label={t("Pages")}>
          <button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>‹ {t("Précédent")}</button>
          <span className="small">{t("Page {{p}} sur {{n}}", { p: num(page), n: num(pages) })}</span>
          <button className="btn btn-ghost btn-sm" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>{t("Suivant")} ›</button>
        </nav>
      )}
    </section>
  );
}

function GenderRules({ stamp, onChanged }) {
  const { t } = useTranslation();
  const [d, setD] = useState(null);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [add, setAdd] = useState({ first: "", gender: "M" });
  const [showRules, setShowRules] = useState(false);   // V0.8.73: folded by default
  const rulesOpen = showRules || !!q.trim();
  const load = () => api(`/api/admin/pop/gender${q ? `?q=${encodeURIComponent(q)}` : ""}`).then(setD).catch(e => setMsg({ type: "error", text: e.message }));
  useEffect(() => { const id = setTimeout(load, 250); return () => clearTimeout(id); }, [stamp, q]);
  const act = async (fn, text) => {
    setBusy(true); setMsg(null);
    try { const r = await fn(); setMsg({ type: "ok", text: text(r) }); await load(); onChanged(); } catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
  };
  const applied = r => t("Sexe donné à {{n}} personne(s).", { n: num(r.done) });
  const rule = (first, gender) => act(() => api("/api/admin/pop/gender/rules", { method: "POST", body: { first, gender } }), () => t("Règle enregistrée : {{first}} → {{g}}.", { first, g: gender }));
  if (!d) return msg ? <div className="error">{msg.text}</div> : null;
  const G = g => (g === "M" ? t("Homme") : t("Femme"));
  return (
    <>
      <p className="muted small">{t("{{n}} personne(s) sans sexe. Les règles « prénom → sexe » en couvrent {{c}}. Rien n’est écrit sans votre clic ; un sexe corrigé à la main n’est jamais changé.", { n: num(d.noSex), c: num(d.covered) })}</p>
      {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}</div>}

      <section className="pop-gender-learn">
        <h3>{t("Apprendre des personnes dont le sexe est connu")}</h3>
        <p className="small muted">{t("Prénoms toujours du même sexe (au moins {{min}} personnes, dans cette liste et dans vos arbres) : {{n}}, qui donneraient un sexe à {{m}} personne(s).", { min: 3, n: num(d.clear.count), m: num(d.clear.missing) })}</p>
        {d.clear.count > 0 && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => act(() => api("/api/admin/pop/gender/learn", { method: "POST", body: {} }), r => t("{{n}} règle(s) retenue(s). Appliquez-les ci-dessous.", { n: num(r.added) }))}>{t("Retenir ces {{n}} règles", { n: num(d.clear.count) })}</button>}
        {d.clear.list.length > 0 && (
          <details><summary className="small">{t("Voir les prénoms")}</summary>
            <table className="table small"><thead><tr><th>{t("Prénom")}</th><th className="num">M</th><th className="num">F</th><th className="num">{t("Sans sexe")}</th></tr></thead>
              <tbody>{d.clear.list.map(x => <tr key={x.first}><td dir="auto">{x.first}</td><td className="num">{num(x.m)}</td><td className="num">{num(x.f)}</td><td className="num">{num(x.missing)}</td></tr>)}</tbody></table>
          </details>
        )}
        {d.ambiguous.count > 0 && (
          <details><summary className="small">{t("Prénoms ambigus (hommes et femmes) : {{n}}, {{m}} personne(s) sans sexe — à décider", { n: num(d.ambiguous.count), m: num(d.ambiguous.missing) })}</summary>
            <table className="table small"><thead><tr><th>{t("Prénom")}</th><th className="num">M</th><th className="num">F</th><th className="num">{t("Sans sexe")}</th><th></th></tr></thead>
              <tbody>{d.ambiguous.list.map(x => (
                <tr key={x.first}><td dir="auto">{x.first}</td><td className="num">{num(x.m)}</td><td className="num">{num(x.f)}</td><td className="num">{num(x.missing)}</td>
                  <td><button className="link-btn" disabled={busy} onClick={() => rule(x.first, "M")}>→ {G("M")}</button>{" · "}<button className="link-btn" disabled={busy} onClick={() => rule(x.first, "F")}>→ {G("F")}</button></td></tr>
              ))}</tbody></table>
          </details>
        )}
      </section>

      <section className="pop-gender-rules">
        <h3>{t("Règles prénom → sexe ({{n}})", { n: num(d.rules) })}</h3>
        <div className="pop-filters">
          <input className="search" dir="auto" placeholder={t("Chercher un prénom…")} value={q} onChange={e => setQ(e.target.value)} />
          {d.covered > 0 && <button className="btn btn-gold btn-sm" disabled={busy} onClick={() => confirm(t("Donner leur sexe à {{n}} personne(s) d’après toutes les règles ?", { n: num(d.covered) })) && act(() => api("/api/admin/pop/gender/apply", { method: "POST", body: {} }), applied)}>{t("Appliquer toutes les règles ({{n}})", { n: num(d.covered) })}</button>}
        </div>
        {/* V0.8.73: the existing rules folded by default (unfolded while a first name is searched) */}
        {d.rulesList.length > 0 && (
          <button type="button" className="pop-fold-btn pop-rules-fold" aria-expanded={rulesOpen} onClick={() => setShowRules(o => !o)} disabled={!!q.trim()}>
            <span className="pop-fold-sign" aria-hidden="true">{rulesOpen ? "−" : "+"}</span>{t("Règles existantes ({{n}})", { n: num(d.rules) })}
          </button>
        )}
        <table className="table small">
          <thead><tr><th>{t("Prénom")}</th><th>{t("Sexe")}</th><th>{t("Origine")}</th><th className="num">{t("Sans sexe")}</th><th className="num">{t("Sexe opposé")}</th><th></th></tr></thead>
          <tbody>
            {rulesOpen && d.rulesList.map(r => (
              <tr key={r.id}>
                <td dir="auto">{r.first}</td>
                <td><select className="pop-sex" value={r.gender} disabled={busy} onChange={e => act(() => api(`/api/admin/pop/gender/rules/${r.id}`, { method: "PATCH", body: { gender: e.target.value } }), () => t("Règle modifiée."))}>
                  <option value="M">{G("M")}</option><option value="F">{G("F")}</option></select></td>
                <td className="small muted">{r.source === "learned" ? t("apprise") : t("à la main")}</td>
                <td className="num">{num(r.missing)}</td>
                <td className={r.opposite ? "num to-ar" : "num muted"} title={r.opposite ? t("Des personnes de ce prénom ont l’autre sexe : elles ne sont pas modifiées.") : undefined}>{num(r.opposite)}</td>
                <td>{r.missing > 0 && <button className="link-btn" disabled={busy} onClick={() => act(() => api("/api/admin/pop/gender/apply", { method: "POST", body: { ids: [r.id] } }), applied)}>{t("Appliquer ({{n}})", { n: num(r.missing) })}</button>}
                  {r.missing > 0 && " · "}<button className="link-btn danger" disabled={busy} onClick={() => confirm(t("Supprimer la règle {{first}} → {{g}} ?", { first: r.first, g: G(r.gender) })) && act(() => api(`/api/admin/pop/gender/rules/${r.id}`, { method: "DELETE" }), () => t("Règle supprimée."))}>{t("Supprimer")}</button></td>
              </tr>
            ))}
            <tr>
              <td><input className="pop-ar-input" dir="auto" placeholder={t("Prénom")} value={add.first} onChange={e => setAdd(x => ({ ...x, first: e.target.value }))} /></td>
              <td><select className="pop-sex" value={add.gender} onChange={e => setAdd(x => ({ ...x, gender: e.target.value }))}><option value="M">{G("M")}</option><option value="F">{G("F")}</option></select></td>
              <td colSpan={3}></td>
              <td><button className="btn btn-ghost btn-sm" disabled={busy || !add.first.trim()} onClick={() => { rule(add.first, add.gender); setAdd({ first: "", gender: add.gender }); }}>{t("Ajouter la règle")}</button></td>
            </tr>
          </tbody>
        </table>
        {rulesOpen && d.rules > d.rulesList.length && <p className="small muted">{t("Les 200 premières règles sont affichées (celles qui concernent le plus de personnes) ; cherchez un prénom pour les autres.")}</p>}
      </section>
    </>
  );
}

/** After a sex set by hand: the same sex for the persons without sex who carry the same first name? */
// a banner shown under the edited line, brought into view
const useShown = () => { const ref = useRef(null); useEffect(() => { ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, []); return ref; };

function SameFirst({ s, onDone, onClose }) {
  const ref = useShown();
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const go = async keep => {
    setBusy(true);
    try {
      const r = await api("/api/admin/pop/gender/same", { method: "POST", body: { srcId: s.srcId, keep } });
      setMsg([r.done ? t("Sexe donné à {{n}} personne(s).", { n: num(r.done) }) : "", keep ? t("Règle retenue.") : ""].filter(Boolean).join(" ")); onDone();
    }
    catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  const g = s.gender === "M" ? t("Homme") : t("Femme");
  return (
    <div className="pop-same" role="status" ref={ref}>
      {msg ? <span>{msg}</span> : s.missing > 0
        ? <span>{t("{{n}} autre(s) personne(s) s’appellent {{first}} et n’ont pas de sexe : leur donner « {{g}} » ?", { n: num(s.missing), first: s.first, g })}
            {s.opposite > 0 && <em> {t("({{n}} de ce prénom ont l’autre sexe : elles ne changent pas.)", { n: num(s.opposite) })}</em>}</span>
        : <span>{t("Retenir la règle « {{first}} → {{g}} » pour les prochaines personnes de ce prénom ?", { first: s.first, g })}
            {s.opposite > 0 && <em> {t("({{n}} de ce prénom ont l’autre sexe : elles ne changent pas.)", { n: num(s.opposite) })}</em>}</span>}
      {!msg && s.missing > 0 && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => go(false)}>{t("Oui")}</button>}
      {!msg && !s.ruled && <button className="btn btn-gold btn-sm" disabled={busy} onClick={() => go(true)}>{s.missing > 0 ? t("Oui, et retenir la règle") : t("Retenir la règle")}</button>}
      <button className="btn btn-ghost btn-sm" onClick={onClose}>{msg ? t("Fermer") : t("Non")}</button>
    </div>
  );
}

/** After a family name corrected by hand: the same correction for the persons carrying the original spelling? */
function SameFamily({ s, onDone, onClose }) {
  const ref = useShown();
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const go = async keep => {
    setBusy(true);
    try {
      const r = await api("/api/admin/pop/family-fix/apply", { method: "POST", body: { original: s.original, final: s.final, keep } });
      setMsg([r.done ? t("Nom de famille corrigé pour {{n}} personne(s).", { n: num(r.done) }) : "", keep ? t("Correction retenue.") : ""].filter(Boolean).join(" ")); onDone();
    }
    catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  return (
    <div className="pop-same" role="status" ref={ref}>
      {msg ? <span>{msg}</span> : s.count > 0
        ? <span>{t("{{n}} autre(s) personne(s) ont le nom de famille « {{original}} » : le corriger aussi en « {{final}} » ?", { n: num(s.count), original: s.original, final: s.final })}</span>
        : <span>{t("Retenir la correction « {{original}} → {{final}} » pour un prochain import ?", { original: s.original, final: s.final })}</span>}
      {!msg && s.count > 0 && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => go(false)}>{t("Oui")}</button>}
      {!msg && !s.kept && <button className="btn btn-gold btn-sm" disabled={busy} onClick={() => go(true)}>{s.count > 0 ? t("Oui, et retenir la correction") : t("Retenir la correction")}</button>}
      <button className="btn btn-ghost btn-sm" onClick={onClose}>{msg ? t("Fermer") : t("Non")}</button>
    </div>
  );
}

/** After a wider family set by hand: the same one for the other persons of that family name? */
function SameClan({ s, onDone, onClose }) {
  const ref = useShown();
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const go = async keep => {
    setBusy(true);
    try {
      const r = await api("/api/admin/pop/clans/apply", { method: "POST", body: { family: s.family, clan: s.clan, keep } });
      setMsg([r.done ? t("Grande famille réglée pour {{n}} personne(s).", { n: num(r.done) }) : "", r.variants?.length ? t("Autres écritures comprises : {{v}}.", { v: r.variants.join(" ، ") }) : "",
        keep ? t("Règle retenue.") : ""].filter(Boolean).join(" ")); onDone();
    }
    catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  return (
    <div className="pop-same" role="status" ref={ref}>
      {msg ? <span>{msg}</span> : s.count > 0
        ? <span>{t("{{n}} autre(s) personne(s) portent le nom « {{family}} » : les mettre aussi dans la grande famille « {{clan}} » ?", { n: num(s.count), family: s.family, clan: s.clan })}
            {s.variants?.length > 1 && <> {t("Autres écritures comprises : {{v}}.", { v: s.variants.slice(1).join(" ، ") })}</>}</span>
        : <span>{t("Retenir « {{family}} » dans la grande famille « {{clan}} » pour un prochain import ?", { family: s.family, clan: s.clan })}</span>}
      {!msg && s.count > 0 && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => go(false)}>{t("Oui")}</button>}
      {!msg && !s.kept && <button className="btn btn-gold btn-sm" disabled={busy} onClick={() => go(true)}>{s.count > 0 ? t("Oui, et retenir la règle") : t("Retenir la règle")}</button>}
      <button className="btn btn-ghost btn-sm" onClick={onClose}>{msg ? t("Fermer") : t("Non")}</button>
    </div>
  );
}

/** Wider families: proposals (a family name containing another family name), rules kept, the largest ones */
function Clans({ stamp, onChanged, onFilter }) {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [props, setProps] = useState(null);
  const [choice, setChoice] = useState({});   // family → wider family proposed (editable)
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => Promise.all([api("/api/admin/pop/clans"), api("/api/admin/pop/clans/proposals")])
    .then(([d, p]) => { setData(d); setProps(p); }).catch(e => setMsg({ type: "error", text: e.message }));
  useEffect(() => { load(); }, [stamp]);
  const act = async (fn, text) => {
    setBusy(true); setMsg(null);
    try { const r = await fn(); if (text) setMsg({ type: "ok", text: text(r) }); onChanged(); } catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
  };
  if (!data || !props) return msg ? <div className="error">{msg.text}</div> : <p className="muted small">{t("Chargement…")}</p>;
  const clanOf = x => (choice[x.family] ?? x.clan).trim();
  const done = r => [t("Grande famille réglée pour {{n}} personne(s).", { n: num(r.done) }), r.variants?.length ? t("Autres écritures comprises : {{v}}.", { v: r.variants.join(" ، ") }) : ""].filter(Boolean).join(" ");
  return (
    <>
      <p className="small muted">{t("La grande famille (une petite tribu) regroupe plusieurs noms de famille : par exemple « باية الشطي » est une branche de la grande famille « الشطي ». Au départ elle reprend le nom de famille, y compris après chaque import ; une règle retenue la règle aussi pour les imports suivants. Une grande famille réglée à la main sur une personne n’est jamais remplacée.")}</p>
      <p className="small">{t("{{c}} grande(s) famille(s) pour {{f}} nom(s) de famille · {{g}} personne(s) rattachée(s) à une grande famille différente de leur nom.", { c: num(data.clans), f: num(data.families), g: num(data.grouped) })}</p>
      {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}</div>}

      <h3>{t("Propositions ({{n}})", { n: num(props.total) })}</h3>
      {props.items.length > 0 ? (
        <>
          <p className="small muted">{t("Noms de famille dont une partie est elle-même un nom de famille de la liste (comparés sans « ال » en arabe, sans « El / Ben » en latin). Vous pouvez changer la grande famille proposée avant d’appliquer ; chaque proposition appliquée est retenue comme règle.")}</p>
          <div className="actions">
            <button className="btn btn-gold btn-sm" disabled={busy} onClick={() => confirm(t("Appliquer les {{n}} propositions affichées ({{p}} personne(s)) et les retenir comme règles ?", { n: num(props.items.length), p: num(props.items.reduce((s, x) => s + x.free, 0)) }))
              && act(() => api("/api/admin/pop/clans/apply-all", { method: "POST", body: { items: props.items.map(x => ({ family: x.family, clan: clanOf(x) })).filter(x => x.clan) } }), done)}>
              {t("Appliquer toutes les propositions ({{n}})", { n: num(props.items.length) })}</button>
          </div>
          <div className="pop-table-wrap">
            <table className="table small">
              <thead><tr><th>{t("Nom de famille")}</th><th className="num">{t("Personnes")}</th><th>{t("Grande famille proposée")}</th><th className="num">{t("Personnes de la grande famille")}</th><th></th></tr></thead>
              <tbody>{props.items.map(x => (
                <tr key={x.family}>
                  <td dir="auto">{x.family}{x.familyLat && <div className="pop-lat" dir="ltr">{x.familyLat}</div>}
                    {x.variants?.length > 0 && <div className="small muted">{t("+ autres écritures :")} {x.variants.map(v => `${v.family} (${num(v.n)})`).join(" ، ")}</div>}</td>
                  <td className="num">{num(x.free + (x.variants || []).reduce((a, v) => a + v.n, 0))}</td>
                  <td><input className="pop-ar-input" dir="auto" value={choice[x.family] ?? x.clan} aria-label={t("Grande famille")}
                             onChange={e => setChoice(o => ({ ...o, [x.family]: e.target.value }))} />
                    {x.clanLat && (choice[x.family] ?? x.clan) === x.clan && <div className="pop-lat" dir="ltr">{x.clanLat}</div>}</td>
                  <td className="num">{num(x.clanN)}</td>
                  <td><button className="link-btn" disabled={busy || !clanOf(x)} onClick={() => act(() => api("/api/admin/pop/clans/apply", { method: "POST", body: { family: x.family, clan: clanOf(x), keep: true } }), done)}>{t("Appliquer")}</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {props.total > props.items.length && <p className="small muted">{t("Les {{n}} premières propositions sont affichées.", { n: num(props.items.length) })}</p>}
        </>
      ) : <p className="small muted">{t("Aucune proposition.")}</p>}

      {data.top.length > 0 && (
        <>
          <h3>{t("Grandes familles regroupant plusieurs noms")}</h3>
          <div className="pop-families">
            {data.top.map(x => (
              <button key={x.clan} className="chip" onClick={() => onFilter(x.clan)} title={x.clanLat || undefined}>
                <span dir="auto">{x.clan}</span> <b>{num(x.n)}</b> <small className="muted">· {t("{{n}} nom(s)", { n: num(x.families) })}</small>
              </button>
            ))}
          </div>
        </>
      )}

      <details className="pop-rules">
        <summary>{t("Règles retenues ({{n}})", { n: num(data.rules.length) })}</summary>
        <table className="table small">
          <thead><tr><th>{t("Nom de famille")}</th><th>{t("Grande famille")}</th><th className="num">{t("Personnes")}</th><th className="num">{t("Encore à régler")}</th><th></th></tr></thead>
          <tbody>
            {data.rules.map(r => (
              <tr key={r.id}>
                <td dir="auto">{r.family}</td><td dir="auto">{r.clan}</td><td className="num">{num(r.persons)}</td><td className="num">{num(r.remaining)}</td>
                <td>{r.remaining > 0 && <><button className="link-btn" disabled={busy} onClick={() => act(() => api(`/api/admin/pop/clans/rules/${r.id}/apply`, { method: "POST", body: {} }), done)}>{t("Appliquer ({{n}})", { n: num(r.remaining) })}</button>{" · "}</>}
                  <button className="link-btn danger" disabled={busy} onClick={() => {
                    if (!confirm(t("Supprimer la règle {{a}} → {{b}} ?", { a: r.family, b: r.clan }))) return;
                    const back = confirm(t("Remettre aussi le nom de famille comme grande famille pour ces personnes (sauf celles réglées à la main) ?"));
                    const url = `/api/admin/pop/clans/rules/${r.id}${["", "?back=1"][+back]}`;
                    act(() => api(url, { method: "DELETE" }));
                  }}>{t("Supprimer")}</button></td>
              </tr>
            ))}
            {!data.rules.length && <tr><td colSpan={5} className="muted">{t("Aucune règle.")}</td></tr>}
          </tbody>
        </table>
      </details>
    </>
  );
}

/** V0.8.66 — « Ville de Msaken » (Msaken), or with the imadas added / removed */
function scopeLabel(t, sc) {
  if (!sc) return t("Ville de Msaken");
  const removed = sc.removed.length;
  return [t("Ville de Msaken"), sc.added && t("+ {{n}} imada(s)", { n: sc.added }), removed && t("− {{n}} imada(s)", { n: removed })].filter(Boolean).join(" ");
}
function ScopeBox({ onChange = () => {}, lot = 0 }) {   // V0.8.91: lot = persons counted in a lot of synthesis
  const { t } = useTranslation();
  const [sc, setSc] = useState(null);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [msg, setMsg] = useState("");
  const [note, setNote] = useState("");
  const box = useRef(null);
  const got = d => { setSc(d); onChange(d); };
  const L = lot ? { lot } : {};
  useEffect(() => { api(`/api/admin/pop/scope?${new URLSearchParams(L)}`).then(got).catch(e => setMsg(e.message)); }, [lot]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => api(`/api/admin/pop/scope/candidates?${new URLSearchParams({ prefix: text, ...L })}`).then(d => setItems(d.imadas)).catch(() => setItems([])), 150);
    return () => clearTimeout(id);
  }, [open, text, sc]);
  useEffect(() => {
    const out = e => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", out);
    return () => document.removeEventListener("mousedown", out);
  }, []);
  const act = async (url, body) => { setMsg(""); try { got(await api(url, { method: "POST", body })); } catch (e) { setMsg(e.message); } };
  const add = x => { setOpen(false); setText(""); act("/api/admin/pop/scope/imadas", { delegation: x.delegation, imada: x.imada, ...L }); };
  const remove = x => act("/api/admin/pop/scope/imadas/remove", { delegation: x.delegation, imada: x.imada, ...L });
  const reset = () => { if (confirm(t("Revenir aux 10 imadas de la ville de Msaken ? Les imadas ajoutées sont retirées du périmètre."))) act("/api/admin/pop/scope/reset", L); };
  // V0.8.105: an imada typed by hand, without persons yet: « name » or « name / delegation » (delegation of the city by default)
  const typed = (() => {
    const [im, de] = text.split("/").map(x => x.trim());
    if (!im) return null;
    const k = fold(im);
    const known = [...items, ...(sc?.imadas || [])].some(x => fold(x.imada || "").trim() === k.trim());
    return known ? null : { imada: im, delegation: de || sc?.imadas.find(x => x.base)?.delegation || sc?.removed[0]?.delegation || "msaken" };
  })();
  const addFree = x => { setOpen(false); setText(""); act("/api/admin/pop/scope/imadas", { ...x, free: true, ...L }); };
  // V0.8.105: the perimeter read from a TSV file (columns delegation, imada, ville, actif), or saved to one
  const importFile = async f => {
    setMsg(""); setNote("");
    if (!f) return;
    const lines = (await f.text()).replace(/^\uFEFF/, "").split(/\r?\n/).filter(l => l.trim());
    const head = (lines[0] || "").split("\t").map(h => h.trim().toLowerCase());
    if (!head.includes("imada")) { setMsg(t("Colonne « imada » absente : la première ligne doit donner les noms des colonnes (delegation, imada, ville, actif), séparés par une tabulation.")); return; }
    const rows = lines.slice(1).map(l => Object.fromEntries(l.split("\t").map((v, i) => [head[i], v.trim()])));
    if (!confirm(t("Importer {{n}} imada(s) dans le périmètre ? Les imadas déjà présentes sont mises à jour ; aucune n’est retirée.", { n: rows.length }))) return;
    try {
      const d = await api("/api/admin/pop/scope/import", { method: "POST", body: { rows, ...L } });
      got(d); setNote(t("{{a}} imada(s) ajoutée(s), {{u}} mise(s) à jour.", { a: num(d.imported.added), u: num(d.imported.updated) }));
    } catch (e) { setMsg(e.message); }
  };
  if (!sc) return msg ? <div className="error">{msg}</div> : null;
  return (
    <div className="pop-scope small" role="group" aria-label={t("Périmètre")}>
      <div className="pop-scope-head"><b>{scopeLabel(t, sc)}</b> · {t("{{n}} personne(s)", { n: num(sc.total) })}
        {(sc.added > 0 || sc.removed.length > 0) && <> · <button type="button" className="link-btn" onClick={reset}>{t("Revenir à la ville de Msaken")}</button></>}</div>
      {!sc.base && (
        <p className="warn pop-scope-fill">{t("Le périmètre ne contient aucune des 10 imadas de la ville de Msaken.")}{" "}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => act("/api/admin/pop/scope/fill", L)}>{t("Remplir avec les 10 imadas de la ville de Msaken")}</button></p>
      )}
      <div className="pop-scope-chips">
        {sc.imadas.map(x => (
          <span key={x.delegation + "|" + x.imada} className={["chip", "on", !x.base && "pop-scope-added"].filter(Boolean).join(" ")} title={x.delegation}>
            <bdi dir="auto">{x.imada}</bdi> <small>{num(x.n)}</small>
            <button type="button" className="link-btn" aria-label={t("Retirer {{x}}", { x: x.imada })} onClick={() => remove(x)}>✕</button></span>
        ))}
        {sc.removed.map(x => (
          <button key={"r" + x.imada} type="button" className="chip pop-scope-removed" title={t("Remettre dans le périmètre")} onClick={() => add(x)}><s dir="auto">{x.imada}</s> +</button>
        ))}
        <span className="pop-fam" ref={box}>
          <input className="search" dir="auto" value={text} placeholder={t("+ Ajouter une imada…")} aria-label={t("Ajouter une imada")}
                 onFocus={() => setOpen(true)} onChange={e => { setText(e.target.value); setOpen(true); }} />
          {open && (
            <ul className="pop-fam-list" role="listbox">
              {items.map(x => (
                <li key={x.delegation + "|" + x.imada} role="option" aria-selected="false" onMouseDown={e => { e.preventDefault(); add(x); }}>
                  <span dir="auto">{x.imada} <small className="muted">· {x.delegation}{x.wilaya ? ` · ${x.wilaya}` : ""}{x.near ? ` · ${t("délégation de Msaken, hors ville")}` : ""}</small></span><b>{num(x.n)}</b>
                </li>
              ))}
              {typed && (
                <li role="option" aria-selected="false" className="pop-scope-free" onMouseDown={e => { e.preventDefault(); addFree(typed); }}>
                  <span>➕ {t("Ajouter « {{x}} »", { x: typed.imada })} <small className="muted">· {typed.delegation} · {t("aucune personne pour l’instant")}</small></span>
                </li>
              )}
              {!items.length && !typed && <li className="muted">{t("Aucune imada.")}</li>}
              {text.trim() && <li className="muted small pop-fam-foot">{t("Une imada absente de la population : tapez son nom, ou « nom / délégation ».")}</li>}
            </ul>
          )}
        </span>
      </div>
      <div className="pop-scope-io">
        <a className="link-btn" href="/api/admin/pop/scope/export.tsv" download>📤 {t("Exporter la liste (TSV)")}</a>
        <label className="link-btn">📥 {t("Importer une liste (TSV)")}
          <input type="file" accept=".tsv,.txt,text/tab-separated-values,text/plain" hidden onChange={e => { importFile(e.target.files[0]); e.target.value = ""; }} /></label>
      </div>
      {note && <div className="success small" role="status">{note}</div>}
      {msg && <div className="error">{msg}</div>}
    </div>
  );
}

const NUM_LOCALE = { fr: "fr-FR", en: "en-GB", ar: "ar-TN" };   // V0.8.74: numbers of the texts published in each language
/** V0.8.57 — statistics of the wider families: table and chart (V0.8.71 in ClanCharts.jsx), exported as PNG / SVG */
const FILE_PART = { city: "-msaken" };   // name of the exported chart
const SYNTH_FILE = "-synthese";   // V0.8.90: chart of a lot of synthesis
const STATS_DEFAULT = { top: 20, measure: "n", imada: "", where: "city", script: "ar", group: "clan", type: "bars", relief: false, color: SWATCHES[0], intro: {}, details: true, tile: "shade", tileValue: "pct", tileLayout: "auto", tileStrips: 0, tileFit: false, tileList: 0 };
function ClanStats({ stamp, places, onPublished }) {
  const { t, i18n } = useTranslation();
  // V0.8.71: type of chart, flat or relief, colour, introduction (one per language, empty = automatic text)
  const [o, setO] = useState(() => ({ ...STATS_DEFAULT, ...JSON.parse(localStorage.getItem("pop.stats") || "{}") }));
  const [scope, setScope] = useState(null);   // V0.8.66: perimeter « Ville de Msaken »
  // V0.8.90: source of the totals: the persons (individual data) or a lot of synthesis, with its own perimeter (pop.synth.stats),
  // apart from the filters of the list of persons and of the list of names of the synthesis
  const [src, setSrc] = useState(() => localStorage.getItem("pop.stats.src") === "synth" ? "synth" : "pop");
  const [so, setSo] = useState(() => ({ lot: 0, level: "city", values: [], ...JSON.parse(localStorage.getItem("pop.synth.stats") || "{}") }));
  const lots = useLots(stamp);
  const synth = src === "synth";
  const lot = lots?.some(l => l.id === so.lot) ? so.lot : lots?.[0]?.id || 0;
  const synthPlaces = usePlaces(synth ? lot : 0);
  useEffect(() => { localStorage.setItem("pop.stats.src", src); }, [src]);
  useEffect(() => { localStorage.setItem("pop.synth.stats", JSON.stringify(so)); }, [so]);
  const synthQuery = { lot, level: so.level, ...(so.values?.length ? { values: JSON.stringify(so.values) } : {}) };
  const synthReady = !!lot && (so.level === "all" || so.level === "city" || so.values?.length > 0);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const svgRef = useRef(null);
  useEffect(() => { localStorage.setItem("pop.stats", JSON.stringify(o)); }, [o]);
  useEffect(() => {
    if (synth) {
      if (!lot) { setData(null); return; }
      api(`/api/admin/pop/synth/stats?${new URLSearchParams({ top: o.top, group: o.group, ...synthQuery })}`).then(d => { setData(d); setError(""); }).catch(e => setError(e.message));
      return;
    }
    const q = { top: o.top, group: o.group, ...(o.where === "imada" ? { imada: o.imada } : o.where === "city" ? { scope: "city" } : {}) };
    api(`/api/admin/pop/clans/stats?${new URLSearchParams(q)}`).then(d => { setData(d); setError(""); }).catch(e => setError(e.message));
  }, [o.top, o.imada, o.where, o.group, stamp, scope, src, lot, so.level, JSON.stringify(so.values)]);
  const set = x => setO(p => ({ ...p, ...x }));
  const mLabel = t(MEASURES.find(([k]) => k === o.measure)[1]);
  const lang = i18n.language;
  const whereOf = (T, l = lang) => synth ? (so.level === "city" ? scopeLabel(T, scope) : perimLabel(T, so, l)) : o.where === "imada" ? o.imada || T("toute la liste") : o.where === "city" ? scopeLabel(T, scope) : T("toute la liste");
  const where = whereOf(t);
  const byFamily = o.group === "family";   // V0.8.72: grouped by family name
  const title = data && [byFamily ? t("Noms de famille") : t("Grandes familles"), where, t("Top {{n}}", { n: o.top }), mLabel,
    t("{{n}} personne(s)", { n: num(data.total) })].join(" · ");
  // V0.8.86: the wider families explained, then the family names of each one that groups 2 or more (in the order of the
  // ranking, in the script of the chart); published (minN 5): a name of fewer than 5 persons is not named, « and n other(s) »
  const composition = (T, l, minN = 0) => {
    if (!data || byFamily) return "";
    // outside Arabic, each name between two left-to-right marks (U+200E; SVG text ignores isolates): the list keeps its order
    const sep = l === "ar" ? "، " : ", ", by = new Map(), iso = v => (l === "ar" ? v : `\u200E${v}\u200E`);
    for (const p of data.parts || []) { if (!by.has(p.clan)) by.set(p.clan, []); by.get(p.clan).push(p); }
    return data.items.map(x => {
      const ps = (by.get(x.clan) || []).filter(p => p.family);
      if (ps.length < 2) return "";
      const named = ps.filter(p => p.n >= minN), rest = ps.length - named.length;
      const names = named.map(p => iso((o.script === "lat" && p.familyLat) || p.family));
      if (rest) names.push(T("et {{n}} autre(s)", { n: rest }));
      return T("La grande famille {{clan}} comprend les noms de famille suivants : ({{names}}).", { clan: iso((o.script === "lat" && x.clanLat) || x.clan), names: names.join(sep), interpolation: { escapeValue: false } });
    }).filter(Boolean).join(" ");
  };
  const autoText = (T, l, w, total, minN) => byFamily
    ? T("Les {{n}} noms de famille les plus nombreux ({{where}}), sur {{total}} personne(s), chaque nom compté seul. Source : liste de population, totaux seulement.", { n: Math.min(o.top, data.items.length), where: w, total })
    : [T("Statistiques des grandes familles ({{where}}), sur {{total}} personne(s). Une grande famille est un ensemble de noms de famille regroupés sous un même nom. Ce regroupement a été fait sur la base de l’héritage connu de chaque famille ; certains regroupements peuvent néanmoins manquer : si vous avez des suggestions, n’hésitez pas à les envoyer depuis cette page. Source : liste de population, totaux seulement.", { where: w, total, interpolation: { escapeValue: false } }),
       composition(T, l, minN)].filter(Boolean).join(" ");
  const autoIntro = data ? autoText(t, lang, where, num(data.total), 0) : "";
  const intro = o.intro?.[lang] ?? autoIntro;
  const setIntro = v => set({ intro: { ...(o.intro || {}), [lang]: v } });
  const shares = o.type === "donut" || o.type === "pie";
  // V0.8.74: the automatic title and introduction in a given language (publication in fr / en / ar)
  const [pub, setPub] = useState(false);
  const textsFor = (l, publish = false) => {   // V0.8.86: published, the names of fewer than 5 persons are not named
    const T = i18n.getFixedT(l);
    const w = whereOf(T, l);
    const head = [byFamily ? T("Noms de famille") : T("Grandes familles"), w, T("Top {{n}}", { n: o.top }), T(MEASURES.find(([k]) => k === o.measure)[1])].join(" · ");
    const auto = data ? autoText(T, l, w, Number(data.total || 0).toLocaleString(NUM_LOCALE[l]), publish ? 5 : 0) : "";
    return { title: head, intro: o.intro?.[l] ?? auto };
  };
  const spec = { top: o.top, group: o.group, where: o.where, imada: o.imada, measure: o.measure, type: o.type, relief: o.relief, color: o.color, script: o.script, details: !!o.details, tile: o.tile || "shade", tileValue: o.tileValue || "pct", tileLayout: o.tileLayout || "auto", tileStrips: Number(o.tileStrips) || 0, tileFit: !!o.tileFit, tileList: Number(o.tileList) || 0,
    ...(synth ? { source: "synth", lot, level: so.level, values: so.values || [], placeLabel: so.level === "all" || so.level === "city" ? "" : perimLabel(t, so, "ar") } : {}) };
  const exp = format => exportView(svgRef.current, `${byFamily ? "noms-de-famille" : "grandes-familles"}-${o.type}-top${o.top}${synth ? SYNTH_FILE : o.where === "imada" && o.imada ? "-" + o.imada : FILE_PART[o.where] ?? ""}.${format}`, format, SURFACE, null, title);
  // V0.8.91: a saved view of the chart keeps its settings (introduction included), the source and the perimeter of the synthesis
  const viewNow = { o, src, so: { lot: so.lot || 0, level: so.level, values: so.values || [] } };
  const applyView = v => { setO({ ...STATS_DEFAULT, ...(v.o || {}) }); setSrc(v.src === "synth" ? "synth" : "pop"); setSo({ lot: 0, level: "city", values: [], ...(v.so || {}) }); };
  return (
    <>
      <ViewBar zone="stats" current={viewNow} onApply={applyView} />
      <div className="pop-filters pop-source">
        <span className="small">{t("Source")}</span>
        <div className="seg" role="group" aria-label={t("Source")}>
          <button type="button" className={src === "pop" ? "chip on" : "chip"} aria-pressed={src === "pop"} onClick={() => setSrc("pop")}>{t("Données individuelles")}</button>
          <button type="button" className={synth ? "chip on" : "chip"} aria-pressed={synth} onClick={() => setSrc("synth")} disabled={!lots?.length}
                  title={lots?.length ? "" : t("Aucun lot de synthèse importé")}>{t("Synthèse")}</button>
        </div>
        {synth && <label className="small">{t("Lot")}
          <select value={lot} onChange={e => setSo(p => ({ ...p, lot: Number(e.target.value), values: [] }))}>{(lots || []).map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>}
        {synth && <PerimeterPick places={synthPlaces} value={so} onChange={p => setSo(x => ({ ...x, ...p }))} />}
      </div>
      <div className="pop-filters">
        <label className="small">{t("Valeur")}
          <select value={o.measure} onChange={e => set({ measure: e.target.value })}>{MEASURES.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select></label>
        <label className="small">{t("Nombre")}
          <select value={o.top} onChange={e => set({ top: Number(e.target.value) })}>{[10, 20, 30, 50, 100].map(n => <option key={n} value={n}>{t("Top {{n}}", { n })}</option>)}</select></label>
        {!synth && <label className="small">{t("Périmètre")}
          <select value={o.where} onChange={e => set({ where: e.target.value })}>
            <option value="city">{t("Ville de Msaken")}</option><option value="all">{t("Toute la population")}</option><option value="imada">{t("Une imada")}</option>
          </select></label>}
        {!synth && o.where === "imada" && <ImadaPick value={o.imada} places={places} onPick={imada => set({ imada })} />}
        <label className="small">{t("Regrouper par")}
          <select value={o.group} onChange={e => set({ group: e.target.value })}>
            <option value="clan">{t("Grande famille")}</option><option value="family">{t("Nom de famille")}</option></select></label>
        <label className="small">{t("Noms dans le graphique")}
          <select value={o.script} onChange={e => set({ script: e.target.value })}><option value="ar">{t("Arabe")}</option><option value="lat">{t("Latin")}</option></select></label>
        {data?.items.length > 0 && <>
          <button className="btn btn-ghost btn-sm" onClick={() => exp("png")}>{t("Exporter PNG")}</button>
          <button className="btn btn-ghost btn-sm" onClick={() => exp("svg")}>{t("Exporter SVG")}</button>
          <button className="btn btn-gold btn-sm" onClick={() => setPub(true)} disabled={synth ? !synthReady : o.where === "imada" && !o.imada}>📤 {t("Publier ce graphique")}</button>
        </>}
      </div>
      <div className="pop-filters pop-chart-opts">
        <label className="small">{t("Graphique")}
          <select value={o.type} onChange={e => set({ type: e.target.value })}>{CHART_TYPES.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select></label>
        <label className="small">{t("Style")}
          <select value={o.relief ? "relief" : "flat"} onChange={e => set({ relief: e.target.value === "relief" })}>
            <option value="flat">{t("Plat")}</option><option value="relief">{t("Relief")}</option></select></label>
        <label className="small pop-check" title={t("Nombre de noms de famille de chaque grande famille et part du total, en petit à côté des valeurs")}>
          <input type="checkbox" checked={!!o.details} onChange={e => set({ details: e.target.checked })} /> {byFamily ? t("Afficher le %") : t("Noms de famille et %")}</label>
        {o.type === "treemap" && <label className="small">{t("Couleurs")}
          <select value={o.tile || "shade"} onChange={e => set({ tile: e.target.value })}>{TILE_COLORS.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select></label>}
        {o.type === "treemap" && <label className="small">{t("Dans les rectangles")}
          <select value={o.tileValue || "pct"} onChange={e => set({ tileValue: e.target.value })}>{TILE_VALUES.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select></label>}
        {o.type === "treemap" && <label className="small">{t("Disposition")}
          <select value={o.tileLayout || "auto"} onChange={e => set({ tileLayout: e.target.value })}>{TILE_LAYOUTS.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select></label>}
        {o.type === "treemap" && (o.tileLayout === "rows" || o.tileLayout === "cols") && <label className="small">{o.tileLayout === "rows" ? t("Nombre de lignes") : t("Nombre de colonnes")}
          <select value={Number(o.tileStrips) || 0} onChange={e => set({ tileStrips: Number(e.target.value) })}>
            <option value={0}>{t("Automatique")}</option>{[1, 2, 3, 4, 5, 6, 7, 8].map(n => <option key={n} value={n}>{n}</option>)}</select></label>}
        {o.type === "treemap" && <label className="small pop-check" title={t("Réduire la police dans les petits rectangles pour écrire le nom de famille en entier")}>
          <input type="checkbox" checked={!!o.tileFit} onChange={e => set({ tileFit: e.target.checked })} /> {t("Noms en entier")}</label>}
        {o.type === "treemap" && <label className="small">{t("Liste sous le graphique")}
          <select value={Number(o.tileList) || 0} onChange={e => set({ tileList: Number(e.target.value) })}>{TILE_LISTS.map(([k, l]) => <option key={k} value={k}>{t(l, { n: k })}</option>)}</select></label>}
        {shares || (o.type === "treemap" && o.tile === "cat")
          ? <span className="small muted">{t("Couleurs : une par famille (les 8 premières), « Autres » en gris.")}</span>
          : <span className="pop-swatches small" role="group" aria-label={t("Couleur")}>{t("Couleur")}
              {SWATCHES.map(c => <button key={c} type="button" className={["pop-swatch", o.color === c && "on"].filter(Boolean).join(" ")} style={{ background: c }}
                aria-label={c} aria-pressed={o.color === c} onClick={() => set({ color: c })} />)}
              <input type="color" value={o.color} onChange={e => set({ color: e.target.value })} aria-label={t("Autre couleur")} title={t("Autre couleur")} /></span>}
      </div>
      {data?.items.length > 0 && (
        <div className="pop-intro">
          <label className="small" htmlFor="pop-intro">{t("Texte d’introduction ({{lang}})", { lang: lang.toUpperCase() })}</label>
          <textarea id="pop-intro" dir="auto" rows={4} value={intro} maxLength={6000} onChange={e => setIntro(e.target.value)} />
          {o.intro?.[lang] != null && <button type="button" className="link-btn small" onClick={() => setIntro(undefined)}>{t("Revenir au texte automatique")}</button>}
        </div>
      )}
      {pub && data?.items.length > 0 && <PublishPanel key={JSON.stringify(spec)} spec={spec} texts={l => textsFor(l, true)} onClose={() => setPub(false)} onPublished={onPublished} />}
      {(synth ? so.level === "city" : o.where === "city") && <ScopeBox key={synth ? `s${lot}` : "p"} lot={synth ? lot : 0} onChange={setScope} />}
      {error && <div className="error" role="alert">{error}</div>}
      {data && (data.items.length ? (
        <>
          <h3 className="pop-chart-title">{title}</h3>
          <ClanChart data={data} measure={o.measure} script={o.script} type={o.type} color={o.color} relief={o.relief} intro={intro} svgRef={svgRef} label={title} details={!!o.details} tile={o.tile || "shade"} tileValue={o.tileValue || "pct"} tileLayout={o.tileLayout || "auto"} tileStrips={Number(o.tileStrips) || 0} tileFit={!!o.tileFit} tileList={Number(o.tileList) || 0} />
          <p className="small muted">{t("Total de référence : {{n}} personne(s) ({{w}}). Pourcentages et « pour 10 000 » arrondis à un chiffre après la virgule.", { n: num(data.total), w: where })}</p>
          <div className="pop-table-wrap">
            <table className="table small pop-stats-table">
              <thead><tr><th className="num">#</th><th>{byFamily ? t("Nom de famille") : t("Grande famille")}</th>{!byFamily && <th className="num">{t("Noms de famille")}</th>}<th className="num">{t("Personnes")}</th>
                {o.measure !== "n" && <th className="num">{mLabel}</th>}</tr></thead>
              <tbody>
                {data.items.map((x, i) => (
                  <tr key={x.clan}><td className="num muted">{i + 1}</td>
                    <td dir="auto">{x.clan}{x.clanLat && <div className="pop-lat" dir="ltr">{x.clanLat}</div>}</td>
                    {!byFamily && <td className="num">{num(x.families)}</td>}<td className="num">{num(x.n)}</td>
                    {o.measure !== "n" && <td className="num">{showMeasure(measureOf(x.n, data.total, o.measure), o.measure)}</td>}</tr>
                ))}
                <tr className="muted"><td></td><td>{byFamily ? t("Autres noms de famille") : t("Autres grandes familles")}</td>{!byFamily && <td></td>}<td className="num">{num(data.rest)}</td>
                  {o.measure !== "n" && <td className="num">{showMeasure(measureOf(data.rest, data.total, o.measure), o.measure)}</td>}</tr>
                <tr className="pop-stats-total"><td></td><td>{t("Total")}</td>{!byFamily && <td className="num">{num(data.clans)}</td>}<td className="num">{num(data.total)}</td>
                  {o.measure !== "n" && <td className="num">{showMeasure(measureOf(data.total, data.total, o.measure), o.measure)}</td>}</tr>
              </tbody>
            </table>
          </div>
          {!byFamily && <ClanParts data={data} where={where} />}
        </>
      ) : <p className="muted small">{t("Aucune grande famille.")}</p>)}
    </>
  );
}

/** V0.8.72 — the family names of each wider family of the top: persons and share in the wider family (totals only), CSV export */
function ClanParts({ data, where }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(() => new Set());
  const byClan = useMemo(() => {
    const m = new Map();
    for (const p of data.parts || []) { if (!m.has(p.clan)) m.set(p.clan, []); m.get(p.clan).push(p); }
    return m;
  }, [data]);
  const many = data.items.filter(x => (byClan.get(x.clan) || []).length > 1);
  const pct = (n, of) => `${one((n * 100) / (of || 1))} %`;
  const toggle = c => setOpen(s => { const n = new Set(s); n.has(c) ? n.delete(c) : n.add(c); return n; });
  const all = many.length > 0 && many.every(x => open.has(x.clan));
  const csv = () => {
    const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [[t("Rang"), t("Grande famille"), t("Grande famille (latin)"), t("Nom de famille"), t("Nom de famille (latin)"), t("Personnes"), t("Part dans la grande famille (%)")].map(q).join(";")];
    data.items.forEach((x, i) => (byClan.get(x.clan) || []).forEach(p =>
      lines.push([i + 1, x.clan, x.clanLat, p.family, p.familyLat, p.n, one((p.n * 100) / (x.n || 1))].map(q).join(";"))));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `composition-grandes-familles-top${data.top}${data.imada ? "-" + data.imada : FILE_PART[data.scope] ?? ""}.csv`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <section className="card pop-parts" aria-labelledby="pop-parts-h">
      <div className="pop-parts-head">
        <h3 id="pop-parts-h">{t("Composition des grandes familles du top")}</h3>
        {many.length > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(all ? new Set() : new Set(many.map(x => x.clan)))}>
          {all ? t("Tout replier") : t("Tout déplier")}</button>}
        <button type="button" className="btn btn-ghost btn-sm" onClick={csv}>{t("Exporter CSV")}</button>
      </div>
      <p className="small muted">{t("Noms de famille de chaque grande famille ({{w}}) : personnes et part dans la grande famille. Totaux seulement.", { w: where })}</p>
      <ol className="pop-parts-list">
        {data.items.map((x, i) => {
          const ps = byClan.get(x.clan) || [], single = ps.length <= 1, on = open.has(x.clan);
          return (
            <li key={x.clan} className={single ? "single" : ""}>
              <div className="pop-parts-row">
                <span className="muted num">{i + 1}</span>
                {single
                  ? <span className="pop-parts-name"><bdi>{x.clan}</bdi>{x.clanLat && <span className="pop-lat" dir="ltr">{x.clanLat}</span>}</span>
                  : <button type="button" className="link-btn pop-parts-name" aria-expanded={on} onClick={() => toggle(x.clan)}>
                      <span aria-hidden="true">{on ? "−" : "+"}</span> <bdi>{x.clan}</bdi>{x.clanLat && <span className="pop-lat" dir="ltr">{x.clanLat}</span>}</button>}
                <span className="small muted">{single ? t("un seul nom") : t("{{n}} noms de famille", { n: num(ps.length) })}</span>
                <span className="num small">{t("{{n}} personne(s)", { n: num(x.n) })}</span>
              </div>
              {!single && on && (
                <table className="table small pop-parts-table">
                  <thead><tr><th>{t("Nom de famille")}</th><th className="num">{t("Personnes")}</th><th className="num">{t("Part")}</th></tr></thead>
                  <tbody>{ps.map(p => (
                    <tr key={p.family}><td dir="auto">{p.family}{p.familyLat && <div className="pop-lat" dir="ltr">{p.familyLat}</div>}</td>
                      <td className="num">{num(p.n)}</td>
                      <td className="num"><span className="pop-parts-bar" style={{ "--w": `${(p.n * 100) / (x.n || 1)}%` }} />{pct(p.n, x.n)}</td></tr>
                  ))}</tbody>
                </table>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** V0.8.58 — start of family names replaced (« ابن … » → « بن … »): preview, then replacement confirmed by the admin */
const NONE = "∅";   // replaced by nothing
function PrefixFix({ stamp, onChanged }) {
  const { t } = useTranslation();
  const [v, setV] = useState({ prefix: "", repl: "", word: true, keep: true });
  const [prev, setPrev] = useState(null);
  const [rules, setRules] = useState([]);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api("/api/admin/pop/family-prefix").then(d => setRules(d.rules)).catch(() => {}); }, [stamp]);
  const set = o => { setV(x => ({ ...x, ...o })); setPrev(null); };
  const preview = async () => {
    setBusy(true); setMsg(null);
    try { setPrev(await api(`/api/admin/pop/family-prefix/preview?${new URLSearchParams({ prefix: v.prefix.trim(), repl: v.repl.trim(), word: v.word ? "1" : "0" })}`)); }
    catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
  };
  const run = async (fn, text) => {
    setBusy(true); setMsg(null);
    try { const r = await fn(); setMsg({ type: "ok", text: text(r) }); setPrev(null); onChanged(); } catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
  };
  const done = r => [t("Nom de famille corrigé pour {{n}} personne(s).", { n: num(r.done) }), r.kept ? t("Règle retenue.") : ""].filter(Boolean).join(" ");
  const apply = () => confirm(t("Remplacer le début « {{a}} » par « {{b}} » pour {{n}} personne(s) ({{k}} nom(s) de famille) ?", { a: prev.prefix, b: prev.repl || NONE, n: num(prev.persons), k: num(prev.names) }))
    && run(() => api("/api/admin/pop/family-prefix/apply", { method: "POST", body: { prefix: prev.prefix, repl: prev.repl, word: prev.word, keep: v.keep } }), done);
  return (
    <details className="pop-rules pop-prefix">
      <summary>{t("Remplacer un début de nom de famille")}{rules.length > 0 && ` (${num(rules.length)})`}</summary>
      <p className="small muted">{t("Par exemple « ابن » → « بن » : « ابن علي » devient « بن علي ». Le latin et la grande famille suivent ; les noms corrigés à la main ne sont pas touchés. Rien n’est écrit sans votre confirmation.")}</p>
      <div className="pop-filters">
        <label className="small">{t("Commence par")}<input className="pop-ar-input" dir="auto" value={v.prefix} onChange={e => set({ prefix: e.target.value })} /></label>
        <label className="small">{t("Remplacer par")}<input className="pop-ar-input" dir="auto" value={v.repl} placeholder={t("(vide : supprimer)")} onChange={e => set({ repl: e.target.value })} /></label>
        <label className="pop-keep small"><input type="checkbox" checked={v.word} onChange={e => set({ word: e.target.checked })} /> {t("Mot entier (suivi d’un espace)")}</label>
        <button className="btn btn-ghost btn-sm" disabled={busy || !v.prefix.trim() || v.prefix.trim() === v.repl.trim()} onClick={preview}>{t("Aperçu")}</button>
      </div>
      {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}</div>}
      {prev && (
        <div className="pop-prefix-prev">
          <p className="small">{t("{{n}} personne(s), {{k}} nom(s) de famille ; {{m}} nom(s) ({{mp}} personne(s)) rejoignent un nom qui existe déjà.", { n: num(prev.persons), k: num(prev.names), m: num(prev.merge), mp: num(prev.mergePersons) })}
            {prev.hand > 0 && <> {t("{{n}} nom(s) corrigé(s) à la main restent tels quels.", { n: num(prev.hand) })}</>}</p>
          {prev.examples.length > 0 && (
            <table className="table small">
              <thead><tr><th>{t("Avant")}</th><th>{t("Après")}</th><th className="num">{t("Personnes")}</th><th></th></tr></thead>
              <tbody>{prev.examples.map(x => (
                <tr key={x.from}><td dir="auto">{x.from}</td><td dir="auto">{x.to}</td><td className="num">{num(x.n)}</td>
                  <td className="small muted">{x.exists ? t("nom existant") : ""}</td></tr>
              ))}</tbody>
            </table>
          )}
          {prev.persons > 0 && (
            <div className="actions">
              <label className="pop-keep small"><input type="checkbox" checked={v.keep} onChange={e => setV(x => ({ ...x, keep: e.target.checked }))} /> {t("Retenir la règle (appliquée aussi après chaque import)")}</label>
              <button className="btn btn-gold btn-sm" disabled={busy} onClick={apply}>{t("Remplacer pour {{n}} personne(s)", { n: num(prev.persons) })}</button>
            </div>
          )}
        </div>
      )}
      {rules.length > 0 && (
        <table className="table small">
          <thead><tr><th>{t("Commence par")}</th><th>{t("Remplacer par")}</th><th>{t("Mot entier")}</th><th className="num">{t("Encore à corriger")}</th><th></th></tr></thead>
          <tbody>{rules.map(r => (
            <tr key={r.id}><td dir="auto">{r.prefix}</td><td dir="auto">{r.repl || NONE}</td><td>{r.word ? "✔" : ""}</td><td className="num">{num(r.remaining)}</td>
              <td>{r.remaining > 0 && <><button className="link-btn" disabled={busy} onClick={() => confirm(t("Remplacer le début « {{a}} » par « {{b}} » pour {{n}} personne(s) ?", { a: r.prefix, b: r.repl || NONE, n: num(r.remaining) }))
                  && run(() => api(`/api/admin/pop/family-prefix/${r.id}/apply`, { method: "POST", body: {} }), done)}>{t("Appliquer ({{n}})", { n: num(r.remaining) })}</button>{" · "}</>}
                <button className="link-btn danger" disabled={busy} onClick={() => confirm(t("Supprimer la règle {{a}} → {{b}} ? Les noms déjà corrigés restent corrigés.", { a: r.prefix, b: r.repl || NONE }))
                  && run(() => api(`/api/admin/pop/family-prefix/${r.id}`, { method: "DELETE" }), () => t("Règle supprimée."))}>{t("Supprimer")}</button></td></tr>
          ))}</tbody>
        </table>
      )}
    </details>
  );
}

/** V0.8.75 — names cleaned: the Arabic tatweel « ـ » removed (كمـال → كمال), after a preview and the admin's confirmation */
const TAT_FIELDS = [["first", "Prénom"], ["father", "Père"], ["grandfather", "Grand-père"], ["family", "Nom de famille"], ["clan", "Grande famille"], ["fullName", "Nom complet"]];
// « ـ » coloured (and a bit longer) so « before » differs visibly from « after »
const showTatweel = w => String(w).split("\u0640").flatMap((part, i) => i ? [<span key={i} className="pop-tat">{"\u0640\u0640"}</span>, part] : [part]);
function CleanNames({ stamp, onChanged }) {
  const { t } = useTranslation();
  const [counts, setCounts] = useState({});   // persons concerned by each cleanup
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return (
    <details className="pop-rules pop-clean">
      <summary>{t("Nettoyage des noms")}{total > 0 && ` (${num(total)})`}</summary>
      <CleanOp op="tatweel" stamp={stamp} onChanged={onChanged} onCount={n => setCounts(c => ({ ...c, tatweel: n }))} show={showTatweel}
        title={t("Trait d’allongement « ـ »")}
        intro={t("Le trait d’allongement arabe « ـ » à l’intérieur des mots est supprimé : « كمـال » devient « كمال ». Prénom, père, grand-père, nom de famille, grande famille et nom complet ; les personnes corrigées à la main aussi (seul ce trait est retiré). Les imports le retirent déjà. Rien n’est écrit sans votre confirmation.")}
        none={t("Aucun nom ne contient « ـ ».")}
        ask={n => t("Supprimer le « ـ » des noms de {{n}} personne(s) ? Seul ce trait est retiré, les lettres ne changent pas.", { n: num(n) })} />
      <CleanOp op="abd" stamp={stamp} onChanged={onChanged} onCount={n => setCounts(c => ({ ...c, abd: n }))} show={showAbd}
        title={t("« عبد » collé au mot suivant")}
        intro={t("« عبد الرحمان » devient « عبدالرحمان », l’écriture la plus fréquente : une seule écriture pour les recherches, les statistiques et les grandes familles. Mêmes champs ; seule l’espace après « عبد » est retirée. Les imports la retirent déjà. Rien n’est écrit sans votre confirmation.")}
        none={t("Aucun nom n’a d’espace après « عبد ».")}
        ask={n => t("Coller « عبد » au mot suivant dans les noms de {{n}} personne(s) ? Seule l’espace est retirée.", { n: num(n) })} />
    </details>
  );
}
// V0.8.80: the space after « عبد » shown (a small dot) so « before » differs visibly from « after »
const showAbd = w => String(w).split(/(عبد\s+)/).map((part, i) => i % 2 ? <Fragment key={i}>عبد<span className="pop-tat">{"·"}</span></Fragment> : part);
function CleanOp({ op, stamp, onChanged, onCount, show, title, intro, none, ask }) {
  const { t, i18n } = useTranslation();
  const dir = i18n.language === "ar" ? "rtl" : "ltr";   // the Arabic samples inside a French title keep their place
  const [prev, setPrev] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api(`/api/admin/pop/clean/${op}/preview`).then(d => { setPrev(d); onCount(d.persons); }).catch(e => setMsg({ type: "error", text: e.message }));
  }, [stamp]);   // eslint-disable-line react-hooks/exhaustive-deps
  const apply = async () => {
    if (!confirm(ask(prev.persons))) return;
    setBusy(true); setMsg(null);
    try {
      const r = await api(`/api/admin/pop/clean/${op}/apply`, { method: "POST", body: {} });
      setMsg({ type: "ok", text: t("Noms nettoyés pour {{n}} personne(s).", { n: num(r.done) }) + (r.rules ? " " + t("{{n}} règle(s) mise(s) à jour.", { n: num(r.rules) }) : "") });
      onChanged();
    } catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
  };
  return (
    <section className={`pop-clean-op pop-clean-${op}`}>
      <h4 dir={dir}>{title}{prev?.persons > 0 && <bdi> ({num(prev.persons)})</bdi>}</h4>
      <p className="small muted" dir={dir}>{intro}</p>
      {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}</div>}
      {prev && (prev.persons === 0 ? <p className="small">{none}</p> : (
        <div className="pop-prefix-prev">
          <p className="small">{t("{{n}} personne(s) concernée(s) :", { n: num(prev.persons) })}{" "}
            {TAT_FIELDS.filter(([k]) => prev[k] > 0).map(([k, l]) => `${t(l)} ${num(prev[k])}`).join(" · ")}
            {prev.rules > 0 && <> · {t("{{n}} règle(s) gardée(s)", { n: num(prev.rules) })}</>}</p>
          {prev.examples.length > 0 && (
            <table className="table small">
              <thead><tr><th>{t("Avant")}</th><th>{t("Après")}</th><th className="num">{t("Personnes")}</th></tr></thead>
              <tbody>{prev.examples.map(x => <tr key={x.from}><td dir="auto">{show(x.from)}</td><td dir="auto">{x.to}</td><td className="num">{num(x.n)}</td></tr>)}</tbody>
            </table>
          )}
          <div className="actions"><button className="btn btn-gold btn-sm" disabled={busy} onClick={apply}>{t("Nettoyer {{n}} personne(s)", { n: num(prev.persons) })}</button></div>
        </div>
      ))}
    </section>
  );
}

/** V0.8.60 — the persons of the filters descend from the same father: added under him in a family tree, after confirmation */
/** V0.8.67 — where and how to add: tree (or a new one), Latin family name, father, grandfather, mother; one recap, one button */
const NEW_TREE = "__new";
function AddPlan({ p0, srcIds, suggested, withRoot, busy, count, onCommit }) {
  const { t } = useTranslation();
  const [sug, setSug] = useState(null);
  const [tree, setTree] = useState(suggested || "");
  const [nt, setNt] = useState({ nameAr: p0.family || "", nameLat: "" });
  const [famLat, setFamLat] = useState("");
  const [cand, setCand] = useState(null);
  const [father, setFather] = useState("");     // "<id>", "pop:<srcId>", "new" or "root"
  const [grand, setGrand] = useState("none");   // "<id>", "pop:<srcId>", "new" or "none"
  const [mother, setMother] = useState("none"); // "none", "id:<id>", "pop:<srcId>" or "new"
  const [mq, setMq] = useState({ first: "", family: "", father: "", grandfather: "" });
  const [mres, setMres] = useState(null);
  const [err, setErr] = useState(null);
  const ids = srcIds.join(",");
  const closeName = { first: t("prénom approchant"), father: t("père approchant"), grandfather: t("grand-père approchant"), family: t("nom de famille approchant") };
  const mqLabel = { first: t("Prénom"), family: t("Nom de famille"), father: t("Père"), grandfather: t("Grand-père") };
  useEffect(() => {
    api(`/api/admin/pop/add/suggest?${new URLSearchParams({ family: p0.family || "", father: p0.father || "", grandfather: p0.grandfather || "", srcIds: ids })}`)
      .then(d => { setSug(d); setFamLat(d.familyLat || ""); setNt(x => ({ ...x, nameLat: d.familyLat || "" })); }).catch(e => setErr(e.message));
  }, [p0.family, p0.father, p0.grandfather, ids]);
  useEffect(() => {
    setCand(null); setGrand("none");
    if (!tree) { setFather(""); return; }
    if (tree === NEW_TREE) { setCand({ fathers: [], grandfathers: [] }); setFather(p0.father ? "new" : "root"); setGrand(p0.grandfather ? "new" : "none"); return; }
    setFather("");
    api(`/api/admin/pop/siblings/fathers?${new URLSearchParams({ tree, father: p0.father || "", grandfather: p0.grandfather || "" })}`)
      .then(d => { setCand(d); setFather(d.fathers[0]?.grandMatch && !d.fathers[0].close ? String(d.fathers[0].id) : ""); }).catch(e => setErr(e.message));
  }, [tree, p0.father, p0.grandfather]);
  const fatherId = /^\d+$/.test(father) ? Number(father) : null;
  // the wives of an existing father are proposed at once
  useEffect(() => {
    setMres(null); setMother("none");
    if (fatherId) api(`/api/admin/pop/mothers?fatherId=${fatherId}`).then(setMres).catch(() => {});
  }, [fatherId]);
  const searchMother = () => {
    setErr(null);
    api(`/api/admin/pop/mothers?${new URLSearchParams({ ...mq, fatherId: fatherId || "" })}`).then(d => { setMres(d); if (d.tooFew) setErr(t("Saisissez au moins deux noms pour chercher la mère.")); })
      .catch(e => setErr(e.message));
  };
  if (!sug) return err ? <div className="error">{err}</div> : <p className="muted small">{t("Chargement…")}</p>;
  const treeName = x => x.nameLat || x.nameAr || x.slug;
  const chosen = tree === NEW_TREE ? { nameAr: nt.nameAr, nameLat: nt.nameLat } : sug.trees.find(x => x.slug === tree);
  const exactTwin = tree === NEW_TREE && sug.similar.find(x => x.level === "exact");
  const nm = (c, she) => <><span dir="auto">{c.first}</span>{c.father && <span className="muted"> {she ? t("fille de") : t("fils de")} <span dir="auto">{c.father}</span></span>}</>;
  const popOf = (list, v) => list.find(x => `pop:${x.srcId}` === v);
  const freePopFathers = sug.popFathers.filter(x => !x.treePersonId), linkedPopFathers = sug.popFathers.filter(x => x.treePersonId);
  const fatherNew = father === "new" || father.startsWith("pop:");
  const pf = popOf(sug.popFathers, father), pg = popOf(sug.popGrandfathers, grand);
  const motherName = (() => {
    if (mother === "new") return mq.first;
    const all = [...(mres?.wives || []), ...(mres?.tree || [])];
    if (mother.startsWith("id:")) return all.find(x => `id:${x.id}` === mother)?.first;
    if (mother.startsWith("pop:")) return mres?.pop.find(x => `pop:${x.srcId}` === mother)?.first;
    return "";
  })();
  const fatherName = father === "root" ? "" : pf ? pf.first : father === "new" ? p0.father
    : [...(cand?.fathers || []), ...linkedPopFathers.map(x => ({ id: x.treePersonId, first: x.first }))].find(x => String(x.id) === father)?.first;
  const grandName = !fatherNew ? "" : pg ? pg.first : grand === "new" ? p0.grandfather : grand === "none" ? "" : cand?.grandfathers.find(x => String(x.id) === grand)?.first;
  const ready = tree && father && (tree !== NEW_TREE || ((nt.nameAr || nt.nameLat) && !exactTwin)) && (mother !== "new" || mq.first.trim());
  const recap = [
    `${t("arbre")} « ${treeName(chosen || {}) || ""} »${tree === NEW_TREE ? ` (${t("nouveau")})` : ""}`,
    grandName && `${t("grand-père")} ${grandName}${grand === "new" || pg ? ` (${t("créé")})` : ""}`,
    fatherName ? `${t("père")} ${fatherName}${fatherNew ? ` (${t("créé")})` : ""}` : t("sans père (racine)"),
    motherName && `${t("mère")} ${motherName}${mother === "new" || mother.startsWith("pop:") ? ` (${t("créée")})` : ""}${fatherName ? ` — ${t("épouse du père")}` : ""}`,
    t("{{n}} personne(s)", { n: num(count) }),
    famLat && `${t("nom latin")} « ${famLat} »`,
  ].filter(Boolean).join(" · ");
  const commit = () => {
    const body = { srcIds, familyLat: famLat };
    if (tree === NEW_TREE) body.newTree = nt; else body.tree = tree;
    if (father === "root") body.root = true;
    else if (fatherNew) {
      body.newFather = pf ? { srcId: pf.srcId } : {};
      if (pg) body.newFather.grandfatherSrcId = pg.srcId;
      else if (grand === "new") body.newFather.newGrandfather = true;
      else if (/^\d+$/.test(grand)) body.newFather.grandfatherId = Number(grand);
    } else body.fatherId = Number(father);
    if (mother.startsWith("id:")) body.mother = { id: Number(mother.slice(3)) };
    else if (mother.startsWith("pop:")) body.mother = { srcId: Number(mother.slice(4)) };
    else if (mother === "new") body.mother = { new: mq };
    onCommit(body, recap, chosen && treeName(chosen));
  };
  const closeNote = c => c.close?.length > 0 && <span className="pop-close small"> · ~ {c.close.map(k => closeName[k]).join(", ")}</span>;
  return (
    <div className="pop-plan">
      {err && <div className="error small">{err}</div>}
      <h4>{t("Arbre")}</h4>
      <select value={tree} onChange={e => setTree(e.target.value)} aria-label={t("Arbre")}>
        <option value="">{t("Choisir un arbre…")}</option>
        <option value={NEW_TREE}>➕ {t("Nouvel arbre…")}</option>
        {sug.trees.map(x => <option key={x.slug} value={x.slug}>{treeName(x)}{x.slug === suggested ? ` — ${t("proposé")}` : ""} ({num(x.persons)})</option>)}
      </select>
      {tree !== NEW_TREE && sug.similar.length > 0 && !sug.similar.some(x => x.slug === tree) &&
        <p className="small muted">{t("Arbres de ce nom :")} {sug.similar.map(x => <button key={x.slug} type="button" className="link-btn" onClick={() => setTree(x.slug)}>{treeName(x)}{x.level === "close" ? " ~" : ""}</button>)}</p>}
      {tree === NEW_TREE && (
        <div className="pop-plan-new">
          <label>{t("Nom arabe de l’arbre")} <input dir="auto" value={nt.nameAr} onChange={e => setNt({ ...nt, nameAr: e.target.value })} maxLength={100} /></label>
          <label>{t("Nom latin de l’arbre")} <input value={nt.nameLat} onChange={e => setNt({ ...nt, nameLat: e.target.value })} maxLength={100} /></label>
          {sug.similar.length > 0 && <div className="pop-maybe small">⚠ {exactTwin ? t("Un arbre de ce nom existe déjà : choisissez-le.") : t("Un arbre au nom approchant existe déjà :")}{" "}
            {sug.similar.map(x => <button key={x.slug} type="button" className="link-btn" onClick={() => setTree(x.slug)}>{treeName(x)} ({num(x.persons)})</button>)}</div>}
        </div>
      )}
      <label className="pop-plan-lat">{t("Nom de famille (latin)")} <input value={famLat} onChange={e => setFamLat(e.target.value)} maxLength={100} />
        <small className="muted"> {t("pour toutes les personnes créées de la famille « {{f}} » (modifiable)", { f: p0.family })}</small></label>

      {tree && cand && <>
        <h4>{t("Père")}</h4>
        <div className="pop-sib-choices">
          {cand.fathers.map(c => (
            <label key={c.id}><input type="radio" name="plan-father" checked={father === String(c.id)} onChange={() => setFather(String(c.id))} /> 🌳 {nm(c)}
              <small className="muted"> · {t("{{n}} enfant(s)", { n: num(c.children) })}{c.deathYear ? ` · † ${c.deathYear}` : ""}</small>
              {c.grandMatch && <small className="pop-hint"> · ✔ {t("même grand-père")}</small>}{c.close && <span className="pop-close small"> · ~ {t("prénom approchant")}</span>}</label>
          ))}
          {linkedPopFathers.filter(x => !cand.fathers.some(c => c.id === x.treePersonId)).map(x => (
            <label key={x.srcId}><input type="radio" name="plan-father" checked={father === String(x.treePersonId)} onChange={() => setFather(String(x.treePersonId))} /> 🌳 {nm(x)}
              <small className="muted"> · {t("déjà dans un arbre (ligne de la population liée)")}</small></label>
          ))}
          {freePopFathers.map(x => (
            <label key={x.srcId}><input type="radio" name="plan-father" checked={father === `pop:${x.srcId}`} onChange={() => setFather(`pop:${x.srcId}`)} /> 👥 {nm(x)}
              <small className="muted"> · {t("dans la population, l’ajouter aussi")} · {[x.imada, x.deathDate && `† ${x.deathDate}`].filter(Boolean).join(" · ")}</small></label>
          ))}
          {p0.father && <label><input type="radio" name="plan-father" checked={father === "new"} onChange={() => setFather("new")} /> {t("Créer le père « {{f}} »", { f: p0.father })}</label>}
          {withRoot && <label><input type="radio" name="plan-father" checked={father === "root"} onChange={() => setFather("root")} /> {t("Sans père (racine de l’arbre, rattachée au nom de famille)")}</label>}
        </div>
        {fatherNew && (
          <div className="pop-sib-choices pop-sib-grand">
            <span className="small">{t("Son père (grand-père des personnes) :")}</span>
            {cand.grandfathers.map(c => (
              <label key={c.id}><input type="radio" name="plan-grand" checked={grand === String(c.id)} onChange={() => setGrand(String(c.id))} /> 🌳 {nm(c)}
                <small className="muted"> · {t("{{n}} enfant(s)", { n: num(c.children) })}</small>{c.close && <span className="pop-close small"> · ~ {t("prénom approchant")}</span>}</label>
            ))}
            {sug.popGrandfathers.filter(x => !x.treePersonId).map(x => (
              <label key={x.srcId}><input type="radio" name="plan-grand" checked={grand === `pop:${x.srcId}`} onChange={() => setGrand(`pop:${x.srcId}`)} /> 👥 {nm(x)}
                <small className="muted"> · {t("dans la population, l’ajouter aussi")}{x.imada ? ` · ${x.imada}` : ""}</small>
                {x.match && <small className="pop-hint"> · ✔ {t("même arrière-grand-père")}</small>}</label>
            ))}
            {p0.grandfather && <label><input type="radio" name="plan-grand" checked={grand === "new"} onChange={() => setGrand("new")} /> {t("Créer aussi le grand-père « {{g}} »", { g: p0.grandfather })}</label>}
            <label><input type="radio" name="plan-grand" checked={grand === "none"} onChange={() => setGrand("none")} /> {t("Sans grand-père (le père devient une racine)")}</label>
          </div>
        )}

        <h4>{t("Mère")} <small className="muted">({t("facultatif")})</small></h4>
        <div className="pop-sib-choices">
          <label><input type="radio" name="plan-mother" checked={mother === "none"} onChange={() => setMother("none")} /> {t("Aucune")}</label>
          {(mres?.wives || []).map(c => (
            <label key={c.id}><input type="radio" name="plan-mother" checked={mother === `id:${c.id}`} onChange={() => setMother(`id:${c.id}`)} /> 💍 {nm(c, true)}
              {c.family && <> · <span dir="auto">{c.family}</span></>}<small className="pop-hint"> · {t("épouse du père")}</small></label>
          ))}
        </div>
        <div className="pop-plan-mq">
          {["first", "family", "father", "grandfather"].map(k => (
            <input key={k} dir="auto" value={mq[k]} maxLength={100} placeholder={mqLabel[k]}
              aria-label={mqLabel[k]}
              onChange={e => setMq({ ...mq, [k]: e.target.value })} onKeyDown={e => { if (e.key === "Enter") searchMother(); }} />
          ))}
          <button type="button" className="btn btn-ghost btn-sm" onClick={searchMother}>🔎 {t("Chercher la mère")}</button>
        </div>
        {mres && !mres.tooFew && (mres.tree.length > 0 || mres.pop.length > 0 || mq.first) && (
          <div className="pop-sib-choices">
            {mres.tree.map(c => (
              <label key={c.id}><input type="radio" name="plan-mother" checked={mother === `id:${c.id}`} onChange={() => setMother(`id:${c.id}`)} /> 🌳 {nm(c, true)}
                {c.grandfather && <span className="muted"> ← <span dir="auto">{c.grandfather}</span></span>}{c.family && <> · <span dir="auto">{c.family}</span></>}
                <small className="muted"> · {c.tree || t("hors arbre")}</small>{closeNote(c)}</label>
            ))}
            {mres.pop.map(c => (
              <label key={c.srcId}><input type="radio" name="plan-mother" checked={mother === `pop:${c.srcId}`} onChange={() => setMother(`pop:${c.srcId}`)} /> 👥 {nm(c, true)}
                {c.grandfather && <span className="muted"> ← <span dir="auto">{c.grandfather}</span></span>}{c.family && <> · <span dir="auto">{c.family}</span></>}
                <small className="muted"> · {t("dans la population, l’ajouter aussi")}{c.imada ? ` · ${c.imada}` : ""}{c.deathDate ? ` · † ${c.deathDate}` : ""}</small>{closeNote(c)}</label>
            ))}
            {mres.total > 40 && <p className="small muted">{t("{{n}} résultats : précisez la recherche.", { n: num(mres.total) })}</p>}
            {!mres.tree.length && !mres.pop.length && <p className="small muted">{t("Aucune femme trouvée pour ces noms.")}</p>}
            {mq.first.trim() && <label><input type="radio" name="plan-mother" checked={mother === "new"} onChange={() => setMother("new")} /> {t("Créer la mère « {{m}} »", { m: [mq.first, mq.father, mq.grandfather].filter(Boolean).join(" ") })}</label>}
          </div>
        )}
      </>}

      {ready && <p className="small pop-plan-recap">{recap}</p>}
      <div className="actions"><button className="btn btn-gold btn-sm" disabled={busy || !ready} onClick={commit}>{t("Ajouter à l’arbre")}</button></div>
    </div>
  );
}

function SameFather({ filters, onDone, onClose }) {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [sel, setSel] = useState(new Set());
  const [msg, setMsg] = useState(null);
  const [last, setLast] = useState(null);
  const [batches, setBatches] = useState([]);
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);
  const qs = new URLSearchParams(Object.entries(filters).filter(([k, v]) => v && !["page", "sort", "dir"].includes(k))).toString();
  const loadBatches = () => api("/api/admin/pop/siblings/batches").then(d => setBatches(d.batches)).catch(() => {});
  useEffect(() => {
    setData(null); setMsg(null);
    api(`/api/admin/pop/siblings?${qs}`).then(d => {
      setData(d);
      setSel(new Set(d.persons.filter(p => !p.treePersonId && !MAYBE_IN.has(p.tree?.level)).slice(0, d.max).map(p => p.srcId)));   // V0.8.63: ✔ / ≈ never ticked
    }).catch(e => setMsg({ type: "error", text: e.message }));
    loadBatches();
  }, [qs]);
  if (!data) return <div className="pop-sib card">{msg ? <div className="error">{msg.text}</div> : <p className="muted small">{t("Chargement…")}</p>}</div>;
  const p0 = data.persons.find(p => sel.has(p.srcId)) || data.persons[0] || {};
  const toggle = (id, on) => setSel(s => { const n = new Set(s); on ? n.add(id) : n.delete(id); return n; });
  const commit = async (body, recap) => {
    if (!confirm(`${t("Ajouter à l’arbre ?")}\n${recap}`)) return;
    setBusy(true); setMsg(null);
    try {
      const r = await api("/api/admin/pop/siblings/commit", { method: "POST", body });
      setLast(r); setMsg({ type: "ok", text: t("{{n}} personne(s) ajoutée(s) à l’arbre.", { n: num(r.added) }) });
      onDone(); loadBatches(); setRound(x => x + 1);
      setData(d => ({ ...d, persons: d.persons.map(p => (sel.has(p.srcId) ? { ...p, treePersonId: -1 } : p)) })); setSel(new Set());
    } catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
  };
  const undo = async id => {
    if (!confirm(t("Annuler cet ajout ? Les personnes créées dans l’arbre sont supprimées, sauf celles modifiées ensuite ou reliées à d’autres personnes."))) return;
    setBusy(true);
    try { const r = await api(`/api/admin/pop/siblings/${id}/undo`, { method: "POST", body: {} }); setMsg({ type: "ok", text: t("Ajout annulé : {{n}} personne(s) retirée(s) de l’arbre.", { n: num(r.deleted) }) }); setLast(null); onDone(); loadBatches(); }
    catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
  };
  return (
    <div className="pop-sib card" role="region" aria-label={t("Ces personnes descendent du même père")}>
      <div className="pop-sib-head">
        <h3>{t("Ces personnes descendent du même père « {{f}} »", { f: filters.father })}</h3>
        <button className="btn btn-ghost btn-sm" onClick={onClose}>{t("Fermer")}</button>
      </div>
      <p className="small muted">{t("Les personnes cochées sont ajoutées à l’arbre choisi comme enfants du même père. Celles sans date de décès sont marquées « vivant : inconnu », donc cachées des membres jusqu’à votre décision. Au plus {{n}} à la fois ; un ajout peut être annulé.", { n: data.max })}</p>
      {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}
        {last && <> <Link to={`/tree?f=${encodeURIComponent(last.tree)}`}>{t("Ouvrir l’arbre")}</Link> · <button className="link-btn" disabled={busy} onClick={() => undo(last.batch)}>{t("Annuler cet ajout")}</button></>}</div>}

      <h4>{t("Personnes ({{n}} cochée(s))", { n: num(sel.size) })}</h4>
      {data.more && <p className="small error">{t("Plus de 200 personnes : précisez les filtres (nom de famille, grand-père).")}</p>}
      <div className="pop-table-wrap">
        <table className="table small">
          <thead><tr><th></th><th>{t("Nom complet")}</th><th>{t("Grand-père")}</th><th>{t("Sexe")}</th><th>{t("Décès")}</th><th>{t("Arbre")}</th></tr></thead>
          <tbody>{data.persons.map(p => (
            <tr key={p.srcId} className={["", "muted"][+!!p.treePersonId]}>
              <td><input type="checkbox" disabled={!!p.treePersonId} checked={sel.has(p.srcId)} onChange={e => toggle(p.srcId, e.target.checked)} aria-label={p.fullName} /></td>
              <td dir="auto">{p.fullName}</td><td dir="auto">{p.grandfather}</td><td>{p.gender || ""}</td><td>{p.deathDate || ""}</td>
              <td>{p.treePersonId ? t("déjà dans l’arbre") : <TreeCell s={p.tree} />}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {sel.size > data.max && <p className="small error">{t("{{n}} personnes au plus à la fois.", { n: data.max })}</p>}
      {sel.size > 0 && sel.size <= data.max &&
        <AddPlan key={round} p0={p0} srcIds={[...sel]} suggested={data.suggested} withRoot={false} busy={busy} count={sel.size} onCommit={commit} />}

      {data.persons.some(p => !p.treePersonId && MAYBE_IN.has(p.tree?.level)) &&
        <p className="small muted">{t("Les personnes marquées ✔ ou ≈ sont peut-être déjà dans l’arbre : elles ne sont pas cochées. Pour elles, utilisez plutôt « 🔗 Lier » dans la liste (aucun doublon).")}</p>}
      {batches.length > 0 && (
        <details className="pop-rules">
          <summary>{t("Derniers ajouts à un arbre ({{n}})", { n: num(batches.length) })}</summary>
          <table className="table small">
            <thead><tr><th>{t("Date")}</th><th>{t("Arbre")}</th><th className="num">{t("Personnes")}</th><th></th></tr></thead>
            <tbody>{batches.map(b => (
              <tr key={b.id}><td>{fmt(b.createdAt)}</td><td>{b.slug ? <Link to={`/tree?f=${encodeURIComponent(b.slug)}`}>{b.tree}</Link> : "—"}</td>
                <td className="num">{num(b.persons)}{b.stats?.undone != null && <small className="muted"> ({t("annulé")})</small>}</td>
                <td>{b.persons > 0 && <button className="link-btn danger" disabled={busy} onClick={() => undo(b.id)}>{t("Annuler")}</button>}</td></tr>
            ))}</tbody>
          </table>
        </details>
      )}
    </div>
  );
}

// ---------- V0.8.63 — population lines already in a tree: linked (never duplicated), validated by the admin ----------
const MAYBE_IN = new Set(["found", "probable"]);
const LEVEL_MARK = { found: "✔", probable: "≈", close: "~", far: "≈~" };   // V0.8.69 « ≈~ » two close names or more   // V0.8.65: « ~ » close name (typing error possible)
const LINK_GROUPS = ["sure", "probable", "decide"];
const pct = (a, b) => (b ? (Math.round((1000 * a) / b) / 10).toLocaleString(locale()) : "0");

/** In the tree / not in the tree for the filters; links to validate for a family name */
function TreeCounts({ filters, stamp, onFilter, onLinks }) {
  const { t } = useTranslation();
  const [c, setC] = useState(null);
  const qs = new URLSearchParams(Object.entries(filters).filter(([k, v]) => v && !["page", "sort", "dir", "inTree", "tree"].includes(k))).toString();
  useEffect(() => {   // V0.8.102: a count given up is stopped (browser and database), a late one never shown
    setC(null);
    const c = new AbortController();
    api(`/api/admin/pop/tree-counts?${qs}`, { signal: c.signal }).then(d => { if (!c.signal.aborted) setC(d); }).catch(() => { if (!c.signal.aborted) setC(null); });
    return () => c.abort();
  }, [qs, stamp]);
  if (!c) return null;
  const tl = c.toLink;
  const nLink = tl && !tl.tooMany ? tl.sure + tl.probable + tl.decide : 0;
  return (
    <div className="pop-tcount small" role="status">
      <b dir="auto">{filters.family || t("Filtres actuels")}</b> : {t("{{n}} personne(s)", { n: num(c.total) })}
      {" · "}<button type="button" className={["link-btn", filters.inTree === "yes" && "on"].filter(Boolean).join(" ")} onClick={() => onFilter(filters.inTree === "yes" ? "" : "yes")}>
        🌳 {t("dans l’arbre")} <b>{num(c.inTree)}</b> ({pct(c.inTree, c.total)} %)</button>
      {" · "}<button type="button" className={["link-btn", filters.inTree === "no" && "on"].filter(Boolean).join(" ")} onClick={() => onFilter(filters.inTree === "no" ? "" : "no")}>
        {t("pas dans l’arbre")} <b>{num(c.notIn)}</b></button>
      {tl?.tooMany && <span className="muted"> · {t("trop de personnes pour chercher les liens : ajoutez un filtre")}</span>}
      {tl && !tl.tooMany && <>{" · "}{nLink > 0
        ? <button type="button" className="link-btn pop-tolink" onClick={onLinks}>🔗 {t("liens à valider")} <b>{num(nLink)}</b> (✔ {num(tl.sure)} · ≈ {num(tl.probable)} · ? {num(tl.decide)})</button>
        : <span className="muted">{t("aucun lien à valider")}</span>}</>}
      {!tl && <span className="muted"> · {t("choisissez un nom de famille pour chercher les liens avec les arbres")}</span>}
    </div>
  );
}

const popChain = p => [p.first, p.father, p.grandfather].filter(Boolean).join(" ← ");
function LinkWhy({ why }) {
  const { t } = useTranslation();
  const text = { taken: t("Les personnes trouvées sont déjà liées à d’autres lignes."), several: t("Plusieurs personnes possibles dans l’arbre : choisissez."),
    living: t("Vivant dans l’arbre, décédé dans la population : vérifiez."), deathYear: t("Années de décès différentes : vérifiez."),
    shared: t("La même personne de l’arbre est proposée pour plusieurs lignes : choisissez la bonne."),
    close: t("Nom approchant (erreur de saisie possible) : vérifiez."),
    far: t("Plusieurs noms approchants : à vérifier avec soin.") }[why];
  return text ? <p className="pop-link-why small">⚠ {text}</p> : null;
}
/** One population line and the persons of the trees it may be (radio when several) */
function LinkItem({ x, chosen, onChoose, name }) {
  const { t } = useTranslation();
  const p = x.pop;
  const living = { living: t("vivant"), deceased: t("décédé"), unknown: t("vivant : inconnu") };
  const closeName = { first: t("prénom approchant"), father: t("père approchant"), grandfather: t("grand-père approchant"), family: t("nom de famille approchant") };   // V0.8.65
  return (
    <div className="pop-link-item">
      <div className="pop-link-pop">
        <div><bdi dir="auto"><b>{popChain(p)}</b></bdi> · <bdi dir="auto">{p.family}</bdi></div>
        <div className="muted small">{[p.imada, p.gender, p.deathDate && `† ${p.deathDate}`, `id ${p.srcId}`].filter(Boolean).join(" · ")}</div>
      </div>
      <span className="pop-link-arrow" aria-hidden="true">⇄</span>
      <div className="pop-link-tree">
        {x.cands.map(c => (
          <label key={c.id} className={c.takenBy ? "muted" : ""}>
            <input type="radio" name={name} disabled={Boolean(c.takenBy)} checked={chosen === c.id} onChange={() => onChoose(c.id)} />
            {" "}{LEVEL_MARK[c.level]}{" "}
            <bdi dir="auto"><b>{[c.firstAr || c.firstLat, c.fatherAr || c.fatherLat, c.grandAr || c.grandLat].filter(Boolean).join(" ← ")}</b></bdi>
            {" · "}<Link to={`/tree?f=${encodeURIComponent(c.slug)}&p=${c.id}`}>{c.tree}</Link>
            <span className="muted small"> · {[c.gender, c.birthYear && `° ${c.birthYear}`, c.deathYear && `† ${c.deathYear}`, living[c.living]].filter(Boolean).join(" · ")}</span>
            {c.close?.length > 0 && <span className="pop-close small"> · {c.close.map(k => closeName[k]).join(", ")}</span>}
            {c.titled && <span className="muted small"> · {t("titre ignoré")}</span>}
            {c.takenBy && <span className="muted small"> · {t("déjà liée à la ligne {{id}}", { id: c.takenBy })}</span>}
          </label>
        ))}
      </div>
      <LinkWhy why={x.why} />
    </div>
  );
}

/** V0.8.64 — « ➕ Ajouter à l’arbre » on one line: tree (that of the family name proposed), father in that tree, new or none */
function AddOne({ p, onDone, onClose }) {
  const { t } = useTranslation();
  const [msg, setMsg] = useState(null);
  const [last, setLast] = useState(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  const [maybe, setMaybe] = useState(null);   // V0.8.65: persons of the trees that may be this one (« ~ » included)
  const [pickM, setPickM] = useState(null);
  useEffect(() => { api(`/api/admin/pop/links/one?srcId=${p.srcId}`).then(d => { const free = d.cands.filter(c => !c.takenBy); if (free.length) { setMaybe(d); setPickM(d.choice ?? free[0].id); } }).catch(() => {}); }, [p.srcId]);
  useEffect(() => { setTimeout(() => ref.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50); }, []);
  const linkInstead = async () => {
    if (!confirm(t("Lier cette ligne de la population à la personne choisie de l’arbre ? Rien n’est créé ni changé dans l’arbre."))) return;
    setBusy(true); setMsg(null);
    try { await api("/api/admin/pop/links/commit", { method: "POST", body: { links: [{ srcId: p.srcId, personId: pickM }], family: p.family } }); onDone(); onClose(); }
    catch (e) { setMsg({ type: "error", text: e.message }); setBusy(false); }
  };
  const commit = async (body, recap, treeLabel) => {
    if (maybe && !confirm(t("Une personne approchante existe déjà dans l’arbre. Ajouter quand même une nouvelle personne ?"))) return;
    if (!confirm(`${t("Ajouter {{name}} à l’arbre ?", { name: p.fullName || p.first })}\n${recap}`)) return;
    setBusy(true); setMsg(null);
    try {
      const r = await api("/api/admin/pop/siblings/commit", { method: "POST", body });
      setLast(r); setMsg({ type: "ok", text: t("{{name}} est ajouté(e) à l’arbre « {{tr}} ».", { name: p.fullName || p.first, tr: treeLabel }) });
      onDone();
    } catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
  };
  const undo = async () => {
    setBusy(true);
    try { const r = await api(`/api/admin/pop/siblings/${last.batch}/undo`, { method: "POST", body: {} }); setLast(null); setMsg({ type: "ok", text: t("Ajout annulé : {{n}} personne(s) retirée(s) de l’arbre.", { n: num(r.deleted) }) }); onDone(); }
    catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
  };
  return (
    <div className="pop-sib pop-addone card" ref={ref} role="region" aria-label={t("Ajouter à l’arbre")}>
      <div className="pop-sib-head"><h3>➕ {t("Ajouter à l’arbre")}</h3><button type="button" className="link-btn" onClick={onClose}>{t("Fermer")}</button></div>
      <p><bdi dir="auto"><b>{popChain(p)}</b></bdi> · <bdi dir="auto">{p.family}</bdi>
        <span className="muted small"> · {[p.imada, p.gender, p.deathDate && `† ${p.deathDate}`, `id ${p.srcId}`].filter(Boolean).join(" · ")}</span></p>
      {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}
        {last && <> <Link to={`/tree?f=${encodeURIComponent(last.tree)}`}>{t("Ouvrir l’arbre")}</Link> · <button className="link-btn" disabled={busy} onClick={undo}>{t("Annuler cet ajout")}</button></>}</div>}
      {!last && maybe && (
        <div className="pop-maybe">
          <p className="small"><b>⚠ {t("Peut-être déjà dans l’arbre :")}</b> {t("liez plutôt la ligne à cette personne pour éviter un doublon.")}</p>
          <LinkItem x={maybe} chosen={pickM} onChoose={setPickM} name="add-maybe" />
          <div className="actions"><button className="btn btn-primary btn-sm" disabled={busy || !pickM} onClick={linkInstead}>🔗 {t("Lier plutôt")}</button></div>
        </div>
      )}
      {!last && <>
        <p className="small muted">{t("Sans date de décès, la personne est « vivant : inconnu », donc cachée des membres jusqu’à votre décision. L’ajout peut être annulé.")}</p>
        <AddPlan p0={p} srcIds={[p.srcId]} suggested={p.tree?.slug || ""} withRoot busy={busy} count={1} onCommit={commit} />
      </>}
    </div>
  );
}

/** « 🔗 Lier » on one line of the list */
function LinkOne({ srcId, onDone, onClose }) {
  const { t } = useTranslation();
  const [x, setX] = useState(null);
  const [chosen, setChosen] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    setX(null); setMsg(null);
    api(`/api/admin/pop/links/one?srcId=${srcId}`).then(d => { setX(d); setChosen(d.choice); setTimeout(() => ref.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50); })
      .catch(e => setMsg({ type: "error", text: e.message }));
  }, [srcId]);
  // V0.8.69: the person of the tree looked for by the admin (names prefilled from the line, titles left out, close names accepted)
  const [sq, setSq] = useState(null);
  const [found, setFound] = useState(null);
  useEffect(() => { if (x?.pop) setSq({ first: x.pop.first || "", father: x.pop.father || "", grandfather: x.pop.grandfather || "", family: x.pop.family || "" }); }, [x?.pop?.srcId]);
  const search = () => api(`/api/admin/pop/links/search?${new URLSearchParams(sq)}`).then(setFound).catch(e => setMsg({ type: "error", text: e.message }));
  const sqLabel = { first: t("Prénom"), father: t("Père"), grandfather: t("Grand-père"), family: t("Nom de famille") };
  const save = async () => {
    if (!confirm(t("Lier cette ligne de la population à la personne choisie de l’arbre ? Rien n’est créé ni changé dans l’arbre."))) return;
    setBusy(true); setMsg(null);
    try { await api("/api/admin/pop/links/commit", { method: "POST", body: { links: [{ srcId: x.pop.srcId, personId: chosen }], family: x.pop.family } }); onDone(); onClose(); }
    catch (e) { setMsg({ type: "error", text: e.message }); setBusy(false); }
  };
  return (
    <div className="pop-link card" ref={ref} role="region" aria-label={t("Lier à une personne de l’arbre")}>
      <div className="pop-sib-head"><h3>🔗 {t("Lier à une personne de l’arbre")}</h3><button type="button" className="link-btn" onClick={onClose}>{t("Fermer")}</button></div>
      {msg && <div className={msg.type === "error" ? "error" : "success"}>{msg.text}</div>}
      {!x && !msg && <p className="muted small">{t("Chargement…")}</p>}
      {x && !x.cands.length && <p className="muted small">{t("Aucune personne de l’arbre ne correspond (même prénom et même père).")}</p>}
      {x && x.cands.length > 0 && <LinkItem x={x} chosen={chosen} onChoose={setChosen} name="link-one" />}
      {x && sq && (
        <details className="pop-link-search" open={!x.cands.length}>
          <summary>🔎 {t("Chercher une personne de l’arbre")}</summary>
          <div className="pop-plan-mq">
            {Object.keys(sqLabel).map(k => <input key={k} dir="auto" value={sq[k]} maxLength={100} placeholder={sqLabel[k]} aria-label={sqLabel[k]}
              onChange={e => setSq({ ...sq, [k]: e.target.value })} onKeyDown={e => { if (e.key === "Enter") search(); }} />)}
            <button type="button" className="btn btn-ghost btn-sm" onClick={search}>{t("Chercher")}</button>
          </div>
          <p className="small muted">{t("Videz un champ pour l’ignorer (au moins deux noms). Titres (الحاج, الشيخ…) ignorés, noms approchants acceptés.")}</p>
          {found?.tooFew && <p className="small error">{t("Saisissez au moins deux noms.")}</p>}
          {found && !found.tooFew && (found.cands.length
            ? <><LinkItem x={{ pop: x.pop, cands: found.cands.filter(c => !x.cands.some(o => o.id === c.id)), why: "" }} chosen={chosen} onChoose={setChosen} name="link-one" />
                {found.total > found.cands.length && <p className="small muted">{t("{{n}} résultats : précisez la recherche.", { n: num(found.total) })}</p>}</>
            : <p className="small muted">{t("Aucune personne de l’arbre ne correspond à ces noms.")}</p>)}
        </details>
      )}
      {x && <div className="actions"><button className="btn btn-primary btn-sm" disabled={busy || !chosen} onClick={save}>{t("Valider le lien")}</button></div>}
    </div>
  );
}

/** « Liens à valider »: sure ones ticked, probable ones and the cases to decide left to the admin */
function LinkPanel({ filters, onDone, onClose }) {
  const { t } = useTranslation();
  const [d, setD] = useState(null);
  const [sel, setSel] = useState(new Map());   // srcId → tree person id
  const [msg, setMsg] = useState(null);
  const [last, setLast] = useState(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  const qs = new URLSearchParams(Object.entries(filters).filter(([k, v]) => v && !["page", "sort", "dir", "inTree", "tree"].includes(k))).toString();
  const load = () => api(`/api/admin/pop/links?${qs}`).then(r => {
    setD(r); setSel(new Map(r.sure.map(x => [x.pop.srcId, x.choice])));
    setTimeout(() => ref.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
  }).catch(e => setMsg({ type: "error", text: e.message }));
  useEffect(() => { setD(null); setMsg(null); setLast(null); load(); }, [qs]);   // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (srcId, id) => setSel(m => new Map(m).set(srcId, id));
  const tick = (x, on) => setSel(m => { const n = new Map(m); if (on && (x.choice || n.get(x.pop.srcId))) n.set(x.pop.srcId, n.get(x.pop.srcId) || x.choice); else n.delete(x.pop.srcId); return n; });
  const tickAll = (g, on) => setSel(m => { const n = new Map(m); for (const x of d[g]) { if (on && x.choice) n.set(x.pop.srcId, x.choice); else if (!on) n.delete(x.pop.srcId); } return n; });
  const commit = async () => {
    if (!confirm(t("Lier {{n}} ligne(s) de la population à des personnes déjà dans les arbres ? Rien n’est créé ni changé dans les arbres.", { n: num(sel.size) }))) return;
    setBusy(true); setMsg(null);
    try {
      const r = await api("/api/admin/pop/links/commit", { method: "POST", body: { links: [...sel].map(([srcId, personId]) => ({ srcId, personId })), family: filters.family } });
      setLast(r); setMsg({ type: "ok", text: t("{{n}} lien(s) créé(s).", { n: num(r.linked) }) + (r.skipped.length ? " " + t("{{n}} refusé(s).", { n: num(r.skipped.length) }) : "") });
      onDone(); await load();
    } catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
  };
  const undo = async () => {
    setBusy(true);
    try { const r = await api(`/api/admin/pop/links/${last.batch}/undo`, { method: "POST", body: {} }); setLast(null); setMsg({ type: "ok", text: t("{{n}} lien(s) retiré(s).", { n: num(r.unlinked) }) }); onDone(); await load(); }
    catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
  };
  const title = { sure: t("Sûrs (✔ prénom, père et grand-père)"), probable: t("Probables (≈ prénom et père)"), decide: t("À trancher") };
  return (
    <div className="pop-link card" ref={ref} role="region" aria-label={t("Liens à valider")}>
      <div className="pop-sib-head"><h3>🔗 {t("Liens à valider")} · <bdi dir="auto">{filters.family}</bdi></h3><button type="button" className="link-btn" onClick={onClose}>{t("Fermer")}</button></div>
      <p className="small muted">{t("Chaque ligne de la population est reliée à une personne déjà présente dans l’arbre : aucune personne n’est créée, l’arbre n’est pas modifié. Une personne de l’arbre n’est liée qu’à une seule ligne.")}</p>
      {msg && <div className={msg.type === "error" ? "error" : "success"}>{msg.text}
        {last && <> <button type="button" className="link-btn" disabled={busy} onClick={undo}>{t("Annuler cette série")}</button></>}</div>}
      {!d && !msg && <p className="muted small">{t("Chargement…")}</p>}
      {d && LINK_GROUPS.map(g => d.counts[g] > 0 && (
        <details key={g} className="pop-link-group" open={g !== "decide" || d.counts.sure + d.counts.probable === 0}>
          <summary><b>{title[g]}</b> ({num(d.counts[g])}{d.counts[g] > d[g].length ? ` · ${t("{{n}} affichées", { n: num(d[g].length) })}` : ""})
            {g !== "decide" && <> · <button type="button" className="link-btn" onClick={() => tickAll(g, true)}>{t("tout cocher")}</button> · <button type="button" className="link-btn" onClick={() => tickAll(g, false)}>{t("tout décocher")}</button></>}
          </summary>
          {d[g].map(x => (
            <div key={x.pop.srcId} className="pop-link-row">
              <input type="checkbox" aria-label={t("Lier")} checked={sel.has(x.pop.srcId)} disabled={!x.choice && !sel.has(x.pop.srcId)} onChange={e => tick(x, e.target.checked)} />
              <LinkItem x={x} chosen={sel.get(x.pop.srcId) ?? x.choice} name={`link-${x.pop.srcId}`} onChoose={id => choose(x.pop.srcId, id)} />
            </div>
          ))}
        </details>
      ))}
      {d && LINK_GROUPS.every(g => !d.counts[g]) && <p className="muted small">{t("Aucun lien à valider pour ces filtres.")}</p>}
      {d && <div className="actions"><button className="btn btn-gold btn-sm" disabled={busy || !sel.size} onClick={commit}>{t("Lier les {{n}} sélectionnée(s)", { n: num(sel.size) })}</button></div>}
    </div>
  );
}

/** Corrections of family names kept (original → final), applied again to the persons still carrying the original */
function FamilyFixes({ stamp, onChanged }) {
  const { t } = useTranslation();
  const [list, setList] = useState(null);
  const [edit, setEdit] = useState(null);
  const [add, setAdd] = useState({ original: "", final: "" });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = () => api("/api/admin/pop/family-fix").then(d => setList(d.fixes)).catch(e => setMsg({ type: "error", text: e.message }));
  useEffect(() => { load(); }, [stamp]);
  const act = async (fn, text) => {
    setBusy(true); setMsg(null);
    try { const r = await fn(); if (text) setMsg({ type: "ok", text: text(r) }); await load(); onChanged(); } catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy(false);
  };
  if (!list) return null;
  const fixed = r => t("Nom de famille corrigé pour {{n}} personne(s).", { n: num(r.done) });
  return (
    <details className="pop-rules pop-fixes">
      <summary>{t("Corrections de noms de famille retenues ({{n}})", { n: num(list.length) })}</summary>
      <p className="small muted">{t("Une correction remplace exactement l’orthographe d’origine par la corrigée. Les personnes dont le nom a été corrigé à la main ne sont pas touchées ; le latin suit, sauf s’il a été écrit à la main.")}</p>
      {msg && <div className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}</div>}
      <table className="table small">
        <thead><tr><th>{t("Orthographe d’origine")}</th><th>{t("Orthographe corrigée")}</th><th className="num">{t("Encore à corriger")}</th><th></th></tr></thead>
        <tbody>
          {list.map(x => edit?.id === x.id ? (
            <tr key={x.id}>
              <td><input className="pop-ar-input" dir="auto" value={edit.original} onChange={e => setEdit(o => ({ ...o, original: e.target.value }))} /></td>
              <td><input className="pop-ar-input" dir="auto" value={edit.final} onChange={e => setEdit(o => ({ ...o, final: e.target.value }))} /></td>
              <td className="num">{num(x.remaining)}</td>
              <td><button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => act(() => api(`/api/admin/pop/family-fix/${x.id}`, { method: "PATCH", body: edit }).then(r => { setEdit(null); return r; }))}>{t("Enregistrer")}</button>
                <button className="link-btn small" onClick={() => setEdit(null)}>{t("Annuler")}</button></td>
            </tr>
          ) : (
            <tr key={x.id}>
              <td dir="auto">{x.original}</td><td dir="auto">{x.final}</td><td className="num">{num(x.remaining)}</td>
              <td>{x.remaining > 0 && <><button className="link-btn" disabled={busy} onClick={() => act(() => api(`/api/admin/pop/family-fix/${x.id}/apply`, { method: "POST", body: {} }), fixed)}>{t("Appliquer ({{n}})", { n: num(x.remaining) })}</button>{" · "}</>}
                <button className="link-btn" onClick={() => setEdit({ id: x.id, original: x.original, final: x.final })}>{t("Modifier")}</button>{" · "}
                <button className="link-btn danger" disabled={busy} onClick={() => confirm(t("Supprimer la correction {{a}} → {{b}} ? Les noms déjà corrigés restent corrigés.", { a: x.original, b: x.final })) && act(() => api(`/api/admin/pop/family-fix/${x.id}`, { method: "DELETE" }))}>{t("Supprimer")}</button></td>
            </tr>
          ))}
          <tr>
            <td><input className="pop-ar-input" dir="auto" placeholder={t("Orthographe d’origine")} value={add.original} onChange={e => setAdd(o => ({ ...o, original: e.target.value }))} /></td>
            <td><input className="pop-ar-input" dir="auto" placeholder={t("Orthographe corrigée")} value={add.final} onChange={e => setAdd(o => ({ ...o, final: e.target.value }))} /></td>
            <td></td>
            <td><button className="btn btn-ghost btn-sm" disabled={busy || !add.original.trim() || !add.final.trim()} onClick={() => act(() => api("/api/admin/pop/family-fix", { method: "POST", body: add }).then(r => { setAdd({ original: "", final: "" }); return r; }))}>{t("Ajouter la correction")}</button></td>
          </tr>
        </tbody>
      </table>
    </details>
  );
}

const TREE_MARK = { found: ["✔", "Trouvée dans l’arbre"], probable: ["≈", "Probable (prénom et père identiques)"], tree: ["🌳", "Arbre du nom, personne non trouvée"] };
function TreeCell({ s }) {
  const { t } = useTranslation();
  if (!s || s.level === "none") return <span className="muted">—</span>;
  const [mark, title] = TREE_MARK[s.level];
  const to = `/tree?f=${encodeURIComponent(s.slug)}${s.personId ? `&p=${s.personId}` : ""}`;
  return <Link className={`pop-tree ${s.level}`} to={to} title={`${t(title)} — ${s.tree}`}>{mark} <span dir="auto">{s.tree}</span></Link>;
}
const NameCell = ({ p, k }) => {
  const { t } = useTranslation();
  const bad = TO_AR.has(p.scripts?.[k]);
  return (
    <td dir="auto" className={bad ? "to-ar" : ""} title={bad ? t("à remettre en arabe") : undefined}>
      {p[k]}{p[`${k}Lat`] && <div className="pop-lat" dir="ltr">{p[`${k}Lat`]}</div>}
    </td>
  );
};

/** A card whose content folds with +/− (kept mounted: an import goes on while folded).
 *  V0.9.8 lazy: the content is made (and asks the server) only when the card is opened the first time, then kept */
function Fold({ title, extra, open: initial = false, openAt = 0, lazy = false, className = "", children }) {
  const [open, setOpen] = useState(initial);
  const [seen, setSeen] = useState(initial);
  useEffect(() => { if (open) setSeen(true); }, [open]);
  const box = useRef(null);
  // V0.9.7: a link elsewhere on the page (openAt changes) opens the card and brings it into view
  useEffect(() => { if (openAt) { setOpen(true); box.current?.scrollIntoView({ behavior: "smooth", block: "start" }); } }, [openAt]);
  return (
    <div ref={box} className={`card pop-fold ${className}`}>
      <h2>
        <button type="button" className="pop-fold-btn" aria-expanded={open} onClick={() => setOpen(o => !o)}>
          <span className="pop-fold-sign" aria-hidden="true">{open ? "−" : "+"}</span>{title}
        </button>
        {extra}
      </h2>
      <div hidden={!open}>{(!lazy || seen || open) && children}</div>
    </div>
  );
}

// V0.8.102 — the filters of the list in words, to name what a search is about (« ahmed » · Nom de famille = X …)
function describeFilters(x, firstLabel, t) {
  const parts = [];
  if (x.q) parts.push(`« ${x.q} »`);
  if (x.family) parts.push(`${t("Nom de famille")} = ${x.family}`);
  if (x.familyHas) parts.push(`${t("nom de famille contenant")} « ${x.familyHas} »`);
  if (x.clan) parts.push(`${t("Grande famille")} = ${x.clan}`);
  if (x.firstKey) parts.push(`${t("Prénom")} = ${firstLabel || x.firstKey}`);
  if (x.father) parts.push(`${t("Père")} = ${x.father}`);
  if (x.grandfather) parts.push(`${t("Grand-père")} = ${x.grandfather}`);
  if (x.imada) parts.push(`${t("Imada")} = ${x.imada}`);
  if (x.homonym) parts.push(t("Homonymes de la ligne {{id}}", { id: x.homonym }));
  const others = ["scope", "clanVs", "gender", "inTree", "script", "tree", "named"].filter(k => x[k]).length;
  if (others) parts.push(t("+ {{n}} autre(s) filtre(s)", { n: others }));
  return parts.join(" · ");
}
const FILTER_KEYS = ["q", "imada", "scope", "family", "familyHas", "familyWord", "clan", "clanVs", "father", "grandfather", "inTree", "firstKey", "gender", "script", "tree", "named", "homonym"];
const filtersKey = x => JSON.stringify(FILTER_KEYS.map(k => x?.[k] || ""));
const searchKey = x => JSON.stringify([filtersKey(x), x?.page || 1, x?.sort || "", x?.dir || ""]);
const NAV_KEYS = ["page", "sort", "dir"];
const CACHE_SIZE = 10;
const BIG_TABLE = 200_000;   // V0.9.7: from this many persons, missing speed indexes are flagged

export default function PopulationAdmin() {
  const { t } = useTranslation();
  const [sum, setSum] = useState(null);
  const [list, setList] = useState(null);
  // V0.9.4 « Listes à jour selon les filtres » (remembered on this browser): off, the lists of names and the most frequent family
  // names are not computed again after each filter (the value is typed)
  const [live, setLive] = useState(() => localStorage.getItem("pop.liveLists") !== "0");
  const toggleLive = on => { setLive(on); localStorage.setItem("pop.liveLists", on ? "1" : "0"); if (on) setStamp(x => x + 1); };
  // V0.9.7 — state of the speed indexes (given by the ⚡ card, mounted even folded), « open the ⚡ card », slow banner closed
  const [speed, setSpeed] = useState(null);
  const [openSpeed, setOpenSpeed] = useState(0);
  const [slowShut, setSlowShut] = useState(null);
  const [pubStamp, setPubStamp] = useState(0);   // V0.8.74: list of the published charts reloaded after a publication
  const EMPTY = { q: "", imada: "", scope: "", family: "", familyHas: "", familyWord: "", clan: "", clanVs: "", father: "", grandfather: "", inTree: "", firstKey: "", gender: "", script: "", tree: "", named: "", homonym: "" };
  // sort by the column clicked, remembered on this browser
  const [f, setF] = useState(() => { let [sort, dir] = (localStorage.getItem("pop.sort") ?? "").split(":");
    if (!sort) sort = "id";
    if (dir !== "desc") dir = "asc";
    if (sort === "death" && localStorage.getItem("pop.showDeath") !== "1") sort = "id";
    // V0.8.62: the filters and the page are remembered too (back from a family tree, the list is as it was left)
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem("pop.filters") ?? "{}") || {}; } catch { saved = {}; }
    const kept = Object.fromEntries(Object.keys(EMPTY).filter(k => typeof saved[k] === "string").map(k => [k, saved[k]]));
    return { ...EMPTY, ...kept, sort, dir, page: Number(saved.page) > 0 ? Number(saved.page) : 1 }; });
  // V0.8.102 — f: the filters as edited on screen; applied: the filters of the search (results shown). In manual mode
  // (default) a change waits for « Appliquer » (or Enter); page, sort and clicks on a value of the table apply at once.
  const [applied, setApplied] = useState(f);
  useEffect(() => { localStorage.setItem("pop.sort", `${applied.sort}:${applied.dir}`); }, [applied.sort, applied.dir]);
  useEffect(() => { const { sort, dir, ...keep } = applied; localStorage.setItem("pop.filters", JSON.stringify(keep)); }, [applied]);
  // 1st click A → Z, 2nd Z → A, 3rd back to the order of the source (the id column only switches its direction)
  const sortBy = k => set(f.sort !== k ? { sort: k, dir: "asc" } : f.dir === "asc" ? { dir: "desc" } : k === "id" ? { dir: "asc" } : { sort: "id", dir: "asc" });
  const Th = ({ k, children }) => {
    const on = f.sort === k;
    return (
      <th aria-sort={on ? (f.dir === "asc" ? "ascending" : "descending") : "none"}>
        <button type="button" className={["pop-sort", on && "on"].filter(Boolean).join(" ")} onClick={() => sortBy(k)} title={t("Trier")}>
          {children}<span className="pop-sort-mark" aria-hidden="true">{on ? (f.dir === "asc" ? "▲" : "▼") : "↕"}</span>
        </button>
      </th>
    );
  };
  const [q, setQ] = useState(() => f.q);
  const [error, setError] = useState("");
  const [stamp, setStamp] = useState(0);
  const synthLots = useLots(stamp);   // V0.8.90: the statistics also work with a lot of synthesis only
  const [editing, setEditing] = useState(null);
  const [same, setSame] = useState(null);   // proposal after a sex set by hand
  const [sameFam, setSameFam] = useState(null);   // proposal after a family name corrected by hand
  const [firstLabel, setFirstLabel] = useState(() => localStorage.getItem("pop.firstLabel") ?? "");   // first name shown by « voir », remembered with the filters
  const [sameCl, setSameCl] = useState(null);
  const [linkOne, setLinkOne] = useState(null);   // V0.8.63: « 🔗 Lier » of one line (srcId)
  const [addOne, setAddOne] = useState(null);     // V0.8.64: « ➕ Ajouter à l’arbre » of one line (the person)
  const [links, setLinks] = useState(false);       // V0.8.63: panel « Liens à valider »
  const [sib, setSib] = useState(false);   // panel « these persons descend from the same father »   // proposal after a wider family set by hand
  const [showId, setShowId] = useState(() => localStorage.getItem("pop.showId") !== "0");   // remembered on this browser
  const toggleId = on => { setShowId(on); localStorage.setItem("pop.showId", on ? "1" : "0"); };
  const [showDeath, setShowDeath] = useState(() => localStorage.getItem("pop.showDeath") === "1");   // hidden unless asked, remembered
  const toggleDeath = on => { setShowDeath(on); localStorage.setItem("pop.showDeath", on ? "1" : "0"); if (!on && f.sort === "death") set({ sort: "id", dir: "asc" }); };
  const [showTree, setShowTree] = useState(() => localStorage.getItem("pop.showTree") === "1");   // hidden unless asked, remembered
  const toggleTree = on => { setShowTree(on); localStorage.setItem("pop.showTree", on ? "1" : "0"); };
  // V0.8.93: exact correspondences with the trees, checked on demand for the view (forgotten when the filters change)
  const [exact, setExact] = useState(null);
  const [exactPick, setExactPick] = useState(null);
  const exactBy = useMemo(() => new Map((exact?.items || []).map(x => [x.srcId, x])), [exact]);
  const cols = 11 + (showId ? 1 : 0) + (showDeath ? 1 : 0) + (showTree ? 1 : 0) + (exact?.items ? 1 : 0);

  const query = o => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== "" && v != null)).toString();
  // V0.8.102 — one search at a time: a new one stops the previous (browser and database); a late answer is never shown;
  // the list remembers the filters it was made for (list.f), so that the screen can tell results from a search in progress.
  // Less work for the database: the rows come first and the total apart; a change of page or sort keeps the total; the
  // places of the summary are asked once (lite=1 after); the last 10 searches stay in memory (emptied by any change of
  // the data: stamp), « ↻ Actualiser » asks again.
  const [auto, setAuto] = useState(() => localStorage.getItem("pop.autoSearch") === "1");
  const toggleAuto = on => { setAuto(on); localStorage.setItem("pop.autoSearch", on ? "1" : "0"); };
  const [run, setRun] = useState({ phase: "loading", start: performance.now(), f });
  const [retry, setRetry] = useState(0);
  const ctl = useRef(null), cache = useRef(new Map()), fresh = useRef(false);
  const listRef = useRef(null), sumRef = useRef(null), sumStamp = useRef(-1);
  listRef.current = list; sumRef.current = sum;
  useEffect(() => { cache.current.clear(); }, [stamp]);
  useEffect(() => {
    ctl.current?.abort();
    const c = new AbortController(); ctl.current = c;
    const start = performance.now(), mine = applied, key = query(mine);
    const { page, sort, dir, tree, ...filters } = mine;
    const hit = !fresh.current && cache.current.get(key);
    fresh.current = false;
    if (hit) {
      setList(hit.list); if (hit.sum) setSum(x => ({ ...(x || {}), ...hit.sum })); setError("");
      setRun({ phase: hit.list.total ? "done" : "empty", f: mine, total: hit.list.total, ms: hit.ms, at: hit.at, cached: true });
      return;
    }
    setRun({ phase: "loading", start, f: mine });
    const gaveUp = e => e?.name === "AbortError" || c.signal.aborted;
    const fail = e => { if (!gaveUp(e)) setRun({ phase: "error", f: mine, message: e.message, timeout: !!e.data?.timeout }); };
    const prev = listRef.current;
    // V0.8.104: same filters AND same data (stamp): an import, a correction or a comment saved asks the total and the summary again
    const sameFilters = !!prev?.f && prev.total != null && prev.stamp === stamp && filtersKey(prev.f) === filtersKey(mine);
    let sumPart = null;
    const lite = !!sumRef.current?.places && sumStamp.current === stamp;
    const sumP = sameFilters ? Promise.resolve() : api(`/api/admin/pop/summary?${query({ ...filters, ...(lite ? { lite: 1 } : {}), ...(live ? {} : { fam: 0 }) })}`, { signal: c.signal })
      .then(d => { if (c.signal.aborted) return; sumPart = d; if (!d.lite) sumStamp.current = stamp; setSum(x => ({ ...(x || {}), ...d })); })
      .catch(e => { if (!gaveUp(e)) setError(e.message); });
    let rows = null, total = sameFilters ? prev.total : null;
    const finish = () => {
      if (c.signal.aborted || !rows || total == null) return;
      const l = { ...rows, total, f: mine, stamp }, ms = performance.now() - start;
      setList(l); setError("");
      setRun({ phase: total ? "done" : "empty", f: mine, total, ms });
      sumP.then(() => {
        cache.current.delete(key); cache.current.set(key, { list: l, sum: sumPart, ms, at: Date.now() });
        while (cache.current.size > CACHE_SIZE) cache.current.delete(cache.current.keys().next().value);
      });
    };
    if (tree) {   // the level in the trees needs every row of the filters: one request
      api(`/api/admin/pop/persons?${query(mine)}`, { signal: c.signal }).then(d => { rows = d; total = d.total; finish(); }).catch(fail);
    } else {
      api(`/api/admin/pop/persons?${query({ ...mine, count: 0 })}`, { signal: c.signal }).then(d => {
        if (c.signal.aborted) return;
        rows = d;
        if (total == null) { setList({ ...d, total: null, f: mine, stamp }); setRun({ phase: "counting", f: mine, start }); }
        finish();
      }).catch(fail);
      if (total == null) api(`/api/admin/pop/persons/count?${query(filters)}`, { signal: c.signal }).then(d => { total = d.total; finish(); }).catch(fail);
    }
    return () => c.abort();
  }, [applied, stamp, retry]);
  const cancelSearch = () => { ctl.current?.abort(); setRun(r => ({ phase: "canceled", f: r.f })); };
  const refresh = () => { fresh.current = true; setRetry(x => x + 1); };
  useEffect(() => { const id = setTimeout(() => setF(x => (x.q === q ? x : { ...x, q, page: 1 })), 300); return () => clearTimeout(id); }, [q]);   // same q on return: page kept
  // V0.8.73: family name containing a word (taken after a short pause)
  const [has, setHas] = useState(f.familyHas);
  useEffect(() => { const id = setTimeout(() => setF(x => (x.familyHas === has.trim() ? x : { ...x, familyHas: has.trim(), page: 1 })), 350); return () => clearTimeout(id); }, [has]);
  const draft = { ...f, q, familyHas: has.trim() };
  // automatic mode: the search follows the filters (the text fields after their pause)
  useEffect(() => { if (auto) setApplied(a => (searchKey(a) === searchKey(f) ? a : f)); }, [f, auto]);
  /** applies the filters on screen (Enter, « Appliquer »); the same filters again: the page is kept */
  const apply = () => {
    const same = filtersKey(draft) === filtersKey(applied);
    const out = { ...draft, page: same ? applied.page : 1, sort: applied.sort, dir: applied.dir };
    setF(out); setApplied(out);
  };
  const discard = () => { setF(applied); setQ(applied.q || ""); setHas(applied.familyHas || ""); };
  const searchNow = apply;
  /** a change of filter: waits for « Appliquer » (manual mode) unless `now` (a click on a value, a clear choice);
   *  page and sort always apply at once (they change only the order or the slice of the same results) */
  const set = (o, now = false) => {
    if (Object.keys(o).every(k => NAV_KEYS.includes(k))) {
      const page = o.page || 1;
      setF(x => ({ ...x, ...o, page })); setApplied(a => ({ ...a, ...o, page }));
      return;
    }
    if (now) {
      const out = { ...draft, ...o, page: 1, sort: applied.sort, dir: applied.dir };
      setF(out); setApplied(out);
      if ("q" in o) setQ(o.q || "");
      if ("familyHas" in o) setHas(o.familyHas || "");
      return;
    }
    setF(x => ({ ...x, ...o, page: 1 }));
  };
  const clearAll = () => { setQ(""); setHas(""); const out = { ...EMPTY, sort: applied.sort, dir: applied.dir, page: 1 }; setF(out); setApplied(out); };
  const filterKey = filtersKey(applied);
  // V0.8.102 — what the screen shows: typing (not searched yet), a search running, results named by their filters
  const typing = auto && (q !== f.q || has.trim() !== (f.familyHas || ""));
  const pending = !auto && filtersKey(draft) !== filtersKey(applied);
  const stale = !!list && (typing || run.phase === "loading" || (!!list.f && searchKey(list.f) !== searchKey(applied)));
  const say = x => describeFilters(x || {}, firstLabel, t);
  const status = typing ? { phase: "typing" }
    : pending ? { phase: "pending", label: say(draft), shownLabel: list?.f ? say(list.f) : null, total: list?.f && searchKey(list.f) === searchKey(applied) ? list.total : null }
    : run.phase === "canceled" ? { ...run, label: say(run.f), shownLabel: list?.f ? say(list.f) : null }
    : { ...run, label: say(run.f) };
  const searchKeys = e => {
    if (e.key === "Enter") { e.preventDefault(); searchNow(); }   // the field's own value is taken (draft), no pause
    if (e.key === "Escape" && e.currentTarget.value) { e.preventDefault(); (e.currentTarget.dataset.field === "has" ? setHas : setQ)(""); }
  };
  const busy = typing || run.phase === "loading";
  // V0.9.7 — the trigram indexes are missing on a large table (not all built and valid) and no build is running
  const noIndex = !!speed && speed.table?.rows >= BIG_TABLE && !speed.job?.running && !speed.indexes.every(x => x.exists && x.valid);
  // a search slower than the threshold of the server (or abandoned) suggests what would make it faster, if anything can
  const slowRun = (run.phase === "done" || run.phase === "empty") && !run.cached && run.ms >= (speed?.slowMs || 2000)
    || run.phase === "error" && run.timeout;
  const slowTip = slowRun && slowShut !== run && (live || noIndex);
  useEffect(() => { setExact(null); setExactPick(null); }, [filterKey]);
  // V0.8.91: a saved view of the list: filters, sort, columns shown (not the page)
  const { page: _page, ...fNoPage } = f;
  const listView = { f: fNoPage, firstLabel, showId, showDeath, showTree };
  const applyListView = v => {
    const nf = { ...EMPTY, sort: "id", dir: "asc", ...(v.f || {}), page: 1 };
    setF(nf); setApplied(nf); setQ(nf.q || ""); setHas(nf.familyHas || "");
    setFirstLabel(v.firstLabel || ""); localStorage.setItem("pop.firstLabel", v.firstLabel || "");
    toggleId(v.showId !== false); toggleTree(!!v.showTree); setShowDeath(!!v.showDeath); localStorage.setItem("pop.showDeath", v.showDeath ? "1" : "0");
  };

  const unlink = async p => {
    if (!confirm(t("Retirer le lien entre cette ligne et l’arbre ? L’arbre n’est pas touché."))) return;
    try { await api("/api/admin/pop/links/unlink", { method: "POST", body: { srcId: p.srcId } }); setStamp(s => s + 1); } catch (e) { setError(e.message); }
  };
  const erase = async () => {
    if (!confirm(t("Effacer toutes les personnes de la population et le journal des imports ? Les arbres ne sont pas touchés."))) return;
    try { await api("/api/admin/pop?confirm=1", { method: "DELETE" }); setStamp(s => s + 1); } catch (e) { setError(e.message); }
  };

  // while the total is being counted, « Suivant » stays possible when the page is full
  const pages = !list ? 1 : list.total == null ? (list.persons.length === list.size ? applied.page + 1 : applied.page) : Math.max(1, Math.ceil(list.total / list.size));
  const filtered = filtersKey(draft) !== filtersKey(EMPTY) || filtersKey(applied) !== filtersKey(EMPTY);
  const aboutData = sum?.batches?.find(b => b.note);   // V0.8.104: the comment of the latest import that has one
  const journal = sum?.batches?.length > 0 && (
    <details className="pop-batches">
      <summary>{t("Journal des imports")}</summary>
      <table className="table small">
        <thead><tr><th>{t("Fichier")}</th><th>{t("Date")}</th><th className="num">{t("Lignes")}</th><th className="num">{t("Ajoutées")}</th><th className="num">{t("Mises à jour")}</th><th className="num">{t("Rejetées")}</th><th>{t("Commentaire")}</th></tr></thead>
        <tbody>{sum.batches.map(b => (
          <tr key={b.id}><td>{b.fileName || "—"}{!b.finishedAt && <span className="muted"> ({t("interrompu")})</span>}</td><td>{fmt(b.createdAt)}</td>
            <td className="num">{num(b.rowsRead)}</td><td className="num">{num(b.added)}</td><td className="num">{num(b.updated)}</td><td className="num">{num(b.rejected)}</td>
            <td className="pop-note-cell"><BatchNote batch={b} compact onSaved={() => setStamp(s => s + 1)} /></td></tr>
        ))}</tbody>
      </table>
    </details>
  );
  return (
    <>
      {error && <div className="error" role="alert">{error}</div>}
      {aboutData && (
        <aside className="pop-about" aria-label={t("À propos de ces données")}>
          <h3>{t("À propos de ces données")} <small className="muted">· {aboutData.fileName || "—"} · {fmt(aboutData.createdAt)}</small></h3>
          <BatchNote batch={aboutData} onSaved={() => setStamp(s => s + 1)} />
        </aside>
      )}
      <Fold className="pop-import-card" title={t("Importer une liste de population")}>
        <Import onDone={() => setStamp(s => s + 1)} />
        {journal}
        {sum?.all > 0 && <div className="actions"><button className="btn btn-ghost btn-sm danger" onClick={erase}>{t("Tout effacer")}</button></div>}
      </Fold>

      <Fold lazy className="pop-admin" title={t("Population")} extra={sum && <small>{t("{{n}} personne(s)", { n: num(sum.all) })} · {mb(sum.bytes)}</small>}>
        <p className="muted small">{t("Visible des administrateurs seulement. Ces personnes ne sont reliées à aucun arbre ; elles serviront aux statistiques des noms de famille et aux propositions d’arbre.")}</p>
        {sum && sum.places.length > 0 && (
          <div className="pop-stats">
            <section>
              <h3>{t("Par lieu")}</h3>
              <table className="table small">
                <thead><tr><th>{t("Wilaya")}</th><th>{t("Délégation")}</th><th>{t("Imada")}</th><th className="num">{t("Personnes")}</th></tr></thead>
                <tbody>
                  {sum.places.map(p => (
                    <tr key={`${p.delegation}|${p.imada}`} className={applied.imada === p.imada ? "active" : ""}>
                      <td>{p.wilaya || "—"}</td><td>{p.delegation || "—"}</td>
                      <td><button className="link-btn" onClick={() => set({ imada: applied.imada === p.imada ? "" : p.imada || "" }, true)}>{p.imada || "—"}</button></td>
                      <td className="num">{num(p.n)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
            <section>
              <h3>{t("Noms de famille les plus fréquents")} {filtered && <small className="muted">({t("selon les filtres")})</small>}</h3>
              <div className="pop-families">
                {!sum.families && <span className="muted small">{t("Non calculés : listes non mises à jour selon les filtres.")}</span>}
                {(sum.families || []).map(x => (
                  <button key={x.family || "-"} className={sameName(applied.family, x.family) ? "chip on" : "chip"} disabled={!x.family}
                          onClick={() => set({ family: sameName(applied.family, x.family) ? "" : x.family }, true)}>
                    {x.family || t("(sans nom)")} <b>{num(x.n)}</b>
                  </button>
                ))}
              </div>
              <p className="small muted">{t("Sexe renseigné : {{g}} · date de décès : {{d}} (sur {{n}}).", { g: num(sum.g), d: num(sum.d), n: num(sum.n) })}</p>
            </section>
          </div>
        )}
        {sum?.all > 0 && <Scripts stamp={stamp} onChanged={() => setStamp(s => s + 1)} />}
        {sum?.all > 0 && <FamilyFixes stamp={stamp} onChanged={() => setStamp(s => s + 1)} />}
        {sum?.all > 0 && <PrefixFix stamp={stamp} onChanged={() => setStamp(s => s + 1)} />}
        {sum?.all > 0 && <CleanNames stamp={stamp} onChanged={() => setStamp(s => s + 1)} />}
      </Fold>

      {sum?.all > 0 && (
        <Fold lazy className="pop-clans" title={t("Grandes familles")}>
          <Clans stamp={stamp} onChanged={() => setStamp(s => s + 1)} onFilter={clan => set({ clan }, true)} />
        </Fold>
      )}

      <Fold lazy className="pop-synth-data-fold" title={t("Données de synthèse")}>
        <SynthData stamp={stamp} onChanged={() => setStamp(s => s + 1)} />
      </Fold>

      {(sum?.all > 0 || synthLots?.length > 0) && (
        <Fold lazy className="pop-clan-stats" title={t("Statistiques des grandes familles")}>
          <ClanStats stamp={stamp} places={sum?.places} onPublished={() => setPubStamp(x => x + 1)} />
        </Fold>
      )}

      {(sum?.all > 0 || synthLots?.length > 0) && (
        <Fold lazy className="pop-pub-charts" title={t("Graphiques publiés")}>
          <PublishedCharts stamp={pubStamp} />
        </Fold>
      )}

      {sum?.all > 0 && (
        <Fold lazy className="pop-places-fold" title={t("Lieux")}>
          <Places stamp={stamp} onChanged={() => setStamp(s => s + 1)} />
        </Fold>
      )}

      {sum?.all > 0 && (
        <Fold lazy className="pop-synth-fold" title={t("Exporter la synthèse")}>
          <SynthExport />
        </Fold>
      )}

      {sum?.all > 0 && (
        <Fold lazy className="pop-to-ar" title={t("Remettre en arabe")}>
          <ToArabic count={stamp} onChanged={() => setStamp(s => s + 1)} />
        </Fold>
      )}

      {sum?.all > 0 && (
        <Fold className="pop-speed-fold" title={`⚡ ${t("Vitesse des recherches")}`} openAt={openSpeed}
          extra={noIndex && <small className="pop-speed-warn">⚠ {t("index absents")}</small>}>
          <PopSpeed onState={setSpeed} />
        </Fold>
      )}

      {sum?.all > 0 && (
        <Fold lazy className="pop-gender" title={t("Sexe d’après le prénom")}>
          <GenderRules stamp={stamp} onChanged={() => setStamp(s => s + 1)} />
          <MissingFirst stamp={stamp} onChanged={() => setStamp(s => s + 1)}
            onShow={(firstKey, label) => { setFirstLabel(label || firstKey); localStorage.setItem("pop.firstLabel", label || firstKey); set({ firstKey, gender: "none" }, true); document.querySelector(".pop-persons")?.scrollIntoView({ behavior: "smooth" }); }} />
        </Fold>
      )}

      <Fold className="pop-persons" open title={t("Personnes")} extra={list && <small aria-busy={stale}>{stale || list.total == null ? "…" : t("{{n}} résultat(s)", { n: num(list.total) })}</small>}>
        <ViewBar zone="list" current={listView} onApply={applyListView} />
        <div className="pop-quick">
          <label className="small pop-live" title={t("Cochée : les listes déroulantes de noms et les noms les plus fréquents ne sont plus recalculés après chaque filtre ; tapez la valeur puis Entrée. Décochée : les listes proposent les valeurs présentes avec les autres filtres (plus lent sur une grande table).")}>
            <input type="checkbox" checked={!live} onChange={e => toggleLive(!e.target.checked)} /> ⚡ {t("Recherche rapide (listes fixes)")}</label>
          {noIndex && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpenSpeed(x => x + 1)}>⚠ {t("Index de recherche absents")}</button>}
        </div>
        <div className="pop-filters" onKeyDown={e => { if (e.key === "Enter" && e.target.tagName === "SELECT") { e.preventDefault(); apply(); } }}>
          <span className={busy ? "pop-search busy" : "pop-search"}>
            <input className="search" placeholder={t("Rechercher (prénom, père, grand-père, nom)…")} value={q} onChange={e => setQ(e.target.value)} onKeyDown={searchKeys}
                   enterKeyHint="search" aria-describedby="pop-search-status" title={t("Entrée : chercher tout de suite · Échap : vider")} />
            {busy && <span className="ss-spin" aria-hidden="true" />}
          </span>
          <ImadaPick value={f.imada} places={sum?.places} onPick={imada => set({ imada })} />
          <select value={f.scope} onChange={e => set({ scope: e.target.value })} aria-label={t("Périmètre")}>
            <option value="">{t("Périmètre : tout")}</option><option value="city">{t("Ville de Msaken (périmètre)")}</option><option value="out">{t("Hors périmètre")}</option>
          </select>
          <select value={f.gender} onChange={e => set({ gender: e.target.value })} aria-label={t("Sexe")}>
            <option value="">{t("Tous")}</option><option value="M">{t("Hommes")}</option><option value="F">{t("Femmes")}</option><option value="none">{t("Sexe inconnu")}</option>
          </select>
          <FamilyPick live={live} of="first" value={f.firstKey} shown={firstLabel} filters={f} onPick={(firstKey, label = "") => { set({ firstKey }); setFirstLabel(label); localStorage.setItem("pop.firstLabel", label); }} />
          <FamilyPick live={live} value={f.family} filters={f} onPick={family => { set({ family }); if (!family) { setSib(false); setLinks(false); } }} />
          <span className="pop-has">
            <input className="search" dir="auto" value={has} maxLength={60} onChange={e => setHas(e.target.value)} onKeyDown={searchKeys} data-field="has"
              placeholder={t("Nom de famille contenant…")} aria-label={t("Nom de famille contenant…")} />
            <label className="small" title={t("« علي » trouve « بن علي » mais pas « العليمي »")}>
              <input type="checkbox" checked={f.familyWord === "1"} onChange={e => set({ familyWord: e.target.checked ? "1" : "" })} /> {t("mot entier")}</label>
          </span>
          <FamilyPick live={live} of="clan" value={f.clan} filters={f} onPick={clan => set({ clan })} />
          <FamilyPick live={live} of="father" value={f.father} filters={f} onPick={father => { set({ father }); if (!father) setSib(false); }} />
          <FamilyPick live={live} of="grandfather" value={f.grandfather} filters={f} onPick={grandfather => set({ grandfather })} />
          <select value={f.inTree} onChange={e => set({ inTree: e.target.value })} aria-label={t("Dans l’arbre")}>
            <option value="">{t("Dans l’arbre : tous")}</option><option value="yes">{t("Dans l’arbre : oui")}</option><option value="no">{t("Dans l’arbre : non")}</option>
          </select>
          <select value={f.clanVs} onChange={e => set({ clanVs: e.target.value })} aria-label={t("Grande famille et nom de famille")}>
            <option value="">{t("Grande famille : toutes")}</option><option value="diff">{t("Grande famille ≠ nom de famille")}</option><option value="same">{t("Grande famille = nom de famille")}</option>
          </select>
          <select value={f.script} onChange={e => set({ script: e.target.value })} aria-label={t("Écriture")}>
            <option value="">{t("Toutes les écritures")}</option><option value="toar">{t("À remettre en arabe")}</option>
          </select>
          <select value={f.tree} onChange={e => set({ tree: e.target.value })} aria-label={t("Arbre")}>
            <option value="">{t("Arbre : tous")}</option><option value="found">{t("✔ Trouvée dans un arbre")}</option>
            <option value="probable">{t("≈ Probable")}</option><option value="tree">{t("🌳 Arbre du nom seulement")}</option><option value="none">{t("Sans arbre")}</option>
          </select>
          <label className="pop-showid small" title={t("Prénom, père et nom de famille renseignés")}><input type="checkbox" checked={f.named === "1"} onChange={e => set({ named: e.target.checked ? "1" : "" })} /> {t("Prénom, père et nom renseignés")}</label>
          <label className="pop-showid small"><input type="checkbox" checked={showId} onChange={e => toggleId(e.target.checked)} /> {t("Afficher l’id")}</label>
          <label className="pop-showid small"><input type="checkbox" checked={showDeath} onChange={e => toggleDeath(e.target.checked)} /> {t("Afficher le décès")}</label>
          <label className="pop-showid small"><input type="checkbox" checked={showTree} onChange={e => toggleTree(e.target.checked)} /> {t("Afficher l’arbre")}</label>
          {filtered && <button className="btn btn-ghost btn-sm" onClick={clearAll}>{t("Effacer les filtres")}</button>}
          <label className="pop-showid small pop-auto" title={t("Activée : chaque changement de filtre lance la recherche. Désactivée : les changements attendent « Appliquer » (ou Entrée).")}>
            <input type="checkbox" checked={auto} onChange={e => toggleAuto(e.target.checked)} /> ⚡ {t("Recherche automatique")}</label>
        </div>
        <div id="pop-search-status"><SearchStatus s={status} onCancel={cancelSearch} onRetry={() => setRetry(x => x + 1)}
          onClear={clearAll} onApply={apply} onDiscard={discard} onRefresh={refresh} /></div>
        {slowTip && (
          <div className="pop-slow-tip" role="status">
            <span>🐢 {run.phase === "error" ? t("Recherche abandonnée : trop lente.") : t("Recherche lente ({{s}} s).", { s: (run.ms / 1000).toFixed(1) })}</span>
            {live && <button type="button" className="btn btn-gold btn-sm" onClick={() => toggleLive(false)}>⚡ {t("Activer la recherche rapide")}</button>}
            {noIndex && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpenSpeed(x => x + 1)}>{t("Construire les index…")}</button>}
            <button type="button" className="btn btn-ghost btn-sm" aria-label={t("Fermer")} onClick={() => setSlowShut(run)}>✕</button>
          </div>
        )}
        {applied.father && !applied.family && <p className="small muted">{t("Choisissez aussi un nom de famille pour rattacher ces personnes à un même père.")}
          {applied.familyHas && <> {t("Le filtre « contenant » ne suffit pas : choisissez le nom exact (un clic sur un nom des plus fréquents).")}</>}</p>}
        {applied.father && applied.family && !sib && list?.total > 0 && (
          <div className="actions"><button className="btn btn-gold btn-sm" onClick={() => setSib(true)}>{t("Ces personnes descendent du même père…")}</button></div>
        )}
        {applied.father && applied.family && sib && <SameFather filters={applied} onDone={() => setStamp(x => x + 1)} onClose={() => setSib(false)} />}
        {applied.homonym && <p className="small"><span className="chip on">{t("Homonymes de la ligne {{id}}", { id: applied.homonym })} <button type="button" className="link-btn" aria-label={t("Retirer")} onClick={() => set({ homonym: "" }, true)}>✕</button></span></p>}
        <IdLinks onLinked={() => setStamp(x => x + 1)} />
        <ExactBar filters={applied} total={list?.total} result={exact} onResult={setExact} onLinked={() => setStamp(x => x + 1)} />
        {exactPick && <ExactPick srcId={exactPick} onDone={() => { setStamp(x => x + 1); setExact(null); }} onClose={() => setExactPick(null)} />}
        <TreeCounts filters={applied} stamp={stamp} onFilter={inTree => set({ inTree }, true)} onLinks={() => { setLinkOne(null); setAddOne(null); setLinks(true); }} />
        {links && applied.family && <LinkPanel filters={applied} onDone={() => setStamp(x => x + 1)} onClose={() => setLinks(false)} />}
        {linkOne && <LinkOne srcId={linkOne} onDone={() => setStamp(x => x + 1)} onClose={() => setLinkOne(null)} />}
        {addOne && <AddOne key={addOne.srcId} p={addOne} onDone={() => setStamp(x => x + 1)} onClose={() => setAddOne(null)} />}

        {list && (
          <div className={stale ? "pop-results pop-stale" : "pop-results"} aria-busy={stale}>
            {stale && <div className="pop-stale-bar" aria-hidden="true"><span className={run.phase === "loading" && !typing ? "run" : ""} /></div>}
            {stale && <span className="pop-stale-tag">{t("Résultats précédents")}{list.f && say(list.f) ? <> : <bdi dir="auto">{say(list.f)}</bdi></> : null}</span>}
            <div className="pop-table-wrap" inert={stale}>
              <table className="table small pop-table">
                <thead><tr>{showId && <Th k="id">id</Th>}<Th k="fullName">{t("Nom complet")}</Th><Th k="first">{t("Prénom")}</Th><Th k="father">{t("Père")}</Th>
                  <Th k="grandfather">{t("Grand-père")}</Th><Th k="family">{t("Nom de famille")}</Th><Th k="clan">{t("Grande famille")}</Th><Th k="imada">{t("Imada")}</Th>
                  <Th k="gender">{t("Sexe")}</Th>{showDeath && <Th k="death">{t("Décès")}</Th>}{showTree && <th>{t("Arbre")}</th>}
                  <th className="num" title={t("Lignes de toute la population avec les mêmes prénom, père et nom de famille")}>{t("Occurrences")}</th>
                  {exact?.items && <th>{t("Correspondance")}</th>}<th>{t("Dans l’arbre")}</th><th></th></tr></thead>
                <tbody>
                  {list.persons.map(p => (
                    <Fragment key={p.srcId}>
                    <tr className={p.editedAt ? "edited" : ""}>
                      {showId && <td className="num muted">{p.srcId}</td>}<td dir="auto">{p.fullName}</td><NameCell p={p} k="first" /><NameCell p={p} k="father" />
                      <NameCell p={p} k="grandfather" />
                      <td dir="auto" className={TO_AR.has(p.scripts?.family) ? "to-ar" : ""}><button className="link-btn" onClick={() => set({ family: p.family || "" }, true)} disabled={!p.family}>{p.family}</button>
                        {p.familyLat && <div className="pop-lat" dir="ltr">{p.familyLat}</div>}</td>
                      <td dir="auto" className={[TO_AR.has(p.scripts?.clan) ? "to-ar" : "", p.clan && p.clan === p.family ? "pop-clan-same" : "pop-clan"].join(" ")}
                          title={p.clan && p.clan === p.family ? t("Même nom que la famille (à préciser)") : undefined}>
                        <button className="link-btn" onClick={() => set({ clan: p.clan || "" }, true)} disabled={!p.clan}>{p.clan}</button>{p.clanEdited && <span className="muted" title={t("Grande famille réglée à la main")}> ✎</span>}
                        {p.clanLat && <div className="pop-lat" dir="ltr">{p.clanLat}</div>}</td>
                      <td dir="auto">{p.imada}</td><td>{p.gender || ""}</td>{showDeath && <td>{p.deathDate || ""}</td>}{showTree && <td><TreeCell s={p.treePersonId ? { level: "found", slug: p.treeSlug || "", tree: p.treeName || p.treeSlug || "", personId: p.treePersonId } : p.tree} /></td>}
                      <td className="num">{p.occ == null ? <span className="muted">·</span> : p.occ > 1
                        ? <button type="button" className="link-btn" title={t("Voir les homonymes")} onClick={() => set({ homonym: String(p.srcId) }, true)}>{num(p.occ)}</button> : num(p.occ)}</td>
                      {exact?.items && <ExactCell x={exactBy.get(String(p.srcId))} onPick={() => setExactPick(p.srcId)} />}
                      <td>{p.treePersonId ? <><Link className="pop-intree" to={`/tree?f=${encodeURIComponent(p.treeSlug || "")}&p=${p.treePersonId}`}>✔ {t("oui")}{p.treeName && <> · <bdi dir="auto">{p.treeName}</bdi></>}</Link>
                        {p.linkMade && <> <button type="button" className="link-btn danger small" title={t("Retirer le lien (l’arbre n’est pas touché)")} onClick={() => unlink(p)}>{t("Délier")}</button></>}</>
                        : <><span className="muted">{t("non")}</span>{MAYBE_IN.has(p.tree?.level)
                          ? <> <button type="button" className="link-btn pop-linkbtn" onClick={() => { setLinks(false); setAddOne(null); setLinkOne(p.srcId); }}>🔗 {t("Lier")}</button></>
                          : <> <button type="button" className="link-btn pop-linkbtn" title={t("Ajouter à l’arbre")} onClick={() => { setLinks(false); setLinkOne(null); setAddOne(p); }}>➕ {t("Ajouter")}</button>
                              {/* V0.8.69: a link by search, even when nothing is proposed */}
                              {" "}<button type="button" className="link-btn pop-linkbtn" title={t("Chercher une personne de l’arbre")} onClick={() => { setLinks(false); setAddOne(null); setLinkOne(p.srcId); }}>🔗 {t("Lier")}</button></>}</>}</td>
                      <td><button type="button" className="link-btn" onClick={() => setEditing(editing === p.srcId ? null : p.srcId)}
                                  title={p.editedAt ? t("Modifiée à la main le {{d}}", { d: fmt(p.editedAt) }) : t("Modifier")} aria-label={t("Modifier")}>{p.editedAt ? "✎•" : "✎"}</button></td>
                    </tr>
                    {editing === p.srcId && <EditRow person={p} cols={cols} onCancel={() => setEditing(null)}
                      onSaved={np => { setEditing(null); setList(l => ({ ...l, persons: l.persons.map(x => (x.srcId === np.srcId ? np : x)) }));
                        const sf = np.sameFirst, fm = np.sameFamily, cl = np.sameClan, at = Date.now();
                        setSameCl(cl && (cl.count > 0 || !cl.kept) ? { ...cl, srcId: np.srcId, at } : null);
                        setSame(sf && (sf.missing > 0 || !sf.ruled) ? { ...sf, srcId: np.srcId, at } : null);
                        setSameFam(fm && (fm.count > 0 || !fm.kept) ? { ...fm, srcId: np.srcId, at } : null); }} />}
                    {[same, sameFam, sameCl].some(x => String(x?.srcId) === String(p.srcId)) && editing !== p.srcId && (
                      <tr className="pop-same-row"><td colSpan={cols}>
                        {String(same?.srcId) === String(p.srcId) && <SameFirst key={same.at} s={same} onDone={() => setStamp(x => x + 1)} onClose={() => setSame(null)} />}
                        {String(sameFam?.srcId) === String(p.srcId) && <SameFamily key={sameFam.at} s={sameFam} onDone={() => setStamp(x => x + 1)} onClose={() => setSameFam(null)} />}
                        {String(sameCl?.srcId) === String(p.srcId) && <SameClan key={sameCl.at} s={sameCl} onDone={() => setStamp(x => x + 1)} onClose={() => setSameCl(null)} />}
                      </td></tr>
                    )}
                    </Fragment>
                  ))}
                  {!list.persons.length && <tr><td colSpan={cols} className="muted">{t("Aucune personne.")}</td></tr>}
                </tbody>
              </table>
            </div>
            <nav className="pager" aria-label={t("Pages")}>
              <button className="btn btn-ghost btn-sm" disabled={stale || applied.page <= 1} onClick={() => set({ page: applied.page - 1 })}>‹ {t("Précédent")}</button>
              <span className="small">{list.total == null ? t("Page {{p}}", { p: num(applied.page) }) : t("Page {{p}} sur {{n}}", { p: num(applied.page), n: num(pages) })}</span>
              <button className="btn btn-ghost btn-sm" disabled={stale || applied.page >= pages} onClick={() => set({ page: applied.page + 1 })}>{t("Suivant")} ›</button>
            </nav>
          </div>
        )}

      </Fold>
    </>
  );
}
