# Prédiction de l’haplogroupe à partir des STR (méthode, versions V0.8.116 et V0.8.118)

État : **en service depuis V0.8.116** (V0.8.120 : prérequis et contrôles). Ce document décrit la méthode et ses décisions.
Version rédigée pour un futur article (formules, protocole d’évaluation, limites) : [METHODOLOGIE_PREDICTION_STR.md](METHODOLOGIE_PREDICTION_STR.md),
en anglais [METHODOLOGY_STR_PREDICTION.md](METHODOLOGY_STR_PREDICTION.md) ; lisible par les administrateurs dans Administration → Prédiction STR → 📄 Document de méthode.

## Objectif
À partir d’un haplotype STR (12 à 111 marqueurs, valeurs manquantes permises), dire :
1. si l’homme est dans la **zone de prédiction** du modèle (au départ : **J2**) — sinon « non J2 » ;
2. sinon, la branche la plus précise possible, avec un pourcentage de confiance et une explication.

Contraintes :
- **pas d’IA** : statistique classique, déterministe, explicable ligne par ligne ;
- **utilisable sans base de données** : un fichier de modèle (JSON) et une fonction JavaScript sans dépendance ; page publique sur le
  site dna (GitHub Pages), et réutilisable dans d’autres applications ou modules ;
- **évolutif** : chaque nouvelle version du modèle se reconstruit à partir des données à jour, selon la même méthode, et n’est publiée
  que si elle n’est pas moins bonne que la précédente.

## Données utilisées (SmartDNA)
- valeurs STR des kits (`phylo.str_value`) ;
- haplogroupe écrit dans la table STR et sa **position dans l’arbre Y-SNP** (V0.8.113–V0.8.114 : `phylo.haplo_resolve`, ancrage dans
  l’arbre de référence J2) ;
- kits **placés par un test SNP** (position finale, poids plus fort) ;
- arbre Y-SNP de référence (J2) : la hiérarchie des branches.

Règles d’étiquetage :
- un kit déclaré « J-L25 » apprend pour J-L25 **et ses ancêtres** seulement, jamais pour ses sous-branches (le test n’était peut-être pas affiné) ;
- un kit placé par test SNP apprend pour sa branche exacte ;
- un kit dont l’haplogroupe est hors de J2 (autre haplogroupe, ex. E, R1b, J1) sert d’exemple « non J2 » ;
- un kit incohérent (« ⚠ ») ou sans haplogroupe n’est pas utilisé.

Mise en œuvre (V0.8.116, `server/phylo/predict.js`, `trainingSet`) — kits d’au moins 12 valeurs STR :
- **branche placée** : la branche du kit dans l’arbre de la zone, ou son ancre dans cet arbre quand le kit est dans un arbre qui le
  prend pour référence (J-SK1382 → J2) ; exacte seulement si `evidence = 'snp'` (et, par l’ancre, si la branche porte le même nom) ;
- **haplogroupe écrit** : sa position (`phylo.haplo_resolve`, nœud ou ancre dans l’arbre de la zone), sinon recherche par nom, alias ou
  SNP dans l’arbre de la zone (kits sans arbre) ;
- les deux : la plus profonde si l’une est sous l’autre ; sinon le kit est incohérent et écarté ;
- **non zone** : aucune des deux, et un haplogroupe écrit dont la lettre (ou le chiffre qui suit) diffère de la racine (E-M81, R1b, J1 pour J2) ;
- **famille** (validation croisée) : nom de famille, sinon dernier mot du nom, sinon projet du lot d’import.

## Algorithme
1. **Tables de fréquences.** Pour chaque branche de la zone : fréquence de chaque valeur de chaque marqueur chez les kits de cette branche
   et de ses sous-branches, avec un lissage (une valeur jamais vue n’a pas une probabilité nulle) ; marqueurs à plusieurs copies traités
   comme une valeur composée.
