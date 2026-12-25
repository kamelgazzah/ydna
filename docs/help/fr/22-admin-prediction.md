---
id: admin-prediction
title: Administration — prédiction de l’haplogroupe (STR)
audience: admin
page: admin
order: 36
keywords: y entier | yfull complet | couverture | document de couverture | profondeur | haplotypes différents | prédiction | prédire | prédicteur | predictor | haplogroupe | str | y-str | modèle | version | zone | j2 | j1 | aiguillage | prérequis | pré-requis | seuil | seuils | statistique | fiable | fiabilité | validation croisée | famille | contrôle | contrôles | mise en service | en service | essai | version d’essai | calibration | méthode | bayes | fréquence | tau | frein | chemin probable | site public | publier | publication | mettre en ligne | en ligne | page publique | predict | github | amélioration | pistes | idées
questions: Comment fonctionne la prédiction de l’haplogroupe ? | Quels sont les prérequis pour construire un modèle de prédiction ? | Pourquoi la construction du modèle est-elle refusée ? | Qu’est-ce qu’une version d’essai ? | Quels contrôles avant la mise en service ? | Comment mettre le prédicteur en ligne sur le site public ? | Comment ajouter la zone J1 ou E ? | Comment améliorer la prédiction ?
---

## La méthode de prédiction
Administration → **Prédiction STR** construit des **modèles** qui prédisent l’haplogroupe Y d’un haplotype STR. Pas d’intelligence artificielle : une statistique classique, déterministe, que l’on peut expliquer ligne par ligne.

1. **Données.** Les kits de la table STR (au moins 12 valeurs) placés dans l’arbre Y-SNP de la **zone** (par exemple YFull J2) : branche du kit, haplogroupe déclaré et sa position. Un kit déclaré « J-L25 » n’apprend que pour J-L25 et ses ancêtres, jamais pour ses sous-branches ; un kit placé par un **test SNP** compte double. Les kits d’un autre haplogroupe (E, R1b, J1 pour J2) servent d’exemples « non zone ». Un kit incohérent (branche et haplogroupe écrit en désaccord) est écarté.
2. **Tables de fréquences.** Pour chaque branche réunissant au moins **5 haplotypes différents** (avec ses sous-branches ; depuis V0.8.136, les apparentés qui partagent un même haplotype sur les marqueurs communs comptent une fois, avant : 5 kits) : la fréquence de chaque valeur de chaque marqueur, avec un petit lissage (une valeur jamais vue n’est pas impossible). Une branche plus petite est fusionnée dans sa branche parente. Le fichier du modèle ne contient que ces fréquences : aucun kit, aucun nom.
3. **Règle de Bayes.** Pour un haplotype, chaque branche reçoit un score : a priori (son effectif) + τ × somme des logarithmes des fréquences de ses valeurs ; les marqueurs absents sont ignorés. τ (le **frein**) corrige la dépendance entre marqueurs (DYS389i/ii, copies de DYS385, familles) ; il est choisi **étage par étage** par validation croisée, jamais moins freiné que l’étage du dessus.
4. **Descente.** D’abord « zone / non zone », puis à chaque branche le choix entre ses sous-branches, tant que la confiance cumulée reste au-dessus du seuil (90 % par défaut) : la réponse est « au moins X » plutôt qu’une branche devinée. Sous ce chemin sûr, le **chemin probable** continue tant que la branche l’emporte sur ses sœurs (≥ 50 %) et que tout le chemin garde au moins 30 %. Un haplotype loin de tous les kits donne « indéterminé ».
5. **Évaluation.** Chaque kit est prédit par un modèle construit **sans sa famille** (validation croisée en 5 parts) : bonne lignée, bonne réponse zone / non zone, précision, profondeur, et fidélité des pourcentages annoncés (un « 90 % » doit avoir raison 9 fois sur 10).

La méthode complète est décrite dans `docs/PREDICTION_HAPLOGROUPES.md`.

