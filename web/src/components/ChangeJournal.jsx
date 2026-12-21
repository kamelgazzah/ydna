import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.js";
import { locale } from "../i18n/index.js";
import { HelpLink } from "./help/Help.jsx";
import { ACTIONS as PHYLO_ACTIONS, summary as phyloSummary, canUndo } from "./ysnp/NodeAdmin.jsx";
import { ACTIONS as TREE_ACTIONS } from "./tree/PersonCard.jsx";

// V0.7.12 — journal of a whole tree (Y-SNP tree: admin and contributors; family trees: admin). One line per operation
// (the rows written together by one operation are grouped by the server and unfold here), filters on one row above
// the list (period, author, type, name; family for the family trees), « Charger plus », CSV export (admin).
// A click on a branch / person closes the panel and opens its card in the tree.

const PERIODS = [["", "Tout"], ["7", "7 jours"], ["30", "30 jours"], ["365", "12 mois"], ["custom", "Dates…"]];
const TYPES = {
  phylo: [["add", "Ajouts"], ["edit", "Modifications"], ["move", "Déplacements"], ["structure", "Découpages et insertions"], ["delete", "Suppressions et retraits"],
          ["snp", "SNP"], ["country", "Pays"], ["import", "Imports et mises à jour"], ["undo", "Annulations"]],
  tree: [["add", "Ajouts"], ["edit", "Modifications"], ["delete", "Suppressions et retraits"], ["marriage", "Mariages"], ["parents", "Parents"], ["import", "Imports"], ["trees", "Arbres"]],
};
const ROLES = { new: "nouvelle branche", parent: "branche mère", child: "branche fille", sibling: "branche sœur" };
// numbers and arrows only (« 2 → 3 / 6 »): left to right, also in Arabic
const dirOf = s => (/\p{L}/u.test(s) ? "auto" : "ltr");
const iso = d => d.toISOString().slice(0, 10);

/** Family trees: short text of a change */
const FIELDS = { first_name_ar: "prénom (arabe)", first_name_lat: "prénom (latin)", family_name_ar: "nom (arabe)", family_name_lat: "nom (latin)", gender: "sexe",
  living: "vivant / décédé", birth_year: "naissance", death_year: "décès", notes: "notes", father_id: "père", mother_id: "mère", photo_url: "photo", consent: "consentement" };
function treeSummary(r, t) {
  const c = r.changes || {};
  const val = v => (v == null || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));
  switch (r.action) {
    case "update": return Object.entries(c).filter(([k]) => k !== "marriage").map(([k, v]) => {
      const label = t(FIELDS[k] || k);
      if (v && typeof v === "object" && ("from" in v || "to" in v)) return /_id$/.test(k) ? `${label} ${t("modifié")}` : `${label} : ${val(v.from)} → ${val(v.to)}`;
      return label;
    }).join(" · ");
    case "create": return [c.first_name_ar, c.first_name_lat].filter(Boolean).join(" · ") + (c.spouseOf ? ` · ${t("conjoint(e)")}` : "");
    case "delete": return [c.first_name_ar, c.first_name_lat].filter(Boolean).join(" · ");
    case "reorder": return `${c.from} → ${c.to} / ${c.of}`;
    case "deceased-up": return t("{{n}} personne(s)", { n: (c.ids || []).length });
    case "parent-add": case "parent-remove": return `${c.role === "mother" ? t("mère") : t("père")}${c.created ? ` · ${t("créé(e)")}` : ""}`;
    case "marriage-add": return c.created ? t("conjoint(e) créé(e)") : "";
    case "marriage-update": return [c.marriage_year && `${t("année")} ${c.marriage_year}`, c.end_reason && t(c.end_reason === "divorce" ? "divorcés" : "veuvage")].filter(Boolean).join(" · ");
    case "import": case "reimport": return [c.family, c.filename, c.total && t("{{n}} personne(s)", { n: c.total })].filter(Boolean).join(" · ");
    // V0.8.30: trees of a person, renamed and deleted trees
    case "family-join": return c.moved ? t("{{from}} → {{to}}", { from: c.moved, to: c.family }) : `+ ${c.family}${c.created ? ` · ${t("arbre créé")}` : ""}`;
    case "family-leave": return c.moved ? t("{{from}} → {{to}}", { from: c.family, to: c.moved }) : `− ${c.family}`;
    case "family-rename": return t("{{from}} → {{to}}", { from: c.from, to: c.family });
    case "family-create": return c.family;   // V0.8.67
    case "family-delete": return [c.nameLat || c.nameAr || c.family, t("{{n}} personne(s) gardée(s)", { n: c.persons || 0 })].join(" · ");
    default: return "";
  }
}

