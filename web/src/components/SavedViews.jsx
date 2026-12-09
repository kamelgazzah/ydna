import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { applyStore } from "../lib/viewstate.js";
import { locale } from "../i18n/index.js";
import { HelpLink } from "./help/Help.jsx";
import { shareUrl } from "./ShareDialog.jsx";

// V0.8.0 — saved views (« Mes vues »). A member saves the display of a tree under a name, on the server (it follows
// him on any device), and opens it again later. Opening one replaces the remembered display of that tree
// (lib/viewstate.js applyStore) and mounts the page again (useViewRemount); /tree?view=<id> and /ysnp/<slug>?view=<id>
// (links of « Mon espace ») do the same. A saved view can also become a shared link (V0.6.14), never automatically.

const APPLIED = "smartdna:view-applied";
const BANNER = "smartdna.view.banner";        // sessionStorage: { kind, target, id, name, missing } of the view just opened
export const viewPath = (kind, target) => (kind === "phylo" ? `/ysnp/${encodeURIComponent(target)}` : `/tree?f=${encodeURIComponent(target)}`);

/** Fetch a saved view, write its display, go to its tree and mount the page again */
export async function openSavedView(id, navigate) {
  const v = await api(`/api/views/${encodeURIComponent(id)}`);
  applyStore(v.kind, v.target, v.state?.store);
  try { sessionStorage.setItem(BANNER, JSON.stringify({ kind: v.kind, target: v.target, id: v.id, name: v.name, missing: v.missing || 0 })); } catch { /* private mode */ }
  navigate(viewPath(v.kind, v.target), { replace: true });
  window.dispatchEvent(new Event(APPLIED));
  return v;
}

/**
 * For the tree pages: a number that changes when a saved view is opened (key of the page, so that it reads its
 * remembered display again), and « ready » = false while a ?view=<id> of the address is being opened.
 */
export function useViewRemount() {
  const [n, setN] = useState(0);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const asked = params.get("view");
  const [ready, setReady] = useState(!asked);
  const [error, setError] = useState("");
  useEffect(() => {
    const on = () => setN(x => x + 1);
    window.addEventListener(APPLIED, on);
    return () => window.removeEventListener(APPLIED, on);
  }, []);
  useEffect(() => {
    if (!asked) return;
    let live = true;
    setReady(false);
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

/** Name of the view just opened (until closed), with a warning if persons / branches were deleted since */
function Banner({ kind, target }) {
  const { t } = useTranslation();
  const [b, setB] = useState(() => { try { const x = JSON.parse(sessionStorage.getItem(BANNER) || "null"); return x?.kind === kind && x.target === target ? x : null; } catch { return null; } });
  if (!b) return null;
  const close = () => { sessionStorage.removeItem(BANNER); setB(null); };
  return (
    <span className="sv-banner" role="status">
      ★ {t("Vue")} « <bdi>{b.name}</bdi> »
      {b.missing > 0 && <span className="sv-missing"> · ⚠ {kind === "phylo" ? t("{{n}} branche(s) supprimée(s) depuis : ignorée(s)", { n: b.missing }) : t("{{n}} personne(s) supprimée(s) depuis : ignorée(s)", { n: b.missing })}</span>}
      <button type="button" className="link-btn" onClick={close} aria-label={t("Fermer")} title={t("Fermer")}>✕</button>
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
      <Banner key={`${kind}:${target}`} kind={kind} target={target} />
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
    try { await fn(); if (ok) setDone(ok); await load(); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const save = e => {
    e.preventDefault();
    if (!name.trim()) { setError(t("Donnez un nom à la vue")); return; }
    run(async () => { await api("/api/views", { method: "POST", body: { kind, target, name, note, state: getState() } }); setName(""); setNote(""); }, t("Vue enregistrée."));
  };
  const openView = v => run(async () => { await openSavedView(v.id, navigate); onClose(); });
  const update = v => { if (confirm(t("Remplacer la vue « {{name}} » par l’affichage actuel ?", { name: v.name }))) run(() => api(`/api/views/${v.id}`, { method: "PATCH", body: { state: getState() } }), t("Vue mise à jour.")); };
  const rename = e => { e.preventDefault(); run(async () => { await api(`/api/views/${edit.id}`, { method: "PATCH", body: { name: edit.name, note: edit.note } }); setEdit(null); }); };
  const remove = v => { if (confirm(t("Supprimer la vue « {{name}} » ?", { name: v.name }))) run(() => api(`/api/views/${v.id}`, { method: "DELETE" }), t("Vue supprimée.")); };
  const share = v => run(async () => {
    const full = await api(`/api/views/${v.id}`);
    const r = await api("/api/shares", { method: "POST", body: { kind, target, state: full.state, label: v.name } });
    const url = shareUrl(kind, r.id);
    let copied = false;
    try { await navigator.clipboard.writeText(url); copied = true; } catch { /* no clipboard: the field stays selectable */ }
    setLink({ id: v.id, url, copied });
  });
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
        <p className="muted small">{t("Une vue garde cet affichage (vue, partie de l’arbre, sélection, branches ouvertes, zoom, options) sous un nom, pour le rouvrir plus tard sur n’importe quel appareil. Vous seul voyez vos vues.")}</p>

        <form className="share-form sv-form" onSubmit={save}>
          <label className="small muted" htmlFor="sv-name">{t("Nom de la vue")}</label>
          <input id="sv-name" className="search" value={name} maxLength={80} onChange={e => setName(e.target.value)} placeholder={t("ex. Ma branche depuis l’arrière-grand-père")} disabled={full} />
          <input className="search sv-note" value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder={t("Note (facultatif)")} aria-label={t("Note (facultatif)")} disabled={full} />
          <button type="submit" className="btn btn-primary" disabled={busy || full}>{t("Enregistrer cette vue")}</button>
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
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => share(v)} disabled={busy} title={t("Créer un lien de partage en lecture seule depuis cette vue")}>{t("Lien de partage")}</button>
                        <button type="button" className="btn btn-ghost btn-sm danger" onClick={() => remove(v)} disabled={busy}>{t("Supprimer")}</button>
                      </span>
                      {link?.id === v.id && (
                        <div className="share-result sv-link">
                          <input className="search" readOnly value={link.url} onFocus={e => e.target.select()} dir="ltr" aria-label={t("Lien de partage")} />
                          <span className="success small">{link.copied ? t("Lien copié : collez-le dans un message.") : t("Lien créé.")}</span>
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

