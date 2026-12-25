---
id: ysnp-carte
title: Phylogénie Y-SNP — carte des membres et des récits
audience: member
page: ysnp
order: 25
keywords: carte | géographie | localisation | où | ville | village | lieu | point | coordonnées | openstreetmap | osm | maplibre | zoom | regroupement | cluster | couleur | légende | sous-branches | récit | récits | période | tribu | pays | liste des lieux | point exact | partager | partage | lien | public | privé | lien public | titre | haplogroupe | créer un compte | menu carte | page carte | ajouter une personne | ajouter ici | cliquer sur la carte | sans position | ville proche | haplogroupe
questions: Comment voir les membres d’une branche sur une carte ? | Que signifient les couleurs de la carte ? | Pourquoi un membre n’apparaît-il pas sur la carte ? | Qui voit le point exact d’un membre ? | Comment afficher les lieux des récits sur la carte ? | Comment partager une carte ? | Comment rendre une carte publique ? | Que voit un visiteur sur une carte publique ? | Comment ajouter une personne en cliquant sur la carte ? | Comment placer un membre sans position ? | Comment afficher la carte d’un haplogroupe ?
---

## La vue Carte
La carte place sur un fond OpenStreetMap les membres d’une branche Y-SNP et les lieux des récits. Pour l’utiliser :
1. Ouvrez la page **Phylogénie Y-SNP** et choisissez la branche (l’haplogroupe) : recherche par nom de branche ou de SNP, ou clic dans l’arbre. Sans choix, toute la partie affichée de l’arbre est prise.
2. Cliquez l’onglet **Carte**. Les membres de cette branche et de ses sous-branches apparaissent à leur **ville ou village** de la Bibliothèque ; seul l’administrateur voit le **point exact** quand il a été saisi. Un membre sans lieu n’apparaît pas : leur nombre est indiqué en haut (donnez-leur une ville dans leur fiche).
3. Les points proches se **regroupent** en cercles numérotés : cliquez un cercle pour zoomer, ou utilisez + et −.
4. La **couleur** d’un point est celle de sa sous-branche : les trois sous-branches les plus fournies ont chacune une couleur, les autres sont en gris ; la **légende** les nomme, et un clic sur un nom ouvre cette sous-branche.
5. Les **anneaux dorés** sont les lieux des récits publiés liés à ces branches ; **Tous les récits** montre aussi les autres.
6. Cliquez un point : sa fiche liste les membres (avec leur branche et leur tribu) et les récits du lieu.
7. Filtrez par **tribu**, **pays** et **période des récits** ; **Liste des lieux** donne les mêmes informations sans la carte.
Un lecteur ne voit que les membres partagés avec les membres de l’arbre. La carte retient ses filtres, son zoom et sa position. Les images du fond de carte viennent des serveurs d’OpenStreetMap (voir la politique de confidentialité).

## Partager une carte (privé ou public)
Dans la vue Carte, **Partager** crée un lien qui ouvre la carte exactement comme elle est affichée : branche, filtres, zoom et position. Le titre proposé est l’haplogroupe (« J-L192 — carte des membres ») et peut être changé. Un lien **privé** ne s’ouvre qu’avec un compte autorisé à voir l’arbre : chacun y voit les membres qu’il a le droit de voir. Seul l’administrateur peut rendre un lien **public** : il s’ouvre alors sans compte et ne montre que les membres dont la visibilité est « Public » (consentement donné), **comptés par ville et par branche, sans nom, kit, point exact ni STR**, et les récits ouverts aux visiteurs sans compte. La barre du lien affiche le logo **SmartDNA by Kamel El Gazzah**, le titre et la date de création ; le visiteur peut changer la langue (FR, EN, ع), suggérer un changement et **créer un compte** pour demander à rejoindre l’application. Les liens se gèrent comme les autres (Partager, Administration → Partages).

## La page Carte : choisir un haplogroupe et ajouter des personnes
Le lien **Carte** de l’en-tête (et du menu de votre badge) ouvre la carte en pleine page :
1. Tapez l’**haplogroupe** dans la recherche (nom de branche ou de SNP, ex. J-L192 ou FGC30642) et choisissez-le. **Inclure les sous-branches** (coché par défaut) ajoute leurs membres ; ↑ remonte à la branche parente, ⤒ revient à la racine. L’haplogroupe est gardé dans l’adresse de la page.
2. La carte montre les personnes qui ont une position ; **Membres sans position** les liste à part.
3. Administrateur et contributeurs : **＋ Ajouter une personne ici**, puis cliquez sur la carte à l’endroit où vit la personne. L’application propose les **villes ou villages de la Bibliothèque à moins de 10 km**, le plus proche en premier. Remplissez la fiche courte (prénom, nom de famille, nom arabe, kit, tribu) ; la **branche** est celle affichée, ou laissez-la vide pour « à classer ». La personne est créée **privée** ; complétez sa fiche (consentement, visibilité, STR) depuis la branche.
4. **Placer sur la carte** (liste des membres sans position) ou **Changer de lieu** (fiche d’un lieu) : cliquez sur la carte, choisissez la ville proposée, puis **Placer ici**.
Seul l’administrateur peut garder le **point exact** cliqué (visible par lui seul) ; sans ville connue à moins de 10 km, un contributeur doit d’abord faire ajouter la ville dans la Bibliothèque (import GeoNames du pays). **Partager** crée un lien vers cette carte (voir ci-dessus).

## Si la carte ne s’affiche pas (WebGL)

La carte (et la vue Galaxie 3D) dessine avec la carte graphique grâce à **WebGL**. Si le navigateur l’a désactivé, SmartDNA l’indique (V0.9.9) au lieu de la carte, et le reste de la page reste utilisable. Pour la retrouver : 1) fermez complètement le navigateur (toutes les fenêtres) puis rouvrez-le — après des incidents graphiques, Chrome et Edge coupent WebGL jusqu’au redémarrage ; 2) sinon, dans les paramètres du navigateur → **Système**, activez **« Utiliser l’accélération graphique si disponible »** puis relancez ; 3) vérifiez avec `chrome://gpu` (ou `edge://gpu`) : la ligne **WebGL** doit indiquer « Hardware accelerated » ; 4) en bureau à distance ou dans une machine virtuelle, WebGL peut manquer : ouvrez la page depuis l’ordinateur lui-même, ou mettez à jour le pilote de la carte graphique.
