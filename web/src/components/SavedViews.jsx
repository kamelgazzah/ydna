import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { applyStore, treeEntries } from "../lib/viewstate.js";
import { locale } from "../i18n/index.js";
import { HelpLink } from "./help/Help.jsx";
import { shareUrl } from "./ShareDialog.jsx";

// V0.8.0 — saved views (« Mes vues »). A member saves the display of a tree under a name, on the server (it follows
// him on any device), and opens it again later. Opening one replaces the remembered display of that tree
// (lib/viewstate.js applyStore) and mounts the page again (useViewRemount); /tree?view=<id> and /ysnp/<slug>?view=<id>
// (links of « Mon espace ») do the same. A saved view can also become a shared link (V0.6.14), never automatically.

const APPLIED = "smartdna:view-applied";      // event: a view was opened or closed (the tree page mounts again)
const CURRENT = "smartdna:view-current";      // event: the open view changed (saved under another name, renamed, deleted)
// V0.8.1 — the views open in this browser tab, one per tree: sessionStorage { "<kind>:<target>": { id, name, mine,
// author, missing, base } } (base: signature of the display when it was opened or last saved, for « modifiée »).
// A refresh of the page stays in the view, with its unsaved changes (the display itself is remembered as usual).
const OPEN = "smartdna.view.open";
// display of the tree before a view was opened (localStorage), given back by « Fermer la vue »
const BEFORE = "smartdna.view.before.";
const readOpen = () => { try { return JSON.parse(sessionStorage.getItem(OPEN) || "{}") || {}; } catch { return {}; } };
function getCurrent(kind, target) { const v = readOpen()[`${kind}:${target}`]; return v ? { kind, target, ...v } : null; }
function setCurrent(kind, target, v) {
  const all = readOpen(), k = `${kind}:${target}`;
  if (v) { const { kind: _k, target: _t, ...rest } = v; all[k] = rest; } else delete all[k];
  try { sessionStorage.setItem(OPEN, JSON.stringify(all)); } catch { /* private mode */ }
  window.dispatchEvent(new Event(CURRENT));
}
const isOpenId = id => Object.values(readOpen()).some(v => v.id === id);
// signature of a display, to tell whether it changed since the view was opened or saved (scroll positions ignored)
const sig = state => JSON.stringify(Object.entries(state?.store || {}).filter(([k]) => !k.startsWith("tree.public.scroll.")).sort(([a], [b]) => (a < b ? -1 : 1)));
// names compared as the server does: spaces folded, case ignored
const norm = s => String(s || "").replace(/\s+/g, " ").trim().toLowerCase();
// V0.8.29 — versions of a view: « nom v2 », « nom v3 »… (a final « vN » of the name is dropped first; first free number)
export function nextVersionName(names, name) {
  const base = String(name || "").replace(/\s+/g, " ").trim().replace(/\s+v\d+$/i, "") || "Vue";
  const taken = new Set(names.map(norm));
  let i = 2;
  while (taken.has(norm(`${base} v${i}`))) i += 1;
  const sfx = ` v${i}`;
  return base.slice(0, 80 - sfx.length) + sfx;
}
// V0.8.29 — automatic saving of the open view: « same » (changes saved in the view) or « new » (first change → a new version)
const MODE = "smartdna.view.autosave";
const readMode = () => { try { return localStorage.getItem(MODE) === "new" ? "new" : "same"; } catch { return "same"; } };
const QUIET = 3000;                    // ms without a new change before saving
export const viewPath = (kind, target) => (kind === "phylo" ? `/ysnp/${encodeURIComponent(target)}` : `/tree?f=${encodeURIComponent(target)}`);
/** The unique address of a view (it can be shared with members allowed to see that tree) */
export const viewUrl = (kind, target, id) => `${viewPath(kind, target)}${kind === "phylo" ? "?" : "&"}view=${encodeURIComponent(id)}`;

