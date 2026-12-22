import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";

// V0.8.117 — the scientific article an STR batch comes from (administrator): an article of the Library, found by its words,
// or added here from its DOI (Crossref fills the form) or its address, with a summary. The article stays in the Library.
export const ARTICLE_ORIGIN = "Article scientifique";

/** « Ferri G., Rossi A. » + 2025 → « Ferri2025- » (prefix of the sample codes of the article) */
export function prefixOf(a) {
  const first = String(a?.authors || a?.title || "").split(/[,;]/)[0].trim().split(/\s+/).find(w => w.replace(/\./g, "").length > 1) || "";
  const w = first.normalize("NFKD").replace(/[^A-Za-z0-9]/g, "");
  return w ? `${w.slice(0, 16)}${a?.year || ""}-` : "";
}
export const citation = a => [a.authors && a.authors.split(/[,;]/).slice(0, 2).join(",") + (a.authors.split(/[,;]/).length > 2 ? " et al." : ""), a.year && `(${a.year})`, a.title].filter(Boolean).join(" ");

export default function ArticlePick({ value, onChange }) {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [found, setFound] = useState([]);
  const [form, setForm] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (value || form || q.trim().length < 2) { setFound([]); return; }
    const c = new AbortController();
    const h = setTimeout(() => api(`/api/library/articles?q=${encodeURIComponent(q.trim())}&limit=8`, { signal: c.signal }).then(d => setFound(d.items || [])).catch(() => {}), 250);
    return () => { clearTimeout(h); c.abort(); };
  }, [q, value, form]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const lookup = async () => {
    setError(""); setBusy(true);
    try {
      const d = await api(`/api/admin/library/doi?doi=${encodeURIComponent(form.doi)}`);
      if (d.existing) { onChange(await api(`/api/library/articles/${d.existing}`)); setForm(null); return; }
      setForm(f => ({ ...f, ...Object.fromEntries(Object.entries(d).filter(([k, v]) => v != null && k !== "existing")), summary: f.summary || d.summary || "" }));
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const create = async () => {
    setError(""); setBusy(true);
    try {
      const body = { doi: form.doi || undefined, title: form.title, authors: form.authors || "", journal: form.journal || "", year: form.year || null, url: form.url || "",
                     summary: form.summary || "", lang: form.lang || "en", visibility: "members" };
      const r = await api("/api/admin/library/articles", { method: "POST", body });
      onChange(await api(`/api/library/articles/${r.id}`)); setForm(null);
    } catch (e) {
      if (e.status === 409 && e.data?.existing) { onChange(await api(`/api/library/articles/${e.data.existing}`)); setForm(null); }
      else setError(e.message);
    } finally { setBusy(false); }
  };

  if (value) return (
    <div className="art-pick art-chosen small">
      📄 <bdi dir="auto"><strong>{citation(value)}</strong></bdi>{value.journal && <span className="muted"> · <bdi dir="auto">{value.journal}</bdi></span>}
      {value.url && <> · <a href={value.url} target="_blank" rel="noreferrer">{t("lien")}</a></>}
      {value.summary && <p className="muted art-sum" dir="auto">{value.summary}</p>}
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(null)}>{t("Changer d’article")}</button>
    </div>
  );
  return (
    <div className="art-pick small">
      {!form && <>
        <label>{t("Article de la Bibliothèque")}<input value={q} onChange={e => setQ(e.target.value)} placeholder={t("titre, auteur, DOI…")} dir="auto" /></label>
        {found.length > 0 && <ul className="art-found">{found.map(a => <li key={a.id}><button type="button" className="link-btn" onClick={() => { onChange(a); setQ(""); }}><bdi dir="auto">{citation(a)}</bdi></button></li>)}</ul>}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm({ doi: "", title: "", authors: "", journal: "", year: "", url: "", summary: "" })}>＋ {t("Nouvel article (DOI ou adresse)")}</button>
      </>}
      {form && <div className="art-form">
        <div className="ph-m-grid">
          <label>DOI<span className="art-doi"><input value={form.doi} onChange={e => set("doi", e.target.value)} placeholder="10.1016/…" dir="ltr" />
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy || !form.doi.trim()} onClick={lookup}>{t("Remplir depuis le DOI")}</button></span></label>
          <label>{t("Adresse (URL)")}<input value={form.url} onChange={e => set("url", e.target.value)} placeholder="https://…" dir="ltr" /></label>
          <label>{t("Titre")}<input value={form.title} onChange={e => set("title", e.target.value)} dir="auto" /></label>
          <label>{t("Auteurs")}<input value={form.authors} onChange={e => set("authors", e.target.value)} dir="auto" /></label>
          <label>{t("Revue")}<input value={form.journal} onChange={e => set("journal", e.target.value)} dir="auto" /></label>
          <label>{t("Année")}<input type="number" min={1800} max={2100} value={form.year} onChange={e => set("year", e.target.value)} /></label>
        </div>
        <label>{t("Résumé (facultatif)")}<textarea rows={3} value={form.summary} maxLength={3000} onChange={e => set("summary", e.target.value)} dir="auto" /></label>
        <p className="muted">{t("L’article est ajouté à la Bibliothèque (visible des membres), comme depuis Bibliothèque → Articles.")}</p>
        <div className="actions"><button type="button" className="btn btn-primary btn-sm" disabled={busy || !form.title.trim()} onClick={create}>{t("Ajouter l’article")}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm(null)}>{t("Annuler")}</button></div>
      </div>}
      {error && <p className="error small">{error}</p>}
    </div>
  );
}