## Prérequis vérifiés avant chaque construction
**Vérifier les prérequis** les calcule sans rien construire ; **Construire une nouvelle version** les vérifie toujours d’abord. Un prérequis **bloquant** non rempli refuse la construction : le modèle ne serait pas statistiquement fiable.

Bloquants :
- au moins **100 haplotypes** dans la zone ;
- au moins **20 familles** différentes (la validation croisée met de côté une famille à la fois) ;
- aucune famille au-delà de **50 %** des kits ;
- au moins **2 sous-branches de la racine** avec 5 kits ou plus (sinon il n’y a rien à choisir sous la racine) ;
- au moins **12 marqueurs** présents chez 80 % des kits (le panel Y-12).

Avertissements (la construction se fait, le rapport les montre) : au moins **50 kits hors zone** ; au moins **30 kits placés par un test SNP** ; plus grande famille au plus **20 %** ; kits incohérents écartés au plus **5 %** ; médiane d’au moins **25 valeurs** par kit. Pour information : nombre de branches avec au moins 20 kits (base solide) et avec 5 à 19 kits (prédictibles mais fragiles).

Quand la construction est refusée, **Construire quand même une version d’essai** reste possible pour étudier le modèle : la version porte l’étiquette **Essai** et ne peut **jamais** être mise en service. Le rapport de chaque version rappelle ses prérequis.

## Contrôles avant la mise en service
Le rapport d’une version affiche ses **contrôles** :
- **bonne lignée** d’au moins **85 %** (kits de la zone dont la branche prédite est sur leur lignée) ;
- **bonne réponse « zone / non zone »** d’au moins **95 %** ;
- pour l’aiguillage : **bonne zone choisie** d’au moins **95 %** ;
- **excès de confiance** d’au plus **5 points** : dans chaque tranche d’au moins 50 étapes, le pourcentage annoncé ne doit pas dépasser de plus de 5 points la part réellement juste.

**Mettre en service** une version qui n’atteint pas ces contrôles, ou qui est moins bonne que la version en service (plus de 0,5 point en dessous), demande une confirmation, notée au journal. Une version d’essai est toujours refusée.

## Mettre le prédicteur en ligne sur le site public, étape par étape
1. **Préparer** : l’arbre Y-SNP de la zone existe (par exemple YFull J2) et les haplotypes STR sont importés (menu **🧬 STR**). Sur le serveur, le jeton GitHub du site (`GITHUB_DNA_TOKEN`) doit être réglé ; sinon la page indique « Publication impossible ».
2. **Vérifier les prérequis** : Administration → **Prédiction STR**, choisissez la zone, **Vérifier les prérequis**. Corrigez ce qui bloque (importer des kits, relier des kits testés SNP, corriger les incohérences).
3. **Construire** : **Construire une nouvelle version** (note de version facultative). La barre suit le calcul (environ une minute pour J2) ; vous pouvez quitter la page et revenir.
4. **Lire le rapport** : contrôles, prérequis, fidélité des pourcentages, frein par étage, branches atteintes. **Essayer** avec quelques haplotypes connus.
5. **Mettre en service** la version. L’ancienne version en service est archivée (elle reste téléchargeable).
6. **Plusieurs zones** (J2 et J1, par exemple) : choisissez **Aiguillage** dans la liste des zones, construisez-le et mettez-le en service ; reconstruisez-le à chaque nouvelle zone.
7. **Aperçu de la publication** (bloc **Site public**) : la liste des fichiers, nouveaux ou modifiés, et les avertissements (aiguillage absent ou incomplet).
8. **Publier sur le site** : un seul commit dans le dépôt du site (`predict/index.json`, les modèles en service, `js/predict-core.js`, `js/predict-svg.js`). La GitHub Action du site le met en ligne en quelques minutes. Si rien n’a changé, rien n’est écrit.
9. **Vérifier la page publique** : menu **Ressources** → **Prédiction d’haplogroupe (STR)** (`predict_fr.html` et les autres langues) ; le bouton **Exemple** remplit un haplotype modal. Si l’ancienne version s’affiche encore, rechargez la page sans cache (Ctrl+F5).
10. **Copie locale du site** : après une publication en production, faites `git pull` dans le dossier local du site. En local, SmartDNA écrit dans le dossier du site (`SITE_LOCAL_DIR`) au lieu de GitHub.

