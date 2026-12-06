---
name: ydna-v2-plan
description: "YDNA platform evolution (Msaken DNA + YDNA General + family trees) — roadmap, decisions, current version"
metadata:
  node_type: memory
  type: project
  originSessionId: 1a3d065d-e50d-48ed-8b97-8a92bdd9dfa8
  modified: 2026-12-06T07:44:55.648Z
---

Goal (2026-12-05): one platform YDNA with cloisoned spaces **Msaken DNA** (migrated static site) and **YDNA General** (international genetic genealogy: profiles, Y-SNP/Y-STR/mtDNA kits, matching), plus a **family tree** module. Architecture proposal: `docs/PROPOSITION_ARCHITECTURE.md` (modular monolith, modules core/reference/msaken/ydna/tree, one Postgres with schemas) — global validation still pending, but the user drives features one by one.

Source of truth for plans: `docs/ROADMAP.md` (shown to admin in Administration → Roadmap) and `docs/CHANGELOG.md` (Administration → Changelog). Update both at every change; changelog entries go under "## [Non publié]" until `npm run release`.

Done: **V0.2.0** live 2026-12-06 (roles admin/dataadmin/user via ADMIN_EMAILS defaulting to ALLOWED_EMAILS; admin page Roadmap/Changelog/SMTP; Gmail SMTP settings encrypted AES-GCM write-only + test button; initials badge + account panel with version; profile name/about; release script + pre-push guard; real visitor IP fix).

Roadmap order: V0.3 accounts/email (email-first signup + verification, password reset, signup mode, user admin — prerequisite of the tree) → V0.4 tree data/import/simple view → V0.5 "Ma lignée" onboarding + admin validation queue + link from public site → V0.6 ergonomic admin editing/photos → V0.7 tree display tools → V0.8 i18n → V0.9 Msaken migration → V0.10 GDPR compliance → V0.11 reference data → V0.12 profiles/kits → V1.0 matching.

Family tree decisions (2026-12-06, all settled): access only after admin validation; one tree per family (tree.family, e.g. gazzah); a member sees **only his family's tree**, admin sees all; living persons hidden unless the person consents; admin arbitrates when several accounts claim the same person; names in Latin and/or Arabic; patrilineal (father_id), mother optional; import = CSV exported by the user from SQL Server + JSON of the current tree (kamelgazzah.github.io/msaken/data/<family>.json: id, nom, genre, id_pere, photourl, comments; gazzah = 1146 persons, 2 roots, no "living" flag -> import masked by default). The current public msaken tree shows living people: plan to restrict it later.

Other open questions: paid Render (SMTP ports maybe blocked on free — check with the test button), women/Y-DNA requirement, signup mode at launch, domain name, haplogroup tree licence.

**Why:** the user validates features step by step and wants the roadmap to reflect every decision.
**How to apply:** never develop a roadmap item without explicit request; record decisions in ROADMAP.md (Décisions table) + CHANGELOG; bump version with `npm run release` before each push ([[versioning-release]], [[explain-before-acting]]). Synthetic DNA data only ([[charter-genetic-data]]).
