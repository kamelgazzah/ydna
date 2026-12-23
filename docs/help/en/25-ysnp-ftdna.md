---
id: ysnp-ftdna
title: Y-SNP phylogeny — FTDNA scan
audience: member
page: ysnp
order: 28
keywords: ftdna | familytreedna | discover | scan | sweep | compare | comparison | unknown branches | yfull | new branches | split | doubtful | proposal | proposals | accept | refuse | ftdna name | coverage | not swept | percentage | robots.txt
questions: How do I compare a branch with the FamilyTreeDNA tree? | What do « found », « tree only » and « not swept » mean? | How do I add to the tree a branch FTDNA knows and YFull does not? | How do I undo a branch added from FTDNA? | Is reading FTDNA allowed?
---

## Start a scan
On the card of a branch, **🧭 FTDNA scan** opens the comparison of this branch and its sub-branches with the FamilyTreeDNA tree (FTDNA Discover). The **FTDNA reading** tab (administrator):

1. Give the **FTDNA start branch**: its name (J-L192) or its address (…/y-dna/J-L192/story). It must match the branch chosen in the tree.
2. **Estimate** reads one file only: branches announced by FTDNA, branches already read, SNPs shared with the branch of the tree, estimated time.
3. Set the **maximum number of files to read**, tick the warning, then **Start the scan**. The reading runs on the server, branch by branch, **one file per second at most**, with a progress bar and **Stop**.

A stopped or limited reading **resumes where it stopped**: branches already read in the same version of the FTDNA tree are not asked for again.

**Warning.** FTDNA asks programs not to read these files (robots.txt file) and does not publish its tree under an open licence. The reading is done at the administrator's request and under their responsibility, under the app's own name; it stops as soon as FTDNA refuses. Only the structure is kept: names, parent branch, sub-branches, SNPs and aliases, version of the FTDNA tree. Nothing from the database is sent to FTDNA.

## Read the synthesis
The **Synthesis** tab shows, for the branch chosen:
- the **branches of the tree** below it, with a bar and percentages: **found at FTDNA**, **known by the tree only** (swept, but FTDNA does not have them), **not swept yet** (their part of the FTDNA tree has not been read yet);
- the **FTDNA reading**: branches read out of the number announced by FTDNA;
- the **FTDNA branches** placed below it: found, FTDNA only, splitting a branch, doubtful, not found;
- the detail **per sub-branch** (click a name for its detail, ↗ to see it in the tree);
- the **files not read yet**.

In the toolbar of the tree, **🧭 FTDNA scan** colours the branches: green found, orange tree only, grey not swept.

## Decide on the proposals
The comparison looks for each FTDNA branch **only under the branch of the tree where its parent branch is**, by its SNPs and their aliases (recurrent SNPs are left out). The **Proposals** tab sorts them:
- **FTDNA only**: no SNP in the tree. **Accept** creates the branch under the branch shown: a manual branch, kept by the YFull updates, with its SNPs missing from the tree; the branches of the tree that FTDNA places below it move under it;
- **Splitting a branch**: its SNPs are on the branch above. **Accept** creates the branch and moves these SNPs down to it;
- **Doubtful**: too few shared SNPs. Choose **This is the branch** or **New branch** (then Accept);
- **Found** and **Not found (404)**: for information.

Nothing is written to the tree without your decision. **Refuse** sets a proposal aside; ↺ puts it back to decide.

## Undo and note the names
Each branch added is one operation of the **journal of the tree**: **↶ Undo** removes it, puts its SNPs and its sub-branches back, and the proposal is « to decide » again. The undo is refused when persons or kits are attached to it, or when a later change depends on it.

**Note the FTDNA names** (Synthesis) notes the FTDNA name of the branches found under another name: it is shown under the name of the tree (option **FTDNA names**). A name given by hand is never replaced; the operation is undone from the journal.

## Good to know
- **↻ Compare again** redoes the comparison with the tree as it is now, without reading FTDNA.
- One scan at a time; the journal keeps each scan (branch, state, number of files read, version).
- The synthesis and the proposals are visible to the contributors of the tree; the reading and the decisions are for the administrator only.
