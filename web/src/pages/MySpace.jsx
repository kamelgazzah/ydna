import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { authClient } from "../lib/auth-client.js";
import { api } from "../lib/api.js";
import { locale } from "../i18n/index.js";
import { KINDS, FIELDS, STATUS, showValue } from "../lib/proposals.js";
import { viewUrl, openSavedView } from "../components/SavedViews.jsx";

// V0.6.0 — "Mon espace": the user's dashboard. Result of the sign-up request: linked to a person of the tree
// (with his line of ancestors and a link to his card) or guest; the lineage he entered; the trees he can open.
const GEN_LABELS = ["Père", "Grand-père", "Arrière-grand-père"];

export default function MySpace() {
  const { t, i18n } = useTranslation();
  const { data: session } = authClient.useSession();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => { api("/api/me/registration").then(setData).catch(e => setError(e.message)); }, []);

  const user = session?.user;
  const ar = i18n.language === "ar";
  const famName = f => (ar ? f.nameAr || f.nameLat : f.nameLat || f.nameAr) || f.slug;
  const genLabel = i => (i < GEN_LABELS.length ? t(GEN_LABELS[i]) : t("Ancêtre (génération {{n}})", { n: i + 1 }));
  const date = d => (d ? new Date(d).toLocaleDateString(locale(), { dateStyle: "long" }) : "");

  return (
    <section className="container page my-space">
      <div>
        <p className="kicker">{t("Mon espace")}</p>
        <h1>{t("Bonjour {{name}}", { name: user?.name?.split(" ")[0] || "" })}</h1>
      </div>
      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="muted">{t("Chargement…")}</p>}

      {data && (
        <div className="my-grid">
          <div className="card">
            <h2>{t("Arbre généalogique")}</h2>
            {data.person ? (
              <>
                <p className="status-line good"><span aria-hidden="true">✓</span> {t("Vous êtes identifié(e) dans l’arbre généalogique.")}</p>
                <p className="lineage" dir="ltr">{data.person.chain.map(c => c.nameLat || c.nameAr).join(" ben ")}</p>
                <p className="lineage n-ar" dir="rtl" lang="ar">{data.person.chain.map(c => c.nameAr || c.nameLat).join(" بن ")}</p>
                {data.person.families.map(slug => (
                  <Link key={slug} className="btn btn-primary btn-sm" to={`/tree?f=${encodeURIComponent(slug)}&p=${data.person.id}`}>
                    {t("Voir ma fiche dans l’arbre")} {data.person.families.length > 1 ? `(${slug})` : ""}</Link>
                ))}
              </>
            ) : data.request?.decision === "guest" ? (
              <>
                <p className="status-line warning"><span aria-hidden="true">i</span> {t("Compte invité : vous n’êtes pas encore rattaché(e) à l’arbre généalogique.")}</p>
                <p className="muted small">{t("L’administrateur pourra vous rattacher plus tard à une personne de l’arbre de votre famille.")}</p>
              </>
            ) : (
              <p className="muted">{t("Votre compte a été créé par l’administrateur.")}</p>
            )}
            {data.access.length > 0 && (
              <>
                <h3>{t("Arbres auxquels vous avez accès")}</h3>
                <ul className="plain">{data.access.map(f => <li key={f.slug}><Link to={`/tree?f=${encodeURIComponent(f.slug)}`}>{famName(f)}</Link></li>)}</ul>
              </>
            )}
          </div>

          {data.request && (
            <div className="card">
              <h2>{t("Ma demande d’inscription")}</h2>
              <dl className="kv">
                <dt>{t("Envoyée le")}</dt><dd>{date(data.request.createdAt)}</dd>
                {data.request.decidedAt && <><dt>{t("Validée le")}</dt><dd>{date(data.request.decidedAt)}</dd></>}
                <dt>{t("Nom")}</dt><dd>
                  {data.request.firstNameLat && <bdi dir="ltr">{data.request.firstNameLat} {data.request.familyNameLat}</bdi>}{" "}
                  {data.request.firstNameAr && <bdi dir="rtl" className="n-ar">{data.request.firstNameAr} {data.request.familyNameAr}</bdi>}</dd>
                {data.request.lineage.map((g, i) => (
                  <FragmentGen key={i} label={genLabel(i)} g={g} />
                ))}
              </dl>
            </div>
          )}
        </div>
      )}
      <MyViews />
      <MyProposals />
    </section>
  );
}

