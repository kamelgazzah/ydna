---
id: ysnp-contribuer
title: Phylogénie Y-SNP — contribuer (contributeur)
audience: contributor
page: ysnp
order: 22
keywords: contributeur | lecteur | rôle | modifier | éditer | ajouter | sous-branche | branche | nouvelle branche | déplacer | snp | ajouter un snp | retirer | notes | historique | import | réimport | manuel | supprimer | découper | découpage | scinder | diviser | nouveau nœud | sous-groupe | annuler ce découpage | commentaire | insérer | insertion | intercaler | branche parente | nouvelle branche parente | branche intermédiaire | sœurs | annuler cette insertion
questions: Comment ajouter une sous-branche ? | Comment ajouter un SNP à une branche ? | Pourquoi je ne peux pas supprimer une branche ? | Comment découper une branche en créant une sous-branche avec certains de ses SNP ? | Comment insérer une branche parente entre une branche et sa parente ? | Comment déplacer une branche sous une autre ?
---

## Lecteur ou contributeur
L’administrateur donne à chaque compte un rôle par arbre Y-SNP : **Lecteur** consulte, **Contributeur** peut aussi modifier. Le contributeur voit le bloc **Édition (contributeur)** en bas de la fiche d’une branche. Toutes ses modifications sont enregistrées à son nom dans l’**Historique**.

## Ajouter une sous-branche
**+ Sous-branche** : nom (ex. J-FT123456), SNP séparés par des virgules (alias après « / », ex. FT123456/Y98765), âges facultatifs en années avant le présent, notes. Un nom ou un SNP déjà présent dans l’arbre est refusé. La branche porte la marque « ajout manuel ».

## Modifier ou déplacer
- **Modifier** : nom et âges d’une branche ajoutée à la main. Une branche venue de YFull garde son nom et ses âges.
- **Déplacer** : cherchez la nouvelle branche parente. Une branche ne peut pas aller sous elle-même ni sous une de ses sous-branches ; la racine ne se déplace pas. Une branche YFull déplacée reste à sa nouvelle place aux imports suivants (« Rendre sa position à la source » annule).

## Ajouter ou retirer des SNP
**+ Ajouter des SNP** sur n’importe quelle branche. Les SNP ajoutés à la main portent la marque « main » et se retirent par ✕ ; ceux de YFull ne se retirent pas.

## Découper une branche (créer une sous-branche avec ses SNP)
**⑂ Créer une sous-branche** (branche ayant au moins 2 SNP) crée une nouvelle branche juste en dessous, en 4 étapes :
1. cochez les **SNP** qui passent à la nouvelle sous-branche — la branche en garde au moins un ;
2. facultatif : cochez les **sous-branches** qui passent dessous ;
3. choisissez le SNP qui donne le **nom** (préfixe de la branche + SNP, ex. J-FT389519 ; un nom déjà pris est grisé) ;
4. écrivez un **commentaire** obligatoire (pourquoi, quelle source), vérifiez le récapitulatif, puis **Créer**.

Le découpage est inscrit, daté et signé, dans l’**Historique** des deux branches. Il est conservé lors des imports YFull ; si YFull déplace lui-même un de ces SNP, la version YFull l’emporte. Sur la branche créée, **Annuler ce découpage** (avec commentaire) remet SNP et sous-branches à leur place et supprime la branche.

## Insérer une branche parente (entre une branche et sa parente)
Exemple : J-B1 est sous J-B0 ; vous voulez une nouvelle branche entre les deux, qui prend certains SNP de J-B1. Sur la fiche de J-B1, **⤒ Insérer une branche parente** (branche qui n’est ni la racine ni un paragroupe, avec au moins 2 SNP), en 4 étapes :
1. cochez les **SNP** de J-B1 qui passent à la nouvelle branche — J-B1 en garde au moins un ;
2. facultatif : cochez des **branches sœurs** (autres sous-branches de J-B0) qui passent elles aussi sous la nouvelle branche ;
3. choisissez le SNP qui donne le **nom** (un nom déjà pris est grisé) ;
4. écrivez un **commentaire** obligatoire, vérifiez le récapitulatif (J-B0 → nouvelle branche → J-B1 et les sœurs choisies), puis **Insérer**.

L’insertion est inscrite, datée et signée, dans l’**Historique** de la nouvelle branche, de J-B0, de J-B1 et de chaque sœur déplacée. Elle est conservée lors des imports YFull, comme un découpage. Sur la nouvelle branche, **Annuler cette insertion** (avec commentaire) rend ses SNP à J-B1, remet ses sous-branches sous J-B0 et la supprime ; c’est refusé si J-B1 n’est plus dessous.

## Notes
**Ajouter des notes** / **Modifier les notes** sur la fiche : sources, remarques, histoire de la branche.

## Ce qui reste à l’administrateur
La **suppression** d’une branche, l’import YFull, la suppression d’un arbre et la gestion des accès. Lors d’un réimport YFull, vos ajouts sont gardés ; si YFull publie ensuite une branche ou un SNP du même nom, la version YFull les remplace.
