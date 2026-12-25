---
id: ysnp-carte
title: Y-SNP phylogeny — map of the members and stories
audience: member
page: ysnp
order: 25
keywords: map | geography | location | where | town | village | place | point | coordinates | openstreetmap | osm | maplibre | zoom | group | cluster | colour | legend | sub-branches | story | stories | period | tribe | country | list of places | exact point | share | sharing | link | public | private | public link | title | haplogroup | create an account | map menu | map page | add a person | add here | click on the map | place | move | without a position | nearby town
questions: How do I see the members of a branch on a map? | What do the colours of the map mean? | Why is a member not on the map? | Who sees the exact point of a member? | How do I show the places of the stories on the map? | How do I share a map? | How do I make a map public? | What does a visitor see on a public map? | How do I add a person by clicking on the map? | How do I place a member without a position? | How do I show the map of a haplogroup?
---

## The Map view
The map places on an OpenStreetMap background the members of a Y-SNP branch and the places of the stories. To use it:
1. Open the **Y-SNP phylogeny** page and choose the branch (the haplogroup): search by branch or SNP name, or click in the tree. Without a choice, the whole displayed part of the tree is taken.
2. Click the **Map** tab. The members of this branch and of its sub-branches appear at their **town or village** of the Library; only the administrator sees the **exact point** when it was typed. A member without a place does not appear: their number is shown at the top (give them a town in their card).
3. Close points **group** into numbered circles: click a circle to zoom in, or use + and −.
4. The **colour** of a point is that of its sub-branch: the three sub-branches with the most members each have a colour, the others are grey; the **legend** names them, and a click on a name opens that sub-branch.
5. The **gold rings** are the places of the published stories linked to these branches; **All stories** also shows the others.
6. Click a point: its card lists the members (with their branch and tribe) and the stories of the place.
7. Filter by **tribe**, **country** and **period of the stories**; **List of places** gives the same information without the map.
A reader sees only the members shared with the members of the tree. The map remembers its filters, zoom and position. The background images come from the OpenStreetMap servers (see the privacy policy).

## Sharing a map (private or public)
In the Map view, **Share** creates a link that opens the map exactly as it is shown: branch, filters, zoom and position. The proposed title is the haplogroup (« J-L192 — map of the members ») and can be changed. A **private** link opens only with an account allowed to see the tree: everyone sees the members they may see. Only the administrator can make a link **public**: it then opens without an account and shows only the members whose visibility is « Public » (consent given), **counted by town and branch, without name, kit, exact point or STR**, and the stories open to visitors without an account. The bar of the link shows the **SmartDNA by Kamel El Gazzah** logo, the title and the creation date; the visitor can change the language (FR, EN, ع), suggest a change and **create an account** to ask to join the application. Links are managed like the others (Share, Administration → Shares).

## The Map page: choosing a haplogroup and adding persons
The **Map** link of the header (and of the menu of your badge) opens the map on a full page:
1. Type the **haplogroup** in the search (branch or SNP name, e.g. J-L192 or FGC30642) and choose it. **Include the sub-branches** (ticked by default) adds their members; ↑ goes up to the parent branch, ⤒ back to the root. The haplogroup is kept in the address of the page.
2. The map shows the persons who have a position; **Members without a position** lists the others.
3. Administrator and contributors: **＋ Add a person here**, then click on the map where the person lives. The application proposes the **towns or villages of the Library within 10 km**, the nearest first. Fill in the short form (first name, family name, Arabic name, kit, tribe); the **branch** is the one shown, or leave it empty for « to classify ». The person is created **private**; complete their card (consent, visibility, STR) from the branch.
4. **Place on the map** (list of members without a position) or **Change place** (card of a place): click on the map, choose the town proposed, then **Place here**.
Only the administrator can keep the **exact point** clicked (visible to the administrator only); with no known town within 10 km, a contributor must first have the town added to the Library (GeoNames import of the country). **Share** makes a link to this map (see above).

## If the map does not show (WebGL)

The map (and the 3D Galaxy view) draws with the graphics card through **WebGL**. If the browser has turned it off, SmartDNA says so (V0.9.9) instead of the map, and the rest of the page can still be used. To get it back: 1) close the browser completely (all windows) then open it again — after graphics incidents, Chrome and Edge turn WebGL off until they are restarted; 2) otherwise, in the browser settings → **System**, turn on **“Use graphics acceleration when available”** then restart; 3) check with `chrome://gpu` (or `edge://gpu`): the **WebGL** line should say “Hardware accelerated”; 4) over remote desktop or in a virtual machine, WebGL may be missing: open the page on the computer itself, or update the graphics card driver.
