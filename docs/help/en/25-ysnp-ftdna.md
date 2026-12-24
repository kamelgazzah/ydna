---
id: ysnp-ftdna
title: Y-SNP phylogeny — FTDNA scan
audience: member
page: ysnp
order: 28
keywords: ftdna | familytreedna | discover | scan | sweep | compare | comparison | unknown branches | yfull | new branches | split | doubtful | proposal | proposals | accept | refuse | ftdna name | coverage | not swept | percentage | robots.txt | ftdna tree | create the ftdna tree | without yfull | ftdna ages | ancestors | json file | json files | send files | read files | backup of the ftdna tree | compare with yfull | yfull to ftdna | ftdna to yfull | without reading | both directions | scan propositions | priority | next step | j-l192 | neighbouring branches
questions: How do I compare a branch with the FamilyTreeDNA tree? | What do « found », « tree only » and « not swept » mean? | How do I add to the tree a branch FTDNA knows and YFull does not? | How do I undo a branch added from FTDNA? | Is reading FTDNA allowed? | How do I create a FTDNA tree without a YFull tree? | How do I send FTDNA JSON files downloaded by hand? | How do I add to the FTDNA tree the branches YFull knows? | Which branch should I scan next at FTDNA?
---

## Start a scan
On the card of a branch, **🧭 FTDNA scan** opens the comparison of this branch and its sub-branches with the FamilyTreeDNA tree (FTDNA Discover). The **FTDNA reading** tab (administrator):

1. Give the **FTDNA start branch**: its name (J-L192) or its address (…/y-dna/J-L192/story). It must match the branch chosen in the tree.
2. **Estimate** reads one file only: branches announced by FTDNA, branches already read, SNPs shared with the branch of the tree, estimated time.
3. Set the **maximum number of files to read**, tick the warning, then **Start the scan**. The reading runs on the server, branch by branch, **one file per second at most**, with a progress bar and **Stop**.

A stopped or limited reading **resumes where it stopped**: branches already read in the same version of the FTDNA tree are not asked for again.

**Warning.** FTDNA asks programs not to read these files (robots.txt file) and does not publish its tree under an open licence. The reading is done at the administrator's request and under their responsibility, under the app's own name; it stops as soon as FTDNA refuses. Only the structure and the ages are kept: names, parent branch, sub-branches, SNPs and aliases, ages (formation, TMRCA), chain of ancestors, version of the FTDNA tree. Nothing from the database is sent to FTDNA.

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

## The FTDNA tree
**Administration → Phylogeny → 🧭 FTDNA tree** keeps **a single « ftdna » tree**, built from all the branches read at FTDNA. It needs **no YFull tree**:

1. **Scan FTDNA from a branch**: name or address of the start branch, **Estimate**, then **Start the scan** (same rules and same warning as above).
2. At the end of the scan, the FTDNA tree is **created or updated**: the branches read under the start branch are added or updated, and its **chain of ancestors** (given by FTDNA) hangs them on the FTDNA root. An ancestor not read yet is a branch without SNPs, with its age.
3. Each new scan, from another branch, **grows** the same tree.

From the card of a branch of another tree (**🧭 FTDNA scan**), the box **Update the FTDNA tree at the end of the scan** (checked by default) does the same on top of the comparison.

Update rules, as for YFull: **changes made by hand are kept**; a branch FTDNA no longer has is **flagged** (missing from the source), never deleted. **Preview of the update** shows what would change, then **Apply the update**.

FTDNA's **ages** (years of the era) are converted to **years before present** (1950), like YFull's. The FTDNA tree is read by the administrator and the contributors and changed by the administrator; it is shown by window when it is big, and searched on the server. The **reference tree** of the other trees (FTDNA by default, or YFull) is chosen in Administration → Phylogeny → « 🧭 Reference tree » (see the help on the phylogeny administration).

### JSON files sent and backup
- **📂 Read FTDNA JSON files** (card « 🧭 FTDNA tree »): send branch files you saved yourself from FTDNA Discover (**JSON file** link of each branch, next to « branch story », or `https://discover.familytreedna.com/resources/y-dna/J-L192.json`). They are read like those of a scan, **without SmartDNA reading anything at FTDNA**; 3 MB at most per file, 2,000 files at most per sending.
- For each start branch sent, SmartDNA says whether its part is **complete** (all its sub-branches sent) or lists the **sub-branches to read**, with their JSON link. A complete part can serve as the **reference tree**; an incomplete part is checked again at each sending. The sending is shown in « Latest FTDNA scans » (📂). The box **Update the FTDNA tree afterwards** builds the tree at the end.
- **💾 Download as JSON** (table of the trees) also backs up the FTDNA tree, changes made by hand included; the file is written piece by piece. Restored under the id `ftdna` when there is no FTDNA tree any more, it becomes the FTDNA tree again.

