---
name: no-tree-data-insertion
description: After V0.5.1, never ship code that inserts/replaces family-tree data (seeds, re-imports) — admin edits must be preserved
metadata:
  type: feedback
---

From the commit after V0.5.1 (2026-12-07), never add or modify a seed/migration/script that inserts, deletes or re-imports family-tree data (schema `tree`, persons, families) in ydna. V0.5.1 (seed `2026-12-07-tree-gazzah-reimport`) is the last data insertion.

**Why:** the user will edit the trees by hand in the application after checking V0.5.1 online, and wants those changes kept.

**How to apply:** code-only changes for tree features; schema changes must be additive and never touch existing rows; if a data fix seems needed, propose it and wait for explicit approval. Tests only on the local Docker DB ([[ydna-v2-plan]], [[explain-before-acting]]).
