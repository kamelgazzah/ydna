# Prédiction de l’haplogroupe du chromosome Y à partir des marqueurs STR : méthode et évaluation

*Document de méthode, base d’un futur article. Version du logiciel décrite : SmartDNA V0.8.129 (2026-12-23).
Nom du prédicteur provisoire : « Y-STR Predictor by SmartDNA ».*

> État : brouillon de travail. Les chiffres de la section 9 sont des mesures préliminaires sur les données locales ; ils devront
> être recalculés sur le jeu de données final, figé et décrit, avant toute soumission. Les références (section 13) sont à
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
Chaque kit reçoit une étiquette $\ell$ (une branche de l’arbre de la zone) et un indicateur d’exactitude $e \in \{0,1\}$ :
- **branche placée** : la branche du kit dans l’arbre de la zone, ou son ancre quand le kit est dans un sous-arbre ancré ;
  $e = 1$ seulement si la preuve est un test SNP ;
- **haplogroupe écrit** : sa résolution dans l’arbre (nom de branche, SNP ou alias ; à défaut, une **chaîne d’ancêtres**
  renseignée par l’administrateur pour les écritures inconnues de l’arbre) ; $e = 0$ ;
- si les deux existent : la plus profonde quand l’une est sous l’autre, sinon le kit est incohérent ;
- **hors zone** : haplogroupe écrit d’un autre clade (E-M81, R1b, J1 pour la zone J2) ; ces kits forment la classe « non-zone ».

Règle essentielle : un kit déclaré en $\ell$ sans test SNP ($e = 0$) est seulement « **au moins** en $\ell$ ». Il apprend pour
$\ell$ et ses ancêtres, jamais pour les sous-branches de $\ell$, car le test n’a peut-être pas été affiné.

### 2.4 Groupes (familles)
Les haplotypes d’une même famille sont presque identiques et gonfleraient artificiellement les scores s’ils étaient répartis
entre apprentissage et test. Chaque kit reçoit donc un **groupe** : nom de famille, sinon dernier mot du nom, sinon projet du
lot d’import. Toutes les validations croisées sont **groupées** : un groupe entier est soit en apprentissage, soit en test.

---

## 3. Modèle

### 3.1 Zone de prédiction
Soit $\mathcal{T}$ l’arbre de la zone, de racine $r$. Pour chaque branche $b$, notons $N_b$ le nombre de kits dont l’étiquette
est $b$ ou une branche sous $b$. La **zone de prédiction** est
$\mathcal{A} = \{ b \in \mathcal{T} : N_b \geq m \}$, avec $m = 5$. Une branche hors de $\mathcal{A}$ est fusionnée avec son
ancêtre le plus proche dans $\mathcal{A}$.

**Classe « reste ».** Pour une branche $b \in \mathcal{A}$ qui a des enfants dans $\mathcal{A}$, la classe $b^{*}$ regroupe les
kits sous $b$ qui ne sont dans aucun de ces enfants : kits des petites sous-branches fusionnées, ou kits placés exactement en
$b$ par un test SNP. Elle n’existe que si elle compte au moins $m$ kits. Un kit seulement « au moins $b$ » ($e = 0$, étiquette
$b$) n’entre pas dans $b^{*}$, puisqu’on ne sait pas s’il est dans un enfant.

### 3.2 Tables de fréquences
Pour chaque classe $c$ (branche de $\mathcal{A}$, classe reste, ou classe non-zone) et chaque marqueur $j$, on compte les
valeurs observées chez les kits de $c$ (la branche **et toutes ses sous-branches**). Un kit placé par test SNP compte avec un
poids $w = 2$, un kit déclaré avec $w = 1$.

La probabilité lissée de la valeur $v$ du marqueur $j$ dans la classe $c$ est

$$
P(v \mid c, j) = \frac{n_{c,j}(v) + \alpha}{n_{c,j} + \alpha\,(V_j + 1)}
$$

où $n_{c,j}(v)$ est l’effectif pondéré de la valeur $v$, $n_{c,j}$ l’effectif des kits de $c$ ayant une valeur pour $j$, $V_j$
le nombre de valeurs distinctes du marqueur dans tout le jeu, et $\alpha = 0{,}5$. Le « $+1$ » réserve une masse aux valeurs
jamais vues.

### 3.3 Score d’une classe
Pour un haplotype $h$ dont l’ensemble des marqueurs renseignés est $M(h)$ (les marqueurs absents sont ignorés), la
log-vraisemblance d’une classe est
$\mathcal{L}(c) = \sum_{j \in M(h)} \log P(h_j \mid c, j)$.

À un nœud de décision qui oppose les classes $c_1, \dots, c_K$ (les enfants d’une branche, plus éventuellement sa classe
reste), le score est

