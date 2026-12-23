---
id: admin-phylogenie
title: Administration — Y-SNP phylogeny
audience: admin
page: admin ysnp
order: 31
keywords: phylogeny | yfull | import | download | json | current_tree | extract | haplogroup | update | new version | analyse | analyze | access | role | member | reader | contributor | danger zone | delete a tree | attached persons | samples | locked | gdpr | delete a branch | supprimer cette branche | update from yfull | compare | apply | branch address | reference tree | reference | ftdna or yfull | second recourse | approximate position
questions: How do I import a tree from YFull? | How do I update the tree with a new YFull version? | How do I delete a SNP tree? | How do I delete a branch? | Which tree is the reference, FTDNA or YFull?
---

## Import from YFull
Administration → **Phylogeny** → « Import a YFull tree »:
- tab **From YFull (direct)**: type the haplogroup (e.g. J-SK1382) → **1. Analyse**: the server downloads the current YFull tree (a few seconds) and shows what will change → **2. Import**;
- tab **JSON file**: an extract made with the tool `npm run yfull:extract`, or the full YFull file `current_tree.json` (then give the haplogroup to keep).

Only branches, SNPs and ages are kept, never samples.

## Update
**Controlled update (recommended)**: Administration → Phylogeny → **Update from YFull** on the tree's row, or the button of the same name on a branch card (only that branch and what is below it). You can also paste a branch address `yfull.com/tree/…` or type its name. **1. Compare with YFull** lists what would change: new branches and SNPs are ticked, changed ages and moves made by YFull are offered but not ticked. Tick what you want to keep, then **2. Apply**: a summary appears, confirm it. Nothing is deleted and nothing done by hand is changed; conflicting cases are only listed. Each change is written in the branch history with the YFull version, and the new version is recorded. The source is the **YFull open version published on GitHub** (its date is shown): the yfull.com website may show a newer version, offered here once YFull publishes it on GitHub, usually a few weeks later.

**Full re-import**: import again when YFull publishes a new version. The analysis shows new, moved and missing branches and changed ages. Your notes and manual additions are kept; a branch missing from the new version is flagged, not deleted. **Splits**, insertions and SNPs moved or added by hand are kept, even when YFull puts them elsewhere: your choices win and the analysis lists each case (« YFull puts X on B, kept on A »); branches deleted by hand are not created again (V0.8.108).

**Missing paragroups** (link on the tree's row): lists the branches with sub-branches but without their paragroup “*” (made before V0.7.9) and the paragroups added by hand left alone; **Repair** creates or removes them, with a line in each branch's history.

## Member access
**Member access** block: choose the member, the tree and the role (**Reader** or **Contributor**), then **Grant access**. The **Role** column changes the role later; **Remove** deletes the access. The role can also be chosen when validating a sign-up request.

## Delete a branch
On the branch card (tree page): **Delete**, only without sub-branches or attached persons, after typing **supprimer cette branche** (the French phrase, exactly). A branch from YFull comes back at the next import.

## Danger zone: delete a tree
At the bottom of the tab: choose the tree and type **exactly** the name of its root (e.g. J-SK1382) to enable **Delete this tree permanently**. Branches, SNPs, notes, manual additions and access are erased; the history is kept and the tree can be imported again. Export the database first.

## Persons attached to branches
Attaching persons to a branch means recording **genetic data** (GDPR art. 9): a member is private by default and becomes visible only with the date of his consent (see the help « members attached to branches »).

## JSON backup and restore
Each tree shows where it is read from (**Read from: database**) and the date of its **last JSON backup**. **💾 Download as JSON** saves the structure of the tree: branches, SNPs, dates, notes, manual additions, countries, sources and aliases. **Never** samples, kits, STR values or members (genetic data).

**Restore from a JSON file** shows a preview and the **overlap** with the existing trees, from the branch names: if the root of the file is already a branch of a tree (same file or a part of that tree), nothing needs restoring and the tree opens; if the file holds a smaller tree, it can be restored as a new tree, then the smaller one deleted (Danger zone) once its samples are moved. Creating a second tree with branches already stored needs a confirmation box. A free branch id is kept, otherwise a new number is given. The restore can be **undone** as long as no branch was changed and no sample or member was added.

## Reference tree
Administration → **Phylogeny** → « 🧭 Reference tree » chooses the preferred whole tree: **FTDNA** (default) or **YFull**. It is used to hang the haplogroups written in the kits on a branch (STR page, « 📍 Positions of the haplogroups »), to classify the sub-groups and to build the « Whole Y » predictor.

- **FTDNA first, otherwise YFull**: the FTDNA tree serves as the reference of a tree only if its FTDNA part was **scanned to the end** (scan finished from the tree's root or above). Otherwise the complete YFull tree is used, and the table of the card says so (« the preferred tree does not cover this root yet »).
- **Second recourse**: a haplogroup the reference tree does not know is looked up in the other whole tree, then placed at the nearest matching branch of the reference, from the names of its ancestors and their SNPs (**approximate position**).
- A tree set by hand in « 📍 Positions of the haplogroups » (chosen reference or « None ») keeps that choice.
- After a change, the positions are computed again automatically. For the prediction, rebuild « Whole Y » (Administration → STR prediction), put the new version in service, then publish again on the site. The change is written in the log of every tree.