/** Fetch a saved view, keep the display used until now (first view opened on that tree), write the view's display, go to its address */
export async function openSavedView(id, navigate) {
  const v = await api(`/api/views/${encodeURIComponent(id)}`);
  if (!getCurrent(v.kind, v.target)) {
    try { localStorage.setItem(BEFORE + `${v.kind}:${v.target}`, JSON.stringify(treeEntries(v.kind, v.target))); } catch { /* full */ }
  }
  applyStore(v.kind, v.target, v.state?.store);
  setCurrent(v.kind, v.target, { id: v.id, name: v.name, mine: v.mine !== false, author: v.author || null, missing: v.missing || 0, base: null });
  navigate(viewUrl(v.kind, v.target, v.id), { replace: true });
  window.dispatchEvent(new Event(APPLIED));
  return v;
}

/** « Fermer la vue »: the tree is shown again as it was before the view was opened */
export function closeView(kind, target, navigate) {
  const k = `${kind}:${target}`;
  let before = null;
  try { before = JSON.parse(localStorage.getItem(BEFORE + k) || "null"); } catch { /* ignore */ }
  applyStore(kind, target, before || {});
  localStorage.removeItem(BEFORE + k);
  setCurrent(kind, target, null);
  navigate(viewPath(kind, target), { replace: true });
  window.dispatchEvent(new Event(APPLIED));
}

// a page loaded from its address (typed, pasted, a link from outside), not refreshed: its ?view= is opened again
let loadedByLink = (() => { try { return performance.getEntriesByType("navigation")[0]?.type === "navigate"; } catch { return false; } })();
const keepOpen = asked => { const link = loadedByLink; loadedByLink = false; return !asked || (isOpenId(asked) && !link); };

/**
 * For the tree pages: a number that changes when a view is opened or closed (key of the page, so that it reads its
 * remembered display again), and « ready » = false while a ?view=<id> of the address is being opened. The address of
 * a view already open in this tab (a refresh, a move inside the app) is not opened
 * again: its unsaved changes stay.
 */
