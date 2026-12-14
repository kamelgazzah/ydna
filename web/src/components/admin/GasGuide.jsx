import { useTranslation } from "react-i18next";

// V0.8.36 — step-by-step guide for the Google Apps Script e-mail relay, shown in Administration → E-mail.
// Progress is read from the saved settings, the last relay check and the send log; nothing is stored by the guide.
const ext = { target: "_blank", rel: "noopener noreferrer" };
const LINKS = {
  home: "https://script.google.com/home",
  create: "https://script.google.com/home/projects/create",
  quotas: "https://developers.google.com/apps-script/guides/services/quotas",
};

export default function GasGuide({ cfg, pinged, open, onToggle }) {
  const { t } = useTranslation();
  const testOk = cfg.log.some(l => l.transport === "gas" && l.ok);
  const progress = [
    { done: cfg.mail.gas.hasSecret, label: t("Secret généré"), step: 1 },
    { done: !!cfg.mail.gas.url, label: t("Adresse /exec enregistrée"), step: 2 },
    { done: pinged || testOk, label: t("Relais vérifié"), step: 6 },
    { done: cfg.mail.primary === "gas" || cfg.mail.fallback === "gas", label: t("Google choisi comme transport principal ou de secours"), step: 6 },
    { done: testOk, label: t("E-mail de test envoyé par Google"), step: 7 },
  ];
  const next = progress.find(p => !p.done);
  const step = (n, title, items, extra) => (
    <li className={next?.step === n ? "is-next" : undefined}>
      <strong>{title}</strong>
      <ul>{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
      {extra}
    </li>
  );

  return (
    <details id="gas-guide" className="card gas-guide" open={open} onToggle={e => onToggle(e.currentTarget.open)}>
      <summary><strong>📘 {t("Guide pas à pas : envoyer les e-mails avec votre compte Google")}</strong> <span className="muted small">{t("environ 15 minutes, une seule fois")}</span></summary>

      <h3>{t("Où en êtes-vous ?")}</h3>
      <ul className="plain guide-progress">
        {progress.map((p, i) => <li key={i} className={p.done ? "success-text" : "muted"}>{p.done ? "✓" : "○"} {p.label}</li>)}
      </ul>
      <p className="small">{next ? <strong>{t("Prochaine étape : {{n}}.", { n: next.step })}</strong> : <strong className="success-text">✓ {t("Tout est en place : les e-mails partent par votre compte Google.")}</strong>}</p>

      <h3>{t("Avant de commencer")}</h3>
      <ul className="small">
        <li>{t("Un compte Google (Gmail) : les e-mails partiront de son adresse. Un compte dédié (par exemple « smartdna.envoi@gmail.com ») évite de mélanger avec votre messagerie personnelle.")}</li>
        <li>{t("Ouvrez Google dans une fenêtre où seul ce compte est connecté (fenêtre de navigation privée par exemple) : avec plusieurs comptes Google ouverts, Apps Script se trompe souvent de compte.")}</li>
        <li>{t("Gardez cette page SmartDNA ouverte dans un autre onglet : vous ferez des allers-retours.")}</li>
        <li className="muted">{t("Les noms des boutons Google sont ceux de l’interface en français ; ils suivent la langue de votre compte Google.")}</li>
      </ul>

      <h3>{t("Les étapes")}</h3>
      <ol className="guide-steps">
        {step(1, t("Dans SmartDNA : créer le secret et copier le script"), [
          t("Dans la carte « Google (Apps Script) » ci-dessus, cliquez sur « 1. Générer le secret »."),
          t("Le script s’affiche (sinon cliquez sur « Afficher le script à copier ») ; cliquez sur « Copier le script »."),
          t("Le secret est une longue clé aléatoire déjà écrite dans le script : SmartDNA et le script la présentent à chaque envoi. Ne publiez pas ce script."),
        ])}
        {step(2, t("Chez Google : créer le projet Apps Script"), [
          <><a href={LINKS.create} {...ext}>{t("Ouvrir un nouveau projet Apps Script")}</a> {t("(ou script.google.com → « Nouveau projet »).")}</>,
          t("En haut à gauche, cliquez sur « Projet sans titre » et renommez-le « SmartDNA e-mails »."),
          t("Dans le fichier Code.gs, sélectionnez tout le code existant (Ctrl+A) et supprimez-le, puis collez le script (Ctrl+V)."),
          t("Cliquez sur l’icône 💾 « Enregistrer le projet » (ou Ctrl+S)."),
        ])}
        {step(3, t("Chez Google : autoriser l’envoi d’e-mails"), [
          t("Dans la barre au-dessus du code, choisissez la fonction « autoriser » dans la liste, puis cliquez sur ▶ « Exécuter »."),
          t("Fenêtre « Autorisation requise » → « Examiner les autorisations » → choisissez le compte qui enverra les e-mails."),
          t("Google affiche « Google n’a pas validé cette application » : c’est normal, c’est votre propre script. Cliquez sur « Paramètres avancés », puis « Accéder à SmartDNA e-mails (non sécurisé) »."),
          t("Cochez les autorisations demandées si des cases apparaissent, puis « Autoriser »."),
          t("En bas, le journal d’exécution affiche « Exécution terminée » : l’autorisation est faite."),
        ])}
        {step(4, t("Chez Google : publier le script comme application Web"), [
          t("En haut à droite, bouton bleu « Déployer » → « Nouveau déploiement »."),
          t("À côté de « Sélectionner le type », cliquez sur la roue dentée ⚙ → « Application Web »."),
          t("Description : « SmartDNA ». Exécuter en tant que : « Moi (votre adresse) ». Qui a accès : « Tout le monde » (et non « Tout utilisateur disposant d’un compte Google »)."),
          t("Cliquez sur « Déployer ». Si Google redemande l’accès, autorisez-le comme à l’étape 3."),
        ], <p className="muted small">{t("Pourquoi « Tout le monde » ? SmartDNA, sur Render, n’a pas de compte Google pour se connecter. L’adresse est longue et impossible à deviner, et le script refuse tout appel qui n’a pas le secret. Il ne peut qu’envoyer des e-mails : il ne lit pas votre boîte.")}</p>)}
        {step(5, t("Chez Google : copier l’adresse de l’application Web"), [
          t("La fenêtre « Nouveau déploiement » affiche « Application Web » avec une URL : cliquez sur « Copier »."),
          t("Vérifiez qu’elle commence par https://script.google.com/macros/s/ et se termine par /exec (pas /dev, et ce n’est pas l’« ID de déploiement »)."),
        ])}
        {step(6, t("Dans SmartDNA : coller l’adresse et vérifier"), [
          t("Collez l’adresse dans « Adresse de l’application Web (déploiement Apps Script) », indiquez le nom de l’expéditeur (par exemple « SmartDNA »), puis « Enregistrer »."),
          t("Google devient le transport principal si aucun n’était choisi (sinon, choisissez-le dans « État de l’envoi »)."),
          t("Cliquez sur « Vérifier le relais » : un message vert indique le compte d’envoi et le nombre d’e-mails du jour."),
        ])}
        {step(7, t("Dans SmartDNA : envoyer un e-mail de test"), [
          t("Carte « Tester l’envoi » → « Envoyer le test » à votre adresse."),
          t("Regardez la boîte de réception, et les spams au premier envoi (marquez-le « Non spam »). L’e-mail vient de l’adresse Gmail du compte, avec le nom d’expéditeur choisi."),
        ])}
      </ol>

      <h3>{t("Plus tard : nouveau secret ou nouveau script")}</h3>
      <ol className="small">
        <li>{t("Dans SmartDNA, copiez le script affiché ; dans Apps Script, remplacez tout le code par celui-ci et enregistrez.")}</li>
        <li>{t("« Déployer » → « Gérer les déploiements » → ✏ « Modifier » → Version : « Nouvelle version » → « Déployer ».")}</li>
        <li>{t("L’adresse /exec reste la même : rien à changer dans SmartDNA. Ne faites pas « Nouveau déploiement », qui crée une autre adresse.")}</li>
      </ol>

      <h3>{t("En cas de problème")}</h3>
      <dl className="small guide-faq">
        <dt>{t("« Le relais Google refuse le secret »")}</dt>
        <dd>{t("Le script de Google n’a pas le secret actuel : recollez le script affiché ici et déployez une nouvelle version (voir « Plus tard »).")}</dd>
        <dt>{t("« Adresse du script introuvable » ou « ne répond pas comme prévu »")}</dt>
        <dd>{t("Vérifiez l’adresse (/exec), puis dans Gérer les déploiements : type Application Web, exécuter en tant que Moi, accès Tout le monde. Refaites l’étape 3 si l’autorisation n’a pas été donnée.")}</dd>
        <dt>{t("Erreur ou mauvais compte pendant l’autorisation")}</dt>
        <dd>{t("Plusieurs comptes Google sont connectés : recommencez dans une fenêtre de navigation privée avec le seul compte d’envoi.")}</dd>
        <dt>{t("« Quota d’envoi atteint »")}</dt>
        <dd><>{t("Le script s’arrête à 90 e-mails par jour (Google en autorise environ 100 pour un compte gratuit). Les envois reprennent le lendemain ; choisissez Brevo en secours pour ne rien perdre.")} <a href={LINKS.quotas} {...ext}>{t("Quotas Google")}</a></></dd>
        <dt>{t("Compte Google d’une entreprise ou d’une école")}</dt>
        <dd>{t("Son administrateur peut interdire Apps Script ou les applications Web : utilisez un compte Gmail personnel.")}</dd>
        <dt>{t("Retrouver le projet plus tard")}</dt>
        <dd><a href={LINKS.home} {...ext}>script.google.com</a> {t("→ « Mes projets » → « SmartDNA e-mails ».")}</dd>
      </dl>
    </details>
  );
}
