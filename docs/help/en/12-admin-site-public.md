---
id: admin-site-public
title: Administration — public site
audience: admin
page: admin
order: 32
keywords: public site | static site | github pages | dna | links | resources | j-l192 | add a link | entry | section | article | medium | publish | publication | preview | hide | archive | duplicate | dead link | check links | what's new | translation | languages | token | github_dna_token | search | site search | search engine | magnifier | index | indexing | search index | github action | google | seo | search console | sitemap
questions: How do I add a link to the public site? | How do I publish the changes of the public site? | How do I remove a link from the public site? | How does the public site search work? | Why does the site search not find a recent addition? | How is the site indexed by Google? | How do I import the new pages of the dna repository?
---

## Add an entry
Administration → **Public site** → **+ Add an entry**: choose the **section**, paste the **address** (SmartDNA tells you if it is already in the site), write the **title in French** (required). Other languages are optional (**Other languages**): a language left empty shows the French text. **Language of the linked content** gives the language of the target page (EN, AR…). For an article card (section « My articles »), also add the tag and the summary and choose an icon. The date added is today: the entry appears in **What's new** on the site for 60 days.

**« Stories » page**: it takes no entries (no section, no « + Add an entry » button). It shows the stories of the **Library**: write or open the story in Library → Stories, publish it, tick under the story « 🌐 Show this story on the public site (« Stories » page) », then **1. Preview the publication** and **2. Publish**. The « Stories » tab tells how many stories are marked for the public site and opens Library → Stories.

## Edit, move, hide, archive
**Edit** opens the entry; changing its **section** moves it. The **status** is changed directly in the list: **Published** (visible on the site), **Hidden** (kept but invisible), **Archived** (removed, kept for the history). Nothing is deleted. **History** shows each change, its date and its author. The search and the filters (section, status) help to find an entry.

## Check the links
**Check the links** tries to open each published link. « link not found »: the page no longer exists (404); « to check »: the site does not answer or refuses automatic checks (Facebook, for example) — open it by hand. The filter **Links to check** groups them.

## Publish
Changes are visible on the site only after publication. **1. Preview the publication** lists the files that will change (the pages of the 5 languages and `content/site.json`). Tick the confirmation then **2. Publish**: SmartDNA updates the **dna** repository on GitHub (one commit), and GitHub Pages updates the site in about a minute. If a page was edited by hand in the repository since the last publication, SmartDNA says so and asks for a confirmation before replacing that part. Only the area of the links is managed here: the header, the menu and the footer do not change. The search of the public site updates itself a few minutes after the publication. The articles and stories the admin marked « public site » in the **Library** are added at each publication (« Scientific articles » page and « Stories » page): the preview says how many.

## Getting started
The first time, **Import the current content of the site** loads the links already published (file `content/site.json` of the dna repository); this is done only once. When new pages are added to the repository (for example « DNA testing companies »), **New pages in the repository?** lists them and **Import these pages** adds them without touching the others. Each page has its tab above the list of entries. To publish, the server needs a GitHub token **GITHUB_DNA_TOKEN** limited to the dna repository (« Contents: read and write »), placed in the environment variables of Render; it expires after one year at most and is renewed the same way.

## Search and indexing
**For visitors**: the **magnifier** at the top of every page (or the “/” and Ctrl+K keys) opens the site search. Results are ranked by relevance and grouped by page, matched words are highlighted, and a click leads to the exact spot in the page or to the cited site. It accepts incomplete words (“yfu” finds YFull), typos (“gedmach” finds GEDmatch), accents and Arabic letter forms, and searches the other languages when there are few results. No AI and no server: everything happens in the browser, nothing is sent.

**Indexing**: the search relies on an **index**, one file per language summarising every section and entry of the pages. It is rebuilt **automatically** by a GitHub task (a **GitHub Action** named **Search index**) whenever the pages change, including after every SmartDNA **Publish**; allow a few minutes. Nothing to do in SmartDNA.

