import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { authClient } from "../lib/auth-client.js";
import { locale } from "../i18n/index.js";
import { HelpLink } from "./help/Help.jsx";

// V0.6.14 — « Partager cet affichage »: saves the exact display of a tree (getState()) on the server and gives a short
// link. Whoever opens it must be signed in and allowed to see the tree; he sees that display read-only.
// The dialog also lists the links already made for this tree (copy, delete). Links do not expire.
// Only the admin can make a link PUBLIC: anybody then opens it without an account (no menu) and can comment;
// comments are published once the link's author or the admin approved them.
export const shareUrl = (kind, id) => `${location.origin}/${kind === "phylo" ? "ysnp" : "tree"}/s/${id}`;

const CONFIRM_NAMES = "Je confirme pouvoir rendre publics les noms affichés (les personnes masquées aux membres restent masquées).";

export default function ShareButton({ kind, target, getState, defaultLabel }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm share-btn" onClick={() => setOpen(true)} title={t("Partager cet affichage (lien en lecture seule)")}>
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="18" cy="5" r="2.6" /><circle cx="6" cy="12" r="2.6" /><circle cx="18" cy="19" r="2.6" /><path d="M8.3 10.8l7.4-4.3M8.3 13.2l7.4 4.3" />
        </svg>
        <span className="btn-label"> {t("Partager")}</span>
      </button>
      {open && <ShareDialog kind={kind} target={target} getState={getState} defaultLabel={defaultLabel} onClose={() => setOpen(false)} />}
    </>
  );
}