export function useViewRemount() {
  const [n, setN] = useState(0);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const asked = params.get("view");
  const [keep] = useState(() => keepOpen(asked));
  const [ready, setReady] = useState(keep);
  const [error, setError] = useState("");
  const first = useRef(true);
  useEffect(() => {
    const on = () => setN(x => x + 1);
    window.addEventListener(APPLIED, on);
    return () => window.removeEventListener(APPLIED, on);
  }, []);
  useEffect(() => {
    if (!asked || (isOpenId(asked) && (keep || !first.current))) { first.current = false; setReady(true); return; }
    first.current = false;
    let live = true;
    setReady(false); setError("");
    openSavedView(asked, navigate).catch(e => {
      if (!live) return;
      setError(e.message);
      const p = new URLSearchParams(location.search); p.delete("view");
      navigate(`${location.pathname}${p.size ? `?${p}` : ""}`, { replace: true });
    }).finally(() => live && setReady(true));
    return () => { live = false; };
  }, [asked]);   // eslint-disable-line react-hooks/exhaustive-deps
  return { n, ready, error };
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

/** The open view: its name (and author when it is someone else's), « modifiée », copy its address, close it */
function Banner({ kind, target, getState }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [b, setB] = useState(() => getCurrent(kind, target));
  const [modified, setModified] = useState(false);
  const [copied, setCopied] = useState(false);
  const gs = useRef(getState);
  gs.current = getState;
  useEffect(() => {
    const on = () => setB(getCurrent(kind, target));
    window.addEventListener(CURRENT, on);
    return () => window.removeEventListener(CURRENT, on);
  }, [kind, target]);
  // V0.8.29 — « Même version | Nouvelle version » and the state of the automatic saving
  const [mode, setModeState] = useState(readMode);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  // choosing a mode starts again: with « Nouvelle version », the next change makes a version even of a view just created
  const setMode = m => {
    setModeState(m); modeRef.current = m;
    try { localStorage.setItem(MODE, m); } catch { /* private mode */ }
    const c = getCurrent(kind, target);
    if (c?.fresh) setCurrent(kind, target, { ...c, fresh: false });
  };
  const [status, setStatus] = useState(null);        // null | { k: "saving" | "saved" | "version" | "error", name?, msg? }
  const busy = useRef(false);
  const seen = useRef({ s: null, at: 0 });           // last signature seen and when it changed
  // save the display now: in the open view (same version, or a version created in this tab), or as a new version
  const saveNow = async (copy = false) => {
    const c = getCurrent(kind, target);
    if (!c?.id || busy.current) return false;
    const state = gs.current(), s = sig(state);
    busy.current = true; setStatus({ k: "saving" });
    try {
      if (c.mine && !copy && (modeRef.current === "same" || c.fresh)) {
        await api(`/api/views/${c.id}`, { method: "PATCH", body: { state } });
        setCurrent(kind, target, { ...getCurrent(kind, target), base: s });
        setStatus({ k: "saved" });
      } else {
        const list = (await api(`/api/views?kind=${kind}&target=${encodeURIComponent(target)}`)).views || [];
        const name = nextVersionName(list.map(v => v.name), c.name);
        const r = await api("/api/views", { method: "POST", body: { kind, target, name, state } });
        setCurrent(kind, target, { id: r.id, name, mine: true, author: null, missing: 0, base: s, fresh: true });
        setStatus({ k: "version", name });
      }
      return true;
    } catch (e) {
      setStatus({ k: "error", msg: e.message });
      return false;
    } finally { busy.current = false; }
  };
  const saveRef = useRef(saveNow);
  saveRef.current = saveNow;
  // the display compared with the one the view was opened with (or last saved); one's own view is saved after a pause
  useEffect(() => {
    if (!b?.id) { setModified(false); return; }
    seen.current = { s: null, at: 0 };
    const tick = () => {
      const c = getCurrent(kind, target);
      if (!c) return;
      const s = sig(gs.current());
      if (c.base == null) { setCurrent(kind, target, { ...c, base: s }); return; }
      const changed = s !== c.base;
      setModified(changed);
      if (s !== seen.current.s) seen.current = { s, at: Date.now() };
      if (changed && c.mine && !busy.current && Date.now() - seen.current.at >= QUIET) saveRef.current();
    };
    const first = setTimeout(tick, 1200), every = setInterval(tick, 1000);
    return () => { clearTimeout(first); clearInterval(every); };
  }, [b?.id, b?.base, kind, target]);
  useEffect(() => {                                  // « ✓ enregistrée » fades after a while
    if (status?.k !== "saved" && status?.k !== "version") return;
    const id = setTimeout(() => setStatus(null), status.k === "version" ? 6000 : 2500);
    return () => clearTimeout(id);
  }, [status]);
  // the address shows the open view (a refresh, a link to the tree without it, stays in the view)
  const [params] = useSearchParams();
  useEffect(() => {
    if (b?.id && params.get("view") !== b.id) navigate(viewUrl(kind, target, b.id), { replace: true });
  }, [b?.id, params, kind, target]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!b) return null;
  const close = async () => {
    // one's own view: the last changes are saved first (as set: same or new version); asked only if that fails
    const c = getCurrent(kind, target);
    const changed = modified || (c?.base != null && sig(gs.current()) !== c.base);   // a change of the last second too
    const ok = !changed || (b.mine && await saveNow());
    if (!ok && !confirm(t("La vue « {{name}} » a des modifications non enregistrées. La fermer quand même ?", { name: b.name }))) return;
    closeView(kind, target, navigate);
  };
  const copy = async () => { if (await copyText(location.origin + viewUrl(kind, target, b.id))) { setCopied(true); setTimeout(() => setCopied(false), 2000); } };
  return (
    <span className="sv-banner" role="status">
      ★ {t("Vue")} « <bdi>{b.name}</bdi> »
      {!b.mine && b.author && <span className="muted"> · {t("de {{name}}", { name: b.author })}</span>}
      {b.mine && (
        <span className="seg sv-mode" role="group" aria-label={t("Enregistrement automatique des changements")} title={t("Enregistrement automatique des changements")}>
          <button type="button" className={mode === "same" ? "seg-btn active" : "seg-btn"} aria-pressed={mode === "same"} onClick={() => setMode("same")} title={t("Les changements sont enregistrés dans cette vue")}>{t("Même version")}</button>
          <button type="button" className={mode === "new" ? "seg-btn active" : "seg-btn"} aria-pressed={mode === "new"} onClick={() => setMode("new")} title={t("Le premier changement crée une nouvelle version (v2, v3…) ; la vue d’origine reste intacte")}>{t("Nouvelle version")}</button>
        </span>
      )}
      {status?.k === "saving" && <span className="muted sv-status"> · {t("enregistrement…")}</span>}
      {status?.k === "saved" && <span className="success sv-status"> · ✓ {t("enregistrée")}</span>}
      {status?.k === "version" && <span className="success sv-status"> · ✓ {t("nouvelle version « {{name}} »", { name: status.name })}</span>}
      {status?.k === "error" && <span className="error sv-status"> · ⚠ {t("non enregistrée : {{msg}}", { msg: status.msg })}</span>}
      {modified && !b.mine && <span className="sv-mod"> · {t("modifiée (non enregistrée)")}</span>}
      {!b.mine && <button type="button" className="link-btn sv-keep" onClick={() => saveNow(true)} title={t("Enregistrer une copie de cette vue dans vos vues (v2, v3…)")}>{t("Enregistrer une copie")}</button>}
      {b.missing > 0 && <span className="sv-missing"> · ⚠ {kind === "phylo" ? t("{{n}} branche(s) supprimée(s) depuis : ignorée(s)", { n: b.missing }) : t("{{n}} personne(s) supprimée(s) depuis : ignorée(s)", { n: b.missing })}</span>}
      <button type="button" className="link-btn sv-copy" onClick={copy} title={t("Copier le lien de cette vue")} aria-label={t("Copier le lien de cette vue")}>{copied ? "✓" : "🔗"}</button>
      <button type="button" className="link-btn sv-close" onClick={close} aria-label={t("Fermer la vue")} title={t("Fermer la vue : revenir à l’affichage d’avant")}>✕</button>
    </span>
  );
}

/** Toolbar button « ☆ Vues » and its dialog; getState() returns the display to save ({ store }) */
export default function SavedViewsButton({ kind, target, getState, defaultName }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm sv-btn" onClick={() => setOpen(true)} aria-haspopup="dialog" title={t("Enregistrer cet affichage ou rouvrir une de vos vues")}>
        ☆<span className="btn-label"> {t("Vues")}</span>
      </button>
      <Banner key={`${kind}:${target}`} kind={kind} target={target} getState={getState} />
      {open && <SavedViewsDialog kind={kind} target={target} getState={getState} defaultName={defaultName} onClose={() => setOpen(false)} />}
    </>
  );
}

