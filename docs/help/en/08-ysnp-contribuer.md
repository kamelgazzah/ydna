---
id: ysnp-contribuer
title: Y-SNP phylogeny — contributing (contributor)
audience: contributor
page: ysnp
order: 22
keywords: contributor | reader | role | edit | modify | add | sub-branch | branch | new branch | move | snp | add a snp | remove | notes | history | import | re-import | manual | delete | split | split off | divide | new node | subgroup | subclade | undo this split | comment | insert | insertion | parent branch | new parent branch | intermediate branch | sisters | siblings | undo this insertion | add a country | remove a country | country source | journal | change log | log of changes | who changed | latest changes | recent changes | csv export | rename | new name | former name | keep its name | undo | revert | ↶ undo | go back | previous state | compare | compare with a list | snp list | missing snps | extra snps | agreement | make agree
questions: How do I add a sub-branch? | How do I add or remove SNPs on a branch? | Why can't I delete a branch? | How do I split a branch by creating a sub-branch with some of its SNPs? | How do I insert a parent branch between a branch and its parent? | How do I move a branch under another one? | How do I add a country to a branch? | Who changed the Y-SNP tree, and when?
---

## Reader or contributor
The administrator gives each account a role per Y-SNP tree: a **Reader** views, a **Contributor** can also edit. The contributor sees the **Editing (contributor)** block at the bottom of a branch's card. All their changes are recorded under their name in the **History**.

## Add a sub-branch
**+ Sub-branch**: name (e.g. J-FT123456), SNPs separated by commas (aliases after « / », e.g. FT123456/Y98765), optional ages in years before present, notes. A name or SNP already in the tree is refused. The branch is marked « added by hand ».

**Automatic paragroup**: when a branch gets its first sub-branch (new sub-branch, move, split, insertion), its paragroup “*” is created with it (e.g. J-FGC32618 → J-FGC32618*, samples of J-FGC32618 in none of its sub-branches); its ages follow the branch's TMRCA. It is removed when the branch has no sub-branch any more; a paragroup from YFull is never touched.

## Edit or move
- **Edit**: name and ages of a branch added by hand. A branch from YFull keeps its name and ages.
- **Move**: search for the new parent branch. A branch cannot go under itself or one of its sub-branches; the root does not move. A YFull branch that was moved stays in its new place at later imports (« Give its position back to the source at the next import » undoes it).

## Add or remove SNPs
**+ Add SNPs** on any branch. SNPs added by hand are marked « manual » and are removed with ✕; YFull's cannot be removed.

Before adding, each SNP is looked for in the whole tree (name and aliases; case, spaces and hyphens ignored): **new** → added; **already on this branch** → left out; **already on another branch** → nothing is done without your choice, SNP by SNP: **Move here** (it leaves the other branch, which must keep at least one SNP) or **↻ Recurrent** (the same mutation appeared in another lineage: it stays on its branch and is added here too, in the « Recurrent SNPs » block of the card; its own branch shows « ↻ also on … »). Then **Confirm the addition** (comment optional). The operation is logged in the journal and undone with **↶ Undo**; a recurrent SNP is removed with ✕ (also undoable).

**⇄ Compare with a list**: paste the SNP list of a source (article, YFull, FTDNA…), separated by commas, semicolons or spaces (aliases after /), then **Compare**. Case is ignored and a SNP is recognised by its name or an alias. The result gives the SNPs **in common**, those **missing from the branch** and those **extra in the branch** (not in the list). Tick what to change: a SNP unknown to the tree is **added** (ticked by default); a SNP already on another branch can be **moved here** (not ticked by default; a YFull SNP moved stays moved after later imports, and the branch it leaves must keep at least one SNP); an extra SNP added by hand can be **removed** (a YFull SNP cannot be removed). The SNP that gives a branch its name is flagged. A comment is required (where the list comes from), then **Apply**: everything is done in one operation, logged in the journal (« SNPs made to agree with a list ») and undone with **↶ Undo**.

