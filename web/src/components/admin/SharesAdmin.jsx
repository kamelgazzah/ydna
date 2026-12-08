import { Fragment, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";
import { shareUrl } from "../ShareDialog.jsx";
import { CountryPick, IP_LOOKUP } from "../../pages/Dashboard.jsx";

// V0.6.14 — Administration → Partages: every shared link (family trees and Y-SNP trees, public and private), when it
// was made and by whom, its consultation log (date, IP, account when signed in), cancel / re-activate, delete.
const fmt = d => (d ? new Date(d).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" }) : "—");

export default function SharesAdmin() {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [kind, setKind] = useState("all");
  const [vis, setVis] = useState("all");
  const [state, setState] = useState("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState(null);
  const [copied, setCopied] = useState("");

  const load = () => api("/api/admin/shares").then(d => { setData(d); setError(""); }).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.shares || []).filter(s => (kind === "all" || s.kind === kind)
      && (vis === "all" || (vis === "public") === s.public)
      && (state === "all" || (state === "revoked") === Boolean(s.revokedAt))
      && (!q || [s.label, s.treeName, s.target, s.by, s.byEmail, s.id].some(x => String(x || "").toLowerCase().includes(q))));
  }, [data, kind, vis, state, query]);

  const revoke = async (s, revoked) => {
    if (revoked && !confirm(t("Annuler ce lien ? Il ne s’ouvrira plus pour personne ; son journal est conservé et vous pourrez le réactiver."))) return;
    try { await api(`/api/admin/shares/${s.id}`, { method: "PATCH", body: { revoked } }); load(); } catch (e) { setError(e.message); }
  };
  const remove = async s => {
    if (!confirm(t("Supprimer définitivement ce lien, son journal des consultations et ses commentaires ?"))) return;
    try { await api(`/api/shares/${s.id}`, { method: "DELETE" }); if (openId === s.id) setOpenId(null); load(); } catch (e) { setError(e.message); }
  };
  const copy = async s => { try { await navigator.clipboard.writeText(shareUrl(s.kind, s.id)); setCopied(s.id); setTimeout(() => setCopied(""), 1500); } catch { /* no clipboard */ } };

  const total = data?.shares.length || 0;
  const seg = (value, set, opts, label) => (
    <div className="seg" role="group" aria-label={label}>
      {opts.map(([id, l]) => <button key={id} type="button" className={value === id ? "seg-btn active" : "seg-btn"} aria-pressed={value === id} onClick={() => set(id)}>{t(l)}</button>)}
    </div>
  );

  return (
    <div className="card shares-admin">
      <h2>{t("Partages")} {data && <small>{t("{{n}} lien(s)", { n: total })}</small>}</h2>
      <p className="muted small">{t("Tous les liens de partage des arbres généalogiques et des arbres Y-SNP, publics et privés. Le journal note chaque consultation (date, adresse IP, compte si la personne est connectée) ; les consultations des administrateurs ne sont pas enregistrées. Conservation : {{days}} jours, comme les visites.", { days: data?.retentionDays ?? "…" })}</p>
      <div className="shares-filters">
        {seg(kind, setKind, [["all", "Tous"], ["tree", "Arbres généalogiques"], ["phylo", "Arbres Y-SNP"]], t("Type"))}
        {seg(vis, setVis, [["all", "Tous"], ["public", "Publics"], ["private", "Privés"]], t("Visibilité"))}
        {seg(state, setState, [["all", "Tous"], ["active", "Actifs"], ["revoked", "Annulés"]], t("État"))}
        <input className="search" placeholder={t("Rechercher (titre, arbre, auteur)…")} value={query} onChange={e => setQuery(e.target.value)} />
      </div>
      {error && <p className="error small">{error}</p>}
      {!data && !error && <p className="muted">{t("Chargement…")}</p>}
      {data && (
        <div className="table-scroll">
          <table className="table shares-table">
            <thead><tr>
              <th>{t("Créé le")}</th><th>{t("Lien")}</th><th>{t("Arbre")}</th><th>{t("Auteur")}</th><th>{t("État")}</th>
              <th className="num">{t("Consultations")}</th><th className="num">{t("Visiteurs")}</th><th>{t("Dernière")}</th><th>{t("Commentaires")}</th><th />
            </tr></thead>
            <tbody>
              {rows.map(s => (
                <Fragment key={s.id}>
                  <tr className={s.revokedAt ? "revoked" : ""}>
                    <td className="nowrap">{fmt(s.at)}</td>
                    <td><strong>{s.label || t("Sans titre")}</strong><div className="muted small" dir="ltr"><bdi>/{s.kind === "phylo" ? "ysnp" : "tree"}/s/{s.id}</bdi></div></td>
                    <td><span className="kind-tag">{s.kind === "phylo" ? "Y-SNP" : t("Généalogie")}</span> <bdi>{s.treeName}</bdi></td>
                    <td><bdi>{s.by || "—"}</bdi></td>
                    <td className="nowrap">
                      {s.revokedAt
                        ? <span className="badge-revoked" title={t("annulé le {{date}} par {{name}}", { date: fmt(s.revokedAt), name: s.revokedBy || "—" })}>⛔ {t("Annulé")}</span>
                        : <span className="badge-active">{t("Actif")}</span>}
                      {" "}{s.public ? <span className="badge-public">🌐 {t("Public")}</span> : <span className="badge-private">🔒 {t("Privé")}</span>}
                    </td>
                    <td className="num">{s.views}</td><td className="num">{s.visitors}</td>
                    <td className="nowrap">{fmt(s.lastView)}</td>
                    <td className="nowrap">{s.approved}{s.pending > 0 && <> · <a className="badge-pending" href={shareUrl(s.kind, s.id) + "#comments"}>{t("{{n}} commentaire(s) à valider", { n: s.pending })}</a></>}</td>
                    <td className="actions nowrap">
                      <button type="button" className="btn btn-ghost btn-sm" aria-expanded={openId === s.id} onClick={() => setOpenId(openId === s.id ? null : s.id)}>{openId === s.id ? t("Masquer le journal") : t("Journal")}</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => copy(s)}>{copied === s.id ? "✓ " + t("Copié") : t("Copier")}</button>
                      {!s.revokedAt && <a className="btn btn-ghost btn-sm" href={shareUrl(s.kind, s.id)} target="_blank" rel="noreferrer">{t("Ouvrir")}</a>}
                      {s.revokedAt
                        ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => revoke(s, false)}>{t("Réactiver")}</button>
                        : <button type="button" className="btn btn-ghost btn-sm danger" onClick={() => revoke(s, true)}>{t("Annuler le lien")}</button>}
                      <button type="button" className="btn btn-ghost btn-sm danger" onClick={() => remove(s)}>{t("Supprimer")}</button>
                    </td>
                  </tr>
                  {openId === s.id && <tr className="views-row"><td colSpan={10}><ViewLog id={s.id} /></td></tr>}
                </Fragment>
              ))}
              {rows.length === 0 && <tr><td colSpan={10} className="muted">{total ? t("Aucun lien ne correspond aux filtres.") : t("Aucun lien de partage pour l’instant.")}</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ViewLog({ id }) {
  const { t } = useTranslation();
  const [views, setViews] = useState(null);
  const load = () => api(`/api/admin/shares/${id}/views`).then(d => setViews(d.views)).catch(() => setViews([]));
  useEffect(() => { load(); }, [id]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!views) return <p className="muted small">{t("Chargement…")}</p>;
  if (!views.length) return <p className="muted small">{t("Aucune consultation enregistrée.")}</p>;
  return (
    <table className="table views-log">
      <thead><tr><th>{t("Date")}</th><th>{t("Utilisateur")}</th><th>{t("Adresse IP")}</th><th>{t("Pays")}</th><th>{t("Ouvert par")}</th></tr></thead>
      <tbody>
        {views.map(v => (
          <tr key={v.id}>
            <td className="nowrap">{fmt(v.at)}</td>
            <td>{v.userName || v.userEmail ? <bdi dir="ltr" title={v.userEmail || ""}>{v.userName || v.userEmail}</bdi> : <span className="muted">{t("visiteur sans compte")}</span>}</td>
            <td className="nowrap">{v.ip ? <><bdi dir="ltr">{v.ip}</bdi> <a className="ip-lookup" href={IP_LOOKUP(v.ip)} target="_blank" rel="noreferrer noopener" title={t("Localiser cette IP (ipinfo.io, nouvel onglet)")}>🔍</a></> : "—"}</td>
            <td>{v.ip ? <CountryPick ip={v.ip} value={v.country} onSaved={load} /> : "—"}</td>
            <td>{v.via === "public" ? t("lien public") : t("lien privé")}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
