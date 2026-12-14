import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { locale } from "../i18n/index.js";
import ShareComments from "./ShareComments.jsx";

// V0.6.14 — the thin bar above a shared tree (the shared page shows only the tree): title, who shared it, image export,
// « Suggérer un changement », published suggestions, and the moderation for the link's author or the admin.
// V0.8.11 — a shared MAP: the SmartDNA brand, the haplogroup as title and the creation date; no image export (map tiles)
// V0.8.44 — views: the view tabs of the page, in the bar itself (one line less above the tree; second line on phones)
export default function SharedBar({ share, title, onExport, map = false, views = null }) {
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
    <div className={views ? "shared-bar with-views" : "shared-bar"} role="region" aria-label={t("Affichage partagé")}>
      <div className="shared-bar-title">
        {map && <span className="shared-brand" dir="ltr"><img src="/favicon.svg" alt="" width="26" height="26" /><span>Smart<b>DNA</b> <small>by Kamel El Gazzah</small></span></span>}
        <strong><bdi>{share.label || title}</bdi></strong>
        <span className={map ? "muted small shared-date" : "muted small"}>{share.label && title ? <><bdi>{title}</bdi> · </> : null}{map ? t("carte créée le {{date}} par {{name}}", { name: share.by || "—", date }) : t("partagé par {{name}} le {{date}}", { name: share.by || "—", date })} · {t("lecture seule")}{share.public ? <> · 🌐 {t("Public")}</> : null}</span>
      </div>
      {views && <div className="shared-bar-views">{views}</div>}
      <div className="shared-bar-actions">
        {onExport && <><button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => doExport("png")} title={t("Image de l’affichage partagé (toutes les branches ouvertes)")}>⤓ PNG</button>
        <button type="button" className="btn btn-ghost btn-sm hide-mobile" disabled={busy} onClick={() => doExport("svg")} title={t("Exporter SVG (impression)")}>⤓ SVG</button></>}
        {published > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDialog("list")}>{t("Commentaires")} ({published})</button>}
        {share.moderator && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDialog("mod")}>{t("Modération")}{pending > 0 && <span className="tab-count">{pending}</span>}</button>}
        <button type="button" className="btn btn-primary btn-sm" onClick={() => setDialog("suggest")}>💬 {t("Suggérer un changement")}</button>
        {share.viaPublic && !share.signedIn && <Link className="btn btn-gold btn-sm" to="/signup">{t("Créer un compte")}</Link>}
      </div>
      {dialog && <ShareComments share={share} focus={dialog} onClose={() => { setDialog(null); counts(); }} onChange={counts} />}
    </div>
  );
}
