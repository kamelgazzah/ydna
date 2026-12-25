# Prédiction de l’haplogroupe du chromosome Y à partir des marqueurs STR : méthode et évaluation

*Document de méthode, base d’un futur article. Version du logiciel décrite : SmartDNA V0.8.131 (2026-12-23).
Nom du prédicteur provisoire : « Y-STR Predictor by SmartDNA ». Version anglaise : `METHODOLOGY_STR_PREDICTION.md`.*

*Accès dans SmartDNA (administrateurs) : **Administration → Prédiction STR → 📄 Document de méthode** (français ou anglais,
lecture et téléchargement du fichier Markdown). Lien direct : `/admin?method=fr#prediction` ou `/admin?method=en#prediction`.*

> État : brouillon de travail. Les chiffres de la section 9 sont des mesures préliminaires sur les données locales ; ils devront
> être recalculés sur le jeu de données final, figé et décrit, avant toute soumission. Les références (section 14) sont à
> vérifier et à compléter.

---

## Résumé

Les tests Y-STR (12 à 111 marqueurs microsatellites) sont beaucoup plus répandus que les tests SNP, mais ils ne donnent pas
directement la position d’un homme dans l’arbre phylogénétique du chromosome Y. Nous décrivons une méthode de prédiction de
l’haplogroupe à partir d’un haplotype Y-STR. La méthode est hiérarchique et bayésienne, à fréquences alléliques lissées. Elle est
entièrement déterministe et explicable, et elle s’exécute dans un navigateur à partir d’un fichier de modèle ne contenant que des
agrégats. Le modèle descend l’arbre de référence (YFull) branche par branche, tant que la probabilité cumulée du chemin reste
au-dessus d’un seuil (0,9). Il répond « au moins X » plutôt que de deviner une branche trop profonde. La dépendance entre
marqueurs est corrigée par un exposant de tempérance τ, choisi niveau par niveau de l’arbre par validation croisée groupée par
famille. Nous définissons un protocole d’évaluation en deux volets : (i) validation croisée interne à la construction et
(ii) évaluation externe sur des haplotypes choisis, avec un barème qui distingue réponse exacte, plus fine, moins précise,
indéterminée et fausse. Ce protocole inclut une analyse de chaque erreur (ancêtre commun le plus récent entre branche enregistrée
et branche prédite). Une première mesure sur l’haplogroupe J2 (6 071 haplotypes, 730 branches, 102 marqueurs) donne 99,5 % de
bonne attribution J2 / non-J2 et 92 à 93 % de prédictions sur la bonne lignée, avec des probabilités annoncées fidèles.

---

## 1. Introduction

### 1.1 Contexte
L’haplogroupe du chromosome Y se définit par des polymorphismes nucléotidiques (SNP) ; sa détermination exacte demande un test
SNP ciblé ou un séquençage. Les marqueurs STR, qui mutent beaucoup plus vite, sont proposés par les sociétés de généalogie
génétique depuis plus longtemps et à moindre coût. De très nombreux hommes n’ont donc qu’un haplotype STR, avec parfois un
haplogroupe grossier (« J2 », « J-M67 ») déclaré ou estimé. Comme les haplotypes d’une même lignée se ressemblent, la
distribution des allèles STR porte une information sur la branche. Cette information est diluée par l’homoplasie (des lignées
différentes atteignent la même valeur) et par la dépendance entre marqueurs.

### 1.2 Objectif
À partir d’un haplotype Y-STR (12 à 111 marqueurs, valeurs manquantes permises), dire :
1. si l’homme appartient à la **zone** du modèle (par exemple J2) ou non ;
2. si oui, la **branche la plus profonde** de l’arbre de référence que l’on peut affirmer avec une confiance donnée, avec une
   probabilité, une seconde hypothèse et les marqueurs qui ont le plus pesé ;
3. éventuellement, un **chemin probable** plus profond, présenté comme tel (sans certitude).

### 1.3 Contraintes de conception
- **Explicabilité** : statistique classique et déterministe, sans apprentissage profond ni IA générative ; chaque décision se
  décompose en contributions de marqueurs lisibles.
- **Portabilité** : un fichier de modèle JSON et une fonction JavaScript sans dépendance (`shared/predict.js`), exécutée dans le
  navigateur du visiteur ; aucune donnée saisie n’est envoyée.
- **Confidentialité** : le modèle publié ne contient que des effectifs agrégés par branche (au moins 5 kits par branche).
- **Évolutivité contrôlée** : chaque version se reconstruit à partir des données à jour, selon la même méthode. Elle n’est mise
  en service qu’après des prérequis sur les données et des contrôles de qualité sur son évaluation.

---

## 2. Données

### 2.1 Sources
- Haplotypes Y-STR importés de **projets publics** (projets d’haplogroupe ou géographiques, format des projets FTDNA) et de
  **tableaux d’articles scientifiques** (lot d’import relié à l’article ; marqueurs de la première ligne du tableau).
- **Arbre de référence** : arbre YFull de la zone (par exemple J2), importé et tenu à jour. Les arbres plus petits, comme
  J-SK1382, s’y ancrent comme sous-arbres.
- Pour chaque kit : valeurs STR ; haplogroupe **écrit** dans la source ; éventuellement une **position** dans l’arbre, avec son
  type de preuve (`snp` = placé par un test SNP ; sinon déclaré).

### 2.2 Critères d’inclusion
- au moins **12 valeurs STR** par kit pour l’apprentissage ;
- valeurs normalisées : les marqueurs multi-copies (DYS385, DYS464, CDY, DYF387S1…) sont traités comme une **valeur composée**
  dont les copies sont triées (« 11-14 ») ;
- kit **incohérent** exclu : position placée et haplogroupe écrit sur deux lignées différentes de l’arbre ;
- kit sans haplogroupe utilisable exclu.

### 2.3 Étiquetage (la « vérité » d’apprentissage)
Chaque kit reçoit une étiquette `ℓ` (une branche de l’arbre de la zone) et un indicateur d’exactitude `e ∈ {0,1}` :
- **branche placée** : la branche du kit dans l’arbre de la zone, ou son ancre quand le kit est dans un sous-arbre ancré ;
  `e = 1` seulement si la preuve est un test SNP ;
- **haplogroupe écrit** : sa résolution dans l’arbre (nom de branche, SNP ou alias ; à défaut, une **chaîne d’ancêtres**
  renseignée par l’administrateur pour les écritures inconnues de l’arbre) ; `e = 0` ;
