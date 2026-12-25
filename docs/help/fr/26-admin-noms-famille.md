---
id: admin-surnames
title: Administration — noms de famille de Msaken
audience: admin
page: admin
order: 37
keywords: nom de famille | noms de famille | lakab | laqab | fiche | fiches | qsar | qsour | ksar | écriture | écritures | orthographe | noms associés | grande famille | personnalité | personnalités | célébrité | wikipédia | lien | liens | fréquence | nombre estimé | population de référence | publier | publication | site public | page publique | surnames
questions: Comment créer la fiche d’un nom de famille ? | Comment publier les noms de famille sur le site ? | Comment est calculé le nombre estimé ? | Comment ajouter un qsar ? | Pourquoi une fiche n’apparaît-elle pas sur le site ? | Peut-on supprimer une fiche ?
---

## Le principe
Administration → **Noms de famille** gère les fiches de la page publique « Noms de famille de Msaken » (`surnames_<langue>.html`, 5 langues). Une fiche réunit : le nom en arabe et en lettres latines, le **qsar** (facultatif, choisi dans une liste fixe), les **écritures** possibles, les **noms associés**, une présentation, des **personnalités**, des **liens** (Wikipédia…) et le **nombre estimé** et la **fréquence** du nom à Msaken.

Le site ne pose aucune question à SmartDNA : les fiches validées sont **publiées** sous forme de fichiers statiques et la recherche se fait dans le navigateur du visiteur. Rien n’apparaît en ligne avant « Publier ».

## Créer une fiche
- **Proposer à partir de la population** : les 100 noms les plus fréquents de la ville de Msaken dans la liste de population (Administration → Population), avec leur nombre et leur grande famille. « Créer la fiche » remplit un brouillon : nom en arabe et en lettres latines, écritures trouvées dans la liste.
- **+ Nouvelle fiche** : un nom saisi à la main.

Dans la fiche :
- **Écritures** : une par ligne, en arabe et en lettres latines (« Ouertani », « Wertani »…). La recherche du site les reconnaît toutes, et tolère en plus les petites différences d’orthographe. Les écritures arabes servent aussi à compter le nom dans la liste de population.
- **Noms associés** : même grande famille, branche, autre forme du nom. Un lien posé d’un côté s’affiche des deux côtés. Les noms de la même grande famille dans la population sont proposés.
- **Personnalités** : personnalités **publiques** seulement, avec une source ; jamais une personne privée.
- **Liens** : http ou https seulement.
- **Note interne** : jamais publiée.

## Les qsours
« Liste des qsours » : la liste fixe des qsours de Msaken (nom en arabe, en lettres latines, ordre). Un qsar utilisé par une fiche ne peut pas être supprimé ; renommé, il est republié avec les fiches.

## Les nombres publiés
Ils sont calculés sur la liste de population, **ville de Msaken** (périmètre réglé dans Population) :
- **nombre estimé** = personnes du nom dans la ville × population de référence ÷ personnes de la ville dans la liste ; sans population de référence, le nombre de la liste ;
- **fréquence** = part des personnes de la ville, en ‰, seulement à partir de 20 personnes.

Ils sont publiés **arrondis** : « moins de 20 », puis à la dizaine jusqu’à 1 000, puis à deux chiffres. La population de référence, son année et la source affichée se règlent dans « Nombres publiés ». Une fiche peut aussi recevoir un nombre ou une fréquence saisis à la main. Aucune personne de la liste n’est publiée.

## Valider et publier
Une fiche est **brouillon**, **validée** ou **masquée**. Seules les fiches validées sont publiées.
1. **1. Aperçu de la publication** : les fichiers qui changent (`surnames/index.json`, `surnames/cards-00.json` à `cards-15.json`, `js/surnames-core.js`).
2. **2. Publier sur le site** : un seul commit sur le dépôt du site ; le site est en ligne quelques minutes plus tard.

L’adresse d’une fiche (`surnames_fr.html#n=…`) ne change plus une fois publiée, pour que les liens partagés restent valables. Une fiche publiée ne se supprime pas : masquez-la, elle disparaît du site à la publication suivante. Un brouillon jamais publié peut être supprimé.

## La page publique
Le visiteur tape un nom en arabe ou en lettres latines ; les résultats s’affichent pendant la frappe, Entrée ouvre le premier. Il peut aussi parcourir tous les noms, par qsar. Un nom introuvable propose « Proposer ce nom », une fiche « Proposer une correction » : ces messages arrivent dans Administration → Messages du site. Les recherches sans résultat sont comptées anonymement (Messages du site → Recherches sans résultat).