### Scan propositions
The card « 🧭 FTDNA tree » shows **🎯 Scan propositions**: the **priority branch** (J-L192 by default) and its sub-branches, then its **parent** (which adds its sister branches), then each **ancestor** in turn, from the chain of ancestors given by FTDNA, up to the branch **Go up to** (J-M172 by default). **Edit** changes these two branches.

For each step: state (**✓ complete**, **partial**, **not read**), branches read out of those announced by FTDNA, branches to read and estimated duration; the **next step** is marked. **🧭 Scan** opens the scan form on that branch (nothing is read before your confirmation); **Files to read** gives the JSON links of the missing files, to download and send them yourself (📂). Branches already read are never read again.

### Whole tree compiled by ftdnastat
**📦 Whole tree compiled by ftdnastat** (card « 🧭 FTDNA tree ») imports the whole FamilyTreeDNA Y tree as published every day by the ftdnastat site (CC BY 4.0 licence; credit shown: *Data by FamilyTreeDNA, processing by ftdnastat*). **Update from ftdnastat** downloads the files **only when you click** (no automatic update), checks their size and SHA-256 fingerprint, then writes the branches and, for each, the **number of tests per country** and the match with YFull (name, ages). A version already imported is not imported again (box **Import even if the version is already imported**). Boxes: **With the SNP index** (10 MB: YFull names of the SNPs) and **Update the FTDNA tree afterwards**. **Send the downloaded files** imports the three files you saved yourself (`ydna_tree.json.gz` required, `snp_index.tsv.gz`, `datapackage.json`).

- A branch read at FTDNA Discover (scan, file) in a **newer version** is kept as read; a branch of an earlier import missing from the new file is flagged absent.
- **Scope of the FTDNA tree**: the whole Y tree (over 110,000 branches and 900,000 SNPs) is too big for the FTDNA tree of the application. Only the ftdnastat branches **under the scope branch** (J-M172 by default) and its ancestors enter it; the branches read at FTDNA Discover stay in it. **Edit** changes this branch; then update the FTDNA tree (a branch left out of the scope is flagged absent, never deleted). Empty = the whole Y chromosome, only with a lot of memory.
- **Links of the files**: beside the button, « Files read » gives the address of each file (`https://ftdnastat.github.io/data/latest/ydna_tree.json.gz`, `snp_index.tsv.gz`, `datapackage.json`), to download them yourself.
- **Source « FTDNA directly (Y-DNA Haplotree, no ages) »**: SmartDNA reads the public FamilyTreeDNA tree (`https://www.familytreedna.com/public/y-dna-haplotree/get`) with **one request**, the one the FTDNA page makes. That page has no lazy loading and no paging: the answer holds the whole tree. Button **Read the tree at FTDNA**, only on your click. Allow about 10 minutes: the FTDNA server sends slowly, and the reading stops if nothing arrives for 3 minutes. It holds the branches, their SNPs and the number of tests per country, but **no age and no SNP synonym**: the ages and synonyms already known (FTDNA Discover, ftdnastat) are kept, nothing is invented. Surnames, positions and alleles are not read. The same content is not imported again. You can also send the answer saved from your browser (`y-dna-haplotree.json`, JSON or .gz). The **Checks** line gives the number of SNPs, duplicate names, parents not found (import refused), inconsistent children and SNPs on several branches.
- The **numbers of tests** remain available for all branches: the card of a branch (FTDNA tree or another tree, by its FTDNA name) shows **Tests at FamilyTreeDNA**: tests on the branch (Big Y included), with its sub-branches, the first 6 countries (**this branch** or **with the sub-branches**), the FTDNA Discover age and the YFull match. These numbers are public totals; no kit is imported.

## Compare FTDNA and YFull, both directions
None of these comparisons reads anything on the Internet.

**YFull → FTDNA.** On the FTDNA tree, the card of a branch offers **⇄ Compare with YFull**. The **YFull comparison** tab compares the branch and its sub-branches with the complete YFull tree of SmartDNA, from the YFull branch of the same name (can be changed). The screens are those of the scan, in YFull words: **Found at YFull**, **YFull only**, **Split a branch**, **Doubtful**. **Accept** a « YFull only » branch to create it in the FTDNA tree (manual branch, kept when the FTDNA tree is updated, YFull source, with its SNPs); **Note the YFull names** adds the YFull link to the branches found under another name.

**FTDNA → YFull** (or any other tree). The FTDNA scan is still there; the **FTDNA reading** tab also offers **⇄ Compare without reading FTDNA**: the comparison uses the FTDNA branches **already read** (scans, files sent), from a branch already read. The branches FTDNA knows and the tree does not have become proposals, as after a scan.

Each comparison is written in the log of the tree; each branch accepted is undone from the log (↶ Undo). A comparison never counts as a part of FTDNA read to the end for the reference tree.