2. **Vraisemblance.** Pour un haplotype : produit des fréquences de ses valeurs, marqueur par marqueur (somme de logarithmes) ; les
   marqueurs absents sont ignorés. Probabilité de chaque branche par la règle de Bayes, avec un a priori tiré des effectifs.
3. **Descente dans l’arbre.** Étape 1 : J2 / non J2. Puis, à chaque branche, comparaison des sous-branches ; descente vers la plus probable
   tant que la confiance reste au-dessus du seuil. Réponse « au moins X » plutôt qu’une branche trop basse devinée.
4. **Abstention.** Un haplotype trop éloigné de toutes les branches connues donne « indéterminé ».
   **Frein par étage (V0.8.118).** Les marqueurs ne sont pas indépendants (DYS389i/ii, copies de DYS385, familles) : la vraisemblance est
   « freinée » par un exposant τ. τ est choisi étage par étage (0 = zone / non zone, 1 = choix sous la racine, …) : chaque décision d’un kit
   de test est jugée sur sa vraie lignée, et l’étage prend le τ de plus faible erreur logarithmique ; il faut au moins 300 décisions pour
   avoir son propre τ, et un étage n’est jamais moins freiné que celui du dessus. Le fichier du modèle porte `params.tauLevels`.
   **Chemin probable (V0.8.118).** Sous le chemin sûr, la branche la plus probable étage après étage tant qu’elle l’emporte sur ses sœurs
   (≥ 50 %) et que tout le chemin garde au moins 30 % ; présenté comme « probable, sans certitude ».
5. **Explication.** Pour chaque résultat : branche, pourcentage, deuxième hypothèse, nombre de marqueurs comparés, marqueurs qui ont le plus
   pesé (ex. « DYS388 = 15 : fort en faveur de J-L192 »).

## Confidentialité (charte : données génétiques)
- le modèle publié ne contient que des **agrégats** (fréquences par branche), jamais un kit, un nom ou un haplotype individuel ;
- une branche n’entre dans la zone de prédiction qu’avec **au moins 5 kits** ; en dessous, elle est fusionnée avec sa branche parente
  (même règle que « moins de 5 → Autres » des statistiques publiques) ;
- **décidé le 2026-12-22** : les STR importés viennent de projets publics ; tous les kits de la table peuvent servir au modèle publié
  (agrégats seulement, au moins 5 kits par branche) ; les kits de la table suffisent pour les exemples « non J2 ».

## Évaluation (à chaque version)
- **validation croisée par famille / projet** : chaque kit est prédit par un modèle construit sans sa famille ni son projet (sinon les
  haplotypes presque identiques d’une même famille gonflent les scores) ;
- mesures : précision par niveau (J2, branche intermédiaire, branche fine), taux d’« indéterminé », justesse des pourcentages
  (un « 90 % » doit avoir raison 9 fois sur 10) ;
- **non-régression** : la nouvelle version est comparée à la version en service ; publication seulement si elle n’est pas moins bonne
  (« bonne lignée » et « zone / non zone » pas plus de 0,5 point en dessous), sauf confirmation de l’administrateur (notée au journal).

Mesures du rapport (V0.8.116) : bonne réponse zone / non zone ; kits de la zone dont la branche prédite est sur leur lignée (« bonne
lignée » : la branche connue, un ancêtre, ou un descendant quand la branche connue n’est qu’un « au moins ») ; branche hors lignée ;
prédiction aussi précise que la branche connue ; profondeur moyenne ; indéterminé ; trop peu de marqueurs ; justesse des pourcentages
par tranche (50–70, 70–90, 90–99, 99–100 %) ; atteinte par branche (≥ 20 kits). Le paramètre τ (tempérance de la vraisemblance, qui
corrige la dépendance entre marqueurs) est choisi à chaque version parmi 0,05 à 1 par la plus faible erreur logarithmique des étapes.

Première mesure sur les données locales (2026-12-22, arbre YFull J2) : 6 071 haplotypes (5 866 J2, 205 non J2), 730 branches, 102
marqueurs ; τ = 0,15 ; zone / non zone juste à 99,5 % ; bonne lignée 93,3 % ; non J2 reconnus 85,9 % ; pourcentages annoncés fidèles
(90–99 % annoncé → 95 % juste) ; fichier de 2,9 Mo ; construction ≈ 35 s.

