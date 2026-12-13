import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Raphael from "raphael";
import "../../vendor/treant/Treant.css";
import treantUrl from "../../vendor/treant/Treant.min.js?url";
import { ancestors, nameOf } from "../../lib/tree.js";
import { loadJson, saveJson, store } from "../../lib/viewstate.js";

// View "Site public": the exact display of the public msaken site (msaken_tree.html + js/msaken_tree_js.js):
// same library (Treant.js + Raphael), same chart settings, same boxes, same +/− buttons (all folded but the root on
// first display, state remembered), same person popup (name, ID, man/woman, father, grandfather, comment, photo).
// Added for ydna: the click also opens the person card (editing for the admin), search centres the person.
// The exact Treant file of the public site is loaded as a classic script (it sets window.Treant)
if (!window.Raphael) window.Raphael = Raphael;
let loading = null;
const loadTreant = () => loading || (loading = window.Treant ? Promise.resolve(window.Treant) : new Promise((ok, ko) => {
  const s = document.createElement("script");
  s.src = treantUrl; s.async = true;
  s.onload = () => (window.Treant ? ok(window.Treant) : ko(new Error("Treant")));
  s.onerror = () => { loading = null; ko(new Error("Treant")); };
  document.head.appendChild(s);
}));

const PHOTO_BASE = "https://kamelgazzah.github.io/msaken";   // photos of the public site ("/img/x.jpg")

