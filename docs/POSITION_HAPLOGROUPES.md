# Position des haplogroupes importés dans l’arbre Y-SNP (V0.8.113, arbre de référence V0.8.114)

Code : `server/phylo/position.js` (calcul) et `server/phylo/haplotypes.js` (filtre de la page 🧬 STR).

## Le problème
Un fichier STR donne souvent un haplogroupe écrit (« J-L192 », « J-M172 », « J-SK1382* », « Y14448 »…).
Cette écriture dit que l’homme est **sur cette branche ou en dessous** : le test n’a peut-être pas été affiné.
On veut que le filtre « J-L192 » trouve tous les kits dont la position est J-L192 **ou une de ses sous-branches**, vite, sans
parcourir l’arbre à chaque recherche, et de façon explicable.

## A. Résoudre chaque écriture une seule fois
Table `phylo.haplo_resolve (tree_id, declared, node_id, kind, how, depth)` : **une ligne par écriture distincte** d’un arbre
(par exemple 2 600 écritures pour 7 600 kits), pas une par kit. Ordre fixe, le premier qui répond gagne :

| Ordre | Règle | `kind` / `how` |
|---|---|---|
| 1 | alias choisi par l’administrateur (`phylo.haplo_alias`, aussi depuis « À classer ») | `node` / `alias` |
| 2 | nom exact d’une branche (avec ou sans « J- », avec ou sans « * ») | `node` / `name` |
| 3 | SNP ou synonyme de SNP d’une branche (la partie après « J- », sans « * ») | `node` / `snp` |
| 4 | haplogroupe de la **chaîne des ancêtres** au-dessus de la racine (`phylo.tree.ancestors`, du plus ancien au parent de la racine) | `upstream` / `chain`, `depth` = rang (0 = le plus ancien) |
| 5 | rien de tout cela | `unknown` |

Les écritures non reconnues sont listées dans « 📍 Positions des haplogroupes » avec leur nombre de kits ; « Choisir la branche » crée un alias.

## B. Numéroter l’arbre en intervalles
Chaque branche reçoit `pre` (rang dans un parcours en profondeur) et `post` (rang de son dernier descendant).
**« N est sous X » ⇔ X.pre ≤ N.pre ≤ X.post** : une simple comparaison, sans requête récursive.
Un parcours complet coûte quelques millisecondes, même pour des milliers de branches.

## C. Recalculer seulement quand il le faut
Des déclencheurs SQL (une fois par instruction, pas par ligne) lèvent un drapeau sur `phylo.tree` :
- `shape_dirty` : branches ajoutées, supprimées, déplacées ou renommées, SNP ou alias modifiés, chaîne des ancêtres changée → numérotation et résolution refaites ;
- `keys_dirty` : kits importés ou haplogroupe modifié → seules les **nouvelles** écritures sont résolues.

`ensurePositions()` s’exécute avant chaque liste : s’il n’y a pas de drapeau, c’est une seule lecture (≈ 2 ms). Le premier appel
verrouille la ligne de l’arbre ; les appels simultanés attendent puis trouvent le drapeau déjà baissé.

## D. Position d’un kit et filtre
- Position **P** = la branche où le kit est placé (test SNP, alias, choix de l’administrateur…), sinon la branche de son haplogroupe écrit
  (« au moins là »). Si l’haplogroupe écrit est **sous** la branche placée, c’est lui qui compte (plus précis).
- Si l’un n’est ni au-dessus ni en dessous de l’autre : badge **⚠ incohérent**.
- Filtre X (nom de branche ou SNP) :
  - **certains** : P sous X (ou P = X avec « Inclure les sous-branches » décoché) ;
  - **compatibles, non affinés** (case « Inclure les moins précis ») : P au-dessus de X, ou haplogroupe de la chaîne des ancêtres ;
    sauf un kit placé par **test SNP** (position finale) ;
  - les branches sœurs et les autres lignées sont exclues.
- Filtre sur un haplogroupe de la chaîne (ex. J-M172) : tous les kits de l’arbre et ceux déclarés à ce niveau ou plus bas dans la chaîne
  sont certains ; ceux déclarés plus haut sont compatibles.
- Une écriture inconnue reste trouvable par son texte exact.

## E. Valeurs de marqueurs
Paramètre `mk` : `DYS393:eq:13;DYS390:rg:23..24;DYS19:ne:15;DYS458:has;DYS456:no` (toutes les conditions ensemble, 40 au plus,
marqueurs inconnus ignorés). Les valeurs à plusieurs copies s’écrivent avec un tiret (« 11-14 », « 11,14 » est accepté).
Index `phylo.str_value (marker, value)`. « ≈ » sur une ligne recopie les 12 premiers marqueurs du kit comme conditions.

## F. Haplotype saisi
Paramètre `hap` : valeurs dans l’ordre FTDNA des marqueurs non calculés, séparées par des virgules ; une valeur vide n’est pas comparée.
`tol` (0, 1, 2) : chaque copie à ± tol au plus, même nombre de copies ; `gd` : écart total maximal ; `miss=1` : un kit sans tous ces
marqueurs est comparé sur les marqueurs communs (12 au moins, ou tous ceux saisis s’il y en a moins).
Calcul en une passe sur les valeurs des marqueurs saisis (index sur le marqueur), groupées par kit : marqueurs communs, marqueurs dans la
tolérance, écart total (somme des différences). La liste est triée par écart.

