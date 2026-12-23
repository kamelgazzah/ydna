import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { locale } from "../../i18n/index.js";

// V0.8.131 — report of an STR import (server/phylo/strReport.js): totals, new haplotypes compared with the database,
// table by written haplogroup with its place in the Y-SNP tree. Shown at the end of the import and, later, from the list
// of import batches (« 📊 Rapport »). No names: kit numbers, counts and haplogroups only.

const PAGE = 50;

function Where({ p }) {
  const { t } = useTranslation();
  if (!p) return <span className="muted">—</span>;
  const name = <bdi dir="ltr">{p.branch}</bdi>;
  const link = p.nodeId && p.tree ? <Link className="link" to={`/ysnp/${encodeURIComponent(p.tree)}?n=${p.nodeId}`} target="_blank" rel="noreferrer">{name}</Link> : name;
  if (p.kind === "node") return <span className="hpg-pos">≥ {link}</span>;
  if (p.kind === "upstream") return <span className="hpg-pos hpg-pos-up">↑ {t("au-dessus de la racine")}{p.branch && <> ({link})</>}</span>;
  if (p.kind === "outside") return <span className="hpg-pos-out">⤳ {t("autre lignée")} : {link}{p.treeName || p.tree ? <> (<bdi dir="auto">{p.treeName || p.tree}</bdi>)</> : null}</span>;
  if (p.kind === "suggest") return <span className="hpg-pos">{t("arbre proposé")} : {p.branch ? link : <bdi dir="auto">{p.treeName || p.tree}</bdi>}</span>;
  return <span className="warn-txt">{t("absent de l’arbre")}</span>;
}

