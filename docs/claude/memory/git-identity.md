---
name: git-identity
description: Commit with personal identity, never a professional email
metadata:
  type: feedback
---

Commit in both repos with `git -c user.name="Kamel El Gazzah" -c user.email="kamelgazzah@gmail.com" commit -F <file>` (on Windows PowerShell, write the message to a BOM-less file; here-strings break `-F -`).

**Why:** a machine's global git config may hold a professional email; it must not appear in these public repos.
**How to apply:** every commit in `dna` and `ydna`. Never commit .env / .env.* / .neon. Related: [[project-repos-hosting]].