- si les deux existent : la plus profonde quand l’une est sous l’autre, sinon le kit est incohérent ;
- **hors zone** : haplogroupe écrit d’un autre clade (E-M81, R1b, J1 pour la zone J2) ; ces kits forment la classe « non-zone ».

Règle essentielle : un kit déclaré en `ℓ` sans test SNP (`e = 0`) est seulement « **au moins** en `ℓ` ». Il apprend pour
`ℓ` et ses ancêtres, jamais pour les sous-branches de `ℓ`, car le test n’a peut-être pas été affiné.

### 2.4 Groupes (familles)
Les haplotypes d’une même famille sont presque identiques et gonfleraient artificiellement les scores s’ils étaient répartis
entre apprentissage et test. Chaque kit reçoit donc un **groupe** : nom de famille, sinon dernier mot du nom, sinon projet du
lot d’import. Toutes les validations croisées sont **groupées** : un groupe entier est soit en apprentissage, soit en test.

---

## 3. Modèle

### 3.1 Zone de prédiction
Soit `𝒯` l’arbre de la zone, de racine `r`. Pour chaque branche `b`, notons `N_b` le nombre de kits dont l’étiquette
est `b` ou une branche sous `b`. La **zone de prédiction** est
`𝒜 = { b ∈ 𝒯 : N_b ≥ m }`, avec `m = 5`. Une branche hors de `𝒜` est fusionnée avec son
ancêtre le plus proche dans `𝒜`.

**Haplotypes différents (V0.8.136).** Depuis la V0.8.136, `N_b` compte les **haplotypes différents** et non plus les kits :
deux kits sous `b` qui ont les mêmes valeurs sur les **marqueurs communs** `𝓜_c` (présents chez au moins 80 % des kits de la
zone ; à défaut, les 12 plus fréquents) comptent une fois, une valeur absente faisant partie de l’haplotype. Les apparentés
d’une même famille, souvent identiques sur ces marqueurs, ne suffisent donc plus à ouvrir une branche : la profondeur suit ce
que les données distinguent réellement. Les tables de fréquences (3.2) gardent tous les kits. La classe « reste » suit la
même règle.

**Classe « reste ».** Pour une branche `b ∈ 𝒜` qui a des enfants dans `𝒜`, la classe `b*` regroupe les
kits sous `b` qui ne sont dans aucun de ces enfants : kits des petites sous-branches fusionnées, ou kits placés exactement en
`b` par un test SNP. Elle n’existe que si elle compte au moins `m` kits. Un kit seulement « au moins `b` » (`e = 0`, étiquette
`b`) n’entre pas dans `b*`, puisqu’on ne sait pas s’il est dans un enfant.

### 3.2 Tables de fréquences
Pour chaque classe `c` (branche de `𝒜`, classe reste, ou classe non-zone) et chaque marqueur `j`, on compte les
valeurs observées chez les kits de `c` (la branche **et toutes ses sous-branches**). Un kit placé par test SNP compte avec un
poids `w = 2`, un kit déclaré avec `w = 1`.

La probabilité lissée de la valeur `v` du marqueur `j` dans la classe `c` est

```
P(v | c, j) = ( n_cj(v) + α ) / ( n_cj + α · (V_j + 1) )
```

où `n_cj(v)` est l’effectif pondéré de la valeur `v`, `n_cj` l’effectif des kits de `c` ayant une valeur pour `j`, `V_j`
le nombre de valeurs distinctes du marqueur dans tout le jeu, et `α = 0,5`. Le « `+1` » réserve une masse aux valeurs
jamais vues.

### 3.3 Score d’une classe
Pour un haplotype `h` dont l’ensemble des marqueurs renseignés est `M(h)` (les marqueurs absents sont ignorés), la
log-vraisemblance d’une classe est
`ℒ(c) = Σ_{j ∈ M(h)} log P(h_j | c, j)`.

À un nœud de décision qui oppose les classes `c_1, …, c_K` (les enfants d’une branche, plus éventuellement sa classe
reste), le score est

```
s(c_k)     = log( (N_ck + 1) / (Σ_i N_ci + K) )  +  τ_L · ℒ(c_k)
P(c_k | h) = exp(s(c_k)) / Σ_i exp(s(c_i))
```

c’est-à-dire une règle de Bayes avec un a priori proportionnel aux effectifs (lissé de Laplace) et une vraisemblance
**tempérée** par l’exposant `τ_L ∈ (0, 1]` propre au niveau `L` de la décision.

**Pourquoi tempérer.** Le produit des probabilités marqueur par marqueur suppose les marqueurs indépendants conditionnellement
à la branche (« Bayes naïf »). C’est faux : DYS389ii contient DYS389i, les copies de DYS385 sont liées, et des haplotypes
apparentés partagent des blocs de valeurs. Sans correction, les probabilités sont trop extrêmes (99,9 % là où la réalité est
80 %). L’exposant `τ` revient à compter chaque marqueur comme une fraction d’observation indépendante. Il est estimé sur les
données (section 4).

### 3.4 Descente hiérarchique
1. **Zone / non-zone** (niveau 0) : décision entre la racine `r` et la classe non-zone. Si `P(r | h) < 0,5`, la réponse
   est « hors zone ».
2. **Descente** : à partir de `r`, on choisit à chaque niveau la classe la plus probable parmi les enfants. La **confiance
   cumulée** du chemin est le produit des probabilités choisies, `C = ∏_L P(c_L | h)`. On descend tant que
   `C ≥ c_min = 0,9`. Si la classe choisie est une classe reste `b*`, la réponse est « `b`, et aucune de ses
   sous-branches connues ».
3. **Réponse** : la dernière branche atteinte (branche « sûre »), sa confiance cumulée, les deux ou trois hypothèses du niveau
   où la descente s’est arrêtée, et les marqueurs les plus discriminants entre les deux premières classes. La contribution d’un
   marqueur est `log P(h_j | c_1) - log P(h_j | c_2)` ; les cinq premières contributions positives sont affichées.

### 3.5 Chemin probable
Sous la branche sûre, on continue la descente tant que la classe choisie l’emporte sur ses sœurs (`P ≥ 0,5`) et que la
confiance cumulée du chemin complet reste au moins égale à `0,3`. Ce chemin est présenté comme « probable, sans
certitude ». Il n’entre pas dans le calcul de la note.

