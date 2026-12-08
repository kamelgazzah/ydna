---
id: ysnp-contribuer
title: Y-SNP phylogeny — contributing (contributor)
audience: contributor
page: ysnp
order: 22
keywords: contributor | reader | role | edit | modify | add | sub-branch | branch | new branch | move | snp | add a snp | remove | notes | history | import | re-import | manual | delete | split | split off | divide | new node | subgroup | subclade | undo this split | comment
questions: How do I add a sub-branch? | How do I add a SNP to a branch? | Why can't I delete a branch? | How do I split a branch by creating a sub-branch with some of its SNPs?
---

## Reader or contributor
The administrator gives each account a role per Y-SNP tree: a **Reader** views, a **Contributor** can also edit. The contributor sees the **Editing (contributor)** block at the bottom of a branch's card. All their changes are recorded under their name in the **History**.

## Add a sub-branch
**+ Sub-branch**: name (e.g. J-FT123456), SNPs separated by commas (aliases after « / », e.g. FT123456/Y98765), optional ages in years before present, notes. A name or SNP already in the tree is refused. The branch is marked « added by hand ».

## Edit or move
- **Edit**: name and ages of a branch added by hand. A branch from YFull keeps its name and ages.
- **Move**: search for the new parent branch. A branch cannot go under itself or one of its sub-branches; the root does not move. A YFull branch that was moved stays in its new place at later imports (« Give its position back to the source at the next import » undoes it).

## Add or remove SNPs
**+ Add SNPs** on any branch. SNPs added by hand are marked « manual » and are removed with ✕; YFull's cannot be removed.

## Split a branch (create a sub-branch with some of its SNPs)
**⑂ Split off a sub-branch** (on a branch with at least 2 SNPs) creates a new branch directly below, in 4 steps:
1. tick the **SNPs** that move to the new sub-branch — the branch keeps at least one;
2. optional: tick the **sub-branches** that move under it;
3. choose the SNP that gives the **name** (the branch's prefix + the SNP, e.g. J-FT389519; a name already taken is greyed out);
4. write a required **comment** (why, which source), check the summary, then **Create**.

The split is recorded, dated and signed, in the **History** of both branches. YFull imports keep it; if YFull itself moves one of these SNPs, the YFull version wins. On the new branch, **Undo this split** (with a comment) puts the SNPs and sub-branches back and deletes the branch.

## Notes
**Add notes** / **Edit notes** on the card: sources, remarks, history of the branch.

## What stays with the administrator
**Deleting** a branch, the YFull import, deleting a tree and managing access. At a YFull re-import your additions are kept; if YFull later publishes a branch or a SNP with the same name, the YFull version replaces them.
