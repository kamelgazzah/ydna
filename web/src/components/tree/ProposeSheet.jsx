import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api.js";
import { lineage, searchKey } from "../../lib/tree.js";
import { KINDS, REASONS } from "../../lib/proposals.js";

// V0.6.17 — « Proposer un changement » on a person: add a child, correct, add an information, report to delete.
// Phone first: a panel at the bottom of the screen, big buttons, one step per screen. Nothing changes in the tree:
// the proposal is sent to the administrator, who validates it (or not).
export default function ProposeSheet({ person: p, t: tree, family, share = null, signedIn, script = "both", onClose }) {
  const { t } = useTranslation();
  const [step, setStep] = useState("menu");       // menu → form → send → done
  const [kind, setKind] = useState(null);
  const [f, setF] = useState({});
  const [who, setWho] = useState({ name: "", email: "", website: "", source: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const label = lineage(tree.byId, p, script === "ar" ? "ar" : "lat", 3);
  const kids = tree.children.get(p.id) || [];

  useEffect(() => {
    const k = e => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [onClose]);

  const start = k => {
    setKind(k); setError("");
    setF(k === "edit" ? { nameAr: p.nameAr || "", nameLat: p.nameLat || "", gender: p.gender || "", living: p.living || "", birthYear: p.birthYear ?? "", deathYear: p.deathYear ?? "" }
      : k === "add" ? { gender: "", nameAr: "", nameLat: "", living: "", birthYear: "", deathYear: "", motherName: "" }
      : k === "info" ? { birthYear: "", deathYear: "", living: "", text: "" } : { reason: "", text: "" });
    setStep("form");
  };
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));

  // the data actually proposed (for a correction: only what changed)
  const data = useMemo(() => {
    if (!kind) return {};
    const d = {};
    for (const [k, v] of Object.entries(f)) {
      if (v === "" || v === null) continue;
      if (kind === "edit" && String(v) === String(p[k] ?? "")) continue;
      d[k] = v;
    }
    return d;
  }, [f, kind, p]);
  // a child with a similar first name may already be there
  const twins = useMemo(() => {
    if (kind !== "add") return [];
    const qs = [f.nameAr, f.nameLat].map(x => searchKey((x || "").trim())).filter(x => x.length >= 2);
    return qs.length ? kids.filter(c => qs.some(q => searchKey(c.nameAr || "").includes(q) || searchKey(c.nameLat || "").includes(q))) : [];
  }, [f.nameAr, f.nameLat, kind, kids]);

  const check = () => {
    if (kind === "add" && !f.gender) return t("Indiquez s’il s’agit d’un fils ou d’une fille");
    if (kind === "add" && !f.nameAr.trim() && !f.nameLat.trim()) return t("Indiquez le prénom (en arabe ou en latin)");
    if (kind === "edit" && !Object.keys(data).length) return t("Rien n’a changé");
    if (kind === "info" && !Object.keys(data).length) return t("Ajoutez au moins une information");
    if (kind === "delete" && !f.reason) return t("Choisissez le motif");
    for (const k of ["birthYear", "deathYear"]) if (f[k] !== undefined && f[k] !== "" && !/^\d{3,4}$/.test(String(f[k]).trim())) return t("Année invalide");
    return "";
  };
  const next = () => { const e = check(); setError(e); if (!e) setStep("send"); };
  const send = async e => {
    e.preventDefault();
    if (!signedIn && (!who.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(who.email.trim()))) { setError(t("Indiquez votre nom et une adresse e-mail valide")); return; }
    setBusy(true); setError("");
    try {
      await api("/api/proposals", { method: "POST", body: { family, personId: p.id, kind, data, source: who.source, share: share?.id || undefined,
        name: signedIn ? undefined : who.name, email: signedIn ? undefined : who.email, website: who.website } });
      setStep("done");
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const seg = (k, opts) => (
    <div className="seg big-seg" role="group">
      {opts.map(([v, l]) => <button key={v} type="button" className={f[k] === v ? "seg-btn active" : "seg-btn"} aria-pressed={f[k] === v} onClick={() => set(k, f[k] === v ? "" : v)}>{l}</button>)}
    </div>
  );
  const livingSeg = () => seg("living", [["living", t("Vivant(e)")], ["deceased", t("Décédé(e)")], ["unknown", t("Je ne sais pas")]]);
  const years = () => (
    <div className="propose-row">
      <label>{t("Année de naissance")}<input className="search" inputMode="numeric" dir="ltr" maxLength={4} placeholder="1950" value={f.birthYear} onChange={e => set("birthYear", e.target.value.replace(/\D/g, ""))} /></label>
      <label>{t("Année de décès")}<input className="search" inputMode="numeric" dir="ltr" maxLength={4} placeholder="2010" value={f.deathYear} onChange={e => set("deathYear", e.target.value.replace(/\D/g, ""))} /></label>
    </div>
  );
  const names = () => (
    <>
      <label>{t("Prénom en arabe")}<input className="search n-ar" dir="rtl" lang="ar" maxLength={200} value={f.nameAr} onChange={e => set("nameAr", e.target.value)} /></label>
      <label>{t("Prénom en latin")}<input className="search" dir="ltr" maxLength={200} value={f.nameLat} onChange={e => set("nameLat", e.target.value)} /></label>
    </>
  );

  return (
    <>
      <div className="help-backdrop" onClick={onClose} />
      <div className="share-dialog card propose-sheet" role="dialog" aria-modal="true" aria-labelledby="propose-title">
        <div className="share-head">
          <div>
            <h2 id="propose-title">{step === "menu" || step === "done" ? t("Proposer un changement") : t(KINDS[kind].label)}</h2>
            <p className="muted small propose-who"><bdi dir={script === "ar" ? "rtl" : "auto"}>{label}</bdi></p>
          </div>
          <button type="button" className="help-close" onClick={onClose} aria-label={t("Fermer")}>✕</button>
        </div>

        {step === "menu" && (
          <>
            <div className="propose-grid">
              {Object.entries(KINDS).filter(([k]) => k !== "add" || p.gender !== "F").map(([k, x]) => (
                <button key={k} type="button" className={`propose-kind kind-${k}`} onClick={() => start(k)}>
                  <span className="propose-icon" aria-hidden="true">{x.icon}</span>{t(x.label)}</button>
              ))}
            </div>
            <p className="muted small">{t("Rien ne change dans l’arbre avant la validation de l’administrateur.")}</p>
          </>
        )}

        {step === "form" && (
          <div className="propose-form">
            {kind === "add" && <>
              <p className="small">{t("Enfant de {{name}}", { name: p.nameLat || p.nameAr })}</p>
              {seg("gender", [["M", t("Fils")], ["F", t("Fille")]])}
              {names()}
              <p className="muted small">{t("Au moins l’un des deux prénoms.")}</p>
              {kids.length > 0 && <p className="muted small">{t("Enfants déjà connus : {{list}}", { list: kids.map(c => c.nameLat || c.nameAr).join(", ") })}</p>}
              {twins.length > 0 && <p className="warning-note small" role="status">⚠ {t("Un enfant porte déjà ce prénom : {{list}}. Vérifiez qu’il ne s’agit pas de la même personne.", { list: twins.map(c => c.nameLat || c.nameAr).join(", ") })}</p>}
              {livingSeg()}
              {years()}
              <label>{t("Mère (facultatif)")}<input className="search" maxLength={200} value={f.motherName} onChange={e => set("motherName", e.target.value)} /></label>
            </>}
            {kind === "edit" && <>
              <p className="muted small">{t("Changez seulement ce qui est faux.")}</p>
              {names()}
              {seg("gender", [["M", t("Homme")], ["F", t("Femme")]])}
              {livingSeg()}
              {years()}
            </>}
            {kind === "info" && <>
              {livingSeg()}
              {years()}
              <label>{t("Information (lieu, métier, histoire…)")}<textarea className="search" rows={4} maxLength={2000} value={f.text} onChange={e => set("text", e.target.value)} /></label>
            </>}
            {kind === "delete" && <>
              <div className="propose-reasons" role="radiogroup" aria-label={t("Motif")}>
                {Object.entries(REASONS).map(([k, l]) => (
                  <label key={k} className={f.reason === k ? "propose-reason active" : "propose-reason"}>
                    <input type="radio" name="reason" checked={f.reason === k} onChange={() => set("reason", k)} /> {t(l)}</label>
                ))}
              </div>
              <label>{f.reason === "duplicate" ? t("Doublon de qui ?") : t("Précisez (facultatif)")}<textarea className="search" rows={3} maxLength={1000} value={f.text} onChange={e => set("text", e.target.value)} /></label>
            </>}
            {error && <p className="error small" role="alert">{error}</p>}
            <div className="propose-actions">
              <button type="button" className="btn btn-ghost" onClick={() => { setStep("menu"); setError(""); }}>{t("Retour")}</button>
              <button type="button" className="btn btn-primary" onClick={next}>{t("Continuer")}</button>
            </div>
          </div>
        )}

        {step === "send" && (
          <form className="propose-form" onSubmit={send}>
            <label>{t("Comment le savez-vous ? (facultatif)")}
              <textarea className="search" rows={3} maxLength={1000} placeholder={t("Souvenir de famille, acte, livret de famille…")} value={who.source} onChange={e => setWho({ ...who, source: e.target.value })} /></label>
            {!signedIn && <>
              <label>{t("Votre nom")} *<input className="search" required maxLength={80} autoComplete="name" value={who.name} onChange={e => setWho({ ...who, name: e.target.value })} /></label>
              <label>{t("Votre e-mail (jamais affiché)")} *<input className="search" required type="email" dir="ltr" maxLength={200} autoComplete="email" value={who.email} onChange={e => setWho({ ...who, email: e.target.value })} /></label>
            </>}
            <label className="hp" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={who.website} onChange={e => setWho({ ...who, website: e.target.value })} /></label>
            {error && <p className="error small" role="alert">{error}</p>}
            <div className="propose-actions">
              <button type="button" className="btn btn-ghost" onClick={() => { setStep("form"); setError(""); }}>{t("Retour")}</button>
              <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? t("Envoi…") : t("Envoyer la proposition")}</button>
            </div>
          </form>
        )}

        {step === "done" && (
          <div className="propose-form">
            <p className="success" role="status">✓ {t("Merci ! Votre proposition a été envoyée à l’administrateur.")}</p>
            <p className="muted small">{t("L’arbre ne changera qu’après sa validation.")}</p>
            <div className="propose-actions">
              {signedIn && <Link className="btn btn-ghost" to="/me#proposals">{t("Mes propositions")}</Link>}
              <button type="button" className="btn btn-primary" onClick={onClose}>{t("Fermer")}</button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
