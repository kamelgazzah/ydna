import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { authClient } from "../../lib/auth-client.js";
import { api } from "../../lib/api.js";
import { ROLE_LABELS } from "../../lib/version.js";
import { locale } from "../../i18n/index.js";
import { initials } from "../UserBadge.jsx";

const STATUS = {
  active: { label: "Actif", cls: "st-active" },
  invited: { label: "Invité", cls: "st-invited" },
  disabled: { label: "Désactivé", cls: "st-disabled" },
  pending: { label: "En attente de validation", cls: "st-invited" },
  rejected: { label: "Refusé", cls: "st-disabled" },
};
const fmt = d => (d ? new Date(d).toLocaleDateString(locale(), { day: "2-digit", month: "short", year: "numeric" }) : "—");

export default function UsersAdmin() {
  const { t } = useTranslation();
  const { data: session } = authClient.useSession();
  const me = session?.user?.id;
  const [list, setList] = useState(null);
  const [roles, setRoles] = useState(["admin", "dataadmin", "user"]);
  const [form, setForm] = useState({ email: "", name: "", role: "user" });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState("");
  const [filter, setFilter] = useState("");

  const reload = () => api("/api/admin/users").then(d => { setList(d.users); setRoles(d.roles); }).catch(e => setMsg({ type: "error", text: e.message }));
  useEffect(() => { reload(); }, []);

  const run = async (key, fn) => {
    setBusy(key); setMsg(null);
    try { await fn(); } catch (e) { setMsg({ type: "error", text: e.message }); }
    setBusy("");
  };

  const report = (d, who) => d.sent
    ? setMsg({ type: "ok", text: d.kind === "reset" ? t("E-mail de réinitialisation envoyé à {{who}}.", { who }) : t("E-mail d’invitation envoyé à {{who}}.", { who }) })
    : setMsg({ type: "warn", text: t("Lien prêt pour {{who}} (envoi d’e-mails en pause). Transmettez-le (valable 24 h, usage unique) :", { who }), link: d.link, to: who, kind: d.kind });

  // Message written in the admin's interface language
  const mailto = m => `mailto:${encodeURIComponent(m.to)}?subject=${encodeURIComponent(t("Votre accès à l’espace Msaken"))}&body=${encodeURIComponent(
    `${t("Bonjour,")}\n\n${m.kind === "reset" ? t("Voici le lien pour réinitialiser votre mot de passe") : t("Un compte a été créé pour vous sur l’espace Msaken. Voici le lien pour définir votre mot de passe")} ${t("(valable 24 h, utilisable une seule fois) :")}\n\n${m.link}\n\n${t("Votre identifiant est votre adresse e-mail.")}\n\n${t("Kamel El Gazzah")}`)}`;

  const create = e => {
    e.preventDefault();
    run("create", async () => {
      const d = await api("/api/admin/users", { method: "POST", body: form });
      setForm({ email: "", name: "", role: "user" });
      await reload();
      report(d.delivery, d.user.email);
    });
  };
  const sendLink = u => run(`link-${u.id}`, async () => { const d = await api(`/api/admin/users/${u.id}/send-link`, { method: "POST" }); report(d.delivery, u.email); });
  const patch = (u, body) => run(`patch-${u.id}`, async () => { await api(`/api/admin/users/${u.id}`, { method: "PATCH", body }); await reload(); });
  const remove = u => {
    if (!confirm(t("Supprimer définitivement le compte {{email}} ? Cette action est irréversible.", { email: u.email }))) return;
    run(`del-${u.id}`, async () => { await api(`/api/admin/users/${u.id}`, { method: "DELETE" }); await reload(); setMsg({ type: "ok", text: t("Compte {{email}} supprimé.", { email: u.email }) }); });
  };

  const shown = (list || []).filter(u => !filter || `${u.name} ${u.email}`.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="stack">
      <form className="card form" onSubmit={create}>
        <h2>{t("Créer un utilisateur")}</h2>
        <p className="muted small">{t("Un lien « Définir mon mot de passe » (24 h, usage unique) est généré : l’envoi d’e-mails étant en pause, il s’affiche ici pour que vous le transmettiez. L’adresse e-mail est l’identifiant. Pour l’arbre, donnez ensuite l’accès dans l’onglet Arbres.")}</p>
        <div className="row3 users-form">
          <label>{t("E-mail")}<input type="email" dir="ltr" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} autoComplete="off" /></label>
          <label>{t("Nom")}<input required maxLength={100} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
          <label>{t("Rôle")}
            <select value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}>
              {roles.map(r => <option key={r} value={r}>{t(ROLE_LABELS[r] || r)}</option>)}
            </select>
          </label>
        </div>
        <div className="actions"><button className="btn btn-primary" disabled={!!busy}>{busy === "create" ? t("Création…") : t("Créer le compte")}</button></div>
      </form>

      {msg && (
        <div className={msg.type === "ok" ? "success" : msg.type === "warn" ? "warn" : "error"} role="status">
          {msg.text}
          {msg.link && <code className="copy detail" dir="ltr" title={t("Cliquer pour copier")} onClick={() => navigator.clipboard?.writeText(msg.link)}>{msg.link}</code>}
          {msg.link && <div className="actions wrap">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard?.writeText(msg.link)}>{t("Copier le lien")}</button>
            <a className="btn btn-ghost btn-sm" href={mailto(msg)}>{t("Envoyer avec ma messagerie")}</a>
          </div>}
        </div>
      )}

      <div className="card">
        <div className="users-head">
          <h2>{t("Comptes")} {list && <small>{list.length}</small>}</h2>
          <input className="search" placeholder={t("Rechercher…")} value={filter} onChange={e => setFilter(e.target.value)} />
        </div>
        {!list ? <p className="muted">{t("Chargement…")}</p> : (
          <div className="table-scroll">
            <table className="table users">
              <thead><tr><th>{t("Utilisateur")}</th><th>{t("Rôle")}</th><th>{t("Statut")}</th><th>{t("Créé")}</th><th>{t("Dernière connexion")}</th><th></th></tr></thead>
              <tbody>
                {shown.map(u => (
                  <tr key={u.id}>
                    <td>
                      <div className="u-cell">
                        <span className="ub-badge ub-badge-sm" aria-hidden="true">{initials(u)}</span>
                        <div><strong>{u.name}</strong>{u.id === me && <span className="you"> {t("(vous)")}</span>}<br /><bdi className="muted small">{u.email}</bdi></div>
                      </div>
                    </td>
                    <td>
                      <select value={u.role} disabled={u.id === me || !!busy} onChange={e => patch(u, { role: e.target.value })} aria-label={t("Rôle")}>
                        {roles.map(r => <option key={r} value={r}>{t(ROLE_LABELS[r] || r)}</option>)}
                      </select>
                    </td>
                    <td><span className={`status ${STATUS[u.status].cls}`}>{t(STATUS[u.status].label)}</span>{u.emailVerified && u.status === "active" && <span className="muted small"> ✓ {t("e-mail")}</span>}</td>
                    <td className="small">{fmt(u.createdAt)}</td>
                    <td className="small">{fmt(u.lastLogin)}</td>
                    <td className="row-actions">
                      {u.status !== "disabled" && <button className="link-btn" disabled={!!busy} onClick={() => sendLink(u)}>{u.status === "invited" ? t("Renvoyer l’invitation") : t("Lien mot de passe")}</button>}
                      {u.id !== me && (u.disabled
                        ? <button className="link-btn" disabled={!!busy} onClick={() => patch(u, { disabled: false })}>{t("Réactiver")}</button>
                        : <button className="link-btn" disabled={!!busy} onClick={() => patch(u, { disabled: true })}>{t("Désactiver")}</button>)}
                      {u.id !== me && <button className="link-btn danger" disabled={!!busy} onClick={() => remove(u)}>{t("Supprimer")}</button>}
                    </td>
                  </tr>
                ))}
                {shown.length === 0 && <tr><td colSpan="6" className="muted">{t("Aucun compte.")}</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