$$
s(c_k) = \log \frac{N_{c_k} + 1}{\sum_i N_{c_i} + K} + \tau_L \, \mathcal{L}(c_k),
\qquad
P(c_k \mid h) = \frac{e^{s(c_k)}}{\sum_i e^{s(c_i)}}
$$

c’est-à-dire une règle de Bayes avec un a priori proportionnel aux effectifs (lissé de Laplace) et une vraisemblance
**tempérée** par l’exposant $\tau_L \in (0, 1]$ propre au niveau $L$ de la décision.

**Pourquoi tempérer.** Le produit des probabilités marqueur par marqueur suppose les marqueurs indépendants conditionnellement
à la branche (« Bayes naïf »). C’est faux : DYS389ii contient DYS389i, les copies de DYS385 sont liées, et des haplotypes
apparentés partagent des blocs de valeurs. Sans correction, les probabilités sont trop extrêmes (99,9 % là où la réalité est
80 %). L’exposant $\tau$ revient à compter chaque marqueur comme une fraction d’observation indépendante. Il est estimé sur les
données (section 4).

### 3.4 Descente hiérarchique
1. **Zone / non-zone** (niveau 0) : décision entre la racine $r$ et la classe non-zone. Si $P(r \mid h) < 0{,}5$, la réponse
   est « hors zone ».
2. **Descente** : à partir de $r$, on choisit à chaque niveau la classe la plus probable parmi les enfants. La **confiance
   cumulée** du chemin est le produit des probabilités choisies, $C = \prod_L P(c_L \mid h)$. On descend tant que
   $C \ge c_{\min} = 0{,}9$. Si la classe choisie est une classe reste $b^{*}$, la réponse est « $b$, et aucune de ses
   sous-branches connues ».
3. **Réponse** : la dernière branche atteinte (branche « sûre »), sa confiance cumulée, les deux ou trois hypothèses du niveau
   où la descente s’est arrêtée, et les marqueurs les plus discriminants entre les deux premières classes. La contribution d’un
   marqueur est $\log P(h_j \mid c_1) - \log P(h_j \mid c_2)$ ; les cinq premières contributions positives sont affichées.

### 3.5 Chemin probable
Sous la branche sûre, on continue la descente tant que la classe choisie l’emporte sur ses sœurs ($P \ge 0{,}5$) et que la
confiance cumulée du chemin complet reste au moins égale à $0{,}3$. Ce chemin est présenté comme « probable, sans
certitude ». Il n’entre pas dans le calcul de la note.

### 3.6 Abstentions
- **Trop peu de marqueurs** : moins de 8 marqueurs communs avec le modèle → « indéterminé (trop peu de marqueurs) ».
- **Haplotype atypique** : la log-vraisemblance moyenne par marqueur, $\max(\mathcal{L}(r), \mathcal{L}(\text{non-zone})) / |M(h)|$,
  est inférieure au 1er centile des valeurs observées sur les kits d’apprentissage, chacun évalué dans sa propre classe (zone ou
  non-zone) → « indéterminé (haplotype inconnu du modèle) ».

### 3.7 Aiguillage entre zones
Quand plusieurs zones ont un modèle (J2, J1, E, R…), un modèle à un seul niveau, l’**aiguillage**, choisit la zone. Sa racine
est un nœud fictif « Y », avec une classe par zone en service et une classe « autre haplogroupe ». Il est construit selon la même
méthode sur les kits de chaque zone, étiquetés par le modèle de cette zone. Un kit présent dans deux zones (arbres emboîtés) est
écarté. La probabilité de l’aiguillage remplace la décision zone / non-zone du modèle de la zone retenue.

---

## 4. Estimation du paramètre de tempérance $\tau_L$

- **Validation croisée groupée** en $F = 5$ plis : un kit va dans le pli $\text{hash}(\text{groupe}) \bmod 5$. Pour chaque pli,
  un modèle est construit sans ce pli (avec $\tau = 1$).
- **Décisions connues (teacher forcing)** : pour chaque kit de test, on reconstitue les décisions dont la bonne réponse est
  connue le long de **sa propre lignée** : zone / non-zone, puis, à chaque nœud de son chemin, l’enfant qui mène à son étiquette
  (ou la classe reste si le kit est placé exactement par SNP). Chaque décision est jugée seule, indépendamment des erreurs des
  niveaux supérieurs. On conserve, pour chaque classe, l’a priori et la log-vraisemblance non tempérée, ce qui permet de tester
  tous les $\tau$ sans recalcul.
- **Critère** : la perte logarithmique moyenne $-\frac{1}{n}\sum \log P_\tau(\text{bonne classe})$, évaluée sur la grille
  $\tau \in \{0{,}05;\ 0{,}1;\ 0{,}15;\ 0{,}25;\ 0{,}4;\ 0{,}6;\ 1\}$.