### 3.6 Abstentions
- **Trop peu de marqueurs** : moins de 8 marqueurs communs avec le modèle → « indéterminé (trop peu de marqueurs) ».
- **Haplotype atypique** : la log-vraisemblance moyenne par marqueur, `max(ℒ(r), ℒ(non-zone)) / |M(h)|`,
  est inférieure au 1er centile des valeurs observées sur les kits d’apprentissage, chacun évalué dans sa propre classe (zone ou
  non-zone) → « indéterminé (haplotype inconnu du modèle) ».

### 3.7 Aiguillage entre zones
Quand plusieurs zones ont un modèle (J2, J1, E, R…), un modèle à un seul niveau, l’**aiguillage**, choisit la zone. Sa racine
est un nœud fictif « Y », avec une classe par zone en service et une classe « autre haplogroupe ». Il est construit selon la même
méthode sur les kits de chaque zone, étiquetés par le modèle de cette zone. Un kit présent dans deux zones (arbres emboîtés) est
écarté. La probabilité de l’aiguillage remplace la décision zone / non-zone du modèle de la zone retenue.

### 3.8 Modèle « Y entier » (V0.8.136)
Le modèle **Y entier** applique la même méthode à l’arbre YFull complet (environ 70 000 branches) : tous les haplogroupes
sont dans la zone, il n’y a pas de classe « non zone ». Les kits placés dans un arbre de zone sont rapportés à la branche
correspondante de l’arbre complet (ancre de l’arbre de référence) ; les haplogroupes écrits sont résolus dans l’arbre complet
(nom, alias, SNP). Une branche qui n’a qu’un enfant dans `𝒜` n’est pas une décision : elle prolonge le chemin sans entrer dans
l’estimation de `τ_L` ni dans la calibration, et les étages sans décision prennent le `τ` de l’étage du dessus.

**Passage au modèle de zone.** Soit `ℓ_z` la branche de l’arbre complet où commence la zone `z` (ancre de sa racine). Si le
chemin sûr de « Y entier » contient `ℓ_z` pour une zone en service (la plus profonde s’il y en a plusieurs), le modèle de `z`
continue à partir de `ℓ_z`, avec la confiance cumulée en `ℓ_z` comme point de départ ; sa réponse est retenue si elle descend
au moins aussi bas que celle de « Y entier » sous `ℓ_z`. « Y entier » joue ainsi le rôle de l’aiguillage (3.7).

**Document de couverture.** Chaque version produit un document figé : base de données (kits, haplotypes différents, familles,
marqueurs communs, médiane des valeurs), règle de profondeur, mesure par validation croisée ; par grand haplogroupe (branche la
plus proche dont le nom est un haplogroupe majeur, A00…T avec un chiffre : J2, R1, E…) les kits, les branches de `𝒜`, la
profondeur maximale sous l’haplogroupe, la branche la plus fine, la bonne lignée, la précision et la profondeur moyenne
mesurées ; les limites ; la comparaison avec la version précédente. Aucun effectif inférieur à 5 n’y est écrit.

**Mémoire.** L’évaluation ne garde qu’un modèle de pli à la fois (reconstruit pour l’étape de prédiction), les décisions sous
forme compacte et les tables en `Map` ; le calcul a lieu dans un fil séparé limité en mémoire (`PREDICT_WORKER_MB`).
Mesures locales (V0.8.136, à recalculer) : 10 930 kits, 10 084 haplotypes différents, 1 987 branches, environ 8 minutes,
pic du processus 377 Mo, bonne lignée 93,2 % en validation croisée, fichier du modèle 8 Mo.

### 3.9 Couverture large et précision : chute de confiance, passage de main ou autonomie (V0.9.7)

**Constat.** Un même haplotype de 111 marqueurs, de la branche J-L271 (sous J-SK1382 › J-L192), soumis à deux modèles construits
sur les mêmes kits J2 :
- le modèle de zone **J2** affirme J-L192 (confiance cumulée 90,8 %) ;
- le modèle **Y entier**, construit sur l’arbre complet et sur tous les kits, s’arrête à J-Z7706 (93 %) et ne donne J-SK1382
  qu’à 56,5 %, alors que ses kits J2 sont les mêmes, plus d’autres.

Les deux modèles suivent la même lignée ; seul le second est moins sûr. La chute se joue presque entièrement sur **une seule
décision**, le choix entre les enfants de J-Z7706 :

| Modèle | Niveau de la décision | `τ_L` | Effectifs (J-SK1382 / branche sœur) | `P(J-SK1382)` |
|---|---|---|---|---|
| J2 | 11 | 0,15 | 67 / 209 | 91,2 % |
| Y entier | 24 | 0,10 | 90 / 334 | 60,8 % |

*Mesures locales du 2026-12-25 (version J2 2 et Y entier 2), à recalculer.*

**Mécanisme.** Avec deux classes, la formule de 3.3 s’écrit

```
P(c_1 | h) = 1 / ( 1 + (N_2 + 1)/(N_1 + 1) · exp( −τ_L · Δℒ ) ),     Δℒ = ℒ(c_1) − ℒ(c_2)
```

Trois quantités décident donc : le rapport des effectifs (a priori), l’écart de log-vraisemblance `Δℒ` entre les deux
classes, et le frein `τ_L`. En inversant la formule sur les valeurs mesurées, on obtient `Δℒ ≈ 23,1` dans le modèle J2 et
`Δℒ ≈ 17,4` dans le modèle Y entier. La part de chaque facteur :

1. **Le frein `τ_L` (effet principal).** `τ_L` est estimé **par niveau de profondeur** (section 4). Dans le modèle J2, le niveau 11
   ne contient que des décisions J2. Dans le modèle Y entier, la même décision est au niveau 24, car l’arbre part de A ; ce niveau
   mêle les décisions de tous les haplogroupes à cette profondeur (R1b, E, G…). Leur `τ` commun, 0,10, convient en moyenne mais
   pas à J2. À lui seul, ce facteur fait passer la décision du modèle J2 de 91,2 % à 76,5 % ; inversement, le modèle Y entier
   avec `τ = 0,15` donne 78,7 % au lieu de 60,8 %.
