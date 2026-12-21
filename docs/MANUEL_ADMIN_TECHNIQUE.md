# Manuel d'administration technique — YDNA / Msaken DNA

> Public : administrateur technique de la plateforme. Mis à jour avec chaque version (voir le Changelog).
> **Règle d'or : aucun secret (mot de passe, clé, chaîne de connexion) dans ce document, dans GitHub ou dans un message.** Les secrets vivent uniquement dans Render, Neon, Google et le fichier `.env` local.

---

## 0. Vue d'ensemble

```
Visiteurs ──► GitHub Pages ─ site statique « dna »  (kamelgazzah.github.io/dna)
                 │  js/track.js : chaque page vue ─┐
                 ▼                                  ▼
Membres ───► Render ─ service web « ydna » (ydna.onrender.com) ──► Neon ─ PostgreSQL « ydna »
             (React + API Node/Express, Better Auth)                (Francfort)
                 │
                 └─► E-mails automatiques (invitations, mots de passe, inscriptions, alertes) :
                     relais Google Apps Script en HTTPS (V0.8.35, le plus simple), API Brevo
                     en HTTPS (V0.8.34), API Gmail, SMTP pour un autre hébergeur ; réglés dans Administration → E-mail. Render gratuit bloque le SMTP sortant.
```

| Composant | Rôle | Console | Compte |
|---|---|---|---|
| GitHub `kamelgazzah/dna` | Code + hébergement du site statique | https://github.com/kamelgazzah/dna | GitHub `kamelgazzah` |
| GitHub `kamelgazzah/ydna` | Code de l'application | https://github.com/kamelgazzah/ydna | GitHub `kamelgazzah` |
| Render `ydna` | Exécution de l'application | https://dashboard.render.com | connexion via GitHub |
| Neon `ydna` | Base de données | https://console.neon.tech/app/projects/cold-recipe-48144237/ | connexion via GitHub / Google |
| Google Apps Script + Sheets | Suivi des visites (transition) | https://script.google.com | Google personnel |
| Google Analytics | Audience du site statique (`G-M5R0HK2H98`) | https://analytics.google.com | Google personnel |
| Google Apps Script | Relais d’envoi des e-mails (V0.8.35) : script « SmartDNA e-mails » dans le compte Google de l’admin, déployé en Application Web (exécuter en tant que : moi ; accès : tout le monde) ; SmartDNA l’appelle avec un secret créé dans Administration → E-mail ; MailApp, environ 90 e-mails par jour (plafond du script, quota Google ~100). Après un nouveau secret : recoller le script et déployer une nouvelle version (l’adresse /exec ne change pas) | https://script.google.com | compte Google de l’admin |
| Brevo | Envoi des e-mails par API HTTPS (V0.8.34) : clé API et expéditeur confirmé, réglés dans Administration → E-mail ; IP de Render à autoriser (Sécurité → IP autorisées) | https://app.brevo.com | compte Brevo (gratuit) |
| Google Cloud (OAuth) | API Gmail (envoi des e-mails, optionnel) ; connexion Google (non activée) | https://console.cloud.google.com | Google personnel |
| Compte Gmail d'envoi | Expéditeur des e-mails de la plateforme (adresse dédiée, configurée dans Administration) | https://mail.google.com | compte Gmail dédié |

Fiche d'identité détaillée (identifiants, variables) : [`docs/claude/INFRA.md`](claude/INFRA.md).

