---
id: admin-yfull-complet
title: Phylogénie Y-SNP — l’arbre YFull complet
audience: member
page: ysnp
order: 27
keywords: yfull | yfull complet | arbre complet | ytree | github | current_tree.json | tous les haplogroupes | arbre de référence | référence | position | positions | fenêtre | parcourir | branche par branche | sous-branches | recherche | importer | inclure | mise à jour | mettre à jour | aperçu | modifications | ajout manuel | gardé | racine | root
questions: Comment inclure l’arbre YFull complet ? | Une mise à jour efface-t-elle mes modifications ? | Pourquoi l’arbre complet ne s’affiche-t-il pas en entier ? | Comment parcourir l’arbre YFull complet ? | Comment trouver une branche ou un SNP dans l’arbre complet ? | À quoi sert l’arbre de référence ?
---

## Inclure YFull complet
Dans **Administration → Phylogénie**, la carte **🌍 YFull complet** (administrateur) charge l’arbre YFull entier : tous les haplogroupes, de A à T, environ 70 000 branches et 450 000 SNP (YFull YTree, licence CC BY 4.0, publié sur GitHub par YFull). Source : **Télécharger depuis GitHub** (la dernière version, téléchargée par le serveur), ou le **fichier current_tree.json** de votre ordinateur si le téléchargement n’est pas possible.

1. **Aperçu** : le serveur télécharge et lit le fichier, puis le compare à l’arbre de la base ; rien n’est écrit. Une barre de progression suit le travail ; vous pouvez quitter la page, il continue sur le serveur.
2. **Importer cet arbre** : les branches et les SNP sont écrits en une seule fois, en arrière-plan (environ une demi-minute). **Arrêter** n’écrit rien.

L’arbre s’appelle **yfull** (racine ROOT). Il est lu par l’administrateur et par tous les contributeurs d’un arbre Y-SNP ; seul l’administrateur le modifie.

## Mettre à jour sans perdre ses modifications
Quand YFull publie une nouvelle version, la même carte propose **🔄 Mettre à jour depuis YFull : aperçu**. L’aperçu compte les nouvelles branches, celles que YFull a déplacées, les âges et les SNP modifiés, et ce qui est **gardé tel quel**.

Une mise à jour ne défait jamais ce qui a été fait à la main : branches ajoutées ou déplacées, SNP ajoutés ou déplacés, branches renommées, notes, pays. Une branche supprimée à la main n’est pas remise ; une branche que YFull n’a plus est gardée et signalée. Puis **Appliquer la mise à jour**.

## Parcourir l’arbre branche par branche
L’arbre complet est trop grand pour un navigateur : il ne s’affiche **jamais en entier**. La page montre une **fenêtre** : une branche, le chemin de ses ancêtres jusqu’à la racine, et ses sous-branches sur quelques niveaux (2 000 branches au plus). La barre **🔭 Fenêtre** donne la branche et le nombre de branches affichées.

- **▸** ou **+n** à côté d’une branche : ses sous-branches hors de la fenêtre ; un clic affiche cette branche et ses sous-branches.
- Dans la fiche : **🔭 Afficher cette branche et ses sous-branches**, avec le nombre de sous-branches directes et en tout.
- **⤒ Racine** revient aux grands haplogroupes. L’adresse garde la branche (`?n=…`) : un favori ou un lien rouvre la même fenêtre.

Toutes les vues (Liste, Arbre, Circulaire, Éventail, Chronogramme…) dessinent la fenêtre. Partager et Vues ne sont pas proposés pour cet arbre. Une branche aux milliers de SNP en montre 300 ; les autres sont sur sa fiche YFull.

## Rechercher dans l’arbre complet
La recherche se fait sur le serveur, dans tout l’arbre : nom de branche (début compris), ancien nom, SNP et ses alias, « J-SNP » (le préfixe est ignoré : J-FT12345 trouve la branche qui porte FT12345), nom FTDNA donné. Un résultat ouvre la fenêtre sur sa branche.

Depuis un autre arbre (J2, J-SK1382…), la fiche d’une branche propose **🌍 Voir dans YFull complet** : la même branche dans l’arbre complet.

## Arbre de référence et positions
L’arbre complet devient automatiquement l’**arbre de référence** des autres arbres (le plus grand arbre qui contient leur racine). Un haplogroupe écrit dans un fichier STR qui n’est pas dans l’arbre du kit (E, R, une branche au-dessus de J-SK1382…) trouve ainsi sa position. Les choix par défaut des pages 🧬 STR et 👥 Sous-groupes restent les arbres habituels ; l’arbre complet se choisit dans la liste des arbres. Il n’est pas proposé pour importer des STR.