2. **L’écart de vraisemblance `Δℒ`.** L’arbre complet (ici l’arbre FTDNA) découpe autrement la zone : la branche sœur n’est pas
   la même (J-FGC9883 au lieu de J-Y13534), elle contient d’autres haplotypes, et des étages intermédiaires s’ajoutent
   (J-CTS7683, J-Z393, J-Z7700, J-FT286021). L’haplotype ressemble davantage à la branche sœur de l’arbre complet qu’à celle de
   l’arbre J2 : `Δℒ` passe de 23,1 à 17,4.
3. **L’a priori (effet faible).** Le rapport des effectifs passe de 3,1 à 3,7 : avec les mêmes `Δℒ` et `τ`, la décision ne
   varie que de quelques points.

La confiance affichée étant le produit des décisions (3.4), une seule décision plus prudente suffit à arrêter la descente sous
le seuil de 0,9.

**Solution 1 — passage de main (« aiguillage », en place depuis V0.8.136).** Le modèle Y entier ne sert que jusqu’à la racine
d’une zone en service (3.8) ; le modèle de la zone, construit et calibré sur ses seuls kits, continue la descente. Pour
l’haplotype ci-dessus, la combinaison « Y entier puis J2 » redonne exactement le résultat du modèle J2 (J-L192, 90,8 %).
- *Avantages* : la précision de chaque zone est celle de son modèle ; chaque zone a sa propre évaluation et sa propre mise en
  service.
- *Limites* : il faut construire, évaluer et mettre en service un modèle par zone (J2 aujourd’hui ; J1, E, R…). Hors des zones,
  la précision reste celle du modèle Y entier. La réponse dépend de deux fichiers et de leur cohérence (versions, arbres).

**Solution 2 — modèle autonome : frein par haplogroupe et par profondeur relative (V0.9.7).** Le modèle Y entier garde son
arbre et ses kits, mais `τ` n’est plus estimé par niveau absolu : il est estimé par **groupe** `g` (grand haplogroupe, défini
comme dans le document de couverture : nom YFull J2, J1, E1, R1… ; dans l’arbre FTDNA, qui nomme ses branches « lettre-SNP », le SNP
qui définit l’haplogroupe, J-M172 = J2, R-M173 = R1…, et à défaut un groupe commence là où la lettre change : B, C…) et par **profondeur relative** `d` (niveau de la décision moins le niveau
de la racine du groupe) :

```
τ(g, d)   estimé, comme en section 4, sur les seules décisions du groupe g à la profondeur d
          (au moins 300 décisions ; sinon la valeur de la profondeur d − 1 du même groupe ;
           sinon, pour un groupe trop petit, τ_L par niveau absolu, comme aujourd’hui)
τ(g, d+1) ≤ τ(g, d)   (monotonie dans chaque groupe)
```

Une décision prend le `τ` de son groupe et de sa profondeur relative. Les décisions J2 du modèle Y entier sont alors freinées
comme dans le modèle J2, puisque `τ` est estimé sur les mêmes décisions, au même rang sous la racine J2. Les décisions au-dessus
des groupes (A › BT › CT…) gardent le `τ` par niveau. Le fichier du modèle porte `params.tauGroups = { g: { root, taus: [τ(g,0), τ(g,1), …] } }` :
`root` est la branche où commence le groupe ; le groupe d’une branche est la racine de groupe la plus proche au-dessus d’elle,
et `d` le nombre de niveaux qui l’en séparent. Un groupe sans assez de décisions a une liste vide : ses branches gardent le `τ`
par niveau au lieu de prendre celui du groupe englobant. Le calcul de la prédiction reste le même, seul le choix de `τ` change ;
un fichier sans `tauGroups` (versions antérieures) garde le `τ` par niveau.
- *Avantages* : un seul fichier, autonome, sur tout l’arbre ; chaque haplogroupe bien fourni en kits retrouve la calibration
  qu’aurait un modèle de zone, sans construire de modèle de zone.
- *Limites* : le facteur 2 (`Δℒ`, découpage de l’arbre complet) demeure : un arbre plus fin ou d’autres kits peuvent rendre
  une décision réellement plus incertaine, et la confiance affichée le dit. Pour notre exemple, le seul frein ramène la décision
  de 60,8 % à environ 79 %, pas à 91 %. Un groupe pauvre en décisions garde le frein par niveau.

**Contrôle d’égalité de précision (V0.9.7).** Pour vérifier qu’un modèle large est aussi précis qu’un modèle de zone,
l’évaluation interne (section 5) du modèle large mesure aussi, sur les seuls kits situés sous le départ de chaque zone (J2),
la bonne lignée, la précision et la profondeur moyenne comptée depuis ce départ. Ces mesures sont comparées à l’évaluation du
modèle de zone en service sur ses propres kits (les deux évaluations sont des validations croisées par famille, avec leurs
propres plis). Un écart supérieur à 2 points sur la bonne lignée ou sur la précision, au profit du modèle de zone, est signalé
avant la mise en service, sans la bloquer. Tant qu’un modèle de zone en service est meilleur sur sa zone, la solution 1 reste
appliquée pour cette zone. Le site utilise l’une ou l’autre sans changement de page.

---

## 4. Estimation du paramètre de tempérance `τ_L`

- **Validation croisée groupée** en `F = 5` plis : un kit va dans le pli `hash(groupe) mod 5`. Pour chaque pli,
  un modèle est construit sans ce pli (avec `τ = 1`).
- **Décisions connues (teacher forcing)** : pour chaque kit de test, on reconstitue les décisions dont la bonne réponse est
  connue le long de **sa propre lignée** : zone / non-zone, puis, à chaque nœud de son chemin, l’enfant qui mène à son étiquette
  (ou la classe reste si le kit est placé exactement par SNP). Chaque décision est jugée seule, indépendamment des erreurs des
  niveaux supérieurs. On conserve, pour chaque classe, l’a priori et la log-vraisemblance non tempérée, ce qui permet de tester
  tous les `τ` sans recalcul.
- **Critère** : la perte logarithmique moyenne `-(1/n)Σ log P_τ(bonne classe)`, évaluée sur la grille
  `τ ∈ {0,05; 0,1; 0,15; 0,25; 0,4; 0,6; 1}`.
- **Par niveau** : chaque niveau `L` (0 = zone, 1 = enfants de la racine, etc.) reçoit son propre `τ_L` s’il compte au moins
  **300 décisions** ; les niveaux plus profonds reprennent la dernière valeur estimée.
