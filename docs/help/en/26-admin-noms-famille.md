---
id: admin-surnames
title: Administration — family names of Msaken
audience: admin
page: admin
order: 37
keywords: family name | family names | surname | surnames | lakab | laqab | card | cards | qsar | qsour | ksar | writing | spelling | associated names | wider family | notable people | famous | wikipedia | link | links | frequency | estimated number | reference population | publish | publication | public site | public page
questions: How do I create the card of a family name? | How do I publish the family names on the site? | How is the estimated number computed? | How do I add a qsar? | Why does a card not appear on the site? | Can a card be deleted?
---

## The principle
Administration → **Family names** manages the cards of the public page “Family names of Msaken” (`surnames_<lang>.html`, 5 languages). A card holds: the name in Arabic and in Latin letters, the **qsar** (optional, chosen from a fixed list), the possible **writings**, the **associated names**, a presentation, **notable people**, **links** (Wikipedia…) and the **estimated number** and **frequency** of the name in Msaken.

The site asks nothing from SmartDNA: validated cards are **published** as static files and the search runs in the visitor’s browser. Nothing appears online before “Publish”.

## Creating a card
- **Suggest from the population**: the 100 most frequent names of the city of Msaken in the population list (Administration → Population), with their number and wider family. “Create the card” fills a draft: name in Arabic and in Latin letters, writings found in the list.
- **+ New card**: a name typed by hand.

In the card:
- **Writings**: one per line, in Arabic and in Latin letters (“Ouertani”, “Wertani”…). The search of the site recognises all of them, and also tolerates small spelling differences. The Arabic writings are also used to count the name in the population list.
- **Associated names**: same wider family, branch, other form of the name. A link set on one side shows on both sides. The names of the same wider family in the population are suggested.
- **Notable people**: **public** figures only, with a source; never a private person.
- **Links**: http or https only.
- **Internal note**: never published.

## The qsours
“List of the qsours”: the fixed list of the qsours of Msaken (name in Arabic, in Latin letters, order). A qsar used by a card cannot be deleted; renamed, it is published again with the cards.

## The numbers published
They are computed from the population list, **city of Msaken** (perimeter set in Population):
- **estimated number** = persons of the name in the city × reference population ÷ persons of the city in the list; without a reference population, the number in the list;
- **frequency** = share of the persons of the city, in ‰, only from 20 persons.

They are published **rounded**: “fewer than 20”, then to the ten up to 1,000, then to two digits. The reference population, its year and the source shown are set in “Numbers published”. A card can also be given a number or a frequency typed by hand. No person of the list is published.

## Validating and publishing
A card is a **draft**, **validated** or **hidden**. Only validated cards are published.
1. **1. Preview of the publication**: the files that change (`surnames/index.json`, `surnames/cards-00.json` to `cards-15.json`, `js/surnames-core.js`).
2. **2. Publish on the site**: a single commit on the repository of the site; the site is online a few minutes later.

The address of a card (`surnames_en.html#n=…`) no longer changes once published, so that shared links stay valid. A published card is not deleted: hide it, it leaves the site at the next publication. A draft never published can be deleted.

## How the publication works (technical)
From the click in SmartDNA to the card read by a visitor, seven steps:

1. **Entry** — each “Save” sends the card to the SmartDNA API (`PUT /api/admin/surnames/:id`, administrators only), which checks it (Arabic letters for the Arabic name, http/https links, lengths) and writes it in the PostgreSQL database of SmartDNA: tables `site.surname` (the card), `site.qsar` (the qsours), `site.surname_setting` (reference population, source). The Arabic writings, reduced to their search form, become the **keys** of the name in the population list (`pop.person.family_key`). Nothing goes to the site yet.
2. **Validation** — “Validate” gives the card the status `validated`. Any validated card changed after the last publication shows “Changes not published”.
3. **Preview** — “1. Preview of the publication” (`POST /api/admin/surnames/publish`, `commit: false`) builds the files of the site in memory, on the server, from the **validated cards only**:
   - the numbers: persons of each key in the city of Msaken (imadas of the perimeter “City of Msaken”), estimate, frequency, then **rounding** — only these rounded numbers go out, never a person nor an exact count;
   - the associated names made mutual, the qsours, the source;
   - the **search keys** of each name (all its writings, Arabic and Latin, reduced by `shared/surnames.js`);
   - `surnames/index.json` (the list of the names and their keys, a few dozen bytes per name), `surnames/cards-00.json` to `cards-15.json` (the cards, spread over 16 files by their number, so that the visitor loads only a small file), `js/surnames-core.js` (copy of `shared/surnames.js`, the search).
   The server then reads the same files in the GitHub repository of the site and shows those that **change**. The internal note, the drafts and the hidden cards are never written.