## G. Arbre de référence (V0.8.114)
Un petit arbre (J-SK1382, 91 branches) ne connaît pas les haplogroupes plus anciens ou voisins (J-Z435, J-L25, J2) ; un grand arbre
YFull importé ensuite (J2, 6 467 branches) les connaît.
- **Choix** (`phylo.tree.host_mode` : `auto` | `none` | `manual` + `host_id`) : en automatique, le plus grand autre arbre qui contient une
  branche du même nom que la racine, et plus grand que l’arbre lui-même. Un seul niveau : la référence d’une référence n’est pas suivie.
  Route `PATCH /phylo/trees/:slug/host` (administrateur, journal `tree-host`).
- **Ancrage** (`phylo.node.anchor_id`) : chaque branche du petit arbre est reliée à la branche de même nom de l’arbre de référence,
  sinon à l’ancre de son plus proche ancêtre. `phylo.tree.ref_tree_id / ref_pre / ref_post` gardent l’intervalle de la racine dans
  l’arbre de référence.
- **Résolution** d’une écriture : d’abord le petit arbre (ancre de la branche trouvée), puis l’arbre de référence : sous l’intervalle de
  la racine → `node` (« ≥ branche (J2) ») ; ancêtre de la racine → `upstream` (« ↑ au-dessus de la racine (J-L25) ») ; ailleurs →
  `outside` (« ⤳ autre lignée »), puis la chaîne des ancêtres, puis `unknown`. `phylo.haplo_resolve.anchor_id` garde la branche trouvée.
- **Filtre** X : cherché dans les arbres affichés et dans leur arbre de référence ; les positions sont comparées sur les ancres
  (un seul arbre, donc une comparaison d’intervalles). Un kit d’une autre lignée n’est jamais certain ni compatible pour J-L192.
- **Comparaison dans le bon arbre** (correction V0.8.115) : un kit dont la position est dans son propre arbre (branche placée, ou
  haplogroupe écrit trouvé dans cet arbre) est comparé **dans cet arbre** ; l’arbre de référence ne sert que pour un X que cet arbre n’a
  pas (J-L25, J2, J-Z435), par l’ancre de la position. Raison : une branche absente de l’arbre de référence (J-SK1382*, « J-SK1382 mais
  pas J-L192 ») est ancrée à son ancêtre (J-SK1382) et perdrait son sens ; elle n’est donc jamais « sous J-L192 » ni compatible avec lui,
  et « compatible » via l’arbre de référence exige une ancre exacte (même nom). Un kit placé seulement par l’arbre de référence au-dessus
  de la racine n’est pas « certain » sous un haplogroupe de la chaîne des ancêtres.
- **Recalcul** : un changement de forme de n’importe quel arbre (déplacement, import YFull) ou du choix de référence marque tous les arbres ;
  ancrage et résolution sont refaits au premier affichage suivant.

## H. Arbre de référence préféré : FTDNA ou YFull (V0.8.139)
- **Réglage** `app_settings` clé `phylo.reference` (`{source: "ftdna" | "yfull"}`, défaut `ftdna`) ; `GET /api/phylo/reference`
  (connecté : réglage + référence de chaque arbre), `PUT` (administrateur : marque tous les arbres `shape_dirty`, journal
  `tree-reference` sur chaque arbre qui n’est pas complet). Carte « 🧭 Arbre de référence » d’Administration → Phylogénie.
- **Choix automatique** (`chooseHosts`, `position.js`) : les arbres complets (`full_source` YFull, `ftdna_source` FTDNA) n’ont jamais de
  référence ; « Aucun » et « choisi » (`why = manual`) gardent la main. Sinon, dans l’ordre du réglage : FTDNA **s’il couvre la racine**
  (`ftdnaCovered` : un départ dont le dernier balayage est `done`, retrouvé dans l’arbre FTDNA par nom ou `node_source.ext_name`, dont
  l’intervalle contient la racine), YFull s’il contient la racine. `why` = `pref` ou `fallback` ; à défaut, le plus grand arbre qui
  contient la racine (`auto`). Un balayage terminé marque les arbres à recalculer.
- **Second recours** (`phylo.tree.ref_second_id`) : quand la référence est un arbre complet, l’autre arbre complet. Une écriture
  inconnue de l’arbre et de la référence y est cherchée ; on remonte ses ancêtres (CTE récursive, nom + 5 premiers SNP) jusqu’au premier
  retrouvé dans la référence → `how = second` (position approchée), puis la même classification `node` / `upstream` / `outside`.
- **Ancrage par SNP** : une branche sans nom commun avec la référence est ancrée par vote sur ses 5 premiers SNP (FTDNA et YFull
  n’écrivent pas toujours les mêmes noms).
- **Prédiction** : « Y entier » se construit sur l’arbre complet préféré (FTDNA si présent), l’autre ensuite ; les arbres proposés pour
  un kit mettent les arbres ordinaires d’abord, puis l’arbre préféré.

## Mesures V0.8.114 (base locale, 8 808 kits, 3 046 écritures, J2 = 6 467 branches)
- calcul complet (ancrage + résolution, les deux arbres) : 810 ms, une fois après un changement d’arbre ; sans changement : 1 ms ;
- page de 50 lignes : 280 à 340 ms avec ou sans filtre d’haplogroupe, comme en V0.8.113 sur les mêmes données ;
- écritures : 39 placées dans le petit arbre ou sous sa racine, 11 au-dessus, 1 432 sur une autre lignée, 1 564 inconnues même de J2 ;
- kits trouvés par le filtre : J-Z435 271 (58 par le texte seul en V0.8.113), J-L25 1 120 (83), J2 6 809 (0).

## Mesures V0.8.113 (base locale, 7 589 kits, 2 646 écritures)
- haplotype saisi de 11 marqueurs : ≈ 75 ms ; de 30 marqueurs à ± 1 : ≈ 120 ms ;
- calcul complet : 152 ms (une fois) ; sans changement : 2 ms ;
- filtre J-L192 : ≈ 80 ms ; filtre sur deux marqueurs : 16 ms.
