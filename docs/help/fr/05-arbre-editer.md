---
id: arbre-editer
title: Arbre généalogique — modifier (administrateur)
audience: admin
page: tree
order: 13
keywords: modifier | ajouter | enfant | frère | sœur | père | mère | épouse | époux | mariage | conjoint | supprimer | effacer | déplacer | changer le père | ordre | avant | après | décédé | masquer | historique | journal | personne existante | supprimer cette personne | journal des modifications | journal des arbres | qui a modifié | dernières modifications | export csv
questions: Comment ajouter un enfant ? | Comment supprimer une personne ? | Comment changer le père d’une personne ? | Qui a modifié les arbres généalogiques, et quand ?
---

## Où se trouvent les boutons
Tous les boutons d’édition sont sur la **fiche** de la personne sélectionnée : **Modifier**, **+ Enfant**, **+ Frère / sœur**, **+ Père**, **+ Mère**, **+ Épouse** / **+ Époux**, **Père…**, **Mère…**, **Retirer le père**, **Retirer la mère**, **Supprimer**, **Historique**.

## Ajouter une personne
**+ Enfant** et **+ Frère / sœur** créent une fiche dans l’arbre. Pour une épouse, un époux ou un parent : **Nouvelle personne** crée une fiche, **Personne existante** reprend une personne déjà connue (recherche dans tous les arbres, par le prénom puis le père et le grand-père, en arabe ou en lettres latines, par ex. « فاطمة بنت محمد بن حسن » ou « Fatma Mohamed Hassen » ; sur téléphone, la fiche passe en plein écran et la liste des résultats s’affiche sous le champ). Un conjoint ou un parent venu d’une autre famille n’entre dans aucun arbre : il s’affiche à côté de son conjoint.

Les formulaires **+ Enfant**, **+ Frère / sœur** et **Nouvelle personne** d’un père proposent le **nom de famille** (arabe et latin) du père, ou de l’enfant pour un nouveau père ; à défaut, le nom de l’arbre. Les champs restent modifiables. Pour une nouvelle mère, ils sont vides (autre famille).

Sur la fiche d’un époux venu d’ailleurs, **+ Enfant** crée un enfant commun avec son épouse de l’arbre : l’enfant s’affiche sous sa mère.

## Modifier une fiche
**Modifier** : prénoms, noms, genre, années, notes. Laissez « Prénom (latin) » vide pour la translittération automatique. Une fiche modifiée à la main n’est plus écrasée par les imports.

**Nom de famille transmis** : quand vous ajoutez ou changez le nom de famille d’un **homme**, il passe à ses enfants (fils et filles) puis aux enfants de ses fils, génération par génération, tant qu’une fiche n’a pas déjà son propre nom. Le formulaire indique avant l’enregistrement combien de fiches le recevront ; la case **Mettre aussi à jour le nom de famille des enfants qui en ont déjà un** remplace aussi les autres noms. Avec **Ajouter à l’arbre « … »**, la personne et ceux qui reçoivent le nom entrent dans l’arbre de ce nom (créé s’il n’existe pas) ; ils restent dans leurs autres arbres. Le nom d’une femme n’est pas transmis. Chaque fiche modifiée le garde dans son **Historique**.

**Conjoints** : sous le formulaire **Modifier**, la section **Épouse(s)** / **Époux** montre les conjoints (avec **Modifier** pour le mariage) ; **+ Épouse** / **+ Époux** en ajoute un, nouveau ou existant, sans perdre ce qui est saisi dans le formulaire.