4. **Publication** — “2. Publish on the site” (`commit: true`) writes the files that change through the GitHub API, with the token `GITHUB_DNA_TOKEN` (token limited to the repository of the site, “Contents” read and write, kept in the environment of the server): **a single commit** “Family names of Msaken (SmartDNA): N names” on top of the latest version of the branch, without forcing — if the repository changed between the preview and the publication, the publication is refused: preview again. If nothing changed, nothing is written. The publication is noted (`site.surname_publish`, change log) and each published card gets its date of first publication (its address no longer changes).
5. **Going online** — the commit starts the GitHub action of the site (`search-index.yml`), which builds the search index of the site again and deploys GitHub Pages: the card is online **a few minutes** later. In the local copy of the repository of the site, run `git pull`.
6. **Reading by the visitor** — the page `surnames_<lang>.html` (fixed file, generated once by `tools/gen_surnames.py`) loads `js/surnames-page.js`, which reads `surnames/index.json` (checked again at each visit) and searches **in the browser** with `js/surnames-core.js`; opening a card (`#n=<name>`) loads its file `cards-NN.json`. The site never asks SmartDNA to show a card: it works even when SmartDNA is stopped. Only a search without result (text and language, anonymous count) and the messages “Suggest this name” / “Suggest a correction” go to SmartDNA.
7. **Tests** — on a test computer, the variable `SITE_LOCAL_DIR` replaces GitHub with a local folder (never in production).

## The public page
The visitor types a name in Arabic or in Latin letters; results show while typing, Enter opens the first one. All the names can also be browsed, by qsar. A name not found offers “Suggest this name”, a card “Suggest a correction”: these messages arrive in Administration → Site messages. Searches without result are counted anonymously (Site messages → Searches without result).

## Genetic data and pages per name
**Genetic data (V0.9.6)**: the section **Genetic data (Y-DNA)** of a card lists the members of the Y-SNP trees whose family name (the member’s, or that of the person of the family tree linked to him) matches **exactly** one of the writings of the card, and who are marked **« public » with a consent date** (Phylogeny → Members). The other members of that name are only counted (« without consent to publication »). The administrator can **set aside** a tester (box « Set aside », then Save), for example a namesake of another origin.

Nothing is published while the box **Genetic data publishable** is not ticked. Then, at the publication:
- each tester goes to the most precise branch of his lineage, below his major haplogroup (J2, E1b…), shared by at least **3 testers**; a lineage is published only from 3 testers on, with their exact number;
- the **modal haplotype** of a lineage (the most frequent value of each marker) is published only from **5 testers** on, and only for the markers known for at least 5 of them; a tied marker is not published;
- the testers of smaller lineages are neither named nor counted: the card only says that other lineages exist;
- no kit code, no tester’s name, no value of one tester is published. The branches of the J2 tree and of the whole tree are compared through their link to the reference tree.

The preview of the section shows what would be published **at the last save**.

**Pages per name**: at each publication, SmartDNA makes one page per name and language, `noms/<address>_<language>.html` (for example `noms/gazzah_en.html`), from the « Family names » page of the site (same header, menu and footer): title, description and share tags of the name, the card written in the page (readable by search engines without a script), a link to the search of the names. The sitemap of these pages, `noms/sitemap.xml`, is declared in `robots.txt`. The preview gives the number of pages and those that change (compared by hash, without reading them one by one); the pages of hidden names are removed. Do not edit these pages by hand: they are made again at each publication. The card of the search page is written by `js/surnames-card.js` (copy of `shared/surnameCard.js`), the same code as the pages per name.
