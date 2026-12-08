---
id: admin-site-public
title: Administration — public site
audience: admin
page: admin
order: 32
keywords: public site | static site | github pages | dna | links | resources | j-l192 | add a link | entry | section | article | medium | publish | publication | preview | hide | archive | duplicate | dead link | check links | what's new | translation | languages | token | github_dna_token
questions: How do I add a link to the public site? | How do I publish the changes of the public site? | How do I remove a link from the public site?
---

## Add an entry
Administration → **Public site** → **+ Add an entry**: choose the **section**, paste the **address** (SmartDNA tells you if it is already in the site), write the **title in French** (required). Other languages are optional (**Other languages**): a language left empty shows the French text. **Language of the linked content** gives the language of the target page (EN, AR…). For an article card (section « My articles »), also add the tag and the summary and choose an icon. The date added is today: the entry appears in **What's new** on the site for 60 days.

## Edit, move, hide, archive
**Edit** opens the entry; changing its **section** moves it. The **status** is changed directly in the list: **Published** (visible on the site), **Hidden** (kept but invisible), **Archived** (removed, kept for the history). Nothing is deleted. **History** shows each change, its date and its author. The search and the filters (section, status) help to find an entry.

## Check the links
**Check the links** tries to open each published link. « link not found »: the page no longer exists (404); « to check »: the site does not answer or refuses automatic checks (Facebook, for example) — open it by hand. The filter **Links to check** groups them.

## Publish
Changes are visible on the site only after publication. **1. Preview the publication** lists the files that will change (the pages of the 5 languages and `content/site.json`). Tick the confirmation then **2. Publish**: SmartDNA updates the **dna** repository on GitHub (one commit), and GitHub Pages updates the site in about a minute. If a page was edited by hand in the repository since the last publication, SmartDNA says so and asks for a confirmation before replacing that part. Only the area of the links is managed here: the header, the menu and the footer do not change. The search of the public site updates itself a few minutes after the publication.

## Getting started
The first time, **Import the current content of the site** loads the links already published (file `content/site.json` of the dna repository); this is done only once. When new pages are added to the repository (for example « DNA testing companies »), **New pages in the repository?** lists them and **Import these pages** adds them without touching the others. Each page has its tab above the list of entries. To publish, the server needs a GitHub token **GITHUB_DNA_TOKEN** limited to the dna repository (« Contents: read and write »), placed in the environment variables of Render; it expires after one year at most and is renewed the same way.
