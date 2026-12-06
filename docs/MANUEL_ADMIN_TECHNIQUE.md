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
                 └─► Gmail SMTP (e-mails automatiques, réglé dans Administration)
```

| Composant | Rôle | Console | Compte |
|---|---|---|---|
| GitHub `kamelgazzah/dna` | Code + hébergement du site statique | https://github.com/kamelgazzah/dna | GitHub `kamelgazzah` |
| GitHub `kamelgazzah/ydna` | Code de l'application | https://github.com/kamelgazzah/ydna | GitHub `kamelgazzah` |
| Render `ydna` | Exécution de l'application | https://dashboard.render.com | connexion via GitHub |
| Neon `ydna` | Base de données | https://console.neon.tech/app/projects/cold-recipe-48144237/ | connexion via GitHub / Google |
| Google Apps Script + Sheets | Suivi des visites (transition) | https://script.google.com | Google personnel |
| Google Analytics | Audience du site statique (`G-M5R0HK2H98`) | https://analytics.google.com | Google personnel |
| Google Cloud (OAuth) | Connexion Google (non activée) | https://console.cloud.google.com | Google personnel |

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
| `DATABASE_URL` | 🔒 chaîne Neon *pooled* | Neon → **Connect** |
| `BETTER_AUTH_SECRET` | 🔒 générée par Render | **Ne pas changer** : déconnecte tout le monde et rend illisible le mot de passe SMTP chiffré (sauf si `SETTINGS_ENCRYPTION_KEY` est défini) |
| `BETTER_AUTH_URL` | `https://ydna.onrender.com` | Adresse publique exacte du service |
| `ALLOWED_EMAILS` | `kamelgazzah@gmail.com` | Adresses autorisées à créer un compte (jusqu'à la V0.3) |
| `ADMIN_EMAILS` | facultatif | Par défaut = `ALLOWED_EMAILS`. Rôle admin attribué au démarrage |
| `SETTINGS_ENCRYPTION_KEY` | 🔒 facultatif | Clé dédiée au chiffrement des paramètres en base (recommandé à terme) |
| `CORS_ORIGINS` | `https://kamelgazzah.github.io` | Sites autorisés à envoyer des visites |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | 🔒 vides | Remplir pour activer « Continuer avec Google » |
| `VISIT_RETENTION_DAYS` | facultatif (365) | Durée de conservation des visites |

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
| Le service redémarre en boucle | Logs | Variable manquante (`Missing environment variables…`), base injoignable (`ECONNREFUSED`, `password authentication failed`) |
| Erreurs 500 | Logs (le serveur journalise les erreurs 500, jamais les secrets) | Rechercher la pile d'appel |
| Test SMTP « délai dépassé / connexion impossible » | Administration → SMTP | L'offre gratuite peut bloquer les ports SMTP sortants (25/465/587) : passer en offre payante ou utiliser une API d'envoi |
| Les visites ne s'enregistrent plus | Logs ; DevTools du site statique | `CORS_ORIGINS`, URL `API_ENDPOINT` dans `dna/js/track.js`, service endormi (premier envoi perdu possible) |

Commandes de contrôle rapide (depuis n'importe quel PC) :
```bash
curl https://ydna.onrender.com/api/health      # {"ok":true,"version":"…"}
curl https://ydna.onrender.com/api/config      # {"google":false,"version":"…"}
```

### 1.6 Offre gratuite : limites et passage au payant
- Mise en veille après inactivité, quota mensuel d'heures d'instance, pas d'accès *Shell*, ports SMTP sortants possiblement bloqués.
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
Les tables sont créées automatiquement au premier démarrage de l'application (Better Auth : `user`, `session`, `account`, `verification` ; application : `visits`, `app_settings`).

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

-- Paramètres (le mot de passe SMTP est chiffré : ne jamais le copier ailleurs)
SELECT key, updated_at, updated_by FROM app_settings;

-- Taille des tables
SELECT relname, pg_size_pretty(pg_total_relation_size(relid)) FROM pg_catalog.pg_statio_user_tables ORDER BY 2 DESC;
```
⚠️ Supprimer un compte : préférer la future interface (V0.3). En SQL, supprimer d'abord `session` et `account` du compte, puis la ligne `"user"`.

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
- **Versioning obligatoire dans `ydna`** : chaque push sur `main` porte une nouvelle version (§4.3). Le hook `.githooks/pre-push` refuse sinon.
- Site statique : après modification, `python tools/check_links.py .` doit afficher `broken links: 0`.

### 3.4 Si un secret a été poussé par erreur
1. **Considérer le secret comme compromis** : le changer immédiatement (Neon §2.6, Render, Google, SMTP).
2. Supprimer le fichier et committer ; l'historique Git conserve l'ancienne version : la rotation du secret est la vraie protection.
3. Consulter **Security → Secret scanning alerts** pour clôturer l'alerte.

---

## 4. Gouvernance de l'application

### 4.1 Rôles
| Rôle | Attribution | Droits |
|---|---|---|
| `admin` | Variable `ADMIN_EMAILS` (par défaut `ALLOWED_EMAILS`), appliquée à chaque démarrage ; ou SQL | Administration (roadmap, changelog, manuel, SMTP), statistiques, futures gestions (utilisateurs, arbres, validation) |
| `dataadmin` | SQL (en attendant l'interface V0.3) | Périmètre à définir (gestion des données) |
| `user` | Par défaut à l'inscription | Profil ; arbre de sa famille après validation (à venir) |

Le rôle ne peut pas être modifié par l'utilisateur lui-même (refusé par l'API). Les contrôles d'accès sont faits **côté serveur**.

### 4.2 Paramètres de la plateforme (Administration)
- **E-mail (SMTP)** : compte Gmail d'envoi. Prérequis : validation en deux étapes sur le compte Google, puis mot de passe d'application (https://myaccount.google.com/apppasswords). Le mot de passe est chiffré en base, jamais réaffiché ; laisser le champ vide conserve l'ancien. Bouton **Envoyer le test** pour valider.
- Rotation : créer un nouveau mot de passe d'application, le saisir, tester, puis révoquer l'ancien dans Google.

### 4.3 Versions et mise en production
1. Noter chaque changement sous `## [Non publié]` dans `docs/CHANGELOG.md`.
2. `npm run release` (correction, `z`) · `npm run release -- minor` (fonctionnalité, `y`) · `npm run release -- major` (refonte, `x`).
3. Mettre à jour les statuts de `docs/ROADMAP.md`.
4. `git add -A`, commit `release: vX.Y.Z`, `git push` → Render déploie.
5. Contrôler `/api/health` (version) et une connexion admin.
La version est visible dans le panneau du badge utilisateur et dans Administration.

### 4.4 Données et conservation
| Donnée | Lieu | Conservation |
|---|---|---|
| Comptes, sessions | Neon (`user`, `session`, `account`) | Jusqu'à suppression du compte ; sessions 7 jours |
| Visites (date, IP, page, langue, provenance) | Neon (`visits`) + Google Sheets (transition) | 365 jours, purge automatique quotidienne (Neon) ; purge manuelle côté Sheets |
| Paramètres (SMTP) | Neon (`app_settings`) | Tant que configuré |
| Arbres généalogiques (à venir) | Neon (schéma `tree`) | Voir roadmap §G : vivants masqués sans consentement |

Demande d'accès / suppression d'un visiteur ou membre : adresse de contact de la page de confidentialité ; traiter sous un mois ; tracer la demande.
**Développement : jamais de données ADN réelles** (données sensibles, RGPD art. 9).

### 4.5 Inventaire des secrets et rotation
| Secret | Où il est stocké | Rotation |
|---|---|---|
| Mot de passe base Neon | Neon, Render (`DATABASE_URL`), `.env` local | §2.6 |
| `BETTER_AUTH_SECRET` | Render, `.env` local | Déconnecte tous les comptes ; ressaisir le mot de passe SMTP si pas de `SETTINGS_ENCRYPTION_KEY` |
| `SETTINGS_ENCRYPTION_KEY` (si utilisé) | Render | Ressaisir le mot de passe SMTP après changement |
| Mot de passe d'application Gmail | Neon (chiffré) | §4.2 |
| Google OAuth (si activé) | Render | Google Cloud → Credentials → régénérer le secret |
| Comptes GitHub / Render / Neon / Google | — | 2FA obligatoire, codes de récupération hors ligne |

### 4.6 Procédures d'incident
| Incident | Actions |
|---|---|
| Site applicatif indisponible | 1) `/api/health` ; 2) Render → Events/Logs ; 3) Neon → état du projet / quotas ; 4) **Rollback** du dernier déploiement si régression |
| Base inaccessible | Neon : quota dépassé (Usage), calcul suspendu, mot de passe changé ? Corriger `DATABASE_URL` dans Render |
| Compte admin perdu (mot de passe oublié) | En attendant la réinitialisation par e-mail (V0.3) : supprimer en SQL `session`/`account`/`"user"` de l'adresse admin, puis recréer le compte sur `/login` (le rôle admin est réattribué automatiquement) |
| Suspicion de fuite d'un secret | Rotation immédiate (§4.5), contrôle des journaux Render, des sessions (`session`) et des comptes (`"user"`) |
| Afflux de spam sur les visites | Limite de 60 envois/min par visiteur déjà active ; resserrer `CORS_ORIGINS` ; purger en SQL les lignes concernées |

