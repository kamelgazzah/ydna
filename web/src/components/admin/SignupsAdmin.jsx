import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { buildTree, lineage as lineageOf, searchKey } from "../../lib/tree.js";
import { LANGS, locale } from "../../i18n/index.js";
import PhyloRoles from "./PhyloRoles.jsx";
import { famLabel } from "../../lib/treeLabel.js";

// V0.6.0 — Administration → Demandes d'inscription: review each request, then
//   approve + link to a person of the tree (suggestions by lineage, or manual search), approve as guest, or reject.
const FILTERS = [["pending", "En attente"], ["approved", "Approuvées"], ["rejected", "Refusées"], ["", "Toutes"]];
const GEN_LABELS = ["Père", "Grand-père", "Arrière-grand-père"];

export default function SignupsAdmin({ onCount }) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState("pending");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(null);
  const load = () => api(`/api/admin/signups${filter ? `?status=${filter}` : ""}`)
    .then(d => { setData(d); onCount?.(d.counts.pending); }).catch(e => setError(e.message));
  useEffect(() => { setData(null); load(); }, [filter]);   // eslint-disable-line react-hooks/exhaustive-deps

  const fmt = d => (d ? new Date(d).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" }) : "");
  return (
    <div className="signups">
      <div className="seg" role="group" aria-label={t("Filtre")}>
        {FILTERS.map(([id, label]) => (
          <button key={id || "all"} className={filter === id ? "seg-btn active" : "seg-btn"} onClick={() => { setFilter(id); setOpen(null); }}>
            {t(label)}{id && data ? ` (${data.counts[id]})` : ""}
          </button>
        ))}
      </div>
      <p className="muted small">{t("Chaque demande crée un compte en attente : la personne ne peut se connecter qu’après votre approbation. Une demande ne crée jamais de personne dans l’arbre ; si la personne n’y figure pas encore, créez-la depuis la fiche de son père, puis rattachez-la.")}</p>
      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="muted">{t("Chargement…")}</p>}
      {data && data.requests.length === 0 && <div className="card muted">{t("Aucune demande.")}</div>}
      {data?.requests.map(r => (
        <div key={r.id} className={`card signup-card st-${r.status}`}>
          <div className="signup-head">
            <div>
              <h3>{r.firstNameLat && <bdi dir="ltr">{r.firstNameLat} {r.familyNameLat}</bdi>}{" "}{r.firstNameAr && <bdi dir="rtl" className="n-ar">{r.firstNameAr} {r.familyNameAr}</bdi>}</h3>
              <p className="lineage"><bdi>{r.lineageText}</bdi></p>
              <p className="muted small"><bdi dir="ltr">{r.email}</bdi> · {LANGS.find(l => l.id === r.lang)?.label} · {fmt(r.createdAt)}
                {" · "}{r.familySlug ? t("Arbre : {{f}}", { f: r.familySlug }) : r.familyOther ? t("Famille : {{f}}", { f: r.familyOther }) : t("Famille non précisée")}</p>
            </div>
            <div className="signup-state">
              <span className={`status st-${r.status === "approved" ? "active" : r.status === "rejected" ? "disabled" : "invited"}`}>
                {t({ pending: "En attente", approved: "Approuvée", rejected: "Refusée" }[r.status])}</span>
              <button className="btn btn-ghost btn-sm" onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? t("Fermer") : r.status === "pending" ? t("Examiner") : t("Détails")}</button>
            </div>
          </div>
          {r.status !== "pending" && (
            <p className="small">
              {r.status === "approved" && r.decision === "linked" && <>✓ {t("Rattaché(e) à")} <bdi><b>{r.personLineage}</b></bdi></>}
              {r.status === "approved" && r.decision === "guest" && <>✓ {t("Approuvé(e) comme invité")} <span className="muted">— {t("ne voit aucun arbre tant qu’il n’est pas rattaché (Détails → Rattacher)")}</span></>}
              {r.status === "rejected" && <>✕ {t("Refusée")}{r.reason ? ` — ${r.reason}` : ""}</>}
              <span className="muted"> · {r.decidedBy} · {fmt(r.decidedAt)}</span>
            </p>
          )}
          {open === r.id && <Review r={r} onDone={() => { setOpen(null); load(); }} />}
        </div>
      ))}
    </div>
  );
}

