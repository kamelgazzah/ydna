---
name: versioning-release
description: Every push of the ydna repo must carry a new version via npm run release
metadata:
  type: feedback
---

Each push to github.com/kamelgazzah/ydna increments the version (user request 2026-12-06). Workflow: note changes under "## [Non publié]" in docs/CHANGELOG.md → `npm run release` (patch) / `-- minor` (feature) / `-- major` → update statuses in docs/ROADMAP.md → commit "release: vX.Y.Z" with the personal identity ([[git-identity]]) → push. `.githooks/pre-push` (enabled by `npm install` via prepare) refuses a push to main whose package.json version is unchanged.

Since V0.6.12 the in-app help (docs/help/fr|en|ar/*.md) must be updated with every release: review the topics touched in the three languages, `npm run help:check`, write the next version in docs/help/revision.txt — release.mjs refuses otherwise (`--aide-inchangee` only when nothing changes for users). Also document the change in the help when a new feature is added (user request 2026-12-07).

**Why:** the version Vx.y.z is shown to users (badge panel) and to the admin, each tied to a changelog entry.
**How to apply:** docs-only changes = patch; new features = minor; never bypass the hook with --no-verify unless the user asks.
