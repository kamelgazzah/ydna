---
name: ydna-v2-plan
description: YDNA platform evolution (Msaken DNA + YDNA General) — proposal awaiting user validation
metadata:
  node_type: memory
  type: project
  originSessionId: 1a3d065d-e50d-48ed-8b97-8a92bdd9dfa8
  modified: 2026-12-05T18:58:05.807Z
---

On 2026-12-05 the user asked to evolve into one platform YDNA with two cloisoned spaces: **Msaken DNA** (migrated static site) and **YDNA General** (international genetic genealogy: profiles, Y-SNP/Y-STR/mtDNA kits, matching, later surnames DB and family trees). Full proposal: `docs/PROPOSITION_ARCHITECTURE.md` in the ydna repo.

User-decided requirements: roadmap + changelog as Markdown, updated every version, visible only to admin kamelgazzah@gmail.com (server-side check); users never see it; a **dataadmin** role will manage data (scope defined later); versioning Vx.y.z shown in UI (initials badge panel) and admin; email-first signup with verification link; SMTP (Gmail) config in admin with encrypted write-only password + test button; no hard-coded admin password; 5 languages + RTL with centralized translations; never invent genealogical/genetic data.

Recommended (not yet validated): modular monolith in the ydna repo, modules core/reference/msaken/ydna, one Postgres with 4 schemas; roadmap V0.2 socle → V0.3 accounts/email → V0.4 i18n/UI → V0.5 Msaken migration → V0.6 GDPR compliance → V0.7 reference data → V0.8 profiles/kits → V1.0 matching.

Open questions sent to user: paid Render (SMTP ports likely blocked on free), women/Y-DNA requirement, signup mode at launch, domain name, haplogroup tree source/licence, Msaken inside YDNA confirmation.

**Why:** structural work must wait for explicit validation ([[explain-before-acting]]).
**How to apply:** do not start V0.2 until the user validates; then update ROADMAP/CHANGELOG/version at each step. Use only synthetic DNA data ([[charter-genetic-data]]).

Update 2026-12-06: V0.2.0 built (roles admin/dataadmin/user, admin page with ROADMAP/CHANGELOG/SMTP tabs, initials badge with version, profile, release script + pre-push version guard, IP fix). New **family tree** module requested (not developed): spec in docs/ROADMAP.md (patrilineal tree.person with father_id, Latin/Arabic names, 'Ma lignee' onboarding, admin validation queue, ergonomic admin editing, CSV/Excel bulk import id/prenom/nom/id_pere). Planned V0.4-V0.7 right after V0.3 accounts; later lots renumbered (i18n V0.8, Msaken V0.9, compliance V0.10, reference V0.11, kits V0.12, V1.0 matching).