## Père et mère
Sur la fiche de toute personne (dans l’arbre ou non), **+ Père** / **Père…** et **+ Mère** / **Mère…** ajoutent ou changent le parent ; **Retirer le père** / **Retirer la mère** le détachent.
- Dans **Modifier**, le bloc **Père** montre le père actuel (ou « aucun : branche rattachée directement au nom de famille », cas de branches d’un même arbre sans lien connu) : **Choisir dans cet arbre** cherche d’abord dans l’arbre (ses descendants sont grisés), **Créer le père** le crée avec le nom de famille prérempli ; une confirmation précède l’enregistrement.
- **Personne existante** : recherche dans **cet arbre** ou **tous les arbres** et parmi les personnes hors arbre (hommes seulement pour le père). Ses descendants ne peuvent pas être choisis (pas de boucle).
- **Nouvelle personne** : prénom en arabe (obligatoire) et en latin, années ; pour une personne de l’arbre, le nom de famille est celui de l’arbre.
- La personne passe sous son père **avec toute sa descendance**. Un père qui n’était pas dans l’arbre y entre et en devient la **racine**, rattachée directement au nom de famille ; on peut ensuite lui ajouter son propre père, et remonter ainsi génération par génération. Si le père est aussi dans un autre arbre, la personne y est ajoutée parmi ses enfants.
- La mère peut être n’importe quelle femme ; si la personne a un père, elle devient son épouse si ce n’est pas déjà le cas. **Parmi les épouses du père** permet de la choisir en un clic. Une mère créée n’entre dans aucun arbre : elle s’affiche à côté de son mari.
- Chaque changement est inscrit dans l’**Historique** de la fiche (« Parent ajouté », « Parent changé », « Parent retiré »). Les membres proposent ces changements par **Suggérer un changement**.

## Ordre des frères et sœurs
**↑ Avant / ↓ Après** sur la fiche d’un enfant change sa place parmi ses frères et sœurs (aussi pour les enfants affichés sous leur mère).

## Supprimer une personne
Seulement une personne **sans enfants**. **Supprimer** ouvre un encadré : le bouton **Supprimer définitivement** ne s’active qu’après avoir tapé **supprimer cette personne**. Le contenu de la fiche reste dans le journal. Retirer un mariage ou un parent garde la personne restée seule, sauf si vous tapez la même phrase.

## Décès, masquage, historique
- **Décédé + ascendants** marque la personne et tous ses ascendants comme décédés.
- **Masquer cette personne aux membres** : pour une personne qui s’oppose à apparaître (RGPD).
- **Historique** : toutes les modifications de la fiche, avec leur auteur et leur date.
- **Propositions** (Administration → Propositions, et la cloche) : les changements proposés par les membres et par les visiteurs des liens publics. Chaque carte montre la personne, l’auteur (et son e-mail sans compte), l’avant / après et la source. **Valider** applique le changement comme une modification normale (historique compris) ; **Modifier puis valider** permet de corriger d’abord (le prénom en arabe est obligatoire pour un ajout) ; **Demander une précision** envoie une question à l’auteur ; **Refuser**. Un avertissement s’affiche si la fiche a changé depuis l’envoi. Une suppression demande toujours de taper « supprimer cette personne ».

## Arbre du nom de famille d’un conjoint
Quand vous ajoutez une épouse ou un époux (**Nouvelle personne**) et écrivez son nom de famille, la case **Ajouter à l’arbre « … » (créé s’il n’existe pas)** est cochée par défaut : la personne entre dans l’arbre de ce nom de famille, comme racine, et l’arbre est créé s’il n’existe pas encore. La même case apparaît dans **Modifier** pour une personne qui n’est dans aucun arbre. Dans **Personne existante**, **Cet arbre | Tous les arbres** choisit où chercher ; chaque résultat montre son arbre.

## Personnes hors arbre (administration)
**Administration → Arbres → Personnes hors arbre** liste les épouses, époux, mères et pères ajoutés depuis une fiche et rattachés à aucun arbre, avec leur lien (« Épouse de … », « Mère de … »), la date de création et son auteur. Elles sont regroupées par nom de famille : **Rejoindre l’arbre « … »** quand un arbre de ce nom existe, **Créer l’arbre « … » et y ajouter**, pour tout le groupe ou pour une personne, ou **Autre arbre…** pour choisir à la main. Sans nom de famille, écrivez-le sur place. Chaque arbre correspond à un nom de famille (arabe et latin), modifiable avec ✎ dans la liste des arbres. Un nouvel arbre n’est visible des membres qu’après l’attribution de l’accès.

