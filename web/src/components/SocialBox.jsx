import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { locale } from "../i18n/index.js";

// V0.8.74 — share bar, reactions, comments and suggestions of a public page of the app (published chart /g/<id>).
// Same service and same rules as the public site (server/site/social.js): no account, a random visitor id kept in the
// browser, plain text, rate limits, reports; moderation in Administration → Site public → Commentaires et réactions.
const VKEY = "smartdna.visitor";
function visitor() {
  try {
    let v = localStorage.getItem(VKEY);
    if (!v) { v = (crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`).replace(/[^\w-]/g, ""); localStorage.setItem(VKEY, v); }
    return v;
  } catch { return ""; }
}

/** Facebook, Facebook group (link copied, group opened), WhatsApp, X, LinkedIn, Telegram, copy, native share */
export function ShareBar({ url, text, fbGroup }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState("");
  const u = encodeURIComponent(url), x = encodeURIComponent(text);
  const copy = async what => { try { await navigator.clipboard.writeText(url); setCopied(what); setTimeout(() => setCopied(""), 2500); } catch { prompt(t("Copiez ce lien :"), url); } };
  const open = href => window.open(href, "_blank", "noopener,noreferrer,width=640,height=560");
  const nets = [
    ["Facebook", `https://www.facebook.com/sharer/sharer.php?u=${u}`],
    ["WhatsApp", `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`],
    ["X", `https://twitter.com/intent/tweet?url=${u}&text=${x}`],
    ["LinkedIn", `https://www.linkedin.com/sharing/share-offsite/?url=${u}`],
    ["Telegram", `https://t.me/share/url?url=${u}&text=${x}`],
  ];
  return (
    <div className="share-bar" role="group" aria-label={t("Partager")}>
      <span className="small muted">{t("Partager")} :</span>
      {nets.map(([n, href]) => <button key={n} type="button" className="btn btn-ghost btn-sm" onClick={() => open(href)}>{n}</button>)}
      {fbGroup && <button type="button" className="btn btn-ghost btn-sm" title={t("Le lien est copié : collez-le dans une publication du groupe.")}
        onClick={async () => { await copy("group"); window.open(fbGroup, "_blank", "noopener,noreferrer"); }}>{t("Groupe Facebook")}</button>}
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => copy("link")}>{t("Copier le lien")}</button>
      {navigator.share && <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigator.share({ title: text, url }).catch(() => {})}>{t("Partager…")}</button>}
      {copied && <span className="small success-text" role="status">{copied === "group" ? t("Lien copié : collez-le dans le groupe.") : t("Lien copié.")}</span>}
    </div>
  );
}

function Reactions({ target, state, emojis, onChange }) {
  const { t } = useTranslation();
  const react = async e => {
    try { onChange(await api("/api/social/react", { method: "POST", body: { target, emoji: state.mine === e ? null : e, visitor: visitor() } })); } catch { /* closed or limited */ }
  };
  return (
    <span className="social-reacts" role="group" aria-label={t("Réactions")}>
      {emojis.map(e => (
        <button key={e} type="button" className={state.mine === e ? "react on" : "react"} aria-pressed={state.mine === e} onClick={() => react(e)}>
          {e}{state.counts[e] ? <b>{state.counts[e]}</b> : null}</button>
      ))}
    </span>
  );
}

const ERR = { name: "Indiquez votre nom (2 caractères au moins).", message: "Écrivez un message (2 caractères au moins).", links: "Deux liens au plus.",
  blocked: "Les messages de cette adresse ne sont plus acceptés.", "comments closed": "Les commentaires sont fermés.", page: "Ce graphique n’est plus publié." };

