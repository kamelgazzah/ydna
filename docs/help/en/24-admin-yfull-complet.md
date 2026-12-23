---
id: admin-yfull-complet
title: Y-SNP phylogeny — the whole YFull tree
audience: member
page: ysnp
order: 27
keywords: yfull | whole yfull | full tree | ytree | github | current_tree.json | all haplogroups | reference tree | reference | position | positions | window | browse | branch by branch | sub-branches | search | import | include | update | preview | changes | manual addition | kept | root
questions: How do I include the whole YFull tree? | Does an update erase my changes? | Why is the whole tree never shown at once? | How do I browse the whole YFull tree? | How do I find a branch or a SNP in the whole tree? | What is the reference tree for?
---

## Include the whole YFull tree
In **Administration → Phylogeny**, the card **🌍 Whole YFull** (administrator) loads the whole YFull tree: every haplogroup, from A to T, about 70,000 branches and 450,000 SNPs (YFull YTree, CC BY 4.0 licence, published on GitHub by YFull). Source: **Download from GitHub** (the latest version, downloaded by the server), or the **file current_tree.json** from your computer when the download is not possible.

1. **Preview**: the server downloads and reads the file, then compares it with the tree in the database; nothing is written. A progress bar follows the work; you may leave the page, it goes on on the server.
2. **Import this tree**: the branches and SNPs are written at once, in the background (about half a minute). **Stop** writes nothing.

The tree is called **yfull** (root ROOT). It is read by the administrator and by every contributor of a Y-SNP tree; only the administrator changes it.

## Update without losing your changes
When YFull publishes a new version, the same card offers **🔄 Update from YFull: preview**. The preview counts the new branches, those YFull moved, the changed ages and SNPs, and what is **kept as it is**.

An update never undoes what was done by hand: branches added or moved, SNPs added or moved, renamed branches, notes, countries. A branch deleted by hand is not brought back; a branch YFull no longer has is kept and flagged. Then **Apply the update**.

## Browse the tree branch by branch
The whole tree is too big for a browser: it is **never shown whole**. The page shows a **window**: a branch, the path of its ancestors up to the root, and its sub-branches over a few levels (2,000 branches at most). The bar **🔭 Window** gives the branch and the number of branches shown.

- **▸** or **+n** next to a branch: its sub-branches outside the window; a click shows this branch and its sub-branches.
- In the card: **🔭 Show this branch and its sub-branches**, with the number of direct sub-branches and in all.
- **⤒ Root** goes back to the main haplogroups. The address keeps the branch (`?n=…`): a bookmark or a link opens the same window again.

Every view (List, Tree, Circular, Fan, Chronogram…) draws the window. Share and Views are not offered for this tree. A branch with thousands of SNPs shows 300; the others are on its YFull page.

## Search the whole tree
The search runs on the server, in the whole tree: branch name (its start too), former name, SNP and its aliases, « J-SNP » (the prefix is left out: J-FT12345 finds the branch that carries FT12345), FTDNA name given. A result opens the window on its branch.

From another tree (J2, J-SK1382…), the card of a branch offers **🌍 See in the whole YFull tree**: the same branch in the whole tree.

## Reference tree and positions
The whole tree automatically becomes the **reference tree** of the other trees (the biggest tree that holds their root). A haplogroup written in a STR file that is not in the kit's tree (E, R, a branch above J-SK1382…) thus finds its position. The default choices of the 🧬 STR and 👥 Sub-groups pages stay the usual trees; the whole tree is chosen in the list of trees. It is not offered for STR imports.
