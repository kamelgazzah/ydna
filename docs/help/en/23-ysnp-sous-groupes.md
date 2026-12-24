---
id: ysnp-sous-groupes
title: Y-SNP phylogeny — sub-groups of a project, FTDNA names and predicted haplogroup
audience: member
page: ysnp
order: 26
keywords: sub-group | sub-groups | subgroup | subgrouping | member subgrouping | grouping | project | ftdna project | project administrator | level | levels | starting branch | common branch | minimum size | automatic | not refined | raised | others | ftdna | yfull | ftdna name | nomenclature | equivalent | equivalent snp | j-ft | search | adopt | csv | export | prediction | predict | predicted haplogroup | predicted | adopt the prediction | stale | refines | contrary | probable
questions: How do I split the kits of a project into sub-groups? | Which level of sub-groups should I choose? | What does « Automatic » mean? | What are the kits « left higher »? | Why does a branch have two names, YFull and FTDNA? | Where does the FTDNA name of a branch come from? | Why does a search for J-FT… find a branch with another name? | How do I correct the FTDNA name of a branch? | How do I predict the haplogroup of the kits of a project? | What does a « stale » prediction mean? | How do I adopt a predicted haplogroup?
---

## Sub-groups of a project
The **👥 Sub-groups** menu (administrator and contributors of the trees, like the 🧬 STR menu) arranges the kits of a **project** after the Y-SNP phylogeny, as an FTDNA project administrator does (« member subgrouping »). The project counts the kits of its import batches and those that joined it later (added by hand in the 🧬 STR menu).

Choose the **project**, then the **tree** (the biggest by default, J2 for example: the kits of J-SK1382 are placed there too). Each kit is placed on its branch: the branch given in the tree, else the one of the haplogroup written in the import file (« at least there »). Nothing is saved: the page works out a proposal at each setting.

The **starting branch** is by default the lowest branch common to the placed kits; you may type another one (the kits not under it go into « Outside the starting branch »).

## Choosing the level
The **Proposals** table compares several splits: **Level 1** (the direct sub-branches of the starting branch: few large groups), **Level 2**, **Level 3**… (more and more small groups), and **Automatic**. For each: the number of **groups**, the **largest group**, the **groups of a single kit**, and the **kits left higher**.

**Minimum size of a group**: a smaller group goes up into its parent branch, which becomes « J-X (others) ».

**Automatic**: a branch is split only when at least two of its sub-branches have the minimum size; so the groups are not all at the same level (a rich lineage is split more finely).

**Kits left higher**: their haplogroup stops above the chosen level (a less refined test), or their sub-branch was too small and was raised. They stay in the group of the branch they reach.

## Reading the groups
For each group: the **YFull** name, the **FTDNA** name under it, the estimated age (TMRCA), the number of kits and the share of the project, how many are **on the branch itself** and how many **lower**. **▸ Kits** unfolds the list (kit code, written haplogroup, position, origin, country); **Y-SNP tree** opens the branch; **🧬 STR** opens the STR table filtered on this project and this branch.

Apart: **Above the root of the tree**, **Haplogroup unknown to the tree** (to be linked by an alias in Administration), **Without haplogroup**, **Placed in another tree**. The same kit code imported several times counts once (its lowest position).

**⇩ CSV** (administrator): the proposal shown, one kit per line with its group; the export is written in the journal of the tree.

## YFull and FTDNA names
YFull and FTDNA often name the same branch after two **equivalent** SNPs (same branch, different mutations): J-Y67890 at YFull, J-FT12345 at FTDNA. The Y-SNP tree follows YFull; the FTDNA name is shown **under it**, in small type (option **FTDNA names** above the tree; in the Tree view, on hover).

Where does it come from? 1) the name given by the administrator in the card of the branch (FTDNA Discover → **Edit**), or « Hide » when there is none; 2) else, for the editors of the tree, a name **deduced from the kits** (in italics): the haplogroup written in the import files that the app placed on this branch through one of its SNPs other than the YFull name, the one of the most kits. The card says « deduced from the haplogroups written for n kit(s) »; **Adopt** saves it as the given name. A public shared link shows the given names only.

## Searching J-SNP in the tree
The search of the Y-SNP tree accepts a haplogroup written the FTDNA way: **J-FT12345** finds the branch that carries the SNP FT12345, even when YFull names it after another SNP (the prefix J-, J2a-… is left out to compare with the SNPs and their aliases). The result says « via FT12345 ». The FTDNA name of a branch can be searched too. Imported kits follow the same rule since V0.8.113.

## Predicted haplogroup of the kits
On the 🧬 STR page, the administrator may have the **haplogroup predicted** for the kits of a project still far from the final branches (J2, J-M172, J-Z7700…). Button **🔮 Predict the haplogroup**: choose the **project**; the table gives, for each haplogroup (position) of its kits, the number of **levels of known branches below** (0 = final branch), the number of kits, those SNP-tested and those already predicted. Those with at least **n levels** below are ticked (3 by default, editable, boxes one by one). Options: kits with an unknown haplogroup or without haplogroup, leave the SNP-tested kits (default), redo predictions still up to date. The computation uses the **models in service** (Administration → STR prediction), in the background.

The **Predicted haplogroup** column gives the branch (link to the tree), its probability, the **probable** path lower down (never given as sure) and the comparison with the position of the kit: **✓** refines (lower, same lineage), **=** same, **↑** less precise, **✗** contrary (to be checked), **＋** the kit had no position. A prediction is **stale** when the STR values of the kit or the model in service changed. The « prediction » filter isolates each case; the CSV export gives the prediction too.

**Adopt** (administrator) puts the kit on the predicted branch, origin **Predicted (STR)** with the probability; the written haplogroup never changes. One at a time in the column, or by ticking the kits with the « prediction » filter then **Adopt the prediction (n)**. Refused for an SNP-tested kit, a stale prediction or one less precise than the position, or a branch missing from the kit's tree. Written in the journal; **↶ Undo** puts the kits back.

**One kit**: on each row of the STR table, **📋** copies the haplotype of the kit (« DYS393=13, DYS390=24, … », FTDNA order), to paste for example into the prediction page of the site; **🔮** (administrator) opens the prediction window of the kit. Choose the **predictor**: those **in service** together (default), or one version of a zone, drafts included, to try it. The window gives the predicted haplogroup and its probability, the probable path, the sure path and the hesitation at the next level, then the **comparison with the haplogroup of the kit** (its position, else the declared haplogroup, looked for in the tree of the prediction): **=** same, **✓** more precise (n levels below), **↑** less precise on the same lineage, **✗** disagreement, with the common branch. It is a consultation: nothing is saved. It is computed in the browser or on the server depending on the size of the predictor (setting in Administration → STR prediction).

In **👥 Sub-groups**, the box **🔮 Use the predicted haplogroup** puts the kits left higher (or without position) on their predicted branch; they are marked 🔮.
