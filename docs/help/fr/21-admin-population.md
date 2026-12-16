---
id: admin-population
title: Administration — population
audience: admin
page: admin
order: 35
keywords: population | import | tsv | imada | délégation | wilaya | nom de famille | prénom | sexe | translittération | latin | arabe | règle | correction | arbre | doublon
questions: Comment importer une liste de population ? | Comment translittérer les noms en latin ? | Comment donner un sexe d’après le prénom ? | Comment corriger un nom de famille pour toutes les personnes ?
---

Administration → **Population** reçoit une liste de personnes (prénom, père, grand-père, nom de famille, wilaya, délégation, imada) dans une table à part : ces personnes **n’entrent dans aucun arbre** et ne sont visibles que des administrateurs. Les zones se plient avec **+ / −** ; seule la liste des personnes est ouverte au départ.

## Importer

Zone **Importer une liste de population** : choisissez un fichier **TSV en UTF-8** (une personne par ligne, colonnes séparées par une tabulation, première ligne = noms des colonnes : id, name, prenom, prenom_pere, prenom_grandpere, fam_name, wilaya, delegation, imada, sexe, death_date). L’envoi se fait par paquets de 2 000 lignes. La colonne **id** évite les doublons : réimporter le même fichier met les lignes à jour, sauf les personnes modifiées à la main. Un sexe vide dans le fichier n’efface pas un sexe déjà connu. Le **journal des imports** et **Tout effacer** sont dans cette zone.

## Rechercher et filtrer

Cliquez sur l’en-tête d’une colonne pour trier la liste : ▲ puis ▼, un troisième clic revient à l’ordre de la source ; les valeurs vides restent à la fin. La recherche porte sur le prénom, le père, le grand-père et le nom, sans tenir compte des façons d’écrire (أ/ا, ة/ه, ى/ي, voyelles brèves). Le champ **Nom de famille…** liste les noms du plus fréquent au moins fréquent et se resserre à chaque lettre tapée. Autres filtres : grande famille ≠ ou = nom de famille, imada, sexe, écriture (**à remettre en arabe**), arbre. **Afficher l’id** montre ou cache la colonne id. Le champ **Prénom…** propose les prénoms pendant la saisie (ceux qui commencent par la saisie, puis ceux qui la contiennent), les écritures d’un même prénom regroupées. Les champs **Père…** et **Grand-père…** ne font pas non plus de différence entre ا / أ / إ / آ, ة / ه ou ى / ي. Les filtres, la recherche et la page sont gardés sur ce navigateur : au retour de l’arbre, la liste est telle que vous l’avez laissée ; **Effacer les filtres** remet tout à zéro.

Le filtre **Imada** est un champ : la liste se réduit à chaque lettre tapée (d’abord les imadas qui commencent par la saisie, puis celles qui la contiennent), sans tenir compte des écritures (ا / أ / إ / آ, ة / ه, ى / ي) ; chaque imada est montrée avec sa délégation et son nombre de personnes. Un clic, ou ↑ ↓ puis Entrée, la choisit ; un nom d’imada tapé en entier s’applique tout seul (sauf si un nom plus long commence pareil : Entrée) ; ✕ retire le filtre. Le même champ sert pour « Une imada » des statistiques des grandes familles.

## Corriger une personne

Le bouton **✎** ouvre la fiche : noms en arabe et en latin, lieu, sexe, date de décès. Après un changement du **sexe**, l’appli propose de donner le même sexe aux autres personnes du même prénom sans sexe, et de retenir la règle. Après une correction du **nom de famille**, elle propose la même correction pour les personnes qui portent exactement l’ancienne orthographe, et de la retenir. Les corrections retenues sont listées dans la zone Population.

## Écriture des noms

La zone Population montre, par colonne, les noms écrits en arabe, en latin, mélangés ou vides. **Translittérer en latin** remplit les colonnes latines à partir des noms en arabe seulement : vos règles d’abord, puis vos arbres, le dictionnaire, et en dernier le lettre par lettre (à vérifier). Les noms écrits en latin sont signalés **à remettre en arabe** : la zone **Remettre en arabe** propose une écriture arabe quand chaque mot est connu, sinon vous l’écrivez. Un latin corrigé à la main n’est jamais remplacé ; cochez **Retenir cette règle** pour qu’il serve aux prochaines translittérations.