export default function PublicView({ t, full, family, script, selected, onSelect, focus, openAll = false, scopeKey = "all" }) {
  const { t: tt } = useTranslation();
  const boxId = "pub-tree-" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const wrapRef = useRef(null);
  const recenter = useRef(null);
  const selRef = useRef(selected);
  const [popup, setPopup] = useState(null);       // { p, x, y }
  const [Treant, setTreant] = useState(() => window.Treant || null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { if (!Treant) loadTreant().then(T => setTreant(() => T)).catch(() => setFailed(true)); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const lookup = full || t;                       // father / grandfather even outside a partial view
  const root = t.roots[0];
  // V0.8.31: several lines with no link between them, or persons alone in this tree: a box of the family above them
  // (and a box « Non rattachés (n) » above the persons alone), so that nobody of the tree is left out
  const tops = [...t.roots, ...t.loose];
  const multi = tops.length > 1;
  const topIds = new Set(tops.map(p => p.id));
  const storeKey = `tree.public.hidden.${family?.slug}.${scopeKey}`;
  const scrollKey = `tree.public.scroll.${family?.slug}.${scopeKey}`;
  const scrollRestored = useRef(false);   // V0.5.5: the remembered scroll position is restored once, after the first drawing

  const [hidden, setHidden] = useState(() => {
    if (openAll) return new Set();
    try {
      const s = JSON.parse(store.get(storeKey) || "null");
      if (Array.isArray(s)) return new Set(s.filter(id => t.byId.has(id)));   // [] = everything unfolded
    } catch { /* ignore */ }
    // like the site: every person folded except the root
    return new Set([...t.byId.keys()].filter(id => !topIds.has(id)));
  });
  useEffect(() => { store.set(storeKey, JSON.stringify([...hidden])); }, [hidden, storeKey]);

  const label = p => (p.masked ? nameOf(p, script === "lat" ? "lat" : "ar") : script === "lat" ? p.nameLat || p.nameAr : p.nameAr || p.nameLat);

  useEffect(() => {
    if (!root || !Treant) return;
    const build = (p, parentHidden = false) => {
      const isHidden = hidden.has(p.id) || parentHidden;
      const kids = isHidden ? [] : t.children.get(p.id) || [];
      return {
        text: { name: label(p) },
        HTMLclass: p.gender === "M" ? "node male" : "node female",
        HTMLid: `${boxId}-n${p.id}`,
        children: kids.map(c => build(c, isHidden)),
      };
    };
    const el = document.getElementById(boxId);
    el.innerHTML = "";
    const chart = new Treant({
      chart: {
        container: "#" + boxId,
        rootOrientation: "NORTH",
        connectors: { type: "step" },
        nodeAlign: "CENTER",
        levelSeparation: 25,
        siblingSeparation: 7,
        animateOnInit: false,
        callback: {
          onTreeLoaded: () => {
            for (const p of t.byId.values()) {
              const n = document.getElementById(`${boxId}-n${p.id}`);
              if (!n) continue;
              n.classList.toggle("has-hidden-children", hidden.has(p.id));
              n.classList.toggle("sel", p.id === selRef.current);
              n.title = p.masked ? "" : [p.nameAr, p.nameLat].filter(Boolean).join(" · ");
              n.addEventListener("click", e => {
                e.stopPropagation();
                const r = wrapRef.current.getBoundingClientRect();
                const w = wrapRef.current;
                setPopup({ p, x: Math.min(e.clientX - r.left + w.scrollLeft + 10, w.scrollLeft + r.width - 210),
                  y: Math.max(w.scrollTop + 10, e.clientY - r.top + w.scrollTop + 10) });
                onSelect(p);
              });
              if (t.children.has(p.id)) {
                const b = document.createElement("button");
                b.className = "toggle-btn";
                b.type = "button";
                b.textContent = hidden.has(p.id) ? "+" : "−";
                b.setAttribute("aria-label", hidden.has(p.id) ? tt("Déplier") : tt("Replier"));
                b.addEventListener("click", e => {
                  e.stopPropagation();
                  recenter.current = p.id;
                  setHidden(h => { const s = new Set(h); s.has(p.id) ? s.delete(p.id) : s.add(p.id); return s; });
                });
                n.appendChild(b);
              }
            }
            if (!scrollRestored.current) {
              scrollRestored.current = true;
              const sp = loadJson(scrollKey), w = wrapRef.current;
              if (sp && w && !recenter.current) {
                w.scrollLeft = sp.left || 0; w.scrollTop = sp.top || 0;
                const inner = document.getElementById(boxId);   // the box of the site scrolls too (overflow: auto)
                if (inner) { inner.scrollLeft = sp.innerLeft || 0; inner.scrollTop = sp.innerTop || 0; }
                return;
              }
            }
            const target = recenter.current && document.getElementById(`${boxId}-n${recenter.current}`);
            if (target) target.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
            recenter.current = null;
          },
        },
      },
      nodeStructure: multi ? {
        text: { name: (script === "lat" ? family?.nameLat || family?.nameAr : family?.nameAr || family?.nameLat) || family?.slug || "" },
        HTMLclass: "node family", HTMLid: `${boxId}-family`,
        children: [...t.roots.map(r => build(r)), ...(t.loose.length ? [{
          text: { name: `${script === "lat" ? tt("Non rattachés") : "غير مرتبطين"} (${t.loose.length})` },
          HTMLclass: "node family loose", HTMLid: `${boxId}-loose`, children: t.loose.map(r => build(r)) }] : [])],
      } : build(root),
    });
    return () => { try { chart.destroy(); } catch { /* already gone */ } };
  }, [t, hidden, script, boxId, Treant]);

  // selection: only the highlight changes (no redraw, the scroll position is kept)
  useEffect(() => {
    selRef.current = selected;
    document.querySelectorAll(`#${boxId} .node.sel`).forEach(n => n.classList.remove("sel"));
    if (selected != null) document.getElementById(`${boxId}-n${selected}`)?.classList.add("sel");
  }, [selected, boxId]);   // eslint-disable-line react-hooks/exhaustive-deps

  // search / link in the card: unfold the path and centre the person
  useEffect(() => {
    if (!focus?.id || !t.byId.has(focus.id)) return;
    const p = t.byId.get(focus.id);
    setHidden(h => { const s = new Set(h); for (const a of ancestors(t.byId, p)) s.delete(a.id); return s; });
    recenter.current = p.id;
    setPopup(null);
  }, [focus?.n]);   // eslint-disable-line react-hooks/exhaustive-deps

  // close the popup on any click outside it
  useEffect(() => {
    if (!popup) return;
    const close = e => { if (!e.target.closest?.(".popup-person")) setPopup(null); };
    const id = setTimeout(() => document.addEventListener("click", close), 0);
    return () => { clearTimeout(id); document.removeEventListener("click", close); };
  }, [popup]);

  const saveScroll = () => {
    const w = wrapRef.current, inner = document.getElementById(boxId);
    if (!scrollRestored.current || !w) return;
    saveJson(scrollKey, { left: w.scrollLeft, top: w.scrollTop, innerLeft: inner?.scrollLeft || 0, innerTop: inner?.scrollTop || 0 });
  };
  const unfoldAll = () => setHidden(new Set());
  const foldAll = () => setHidden(new Set([...t.byId.keys()].filter(id => !topIds.has(id))));

  if (failed) return <div className="card error">{tt("Cette vue n’a pas pu s’afficher.")}</div>;
  const pp = popup?.p, father = pp && lookup.byId.get(pp.fatherId), grand = father && lookup.byId.get(father.fatherId);
  const photo = pp?.photoUrl && (/^https?:/.test(pp.photoUrl) ? pp.photoUrl : PHOTO_BASE + (pp.photoUrl.startsWith("/") ? "" : "/") + pp.photoUrl);
  return (
    <div className="viz-wrap pub-wrap">
      <div className="viz-tools">
        <button className="btn btn-ghost btn-sm" onClick={foldAll}>{tt("Replier")}</button>
        <button className="btn btn-ghost btn-sm" onClick={unfoldAll}>{tt("Tout déplier")}</button>
        <span className="muted small hide-mobile">{tt("Affichage identique au site public msaken")}</span>
      </div>
      <div className="pub-scroll" ref={wrapRef} onScroll={saveScroll}>
        <div id={boxId} className="pub-tree" dir="ltr" onScroll={saveScroll} />
        {pp && (
          <div className="popup-person" style={{ left: Math.max(10, popup.x), top: popup.y }}>
            <div style={{ direction: "rtl", textAlign: "right", fontFamily: "'Amiri', 'Scheherazade', serif" }}>
              <div className="close-btn" role="button" tabIndex={0} onClick={() => setPopup(null)}>✖</div>
              <div>
                <h3>{label(pp)}</h3>
                {pp.sourceId != null && <div><strong>ID:</strong> {pp.sourceId}</div>}
                <div>{pp.gender === "M" ? "رجل" : "امرأة"}</div>
                <div><strong>الأب:</strong> {father ? label(father) : ""}</div>
                <div><strong>الجدّ:</strong> {grand ? label(grand) : ""}</div>
                <div>{pp.masked ? "" : pp.notes || ""}</div>
                {photo && <div style={{ marginTop: 8 }}><img src={photo} alt={label(pp)} style={{ maxWidth: 150, borderRadius: 4 }} /></div>}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
