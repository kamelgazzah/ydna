---
name: project-repos-hosting
description: The two repos, where they deploy, and the hosting accounts (as of 2026-12-05)
metadata:
  type: project
---

- **Static site** `dna` → github.com/kamelgazzah/dna → GitHub Pages https://kamelgazzah.github.io/dna/ (45 HTML pages, 5 langs en/fr/ar/cn/tur). Python generator scripts in `dna/tools/`.
- **Dynamic app** `dna-app` → github.com/kamelgazzah/ydna → Render web service "ydna" (free, Frankfurt, Blueprint from render.yaml, deploys on push to main) → https://ydna.onrender.com. Node 22 / Express 5 / React 19 + Vite / Better Auth 1.7 / pg.
- **DB**: Neon project "ydna" id cold-recipe-48144237, org org-rapid-queen-96432508, aws-eu-central-1. Linked via `neon init` (.neon file, gitignored); DATABASE_URL in dna-app/.env. Local Docker DB for tests: container `dna-pg`, port 55432, env file `.env.local-docker` — use it so no test rows hit production.
- **Visit tracking** (since 2026-12-05): static js/track.js posts to https://ydna.onrender.com/api/visits AND to the Google Sheet (Apps Script) during a transition; user will say when to drop Sheets + ipify and simplify the privacy page.
- Google OAuth not configured yet (redirect URI https://ydna.onrender.com/api/auth/callback/google).

Full details: `docs/claude/INFRA.md` in the ydna repo. Plan for evolution: [[ydna-v2-plan]].