Chaque personne hors arbre montre aussi son **père** et sa **mère** (en lien quand ils sont reliés, sinon le nom écrit, marqué ✎) et, s’il y en a, des **rattachements possibles** trouvés dans les arbres du même nom de famille (le nom de l’arbre compte quand la fiche n’en a pas) : **Même personne ?** — même prénom et même prénom du père : peut-être une personne saisie deux fois ; **Son père ?** — une personne dont le prénom est celui du père écrit sur la fiche. Ce ne sont que des pistes, à vérifier en ouvrant la fiche dans l’arbre : rien n’est relié automatiquement.

## Importer une liste de personnes (administration)
Pour ajouter d’un coup une liste de personnes (registre, liste de famille, tableau Excel enregistré en CSV) : **Administration → Arbres → Importer une liste de personnes**, puis **Choisir un fichier**. Formats : **CSV** (séparateur point-virgule, virgule ou tabulation, première ligne = titres des colonnes ; UTF-8 de préférence, les anciens fichiers Windows arabes sont aussi lus) ou **JSON** (une liste d’objets). 5 000 lignes au plus par import. SmartDNA devine le sens de chaque colonne d’après son titre ; corrigez au besoin : **Prénom**, **Prénom du père**, **Prénom du grand-père**, **Nom de famille**, **Sexe** (H/M/homme, F/femme, ذكر/أنثى…), **Année de naissance**, **Année de décès** (« vers 1890 » donne 1890), **Ville / village**, **Notes**, **Autre (gardé dans les notes)** ou **Ignorer**. Seul le prénom est obligatoire ; une valeur en lettres arabes va dans le champ arabe, les autres dans le champ latin ; père et grand-père forment la filiation (« Hilel ben Mohamed ben Ali »).

**Vérifier** montre ce qui sera fait, sans rien enregistrer : lignes à importer, lignes en erreur (prénom manquant, sexe ou année non reconnus), personnes **déjà présentes** (même prénom, même prénom du père et même nom de famille) ou en double dans le fichier, et villes trouvées dans les lieux de la Bibliothèque (📍). Par défaut, les personnes déjà présentes et les doublons ne sont pas importés. **Importer** crée les personnes avec le statut « inconnu » (masquées aux membres) ; elles n’entrent dans aucun arbre et apparaissent dans **Personnes hors arbre**, filtrables par import. Là, **✎ Modifier** corrige prénoms, filiation, nom de famille, sexe, années, ville (choisie dans la Bibliothèque ou gardée telle qu’écrite) et notes ; puis **Rejoindre l’arbre**, **Créer l’arbre** ou **Autre arbre…** comme pour les conjoints. **Imports précédents** liste chaque import (fichier, date, auteur, personnes, combien sont déjà dans un arbre) ; **Annuler l’import** supprime ses personnes encore hors arbre, sans conjoint ni enfant et non modifiées à la main — les autres sont gardées.

## Renommer ou supprimer un arbre, changer une personne d’arbre (administration)
Dans **Administration → Arbres**, **✎** permet de modifier le nom de famille d’un arbre (arabe et latin) et aussi son **identifiant**, c’est-à-dire ce qui apparaît dans l’adresse (`?f=…`) : lettres minuscules sans accents, chiffres et tirets. L’ancien identifiant reste valable : les favoris, les liens déjà envoyés, les vues enregistrées et les liens de partage mènent au même arbre sous son nouveau nom. **Supprimer** affiche d’abord ce qui sera touché : les personnes ne sont jamais supprimées (celles qui ne sont dans aucun autre arbre passent dans « Personnes hors arbre »), mais les accès des membres à cet arbre, ses vues, ses liens de partage, ses propositions et les liens d’histoires vers lui disparaissent ; il faut retaper l’identifiant de l’arbre pour confirmer. Sur la fiche d’une personne, **Arbres…** liste ses arbres : **Retirer** la sort d’un arbre (elle reste dans la base), **Ajouter à cet arbre** la met aussi dans un autre, **Déplacer vers cet arbre** la fait passer de l’arbre affiché à un autre ; avec **Avec ses descendants (et leurs conjoints)**, ses enfants, petits-enfants… de cet arbre et leurs conjoints suivent. Chaque opération est notée dans le journal (type « Arbres »).

