---
name: versioning-release
description: Every push of the ydna repo must carry a new version via npm run release
metadata:
  node_type: memory
  type: feedback
  originSessionId: 1a3d065d-e50d-48ed-8b97-8a92bdd9dfa8
  modified: 2026-12-06T07:44:44.133Z
---

Each push to github.com/kamelgazzah/ydna increments the version (user request 2026-12-06). Workflow: note changes under "## [Non publié]" in docs/CHANGELOG.md → `npm run release` (patch) / `-- minor` (feature) / `-- major` → update statuses in docs/ROADMAP.md → commit "release: vX.Y.Z" with the personal identity ([[git-identity]]) → push. `.githooks/pre-push` (enabled by `npm install` via prepare) refuses a push to main whose package.json version is unchanged.

**Why:** the version Vx.y.z is shown to users (badge panel) and to the admin, each tied to a changelog entry.
**How to apply:** docs-only changes = patch; new features = minor; never bypass the hook with --no-verify unless the user asks.