- **Par niveau** : chaque niveau $L$ (0 = zone, 1 = enfants de la racine, etc.) reçoit son propre $\tau_L$ s’il compte au moins
  **300 décisions** ; les niveaux plus profonds reprennent la dernière valeur estimée.
- **Monotonie** : $\tau_{L+1} \le \tau_L$. Un niveau n’est jamais moins freiné que le niveau du dessus, car les décisions
  profondes reposent sur moins de kits et sur des familles plus proches, et une perte basse isolée y relève plus souvent du bruit.

Le fichier du modèle porte $(\tau_0, \tau_1, \dots)$ dans `params.tauLevels`.

---

## 5. Évaluation interne (à chaque construction)

Chaque kit est prédit par le modèle de son pli (sans sa famille), avec les $\tau_L$ retenus. Mesures :

| Mesure | Définition |
|---|---|
| Zone / non-zone juste | part des kits dont l’appartenance à la zone est bien prédite |
| Bonne lignée (cohérence) | la branche prédite est l’étiquette, un de ses ancêtres, ou un de ses descendants quand l’étiquette n’est qu’un « au moins » ($e = 0$) ; une réponse « $b$, aucune sous-branche » alors que le kit est dans une sous-branche est fausse |
| Hors lignée | prédiction dans la zone mais sur une autre lignée |
| Précision | la prédiction est aussi profonde que l’étiquette (ou plus profonde si $e = 0$) |
| Profondeur moyenne | nombre de niveaux sous la racine de la branche prédite |
| Indéterminés | trop peu de marqueurs, ou haplotype atypique |
| Non-zone reconnus | part des kits hors zone reconnus comme tels |
| Fidélité des probabilités | pour chaque décision, probabilité annoncée de la classe choisie contre la part de décisions justes, par tranches (50–70, 70–90, 90–99, 99–100 %) |
| Atteinte par branche | pour les branches d’au moins 20 kits, part de leurs kits pour lesquels la prédiction atteint la branche |

---

## 6. Évaluation externe sur des haplotypes choisis

### 6.1 Protocole
Un ensemble de kits est sélectionné par des filtres (branche, projet, pays, panel…), éventuellement réduit par un **échantillon
aléatoire reproductible** (les $n$ kits de plus petit hachage de « graine:identifiant »). Chaque kit est prédit par une version
figée du modèle, puis comparé à sa **branche enregistrée** dans l’arbre de la zone : position placée, sinon haplogroupe écrit
résolu. Elle est exacte seulement si un test SNP l’a placée. Les kits importés **après** la construction de la version
(« nouveaux ») forment le seul sous-ensemble sans recouvrement avec l’apprentissage. Leur note est rapportée à part, de même
que celle des kits placés par SNP.

### 6.2 Barème
Avec $\lambda(\cdot)$ le niveau d’une branche compté depuis la racine de la zone (racine = 1) :

| Résultat | Condition | Points |
|---|---|---|
| exact | branche prédite = branche enregistrée | 1 |
| plus fin, compatible | prédite sous l’enregistrée, et l’enregistrée n’est qu’un « au moins » | 1 |
| moins précis | prédite au-dessus de l’enregistrée, sur sa lignée | $\lambda(\text{prédite}) / \lambda(\text{enregistrée})$ |
| indéterminé | abstention (section 3.6) | 0,2 |
| faux | autre lignée, autre zone, erreur zone / hors zone, ou plus fin qu’une position établie par SNP | 0 |
| non comparable | branche enregistrée inconnue | hors note |

