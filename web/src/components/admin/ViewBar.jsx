import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";

// V0.8.91 — saved views of a zone of Administration → Population (chart of the statistics, list of persons, names of the
// synthesis), shared by all the administrators: pinned ones as chips, the others in « 📂 Vues » (search), « 💾 Enregistrer
// la vue… »; once a view is applied, a change shows « • modifiée » with « Mettre à jour » and « Enregistrer sous… ».
// Direct link: /admin?vue=<slug>#population (applied by the bar of its zone, which unfolds its section).
const stable = v => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])) : x));
export const viewLink = slug => `${location.origin}/admin?vue=${encodeURIComponent(slug)}#population`;

export default function ViewBar({ zone, current, onApply }) {
  const { t } = useTranslation();
  const [views, setViews] = useState(null);
  const [active, setActive] = useState(() => Number(localStorage.getItem(`pop.view.${zone}`)) || 0);
  const [saving, setSaving] = useState(null);   // { name, pinned, as: "new" }
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState(null);
  const bar = useRef(null), menu = useRef(null);
  const load = () => api(`/api/admin/pop/views?zone=${zone}`).then(d => setViews(d.views)).catch(e => setMsg({ error: e.message }));
  useEffect(() => { load(); }, [zone]);
  useEffect(() => { localStorage.setItem(`pop.view.${zone}`, String(active || "")); }, [active, zone]);
  useEffect(() => {   // the menu closes on a click elsewhere
    const close = e => { if (menu.current?.open && !menu.current.contains(e.target)) menu.current.open = false; };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const apply = v => { onApply(v.settings); setActive(v.id); setMsg(null); if (menu.current) menu.current.open = false; };
  // a direct link: the view of this zone is applied, its section unfolded and shown
  useEffect(() => {
    if (!views) return;
    const slug = new URLSearchParams(location.search).get("vue");
    const v = slug && views.find(x => x.slug === slug.toLowerCase());
    if (!v) return;
    apply(v);
    const u = new URL(location.href); u.searchParams.delete("vue"); history.replaceState(null, "", u);
    setTimeout(() => {
      const fold = bar.current?.closest(".pop-fold"), btn = fold?.querySelector(".pop-fold-btn");
      if (btn?.getAttribute("aria-expanded") === "false") btn.click();
      fold?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
  }, [views]);
  const view = views?.find(v => v.id === active);
  const dirty = !!view && stable(current) !== stable(view.settings);
  const act = (p, after) => p.then(x => { setMsg(null); after?.(x); return load(); }).catch(e => setMsg({ error: e.message }));
  const save = () => {
    const body = { zone, name: saving.name, settings: current, pinned: saving.pinned };
    act(api("/api/admin/pop/views", { method: "POST", body }), v => { setActive(v.id); setSaving(null); setMsg({ ok: t("Vue « {{n}} » enregistrée.", { n: v.name }) }); });
  };
  const update = () => act(api(`/api/admin/pop/views/${view.id}`, { method: "PATCH", body: { settings: current } }), () => setMsg({ ok: t("Vue « {{n}} » mise à jour.", { n: view.name }) }));
  const rename = v => { const n = prompt(t("Nouveau nom de la vue"), v.name); if (n?.trim() && n.trim() !== v.name) act(api(`/api/admin/pop/views/${v.id}`, { method: "PATCH", body: { name: n } })); };
  const pin = v => act(api(`/api/admin/pop/views/${v.id}`, { method: "PATCH", body: { pinned: !v.pinned } }));
  const del = v => confirm(t("Supprimer la vue « {{n}} » pour tous les administrateurs ?", { n: v.name })) &&
    act(api(`/api/admin/pop/views/${v.id}`, { method: "DELETE" }), () => { if (v.id === active) setActive(0); });
  const copy = v => navigator.clipboard?.writeText(viewLink(v.slug)).then(() => setMsg({ ok: t("Lien copié : {{u}}", { u: viewLink(v.slug) }) }), () => setMsg({ ok: viewLink(v.slug) }));
  const pinned = (views || []).filter(v => v.pinned);
  const shown = (views || []).filter(v => !q || v.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="view-bar" ref={bar}>
      {pinned.map(v => <button key={v.id} type="button" className={v.id === active ? "chip on" : "chip"} onClick={() => apply(v)} title={t("Appliquer la vue")}>★ {v.name}</button>)}
      <details className="view-menu" ref={menu}>
        <summary className="chip">📂 {t("Vues ({{n}})", { n: views?.length ?? 0 })}</summary>
        <div className="view-pop">
          <input type="search" placeholder={t("Chercher une vue")} value={q} onChange={e => setQ(e.target.value)} />
          {!shown.length && <p className="small muted">{views?.length ? t("Aucune vue ne correspond.") : t("Aucune vue enregistrée.")}</p>}
          <ul>{shown.map(v => (
            <li key={v.id} className={v.id === active ? "on" : ""}>
              <button type="button" className="link-btn view-name" onClick={() => apply(v)}>{v.name}</button>
              <span className="view-acts">
                <button type="button" className="link-btn" onClick={() => pin(v)} title={v.pinned ? t("Retirer des favorites") : t("Épingler")} aria-label={v.pinned ? t("Retirer des favorites") : t("Épingler")}>{v.pinned ? "★" : "☆"}</button>
                <button type="button" className="link-btn" onClick={() => copy(v)} title={t("Copier le lien")} aria-label={t("Copier le lien")}>🔗</button>
                <button type="button" className="link-btn" onClick={() => rename(v)} title={t("Renommer…")} aria-label={t("Renommer…")}>✎</button>
                <button type="button" className="link-btn danger" onClick={() => del(v)} title={t("Supprimer")} aria-label={t("Supprimer")}>🗑</button>
              </span>
              <span className="small muted view-by">{v.updatedBy || v.createdBy}</span>
            </li>))}</ul>
        </div>
      </details>
      {view && <span className="small view-current">{t("Vue : {{n}}", { n: view.name })}{dirty && <b className="view-dirty"> • {t("modifiée")}</b>}</span>}
      {view && dirty && <button type="button" className="btn btn-ghost btn-sm" onClick={update}>{t("Mettre à jour")}</button>}
      {!saving && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSaving({ name: "", pinned: true })}>💾 {view && dirty ? t("Enregistrer sous…") : t("Enregistrer la vue…")}</button>}
      {saving && (
        <span className="view-save">
          <input value={saving.name} maxLength={80} autoFocus placeholder={t("Nom de la vue")} onChange={e => setSaving(s => ({ ...s, name: e.target.value }))}
                 onKeyDown={e => { if (e.key === "Enter" && saving.name.trim()) save(); if (e.key === "Escape") setSaving(null); }} />
          <label className="small pop-check"><input type="checkbox" checked={saving.pinned} onChange={e => setSaving(s => ({ ...s, pinned: e.target.checked }))} /> {t("Épingler")}</label>
          <button type="button" className="btn btn-primary btn-sm" disabled={!saving.name.trim()} onClick={save}>{t("Enregistrer")}</button>
          <button type="button" className="link-btn small" onClick={() => setSaving(null)}>{t("Annuler")}</button>
        </span>
      )}
      {msg?.ok && <span className="small ok">{msg.ok}</span>}
      {msg?.error && <span className="small error">{msg.error}</span>}
    </div>
  );
}
