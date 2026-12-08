import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

// V0.6.8 — on phones and small tablets (≤ 900 px, CSS only) the card of the selected person / branch opens as a
// panel over the bottom of the screen ("bottom sheet"): the tree stays visible above it. States: "half" (default),
// "full", "min" (only the bar) and "closed". A new selection opens it again. On larger screens the bar is hidden
// and the card stays beside the tree.
export function useSheet(key) {
  const [state, setState] = useState(key == null ? "closed" : "half");
  useEffect(() => { setState(s => (key == null ? "closed" : s === "full" ? "full" : "half")); }, [key]);
  // V0.6.20: a form inside the card may ask for the whole screen (search with a list of results)
  useEffect(() => {
    const full = () => setState(s => (s === "closed" ? s : "full"));
    window.addEventListener(SHEET_FULL, full);
    return () => window.removeEventListener(SHEET_FULL, full);
  }, []);
  return [state, setState];
}

const SHEET_FULL = "smartdna:sheet-full";
/** V0.6.20 — phones: open the card panel on the whole screen and bring `el` (a search field) to its top */
export function revealInSheet(el) {
  if (typeof window === "undefined" || !window.matchMedia("(max-width: 900px)").matches || !el) return;
  const sheet = el.closest(".sheet");
  if (sheet && !sheet.classList.contains("sheet-full")) window.dispatchEvent(new Event(SHEET_FULL));
  setTimeout(() => {
    const box = (el.closest(".sheet-body") || sheet || document.documentElement).getBoundingClientRect();
    if (el.getBoundingClientRect().top - Math.max(box.top, 0) > 80) el.scrollIntoView({ block: "start", behavior: "smooth" });
  }, 300);
}

// Phones: bring the view (tree, list…) to the top of the screen, so that it stays visible above the panel
export function revealAboveSheet(selector) {
  if (typeof window === "undefined" || !window.matchMedia("(max-width: 900px)").matches) return;
  const el = document.querySelector(selector);
  if (!el) return;
  const top = el.getBoundingClientRect().top, header = document.querySelector("header")?.getBoundingClientRect().height || 0;
  if (top > window.innerHeight * 0.3 || top < header - 5) window.scrollTo({ top: window.scrollY + top - header - 6, behavior: "instant" });
}

/** Middle of the part of an element that is really visible (below the page header, above an open bottom panel),
 *  relative to the element: where a graphical view centres the selection. */
export function visibleCenter(el) {
  const r = el.getBoundingClientRect();
  let top = Math.max(r.top, 0), bottom = Math.min(r.bottom, window.innerHeight);
  const header = document.querySelector("header");
  if (header && getComputedStyle(header).position !== "static") top = Math.max(top, header.getBoundingClientRect().bottom);
  const sheet = document.querySelector(".sheet:not(.sheet-closed)");
  if (sheet && getComputedStyle(sheet).position === "fixed") bottom = Math.min(bottom, sheet.getBoundingClientRect().top);
  if (bottom - top < 80) return { x: r.width / 2, y: r.height / 2 };
  return { x: r.width / 2, y: (top + bottom) / 2 - r.top };
}

export function SheetBar({ state, setState, title }) {
  const { t } = useTranslation();
  const next = { half: "full", full: "min", min: "half", closed: "half" }[state];
  return (
    <div className="sheet-bar">
      <button type="button" className="sheet-handle" onClick={() => setState(next)}
              aria-label={state === "min" ? t("Agrandir la fiche") : state === "half" ? t("Agrandir la fiche") : t("Réduire la fiche")}>
        <span className="grip" aria-hidden="true" />
        <span className="sheet-title"><bdi>{title}</bdi></span>
        <span className="sheet-arrow" aria-hidden="true">{state === "full" ? "▾" : "▴"}</span>
      </button>
      <button type="button" className="sheet-close" onClick={() => setState("closed")} aria-label={t("Fermer la fiche")}>✕</button>
    </div>
  );
}
