# Reprendre le projet sur un autre PC

Ce dossier contient tout le contexte de travail avec Claude Code (mémoire, règles, infrastructure) pour repartir de zéro à partir de GitHub.
**Aucun secret n'est stocké ici** (le dépôt est public) : chaque secret est récupérable depuis le service qui le détient — voir [INFRA.md](INFRA.md).

## 1. Prérequis
- Git, **Node.js 22+**, (optionnel) Docker Desktop, VS Code + extension Claude Code
- Accès aux comptes personnels : GitHub `kamelgazzah`, Render, Neon, Google (Apps Script)

## 2. Récupérer le code
```bash
mkdir kamel && cd kamel
git clone https://github.com/kamelgazzah/dna.git        # site statique (GitHub Pages)
git clone https://github.com/kamelgazzah/ydna.git dna-app # application dynamique
cd dna-app && npm ci
```
> Le dossier local s'appelait `dna-app` sur le PC d'origine ; le garder évite de modifier les chemins cités dans la doc.

## 3. Recréer le `.env` de l'application
```bash
cp .env.example .env
```
Puis remplir :
| Variable | Où la trouver |
|---|---|
| `DATABASE_URL` (+ `DATABASE_URL_UNPOOLED`) | Automatique : `npm i -g neon@latest`, `neon login`, puis dans `dna-app/` : `neon init -y --agent claude-code --org-id org-rapid-queen-96432508 --project-id cold-recipe-48144237 --no-config` (écrit les variables dans `.env`). Sinon : console Neon → **Connect** → copier. |
| `BETTER_AUTH_SECRET` | En local : en générer un nouveau (`node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`). La valeur de production est dans Render → service `ydna` → **Environment** (ne pas la changer en production : toutes les sessions seraient déconnectées). |
| `GOOGLE_CLIENT_ID/SECRET` | Google Cloud Console → Credentials (si configuré) |
| Autres | valeurs de `.env.example` |

Lancer : `npm run dev` (API :3000 + Vite :5173) ou `npm run build && npm start` → http://localhost:3000

> ⚠️ Avec la `DATABASE_URL` Neon, le local écrit dans la **base de production**. Pour tester, utiliser une base Docker locale (voir INFRA.md §Docker).

## 4. Restaurer la mémoire de Claude Code
Claude Code range la mémoire par dossier de travail dans `~/.claude/projects/<chemin-encodé>/memory/`.
Le chemin encodé remplace `:` `\` `/` par `-` ; exemple : `d:\kamel\dna` → `d--kamel-dna`.

```powershell
# Windows, si le projet est ouvert depuis d:\kamel\dna
$dst = "$HOME\.claude\projects\d--kamel-dna\memory"
New-Item -ItemType Directory -Force $dst | Out-Null
Copy-Item .\docs\claude\memory\*.md $dst
```
Si vous ouvrez un autre dossier, lancez une première fois Claude Code dedans, regardez le nom du dossier créé sous `~/.claude/projects/`, et copiez-y la mémoire.

Même sans cette étape, le fichier [`CLAUDE.md`](../../CLAUDE.md) à la racine du dépôt est lu automatiquement par Claude Code et renvoie vers ce dossier.

## 5. Versions et mise en ligne
- `npm ci` / `npm install` active automatiquement le hook `.githooks/pre-push` : **un push sur `main` sans nouvelle version est refusé**.
- Pendant le travail : noter les changements sous `## [Non publié]` dans `docs/CHANGELOG.md`.
- Avant chaque push : `npm run release` (correction), `npm run release -- minor` (fonctionnalité) ou `-- major`, mettre à jour les statuts de `docs/ROADMAP.md`, puis commit `release: vX.Y.Z` et push → Render redéploie (3 à 5 min). Vérifier : `https://ydna.onrender.com/api/health` renvoie la nouvelle version.
- La roadmap et le changelog s'affichent dans l'application : **Administration** (compte admin kamelgazzah@gmail.com uniquement).

## 6. Contenu du dossier
| Fichier | Rôle |
|---|---|
| [INFRA.md](INFRA.md) | GitHub, Render, Neon, Google Sheets, Docker : identifiants, réglages, variables |
| [memory/](memory/) | Copie de la mémoire Claude Code (profil, règles de travail, état du projet, versioning) |
| [../ROADMAP.md](../ROADMAP.md) | Roadmap détaillée (dont la spécification du module Arbre généalogique) et décisions |
| [../CHANGELOG.md](../CHANGELOG.md) | Historique des versions |
| [../MANUEL_ADMIN_TECHNIQUE.md](../MANUEL_ADMIN_TECHNIQUE.md) | Manuel d'administration technique (Render, Neon, GitHub, gouvernance, incidents) — aussi dans Administration → Manuel technique |
| [../PROPOSITION_ARCHITECTURE.md](../PROPOSITION_ARCHITECTURE.md) | Proposition d'architecture cible |

## 7. Garder ce dossier à jour
À chaque évolution importante (nouvelle mémoire, changement d'infrastructure), mettre à jour `docs/claude/` et pousser.
