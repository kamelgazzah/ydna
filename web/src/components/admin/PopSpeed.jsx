// V0.9.4 — Administration → Population → « ⚡ Vitesse des recherches »: trigram indexes (extension pg_trgm) on the expressions
// of « Nom de famille contenant… » (Arabic and Latin) and of the general search, built on demand (CONCURRENTLY: the list stays
// usable, several minutes for millions of rows), stopped, removed; and the slow searches noted by the server: route, duration,
// how it ended, and the NAMES of the filters used (never their values).
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";

const num = n => Number(n || 0).toLocaleString(locale());
const mb = b => `${(Number(b || 0) / 1048576).toLocaleString(locale(), { maximumFractionDigits: 1 })} Mo`;
const ROUTES = { persons: "Liste des personnes", "persons/count": "Total", summary: "Résumé", families: "Liste de noms", "tree-counts": "Arbres" };
const FILTERS = { q: "Rechercher", family: "Nom de famille", familyHas: "Nom de famille contenant", familyWord: "mot entier", clan: "Grande famille",
  father: "Père", grandfather: "Grand-père", firstKey: "Prénom", imada: "Imada", delegation: "Délégation", scope: "Périmètre", gender: "Sexe",
  inTree: "Dans l’arbre", clanVs: "Grande famille et nom de famille", script: "Écriture", named: "Nommés", homonym: "Homonymes", tree: "Arbre",
  of: "Liste", prefix: "Saisie" };
const ENDS = { ok: "terminée", abandon: "abandonnée", timeout: "trop longue", erreur: "erreur" };
const PHASES = { "building index: scanning table": "lecture de la table", "building index: loading tuples in tree": "écriture de l’index",
  "building index: sorting live tuples": "tri", "waiting for writers before build": "attente des écritures en cours",
  "waiting for writers before validation": "attente des écritures en cours", "index validation: scanning index": "validation",
  "index validation: scanning table": "validation", "waiting for old snapshots": "attente des lectures en cours" };