- **Monotonie** : `τ_(L+1) ≤ τ_L`. Un niveau n’est jamais moins freiné que le niveau du dessus, car les décisions
  profondes reposent sur moins de kits et sur des familles plus proches, et une perte basse isolée y relève plus souvent du bruit.

Le fichier du modèle porte `(τ_0, τ_1, …)` dans `params.tauLevels`.

---

## 5. Évaluation interne (à chaque construction)

Chaque kit est prédit par le modèle de son pli (sans sa famille), avec les `τ_L` retenus. Mesures :

| Mesure | Définition |
|---|---|
| Zone / non-zone juste | part des kits dont l’appartenance à la zone est bien prédite |
| Bonne lignée (cohérence) | la branche prédite est l’étiquette, un de ses ancêtres, ou un de ses descendants quand l’étiquette n’est qu’un « au moins » (`e = 0`) ; une réponse « `b`, aucune sous-branche » alors que le kit est dans une sous-branche est fausse |
| Hors lignée | prédiction dans la zone mais sur une autre lignée |
| Précision | la prédiction est aussi profonde que l’étiquette (ou plus profonde si `e = 0`) |
| Profondeur moyenne | nombre de niveaux sous la racine de la branche prédite |
| Indéterminés | trop peu de marqueurs, ou haplotype atypique |
| Non-zone reconnus | part des kits hors zone reconnus comme tels |
| Fidélité des probabilités | pour chaque décision, probabilité annoncée de la classe choisie contre la part de décisions justes, par tranches (50–70, 70–90, 90–99, 99–100 %) |
| Atteinte par branche | pour les branches d’au moins 20 kits, part de leurs kits pour lesquels la prédiction atteint la branche |

---

## 6. Évaluation externe sur des haplotypes choisis

### 6.1 Protocole
Un ensemble de kits est sélectionné par des filtres (branche, projet, pays, panel…), éventuellement réduit par un **échantillon
aléatoire reproductible** (les `n` kits de plus petit hachage de « graine:identifiant »). Chaque kit est prédit par une version
figée du modèle, puis comparé à sa **branche enregistrée** dans l’arbre de la zone : position placée, sinon haplogroupe écrit
résolu. Elle est exacte seulement si un test SNP l’a placée. Les kits importés **après** la construction de la version
(« nouveaux ») forment le seul sous-ensemble sans recouvrement avec l’apprentissage. Leur note est rapportée à part, de même
que celle des kits placés par SNP.

### 6.2 Barème
Avec `λ(·)` le niveau d’une branche compté depuis la racine de la zone (racine = 1) :

| Résultat | Condition | Points |
|---|---|---|
| exact | branche prédite = branche enregistrée | 1 |
| plus fin, compatible | prédite sous l’enregistrée, et l’enregistrée n’est qu’un « au moins » | 1 |
| moins précis | prédite au-dessus de l’enregistrée, sur sa lignée | `λ(prédite) / λ(enregistrée)` |
| indéterminé | abstention (section 3.6) | 0,2 |
| faux | autre lignée, autre zone, erreur zone / hors zone, ou plus fin qu’une position établie par SNP | 0 |
| non comparable | branche enregistrée inconnue | hors note |

**Note sur 10** = `10 ×` moyenne des points des kits comparables. On rapporte aussi la **bonne lignée** (exact, plus fin
ou moins précis), le taux d’erreurs, le taux d’indéterminés, la **précision** des « moins précis » (moyenne de
`λ_p / λ_e`) et la **fidélité** : dans chaque tranche de probabilité annoncée ([50, 70), [70, 90), [90, 95),
[95, 99), [99, 100] %), la part réelle de réponses sur la bonne lignée. L’écart moyen pondéré entre annoncé et observé résume la
calibration.

### 6.3 Analyse des erreurs
Pour chaque résultat faux, on détermine la cause :
- **autre branche** : on calcule l’ancêtre commun le plus récent (MRCA) de la branche enregistrée et de la branche prédite, et
  la distance en niveaux de chacune à ce MRCA. Une erreur entre branches sœurs (distance 1 et 1) n’a pas la même portée qu’une
  erreur près de la racine ;
- **autre zone**, **enregistré hors zones**, **prédit hors zones** ;
- **plus fin qu’un SNP** : la prédiction descend sous une position établie par un test SNP, qui la contredit ;
- **aucune branche prédite**.

Pour les résultats moins précis ou plus fins, on rapporte le nombre de niveaux d’écart. L’interface présente pour chaque kit un
**mini-arbre** partant du MRCA, où figurent la branche enregistrée, la prédite, la probable et la position de l’haplogroupe
écrit. Ces analyses sont calculées à partir de l’arbre courant et ne modifient pas l’évaluation enregistrée.

### 6.4 Filtres et sous-populations
Les résultats peuvent être restreints par haplogroupe écrit (préfixe ou écriture exacte), numéro de kit ou nom. Pour chaque
haplogroupe écrit, on obtient la note, la bonne lignée et la répartition des résultats. Cela permet de repérer les
sous-populations où la référence elle-même est douteuse (section 10.3).

### 6.5 Fiabilité par branche finale et recommandations de données
**Branche finale** : branche de l’arbre qui porte au moins un kit, alors qu’aucune de ses sous-branches n’en porte. Pour chaque
branche `X`, on compte, à partir des données du moment (celles qu’une nouvelle construction lirait), les kits sous `X` et les
**haplotypes différents** sous `X`. Deux kits sont le même haplotype s’ils ont les mêmes valeurs sur les **marqueurs communs**
de la zone, c’est-à-dire les marqueurs présents chez au moins 80 % de ses kits (une valeur manquante compte comme « ? »). Des
haplotypes identiques, souvent ceux d’une même famille, n’apportent rien de plus au prédicteur : la fiabilité se compte en
haplotypes différents, pas en kits.

**Bonne lignée mesurée jusqu’à `X`** : parmi les kits de l’évaluation dont la branche enregistrée est sous `X` (ou est `X`),
part de ceux dont la branche prédite est `X` ou une branche sous `X`. La prédiction a donc atteint `X`, quoi qu’elle dise
plus bas.

**Règle de fiabilité.** `X` est **fiable** si elle a au moins **10** haplotypes différents et si, lorsque l’évaluation compte au
moins **5** kits sous `X`, la bonne lignée mesurée jusqu’à `X` atteint au moins **85 %** (le seuil des contrôles de mise en
service). Sans assez de kits évalués, la fiabilité est seulement **estimée** par le nombre d’haplotypes.