function personLabel(p, ar) {
  if (!p) return null;
  const first = ar ? p.ar || p.lat : p.lat || p.ar, father = ar ? p.fatherAr || p.fatherLat : p.fatherLat || p.fatherAr;
  return { first: first || "?", father, family: ar ? p.familyAr || p.familyLat : p.familyLat || p.familyAr };
}

export default function ChangeJournal({ kind, url, title, admin, onOpen, onClose, families = null, onChanged = null }) {
  const { t, i18n } = useTranslation();
  const ar = i18n.language === "ar";
  const [period, setPeriod] = useState("30");
  const [from, setFrom] = useState(""), [to, setTo] = useState("");
  const [user, setUser] = useState("");
  const [type, setType] = useState("");
  const [q, setQ] = useState(""), [qq, setQq] = useState("");
  const [family, setFamily] = useState("");
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [openRows, setOpenRows] = useState(() => new Set());
  // V0.8.98 « ↶ Annuler » an operation of a Y-SNP tree (comment required; the server refuses if a later change depends on it)
  const [undoKey, setUndoKey] = useState(null);
  const [undoNote, setUndoNote] = useState("");
  const [undoErr, setUndoErr] = useState("");
  const [undoMsg, setUndoMsg] = useState("");
  const startUndo = r => { setUndoKey(undoKey === r.key ? null : r.key); setUndoNote(""); setUndoErr(""); setUndoMsg(""); };
  const doUndo = async r => {
    setBusy(true); setUndoErr("");
    try {
      const out = await api(`/api/phylo/log/${r.id}/undo`, { method: "POST", body: { comment: undoNote.trim() } });
      setUndoKey(null); setUndoMsg(t("Modification annulée : l’arbre est revenu à l’état d’avant."));
      onChanged?.(out.nodeId ?? out.parentId ?? null);
      await load();
    } catch (e) { setUndoErr(e.message); }
    setBusy(false);
  };
  const panelRef = useRef(null);
  useEffect(() => { const id = setTimeout(() => setQq(q.trim()), 300); return () => clearTimeout(id); }, [q]);
  useEffect(() => {
    const onKey = e => { if (e.key === "Escape" && !document.fullscreenElement) { e.stopPropagation(); onClose(); } };
    document.addEventListener("keydown", onKey, true);
    panelRef.current?.focus();
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const params = useMemo(() => {
    const p = new URLSearchParams();
    if (period === "custom") { if (from) p.set("from", from); if (to) p.set("to", to); }
    else if (period) p.set("from", iso(new Date(Date.now() - Number(period) * 864e5)));
    if (user) p.set("user", user);
    if (type) p.set("type", type);
    if (qq.length >= 2) p.set("q", qq);
    if (family) p.set("family", family);
    return p;
  }, [period, from, to, user, type, qq, family]);
  const sep = url.includes("?") ? "&" : "?";
  const load = async (before = null) => {
    setBusy(true); setError("");
    try {
      const p = new URLSearchParams(params);
      if (before) p.set("before", before);
      const r = await api(`${url}${sep}${p}`);
      setD(prev => (before && prev ? { ...r, rows: [...prev.rows, ...r.rows] } : r));
    } catch (e) { setError(e.message); }
    setBusy(false);
  };
  useEffect(() => { setOpenRows(new Set()); load(); }, [params]);   // eslint-disable-line react-hooks/exhaustive-deps

  const actions = kind === "phylo" ? PHYLO_ACTIONS : TREE_ACTIONS;
  const summarize = r => (kind === "phylo" ? phyloSummary(r) : treeSummary(r, t));
  const when = at => new Date(at).toLocaleString(locale(), { dateStyle: "short", timeStyle: "short" });
  const who = a => (a?.name || a?.email || t("système"));
  const Target = ({ r }) => {
    if (kind === "phylo") {
      if (!r.name) return <span className="muted">—</span>;
      return r.gone || r.nodeId == null
        ? <bdi dir="ltr" className={r.gone ? "jr-gone" : ""} title={r.gone ? t("branche supprimée") : undefined}>{r.name}</bdi>
        : <button type="button" className="link-btn jr-target" onClick={() => onOpen(r)}><bdi dir="ltr">{r.name}</bdi></button>;
    }
    const p = personLabel(r.person, ar);
    if (!p) return <span className="muted">{r.changes?.family || "—"}</span>;
    const label = <><bdi>{p.first}</bdi>{p.father && <span className="muted small"> · <bdi>{p.father}</bdi></span>}</>;
    return r.gone ? <span className="jr-gone" title={t("personne supprimée")}>{label}</span>
      : <button type="button" className="link-btn jr-target" onClick={() => onOpen(r)}>{label}</button>;
  };

  const exportCsv = async () => {
    setBusy(true);
    try {
      const p = new URLSearchParams(params); p.set("all", "1");
      const r = await api(`${url}${sep}${p}`);
      const esc = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const target = x => (kind === "phylo" ? x.name : x.person ? [x.person.ar, x.person.lat].filter(Boolean).join(" / ") : x.changes?.family) || "";
      const lines = [[t("Date"), t("Auteur de la modification"), t("E-mail"), t("Action"), kind === "phylo" ? t("Branche") : t("Personne"), t("Détail"), t("Lignes")].map(esc).join(",")];
      for (const x of r.rows) lines.push([new Date(x.at).toISOString(), x.author?.name, x.author?.email, t(actions[x.action] || x.action), target(x), summarize(x), x.n].map(esc).join(","));
      const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = `journal-${String(title).replace(/[^\p{L}\p{N}_-]+/gu, "_")}.csv`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) { setError(e.message); }
    setBusy(false);
  };
  // an unfolded row: its role in the operation (insertion: mother / daughter / sister branch), else its own detail when it differs
  const itemText = (x, r) => {
    const role = kind === "phylo" && ROLES[x.changes?.role];
    if (role) return t(role);
    const s = summarize({ ...x, action: x.action || r.action });
    return s === summarize(r) ? "" : s;
  };
  const toggleRow = k => setOpenRows(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });

  return (
    <div className="jr-back" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="jr-panel card" role="dialog" aria-modal="true" aria-label={t("Journal des modifications")} tabIndex={-1} ref={panelRef} dir={i18n.dir()}>
        <header className="jr-head">
          <h2>🕘 {t("Journal des modifications")} <small className="muted"><bdi dir="ltr">{title}</bdi></small></h2>
          <HelpLink topic={kind === "phylo" ? "ysnp-contribuer" : "arbre-editer"} section={kind === "phylo" ? 9 : 7} />
          <button type="button" className="help-close" onClick={onClose} aria-label={t("Fermer")}>✕</button>
        </header>
        <div className="jr-filters">
          <select value={period} onChange={e => setPeriod(e.target.value)} aria-label={t("Période")}>
            {PERIODS.map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}
          </select>
          {period === "custom" && <>
            <input type="date" value={from} onChange={e => setFrom(e.target.value)} aria-label={t("Du")} />
            <input type="date" value={to} onChange={e => setTo(e.target.value)} aria-label={t("Au")} />
          </>}
          <select value={user} onChange={e => setUser(e.target.value)} aria-label={t("Auteur de la modification")}>
            <option value="">{t("Tous les auteurs")}</option>
            {(d?.authors || []).map(a => <option key={a.key} value={a.key}>{a.name || a.email || t("système")}{admin && a.name && a.email ? ` (${a.email})` : ""} · {a.n}</option>)}
          </select>
          <select value={type} onChange={e => setType(e.target.value)} aria-label={t("Type")}>
            <option value="">{t("Tous les types")}</option>
            {TYPES[kind].map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}
          </select>
          {families && <select value={family} onChange={e => setFamily(e.target.value)} aria-label={t("Famille")}>
            <option value="">{t("Toutes les familles")}</option>
            {families.map(f => <option key={f.slug} value={f.slug}>{(ar ? f.nameAr || f.nameLat : f.nameLat || f.nameAr) || f.slug}</option>)}
          </select>}
          <input className="search jr-q" value={q} onChange={e => setQ(e.target.value)} placeholder={kind === "phylo" ? t("Branche, SNP…") : t("Nom d’une personne…")} aria-label={t("Rechercher dans le journal")} />
          {admin && <button type="button" className="btn btn-ghost btn-sm" onClick={exportCsv} disabled={busy || !d?.total}>{t("Exporter CSV")}</button>}
        </div>
        <p className="muted small jr-count" role="status">{d ? t("{{n}} opération(s)", { n: d.total }) : t("Chargement…")}</p>
        {error && <p className="error">{error}</p>}
        {undoMsg && <p className="ok small" role="status">{undoMsg}</p>}
        <div className="jr-list">
          {d && d.rows.length === 0 && <p className="muted">{t("Aucune modification pour ces filtres.")}</p>}
          {d && d.rows.length > 0 && (
            <table className="jr-table">
              <thead><tr><th>{t("Quand")}</th><th>{t("Qui")}</th><th>{t("Quoi")}</th><th>{kind === "phylo" ? t("Branche") : t("Personne")}</th><th>{t("Détail")}</th></tr></thead>
              <tbody>
                {d.rows.map(r => {
                  const open = openRows.has(r.key), more = r.items?.length || 0;
                  return [
                    <tr key={r.key} className="jr-row">
                      <td className="jr-when" data-l={t("Quand")}>{when(r.at)}</td>
                      <td className="jr-who" data-l={t("Qui")}>{who(r.author)}</td>
                      <td className="jr-what" data-l={t("Quoi")}><strong>{t(actions[r.action] || r.action)}</strong></td>
                      <td className="jr-where" data-l={kind === "phylo" ? t("Branche") : t("Personne")}><Target r={r} /></td>
                      <td className="jr-detail" data-l={t("Détail")}>
                        <span dir={dirOf(summarize(r))}>{summarize(r)}</span>
                        {more > 0 && <button type="button" className="link-btn jr-more" aria-expanded={open} onClick={() => toggleRow(r.key)}>
                          {open ? "▾" : "▸"} {t("{{n}} changements", { n: r.n })}</button>}
                        {kind === "phylo" && r.undoneAt && <span className="ph-badge jr-undone" title={when(r.undoneAt)}>{t("annulée")}</span>}
                        {kind === "phylo" && canUndo(r) && <button type="button" className="link-btn jr-undo" aria-expanded={undoKey === r.key} onClick={() => startUndo(r)}>↶ {t("Annuler")}</button>}
                      </td>
                    </tr>,
                    undoKey === r.key && (
                      <tr key={`${r.key}-undo`} className="jr-undo-row"><td colSpan={5}>
                        <form className="confirm-box" onSubmit={e => { e.preventDefault(); doUndo(r); }}>
                          <p className="small">{t("Annuler cette modification et revenir à l’état d’avant ? L’annulation est refusée si une modification plus récente en dépend.")}</p>
                          <label>{t("Commentaire (obligatoire)")}<textarea rows={2} maxLength={2000} value={undoNote} onChange={e => setUndoNote(e.target.value)} autoFocus /></label>
                          {undoErr && <p className="error">{undoErr}</p>}
                          <div className="actions">
                            <button className="btn danger-solid btn-sm" disabled={busy || undoNote.trim().length < 3}>↶ {t("Confirmer l’annulation")}</button>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setUndoKey(null)}>{t("Fermer")}</button>
                          </div>
                        </form>
                      </td></tr>
                    ),
                    open && (
                      <tr key={`${r.key}-items`} className="jr-items"><td colSpan={5}>
                        <ul>{r.items.map(x => <li key={x.id}><Target r={x} /> <span className="muted small" dir={dirOf(itemText(x, r))}>{itemText(x, r)}</span></li>)}</ul>
                      </td></tr>
                    ),
                  ];
                })}
              </tbody>
            </table>
          )}
          {d?.more && <div className="actions"><button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => load(d.rows[d.rows.length - 1].key)}>{busy ? "…" : t("Charger plus")}</button></div>}
        </div>
      </section>
    </div>
  );
}
