# Balayage FTDNA (V0.8.137) et arbre FTDNA (V0.8.138)

Comparer une branche d’un arbre Y-SNP (J2, J-SK1382, YFull complet…) avec la phylogénie de FamilyTreeDNA (FTDNA Discover), pour trouver les branches que FTDNA connaît et que l’arbre n’a pas, et voir quelle part de l’arbre a déjà été comparée.

## Source et règles

- Un fichier JSON par branche : `https://discover.familytreedna.com/resources/y-dna/<branche>.json`. Il donne le nom, la branche parente (`haplogroup.parent_name`), les sous-branches directes (`descendants.children`), les SNP et leurs alias (`variants`), la version de l’arbre (`tree.version_*`) et le nombre de branches en dessous (`upgrades.bigy.subclades`). Le fichier de la racine (A-PR2921) a le même format : il n’existe pas de fichier de l’arbre entier ; il faut un fichier par branche.
- Le `robots.txt` du site interdit `/resources/y-dna/` à tout programme, et le contenu n’a pas de licence libre (contrairement à YFull, CC BY 4.0). La lecture est **une décision de l’administrateur**, confirmée à chaque lancement (case à cocher, `accept: true` exigé par le serveur), sous sa responsabilité.
- Garde-fous : lecture lancée à la main seulement ; au plus une requête par seconde (`FTDNA_DELAY_MS`, 1000 par défaut) ; nom honnête (`SmartDNA/<version> …`, jamais celui d’un navigateur) ; arrêt immédiat sur 401, 403 ou 429 ; deux nouveaux essais espacés (×5, ×15) sur 5xx ou réseau, arrêt après 5 erreurs de suite ; fichier de 3 Mo au plus ; aucune redirection ; nom de branche vérifié (`FT_NAME`) avant d’entrer dans l’adresse ; seule l’adresse FTDNA est acceptée au départ. `FTDNA_BASE` ne sert qu’aux tests (faux serveur local).
- Gardé : la structure (nom, parent, sous-branches, SNP + alias, nombre annoncé, version) et, depuis V0.8.138, les âges (`time.formed`, `time.tmrca`) et la chaîne des ancêtres (`ancestors`). Jamais les textes, échantillons anciens, pays, projets, célébrités, carte des migrations. Rien de la base n’est envoyé à FTDNA.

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

## Arbre FTDNA (V0.8.138, `server/phylo/ftdnaTree.js`)

Un seul arbre Y-SNP, slug `ftdna` (`phylo.tree.ftdna_source = true`, titre « FTDNA »), construit avec **toutes** les branches FTDNA lues (`phylo.ftdna_branch`), avec ou sans arbre de l’application à comparer.

