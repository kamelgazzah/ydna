import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";

// V0.8.19 — Administration → Site public → Commentaires et réactions: settings of the public site (comments, reactions,
// share buttons, emojis, hidden after N reports) and management afterwards (no prior moderation): hide, show, delete,
// block the address (keyed hash) of an author. V0.8.20: visitors' questions, "unanswered" filter and counter, official answer.
const SITE = "https://kamelgazzah.github.io/dna/";
const fileOf = (page, lang) => {
  const suf = { fr: "_fr", ar: "_ar", zh: "_cn", tr: "_tur" }[lang] || "";
  return `${page}${suf || ""}.html`;
};

export default function SiteComments() {
  const { t } = useTranslation();
  const [s, setS] = useState(null);
  const [form, setForm] = useState(null);
  const [list, setList] = useState(null);
  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [answering, setAnswering] = useState(null);   // { id, text }

  const loadSettings = () => api("/api/admin/site/social").then(d => { setS(d); setForm({ ...d, emojis: d.emojis.join(" ") }); }).catch(e => setErr(e.message));
  const loadList = () => api(`/api/admin/site/comments?status=${status}&q=${encodeURIComponent(q)}`).then(setList).catch(e => setErr(e.message));
  useEffect(() => { loadSettings(); }, []);
  useEffect(() => { const h = setTimeout(loadList, 250); return () => clearTimeout(h); }, [status, q]);   // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (what, fn) => {
    setBusy(what); setErr(""); setMsg("");
    try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(""); }
  };
  const save = () => run("save", async () => {
    await api("/api/admin/site/social", { method: "PUT", body: { comments: form.comments, reactions: form.reactions, share: form.share, questions: form.questions, answerName: form.answerName, hideAfter: Number(form.hideAfter) || 0, fbGroup: (form.fbGroup || "").trim(), emojis: form.emojis.split(/\s+/).filter(Boolean) } });
    setMsg(t("Réglages enregistrés : ils s’appliquent tout de suite au site public."));
    await loadSettings();
  });
  const act = (c, action) => {
    if (action === "delete" && !window.confirm(t("Supprimer définitivement ce commentaire (et ses réponses) ?"))) return;
    if (action === "block" && !window.confirm(t("Bloquer l’adresse de cet auteur ? Tous ses commentaires seront masqués et il ne pourra plus commenter."))) return;
    run(`c${c.id}`, async () => { await api(`/api/admin/site/comments/${c.id}`, { method: "POST", body: { action } }); await loadList(); });
  };
  const sendAnswer = (c, text) => run(`c${c.id}`, async () => {
    await api(`/api/admin/site/comments/${c.id}`, { method: "POST", body: { action: "answer", answer: text } });
    setAnswering(null);
    setMsg(text ? t("Réponse publiée sur le site public.") : t("Réponse retirée."));
    await loadList();
  });
  if (!form) return err ? <p className="error">{err}</p> : null;
  const tot = list?.totals;

  return (
    <details className="site-connect site-comments">
      <summary><strong>{t("Commentaires et réactions")}</strong> {tot && <span className="muted small">{t("{{n}} commentaire(s) · {{h}} masqué(s) · {{r}} signalé(s) · {{x}} réaction(s)", { n: tot.all, h: tot.hidden, r: tot.reported, x: tot.reactions })}</span>}
        {tot?.unanswered > 0 && <span className="badge-pending">❓ {t("{{n}} question(s) ou suggestion(s) sans réponse", { n: tot.unanswered })}</span>}</summary>
      <p className="muted small">{t("Les commentaires du site public s’affichent tout de suite, sans modération préalable : masquez, supprimez ou bloquez ici après coup. Un fil commun par page pour les 5 langues.")}</p>
      <div className="sc-settings">
        <label className="check"><input type="checkbox" checked={form.comments} onChange={e => setForm({ ...form, comments: e.target.checked })} /> {t("Commentaires")}</label>
        <label className="check"><input type="checkbox" checked={form.reactions} onChange={e => setForm({ ...form, reactions: e.target.checked })} /> {t("Réactions")}</label>
        <label className="check"><input type="checkbox" checked={form.questions !== false} onChange={e => setForm({ ...form, questions: e.target.checked })} /> {t("Questions des visiteurs")}</label>
        <label className="field">{t("Nom affiché sur les réponses officielles")}<input value={form.answerName || ""} onChange={e => setForm({ ...form, answerName: e.target.value })} /></label>
        <label className="check"><input type="checkbox" checked={form.share} onChange={e => setForm({ ...form, share: e.target.checked })} /> {t("Boutons de partage")}</label>
        <label className="field">{t("Groupe Facebook (facultatif)")}<input type="url" dir="ltr" placeholder="https://www.facebook.com/groups/…" value={form.fbGroup || ""} onChange={e => setForm({ ...form, fbGroup: e.target.value })} />
          <small className="muted">{t("Ajoute « Partager dans le groupe » aux boutons de partage du site : le lien de la page est copié et le groupe s’ouvre, pour le coller dans une publication.")}</small></label>
        <label className="field">{t("Emojis proposés (séparés par des espaces)")}<input value={form.emojis} onChange={e => setForm({ ...form, emojis: e.target.value })} /></label>
        <label className="field">{t("Masquer automatiquement après N signalements (0 = jamais)")}<input type="number" min="0" max="50" value={form.hideAfter} onChange={e => setForm({ ...form, hideAfter: e.target.value })} /></label>
        <div className="actions"><button className="btn btn-primary btn-sm" onClick={save} disabled={!!busy}>{busy === "save" ? "…" : t("Enregistrer")}</button></div>
      </div>
      <div className="shares-filters">
        <input className="search" placeholder={t("Rechercher (auteur, texte, page)…")} value={q} onChange={e => setQ(e.target.value)} aria-label={t("Rechercher")} />
        <select value={status} onChange={e => setStatus(e.target.value)} aria-label={t("État")}>
          <option value="all">{t("Tous")}</option>
          <option value="visible">{t("Visibles")}</option>
          <option value="hidden">{t("Masqués")}</option>
          <option value="reported">{t("Signalés")}</option>
          <option value="questions">{t("Questions")}</option>
          <option value="suggestions">{t("Suggestions (graphiques publiés)")}{tot?.suggestions ? ` (${tot.suggestions})` : ""}</option>
          <option value="unanswered">{t("Questions et suggestions sans réponse")}{tot?.unanswered ? ` (${tot.unanswered})` : ""}</option>
        </select>
      </div>
      {list && list.comments.length === 0 && <p className="muted small">{t("Aucun commentaire.")}</p>}
      <ul className="sc-list">
        {list?.comments.map(c => (
          <li key={c.id} className={c.status === "hidden" ? "sc-hidden" : ""}>
            <div className="sc-head small">
              <strong dir="auto">{c.author}</strong>
              <span className="muted">{new Date(c.created_at).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" })}</span>
              {c.page.startsWith("g-")   /* V0.8.74: a published chart of the wider families, page /g/<id> of the app */
                ? <a className="link" href={`/g/${c.page.slice(2)}${c.lang && c.lang !== "fr" ? `?lang=${c.lang}` : ""}#comments`} target="_blank" rel="noreferrer">📊 {c.chart_title || c.page}{c.lang ? ` · ${c.lang}` : ""}</a>
                : <a className="link" href={SITE + fileOf(c.page, c.lang) + "#comments"} target="_blank" rel="noreferrer">{c.page}{c.lang ? ` · ${c.lang}` : ""}</a>}
              {c.parent_id && <span className="muted">↳ {t("réponse")}</span>}
              {c.kind === "suggestion" && <span className={c.answer ? "badge-ok" : "badge-pending"}>{c.answer ? `✓ ${t("Répondu")}` : `💡 ${t("Suggestion sans réponse")}`}</span>}
              {c.kind === "question" && <span className={c.answer ? "badge-ok" : "badge-pending"}>{c.answer ? `✓ ${t("Répondu")}` : `❓ ${t("Question sans réponse")}`}</span>}
              {c.reports > 0 && <span className="badge-pending">⚑ {c.reports}</span>}
              {c.status === "hidden" && <span className="muted">{t("masqué")}{c.changed_by ? ` · ${c.changed_by}` : ""}</span>}
              {c.blocked && <span className="error">{t("adresse bloquée")}</span>}
              <span className="muted" title={t("Empreinte de l’adresse (jamais l’adresse elle-même)")}>#{c.who}</span>
            </div>
            <p className="sc-body" dir="auto">{c.body}</p>
            {c.answer && answering?.id !== c.id && <p className="sc-answer" dir="auto"><strong>{t("Réponse officielle")} :</strong> {c.answer}</p>}
            {answering?.id === c.id && (
              <div className="sc-answer-box">
                <textarea rows="4" dir="auto" value={answering.text} onChange={e => setAnswering({ ...answering, text: e.target.value })} aria-label={t("Réponse officielle")} placeholder={t("Votre réponse, publiée sous la question…")} />
                <div className="actions">
                  <button className="btn btn-primary btn-sm" onClick={() => sendAnswer(c, answering.text.trim())} disabled={!!busy || !answering.text.trim()}>{t("Publier la réponse")}</button>
                  {c.answer && <button className="btn btn-ghost btn-sm" onClick={() => sendAnswer(c, "")} disabled={!!busy}>{t("Retirer la réponse")}</button>}
                  <button className="btn btn-ghost btn-sm" onClick={() => setAnswering(null)}>{t("Annuler")}</button>
                </div>
              </div>
            )}
            <div className="actions">
              {!c.parent_id && answering?.id !== c.id && <button className="btn btn-ghost btn-sm" onClick={() => setAnswering({ id: c.id, text: c.answer || "" })} disabled={!!busy}>{c.answer ? t("Modifier la réponse") : t("Répondre officiellement")}</button>}
              {c.status === "visible"
                ? <button className="btn btn-ghost btn-sm" onClick={() => act(c, "hide")} disabled={!!busy}>{t("Masquer")}</button>
                : <button className="btn btn-ghost btn-sm" onClick={() => act(c, "show")} disabled={!!busy}>{t("Afficher")}</button>}
              <button className="btn btn-ghost btn-sm" onClick={() => act(c, "delete")} disabled={!!busy}>{t("Supprimer")}</button>
              {c.blocked
                ? <button className="btn btn-ghost btn-sm" onClick={() => act(c, "unblock")} disabled={!!busy}>{t("Débloquer l’adresse")}</button>
                : <button className="btn btn-ghost btn-sm" onClick={() => act(c, "block")} disabled={!!busy}>{t("Bloquer l’adresse")}</button>}
            </div>
          </li>
        ))}
      </ul>
      {err && <p className="error">{err}</p>}
      {msg && <p className="success" role="status">{msg}</p>}
    </details>
  );
}