function ShareDialog({ kind, target, getState, defaultLabel, onClose }) {
  const { t } = useTranslation();
  const { data: session } = authClient.useSession();
  const admin = session?.user?.role === "admin";
  const [label, setLabel] = useState(defaultLabel || "");
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [list, setList] = useState(null);
  const [makePublic, setMakePublic] = useState(false);
  const [confirmNames, setConfirmNames] = useState(false);
  const box = useRef(null);

  const load = () => api(`/api/shares?kind=${kind}&target=${encodeURIComponent(target)}`).then(d => setList(d.shares)).catch(() => setList([]));
  useEffect(() => { load(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = e => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    box.current?.querySelector("input")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const needConfirm = kind === "tree";
  const create = async () => {
    setBusy(true); setError("");
    try {
      const r = await api("/api/shares", { method: "POST", body: { kind, target, state: getState(), label } });
      if (admin && makePublic) await api(`/api/shares/${r.id}`, { method: "PATCH", body: { public: true, confirm: confirmNames } });
      const url = shareUrl(kind, r.id);
      setLink(url);
      copy(url, r.id);
      load();
    } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const copy = async (url, id) => {
    try { await navigator.clipboard.writeText(url); setCopied(id); setTimeout(() => setCopied(""), 2000); }
    catch { /* no clipboard (http): the field stays selectable */ }
  };
  const remove = async id => {
    if (!confirm(t("Supprimer ce lien ? Les personnes qui l’ont reçu ne pourront plus l’ouvrir."))) return;
    try { await api(`/api/shares/${id}`, { method: "DELETE" }); if (link?.endsWith(id)) setLink(null); load(); } catch (e) { setError(e.message); }
  };
  const setPublic = async (s, pub) => {
    if (pub && s.kind === "tree" && !confirm(t(CONFIRM_NAMES))) return;
    if (!pub && !confirm(t("Rendre ce lien privé ? Les visiteurs sans compte ne pourront plus l’ouvrir ; les commentaires sont conservés."))) return;
    setError("");
    try { await api(`/api/shares/${s.id}`, { method: "PATCH", body: { public: pub, confirm: true } }); load(); } catch (e) { setError(e.message); }
  };
  const date = d => new Date(d).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });

  return (
    <>
      <div className="help-backdrop" onClick={onClose} />
      <div className="share-dialog card" role="dialog" aria-modal="true" aria-label={t("Partager cet affichage")} ref={box}>
        <div className="share-head">
          <h2>{t("Partager cet affichage")}<HelpLink topic="partager" section={0} /></h2>
          <button type="button" className="help-close" onClick={onClose} aria-label={t("Fermer")}>✕</button>
        </div>
        <p className="muted small">{t("Le lien ouvre exactement cet affichage (vue, personne ou branche sélectionnée, partie de l’arbre, branches ouvertes, zoom et position), en lecture seule. Seules les personnes connectées et autorisées à voir cet arbre peuvent l’ouvrir. Le lien n’expire pas ; vous pouvez le supprimer.")}</p>

        {!link ? (
          <div className="share-form">
            <label className="small muted" htmlFor="share-label">{t("Titre (facultatif)")}</label>
            <input id="share-label" className="search" value={label} maxLength={120} onChange={e => setLabel(e.target.value)} placeholder={t("ex. Branche de mon arrière-grand-père")} />
            {admin && (
              <div className="share-public">
                <label className="check small"><input type="checkbox" checked={makePublic} onChange={e => setMakePublic(e.target.checked)} /> 🌐 {t("Lien public : visible sans compte, sans le menu, avec commentaires modérés")}</label>
                {makePublic && needConfirm && (
                  <label className="check small share-confirm"><input type="checkbox" checked={confirmNames} onChange={e => setConfirmNames(e.target.checked)} /> {t(CONFIRM_NAMES)}</label>
                )}
              </div>
            )}
            <button type="button" className="btn btn-primary" onClick={create} disabled={busy || (admin && makePublic && needConfirm && !confirmNames)}>
              {busy ? t("Création…") : t("Créer le lien")}</button>
          </div>
        ) : (
          <div className="share-result">
            <input className="search" readOnly value={link} onFocus={e => e.target.select()} dir="ltr" aria-label={t("Lien de partage")} />
            <button type="button" className="btn btn-primary" onClick={() => copy(link, "new")}>{copied ? "✓ " + t("Copié") : t("Copier")}</button>
          </div>
        )}
        {link && <p className="success small">{copied ? t("Lien copié : collez-le dans un message.") : t("Lien créé.")}</p>}
        {error && <p className="error small">{error}</p>}

        {list?.length > 0 && (
          <>
            <h3 className="share-h3">{t("Liens déjà créés pour cet arbre")}</h3>
            <ul className="share-list">
              {list.map(s => (
                <li key={s.id}>
                  <div>
                    <strong>{s.label || t("Sans titre")}</strong>
                    {s.public && <span className="badge-public" title={t("Lien public : visible sans compte")}>🌐 {t("Public")}</span>}
                    {s.revokedAt && <span className="badge-revoked">⛔ {t("Annulé")}</span>}
                    {s.pending > 0 && <a className="badge-pending" href={shareUrl(s.kind, s.id) + "#comments"}>{t("{{n}} commentaire(s) à valider", { n: s.pending })}</a>}
                    <span className="muted small">{date(s.at)}{!s.mine && s.by ? ` · ${s.by}` : ""} · {t("ouvert {{n}} fois", { n: s.opened })}</span>
                  </div>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => copy(shareUrl(s.kind, s.id), s.id)}>{copied === s.id ? "✓ " + t("Copié") : t("Copier")}</button>
                  <a className="btn btn-ghost btn-sm" href={shareUrl(s.kind, s.id)}>{t("Ouvrir")}</a>
                  {admin && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPublic(s, !s.public)}>{s.public ? t("Rendre privé") : t("Rendre public")}</button>}
                  <button type="button" className="btn btn-ghost btn-sm danger" onClick={() => remove(s.id)}>{t("Supprimer")}</button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}

/** Banner at the top of a tree opened from a shared link (onLeave: null for a visitor without an account).
 *  onExport(format): image of the shared display (PNG or SVG), for anybody who opened the link. */
export function SharedBanner({ share, onLeave, onExport }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const doExport = format => { setBusy(true); Promise.resolve(onExport(format)).finally(() => setTimeout(() => setBusy(false), 800)); };
  const date = new Date(share.at).toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" });
  return (
    <div className="shared-banner" role="status">
      <span className="shared-ico" aria-hidden="true">{share.public ? "🌐" : "🔗"}</span>
      <span>
        <strong>{share.label || t("Affichage partagé")}</strong>
        <span className="muted small"> · {t("partagé par {{name}} le {{date}}", { name: share.by || "—", date })} · {t("lecture seule")}{share.public ? ` · ${t("Public")}` : ""}</span>
      </span>
      {onExport && (
        <span className="shared-export" role="group" aria-label={t("Exporter cet affichage")}>
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => doExport("png")} title={t("Image de l’affichage partagé (toutes les branches ouvertes)")}>⤓ {t("Exporter PNG")}</button>
          <button type="button" className="btn btn-ghost btn-sm hide-mobile" disabled={busy} onClick={() => doExport("svg")}>⤓ {t("Exporter SVG (impression)")}</button>
        </span>
      )}
      {onLeave && <button type="button" className="btn btn-ghost btn-sm" onClick={onLeave}>{t("Quitter l’affichage partagé")}</button>}
    </div>
  );
}