Pour **revenir à une version précédente** : **Mettre en service** la version archivée, puis **Publier sur le site**. Pour **mettre à jour** : nouvelles données → nouvelle version → mise en service → publication.

## Ajouter une zone (J1, E, R…) et l’aiguillage
Une zone est un arbre Y-SNP dont la racine est l’haplogroupe (J1, E, R…). Importez son arbre et ses haplotypes STR, puis suivez les mêmes étapes : prérequis, construction, rapport, mise en service. Dès qu’il y a **deux zones en service**, construisez l’**Aiguillage** : un modèle à un étage qui choisit d’abord la zone (ou « autre haplogroupe »), avant le modèle de cette zone. Il apprend sur les kits de chaque zone tels que les étiquette le modèle de la zone ; un kit présent dans deux zones (arbres emboîtés) est écarté. Reconstruisez l’aiguillage à chaque zone ajoutée, puis republiez : la page publique affiche la liste des zones disponibles.

## Pistes d’amélioration (sans IA)
Toujours des méthodes statistiques classiques, chacune mesurée par la validation croisée avant d’être gardée :
1. **Poids par vitesse de mutation** : un marqueur lent (DYS393, DYS426) pèse plus qu’un marqueur rapide (DYS449, CDY).
2. **Marqueurs liés** : DYS389ii compté comme DYS389ii − DYS389i ; copies de DYS385, DYS464, CDY traitées ensemble.
3. **Familles pondérées** : une famille de n kits compte pour √n, pour qu’une grande famille ne domine pas sa branche.
4. **Recalibrage** : corriger les pourcentages annoncés à partir du tableau « annoncé / réellement juste ».
5. **Fiabilité par panel** : mesurer séparément Y-12, Y-25, Y-37, Y-67 et Y-111, et l’afficher au visiteur.
6. **Deuxième avis par distance génétique** : les kits les plus proches (pas à pas) confirment ou nuancent la branche prédite.
7. **SNP conseillé** : quand la descente s’arrête, indiquer le SNP qui départage les branches en concurrence.
8. **Choix de l’a priori** : effectifs des kits (actuel), uniforme, ou fréquences connues dans la population.
9. **Kits testés SNP** : relier les kits placés par un test SNP (aujourd’hui peu nombreux) donne les seules branches certaines.

L’aiguillage entre les zones (V0.8.119) est déjà en place.

## Évaluer un prédicteur sur des haplotypes choisis

Depuis la page **🧬 STR**, filtrez les kits comme d’habitude (branche cliquée dans la **🌳 Synthèse par branche**, projet, lot, article, **Test SNP**, étiquette, recherche, **Importés après le …**), puis **🧪 Évaluer un prédicteur sur ces n kits** ; le bouton 🧪 d’une ligne de la synthèse prend les kits de cette branche. Choisissez la **version** (celle en service par défaut, ou un brouillon, ou l’aiguillage), un titre, au besoin **seulement les kits importés après la construction de la version** (des kits que le modèle n’a jamais vus) et un **échantillon au hasard** (la même graine redonne le même échantillon). Un avertissement indique la part des kits déjà présents quand la version a été construite : leur note est trop flatteuse.

Le calcul se fait à part, avec une barre de progression. Chaque kit est prédit puis comparé avec son **haplogroupe enregistré** (branche où il est placé, sinon haplogroupe écrit et sa position) :