### 4.7 Contrôles périodiques
| Fréquence | Contrôles |
|---|---|
| Hebdomadaire | `/api/health` ; Render Events (échecs) ; Neon Usage ; tableau de bord des visites |
| Mensuelle | Sauvegarde `pg_dump` ; GitHub Security (Dependabot) ; `npm audit` en local ; revue des comptes et rôles ; test SMTP |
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
| Gmail (SMTP) | Envoi des e-mails de la plateforme | Mot de passe d'application : https://myaccount.google.com/apppasswords ; limite d'environ 500 envois/jour |
| Google Cloud OAuth | « Continuer avec Google » (non activé) | https://console.cloud.google.com → *APIs & Services* → *Credentials* → client OAuth *Web* ; origine `https://ydna.onrender.com`, redirection `https://ydna.onrender.com/api/auth/callback/google` ; reporter ID et secret dans Render |

---

## 7. Liens rapides

- Application : https://ydna.onrender.com · santé : https://ydna.onrender.com/api/health · administration : https://ydna.onrender.com/admin
- Site statique : https://kamelgazzah.github.io/dna/
- Render : https://dashboard.render.com · statut de la plateforme : https://status.render.com · documentation : https://render.com/docs
- Neon : https://console.neon.tech/app/projects/cold-recipe-48144237/ · statut : https://neonstatus.com · documentation : https://neon.com/docs
- GitHub : https://github.com/kamelgazzah/ydna · https://github.com/kamelgazzah/dna · statut : https://www.githubstatus.com
- Documentation interne : [`ROADMAP.md`](ROADMAP.md) · [`CHANGELOG.md`](CHANGELOG.md) · [`claude/README.md`](claude/README.md) (reprise sur un autre PC) · [`claude/INFRA.md`](claude/INFRA.md)