// V0.8.0 — « Mes vues »: the saved views of every tree (opened by /tree?view=<id> or /ysnp/<slug>?view=<id>); a view of
// a tree no longer accessible stays listed, greyed, and can be deleted
function MyViews() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();   // a click opens the saved view again, even when it is the one open in this tab
  const [list, setList] = useState(null);
  const [families, setFamilies] = useState([]);   // names of the families (the admin sees them all)
  const [error, setError] = useState("");
  const load = () => api("/api/views").then(d => setList(d.views)).catch(e => { setList([]); setError(e.message); });
  useEffect(() => { load(); api("/api/tree/families").then(d => setFamilies(d.families || [])).catch(() => {}); }, []);
  if (!list || (!list.length && !error)) return null;
  const ar = i18n.language === "ar";
  const treeName = v => {
    if (v.kind === "phylo") return `${t("Arbre Y-SNP")} ${v.target.toUpperCase()}`;
    const f = families.find(x => x.slug === v.target);
    return `${t("Arbre généalogique")} ${f ? (ar ? f.nameAr || f.nameLat : f.nameLat || f.nameAr) || f.slug : v.target}`;
  };
  const groups = [];
  for (const v of list) {
    const k = `${v.kind}:${v.target}`;
    let g = groups.find(x => x.k === k);
    if (!g) groups.push(g = { k, name: treeName(v), views: [] });
    g.views.push(v);
  }
  const date = d => new Date(d).toLocaleDateString(locale(), { day: "numeric", month: "short", year: "numeric" });
  const remove = async v => {
    if (!confirm(t("Supprimer la vue « {{name}} » ?", { name: v.name }))) return;
    try { await api(`/api/views/${v.id}`, { method: "DELETE" }); load(); } catch (e) { setError(e.message); }
  };
  const href = v => viewUrl(v.kind, v.target, v.id);
  return (
    <div className="card my-views" id="views">
      <h2>☆ {t("Mes vues")}</h2>
      <p className="muted small">{t("Les affichages que vous avez enregistrés avec le bouton « Vues » d’un arbre. Vous seul les voyez.")}</p>
      {error && <p className="error small">{error}</p>}
      {groups.map(g => (
        <div key={g.k} className="sv-group">
          <h3>{g.name}</h3>
          <ul className="plain sv-mine">
            {g.views.map(v => (
              <li key={v.id} className={v.reachable ? "" : "sv-off"}>
                {v.reachable ? <Link to={href(v)} onClick={e => { if (e.button || e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); openSavedView(v.id, navigate).catch(() => navigate(href(v))); }}><bdi>{v.name}</bdi></Link> : <span><bdi>{v.name}</bdi> <span className="muted small">· {t("arbre non accessible")}</span></span>}
                {v.note && <span className="muted small" dir="auto"> — {v.note}</span>}
                <span className="muted small"> · {date(v.updatedAt)}</span>
                <button type="button" className="link-btn danger small" onClick={() => remove(v)} aria-label={`${t("Supprimer")} ${v.name}`}>{t("Supprimer")}</button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

// V0.6.17 — « Mes propositions »: changes proposed in the family tree, their status and the administrator’s message
function MyProposals() {
  const { t } = useTranslation();
  const [list, setList] = useState(null);
  const load = () => api("/api/me/proposals").then(d => setList(d.proposals)).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  useEffect(() => { if (list && location.hash === "#proposals") document.getElementById("proposals")?.scrollIntoView({ block: "start" }); }, [list]);
  if (!list || !list.length) return null;
  return (
    <div className="card my-proposals" id="proposals">
      <h2>{t("Mes propositions")}</h2>
      <p className="muted small">{t("L’arbre ne change qu’après la validation de l’administrateur.")}</p>
      <ul className="plain prop-mine">{list.map(p => <MyProposal key={p.id} p={p} onDone={load} />)}</ul>
    </div>
  );
}

function MyProposal({ p, onDone }) {
  const { t } = useTranslation();
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async () => {
    setBusy(true); setError("");
    try { await api(`/api/me/proposals/${p.id}`, { method: "PATCH", body: { reply } }); onDone(); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const summary = Object.entries(p.data).filter(([, v]) => v !== null && v !== "").map(([k, v]) => `${t(FIELDS[k] || k)} : ${showValue(t, k, v)}`).join(" · ");
  return (
    <li className={`prop-mine-item st-${p.status}`}>
      <div className="prop-head">
        <span className="prop-kind"><span aria-hidden="true">{KINDS[p.kind].icon}</span> {t(KINDS[p.kind].label)}</span>
        <span className={`prop-status st-${p.status}`}>{t(STATUS[p.status])}</span>
      </div>
      <p className="small"><bdi>{p.person}</bdi> <span className="muted">· {new Date(p.at).toLocaleDateString(locale(), { dateStyle: "medium" })}</span></p>
      {summary && <p className="muted small"><bdi>{summary}</bdi></p>}
      {p.note && <p className="small prop-note"><b>{t("Message de l’administrateur")} :</b> <bdi>{p.note}</bdi></p>}
      {p.status === "info" && (
        <div className="prop-reply">
          <textarea className="search" rows={2} maxLength={1000} placeholder={t("Votre réponse")} value={reply} onChange={e => setReply(e.target.value)} />
          {error && <p className="error small">{error}</p>}
          <button className="btn btn-primary btn-sm" disabled={busy || reply.trim().length < 2} onClick={send}>{t("Répondre")}</button>
        </div>
      )}
    </li>
  );
}

function FragmentGen({ label, g }) {
  return (<><dt>{label}</dt><dd>{g.nameLat && <bdi dir="ltr">{g.nameLat}</bdi>} {g.nameAr && <bdi dir="rtl" className="n-ar">{g.nameAr}</bdi>}</dd></>);
}