| Résultat | Points |
|---|---|
| Exact (même branche) | 1 |
| Plus fin et compatible (kit seulement « au moins X ») | 1 |
| Moins précis, sur la bonne lignée | niveau prédit ÷ niveau enregistré |
| Indéterminé, trop peu de marqueurs | 0,2 |
| Faux (autre lignée, mauvaise zone, zone / hors zone faux) | 0 |
| Haplogroupe enregistré inconnu | non comparable, hors note |

**Note sur 10** = 10 × moyenne des points. L’évaluation est enregistrée avec sa date, son auteur, la version et les filtres. Le bloc **🧪 Évaluations** (en bas de cette page) donne la liste ; **Détail** : bonne lignée, erreurs, indéterminés, note des kits testés SNP, note des kits nouveaux, fidélité des pourcentages annoncés, note par branche, liste des kits (filtre par résultat, les faux d’abord) ; **CSV** ; cochez deux évaluations pour les **comparer** (kits communs mieux, moins bien, pareil). Réservé aux administrateurs ; rien n’est publié.

**Liens et causes dans la liste des kits** (V0.8.127) : les en-têtes **Haplogroupe écrit**, **Enregistré**, **Prédit**, **Probable** et **% annoncé** s’expliquent au survol. Chaque haplogroupe de ces colonnes qui existe dans l’arbre Y-SNP est un lien qui ouvre, dans un nouvel onglet, l’arbre avec cette branche sélectionnée ; un haplogroupe écrit reconnu par son SNP ou un alias mène à sa branche, sinon il reste en texte (info-bulle « absent de l’arbre » ou « au-dessus de la racine »). Sous le résultat, la **cause** : pour un **faux**, pas la même branche (avec l’**ancêtre commun**, lui aussi un lien, et le nombre de niveaux qui séparent l’enregistré et le prédit de cet ancêtre), autre zone, enregistré ou prédit hors zones, plus fin qu’un SNP testé, aucune branche prédite ; pour un **moins précis** ou un **plus fin**, le nombre de niveaux d’écart. Avec le filtre « Faux », un second filtre choisit la cause (avec le nombre de kits). Le CSV a une colonne **Pourquoi**. Les causes sont calculées à l’affichage avec l’arbre tel qu’il est aujourd’hui ; l’évaluation enregistrée ne change pas.

**Filtres et pourcentages de la liste des kits** (V0.8.128) : au-dessus de la liste, trois filtres qui se combinent avec le résultat et la cause. **Haplogroupe écrit** : tapez le début, des suggestions proposent les écritures de l’évaluation avec leur nombre de kits ; case « écritures plus longues aussi » cochée = J-L192 trouve aussi J-L192.1, J-L192*… ; décochée = seulement l’écriture exacte. **N° de kit** : une partie du numéro, espaces et tirets ignorés. **Nom** : latin ou arabe, sans tenir compte des accents ni de la forme du alif ; le nom est lu dans le kit au moment de l’affichage (colonne **Nom**), il n’est pas gardé dans l’évaluation. Dès qu’un filtre est posé, une ligne donne pour ces kits : leur nombre, la note /10, la part de bonne lignée et le % de chaque résultat (parmi les kits comparables). Le tableau repliable **Par haplogroupe écrit** donne les mêmes chiffres pour chaque écriture, triable par colonne ; un clic sur une écriture filtre la liste sur elle. L’export CSV suit les filtres (sans les noms).

**Schéma d’un kit** (V0.8.129) : pour un kit **faux** (autre branche ou plus fin qu’un SNP), **moins précis** ou **plus fin**, le bouton 🌳 à côté du résultat déplie sous la ligne un petit arbre qui part de l’**ancêtre commun** et descend jusqu’aux branches **enregistrée**, **prédite**, **probable** et à la position de l’haplogroupe **écrit**. Chaque marque a sa couleur et son texte. Les branches sans embranchement s’écrivent sur une ligne « A › B › C » ; au-delà de cinq, le milieu est replié (« … n … », un clic l’affiche). Chaque branche ouvre l’arbre Y-SNP dans un nouvel onglet. Quand l’haplogroupe écrit est absent de l’arbre, une note le rappelle : l’enregistré vient alors de la position du kit (test SNP, chaîne d’ancêtres…) et mérite d’être vérifié si la prédiction semble juste. Un second clic sur 🌳 replie le schéma.