**➕ Nouvel arbre** crée un arbre vide : nom arabe, nom latin (proposé à partir du nom arabe, modifiable) et identifiant (proposé à partir du nom latin, modifiable). Un arbre du même nom empêche la création (il est proposé à la place) ; un nom approchant (erreur de saisie possible) est seulement signalé. L’arbre apparaît avec 0 personne ; on y ajoute ensuite des personnes depuis l’arbre ou depuis **Population**. La création est notée dans le journal (« Arbre créé »).

## Ville ou village et tribu d’un arbre (administration)
Un même nom de famille peut être porté par des familles sans parenté, dans deux villes différentes, ou dans la même ville par deux tribus (ksar, ‘arch…). Dans **Administration → Arbres**, chaque arbre a donc une colonne **Ville / village** et une colonne **Tribu**. Avec ✎, cherchez la ville ou le village dans les lieux de la Bibliothèque et la tribu dans ses tribus ; s’ils n’y sont pas encore, **＋ Ajouter « … » à la Bibliothèque** les crée sans quitter le formulaire. ✕ retire le choix. Si un autre arbre porte déjà le même nom, dans le même lieu et la même tribu, SmartDNA le signale avant d’enregistrer : c’est le plus souvent la même famille. Le lieu et la tribu s’affichent sous le titre de l’arbre (un clic ouvre leur fiche), dans la liste des arbres et dans le choix de l’arbre à l’inscription.

## Journal des arbres : dernières modifications, qui et quand
Pour savoir qui a modifié l’arbre généalogique et quand, ou voir les dernières modifications des familles : le bouton **🕘 Journal** (barre de l’arbre, administrateur seulement) réunit les modifications de toutes les familles, les plus récentes en premier : date, auteur, action, personne (prénom et père) et détail (avant → après). Filtres sur une ligne : période (30 jours par défaut, 7 jours, 12 mois, tout ou dates), auteur, type (ajouts, modifications, suppressions, mariages, parents, imports), famille et recherche d’un nom en arabe ou en latin ; **Charger plus** affiche les 50 suivantes, **Exporter CSV** enregistre la liste filtrée. Un clic sur une personne ferme le journal et ouvre sa fiche (dans sa famille si besoin) ; une personne supprimée est barrée, son nom reste lisible.

## Sauvegarde JSON et restauration (administration)
Dans **Administration → Arbres**, chaque arbre indique d’où il est lu (**Lecture : base de données**) et la date de sa **dernière sauvegarde JSON**. **💾 Télécharger en JSON** enregistre l’arbre sur votre ordinateur : personnes, parents, mariages, conjoints venus d’autres arbres et anciens noms de l’arbre ; ni comptes, ni accès, ni historique, ni propositions. Ce fichier contient des personnes réelles, dont des vivants : gardez-le en lieu sûr et ne le publiez pas.

**Restaurer depuis un fichier JSON** montre d’abord un aperçu : nombre de personnes, celles déjà présentes (reprises telles quelles, jamais modifiées), celles recréées avec leur id (cas d’une base vide : liens et adresses restent valables) et celles qui reçoivent un nouvel id. L’aperçu cherche aussi la **redondance** avec les arbres existants et propose toujours une solution :
- le fichier est **identique** à un arbre ou en est **une partie** : rien à restaurer, l’arbre s’ouvre ;
- le fichier **contient tout** un arbre plus petit : **compléter** cet arbre avec les personnes qui lui manquent ;
- en partie commun : compléter l’arbre le plus proche, ou restaurer comme nouvel arbre.
Créer un second arbre avec des personnes déjà présentes demande une case de confirmation. Les doublons probables sous un autre id (même prénom, prénom du père et nom) sont signalés. Chaque restauration peut être **annulée** tant que rien n’a été modifié depuis.
