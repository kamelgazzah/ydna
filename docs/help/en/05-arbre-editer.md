---
id: arbre-editer
title: Family tree — editing (administrator)
audience: admin
page: tree
order: 13
keywords: edit | modify | add | child | brother | sister | father | mother | wife | husband | marriage | spouse | delete | remove | erase | move | change the father | order | before | after | deceased | hide | history | log | existing person | supprimer cette personne | journal | change log | log of changes | who changed | latest changes | recent changes | csv export
questions: How do I add a child? | How do I delete a person? | How do I change a person's father? | Who changed the family trees, and when?
---

## Where the buttons are
All editing buttons are on the **card** of the selected person: **Edit**, **+ Child**, **+ Brother / sister**, **+ Father**, **+ Mother**, **+ Wife** / **+ Husband**, **Father…**, **Mother…**, **Remove the father**, **Remove the mother**, **Delete**, **History**.

## Add a person
**+ Child** and **+ Brother / sister** create a card in the tree. For a wife, a husband or a parent: **New person** creates a card, **Existing person** reuses a person already known (search in all trees, by the first name then the father and the grandfather, in Arabic or Latin letters, e.g. « فاطمة بنت محمد بن حسن » or « Fatma Mohamed Hassen »; on a phone the card goes full screen and the results are listed under the field). A spouse or parent from another family joins no tree: they are shown beside their spouse.

The **+ Child**, **+ Brother / sister** and **New person** forms of a father propose the **family name** (Arabic and Latin) of the father, or of the child for a new father; otherwise the tree's name. The fields stay editable. For a new mother they are empty (another family).

On the card of a husband from elsewhere, **+ Child** creates a child shared with his wife in the tree: the child is shown under the mother.

## Edit a card
**Edit**: first names, family names, gender, years, notes. Leave « First name (Latin) » empty for automatic transliteration. A card edited by hand is no longer overwritten by imports.

**Family name handed down**: when you add or change the family name of a **man**, it goes to his children (sons and daughters), then to the children of his sons, generation by generation, as long as a card has no family name of its own. Before saving, the form tells how many cards will receive it; the box **Also update the family name of the children who already have one** replaces the other names too. With **Add to the tree « … »**, the person and those who receive the name join the tree of that name (created if missing); they stay in their other trees. A woman's family name is not handed down. Every card changed keeps it in its **History**.

**Spouses**: under the **Edit** form, the **Wife / Wives** / **Husband** section shows the spouses (with **Edit** for the marriage); **+ Wife** / **+ Husband** adds one, new or existing, without losing what is typed in the form.

## Father and mother
On the card of any person (in the tree or not), **+ Father** / **Father…** and **+ Mother** / **Mother…** add or change the parent; **Remove the father** / **Remove the mother** unlink them.
- In **Edit**, the **Father** block shows the current father (or « none: branch linked directly to the family name », for branches of one tree with no known link): **Choose in this tree** searches the tree first (their descendants are greyed out), **Create the father** creates him with the family name prefilled; a confirmation comes before saving.
- **Existing person**: search in **this tree** or **all trees** and among the persons outside any tree (men only for the father). Their descendants cannot be chosen (no loop).
- **New person**: first name in Arabic (required) and in Latin letters, years; for a person of the tree, the family name is the tree's.
- The person moves under the father **with all their descendants**. A father who was not in the tree joins it and becomes its **root**, attached directly to the family name; you can then add his own father, and go up generation by generation. If the father is also in another tree, the person is added there among his children.
- The mother can be any woman; if the person has a father, she becomes his wife if she is not already. **Among the father's wives** picks her in one click. A new mother joins no tree: she is shown beside her husband.
- Every change is written in the card's **History** (« Parent added », « Parent changed », « Parent removed »). Members propose these changes with **Suggest a change**.

## Order of brothers and sisters
**↑ Before / ↓ After** on a child's card changes their place among their brothers and sisters (also for children shown under their mother).

## Delete a person
Only a person **without children**. **Delete** opens a box: the **Delete permanently** button is enabled only after typing **supprimer cette personne** (the French phrase, exactly). The card's content stays in the log. Removing a marriage or a parent keeps the person left alone, unless you type the same phrase.

## Death, hiding, history
- **Deceased + ancestors** marks the person and all their ancestors as deceased.
- **Hide this person from members**: for a person who objects to appearing (GDPR).
- **History**: every change to the card, with its author and date.
- **Proposals** (Administration → Proposals, and the bell): changes suggested by members and by visitors of public links. Each card shows the person, the author (and their e-mail without an account), before / after and the source. **Approve** applies the change like a normal edit (history included); **Edit, then approve** lets you correct first (the first name in Arabic is required for an addition); **Ask for details** sends a question to the author; **Refuse**. A warning shows if the card changed since it was sent. A deletion still asks you to type « supprimer cette personne ».

## Family tree of a spouse
When you add a wife or a husband (**New person**) and write the family name, the box **Add to the “…” tree (created if it does not exist)** is checked by default: the person enters the tree of that family name, as a root, and the tree is created if it does not exist yet. The same box appears in **Edit** for a person who is in no tree. In **Existing person**, **This tree | All trees** chooses where to search; each result shows its tree.

## Persons outside any tree (administration)
**Administration → Trees → Persons outside any tree** lists the wives, husbands, mothers and fathers added from a card and attached to no tree, with their link (“Wife of …”, “Mother of …”), the creation date and its author. They are grouped by family name: **Join the “…” tree** when a tree of that name exists, **Create the “…” tree and add**, for the whole group or one person, or **Other tree…** to choose by hand. Without a family name, write it in place. Each tree matches a family name (Arabic and Latin), editable with ✎ in the list of trees. A new tree is visible to members only once access is granted.