**Fiabilité par branche finale et recommandations** (V0.8.130) : dans le détail d’une évaluation, deux sections repliables. **🌿 Fiabilité par branche finale** : une ligne par branche finale (la plus basse qui a des kits) avec, pour elle (n) et ses ancêtres n-1, n-2, n-3, le nombre de kits, le nombre d’**haplotypes différents** (valeurs différentes sur les marqueurs communs de la zone : des kits identiques, souvent d’une même famille, n’apportent rien de plus) et, quand l’évaluation a au moins 5 kits dessous, la bonne lignée mesurée. **Fiable jusqu’à** : la première branche, en remontant, qui a au moins 10 haplotypes différents et au moins 85 % de bonne lignée mesurée (sinon « estimé »). **Pour descendre d’un niveau** : combien d’haplotypes différents ajouter sous la branche suivante, ou des kits testés SNP / à 111 marqueurs si elle en a assez mais reste sous 85 %. Filtre par nom de branche, tri, export CSV. **💡 Recommandations** : les plus utiles d’abord, chacune avec ce qui existe déjà (kits et haplotypes différents de la branche et de sa branche mère) et ce qu’il faut ajouter ; branches sœurs souvent confondues ; panels de marqueurs trop courts ; haplogroupes écrits absents de l’arbre ; kits prédits plus bas qu’un test SNP (« Voir ces kits ») ; pourcentages annoncés trop optimistes ; puis les résultats selon le nombre de marqueurs. Règles fixes, sans IA, sur les données du moment : ce sont des estimations prudentes, à vérifier par une nouvelle construction et une nouvelle évaluation.

**Document de méthode** (V0.8.130) : le bouton **📄 Document de méthode** en haut de la page Prédiction STR ouvre la méthode de prédiction et d’évaluation rédigée pour un futur article scientifique, en **français** ou en **anglais** (formules, estimation du frein τ, barème, analyse des erreurs, fiabilité par branche, prérequis, résultats préliminaires, limites, éthique, références à vérifier), avec **⤓ Télécharger (.md)**. Lien direct : `/admin?method=fr#prediction` ou `/admin?method=en#prediction`. Réservé aux administrateurs ; les fichiers sont dans `docs/` du dépôt.

## « Y entier » et document de couverture
**Y entier** (V0.8.136) : dans la liste des zones, **Y entier — arbre YFull complet** construit un modèle sur tout l’arbre YFull complet (Administration → Phylogénie → 🌍 Inclure YFull complet). Tous les kits de la table STR y trouvent leur place : kits placés dans J2 ou J-SK1382 (par le rattachement à l’arbre de référence), haplogroupes écrits (E-M81, R1b…) retrouvés par nom ou par SNP. La démarche est la même : prérequis, construction (plusieurs minutes, calcul à part, mémoire limitée par `PREDICT_WORKER_MB`, 320 Mo par défaut), rapport, mise en service, publication.

**Profondeur** : une branche entre dans le modèle quand elle réunit au moins **5 haplotypes différents** ; la prédiction va donc aussi profond que les haplotypes disponibles le permettent, pas plus. Un haplogroupe peu représenté s’arrête à un niveau élevé ; il descend quand de nouveaux haplotypes sont importés et qu’une nouvelle version est construite.

**Passage au modèle spécialisé** : quand le chemin sûr de « Y entier » atteint la racine d’une zone en service (J2), le modèle de cette zone prend la suite, s’il va au moins aussi profond. Y entier en service remplace l’ancien aiguillage sur le site public et dans « Prédire les kits ». Une zone ajoutée après la construction de Y entier demande une nouvelle version de Y entier (l’aperçu de la publication le signale).

