import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { locale } from "../i18n/index.js";

const SITE_KINDS = { question: "Question", topic: "Suggestion de sujet", correction: "Correction", place: "Lieu ou village manquant", family: "Histoire de famille" };

// V0.6.0 — In-app notifications (bell in the header): new sign-up requests for the admins, decision for the user.
// Checked every minute; opening the list marks everything as read.
const POLL_MS = 60_000;

export default function Notifications() {
  const { t } = useTranslation();
  const [data, setData] = useState({ items: [], unread: 0 });
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  const load = () => api("/api/notifications").then(setData).catch(() => {});
  useEffect(() => { load(); const id = setInterval(load, POLL_MS); return () => clearInterval(id); }, []);
  useEffect(() => {
    if (!open) return;
    const close = e => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = e => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next && data.unread) {
      await api("/api/notifications/read", { method: "POST", body: {} }).catch(() => {});
      setData(d => ({ ...d, unread: 0 }));     // items keep their "new" style until the list is closed
    }
    if (!next) load();
  };

  const view = n => {
    // V0.8.3: stories
    if (n.kind === "story-review") return { text: t("Récit à valider : « {{title}} »", { title: n.data.title }), sub: n.data.name, to: `/library/stories/${n.data.storyId}` };
    if (n.kind === "story-decision") return { text: n.data.status === "published" ? t("Votre récit « {{title}} » est publié.", { title: n.data.title }) : t("Votre récit « {{title}} » vous est renvoyé avec un commentaire.", { title: n.data.title }),
      sub: n.data.note, to: `/library/stories/${n.data.storyId}` };
    if (n.kind === "site-inquiry") return { text: t("Nouveau message du site : {{kind}}", { kind: t(SITE_KINDS[n.data.kind] || "Message") }) + (n.data.name ? ` — ${n.data.name}` : ""), sub: n.data.excerpt, to: "/admin#messages" };   // V0.8.37
    if (n.kind === "signup-request") return { text: t("Nouvelle demande d’inscription : {{name}}", { name: n.data.name }), sub: n.data.lineage, to: "/admin#signups" };
    if (n.kind === "signup-approved") return { text: n.data.decision === "linked" ? t("Votre compte est validé et rattaché à l’arbre généalogique.") : t("Votre compte est validé (invité)."), to: "/me" };
    if (n.kind === "share-comment") return { text: t("Nouveau commentaire à valider : {{name}}", { name: n.data.name }), sub: n.data.label || n.data.target,
      to: `/${n.data.kind === "phylo" ? "ysnp" : "tree"}/s/${n.data.shareId}#comments` };   // V0.6.14
    // V0.6.17 proposals of tree changes
    if (n.kind === "tree-proposal") return { text: n.data.reply ? t("Réponse à votre question : {{name}}", { name: n.data.name }) : t("Nouvelle proposition à valider : {{name}}", { name: n.data.name }),
      sub: n.data.person, to: "/admin#proposals" };
    if (n.kind === "tree-proposal-decision") return { text: n.data.status === "approved" ? t("Votre proposition a été validée.")
      : n.data.status === "rejected" ? t("Votre proposition a été refusée.") : t("L’administrateur demande une précision sur votre proposition."),
      sub: n.data.person, to: "/me#proposals" };
    return { text: n.kind };
  };

  return (
    <div className="notif" ref={ref}>
      <button type="button" className="notif-btn" onClick={toggle} aria-haspopup="true" aria-expanded={open}
              title={t("Notifications")} aria-label={data.unread ? t("Notifications : {{n}} nouvelle(s)", { n: data.unread }) : t("Notifications")}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8" /><path d="M10.3 20a1.9 1.9 0 0 0 3.4 0" />
        </svg>
        {data.unread > 0 && <span className="notif-count">{data.unread > 99 ? "99+" : data.unread}</span>}
      </button>
      {open && (
        <div className="notif-panel" role="menu">
          <div className="notif-head">{t("Notifications")}</div>
          {data.items.length === 0 ? <p className="muted small notif-empty">{t("Aucune notification.")}</p> : (
            <ul>
              {data.items.map(n => {
                const v = view(n);
                const body = (<>
                  <span className="notif-text">{v.text}</span>
                  {v.sub && <bdi className="notif-sub muted small">{v.sub}</bdi>}
                  <span className="notif-date muted small">{new Date(n.createdAt).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" })}</span>
                </>);
                return (
                  <li key={n.id} className={n.readAt ? "" : "new"}>
                    {v.to ? <Link to={v.to} onClick={() => setOpen(false)}>{body}</Link> : <div>{body}</div>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