Pour chaque branche finale `F`, on remonte sa lignée `F` (n), son parent (n-1), n-2, etc., jusqu’à la **première branche
fiable** : c’est le niveau jusqu’où la prédiction est fiable pour un homme de `F`. Pour **descendre d’un niveau**, il faut que
la branche suivante vers `F` devienne fiable. S’il lui manque des haplotypes, on indique combien ajouter (`10 − haplotypes
différents`). Si elle en a assez mais que la bonne lignée mesurée reste sous 85 %, on recommande des kits testés par SNP ou à
111 marqueurs, en visant 20 haplotypes différents.

**Recommandations.** Elles sont produites par des règles fixes et classées par utilité (kits évalués concernés, branches
finales débloquées) :

| Situation | Recommandation |
|---|---|
| branche suivante d’une lignée avec moins de 10 haplotypes différents | ajouter `10 − d` haplotypes différents ; l’existant de la branche et de sa branche mère est rappelé |
| branche avec assez d’haplotypes mais moins de 85 % de bonne lignée mesurée | ajouter des kits testés par SNP ou à 111 marqueurs sous elle et ses sœurs (viser 20) |
| deux branches sœurs confondues au moins 3 fois (enfants du MRCA d’un kit faux) | viser 20 haplotypes différents chacune, de préférence à 111 marqueurs |
| une tranche de panel (≤ 24, 25–36, 37–66 marqueurs) avec au moins 20 kits, au moins 5 points de faux de plus et au moins deux fois plus de faux que les kits à 67 marqueurs et plus | demander au moins 67 marqueurs |
| haplogroupes écrits absents de l’arbre | ajouter la branche, un alias ou la chaîne d’ancêtres |
| prédictions plus fines qu’une position SNP | vérifier ces kits |
| tranche de probabilité d’au moins 50 kits avec plus de 5 points d’écart entre annoncé et observé | reconstruire le modèle |

Ces règles produisent des estimations prudentes, pas des garanties : l’effet réel d’un ajout de données se mesure par une
nouvelle construction suivie d’une nouvelle évaluation. Sur les données locales J2 (2026-12-23), on compte 868 branches
finales, en moyenne à 18,4 niveaux sous la racine ; la branche jusqu’où la prédiction est fiable est en moyenne à 9,4 niveaux
sous la racine, et cette fiabilité est mesurée pour 604 d’entre elles (estimée pour les 264 autres).

---

## 7. Prérequis et contrôles de mise en service

### 7.1 Prérequis sur les données (avant construction)

| Critère | Seuil | Effet |
|---|---|---|
| haplotypes de la zone | ≥ 100 | bloquant |
| familles différentes | ≥ 20 | bloquant |
| part de la plus grande famille | ≤ 50 % | bloquant |
| sous-branches de la racine ayant ≥ 5 kits | ≥ 2 | bloquant |
| marqueurs présents chez ≥ 80 % des kits | ≥ 12 | bloquant |
| kits hors zone | ≥ 50 | avertissement |
| kits placés par un test SNP | ≥ 30 | avertissement |
| part de la plus grande famille | ≤ 20 % | avertissement |
| kits incohérents écartés | ≤ 5 % | avertissement |
| valeurs STR par kit (médiane) | ≥ 25 | avertissement |

Un prérequis bloquant non rempli n’autorise qu’une **version d’essai**, qui ne peut jamais être mise en service.

### 7.2 Contrôles sur l’évaluation interne (avant mise en service)
- bonne lignée ≥ 85 % ;
- zone / non-zone ≥ 95 % ;
- aiguillage : bonne zone ≥ 95 % ;
- excès de confiance (annoncé − observé, sur les tranches d’au moins 50 décisions) ≤ 5 points ;
- **non-régression** : la nouvelle version n’est pas inférieure de plus de 0,5 point à la version en service, sur la bonne
  lignée et sur zone / non-zone.

Un contrôle non atteint exige une confirmation explicite de l’administrateur, qui est tracée dans le journal.

---

## 8. Reproductibilité

- **Déterminisme** : aucune étape aléatoire non contrôlée. Les plis sont définis par un hachage (FNV-1a) du groupe, les
  échantillons par une graine.
- **Versions** : chaque modèle est un fichier `predict-<zone>-v<n>.json` (format `smartdna-predict`, version de format 1) qui
  contient la zone, la date, la version du logiciel, les marqueurs et leur ordre, le nombre de valeurs distinctes par marqueur,
  les paramètres (`m`, `α`, `τ_L`, `c_min`, seuil d’abstention…), les statistiques du jeu d’apprentissage, la
  hiérarchie des branches de `𝒜`, les tables d’effectifs et le résumé de l’évaluation. Les numéros de version ne sont
  jamais réutilisés.
- **Code** : la construction, la prédiction et l’évaluation interne sont des fonctions pures d’un même module JavaScript
  (`shared/predict.js`). Le barème de l’évaluation externe est dans `server/phylo/evalScore.js`, l’analyse des erreurs dans
  `server/phylo/evalWhy.js` et la fiabilité par branche finale dans `server/phylo/evalAdvice.js`.

---

## 9. Résultats préliminaires (données locales, à recalculer)

Zone J2, arbre YFull, mesure du 2026-12-22 :
- 6 071 haplotypes (5 866 J2, 205 non-J2), 730 branches dans la zone de prédiction, 102 marqueurs ;
- 3 757 familles ; plus grande famille 0,9 % ; 30 marqueurs présents chez au moins 80 % des kits ;
- avec un `τ` unique (0,15) : zone / non-zone juste 99,5 % ; bonne lignée 93,3 % ; non-J2 reconnus 85,9 % ; tranche annoncée
  90–99 % juste à 95 % ;
- avec `τ_L` par niveau et chemin probable : bonne lignée 92,1 % ; précision 53,3 % ; profondeur moyenne 11,3 niveaux ;
- fichier du modèle ≈ 2,9 Mo ; construction ≈ 70 s.

Ces chiffres sont **provisoires**. Ils mêlent des haplotypes étiquetés par test SNP et par déclaration, et aucun kit de ce jeu
n’était placé par test SNP au moment de la mesure. Le jeu final devra être figé (date, sources, nombre de kits par source) et
décrit, et les résultats présentés par panel (Y-12 à Y-111), par profondeur et par source.

