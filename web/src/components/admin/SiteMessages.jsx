import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";

// V0.8.37 — Administration → Messages du site: messages sent from the public site (question, topic suggestion,
// correction, missing place, family story) with the visitor's e-mail; answer by e-mail (or with one's own mailbox when
// sending is not set up), file, mark as spam, block, erase the address, publish an anonymised question / answer in
// the FAQ; searches of the site that found nothing; settings.
export const KINDS = {
  question: { icon: "❓", label: "Question" },
  topic: { icon: "💡", label: "Suggestion de sujet" },
  correction: { icon: "✏️", label: "Correction" },
  place: { icon: "📍", label: "Lieu ou village manquant" },
  family: { icon: "🌳", label: "Histoire de famille" },
};
const LANG_NAMES = { fr: "Français", en: "English", ar: "العربية", zh: "中文", tr: "Türkçe" };
const STATUS = [["new", "Nouveaux"], ["answered", "Répondus"], ["closed", "Classés"], ["spam", "Indésirables"], ["faq", "Dans la FAQ"], ["all", "Tous"]];

export default function SiteMessages({ onCount }) {
  const { t } = useTranslation();
  const [view, setView] = useState("messages");
  return (
    <div className="site-messages">
      <div className="site-pages" role="tablist" aria-label={t("Messages du site")}>
        {[["messages", "Messages"], ["misses", "Recherches sans résultat"], ["settings", "Réglages"]].map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} className={view === id ? "on" : ""} onClick={() => setView(id)}>{t(label)}</button>
        ))}
      </div>
      {view === "messages" ? <Messages onCount={onCount} /> : view === "misses" ? <Misses /> : <Settings />}
    </div>
  );
}