**Note sur 10** = $10 \times$ moyenne des points des kits comparables. On rapporte aussi la **bonne lignée** (exact, plus fin
ou moins précis), le taux d’erreurs, le taux d’indéterminés, la **précision** des « moins précis » (moyenne de
$\lambda_p / \lambda_e$) et la **fidélité** : dans chaque tranche de probabilité annoncée ([50, 70), [70, 90), [90, 95),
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
  les paramètres ($m$, $\alpha$, $\tau_L$, $c_{\min}$, seuil d’abstention…), les statistiques du jeu d’apprentissage, la
  hiérarchie des branches de $\mathcal{A}$, les tables d’effectifs et le résumé de l’évaluation. Les numéros de version ne sont
  jamais réutilisés.
- **Code** : la construction, la prédiction et l’évaluation interne sont des fonctions pures d’un même module JavaScript
  (`shared/predict.js`). Le barème de l’évaluation externe est dans `server/phylo/evalScore.js` et l’analyse des erreurs dans
  `server/phylo/evalWhy.js`.

---

## 9. Résultats préliminaires (données locales, à recalculer)

Zone J2, arbre YFull, mesure du 2026-12-22 :
- 6 071 haplotypes (5 866 J2, 205 non-J2), 730 branches dans la zone de prédiction, 102 marqueurs ;
- 3 757 familles ; plus grande famille 0,9 % ; 30 marqueurs présents chez au moins 80 % des kits ;
- avec un $\tau$ unique (0,15) : zone / non-zone juste 99,5 % ; bonne lignée 93,3 % ; non-J2 reconnus 85,9 % ; tranche annoncée
  90–99 % juste à 95 % ;
- avec $\tau_L$ par niveau et chemin probable : bonne lignée 92,1 % ; précision 53,3 % ; profondeur moyenne 11,3 niveaux ;
- fichier du modèle ≈ 2,9 Mo ; construction ≈ 70 s.

Ces chiffres sont **provisoires**. Ils mêlent des haplotypes étiquetés par test SNP et par déclaration, et aucun kit de ce jeu
n’était placé par test SNP au moment de la mesure. Le jeu final devra être figé (date, sources, nombre de kits par source) et
décrit, et les résultats présentés par panel (Y-12 à Y-111), par profondeur et par source.

---

## 10. Limites et biais

1. **Dépendance entre marqueurs** : la tempérance $\tau$ corrige globalement la sur-confiance, mais elle ne modélise pas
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

## 11. Éthique et protection des données

- Données génétiques (catégorie particulière au sens de l’article 9 du RGPD) : seuls des haplotypes issus de **sources
  publiques** (projets publics, articles publiés) servent à l’apprentissage.
- Le modèle publié ne contient **que des agrégats** : effectifs par valeur et par branche, au moins 5 kits par branche. Il ne
  contient aucun kit, nom ou haplotype individuel.
- La prédiction publique s’exécute **dans le navigateur** : l’haplotype saisi par le visiteur ne quitte pas sa machine.
- Les évaluations détaillées, kit par kit, ne sont visibles que des administrateurs et ne sont pas publiées.

---

## 12. Travaux en cours et perspectives

- **Recommandations de données** (V0.8.130, prévue) : pour chaque branche finale, effectifs en kits et en haplotypes
  différents de la branche et de ses ancêtres (n, n-1, n-2…), niveau jusqu’où la prédiction est fiable (au moins 10 haplotypes
  différents, et au moins 85 % de bonne lignée mesurée quand l’évaluation compte au moins 5 kits sous la branche), et nombre
  d’haplotypes à ajouter pour descendre d’un niveau.
- Pondération des marqueurs par vitesse de mutation ; modélisation explicite des marqueurs liés ; pondération des familles
  ($\sqrt{n}$) ; recalibrage des probabilités à partir de la table annoncé / observé ; fiabilité par panel ; second avis par
  distance génétique ; conseil de SNP à tester là où la descente s’arrête ; choix de l’a priori (effectifs, uniforme,
  population).
- Extension aux zones J1, E et R ; comparaison avec les prédicteurs existants sur un même jeu de test.

---

## 13. Références (à vérifier et compléter)

- Athey T. W. (2005). Haplogroup prediction from Y-STR values using an allele-frequency approach. *Journal of Genetic Genealogy* 1:1–7.
- Athey T. W. (2006). Haplogroup prediction from Y-STR values using a Bayesian-allele-frequency approach. *Journal of Genetic Genealogy* 2:34–39.
- Schlecht J., Kaplan M. E., Barnard K., Karafet T., Hammer M. F., Merchant N. C. (2008). Machine-learning approaches for classifying haplogroup from Y chromosome STR data. *PLoS Computational Biology* 4(5): e1000093.
- YFull : arbre phylogénétique du chromosome Y (version et date à préciser) ; Adamov D., Guryanov V., Karzhavin S., Tagankin V., Urasin V. (2015). Defining a new rate constant for Y-chromosome SNPs based on full sequencing data. *The Russian Journal of Genetic Genealogy* 7(1).
- Guo C., Pleiss G., Sun Y., Weinberger K. Q. (2017). On calibration of modern neural networks. *ICML* (mise à l’échelle par température : parallèle avec $\tau$).
- Kohavi R. (1995). A study of cross-validation and bootstrap for accuracy estimation and model selection. *IJCAI*.

---

## Annexe A — Notations

| Symbole | Sens | Valeur |
|---|---|---|
| $m$ | kits minimum pour qu’une branche soit prédictible | 5 |
| $\alpha$ | lissage des fréquences | 0,5 |
| $w$ | poids d’un kit placé par test SNP | 2 |
| $\tau_L$ | tempérance de la vraisemblance au niveau $L$ | estimée, grille 0,05 – 1 |
| $c_{\min}$ | confiance cumulée minimale du chemin sûr | 0,9 |
| — | seuil du chemin probable (par étape / cumulé) | 0,5 / 0,3 |
| — | marqueurs minimum pour prédire | 8 |
| — | décisions minimum pour un $\tau$ propre à un niveau | 300 |
| $F$ | plis de la validation croisée groupée | 5 |
| — | valeurs STR minimum d’un kit d’apprentissage | 12 |
