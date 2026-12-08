import { createContext, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { locale } from "../../i18n/index.js";
import { countryList, countryName } from "../../lib/countries.js";
import { api } from "../../lib/api.js";

// V0.7.10 — countries where a Y-SNP branch has been found, shown as small round flags (flag-icons, MIT, square SVG
// served as /flags/xx.svg — only the flags shown are loaded). A branch shows its OWN countries (bright) and, when its
// sub-branches are not shown (closed branch), the countries found only in its sub-branches (faded, dotted ring).
// Overlapping « avatar stack »: 3 flags at most (2 on a phone), then « +N »; the tooltip names them all.

export const flagUrl = code => `/flags/${String(code).toLowerCase()}.svg`;

/** id → { own: [codes], below: [codes found in sub-branches only] } for every branch of the whole tree */
export function computeFlags(tree) {
  const out = new Map();
  const walk = n => {
    const own = [...new Set((n.countries || []).map(c => c.code))];
    const sub = new Set();
    for (const c of n.children) { const r = walk(c); r.own.forEach(x => sub.add(x)); r.below.forEach(x => sub.add(x)); }
    const below = [...sub].filter(x => !own.includes(x));
    out.set(n.id, { own, below });
    return { own, below };
  };
  if (tree?.root) walk(tree.root);
  return out;
}

/** Shared by the views: flags of each branch, shown or not, and the « Pays » filter */
export const FlagsCtx = createContext({ show: false, of: () => null, filter: null, mark: () => null, max: 3 });
export const useFlags = () => useContext(FlagsCtx);

/** The context value: flags of the whole tree, the country filter (hit = the branch has it, path = above a hit) */
export function useFlagsValue(tree, show, filter) {
  const [phone, setPhone] = useState(() => typeof matchMedia === "function" && matchMedia("(max-width: 600px)").matches);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const m = matchMedia("(max-width: 600px)"), on = () => setPhone(m.matches);
    m.addEventListener?.("change", on);
    return () => m.removeEventListener?.("change", on);
  }, []);
  return useMemo(() => {
    const map = tree ? computeFlags(tree) : new Map();
    const any = [...map.values()].some(f => f.own.length);
    const hits = new Set(), path = new Set();
    if (filter && tree) {
      for (const n of tree.byId.values()) if (map.get(n.id)?.own.includes(filter)) {
        hits.add(n.id);
        for (let p = tree.byId.get(n.parentId); p; p = tree.byId.get(p.parentId)) path.add(p.id);
      }
    }
    return {
      any, show: show && any, max: phone ? 2 : 3, phone, filter, hits, path,
      /** flags of a branch; `closed` = its sub-branches are not shown (then the faded ones are added) */
      of: (id, closed) => {
        const f = map.get(id);
        if (!f) return null;
        const items = [...f.own.map(code => ({ code, own: true })), ...(closed ? f.below.map(code => ({ code, own: false })) : [])];
        return items.length ? items : null;
      },
      all: id => map.get(id) || { own: [], below: [] },
      /** class for the « Pays » filter: c-hit, c-path, c-dim (or "") */
      mark: id => (!filter ? "" : hits.has(id) ? "c-hit" : path.has(id) ? "c-path" : "c-dim"),
    };
  }, [tree, show, filter, phone]);
}

const tip = (items, t) => {
  const loc = locale(), own = items.filter(i => i.own), below = items.filter(i => !i.own);
  return [own.map(i => countryName(i.code, loc)).join(", "),
          below.length ? `${t("dans les sous-branches :")} ${below.map(i => countryName(i.code, loc)).join(", ")}` : ""].filter(Boolean).join(" · ");
};

/** HTML stack (list view, card): round flags overlapping, then « +N » */
export function FlagStack({ items, size = 18, max = 3, className = "" }) {
  const { t } = useTranslation();
  if (!items?.length) return null;
  const shown = items.length > max ? items.slice(0, max - 1) : items, more = items.length - shown.length;
  return (
    <span className={`flag-stack ${className}`} style={{ "--fs": `${size}px` }} title={tip(items, t)} role="img" aria-label={tip(items, t)}>
      {shown.map(i => <img key={i.code} src={flagUrl(i.code)} alt="" loading="lazy" className={i.own ? "flag" : "flag below"} />)}
      {more > 0 && <span className="flag more" dir="ltr">+{more}</span>}
    </span>
  );
}