## Sexe d’après le prénom

La zone **Sexe d’après le prénom** apprend les prénoms toujours du même sexe (au moins 3 personnes, dans cette liste et dans vos arbres) et liste à part les prénoms ambigus. Retenez les règles, puis appliquez-les règle par règle ou toutes ensemble. Rien n’est écrit sans votre clic, et un sexe corrigé à la main n’est jamais changé.

Le tableau **Prénoms sans sexe** regroupe les écritures d’un même prénom et montre combien de personnes de ce prénom sont déjà hommes (M) ou femmes (F). **Homme** ou **Femme** donne ce sexe à toutes les personnes de ce prénom encore sans sexe ; cochez plusieurs prénoms pour une mise à jour globale. La case « Retenir aussi la règle » garde le prénom pour les imports suivants ; **voir** filtre la liste des personnes.

## Début de nom de famille

**Remplacer un début de nom de famille** change le début de tous les noms qui commencent par un texte, par exemple « ابن » → « بن » (« ابن علي » devient « بن علي »). Par défaut seulement en mot entier (suivi d’un espace). **Aperçu** montre les personnes et les noms concernés, et ceux qui rejoignent un nom existant ; rien n’est écrit avant votre confirmation. Le latin et la grande famille suivent ; les noms corrigés à la main ne sont pas touchés. Une règle retenue est réappliquée après chaque import.

## Même père : ajout à un arbre

Filtrez un **nom de famille** et un **Père** (et de préférence le **Grand-père**) : le bouton **Ces personnes descendent du même père…** ouvre un panneau. Cochez les personnes (50 au plus), choisissez l’arbre (celui du nom de famille est proposé) puis le père : une personne déjà dans l’arbre (celles qui ont le même grand-père sont signalées) ou un nouveau père, avec son propre père existant, créé ou aucun. Rien n’est écrit avant votre confirmation. Les personnes sans date de décès sont « vivant : inconnu », donc cachées des membres jusqu’à votre décision. Chaque ajout peut être annulé. La colonne **Dans l’arbre** (oui / non) mène à la fiche de la personne.

## Liens avec les arbres (sans doublon)

Quand un **nom de famille** est filtré, un bandeau donne le nombre de personnes, **dans l’arbre** (avec le pourcentage) et **pas dans l’arbre** — un clic filtre la liste — et les **liens à valider** : des lignes de la population qui correspondent sans doute à une personne déjà présente dans l’arbre (même prénom et même père, grand-père identique quand il est connu des deux côtés, sexe compatible). Le panneau **Liens à valider** les range en **Sûrs** (✔ prénom, père et grand-père : cochés), **Probables** (≈ prénom et père : à cocher vous-même) et **À trancher** (plusieurs candidats, même personne proposée pour plusieurs lignes, « vivant » dans l’arbre mais décédé dans la population, années de décès différentes : choisissez le candidat). **Lier les N sélectionnées** demande une confirmation et peut être annulé (**Annuler cette série**). Une ligne peut aussi être liée seule par **🔗 Lier** dans la liste, et un lien retiré par **Délier**. Les erreurs de saisie sont tolérées : lettres souvent confondues (ت/ث, د/ذ/ز, س/ص, ض/ظ, ح/ه, ق/ك ; ou/u, ch/sh, i/y), espaces, lettre doublée, et une lettre de différence pour les noms d’au moins 5 lettres (محمد et محمود restent distincts). Une personne dont deux des trois noms (prénom, père, nom de famille) sont exacts et le troisième approchant est marquée **~** (« prénom approchant »…) : elle n’est jamais cochée et se trouve dans **À trancher**. Avant **➕ Ajouter**, les personnes peut-être identiques sont montrées avec **🔗 Lier plutôt**. Un lien ne crée ni ne modifie rien dans l’arbre ; une personne de l’arbre n’est liée qu’à une seule ligne. Dans « Ces personnes descendent du même père », les personnes ✔ ou ≈ ne sont plus cochées : liez-les plutôt. Une personne qui n’est pas encore dans un arbre (ni ✔ ni ≈) peut être ajoutée seule par **➕ Ajouter** : l’arbre de son nom de famille est proposé, puis le père (un homme de l’arbre portant le prénom de son père, ceux qui ont le bon grand-père en premier ; un nouveau père, avec son grand-père existant, créé ou aucun ; ou **sans père**, la personne devenant une racine de l’arbre). Une confirmation précède l’ajout, que l’on peut annuler aussitôt.