function Review({ r, onDone }) {
  const { t } = useTranslation();
  const [sug, setSug] = useState(null);
  const [pick, setPick] = useState(null);
  const [reason, setReason] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [phylo, setPhylo] = useState(null);      // V0.6.10: Y-SNP trees and roles chosen for this account
  const pending = r.status === "pending";
  const canLink = pending || r.status === "approved";   // V0.6.6: an approved guest (or linked member) can be (re)linked
  useEffect(() => { if (canLink) api(`/api/admin/signups/${r.id}/suggestions`).then(setSug).catch(e => setError(e.message)); }, [r.id, canLink]);
  const genLabel = i => (i < GEN_LABELS.length ? t(GEN_LABELS[i]) : t("Ancêtre (génération {{n}})", { n: i + 1 }));

  const act = async (path, body) => {
    setBusy(true); setError("");
    try { await api(`/api/admin/signups/${r.id}/${path}`, { method: "POST", body }); onDone(); }
    catch (e) { setError(e.message); }
    setBusy(false);
  };

  const Choice = ({ p, label }) => (
    <li>
      <label className={p.linkedTo ? "pick disabled" : "pick"}>
        <input type="radio" name={`pick-${r.id}`} disabled={!!p.linkedTo} checked={pick === p.id} onChange={() => setPick(p.id)} />
        <span><bdi dir="ltr">{p.lat}</bdi><br /><bdi dir="rtl" className="n-ar small">{p.ar}</bdi></span>
        {label && <span className="score">{label}</span>}
        {p.linkedTo && <span className="muted small"> · {t("déjà rattaché(e) à {{e}}", { e: p.linkedTo })}</span>}
      </label>
      <a className="small" href={`/tree?f=${encodeURIComponent(r.familySlug || "")}&p=${p.id}`} target="_blank" rel="noreferrer">{t("voir dans l’arbre")} ↗</a>
    </li>
  );

  return (
    <div className="signup-review">
      <div className="grid2">
        <dl className="kv">
          <dt>{t("Prénom")}</dt><dd><bdi dir="ltr">{r.firstNameLat}</bdi> <bdi dir="rtl" className="n-ar">{r.firstNameAr}</bdi></dd>
          <dt>{t("Nom de famille")}</dt><dd><bdi dir="ltr">{r.familyNameLat}</bdi> <bdi dir="rtl" className="n-ar">{r.familyNameAr}</bdi></dd>
          {r.lineage.map((g, i) => (<span key={i} style={{ display: "contents" }}><dt>{genLabel(i)}</dt><dd><bdi dir="ltr">{g.nameLat}</bdi> <bdi dir="rtl" className="n-ar">{g.nameAr}</bdi></dd></span>))}
          {r.notes && <><dt>{t("Précisions")}</dt><dd><bdi>{r.notes}</bdi></dd></>}
        </dl>
        {canLink && (
          <div>
            <h4>{pending || r.decision !== "linked" ? t("Rattacher à une personne de l’arbre") : t("Changer le rattachement")}</h4>
            {!sug && !error && <p className="muted small">{t("Recherche des correspondances…")}</p>}
            {sug && (
              <>
                {sug.persons.length > 0 && (<>
                  <p className="small"><b>{t("Personnes correspondantes")}</b> <span className="muted">— {t("même prénom ; score = générations qui correspondent")}</span></p>
                  <ul className="picks">{sug.persons.map(p => <Choice key={p.id} p={p} label={t("{{s}}/{{n}} générations", { s: p.score, n: p.of })} />)}</ul>
                </>)}
                {sug.fathers.length > 0 && (<>
                  <p className="small"><b>{t("Pères possibles")}</b> <span className="muted">— {t("si la personne n’est pas encore dans l’arbre : créez-la comme enfant de son père, puis rattachez-la")}</span></p>
                  <ul className="picks">{sug.fathers.map(p => <Choice key={p.id} p={p} label={t("{{s}}/{{n}} générations", { s: p.score, n: p.of })} />)}</ul>
                </>)}
                {!sug.persons.length && !sug.fathers.length && <p className="muted small">{t("Aucune correspondance automatique.")}</p>}
              </>
            )}
            <ManualSearch slug={r.familySlug} pick={pick} setPick={setPick} />
          </div>
        )}
      </div>
      {r.status !== "rejected" && r.userId && <PhyloRoles userId={r.userId} onChange={pending ? setPhylo : undefined} />}
      {error && <p className="error">{error}</p>}
      {!pending && canLink && (
        <div className="actions wrap">
          <button className="btn btn-primary btn-sm" disabled={busy || !pick || pick === r.personId} onClick={() => act("link", { personId: pick })}>✓ {t("Rattacher")}</button>
        </div>
      )}
      {pending && (
        <div className="actions wrap">
          <button className="btn btn-primary btn-sm" disabled={busy || !pick} onClick={() => act("approve", { mode: "link", personId: pick, ...(phylo ? { phylo } : {}) })}>✓ {t("Approuver et rattacher")}</button>
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => act("approve", { mode: "guest", ...(phylo ? { phylo } : {}) })}>✓ {t("Approuver comme invité")}</button>
          {!rejecting
            ? <button className="btn btn-ghost btn-sm danger" disabled={busy} onClick={() => setRejecting(true)}>✕ {t("Refuser")}</button>
            : (
              <span className="reject-box">
                <input value={reason} onChange={e => setReason(e.target.value)} maxLength={500} placeholder={t("Motif (facultatif, communiqué à la personne)")} />
                <button className="btn btn-ghost btn-sm danger" disabled={busy} onClick={() => act("reject", { reason })}>{t("Confirmer le refus")}</button>
                <button className="link-btn" onClick={() => setRejecting(false)}>{t("Annuler")}</button>
              </span>
            )}
        </div>
      )}
    </div>
  );
}

