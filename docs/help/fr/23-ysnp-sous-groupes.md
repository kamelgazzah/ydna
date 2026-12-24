---
id: ysnp-sous-groupes
title: Phylogénie Y-SNP — sous-groupes d’un projet, noms FTDNA et haplogroupe prédit
audience: member
page: ysnp
order: 26
keywords: sous-groupe | sous-groupes | subgroup | subgrouping | member subgrouping | regroupement | grouper | projet | projet ftdna | administrateur de projet | niveau | niveaux | branche de départ | branche commune | taille minimale | automatique | non affiné | remonté | autres | ftdna | yfull | nom ftdna | nomenclature | équivalent | snp équivalent | j-ft | recherche | adopter | csv | export | prédiction | prédire | haplogroupe prédit | prédit | adopter la prédiction | périmée | affine | contraire | probable
questions: Comment répartir les kits d’un projet en sous-groupes ? | Quel niveau de sous-groupes choisir ? | Que veut dire « Automatique » ? | Que sont les kits « restés plus haut » ? | Pourquoi une branche porte-t-elle deux noms, YFull et FTDNA ? | D’où vient le nom FTDNA d’une branche ? | Pourquoi la recherche de J-FT… trouve-t-elle une branche au nom différent ? | Comment corriger le nom FTDNA d’une branche ? | Comment prédire l’haplogroupe des kits d’un projet ? | Que veut dire une prédiction « périmée » ? | Comment adopter un haplogroupe prédit ?
---

## Sous-groupes d’un projet
Le menu **👥 Sous-groupes** (administrateur et contributeurs des arbres, comme le menu 🧬 STR) range les kits d’un **projet** d’après la phylogénie Y-SNP, comme le fait un administrateur de projet FTDNA (« member subgrouping »). Le projet compte les kits de ses lots d’import et ceux qui l’ont rejoint plus tard (ajoutés à la main dans le menu 🧬 STR).

Choisissez le **projet**, puis l’**arbre** (le plus grand par défaut, J2 par exemple : les kits de J-SK1382 y sont aussi placés). Chaque kit est placé sur sa branche : la branche donnée dans l’arbre, sinon celle de l’haplogroupe écrit dans le fichier d’import (« au moins là »). Rien n’est enregistré : la page calcule une proposition à chaque réglage.

La **branche de départ** est par défaut la branche commune la plus basse des kits placés ; vous pouvez en taper une autre (les kits qui ne sont pas dessous vont dans « Hors de la branche de départ »).

## Choisir le niveau
Le tableau **Propositions** compare plusieurs découpages : **Niveau 1** (les sous-branches directes de la branche de départ : peu de grands groupes), **Niveau 2**, **Niveau 3**… (de plus en plus de petits groupes), et **Automatique**. Pour chacun : le nombre de **groupes**, le **plus grand groupe**, les **groupes d’un seul kit**, et les **kits restés plus haut**.

**Taille minimale d’un groupe** : un groupe plus petit remonte dans sa branche mère, qui devient « J-X (autres) ».

**Automatique** : une branche n’est partagée que si au moins deux de ses sous-branches ont la taille minimale ; les groupes n’ont donc pas tous le même niveau (une lignée riche est découpée plus finement).

**Kits restés plus haut** : leur haplogroupe s’arrête au-dessus du niveau choisi (test moins affiné), ou leur sous-branche était trop petite et a été remontée. Ils restent dans le groupe de la branche qu’ils atteignent.

## Lire les groupes
Pour chaque groupe : le nom **YFull**, le nom **FTDNA** en dessous, l’âge estimé (TMRCA), le nombre de kits et la part du projet, combien sont **sur la branche même** et combien **plus bas**. **▸ Kits** déplie la liste (code du kit, haplogroupe écrit, position, origine, pays) ; **Arbre Y-SNP** ouvre la branche ; **🧬 STR** ouvre le tableau STR filtré sur ce projet et cette branche.

À part : **Au-dessus de la racine de l’arbre**, **Haplogroupe inconnu de l’arbre** (à rattacher par un alias dans Administration), **Sans haplogroupe**, **Placés dans un autre arbre**. Un même code de kit importé plusieurs fois compte une seule fois (sa position la plus basse).

**⇩ CSV** (administrateur) : la proposition affichée, un kit par ligne avec son groupe ; l’export est noté dans le journal de l’arbre.