export default function ImportReport({ report: r, name }) {
  const { t } = useTranslation();
  const loc = locale();
  const n = x => Number(x || 0).toLocaleString(loc);
  const [sort, setSort] = useState("n");
  const [q, setQ] = useState("");
  const [max, setMax] = useState(PAGE);
  const rows = useMemo(() => {
    if (!r) return [];
    const s = q.trim().toLowerCase();
    const xs = r.byHaplo.filter(g => !s || String(g.haplo || "").toLowerCase().includes(s) || String(g.position?.branch || "").toLowerCase().includes(s));
    const by = {
      haplo: (a, b) => String(a.haplo ?? "\uffff").localeCompare(String(b.haplo ?? "\uffff")),
      n: (a, b) => b.n - a.n, created: (a, b) => b.created - a.created, novel: (a, b) => b.novel - a.novel,
      twins: (a, b) => b.twins - a.twins, dup: (a, b) => b.dup - a.dup,
      pos: (a, b) => String(a.position?.kind || "z").localeCompare(String(b.position?.kind || "z")) || String(a.position?.branch || "").localeCompare(String(b.position?.branch || "")),
    }[sort];
    return [...xs].sort((a, b) => by(a, b) || b.n - a.n);
  }, [r, q, sort]);
  if (!r) return null;
  const T = r.totals, H = r.haplo;
  const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
  const csv = () => {
    const cell = v => { const s = String(v ?? ""); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = [[`Haplogroupe`, `Kits`, `Créés`, `Nouveaux haplotypes`, `Jumeaux d’un kit existant`, `Doublons dans le fichier`, `Position`, `Branche`, `Arbre`].join(";")];
    for (const g of rows) lines.push([g.haplo || "", g.n, g.created, g.novel, g.twins, g.dup, g.position?.kind || "", g.position?.branch || "", g.position?.tree || ""].map(cell).join(";"));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `rapport-import-${name || "str"}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const th = (k, label) => <th aria-sort={sort === k ? (k === "haplo" || k === "pos" ? "ascending" : "descending") : undefined}>
    <button type="button" className="link-btn" onClick={() => setSort(k)}>{label}{sort === k ? " ▾" : ""}</button></th>;
  const absent = r.byHaplo.filter(g => g.haplo && g.position?.kind === "unknown").length;
  return (
    <section className="str-report" aria-label={t("Rapport d’import")}>
      <h4>📊 {t("Rapport d’import")} {r.at && <small className="muted">{new Date(r.at).toLocaleString(loc)}</small>}</h4>
      {r.approx && <p className="small warn-txt" role="note">⚠ {t("Rapport reconstitué après coup : approximatif (valeurs STR d’aujourd’hui, comparées aux kits créés avant ce lot ; kits mis à jour comptés comme déjà présents).")}</p>}
      <div className="str-report-tiles">
        <div><strong>{n(T.lines)}</strong><span>{t("lignes lues")}</span></div>
        <div><strong>{n(T.haplotypes)}</strong><span>{t("haplotypes dans le fichier")}</span></div>
        <div><strong>{n(T.create)}</strong><span>{t("kits créés")}</span></div>
        <div><strong>{n(T.update)}</strong><span>{t("kits mis à jour")}</span></div>
        <div><strong>{n(T.nothing + T.existing)}</strong><span>{t("kits déjà présents")}</span></div>
        {(T.refused + T.skipped + T.declined) > 0 && <div><strong>{n(T.refused + T.skipped + T.declined)}</strong><span>{t("refusés ou ignorés")}</span></div>}
        <div className="str-report-new"><strong>{n(H.novel)}</strong><span>{t("nouveaux haplotypes")}</span></div>
      </div>
      <p className="small">
        {t("Parmi les {{c}} kit(s) créé(s) comparé(s) : {{a}} nouveau(x) haplotype(s) ({{p}} %), {{b}} jumeau(x) d’un kit déjà dans la base, {{d}} doublon(s) dans le fichier.",
          { c: n(H.compared), a: n(H.novel), p: pct(H.novel, H.compared), b: n(H.twins), d: n(H.dup) })}
        {H.few > 0 && ` ${t("{{n}} kit(s) avec trop peu de valeurs pour comparer.", { n: n(H.few) })}`}
        {T.refused + T.skipped > 0 && ` ${t("{{r}} ligne(s) refusée(s), {{s}} sans haplotype (moins de 12 valeurs) ignorée(s).", { r: n(T.refused), s: n(T.skipped) })}`}
      </p>
      <p className="muted small">{t("Un haplotype est déjà connu quand un autre kit de la base (tous arbres) a les mêmes valeurs sur tous les marqueurs qu’ils ont en commun, avec au moins {{m}} valeurs communes. Base comparée : {{n}} kit(s).", { m: r.minCommon, n: n(H.base) })}</p>
      <details className="str-report-haplo" open={r.byHaplo.length <= 30}>
        <summary><strong>{t("Par haplogroupe écrit")}</strong> <span className="muted">({n(r.byHaplo.length)}{absent ? ` · ${t("{{n}} absent(s) de l’arbre", { n: absent })}` : ""})</span></summary>
        <div className="pred-row">
          <label className="small">{t("Haplogroupe")}<input value={q} onChange={e => { setQ(e.target.value); setMax(PAGE); }} dir="ltr" placeholder="J-L192" maxLength={60} /></label>
          <button type="button" className="btn btn-ghost btn-sm" onClick={csv}>⬇ CSV</button>
        </div>
        <div className="table-wrap"><table className="str-report-table">
          <thead><tr>{th("haplo", t("Haplogroupe"))}{th("n", t("Kits"))}{th("created", t("Créés"))}{th("novel", t("Nouveaux haplotypes"))}{th("twins", t("Jumeaux"))}{th("dup", t("Doublons"))}{th("pos", t("Position dans l’arbre"))}</tr></thead>
          <tbody>{rows.slice(0, max).map(g => (
            <tr key={g.haplo || "-"}>
              <td>{g.haplo ? <bdi dir="ltr">{g.haplo}</bdi> : <span className="muted">{t("(sans haplogroupe)")}</span>}</td>
              <td className="num">{n(g.n)}</td><td className="num">{n(g.created)}</td><td className="num"><strong>{n(g.novel)}</strong></td>
              <td className="num">{n(g.twins)}</td><td className="num">{n(g.dup)}</td>
              <td>{g.haplo || g.position ? <Where p={g.position} /> : "—"}</td>
            </tr>))}</tbody>
        </table></div>
        {rows.length > max && <button type="button" className="link-btn" onClick={() => setMax(max + PAGE)}>{t("Afficher plus")} ({n(rows.length - max)})</button>}
      </details>
      {r.pairs?.length > 0 && <details className="str-report-pairs">
        <summary>{t("Kits jumeaux d’un kit existant")} <span className="muted">({n(H.twins)}{r.pairsCut ? ` · ${t("{{n}} premiers", { n: n(r.pairs.length) })}` : ""})</span></summary>
        <ul className="small">{r.pairs.map((x, i) => <li key={i}><bdi dir="ltr">{x.kit || "—"}</bdi> = {x.twinTree ? <bdi dir="ltr">{x.twin || "—"}</bdi> : <span className="muted">{t("un kit d’un autre arbre")}</span>}
          {x.haplo && <span className="muted"> · <bdi dir="ltr">{x.haplo}</bdi></span>}</li>)}</ul>
      </details>}
    </section>
  );
}

/** the report of a batch, loaded on demand (list of import batches); « Reconstituer le rapport » for an old batch */
export function BatchReport({ batch, onChanged }) {
  const { t } = useTranslation();
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { api(`/api/phylo/str-batches/${batch.id}/report`).then(setD).catch(e => setError(e.message)); }, [batch.id]);
  const rebuild = async () => {
    setBusy(true); setError("");
    try { setD(await api(`/api/phylo/str-batches/${batch.id}/report`, { method: "POST" })); onChanged?.(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  return (
    <div className="str-report-box">
      {!d && !error && <p className="muted small">{t("Chargement…")}</p>}
      {d && !d.report && <p className="small">{t("Ce lot a été importé avant les rapports d’import.")}{" "}
        <button type="button" className="btn btn-primary btn-sm" onClick={rebuild} disabled={busy}>{busy ? t("Calcul…") : t("Reconstituer le rapport")}</button>
        <span className="muted"> {t("(approximatif : comparé aux kits créés avant ce lot)")}</span></p>}
      {d?.report && <ImportReport report={d.report} name={batch.id} />}
      {d?.report?.approx && <p className="small"><button type="button" className="link-btn" onClick={rebuild} disabled={busy}>↻ {t("Recalculer")}</button></p>}
      {error && <p className="error small">{t(error)}</p>}
    </div>
  );
}
