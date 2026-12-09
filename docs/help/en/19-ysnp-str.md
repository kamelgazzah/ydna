---
id: ysnp-str
title: Y-SNP phylogeny — STR values of the members
audience: member
page: ysnp
order: 24
keywords: str | y-str | str values | marker | markers | dys | dys393 | dys385 | dys389 | dys464 | ycaii | cdy | allele | repeat | panel | y-12 | y-25 | y-37 | y-67 | y-111 | ftdna | yseq | modal | modal value | difference | distance | str table | grid | entry | import | csv | tsv | excel | file | transposed | alias | unknown column | complete | replace | export
questions: How do I type the STR values of a member? | How do I import a file of STRs? | What do the colours of the STR table mean? | What is the modal value? | How do I import a line copied from FTDNA or YSEQ? | What do I do with an unknown column in a file? | How do I create a marker or a panel? | Who can export the STRs?
---

## Typing the STRs of a member
In the **Members** list of a branch, the **STR** button (with the number of values) opens the grid of the member, arranged by panel in FTDNA order: Y-12, Y-25, Y-37, then Y-67, Y-111 and the other markers (**Show all markers**). No marker is mandatory. A value is a number (`13`, or `13.2` for a partial repeat); a multi-copy marker (DYS385, DYS459, DYS464, YCAII, CDY…) is written `11-14` or `15,16,17,17` and sorted in ascending order; DYS389ii-i is computed. Emptying a box deletes the value. **Save the STRs** checks the grid; a refused box turns red. **Paste a line of values** imports a line copied from FTDNA or YSEQ for this member. Values follow the visibility of the member: a private member is only seen by the admin and the contributors.

## The STR table of a branch
**STR values** (card of the branch) tells how many members have STRs; **STR table of the branch** opens one row per member and one column per marker, grouped by panel. The first row gives the **modal value** of each marker (the most frequent). Boxes that differ from it are coloured: blue for −1 / −2 or more, orange for +1 / +2 or more, purple (≠) when the number of copies differs; the small figure in the box gives the difference. The **Distance** column adds up the differences (one step per repeat). Sort by clicking a column title and filter by panel, sub-branch, country or tribe; **Include the sub-branches** also shows their members. **Export as CSV** is for the admin only.

## Importing STRs
**Import STRs** takes pasted text (Excel, FTDNA, YSEQ) or a CSV, TSV or TXT file, for one kit or many. The layout is detected: **one kit per row** with a header of markers, **one marker per row** (transposed table, one kit per column) or **values only**, read in the order of a chosen panel. Usual names are recognised (DYS19 or DYS394, DYS385a/DYS385b, Y-GATA-H4, DYS389i…). The Kit, Name, Country and Haplogroup columns find the member by **kit code** or create it (private): its branch comes from the haplogroup column when that branch exists in the tree, otherwise from the open branch, and can be changed line by line. An **unknown column** is mapped to a marker, a role, a new marker, or ignored: the choice is remembered for the next files. **Analyse** shows line by line the members created or completed and the values that are new, identical, different or refused (with the reason); empty or “-” boxes are ignored. Then choose **Complete** (values already typed are kept) or **Replace** (the file wins), and **Import**.

## Markers and panels (administrator)
The reference follows the FTDNA order up to Y-111. A contributor can create a missing marker (YSEQ…) during an import. **Markers and panels** lets the admin create a **custom panel** (a name and the ordered sequence of its markers, useful to read values only) and delete a panel, or a marker created by hand that has no value.