## Une version du modèle
Fichier `predict-<zone>-v<numéro>.json`, par exemple `predict-J2-v1.json` (table `phylo.predict_model` ; numéro par zone, jamais
réutilisé, même après la suppression d’un brouillon) :
- numéro, date, version de SmartDNA qui l’a construit ;
- nombre d’haplotypes, de kits testés SNP, de branches, d’haplogroupes « non J2 » ;
- **zone de prédiction** : liste des branches prédictibles (≥ 5 kits) et leur hiérarchie ;
- marqueurs utilisés et leur ordre ;
- tables de fréquences, a priori, seuils ;
- résultats de l’évaluation.

Champs du fichier (format `smartdna-predict`, `formatVersion` 1) : `zone`, `version`, `date`, `app`, `root`, `markers` (ordre FTDNA),
`values` (nombre de valeurs distinctes par marqueur, pour le lissage), `params` (`minKits`, `alpha`, `tau`, `minConfidence`,
`minMarkers`, `snpWeight`, `ood` : seuil « indéterminé »), `stats`, `nodes` (`id`, `name`, `parent`, `n`, `kids`, `rest`), `tables`
(par branche : `n`, `v` = effectifs de chaque valeur par marqueur, `m` = effectif par marqueur quand il diffère de `n` ; clé `<id>*` =
« la branche mais aucune de ses sous-branches connues » ; clé `~` = non zone), `evaluation`.

Fonction exportée (`shared/predict.js`, module JavaScript sans dépendance ; téléchargeable dans l’administration) :

```js
import { predict, parseHaplotype } from "./predict.js";
predict(haplotype, model)   // haplotype : { DYS393: "13", DYS385: "13-17", … }, « DYS393=13, … » ou valeurs dans l’ordre FTDNA
// → { status: "ok" | "few" | "unknown", inZone, pZone, path: [{ id, name, p, cum }], best: { id, name, cum, rest },
//     alternatives, reasons: [{ marker, value, weight }], compared, model: { zone, version, date } }
```

Lissage : P(valeur | branche) = (effectif + α) / (effectif du marqueur + α × (valeurs distinctes + 1)) ; score d’une branche =
log a priori ((n + 1) / (total + k)) + τ × log-vraisemblance ; descente tant que la confiance cumulée reste ≥ `minConfidence`.

## Mise à jour du modèle (SmartDNA → administration)
1. « Construire une nouvelle version » : calcul à partir des données du moment, évaluation, rapport.
2. Comparaison avec la version en service.
3. Publication par l’administrateur : version figée, ajoutée à l’historique ; anciennes versions téléchargeables.
4. Le fichier de la version publiée est déposé sur le site dna (page de prédiction, sans base ni connexion) — V0.8.119 : bouton
   « Publier sur le site » (un commit : `predict/index.json`, `predict/predict-<zone>-v<n>.json`, `predict/predict-router-v<n>.json`,
   `js/predict-core.js`, `js/predict-svg.js`). L’évaluation détaillée n’est pas publiée, seulement son résumé.

**Aiguillage (V0.8.119).** Quand plusieurs zones ont un modèle (J2, J1, E, R…), un modèle à un étage choisit la zone : racine « Y »,
une classe par zone en service, plus « autre haplogroupe » (kits hors de toutes les zones). Appris sur les kits de chaque zone tels que
les étiquette le modèle de cette zone ; un kit présent dans deux zones (arbres emboîtés) est écarté. Sa probabilité remplace l’étape
« zone / non zone » du modèle de la zone choisie. Sans aiguillage, la page prend la zone dont le modèle est le plus sûr.

