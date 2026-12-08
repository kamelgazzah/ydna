import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { locale } from "../i18n/index.js";
import ShareComments from "./ShareComments.jsx";

// V0.6.14 — the thin bar above a shared tree (the shared page shows only the tree): title, who shared it, image export,
// « Suggérer un changement », published suggestions, and the moderation for the link's author or the admin.
export default function SharedBar({ share, title, onExport }) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState(null);
  const [published, setPublished] = useState(0);
  const [pending, setPending] = useState(0);
  const [busy, setBusy] = useState(false);

  const counts = () => {
    api(`/api/public/shares/${share.id}/comments`).then(d => setPublished(d.comments.length)).catch(() => {});
    if (share.moderator) api(`/api/shares/${share.id}/comments`).then(d => setPending(d.comments.filter(c => c.status === "pending").length)).catch(() => {});
  };
  useEffect(() => {
    counts();
    if (location.hash === "#comments") setDialog(share.moderator ? "mod" : "list");   // link from a notification
  }, [share.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  const doExport = format => { setBusy(true); Promise.resolve(onExport(format)).finally(() => setTimeout(() => setBusy(false), 800)); };
  const date = new Date(share.at).toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="shared-bar" role="region" aria-label={t("Affichage partagé")}>
      <div className="shared-bar-title">
        <strong><bdi>{share.label || title}</bdi></strong>
        <span className="muted small">{share.label && title ? <><bdi>{title}</bdi> · </> : null}{t("partagé par {{name}} le {{date}}", { name: share.by || "—", date })} · {t("lecture seule")}{share.public ? <> · 🌐 {t("Public")}</> : null}</span>
      </div>
      <div className="shared-bar-actions">
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => doExport("png")} title={t("Image de l’affichage partagé (toutes les branches ouvertes)")}>⤓ PNG</button>
        <button type="button" className="btn btn-ghost btn-sm hide-mobile" disabled={busy} onClick={() => doExport("svg")} title={t("Exporter SVG (impression)")}>⤓ SVG</button>
        {published > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDialog("list")}>{t("Commentaires")} ({published})</button>}
        {share.moderator && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDialog("mod")}>{t("Modération")}{pending > 0 && <span className="tab-count">{pending}</span>}</button>}
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setDialog("suggest")}>💬 {t("Suggérer un changement")}</button>
      </div>
      {dialog && <ShareComments share={share} focus={dialog} onClose={() => { setDialog(null); counts(); }} onChange={counts} />}
    </div>
  );
}
