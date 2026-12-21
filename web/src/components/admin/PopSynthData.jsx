import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { parseCsv, decode } from "./PersonsImport.jsx";
import ViewBar from "./ViewBar.jsx";

// V0.8.90 — Administration → Population → « Données de synthèse »: totals by imada and family name (no person), imported
// in lots from the CSV of « Exporter la synthèse »; names put right by kept rules (scope: everywhere, a wilaya, a delegation
// or an imada); the wider family of a name chosen in a scope (the most precise rule wins). The list of names has its own
// filters (localStorage pop.synth.names), apart from the chart of the statistics (pop.synth.stats).
const num = n => Number(n || 0).toLocaleString(locale());
const COLS = ["wilaya", "delegation", "imada", "famille", "grande_famille", "nombre", "autres"];
const PACKET = 5000;
const SEP = "›";
export const placeKey = p => `${p.delegation}${SEP}${p.imada}`;
const LEVELS = [["all", "Toute la synthèse"], ["city", "Ville de Msaken"], ["wilaya", "Wilayas"], ["delegation", "Délégations"], ["imada", "Imadas"]];
const SCOPES = [["global", "Partout"], ["wilaya", "Une wilaya"], ["delegation", "Une délégation"], ["imada", "Une imada"]];
const SORTS = [["n", "Personnes"], ["family", "Nom de famille"], ["clan", "Grande famille"], ["lines", "Lignes"]];
const perimQuery = p => ({ level: p.level, ...(p.values?.length ? { values: JSON.stringify(p.values) } : {}) });

/** the label of a perimeter (« Ville de Msaken », or the names chosen: 3 shown, then « +n ») */
export function perimLabel(T, p, lang = "") {
  if (p.level === "city") return T("Ville de Msaken");
  if (p.level === "all" || !p.values?.length) return T("toute la liste");
  // outside Arabic, each name between two left-to-right marks: the list keeps its order (SVG text ignores isolates)
  const iso = v => (lang === "ar" ? v : `\u200E${v}\u200E`);
  const names = p.values.map(v => iso(p.level === "imada" ? v.split(SEP)[1] : v));
  return names.length > 3 ? `${names.slice(0, 3).join(", ")} +${names.length - 3}` : names.join(", ");
}

/** the lots ready, refreshed with stamp */
export function useLots(stamp) {
  const [lots, setLots] = useState(null);
  useEffect(() => { api("/api/admin/pop/synth/lots").then(d => setLots(d.lots)).catch(() => setLots([])); }, [stamp]);
  return lots;
}
export function usePlaces(lot) {
  const [places, setPlaces] = useState([]);
  useEffect(() => {
    if (!lot) { setPlaces([]); return; }
    api(`/api/admin/pop/synth/places?lot=${lot}`).then(d => setPlaces(d.places)).catch(() => setPlaces([]));
  }, [lot]);
  return places;
}

