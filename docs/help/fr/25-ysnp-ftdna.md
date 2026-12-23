---
id: ysnp-ftdna
title: Phylogénie Y-SNP — balayage FTDNA
audience: member
page: ysnp
order: 28
keywords: ftdna | familytreedna | discover | balayage | balayer | comparer | comparaison | branches inconnues | yfull | nouvelles branches | découpage | douteuse | proposition | propositions | accepter | refuser | nom ftdna | couverture | non balayé | pourcentage | robots.txt
questions: Comment comparer une branche avec l’arbre de FamilyTreeDNA ? | Que veulent dire « retrouvée », « arbre seulement » et « non balayée » ? | Comment ajouter à l’arbre une branche que FTDNA connaît et YFull non ? | Comment annuler une branche ajoutée depuis FTDNA ? | La lecture de FTDNA est-elle permise ?
---

## Lancer un balayage
Sur la fiche d’une branche, **🧭 Balayage FTDNA** ouvre la comparaison de cette branche et de ses sous-branches avec l’arbre de FamilyTreeDNA (FTDNA Discover). L’onglet **Lecture FTDNA** (administrateur) :

1. Indiquez la **branche FTDNA de départ** : son nom (J-L192) ou son adresse (…/y-dna/J-L192/story). Elle doit correspondre à la branche choisie dans l’arbre.
2. **Estimer** lit un seul fichier : nombre de branches annoncées par FTDNA, branches déjà lues, SNP en commun avec la branche de l’arbre, durée estimée.
3. Fixez le **nombre de fichiers à lire au plus**, cochez l’avertissement, puis **Lancer le balayage**. La lecture se fait sur le serveur, branche par branche, **un fichier par seconde au plus**, avec une barre de progression et **Arrêter**.

Une lecture arrêtée ou limitée **reprend là où elle s’est arrêtée** : les branches déjà lues dans la même version de l’arbre FTDNA ne sont pas redemandées.

**Avertissement.** FTDNA demande aux programmes de ne pas lire ces fichiers (fichier robots.txt) et ne publie pas son arbre sous licence libre. La lecture se fait à la demande de l’administrateur et sous sa responsabilité, sous le nom de l’application ; elle s’arrête dès que FTDNA refuse. Seule la structure est gardée : noms, branche parente, sous-branches, SNP et alias, version de l’arbre FTDNA. Rien de ce qui est dans la base n’est envoyé à FTDNA.

## Lire la synthèse
L’onglet **Synthèse** montre, pour la branche choisie :
- les **branches de l’arbre** sous elle, avec une barre et des pourcentages : **retrouvées chez FTDNA**, **connues de l’arbre seulement** (balayées, mais FTDNA ne les a pas), **pas encore balayées** (leur partie de l’arbre FTDNA n’a pas encore été lue) ;
- la **lecture FTDNA** : branches lues sur le nombre annoncé par FTDNA ;
- les **branches FTDNA** placées sous elle : retrouvées, FTDNA seulement, qui découpent une branche, douteuses, introuvables ;
- le détail **par sous-branche** (cliquez un nom pour détailler, ↗ pour la voir dans l’arbre) ;
- les **fichiers pas encore lus**.

Dans la barre d’outils de l’arbre, **🧭 Balayage FTDNA** colore les branches : vert retrouvée, orange arbre seulement, gris non balayée.

## Décider des propositions
La comparaison cherche chaque branche FTDNA **seulement sous la branche de l’arbre où se trouve sa branche parente**, par ses SNP et leurs alias (les SNP récurrents sont écartés). L’onglet **Propositions** les range :
- **FTDNA seulement** : aucun SNP dans l’arbre. **Accepter** crée la branche sous la branche indiquée : branche manuelle, gardée par les mises à jour YFull, avec ses SNP absents de l’arbre ; les branches de l’arbre que FTDNA place dessous passent sous elle ;
- **Découpent une branche** : ses SNP sont sur la branche du dessus. **Accepter** crée la branche et y descend ces SNP ;
- **Douteuses** : trop peu de SNP en commun. Choisissez **C’est cette branche** ou **Nouvelle branche** (puis Accepter) ;
- **Retrouvées** et **Introuvables (404)** : pour information.

Rien n’est écrit dans l’arbre sans votre décision. **Refuser** écarte une proposition ; ↺ la remet à décider.

## Annuler et noter les noms
Chaque branche ajoutée est une opération du **journal de l’arbre** : **↶ Annuler** la retire, remet ses SNP et ses sous-branches à leur place, et la proposition revient « à décider ». L’annulation est refusée si des personnes ou des kits y sont rattachés, ou si une modification plus récente en dépend.

**Noter les noms FTDNA** (Synthèse) note le nom FTDNA des branches retrouvées sous un autre nom : il s’affiche sous le nom de l’arbre (option **Noms FTDNA**). Un nom donné à la main n’est jamais remplacé ; l’opération s’annule depuis le journal.

## Bon à savoir
- **↻ Recomparer** refait la comparaison avec l’arbre tel qu’il est maintenant, sans lire FTDNA.
- Un seul balayage à la fois ; le journal garde chaque balayage (branche, état, nombre de fichiers lus, version).
- La synthèse et les propositions sont visibles des contributeurs de l’arbre ; la lecture et les décisions sont réservées à l’administrateur.