/** <defs> of an SVG view: the round clip shared by every flag (objectBoundingBox: any size) */
export const FlagDefs = () => (
  <defs><clipPath id="ph-flag-clip" clipPathUnits="objectBoundingBox"><circle cx="0.5" cy="0.5" r="0.5" /></clipPath></defs>
);

/**
 * SVG stack: flags centred on y, starting at x (anchor "start": to the right, "end": to the left, "middle"), or along
 * a ray (`ray`: { angle, r } — circular tree: upright flags one after the other going outwards). Returns its width.
 */
export function SvgFlags({ items, x = 0, y = 0, size = 14, max = 3, anchor = "start", ray = null }) {
  const { t } = useTranslation();
  if (!items?.length) return null;
  const shown = items.length > max ? items.slice(0, max - 1) : items, more = items.length - shown.length;
  const step = size * 0.72, n = shown.length + (more > 0 ? 1 : 0), w = size + (n - 1) * step;
  const x0 = anchor === "end" ? x - w : anchor === "middle" ? x - w / 2 : x;
  const at = i => (ray ? { cx: (ray.r + size / 2 + i * step) * Math.cos(ray.angle), cy: (ray.r + size / 2 + i * step) * Math.sin(ray.angle) }
                       : { cx: x0 + size / 2 + i * step, cy: y });
  const r = size / 2;
  return (
    <g className="sflags">
      <title>{tip(items, t)}</title>
      {shown.map((it, i) => {
        const { cx, cy } = at(i);
        return (
          <g key={it.code} className={it.own ? "sflag" : "sflag below"}>
            <image href={flagUrl(it.code)} x={cx - r} y={cy - r} width={size} height={size} clipPath="url(#ph-flag-clip)" preserveAspectRatio="xMidYMid slice" />
            <circle className="sflag-ring" cx={cx} cy={cy} r={r} />
          </g>
        );
      })}
      {more > 0 && (() => { const { cx, cy } = at(shown.length); return (
        <g className="sflag more"><circle cx={cx} cy={cy} r={r} /><text x={cx} y={cy + size * 0.22} textAnchor="middle" style={{ fontSize: size * 0.58 }}>+{more}</text></g>); })()}
    </g>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Type-ahead country search: start of any word of the name (interface language), accents, case and Arabic hamza
// forms ignored, or the ISO code. ↑ ↓ to move, Enter to choose; `taken` countries are greyed with ✓.
// ---------------------------------------------------------------------------------------------------------------
const fold = s => String(s || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ـ/g, "");
const words = s => fold(s).split(/[\s\-'’().,]+/).filter(Boolean);

export function matchCountries(q, loc, limit = 8) {
  const f = fold(q).trim();
  if (!f) return [];
  const list = countryList(loc);
  const code = f.length === 2 ? list.filter(c => c.code.toLowerCase() === f) : [];
  const starts = list.filter(c => !code.includes(c) && fold(c.name).startsWith(f));
  const inner = list.filter(c => !code.includes(c) && !starts.includes(c) && words(c.name).some(w => w.startsWith(f)));
  return [...code, ...starts, ...inner].slice(0, limit);
}

export function CountryPicker({ onPick, taken = [], placeholder, label, autoFocus = false, keepOpen = true, className = "" }) {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const [openList, setOpenList] = useState(false);
  const id = useId(), inputRef = useRef(null);
  const loc = locale();
  const res = useMemo(() => matchCountries(q, loc), [q, loc]);
  useEffect(() => setI(0), [q]);
  const choose = c => {
    if (!c || taken.includes(c.code)) return;
    onPick(c.code);
    if (keepOpen) { setQ(""); inputRef.current?.focus(); } else { setQ(""); setOpenList(false); }
  };
  const key = e => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpenList(true); setI(x => Math.min(res.length - 1, x + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setI(x => Math.max(0, x - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); choose(res[i]); }
    else if (e.key === "Escape") { setQ(""); setOpenList(false); }
  };
  const show = openList && res.length > 0;
  return (
    <div className={`ctry-pick ${className}`}>
      <input ref={inputRef} className="search" value={q} autoFocus={autoFocus} placeholder={placeholder || t("Pays : premières lettres…")} aria-label={label || t("Chercher un pays")}
             role="combobox" aria-expanded={show} aria-controls={id} aria-autocomplete="list" aria-activedescendant={show ? `${id}-${i}` : undefined}
             onChange={e => { setQ(e.target.value); setOpenList(true); }} onKeyDown={key} onFocus={() => setOpenList(true)}
             onBlur={() => setTimeout(() => setOpenList(false), 150)} />
      {show && (
        <ul className="country-list" id={id} role="listbox">
          {res.map((c, k) => {
            const has = taken.includes(c.code);
            return (
              <li key={c.code} id={`${id}-${k}`} role="option" aria-selected={k === i} aria-disabled={has}
                  className={[k === i && "active", has && "taken"].filter(Boolean).join(" ")}
                  onMouseDown={e => { e.preventDefault(); choose(c); }} onMouseEnter={() => setI(k)}>
                <img src={flagUrl(c.code)} alt="" className="flag" /> <span>{c.name}</span> <small className="muted" dir="ltr">{c.code}</small>
                {has && <span className="country-ok" aria-label={t("déjà attribué")}>✓</span>}
              </li>
            );
          })}
        </ul>
      )}
      {q.trim() && !res.length && <p className="muted small country-none">{t("Aucun pays ne commence par « {{q}} ».", { q: q.trim() })}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Card block « Pays »: own countries (flag, name, source, ✕), those of the sub-branches (faded), « + Pays »
// ---------------------------------------------------------------------------------------------------------------
export function CountriesBlock({ node, canEdit, onReload, onFilter }) {
  const { t } = useTranslation();
  const fl = useFlags(), loc = locale();
  const [adding, setAdding] = useState(false);
  const [source, setSource] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setAdding(false); setMsg(""); }, [node.id]);
  const own = node.countries || [], below = fl.all ? fl.all(node.id).below : [];
  if (!canEdit && !own.length && !below.length) return null;
  const add = async code => {
    setBusy(true); setMsg("");
    try { await api(`/api/phylo/nodes/${node.id}/countries`, { method: "POST", body: { code, source: source.trim() } }); await onReload?.(node.id); }
    catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  const remove = async code => {
    if (!window.confirm(t("Retirer {{c}} des pays de {{b}} ?", { c: countryName(code, loc), b: node.name }))) return;
    setBusy(true); setMsg("");
    try { await api(`/api/phylo/nodes/${node.id}/countries/${code}`, { method: "DELETE" }); await onReload?.(node.id); }
    catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  return (
    <>
      <h3>{t("Pays")} {own.length > 0 && <small className="muted">{own.length}</small>}</h3>
      {own.length > 0
        ? <ul className="ph-countries">{own.map(c => (
            <li key={c.code}>
              <img src={flagUrl(c.code)} alt="" className="flag big" />
              <span className="ph-c-name"><button type="button" className="link-btn" onClick={() => onFilter?.(c.code)} title={t("Mettre en lumière les branches trouvées dans ce pays")}>{countryName(c.code, loc)}</button>
                {c.source && <small className="muted ph-c-src">{c.source}</small>}</span>
              {canEdit && <button type="button" className="link-btn danger" disabled={busy} onClick={() => remove(c.code)}
                                  aria-label={t("Retirer {{c}}", { c: countryName(c.code, loc) })} title={t("Retirer {{c}}", { c: countryName(c.code, loc) })}>✕</button>}
            </li>))}</ul>
        : <p className="muted small">{t("Aucun pays indiqué pour cette branche.")}</p>}
      {below.length > 0 && (
        <p className="small ph-c-below"><span className="muted">{t("Dans les sous-branches :")}</span>{" "}
          {below.map(code => <button key={code} type="button" className="ph-c-chip" onClick={() => onFilter?.(code)} title={countryName(code, loc)}>
            <img src={flagUrl(code)} alt="" className="flag below" /> {countryName(code, loc)}</button>)}</p>
      )}
      {canEdit && !adding && <button type="button" className="link-btn" onClick={() => setAdding(true)}>+ {t("Pays")}</button>}
      {canEdit && adding && (
        <div className="form ph-c-add">
          <CountryPicker onPick={add} taken={own.map(c => c.code)} autoFocus label={t("Ajouter un pays à {{b}}", { b: node.name })} />
          <input value={source} onChange={e => setSource(e.target.value)} maxLength={300} placeholder={t("Source publiée (facultatif) : article, projet, site…")}
                 aria-label={t("Source du pays (facultatif)")} />
          <p className="muted small">{t("Pays tirés de sources publiées. N’indiquez pas un pays connu par un seul testeur identifiable.")}</p>
          {msg && <p className="error">{msg}</p>}
          <div className="actions"><button type="button" className="btn btn-ghost btn-sm" onClick={() => { setAdding(false); setSource(""); }}>{t("Terminé")}</button></div>
        </div>
      )}
    </>
  );
}