V0.8.116 : Administration → **Prédiction STR** (administrateurs) ; routes `GET /api/phylo/predict`, `POST /api/phylo/predict/build`
(`{ tree, minConfidence, note }`), `GET /api/phylo/predict/:id`, `GET /api/phylo/predict/:id/model.json`,
`POST /api/phylo/predict/:id/publish` (`{ force }`, 409 si moins bonne), `DELETE /api/phylo/predict/:id` (brouillon seulement),
`GET /api/phylo/predict/predict.js` ; journal `predict-build`, `predict-publish`, `predict-delete`.

V0.8.118 : la construction est une tâche : `POST /api/phylo/predict/build` répond 202 `{ job }` (409 si une autre tourne ; `wait: true`
attend la fin), `GET /api/phylo/predict/build/status` donne `{ pct, step: read|evaluate|check|model|save|done, elapsedMs, error, result }`.
Le calcul tourne dans un processus séparé (`server/phylo/predictWorker.js`) : mesure locale J2 ≈ 70 s, retard du serveur ≤ 20 ms.
`predict()` rend aussi `steps` (choix de chaque étage, pour les graphiques) et `probable`.

## Prérequis et contrôles (V0.8.120)
Avant chaque construction (`prerequisites()` de `shared/predict.js`, seuils `PREREQ`, décidés le 2026-12-22), sur le jeu d’apprentissage :

| Critère | Seuil | Type |
|---|---|---|
| haplotypes de la zone | ≥ 100 | bloquant |
| familles différentes | ≥ 20 | bloquant |
| plus grande famille | ≤ 50 % | bloquant |
| sous-branches de la racine avec ≥ 5 kits | ≥ 2 | bloquant |
| marqueurs présents chez ≥ 80 % des kits | ≥ 12 | bloquant |
| kits hors zone | ≥ 50 | avertissement (pas pour l’aiguillage) |
| kits placés par un test SNP | ≥ 30 | avertissement (pas pour l’aiguillage) |
| plus grande famille | ≤ 20 % | avertissement |
| kits incohérents écartés | ≤ 5 % | avertissement |
| valeurs STR par kit (médiane) | ≥ 25 | avertissement |
| branches ≥ 20 kits / 5 à 19 kits | — | information |

Un bloquant non rempli refuse la construction (422, `{ error, prereq }`) ; `trial: true` construit quand même une **version d’essai**
(`stats.trial`), jamais mise en service. `GET /api/phylo/predict/check?tree=<slug>|__router` donne les prérequis sans construire.
Mesure locale (2026-12-22) : J2 remplit les bloquants (5 866 haplotypes, 3 757 familles, plus grande 0,9 %, 30 marqueurs communs) avec
un avertissement (aucun kit placé par un test SNP) ; J-SK1382 serait bloqué (62 haplotypes, une sous-branche).

Avant la mise en service (`controls()`, seuils `CONTROLS`) : bonne lignée ≥ 85 % ; zone / non zone ≥ 95 % ; aiguillage : bonne zone
≥ 95 % ; excès de confiance (annoncé − réellement juste, tranches d’au moins 50 étapes) ≤ 5 points. Non atteints : 409 `{ controls }`,
`force: true` après confirmation, noté au journal (`predict-publish` avec `forced` et `controls`).

## Pistes d’amélioration (sans IA)
Chacune mesurée par la validation croisée avant d’être gardée : poids par vitesse de mutation ; marqueurs liés (DYS389ii − DYS389i,
copies de DYS385, DYS464, CDY) ; familles pondérées (√n) ; recalibrage des pourcentages à partir du tableau annoncé / juste ; fiabilité
par panel (Y-12 … Y-111) ; deuxième avis par distance génétique ; SNP conseillé quand la descente s’arrête ; choix de l’a priori
(effectifs, uniforme, population) ; relier davantage de kits testés SNP. Fait : l’aiguillage (V0.8.119).