### Comptes et sécurité des accès (à faire une fois)
- Activer la **double authentification** sur GitHub (https://github.com/settings/security), Render (Account Settings → Security), Neon (via le fournisseur de connexion) et Google (https://myaccount.google.com/security).
- Conserver les **codes de récupération** hors ligne.
- Ne jamais partager un compte : inviter des membres (Render Workspace, Neon Organization, collaborateurs GitHub) avec le rôle minimal.

---

## 1. Render — hébergement de l'application

### 1.1 Où trouver quoi
| Besoin | Chemin dans https://dashboard.render.com |
|---|---|
| Le service | **Projects / Services** → `ydna` |
| État et déploiements | `ydna` → **Events** |
| Journaux en direct | `ydna` → **Logs** (filtre texte, niveau, période) |
| Consommation CPU / mémoire / bande passante | `ydna` → **Metrics** |
| Variables d'environnement | `ydna` → **Environment** |
| Build, déploiement automatique, branche, health check | `ydna` → **Settings** → *Build & Deploy* |
| Domaine personnalisé | `ydna` → **Settings** → *Custom Domains* |
| Blueprint (fichier `render.yaml`) | **Blueprints** → `ydna` (ID `exs-dca5c7brjlhs738rvj20`, synchronisation **manuelle**) |
| Offre et facturation | **Billing** (Workspace Settings) |
| Alertes e-mail (échec de déploiement…) | **Account / Workspace Settings** → *Notifications* |
| Accès de Render à GitHub | https://github.com/settings/installations → *Render* → dépôts autorisés |

### 1.2 Création du service de zéro (reconstruction)
1. https://dashboard.render.com → **New** → **Blueprint**.
2. Choisir le dépôt `kamelgazzah/ydna` (autoriser l'application GitHub Render si demandé). Render lit [`render.yaml`](../render.yaml) : service web Node, offre *Free*, région *Frankfurt*, build `npm ci --include=dev && npm run build`, démarrage `npm start`, health check `/api/health`.
3. Renseigner les variables marquées `sync: false` (voir 1.3), puis **Apply**.
4. Attendre « Live » dans **Events** (3 à 5 min), puis vérifier `https://ydna.onrender.com/api/health` → `{"ok":true,"version":"x.y.z"}`.
5. Se connecter sur `/login` avec le compte admin et contrôler l'onglet **Administration**.

> Si le nom `ydna` est déjà pris, Render attribue une autre adresse : mettre alors à jour `BETTER_AUTH_URL`, l'URL du site statique (`dna/js/track.js` → `API_ENDPOINT`) et, si utilisé, l'URI de redirection Google.

### 1.3 Variables d'environnement
| Variable | Valeur | Remarques |
|---|---|---|
| `NODE_VERSION` | `22` | |
| `NODE_ENV` | `production` | |
| `DATABASE_URL` | 🔒 adresse PostgreSQL | Depuis le 2026-12-21 : base Layerbase (Neon mis en pause, quota de transfert dépassé). L'ancienne adresse Neon est gardée en archive dans `NEON_DATABASE_URL_ARCHIVE` (non lue par l'application) |
| `DB_STORAGE_LIMIT_MB` | facultatif (`5000`) | Limite de stockage de l'offre de l'hébergeur, en Mo : jauge et badge de l'Administration (V0.8.95) |
| `RESCUE_ADMIN_EMAIL` | facultatif | Connexion de secours (V0.8.97) : e-mail accepté sur `/rescue`, seulement quand la base ne répond pas |
| `RESCUE_ADMIN_PASSWORD_HASH` | 🔒 facultatif | Empreinte scrypt du mot de passe de secours, produite sur votre PC par `npm run rescue:hash` (le mot de passe n'est jamais stocké) |
| `DB_SEARCH_POOL_MAX` | facultatif (`3`) | Connexions réservées aux recherches de Administration → Population (liste, totaux, suggestions de noms), à part des 5 connexions de l'application : une recherche lourde ne bloque plus la connexion ni les autres pages (V0.8.103) |
| `POP_SEARCH_TIMEOUT_MS`, `POP_SUGGEST_TIMEOUT_MS`, `POP_NAMES_REBUILD_MS` | **tests seulement** | Délais des recherches de population (60 s), des suggestions de noms (15 s) et intervalle minimal entre deux comptages des noms (60 s) |
| `DB_RETRY_MS` | **tests seulement** | Délai entre deux essais de connexion à la base en mode secours (60 000 par défaut, 5 000 au moins) |
| `BETTER_AUTH_SECRET` | 🔒 générée par Render | **Ne pas changer** : déconnecte tout le monde et rend illisibles les paramètres Gmail chiffrés (sauf si `SETTINGS_ENCRYPTION_KEY` est défini) : il faudrait alors ressaisir le secret client et reconnecter Gmail |
| `BETTER_AUTH_URL` | `https://ydna.onrender.com` | Adresse publique exacte du service ; sert aussi à construire les liens envoyés par e-mail et l'URI de redirection Gmail |
| `ALLOWED_EMAILS` | `kamelgazzah@gmail.com` | Adresses autorisées à s'inscrire directement (initialisation du compte admin via `/login?signup=1`). Les autres comptes sont créés par l'admin |
| `ADMIN_EMAILS` | facultatif | Par défaut = `ALLOWED_EMAILS`. Rôle admin attribué au démarrage |
| `SETTINGS_ENCRYPTION_KEY` | 🔒 facultatif | Clé dédiée au chiffrement des paramètres en base (recommandé à terme) |
| `CORS_ORIGINS` | `https://kamelgazzah.github.io` | Sites autorisés à envoyer des visites |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | 🔒 vides | Remplir pour activer « Continuer avec Google » |
| `VISIT_RETENTION_DAYS` | facultatif (365) | Durée de conservation des visites |
| ~~`PHYLO_SAMPLES`~~ | — | Supprimée en V0.8.6 : les membres rattachés aux branches Y-SNP fonctionnent partout (privés par défaut, consentement daté pour les montrer). |
| `GITHUB_DNA_TOKEN` | 🔒 facultatif | Jeton GitHub *fine-grained* pour **Publier** (Administration → Site public, V0.7.0) : dépôt `kamelgazzah/dna` seulement, permission *Contents : Read and write*, expiration 1 an au plus. Sans lui, la publication est impossible (le reste fonctionne). Variables facultatives : `GITHUB_DNA_REPO` (défaut `kamelgazzah/dna`), `GITHUB_DNA_BRANCH` (`main`) |
| `SITE_LOCAL_DIR` | **jamais en production** | Dossier local (copie du site) où **Publier** écrit au lieu de GitHub, pour les tests ; ignoré en production et sur Render |
| `VISITS_ALLOW_LOCAL` | **jamais en production** | `1` = enregistrer quand même les visites de l'application lancée sur localhost (tests locaux uniquement) |

Modifier une variable : **Environment** → éditer → **Save** (choisir *Save, rebuild and deploy* ou *Save and deploy*). Le service redémarre.

### 1.4 Déploiements
- **Automatique** : chaque push sur `main` de `kamelgazzah/ydna` déclenche un build (Settings → *Auto-Deploy*).
- **Manuel** : bouton **Manual Deploy** → *Deploy latest commit* ; en cas de build incohérent : *Clear build cache & deploy*.
- **Retour arrière** : **Events** → choisir un déploiement précédent réussi → **Rollback**. Penser ensuite à corriger `main` (sinon le prochain push redéploiera la version fautive).
- **Vérifier la version en ligne** : `https://ydna.onrender.com/api/health`.
- **Blueprint** : en synchronisation manuelle, une modification de `render.yaml` n'est appliquée qu'après **Blueprints → ydna → Manual Sync**. Les variables déjà présentes ne sont pas écrasées.

### 1.5 Inspection et diagnostic
| Symptôme | Où regarder | Piste |
|---|---|---|
| Le site met 30–50 s à répondre | — | Normal en offre gratuite : le service s'endort après ~15 min sans trafic |
| « Deploy failed » | Events → le déploiement → journaux de build | Erreur `npm ci` / `vite build` ; reproduire en local avec `npm ci && npm run build` |
| Le service redémarre en boucle | Logs | Variable manquante (`Missing environment variables…`). Depuis la V0.8.97, une base injoignable ne fait plus redémarrer le service : il passe en mode secours (voir §1.7) |
| Bandeau « Base de données indisponible » | `/api/health` (`db: down`), page `/rescue`, Logs (`[db]`) | Quota ou pause de l'hébergeur, adresse changée ; voir §1.7 |
| Erreurs 500 | Logs (le serveur journalise les erreurs 500, jamais les secrets) | Rechercher la pile d'appel |
| E-mail de test en échec | Administration → E-mail (message affiché) ; Logs | Voir §4.2 « Diagnostic des erreurs Gmail » |
| Les visites ne s'enregistrent plus | Logs ; DevTools du site statique | `CORS_ORIGINS`, URL `API_ENDPOINT` dans `dna/js/track.js`, service endormi (premier envoi perdu possible) |

Commandes de contrôle rapide (depuis n'importe quel PC) :
```bash
curl https://ydna.onrender.com/api/health      # {"ok":true,"version":"…","db":"up"}  (db: up | starting | down)
curl https://ydna.onrender.com/api/config      # {"google":false,"version":"…"}
```

### 1.7 Mode secours : base de données indisponible (V0.8.97)
- **Démarrage** : si la base ne répond pas (délai de 15 s par connexion), le serveur démarre quand même en mode secours et retente toutes les minutes ; dès qu'elle répond, les migrations s'exécutent et le mode normal revient, sans redémarrage.
- **En fonctionnement** : la base est testée chaque minute ; après 3 échecs de suite, mode secours, puis retour automatique.
- **Pendant le mode secours** : `/api/health` répond 200 avec `db: "down"` (Render ne relance pas le service) ; les autres appels `/api/*` répondent 503 « Base de données indisponible » ; les pages se chargent avec un bandeau rouge et un lien « Connexion de secours ».
- **Connexion de secours** `/rescue` : e-mail `RESCUE_ADMIN_EMAIL` et mot de passe vérifié contre `RESCUE_ADMIN_PASSWORD_HASH` ; refusée quand la base fonctionne ; 5 essais par quart d'heure et par IP ; cookie signé `ydna_rescue` (HttpOnly, SameSite=Strict, Secure en HTTPS) de 2 h ; chaque connexion, refusée ou ouverte, est journalisée (`[rescue]`). La page montre l'hébergeur, depuis quand la base manque, la dernière erreur (sans adresse, hôte ni mot de passe), le nombre d'essais et le prochain ; boutons **Réessayer maintenant** et **Se déconnecter**.
- **Mettre en place** : sur votre PC, `npm run rescue:hash` (mot de passe de 12 caractères au moins, tapé deux fois sans s'afficher) → copier l'empreinte dans Render (`RESCUE_ADMIN_PASSWORD_HASH`) et ajouter `RESCUE_ADMIN_EMAIL`. Changer de mot de passe = refaire une empreinte.
- **Code** : `server/rescue.js` (état, essais, garde 503, connexion), `web/src/pages/Rescue.jsx` (bandeau et page), `scripts/rescue-hash.mjs`.

### 1.6 Offre gratuite : limites et passage au payant
- Mise en veille après inactivité, quota mensuel d'heures d'instance, pas d'accès *Shell*, ports SMTP sortants bloqués (d'où l'envoi par l'API Gmail en HTTPS).
- **Passage en Starter** (environ 7 $/mois) : `ydna` → **Settings** → *Instance Type* → choisir l'offre. Aucune modification de code ; le service ne s'endort plus.
- Domaine personnalisé : Settings → *Custom Domains* → ajouter le domaine → créer chez le registraire l'enregistrement DNS indiqué (CNAME) → certificat HTTPS automatique. Mettre ensuite à jour `BETTER_AUTH_URL`, `track.js` et Google OAuth.

---

## 2. Neon — base de données PostgreSQL

### 2.1 Où trouver quoi
| Besoin | Chemin dans https://console.neon.tech |
|---|---|
| Le projet | Organisation `org-rapid-queen-96432508` → projet **ydna** (`cold-recipe-48144237`) |
| Chaîne de connexion | Projet → **Connect** (choisir branche `main`, base `neondb`, rôle `neondb_owner`, *Connection pooling* activé pour l'app) |
| Requêtes SQL | **SQL Editor** |
| Tables et données | **Tables** |
| Branches (copies de la base) | **Branches** |
| Rôles et mots de passe | **Roles & Databases** (ou Branches → `main` → *Roles*) |
| Consommation (stockage, calcul, transfert) | **Monitoring** / **Usage** et **Billing** de l'organisation |
| Historique et restauration | **Restore** (*Instant restore / Time travel*) ; durée d'historique dans **Settings** |
| Suspension automatique du calcul | Branches → `main` → *Compute* → paramètres de mise en veille |
| Membres de l'organisation | Organization → **People / Members** |
| Clés API (outils, CLI) | **Account settings → API keys** (ne jamais les committer) |

### 2.2 Création de zéro
Option CLI (recommandée, écrit aussi le `.env` local) :
```bash
npm i -g neon@latest
neon login
neon init -y --agent claude-code --org-id org-rapid-queen-96432508 --project-name ydna --region-id aws-eu-central-1 --no-config
```
Option console : **New project** → nom `ydna`, PostgreSQL 17, région *AWS Europe (Frankfurt)* → **Connect** → copier la chaîne → la coller dans Render (`DATABASE_URL`) et dans le `.env` local.
Les tables sont créées automatiquement au premier démarrage de l'application (Better Auth : `user`, `session`, `account`, `verification` ; application : `visits`, `app_settings` ; schéma `tree` pour les arbres). Après une reconstruction, réimporter les arbres (§4.3 bis) si la base n'a pas été restaurée.

### 2.3 Lier un nouveau PC à la base existante
```bash
neon login
neon init -y --agent claude-code --org-id org-rapid-queen-96432508 --project-id cold-recipe-48144237 --no-config
```
⚠️ Le `.env` local pointe alors sur la **production** : pour tester, utiliser une **branche** Neon ou la base Docker locale (§5).

### 2.4 Branches : tester sans risque
- Créer une copie instantanée de la production : Console → **Branches → New branch** (parent `main`), ou `neon branches create --name test`.
- Récupérer sa chaîne de connexion (**Connect** sur la branche) et la mettre dans un `.env` local de test.
- Supprimer la branche après usage (elle consomme du stockage au-delà des différences).

### 2.5 Sauvegardes et restauration
- **Historique intégré** (restauration à un instant passé) : fenêtre limitée sur l'offre gratuite (voir Settings du projet). Restaurer : **Restore** → choisir l'instant → restaurer sur une nouvelle branche d'abord pour vérifier.
- **Sauvegarde complète mensuelle (recommandée)** avec la chaîne *non poolée* (`DATABASE_URL_UNPOOLED`) :
  ```bash
  # Avec PostgreSQL installé
  pg_dump "$DATABASE_URL_UNPOOLED" -Fc -f ydna_$(date +%Y%m%d).dump
  # Sans PostgreSQL, via Docker
  docker run --rm -v "$PWD:/b" postgres:17-alpine pg_dump "<chaîne non poolée>" -Fc -f /b/ydna.dump
  ```
  Restaurer dans une base vide : `pg_restore --no-owner -d "<chaîne cible>" ydna.dump`.
- Stocker les sauvegardes **chiffrées**, hors du dépôt Git (elles contiennent des données personnelles).

### 2.6 Rotation du mot de passe de la base (fuite suspectée)
1. Neon → **Roles & Databases** → `neondb_owner` → **Reset password**.
2. Copier la nouvelle chaîne (**Connect**).
3. Render → `ydna` → **Environment** → `DATABASE_URL` → coller → *Save and deploy*.
4. Mettre à jour le `.env` local (ou relancer `neon init`).
5. Vérifier `/api/health` et la connexion admin.

### 2.7 Requêtes utiles (SQL Editor)
```sql
-- Comptes et rôles
SELECT email, name, role, "emailVerified", "createdAt" FROM "user" ORDER BY "createdAt";

-- Donner / retirer un rôle (admin, dataadmin, user)
UPDATE "user" SET role = 'dataadmin' WHERE email = 'personne@exemple.com';

-- Sessions actives d'un compte / tout déconnecter pour un compte
SELECT "createdAt", "expiresAt", "userAgent" FROM session
 WHERE "userId" = (SELECT id FROM "user" WHERE email = 'personne@exemple.com');
DELETE FROM session WHERE "userId" = (SELECT id FROM "user" WHERE email = 'personne@exemple.com');

-- Visites : volume par jour (30 j) et par page
SELECT date_trunc('day', created_at)::date AS jour, count(*) FROM visits
 WHERE created_at > now() - interval '30 days' GROUP BY 1 ORDER BY 1;
SELECT page, count(*) FROM visits GROUP BY page ORDER BY 2 DESC LIMIT 20;

-- Paramètres (secret client et jeton Gmail chiffrés : ne jamais les copier ailleurs)
SELECT key, updated_at, updated_by FROM app_settings;

-- Taille des tables
SELECT relname, pg_size_pretty(pg_total_relation_size(relid)) FROM pg_catalog.pg_statio_user_tables ORDER BY 2 DESC;
```
⚠️ Supprimer ou désactiver un compte : utiliser **Administration → Utilisateurs**. En dernier recours en SQL, supprimer d'abord `session` et `account` du compte, puis la ligne `"user"`.

### 2.8 Limites de l'offre gratuite
Stockage limité par projet (~0,5 Go), quota mensuel de calcul, mise en veille du calcul après quelques minutes d'inactivité (premier accès un peu plus lent), historique de restauration court. Surveiller **Usage** ; passer à l'offre payante depuis **Billing** sans changer la chaîne de connexion.

---

## 3. GitHub — code et site statique

### 3.1 Dépôts
| Dépôt | Visibilité | Contenu | Publication |
|---|---|---|---|
| https://github.com/kamelgazzah/dna | public | Site statique HTML/CSS/JS (5 langues), `tools/` (générateurs Python), `tracking/` | GitHub Pages |
| https://github.com/kamelgazzah/ydna | public | Application (`server/`, `web/`), `docs/` (roadmap, changelog, ce manuel, `claude/`) | Render (auto-déploiement) |

### 3.2 Réglages importants
| Besoin | Chemin |
|---|---|
| Publication du site statique | `dna` → **Settings → Pages** : source *Deploy from a branch*, branche `main`, dossier `/ (root)` ; URL https://kamelgazzah.github.io/dna/ |
| Visibilité (public / privé) | **Settings → General → Danger Zone → Change visibility**. `ydna` peut passer en privé sans gêner Render. `dna` privé nécessite une offre GitHub payante pour garder Pages |
| Collaborateurs | **Settings → Collaborators** (rôle *Write* au minimum nécessaire) |
| Protection de `main` | **Settings → Rules → Rulesets** : interdire la suppression et le *force push* ; éventuellement exiger une pull request |
| Alertes de sécurité | **Settings → Code security** : activer *Dependabot alerts* et *security updates* ; *Secret scanning* (actif par défaut sur les dépôts publics) ; consulter l'onglet **Security** |
| Applications autorisées (Render) | https://github.com/settings/installations |
| Jetons personnels | https://github.com/settings/tokens (durée limitée, droits minimaux) |
| Sécurité du compte | https://github.com/settings/security (2FA, clés SSH, sessions) |

### 3.3 Règles de contribution
- Identité des commits : `git -c user.name="Kamel El Gazzah" -c user.email="kamelgazzah@gmail.com" commit …`.
- Jamais de `.env`, `.env.*` (sauf `.env.example`), `.neon`, sauvegardes `.dump`, fichiers personnels (PDF, exports SQL Server).
- **Versioning obligatoire dans `ydna`** : chaque push sur `main` porte une nouvelle version (§4.4). Le hook `.githooks/pre-push` refuse sinon.
- Site statique : après modification, `python tools/check_links.py .` doit afficher `broken links: 0`.

### 3.4 Si un secret a été poussé par erreur
1. **Considérer le secret comme compromis** : le changer immédiatement (Neon §2.6, Render, Google Cloud, Gmail).
2. Supprimer le fichier et committer ; l'historique Git conserve l'ancienne version : la rotation du secret est la vraie protection.
3. Consulter **Security → Secret scanning alerts** pour clôturer l'alerte.

---

## 4. Gouvernance de l'application

### 4.1 Rôles
| Rôle | Attribution | Droits |
|---|---|---|
| `admin` | Variable `ADMIN_EMAILS` (par défaut `ALLOWED_EMAILS`), appliquée à chaque démarrage ; ou Administration → Utilisateurs | Administration (utilisateurs, arbres, e-mail, roadmap, changelog, manuel), statistiques, tous les arbres, édition des fiches |
| `dataadmin` | Administration → Utilisateurs | Périmètre à définir (gestion des données) |
| `user` | Par défaut à la création du compte | Profil ; lecture des arbres auxquels l'admin lui a donné accès (vivants masqués) |

Le rôle et l'état « désactivé » ne peuvent pas être modifiés par l'utilisateur lui-même (refusé par l'API). Les contrôles d'accès sont faits **côté serveur**.

### 4.2 E-mail : API Gmail en HTTPS (Administration → E-mail)
Render (offre gratuite) bloque le SMTP sortant : la plateforme envoie ses e-mails par l'**API Gmail** (HTTPS, port 443) avec une autorisation OAuth 2 limitée à l'envoi (`gmail.send`). L'adresse d'envoi est un **compte Gmail dédié**, choisi dans l'interface (rien n'est écrit dans le code).

**Mise en place (une fois)** — le guide pas à pas est aussi affiché dans l'onglet E-mail :
1. Se connecter à https://console.cloud.google.com avec le compte Google qui administrera le projet → **créer un projet** (ex. `ydna-mail`).
2. **APIs & Services → Library** → rechercher *Gmail API* → **Enable**.
3. **APIs & Services → OAuth consent screen** (*Google Auth Platform*) : type **External**, nom de l'application `YDNA`, e-mail d'assistance, scope `.../auth/gmail.send`. Puis **Audience → Publish app** pour passer en **In production**. ⚠️ En mode *Testing*, l'autorisation expire au bout de **7 jours** et les e-mails cessent de partir.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID** : type **Web application** ; *Authorized redirect URIs* :
   - `https://ydna.onrender.com/api/admin/email/callback` (production) ;
   - `http://localhost:3000/api/admin/email/callback` (local, facultatif).
   L'URI exacte est affichée (copiable) dans l'onglet E-mail.
5. Copier l'**ID client** et le **secret client** → Administration → **E-mail** → les coller avec le nom d'expéditeur (ex. « Msaken DNA ») → **Enregistrer**.
6. Cliquer **Connecter le compte Gmail** → se connecter avec le **compte Gmail dédié** → accepter. Google peut afficher « application non validée » : *Paramètres avancés → Accéder à YDNA* (normal pour une application personnelle non soumise à vérification).
7. De retour dans l'onglet E-mail : statut « Connecté : adresse… » → **Envoyer un e-mail de test**.

**Stockage** : l'ID client est en clair ; le secret client et le jeton de rafraîchissement sont **chiffrés** (AES-256-GCM) dans `app_settings` et jamais renvoyés au navigateur.

**Changer d'adresse d'envoi** : **Déconnecter**, puis **Connecter le compte Gmail** avec la nouvelle adresse. Changer d'ID client réinitialise automatiquement la connexion.

**Rotation du secret client** : Google Cloud → Credentials → le client → *Add secret* → coller le nouveau dans l'onglet E-mail → enregistrer → reconnecter Gmail → test → supprimer l'ancien secret dans Google.

**Révoquer l'accès** (compte d'envoi compromis) : https://myaccount.google.com/permissions (avec le compte d'envoi) → YDNA → supprimer l'accès ; puis Déconnecter dans l'application.

**Diagnostic des erreurs Gmail** (message affiché dans l'onglet E-mail ou dans Utilisateurs) :
| Message / cause | Action |
|---|---|
| Gmail n'est pas connecté | Étapes 5 à 7 |
| Autorisation expirée ou révoquée (`invalid_grant`) | Application restée en *Testing* (7 jours), mot de passe du compte changé ou accès révoqué : publier l'application (étape 3) puis reconnecter |
| Client OAuth invalide (`invalid_client`) | ID ou secret client erroné/supprimé : ressaisir |
| `redirect_uri_mismatch` | L'URI de l'étape 4 ne correspond pas exactement à celle affichée (http/https, domaine, `BETTER_AUTH_URL`) |
| API Gmail désactivée (403) | Étape 2 sur le bon projet Google Cloud |
| Quota dépassé | Limite d'envoi Gmail (~500/jour pour un compte gratuit) : attendre 24 h |
| Aucun jeton de rafraîchissement reçu | Retirer l'accès YDNA sur https://myaccount.google.com/permissions puis reconnecter : Google ne renvoie le jeton qu'au premier consentement |

### 4.3 Comptes utilisateurs (Administration → Utilisateurs)
- **Créer** : e-mail, nom, rôle → le compte est créé sans mot de passe et une **invitation** part par e-mail avec un lien « Définir mon mot de passe » (valable **24 h**, à usage unique). Si l'e-mail ne peut pas partir (Gmail non connecté, erreur), le lien est **affiché à l'admin** pour le transmettre lui-même.
- **Renvoyer le lien** : nouvelle invitation (compte sans mot de passe) ou lien de réinitialisation (compte actif).
- **Statuts** : *Invité* (mot de passe jamais défini), *Actif*, *Désactivé*. Dernière connexion visible.
- **Désactiver** : bloque la connexion et ferme immédiatement toutes les sessions ; réversible. **Supprimer** : définitif (compte, sessions, identifiants).
- Garde-fous : un admin ne peut ni se rétrograder, ni se désactiver, ni se supprimer.
- **Mot de passe oublié** : lien sur `/login` → e-mail de réinitialisation (réponse identique que l'adresse existe ou non). Définir un mot de passe via un lien valide aussi l'adresse e-mail.
- **Inscription libre (V0.6.0)** : voir §4.3 bis A. Le compte admin initial se crée toujours via `/login?signup=1` (adresse de `ALLOWED_EMAILS`).
- **Statuts** supplémentaires : *En attente de validation* (demande d'inscription non traitée : connexion refusée), *Refusé* (connexion refusée ; compte supprimé 30 jours après le refus).

> **Envoi d'e-mails en pause (V0.3.0)** : tant qu'aucun fournisseur n'est choisi, les liens d'invitation / de mot de passe s'affichent dans Utilisateurs : **Copier le lien** ou **Envoyer avec ma messagerie** (message pré-rempli dans votre messagerie). Options pour réactiver l'envoi : Brevo (API HTTPS ou SMTP port 2525), Gmail API (§4.2), ou Render payant (SMTP autorisé).

### 4.3 bis A Demandes d'inscription (Administration → Demandes d'inscription, V0.6.0)
- **Parcours** : le visiteur remplit `/signup` (langue, prénom/nom arabe ou latin, famille, filiation aussi loin qu'il la connaît, précisions, e-mail, mot de passe, consentement). Un compte est créé avec `status = 'pending'` : **aucune session n'est ouverte** et toute connexion est refusée avec le message « demande en attente ». Anti-abus : champ piège invisible, 5 demandes / heure / IP (les formulaires invalides ne comptent pas).
- **Notification** : chaque admin reçoit une notification dans l'application (cloche) ; l'e-mail à l'admin ne part que si l'envoi Gmail est configuré (§4.2).
- **Examen** : suggestions automatiques (personnes de l'arbre de même prénom, triées par nombre de générations qui correspondent ; pères possibles) + recherche manuelle ; lien « voir dans l'arbre ».
- **Décisions** (une seule par demande) :
  - *Approuver et rattacher* : le compte est lié à la personne choisie (`signup_request.person_id`) et reçoit l'accès (`tree.member_access`) aux familles de cette personne. Une personne déjà rattachée à un autre compte est refusée. Si la personne n'existe pas encore : la créer d'abord depuis la fiche de son père (onglet Arbre), puis rattacher.
    **V0.6.6** : le membre rattaché voit **tout l'arbre**, en lecture seule, vivants compris, sauf les personnes cochées « Masquer cette personne aux membres » (sa propre fiche lui reste visible). À sa première ouverture (rien de mémorisé dans son navigateur), l'arbre s'ouvre « À partir de » son arrière-arrière-grand-père (4 générations au-dessus, ou le plus haut ancêtre connu), sa fiche sélectionnée et centrée.
  - *Approuver comme invité* : connexion autorisée, **aucun arbre** (page « En attente de rattachement »). **Rattacher plus tard (V0.6.6)** : filtre *Approuvées* → **Détails** → choisir la personne → **Rattacher** (aussi pour corriger le rattachement d'un membre ; les accès déjà donnés restent, à retirer dans Arbres → Accès des membres si besoin).
  - *Refuser* (motif facultatif, transmis à la personne) : sessions fermées ; la demande **et le compte** sont supprimés automatiquement **30 jours** après le refus.
- **Arbres Y-SNP (V0.6.10)** : sous la fiche de la demande, liste des arbres d'haplogroupes avec **Aucun accès** (défaut) / **Lecteur** / **Contributeur**, pour un invité comme pour un membre rattaché (les deux espaces sont indépendants). Le choix part avec l'approbation (champ `phylo` de `POST /api/admin/signups/:id/approve`, même transaction : un rôle invalide annule tout). Demande déjà approuvée : bouton « Enregistrer ».
- **Une demande ne crée jamais de personne dans l'arbre.**
- L'utilisateur voit le résultat dans **Mon espace** (`/me`) ; e-mail de décision dans sa langue seulement si l'envoi est configuré.
- Tables : `signup_request` (fiche, filiation JSON, décision, personne rattachée, auteur et date de décision) et `notification` (destinataire, type, données, lu le) ; colonnes `user.status` (`approved` / `pending` / `rejected`) et `user.lang` (`fr` / `en` / `ar`).

### 4.3 bis Arbres généalogiques (Administration → Arbres)
- **Importer** : identifiant de famille (`gazzah`), noms arabe et latin, fichier **JSON** (format `data/<famille>.json` du dépôt https://github.com/kamelgazzah/msaken : `id, nom, genre, id_pere, photourl, comments`) ou **CSV** exporté de SQL Server en **UTF-8** (colonnes `id`, `nom`/`prenom`, `id_pere` ; facultatif `genre`, `prenom_lat`, `mere`, `naissance`, `deces`, `comments`). **1. Analyser** (rien n'est écrit) → vérifier le rapport → **2. Importer** (transaction unique). Limite : 7 Mo par fichier.
- **Import initial automatique (V0.4.0)** : au premier démarrage après le déploiement, le script `server/tree/seeds/` importe les arbres **Msaken** et **El Gazzah** (fichiers dans `server/tree/seeds/data/`). Il ne s'exécute qu'une fois (ligne `2026-12-06-tree-msaken-gazzah` dans la table `app_migrations`) et ignore une famille déjà présente. Vérifier dans Render → Logs les lignes `[seed] … importée`, puis Administration → Arbres. En cas d'échec, rien n'est écrit et le script retente au démarrage suivant (message `[seed] … a échoué`). ⚠️ Un serveur **local** branché sur Neon (`npm start` avec le `.env` de production) exécuterait aussi ce script sur la production : sans danger (même résultat, une seule fois), mais à savoir.
- **Règle d'import (V0.5.1)** : comme la page publique `msaken_tree.html` du dépôt msaken, seuls **la racine (première personne sans père du fichier) et ses descendants** sont importés ; les autres (père absent du fichier) sont listés dans l'analyse et non importés. Case **Seulement la racine et ses descendants** (cochée par défaut) pour changer ce comportement. L'identifiant **0** est un père valide.
- **Réimport correctif d'El Gazzah (V0.5.1)** : le script `2026-12-07-tree-gazzah-reimport` supprime puis réimporte El Gazzah une seule fois (1 105 personnes, 1 racine) et ramène Msaken à 8 personnes ; les personnes communes aux deux arbres sont conservées. Logs Render : `[seed] … supprimé (… personnes) et réimporté (1105 personnes, 41 écartées)`. S'il affiche `[seed] … bloqué` (visible aussi dans Administration → Base de données et application → Migrations de données), une fiche a été modifiée à la main : rien n'a été changé ; décider avec Claude (annuler la modification ou garder l'arbre actuel). Depuis la V0.5.4, les fiches seulement marquées « Décédé + ascendants » ne bloquent plus : elles gardent ce statut et leur historique après le réimport (cas de la production : ID 97 à 101). Les 41 personnes écartées sont dans `tree.change_log` (action `reimport`) : `SELECT changes->'excluded' FROM tree.change_log WHERE action = 'reimport';`. Source de référence des données : dépôt https://github.com/kamelgazzah/msaken, cloné en local dans `d:\kamel\msaken` (lecture seule).
- **Réimporter** le même fichier met à jour les fiches (clé : `id` d'origine, colonne `legacy_id`) sans doublon ; une fiche **modifiée à la main** n'est plus écrasée. Les ancêtres communs à plusieurs familles sont partagés (même `id` d'origine).
- **Noms latins** : générés automatiquement (signe ≈ sur la fiche) ; corriger sur la fiche (**Modifier** → Prénom latin) ; laisser vide pour revenir à l'automatique.
- **Vivants / décédés** : à l'import, présumé décédé si ≥ 4 générations de descendants, décès mentionné dans les notes ou date ancienne ; sinon statut « inconnu ». Compléter avec **Modifier** → Statut, ou **Décédé + ascendants** (la personne et toute sa lignée paternelle). **Depuis V0.6.6** le statut ne masque plus rien : les membres rattachés voient tout, sauf les personnes cochées **Masquer cette personne aux membres** (fiche → Modifier ; colonne `tree.person.hidden_from_members`), par exemple après une opposition RGPD. La case « Consentement » a disparu du formulaire (colonne `consent` conservée).
- **Accès des membres** : un membre ne voit un arbre que s'il est **rattaché** à une personne (Demandes d'inscription, V0.6.6) **et** a l'accès à la famille (donné automatiquement au rattachement). Accès supplémentaire : **Accès des membres** → choisir le membre et la famille → **Donner l'accès**. Retirer à tout moment ; supprimer un compte supprime ses accès.
- **Éditer l'arbre (V0.5.0)** : page **Arbre généalogique**, sélectionner la personne (clic ou recherche), puis les boutons de sa fiche :
  - **+ Enfant** / **+ Frère / sœur** : prénom arabe obligatoire (latin automatique si vide). Une personne ajoutée a le statut « inconnu » (masquée pour les membres) tant que Statut ou Consentement n'est pas renseigné. Sur une racine, « + Frère / sœur » crée une nouvelle racine.
  - **Changer le père** : rechercher le nouveau père ; la personne part **avec toute sa descendance**. Refusé si le père choisi est une femme ou un descendant de la personne (boucle). **Aucun père (racine)** détache la personne.
  - **Supprimer** : seulement une personne **sans enfants** (rattacher d'abord les enfants ailleurs), et **seulement après avoir tapé « supprimer cette personne »** dans l'encadré de confirmation (V0.6.8 ; le serveur refuse la suppression sans cette phrase, champ `confirm` de la requête). Le contenu de la fiche est gardé dans `tree.change_log` (action `delete`). ⚠️ Une personne supprimée qui figure encore dans un fichier d'import (même `id` d'origine) serait recréée par un **réimport** de ce fichier.
  - Un **ancêtre commun** à Msaken et El Gazzah est signalé sur la fiche : la modification apparaît dans les deux arbres.
  - **Historique** : créations, modifications (champs changés), suppressions, « décédé + ascendants », avec date et auteur.
- **Affichage (V0.5.2)** : onglet **Site public** = copie exacte de l'affichage `msaken_tree.html` (fichiers Treant.js du site recopiés dans `web/src/vendor/treant/`, à ne pas modifier) ; boutons **À partir de cette personne** / **Jusqu'à cette personne** au-dessus de la fiche ; **Plein écran** ; vue **Arbre** : **Exporter PNG / SVG** (toutes les branches ouvertes). Cette version ne touche pas aux données des arbres.
- **Taille de la fenêtre (V0.5.5)** : poignée sous l'arbre à tirer pour changer la hauteur (mémorisée dans le navigateur, clé `tree.height` ; double-clic ou « Hauteur par défaut » pour revenir) ; bouton **Agrandir / Réduire** pour utiliser toute la largeur de la fenêtre (clé `tree.wide`). Sur ordinateur (souris, écran ≥ 760 px), les vues Arbre et Liste sont plus compactes ; sur écran tactile les espacements restent larges pour le doigt.
- **Affichage mémorisé (V0.5.5)** : l'état de chaque arbre est gardé dans le navigateur (`localStorage`, code `web/src/lib/viewstate.js`) : clés `tree.state.<famille>` (sélection, portée, branches de la Liste), `tree.view.<famille>.<portée>.graph` (vue Arbre : branches, zoom, position, orientation), `tree.public.hidden.<famille>.<portée>` et `tree.public.scroll.<famille>.<portée>` (vue Site public). Propre à chaque navigateur (pas synchronisé entre appareils). Le bouton **↺ Réinitialiser** (confirmation demandée) efface ces clés pour **toutes** les familles ; les préférences `tree.view`, `tree.script`, `tree.orient`, `tree.height`, `tree.wide` sont gardées. Vue Arbre : boutons de zoom **− / 100 % / +** en plus de la molette et du pincement.
- **⤒ Racine (V0.7.6)** : `goRoot` dans `web/src/pages/Tree.jsx` — enlève la portée, efface seulement les clés de l'arbre entier de cette famille (`tree.view.<famille>.all.graph`, `tree.public.hidden|scroll.<famille>.all`, fonction `forgetKeys` de `viewstate.js`), remonte les vues (affichage par défaut : racine + enfants), sélectionne et centre la racine. Arbres Y-SNP : `goRoot` dans `web/src/pages/Ysnp.jsx` (portée enlevée, seule la racine ouverte, sélection + `focusN`). Absent de « Ma lignée », de « Chemin de lignée » et d'un lien partagé limité à une partie de l'arbre (`sharedScoped`).
- **Ordre des frères et sœurs (V0.5.5)** : sur la fiche d'une personne qui a un père, « Position i sur n enfants de … » avec **↑ Avant / ↓ Après** (échange avec le voisin). Stocké dans `tree.person.sibling_order` (NULL = ordre d'import, par `id`) ; au premier déplacement, les enfants de ce père sont numérotés 1..n. Historique : action `reorder`. Contrôle : `SELECT father_id, id, first_name_ar, sibling_order FROM tree.person WHERE sibling_order IS NOT NULL ORDER BY father_id, sibling_order;`
- **Contrôles** : la page `/tree` affiche le nombre de personnes et de fiches masquées ; l'historique d'une fiche est dans `tree.change_log`.
- **Ville / village et tribu d’un arbre (V0.8.39)** : colonnes additives `tree.family.place_id` → `lib.place` et `tree.family.tribe_id` → `lib.tribe` (`ON DELETE SET NULL`), créées par `migrateLibrary` (après `migrateTree` et `migratePhylo`), vides tant que l’admin ne les remplit pas. `PATCH /api/admin/tree/families/:slug` accepte `placeId` / `tribeId` (null = effacer ; 400 si l’entrée n’existe pas) ; même nom (normalisé par `searchKey`) + même lieu + même tribu qu’un autre arbre ⇒ 409 `{ duplicate: slug }`, sauf `force: true`. `familiesFor`, l’aperçu admin et `GET /api/signup/families` renvoient `placeId, placeLat, placeAr, placeCountry, tribeId, tribeLat, tribeAr` (constantes `FAMILY_PLACE` / `FAMILY_PLACE_JOIN` de `server/tree/routes.js`). La fusion de deux lieux ou tribus de la Bibliothèque reporte les arbres sur l’entrée gardée. Libellé « Nom (lieu · tribu) » : `web/src/lib/treeLabel.js` ; écran `TreeAdmin.jsx` (`LibPick`, recherche `LinkSearch` avec ajout d’une entrée manquante) ; en-tête `.tree-where` de `Tree.jsx`.
- **Import d’une liste de personnes (V0.8.40)** : `server/tree/personsImport.js`, route `POST /api/admin/tree/persons-import` (montée dans `server/index.js` avec un corps JSON de 6 Mo, admin) : `{ rows, filename, format, commit, skipDuplicates }`, chaque ligne `{ first, father, grandfather, family, gender, birth, death, place, notes: valeur ou liste, other: [[colonne, valeur]] }` lue dans le navigateur (`web/src/components/admin/PersonsImport.jsx` : CSV avec guillemets, séparateur deviné, UTF-8 puis windows-1256 / 1252 ; JSON). Sans `commit` : `{ stats, sample, problems }` sans écriture. Avec : une ligne `tree.import_batch` (format `'persons'`, `family_id` NULL) puis les `tree.person` (`living = 'unknown'`, `living_source = 'import'`, `import_batch_id`), une ligne `create` par personne dans `tree.change_log`. Doublons : clé « prénom | premier mot du père | nom » (arabe et latin, `searchKey`) contre la base et le fichier. Colonnes additives `tree.person.place_id` → `lib.place` (`ON DELETE SET NULL`, suivie par la fusion de lieux) et `tree.person.place_text`, créées par `migrateLibrary`. `GET /api/admin/tree/outside` renvoie aussi filiation, lieu, import (`why = 'import'`) et `imports` ; `GET|DELETE /api/admin/tree/persons-imports[/:id]` liste / annule (supprime seulement les personnes non `manual_edit`, hors arbre, sans mariage ni enfant). `PATCH /api/admin/tree/persons/:id` accepte `placeId`, `placeText`, et un prénom latin seul.

### 4.3 bis C Épouses, époux et mères (fiche d'une personne, V0.6.4)
- **Ajouter** : fiche → « + Épouse » (ou « + Époux » pour une femme) → *Personne existante* (recherche dans tous les arbres) ou *Nouvelle personne* (n'entre dans aucun arbre ; s'affiche à côté de son conjoint). Le genre de la personne doit être renseigné.
- **Recherche par la chaîne des noms (V0.6.20)** : *Personne existante* (route `GET /api/admin/tree/persons-search?gender=&q=`) et la barre de recherche de l'arbre acceptent « prénom père grand-père … [nom de famille] », en arabe, en latin ou mélangés, liaisons بن / بنت / ben / bent / ibn facultatives. Logique commune `server/tree/namesearch.js` (`searchKey`, `queryTokens`, `matchChain`), importée aussi par `web/src/pages/Tree.jsx`. Le serveur filtre en SQL sur le prénom (1er mot, lettres arabes, chadda / voyelles et accents latins unifiés), remonte jusqu'à l'arrière-grand-père (ou le « nom du père » saisi au-delà des ancêtres connus), classe (égal 3, début 2, contenu 1 par mot) et renvoie 50 résultats au plus. Sur téléphone, la fiche passe en plein écran au toucher du champ (`revealInSheet` dans `web/src/components/Sheet.jsx`, événement `smartdna:sheet-full`).
- **Modifier / retirer** : lien « Modifier » à côté du conjoint (année, rang, fin : divorce / veuvage, notes, « Retirer ce mariage »). Retirer efface la mère des enfants du couple. Depuis V0.6.8, un conjoint resté seul (dans aucun arbre, sans enfant) est **gardé** (retrouvable par « Personne existante ») ; pour le supprimer aussi, taper « supprimer cette personne » dans l'encadré (journal conservé).
- **Enfants d'un époux hors arbre (V0.6.8)** : fiche de l'époux → **+ Enfant** ; la mère (son épouse de l'arbre) est choisie d'office et obligatoire tant que le père n'est dans aucun arbre. L'enfant n'entre dans aucun arbre (arbres patrilinéaires) : il s'affiche sous sa mère (« + » de sa case). Route `POST /api/admin/tree/persons/:id/children`. Ordre de ces enfants : fiche de l'enfant → « Position i sur n enfants de … » **↑ Avant / ↓ Après** (route `/order` avec `by: "mother"`, colonne `sibling_order`, parmi les enfants de la mère dont le père n'est dans aucun arbre).
- **Téléphone (≤ 900 px, V0.6.8)** : la fiche s'ouvre dans un panneau en bas de l'écran (composant `web/src/components/Sheet.jsx`) ; l'arbre se centre sur la partie visible au-dessus du panneau. Même chose pour la page Y-SNP.
- **Mère d'un enfant** : fiche de l'enfant → « Choisir la mère » (parmi les épouses du père), ou champ « Mère » à la création d'un enfant. Les anciens champs texte « Mère (arabe / latin) » restent affichés tant qu'aucune mère n'est liée ; aucune épouse n'est créée automatiquement à partir d'eux.
- **Affichage** : sélecteur « Sans épouses | Avec épouses » des vues Arbre et Liste (mémorisé dans le navigateur). Avec : cases des conjoints à côté de la personne, même taille, bleu = homme, rose = femme ; la vue « Site public » ne change pas.
- **Vie privée** : depuis V0.6.6, les épouses sont visibles des membres rattachés, sauf si « Masquer cette personne aux membres » est coché.

### 4.3 bis F Partage d'un affichage (V0.6.14)
- **V0.6.14 — visites sans compte** : `POST /api/visits/app` n'exige plus de session. Membre connecté : compte, sans IP (comme en V0.6.1) ; visiteur sans compte : adresse IP et provenance de la première page ; administrateur et copie locale : rien. `GET /api/visits/stats?who=member|anon`. Pour tester en local : `VITE_TRACK_LOCAL=1 npm run build` et `VISITS_ALLOW_LOCAL=1` côté serveur (ne pas déployer ce build).
- **V0.8.41 — liste et pays des visites** : `GET /api/visits/list?site&who&from&to&country&ip&q&page&size` (admin ; 50 par défaut, 10 à 200 ; `from` / `to` = instants ISO calculés par le navigateur dans son fuseau, `to` exclu ; `country` = code ISO ou `unknown` ; `ip` et `q` en `ILIKE` avec `%` et `_` échappés ; `q` cherche dans la page, le nom et l’e-mail du membre) → `{ total, page, pages, size, rows }` ; `GET /api/visits/by-country` (mêmes filtres de site, de visiteurs et de dates, visites avec IP seulement) → `{ rows: [{ country, views, ips }] }`. Code : `visitFilter` dans `server/visits.js`, `CountryChart` et `VisitsList` dans `web/src/pages/Dashboard.jsx` (12 premiers pays + Autres + Inconnu, clic → filtre de la liste). `GET /api/visits/stats` est inchangé.
- Bouton **Partager** (arbre généalogique et arbres Y-SNP), ouvert à tout membre qui voit l'arbre. Le lien `/tree/s/<code>` ou `/ysnp/s/<code>` (12 caractères aléatoires) ouvre l'état exact en lecture seule.
- Stockage : table `app_share` (id, kind `tree` | `phylo`, target = slug, state JSON = clés d'affichage mémorisées, label, auteur, date, nombre d'ouvertures). **Aucune donnée d'arbre** n'y est copiée ; l'accès est revérifié à chaque ouverture (`familiesFor` / `treesFor`).
- Routes : `POST /api/shares` (corps ≤ 256 ko), `GET /api/shares/:id`, `GET /api/shares?kind=&target=` (mes liens ; l'admin voit tout), `DELETE /api/shares/:id` (auteur ou admin).
- Navigateur : `lib/viewstate.js` — toutes les lectures / écritures d'affichage passent par `store` ; un lien ouvert remplace le stockage par une copie en mémoire (`setOverlay`), refermée en quittant la page (`App.jsx`).
- Liens sans expiration. Pour tout retirer : `DELETE FROM app_share;` (ou par auteur : `WHERE created_by = '<id>'`).
- **Liens publics** : colonnes `app_share.public`, `public_by`, `public_at` ; `PATCH /api/shares/:id { public, confirm }` réservé à l'admin (`confirm: true` obligatoire pour un arbre généalogique). Lecture sans compte : `GET /api/public/shares/:id` (404 si le lien n'est pas public) renvoie l'état **et les données** de l'arbre préparées par `familyPayload(fam, null)` / `phyloPayload(tree, null)` : comme un membre sans droit — personnes `hidden_from_members` masquées (`masked: true`, aucun nom), sans notes, photos ni notes de mariage, sans `me` ; Y-SNP sans échantillons, `canEdit` faux. Un membre connecté sans accès à l'arbre passe aussi par cette route si le lien est public.
- **Commentaires** : table `app_share_comment` (share_id → `app_share` ON DELETE CASCADE, user_id facultatif, name, email jamais affiché, body ≤ 2000, status `pending` | `approved` | `rejected`, reviewed_by / reviewed_at). Public : `GET /api/public/shares/:id/comments` (publiés seulement), `POST /api/public/shares/:id/comments` (limite 5 / 10 min par IP, champ piège `website`, corps ≤ 16 ko) → `pending`, notification `share-comment` aux admins et à l'auteur du lien. Modération (auteur du lien ou admin) : `GET /api/shares/:id/comments`, `PATCH /api/shares/:id/comments/:cid { status }`, `DELETE /api/shares/:id/comments/:cid`. Repasser un lien en privé garde ses commentaires.
- **Administration → Partages** (`web/src/components/admin/SharesAdmin.jsx`) : `GET /api/admin/shares` (tous les liens et compteurs), `GET /api/admin/shares/:id/views` (journal, 500 dernières lignes), `PATCH /api/admin/shares/:id { revoked }` (annuler / réactiver : colonnes `revoked_at`, `revoked_by`) ; un lien annulé répond **410** « Ce lien de partage a été annulé » (privé, public et dépôt de commentaire). Réponses des routes de partage en `Cache-Control: no-store`.
- **Journal des consultations** : table `app_share_view` (share_id, at, ip, user_id, via `private` | `public`), alimentée à chaque ouverture réussie sauf administrateur et copie locale (`appIsLocal`, `VISITS_ALLOW_LOCAL=1` pour les tests) ; purge quotidienne avec la même durée que les visites (`purgeOldShareViews`, `VISIT_RETENTION_DAYS`).
- **V0.6.16 — vues et export mobile** : onglets d'un lien limités par `SHARED_VIEWS` (`Tree.jsx` : graph, lineage, list ; `Ysnp.jsx` : list, graph, chrono, path) plus la vue d'origine (`sharedFirstView`) ; styles `.shared-lite .tree-views` (pastilles). Export : toutes les images passent par `deliver()` dans `web/src/lib/treeviz.js` — ordinateur : téléchargement ; téléphone (`pointer: coarse` ou agent mobile) : `navigator.share({ files })` si `canShare`, sinon (ou en cas d'erreur autre qu'une annulation) aperçu `.export-preview` (`preview()`).
- **V0.6.17 — propositions de changements** : table `tree.proposal` (`server/proposals.js`, migration `migrateProposals`) — `kind` add / edit / info / delete, `data` (valeurs proposées), `before` et `person_updated_at` (avertissement « la fiche a changé »), auteur (`user_id` ou `name` + `email`), `share_id`, `status` pending / info / approved / rejected, `admin_note`, `reply`, `result_person_id`. Routes : `POST /api/proposals` (monté avant `express.json`, limite `proposalLimit` 10 / 10 min, champ piège ; droits : membre ayant accès à la famille, ou lien partagé via `visitorShare()` exporté de `server/shares.js` — même famille), `GET/PATCH /api/me/proposals`, `GET/PATCH /api/admin/proposals`. La validation est faite par la page admin (`web/src/components/admin/ProposalsAdmin.jsx`) avec les routes d'édition existantes (`POST /api/admin/tree/persons/:id/children`, `PATCH`/`DELETE /api/admin/tree/persons/:id`), puis `PATCH /api/admin/proposals/:id`. Formulaire : `web/src/components/tree/ProposeSheet.jsx` ; libellés communs `web/src/lib/proposals.js` ; notifications `tree-proposal` et `tree-proposal-decision`. Aucune donnée d'arbre n'est insérée sans action de l'admin.
- **V0.6.16 — élargir un affichage limité** : champ `scope.wide` (`null` | `near` | `all`) dans `Tree.jsx` (`tv` : `near` = toute la lignée + enfants et petits-enfants de chaque ancêtre) et `Ysnp.jsx` (`scoped()`), boutons `web/src/components/ScopeWiden.jsx` ; sur un lien partagé, `sharedWide` = valeur partagée, tout élargissement au-delà ouvre `MemberPrompt` (aucune donnée en plus n'est affichée) ; `JoinInvite` sous l'arbre si non connecté (`SharedView.jsx`, `share.signedIn`). Orientation visible sur la page partagée : classe `.orient-seg`.
- **V0.6.15 — écran allégé** : la page d'un lien (`SharedView` → `Tree` / `PhyloTree` avec `shared`) porte la classe `shared-lite` (styles : en-têtes, onglets, barre d'outils, portée, poignée de hauteur masqués ; dans `.viz-tools` seuls `.zoom-seg` et `.fit-btn`) ; pas de fiche (`tree-side` / `ph-side` non rendus) ; en-tête réduit (`SHARE_PATH` dans `App.jsx`), pas de pied de page ni de bouton d'aide (`HelpFab`). Barre : `web/src/components/SharedBar.jsx`, fenêtre des suggestions : `ShareComments.jsx`. Commentaires d'un lien privé : `commentableShare()` (membre connecté autorisé, `allowed()`).
- **Export** : barre du lien partagé (`SharedBanner`, `exportStage()` de `web/src/lib/treeviz.js`) — PNG / SVG du plus grand dessin SVG de la vue, rendu complet comme `exportView`. Aucune route serveur.

### 4.3 bis E « À partir de cette personne » : ancêtres au-dessus (V0.6.5)
- Bandeau du périmètre → « ↥ +1 génération au-dessus » (ou ↥ sur la case du haut) : ajoute le père de la personne du haut ; lignée directe uniquement. « ↧ Retirer » revient d'un cran ; « Arbre complet » quitte le périmètre.

### 4.3 bis D Parents des conjoints (V0.6.5)
- **Ajouter** : fiche d'un conjoint hors arbre → « + Père » / « + Mère » → *Nouvelle personne* (hors arbre) ou *Personne existante* (recherche dans tous les arbres). Recommencer depuis la fiche du parent pour remonter plus haut (sans limite).
- **Règles** : le père est un homme, la mère une femme ; pas de boucle (un descendant ne peut pas devenir parent) ; une personne qui a déjà un père (ou une mère) doit d'abord le retirer. Père et mère connus → mariage créé automatiquement.
- **Père pris dans un arbre** : l'enfant entre dans cet arbre (parmi les enfants du père) ; « Retirer le père » l'en fait sortir.
- **Retirer** : « Retirer le père / la mère » ; depuis V0.6.8, un parent resté seul (sans arbre ni autre enfant) est **gardé**, sauf si l'admin tape « supprimer cette personne » dans l'encadré (journal conservé).
- **Enfants d'une femme de l'arbre** (vue Arbre) : « + » sur sa case quand des enfants l'ont pour mère ; affichés sous elle en pointillés dorés, une génération (leur place réelle reste sous leur père). Pour indiquer la mère : fiche de l'enfant → « Choisir la mère », ou, en une fois, fiche de la femme (ou du mari) → bouton « ↳ Rattacher à ce couple les N enfants … sans mère indiquée » sous la ligne du conjoint.
- **Affichage** : case « Parents des conjoints » (vue Arbre, avec « Avec épouses ») ; ↥ sur la case d'un parent → Ma lignée.
- **Vie privée** : mêmes règles que le reste de l'arbre (V0.6.6 : visibles des membres rattachés, sauf personne masquée aux membres). Un membre voit la lignée des conjoints venus d'autres arbres (ascendants directs uniquement).

### 4.3 bis B Phylogénie Y-SNP (Administration → Phylogénie, V0.6.3)
- **Vues (V0.6.13)** : Liste, Arbre, Frise, **Chronogramme** (x = année du TMRCA de chaque branche), **Phylogramme SNP** (x = SNP cumulés depuis la racine), **Circulaire**, **Chemin de lignée** (racine → branche sélectionnée) ; code `web/src/components/ysnp/PhyloViews.jsx`, sans changement serveur. Vue choisie mémorisée dans le navigateur (`ysnp.view`).
- **Portée (V0.6.12)** : sur la fiche d'une branche, « À partir de cette branche » (+1 niveau au-dessus) et « Jusqu'à cette branche » limitent les trois vues à cette partie ; mémorisé dans le navigateur (`ysnp.scope.<slug>`).
- **Source** : arbre YFull YTree publié sur GitHub (https://github.com/YFullTeam/YTree) sous licence **CC BY 4.0** : citer YFull, la licence, signaler les modifications (mention affichée en bas de la page /ysnp). TheYtree et FamilyTreeDNA : **pas de copie** sans accord écrit (étude Y0 dans la roadmap).
- **Extraire** (sur le PC, dans le dossier de l'application ; mode d'emploi complet : [YFULL_EXTRACT.md](YFULL_EXTRACT.md)) : `npm run yfull:extract -- J-SK1382` → fichier `j-sk1382_yfull_<version>.json` (branches, SNP, âges ; aucun échantillon ; ignoré par git). Variante hors ligne : `--file current_tree.json --version 14.06.0`.
- **Importer depuis l'application (V0.6.11)** : Administration → Phylogénie → « Importer un arbre YFull » → onglet **Depuis YFull (direct)** : taper l'haplogroupe (« J-SK1382 ») → 1. Analyser (le serveur Render télécharge `current_tree.json` et `current_version.txt` depuis https://raw.githubusercontent.com/YFullTeam/YTree, ~15 Mo, délai 2 min) → 2. Importer. Onglet **Fichier JSON** : un extrait, ou `current_tree.json` complet téléchargé depuis GitHub (haplogroupe et version à saisir ; extraction dans le navigateur). Route `POST /api/admin/phylo/import-yfull` (`root`, `commit`), extrait gardé 30 min en mémoire du serveur ; lot d'import nommé « YFull direct : <racine> ». Extraction commune : `server/phylo/yfull-extract.js`.
- **Importer un fichier** : Administration → Phylogénie → onglet Fichier JSON → choisir le fichier → **1. Analyser** (nouvelles branches, âges modifiés, branches déplacées, absentes) → **2. Importer** (une transaction). Le premier import en production se fait ainsi, à la main : aucune donnée n'est insérée au déploiement.
- **Mettre à jour** (nouvelle version YFull) : refaire l'extraction et l'import. Les notes de l'admin sont conservées ; une branche absente de la nouvelle version est **signalée** (barrée), jamais supprimée.
- **Accès** : bloc « Accès des membres » de l'onglet, par arbre, avec un **rôle (V0.6.10)** : **Lecteur** (consulte) ou **Contributeur** (ajoute, modifie, déplace des branches, des SNP et des notes de cet arbre ; la suppression d'une branche, l'import, la zone danger, les accès et les personnes rattachées restent à l'admin). Colonne `phylo.member_access.role` (`reader` / `contributor`, défaut `reader`) ; changer le rôle dans la colonne « Rôle » du tableau. Le rôle se choisit aussi à la validation d'une demande d'inscription (§4.3 bis A). Routes d'édition `/api/phylo/nodes/…` (admin ou contributeur, contrôle par arbre) ; routes `GET/PUT /api/admin/phylo/users/:userId/roles`. L'admin voit tout. À la connexion, la page `/start` envoie vers le seul espace accessible ou propose le choix (Espace Msaken / J-SK1382).
- **Vues (V0.6.7)** : onglets **Liste**, **Arbre** (graphique : horizontal / vertical, zoom, « + / − », « Tout voir », « Centrer la sélection », export PNG / SVG) et **Frise** (axe en années du calendrier ; trait formation → TMRCA, intervalles de confiance à 95 % en pâle, bulle au survol). Ces vues sont en lecture seule, calculées dans le navigateur à partir des mêmes données (aucune route ni table nouvelle) ; code `web/src/components/ysnp/PhyloGraph.jsx` et `PhyloTimeline.jsx`. Mémorisé dans le navigateur : `ysnp.view`, `ysnp.orient`.
- **Notes** : sur la fiche d'une branche (page /ysnp), bouton « Ajouter / Modifier les notes » (admin), historisé dans `phylo.change_log`.
- **Édition manuelle (V0.6.9)** : fiche d'une branche → bloc « Édition (administrateur) » : **+ Sous-branche** (nom, SNP « A/alias, B », âges, notes ; marquée « ajout manuel »), **Modifier** (nom et âges, branches manuelles seulement), **Déplacer** (recherche de la nouvelle parente ; boucles refusées ; colonne `manual_parent` pour une branche YFull, « Rendre sa position à la source » l'enlève), **Supprimer** (sans sous-branche ni personne rattachée, après avoir tapé « supprimer cette branche », champ `confirm` vérifié par le serveur), **Historique**. « + Ajouter des SNP » sur toute branche ; seuls les SNP marqués « main » se retirent (✕). Routes `/api/admin/phylo/nodes/:id` (PATCH, DELETE), `/nodes/:id/children`, `/nodes/:id/snps`, `/snps/:id`, `/nodes/:id/history` ; colonnes `node.manual`, `node.manual_parent`, `snp.manual` ; journal `phylo.change_log`.
- **Réimport et changements manuels** : branches et SNP manuels gardés, branches déplacées laissées en place ; si YFull publie ensuite le même nom (branche ou SNP), la version YFull remplace l'ajout manuel. L'analyse affiche « Conservé : … » et « La source contient désormais … ».
- **Découper une branche (V0.6.19)** : fiche d'une branche ayant au moins 2 SNP → **⑂ Créer une sous-branche** (admin ou contributeur). 4 étapes : SNP qui passent à la nouvelle sous-branche (au moins un, la branche en garde au moins un), sous-branches directes déplacées dessous (facultatif), nom = préfixe de la branche (texte jusqu'au premier « - ») + un SNP choisi (noms déjà pris grisés), commentaire obligatoire (3 à 2 000 caractères). Route `POST /api/phylo/nodes/:id/split` `{ snpIds, childIds, nameSnpId, comment }`, une transaction ; la branche créée a `manual = true` et `split = true`, ses âges sont vides ; les sous-branches YFull déplacées prennent `manual_parent = true`. Journal `node-split` sur la nouvelle branche (`role: new`) et sur la mère (`role: parent`) avec SNP, sous-branches et commentaire. **Annuler ce découpage** : `POST /api/phylo/nodes/:id/unsplit` `{ comment }` (branches `split` seulement) — SNP, sous-branches (avec leur `manual_parent` d'avant) et personnes rattachées reviennent dans la mère, la branche est supprimée ; journal `node-unsplit` sur les deux. **Imports** : chaque SNP YFull déplacé est inscrit dans `phylo.snp_move` (`snp_name`, `from_node` = nom de la branche d'origine, `node_id`) ; après le remplacement des SNP, l'import le remet dans la sous-branche tant que YFull le place encore sur `from_node`, sinon la ligne est supprimée (la source l'emporte). L'analyse affiche « Découpages conservés : n SNP… » et, en avertissement, « La source a elle-même déplacé n SNP… » ; le journal `import` garde `keptSnpMoves` et `droppedSnpMoves`.
- **Insérer une branche parente (V0.7.7)** : fiche d'une branche B1 (ni racine ni paragroupe, au moins 2 SNP) → **⤒ Insérer une branche parente** (admin ou contributeur). Crée B2 entre B1 et sa parente B0. 4 étapes : SNP de B1 qui passent à B2 (au moins un, B1 en garde au moins un), branches sœurs (autres sous-branches de B0, sauf paragroupes) déplacées sous B2 (facultatif), nom = préfixe de B1 + un SNP choisi, commentaire obligatoire. Route `POST /api/phylo/nodes/:id/insert-parent` `{ snpIds, siblingIds, nameSnpId, comment }` sur B1, une transaction : B2 a `manual = true` et la colonne additive `inserted = true` ; B1 et les sœurs choisies passent sous B2 avec `manual_parent = NOT manual` (une branche YFull reste sous B2 aux imports) ; les SNP YFull déplacés sont inscrits dans `phylo.snp_move` avec `from_node` = nom de B1 (même mécanisme que le découpage, la source l'emporte). Journal `node-insert` sur B2 (`role: new`), B1 (`child`), B0 (`parent`) et chaque sœur (`sibling`), avec `{ name, parent, child, snps, siblings, childrenManualParent, comment }`. **Annuler cette insertion** : `POST /api/phylo/nodes/:id/uninsert` `{ comment }` sur B2 (`inserted` et `manual` seulement) — refusé (409) si B1 n'est plus directement sous B2 ; les SNP de B2 reviennent à B1 (`snp_move` de B1 supprimés, les autres suivent B1), les sous-branches de B2 reviennent sous B0 avec leur `manual_parent` d'avant (lu dans le journal), les personnes rattachées vont à B0, B2 est supprimée ; journal `node-uninsert` sur B2, B0 et chaque sous-branche remise. Badge « branche parente insérée » sur la fiche (`inserted` dans `phyloPayload`). Composants `InsertParentForm` / `UninsertForm` de `web/src/components/ysnp/NodeAdmin.jsx`.
- **Liste collée et âges (V0.7.8)** — découpage et insertion. Étape SNP : composant `SnpPicker` (`NodeAdmin.jsx`) ; `parseSnpList` coupe sur espaces, `,` et `;`, `matchSnpList` cherche par nom ou alias sans casse, ajoute aux cases cochées et renvoie les noms absents. Nouvelle étape « Âges » (`AgesStep`, `AgesSummary`, `ageWarnings`) : estimation `cutAt(n, f)` = formation − f × (formation − TMRCA) par paire (valeur, min, max), arrondie à 50 ans ; insertion (`proposeInsert`) : B2.formation = B1.formation, B2.TMRCA = coupe à f = k/n ; découpage (`proposeSplit`) : N.formation = coupe à f = (n−k)/n de la mère, N.TMRCA = TMRCA de la mère. Corps des routes `split` et `insert-parent` : `ages` { formed, formedLow, formedHigh, tmrca, tmrcaLow, tmrcaHigh } (entiers 0–200 000, `formed ≥ tmrca` sinon 400, fonction `newAges`) et `followManual`. Avec `followManual`, seules les branches **manuelles** suivent (`followAges`) : insertion → formation (et min/max) de B1 et des sœurs déplacées = TMRCA de B2 ; découpage → TMRCA de la mère et formation de ses autres sous-branches (hors paragroupes) = formation de N. Les branches YFull ne changent pas (l'import rétablirait leurs âges). Journal : `ages` et `agesBefore` { nom: anciennes valeurs } dans `node-split` / `node-insert` ; `unsplit` / `uninsert` appellent `restoreAges` (branches manuelles encore présentes) et journalisent `agesRestored`.
- **Paragroupes automatiques (V0.7.9)** : règle YFull — toute branche qui a au moins une sous-branche (hors paragroupe) a un enfant « X* » (`is_paragroup = true`), sans SNP, âges formation = TMRCA = TMRCA de X (valeur, min, max). `syncParagroup(db, id, email)` (`server/phylo/routes.js`) : crée le X* manquant (`manual = true`), aligne les âges d'un X* manuel sur le TMRCA de X, retire un X* **manuel** sans SNP quand X n'a plus de sous-branche (personnes rattachées → X) ; un paragroupe YFull (`manual = false`) n'est jamais touché. Appelée dans la même transaction par : ajout d'une sous-branche (parent), `PATCH` (la branche, ancien et nouveau parent ; pas pour un paragroupe), `split` (N et P), `insert-parent` (B2 et B0), suppression (parent, sauf si on supprime un paragroupe). `dropManualStars` retire les X* manuels d'une branche qui disparaît (`unsplit`, `uninsert`, suppression) avant de déplacer ses sous-branches. Résultat `paragroups: { added, removed }` ajouté au journal de l'opération. Réparation : `GET /api/admin/phylo/trees/:id/paragroups` (aperçu `{ add, remove }`), `POST … { confirm: true }` (journal `paragroup-sync` par branche) ; UI `ParagroupFix` dans `web/src/components/admin/PhyloAdmin.jsx`. Import : un X* manuel reste (jamais marqué absent) ; si YFull publie le même nom, l'upsert le reprend (`manual = false`).
- **Pays des branches (V0.7.10)** : table `phylo.node_country (node_id, tree_id, country CHAR(2), source, added_by, added_at)`, clé (branche, pays), `ON DELETE CASCADE`. Saisie sur la fiche (bloc « Pays », admin ou contributeur) : `POST /api/phylo/nodes/:id/countries { code, source }` (code ISO 3166-1 contrôlé côté serveur, 409 si déjà là), `DELETE /api/phylo/nodes/:id/countries/:code` ; journal `country-add` / `country-remove`. Les imports ne suppriment jamais une branche : les pays restent ; `moveCountries` reporte sur la parente les pays d’une branche qui disparaît (annuler découpage / insertion, paragroupe manuel retiré) ; la suppression d’une branche les inscrit dans son journal. Affichage : `Flags.jsx` — pays propres (vifs) et pays des sous-branches seulement (pâles, montrés si la branche est repliée), 3 drapeaux puis « +N » (2 sur téléphone), filtre « Pays » (classes `c-hit`, `c-path`, `c-dim`), case « Afficher les pays » (`localStorage` `ysnp.flags`). Drapeaux : paquet npm `flag-icons` (MIT), carrés 1x1 copiés dans `dist/flags/` au build (plugin `flags()` de `vite.config.js`, aussi servis en développement), arrondis en CSS / `clipPath`. Règle : pays tirés de sources publiées, jamais un pays connu par un seul testeur identifiable ; aucune personne, aucun effectif.
- **Bibliothèque (V0.8.2)** : `server/library.js`, schéma `lib` créé par `migrateLibrary` (additif, aucune donnée insérée) : `lib.tribe (id, name_ar, name_lat, variants TEXT[], note, keys, created/updated_at/by)`, `lib.place` (mêmes colonnes + `country CHAR(2)`, `region`, `lat`, `lng`, `population`, `feature`, `geonames_id UNIQUE`, `source` manual | geonames, `edited`), `lib.geonames_skip (geonames_id)` (lieux GeoNames supprimés ou fusionnés : jamais réimportés), `lib.change_log (entity, entity_id, action, changes, by_email, at)`. Recherche : `keysOf(noms)` écrit dans `keys` chaque mot normalisé (`searchKey` de `server/tree/namesearch.js`), le nom collé, les mots sans article (el, al, ال) et un « squelette » `~…` (sans voyelles ni h après la 1re lettre, lettres doublées réduites, ch/sh → s, c/q → k, ou → u ; arabe sans ا و ي ء) ; `searchCond` cherche `keys LIKE '% mot%'` ou le squelette (à partir de 3 lettres) pour chaque mot ; tri : nom qui commence par le 1er mot, mot direct, puis population. Routes membres (`requireUser`) : `GET /api/library/stats`, `GET /api/library/:entity?q=&country=&limit=&offset=` (`tribes` | `places`, 200 au plus), `GET /api/library/:entity/:id` (historique pour l’admin), `GET /api/library/places-map/:pays` (`[id, lat, lng]`). Routes admin : `POST/PATCH/DELETE /api/admin/library/:entity(/:id)` (409 « Une entrée porte déjà ce nom » avec `existing`, sauf `force: true`), `POST …/:id/merge { into }` (noms de l’entrée supprimée → variantes, trous remplis, `geonames_skip` si les deux viennent de GeoNames), `POST /api/admin/library/geonames { country, minPopulation }` et `GET` (derniers imports). Import : `<pays>.zip` et `admin1CodesASCII.txt` téléchargés depuis `GEONAMES_URL` (défaut `https://download.geonames.org/export/dump/`), ZIP lu sans paquet (`unzipEntry`, zlib), classes P (PPL, PPLA…, PPLC, sauf lieux historiques ou détruits), nom arabe = 1re variante en lettres arabes sans diacritiques, `INSERT … ON CONFLICT (geonames_id) DO UPDATE … WHERE NOT edited` par lots de 1000 via `jsonb_to_recordset`, un import à la fois. Navigateur : `web/src/pages/Library.jsx` (onglets par `#tribes` / `#places`, fiche par `?id=`), `web/src/components/library/PlaceMap.jsx` (SVG équirectangulaire corrigé par cos(latitude), `getScreenCTM` pour le clic). Lien dans `App.jsx` et `UserBadge.jsx`. `scripts/i18n-check.mjs` lit aussi les messages `new Bad(status, "…")` du serveur.
- **Récits (V0.8.3)** : `server/stories.js`, tables créées par `migrateStories` (additif) : `lib.story (id, title, lang fr|en|ar, summary, body Markdown ≤ 200 000 caractères, sources JSONB [{text, url}], period_from/to, status draft|review|published, review_note, author_id, author_name, version, keys, tsv, created/updated/published_at/by)`, `lib.story_version (story_id, version, title, summary, body, sources, links, note, saved_by, saved_at)`, `lib.story_link (story_id, kind branch|tribe|place|family|person, ref, label)`. Écriture : `writerRole` = admin, ou contributeur d’au moins un arbre Y-SNP (`phylo.member_access.role`). `POST /api/stories` et `PATCH /api/stories/:id` (corps jusqu’à 1 Mo) sont montés **avant** `express.json` 10 ko dans `server/index.js` ; `PATCH` exige `version` (409 si le récit a changé). `checkLinks` ne garde que les liens visibles de l’auteur (branches de ses arbres, familles et personnes de ses familles) et refuse une personne non décédée (400). Routes : `GET /api/stories` (filtres `q`, `lang`, `status`, `mine`, `tribe|place|branch|family|person`, `from`, `to` ; renvoie `write` et, pour l’admin, `review`), `POST /api/stories/suggest`, `GET /api/stories/persons`, `GET /api/stories/:id`, `GET /api/stories/:id/versions/:v`, `POST …/submit|publish|return|unpublish|restore`, `DELETE`. Lecture : publié pour tout membre connecté, sinon auteur et admin ; l’auteur modifie tant que le récit n’est pas publié. Recherche : `tsv` = titre (A), résumé (B), texte et libellés des liens dans la configuration de la langue (`french`, `english`, `arabic`) + `simple`, sur le texte normalisé par `searchKey` puis NFC (« ئ » reste une lettre) ; requête par préfixes dans les quatre configurations, ou squelette des noms (`keys`, comme la Bibliothèque). Notifications `story-review` (admins) et `story-decision` (auteur). La fusion de deux tribus ou lieux déplace aussi les liens des récits. Navigateur : `web/src/components/library/Stories.jsx` (`StoryList`, `StoriesOf` sur les fiches tribu / lieu / branche / personne, `StoryPage` → lecture ou éditeur), `web/src/lib/markdown.js` (`renderMarkdown` : Marked, HTML brut échappé, liens http(s) seulement, images limitées à `/api/library/files/…` ; `markdownify` : mise en forme d’un texte collé).
- **Haplogroupes des tribus, pays des récits (V0.8.39)** : table `lib.tribe_branch (tribe_id → lib.tribe ON DELETE CASCADE, node_id → phylo.node ON DELETE CASCADE, created_by, created_at)`, PK (tribe_id, node_id). Routes : `POST /api/admin/library/tribes/:id/branches { nodeId }`, `DELETE /api/admin/library/tribes/:id/branches/:node` (journal `lib.change_log` actions `branch-add` / `branch-remove`), `GET /api/library/branch-tribes/:nodeId` (tribus d’une branche, arbres Y-SNP visibles seulement) ; `GET /api/library/tribes/:id` renvoie `branches` (filtrées par `treesFor`) et `families` (arbres rattachés que le membre peut ouvrir, aussi pour un lieu). Fusion de tribus : branches reprises par la tribu gardée ; fusion d’une branche dans sa parente (`unsplit`, retrait d’une branche intermédiaire) : ses tribus passent à la parente. Récits : `lib.story_link.kind` accepte `country` (contrainte `story_link_kind_check` élargie une fois au démarrage), `ref` = code ISO 3166-1 alpha-2, `label` = nom français (`Intl.DisplayNames`), code inconnu ignoré ; filtre `GET /api/stories?country=TN`, liste `GET /api/stories/countries`. Navigateur : `TribeBranches` dans `Library.jsx`, `TribesOf` et `?n=<branche>` dans `Ysnp.jsx`, `CountryPick` et filtre Pays dans `Stories.jsx`.
- **Import de documents (V0.8.4)** : lecture dans le navigateur par `web/src/lib/docimport.js` — `kindOf` (type d’après les octets : `%PDF-`, `PK\x03\x04`, en-tête OLE d’un .doc refusé, texte sans octet nul), `decodeText` (BOM UTF-16, UTF-8 strict, sinon Windows-1256 si les lettres arabes dominent, sinon Windows-1252), `readZip` (répertoire central, méthodes 0 et 8 via `DecompressionStream("deflate-raw")`, refus au-delà de 200 Mo décompressés), `docxToMarkdown` (`word/document.xml`, `styles.xml` pour les niveaux de titre et les citations, `numbering.xml` pour puces / numéros, `_rels` pour images et liens externes http(s) ; images repérées `docx-image:imgN` puis remplacées par `/api/library/files/<id>` après envoi), `pdfToMarkdown` (`pdfjs-dist` importé à la demande avec son worker `?url` ; lignes par position verticale, interligne courant = quartile bas des écarts entre lignes ordinaires, paragraphe au-delà de 1,45 fois, titre si la taille ≥ 1,25 fois la taille médiane ; lignes identiques en haut ou en bas d’au moins 3 pages et numéros de page retirés ; puis `markdownify`). Composant `web/src/components/library/ImportDoc.jsx` (panneau de relecture rendu par portail sur toute la largeur de l’éditeur). Serveur (`server/stories.js`) : table `lib.file (id, story_id NULL tant que le récit n’est pas enregistré, kind original|image, name, mime, size, data BYTEA, owner_id, created_at)` ; `POST /api/library/files?kind=&name=&story=` monté **avant** `express.json` avec `express.raw` 5 Mo (`uploadFileHandler`, admin ou contributeur, type déterminé par `sniff` sur les octets : PNG, JPEG, GIF, WebP pour les images — pas de SVG —, PDF, DOCX ou texte pour l’original ; nom nettoyé ; fichiers non rattachés de plus d’un jour supprimés à l’envoi suivant) ; `GET /api/library/files/:id` (droits du récit, ou l’expéditeur et l’admin tant qu’il n’est pas rattaché ; `nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, original en `attachment`, image `inline`) ; `DELETE` (droits d’écriture du récit). Les champs `files` de `POST/PATCH /api/stories` rattachent les fichiers envoyés par l’auteur (`attachFiles`, 20 Mo par récit, 413 au-delà) ; `GET /api/stories/:id` renvoie `files` ; `GET /api/stories` renvoie à l’admin `storage { files, count, db }` (`pg_database_size`). Le routeur `stories` est monté avant `library` pour que `/api/library/files/:id` ne soit pas pris pour `/api/library/:entity/:id`. Le cache des noms de la Bibliothèque pour les mots-clés proposés se recalcule dès que le nombre ou la dernière modification des tribus ou des lieux change.
- **Articles scientifiques et site public (V0.8.5)** : `server/articles.js` — tables `lib.article (id, doi UNIQUE en minuscules, title, authors, journal, year, url, summary, lang, visibility members|public, site_section, keys, created/updated at/by)` et `lib.article_link (article_id, kind branch|tribe|place|story, ref, label)`, colonne additive `lib.story.public`. Routes membres (routeur `articles`, monté avant `library`) : `GET /api/library/articles?q=&visibility=&tribe|place|branch|story=` (recherche par clés `keysOf` / `skeleton` comme la Bibliothèque ; un membre ne voit que les liens vers les branches de ses arbres et les récits qu’il peut lire), `GET /api/library/articles/:id`, `GET /api/library/branches?q=`. Routes admin (routeur `articlesAdmin`, monté avant `libraryAdmin`, JSON 64 ko) : `POST/PATCH/DELETE /api/admin/library/articles[/:id]` (409 avec `existing` pour un DOI déjà présent ; un article public doit avoir une adresse, déduite du DOI sinon), `GET /api/admin/library/doi?doi=` (Crossref : `config.crossrefUrl` = `CROSSREF_URL`, défaut `https://api.crossref.org/works/{doi}`, seul le DOI est envoyé, agent « SmartDNA library (DOI lookup) », délai 15 s ; `fromCrossref` convertit auteurs « Nom I. », année, résumé JATS), `GET /api/admin/library/sections` (rubriques `links` de la page `scientific_articles` du schéma `site`), `POST /api/admin/library/stories/:id/public { public }` (récit publié seulement ; `unpublish` remet `public` à false). Publication : `preparePublish` (`server/site/routes.js`) appelle `publicLibrary(db)` puis `withLibrary(model, lib)` (`server/site/library.js`, module pur) sur une **copie** du modèle : articles publics ajoutés comme liens `lib-<id>` à la rubrique choisie ou à une rubrique « Autres études » (`library-more`), récits publics passés à la page `stories` (mise en page `stories`, `renderStories` : outils de recherche compatibles avec `js/resources.js`, sommaire, puis chaque récit — Markdown rendu par `publicMarkdown` : HTML brut affiché comme texte, liens http(s)/mailto seulement, liens internes réduits à leur texte, aucune image, titres décalés de deux niveaux ; textes d’interface `LIB_UI` en 5 langues, surchargeables par `site.ui` ; aucun nom d’auteur). `content/site.json` est écrit depuis le modèle **sans** ces ajouts. L’aperçu renvoie `library { articles, stories }`. Dépôt dna : page `stories` dans `content/site.json` (fichiers `stories_{en,fr,ar,cn,tur}.html` créés par `tools/new_resource_pages.py`), entrée « Récits » du menu `RESOURCES` et `LOCALIZED_FAMILIES` (`js/scripts.js`), styles `.story*` (`styles.css`), `sitemap.xml` ; en production, « Importer les nouvelles pages » ajoute la page `stories` une fois le dépôt dna poussé. UI : `web/src/components/library/Articles.jsx` (`ArticleList`, `ArticleForm`, `ArticlesOf` sur les fiches de tribu, lieu, branche Y-SNP et récit), case « Montrer ce récit sur le site public » dans `Stories.jsx`, compte dans l’aperçu de `SiteAdmin.jsx`.
- **Menu « Carte » (V0.8.12)** : `web/src/pages/MapPage.jsx` (routes `/map`, `/map/:slug`, paramètres `branche` et `sous`), `buildTree` exporté de `Ysnp.jsx`. `PhyloMap` reçoit `canEdit`, `onReload`, `withKids` : mode ajout / placement (clic carte → `GET /api/library/places-near`, formule de haversine sur `lib.place`, 10 km, 6 lieux), `SpotPanel` → `POST /api/phylo/trees/:slug/members` (`insertMember`, `assign_source` `manual` si branche) ou `PATCH /api/phylo/members/:id` (`placeId`, `country` ; `lat/lng` envoyés seulement par l’admin, ignorés sinon par `memberInput`). L’objet carte est attaché à `.ph-map` (`__map`) pour les tests.
- **Partage d’une carte (V0.8.11)** : un lien `app_share` de type `phylo` dont l’état contient `ysnp.view = "map"` et `ysnp.map.<slug>` (filtres, `center`, `zoom`) ouvre la vue Carte (`SharedBar` avec `map`, sans export). Public : `GET /api/public/shares/:id` ajoute `data.publicMap = publicMap(treeId)` — `phylo.sample` de visibilité `public` avec `consent_at`, `node_id` non nul, regroupés par `node_id` et `lib.place` (`n`), plus `mapStories(treeId, true)` (récits `published` et `public`) ; `PhyloMap` reçoit `pub` et n’affiche que des comptes. Privé : données habituelles selon les droits du visiteur, `admin` forcé à faux (pas de point exact).
- **Import en masse et membres à classer (V0.8.10)** : `plan()` / `strImportHandler` de `server/phylo/str.js` lisent les rôles `@firstName`, `@familyName`, `@region`, `@place`, `@tribe`, `@lab` en plus des précédents ; `autoTarget` donne la reconnaissance automatique, toute correction différente est retenue dans `phylo.str_mapping`. Branche : alias `phylo.haplo_alias` (clé = haplogroupe en minuscules sans espaces), puis nom de branche ou SNP ; sinon `node_id` NULL (« à classer ») sauf `fallback: "default"` (branche ouverte) ; `suggestBranch` propose une branche par mot reconnu. Chaque import crée une ligne `phylo.str_batch` (`sample.batch_id`). Classement : `GET /api/phylo/trees/:slug/classify[?batch=]`, `POST …/assign {ids, nodeId}`, `POST|DELETE …/haplo-alias` ; `sample.assign_source` (`file`, `alias`, `manual`, `default`), `assign_score` (réservé à la prédiction), `assigned_at/by`. UI : `web/src/components/ysnp/Classify.jsx` (ouvert par le bouton « À classer » ou l’événement `ysnp:classify`), aperçu `PreviewRow` dans `Str.jsx`.
- **Carte Y-SNP (V0.8.9)** : `web/src/components/ysnp/PhyloMap.jsx`, chargé à la demande (`React.lazy`) avec `maplibre-gl` (licence BSD-3, paquet séparé ~1 Mo) ; fond raster `https://tile.openstreetmap.org/{z}/{x}/{y}.png` avec attribution (pas de serveur de polices : les nombres sont des marqueurs HTML). Données : `node.members` de `phyloPayload` (`cityLat/cityLng` de `lib.place`, `lat/lng` admin seul) et `GET /api/phylo/trees/:slug/map-stories` (récits publiés liés à un lieu avec coordonnées, `branches` de l’arbre). Jamais sur un lien partagé. Les tests bloquent les tuiles OSM (interception Puppeteer).
- **Valeurs STR (V0.8.7)** : `server/phylo/str.js` — tables `phylo.str_marker` (nom, `ftdna_order`, `panel` Y-12…Y-111, `kind` simple|multi|computed, `copies`, `formula`, `aliases`, `builtin` ; référence FTDNA insérée au démarrage par `migrateStr`, jamais réécrite), `phylo.str_value` (`sample_id` → `phylo.sample` ON DELETE CASCADE, `marker`, `value` normalisée), `phylo.str_panel` (panels personnalisés), `phylo.str_mapping` (en-tête normalisé → marqueur ou `@ignore`). `migrateStr` tourne après `migrateMembers`. Routes : `GET /api/phylo/str/markers` ; `POST /api/phylo/str/markers` (admin ou contributeur) ; `PATCH`/`DELETE /api/phylo/str/markers/:name`, `POST`/`DELETE /api/phylo/str/panels` (admin) ; `GET`/`PUT /api/phylo/members/:id/str` ; `GET /api/phylo/nodes/:id/str?kids=1` (valeurs visibles + modal) ; `GET /api/phylo/nodes/:id/str.csv` (admin) ; `POST /api/phylo/trees/:slug/str/preview|import` (corps 2 Mo, `mayEdit` ; même fonction `plan()` pour l’aperçu et l’enregistrement ; `mode` complete|replace, `mapping`, `rows[line].nodeId`). Pays d’un fichier : `server/phylo/countries.js` (`Intl.DisplayNames` fr/en/ar). Journal : `str-import` / `str-edit` avec `sampleId` seulement. `strCount` ajouté aux membres de `phyloPayload`. UI : `web/src/components/ysnp/Str.jsx` (`StrGrid`, `StrBlock`, `StrTable`, `StrImport`, `StrReference`, fenêtres rendues dans `document.body`).
- **Haplotypes STR (V0.8.42)** : `GET /api/phylo/trees/:slug/haplotypes?node&kids&origin&min&person&q&page&size` (éditeurs de l’arbre : `treeFor` → `mayEdit`) → `{ total, page, pages, rows, used, modal, counts, admin }` ; une ligne par `phylo.sample` ayant au moins une `phylo.str_value` ; `origin` = `snp` | `declared` | `str` (colonne `evidence`, membre classé) ou `unassigned` (`node_id` NULL) ; `panel` = plus grand panel standard complet (`panelOf`). `GET …/haplotypes.csv` (administrateur, mêmes filtres, toutes les lignes) = jeu d’apprentissage `Id (S + id), Haplogroup, Origin, Score, Markers, Panel, <marqueurs>` sans nom, kit ni lieu ; action `str-export` dans `phylo.change_log`. Écran : `web/src/components/ysnp/Haplotypes.jsx` (bouton `.hp-btn` de `Ysnp.jsx`). Lien kit ↔ personne : colonne existante `phylo.sample.person_id` (→ `tree.person`, `ON DELETE SET NULL`), modifiée par `PATCH /api/phylo/members/:id { personId }` (administrateur seul).
- **Membres rattachés aux branches (V0.8.6)** : `server/phylo/members.js` — colonnes additives de `phylo.sample` (`kit`, `name_ar` — `label` reste le nom latin —, `place_id` → `lib.place`, `tribe_id` → `lib.tribe`, `lat`, `lng`, `evidence` declared|snp|str, `lab`, `test`, `visibility` private|members|public, `consent_at`, `consent_note`, `story_id` → `lib.story`), index unique `phylo_sample_kit (tree_id, lower(kit))`. `migrateMembers` tourne après `migrateLibrary`, `migrateStories` et `migrateArticles`. Routeur `members` monté avant `phylo` : `POST /api/phylo/nodes/:id/members`, `PATCH /api/phylo/members/:id` (`nodeId` pour déplacer), `DELETE`, `GET …/history` ; droits `mayEdit` (admin ou contributeur de l’arbre) ; `personId` et `lat/lng` réservés à l’admin ; visibilité ≠ private ⇒ `consentAt` obligatoire ; kit en double ⇒ 409 `{ existing, nodeId }`. `membersOf(treeId, user, role)` alimente `node.members` de `phyloPayload` : éditeurs = tout (point exact pour l’admin seul), lecteurs = visibilité members|public sans `kit`, `notes`, `source`, `consentAt`, `consentNote`, `personId` ; lien partagé (user null) = aucun membre. Le journal `phylo.change_log` (`sample-add|edit|remove`) ne contient que `sampleId` (et `fromNode`). Utilitaires communs du module dans `server/phylo/common.js` (`Bad`, `tx`, `log`, `getNode`, `mayEdit`). `config.phyloSamples` / `PHYLO_SAMPLES` supprimés. UI : `web/src/components/ysnp/Members.jsx` (`Members`, `MemberForm`, `membersUnder`, `memberName`).
- **Enregistrer une vue ouverte (V0.8.1)** : la vue ouverte d’un arbre est celle du bandeau (`sessionStorage` `smartdna.view.open`, carte `"kind:target"` → `{ id, name, mine, author, missing, base }`, `getCurrent` / `setCurrent` dans `SavedViews.jsx`, évènement `smartdna:view-current` pour le bandeau). Le dialogue propose « Enregistrer les modifications » (`PATCH` de l’état) et « Enregistrer sous un autre nom » (`saveAs` : « nom (n) » libre). Un nom saisi égal à celui d’une vue existante (`norm` : espaces repliés, casse ignorée) devient un remplacement confirmé. Serveur : `nameTaken` dans `server/views.js` (comparaison `lower(name)`, les noms étant enregistrés nettoyés par `cleanName`), 409 sur `POST` et sur un renommage `PATCH`. **Adresse, fermeture, partage (V0.8.1)** : `viewUrl(kind, target, id)` ; `?view=` reste dans l’adresse (le bandeau le remet s’il manque). `useViewRemount` n’ouvre pas de nouveau une vue déjà ouverte dans l’onglet (rafraîchissement, navigation interne : changements non enregistrés gardés) sauf si la page a été chargée par son adresse (`performance` navigation `navigate`) ; Mon espace l’ouvre par `openSavedView`. Avant la première vue ouverte sur un arbre, `treeEntries(kind, target)` (`viewstate.js`) sauvegarde l’affichage dans `localStorage` `smartdna.view.before.<kind>:<target>` ; `closeView` le rétablit (ou vide les clés de l’arbre), efface `?view=` et remonte la page. « modifiée » : `sig(getState())` (clés triées, sans `tree.public.scroll.*`) comparé à `base` (pris 1,2 s après l’ouverture puis à chaque enregistrement), toutes les 1,5 s. Y-SNP : l’état `ysnp.live.<arbre>` est maintenant écrit à chaque changement et gardé. `GET /api/views/:id` : tout membre ayant accès à l’arbre (`allowed`) reçoit l’état, `mine` et `author` (nom) ; `opened_at` mis à jour seulement pour l’auteur ; `PATCH` / `DELETE` filtrés par `user_id` (404 sinon).
- **Vues enregistrées (V0.8.0)** : table `app_view (id, user_id, kind, target, name, note, state, created_at, updated_at, opened_at)` créée par `migrateViews` (`server/views.js`), index `(user_id, kind, target)`. `state` = `{ store }` : les mêmes clés d’affichage qu’un lien partagé (`TREE_PREFS` / `treeKeys` / `ysnpKeys`, désormais dans `web/src/lib/viewstate.js`), 200 Ko au plus, valeurs texte seulement. Routes (compte connecté, propriétaire seulement) : `GET /api/views?kind=&target=` (sans l’état, `reachable` selon `familiesFor` / `treesFor`), `POST /api/views` et `PATCH /api/views/:id` (corps 256 Ko, montés avant `express.json` dans `server/index.js`), `GET /api/views/:id` (403 si l’arbre n’est plus accessible ; `missing` = personnes ou branches de l’état supprimées depuis), `DELETE /api/views/:id`. 50 vues par membre et par arbre (409). Navigateur : `web/src/components/SavedViews.jsx` (`SavedViewsButton`, `openSavedView`, `useViewRemount`) ; ouvrir une vue écrit l’état par `applyStore(kind, target, entries)` (seulement les clés de cet arbre) puis remonte la page (`Tree` → `TreeWithViews` / `TreePage`, `PhyloTree` → `PhyloWithViews` / `PhyloTreePage`, clé changée par l’évènement `smartdna:view-applied`) ; `?view=<id>` fait de même (retiré de l’adresse jusqu’en V0.8.0, gardé depuis V0.8.1) ; la clé `ysnp.live.<arbre>` était lue une fois puis effacée (gardée depuis V0.8.1). Bandeau ★ : `sessionStorage` `smartdna.view.banner` (`smartdna.view.open` depuis V0.8.1). Mon espace : `MyViews` dans `web/src/pages/MySpace.jsx`.
- **Journal d’un arbre (V0.7.12)** : `server/changelog.js` — `journal(db, spec, query, admin)` regroupe les lignes d’une même opération (même `at` = `now()` de la transaction, même auteur, même action ; représentant = la ligne de la branche créée ou ciblée), compte, pagine par clé (`before` = plus grand id du groupe, 50 par page, 100 au plus, 5000 avec `all=1` pour l’admin), et renvoie les lignes repliées (300 au plus par groupe). `authorsOf` : clé d’auteur = id utilisateur (ou `email:` pour l’admin), un auteur inconnu ne renvoie rien ; e-mails seulement pour l’admin. Spécifications `phyloSpec(treeId)` (jointure `phylo.node`, nom conservé dans `changes` si la branche est supprimée) et `treeSpec(family)` (famille par `tree.family_person` ou `changes->>'family'`, nom d’une personne supprimée lu dans sa ligne `delete`). Routes : `GET /api/phylo/trees/:slug/log` (admin ou contributeur, sinon 403) et `GET /api/admin/tree/log` (`family`, 404 si inconnue). Types : `PHYLO_TYPES` / `TREE_TYPES`. Index : `phylo_change_log_tree_at_idx`, `tree_change_log_at_idx`, `tree_change_log_person_idx`. UI : `web/src/components/ChangeJournal.jsx` (filtres, dépliage, CSV avec BOM construit dans le navigateur, cartes sous 700 px), boutons `.jr-btn` dans `Ysnp.jsx` (`?journal=1`) et `Tree.jsx`, lien dans `PhyloAdmin.jsx`.
- **Plein écran Y-SNP (V0.7.11)** : bouton « ⛶ Plein écran » (`toggleFull` dans `web/src/pages/Ysnp.jsx`, même mécanisme que l’arbre généalogique V0.5.2) : le conteneur `.ph-full` (onglets, barre d’outils, arbre, fiche) passe en `requestFullscreen` et en superposition fixe (classe `full`, seule sur iPhone) ; Échap, le bouton ou la sortie du plein écran du navigateur le referment ; `body.no-scroll` pendant ce temps.
- **Taille de la fenêtre Y-SNP (V0.6.21)** : même principe que l’arbre généalogique (V0.5.5) : poignée sous la vue (toutes sauf Chemin de lignée) mémorisée dans `localStorage` clé `ysnp.height`, « Hauteur par défaut » / double-clic pour l’effacer ; bouton **Agrandir / Réduire** (ordinateur) clé `ysnp.wide`, la fiche reste en colonne de droite. Absent des liens partagés ; ces clés ne sont pas copiées dans un partage. Code : `web/src/pages/Ysnp.jsx` (conteneur `.ph-stage`), CSS `.ph-stage.sized`, `.ysnp.tree-wide`.
- **Lien FTDNA Discover (V0.6.23)** : fiche d’une branche → Sources : lien `https://discover.familytreedna.com/y-dna/<nom>/story` construit dans le navigateur à partir du nom (aucun pour un paragroupe `*`). Admin → **Modifier** : nom par défaut / autre nom chez FTDNA / masquer. Route `PUT /api/admin/phylo/nodes/:id/ftdna` `{mode: default|name|hidden, name}` ; stockage `phylo.node_source` source `ftdna` (`ext_name` + `url` ; les deux NULL = masqué ; pas de ligne = défaut) ; historique `ftdna-link`. Les imports ne touchent que la source `yfull`. Le serveur ne contacte jamais FTDNA (robots.txt : `Disallow: /resources/y-dna/`, pas de licence).
- **Recherche SNP et ajout vérifié (V0.8.106)** : recherche commune `web/src/lib/snpFind.js` (`findBranches`, `resolveBranch`, `snpOwners` ; clé `snpKey` = majuscules sans espaces ni tirets) et `web/src/components/ysnp/BranchResults.jsx`, utilisée par l'arbre, la carte (`MapPage.jsx`) et les champs « Branche » (haplotypes, membre, point sur la carte). `POST /api/phylo/nodes/:id/snps` `{ snps, choices?, comment? }` cherche chaque SNP dans l'arbre par nom ou alias (`snpHits`) : déjà sur la branche → ignoré (`here` dans la réponse) ; sur une autre branche → `choices[snpKey(nom tapé)]` = `move` | `recurrent` obligatoire, sinon 409 sans écriture ; avec choix, l'opération passe par `applySnpSync` (corps commun avec `snp-sync`, journal `snp-sync`, annulable). SNP récurrents : table additive `phylo.snp_recurrent (tree_id, node_id, name, aliases, created_by, created_at, UNIQUE(node_id, name))`, jamais touchée par les imports ni la mise à jour YFull, renvoyée dans `phyloPayload` (`recurrent` par branche) et dans la sauvegarde JSON (`recurrent`) ; `DELETE /api/phylo/recurrent/:id` (journal `snp-recurrent-remove`, annulable). `snpClash` reconnaît aussi les alias. Contrôle : `SELECT r.name, n.name FROM phylo.snp_recurrent r JOIN phylo.node n ON n.id = r.node_id;`
- **SNP tapés pour une nouvelle branche (V0.8.107)** : `POST /api/phylo/nodes/:id/split` et `/insert-parent` acceptent en plus `{ newSnps: "A/alias, B", choices: { <snpKey>: "move" | "recurrent" }, nameSnp: "A" }` (`typedSnps` : un SNP déjà sur la branche compte comme coché, un SNP d’une autre branche sans choix → 409) ; `snpIds` devient facultatif (au moins un SNP en tout ; la branche d’origine garde au moins un SNP si elle en avait). Les SNP sont donnés par `takeSnps` (commun avec l’ajout et `snp-sync`) et consignés dans le journal (`newSnps`, `fromOther`, `recurrent` ; ligne `role: from` sur chaque branche quittée) ; `unsplit` / `uninsert` appellent d’abord `giveBackSnps`.
- **Changements manuels prioritaires sur YFull (V0.8.108)** : `commitImport` (server/phylo/importer.js) ne supprime plus que les SNP non manuels et n’insère pas un SNP de YFull dont le nom ou un alias (`snpKey`) est celui d’un SNP manuel ; `phylo.snp_move` : (1) supprimé si YFull place lui-même le SNP sur `node_id`, (2) `from_node` = branche où YFull le place, (3) SNP remis sur `node_id`, (4) supprimé si YFull n’a plus le SNP ; une branche `manual` présente dans YFull garde `manual`, `is_paragroup`, sa parente et ses âges (`coalesce`). Branches supprimées : table `phylo.node_removed (tree_id, name, parent_name, removed_by, removed_at, PK(tree_id, name))`, remplie par `DELETE /api/admin/phylo/nodes/:id` pour une branche non manuelle (nom source si renommée) ; `removedNames` / `pruneRemoved` (common.js) retirent ces branches de la source avant l’import et la mise à jour (sous-branches rattachées au premier ancêtre gardé ; conflit `removed`) ; l’annulation du journal (`node-delete` avec `removedKept`) supprime la ligne. Aperçu : `manualSnpsAgainst`, `snpMovesAgainst`, `removedSkipped`, `removedCount`. Contrôle : `SELECT * FROM phylo.node_removed;`
- **Mise à jour contrôlée depuis YFull (V0.6.21)** : Administration → Phylogénie → **Mettre à jour depuis YFull** (ligne de l'arbre, source YFull YTree), ou fiche d'une branche non manuelle → bouton du même nom (admin seulement ; portée = cette branche et ses descendants ; le champ accepte aussi `https://www.yfull.com/tree/NOM/` ou un nom, l'astérisque final est ignoré, la branche doit exister dans l'arbre). Route `POST /api/admin/phylo/trees/:id/yfull-update` `{target, commit, ids, confirm:true}` : sans `commit`, renvoie la comparaison ; avec, applique dans une transaction (`phylo.tree … FOR UPDATE`). Code `server/phylo/updater.js` (`diffUpdate`, `applyUpdate`), panneau `web/src/components/ysnp/YfullUpdate.jsx`. Types de changements : `add-node:NOM` et `add-snp:SNP` (cochés), `ages:NOM`, `node-move:NOM`, `snp-move:SNP` (non cochés) ; une branche nouvelle exige sa mère nouvelle (« … a besoin de sa branche parente … : cochez-la aussi »). Jamais : suppression, modification d'une branche / d'un SNP manuel, d'une branche déplacée à la main (`manual_parent`), d'un SNP gardé par un découpage (`phylo.snp_move`) ; ces cas sont listés en conflits, les branches absentes de YFull en information. Traces : `phylo.import_batch` (fichier « Mise à jour YFull : PORTÉE », stats `kind: "update"`), une ligne `phylo.change_log` action `yfull-update` par changement (version, lot) + une ligne de synthèse sur l'arbre, `phylo.node_source.version` des branches touchées, `phylo.tree.source_version` / `imported_at` si la portée est la racine. Source affichée (V0.6.22) : la réponse de comparaison contient `published` (date du dernier commit de `current_version.txt`, API GitHub `repos/YFullTeam/YTree/commits?path=current_version.txt`, gardée en mémoire par version, `null` si GitHub ne répond pas) et `repo` ; yfull.com est souvent en avance sur GitHub (14.07 en ligne alors que GitHub est en 14.06.0, décembre 2026). Contrôle : `SELECT action, node_id, detail FROM phylo.change_log WHERE action='yfull-update' ORDER BY id DESC LIMIT 20;`
- **Personnes rattachées / échantillons (V0.6.9 ; verrou retiré en V0.8.6)** : table `phylo.sample` (personne de l'arbre ou nom libre, pays, région, lieu, tribu, source, notes). **Données génétiques (RGPD art. 9)** : les routes `/api/admin/phylo/nodes/:id/samples` et `/api/admin/phylo/samples/:id` répondent **403 « Fonction verrouillée jusqu'à la conformité (V0.11) »** tant que `config.phyloSamples` est faux, c'est-à-dire toujours en production (`NODE_ENV=production` ou variable `RENDER` présente). En local seulement, `PHYLO_SAMPLES=on` ouvre la fonction pour des tests avec des personnes **fictives**. **Ne jamais définir `PHYLO_SAMPLES` sur Render.** Le journal ne garde que l'identifiant de la fiche.
- **Zone danger (V0.6.9)** : Administration → Phylogénie, encadré rouge en bas : choisir l'arbre, taper **exactement** le nom de sa racine (« J-SK1382 », majuscules comprises) → « Supprimer définitivement cet arbre » (route `DELETE /api/admin/phylo/trees/:id`, champ `confirm`). Supprime branches, SNP, sources, notes, accès des membres et personnes rattachées ; garde `phylo.change_log` (action `tree-delete` avec les comptes) et `phylo.import_batch`. Réimporter ensuite le fichier YFull recrée l'arbre (sans les notes ni les ajouts manuels). Faire un export de la base avant (Administration → Base de données).

### 4.3 bis G Site public (Administration → Site public, V0.7.0)
- **Principe** : SmartDNA est la source des liens des pages de ressources du site public (dépôt `dna`). Il ne gère que la zone entre `<!-- smartdna:content -->` et `<!-- /smartdna:content -->` de chaque page ; le reste (en-tête, menu, pied de page) se modifie toujours à la main dans le dépôt. **Règle** : ne plus modifier cette zone à la main, sinon la prochaine publication la remplace (SmartDNA prévient et demande une confirmation).
- **Données** : schéma `site` (`page`, `block`, `item` avec `status` published / hidden / archived et date `added`, `change_log`, `publish` avec l'empreinte de chaque zone publiée). Le modèle est du texte simple, échappé à la génération (`server/site/render.js`, fonctions pures). Copie publiée dans `content/site.json` du dépôt dna (format 2), relue par l'import initial.
- **Mise en route** : créer le jeton `GITHUB_DNA_TOKEN` et le mettre sur Render (procédure détaillée ci-dessous), puis Administration → Site public → **Importer le contenu actuel du site** (une seule fois).
- **Publier** : routes `POST /api/admin/site/publish` (sans `commit` = aperçu ; `commit` + `confirm` = publication ; `overwrite` si une page a été modifiée hors SmartDNA). Un commit via l'API Git de GitHub (auteur « Kamel El Gazzah »), refusé si la branche a bougé pendant l'envoi (réessayer). Erreurs : 401 jeton invalide ou expiré, 403 droits insuffisants, 404 dépôt introuvable.
- **Outils** : `node scripts/site-extract.mjs <dossier dna> --check` (relit les pages d'origine et vérifie l'identité octet par octet), `node scripts/site-render.mjs <dossier dna> [--write]` (régénère les pages depuis `content/site.json`).
- **Ajouter une page de ressources** (V0.7.1) : dans le dépôt dna, déclarer la page dans `content/site.json` (`id`, `files` des 5 langues, `layout: "resources"`, `h1`, `intro`, `blocks`), lancer `python tools/new_resource_pages.py .` (crée l'enveloppe HTML à partir de la page J-L192 de chaque langue, sans rien écraser), puis `node <ydna>/scripts/site-render.mjs <dna> --write`, ajouter la page au plan du site et, si besoin, au menu « Ressources » (`RESOURCES` dans `js/scripts.js`) ; pousser le dépôt dna, puis dans SmartDNA **Nouvelles pages du dépôt ?** → **Importer ces pages** (route `GET /api/admin/site/new-pages`, `POST /api/admin/site/import` avec `newPages: true`, journal `import-pages`). Avant de pousser, faire `git pull` : une publication depuis SmartDNA a pu ajouter des commits.
- **Renouvellement du jeton** : à l'expiration, la publication échoue (« jeton invalide ou expiré ») ; voir D ci-dessous.

#### Recherche du site public (V0.7.2)
Le site public (dépôt `dna`, GitHub Pages) a sa propre recherche : la loupe de l'en-tête. Elle n'utilise ni IA ni serveur : un **index** (fichier JSON par langue) est préparé à l'avance par un **script Python**, tenu à jour par une **GitHub Action**, et interrogé dans le navigateur du visiteur par une petite bibliothèque JavaScript. SmartDNA n'intervient pas : il publie des pages, et la chaîne ci-dessous fait le reste.

```
publication SmartDNA ─┐                       GitHub Action « Search index »
ou push à la main     ├─► commit dans dna ─►  1. python tools/build_search_index.py .
(*.html modifié)     ─┘                       2. commit de search/index_*.json (si changé)
                                              3. demande de reconstruction GitHub Pages
                                                          │
visiteur : loupe ─► js/search.js + MiniSearch ◄── search/index_<langue>.json (en ligne)
```

**1. Le concept d'index (ce qu'on appelle « indexer »)**
- Chercher directement dans 60 pages HTML à chaque frappe serait lent et imprécis (menus, scripts, balises). On prépare donc une fois pour toutes une **liste de documents** courts et propres : c'est l'index.
- Un **document** = un morceau de page qui peut être un résultat : une **section** (le texte entre deux titres h1 à h3) ou une **fiche** (un lien d'une grille `.link-grid li`, une carte `a.article-card`). Un document contient : `id`, `k` (genre : `s` section, `l` lien), `p` (fichier de la page), `t` (titre de la page), `h` (titre de la section), `n` (nom du lien), `x` (texte, 3000 caractères au plus pour une section, 600 pour une fiche), `u` (adresse du site cité, fiches seulement).
- Au premier clic sur la loupe, MiniSearch lit ces documents et construit en mémoire un **index inversé** : pour chaque mot, la liste des documents qui le contiennent. Une recherche ne parcourt donc plus les pages : elle lit directement les listes des mots tapés, d'où une réponse à chaque lettre.
- **Classement** : MiniSearch calcule un score de pertinence (famille BM25 : un mot rare pèse plus qu'un mot fréquent ; un texte court où il apparaît pèse plus qu'un long), multiplié par le poids du champ (`boost`) : nom du lien 3, titre de section 2, titre de page 2, site 1,5, texte 1.
- **Normalisation** (`js/search.js`, appliquée de la même façon à l'index et à la requête) : minuscules, accents retirés (« génétique » = « genetique »), formes de lettres arabes unifiées (أ إ آ ٱ → ا, ة → ه, ى → ي, tatweel retiré), article « ال » / « وال » facultatif, apostrophes et traits d'union (« l'ADN » trouve « adn », « J-L192 » trouve « L192 »), chinois découpé en caractères et paires de caractères (pas d'espaces entre les mots chinois), synonymes (`SYNONYMS`).
- **Tolérance** : début de mot à partir de 3 lettres (« yfu » → YFull), fautes de frappe à partir de 6 lettres (« gedmach » → GEDmatch). Tous les mots tapés doivent être trouvés (ET), chacun sous l'une de ses formes (OU). Moins de 3 résultats : la recherche est refaite dans les autres langues.

**2. Le script `tools/build_search_index.py` (dépôt dna)**
- Python 3 seul, sans bibliothèque à installer (`html.parser` de la bibliothèque standard).
- Parcourt tous les `*.html` de la racine, sauf `header.html`, `menu*.html`, `template.html` et le fichier de vérification Google. La langue vient du suffixe du nom (`_fr`, `_ar`, `_cn`, `_tur`, `_en`, sans suffixe = anglais).
- Ignore ce qui n'est pas du contenu : balises `script`, `style`, `nav`, `header`, `footer`, `button`, `form`, `svg`, `iframe`… et classes `skip-link`, `res-tools`, `res-recent`, `res-count` (outils et « Nouveautés » des pages de ressources, qui répéteraient les liens).
- Écrit `search/index_<en|fr|ar|cn|tur>.json` (environ 120 documents et 40 à 50 Ko par langue). La sortie est **déterministe** (pas de date, ordre fixe) : le fichier ne change que si le contenu des pages change, donc pas de commit inutile.
- Commandes : `python tools/build_search_index.py .` (reconstruit, affiche « unchanged » si rien n'a bougé) ; `python tools/build_search_index.py . --check` (ne réécrit rien, code de retour 1 si un index est en retard).
- À modifier si la structure des pages change (nouvelle classe de carte, nouvelle zone à ignorer) ; garder la même logique de normalisation côté navigateur.

**3. La GitHub Action `.github/workflows/search-index.yml` (dépôt dna)**
- **Concept** : une GitHub Action est un petit programme décrit dans un fichier YAML du dépôt (`.github/workflows/`). GitHub l'exécute lui-même, sur une machine virtuelle temporaire (*runner*, ici Ubuntu), quand un **événement** se produit. Gratuit pour un dépôt public. Vocabulaire : *workflow* (le fichier), *trigger* (`on:`, ce qui le déclenche), *job* (un ensemble d'étapes sur une machine), *steps* (les étapes, exécutées dans l'ordre), *run* (une exécution, avec son journal).
- **Déclencheurs** : `push` sur `main` qui touche un `*.html` ou le script ; `workflow_dispatch` = bouton **Run workflow** (lancement à la main).
- **Étapes** : 1) `actions/checkout` récupère le dépôt ; 2) `actions/setup-python` installe Python 3.12 ; 3) *Rebuild the index* lance le script ; 4) *Commit when it changed* : si `search/` n'a pas changé, affiche « Index unchanged » et s'arrête ; sinon commit « Search index: rebuilt after <sha> » (auteur *github-actions[bot]*), `git pull --rebase`, `git push` ; 5) *Ask GitHub Pages to rebuild* (seulement si un commit a été poussé) : `gh api -X POST repos/<dépôt>/pages/builds`.
- **Pourquoi l'étape 5** : l'Action s'authentifie avec un jeton temporaire fourni par GitHub (`GITHUB_TOKEN`, valable le temps du run, rien à créer ni à stocker). Par conception, un push fait avec ce jeton ne déclenche ni d'autre workflow (pas de boucle) ni le déploiement de GitHub Pages ; on demande donc explicitement la reconstruction. Si elle est refusée, le message l'indique et l'index part en ligne avec le push suivant.
- **Droits** : `permissions: contents: write` (commit de l'index) et `pages: write` (demande de reconstruction). Si GitHub les refuse : dépôt dna → *Settings* → *Actions* → *General* → *Workflow permissions* → **Read and write permissions** → *Save*.
- **`concurrency`** : deux runs ne tournent jamais en même temps (publications rapprochées) ; le second attend le premier.
- **Conséquence pour le travail à la main** : l'Action ajoute des commits au dépôt dna ; toujours faire `git pull` avant de modifier le dépôt.

**4. Exploitation**
- **Suivre** : https://github.com/kamelgazzah/dna/actions → *Search index* : une ligne par run (✅ réussi, ❌ échec), cliquer → job *build* → journal de chaque étape. Aussi dans VS Code (extension *GitHub Actions*).
- **Relancer à la main** : https://github.com/kamelgazzah/dna/actions/workflows/search-index.yml → **Run workflow** → branche `main` → **Run workflow**. Ne pas utiliser *Re-run* sur un ancien run : il reprend l'ancienne version du fichier YAML.
- **Sans GitHub** : `python tools/build_search_index.py .` puis commit et push de `search/`.
- **Dépannage** :

| Symptôme | Cause probable | Action |
|---|---|---|
| Nouvelle fiche introuvable juste après publication | Index ou Pages pas encore à jour | Attendre 5 min, recharger la page (Ctrl+F5) |
| Toujours introuvable après 10 min | Run en échec ou non lancé | Onglet Actions : lire le journal ; *Run workflow* |
| « Invalid workflow file » | Erreur de syntaxe YAML | Corriger le fichier (ex. « : » dans une commande : utiliser `run: \|`) |
| `403` / *Permission denied* au push | Droits du jeton de l'Action | *Workflow permissions* → Read and write |
| « Pages build request refused » | Reconstruction Pages refusée | Sans gravité : en ligne au prochain push, ou faire un push |
| Résultats incohérents | Structure HTML changée | Adapter `SKIP_*` / la détection des cartes du script |

- **Réglages fins** (`js/search.js`) : `SYNONYMS` (mots équivalents), `IDEAS` (suggestions affichées à l'ouverture), poids `boost`, seuils préfixe et fautes. Changer `?v=` dans `js/scripts.js` après une modification de `js/search.js` pour éviter le cache des navigateurs.
- **Contrôle rapide** sur le site publié : « yseq », « L192 », « gedmach », « مساكن », « 单倍群 ».

**5. Pourquoi sans IA**
Gratuit et sans serveur (fonctionne même si SmartDNA ou Render est arrêté) ; rien n'est envoyé à un tiers (charte, RGPD) ; réponse instantanée ; ne montre que ce qui est réellement écrit sur le site, avec le passage surligné et un lien vers l'endroit exact (fragment `#:~:text=`) : aucune réponse inventée ; résultats prévisibles et réglables. Limite : la recherche ne comprend pas le sens d'une question, seulement les mots (d'où les synonymes).

**6. Indexation par Google (à ne pas confondre)**
La recherche ci-dessus ne concerne que le site lui-même. Pour Google : la propriété `https://kamelgazzah.github.io/dna/` est vérifiée dans Google Search Console (fichier `google9b5ae9ff667f9ffd.html`, à ne jamais supprimer) ; `sitemap.xml` liste les pages et leurs langues (à mettre à jour quand on ajoute une page) ; le soumettre dans Search Console → *Sitemaps*, et utiliser *Inspection de l'URL* → *Demander l'indexation* pour une nouvelle page. Le `robots.txt` du dépôt n'est pas lu par les moteurs (ils ne lisent que celui de la racine du domaine `kamelgazzah.github.io`) : sans conséquence, tout est autorisé par défaut, mais sa ligne `Sitemap:` n'est pas vue, d'où la soumission manuelle.

#### Créer le jeton `GITHUB_DNA_TOKEN` et le mettre sur Render
Le jeton permet à SmartDNA d'écrire **uniquement** dans le dépôt `kamelgazzah/dna` (aucun autre dépôt, aucun réglage du compte). Il ne se met **jamais** dans le code, un fichier commité, un e-mail ou une conversation : seulement dans Render.

**A. Sur GitHub (compte kamelgazzah)**
1. Se connecter sur https://github.com, cliquer sur la photo du profil (en haut à droite) → **Settings**.
2. Tout en bas du menu de gauche : **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token** (GitHub peut redemander le mot de passe ou le code 2FA).
3. Remplir :
   - **Token name** : `smartdna-site-publish` ; **Description** : « Publication du site public depuis SmartDNA (Render) ».
   - **Resource owner** : `kamelgazzah`.
   - **Expiration** : 1 an au plus (*366 days* ou *Custom*) ; noter la date dans l'agenda.
   - **Repository access** : **Only select repositories** → **kamelgazzah/dna**, et rien d'autre (surtout pas `ydna`).
   - **Permissions** → **Repository permissions** : la liste (« Select repository permissions ») est alphabétique et commence par *Actions*, *Administration*… Taper **Contents** dans le champ **Search**, cocher **Contents**, fermer la liste ; une ligne **Contents** apparaît alors avec un niveau d'accès (souvent *Read-only* par défaut) : le passer à **Read and write**. Rien d'autre (*Metadata : Read-only* s'ajoute tout seul, c'est normal).
4. **Generate token**, vérifier le récapitulatif (1 dépôt, Contents read and write), confirmer.
5. **Copier le jeton** (il commence par `github_pat_`) : GitHub ne l'affiche **qu'une seule fois**. Le coller directement dans Render (étape B), sans le garder dans un fichier.

**B. Sur Render**
1. https://dashboard.render.com → service **ydna** → menu de gauche **Environment**.
2. **Add Environment Variable** (ou modifier la ligne si elle existe) : **Key** `GITHUB_DNA_TOKEN`, **Value** = le jeton collé.
3. **Save, rebuild and deploy** (ou *Save and deploy*) : le service redémarre en 1 à 3 minutes.

**C. Vérifier sans rien publier**
1. https://ydna.onrender.com → Administration → **Site public** : la ligne « Publication » indique GitHub `kamelgazzah/dna` sans « jeton GITHUB_DNA_TOKEN absent ».
2. **1. Aperçu de la publication** : l'aperçu lit le dépôt avec le jeton **sans rien écrire**. S'il s'affiche (« Rien n'a changé… » ou une liste de fichiers), le jeton fonctionne. Puis **Fermer**, sans publier.
3. Messages possibles :
   - « GitHub refuse le jeton (… expiré ou invalide) » → jeton mal copié ou expiré : refaire A et B.
   - « accès refusé au dépôt kamelgazzah/dna » → le jeton n'a pas le dépôt `dna` ou pas *Contents : Read and write* : corriger le jeton sur GitHub (bouton *Edit*), sans changer Render.
   - « GitHub ne répond pas » → réessayer plus tard.

**D. Renouvellement, fuite, arrêt**
- GitHub envoie un e-mail quelques jours avant l'expiration : ouvrir le jeton sur GitHub → **Regenerate token** (nouvelle date), copier, remplacer la valeur sur Render (B), vérifier (C).
- Jeton exposé par erreur (capture d'écran, message, commit) : le **supprimer** tout de suite sur GitHub (*Delete*), en créer un nouveau (A, B), puis relire l'historique du dépôt dna (https://github.com/kamelgazzah/dna/commits/main) pour repérer un commit inattendu.
- Couper la publication : supprimer la variable sur Render. La gestion des fiches reste possible ; seul **Publier** est bloqué.

#### Messages du site (Administration → Messages du site, V0.8.37)
- **Tables** : `site.inquiry` (kind `question` | `topic` | `correction` | `place` | `family`, lang, page = clé de page sans suffixe de langue, query = recherche faite avant d'écrire, name, email, body ≤ 3 000, status `new` | `answered` | `closed` | `spam`, note interne, reply / replied_by / replied_at / reply_sent_at / reply_error, faq_question / faq_answer / faq_lang (NULL = toutes les langues) / faq_published / faq_at, ip_hash = empreinte HMAC de l'adresse, visitor, email_erased_at) et `site.search_miss` (query normalisée, lang, n, first_at, last_at : rien sur le visiteur). Code : `server/site/inquiry.js`, écran `web/src/components/admin/SiteMessages.jsx`, e-mail `inquiryReplyEmail` dans `server/emails.js`.
- **Public** (CORS du site, comme les commentaires) : `GET /api/social/faq?lang=` → `{ settings: { enabled, kinds, searchMiss, retentionMonths }, faq: [{ id, q, a, lang, at }] }` ; `POST /api/social/inquiry { kind, lang, page, query, name, email, body, consent: true, visitor, website }` (champ piège `website`, 3 par 10 min et 10 par jour par connexion, adresses bloquées de `site.comment_block` refusées ; erreurs `kind`, `email`, `message`, `links`, `consent`, `blocked`, `closed`) ; `POST /api/social/search-miss { q, lang }` → 204 (texte en minuscules, 80 caractères, ignoré s'il ressemble à une adresse e-mail, un numéro de téléphone ou un lien).
- **Admin** : `GET /api/admin/site/inquiries?status=new|answered|closed|spam|faq|all&kind=&q=`, `GET …/inquiries/count`, `POST …/inquiries/:id { action: reply (reply, send) | status | note | faq | block | unblock | erase-email | delete }` (journal `site.change_log`, actions `inquiry-*`) ; `GET|PUT /api/admin/site/inquiry-settings` (clé `inquiry` de `site.setting` : enabled, kinds, notifyEmail, searchMiss) ; `GET /api/admin/site/search-misses?days=`, `DELETE` (une ligne `{ query, lang }` ou tout).
- **Alertes** : notification `site-inquiry` (cloche) à chaque admin ; e-mail aux admins si `notifyEmail` et envoi configuré (jamais bloquant pour le visiteur).
- **Réponse** : envoyée par le transport d'Administration → E-mail, dans la langue du visiteur (fr, ar, sinon en), signée du nom des réponses officielles (réglage des commentaires), avec le message cité et le lien de la page. Sans envoi configuré : bouton « Ouvrir dans ma messagerie » (mailto).
- **Purge quotidienne** (`purgeInquiries`, au démarrage puis toutes les 24 h) : email et name à NULL après 12 mois (`email_erased_at`), indésirables supprimés 30 jours après leur classement, recherches sans résultat supprimées 12 mois après la dernière fois.

### 4.3 ter Langues de l'interface
- Nom de l'application : **SmartDNA** (V0.6.12) ; logo dans `docs/brand/` (`smartdna-logo.svg` complet, `smartdna-mark.svg` = `web/public/favicon.svg`, utilisé aussi dans l'en-tête). Le site public (dépôt dna) garde son nom.
- Français (référence), anglais, arabe (de droite à gauche). Choix par l'utilisateur (en-tête FR · EN · ع, ou profil), mémorisé dans le navigateur.
- Les textes sont dans `web/src/i18n/en.js` et `ar.js` ; la clé est le **texte français** lui-même (un texte non traduit s'affiche en français, jamais une clé brute). Les messages d'erreur du serveur sont écrits en français et traduits dans le navigateur.
- **Avant chaque version** : `npm run i18n:check` liste les textes sans traduction (code de sortie 1 s'il en manque). Après tout nouveau texte dans l'interface, ajouter sa traduction dans les deux fichiers.
- Roadmap, changelog et ce manuel restent en français (bandeau d'information dans les autres langues).
- SQL utile :
  ```sql
  SELECT f.slug, count(*) FROM tree.family f JOIN tree.family_person fp ON fp.family_id = f.id GROUP BY 1;
  SELECT living, count(*) FROM tree.person GROUP BY 1;
  SELECT * FROM tree.change_log ORDER BY at DESC LIMIT 20;
  SELECT changes FROM tree.change_log WHERE action = 'delete' ORDER BY at DESC;   -- fiches supprimées (contenu complet)
  ```

### 4.3 quater Base de données et application (Administration, V0.5.3)

Onglet **Administration → Base de données et application**, réservé aux administrateurs et **en lecture seule** (aucune écriture en base).

- **Base de données** : taille actuelle, hébergeur reconnu d'après le nom d'hôte de `DATABASE_URL` (Neon, Layerbase, local, sinon « PostgreSQL hébergé »), version de PostgreSQL, schémas et jauge de stockage. La limite vient de `DB_STORAGE_LIMIT_MB` (en Mo, tout hébergeur) ; sur Neon, à défaut, `NEON_STORAGE_LIMIT_MB` ou 512 Mo ; sans limite connue, seule la taille s'affiche (V0.8.95). La jauge passe en **alerte à 70 %** et en **critique à 90 %**. Les tables de tous les schémas de l'application sont listées ; au-delà de 200 000 lignes, le nombre est une estimation (≈) et la table n'entre pas dans l'export (utiliser pg_dump).
- **Application** : version, Node, durée de fonctionnement, mémoire, et sur Render le service, le commit déployé et l'URL publique (variables fournies par Render).
- **Sauvegardes d’arbres en JSON (V0.8.96)** : `server/backup.js`, routes `/api/admin/backup/*` (téléchargement `family/:slug` et `phylo/:id`, `preview`, `restore`, `restores`, `restores/:id/undo`, `status`) ; tables `backup_export` (téléchargements) et `backup_restore` (lots annulables, ids créés). Formats `smartdna-tree` et `smartdna-ysnp`, version 1. Corps jusqu’à 40 Mo. Une restauration ne modifie jamais une personne existante ; elle ne fusionne qu’en mode « compléter » (ajout des personnes manquantes à un arbre choisi). Ce n’est pas une sauvegarde complète de la base : utiliser pg_dump.
- **Chiffres officiels (facultatif)** : quand la base est sur Neon, avec `NEON_API_KEY` et `NEON_PROJECT_ID` (`cold-recipe-48144237`), les chiffres mesurés par Neon s'affichent ; avec `RENDER_API_KEY`, le dernier déploiement Render (étapes affichées par « Comment configurer ? » ; `RENDER_SERVICE_ID` est fourni par Render ; lien « État des déploiements sur Render » vers la page Events du service, V0.8.8). Les clés se créent dans la console Neon (Account settings → API keys) et dans Render (Account settings → API Keys), puis s'ajoutent aux variables d'environnement du service Render. Sans clé, ces blocs sont absents.
- **Tables** : liste des tables de tous les schémas de l'application ; un clic affiche les données, 50 lignes par page. Depuis V0.8.103 : taille sur le disque (`pg_total_relation_size`, index compris) et **% du total** des tables avec une barre ; tri par clic sur Table, Lignes, Taille ou % (taille décroissante par défaut) ; au survol de la taille, le détail données (`pg_relation_size`) / index (`pg_indexes_size`) / autres (TOAST, cartes d'espace) ; tableau **Par schéma** (nombre de tables, taille, %). La différence avec la taille de la base correspond au catalogue interne de PostgreSQL.
- **Export** : une table en CSV (séparateur `;`, UTF-8 avec BOM, ouvrable dans Excel) ou toutes les tables en ZIP (un CSV par table + `all-tables.json`).
- **Masquage** : les colonnes de mot de passe, jeton et secret, les valeurs de la table `verification` et les secrets des paramètres (`app_settings`) sont remplacés par `●●●` à l'écran et dans les exports.

- **Migrations de données** (V0.5.4) : liste des imports uniques exécutés au démarrage (`app_migrations`) avec leur état : appliquée (date), **bloquée** (raison : par exemple une fiche modifiée à la main — rien n'a été changé, nouvel essai au prochain démarrage), en échec ou en attente.

⚠️ L'export contient des **données personnelles** (comptes, visites, arbres) : le conserver en lieu sûr, ne pas le partager, le supprimer quand il ne sert plus. Ce n'est **pas une sauvegarde restaurable** (secrets masqués, pas de schéma) : pour une sauvegarde, utiliser `pg_dump` (§2.5).

### 4.3 quinquies Statistiques de visites (menu Statistiques, V0.6.1)
- **Sources** : le site public envoie une visite par page vue (`dna/js/track.js`) ; l'application enregistre chaque écran ouvert par un **membre** connecté (les admins ne sont pas comptés). Sélecteur **Tout / Site public / Espace ydna**.
- **Copies locales ignorées** : une page ouverte depuis localhost, 127.0.0.1, 0.0.0.0, ::1 ou un fichier n'est jamais enregistrée (contrôle dans `track.js` et côté serveur sur l'en-tête Origin) ; l'application lancée sur localhost n'enregistre rien (sauf `VISITS_ALLOW_LOCAL=1`, réservé aux tests).
- **Pays** : 🔍 ouvre ipinfo.io pour l'IP (l'IP n'est transmise à ce site qu'au clic de l'admin) ; choisir le pays dans la liste l'attribue à l'IP pour toutes ses visites (table `ip_country`) ; « — Pays — » l'efface.
- **Détection du pays (V0.7.4)** : **Détecter** (une IP sans pays) → `POST /api/visits/ip-country/detect { ip }` ; **Détecter les IP sans pays** → `POST /api/visits/ip-country/detect-missing` (IP de `visits` et `app_share_view` sans ligne dans `ip_country`, les plus récentes d'abord, 50 par appel, 4 à la fois). Le serveur interroge `https://ipinfo.io/<ip>/country` (réponse texte « TN », sans clé ; offre gratuite limitée par jour : un 429 arrête le lot avec un message). Le pays trouvé est enregistré avec `set_by = « <e-mail admin> · ipinfo.io »` et **n'écrase jamais** un pays existant (`ON CONFLICT DO NOTHING`) ; une IP inconnue d'ipinfo n'est plus redemandée jusqu'au redémarrage du serveur. Adresses privées / locales refusées (400). Aucun appel automatique : uniquement au clic de l'admin, comme l'indique la page Confidentialité du site (5 langues). Tests : `IP_LOOKUP_URL=data:text/plain,TN` (adresse remplaçant ipinfo, `{ip}` substitué ; rien ne sort de la machine) — ne jamais la définir sur Render.
- **Liste des pays** : le nom vient avant le drapeau, pour que la frappe au clavier dans la liste (« t », « tu »…) aille au pays (comportement natif du navigateur ; pas de saisie sur téléphone).
- **Mes adresses et cet appareil (V0.7.5)** : table `ip_excluded` (ip, label, added_by, added_at). `GET /api/visits/excluded` → `{ myIp, mine, myVisits, list }` (l'IP de l'admin est lue par `clientIp(req)`, sans service extérieur) ; `POST /api/visits/excluded { ip, label?, purge? }` (`purge: true` supprime aussi ses lignes de `visits` et `app_share_view`) ; `DELETE /api/visits/excluded/:ip`. Liste gardée en mémoire (rechargée à chaque changement et toutes les 5 min, `isExcludedIp`). Une IP exclue n'est jamais enregistrée : `POST /api/visits` répond **202** (lisible par le site grâce au CORS ; `js/track.js` n'appelle alors ni ipify ni la feuille Google), `POST /api/visits/app` (avec ou sans compte) et les consultations de liens partagés (`logView` dans `server/shares.js`) ne gardent rien. **Cet appareil** : clé `smartdna.noTrack` dans le navigateur (lue par le traceur de `App.jsx`) et ouverture de `privacy_<langue>.html?notrack` du site public, qui pose sa propre clé `noTrack` (mécanisme existant de `js/track.js` ; `?track` l'annule). Tests en local : en-tête `X-Forwarded-For` pour simuler une IP publique.
- **Purge** : bloc en bas de page ; le nombre de visites concernées est affiché avant la confirmation ; l'action est journalisée dans les logs Render (`[visits] purge par …`). Irréversible : faire un export (§4.3 quater) avant si besoin.

### 4.4 Versions et mise en production
1. Noter chaque changement sous `## [Non publié]` dans `docs/CHANGELOG.md`, et **mettre à jour l'aide intégrée** (voir 4.4 bis).
2. `npm run release` (correction, `z`) · `npm run release -- minor` (fonctionnalité, `y`) · `npm run release -- major` (refonte, `x`).
3. Mettre à jour les statuts de `docs/ROADMAP.md`.
4. `git add -A`, commit `release: vX.Y.Z`, `git push` → Render déploie.
5. Contrôler `/api/health` (version) et une connexion admin.
La version est visible dans le panneau du badge utilisateur et dans Administration.

### 4.4 bis Aide intégrée (V0.6.12)
- Bouton **?** en bas de l'écran (ou touche « ? ») : panneau d'aide dans la langue de l'interface ; petits **?** à côté de certains blocs (`HelpLink` dans `web/src/components/help/Help.jsx`, qui pointe une rubrique et un numéro de section).
- **Contenu** : `docs/help/fr|en|ar/NN-<id>.md`, une rubrique par fichier, mêmes fichiers et **même nombre de sections `## `** dans les trois langues (les liens contextuels désignent une section par son rang). En-tête :
  ```
  ---
  id: arbre-editer              (identique dans les trois langues)
  title: Arbre généalogique — modifier (administrateur)
  audience: admin               (all | member | contributor | admin : qui voit la rubrique)
  page: tree                    (any | account | tree | ysnp | admin, plusieurs séparées par des espaces)
  order: 13
  keywords: modifier | ajouter | …      (aident la recherche)
  questions: Comment ajouter un enfant ? | …   (questions fréquentes proposées)
  ---
  ```
  Texte : paragraphes, listes `- `, `**gras**`, `` `code` ``, liens http. Les phrases de confirmation restent en français dans les trois langues (le serveur vérifie la phrase française).
- **Recherche sans IA** (`web/src/lib/help.js`, MiniSearch) : minuscules, accents et formes de lettres arabes unifiés, mots vides retirés, racines simples (fr/en/ar), synonymes, tolérance aux fautes ; le titre de section, les mots-clés et les questions pèsent plus que le texte ; la page courante est favorisée. Pour corriger une réponse : ajouter des mots-clés ou un synonyme (`SYNONYMS`), ou mettre le mot dans le titre de la section.
- **À chaque version** : relire les rubriques touchées dans les trois langues, `npm run help:check`, puis écrire le numéro de la future version dans `docs/help/revision.txt`. `npm run release` refuse sinon ; `npm run release -- --aide-inchangee` si la version ne change rien pour les utilisateurs.

### 4.5 Données et conservation
| Donnée | Lieu | Conservation |
|---|---|---|
| Comptes, sessions | Neon (`user`, `session`, `account`) | Jusqu'à suppression du compte ; sessions 7 jours |
| Visites du site public (date, IP, page, langue, provenance) | Neon (`visits`, `site = 'public'`) + Google Sheets (transition) | 365 jours, purge automatique quotidienne (Neon) ; purge manuelle depuis Statistiques ; purge manuelle côté Sheets |
| Visites de l'espace ydna (date, écran, langue, compte ; pas d'IP) | Neon (`visits`, `site = 'ydna'`, `user_id`) | 365 jours, mêmes purges |
| Pays attribués aux IP | Neon (`ip_country` : IP, code pays, auteur, date ; « · ipinfo.io » si détecté) — l'IP est envoyée à ipinfo.io (États-Unis) seulement au clic « Détecter » | Tant que l'admin ne l'efface pas |
| Adresses IP de l'admin exclues des statistiques | Neon (`ip_excluded` : IP, étiquette, auteur, date) | Tant que l'admin ne la retire pas |
| Paramètres (e-mail Gmail) | Neon (`app_settings`) | Tant que configuré |
| Demandes d'inscription (fiche, filiation, consentement), notifications | Neon (`signup_request`, `notification`) | Demandes approuvées : tant que le compte existe ; refusées : 30 jours puis purge automatique (compte compris) |
| Liens d'invitation / réinitialisation | Neon (`verification`) | 24 h, usage unique |
| Messages du site (type, texte, page, nom et adresse e-mail du visiteur, réponse) | Neon (`site.inquiry`) | Message : tant que l'admin ne le supprime pas ; nom et adresse effacés au bout de 12 mois ; indésirables 30 jours |
| Recherches sans résultat (texte cherché, langue, nombre ; rien sur le visiteur) | Neon (`site.search_miss`) | 12 mois après la dernière fois |
| Arbres d'haplogroupes (structure : branches, SNP, âges, notes ; aucune donnée personnelle) | Neon (schéma `phylo`) | Permanente ; source YFull CC BY 4.0 |
| Arbres généalogiques | Neon (schéma `tree` : `family`, `person`, `family_person`, `marriage`, `member_access`, `import_batch`, `change_log`) | Permanente ; vivants masqués côté serveur sans consentement ; rectification / retrait sur demande |

Demande d'accès / suppression d'un visiteur ou membre : adresse de contact de la page de confidentialité ; traiter sous un mois ; tracer la demande.
**Développement : jamais de données ADN réelles** (données sensibles, RGPD art. 9).

### 4.6 Inventaire des secrets et rotation
| Secret | Où il est stocké | Rotation |
|---|---|---|
| Mot de passe base Neon | Neon, Render (`DATABASE_URL`), `.env` local | §2.6 |
| `BETTER_AUTH_SECRET` | Render, `.env` local | Déconnecte tous les comptes ; ressaisir le secret client Gmail et reconnecter si pas de `SETTINGS_ENCRYPTION_KEY` |
| `SETTINGS_ENCRYPTION_KEY` (si utilisé) | Render | Ressaisir le secret client Gmail et reconnecter après changement |
| Secret client OAuth Gmail + jeton de rafraîchissement | Neon (chiffrés) ; secret aussi dans Google Cloud | §4.2 |
| Google OAuth (si activé) | Render | Google Cloud → Credentials → régénérer le secret |
| `GITHUB_DNA_TOKEN` (publication du site public) | Render seulement | Expire au bout d'un an au plus : recréer (dépôt dna seul, *Contents : Read and write*) et remplacer sur Render ; en cas de fuite, le révoquer sur GitHub |
| Comptes GitHub / Render / Neon / Google | — | 2FA obligatoire, codes de récupération hors ligne |

### 4.7 Procédures d'incident
| Incident | Actions |
|---|---|
| Site applicatif indisponible | 1) `/api/health` ; 2) Render → Events/Logs ; 3) Neon → état du projet / quotas ; 4) **Rollback** du dernier déploiement si régression |
| Base inaccessible | Neon : quota dépassé (Usage), calcul suspendu, mot de passe changé ? Corriger `DATABASE_URL` dans Render |
| Compte admin perdu (mot de passe oublié) | `/login` → **Mot de passe oublié ?** (nécessite Gmail connecté). Sans e-mail : supprimer en SQL `session`/`account`/`"user"` de l'adresse admin, puis recréer le compte sur `/login?signup=1` (le rôle admin est réattribué automatiquement) |
| Les e-mails ne partent plus | Administration → E-mail → **Envoyer un e-mail de test** ; tableau « Diagnostic des erreurs Gmail » (§4.2). En attendant, les liens s'affichent à l'admin dans Utilisateurs |
| Un membre n'a pas reçu son invitation | Vérifier ses courriers indésirables ; **Renvoyer le lien** (le précédent reste valable 24 h) ou transmettre le lien affiché |
| Suspicion de fuite d'un secret | Rotation immédiate (§4.6), contrôle des journaux Render, des sessions (`session`) et des comptes (`"user"`) |
| Afflux de spam sur les visites | Limite de 60 envois/min par visiteur déjà active ; resserrer `CORS_ORIGINS` ; purger en SQL les lignes concernées |

### 4.8 Contrôles périodiques
| Fréquence | Contrôles |
|---|---|
| Hebdomadaire | `/api/health` ; Render Events (échecs) ; Neon Usage ; tableau de bord des visites |
| Mensuelle | Sauvegarde `pg_dump` ; GitHub Security (Dependabot) ; `npm audit` en local ; revue des comptes, rôles et comptes « Invité » anciens ; e-mail de test |
| Trimestrielle | Revue des accès (collaborateurs GitHub, membres Render/Neon) ; test de restauration d'une sauvegarde sur une branche Neon ; relecture de la page de confidentialité |
| À chaque version | Changelog + roadmap à jour ; contrôle de la version en ligne ; non-régression (connexion, administration, envoi de visites) |

---

## 5. Environnement local (développeur)

```bash
git clone https://github.com/kamelgazzah/ydna.git dna-app && cd dna-app
npm ci                     # installe et active le hook de version
cp .env.example .env       # puis renseigner (docs/claude/README.md §3)
npm run dev                # API :3000 + interface :5173 (rechargement automatique)
npm run build && npm start # mode production : http://localhost:3000
```
Base de test sans risque (Docker Desktop lancé) :
```bash
docker run -d --name dna-pg -e POSTGRES_PASSWORD=dnalocal -e POSTGRES_DB=dna -p 55432:5432 \
  -v dna-pg-data:/var/lib/postgresql/data --restart unless-stopped postgres:17-alpine
node --env-file=.env.local-docker server/index.js
```

---

## 6. Services Google

| Service | Usage | Administration |
|---|---|---|
| Apps Script + Sheets | Copie des visites (transition) | https://script.google.com → projet du suivi ; code source dans `dna/tracking/apps-script.gs` ; nouveau déploiement = nouvelle URL à reporter dans `dna/js/track.js` (`SHEETS_ENDPOINT`). Arrêt : mettre `SHEETS_ENDPOINT = ""` |
| Google Analytics | Audience du site statique | https://analytics.google.com, propriété `G-M5R0HK2H98` |
| API Gmail (HTTPS) | Envoi des e-mails de la plateforme depuis le compte Gmail dédié | Google Cloud → projet d'envoi → *Gmail API* activée, écran de consentement **In production**, client OAuth *Web* (redirection `https://ydna.onrender.com/api/admin/email/callback`) ; accès accordés : https://myaccount.google.com/permissions ; limite d'environ 500 envois/jour. Voir §4.2 |
| Google Cloud OAuth | « Continuer avec Google » (non activé) | https://console.cloud.google.com → *APIs & Services* → *Credentials* → client OAuth *Web* ; origine `https://ydna.onrender.com`, redirection `https://ydna.onrender.com/api/auth/callback/google` ; reporter ID et secret dans Render |

---

## 7. Liens rapides

- Application : https://ydna.onrender.com · santé : https://ydna.onrender.com/api/health · administration : https://ydna.onrender.com/admin
- Site statique : https://kamelgazzah.github.io/dna/
- Aperçu des liens sur Facebook (V0.8.45) : https://developers.facebook.com/tools/debug/ — « Récupérer à nouveau » met à jour l’aperçu gardé en mémoire par Facebook. Balises de l’application : `server/og.js` ; image `web/public/og/smartdna.jpg`, à refaire depuis `docs/brand/og-card.html` (capture 1200×630 dans un navigateur, enregistrée en JPEG).
- Render : https://dashboard.render.com · statut de la plateforme : https://status.render.com · documentation : https://render.com/docs
- Neon : https://console.neon.tech/app/projects/cold-recipe-48144237/ · statut : https://neonstatus.com · documentation : https://neon.com/docs
- GitHub : https://github.com/kamelgazzah/ydna · https://github.com/kamelgazzah/dna · statut : https://www.githubstatus.com
- Documentation interne : [`ROADMAP.md`](ROADMAP.md) · [`CHANGELOG.md`](CHANGELOG.md) · [`claude/README.md`](claude/README.md) (reprise sur un autre PC) · [`claude/INFRA.md`](claude/INFRA.md)
