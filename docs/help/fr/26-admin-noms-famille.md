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

## Fonctionnement technique de la publication
Du clic dans SmartDNA à la fiche lue par un visiteur, sept étapes :

1. **Saisie** — chaque « Enregistrer » envoie la fiche à l’API de SmartDNA (`PUT /api/admin/surnames/:id`, administrateurs seulement), qui la contrôle (lettres arabes pour le nom arabe, liens http/https, longueurs) et l’écrit dans la base PostgreSQL de SmartDNA : tables `site.surname` (la fiche), `site.qsar` (les qsours), `site.surname_setting` (population de référence, source). Les écritures arabes, ramenées à leur forme de recherche, deviennent les **clés** du nom dans la liste de population (`pop.person.family_key`). Rien ne part encore vers le site.
2. **Validation** — « Valider » passe la fiche au statut `validated`. Toute fiche validée modifiée après la dernière publication fait apparaître « Changements non publiés ».
3. **Aperçu** — « 1. Aperçu de la publication » (`POST /api/admin/surnames/publish`, `commit: false`) fabrique en mémoire, sur le serveur, les fichiers du site à partir des **seules fiches validées** :
   - les nombres : personnes de chaque clé dans la ville de Msaken (imadas du périmètre « Ville de Msaken »), estimation, fréquence, puis **arrondi** — seuls ces nombres arrondis sortent, jamais une personne ni un compte exact ;
   - les noms associés rendus réciproques, les qsours, la source ;
   - les **clés de recherche** de chaque nom (toutes ses écritures, arabes et latines, réduites par `shared/surnames.js`) ;
   - `surnames/index.json` (la liste des noms et leurs clés, quelques dizaines d’octets par nom), `surnames/cards-00.json` à `cards-15.json` (les fiches, réparties en 16 fichiers selon leur numéro, pour que le visiteur ne charge qu’un petit fichier), `js/surnames-core.js` (copie de `shared/surnames.js`, la recherche).
   Le serveur lit ensuite les mêmes fichiers dans le dépôt GitHub du site et affiche ceux qui **changent**. La note interne, les brouillons et les fiches masquées ne sont jamais écrits.
4. **Publication** — « 2. Publier sur le site » (`commit: true`) écrit les fichiers qui changent par l’API de GitHub, avec le jeton `GITHUB_DNA_TOKEN` (jeton limité au dépôt du site, droit « Contents » en lecture et écriture, gardé dans l’environnement du serveur) : **un seul commit** « Family names of Msaken (SmartDNA): N names » au-dessus de la dernière version de la branche, sans forcer — si le dépôt a changé entre l’aperçu et la publication, la publication est refusée : refaire l’aperçu. Si rien n’a changé, rien n’est écrit. La publication est notée (`site.surname_publish`, journal des modifications) et chaque fiche publiée reçoit sa date de première publication (son adresse ne change plus).
5. **Mise en ligne** — le commit déclenche l’action GitHub du site (`search-index.yml`), qui reconstruit l’index de recherche du site et déploie GitHub Pages : la fiche est en ligne **quelques minutes** plus tard. Dans la copie locale du dépôt du site, faire `git pull`.
6. **Lecture par le visiteur** — la page `surnames_<langue>.html` (fichier fixe, généré une fois par `tools/gen_surnames.py`) charge `js/surnames-page.js`, qui lit `surnames/index.json` (revalidé à chaque visite) et cherche **dans le navigateur** avec `js/surnames-core.js` ; ouvrir une fiche (`#n=<nom>`) charge son fichier `cards-NN.json`. Le site n’interroge jamais SmartDNA pour afficher une fiche : il fonctionne même si SmartDNA est arrêté. Seuls partent vers SmartDNA une recherche sans résultat (texte et langue, compte anonyme) et les messages « Proposer ce nom » / « Proposer une correction ».
7. **Tests** — sur un ordinateur de test, la variable `SITE_LOCAL_DIR` remplace GitHub par un dossier local (jamais en production).

## La page publique
Le visiteur tape un nom en arabe ou en lettres latines ; les résultats s’affichent pendant la frappe, Entrée ouvre le premier. Il peut aussi parcourir tous les noms, par qsar. Un nom introuvable propose « Proposer ce nom », une fiche « Proposer une correction » : ces messages arrivent dans Administration → Messages du site. Les recherches sans résultat sont comptées anonymement (Messages du site → Recherches sans résultat).

## Données génétiques et pages par nom
**Données génétiques (V0.9.6)** : la section **Données génétiques (ADN-Y)** d’une fiche liste les membres des arbres Y-SNP dont le nom de famille (celui du membre, ou celui de la personne de l’arbre généalogique qui lui est liée) correspond **exactement** à l’une des écritures de la fiche, et qui sont marqués **« public » avec une date de consentement** (Phylogénie → Membres). Les autres membres de ce nom ne sont que comptés (« sans accord de publication »). L’administrateur peut **écarter** un testeur (case « Écarter », puis Enregistrer), par exemple un homonyme d’une autre origine.

Rien n’est publié tant que la case **Données génétiques publiables** n’est pas cochée. Ensuite, à la publication :
- chaque testeur est rangé dans la branche la plus précise de sa lignée, sous son grand haplogroupe (J2, E1b…), partagée par au moins **3 testeurs** ; une lignée n’est publiée qu’à partir de 3 testeurs, avec leur nombre exact ;
- l’**haplotype modal** d’une lignée (valeur la plus fréquente de chaque marqueur) n’est publié qu’à partir de **5 testeurs**, et seulement pour les marqueurs connus d’au moins 5 d’entre eux ; un marqueur à égalité n’est pas publié ;
- les testeurs des lignées plus petites ne sont ni nommés ni comptés : la fiche dit seulement que d’autres lignées existent ;
- aucun code de kit, aucun nom de testeur, aucune valeur d’un testeur n’est publié. Les branches de l’arbre J2 et de l’arbre complet sont comparées par leur rattachement à l’arbre de référence.

L’aperçu de la section montre ce qui serait publié **à la dernière sauvegarde**.

**Pages par nom** : à chaque publication, SmartDNA fabrique une page par nom et par langue, `noms/<adresse>_<langue>.html` (par exemple `noms/gazzah_fr.html`), à partir de la page « Noms de famille » du site (même en-tête, menu et pied de page) : titre, description et balises de partage propres au nom, fiche écrite dans la page (lisible par les moteurs de recherche sans script), lien vers la recherche des noms. Le plan du site de ces pages, `noms/sitemap.xml`, est déclaré dans `robots.txt`. L’aperçu indique le nombre de pages et celles qui changent (comparées par empreinte, sans les relire une à une) ; les pages des noms masqués sont retirées. Ne modifiez pas ces pages à la main : elles sont refaites à chaque publication. La fiche de la page de recherche est écrite par `js/surnames-card.js` (copie de `shared/surnameCard.js`), le même code que les pages par nom.