// Free search among the persons of a tree (admin sees every tree)
function ManualSearch({ slug, pick, setPick }) {
  const { t } = useTranslation();
  const [fams, setFams] = useState([]);
  const [fam, setFam] = useState(slug || "");
  const [tree, setTree] = useState(null);
  const [q, setQ] = useState("");
  useEffect(() => { api("/api/tree/families").then(d => { setFams(d.families); if (!fam && d.families[0]) setFam(d.families[0].slug); }).catch(() => {}); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (fam) api(`/api/tree/families/${encodeURIComponent(fam)}`).then(d => setTree(buildTree(d.persons))).catch(() => setTree(null)); }, [fam]);
  const results = useMemo(() => {
    const k = searchKey(q.trim());
    if (!tree || k.length < 2) return [];
    return [...tree.byId.values()].filter(p => searchKey(p.nameAr).includes(k) || searchKey(p.nameLat).includes(k)).slice(0, 15);
  }, [q, tree]);
  return (
    <details className="manual-search">
      <summary className="small">{t("Chercher une autre personne dans l’arbre")}</summary>
      <div className="row">
        <select value={fam} onChange={e => setFam(e.target.value)} aria-label={t("Famille")}>{fams.map(f => <option key={f.slug} value={f.slug}>{famLabel(f)}</option>)}</select>
        <input className="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t("Rechercher un prénom (arabe ou latin)…")} />
      </div>
      <ul className="picks">
        {results.map(p => (
          <li key={p.id}><label className="pick">
            <input type="radio" checked={pick === p.id} onChange={() => setPick(p.id)} />
            <span><bdi dir="ltr">{lineageOf(tree.byId, p, "lat", 5)}</bdi><br /><bdi dir="rtl" className="n-ar small">{lineageOf(tree.byId, p, "ar", 5)}</bdi></span>
          </label></li>
        ))}
      </ul>
    </details>
  );
}