function Messages({ onCount }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState("new");
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null);
  const [open, setOpen] = useState(null);          // { id, mode: "reply" | "faq" | "note", ...fields }

  const load = () => api(`/api/admin/site/inquiries?status=${status}&kind=${kind}&q=${encodeURIComponent(q)}`)
    .then(d => { setData(d); onCount?.(d.counts.new); }).catch(e => setMsg({ type: "error", text: t(e.message) }));
  useEffect(() => { const h = setTimeout(load, 250); return () => clearTimeout(h); }, [status, kind, q]);   // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (what, fn) => {
    setBusy(what); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ type: "error", text: t(e.message) }); } finally { setBusy(""); }
  };
  const post = (m, body) => api(`/api/admin/site/inquiries/${m.id}`, { method: "POST", body });
  const act = (m, body, confirmText, done) => {
    if (confirmText && !window.confirm(confirmText)) return;
    run(`m${m.id}`, async () => { await post(m, body); if (done) setMsg({ type: "ok", text: done }); await load(); });
  };
  const reply = (m, send) => run(`m${m.id}`, async () => {
    const r = await post(m, { action: "reply", reply: open.reply.trim(), send });
    if (send && r.sent) setMsg({ type: "ok", text: t("Réponse envoyée par e-mail à {{to}}.", { to: m.email }) });
    else if (send) setMsg({ type: "error", text: t("Réponse enregistrée, mais l’e-mail n’est pas parti : {{e}}", { e: t(r.error || "") }) });
    else setMsg({ type: "ok", text: t("Réponse enregistrée.") });
    setOpen(null); await load();
  });
  const saveFaq = (m, published) => run(`m${m.id}`, async () => {
    await post(m, { action: "faq", question: open.question.trim(), answer: open.answer.trim(), lang: open.lang || null, published });
    setMsg({ type: "ok", text: published ? t("Publié dans la FAQ du site.") : t("Retiré de la FAQ.") });
    setOpen(null); await load();
  });
  const mailto = m => {
    const subject = t("Réponse à votre message");
    const text = `${open.reply}\n\n— ${data.answerName}\n\n> ${m.body.replace(/\n/g, "\n> ")}`;
    return `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
  };

  const c = data?.counts;
  const date = d => new Date(d).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" });
  return (
    <>
      <p className="muted small">{t("Messages envoyés depuis le site public avec une adresse e-mail pour la réponse. Les adresses et les noms sont effacés au bout de {{n}} mois ; le message reste.", { n: data?.retentionMonths || 12 })}</p>
      {data && !data.mailReady && <p className="warn small">{t("L’envoi d’e-mails n’est pas configuré : vous pourrez répondre avec votre propre messagerie (bouton « Ouvrir dans ma messagerie »), ou configurer l’envoi dans l’onglet E-mail.")}</p>}
      <div className="shares-filters">
        <div className="chips" role="group" aria-label={t("État")}>
          {STATUS.map(([id, label]) => (
            <button key={id} type="button" className={status === id ? "chip on" : "chip"} aria-pressed={status === id} onClick={() => setStatus(id)}>
              {t(label)}{c && c[id] != null ? ` (${c[id]})` : ""}</button>
          ))}
        </div>
        <select value={kind} onChange={e => setKind(e.target.value)} aria-label={t("Type")}>
          <option value="">{t("Tous les types")}</option>
          {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v.icon} {t(v.label)}{data?.byKind[k] ? ` (${data.byKind[k]})` : ""}</option>)}
        </select>
        <input className="search" placeholder={t("Rechercher (nom, e-mail, texte, page)…")} value={q} onChange={e => setQ(e.target.value)} aria-label={t("Rechercher")} />
      </div>
      {msg && <p className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}</p>}
      {data && data.messages.length === 0 && <p className="muted small">{status === "new" ? t("Aucun nouveau message.") : t("Aucun message.")}</p>}
      <ul className="sc-list inq-list">
        {data?.messages.map(m => {
          const k = KINDS[m.kind];
          const isOpen = open?.id === m.id;
          return (
            <li key={m.id} className={`inq-${m.status}`}>
              <div className="sc-head small">
                <span className="inq-kind">{k.icon} {t(k.label)}</span>
                <strong dir="auto">{m.name || t("Anonyme")}</strong>
                {m.email ? <a className="link" href={`mailto:${m.email}`} dir="ltr">{m.email}</a> : m.email_erased_at && <span className="muted">{t("adresse effacée")}</span>}
                <span className="muted">{date(m.created_at)}</span>
                {m.lang && <span className="muted">{LANG_NAMES[m.lang] || m.lang}</span>}
                {m.page && <a className="link" href={m.url} target="_blank" rel="noreferrer">{m.page}</a>}
                {m.status === "new" && <span className="badge-pending">{t("Nouveau")}</span>}
                {m.status === "answered" && <span className="badge-ok">✓ {t("Répondu")}</span>}
                {m.status === "closed" && <span className="muted">{t("Classé")}</span>}
                {m.status === "spam" && <span className="error">{t("Indésirable")}</span>}
                {m.faq_published && <span className="badge-ok">📘 {t("FAQ")}</span>}
                {m.blocked && <span className="error">{t("adresse bloquée")}</span>}
              </div>
              {m.query && <p className="muted small">🔎 {t("Avait cherché :")} <bdi>« {m.query} »</bdi></p>}
              <p className="sc-body" dir="auto">{m.body}</p>
              {m.reply && !(isOpen && open.mode === "reply") && (
                <div className="sc-answer small" dir="auto">
                  <strong>{t("Votre réponse")}</strong> <span className="muted">({m.replied_by}, {date(m.replied_at)})</span>
                  {m.reply_sent_at ? <span className="success-text"> · ✓ {t("envoyée par e-mail le {{d}}", { d: date(m.reply_sent_at) })}</span>
                    : m.reply_error ? <span className="error-text"> · ✗ {t(m.reply_error)}</span> : <span className="muted"> · {t("non envoyée par SmartDNA")}</span>}
                  <p>{m.reply}</p>
                </div>
              )}
              {m.note && !(isOpen && open.mode === "note") && <p className="muted small">📝 {m.note}</p>}

              {isOpen && open.mode === "reply" && (
                <div className="sc-answer-box">
                  <textarea rows="6" dir="auto" value={open.reply} onChange={e => setOpen({ ...open, reply: e.target.value })} aria-label={t("Votre réponse")}
                            placeholder={t("Votre réponse, envoyée à l’adresse du visiteur avec son message cité…")} autoFocus />
                  <p className="muted small">{t("Signée « {{name}} » (réglage des commentaires), dans la langue du visiteur quand elle est connue.", { name: data.answerName })}</p>
                  <div className="actions wrap">
                    {data.mailReady && m.email && <button className="btn btn-primary btn-sm" onClick={() => reply(m, true)} disabled={!!busy || open.reply.trim().length < 2}>{t("Enregistrer et envoyer par e-mail")}</button>}
                    {m.email && <a className="btn btn-ghost btn-sm" href={mailto(m)} onClick={() => open.reply.trim().length >= 2 && reply(m, false)}>{t("Ouvrir dans ma messagerie")}</a>}
                    <button className="btn btn-ghost btn-sm" onClick={() => reply(m, false)} disabled={!!busy || open.reply.trim().length < 2}>{t("Enregistrer sans envoyer")}</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => setOpen(null)}>{t("Annuler")}</button>
                  </div>
                </div>
              )}
              {isOpen && open.mode === "faq" && (
                <div className="sc-answer-box inq-faq">
                  <p className="muted small">{t("Reformulez sans nom, adresse ni détail personnel : seul ce texte sera publié dans la FAQ du site.")}</p>
                  <label>{t("Question publiée")}<textarea rows="3" dir="auto" value={open.question} onChange={e => setOpen({ ...open, question: e.target.value })} maxLength={500} /></label>
                  <label>{t("Réponse publiée")}<textarea rows="5" dir="auto" value={open.answer} onChange={e => setOpen({ ...open, answer: e.target.value })} maxLength={4000} /></label>
                  <label>{t("Langue de la FAQ")}
                    <select value={open.lang} onChange={e => setOpen({ ...open, lang: e.target.value })}>
                      <option value="">{t("Toutes les langues")}</option>
                      {Object.entries(LANG_NAMES).map(([l, n]) => <option key={l} value={l}>{n}</option>)}
                    </select></label>
                  <div className="actions wrap">
                    <button className="btn btn-primary btn-sm" onClick={() => saveFaq(m, true)} disabled={!!busy || open.question.trim().length < 5 || open.answer.trim().length < 2}>{m.faq_published ? t("Mettre à jour la FAQ") : t("Publier dans la FAQ")}</button>
                    {m.faq_published && <button className="btn btn-ghost btn-sm" onClick={() => saveFaq(m, false)} disabled={!!busy}>{t("Retirer de la FAQ")}</button>}
                    <button className="btn btn-ghost btn-sm" onClick={() => setOpen(null)}>{t("Annuler")}</button>
                  </div>
                </div>
              )}
              {isOpen && open.mode === "note" && (
                <div className="sc-answer-box">
                  <textarea rows="2" dir="auto" value={open.note} onChange={e => setOpen({ ...open, note: e.target.value })} aria-label={t("Note interne")} placeholder={t("Note interne (jamais envoyée ni publiée)")} autoFocus />
                  <div className="actions">
                    <button className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => run(`m${m.id}`, async () => { await post(m, { action: "note", note: open.note }); setOpen(null); await load(); })}>{t("Enregistrer")}</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => setOpen(null)}>{t("Annuler")}</button>
                  </div>
                </div>
              )}

              {!isOpen && (
                <div className="actions wrap">
                  <button className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => setOpen({ id: m.id, mode: "reply", reply: m.reply || "" })}>{m.reply ? t("Modifier / renvoyer la réponse") : t("Répondre")}</button>
                  <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => setOpen({ id: m.id, mode: "faq", question: m.faq_question || (m.kind === "question" ? m.body : ""), answer: m.faq_answer || m.reply || "", lang: m.faq_lang ?? m.lang ?? "" })}>📘 {m.faq_published ? t("Modifier dans la FAQ") : t("Publier dans la FAQ")}</button>
                  <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => setOpen({ id: m.id, mode: "note", note: m.note || "" })}>📝 {t("Note")}</button>
                  {m.status !== "closed" && <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => act(m, { action: "status", status: "closed" })}>{t("Classer")}</button>}
                  {m.status !== "new" && <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => act(m, { action: "status", status: "new" })}>{t("Remettre en nouveau")}</button>}
                  {m.status !== "spam" && <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => act(m, { action: "status", status: "spam" })}>{t("Indésirable")}</button>}
                  {m.blocked
                    ? <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => act(m, { action: "unblock" })}>{t("Débloquer l’adresse")}</button>
                    : <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => act(m, { action: "block" }, t("Bloquer l’adresse de l’expéditeur ? Ses nouveaux messages passent en indésirables et il ne pourra plus écrire ni commenter."))}>{t("Bloquer l’adresse")}</button>}
                  {m.email && <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => act(m, { action: "erase-email" }, t("Effacer l’adresse e-mail de ce message ? Vous ne pourrez plus lui répondre."), t("Adresse effacée."))}>{t("Effacer l’adresse")}</button>}
                  <button className="btn btn-ghost btn-sm danger" disabled={!!busy} onClick={() => act(m, { action: "delete" }, t("Supprimer définitivement ce message ?"), t("Message supprimé."))}>{t("Supprimer")}</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Misses() {
  const { t } = useTranslation();
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const load = () => api(`/api/admin/site/search-misses?days=${days}`).then(setData).catch(e => setErr(t(e.message)));
  useEffect(() => { load(); }, [days]);   // eslint-disable-line react-hooks/exhaustive-deps
  const del = async body => {
    if (!body.query && !window.confirm(t("Effacer toutes les recherches sans résultat ?"))) return;
    try { await api("/api/admin/site/search-misses", { method: "DELETE", body }); await load(); } catch (e) { setErr(t(e.message)); }
  };
  return (
    <>
      <p className="muted small">{t("Recherches faites sur le site public qui n’ont rien trouvé : de bonnes idées d’articles ou de mots à ajouter. Seuls le texte cherché, la langue et le nombre de fois sont gardés (rien sur le visiteur) ; les textes qui ressemblent à une adresse e-mail ou à un numéro de téléphone ne sont pas gardés.")}</p>
      <div className="shares-filters">
        <select value={days} onChange={e => setDays(Number(e.target.value))} aria-label={t("Période")}>
          <option value={7}>{t("7 derniers jours")}</option>
          <option value={30}>{t("30 derniers jours")}</option>
          <option value={365}>{t("12 derniers mois")}</option>
          <option value={0}>{t("Tout")}</option>
        </select>
        {data?.misses.length > 0 && <button className="btn btn-ghost btn-sm" onClick={() => del({})}>{t("Tout effacer")}</button>}
      </div>
      {err && <p className="error">{err}</p>}
      {data && data.misses.length === 0 && <p className="muted small">{t("Aucune recherche sans résultat pour cette période.")}</p>}
      {data?.misses.length > 0 && (
        <div className="table-scroll">
          <table className="table small">
            <thead><tr><th>{t("Recherche")}</th><th>{t("Langue")}</th><th>{t("Fois")}</th><th>{t("Dernière fois")}</th><th /></tr></thead>
            <tbody>{data.misses.map(r => (
              <tr key={r.query + r.lang}>
                <td dir="auto"><bdi>{r.query}</bdi></td><td>{LANG_NAMES[r.lang] || r.lang || "—"}</td><td>{r.n}</td>
                <td className="muted">{new Date(r.last_at).toLocaleDateString(locale())}</td>
                <td><button className="btn btn-ghost btn-sm" onClick={() => del({ query: r.query, lang: r.lang })} aria-label={t("Effacer")}>✕</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {data && <p className="muted small">{t("{{q}} texte(s) différent(s), {{n}} recherche(s) en tout ; effacées 12 mois après la dernière fois.", { q: data.total.queries, n: data.total.searches })}</p>}
    </>
  );
}

function Settings() {
  const { t } = useTranslation();
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState(null);
  useEffect(() => { api("/api/admin/site/inquiry-settings").then(setF).catch(e => setMsg({ type: "error", text: t(e.message) })); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!f) return msg ? <p className="error">{msg.text}</p> : null;
  const toggleKind = k => setF({ ...f, kinds: f.kinds.includes(k) ? f.kinds.filter(x => x !== k) : [...f.kinds, k] });
  const save = async e => {
    e.preventDefault(); setMsg(null);
    try { setF(await api("/api/admin/site/inquiry-settings", { method: "PUT", body: f })); setMsg({ type: "ok", text: t("Réglages enregistrés : ils s’appliquent tout de suite au site public.") }); }
    catch (er) { setMsg({ type: "error", text: t(er.message) }); }
  };
  return (
    <form className="form card" onSubmit={save}>
      <label className="check"><input type="checkbox" checked={f.enabled} onChange={e => setF({ ...f, enabled: e.target.checked })} /> {t("Les visiteurs peuvent envoyer un message")}</label>
      <fieldset disabled={!f.enabled}>
        <legend className="small">{t("Types de message proposés")}</legend>
        {Object.entries(KINDS).map(([k, v]) => (
          <label key={k} className="check"><input type="checkbox" checked={f.kinds.includes(k)} onChange={() => toggleKind(k)} /> {v.icon} {t(v.label)}</label>
        ))}
      </fieldset>
      <label className="check"><input type="checkbox" checked={f.notifyEmail} onChange={e => setF({ ...f, notifyEmail: e.target.checked })} /> {t("Me prévenir par e-mail à chaque nouveau message (en plus de la cloche)")}</label>
      <label className="check"><input type="checkbox" checked={f.searchMiss} onChange={e => setF({ ...f, searchMiss: e.target.checked })} /> {t("Compter les recherches sans résultat (anonyme)")}</label>
      <p className="muted small">{t("Les adresses e-mail et les noms des visiteurs sont effacés automatiquement au bout de {{n}} mois ; les messages indésirables au bout de 30 jours.", { n: f.retentionMonths })}</p>
      <div className="actions"><button className="btn btn-primary">{t("Enregistrer")}</button></div>
      {msg && <p className={msg.type === "ok" ? "success" : "error"} role="status">{msg.text}</p>}
    </form>
  );
}
