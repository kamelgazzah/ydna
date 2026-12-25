import { useTranslation } from "react-i18next";

// V0.9.9 — WebGL (drawing with the graphics card) turned off or missing in the browser: the map (MapLibre) and the 3D galaxy
// need it. Instead of the raw error of the browser, a clear message with what the user can do.

/** true when the browser can make a WebGL drawing surface (checked once) */
let known = null;
export function hasWebGL() {
  if (known !== null) return known;
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") || c.getContext("webgl") || c.getContext("experimental-webgl");
    known = !!gl;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();   // the test surface is given back at once
  } catch { known = false; }
  return known;
}
/** an error (or its message) that says WebGL could not start */
export const isWebglError = e => /webgl|webglcontextcreationerror|creating webgl context/i.test(String(e?.message || e?.type || e || ""));

export default function WebglHelp({ what }) {
  const { t } = useTranslation();
  return (
    <div className="card webgl-help" role="alert">
      <p className="error">{t("{{what}} a besoin de WebGL (dessin par la carte graphique), qui est désactivé ou indisponible dans ce navigateur.", { what })}</p>
      <ol className="small">
        <li>{t("Fermez complètement le navigateur (toutes les fenêtres) puis rouvrez-le : après des incidents graphiques, Chrome et Edge coupent WebGL jusqu’au redémarrage.")}</li>
        <li>{t("Sinon, dans les paramètres du navigateur → Système, activez « Utiliser l’accélération graphique si disponible », puis relancez le navigateur.")}</li>
        <li>{t("Pour vérifier, ouvrez chrome://gpu (ou edge://gpu) : la ligne « WebGL » doit indiquer « Hardware accelerated ».")}</li>
        <li>{t("En bureau à distance ou dans une machine virtuelle, WebGL peut manquer : ouvrez la page depuis l’ordinateur lui-même, ou mettez à jour le pilote de la carte graphique.")}</li>
      </ol>
      <p className="muted small">{t("Le reste de la page reste utilisable.")}</p>
    </div>
  );
}
