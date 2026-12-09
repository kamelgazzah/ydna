import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { renderMarkdown } from "../../lib/markdown.js";
import { readDocument, uploadFile } from "../../lib/docimport.js";
import { locale } from "../../i18n/index.js";

// V0.8.4 — import a story from a file: read in the browser, shown side by side (what was read | what it becomes),
// then used to replace or complete the text. The images of a Word file and, if asked, the file itself (5 MB at
// most) are joined to the story.
export const MAX_KEEP = 5 * 1024 * 1024;
const KIND = { txt: "Texte", docx: "Word (.docx)", pdf: "PDF" };
export const size = n => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toLocaleString(locale(), { maximumFractionDigits: 1 })} Mo` : `${Math.max(1, Math.round(n / 1024)).toLocaleString(locale())} ko`);

/** slot: where the review panel goes (the whole width of the editor); else next to the button */
export default function ImportDoc({ storyId, hasText, onUse, slot }) {
  const { t } = useTranslation();
  const input = useRef(null);
  const [doc, setDoc] = useState(null);       // { file, kind, markdown, raw, title, images }
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [mode, setMode] = useState("replace");
  const [keep, setKeep] = useState(false);
  const [withImages, setWithImages] = useState(true);
  const preview = useMemo(() => renderMarkdown(doc?.markdown), [doc]);

  const pick = async e => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(""); setDoc(null); setBusy(t("Lecture de « {{name}} »…", { name: file.name }));
    try {
      const d = await readDocument(file, (i, n) => setBusy(t("Lecture de la page {{i}} sur {{n}}…", { i, n })));
      if (!d.markdown.trim()) throw new Error(t("Aucun texte trouvé dans ce fichier."));
      setDoc({ file, ...d });
      setMode(hasText ? "append" : "replace");
      setKeep(false); setWithImages(true);
    } catch (err) { setError(err.message); }
    setBusy("");
  };

  const use = async () => {
    setError(""); setBusy(t("Envoi des fichiers…"));
    try {
      let md = doc.markdown;
      const files = [];
      for (const im of doc.images) {
        const re = new RegExp(`!\\[${im.key}\\]\\(docx-image:${im.key}\\)`, "g");
        if (!withImages || im.data.length > MAX_KEEP) { md = md.replace(re, ""); continue; }
        try {
          const f = await uploadFile(im.data, { kind: "image", name: im.name, story: storyId });
          files.push(f);
          md = md.replace(re, `![${im.name.replace(/[[\]]/g, "")}](${f.url})`);
        } catch { md = md.replace(re, ""); }
      }
      if (keep) files.push(await uploadFile(doc.bytes, { kind: "original", name: doc.file.name, story: storyId }));
      onUse({ markdown: md.replace(/\n{3,}/g, "\n\n").trim(), mode, title: doc.title || doc.file.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " "), files });
      setDoc(null);
    } catch (err) { setError(err.message); }
    setBusy("");
  };

  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => input.current?.click()} disabled={!!busy}>📄 {t("Importer un fichier")}</button>
      <input ref={input} type="file" hidden accept=".txt,.md,.docx,.pdf,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={pick} aria-label={t("Importer un fichier")} />
      {(busy || error || doc) && (slot ? createPortal : (x => x))(
        <div className="card st-import" role="region" aria-label={t("Importer un fichier")}>
          {busy && <p className="muted small" role="status">⏳ {busy}</p>}
          {error && <p className="error small">{error}</p>}
          {doc && (
            <>
              <h3 className="small">📄 <bdi>{doc.file.name}</bdi> <span className="muted">· {t(KIND[doc.kind])} · {size(doc.file.size)}{doc.pages ? ` · ${t("{{n}} page(s)", { n: doc.pages })}` : ""}</span></h3>
              <p className="muted small">{t("Vérifiez la conversion avant de l’utiliser : à gauche le texte lu dans le fichier, à droite le récit qu’il donnera.")}</p>
              <div className="st-import-cols">
                <div><h4 className="small muted">{t("Texte lu dans le fichier")}</h4><pre className="st-import-raw" dir="auto">{doc.raw}</pre></div>
                <div><h4 className="small muted">{t("Après conversion")}</h4><div className="st-import-view st-body md" dir="auto" dangerouslySetInnerHTML={{ __html: preview }} /></div>
              </div>
              <div className="st-import-opts small">
                <label><input type="radio" name="imp-mode" checked={mode === "replace"} onChange={() => setMode("replace")} /> {t("Remplacer le texte du récit")}</label>
                <label><input type="radio" name="imp-mode" checked={mode === "append"} onChange={() => setMode("append")} /> {t("Ajouter à la fin du texte")}</label>
                {doc.images.length > 0 && <label><input type="checkbox" checked={withImages} onChange={e => setWithImages(e.target.checked)} /> {t("Joindre les images du document ({{n}})", { n: doc.images.length })}</label>}
                <label title={doc.file.size > MAX_KEEP ? t("Fichier trop gros (5 Mo au plus)") : undefined}>
                  <input type="checkbox" checked={keep} disabled={doc.file.size > MAX_KEEP} onChange={e => setKeep(e.target.checked)} /> {t("Garder le fichier d’origine, joint au récit (5 Mo au plus)")}</label>
              </div>
              <div className="lib-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={use} disabled={!!busy}>{t("Utiliser ce texte")}</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setDoc(null); setError(""); }} disabled={!!busy}>{t("Annuler")}</button>
              </div>
            </>
          )}
        </div>, slot
      )}
    </>
  );
}
