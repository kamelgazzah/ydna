import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { authClient } from "../lib/auth-client.js";
import { setOverlay } from "../lib/viewstate.js";
import Tree from "./Tree.jsx";
import { PhyloTree } from "./Ysnp.jsx";
import { JoinInvite } from "../components/ScopeWiden.jsx";

// V0.6.14 — /tree/s/<id> and /ysnp/s/<id>: a shared display. The server checks that the visitor may see the tree;
// the shared state is put in an in-memory store (lib/viewstate.js) before the page is drawn, so the tree opens
// exactly as it was shared, read-only, and the visitor's own remembered display is left untouched.
// A link the admin made PUBLIC also opens without an account (or for a member without access to that tree): the
// tree data then comes with the link (/api/public/shares/<id>), and the comments are shown below the tree.
export default function SharedView({ kind }) {
  const { shareId } = useParams();
  const { t } = useTranslation();
  const loc = useLocation();
  const { data: session, isPending } = authClient.useSession();
  const signedIn = Boolean(session?.user);
  const [share, setShare] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (isPending) return;
    let live = true;
    setShare(null); setError(null);
    const id = encodeURIComponent(shareId);
    const viaPublic = () => api(`/api/public/shares/${id}`);
    (signedIn
      ? api(`/api/shares/${id}`).catch(e => viaPublic().catch(() => { throw e; }))     // no access to the tree: maybe public
      : viaPublic().catch(e => { throw { status: e.status === 404 ? 401 : e.status, message: e.message }; }))   // private: sign in
      .then(s => {
        if (!live) return;
        if (s.kind !== kind) { setError({ status: 404 }); return; }
        setOverlay(s.state?.store || {});      // before the tree page reads its remembered display
        setShare({ ...s, signedIn });     // V0.6.16: signedIn → the invitation to widen the display (ScopeWiden)
      })
      .catch(e => live && setError({ status: e.status, message: e.message }));
    return () => { live = false; setOverlay(null); };
  }, [shareId, kind, isPending, signedIn]);

  if (error?.status === 401) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (error) {
    return (
      <section className="container page">
        <p className="kicker">{t("Affichage partagé")}</p>
        <h1>{error.status === 403 ? t("Accès non autorisé") : error.status === 410 ? t("Lien annulé") : t("Lien introuvable")}</h1>
        <div className="card">
          <p>{error.status === 403
            ? t("Ce lien montre un arbre que votre compte n’est pas autorisé à voir. Demandez l’accès à l’administrateur.")
            : error.status === 410 ? t("Ce lien de partage a été annulé par l’administrateur : il ne s’ouvre plus.")
            : t("Ce lien de partage n’existe pas ou a été supprimé par son auteur.")}</p>
          <Link className="btn btn-ghost btn-sm" to={signedIn ? "/start" : "/"}>{t("Retour")}</Link>
        </div>
      </section>
    );
  }
  if (!share) return <div className="center muted">{t("Chargement…")}</div>;
  // V0.6.14: the page shows only the tree; title, export and « Suggérer un changement » are in its thin bar (SharedBar)
  // V0.6.16: below the tree, an invitation to join the platform for visitors without an account
  return <>
    {kind === "tree"
      ? <Tree key={share.id} shared={share} />
      : <PhyloTree key={share.id} slug={share.target} shared={share} />}
    {!signedIn && <JoinInvite />}
  </>;
}