## Noms YFull et FTDNA
YFull et FTDNA nomment souvent la même branche d’après deux SNP **équivalents** (même branche, mutations différentes) : J-Y67890 chez YFull, J-FT12345 chez FTDNA. L’arbre Y-SNP suit YFull ; le nom FTDNA s’affiche **en dessous**, en petit (option **Noms FTDNA** au-dessus de l’arbre ; dans la vue Arbre, au survol).

D’où vient-il ? 1) le nom donné par l’administrateur dans la fiche de la branche (FTDNA Discover → **Modifier**), ou « Masquer » s’il n’y en a pas ; 2) sinon, pour les éditeurs de l’arbre, un nom **déduit des kits** (en italique) : l’haplogroupe écrit dans les fichiers d’import que l’application a placé sur cette branche par un de ses SNP autre que le nom YFull, celui du plus grand nombre de kits. La fiche dit « déduit des haplogroupes écrits de n kit(s) » ; **Adopter** l’enregistre comme nom donné. Un lien partagé public n’affiche que les noms donnés.

## Chercher J-SNP dans l’arbre
La recherche de l’arbre Y-SNP accepte un haplogroupe écrit à la façon de FTDNA : **J-FT12345** trouve la branche qui porte le SNP FT12345, même si YFull l’appelle d’après un autre SNP (le préfixe J-, J2a-… est ignoré pour comparer aux SNP et à leurs alias). Le résultat indique « via FT12345 ». Le nom FTDNA d’une branche se cherche aussi. Les kits importés suivent la même règle depuis V0.8.113.

## Haplogroupe prédit des kits
Sur la page 🧬 STR, l’administrateur peut faire **prédire l’haplogroupe** des kits d’un projet encore loin des branches finales (J2, J-M172, J-Z7700…). Bouton **🔮 Prédire l’haplogroupe** : choisissez le **projet** ; le tableau donne, pour chaque haplogroupe (position) de ses kits, le nombre de **niveaux de branches connues dessous** (0 = branche finale), le nombre de kits, ceux testés SNP et ceux déjà prédits. Sont cochés ceux qui ont au moins **n niveaux** dessous (3 par défaut, modifiable, cases à cocher une à une). Options : kits à haplogroupe inconnu ou sans haplogroupe, laisser les kits testés SNP (par défaut), refaire les prédictions encore à jour. Le calcul utilise les **modèles en service** (Administration → Prédiction STR), en tâche de fond.

La colonne **Haplogroupe prédit** donne la branche (lien vers l’arbre), sa probabilité, le chemin **probable** plus bas (jamais donné pour sûr) et la comparaison avec la position du kit : **✓** affine (plus bas, dans la même lignée), **=** identique, **↑** moins précise, **✗** contraire (à vérifier), **＋** le kit n’avait pas de position. Une prédiction est **périmée** quand les valeurs STR du kit ou le modèle en service ont changé. Le filtre « prédiction » isole chaque cas ; l’export CSV donne aussi la prédiction.

**Adopter** (administrateur) range le kit sur la branche prédite, origine **Prédit (STR)** avec la probabilité ; l’haplogroupe écrit ne change jamais. Un par un dans la colonne, ou en cochant les kits avec le filtre « prédiction » puis **Adopter la prédiction (n)**. Refusé pour un kit testé SNP, une prédiction périmée ou moins précise que la position, ou une branche absente de l’arbre du kit. Noté dans le journal ; **↶ Annuler** remet les kits à leur place.

**Un seul kit** : sur chaque ligne du tableau STR, **📋** copie l’haplotype du kit (« DYS393=13, DYS390=24, … », ordre FTDNA), à coller par exemple dans la page de prédiction du site ; **🔮** (administrateur) ouvre la fenêtre de prédiction du kit. Choisissez le **prédicteur** : ceux **en service** ensemble (par défaut), ou une version précise d’une zone, brouillon compris, pour l’essayer. La fenêtre donne l’haplogroupe prédit et sa probabilité, le chemin probable, le chemin sûr et l’hésitation au niveau suivant, puis la **comparaison avec l’haplogroupe du kit** (sa position, sinon l’haplogroupe déclaré, cherché dans l’arbre de la prédiction) : **=** identique, **✓** plus précise (n niveaux dessous), **↑** moins précise sur la même lignée, **✗** en désaccord avec la branche commune. C’est une consultation : rien n’est enregistré. Le calcul se fait dans le navigateur ou sur le serveur selon la taille du prédicteur (réglage dans Administration → Prédiction STR).

Dans **👥 Sous-groupes**, la case **🔮 Utiliser l’haplogroupe prédit** range sur la branche prédite les kits restés plus haut (ou sans position) ; ils sont marqués 🔮.