- **Balayage sans arbre** : `POST /api/admin/phylo/ftdna/probe` et `/scan` acceptent l’absence de `tree` / `node` (`phylo.ftdna_scan.tree_id` peut être nul). Sans arbre, le balayage sert seulement à l’arbre FTDNA (`build: false` refusé). Avec un arbre, `build` vaut `true` par défaut : comparaison **et** mise à jour de l’arbre FTDNA. Carte « 🧭 Arbre FTDNA » dans Administration → Phylogénie (`web/src/components/admin/FtdnaTreeCard.jsx`) ; case « Mettre à jour l’arbre FTDNA à la fin du balayage » dans l’onglet Lecture FTDNA.
- **Âges** : FTDNA donne des années de l’ère (négatives avant elle) ; converties en années avant le présent comme YFull : `bp = 1950 − année` (`yearToBp`), arrondi, `null` hors de [0, 1 000 000[. `formed` / `formed_low` / `formed_high` = moyenne / plus jeune / plus ancien de `time.formed` ; idem pour `tmrca`.
- **Ancêtres** : la liste `ancestors` du fichier (du haut vers le bas) sans les divergences archaïques au-dessus de la racine (sans `id`) ni la branche elle-même, stockée `[[nom, tmrca, bas, haut], …]` ; si son dernier élément n’est pas la parente, la parente est ajoutée.
- **Construction** (`buildFromCache`) : (1) chaque branche lue (`status = 'ok'`) est gardée, sauf si sa parente, lue, ne la liste plus parmi ses sous-branches, ou si le fichier de sa parente est introuvable (branche « disparue ») ; (2) les ancêtres pas encore lus deviennent des branches sans SNP, avec leur TMRCA ; (3) racine = la branche sans parente qui porte le plus de branches (les autres parties, non rattachées, sont laissées de côté et signalées) ; (4) parcours depuis la racine, un SNP présent sur deux branches gardé sur la première (avertissement).
- **Écriture** : `importer.js` `analyse` / `commitImport` (règles V0.8.108 : branches, déplacements, SNP et notes faits à la main gardés ; branche absente marquée `in_source = false`, jamais supprimée ; branches supprimées à la main non remises), source des branches `node_source.source = 'ftdna'` avec l’adresse de la page FTDNA (paramètres `meta.sourceKey`, `meta.urlOf`), puis positions des haplogroupes. Dans un worker (`ftdnaTreeWorker.js`, mémoire limitée par `FTDNA_WORKER_MB`, 288 Mo par défaut), un travail à la fois : `GET /api/admin/phylo/ftdna-tree` (état, branches lues, derniers balayages), `POST …/check` (aperçu), `POST …/commit` (mise à jour), `GET …/status`.
- **Droits** : lu par l’administrateur et par tout contributeur d’un arbre Y-SNP (rôle lecteur, comme YFull complet), modifié par l’administrateur. Ce n’est pas l’arbre de référence ; le 🧭 Balayage FTDNA et ses anneaux ne s’affichent pas sur l’arbre FTDNA lui-même. Au-delà de `PHYLO_BIG_TREE` branches, affichage par fenêtre et recherche sur le serveur (comme YFull complet).
- **Sitemap** : `https://discover.familytreedna.com/resources/sitemap/index.xml` (autorisé par le robots.txt) renvoie à 31 listes par lettre (A.xml, J.xml…) d’adresses de pages `…/y-dna/<branche>/` : J.xml compte 16 256 noms, sans parent, sans SNP, et la même date `lastmod` pour toutes (régénération hebdomadaire). Il ne remplace pas les fichiers JSON et n’indique pas ce qui a changé : il n’est pas utilisé.
- Tests : `t138.mjs` (faux FTDNA local, branches fictives Z-… : balayage sans arbre, ancêtres, âges, règles de mise à jour, second départ, aperçu et mise à jour, balayage avec arbre, droits) et `t138ui.mjs`.

## Fichiers envoyés et sauvegarde (V0.8.140)
- `POST /api/admin/phylo/ftdna/files { files: [{ file, text }] }` (administrateur, paquets ≤ 6 Mo côté navigateur, 16 Mo acceptés,
  200 fichiers par paquet) : chaque fichier passe par `parseBranch` puis `store`, comme un fichier lu par un balayage ; l’application
  ne fait aucune requête chez FTDNA. Refusé pendant un balayage.
- `POST /api/admin/phylo/ftdna/files/done { names, build }` : branches de départ = fichiers envoyés dont le parent n’est pas parmi eux,
  plus les envois précédents restés incomplets (dernier `ftdna_scan` d’origine `file` en `limit`). Pour chacune, parcours récursif des
  `children` lus : `done` si aucune sous-branche ne manque, sinon `limit` avec les 100 premières sous-branches à lire et leur lien JSON.
  Une ligne `phylo.ftdna_scan` (`origin = 'file'`, sans arbre) est écrite : `ftdnaCovered` (position.js) la compte comme un balayage.
  Une partie complète marque les arbres à recalculer. L’arbre FTDNA est ensuite construit par `/api/admin/phylo/ftdna-tree/commit`.
- Lien « fichier JSON » à côté de « histoire de la branche » (fiche d’une branche, tous les arbres) : ouvert par l’utilisateur.
- Sauvegarde JSON de l’arbre FTDNA (`backup.js`, `streamPhylo`) : même format que les autres arbres, écrit par paquets de 5 000
  branches (l’arbre entier n’est jamais en mémoire), `tree.ftdna = true`. Une restauration sous l’identifiant `ftdna`, quand il n’y a
  plus d’arbre FTDNA, rend l’arbre FTDNA (`ftdna_source`). L’arbre YFull complet reste sans sauvegarde JSON (il se réimporte).
- Test : t140 (fichiers fictifs Z-F…, complétude, arbre construit, sauvegarde et restauration), t140ui.

## Comparaisons sans lecture, dans les deux sens (V0.8.141)
- Source d’une comparaison (`SRC`, `srcOf`) : les branches FTDNA lues (`phylo.ftdna_branch`) pour tout arbre, sauf l’arbre FTDNA lui-même,
  comparé avec l’arbre YFull complet par la vue `phylo.yfull_branch` (mêmes colonnes : name, parent, children, snps, status, version ;
  paragroupes exclus). `matchTree`, synthèse, propositions, décisions, `applyNew` et « Noter les noms » lisent la table de la source ;
  pour l’arbre FTDNA, `phylo.ftdna_match.ftdna` contient des noms YFull. Une branche acceptée garde sa source (`node_source` yfull ou
  ftdna, notes « YFull YTree » ou « FamilyTreeDNA Discover ») et reste une branche manuelle, gardée par les mises à jour.
- `POST /api/admin/phylo/ftdna/compare { tree, node, start? }` : départ par défaut = nom FTDNA noté, nom dans la source, puis nom de la
  branche ; ligne `ftdna_scan` d’origine `yfull` (arbre FTDNA) ou `cache` (autres arbres), journal `ftdna-compare`, puis `matchTree`
  dans la même requête. Lecture FTDNA (`probe`, `scan`) refusée sur l’arbre FTDNA.
- `ftdnaCovered` (position.js) et la reprise des envois incomplets ne comptent que les lectures réelles (`origin` NULL ou `file`).
- Mesure (base locale, arbre YFull complet de 70 506 branches, vue sans index propre) : 500 branches lues en 30 ms, 44 264 descendants
  d’une branche en 0,5 s.
- Test : t141 (arbres fictifs Y-…, les deux sens), t141ui.

## Propositions de balayage (V0.8.142)
- Réglage `app_settings` clé `phylo.ftdna.plan` (`{ focus, stop }`, défaut J-L192 → J-M172) ; `GET /api/admin/phylo/ftdna/plan`,
  `PUT` (administrateur). Étapes : la branche prioritaire, puis son parent et chacun de ses ancêtres (chaîne `ancestors` de son fichier,
  du plus proche au plus ancien) jusqu’à `stop` compris (sinon jusqu’à la racine, `stopReached = false`).
- Pour chaque départ : parcours récursif des branches lues (`read`), sous-branches pas lues (`unread`, 50 liens JSON au plus), annoncées
  (`subclades + 1`), à lire (`max(unread, annoncées − lues)`), durée au rythme `FTDNA_DELAY_MS`, part propre au niveau (`own`) ; état
  complete | partial | unread | missing ; `next` = la première étape incomplète. Aucune lecture chez FTDNA dans ce calcul.
- Carte « Arbre FTDNA » : tableau 🎯, « 🧭 Balayer » ouvre le formulaire habituel (Estimer puis Lancer, avertissement compris) sur ce départ.
- Test : t142 (fichiers fictifs Z-…), t142ui.