function SavedViewsDialog({ kind, target, getState, defaultName, onClose }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [list, setList] = useState(null);
  const [max, setMax] = useState(50);
  const [name, setName] = useState(defaultName || "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [edit, setEdit] = useState(null);         // { id, name, note }
  const [link, setLink] = useState(null);         // { id, url, copied }
  const box = useRef(null);

  const load = () => api(`/api/views?kind=${kind}&target=${encodeURIComponent(target)}`).then(d => { setList(d.views); setMax(d.max); }).catch(e => { setList([]); setError(e.message); });
  useEffect(() => { load(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = e => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", onKey, true);
    box.current?.querySelector("input")?.focus();
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const run = async (fn, ok) => {
    setBusy(true); setError(""); setDone("");
    let good = false;
    try { await fn(); if (ok) setDone(ok); good = true; await load(); } catch (e) { setError(e.message); }
    setBusy(false);
    return good;
  };
  // V0.8.1: the view open on this tree (still existing), and a view of this tree that already has the name typed
  const cur = getCurrent(kind, target);
  const current = cur && (list?.find(v => v.id === cur.id) || (!cur.mine ? cur : null));   // someone else's view: not in my list
  const existing = list?.find(v => norm(v.name) === norm(name)) || null;
  const nameRef = useRef(null);
  const confirmReplace = v => confirm(t("Remplacer la vue « {{name}} » par l’affichage actuel ?", { name: v.name }));
  const replace = (v, extra = {}) => run(async () => {
    await api(`/api/views/${v.id}`, { method: "PATCH", body: { state: getState(), ...extra } });
    setCurrent(kind, target, { ...getCurrent(kind, target), id: v.id, name: v.name, mine: true, author: null, missing: 0, base: sig(getState()) });
  }, t("Vue mise à jour."));
  const save = e => {
    e.preventDefault();
    setDone(""); setError("");          // a refused confirmation must not leave the previous message
    if (!name.trim()) { setError(t("Donnez un nom à la vue")); return; }
    if (existing) {                     // same name: replace the existing view (never a second one), after confirmation
      if (confirmReplace(existing)) replace(existing, note.trim() ? { note } : {}).then(good => { if (good) { setName(""); setNote(""); } });
      return;
    }
    run(async () => {
      const r = await api("/api/views", { method: "POST", body: { kind, target, name, note, state: getState() } });
      // the view saved is now the open one (the display before it is kept for « Fermer la vue » if no view was open)
      if (!getCurrent(kind, target)) { try { localStorage.setItem(BEFORE + `${kind}:${target}`, JSON.stringify(treeEntries(kind, target))); } catch { /* full */ } }
      setCurrent(kind, target, { id: r.id, name: name.replace(/\s+/g, " ").trim(), mine: true, author: null, missing: 0, base: sig(getState()), fresh: true });
      setName(""); setNote("");
    }, t("Vue enregistrée."));
  };
  // « Enregistrer sous un autre nom »: a free name proposed (« nom v2 », V0.8.29), the field ready to be changed
  const saveAs = () => {
    setName(nextVersionName(list.map(v => v.name), current.name)); setDone(""); setError("");
    setTimeout(() => { nameRef.current?.focus(); nameRef.current?.select(); }, 0);
  };
  const openView = v => run(async () => { await openSavedView(v.id, navigate); onClose(); });
  const update = v => { if (confirmReplace(v)) replace(v); };
  const rename = e => {
    e.preventDefault();
    run(async () => {
      await api(`/api/views/${edit.id}`, { method: "PATCH", body: { name: edit.name, note: edit.note } });
      if (cur?.id === edit.id) setCurrent(kind, target, { ...cur, name: edit.name.replace(/\s+/g, " ").trim() });
      setEdit(null);
    });
  };
  const remove = v => {
    if (!confirm(t("Supprimer la vue « {{name}} » ?", { name: v.name }))) return;
    run(async () => { await api(`/api/views/${v.id}`, { method: "DELETE" }); if (cur?.id === v.id) closeView(kind, target, navigate); }, t("Vue supprimée."));
  };
  const share = v => run(async () => {
    const full = await api(`/api/views/${v.id}`);
    const r = await api("/api/shares", { method: "POST", body: { kind, target, state: full.state, label: v.name } });
    const url = shareUrl(kind, r.id);
    let copied = false;
    try { await navigator.clipboard.writeText(url); copied = true; } catch { /* no clipboard: the field stays selectable */ }
    setLink({ id: v.id, url, copied });
  });
  // the address of the view itself: opened by the members who have access to this tree (signed in)
  const copyLink = async v => {
    const url = location.origin + viewUrl(kind, target, v.id);
    setLink({ id: v.id, url, copied: await copyText(url), member: true });
  };
  const date = d => new Date(d).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
  const full = list && list.length >= max;

  return (
    <>
      <div className="help-backdrop" onClick={onClose} />
      <div className="share-dialog sv-dialog card" role="dialog" aria-modal="true" aria-label={t("Mes vues")} ref={box}>
        <div className="share-head">
          <h2>☆ {t("Mes vues")}<HelpLink topic="vues" section={0} /></h2>
          <button type="button" className="help-close" onClick={onClose} aria-label={t("Fermer")}>✕</button>
        </div>
        <p className="muted small">{t("Une vue garde cet affichage (vue, partie de l’arbre, sélection, branches ouvertes, zoom, options) sous un nom, pour le rouvrir plus tard sur n’importe quel appareil. Vous seul voyez la liste de vos vues ; le lien d’une vue s’ouvre pour les membres qui ont accès à cet arbre.")}</p>

        {current && (
          <div className="sv-current" role="group" aria-label={t("Vue ouverte")}>
            <p>★ {t("Vue ouverte")} : « <bdi><strong>{current.name}</strong></bdi> »{!cur.mine && cur.author && <span className="muted"> · {t("Vue de {{name}}", { name: cur.author })}</span>}</p>
            {cur.mine && <button type="button" className="btn btn-primary btn-sm" onClick={() => update(current)} disabled={busy}>{t("Enregistrer les modifications")}</button>}
            <button type="button" className="btn btn-ghost btn-sm" onClick={saveAs} disabled={busy || full}>{t("Enregistrer sous un autre nom")}</button>
          </div>
        )}
        <form className="share-form sv-form" onSubmit={save}>
          <label className="small muted" htmlFor="sv-name">{t("Nom de la vue")}</label>
          <input id="sv-name" ref={nameRef} className="search" value={name} maxLength={80} onChange={e => setName(e.target.value)} placeholder={t("ex. Ma branche depuis l’arrière-grand-père")} disabled={full && !existing} />
          <input className="search sv-note" value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder={t("Note (facultatif)")} aria-label={t("Note (facultatif)")} disabled={full && !existing} />
          {existing && <p className="muted small sv-exists">{t("Une vue porte déjà ce nom : elle sera remplacée par l’affichage actuel (après confirmation).")}</p>}
          <button type="submit" className="btn btn-primary" disabled={busy || (full && !existing)}>
            {existing ? t("Remplacer « {{name}} »", { name: existing.name }) : t("Enregistrer cette vue")}</button>
        </form>
        {full && <p className="muted small">{t("{{n}} vues au plus par arbre : supprimez-en une pour en enregistrer une autre.", { n: max })}</p>}
        {done && <p className="success small" role="status">{done}</p>}
        {error && <p className="error small">{error}</p>}

        {list === null ? <p className="muted small">{t("Chargement…")}</p> : list.length === 0 ? <p className="muted small">{t("Aucune vue enregistrée pour cet arbre.")}</p> : (
          <>
            <h3 className="share-h3">{t("Vues de cet arbre")} <span className="muted small">{list.length} / {max}</span></h3>
            <ul className="share-list sv-list">
              {list.map(v => (
                <li key={v.id}>
                  {edit?.id === v.id ? (
                    <form className="sv-edit" onSubmit={rename}>
                      <input className="search" value={edit.name} maxLength={80} onChange={e => setEdit({ ...edit, name: e.target.value })} aria-label={t("Nom de la vue")} autoFocus />
                      <input className="search" value={edit.note || ""} maxLength={300} onChange={e => setEdit({ ...edit, note: e.target.value })} placeholder={t("Note (facultatif)")} aria-label={t("Note (facultatif)")} />
                      <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !edit.name.trim()}>{t("Enregistrer")}</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEdit(null)}>{t("Annuler")}</button>
                    </form>
                  ) : (
                    <>
                      <div>
                        <strong><bdi>{v.name}</bdi></strong>
                        {v.note && <span className="small" dir="auto">{v.note}</span>}
                        <span className="muted small">{t("mise à jour le {{d}}", { d: date(v.updatedAt) })}</span>
                      </div>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => openView(v)} disabled={busy}>{t("Ouvrir")}</button>
                      <span className="sv-actions">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEdit({ id: v.id, name: v.name, note: v.note || "" })} disabled={busy}>{t("Renommer")}</button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => update(v)} disabled={busy} title={t("Remplacer par l’affichage actuel")}>{t("Mettre à jour")}</button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyLink(v)} disabled={busy} title={t("Copier le lien de cette vue")}>{link?.id === v.id && link.member ? "✓ " : ""}{t("Copier le lien")}</button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => share(v)} disabled={busy} title={t("Créer un lien de partage en lecture seule depuis cette vue")}>{t("Lien de partage")}</button>
                        <button type="button" className="btn btn-ghost btn-sm danger" onClick={() => remove(v)} disabled={busy}>{t("Supprimer")}</button>
                      </span>
                      {link?.id === v.id && (
                        <div className="share-result sv-link">
                          <input className="search" readOnly value={link.url} onFocus={e => e.target.select()} dir="ltr" aria-label={t("Lien de partage")} />
                          <span className="success small">{link.copied ? t("Lien copié : collez-le dans un message.") : t("Lien créé.")}{link.member && <> {t("Ouvert par les membres qui ont accès à cet arbre.")}</>}</span>
                        </div>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}