/** page: "g-<id>"; lang of the page; title (for sharing); url (to share) */
export default function SocialBox({ page, lang, title, url }) {
  const { t } = useTranslation();
  const [d, setD] = useState(null);
  const [failed, setFailed] = useState(false);
  const [form, setForm] = useState({ kind: "comment", author: "", body: "", website: "" });
  const [reply, setReply] = useState(null);   // { id, author }
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const load = () => api(`/api/social?page=${encodeURIComponent(page)}&visitor=${visitor()}`).then(x => { setD(x); setFailed(false); }).catch(() => setFailed(true));
  useEffect(() => { load(); }, [page]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (failed) return <p className="muted small">{t("Les commentaires sont momentanément indisponibles.")} <button type="button" className="link-btn" onClick={load}>{t("Réessayer")}</button></p>;
  if (!d) return null;
  const s = d.settings;
  const send = async () => {
    setBusy(true); setMsg(null);
    try {
      await api("/api/social/comment", { method: "POST", body: { page, lang, kind: reply ? "comment" : form.kind, author: form.author.trim(), body: form.body.trim(), parent: reply?.id, visitor: visitor(), website: form.website } });
      setForm(f => ({ ...f, body: "" })); setReply(null);
      setMsg({ ok: true, text: form.kind === "suggestion" && !reply ? "Merci ! Votre suggestion est publiée ; une réponse peut y être apportée." : "Merci ! Votre commentaire est publié." });   // key: translated when shown, so a language change follows
      load();
    } catch (e) { setMsg({ ok: false, text: ERR[e.data?.error] || "Envoi impossible pour le moment. Réessayez plus tard." }); }
    setBusy(false);
  };
  const report = async c => {
    if (!confirm(t("Signaler ce message à l’administrateur ?"))) return;
    await api("/api/social/report", { method: "POST", body: { id: c.id, visitor: visitor() } }).catch(() => {});
    setMsg({ ok: true, text: "Merci, le message est signalé." });
  };
  const top = d.comments.filter(c => !c.parent).reverse(), replies = id => d.comments.filter(c => c.parent === id);
  const when = at => new Date(at).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
  const one = c => (
    <div className={`social-msg ${c.kind}`} key={c.id}>
      <div className="small"><b dir="auto">{c.author}</b> <span className="muted">· {when(c.at)}</span>
        {c.kind === "suggestion" && <span className="badge-pending"> 💡 {t("Suggestion")}</span>}</div>
      <p dir="auto">{c.body}</p>
      {c.answer && <p className="social-answer" dir="auto"><b>{t("Réponse de {{name}}", { name: s.answerName })} :</b> {c.answer}</p>}
      <div className="social-msg-foot">
        {s.reactions && <Reactions target={`c:${c.id}`} state={c.reactions} emojis={s.emojis} onChange={r => setD(x => ({ ...x, comments: x.comments.map(y => (y.id === c.id ? { ...y, reactions: r } : y)) }))} />}
        {!c.parent && s.comments && <button type="button" className="link-btn small" onClick={() => { setReply({ id: c.id, author: c.author }); document.getElementById("social-form")?.focus(); }}>{t("Répondre")}</button>}
        <button type="button" className="link-btn small muted" onClick={() => report(c)}>⚑ {t("Signaler")}</button>
      </div>
    </div>
  );
  return (
    <section className="social-box" id="comments" aria-labelledby="social-h">
      {s.share && <ShareBar url={url} text={title} fbGroup={s.fbGroup} />}
      {s.reactions && <div className="social-page-reacts"><span className="small muted">{t("Vous aimez ce graphique ?")}</span>
        <Reactions target={`p:${page}`} state={d.reactions} emojis={s.emojis} onChange={r => setD(x => ({ ...x, reactions: r }))} /></div>}
      {s.comments && <>
        <h2 id="social-h">{t("Commentaires et suggestions")} {d.comments.length > 0 && <small className="muted">({d.comments.length})</small>}</h2>
        <div className="social-form">
          {reply ? <p className="small">{t("Réponse à {{name}}", { name: reply.author })} · <button type="button" className="link-btn" onClick={() => setReply(null)}>{t("Annuler")}</button></p>
            : <div className="pop-pub-tabs" role="radiogroup" aria-label={t("Type de message")}>
                {[["comment", t("Commentaire")], ["suggestion", `💡 ${t("Suggestion")}`]].map(([k, l]) => (
                  <button key={k} type="button" role="radio" aria-checked={form.kind === k} className={form.kind === k ? "chip on" : "chip"} onClick={() => setForm(f => ({ ...f, kind: k }))}>{l}</button>))}
              </div>}
          {!reply && form.kind === "suggestion" && <p className="small muted">{t("Une famille oubliée, un regroupement à revoir, une idée de graphique ? Votre suggestion est publiée et peut recevoir une réponse.")}</p>}
          <input className="social-name" dir="auto" placeholder={t("Votre nom")} aria-label={t("Votre nom")} maxLength={60} value={form.author} onChange={e => setForm(f => ({ ...f, author: e.target.value }))} />
          <textarea id="social-form" dir="auto" rows={3} maxLength={2000} placeholder={form.kind === "suggestion" && !reply ? t("Votre suggestion…") : t("Votre commentaire…")}
            aria-label={t("Message")} value={form.body} onChange={e => setForm(f => ({ ...f, body: e.target.value }))} />
          <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.website} onChange={e => setForm(f => ({ ...f, website: e.target.value }))} name="website" />
          <div className="actions">
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || form.author.trim().length < 2 || form.body.trim().length < 2} onClick={send}>{t("Publier")}</button>
            <span className="small muted">{t("Texte seul, visible de tous ; votre adresse IP n’est pas gardée (seulement une empreinte, contre les abus).")}</span>
          </div>
          {msg && <p className={msg.ok ? "success" : "error"} role="status">{t(msg.text)}</p>}
        </div>
        {top.length === 0 ? <p className="muted small">{t("Aucun commentaire pour l’instant.")}</p>
          : top.map(c => <div key={c.id} className="social-thread">{one(c)}{replies(c.id).map(r => <div key={r.id} className="social-reply">{one(r)}</div>)}</div>)}
      </>}
    </section>
  );
}
