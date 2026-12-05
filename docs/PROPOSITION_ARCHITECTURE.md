# Msaken DNA & YDNA — Diagnostic, architecture cible et roadmap

> Proposition V0 — 5 décembre 2026 — **à valider avant tout développement structurel.**
> Auteur de la demande : Kamel El Gazzah. Rédaction : Claude Code.

---

## 1. Compréhension du projet

Une **plateforme unique YDNA** (une application, une base, une authentification, une administration) qui héberge **deux espaces cloisonnés** :

| Espace | Nature | Public visé | Données |
|---|---|---|---|
| **Msaken DNA** | Site éditorial et de recherche sur M'saken (migration du site GitHub Pages actuel) | Grand public + chercheurs authentifiés | Contenus éditoriaux, recherches et synthèses publiées par l'équipe sur M'saken |
| **YDNA General** | Plateforme internationale de généalogie génétique | Utilisateurs inscrits, profil complet obligatoire | Profils, kits ADN (Y-SNP, Y-STR, puis mtDNA), matching, origines |

Plus un **socle commun** : comptes, rôles, e-mail, traductions (5 langues dont l'arabe RTL), administration, versioning, roadmap, données de référence (lieux, haplogroupes, noms de familles).

Rôles : **admin** (kamelgazzah@gmail.com : tout, y compris roadmap et versions), **dataadmin** (gestion des données, périmètre à définir), **utilisateur** (aucun accès roadmap/administration), **visiteur** (façade publique uniquement).

---

## 2. Diagnostic de l'existant (vérifié dans le code)

### 2.1 Site statique `kamelgazzah/dna` (GitHub Pages)

| Élément | Constat |
|---|---|
| Technologie | HTML/CSS/JS pur, aucun build. `styles.css` (809 lignes), `js/scripts.js` (376), `js/track.js` (52), `js/analytics.js` (Google Analytics) |
| Pages | 45 fichiers HTML : 8 familles de pages × 5 langues (index, intro, search, salar, ijbic_paper_msaken, j_l192, jl192_map, privacy) + fragment `header.html` |
| i18n | **Une copie complète de chaque page par langue** (suffixes `_fr/_ar/_cn/_tur`, anglais sans suffixe pour certaines familles). Libellés d'interface dans `scripts.js`. Redirection selon la langue du navigateur + `localStorage.langPref`. RTL arabe par propriétés CSS logiques |
| Contenus | Textes en dur dans le HTML, 6 cartes d'articles Medium, 1 PDF (`docs/`) |
| Suivi | `track.js` → API ydna + copie Google Sheets (transition) ; Google Analytics |
| Héritage à nettoyer | `menu/`, `menu-template/`, `template.html`, `menu_en.html` semblent inutilisés (à confirmer avant suppression) |
| Points forts | Design soigné et cohérent, SEO correct (pages statiques, sitemap 40 URL), 5 langues complètes |
| Limites | Toute modification de contenu = 5 fichiers à éditer ; pas de données structurées ; pas d'espace privé |

### 2.2 Application `kamelgazzah/ydna` (Render + Neon)

| Élément | Constat |
|---|---|
| Stack | Node 22, Express 5, React 19 + Vite 8, React Router 7 (mode SPA), PostgreSQL (Neon, Frankfurt), Render free (Frankfurt) |
| Code | ~700 lignes : `server/` (config, db, auth, visits, index), `web/` (Home, Login, Dashboard) |
| Authentification | Better Auth 1.7 : e-mail + mot de passe, Google OAuth (prêt, non configuré). **Inscription limitée à une liste blanche** (`ALLOWED_EMAILS`) ; **pas de vérification d'e-mail, pas de réinitialisation, pas de rôles** |
| Base | Tables Better Auth (`user`, `session`, `account`, `verification`) + `visits`. Migrations « CREATE IF NOT EXISTS » au démarrage (pas de migrations versionnées) |
| i18n | **Aucune** : interface en français codée en dur |
| Admin | Aucune (le « tableau de bord » = statistiques de visites, réservé à la liste blanche) |
| Versioning | `package.json` 1.0.0 non significatif ; pas de CHANGELOG ni de ROADMAP |
| Réutilisable tel quel | Stack, déploiement, base Neon, Better Auth, API visites, design (tokens CSS) |

### 2.3 Ce qui est mutualisable

- **Design system** : tokens et composants du site statique (déjà partiellement repris dans l'app).
- **Authentification et sessions** : Better Auth couvre la vérification d'e-mail, la réinitialisation, les rôles (plugin `admin`), le lien magique.
- **Infrastructure** : un seul service Render, une seule base Neon.
- **Traductions** : les textes des 5 langues existent déjà dans les pages statiques et serviront de source pour la migration.
- **Suivi des visites** : déjà en place côté API.

---

## 3. Options d'architecture

| Option | Description | + | − |
|---|---|---|---|
| **A. Deux applications séparées** | Msaken et YDNA dans deux dépôts, deux déploiements, deux bases | Cloisonnement maximal | Authentification, i18n, e-mail, admin et design **en double** ; deux comptes pour un utilisateur ; coût ×2 |
| **B. Monolithe modulaire** ✅ | Une application, une base, des **modules** (`core`, `msaken`, `ydna`, `reference`) et des **schémas PostgreSQL** séparés | Un seul compte, une seule admin, code commun écrit une fois, cloisonnement net par module et schéma, simple à héberger | Discipline nécessaire pour respecter les frontières entre modules |
| **C. Microservices** | Un service par domaine (auth, ADN, matching…) | Scalabilité indépendante | Complexité et coût disproportionnés pour un projet à ce stade |

**Recommandation : option B**, avec des frontières strictes : un module n'accède jamais aux tables d'un autre module, sauf via le socle (`core`) ou les données de référence (`reference`). On pourra extraire plus tard un module en service séparé (le matching, par exemple) si la charge le justifie.

---

## 4. Architecture cible

### 4.1 Organisation du dépôt `ydna`

```
ydna/
├─ docs/                 ROADMAP.md, CHANGELOG.md, ARCHITECTURE.md, décisions (ADR)
├─ content/              Contenus éditoriaux Markdown par langue (msaken/articles/fr/…)
├─ locales/              en.json, fr.json, ar.json, zh.json, tr.json  (traductions centralisées)
├─ server/
│  ├─ core/              auth, rôles, utilisateurs, e-mail (SMTP), paramètres chiffrés, version, audit
│  ├─ reference/         lieux (pays > région/gouvernorat > localité), haplogroupes, SNP, noms de familles
│  ├─ msaken/            articles, pages, recherches publiées sur M'saken
│  ├─ ydna/              profils, kits, résultats, confidentialité, matching
│  ├─ admin/             routes d'administration (admin, dataadmin)
│  └─ db/migrations/     migrations SQL versionnées
└─ web/
   ├─ app/core/          layout, en-tête (badge initiales), i18n, auth
   ├─ app/msaken/        façade publique + espace chercheur
   ├─ app/ydna/          inscription, profil, kits, matching
   └─ app/admin/         utilisateurs, SMTP, paramètres, roadmap, versions
```

### 4.2 Base de données : un PostgreSQL, quatre schémas

| Schéma | Contenu | Accès |
|---|---|---|
| `core` | utilisateurs, sessions, rôles, paramètres (SMTP chiffré), journal d'audit, visites | socle |
| `reference` | pays, régions, localités ; arbre des haplogroupes, catalogue SNP ; noms de familles et variantes | lecture par tous les modules, écriture par admin et dataadmin |
| `msaken` | articles, pages, synthèses de recherche publiées | module Msaken |
| `ydna` | profils généalogiques, kits, résultats (Y-SNP, Y-STR, mtDNA), consentements, correspondances | module YDNA |

**Règles de nature des données** (exigence « ne pas mélanger ») :
- Chaque résultat ADN porte un **niveau de preuve** : `valide` (fichier laboratoire analysé), `declare` (saisi par l'utilisateur), et chaque affirmation généalogique est marquée `hypothese` ou `documentee` (avec source).
- **Provenance** obligatoire : laboratoire (FTDNA, YSEQ, Nebula…), type de test, date, format et empreinte du fichier, version du programme d'analyse.
- Les données de M'saken publiées par l'équipe (schéma `msaken`) ne sont **jamais** des copies de données d'utilisateurs YDNA. Une passerelle éventuelle (statistiques agrégées sur M'saken issues de YDNA) se fera uniquement sur des données agrégées et consenties.

### 4.3 Accès

| Niveau | Msaken DNA | YDNA General | Administration |
|---|---|---|---|
| Visiteur | Façade publique, articles, haplogroupes et migrations grand public | Présentation, objectifs | — |
| Inscrit (e-mail vérifié, profil incomplet) | + contenus et outils réservés aux membres | Complétion du profil uniquement | — |
| Membre actif (profil et kit minimaux) | idem | Matching, recherche, origines | — |
| dataadmin | — | Gestion des données (à définir) | Données de référence |
| admin | tout | tout | Utilisateurs, SMTP, contenus, paramètres, **roadmap, versions** |

La roadmap et le changelog sont servis par une route **réservée au rôle admin**, contrôlée côté serveur (pas seulement masquée dans l'interface).

### 4.4 Authentification et comptes

- **Inscription en deux temps** : (1) saisie de l'e-mail → lien de confirmation (jeton à usage unique, expiration 24 h) ; (2) clic → choix du mot de passe et du nom → compte créé. Puis complétion du profil YDNA.
- Réinitialisation du mot de passe par lien expirant ; sessions révocables ; limitation du nombre de tentatives.
- **Mode d'inscription** réglable dans l'administration : *fermée*, *sur invitation*, *ouverte*. Il remplace la liste blanche actuelle.
- **Initialisation de l'administrateur** sans mot de passe en dur : variable `ADMIN_EMAILS=kamelgazzah@gmail.com`. Le compte qui vérifie cette adresse reçoit le rôle admin ; un script `npm run admin:grant <email>` reste disponible en secours.
- Google OAuth conservé en option.

### 4.5 E-mail (SMTP)

- Paramètres dans l'administration : expéditeur, serveur, port, chiffrement (SSL/TLS ou STARTTLS), identifiant, **mot de passe d'application**.
- Mot de passe **chiffré en base** (AES-256-GCM, clé dans une variable d'environnement), en **écriture seule** : jamais renvoyé à l'interface ni écrit dans les journaux.
- Bouton « Envoyer un e-mail de test ».
- Couche « fournisseur d'envoi » abstraite (SMTP aujourd'hui, API d'envoi demain), avec modèles d'e-mails traduits dans les 5 langues.

### 4.6 Traductions

- Interface : `locales/*.json` + bibliothèque i18n (react-i18next), langue détectée puis mémorisée (même logique que le site actuel), `dir="rtl"` pour l'arabe.
- Contenus éditoriaux : un fichier Markdown par langue (`content/msaken/<article>/<lang>.md`), versionné dans git. Un éditeur dans l'administration pourra venir plus tard.
- Ajouter une langue = ajouter un JSON et des fichiers de contenu.

### 4.7 Pages publiques et référencement

Le front actuel est une application monopage (SPA), mal indexée par les moteurs de recherche. Pour la façade publique Msaken, on passe React Router 7 en **mode framework avec prérendu** des pages publiques. La partie privée reste en SPA. On garde la même stack, sans nouveau framework.

### 4.8 Interface

- En-tête : **badge circulaire avec les initiales** ; au clic, un panneau avec le nom, le texte « À propos », les informations du compte, les liens Profil et Paramètres, et **la version `Vx.y.z`**.
- Sélecteur d'espace clair : **Msaken DNA** et **YDNA General**, avec un code couleur distinct, sur une identité commune.

### 4.9 Matching (architecture évolutive)

- **Moteur à comparateurs** : chaque comparateur (SNP partagés, position dans l'arbre, distance génétique STR, proximité géographique, nom de famille, tribu) produit un score et une explication.
- Les résultats sont séparés en deux familles qui ne se mélangent jamais : **correspondances génétiques** et **rapprochements géographiques ou historiques**.
- Chaque correspondance stocke la **version de l'algorithme** qui l'a produite, pour permettre le recalcul.
- Calcul en tâche de fond (file de travaux dans PostgreSQL, par exemple pg-boss), sans infrastructure supplémentaire.

### 4.10 Versioning et roadmap

- Version unique dans `package.json`, affichée dans l'interface et dans l'administration.
- `docs/CHANGELOG.md` : une entrée par version (format *Keep a Changelog*).
- `docs/ROADMAP.md` : phases, statuts (prévu, en cours, terminé, reporté), dépendances, décisions. Mis à jour à **chaque version**, rendu dans l'administration (admin uniquement).
- Numérotation proposée : l'existant devient **V0.1.0** ; **V1.0.0** = ouverture publique de YDNA (Msaken migré et matching v1).

---

## 5. Stratégie de migration Msaken

1. **Pas de rupture** : le site GitHub Pages reste en ligne et intact pendant toute la migration.
2. Extraction des textes des 45 pages vers `content/` et `locales/` (5 langues, aucune réécriture de contenu).
3. Reconstruction des pages publiques dans l'app (prérendu), avec le même design.
4. Recette page par page et langue par langue (captures comparatives).
5. Bascule : les pages GitHub Pages renvoient (balise canonique + redirection) vers les nouvelles adresses, ou bien un domaine personnel pointe vers la nouvelle plateforme.
6. Les cartes Medium, le PDF et la carte J-L192 sont repris tels quels.

---

## 6. Roadmap priorisée

Légende : ⬜ prévu · 🟦 en cours · ✅ terminé · ⏸ reporté

### Court terme — Sécuriser et structurer

| Version | Lot | Contenu | Dépend de |
|---|---|---|---|
| V0.1.0 | ✅ Existant | Site statique, app ydna, visites, Better Auth | — |
| V0.2.0 | ⬜ Socle | ROADMAP.md, CHANGELOG.md, version affichée ; migrations SQL versionnées ; structure en modules ; rôles admin/dataadmin/user ; amorçage admin sécurisé ; route roadmap admin-only | — |
| V0.3.0 | ⬜ Comptes et e-mail | Paramètres SMTP chiffrés et test ; inscription e-mail d'abord avec vérification ; réinitialisation du mot de passe ; mode d'inscription ; gestion des utilisateurs (admin) | V0.2 ; décision sur l'hébergement (§7-2) |
| V0.4.0 | ⬜ i18n et interface | Traductions centralisées 5 langues et RTL ; badge initiales et panneau compte ; sélecteur d'espace | V0.2 |

### Moyen terme — Migrer Msaken, poser YDNA

| Version | Lot | Contenu | Dépend de |
|---|---|---|---|
| V0.5.0 | ⬜ Migration Msaken | Façade publique prérendue, contenus Markdown 5 langues, articles, redirections, sitemap | V0.4 |
| V0.6.0 | ⬜ Conformité | AIPD, consentement explicite, politique de confidentialité YDNA, export et suppression des données, chiffrement, sauvegardes | **Préalable à toute donnée ADN réelle** |
| V0.7.0 | ⬜ Référentiels | Lieux (Tunisie : gouvernorats, délégations, localités, puis autres pays) ; arbre des haplogroupes importé d'une source sous licence compatible | V0.2 |
| V0.8.0 | ⬜ Profils et kits | Profil généalogique, niveaux de confidentialité par champ ; kits Y-SNP et Y-STR (saisie, puis import des fichiers des principaux laboratoires) ; niveaux de preuve ; statut « membre actif » | V0.6, V0.7 |
| V1.0.0 | ⬜ Matching v1 | Distance génétique STR, haplogroupe et SNP partagés, rapprochement géographique séparé ; ouverture publique | V0.8 |

### Long terme — Fonctions avancées

| Lot | Contenu | Dépend de |
|---|---|---|
| ⬜ mtDNA | Kits mtDNA, haplogroupes mt, matching mt | V1.0 |
| ⬜ Rôle dataadmin | Définition fonctionnelle, outils de curation et de validation | spécification à venir |
| ⬜ Noms de familles (Tunisie, puis international) | Noms, variantes graphiques arabe et latin, répartition, statistiques, sources obligatoires | V0.7 |
| ⬜ Arbres généalogiques | Modèle personnes, unions et filiations ; import GEDCOM ; visualisation interactive (React Flow + mise en page ELK, chargement par génération) ; masquage des personnes vivantes | spécification à venir |
| ⬜ Phylogénie et migrations | Explorateur d'arbre, cartes de migration, estimation d'ancêtre commun (TMRCA) | V1.0, V0.7 |
| ⬜ Notifications et communication | Alertes de nouvelles correspondances, messagerie entre membres consentants | V0.3, V1.0 |
| ⬜ Éditeur de contenus | Édition des articles dans l'administration | V0.5 |

---

## 7. Risques et points à clarifier

1. **Données génétiques = données sensibles** (RGPD art. 9 ; en Tunisie, loi organique 2004-63 et autorisation de l'INPDP). Il faut avant la V0.8 : un responsable de traitement identifié, une analyse d'impact (AIPD), un consentement explicite, des droits d'accès, d'export et de suppression, un chiffrement et un hébergement en UE. **Pendant le développement, je n'utiliserai que des données fictives**, jamais de résultats ADN réels.
2. **Hébergement gratuit insuffisant pour la suite** : Render free se met en veille et n'a pas de sauvegarde de la base applicative. Il bloquerait aussi les ports SMTP sortants (**à vérifier**), ce qui empêcherait l'envoi par Gmail. Prévoir Render Starter (~7 $/mois) à partir de la V0.3, ou une API d'envoi d'e-mails (le code sera prêt pour les deux). Neon gratuit (0,5 Go) suffit jusqu'à la V1.
3. **Gmail comme expéditeur** : environ 500 envois par jour, délivrabilité moyenne. Bon pour démarrer ; un service d'envoi dédié avec un domaine personnel serait préférable ensuite.
4. **Y-DNA obligatoire** : les femmes n'ont pas de chromosome Y. Faut-il permettre de gérer le kit d'un parent masculin (avec son consentement), ou un accès mtDNA seul ?
5. **Licence de l'arbre des haplogroupes** : les arbres FTDNA et YFull ont des conditions d'usage ; ISOGG et les sources publiques sont à étudier. Aucune donnée ne sera inventée.
6. **Domaine** : un nom de domaine (par exemple `ydna.xxx` avec `/msaken`, ou un sous-domaine `msaken.`) faciliterait la bascule, le SEO et l'e-mail.
7. **Ouverture des inscriptions** : fermée, sur invitation ou ouverte au lancement ?
8. **Rôle dataadmin** : périmètre à définir (validation des kits ? curation des référentiels ?).
9. **Nom des espaces** : confirmer « Msaken DNA » et « YDNA General », et que Msaken est bien un espace **dans** la plateforme YDNA, pas un site séparé.
