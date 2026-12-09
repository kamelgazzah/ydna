import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";

// V0.8.2 — small map of a country drawn from the places of the Library themselves (one dot per place with coordinates):
// no map tiles, nothing loaded from another site. The chosen place is ringed. With onPick, a click gives the latitude
// and longitude under the pointer (place form); with onSelect, a click opens the nearest place (detail).
const cache = new Map();
export const forgetMap = country => cache.delete(country);
function loadPoints(country) {
  if (!cache.has(country)) cache.set(country, api(`/api/library/places-map/${country}`).then(d => d.points).catch(() => []));
  return cache.get(country);
}

const W = 600;
export default function PlaceMap({ country, lat, lng, onPick, onSelect, height = 240 }) {
  const { t } = useTranslation();
  const [points, setPoints] = useState(null);
  const svg = useRef(null);
  useEffect(() => {
    let live = true;
    setPoints(null);
    if (country) loadPoints(country).then(p => live && setPoints(p)); else setPoints([]);
    return () => { live = false; };
  }, [country]);
  const has = lat != null && lng != null;
  const frame = useMemo(() => {
    if (!points) return null;
    const lats = points.map(p => p[1]), lngs = points.map(p => p[2]);
    if (has) { lats.push(lat); lngs.push(lng); }
    if (!lats.length) return null;
    let minLat = Math.min(...lats), maxLat = Math.max(...lats), minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    // at least 1° around, a margin of 6 %
    const padLat = Math.max((maxLat - minLat) * 0.06, 0.5 - (maxLat - minLat) / 2, 0.05), padLng = Math.max((maxLng - minLng) * 0.06, 0.5 - (maxLng - minLng) / 2, 0.05);
    minLat -= padLat; maxLat += padLat; minLng -= padLng; maxLng += padLng;
    const k = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
    const wDeg = (maxLng - minLng) * k, hDeg = maxLat - minLat;
    const scale = Math.min(W / wDeg, (height * 2) / hDeg);
    const w = wDeg * scale, h = hDeg * scale;
    return { minLat, maxLat, minLng, k, scale, w, h, x: g => (g - minLng) * k * scale, y: a => (maxLat - a) * scale };
  }, [points, has, lat, lng, height]);
  if (!country) return null;
  if (!points) return <p className="muted small">{t("Chargement…")}</p>;
  if (!frame) return onPick ? <p className="muted small">{t("Aucun lieu de ce pays n’a encore de coordonnées : tapez la latitude et la longitude.")}</p> : null;

  // pointer → drawing units (the drawing may be centred with margins when the height is limited)
  const at = e => {
    const el = svg.current, m = el.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = el.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
    const q = p.matrixTransform(m.inverse());
    return { x: q.x, y: q.y };
  };
  const click = e => {
    const p = at(e);
    if (onPick) {
      const la = frame.maxLat - p.y / frame.scale, lg = frame.minLng + p.x / (frame.k * frame.scale);
      onPick(Math.round(la * 1e5) / 1e5, Math.round(lg * 1e5) / 1e5);
    } else if (onSelect) {
      let best = null, d = Infinity;
      for (const q of points) { const dx = frame.x(q[2]) - p.x, dy = frame.y(q[1]) - p.y, dd = dx * dx + dy * dy; if (dd < d) { d = dd; best = q; } }
      if (best && d < (frame.w / 40) ** 2) onSelect(best[0]);
    }
  };
  // about 1.7 px on screen whatever the shape of the country (units of the drawing per pixel shown)
  const u = Math.max(frame.w / 560, frame.h / height), r = (points.length > 5000 ? 0.9 : 1.15) * u;   // u = units of the drawing per pixel shown
  return (
    <figure className={["lib-map", onPick && "pick", !onPick && onSelect && "select"].filter(Boolean).join(" ")}>
      <svg ref={svg} viewBox={`0 0 ${frame.w.toFixed(1)} ${frame.h.toFixed(1)}`} style={{ maxHeight: height }} onClick={click} role="img"
           aria-label={onPick ? t("Carte : cliquez pour placer le lieu") : t("Carte des lieux du pays")}>
        <rect width={frame.w} height={frame.h} className="lib-map-bg" />
        {points.map(q => <circle key={q[0]} cx={frame.x(q[2])} cy={frame.y(q[1])} r={r} className="lib-map-dot" />)}
        {has && <>
          <circle cx={frame.x(lng)} cy={frame.y(lat)} r={9 * u} className="lib-map-ring" />
          <circle cx={frame.x(lng)} cy={frame.y(lat)} r={3.5 * u} className="lib-map-here" />
        </>}
      </svg>
      <figcaption className="muted small">{onPick ? t("Cliquez sur la carte pour placer le lieu ; chaque point est un lieu déjà dans la Bibliothèque.") : t("Chaque point est un lieu de la Bibliothèque ; cliquez près d’un point pour l’ouvrir.")}</figcaption>
    </figure>
  );
}