**If a new entry is not found**: wait 5 minutes and reload the page. Otherwise open the [Search index task page](https://github.com/kamelgazzah/dna/actions/workflows/search-index.yml) on GitHub, then **Run workflow** to run it again; details (log, troubleshooting, permissions) are in the technical manual.

**Google**: being found on Google is a different indexing, done by Google itself. The site is declared there (Google Search Console) with its `sitemap.xml`; to speed up a new page, use **URL inspection** → **Request indexing** in Search Console.

## Connection of the site to SmartDNA
The **Connection of the site to SmartDNA** block (at the top of this page) gives the **address of the API** the public site uses for visits, the **number of views** shown under the site name, and soon comments and reactions. **Save**, then tick the box and **Publish the connection**: the site’s `site-config.json` file is updated (one commit). **New host**: enter the new address and publish, nothing else to change in the site. **Other allowed sites**: addresses of sites (besides the server’s own list) allowed to call the API, for example a future domain name of the site.

## Comments and reactions
At the bottom of every page of the public site: **share buttons** (Facebook, X, WhatsApp, LinkedIn, Telegram, e-mail, copy the link; on mobile, the phone’s own share), **reactions** (👍 ❤️ 😮 😂 👏 🧬) and **comments**. Each article or link card also has its share button. Comments appear **at once, without prior moderation**; one thread per page for the 5 languages. The **Comments and reactions** block (at the top of this page) turns them on or off, sets the emojis and the number of **reports** after which a comment is hidden automatically, and lets you **hide**, **show**, **delete** a comment or **block the address** of its author (a fingerprint, never the address itself). Automatic protections: a trap field against robots, at most 5 comments per 10 minutes per connection, at most 2 links per message.

**Facebook group**: Facebook cannot open its share window directly on a group. Enter the address of your group (`https://www.facebook.com/groups/…`) in the **Facebook group** field of the **Comments and reactions** block, then **Save**: a **Share in the Facebook group** button (Facebook logo with a small « group » badge) appears next to the Facebook button on every page. It copies the link of the page and opens the group: just paste it into a new post. Empty field: no button. The usual Facebook button stays; its window also lets you pick « Share to a group » in the menu at the top.

**Visitors' questions**: at the top of each page (home page included), the **❓ A question?** button opens the form in **Question** mode ("Got a question? We're here to answer"). A question is public, with no visitor e-mail; it shows the *Awaiting an answer* badge. Each new question is e-mailed to you (when sending is set up in Administration → E-mail). In the **Comments and reactions** block, the **Unanswered questions** filter and the ❓ counter gather them; **Answer officially** publishes the answer under the question as "Answer from Kamel El Gazzah" (name adjustable) with the *Answered* badge; the answer can be edited or removed. The **Visitors' questions** box turns the feature on or off.

**Published charts**: the `/g/…` pages published from Administration → Population have their own comments, reactions and **suggestions** (“A forgotten family, a grouping to review?”). The **Suggestions (published charts)** filter gathers them, **Unanswered questions and suggestions** shows those awaiting an official answer; the 📊 link opens the chart.

## Site messages
The **Administration → Site messages** tab receives the messages visitors send **with their e-mail address** for a private answer: **Question**, **Topic suggestion**, **Correction**, **Missing place or village**, **Family story**. Each new message shows in the bell, with a counter on the tab, and by e-mail if you wish. Filters **New**, **Answered**, **Filed**, **Spam**, **In the FAQ**, **All**, by type, and search. **Reply**: **Save and send by e-mail** (the answer goes out in the visitor’s language, with their message quoted; they can reply to the e-mail), or **Open in my mailbox** when sending is not set up. **Publish in the FAQ**: rephrase the question without name or personal detail; only that text is published, in one language or all. Also: internal **Note**, **File**, **Spam**, **Block the address** (as for comments), **Erase the address**, **Delete**. Visitors’ addresses and names are **erased automatically after 12 months** (the message stays); spam after 30 days. **Searches without result**: what visitors searched for without finding anything, counted without keeping anything about them, to know which articles to write. **Settings**: messages open or not, types offered, e-mail alert, search counting.
