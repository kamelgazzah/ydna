---
id: admin-population
title: Administration — population
audience: admin
page: admin
order: 35
keywords: population | import | tsv | imada | delegation | governorate | family name | first name | sex | transliteration | latin | arabic | rule | correction | tree | duplicate
questions: How do I import a population list? | How do I transliterate the names into Latin? | How do I give a sex from the first name? | How do I correct a family name for every person?
---

Administration → **Population** receives a list of persons (first name, father, grandfather, family name, governorate, delegation, imada) in a separate table: these persons **enter no tree** and only administrators see them. The zones fold with **+ / −**; only the list of persons is open at first.

## Import

Zone **Import a population list**: choose a **UTF-8 TSV** file (one person per line, columns separated by a tab, first line = column names: id, name, prenom, prenom_pere, prenom_grandpere, fam_name, wilaya, delegation, imada, sexe, death_date). It is sent in packets of 2,000 lines. The **id** column prevents duplicates: importing the same file again updates the lines, except the persons corrected by hand. An empty sex in the file does not erase a known sex. The **import log** and **Erase all** are in this zone.

## Search and filter

Click on a column header to sort the list: ▲ then ▼, a third click goes back to the order of the source; empty values stay at the end. The search covers the first name, father, grandfather and name, whatever the way of writing (أ/ا, ة/ه, ى/ي, short vowels). The **Family name…** field lists the names from the most to the least frequent and narrows at each letter typed. Other filters: wider family ≠ or = family name, imada, sex, script (**to write again in Arabic**), tree. **Show the id** shows or hides the id column. The **First name…** field proposes first names while typing (those starting with the typing, then those containing it), the writings of one name grouped. The **Father…** and **Grandfather…** fields do not make any difference either between ا / أ / إ / آ, ة / ه or ى / ي. The filters, the search and the page are kept on this browser: back from the tree, the list is as you left it; **Clear the filters** resets everything.

The **Imada** filter is a field: the list narrows at each letter typed (first the imadas that begin with what is typed, then those that contain it), whatever the way of writing (ا / أ / إ / آ, ة / ه, ى / ي); each imada is shown with its delegation and its number of persons. A click, or ↑ ↓ then Enter, chooses it; an imada name typed in full is applied at once (unless a longer name begins the same way: Enter); ✕ removes the filter. The same field is used for « One imada » in the wider-family statistics.

## Correct a person

The **✎** button opens the card: names in Arabic and Latin, place, sex, date of death. After a change of **sex**, the app offers to give the same sex to the other persons with the same first name and no sex, and to keep the rule. After a correction of the **family name**, it offers the same correction for the persons carrying exactly the old spelling, and to keep it. The kept corrections are listed in the Population zone.

## Script of the names

The Population zone shows, by column, the names written in Arabic, in Latin, mixed or empty. **Transliterate into Latin** fills the Latin columns from the names in Arabic only: your rules first, then your trees, the dictionary, and last letter by letter (to check). The names written in Latin are marked **to write again in Arabic**: the **Write again in Arabic** zone proposes an Arabic spelling when every word is known, otherwise you write it. A Latin corrected by hand is never replaced; tick **Keep this rule** so that it serves the next transliterations.

## Sex from the first name

The **Sex from the first name** zone learns the first names always of the same sex (at least 3 persons, in this list and in your trees) and lists the ambiguous first names apart. Keep the rules, then apply them rule by rule or all together. Nothing is written without your click, and a sex corrected by hand is never changed.

The **First names without sex** table groups the ways of writing a first name and shows how many persons of that first name are already men (M) or women (F). **Man** or **Woman** gives that sex to every person of that first name still without sex; tick several first names for a global update. The « Also keep the rule » box keeps the first name for the next imports; **show** filters the list of persons.

## Start of family names

**Replace the start of family names** changes the start of every name beginning with a text, for instance « ابن » → « بن » (« ابن علي » becomes « بن علي »). By default only as a whole word (followed by a space). **Preview** shows the persons and names concerned, and those joining an existing name; nothing is written before your confirmation. The Latin and the wider family follow; names corrected by hand are not touched. A kept rule is applied again after each import.

## Same father: added to a tree

Filter a **family name** and a **Father** (preferably with the **Grandfather**): the button **These persons descend from the same father…** opens a panel. Tick the persons (50 at most), choose the tree (the one of the family name is proposed), then the father: a person already in the tree (those with the same grandfather are marked) or a new father, with his own father existing, created or none. Nothing is written before your confirmation. Persons without a date of death are « living: unknown », so hidden from members until you decide. Each addition can be undone. The **In the tree** column (yes / no) leads to the person's page.

## Links with the trees (no duplicate)

