# ydna — Espace dynamique Msaken DNA

Partie dynamique du site [kamelgazzah.github.io/dna](https://kamelgazzah.github.io/dna/) (qui reste statique sur GitHub Pages).

- **Front** : React 19 + Vite (`web/`)
- **API** : Node 22 + Express 5 (`server/`)
- **Base** : PostgreSQL (Neon, gratuit)
- **Authentification** : [Better Auth](https://better-auth.com) — e-mail + mot de passe **et** Google. Seules les adresses listées dans `ALLOWED_EMAILS` peuvent créer un compte.
- **Hébergement** : Render (gratuit), un seul service sert le front et l'API.

## Développement local

```bash
cp .env.example .env      # puis remplir DATABASE_URL, BETTER_AUTH_SECRET…
npm install
npm run dev               # API :3000 + Vite :5173 (proxy /api)
```

Les tables (Better Auth + `visits`) sont créées automatiquement au démarrage.

## Mise en ligne (gratuit) — une seule fois

### 1. GitHub
Créer le dépôt **vide** `kamelgazzah/ydna` (sans README), puis :
```bash
git remote add origin https://github.com/kamelgazzah/ydna.git
git push -u origin main
```

### 2. Neon (base PostgreSQL)
1. <https://neon.tech> → *Sign up* (avec GitHub) → *Create project* (région **Frankfurt**).
2. Copier la *connection string* (`postgresql://…?sslmode=require`) → c'est `DATABASE_URL`.

### 3. Render (hébergement)
1. <https://render.com> → *Sign up* avec GitHub.
2. *New* → **Blueprint** → choisir le dépôt `ydna` (le fichier `render.yaml` est lu).
3. Renseigner les variables demandées :
   - `DATABASE_URL` : celle de Neon
   - `BETTER_AUTH_URL` : `https://ydna.onrender.com` (l'adresse affichée par Render)
   - `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` : laisser vide pour l'instant (étape 4)
4. *Apply*. Après le build, le site est en ligne sur `https://ydna.onrender.com`.
5. Aller sur `/login` → **Créer mon compte** avec `kamelgazzah@gmail.com`.

> Offre gratuite : le service s'endort après 15 min sans visite ; le premier accès prend ~30–50 s.

### 4. Connexion Google (optionnel)
1. <https://console.cloud.google.com> → nouveau projet → *APIs & Services* → *OAuth consent screen* (External, nom de l'app, votre e-mail).
2. *Credentials* → *Create credentials* → **OAuth client ID** → *Web application*.
   - *Authorized JavaScript origins* : `https://ydna.onrender.com`
   - *Authorized redirect URIs* : `https://ydna.onrender.com/api/auth/callback/google`
3. Copier l'ID et le secret dans Render (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) → le service redémarre et le bouton « Continuer avec Google » apparaît.

## Documentation

- [docs/MANUEL_ADMIN_TECHNIQUE.md](docs/MANUEL_ADMIN_TECHNIQUE.md) — manuel d'administration technique (Render, Neon, comptes, arbres, phylogénie…)
- [docs/YFULL_EXTRACT.md](docs/YFULL_EXTRACT.md) — outil d'extraction d'un arbre YFull (`npm run yfull:extract`)
- [docs/ROADMAP.md](docs/ROADMAP.md), [docs/CHANGELOG.md](docs/CHANGELOG.md) — feuille de route et historique des versions
- [docs/claude/](docs/claude/) — reprise du projet avec Claude Code (mémoire, infrastructure)

## API

| Route | Accès | Rôle |
|---|---|---|
| `GET /api/health` | public | supervision Render |
| `GET /api/config` | public | indique si Google est activé |
| `/api/auth/*` | public | Better Auth (inscription, connexion, session, Google) |
| `POST /api/visits` | origines `CORS_ORIGINS` | enregistre une visite `{page,title,lang,referrer}` |
| `GET /api/visits/stats` | propriétaire connecté | statistiques du tableau de bord |

Les visites de plus de `VISIT_RETENTION_DAYS` jours (365 par défaut) sont supprimées automatiquement.

## Passer au payant plus tard
- Render *Starter* (~7 $/mois) : plus de mise en veille, même dépôt, rien à changer.
- Neon *Launch* : plus de stockage ; `DATABASE_URL` reste la même.