## Étapes
- **V0.8.116** ✅ : construction du modèle, évaluation, versions et historique dans l’administration.
- **V0.8.117** ✅ : STR importés d’articles scientifiques (lot relié à un article, marqueurs de la première ligne, préfixe des codes) ; le rapport d’une version compte les haplotypes venus d’articles.
- **V0.8.118** ✅ : frein par étage, chemin probable, graphiques et fiche SVG/PNG, construction en tâche de fond avec progression.
- **V0.8.119** ✅ : aiguillage entre les zones, publication sur le site dna, page publique en 5 langues (J2 d’abord, prête pour J1, E, R).
- **V0.8.120** ✅ : prérequis vérifiés avant chaque construction, contrôles avant mise en service, méthode et mise en ligne pas à pas dans l’aide (rubrique `admin-prediction`), pistes d’amélioration.
- Plus tard : nom et logo définitifs du prédicteur (« … by SmartDNA »).

## Évaluation sur des haplotypes choisis (V0.8.123)

Depuis la page STR, les kits des filtres (ou d’une branche de la synthèse) sont prédits par une version et comparés avec leur haplogroupe enregistré (`server/phylo/predictEval.js`, barème `server/phylo/evalScore.js`) : exact ou plus fin compatible 1, moins précis = niveau prédit ÷ niveau enregistré, indéterminé 0,2, faux 0, non comparable hors note ; note /10 = 10 × moyenne. Kits « nouveaux » = importés après la construction de la version (seule mesure sans recouvrement avec l’apprentissage) ; échantillon au hasard reproductible (graine). Résultats dans `phylo.predict_eval` / `phylo.predict_eval_kit`, visibles des administrateurs seulement.

## Y entier et document de couverture (V0.8.136)

- **Règle de profondeur** : une branche entre dans le modèle si elle a au moins 5 **haplotypes différents** (valeurs identiques sur les marqueurs communs = un seul haplotype ; marqueurs communs = présents chez ≥ 80 % des kits de la zone, sinon les 12 plus fréquents). Paramètre `areaBy: "haplotypes"` (défaut de toute nouvelle construction ; `"kits"` = ancienne règle), `coreShare: 0.8`. La prédiction descend donc aussi profond que le permet le nombre d’haplotypes différents disponibles.
- **Y entier** : zone `Y` construite sur l’arbre YFull complet (`tree.full_source`), sans classe « non zone ». Les écritures d’haplogroupes sont résolues par requêtes ciblées (`resolveWritings` dans `server/phylo/position.js`), sans charger l’arbre complet. Les ancres des racines des autres arbres (`links`) permettent le passage au modèle de zone en service (J2) : `routedPredict` → `wholePredict` dans `shared/predict.js`. En service, Y entier remplace l’aiguillage.
- **Document de couverture** : `coverageOf` (`shared/predict.js`), rendu `coverageHtml` (`shared/predictDoc.js`, 5 langues), colonne `phylo.predict_model.coverage`, comparaison avec la version précédente, effectifs < 5 écrits « moins de 5 ». Accès : Administration → Prédiction STR → 📄 Couverture (chaque version), essai de prédiction, et page publique `predict_<langue>.html` (fichiers `predict/coverage-<zone>-v<n>.json` + `js/predict-doc.js`, écrits par « Publier sur le site » après aperçu et confirmation).
- **Mémoire** : un modèle de pli à la fois, décisions compactes, tables en `Map`, modèle renvoyé en texte par le fil de calcul ; limite `PREDICT_WORKER_MB` (défaut 320) ; dépassement → message 503 « Mémoire insuffisante… ».
- **Mesure locale** (agrégats, à recalculer en production) : 10 930 kits, 10 084 haplotypes différents, 6 418 familles, 1 987 branches, profondeur max 53 ; construction ≈ 8 min ; modèle 8 Mo, couverture 139 Ko ; bonne lignée 93,2 % (J2 97,1 %, J1 93,4 %, R1 94,6 %, E 87,5 %, T 80,4 %).
- **Ordre en production** : publier d’abord la page du site (dna), puis Administration → Prédiction STR → arbre « Y entier — arbre YFull complet » → Construire → lire la couverture → Mettre en service → Publier sur le site (sur confirmation) → `git pull` dna.