When a **family name** is filtered, a banner gives the number of persons, **in the tree** (with the percentage) and **not in the tree** — a click filters the list — and the **links to validate**: lines of the population that most likely match a person already in the tree (same first name and same father, same grandfather when both sides know it, compatible sex). The **Links to validate** panel sorts them into **Sure** (✔ first name, father and grandfather: ticked), **Probable** (≈ first name and father: tick them yourself) and **To decide** (several candidates, the same person proposed for several lines, « living » in the tree but deceased in the population, different years of death: choose the candidate). **Link the N selected** asks for a confirmation and can be undone (**Undo this series**). One line can also be linked alone with **🔗 Link** in the list, and a link removed with **Unlink**. Typing errors are tolerated: letters often confused (ت/ث, د/ذ/ز, س/ص, ض/ظ, ح/ه, ق/ك; ou/u, ch/sh, i/y), spaces, a doubled letter, and one letter of difference for names of 5 letters or more (محمد and محمود stay apart). A person whose names (first name, father, family name) are exact for two of them and close for the third is marked **~** (« close first name »…): never ticked, it is in **To decide**. Before **➕ Add**, the persons that may be the same are shown with **🔗 Link instead**. A link creates or changes nothing in the tree; a person of the tree is linked to one line only. In « These persons descend from the same father », persons ✔ or ≈ are no longer ticked: link them instead. A person not yet in a tree (neither ✔ nor ≈) can be added alone with **➕ Add**: the tree of their family name is proposed, then the father (a man of the tree bearing the first name of their father, those with the right grandfather first; a new father, with his grandfather existing, created or none; or **no father**, the person becoming a root of the tree). A confirmation comes before the addition, which can be undone at once.

For links, the **titles** before a first name, a father or a grandfather are ignored, on both sides (الحاج, الحاجة, الشيخ, السيد, سي, المرحوم, الفقيه; El Hadj, Cheikh, Si…): « الحاج محمد » and « محمد » are the same name, and the note « title ignored » says so. The father of a tree person written only as text (« الحاج محمد بن علي ») also gives the grandfather. The tolerance is wider: first name, father, grandfather and family name may each be close, provided one of first name, father, family name is exact, the grandfather is not another name and the sex does not contradict; with two close names or more, the person is marked **≈~ to check** (never ticked, in « To decide »). **🔗 Link** is offered on every line not yet in a tree; when nothing is proposed, **Search for a person of the tree** (first name, father, grandfather, family name prefilled from the line; at least two names) finds persons of the trees with the same tolerance; choose, then **Confirm the link**.

The adding panel (**➕ Add** on a line, or « These persons descend from the same father ») also offers **➕ New tree…**: Arabic name (the family name) and Latin name, both editable; a tree of the same name is offered instead, a close name is pointed out. The **family name (Latin)** is proposed (Latin name of the tree, else the population's, else the transliteration) and can be corrected: it is given to all the persons created of that family. For the **father** and the **grandfather**, the men of the tree (🌳, a close first name marked ~), the population lines that match them (👥 same first name, same father, same family name: « add it too », the line is then linked), a new person or none are offered. The **mother** is optional: the wives of the father are offered (💍); otherwise **Search for the mother** with at least two names among first name, family name, father and grandfather (ways of writing and small typing errors tolerated) finds women of the trees (🌳) and population lines (👥), or **Create the mother**. She is recorded as mother of the persons added and as wife of the father. A summary comes before the confirmation; **Undo this addition** also removes the marriage, the mother created and the tree created if it is left empty.

## Wider family

The **Wider family** column (a small tribe) groups several family names: for instance « باية الشطي » is a branch of « الشطي ». The imported file does not hold it: after each import it takes the family name, or the wider family of a kept rule. The **Wider families** zone proposes the family names one part of which is itself a name of the list (Arabic without « ال », Latin without « El / Ben »); you may change the proposal before applying it, and each proposal applied is kept for the next imports. A wider family set by hand on a person (✎) is never replaced; the application then proposes the same for the other persons of that name. Filter the list by wider family with its picker or with a click in the column.

## Statistics of the wider families

The **Statistics of the wider families** zone ranks the 10, 20, 30 or 50 largest wider families, over a **perimeter**: **City of Msaken** (by default: the 10 imadas of the city, those of the table `msaken_city` of the source, not the whole delegation), **whole population** or **one imada**. The city perimeter is extended with **+ Add an imada…** (the imadas of the delegation of Msaken outside the city come first) and narrowed with ✕ on an imada; **Back to the city of Msaken** restores the 10 imadas. It is shared by all administrators and shown in the title and the exports (« City of Msaken + 2 imada(s) »). The list of persons has the same **Perimeter** filter (city of Msaken, outside the perimeter). The value may be the number of persons, the **% of the total** or the number **per 10,000**, rounded to one decimal. The horizontal bar chart is exported as **PNG** or **SVG**, with title, logo and date; the table also gives the family names grouped and the other wider families. Only totals are shown.

## Tree

The **Tree** column looks for the tree of the family name, then the person through the chain first name → father → grandfather: **✔** found, **≈** probable (first name and father), **🌳** tree of the name only, **—** no tree. A click opens the person or the tree. Nothing is added to the trees. For a person already added to a tree (column **In the tree**: « ✔ yes · tree name »), that tree is shown.