/** perimeter of the synthesis: whole, city, or wilayas / delegations / imadas ticked (a list with search, tick all / none) */
export function PerimeterPick({ places, value, onChange }) {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const level = value.level || "all", values = value.values || [];
  const opts = useMemo(() => {
    const m = new Map();
    for (const p of places || []) {
      const k = level === "imada" ? placeKey(p) : p[level];
      if (!k) continue;
      const x = m.get(k) || { k, label: level === "imada" ? `${p.imada} (${p.delegation})` : level === "delegation" ? `${p.delegation} (${p.wilaya})` : p.wilaya, n: 0 };
      x.n += p.n; m.set(k, x);
    }
    return [...m.values()].sort((a, b) => b.n - a.n);
  }, [places, level]);
  const shown = q ? opts.filter(o => o.label.toLowerCase().includes(q.toLowerCase())) : opts;
  const on = new Set(values);
  const box = useRef(null);   // the list closes on a click elsewhere
  useEffect(() => {
    const close = e => { if (box.current?.open && !box.current.contains(e.target)) box.current.open = false; };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const tick = (ks, yes) => { const s = new Set(values); for (const k of ks) yes ? s.add(k) : s.delete(k); onChange({ level, values: [...s] }); };
  return (
    <>
      <label className="small">{t("Périmètre")}
        <select value={level} onChange={e => onChange({ level: e.target.value, values: [] })}>
          {LEVELS.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select></label>
      {level !== "all" && level !== "city" && (
        <details className="pop-perim" ref={box}>
          <summary className="small">{values.length ? t("{{n}} choisi(s)", { n: values.length }) : t("Aucun choisi")}</summary>
          <div className="pop-perim-box">
            <input type="search" placeholder={t("Chercher un lieu")} value={q} onChange={e => setQ(e.target.value)} />
            <div className="small">
              <button type="button" className="link-btn" onClick={() => tick(shown.map(o => o.k), true)}>{t("Tout cocher")}</button> ·{" "}
              <button type="button" className="link-btn" onClick={() => tick(shown.map(o => o.k), false)}>{t("Tout décocher")}</button>
            </div>
            <div className="pop-perim-list">
              {shown.slice(0, 400).map(o => (
                <label key={o.k} className="small pop-check"><input type="checkbox" checked={on.has(o.k)} onChange={e => tick([o.k], e.target.checked)} /> {o.label} <span className="muted">{num(o.n)}</span></label>
              ))}
            </div>
          </div>
        </details>
      )}
    </>
  );
}

/** Administration → Population → « Données de synthèse » */
export default function SynthData({ stamp, onChanged }) {
  const { t } = useTranslation();
  const lots = useLots(stamp);
  return (
    <div className="pop-synth-data">
      <p className="small muted">{t("Totaux par imada et nom de famille (fichier CSV de « Exporter la synthèse », fait sur une base locale) : aucune personne, seulement des nombres. Les noms peuvent être corrigés après l’import ; les corrections et les grandes familles sont gardées comme règles et appliquées aussi aux lots suivants.")}</p>
      <SynthImport lots={lots} onDone={onChanged} />
      {lots?.length > 0 && <Lots lots={lots} onChanged={onChanged} />}
      {lots?.length > 0 && <SynthNames lots={lots} stamp={stamp} onChanged={onChanged} />}
      {lots?.length > 0 && <Suggest lots={lots} stamp={stamp} onChanged={onChanged} />}
      {lots?.length > 0 && <SynthRules stamp={stamp} onChanged={onChanged} />}
    </div>
  );
}

function SynthImport({ lots, onDone }) {
  const { t } = useTranslation();
  const [file, setFile] = useState(null);   // { name, rows: [{...}], persons, imadas, bad }
  const [name, setName] = useState("");
  const [replaces, setReplaces] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const read = async f => {
    setMsg(null); setFile(null);
    if (!f) return;
    const { head, rows } = parseCsv(decode(await f.arrayBuffer()));
    const h = head.map(x => x.replace(/^﻿/, "").trim().toLowerCase());
    const miss = COLS.filter(c => c !== "grande_famille" && c !== "autres" && !h.includes(c));
    if (miss.length) { setMsg({ error: t("Colonnes manquantes : {{c}}", { c: miss.join(", ") }) }); return; }
    const at = Object.fromEntries(COLS.map(c => [c, h.indexOf(c)]));
    const list = rows.map(r => Object.fromEntries(COLS.map(c => [c, at[c] >= 0 ? r[at[c]] : ""])));
    const bad = list.filter(x => !(Number(x.nombre) > 0) || !x.imada).length;
    setFile({ name: f.name, rows: list, bad, persons: list.reduce((s, x) => s + (Number(x.nombre) || 0), 0), imadas: new Set(list.map(x => placeKey(x))).size });
    setName(n => n || f.name.replace(/\.csv$/i, ""));
  };
  const run = async () => {
    if (replaces && !confirm(t("Remplacer les lignes du lot « {{l}} » par ce fichier ? Les graphiques publiés de ce lot garderont leurs chiffres jusqu’à leur mise à jour.", { l: lots.find(l => String(l.id) === replaces)?.name }))) return;
    setBusy(true); setMsg(null);
    try {
      const lot = await api("/api/admin/pop/synth/lots", { method: "POST", body: { name, fileName: file.name, ...(replaces ? { replaces: Number(replaces) } : {}) } });
      let refused = 0;
      for (let i = 0; i < file.rows.length; i += PACKET) {
        setMsg({ progress: t("Envoi… {{a}} / {{b}} lignes", { a: num(i), b: num(file.rows.length) }) });
        refused += (await api(`/api/admin/pop/synth/lots/${lot.id}/rows`, { method: "POST", body: { rows: file.rows.slice(i, i + PACKET) } })).refused;
      }
      setMsg({ progress: t("Application des règles…") });
      const r = await api(`/api/admin/pop/synth/lots/${lot.id}/finish`, { method: "POST" });
      setMsg({ ok: t("Lot importé : {{l}} lignes, {{p}} personnes, {{r}} ligne(s) refusée(s).", { l: num(r.lines), p: num(r.persons), r: num(refused) }) });
      setFile(null); setName(""); setReplaces("");
      onDone?.();
    } catch (e) { setMsg({ error: e.message }); }
    setBusy(false);
  };
  return (
    <section className="pop-synth-import">
      <h3>{t("Importer un fichier de synthèse")}</h3>
      <p className="small muted">{t("Colonnes : wilaya, delegation, imada, famille, grande_famille, nombre, autres (1 = les autres noms de l’imada comptés ensemble).")}</p>
      <input type="file" accept=".csv,text/csv" disabled={busy} onChange={e => read(e.target.files?.[0])} />
      {file && (
        <div className="pop-synth-preview">
          <p className="small">{t("{{l}} lignes · {{p}} personnes · {{i}} imadas · {{b}} ligne(s) invalide(s) (ignorées)", { l: num(file.rows.length), p: num(file.persons), i: num(file.imadas), b: num(file.bad) })}</p>
          <div className="pop-filters">
            <label className="small">{t("Nom du lot")}<input value={name} maxLength={120} onChange={e => setName(e.target.value)} /></label>
            <label className="small">{t("Import")}
              <select value={replaces} onChange={e => setReplaces(e.target.value)}>
                <option value="">{t("Nouveau lot")}</option>
                {(lots || []).map(l => <option key={l.id} value={String(l.id)}>{t("Remplacer « {{l}} »", { l: l.name })}</option>)}
              </select></label>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || !name.trim() || file.rows.length === file.bad} onClick={run}>{t("Importer")}</button>
          </div>
        </div>
      )}
      {msg?.progress && <p className="small muted">{msg.progress}</p>}
      {msg?.ok && <p className="small ok">{msg.ok}</p>}
      {msg?.error && <p className="small error">{msg.error}</p>}
    </section>
  );
}

function Lots({ lots, onChanged }) {
  const { t } = useTranslation();
  const [error, setError] = useState("");
  const act = p => p.then(() => { setError(""); onChanged?.(); }).catch(e => setError(e.message));
  return (
    <section>
      <h3>{t("Lots importés")}</h3>
      <table className="pop-table small">
        <thead><tr><th>{t("Lot")}</th><th>{t("Lignes")}</th><th>{t("Personnes")}</th><th>{t("Importé le")}</th><th>{t("Graphiques publiés")}</th><th /></tr></thead>
        <tbody>{lots.map(l => (
          <tr key={l.id}>
            <td><b>{l.name}</b> <span className="muted">#{l.id}{l.fileName ? ` · ${l.fileName}` : ""}</span></td>
            <td>{num(l.lines)}</td><td>{num(l.persons)}</td><td>{new Date(l.updatedAt).toLocaleString(locale())}</td><td>{num(l.charts)}</td>
            <td>
              <button type="button" className="link-btn" onClick={() => { const n = prompt(t("Nouveau nom du lot"), l.name); if (n?.trim()) act(api(`/api/admin/pop/synth/lots/${l.id}`, { method: "PATCH", body: { name: n } })); }}>{t("Renommer…")}</button>{" "}
              <button type="button" className="link-btn danger" onClick={() => confirm(l.charts
                ? t("Supprimer le lot « {{l}} » ? {{n}} graphique(s) publié(s) gardent leurs chiffres mais ne pourront plus être mis à jour.", { l: l.name, n: l.charts })
                : t("Supprimer le lot « {{l}} » ?", { l: l.name })) && act(api(`/api/admin/pop/synth/lots/${l.id}`, { method: "DELETE" }))}>{t("Supprimer")}</button>
            </td>
          </tr>))}</tbody>
      </table>
      {error && <p className="small error">{error}</p>}
    </section>
  );
}

/** the list of the names of a lot, its own filters (lot, perimeter, search, sort, page) kept in localStorage pop.synth.names */
function SynthNames({ lots, stamp, onChanged }) {
  const { t } = useTranslation();
  const [f, setF] = useState(() => ({ lot: 0, level: "all", values: [], q: "", sort: "n", size: 50, page: 1, changed: false, ...JSON.parse(localStorage.getItem("pop.synth.names") || "{}") }));
  const lot = lots.some(l => l.id === f.lot) ? f.lot : lots[0].id;
  const places = usePlaces(lot);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState(null);   // { kind: fix | clan, row }
  const set = x => setF(p => ({ ...p, page: 1, ...x }));
  useEffect(() => { localStorage.setItem("pop.synth.names", JSON.stringify(f)); }, [f]);
  useEffect(() => {
    const q = { lot, ...perimQuery(f), q: f.q, sort: f.sort, size: f.size, page: f.page, ...(f.changed ? { changed: 1 } : {}) };
    const id = setTimeout(() => api(`/api/admin/pop/synth/names?${new URLSearchParams(q)}`).then(d => { setData(d); setError(""); }).catch(e => setError(e.message)), 250);
    return () => clearTimeout(id);
  }, [lot, f, stamp]);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1;
  return (
    <section className="pop-synth-names">
      <h3>{t("Noms de famille de la synthèse")}</h3>
      <ViewBar zone="synth" current={{ lot: f.lot || 0, level: f.level, values: f.values || [], q: f.q, sort: f.sort, size: f.size, changed: !!f.changed }}
               onApply={v => setF(p => ({ ...p, ...v, page: 1 }))} defaults={{ level: "all", values: [], q: "", sort: "n", size: 50, changed: false }} />
      <div className="pop-filters">
        <label className="small">{t("Lot")}
          <select value={lot} onChange={e => set({ lot: Number(e.target.value), values: [] })}>{lots.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
        <PerimeterPick places={places} value={f} onChange={p => set(p)} />
        <label className="small">{t("Chercher")}<input type="search" value={f.q} onChange={e => set({ q: e.target.value })} placeholder={t("Nom ou grande famille")} /></label>
        <label className="small">{t("Trier par")}
          <select value={f.sort} onChange={e => set({ sort: e.target.value })}>{SORTS.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select></label>
        <label className="small pop-check"><input type="checkbox" checked={!!f.changed} onChange={e => set({ changed: e.target.checked })} /> {t("Modifiés seulement")}</label>
      </div>
      {error && <p className="small error">{error}</p>}
      {data && <p className="small muted">{t("{{n}} nom(s) · {{p}} personne(s)", { n: num(data.total), p: num(data.persons) })}</p>}
      {data?.items.length > 0 && (
        <table className="pop-table small">
          <thead><tr><th>{t("Nom de famille")}</th><th>{t("Grande famille")}</th><th>{t("Personnes")}</th><th>{t("Lignes")}</th><th /></tr></thead>
          <tbody>{data.items.map(x => (
            <tr key={x.family}>
              <td><b>{x.family}</b>{x.writings?.length > 0 && <div className="muted">{t("écrit aussi : {{w}}", { w: x.writings.join(", ") })}</div>}</td>
              <td>{x.clan}{x.clans > 1 && <span className="muted"> {t("(+{{n}} selon le lieu)", { n: x.clans - 1 })}</span>}</td>
              <td>{num(x.n)}</td><td>{num(x.lines)}</td>
              <td>
                <button type="button" className="link-btn" onClick={() => setEdit({ kind: "fix", row: x })}>{t("Corriger…")}</button>{" "}
                <button type="button" className="link-btn" onClick={() => setEdit({ kind: "clan", row: x })}>{t("Grande famille…")}</button>
              </td>
            </tr>))}</tbody>
        </table>
      )}
      {data && pages > 1 && (
        <div className="pop-pager small">
          <button type="button" className="link-btn" disabled={f.page <= 1} onClick={() => setF(p => ({ ...p, page: p.page - 1 }))}>‹</button>
          {t("Page {{p}} / {{n}}", { p: f.page, n: pages })}
          <button type="button" className="link-btn" disabled={f.page >= pages} onClick={() => setF(p => ({ ...p, page: p.page + 1 }))}>›</button>
          <select value={f.size} onChange={e => set({ size: Number(e.target.value) })}>{[20, 50, 100].map(n => <option key={n} value={n}>{n}</option>)}</select>
        </div>
      )}
      {edit && <RuleEdit lot={lot} edit={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); onChanged?.(); }} />}
    </section>
  );
}

/** a correction (name → other name) or a wider family, in a scope chosen among the places where the name is found */
function RuleEdit({ lot, edit, onClose, onDone }) {
  const { t } = useTranslation();
  const fix = edit.kind === "fix", row = edit.row;
  const [value, setValue] = useState(fix ? row.family : row.clan);
  const [level, setLevel] = useState("global");
  const [at, setAt] = useState("");   // index in places
  const [places, setPlaces] = useState([]);
  const [prev, setPrev] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { api(`/api/admin/pop/synth/names/places?${new URLSearchParams({ lot, family: row.family })}`).then(d => setPlaces(d.places)).catch(() => {}); }, [lot, row.family]);
  const choices = useMemo(() => {
    const m = new Map();
    for (const p of places) {
      const k = level === "wilaya" ? p.wilaya : level === "delegation" ? `${p.wilaya}|${p.delegation}` : `${p.wilaya}|${p.delegation}|${p.imada}`;
      const x = m.get(k) || { k, wilaya: p.wilaya, delegation: p.delegation, imada: p.imada, n: 0, label: level === "wilaya" ? p.wilaya : level === "delegation" ? `${p.delegation} (${p.wilaya})` : `${p.imada} (${p.delegation})` };
      x.n += p.n; m.set(k, x);
    }
    return [...m.values()].sort((a, b) => b.n - a.n);
  }, [places, level]);
  const pick = level === "global" ? {} : choices.find(c => c.k === at);
  const scope = level === "global" ? { level } : pick ? { level, wilaya: pick.wilaya, delegation: pick.delegation, imada: pick.imada } : null;
  const body = scope && value.trim() ? (fix ? { from: row.family, to: value.trim(), ...scope } : { family: row.family, clan: value.trim(), ...scope }) : null;
  const same = fix ? value.trim() === row.family : false;
  useEffect(() => {
    setPrev(null);
    if (!body || same) return;
    const id = setTimeout(() => api(`/api/admin/pop/synth/${fix ? "fix" : "clan"}/preview?${new URLSearchParams(body)}`).then(setPrev).catch(e => setError(e.message)), 300);
    return () => clearTimeout(id);
  }, [JSON.stringify(body)]);
  const go = async () => {
    setBusy(true); setError("");
    try { await api(`/api/admin/pop/synth/${fix ? "fix" : "clan"}`, { method: "POST", body }); onDone(); }
    catch (e) { setError(e.message); setBusy(false); }
  };
  return (
    <div className="pop-place-edit">
      <b>{fix ? t("Corriger « {{f}} »", { f: row.family }) : t("Grande famille de « {{f}} »", { f: row.family })}</b>
      <div className="pop-filters">
        <label className="small">{fix ? t("Nouvelle écriture") : t("Grande famille")}<input value={value} maxLength={200} onChange={e => setValue(e.target.value)} autoFocus /></label>
        <label className="small">{t("Portée")}
          <select value={level} onChange={e => { setLevel(e.target.value); setAt(""); }}>{SCOPES.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select></label>
        {level !== "global" && <label className="small">{t("Lieu")}
          <select value={at} onChange={e => setAt(e.target.value)}>
            <option value="">{t("Choisir…")}</option>
            {choices.map(c => <option key={c.k} value={c.k}>{c.label} · {num(c.n)}</option>)}
          </select></label>}
      </div>
      {prev && fix && <p className="small">{t("{{l}} ligne(s), {{p}} personne(s) dans {{k}} lot(s) prendront « {{to}} ».", { l: num(prev.lines), p: num(prev.persons), k: num(prev.lots), to: value.trim() })}
        {prev.existing > 0 && <> {t("Ce nom existe déjà à cet endroit : les deux seront fusionnés.")}</>}</p>}
      {prev && !fix && <p className="small">{t("{{l}} ligne(s), {{p}} personne(s) prendront la grande famille « {{c}} ».", { l: num(prev.lines), p: num(prev.persons), c: value.trim() })}
        {prev.finer > 0 && <> {t("{{n}} règle(s) plus précise(s) gardent la leur.", { n: prev.finer })}</>}</p>}
      <p className="small muted">{t("Gardé comme règle, appliqué à tous les lots ; annulable dans « Règles de la synthèse ».")}</p>
      <button type="button" className="btn btn-primary btn-sm" disabled={busy || !body || same || !prev} onClick={go}>{fix ? (prev?.existing ? t("Fusionner") : t("Corriger")) : t("Appliquer")}</button>{" "}
      <button type="button" className="link-btn small" onClick={onClose}>{t("Annuler")}</button>
      {error && <p className="small error">{error}</p>}
    </div>
  );
}

/** names written nearly the same way: keep one, the others are replaced by it everywhere */
function Suggest({ lots, stamp, onChanged }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState(null);
  const [keep, setKeep] = useState({});
  const [error, setError] = useState("");
  const lot = lots[0].id;
  useEffect(() => { if (open) api(`/api/admin/pop/synth/suggest?lot=${lot}`).then(d => setGroups(d.groups)).catch(e => setError(e.message)); }, [open, lot, stamp]);
  const merge = g => {
    const to = keep[g.names[0].family] ?? g.names[0].family;
    const others = g.names.filter(x => x.family !== to);
    if (!confirm(t("Remplacer partout {{l}} par « {{to}} » ?", { l: others.map(x => `« ${x.family} »`).join(", "), to }))) return;
    api("/api/admin/pop/synth/fix", { method: "POST", body: { items: others.map(x => ({ from: x.family, to, level: "global" })) } })
      .then(() => onChanged?.()).catch(e => setError(e.message));
  };
  return (
    <details className="pop-synth-suggest" onToggle={e => setOpen(e.currentTarget.open)}>
      <summary><b>{t("Écritures proches")}</b> <span className="small muted">{t("(même nom écrit de plusieurs façons)")}</span></summary>
      {error && <p className="small error">{error}</p>}
      {groups && !groups.length && <p className="small muted">{t("Aucune écriture proche.")}</p>}
      {groups?.map(g => (
        <div key={g.names[0].family} className="pop-suggest-group small">
          {g.names.map(x => (
            <label key={x.family} className="pop-check"><input type="radio" name={`k-${g.names[0].family}`} checked={(keep[g.names[0].family] ?? g.names[0].family) === x.family}
              onChange={() => setKeep(k => ({ ...k, [g.names[0].family]: x.family }))} /> {x.family} <span className="muted">{num(x.n)}</span></label>
          ))}
          <button type="button" className="link-btn" onClick={() => merge(g)}>{t("Fusionner dans le nom coché")}</button>
        </div>
      ))}
    </details>
  );
}

const scopeText = (t, r) => r.level === "global" ? t("Partout") : [r.wilaya, r.delegation, r.imada].filter(Boolean).join(" › ");
function SynthRules({ stamp, onChanged }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [rules, setRules] = useState(null);
  const [reuse, setReuse] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open) return;
    api("/api/admin/pop/synth/rules").then(setRules).catch(e => setError(e.message));
    api("/api/admin/pop/synth/reuse").then(d => setReuse(d.rules)).catch(() => {});
  }, [open, stamp]);
  const act = p => p.then(() => { setError(""); onChanged?.(); }).catch(e => setError(e.message));
  const del = (kind, r, label) => confirm(t("Annuler la règle {{r}} ?", { r: label })) && act(api(`/api/admin/pop/synth/rules/${kind}/${r.id}`, { method: "DELETE" }));
  return (
    <details className="pop-synth-rules" onToggle={e => setOpen(e.currentTarget.open)}>
      <summary><b>{t("Règles de la synthèse")}</b> {rules && <span className="small muted">({num(rules.fixes.length + rules.clans.length)})</span>}</summary>
      {error && <p className="small error">{error}</p>}
      {reuse > 0 && <p className="small">{t("{{n}} nom(s) de la synthèse ont une grande famille dans les données individuelles.", { n: num(reuse) })}{" "}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => confirm(t("Reprendre ces {{n}} grande(s) famille(s) (portée « Partout ») ?", { n: num(reuse) })) && act(api("/api/admin/pop/synth/reuse", { method: "POST" }))}>{t("Reprendre les grandes familles")}</button></p>}
      {rules && <>
        <h4>{t("Corrections de noms")}</h4>
        {!rules.fixes.length ? <p className="small muted">{t("Aucune.")}</p> : (
          <table className="pop-table small"><tbody>{rules.fixes.map(r => (
            <tr key={r.id}><td>{r.from} → <b>{r.to}</b></td><td>{scopeText(t, r)}</td><td className="muted">{r.createdBy} · {new Date(r.createdAt).toLocaleDateString(locale())}</td>
              <td><button type="button" className="link-btn danger" onClick={() => del("fix", r, `${r.from} → ${r.to}`)}>{t("Annuler")}</button></td></tr>))}</tbody></table>)}
        <h4>{t("Grandes familles")}</h4>
        {!rules.clans.length ? <p className="small muted">{t("Aucune.")}</p> : (
          <table className="pop-table small"><tbody>{rules.clans.map(r => (
            <tr key={r.id}><td>{r.family} ⇒ <b>{r.clan}</b></td><td>{scopeText(t, r)}</td><td className="muted">{r.createdBy} · {new Date(r.createdAt).toLocaleDateString(locale())}</td>
              <td><button type="button" className="link-btn danger" onClick={() => del("clan", r, `${r.family} ⇒ ${r.clan}`)}>{t("Annuler")}</button></td></tr>))}</tbody></table>)}
      </>}
    </details>
  );
}