**📄 Couverture** : chaque version a son **document de couverture**, figé avec elle : données utilisées (kits, haplotypes différents, familles, marqueurs), règle de profondeur, mesure par validation croisée ; par grand haplogroupe (J2, J1, R1, E…) le nombre de kits, les branches prédites, la profondeur maximale, la branche la plus fine et la précision mesurée ; la liste des branches connues ; les limites (haplogroupes sans branche propre, absents, marqueurs rares) ; les changements depuis la version précédente. Il s’ouvre par **📄 Couverture** sur chaque version, sous un résultat d’**Essayer**, et sur la page publique de prédiction (un bouton par modèle). Il existe en 5 langues et s’imprime (ou s’enregistre en PDF). Aucun nombre inférieur à 5 n’y est écrit.

**Prédiction d’un kit : où calculer** (bouton 🔮 de la page STR) : **Automatique** (par défaut) calcule dans le **navigateur** quand le prédicteur choisi pèse au plus le seuil (10 Mo par défaut ; avec « En service », la somme des modèles utilisés), sinon sur le **serveur**. Dans le navigateur, le fichier du modèle est téléchargé une fois (compressé) puis gardé : le serveur est déchargé et les kits suivants vont plus vite ; seule la comparaison avec l’haplogroupe du kit est demandée au serveur. **Toujours dans le navigateur** ou **Toujours sur le serveur** forcent le choix. Si le navigateur échoue (mémoire, réseau), le serveur prend le relais ; la fenêtre indique où le calcul a eu lieu.

## Prédicteur autonome : frein par haplogroupe et égalité de précision
**Pourquoi** (V0.9.7) : un modèle large (« Y entier ») donnait sous J2 des confiances plus basses qu’un modèle de J2 seul, avec les mêmes kits J2. Le frein τ y était choisi **par étage absolu de l’arbre**, en commun pour tous les haplogroupes : une décision de J2 au 24ᵉ étage de l’arbre complet prenait le τ prudent des branches profondes de tout l’arbre (0,1), alors que le modèle de J2 la prenait au 11ᵉ étage avec un τ plus élevé (0,15). Le mécanisme complet et les deux solutions (passage de main ou modèle autonome) sont dans le document de méthode, section 3.9.

**Frein par haplogroupe** : à chaque construction, chaque décision de la validation croisée est rangée par **grand haplogroupe** (J2, J1, R1, E…; dans l’arbre FTDNA, J-M172 = J2, R-M173 = R1…, sinon la lettre : B, C…) et par **profondeur sous cet haplogroupe**. Chaque haplogroupe qui réunit au moins **300 décisions** à une profondeur reçoit son propre τ à cette profondeur (jamais moins freiné que la profondeur au-dessus) ; les profondeurs suivantes gardent le dernier τ. Les autres haplogroupes gardent le **frein par étage**. La prédiction choisit le τ de l’haplogroupe de la branche où se fait le choix. Le rapport de la version montre le tableau **Frein par haplogroupe (τ)**, et le document de couverture le cite. Les versions construites avant la V0.9.7 continuent de fonctionner avec leur frein par étage ; une nouvelle construction est nécessaire pour en profiter.

**Égalité de précision** : pour une version « Y entier », le rapport compare, sous le départ de chaque modèle spécialisé (J2), les kits prédits par Y entier **seul** au modèle spécialisé **en service** sur ses propres kits : bonne lignée, aussi précise, profondeur moyenne. Un écart de plus de **2 points** (au profit du modèle spécialisé) est signalé ⚠. Ce contrôle ne bloque pas la mise en service : tant que le modèle spécialisé est meilleur, le passage de main garde sa réponse. Quand l’écart est nul, Y entier est autonome sous cette zone.