---

## 10. Limites et biais

1. **Dépendance entre marqueurs** : la tempérance `τ` corrige globalement la sur-confiance, mais elle ne modélise pas
   explicitement les marqueurs liés (DYS389i/ii, copies multiples).
2. **Biais de recrutement** : les projets publics surreprésentent certaines familles, régions et branches. Le regroupement par
   famille limite le recouvrement entre apprentissage et test, mais ne corrige pas la représentativité.
3. **Bruit d’étiquetage** : la plupart des étiquettes sont **déclarées**, pas établies par SNP ; des haplogroupes écrits sont
   eux-mêmes des prédictions anciennes. La « vérité » de l’évaluation peut être fausse. C’est le cas notamment quand
   l’haplogroupe écrit est absent de l’arbre et placé par une chaîne d’ancêtres saisie à la main : une prédiction « fausse » peut
   alors signaler une référence erronée. Les résultats doivent donc être présentés séparément pour les kits placés par SNP.
4. **Version de l’arbre** : les branches évoluent (renommages, insertions). Les modèles et évaluations sont liés à l’état de
   l’arbre au moment de leur calcul.
5. **Branches rares** : une branche de moins de 5 kits n’est pas prédictible. Sa précision dépend du nombre d’haplotypes
   **différents** qu’elle contient, et non du nombre de kits.
6. **Homoplasie** : des lignées éloignées peuvent converger vers les mêmes valeurs. C’est la principale source d’erreurs entre
   branches sœurs et entre zones.

---

## 11. Discussion : apport par rapport aux prédicteurs existants

### 11.1 Les prédicteurs existants
Plusieurs outils prédisent déjà un haplogroupe à partir d’un haplotype Y-STR. Les descriptions qui suivent reflètent notre
connaissance de ces outils ; elles sont **à vérifier** auprès de leurs auteurs et de leur documentation avant publication.
- **Prédicteur d’Athey** (Athey 2005, 2006) : approche bayésienne à fréquences alléliques. Pour chaque haplogroupe, la
  probabilité de l’haplotype est le produit des fréquences de ses valeurs (marqueurs supposés indépendants), multiplié par un a
  priori. C’est la référence historique ; il couvre surtout les grands haplogroupes et une partie de leurs sous-clades.
- **NevGen** : prédicteur en ligne largement utilisé par les généalogistes génétiques. À notre connaissance, il repose aussi sur
  des fréquences alléliques par sous-clade et descend souvent à des sous-clades profonds pour de nombreux haplogroupes. Sa méthode
  détaillée, ses données d’apprentissage et ses taux d’erreur par branche sont peu documentés publiquement (à vérifier).
- **Prédictions des sociétés de test** (FamilyTreeDNA notamment) : estimation prudente, en général à un niveau assez haut de
  l’arbre, fondée sur les correspondances avec des kits testés par SNP (à vérifier).
- **Apprentissage automatique** (Schlecht et al. 2008 et travaux suivants) : arbres de décision, machines à vecteurs de
  support, classifieurs bayésiens. Ces travaux portent surtout sur les grands haplogroupes, avec une classification « à plat ».

### 11.2 Ce que la méthode apporte
1. **Une réponse hiérarchique, « au moins X »** : le modèle suit l’arbre YFull complet de la zone, branche par branche, et
   s’arrête quand la confiance cumulée du chemin passe sous le seuil (0,9). Il donne donc la branche la plus profonde qu’il peut
   **affirmer**, plutôt qu’une seule branche choisie parmi toutes, au risque d’être fausse.
2. **Une confiance calibrée et mesurée** : le paramètre de tempérance `τ` est estimé **niveau par niveau** de l’arbre, par
   validation croisée groupée par famille ; la fidélité des probabilités annoncées est mesurée (table annoncé / observé) et
   publiée avec chaque version.
3. **La séparation entre certain et probable** : sous la branche affirmée, le **chemin probable** donne la suite la plus
   vraisemblable, marquée comme telle. L’utilisateur voit où s’arrête la certitude.
4. **L’explicabilité** : chaque décision se décompose en contributions de marqueurs ; le score, la seconde hypothèse et les
   marqueurs décisifs sont montrés.
5. **Un protocole d’évaluation ouvert** : barème à cinq résultats (exact, plus fin, moins précis, indéterminé, faux), analyse de
   chaque erreur par l’ancêtre commun le plus récent (MRCA), séparation des kits placés par SNP et des kits déclarés.
6. **La fiabilité par branche finale et des recommandations de données** (section 6.5) : pour chaque branche, le niveau jusqu’où
   la prédiction est fiable, et le nombre d’haplotypes **différents** à ajouter pour descendre plus bas. À notre connaissance,
   les outils existants ne publient pas cette information.
7. **Des versions reproductibles et contrôlées** : chaque version se reconstruit à partir des données à jour, selon la même
   méthode ; elle n’est mise en service qu’après des prérequis sur les données et des contrôles sur son évaluation.
8. **La confidentialité** : la prédiction publique s’exécute dans le navigateur ; l’haplotype saisi ne quitte pas la machine du
   visiteur, et le modèle publié ne contient que des agrégats.
9. **Un ancrage régional** : les données d’Afrique du Nord et du Proche-Orient (J2, J-SK1382 et sa branche J-L192) sont
   intégrées et suivies, y compris des haplotypes publiés dans des articles scientifiques.

### 11.3 Points forts et points faibles

| Points forts | Points faibles |
|---|---|
| Descente sur l’arbre YFull complet de la zone, réponse « au moins X » | Une seule zone en service (J2) ; J1, E et R restent à construire |
| Confiance calibrée par niveau, fidélité mesurée et publiée | Hypothèse bayésienne naïve (marqueurs indépendants), corrigée globalement par `τ` seulement |
| Abstention possible (indéterminé, hors zone, haplotype atypique) | Pas de taux de mutation propres à chaque marqueur |
| Explicable : contributions des marqueurs, seconde hypothèse | Étiquettes surtout déclarées : la « vérité » d’apprentissage peut être fausse |
| Évaluation ouverte, analyse des erreurs, fiabilité par branche | Données de projets publics : biais de recrutement (familles, régions) |
| Recommandations de données chiffrées | Branches de moins de 5 kits non prédictibles |
| Exécution locale dans le navigateur, modèle sans données individuelles | Pas encore de comparaison directe avec NevGen et Athey sur un même jeu de test |
| Versions reproductibles, prérequis et contrôles avant mise en service | Couverture plus étroite que celle des outils généralistes |