Each person outside any tree also shows their **father** and **mother** (linked when they are linked, otherwise the name typed, marked ✎) and, when there are some, **possible attachments** found in the trees of the same family name (the name of the tree counts when the card has none): **Same person?** — same first name and same father's first name: maybe a person entered twice; **Their father?** — a person whose first name is the father's name typed on the card. These are only leads, to check by opening the card in the tree: nothing is linked automatically.

## Import a list of persons (administration)
To add a list of persons at once (a register, a family list, a spreadsheet saved as CSV): **Administration → Trees → Import a list of persons**, then **Choose a file**. Formats: **CSV** (separator semicolon, comma or tab, first row = column titles; UTF-8 preferably, old Arabic Windows files are read too) or **JSON** (a list of objects). 5,000 rows at most per import. SmartDNA guesses the meaning of each column from its title; correct it if needed: **First name**, **Father's first name**, **Grandfather's first name**, **Family name**, **Sex** (M/man, F/woman, ذكر/أنثى…), **Year of birth**, **Year of death** (« vers 1890 » gives 1890), **Town / village**, **Notes**, **Other (kept in the notes)** or **Ignore**. Only the first name is required; a value in Arabic letters goes to the Arabic field, the others to the Latin field; father and grandfather make the lineage (« Hilel ben Mohamed ben Ali »).

**Check** shows what will be done, without saving anything: rows to import, rows with errors (first name missing, sex or year not recognised), persons **already there** (same first name, same father's first name and same family name) or duplicated in the file, and towns found in the places of the Library (📍). By default, persons already there and duplicates are not imported. **Import** creates the persons with the status « unknown » (hidden from members); they enter no tree and appear in **Persons outside any tree**, which can be filtered by import. There, **✎ Edit** corrects first names, lineage, family name, sex, years, town (chosen in the Library or kept as written) and notes; then **Join the tree**, **Create the tree** or **Other tree…** as for spouses. **Previous imports** lists each import (file, date, author, persons, how many are already in a tree); **Undo the import** deletes its persons still outside any tree, without spouse or child and not edited by hand — the others are kept.

## Rename or delete a tree, move a person to another tree (administration)
In **Administration → Trees**, **✎** lets you change the family name of a tree (Arabic and Latin) and also its **identifier**, i.e. what appears in the address (`?f=…`): lowercase letters without accents, digits and dashes. The former identifier keeps working: bookmarks, links already sent, saved views and shared links lead to the same tree under its new name. **Delete** first shows what will be affected: the persons are never deleted (those in no other tree move to « Persons outside any tree »), but the members' access to this tree, its views, shared links, proposals and the links of stories to it go away; you type the identifier of the tree again to confirm. On a person's card, **Trees…** lists their trees: **Remove** takes them out of a tree (they stay in the database), **Add to this tree** puts them in another one as well, **Move to this tree** moves them from the tree shown to another; with **With their descendants (and their spouses)**, their children, grandchildren… of that tree and their spouses follow. Each operation is written in the log (type « Trees »).

**➕ New tree** creates an empty tree: Arabic name, Latin name (proposed from the Arabic name, can be changed) and identifier (proposed from the Latin name, can be changed). A tree of the same name prevents the creation (it is offered instead); a close name (possible typing error) is only pointed out. The tree appears with 0 persons; persons are then added from the tree or from **Population**. The creation is written in the log (« Tree created »).

## Town or village and tribe of a tree (admin)
The same family name can be carried by unrelated families, in two different towns, or in the same town by two tribes (ksar, ‘arch…). In **Administration → Trees**, each tree therefore has a **Town / village** column and a **Tribe** column. With ✎, search the town or village among the places of the Library and the tribe among its tribes; if they are not there yet, **＋ Add “…” to the Library** creates them without leaving the form. ✕ clears the choice. If another tree already has the same name, in the same place and the same tribe, SmartDNA says so before saving: it is usually the same family. The place and the tribe are shown under the title of the tree (a click opens their card), in the list of trees and in the choice of the tree when signing up.

## Trees log: recent changes, who and when
To see who changed the family tree and when, or the recent changes of the families: the **🕘 Log** button (tree toolbar, admin only) gathers the changes of every family, newest first: date, author, action, person (first name and father) and detail (before → after). Filters on one row: period (30 days by default, 7 days, 12 months, all or dates), author, type (additions, edits, deletions, marriages, parents, imports), family and a search on a name in Arabic or Latin script; **Load more** shows the next 50, **Export CSV** saves the filtered list. A click on a person closes the log and opens their card (in their family if needed); a deleted person is struck through, their name stays readable.

## JSON backup and restore (administration)
In **Administration → Trees**, each tree shows where it is read from (**Read from: database**) and the date of its **last JSON backup**. **💾 Download as JSON** saves the tree on your computer: persons, parents, marriages, spouses from other trees and former names of the tree; no accounts, access, history or proposals. This file holds real persons, living ones included: keep it in a safe place and do not publish it.

**Restore from a JSON file** first shows a preview: number of persons, those already stored (reused as they are, never changed), those created again with their id (empty database: links and addresses stay valid) and those given a new id. The preview also looks for **overlap** with the existing trees and always offers a solution:
- the file is **the same** as a tree or **a part** of it: nothing to restore, the tree opens;
- the file **holds all** of a smaller tree: **complete** that tree with the persons it lacks;
- partly shared: complete the closest tree, or restore as a new tree.
Creating a second tree with persons already stored needs a confirmation box. Probable duplicates under another id (same first name, father's first name and family name) are reported. Each restore can be **undone** as long as nothing was changed since.
