// V0.8.10 — « À classer »: the members imported without a branch (haplogroup absent, unknown or written otherwise),
// the import batches, the haplogroups declared in the files and the branch each one is (remembered for the next imports).
// Everything a member carries stays editable here; the branch is given row by row or to every checked row at once.
import { Fragment, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { countryList } from "../../lib/countries.js";
import { HelpLink } from "../help/Help.jsx";
import { StrGrid, StrImport } from "./Str.jsx";

const WAITING = "";                       // the batch selector: « every member waiting »
const FIELDS = ["kit", "firstName", "familyName", "nameLat", "nameAr", "country", "region", "place", "placeId", "tribe", "tribeId", "haploDeclared"];
const SOURCES = {
  file: "fichier", // i18n
  alias: "correspondance retenue", // i18n
  manual: "à la main", // i18n
  default: "branche ouverte", // i18n
};

/** Branch typed in an input (name, case ignored) → its id, or null */
function useBranches(tree) {
  return useMemo(() => {
    const names = [...tree.byId.values()].map(n => n.name).sort();
    const by = new Map([...tree.byId.values()].map(n => [n.name.toLowerCase(), n.id]));
    return { names, idOf: s => by.get(String(s || "").trim().toLowerCase()) ?? null };
  }, [tree]);
}

export default function Classify({ slug, tree, onClose, onReload }) {
  const { t, i18n } = useTranslation();
  const br = useBranches(tree);
  const [batch, setBatch] = useState(WAITING);
  const [d, setD] = useState(null);
  const [sel, setSel] = useState(() => new Set());
  const [bulk, setBulk] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const url = `/api/phylo/trees/${encodeURIComponent(slug)}`;
  const load = () => api(`${url}/classify${batch ? `?batch=${batch}` : ""}`).then(r => { setD(r); setSel(s => new Set([...s].filter(id => r.members.some(m => m.id === id)))); })
    .catch(e => setError(e.message));
  useEffect(() => { load(); }, [batch]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const k = e => e.key === "Escape" && !importing && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose, importing]);
  const run = async (fn, ok) => {
    setBusy(true); setError(""); setMsg("");
    try { const r = await fn(); setMsg(ok(r)); await load(); onReload?.(); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const assign = (ids, name) => {
    const nodeId = br.idOf(name);
    if (!nodeId) { setError(t("Branche introuvable dans cet arbre")); return; }
    run(() => api(`${url}/assign`, { method: "POST", body: { ids, nodeId } }), r => t("{{n}} membre(s) classé(s)", { n: r.assigned }));
  };
  const alias = (haplo, name) => {
    const nodeId = br.idOf(name);
    if (!nodeId) { setError(t("Branche introuvable dans cet arbre")); return; }
    run(() => api(`${url}/haplo-alias`, { method: "POST", body: { haplo, nodeId } }), r => t("Correspondance retenue ; {{n}} membre(s) classé(s)", { n: r.assigned }));
  };
  const forget = haplo => run(() => api(`${url}/haplo-alias`, { method: "DELETE", body: { haplo } }), () => t("Correspondance oubliée"));
  const toggle = id => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const members = d?.members || [];
  const allOn = members.length > 0 && members.every(m => sel.has(m.id));
  return createPortal(
    <div className="jr-back" onMouseDown={e => { if (e.target === e.currentTarget && !importing) onClose(); }}>
      <section className="jr-panel card str-import cls-panel" role="dialog" aria-modal="true" aria-label={t("Membres à classer")} dir={i18n.dir()}>
        <div className="jr-head">
          <h2>{t("Membres à classer")} {d && <span className="ph-badge">{d.waiting}</span>}<HelpLink topic="ysnp-str" section={4} /></h2>
          <button type="button" className="help-close" onClick={onClose} aria-label={t("Fermer")}>✕</button>
        </div>
        <p className="muted small">{t("Membres importés sans branche : haplogroupe absent, inconnu dans l’arbre ou écrit autrement. Corrigez leurs informations et donnez-leur une branche, une par une ou en masse.")}</p>
        <div className="actions cls-top">
          <label className="small">{t("Afficher")} <select value={batch} onChange={e => { setBatch(e.target.value); setSel(new Set()); }}>
            <option value={WAITING}>{t("Tous les membres à classer")} ({d?.waiting ?? "…"})</option>
            {d?.batches.map(b => <option key={b.id} value={b.id}>{t("Lot")} {b.id} · {b.fileName || t("texte collé")} · {new Date(b.at).toLocaleDateString(locale())} · {t("{{n}} à classer", { n: b.waiting })}</option>)}
          </select></label>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setImporting(true)}>{t("Importer des STR")}</button>
        </div>
        {error && <p className="error">{error}</p>}
        {msg && <p className="ok">{msg}</p>}
        {!d ? <p className="muted">…</p> : <>
          {d.declared.length > 0 && !batch && <details open className="cls-block">
            <summary><strong>{t("Haplogroupes déclarés dans les fichiers")}</strong> <span className="muted small">({d.declared.length})</span></summary>
            <p className="muted small">{t("Indiquez la branche qui correspond : tous les membres qui portent cet haplogroupe sont classés, et la correspondance est retenue pour les prochains imports.")}</p>
            <div className="str-scroll small"><table className="table">
              <thead><tr><th>{t("Haplogroupe")}</th><th>{t("Membres")}</th><th>{t("Branche")}</th><th /></tr></thead>
              <tbody>{d.declared.map(h => <DeclaredRow key={h.haplo} h={h} names={br.names} busy={busy} onAlias={alias} />)}</tbody>
            </table></div>
          </details>}
          {d.aliases.length > 0 && <details className="cls-block">
            <summary><strong>{t("Correspondances retenues")}</strong> <span className="muted small">({d.aliases.length})</span></summary>
            <ul className="plain small">{d.aliases.map(a => <li key={a.alias}><bdi dir="ltr">{a.alias}</bdi> → <bdi dir="ltr">{a.nodeName}</bdi>
              {" "}<button type="button" className="link-btn danger" disabled={busy} onClick={() => forget(a.alias)} aria-label={t("Oublier la correspondance {{h}}", { h: a.alias })}>✕</button></li>)}</ul>
          </details>}
          {!members.length ? <p className="muted">{batch ? t("Aucun membre dans ce lot.") : t("Aucun membre à classer.")}</p> : <>
            <div className="actions cls-bulk">
              <span className="small">{t("{{n}} coché(s)", { n: sel.size })}</span>
              <input className="str-branch" list="cls-branches" dir="ltr" value={bulk} onChange={e => setBulk(e.target.value)} placeholder={t("Branche…")} aria-label={t("Branche des membres cochés")} />
              <button type="button" className="btn btn-primary btn-sm" disabled={busy || !sel.size || !bulk.trim()} onClick={() => assign([...sel], bulk)}>{t("Classer les membres cochés")}</button>
            </div>
            <div className="str-scroll small">
              <table className="table cls-table">
                <thead><tr>
                  <th><input type="checkbox" checked={allOn} onChange={() => setSel(allOn ? new Set() : new Set(members.map(m => m.id)))} aria-label={t("Tout cocher")} /></th>
                  <th>{t("Kit")}</th><th>{t("Prénom")}</th><th>{t("Nom de famille")}</th><th>{t("Nom (lettres latines)")}</th><th>{t("Nom (arabe)")}</th>
                  <th>{t("Pays")}</th><th>{t("Région")}</th><th>{t("Ville ou village")}</th><th>{t("Tribu")}</th><th>{t("Haplogroupe déclaré")}</th><th>{t("Branche")}</th><th>STR</th><th />
                </tr></thead>
                <tbody>{members.map(m => <MemberRow key={m.id} m={m} on={sel.has(m.id)} onToggle={() => toggle(m.id)} tree={tree} slug={slug} idOf={br.idOf}
                  onSaved={load} onReload={onReload} />)}</tbody>
              </table>
            </div>
          </>}
          <datalist id="cls-branches">{br.names.map(n => <option key={n} value={n} />)}</datalist>
        </>}
      </section>
      {importing && <StrImport slug={slug} tree={tree} onClose={() => setImporting(false)} onDone={() => { setImporting(false); load(); onReload?.(); }} />}
    </div>,
    document.body);
}

function DeclaredRow({ h, names, busy, onAlias }) {
  const { t } = useTranslation();
  const [v, setV] = useState(h.suggestion?.name || "");
  return (
    <tr>
      <td><bdi dir="ltr">{h.haplo}</bdi></td>
      <td>{h.n}</td>
      <td><input className="str-branch" list="cls-branches" dir="ltr" value={v} onChange={e => setV(e.target.value)} placeholder={t("Branche…")} aria-label={t("Branche pour {{h}}", { h: h.haplo })} />
        {h.suggestion && v !== h.suggestion.name && <button type="button" className="link-btn small" onClick={() => setV(h.suggestion.name)}>{t("Suggestion")} : <bdi dir="ltr">{h.suggestion.name}</bdi></button>}
        {h.suggestion && v === h.suggestion.name && <small className="muted"> ({t("suggestion")})</small>}</td>
      <td><button type="button" className="btn btn-primary btn-sm" disabled={busy || !v.trim() || !names.length} onClick={() => onAlias(h.haplo, v)}>{t("Classer et retenir")}</button></td>
    </tr>);
}

const draftOf = m => Object.fromEntries(FIELDS.map(f => [f, m[f] ?? (f.endsWith("Id") ? null : "")]));

/** One member waiting (or of a batch): every field editable, the branch, the STR on demand */
function MemberRow({ m, on, onToggle, tree, slug, idOf, onSaved, onReload }) {
  const { t } = useTranslation();
  const countries = useMemo(() => countryList(locale()), []);
  const [v, setV] = useState(() => draftOf(m));
  const [branch, setBranch] = useState(m.nodeName || "");
  const [str, setStr] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sig = JSON.stringify(m);
  useEffect(() => { setV(draftOf(m)); setBranch(m.nodeName || ""); }, [sig]);   // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k, x) => setV(o => ({ ...o, [k]: x }));
  const nodeId = idOf(branch);
  const dirty = FIELDS.some(f => (v[f] ?? "") !== (m[f] ?? "")) || (branch.trim() && nodeId !== m.nodeId);
  const save = async () => {
    if (branch.trim() && !nodeId) { setError(t("Branche introuvable dans cet arbre")); return; }
    setBusy(true); setError("");
    try {
      await api(`/api/phylo/members/${m.id}`, { method: "PATCH", body: { ...v, kit: v.kit, ...(nodeId && nodeId !== m.nodeId ? { nodeId } : {}) } });
      await onSaved(); if (nodeId !== m.nodeId) onReload?.();
    } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const remove = async () => {
    if (!window.confirm(t("Supprimer ce membre et ses valeurs STR ?"))) return;
    setBusy(true);
    try { await api(`/api/phylo/members/${m.id}`, { method: "DELETE" }); await onSaved(); onReload?.(); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const cell = (k, w, dir = "auto") => <td><input value={v[k] ?? ""} size={w} maxLength={k === "kit" ? 40 : 120} dir={dir} onChange={e => set(k, e.target.value)} aria-label={t(LABELS[k])} /></td>;
  const n = Object.keys(m.values || {}).length;
  return (<Fragment>
    <tr className={m.nodeId ? "cls-done" : ""}>
      <td><input type="checkbox" checked={on} onChange={onToggle} aria-label={t("Cocher")} /></td>
      {cell("kit", 7, "ltr")}{cell("firstName", 9)}{cell("familyName", 9)}{cell("nameLat", 14)}{cell("nameAr", 12)}
      <td><select value={v.country || ""} onChange={e => set("country", e.target.value)} aria-label={t("Pays")}><option value="">—</option>{countries.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}</select></td>
      {cell("region", 9)}
      <td>{v.placeId ? <span>📍 <bdi>{m.placeId === v.placeId ? m.placeName : v.place}</bdi> <button type="button" className="link-btn" onClick={() => setV(o => ({ ...o, placeId: null }))} aria-label={t("Délier de la Bibliothèque")}>✕</button></span>
        : <input value={v.place ?? ""} size={10} maxLength={120} dir="auto" onChange={e => set("place", e.target.value)} aria-label={t("Ville ou village")} />}</td>
      <td>{v.tribeId ? <span>🏕 <bdi>{m.tribeId === v.tribeId ? m.tribeName : v.tribe}</bdi> <button type="button" className="link-btn" onClick={() => setV(o => ({ ...o, tribeId: null }))} aria-label={t("Délier de la Bibliothèque")}>✕</button></span>
        : <input value={v.tribe ?? ""} size={10} maxLength={120} dir="auto" onChange={e => set("tribe", e.target.value)} aria-label={t("Tribu")} />}</td>
      {cell("haploDeclared", 9, "ltr")}
      <td><input className="str-branch" list="cls-branches" dir="ltr" value={branch} onChange={e => setBranch(e.target.value)} placeholder={t("À classer")} aria-label={t("Branche")} />
        {m.nodeId && m.assignSource && <small className="muted"><br />{t(SOURCES[m.assignSource] || m.assignSource)}</small>}</td>
      <td><button type="button" className="link-btn" aria-expanded={str} onClick={() => setStr(x => !x)}>{n}</button></td>
      <td className="cls-act">
        <button type="button" className="btn btn-primary btn-sm" disabled={busy || !dirty} onClick={save}>{t("Enregistrer")}</button>
        <button type="button" className="link-btn danger" disabled={busy} onClick={remove} aria-label={t("Supprimer")}>🗑</button>
        {error && <small className="error"><br />{error}</small>}
      </td>
    </tr>
    {str && <tr className="str-detail"><td /><td colSpan={13}><StrGrid member={{ id: m.id, branch: m.nodeId ? tree.byId.get(m.nodeId) : undefined }} canEdit tree={tree} slug={slug} onSaved={onSaved} /></td></tr>}
  </Fragment>);
}

const LABELS = {
  kit: "Code du kit", // i18n
  firstName: "Prénom", // i18n
  familyName: "Nom de famille", // i18n
  nameLat: "Nom (lettres latines)", // i18n
  nameAr: "Nom (arabe)", // i18n
  region: "Région", // i18n
  haploDeclared: "Haplogroupe déclaré", // i18n
};