export default function PopSpeed({ onState }) {
  const { t } = useTranslation();
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => api("/api/admin/pop/search-speed").then(r => { setD(r); setError(""); onState?.(r); return r; }).catch(e => setError(e.message));
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!d?.job?.running) return;
    const id = setInterval(load, 2000);
    return () => clearInterval(id);
  }, [d?.job?.running]);
  const act = async (path, ask) => {
    if (ask && !window.confirm(ask)) return;
    setBusy(true); setError("");
    try { await api(`/api/admin/pop/search-speed/${path}`, { method: "POST", body: {} }); await load(); }
    catch (e) { setError(e.message); }
    setBusy(false);
  };
  if (!d) return error ? <p className="error">{t(error)}</p> : <p className="muted small">{t("Chargement…")}</p>;
  const ready = d.indexes.every(x => x.exists && x.valid), some = d.indexes.some(x => x.exists), job = d.job, running = !!job?.running;
  const p = d.progress, pct = p ? (p.blocksTotal > 0 ? p.blocksDone / p.blocksTotal : p.tuplesTotal > 0 ? p.tuplesDone / p.tuplesTotal : null) : null;
  const total = d.indexes.reduce((s, x) => s + x.bytes, 0);
  return (
    <div className="pop-speed">
      <p className="muted small">{t("Les index « trigrammes » accélèrent « Nom de famille contenant… » et « Rechercher » : la base trouve les noms qui contiennent les lettres tapées sans relire toute la table. Leur construction prend plusieurs minutes (la liste reste utilisable) et de la place sur le disque ; on peut les supprimer.")}</p>
      <p className="small">
        {t("Table : {{n}} personnes · {{s}}", { n: num(d.table.rows), s: mb(d.table.bytes) })} · {d.ext.installed
          ? t("extension pg_trgm {{v}} installée", { v: d.ext.installed })
          : d.ext.available ? t("extension pg_trgm disponible, pas encore installée") : <span className="error">{t("extension pg_trgm non disponible sur ce serveur")}</span>}
      </p>
      {!ready && !running && d.table.rows >= 200_000 && (
        <p className="pop-speed-warn small" role="note">⚠ {t("Index absents sur une table de {{n}} personnes : chaque recherche « contient » relit toute la table (plusieurs secondes). Construisez les index ci-dessous.", { n: num(d.table.rows) })}</p>
      )}
      <table className="table small pop-speed-idx">
        <thead><tr><th scope="col">{t("Index")}</th><th scope="col">{t("État")}</th><th scope="col" className="num">{t("Taille")}</th></tr></thead>
        <tbody>{d.indexes.map(x => (
          <tr key={x.name}><td>{t(x.label)}</td>
            <td>{running && job.step === x.name ? <span className="pop-speed-run">{t("en construction")}</span>
              : !x.exists ? <span className="muted">{t("absent")}</span> : x.valid ? <span className="ok">✓ {t("prêt")}</span> : <span className="error">{t("inachevé")}</span>}</td>
            <td className="num">{x.exists ? mb(x.bytes) : "—"}</td></tr>))}</tbody>
        {some && <tfoot><tr><td colSpan={2}>{t("Total")}</td><td className="num">{mb(total)}</td></tr></tfoot>}
      </table>
      {running && (
        <p className="small pop-speed-progress" role="status">
          {job.kind === "build" ? t("Construction en cours") : t("Suppression en cours")} · <bdi dir="ltr">{job.step}</bdi>
          {p && <> · {t(PHASES[p.phase] || p.phase)}{pct != null && <> · {Math.round(pct * 100)} %</>}</>}
        </p>
      )}
      {job && !running && job.error && <p className="error small">{t(job.error)}</p>}
      {job && !running && !job.error && job.finishedAt && <p className="ok small">{job.kind === "build" ? t("Index construits.") : t("Index supprimés.")}</p>}
      {error && <p className="error small">{t(error)}</p>}
      <p className="pop-speed-acts">
        {!running && !ready && d.ext.available && <button type="button" className="btn btn-primary btn-sm" disabled={busy}
          onClick={() => act("build", t("Construire les index de recherche ? Plusieurs minutes, et de la place sur le disque (de l’ordre du tiers de la table)."))}>⚡ {t("Construire les index")}</button>}
        {running && job.kind === "build" && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => act("stop")}>{t("Arrêter")}</button>}
        {!running && some && <button type="button" className="btn btn-ghost btn-sm danger" disabled={busy}
          onClick={() => act("drop", t("Supprimer les index de recherche ? Les recherches redeviennent plus lentes ; la place est rendue."))}>{t("Supprimer les index")}</button>}
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={load}>↻ {t("Actualiser")}</button>
      </p>
      <h3>{t("Recherches lentes")} <small className="muted">{t("plus de {{s}} s, depuis le dernier démarrage du serveur", { s: num(d.slowMs / 1000) })}</small></h3>
      {!d.slow.length ? <p className="muted small">{t("Aucune recherche lente notée.")}</p> : (
        <div className="table-wrap">
          <table className="table small pop-speed-slow">
            <thead><tr><th scope="col">{t("Quand")}</th><th scope="col">{t("Requête")}</th><th scope="col" className="num">{t("Durée")}</th><th scope="col">{t("Fin")}</th><th scope="col">{t("Filtres utilisés")}</th></tr></thead>
            <tbody>{d.slow.map((x, i) => (
              <tr key={i}><td>{new Date(x.at).toLocaleString(locale(), { dateStyle: "short", timeStyle: "medium" })}</td>
                <td>{t(ROUTES[x.route] || x.route)}</td><td className="num">{num(Math.round(x.ms / 100) / 10)} s</td><td>{t(ENDS[x.end] || x.end)}</td>
                <td>{x.filters.length ? x.filters.map(f => t(FILTERS[f] || f)).join(", ") : <span className="muted">{t("aucun")}</span>}</td></tr>))}</tbody>
          </table>
        </div>
      )}
      <p className="muted small">{t("Seuls les noms des filtres sont notés, jamais les valeurs tapées.")}</p>
    </div>
  );
}
