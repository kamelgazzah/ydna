# Changelog

Toutes les évolutions notables de YDNA. Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), versions `Vx.y.z` :
**x** évolution majeure de la plateforme · **y** fonctionnalités significatives · **z** corrections et améliorations mineures.

Les modifications en cours s'ajoutent sous **Non publié** ; `npm run release` les transforme en nouvelle version.

## [Non publié]

## [0.2.2] — 2026-12-06

### Ajouté
- **Manuel d'administration technique** (`docs/MANUEL_ADMIN_TECHNIQUE.md`) : Render, Neon, GitHub (création, paramétrage, inspection, sauvegardes, rotation des secrets), gouvernance de l'application (rôles, versions, données, incidents, contrôles périodiques), services Google, liens rapides.
- Onglet **Manuel technique** dans Administration (admin uniquement).

### Modifié
- Documents affichés dans Administration : les liens relatifs renvoient vers GitHub et s'ouvrent dans un nouvel onglet.

## [0.2.1] — 2026-12-06

### Modifié
- Roadmap, module Arbre généalogique : décisions intégrées (accès après validation, un arbre par famille, personnes vivantes masquées sauf consentement, import CSV SQL Server et JSON de l'arbre actuel) ; plan de reprise de l'arbre existant (§H) ; l'admin tranche les revendications concurrentes ; un membre ne voit que l'arbre de sa famille.
- Documentation de reprise sur un autre PC (`docs/claude/`) mise à jour : V0.2, versioning, administration, module Arbre.

## [0.2.0] — 2026-12-06

### Ajouté
- Rôles `admin`, `dataadmin` (périmètre à définir) et `user` ; l'administrateur est désigné par la variable `ADMIN_EMAILS` (par défaut `ALLOWED_EMAILS`), sans mot de passe dans le code.
- Administration réservée à l'admin (contrôle côté serveur) : onglets **Roadmap**, **Changelog** et **E-mail (SMTP)**.
- Paramétrage SMTP de type Gmail (expéditeur, serveur, port, chiffrement, identifiant, mot de passe d'application) : mot de passe chiffré AES-256-GCM en base, en écriture seule, jamais journalisé ; bouton d'envoi d'un e-mail de test.
- Badge circulaire aux initiales en haut à droite, avec panneau compte : nom, « À propos », e-mail, rôle, ancienneté, liens, version `Vx.y.z`.
- Page **Mon profil et paramètres** (nom affiché, texte « À propos »).
- Versioning : script `npm run release` (patch / minor / major) et hook `pre-push` qui bloque un push sans nouvelle version.
- Roadmap : module **Arbre généalogique** spécifié en détail (V0.4 à V0.7 : modèle de données, parcours « Ma lignée », validation admin, édition, import en masse, affichage), non développé.

### Corrigé
- Adresse IP des visiteurs : la vraie adresse est enregistrée au lieu de celle du relais interne Render (10.x.x.x).
- Limite anti-abus des visites : appliquée par visiteur et non plus globalement (des visites pouvaient être perdues en cas d'affluence).

### Modifié
- Les statistiques de visites sont réservées au rôle admin.

## [0.1.0] — 2026-12-05

### Ajouté
- Application React 19 + Node 22/Express 5 + PostgreSQL (Neon, Francfort), hébergée sur Render (`ydna.onrender.com`).
- Connexion e-mail + mot de passe et Google (Better Auth) ; inscription limitée à `ALLOWED_EMAILS`.
- Tableau de bord des visites du site statique (totaux, 30 derniers jours, pages, dernières visites) ; purge automatique après 365 jours.
- Site statique : envoi des visites à l'API (en parallèle de Google Sheets pendant la transition).