## Split a branch (create a sub-branch with some of its SNPs)
**⑂ Split off a sub-branch** (on a branch with at least 2 SNPs) creates a new branch directly below, in 5 steps:
1. tick the **SNPs** that move to the new sub-branch, or paste their list (separated by , or ; — aliases accepted) then **Tick these SNPs** — the branch keeps at least one;
2. optional: tick the **sub-branches** that move under it;
3. choose the SNP that gives the **name** (the branch's prefix + the SNP, e.g. J-FT389519; a name already taken is greyed out);
4. check the proposed **ages** (see below);
5. write a required **comment** (why, which source), check the summary, then **Create**.

The split is recorded, dated and signed, in the **History** of both branches. YFull imports keep it, even when YFull later puts one of these SNPs elsewhere: your choice wins (V0.8.108). On the new branch, **Undo this split** (with a comment) puts the SNPs and sub-branches back and deletes the branch.

## Insert a parent branch (between a branch and its parent)
Example: J-B1 is under J-B0; you want a new branch between them that takes some of J-B1's SNPs. On the card of J-B1, **⤒ Insert a parent branch** (a branch that is neither the root nor a paragroup, with at least 2 SNPs), in 5 steps:
1. tick the **SNPs** of J-B1 that move to the new branch, or paste their list (separated by , or ;) — J-B1 keeps at least one;
2. optional: tick **sister branches** (other sub-branches of J-B0) that also move under the new branch;
3. choose the SNP that gives the **name** (a name already taken is greyed out);
4. check the proposed **ages**;
5. write a required **comment**, check the summary (J-B0 → new branch → J-B1 and the chosen sisters), then **Insert**.

The insertion is recorded, dated and signed, in the **History** of the new branch, of J-B0, of J-B1 and of each moved sister. YFull imports keep it, as for a split. On the new branch, **Undo this insertion** (with a comment) gives its SNPs back to J-B1, puts its sub-branches back under J-B0 and deletes it; this is refused if J-B1 is no longer under it.

**Keep or change the name of J-B1**: at step 3, also choose what happens to the original branch: it **keeps its name**, or it takes the name of one of the SNPs it keeps. If the SNP that gives J-B1 its name moves to the new branch, the new branch may take that name and J-B1 must then be renamed. The former name stays known: searching for it finds the branch (“formerly …”), the card shows “Name in the source (YFull)”, and YFull imports and updates still recognise it under that name (nothing is created again). **Undo this insertion** gives the former name back.

**Proposed ages** (split and insertion): YFull dates a branch by the SNPs gathered between its formation and its TMRCA, at a rate assumed regular. Taking k of n SNPs therefore cuts that duration in the same proportion. Insertion: the new branch forms when J-B1 formed, and its TMRCA ≈ formation of J-B1 − k/n × (formation − TMRCA of J-B1). Example: J-B1 formed 5,900 years ago, TMRCA 1,600 years, 53 SNPs, 2 taken → TMRCA ≈ 5,750 years. Split: the new sub-branch forms after the SNPs the branch keeps and keeps its TMRCA. Values rounded to 50 years, with min and max, editable; a warning flags an impossible age (TMRCA more recent than a branch placed under it…). The ages that logically change are listed: a YFull branch keeps YFull's (YFull restores them); a branch added by hand is updated if the box stays ticked, and the undo gives its previous ages back.

**New SNPs (V0.8.107)**: in « ⑂ Create a sub-branch » as in « ⤒ Insert a parent branch », the SNP step also takes SNPs typed by hand (field under the boxes, aliases after /), then **Check these SNPs**: a SNP unknown to the tree is **new** and will be added to the new branch; a SNP already on the chosen branch is ticked; a SNP of another branch asks for **Move here** or **↻ Recurrent**. The boxes become optional: a branch with a single SNP (or none) can get a sub-branch or a parent branch with its own new SNP, and that SNP may give it its name (marked « typed »). Undoing the split or the insertion removes the new SNPs and gives the SNPs taken elsewhere back to their branch.

## Notes
**Add notes** / **Edit notes** on the card: sources, remarks, history of the branch.

## What stays with the administrator
**Deleting** a branch, the YFull import, deleting a tree and managing access. At a YFull re-import your changes always win (V0.8.108): a SNP added or moved by hand stays where you put it, even when YFull publishes it elsewhere; a branch made by hand that YFull later publishes keeps its position, SNPs and ages (only empty ages are filled); a YFull branch deleted by hand is remembered and no longer created again (neither by the import nor by « Update from YFull »), and its possible new sub-branches hang on the branch above. **↶ Undo** the deletion in the journal to get it back at the next import.

## Countries of a branch
On the card, **Country** block → **+ Country**: type the first letters (accents and case ignored, ISO code accepted), ↑ ↓ then Enter; the field stays open to add several, a country already assigned is greyed with ✓. **Published source** (optional): article, project, website, recorded with each country added. ✕ removes a country. Each addition or removal is in the **History**. Enter only countries taken from published sources, never a country known from a single identifiable tester. The countries of a branch are kept by YFull imports; undoing a split or an insertion moves them to the parent branch.

## Tree log: who changed what and when
To see who changed the Y-SNP tree and when, or the recent changes: the **🕘 Log** button (tree toolbar, admin and contributors) opens every change made to the tree, newest first: date, author, action, branch and detail (before → after). An operation that touches several branches (insertion, split, YFull update) fits on one line: **▸ N changes** unfolds it. Filters on one row: period (30 days by default, 7 days, 12 months, all or dates), author, type of action and a search on a branch or SNP; the counter gives the number of operations, **Load more** shows the next 50. A click on a branch closes the log and opens its card; a deleted branch is struck through. Contributors see the authors' names, never their e-mail. The admin can **Export CSV** (with the filters) and also opens the log from Administration → Phylogeny.

**↶ Undo a change**: on each line of the log, **↶ Undo** (comment required) brings the tree back to its state before that change: branch added (removed), branch edited or moved (put back), SNPs added (removed) or removed (put back), notes, countries, branch added by hand then deleted (recreated with its number, SNPs, ages, notes and countries), split and insertion (like the buttons of the card, original name included). The undo is refused, with the reason, when a later change depends on it (e.g. a sub-branch added under the branch to remove): undo the later one first. The undone line is labelled **undone** and the undo itself is logged (type “Undos”). A deleted branch that came from YFull is not recreated here: it comes back with the next import.