### 11.4 Pistes d’amélioration
- **Banc d’essai commun** : comparer, sur un même jeu de kits testés par SNP et absents de l’apprentissage, notre prédicteur,
  NevGen et le prédicteur d’Athey, avec le même barème (section 6.2) et par panel (Y-12 à Y-111).
- **Dépendance entre marqueurs** : modéliser explicitement les marqueurs liés (DYS389i/ii, copies multiples), ou passer à un
  modèle à paires de marqueurs.
- **Vitesse de mutation** : pondérer les marqueurs selon leur taux de mutation connu.
- **Recalibrage** des probabilités à partir de la table annoncé / observé.
- **Modèle large autonome** : frein `τ` par grand haplogroupe et par profondeur relative, et contrôle d’égalité de précision avec les modèles de zone (section 3.9) : en place depuis la V0.9.7, son effet reste à mesurer sur une nouvelle version « Y entier ».
- **Second avis par distance génétique** avec les kits voisins de la base, à confronter au résultat bayésien.
- **Conseil de SNP à tester** là où la descente s’arrête, pour passer de « probable » à « certain » au moindre coût.
- **Nouvelles zones** (J1, E, R) et aiguillage entre zones mesuré sur des kits hors zone.
- **Données** : suivre les recommandations de la section 6.5, intégrer les rapports d’import (nouveaux haplotypes par
  haplogroupe) pour cibler les branches pauvres.

### 11.5 Publics
- **Généalogistes génétiques** qui n’ont qu’un test STR : savoir jusqu’où leur haplotype les place, et quel SNP tester ensuite.
- **Administrateurs de projets** (FTDNA, projets de famille ou régionaux) : trier les kits non testés par SNP, repérer les
  haplogroupes déclarés douteux, cibler les membres à faire tester.
- **Chercheurs** en génétique des populations, anthropologie et histoire : attribuer une branche probable aux haplotypes STR
  publiés dans la littérature, qui n’ont souvent pas d’haplogroupe précis, avec une confiance chiffrée.
- **Membres de projets locaux** (comme le projet de Msaken) : situer leur lignée dans l’arbre J-SK1382 / J-L192.
- **Hors champ** : la méthode n’est pas destinée à un usage médico-légal, médical ou d’identification de personnes ; elle prédit
  une branche phylogénétique, pas une parenté.

---

## 12. Éthique et protection des données

- Données génétiques (catégorie particulière au sens de l’article 9 du RGPD) : seuls des haplotypes issus de **sources
  publiques** (projets publics, articles publiés) servent à l’apprentissage.
- Le modèle publié ne contient **que des agrégats** : effectifs par valeur et par branche, au moins 5 kits par branche. Il ne
  contient aucun kit, nom ou haplotype individuel.
- La prédiction publique s’exécute **dans le navigateur** : l’haplotype saisi par le visiteur ne quitte pas sa machine.
- Les évaluations détaillées, kit par kit, ne sont visibles que des administrateurs et ne sont pas publiées.

---

## 13. Travaux en cours et perspectives

- **Recommandations de données** (V0.8.130, faites, section 6.5) : à mesurer dans le temps, en vérifiant qu’une branche
  complétée selon la recommandation devient effectivement fiable à la construction suivante.
- Pondération des marqueurs par vitesse de mutation ; modélisation explicite des marqueurs liés ; pondération des familles
  (`√n`) ; recalibrage des probabilités à partir de la table annoncé / observé ; fiabilité par panel ; second avis par
  distance génétique ; conseil de SNP à tester là où la descente s’arrête ; choix de l’a priori (effectifs, uniforme,
  population).
- Extension aux zones J1, E et R ; comparaison avec les prédicteurs existants sur un même jeu de test (section 11.4).

---

## 14. Références (à vérifier et compléter)

- Athey T. W. (2005). Haplogroup prediction from Y-STR values using an allele-frequency approach. *Journal of Genetic Genealogy* 1:1–7.
- Athey T. W. (2006). Haplogroup prediction from Y-STR values using a Bayesian-allele-frequency approach. *Journal of Genetic Genealogy* 2:34–39.
- Schlecht J., Kaplan M. E., Barnard K., Karafet T., Hammer M. F., Merchant N. C. (2008). Machine-learning approaches for classifying haplogroup from Y chromosome STR data. *PLoS Computational Biology* 4(5): e1000093.
- YFull : arbre phylogénétique du chromosome Y (version et date à préciser) ; Adamov D., Guryanov V., Karzhavin S., Tagankin V., Urasin V. (2015). Defining a new rate constant for Y-chromosome SNPs based on full sequencing data. *The Russian Journal of Genetic Genealogy* 7(1).
- Guo C., Pleiss G., Sun Y., Weinberger K. Q. (2017). On calibration of modern neural networks. *ICML* (mise à l’échelle par température : parallèle avec `τ`).
- Kohavi R. (1995). A study of cross-validation and bootstrap for accuracy estimation and model selection. *IJCAI*.
- NevGen Y-DNA Haplogroup Predictor : outil en ligne (auteurs, adresse, version et documentation de la méthode à préciser).
- FamilyTreeDNA : documentation de la prédiction d’haplogroupe à partir des STR (à préciser).

---

## Annexe A — Notations

| Symbole | Sens | Valeur |
|---|---|---|
| `m` | kits minimum pour qu’une branche soit prédictible | 5 |
| `α` | lissage des fréquences | 0,5 |
| `w` | poids d’un kit placé par test SNP | 2 |
| `τ_L` | tempérance de la vraisemblance au niveau `L` | estimée, grille 0,05 – 1 |
| `c_min` | confiance cumulée minimale du chemin sûr | 0,9 |
| — | seuil du chemin probable (par étape / cumulé) | 0,5 / 0,3 |
| — | marqueurs minimum pour prédire | 8 |
| — | décisions minimum pour un `τ` propre à un niveau | 300 |
| `F` | plis de la validation croisée groupée | 5 |
| — | valeurs STR minimum d’un kit d’apprentissage | 12 |
| — | haplotypes différents d’une branche fiable / cible en cas de confusion | 10 / 20 |
| — | bonne lignée mesurée minimale, kits évalués minimum | 85 % / 5 |
