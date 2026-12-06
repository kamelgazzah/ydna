# CLAUDE.md — ydna (Msaken DNA / YDNA)

Lire d'abord :
- [docs/claude/README.md](docs/claude/README.md) — reprise sur un nouveau PC
- [docs/claude/INFRA.md](docs/claude/INFRA.md) — GitHub, Render, Neon, variables (sans secrets)
- [docs/claude/memory/](docs/claude/memory/) — contexte, préférences et règles de travail
- [docs/ROADMAP.md](docs/ROADMAP.md) et [docs/CHANGELOG.md](docs/CHANGELOG.md) — roadmap détaillée (module Arbre inclus), décisions, versions
- [docs/MANUEL_ADMIN_TECHNIQUE.md](docs/MANUEL_ADMIN_TECHNIQUE.md) — manuel d'administration technique (à tenir à jour quand l'infrastructure change)
- [docs/PROPOSITION_ARCHITECTURE.md](docs/PROPOSITION_ARCHITECTURE.md) — architecture cible

Règles essentielles :
- Répondre en français. Nom : « Kamel El Gazzah ».
- Expliquer le plan et attendre la validation avant tout changement structurel ; commit/push seulement sur demande.
- Commits : `git -c user.name="Kamel El Gazzah" -c user.email="kamelgazzah@gmail.com" commit …`
- Ne jamais committer `.env`, `.env.*` (sauf `.env.example`), `.neon`. Dépôt **public** : aucun secret, aucune donnée personnelle.
- Ne jamais utiliser de vraies données ADN pendant le développement : données fictives uniquement.
- Tester sur la base Docker locale, pas sur Neon (production).
- Tenir `docs/claude/` à jour quand le contexte ou l'infrastructure change.

Versioning (obligatoire à chaque push) :
- Pendant le travail, noter chaque changement sous `## [Non publié]` dans `docs/CHANGELOG.md`.
- Avant de pousser : `npm run release` (correction) / `npm run release -- minor` (fonctionnalité) / `-- major`, mettre à jour les statuts de `docs/ROADMAP.md`, commit `release: vX.Y.Z`, push.
- Le hook `.githooks/pre-push` (activé par `npm install`) refuse un push sur `main` sans nouvelle version.
- Roadmap et changelog s'affichent dans Administration (rôle admin uniquement).
