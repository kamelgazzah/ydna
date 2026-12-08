import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { authClient } from "../lib/auth-client.js";
import { locale } from "../i18n/index.js";

// V0.6.14 — comments under a PUBLIC shared link. Anybody (with or without an account) can write one; it is published
// only once the link's author or the admin approved it, then everybody opening the link sees it.
// The author of the link and the admin also get the moderation list (all statuses) here.
export default function ShareComments({ share }) {
  const { t } = useTranslation();
  const { data: session } = authClient.useSession();
  const user = session?.user;
  const [list, setList] = useState(null);
  const [mod, setMod] = useState(null);
  const [form, setForm] = useState({ name: "", email: "", body: "", website: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const ref = useRef(null);

  const loadPublic = () => share.public
    ? api(`/api/public/shares/${share.id}/comments`).then(d => setList(d.comments)).catch(() => setList([]))
    : setList([]);
  const loadMod = () => share.moderator && api(`/api/shares/${share.id}/comments`).then(d => setMod(d.comments)).catch(() => setMod([]));
  useEffect(() => { loadPublic(); loadMod(); }, [share.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (location.hash === "#comments") setTimeout(() => ref.current?.scrollIntoView({ behavior: "smooth" }), 600); }, []);

  const send = async e => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      await api(`/api/public/shares/${share.id}/comments`, { method: "POST", body: form });
      setForm(f => ({ ...f, body: "" }));
      setMsg({ ok: true, text: t("Merci : votre commentaire sera publié après validation.") });
      loadMod();
    } catch (err) { setMsg({ ok: false, text: err.message }); }
    setBusy(false);
  };
  const review = async (c, status) => {
    try {
      await (status === "delete"
        ? api(`/api/shares/${share.id}/comments/${c.id}`, { method: "DELETE" })
        : api(`/api/shares/${share.id}/comments/${c.id}`, { method: "PATCH", body: { status } }));
      loadMod(); loadPublic();
    } catch (err) { setMsg({ ok: false, text: err.message }); }
  };
  const date = d => new Date(d).toLocaleString(locale(), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const STATUS = { pending: t("À valider"), approved: t("Publié"), rejected: t("Refusé") };
  const pending = (mod || []).filter(c => c.status === "pending").length;

  if (!share.public && !share.moderator) return null;
  return (
    <section className="container share-comments" id="comments" ref={ref}>
      <h2>{t("Commentaires")}{list?.length ? <span className="muted"> ({list.length})</span> : null}</h2>

      {share.moderator && mod && mod.length > 0 && (
        <div className="card comment-mod">
          <h3>{t("Modération")} {pending > 0 && <span className="badge-pending">{t("{{n}} commentaire(s) à valider", { n: pending })}</span>}</h3>
          <p className="muted small">{t("Visible seulement par l’auteur du lien et l’administrateur. Un commentaire n’est publié qu’après validation.")}</p>
          <ul className="comment-list">
            {mod.map(c => (
              <li key={c.id} className={"comment st-" + c.status}>
                <div className="comment-head">
                  <strong><bdi>{c.name}</bdi></strong>{c.member && <span className="muted small"> · {t("membre")}</span>}
                  {c.email && <span className="muted small" dir="ltr"> · {c.email}</span>}
                  <span className="muted small"> · {date(c.at)}</span>
                  <span className={"comment-status st-" + c.status}>{STATUS[c.status]}</span>
                </div>
                <p className="comment-body"><bdi>{c.body}</bdi></p>
                <div className="actions">
                  {c.status !== "approved" && <button type="button" className="btn btn-primary btn-sm" onClick={() => review(c, "approved")}>{t("Publier")}</button>}
                  {c.status !== "rejected" && <button type="button" className="btn btn-ghost btn-sm" onClick={() => review(c, "rejected")}>{t("Refuser")}</button>}
                  <button type="button" className="btn btn-ghost btn-sm danger" onClick={() => confirm(t("Supprimer ce commentaire ?")) && review(c, "delete")}>{t("Supprimer")}</button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {share.public && (
        <>
          {list?.length > 0
            ? <ul className="comment-list">
                {list.map(c => (
                  <li key={c.id} className="comment card">
                    <div className="comment-head"><strong><bdi>{c.name}</bdi></strong><span className="muted small"> · {date(c.at)}</span></div>
                    <p className="comment-body"><bdi>{c.body}</bdi></p>
                  </li>
                ))}
              </ul>
            : list && <p className="muted small">{t("Aucun commentaire publié pour le moment.")}</p>}

          <form className="card comment-form" onSubmit={send}>
            <h3>{t("Laisser un commentaire")}</h3>
            {user
              ? <p className="muted small">{t("Vous commentez en tant que {{name}}.", { name: user.name })}</p>
              : (
                <div className="comment-who">
                  <label>{t("Votre nom")} *<input className="search" required maxLength={80} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
                  <label>{t("E-mail (facultatif, jamais affiché)")}<input className="search" type="email" dir="ltr" maxLength={200} value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></label>
                </div>
              )}
            <label className="hp" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={form.website} onChange={e => setForm({ ...form, website: e.target.value })} /></label>
            <label>{t("Commentaire")} *
              <textarea className="search" required minLength={2} maxLength={2000} rows={4} value={form.body} onChange={e => setForm({ ...form, body: e.target.value })} />
            </label>
            <p className="muted small">{t("Votre commentaire sera publié après validation par l’auteur du lien ou l’administrateur.")}</p>
            {msg && <p className={msg.ok ? "success small" : "error small"}>{msg.text}</p>}
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? t("Envoi…") : t("Envoyer")}</button>
          </form>
        </>
      )}
    </section>
  );
}
