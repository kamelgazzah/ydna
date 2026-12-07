import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { authClient } from "../lib/auth-client.js";
import { api } from "../lib/api.js";
import { LANGS } from "../i18n/index.js";

// V0.6.0 — Public sign-up: identity, language, family, lineage (father, grandfather… as far as known), consent.
// The account stays "pending" until an administrator approves it (see server/signup.js).
const PRIVACY = { fr: "privacy_fr.html", en: "privacy.html", ar: "privacy_ar.html" };
const GEN_LABELS = ["Père", "Grand-père", "Arrière-grand-père"];
const emptyGen = () => ({ nameAr: "", nameLat: "" });

export default function Signup() {
  const { t, i18n } = useTranslation();
  const { data: session } = authClient.useSession();
  const [families, setFamilies] = useState([]);
  const [form, setForm] = useState({
    firstNameAr: "", firstNameLat: "", familyNameAr: "", familyNameLat: "", email: "", password: "", password2: "",
    familySlug: "", familyOther: "", notes: "", consent: false, website: "",
  });
  const [lineage, setLineage] = useState([emptyGen(), emptyGen()]);
  const [errors, setErrors] = useState([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => { api("/api/signup/families").then(d => setFamilies(d.families)).catch(() => {}); }, []);
  if (session) return <Navigate to="/me" replace />;

  const set = k => e => setForm({ ...form, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const setGen = (i, k) => e => setLineage(l => l.map((g, j) => (j === i ? { ...g, [k]: e.target.value } : g)));
  const genLabel = i => (i < GEN_LABELS.length ? t(GEN_LABELS[i]) : t("Ancêtre (génération {{n}})", { n: i + 1 }));
  const famName = f => (i18n.language === "ar" ? f.nameAr || f.nameLat : f.nameLat || f.nameAr) || f.slug;

  // live preview: "Ali ben Hilel ben Mohamed" / "علي بن هلال بن محمد"
  const chain = [{ nameAr: form.firstNameAr, nameLat: form.firstNameLat }, ...lineage].filter(g => g.nameAr || g.nameLat);
  const previewLat = chain.map(g => g.nameLat || g.nameAr).join(" ben ");
  const previewAr = chain.map(g => g.nameAr || g.nameLat).join(" بن ");

  const submit = async e => {
    e.preventDefault();
    const errs = [];
    if (form.password !== form.password2) errs.push(t("Les deux mots de passe sont différents"));
    if (errs.length) return setErrors(errs);
    setErrors([]); setBusy(true);
    try {
      await api("/api/signup", { method: "POST", body: {
        ...form, password2: undefined, lang: i18n.language,
        lineage: lineage.map(g => ({ nameAr: g.nameAr.trim(), nameLat: g.nameLat.trim() })),
      } });
      setDone(true);
      window.scrollTo(0, 0);
    } catch (err) {
      setErrors(err.data?.errors?.length ? err.data.errors.map(x => t(x)) : [err.message]);
    }
    setBusy(false);
  };

  if (done) {
    return (
      <section className="auth-wrap">
        <div className="card auth-card">
          <h1>{t("Demande envoyée")}</h1>
          <p>{t("Merci. Votre demande d’inscription a bien été enregistrée.")}</p>
          <p className="muted">{t("L’administrateur va vérifier votre fiche. Vous pourrez vous connecter dès qu’il l’aura approuvée ; d’ici là, la connexion indiquera que votre demande est en attente.")}</p>
          <Link to="/" className="btn btn-primary">{t("Retour à l’accueil")}</Link>
        </div>
      </section>
    );
  }

  return (
    <section className="container page signup-page">
      <div>
        <p className="kicker">{t("Inscription")}</p>
        <h1>{t("Créer un compte")}</h1>
        <p className="muted">{t("Remplissez votre fiche : l’administrateur la vérifie avant d’ouvrir votre compte, et peut vous rattacher à l’arbre généalogique de votre famille.")}</p>
      </div>

      <form className="card form signup-form" onSubmit={submit} noValidate>
        <fieldset>
          <legend>{t("Langue")}</legend>
          <div className="seg" role="group" aria-label={t("Langue")}>
            {LANGS.map(l => (
              <button key={l.id} type="button" lang={l.id} className={i18n.language === l.id ? "seg-btn active" : "seg-btn"}
                      aria-pressed={i18n.language === l.id} onClick={() => i18n.changeLanguage(l.id)}>{l.label}</button>
            ))}
          </div>
          <p className="muted small">{t("Langue de votre compte : interface et messages.")}</p>
        </fieldset>

        <fieldset>
          <legend>{t("Vous")}</legend>
          <div className="grid2">
            <label>{t("Prénom (arabe)")}<input dir="rtl" lang="ar" value={form.firstNameAr} onChange={set("firstNameAr")} maxLength={80} /></label>
            <label>{t("Prénom (latin)")}<input dir="ltr" value={form.firstNameLat} onChange={set("firstNameLat")} maxLength={80} autoComplete="given-name" /></label>
            <label>{t("Nom de famille (arabe)")}<input dir="rtl" lang="ar" value={form.familyNameAr} onChange={set("familyNameAr")} maxLength={80} /></label>
            <label>{t("Nom de famille (latin)")}<input dir="ltr" value={form.familyNameLat} onChange={set("familyNameLat")} maxLength={80} autoComplete="family-name" /></label>
          </div>
          <p className="muted small">{t("Au moins une des deux écritures (arabe ou latin) pour le prénom et pour le nom.")}</p>
        </fieldset>

        <fieldset>
          <legend>{t("Votre famille")}</legend>
          <label>{t("Arbre généalogique de votre famille")}
            <select value={form.familySlug} onChange={set("familySlug")}>
              {families.map(f => <option key={f.slug} value={f.slug}>{famName(f)}</option>)}
              <option value="">{t("Autre famille / je ne sais pas")}</option>
            </select>
          </label>
          {!form.familySlug && <label>{t("Nom de votre famille ou de votre lignée (facultatif)")}<input value={form.familyOther} onChange={set("familyOther")} maxLength={120} /></label>}
        </fieldset>

        <fieldset>
          <legend>{t("Votre filiation")}</legend>
          <p className="muted small">{t("Indiquez votre père, puis votre grand-père, et remontez aussi loin que vous connaissez.")}</p>
          <ol className="lineage-rows">
            {lineage.map((g, i) => (
              <li key={i}>
                <span className="gen-label">{genLabel(i)}</span>
                <input dir="rtl" lang="ar" placeholder={t("Prénom (arabe)")} aria-label={`${genLabel(i)} — ${t("Prénom (arabe)")}`} value={g.nameAr} onChange={setGen(i, "nameAr")} maxLength={80} />
                <input dir="ltr" placeholder={t("Prénom (latin)")} aria-label={`${genLabel(i)} — ${t("Prénom (latin)")}`} value={g.nameLat} onChange={setGen(i, "nameLat")} maxLength={80} />
                {i > 0 && i === lineage.length - 1
                  ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLineage(l => l.slice(0, -1))} aria-label={t("Retirer cette génération")}>✕</button>
                  : <span />}
              </li>
            ))}
          </ol>
          {lineage.length < 40 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLineage(l => [...l, emptyGen()])}>+ {t("Ajouter un ancêtre")}</button>}
          {chain.length > 1 && (
            <div className="lineage-preview">
              <span className="muted small">{t("Aperçu")} :</span>
              {previewLat && <div dir="ltr">{previewLat}</div>}
              {previewAr && <div dir="rtl" lang="ar" className="n-ar">{previewAr}</div>}
            </div>
          )}
          <label>{t("Précisions (facultatif)")}<textarea rows={3} maxLength={1000} value={form.notes} onChange={set("notes")}
            placeholder={t("Par exemple : surnom de la famille, quartier, lien avec une personne connue de l’arbre…")} /></label>
        </fieldset>

        <fieldset>
          <legend>{t("Votre compte")}</legend>
          <div className="grid2">
            <label className="span2">{t("E-mail")}<input type="email" dir="ltr" value={form.email} onChange={set("email")} autoComplete="email" required /></label>
            <label>{t("Mot de passe")}<input type="password" dir="ltr" minLength={10} value={form.password} onChange={set("password")} autoComplete="new-password" required /></label>
            <label>{t("Confirmer le mot de passe")}<input type="password" dir="ltr" minLength={10} value={form.password2} onChange={set("password2")} autoComplete="new-password" required /></label>
          </div>
          <p className="muted small">{t("10 caractères minimum.")}</p>
          {/* honeypot: hidden from people, filled by robots */}
          <label className="hp" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")} /></label>
        </fieldset>

        <label className="check">
          <input type="checkbox" checked={form.consent} onChange={set("consent")} />
          <span>{t("J’accepte que ces informations soient conservées et consultées par l’administrateur pour valider mon inscription et me rattacher à l’arbre généalogique.")}{" "}
            <a href={`https://kamelgazzah.github.io/dna/${PRIVACY[i18n.language] || PRIVACY.fr}`} target="_blank" rel="noreferrer">{t("Politique de confidentialité")}</a></span>
        </label>

        {errors.length > 0 && <div className="error" role="alert"><ul>{errors.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
        <div className="actions">
          <button className="btn btn-primary" disabled={busy}>{busy ? "…" : t("Envoyer ma demande")}</button>
          <Link to="/login" className="link">{t("J’ai déjà un compte : me connecter")}</Link>
        </div>
      </form>
    </section>
  );
}
