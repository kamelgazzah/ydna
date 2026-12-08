---
id: admin-phylogenie
title: Administration — phylogénie Y-SNP
audience: admin
page: admin ysnp
order: 31
keywords: phylogénie | yfull | import | importer | télécharger | json | current_tree | extrait | haplogroupe | mise à jour | nouvelle version | analyser | accès | rôle | membre | lecteur | contributeur | zone danger | supprimer un arbre | personnes rattachées | échantillons | verrouillé | rgpd | supprimer une branche | supprimer cette branche
questions: Comment importer un arbre depuis YFull ? | Comment mettre à jour l’arbre avec une nouvelle version YFull ? | Comment supprimer un arbre SNP ?
---

## Importer depuis YFull
Administration → **Phylogénie** → « Importer un arbre YFull » :
- onglet **Depuis YFull (direct)** : tapez l’haplogroupe (ex. J-SK1382) → **1. Analyser** : le serveur télécharge la version actuelle de l’arbre YFull (quelques secondes) et montre ce qui changera → **2. Importer** ;
- onglet **Fichier JSON** : un extrait fait avec l’outil `npm run yfull:extract`, ou le fichier YFull complet `current_tree.json` (indiquez alors l’haplogroupe à garder).

Seuls les branches, les SNP et les âges sont gardés, jamais d’échantillon.

## Mettre à jour
Refaites l’import quand YFull publie une nouvelle version. L’analyse indique les branches nouvelles, déplacées, absentes et les âges modifiés. Vos notes et vos ajouts manuels sont gardés ; une branche absente de la nouvelle version est signalée, pas supprimée. Les **découpages** (⑂ Créer une sous-branche) sont gardés ; si YFull a lui-même déplacé un SNP pris par un découpage, la version YFull l’emporte et l’analyse le signale.

## Accès des membres
Bloc **Accès des membres** : choisissez le membre, l’arbre et le rôle (**Lecteur** ou **Contributeur**), puis **Donner l’accès**. La colonne **Rôle** change le rôle ensuite ; **Retirer** supprime l’accès. Le rôle se choisit aussi à la validation d’une demande d’inscription.

## Supprimer une branche
Sur la fiche de la branche (page de l’arbre) : **Supprimer**, seulement sans sous-branche ni personne rattachée, après avoir tapé **supprimer cette branche**. Une branche venue de YFull revient au prochain import.

## Zone danger : supprimer un arbre
En bas de l’onglet : choisissez l’arbre et tapez **exactement** le nom de sa racine (ex. J-SK1382) pour activer **Supprimer définitivement cet arbre**. Branches, SNP, notes, ajouts manuels et accès sont effacés ; l’historique est gardé et l’arbre peut être réimporté. Faites d’abord un export de la base.

## Personnes rattachées aux branches
Rattacher des personnes à une branche revient à enregistrer des **données génétiques** (RGPD art. 9) : la fonction est **verrouillée** en production jusqu’à la mise en conformité (V0.11).