Le panneau d’ajout (**➕ Ajouter** sur une ligne, ou « Ces personnes descendent du même père ») propose aussi **➕ Nouvel arbre…** : nom arabe (le nom de famille) et nom latin modifiables ; un arbre du même nom est proposé à la place, un nom approchant est signalé. Le **nom de famille (latin)** est proposé (nom latin de l’arbre, sinon celui de la population, sinon la translittération) et peut être corrigé : il est donné à toutes les personnes créées de cette famille. Pour le **père** et le **grand-père**, sont proposés les hommes de l’arbre (🌳, prénom approchant signalé par ~), les lignes de la population qui leur correspondent (👥 même prénom, même père, même nom de famille : « l’ajouter aussi », la ligne est alors liée), une création ou aucun. La **mère** est facultative : les épouses du père sont proposées (💍) ; sinon **Chercher la mère** avec au moins deux noms parmi prénom, nom de famille, père et grand-père (écritures et petites erreurs de saisie tolérées) trouve des femmes des arbres (🌳) et des lignes de la population (👥), ou **Créer la mère**. Elle est inscrite comme mère des personnes ajoutées et comme épouse du père. Un récapitulatif précède la confirmation ; **Annuler cet ajout** retire aussi le mariage, la mère créée et l’arbre créé s’il est resté vide.

## Grande famille

La colonne **Grande famille** (une petite tribu) regroupe plusieurs noms de famille : par exemple « باية الشطي » est une branche de « الشطي ». Le fichier importé ne la contient pas : après chaque import, elle reprend le nom de famille, ou la grande famille d’une règle retenue. La zone **Grandes familles** propose les noms de famille dont une partie est elle-même un nom de la liste (en arabe sans « ال », en latin sans « El / Ben ») ; vous pouvez changer la proposition avant de l’appliquer, et chaque proposition appliquée est retenue pour les imports suivants. Une grande famille réglée à la main sur une personne (✎) n’est jamais remplacée ; l’application propose alors la même pour les autres personnes du même nom. Filtrez la liste par grande famille avec son sélecteur ou d’un clic dans la colonne.

## Statistiques des grandes familles

La zone **Statistiques des grandes familles** classe les 10, 20, 30 ou 50 grandes familles les plus nombreuses, sur un **périmètre** : **Ville de Msaken** (par défaut : les 10 imadas de la ville, celles de la table `msaken_city` de la source, et non toute la délégation), **toute la population** ou **une imada**. Le périmètre de la ville s’étend par **+ Ajouter une imada…** (les imadas de la délégation de Msaken hors ville sont proposées en premier) et se réduit par ✕ sur une imada ; **Revenir à la ville de Msaken** remet les 10 imadas. Il est commun à tous les administrateurs et indiqué dans le titre et les exports (« Ville de Msaken + 2 imada(s) »). La liste des personnes a le même filtre **Périmètre** (ville de Msaken, hors périmètre). La valeur peut être le nombre de personnes, le **% du total** ou le nombre **pour 10 000**, arrondis à un chiffre après la virgule. Le graphique en barres horizontales s’exporte en **PNG** ou **SVG**, avec titre, logo et date ; le tableau donne aussi les noms de famille regroupés et les autres grandes familles. Seuls des totaux sont montrés.

## Arbre

La colonne **Arbre** cherche l’arbre du nom de famille, puis la personne par la chaîne prénom → père → grand-père : **✔** trouvée, **≈** probable (prénom et père), **🌳** arbre du nom seulement, **—** sans arbre. Un clic ouvre la personne ou l’arbre. Rien n’est ajouté aux arbres. Pour une personne déjà ajoutée à un arbre (colonne **Dans l’arbre** : « ✔ oui · nom de l’arbre »), c’est cet arbre qui est affiché.
