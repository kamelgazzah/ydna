---
id: ysnp-str
title: Phylogénie Y-SNP — valeurs STR des membres
audience: member
page: ysnp
order: 24
keywords: str | y-str | valeurs str | marqueur | marqueurs | dys | dys393 | dys385 | dys389 | dys464 | ycaii | cdy | allèle | répétition | panel | y-12 | y-25 | y-37 | y-67 | y-111 | ftdna | yseq | modal | valeur modale | écart | différence | distance | tableau str | grille | saisie | importer | import | csv | tsv | excel | fichier | transposé | alias | colonne inconnue | compléter | remplacer | exporter | export
questions: Comment saisir les valeurs STR d’un membre ? | Comment importer un fichier de STR ? | Que signifient les couleurs du tableau STR ? | Qu’est-ce que la valeur modale ? | Comment importer une ligne copiée depuis FTDNA ou YSEQ ? | Que faire d’une colonne inconnue dans un fichier ? | Comment créer un marqueur ou un panel ? | Qui peut exporter les STR ?
---

## Saisir les STR d’un membre
Dans la liste des **Membres** d’une branche, le bouton **STR** (avec le nombre de valeurs) ouvre la grille du membre, rangée par panel dans l’ordre FTDNA : Y-12, Y-25, Y-37, puis Y-67, Y-111 et les autres marqueurs (**Afficher tous les marqueurs**). Aucun marqueur n’est obligatoire. Une valeur est un nombre (`13`, ou `13.2` pour une répétition partielle) ; un marqueur à plusieurs copies (DYS385, DYS459, DYS464, YCAII, CDY…) s’écrit `11-14` ou `15,16,17,17` et est rangé par ordre croissant ; DYS389ii-i est calculé. Vider une case efface la valeur. **Enregistrer les STR** valide la grille ; une case refusée passe en rouge. **Coller une ligne de valeurs** importe une ligne copiée depuis FTDNA ou YSEQ pour ce membre. Les valeurs suivent la visibilité du membre : un membre privé n’est vu que par l’administrateur et les contributeurs.

## Le tableau STR d’une branche
**Valeurs STR** (fiche de la branche) indique combien de membres ont des STR ; **Tableau STR de la branche** ouvre une ligne par membre et une colonne par marqueur, groupées par panel. La première ligne donne la **valeur modale** de chaque marqueur (la plus fréquente). Les cases qui s’en écartent sont colorées : bleu pour −1 / −2 ou plus, orange pour +1 / +2 ou plus, violet (≠) quand le nombre de copies diffère ; le petit chiffre dans la case donne l’écart. La colonne **Écart** additionne les écarts (un pas par répétition). On trie en cliquant un titre de colonne et on filtre par panel, sous-branche, pays ou tribu ; **Inclure les sous-branches** montre aussi leurs membres. **Exporter en CSV** est réservé à l’administrateur.

## Importer des STR
**Importer des STR** accepte un texte collé (Excel, FTDNA, YSEQ) ou un fichier CSV, TSV ou TXT, pour un ou plusieurs kits. La disposition est détectée : **un kit par ligne** avec un en-tête de marqueurs, **un marqueur par ligne** (tableau transposé, un kit par colonne) ou **valeurs seules**, lues dans l’ordre d’un panel choisi. Les noms courants sont reconnus (DYS19 ou DYS394, DYS385a/DYS385b, Y-GATA-H4, DYS389i…). Les colonnes Kit, Nom, Pays et Haplogroupe servent à retrouver le membre par son **code de kit** ou à le créer (privé) : sa branche vient de la colonne haplogroupe si cette branche existe dans l’arbre, sinon de la branche ouverte, et peut être changée ligne par ligne. Une **colonne inconnue** se rattache à un marqueur, à un rôle, à un nouveau marqueur, ou s’ignore : ce choix est retenu pour les fichiers suivants. **Analyser** montre ligne par ligne les membres créés ou complétés et les valeurs nouvelles, identiques, différentes ou refusées (avec la raison) ; les cases vides ou « - » sont ignorées. Choisissez ensuite **Compléter** (les valeurs déjà saisies sont gardées) ou **Remplacer** (le fichier l’emporte), puis **Importer**.

## Marqueurs et panels (administrateur)
La référence suit l’ordre FTDNA jusqu’au Y-111. Un contributeur peut créer un marqueur absent (YSEQ…) pendant un import. **Marqueurs et panels** permet à l’administrateur de créer un **panel personnalisé** (un nom et la suite ordonnée de ses marqueurs, utile pour lire des valeurs seules) et de supprimer un panel, ou un marqueur créé à la main qui n’a aucune valeur.
