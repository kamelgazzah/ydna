# Balayage FTDNA (V0.8.137)

Comparer une branche d’un arbre Y-SNP (J2, J-SK1382, YFull complet…) avec la phylogénie de FamilyTreeDNA (FTDNA Discover), pour trouver les branches que FTDNA connaît et que l’arbre n’a pas, et voir quelle part de l’arbre a déjà été comparée.

## Source et règles

- Un fichier JSON par branche : `https://discover.familytreedna.com/resources/y-dna/<branche>.json`. Il donne le nom, la branche parente (`haplogroup.parent_name`), les sous-branches directes (`descendants.children`), les SNP et leurs alias (`variants`), la version de l’arbre (`tree.version_*`) et le nombre de branches en dessous (`upgrades.bigy.subclades`). Le fichier de la racine (A-PR2921) a le même format : il n’existe pas de fichier de l’arbre entier ; il faut un fichier par branche.
- Le `robots.txt` du site interdit `/resources/y-dna/` à tout programme, et le contenu n’a pas de licence libre (contrairement à YFull, CC BY 4.0). La lecture est **une décision de l’administrateur**, confirmée à chaque lancement (case à cocher, `accept: true` exigé par le serveur), sous sa responsabilité.
- Garde-fous : lecture lancée à la main seulement ; au plus une requête par seconde (`FTDNA_DELAY_MS`, 1000 par défaut) ; nom honnête (`SmartDNA/<version> …`, jamais celui d’un navigateur) ; arrêt immédiat sur 401, 403 ou 429 ; deux nouveaux essais espacés (×5, ×15) sur 5xx ou réseau, arrêt après 5 erreurs de suite ; fichier de 3 Mo au plus ; aucune redirection ; nom de branche vérifié (`FT_NAME`) avant d’entrer dans l’adresse ; seule l’adresse FTDNA est acceptée au départ. `FTDNA_BASE` ne sert qu’aux tests (faux serveur local).
- Gardé : la structure seulement (nom, parent, sous-branches, SNP + alias, nombre annoncé, version). Jamais les textes, âges, échantillons anciens, pays, projets, célébrités. Rien de la base n’est envoyé à FTDNA.

## Lecture (`server/phylo/ftdnaScan.js`)

- Une lecture à la fois, dans le serveur (le travail est surtout de l’attente réseau). Parcours en largeur depuis la branche de départ : une lecture limitée couvre d’abord les niveaux du haut.
- La branche de départ est toujours relue (elle donne la version courante). Une branche déjà lue dans la **même version** n’est pas redemandée (reprise après arrêt ou limite) ; « Relire aussi les branches déjà lues » force la relecture.
- Limite de requêtes par lecture : 2 000 par défaut, 20 000 au plus. Au-delà : état `limit`, la suite reprend au prochain lancement.
- Tables : `phylo.ftdna_branch` (une ligne par branche FTDNA, globale), `phylo.ftdna_scan` (les lectures : départ, branche de l’arbre, état, comptes), `phylo.ftdna_match` (comparaison par arbre, avec décisions). Une lecture en cours lors d’un redémarrage devient `interrupted`. Chaque lecture est notée au journal (`ftdna-scan`).

## Comparaison (`matchTree`)

Pour chaque départ (le plus large d’abord), de haut en bas : la branche FTDNA de départ correspond à la branche choisie dans l’arbre (`root`). Chaque sous-branche FTDNA est cherchée **seulement sous la branche de l’arbre où se trouve sa parente** (son « hôte »), par ses SNP et alias (clé : majuscules, sans espaces ni tirets ; SNP récurrents exclus). Par branche de l’arbre, on compte les SNP FTDNA qui s’y trouvent :

| Cas | Règle | Hôte des sous-branches |
|---|---|---|
| `same` | meilleure branche ≠ hôte, unique, ≥ 3 SNP ou ≥ 50 % des SNP FTDNA | cette branche |
| `split` | les SNP sont sur l’hôte lui-même | l’hôte |
| `new` | aucun SNP dans l’arbre | l’hôte |
| `doubt` | égalité ou trop peu de SNP | l’hôte |
| `missing` | fichier absent (404) | — |

Les décisions sont gardées d’une comparaison à l’autre : branche créée (`applied_id`), « c’est cette branche » (`decision = same`, `chosen_id`), « nouvelle branche » pour une douteuse (`decision = new`), refus.

## Synthèse

Sous une branche X de l’arbre (paragroupes exclus) :

- **retrouvée** : une branche FTDNA y correspond ;
- **non balayée** : aucune branche FTDNA lue n’a d’hôte au-dessus d’elle, ou l’hôte le plus proche a des sous-branches FTDNA pas encore lues ;
- **arbre seulement** : sinon (balayée, FTDNA ne l’a pas).

S’y ajoutent : la lecture FTDNA depuis la branche FTDNA de X (lues / annoncées), les branches FTDNA par cas et par décision, le détail par sous-branche directe, les fichiers pas encore lus (avec leur hôte), les lectures de l’arbre. `GET /api/phylo/ftdna/marks` donne l’état de chaque branche pour les anneaux des vues (liste, arbre, chronogramme, circulaire).

## Décisions

- **Accepter** une branche `new`, `split` ou douteuse traitée comme nouvelle : création d’une branche **manuelle** (gardée par les mises à jour YFull, règles V0.8.108) sous l’hôte effectif (la branche créée pour sa parente si elle l’a été) ; SNP absents ajoutés (manuels), SNP de l’hôte descendus (avec `snp_move` pour les SNP de la source), SNP ailleurs dans l’arbre laissés et notés ; les sous-branches directes de l’hôte que FTDNA place sous elle passent dessous ; source `ftdna` notée. L’hôte doit garder au moins un SNP.
- Une opération du journal par branche (`ftdna-apply`, instant propre à la microseconde) ; **↶ Annuler** la défait (refus si des personnes ou kits y sont rattachés, ou si une modification plus récente en dépend) et la proposition revient à décider.
- **Noter les noms FTDNA** : nom FTDNA des branches retrouvées sous un autre nom (`node_source` `ftdna`), jamais à la place d’un nom donné à la main ; annulable (`ftdna-names`).
- Droits : lecture et décisions = administrateur ; synthèse et propositions = administrateur et contributeurs de l’arbre.

## Tests

`t137.mjs` (serveur, faux FTDNA local, arbre et branches fictifs ZZ… / Z-…) et `t137ui.mjs` (fr, ar). Aucun test n’appelle FTDNA.
