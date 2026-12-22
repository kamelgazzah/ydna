# Prédiction de l’haplogroupe à partir des STR (méthode, versions V0.8.116 et V0.8.117)

État : **méthode décidée le 2026-12-22, pas encore codée.** Ce document fixe la démarche avant le code.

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

## Algorithme
1. **Tables de fréquences.** Pour chaque branche de la zone : fréquence de chaque valeur de chaque marqueur chez les kits de cette branche
   et de ses sous-branches, avec un lissage (une valeur jamais vue n’a pas une probabilité nulle) ; marqueurs à plusieurs copies traités
   comme une valeur composée.
2. **Vraisemblance.** Pour un haplotype : produit des fréquences de ses valeurs, marqueur par marqueur (somme de logarithmes) ; les
   marqueurs absents sont ignorés. Probabilité de chaque branche par la règle de Bayes, avec un a priori tiré des effectifs.
3. **Descente dans l’arbre.** Étape 1 : J2 / non J2. Puis, à chaque branche, comparaison des sous-branches ; descente vers la plus probable
   tant que la confiance reste au-dessus du seuil. Réponse « au moins X » plutôt qu’une branche trop basse devinée.
4. **Abstention.** Un haplotype trop éloigné de toutes les branches connues donne « indéterminé ».
5. **Explication.** Pour chaque résultat : branche, pourcentage, deuxième hypothèse, nombre de marqueurs comparés, marqueurs qui ont le plus
   pesé (ex. « DYS388 = 15 : fort en faveur de J-L192 »).

## Confidentialité (charte : données génétiques)
- le modèle publié ne contient que des **agrégats** (fréquences par branche), jamais un kit, un nom ou un haplotype individuel ;
- une branche n’entre dans la zone de prédiction qu’avec **au moins 5 kits** ; en dessous, elle est fusionnée avec sa branche parente
  (même règle que « moins de 5 → Autres » des statistiques publiques) ;
- **à trancher avant la V0.8.116** : quels kits peuvent servir à un modèle publié. La ROADMAP prévoyait jusqu’ici un entraînement sur
  données simulées jusqu’à la V0.11 ; la source des STR importés (projets publics ou non) décide de ce qui est permis.

## Évaluation (à chaque version)
- **validation croisée par famille / projet** : chaque kit est prédit par un modèle construit sans sa famille ni son projet (sinon les
  haplotypes presque identiques d’une même famille gonflent les scores) ;
- mesures : précision par niveau (J2, branche intermédiaire, branche fine), taux d’« indéterminé », justesse des pourcentages
  (un « 90 % » doit avoir raison 9 fois sur 10) ;
- **non-régression** : la nouvelle version est comparée à la version en service ; publication seulement si elle n’est pas moins bonne.

## Une version du modèle
Fichier `predict-<zone>-v<numéro>.json`, par exemple `predict-J2-v1.0.json` :
- numéro, date, version de SmartDNA qui l’a construit ;
- nombre d’haplotypes, de kits testés SNP, de branches, d’haplogroupes « non J2 » ;
- **zone de prédiction** : liste des branches prédictibles (≥ 5 kits) et leur hiérarchie ;
- marqueurs utilisés et leur ordre ;
- tables de fréquences, a priori, seuils ;
- résultats de l’évaluation.

Fonction exportée (module JavaScript sans dépendance) :

```js
predict(haplotype, model)   // haplotype : { DYS393: "13", DYS385: "13-17", … }
// → { inZone, path: [{ branch, p }], best, alternatives, compared, reasons, model: { zone, version, date } }
```

## Mise à jour du modèle (SmartDNA → administration)
1. « Construire une nouvelle version » : calcul à partir des données du moment, évaluation, rapport.
2. Comparaison avec la version en service.
3. Publication par l’administrateur : version figée, ajoutée à l’historique ; anciennes versions téléchargeables.
4. Le fichier de la version publiée est déposé sur le site dna (page de prédiction, sans base ni connexion).

## Étapes
- **V0.8.116** : construction du modèle, évaluation, versions et historique dans l’administration.
- **V0.8.117** : module exportable et page publique sur le site dna (5 langues ; dépôt dna publié avant ydna).
