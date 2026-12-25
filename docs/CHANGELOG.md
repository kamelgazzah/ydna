# Changelog

Toutes les évolutions notables de YDNA. Format inspiré de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/), versions `Vx.y.z` :
**x** évolution majeure de la plateforme · **y** fonctionnalités significatives · **z** corrections et améliorations mineures.

Les modifications en cours s'ajoutent sous **Non publié** ; `npm run release` les transforme en nouvelle version.

## [Non publié]

## [0.9.9] — 2026-12-25

### Corrigé
- **Carte sans WebGL** (prévu V0.9.9) — quand le navigateur a désactivé WebGL (dessin par la carte graphique), la carte affichait l’erreur brute du navigateur (« Could not create a WebGL context… ») ; elle affiche maintenant un message clair (5 langues de l’interface : fr, en, ar, et zh pour l’arbre Y-SNP) avec les étapes pour le réactiver (relancer le navigateur, accélération graphique, `chrome://gpu`, bureau à distance), le reste de la page restant utilisable ; même message pour la vue Galaxie 3D (`WebglHelp.jsx`, `ViewBoundary`). Aide « Carte » (fr, en, ar) : « Si la carte ne s’affiche pas (WebGL) ».

## [0.9.8] — 2026-12-25

### Modifié
- **Population : page plus légère** (prévu V0.9.8) — les cartes fermées (Population, Grandes familles, Données de synthèse, Statistiques, Graphiques publiés, Lieux, Exporter la synthèse, Remettre en arabe, Sexe d’après le prénom) ne demandent plus rien au serveur avant leur première ouverture (avant : chaque ouverture de la page et chaque modification relançaient leurs calculs sur toute la table, dont « Remettre en arabe » ≈ 4 s et 200 Mo, et le comptage des écritures > 1 min sur 9,6 M personnes) ; le comptage des écritures est gardé jusqu’à une modification de la population ; « Remettre en arabe » laisse passer les autres requêtes pendant son calcul.
- **Liens à valider avec les arbres** (nom de famille choisi) environ 10 fois plus rapides : formes « souples » des noms faites une fois par nom et non pour chaque paire (1 270 lignes face à un arbre de 1 105 personnes : 1,7 s → 0,16 s, résultats identiques), en laissant passer les autres requêtes. Aide (fr, en, ar) : « Vitesse des recherches ».

## [0.9.7] — 2026-12-25

### Ajouté
- **Prédicteur autonome** (prévu V0.9.7) : le frein `τ` est estimé **par grand haplogroupe et par profondeur sous cet haplogroupe** (au moins 300 décisions de la validation croisée ; jamais moins freiné que la profondeur au-dessus ; les autres haplogroupes gardent le frein par étage). Un modèle large (« Y entier ») décide ainsi sous J2 comme un modèle de J2 seul, au lieu de prendre le `τ` d’un étage absolu commun à tous les haplogroupes. Fichier du modèle : `params.tauGroups = { groupe: { root, taus } }` ; les versions antérieures gardent leur frein par étage. Une nouvelle construction de « Y entier » est nécessaire pour en profiter.
- Grands haplogroupes reconnus aussi dans l’arbre FTDNA (« lettre-SNP ») : SNP définissants (J-M172 = J2, R-M173 = R1, I-M253 = I1…), sinon un groupe par lettre (B, C…) ; le document de couverture d’un « Y entier » FTDNA détaille donc ses haplogroupes au lieu d’un seul groupe « Y ».
- **Contrôle d’égalité de précision** (rapport d’une version « Y entier ») : sous le départ de chaque modèle spécialisé (J2), bonne lignée, précision et profondeur moyenne de « Y entier » seul comparées au modèle spécialisé en service ; écart de plus de 2 points signalé, sans bloquer la mise en service (le passage de main garde la réponse du modèle spécialisé tant qu’il est meilleur).
- Rapport d’une version : tableau « Frein par haplogroupe (τ) » ; document de couverture (5 langues) : le `τ` propre à chaque haplogroupe. Aide (fr, en, ar) : section « Prédicteur autonome : frein par haplogroupe et égalité de précision ». Document de méthode, section 3.9 : solution 2 et contrôle décrits tels qu’implémentés.
- **Population : recherche rapide plus visible** (prévu V0.9.7) — la case « ⚡ Recherche rapide (listes fixes) » (ex « Listes à jour selon les filtres », sens inversé, même réglage retenu) passe en tête de la zone Personnes ; après une recherche lente (seuil du serveur, 2 s) ou abandonnée, un bandeau 🐢 propose **Activer la recherche rapide** et **Construire les index…** (ouvre la carte ⚡, rien n’est construit sans clic) ; sur une table de 200 000 personnes ou plus, l’absence des index trigrammes est signalée sur le titre de la carte ⚡, à côté de la case et dans la carte. Aide (fr, en, ar) : « Vitesse des recherches ».
- **Population : le serveur ne se bloque plus à l’ouverture de la page** (prévu V0.9.7) — la liste « Règles retenues » comptait ses « noms concernés » en lisant toutes les cellules de noms de la population dans le serveur à chaque ouverture (9,6 M personnes × 5 noms : serveur bloqué plus d’une heure, toutes les requêtes en attente). Désormais la base regroupe les cellules en noms distincts (environ 5 s), les clés ne sont faites que sur ces noms en laissant passer les autres requêtes, seulement quand la liste est dépliée, et le résultat est gardé jusqu’à une modification de la population (6 h au plus) ; délai de 2 min, les règles restent utilisables (« Réessayer »). Aide (fr, en, ar) : « Écriture des noms ».

## [0.9.6] — 2026-12-25

### Ajouté
- **Noms de famille : lignées paternelles (ADN-Y)** — section « Données génétiques (ADN-Y) » de chaque fiche : membres des arbres Y-SNP dont le nom de famille (du membre, ou de la personne liée de l’arbre généalogique) correspond exactement à une écriture de la fiche et marqués « public » avec une date de consentement (les autres seulement comptés) ; testeurs à écarter ; case « Données génétiques publiables » ; aperçu de ce qui serait publié.
- Publication (seulement si la case est cochée) : pour chaque lignée réunissant **au moins 3 testeurs**, la branche la plus précise qu’ils partagent sous leur grand haplogroupe, avec leur nombre exact ; **haplotype modal** à partir de **5 testeurs** (marqueurs connus d’au moins 5 d’entre eux, sans égalité) ; les lignées plus petites seulement signalées (« d’autres lignées »). Aucun kit, nom ou valeur d’un testeur publié. Branches de plusieurs arbres comparées par leur rattachement à l’arbre de référence.
- **Une page par nom et par langue** sur le site, `noms/<adresse>_<langue>.html`, fabriquée à la publication à partir de la page « Noms de famille » du site (titre, description, balises de partage, fiche écrite dans la page, `<base href="../">`), plan du site `noms/sitemap.xml` ; pages comparées par empreinte git (une requête), pages des noms masqués retirées ; journal limité aux 40 premiers fichiers et à leur nombre.
- `shared/surnameCard.js` (publié en `js/surnames-card.js`) : la fiche en HTML, 5 langues, commune à la page de recherche et aux pages par nom ; bouton « Page de ce nom » sur la fiche de la page de recherche.
- Site public (dépôt dna) : changement de langue, liens d’ancre et compteurs (`noms-<page>`) des pages `noms/` ; `robots.txt` déclare `noms/sitemap.xml` ; page « Noms de famille » : paragraphe sur les lignées paternelles.
- Aide (fr, en, ar) : « Données génétiques et pages par nom ».
- Document de méthode de la prédiction STR (fr, en), section 3.9 « Couverture large et précision » : pourquoi un modèle « Y entier » est moins sûr qu’un modèle de zone sur la même décision (frein `τ` estimé par niveau absolu, découpage de l’arbre complet, a priori), chiffres mesurés, et les deux solutions — passage de main au modèle de zone (en place) ou modèle autonome avec un frein par grand haplogroupe et par profondeur relative (proposé), avec un contrôle d’égalité de précision.
- Aide « Administration — noms de famille de Msaken » (fr, en, ar) : section « Fonctionnement technique de la publication » (saisie dans la base, validation, aperçu des fichiers fabriqués à partir des seules fiches validées, commit unique par l’API de GitHub, mise en ligne par l’action GitHub du site, lecture dans le navigateur du visiteur) ; lien « ? » à côté de « 1. Aperçu de la publication ».

## [0.9.5] — 2026-12-25

### Ajouté
- Administration → **Noms de famille** (nouvel onglet) : fiches des noms de famille de Msaken pour le site public — nom en arabe et en lettres latines, **qsar** (liste fixe des qsours, ordonnée par l’administrateur), écritures possibles, **noms associés** (même grande famille, branche, autre forme ; affichés des deux côtés), présentation (fr, en, ar), **personnalités** publiques avec source, **liens** (Wikipédia, article, vidéo, site ; http/https seulement), note interne jamais publiée. Statuts brouillon / validée / masquée ; seules les fiches validées sont publiées ; l’adresse d’une fiche publiée ne change plus ; une fiche publiée se masque, un brouillon jamais publié se supprime.
- « Proposer à partir de la population » : les 100 noms les plus fréquents de la ville de Msaken dans la liste de population, avec leur grande famille ; « Créer la fiche » remplit un brouillon (noms, écritures trouvées). Dans une fiche : nombre par écriture (ville / toute la liste) et noms de la même grande famille proposés comme noms associés.
- **Nombres publiés** : nombre estimé (personnes de la ville × population de référence ÷ personnes de la ville dans la liste) et fréquence en ‰ (à partir de 20 personnes), publiés arrondis (« moins de 20 », dizaines jusqu’à 1 000, puis deux chiffres), avec la source et l’année réglées par l’administrateur ; saisie à la main possible. Aucune personne publiée.
- Publication statique sur le site (un commit) : `surnames/index.json` (noms et clés de recherche), `surnames/cards-00.json` … `cards-15.json` (fiches), `js/surnames-core.js` (= `shared/surnames.js`) ; aperçu des fichiers qui changent, rien d’écrit si rien n’a changé.
- `shared/surnames.js` : recherche commune à SmartDNA et au site — arabe (voyelles brèves, tatwil, formes de l’alif, ة/ه, ى/ي, « عبد » collé, article « ال » facultatif) et lettres latines (accents, espaces, ou/w/u, ch/sh, kh/k, q/k, dh/d, th/t, ph/f, y/i, lettres doublées, article « el/al » facultatif), puis consonnes (« Mhamed » / « Mohamed ») et une ou deux lettres de différence.
- Site public (dépôt dna) : page « Noms de famille de Msaken » `surnames_<langue>.html` en 5 langues (menu Ressources) : recherche pendant la frappe, fiche à l’adresse `#n=<nom>`, liste de tous les noms par qsar, « Proposer ce nom » et « Proposer une correction » (assistant du site → Messages du site), recherches sans résultat comptées anonymement.
- Aide (fr, en, ar) : « Administration — noms de famille de Msaken ».

### Corrigé
- Site public : depuis la page de prédiction STR, le changement de langue menait à l’accueil au lieu de la même page.

## [0.9.4] — 2026-12-25

### Ajouté
- Administration → Population → **⚡ Vitesse des recherches** : index « trigrammes » (extension PostgreSQL `pg_trgm`) sur le nom de famille (arabe et latin) et sur le texte de la recherche générale, construits sur demande de l’administrateur sans bloquer la liste (`CREATE INDEX CONCURRENTLY`), avec progression, bouton d’arrêt et suppression ; taille de la table et de chaque index affichée. Mesure sur 3 millions de personnes fictives : « Nom de famille contenant… » 1,4 s → 0,06 s, « Rechercher » 15,8 s → 0,09 s, mêmes résultats ; construction ≈ 1 min 30, ≈ 15 % de la taille de la table sur le disque.
- Journal des recherches lentes (au-delà de 2 s, réglable par `POP_SLOW_MS`) : les 30 dernières, avec le type de recherche, la durée, la fin (terminée, abandonnée, délai dépassé, erreur) et le **nom** des filtres utilisés — jamais les valeurs tapées.
- Option **« Listes à jour selon les filtres »** (cochée par défaut, retenue par le navigateur) : décochée, les listes de noms (prénom, nom, grande famille, père, grand-père) ne sont plus recalculées après chaque filtre — on tape la valeur puis Entrée — et les « noms de famille les plus fréquents » ne sont pas calculés (`fam=0`) : synthèse 0,3 s → 0,02 s sur 3 millions de personnes.
- Aide (fr, en, ar) : « Vitesse des recherches ».

### Modifié
- Synthèse de la population : le tableau « Par lieu » est gardé en mémoire par le serveur (6 h, oublié à tout changement des données) au lieu d’être recalculé sur toute la table à chaque ouverture.

## [0.9.3] — 2026-12-25

### Ajouté
- Arbre Y-SNP, tous les arbres (J2, YFull complet, FTDNA complet…) : dans le panneau d’une branche, ligne **🧬 Haplotypes** — nombre de kits sur cette branche et avec les sous-branches ; un clic ouvre la fenêtre des kits : case « Inclure les sous-branches », recherche (kit, lieu, tribu, haplogroupe, source), pastilles de pays avec drapeau et nombre (filtre), tableau paginé et triable : kit (lien vers Haplotypes STR) et son arbre, branche dans l’arbre ouvert, haplogroupe du kit et son origine, pays, région, lieu, tribu, source, laboratoire, test, nombre de marqueurs et panel complet. Kits des arbres que l’utilisateur peut modifier (éditeurs seulement, jamais dans une vue partagée), placés par leur branche (ou l’arbre de référence), sinon par le nom de leur branche dans un autre arbre, sinon par l’haplogroupe écrit ; mis en cache quelques minutes par arbre et recalculés dès qu’un kit, une branche ou un import change (`GET /api/phylo/trees/:slug/nodes/:id/kits`).
- Aide (fr, en, ar) : « Haplotypes d’une branche ».

### Modifié
- Prédiction STR : lecture plus tolérante d’un haplotype « marqueur=valeur » — noms sans tenir compte des majuscules, tirets, points ni du préfixe « Y- » (`dys389i`, `GATA-H4`, `YCA-II`), copies séparées par une virgule rattachées au même marqueur (`DYS385=11,14` = 11-14) ; les noms inconnus du modèle sont signalés (« Marqueurs non reconnus, ignorés ») au lieu d’être perdus sans message (`parseHaplotypeReport` dans `shared/predict.js`, publié sur le site comme `js/predict-core.js`).
- « Y entier » : l’administration et l’index publié (`predict/index.json`, champ `router.tree`) donnent l’arbre complet sur lequel la version a été construite (FTDNA ou YFull) au lieu de « YFull » en dur.
- Placement des kits sur un arbre complet (sous-groupes, haplotypes d’une branche) : haplogroupes écrits cherchés par requêtes ciblées au lieu de charger tous les SNP en mémoire (arbre FTDNA complet : 0,7 s et ~70 Mo au lieu de 3 s et ~400 Mo).

### Corrigé
- Haplotypes STR : le bouton 📋 « Copier l’haplotype » (et ≈, 🔮) n’est plus caché par un nom long ou un écran étroit : le nom passe sous le kit, raccourci par « … » (nom complet au survol), les boutons vont à la ligne si besoin.

## [0.9.2] — 2026-12-24

### Ajouté
- Phylogénie → 🧭 Arbre FTDNA → **📦 Arbre FTDNA complet** : seconde source, **FTDNA directement (Y-DNA Haplotree public)**. Analyse de la page de FTDNA : elle charge tout l’arbre par une seule requête `GET /public/y-dna-haplotree/get` (`{roots, allNodes, allCountries}`), sans chargement progressif ni pagination ; `POST /public/metadata` ne donne que des totaux. SmartDNA fait cette seule requête, sur clic, lue en flux. La lecture s’arrête après 30 minutes au total, ou après 3 minutes sans données. On peut aussi envoyer la réponse enregistrée (JSON ou .gz). Adresses modifiables pour les tests : `FTDNA_HAPLOTREE_URL`, `FTDNA_HAPLOTREE_TIMEOUT_MS`, `FTDNA_HAPLOTREE_IDLE_MS`.
- Mêmes tables de travail, même écriture que ftdnastat (source `haplotree`), même portée, même arbre FTDNA ; colonne `phylo.ftdnastat_import.source` (ajout seulement). Le Haplotree ne donne ni âge ni synonyme de SNP : les âges, synonymes et correspondances YFull déjà connus sont gardés, rien n’est inventé ; « A/B » donne deux SNP ; noms de famille, positions et allèles non lus ; même contenu (SHA-256) non réimporté.
- Contrôles de cohérence, aussi pour ftdnastat : parents introuvables (import refusé), noms en double (gardés une fois), enfants incohérents, SNP sur plusieurs branches, nombre de SNP, âges connus.
- Liens des fichiers lus à côté du bouton (les trois fichiers de ftdnastat, ou l’adresse du Haplotree) ; sources indiquées dans la liste des imports.
- Aide (fr, en, ar).

## [0.9.1] — 2026-12-24

### Ajouté
- Phylogénie → 🧭 Arbre FTDNA : **📦 Arbre complet compilé par ftdnastat** — tout l’arbre Y de FamilyTreeDNA publié chaque jour par ftdnastat (CC BY 4.0, crédit « Data by FamilyTreeDNA, processing by ftdnastat ») : téléchargement seulement sur clic (aucune mise à jour automatique) ou envoi des trois fichiers ; taille et empreinte SHA-256 vérifiées d’après `datapackage.json` ; version déjà importée ignorée (sauf « importer quand même ») ; index des SNP facultatif (noms YFull des SNP) ; journal des imports. Tables `phylo.ftdna_stat`, `phylo.ftdnastat_import`, `phylo.ftdnastat_file`, tables de travail non journalisées, colonne `phylo.ftdna_branch.source` (ajouts seulement). Adresse modifiable pour les tests : `FTDNASTAT_BASE`.
- Les branches lues chez FTDNA Discover dans une version plus récente sont gardées ; une branche d’un import précédent absente du nouveau fichier est signalée absente.
- **Portée de l’arbre FTDNA** (réglage `phylo.ftdnastat.scope`, J-M172 par défaut) : seules les branches de ftdnastat sous cette branche, avec ses ancêtres, entrent dans l’arbre FTDNA de l’application (l’arbre Y entier, 112 880 branches et 916 777 SNP, dépasse la mémoire du serveur) ; la couverture de l’arbre de référence suit la portée.
- Fiche d’une branche : **Tests chez FamilyTreeDNA** — tests de la branche (dont Big Y) et de ses sous-branches, 6 premiers pays (cette branche ou avec les sous-branches), âge FTDNA Discover, correspondance et âges YFull, crédit ; utilisateurs connectés ; totaux publics seulement.
- Aide (fr, en, ar) « Arbre complet compilé par ftdnastat ».

### Corrigé
- Mise à jour de l’arbre FTDNA : plus d’erreur « column "source" does not exist » quand le serveur n’a pas encore été redémarré après la mise à jour.

## [0.9.0] — 2026-12-24

### Ajouté
- Site public : **résumé des liens** (facultatif, 600 caractères au plus, 5 langues) dans Administration → Site public → fiche d’un lien ; publié sous le lien sur les pages de ressources, échappé (texte simple), avec repli sur une autre langue marqué (`lang`, `dir`) ; pris en compte par la recherche de la page et par l’index de recherche du site. Style `.res-sum` dans le dépôt dna (à pousser avant SmartDNA).
- Aide (fr, en, ar) « Ajouter une fiche ».

## [0.8.145] — 2026-12-24

### Ajouté
- 🔮 Prédiction d’un kit (page STR) : calcul **dans le navigateur** quand le prédicteur choisi est petit (seuil réglable, 10 Mo par défaut), sinon **sur le serveur** ; réglage Administration → Prédiction STR → « Prédiction d’un kit : où calculer » (automatique, toujours le navigateur, toujours le serveur). Dans le navigateur, le fichier du modèle est téléchargé une fois (compressé, gardé en cache : une version ne change jamais) et le calcul tourne à part sans figer la page ; seule la comparaison avec l’haplogroupe du kit est demandée au serveur. Repli automatique sur le serveur si le navigateur échoue ; la fenêtre indique où le calcul a eu lieu et la taille du prédicteur.
- Aide (fr, en, ar).

## [0.8.144] — 2026-12-24

### Ajouté
- Page 🧬 STR, sur chaque ligne : **📋 Copier l’haplotype** du kit (« DYS393=13, DYS390=24, … », ordre FTDNA, à coller dans la page de prédiction du site) et **🔮 Prédire l’haplogroupe de ce kit** (administrateur) : fenêtre avec le choix du prédicteur (ceux en service ensemble, ou une version d’une zone, brouillon compris, pour l’essayer), l’haplogroupe prédit et sa probabilité, le chemin probable, le chemin sûr, l’hésitation au niveau suivant, et la comparaison avec l’haplogroupe du kit (identique, plus précise de n niveaux, moins précise sur la même lignée, en désaccord avec la branche commune). Consultation : rien n’est enregistré. Calcul sur le serveur dans un processus séparé (« Y entier » est volumineux).
- Aide (fr, en, ar) « Haplogroupe prédit des kits » : un seul kit.

## [0.8.143] — 2026-12-24

### Corrigé
- STR → « 🔮 Prédire l’haplogroupe » affichait « Aucun modèle de prédiction en service » (et bloquait le lancement) quand seul le prédicteur « Y entier » était en service : il compte désormais comme modèle en service (« Modèles en service : Y entier v… »), la prédiction se lance avec lui seul.

## [0.8.142] — 2026-12-23

### Ajouté
- **🎯 Propositions de balayage** (Administration → Phylogénie → Arbre FTDNA) : par priorité, J-L192 (réglable) et ses sous-branches, puis son parent (branches sœurs), puis chaque ancêtre jusqu’à J-M172 (réglable) ; état de chaque partie (complète, partielle, pas lue), branches lues / annoncées, à lire, durée estimée, prochaine étape signalée ; « 🧭 Balayer » ouvre le formulaire de balayage sur la branche ; liens JSON des fichiers manquants à télécharger.
- Aide (fr, en, ar) « Propositions de balayage » ; docs/BALAYAGE_FTDNA.md.

## [0.8.141] — 2026-12-23

### Ajouté
- **⇄ Comparer avec YFull** sur l’arbre FTDNA : comparaison avec l’arbre YFull complet de SmartDNA, mêmes écrans que le balayage en mots YFull (retrouvées, YFull seulement, découpages, douteuses) ; « Accepter » crée la branche YFull dans l’arbre FTDNA (branche manuelle gardée par les mises à jour, source YFull) ; « Noter les noms YFull ».
- **⇄ Comparer sans lire FTDNA** pour tout autre arbre (dont YFull complet) : comparaison avec les branches FTDNA déjà lues (balayages, fichiers envoyés).
- Journal « Comparaison sans lecture » ; aide (fr, en, ar) « Comparer FTDNA et YFull, dans les deux sens » ; docs/BALAYAGE_FTDNA.md.

### Modifié
- Une comparaison ne compte jamais comme une partie de FTDNA lue jusqu’au bout (arbre de référence) ; le contrôle des traductions reconnaît aussi `L(…)` et la table `YF`.

## [0.8.140] — 2026-12-23

### Ajouté
- **📂 Lire des fichiers JSON FTDNA** (Administration → Phylogénie → Arbre FTDNA) : fichiers de branches enregistrés à la main depuis FTDNA Discover, lus comme ceux d’un balayage, sans aucune lecture chez FTDNA par SmartDNA ; pour chaque branche de départ : partie complète ou liste des sous-branches à lire avec leur lien JSON ; une partie complète peut servir d’arbre de référence ; mise à jour de l’arbre FTDNA ensuite.
- Lien **fichier JSON** (FTDNA) à côté de « histoire de la branche » sur la fiche de chaque branche.
- **💾 Télécharger en JSON** pour l’arbre FTDNA (écrit par morceaux, modifications manuelles comprises) ; restauré sous `ftdna` quand il n’existe plus, il redevient l’arbre FTDNA.
- Aide (fr, en, ar) « Fichiers JSON envoyés et sauvegarde » ; docs/BALAYAGE_FTDNA.md.

## [0.8.139] — 2026-12-23

### Ajouté
- **🧭 Arbre de référence** (Administration → Phylogénie) : choix de l’arbre complet préféré, **FTDNA par défaut** ou YFull, pour rattacher les haplogroupes des kits à une branche, classer les sous-groupes et construire « Y entier ». Règle « FTDNA d’abord, YFull sinon » : FTDNA ne sert à un arbre que si sa partie FTDNA a été balayée jusqu’au bout ; tableau de la référence utilisée par chaque arbre et du pourquoi ; journal `tree-reference`.
- **Second recours** : un haplogroupe inconnu de la référence est cherché dans l’autre arbre complet, puis placé à la branche correspondante la plus proche (position approchée, « 📍 Positions des haplogroupes »).
- Ancrage des branches par leurs SNP quand les noms diffèrent entre FTDNA et YFull.
- Prédiction : « Y entier » possible sur l’arbre FTDNA (arbre préféré proposé en premier) ; arbres proposés pour un kit : arbres ordinaires, puis arbre préféré.
- Aide (fr, en, ar) « Arbre de référence » ; docs/POSITION_HAPLOGROUPES.md § H.

### Modifié
- Un balayage FTDNA terminé fait recalculer les positions ; la carte « Arbre FTDNA » et l’aide ne disent plus que YFull reste la référence.

## [0.8.138] — 2026-12-23

### Ajouté
- **🧭 Arbre FTDNA** (Administration → Phylogénie) : un seul arbre « ftdna », créé puis agrandi à chaque balayage FTDNA, **sans arbre YFull** à comparer. Départ = nom ou adresse d’une branche FTDNA ; mêmes garde-fous que le balayage (confirmation, un fichier par seconde au plus, arrêt si FTDNA refuse, reprise). Les branches lues sous le départ s’ajoutent ou se mettent à jour ; la chaîne de ses ancêtres (donnée par FTDNA) les rattache à la racine de FTDNA (A-PR2921), les ancêtres pas encore lus étant des branches sans SNP.
- Mise à jour automatique à la fin du balayage (case « Mettre à jour l’arbre FTDNA à la fin du balayage », cochée par défaut, aussi depuis la fiche d’une branche d’un autre arbre) ; **Aperçu de la mise à jour** puis **Appliquer** à la main. Règles des imports YFull : modifications faites à la main gardées, branche que FTDNA n’a plus signalée (jamais supprimée).
- **Âges FTDNA** gardés (formation, TMRCA, intervalles), convertis en années avant le présent (1950).
- Arbre lu par l’administrateur et les contributeurs, modifié par l’administrateur ; pas l’arbre de référence (YFull le reste) ; affichage par fenêtre et recherche sur le serveur quand il est grand.
- Aide (fr, en, ar) « L’arbre FTDNA » ; docs/BALAYAGE_FTDNA.md (dont l’examen du sitemap FTDNA : liste de noms seulement, non utilisée).

### Corrigé
- Balayage FTDNA, « Estimer » : la branche de départ, toujours relue, n’est plus comptée parmi les branches déjà lues (la limite proposée manquait d’un fichier et la lecture s’arrêtait sur « limite atteinte »).
- Avertissement de lecture et aide : « seuls la structure et les âges sont gardés ».

## [0.8.137] — 2026-12-23

### Ajouté
- **🧭 Balayage FTDNA** (fiche d’une branche Y-SNP) : comparaison d’une branche et de ses sous-branches avec l’arbre de FamilyTreeDNA (FTDNA Discover), pour trouver les branches que FTDNA connaît et que l’arbre (YFull) n’a pas.
  - **Lecture FTDNA** (administrateur) : départ = nom ou adresse d’une branche FTDNA ; « Estimer » lit un seul fichier (branches annoncées, déjà lues, SNP en commun, durée) ; puis lecture sur le serveur, branche par branche, **un fichier par seconde au plus**, sous le nom de l’application, avec progression, **Arrêter**, limite de fichiers et **reprise** sans relire ce qui l’a déjà été (même version de l’arbre FTDNA). Arrêt immédiat si FTDNA refuse (401, 403, 429). Avertissement à confirmer à chaque lancement : le robots.txt de FTDNA interdit ces fichiers aux programmes et leur contenu n’a pas de licence libre ; la lecture est la décision de l’administrateur. Seule la structure est gardée (noms, parent, sous-branches, SNP et alias, version) ; rien n’est envoyé à FTDNA.
  - **Comparaison** de haut en bas : chaque branche FTDNA cherchée seulement sous la branche de l’arbre de sa parente, par ses SNP et alias (récurrents exclus) : retrouvée, FTDNA seulement, découpe une branche, douteuse, introuvable (404).
  - **Synthèse** avec pourcentages : branches de l’arbre retrouvées chez FTDNA, connues de l’arbre seulement, pas encore balayées ; lecture FTDNA (lues / annoncées) ; branches FTDNA par cas ; détail par sous-branche (on descend d’un clic) ; fichiers pas encore lus ; historique des lectures. Option **🧭 Balayage FTDNA** de la barre d’outils : anneaux de couleur dans les vues (vert, orange, gris).
  - **Propositions** à décider (administrateur) : **Accepter** crée la branche FTDNA dans l’arbre (branche manuelle gardée par les mises à jour YFull, SNP absents ajoutés, SNP de la branche du dessus descendus, branches que FTDNA place dessous déplacées), une opération du journal par branche, **↶ Annuler** depuis le journal ; **Refuser** ; pour une douteuse **C’est cette branche** ou **Nouvelle branche**. **Noter les noms FTDNA** (sous les noms de l’arbre, annulable) et **↻ Recomparer**.
  - Synthèse et propositions visibles des contributeurs de l’arbre ; lecture et décisions réservées à l’administrateur. Aide « Phylogénie Y-SNP — balayage FTDNA » (fr, en, ar) ; document docs/BALAYAGE_FTDNA.md.

## [0.8.136] — 2026-12-23

### Ajouté
- **Prédicteur « Y entier »** (Administration → Prédiction STR, arbre « Y entier — arbre YFull complet ») : même méthode que les zones, construite sur l’arbre YFull complet avec tous les kits STR dont l’haplogroupe est connu (tous les haplogroupes, pas de classe « non zone »). Les haplogroupes écrits sont résolus dans l’arbre complet par requêtes ciblées (rien n’est chargé en entier). Une fois en service, il remplace l’aiguillage : quand son chemin sûr atteint la racine d’une zone en service (J2), le modèle de la zone continue la prédiction (« Prédit par Y entier v… puis J2 v… »).
- **Document de couverture** de chaque version (📄 Couverture) : données utilisées (kits, haplotypes différents, familles, marqueurs communs), règle de profondeur, mesure par validation croisée ; pour chaque grand haplogroupe (J2, J1, R1, E, T…) les kits, les branches prédites, la profondeur maximale, la branche la plus fine, la bonne lignée et la précision mesurées, la liste des branches ; limites ; passage aux zones ; comparaison avec la version précédente. Effectifs inférieurs à 5 écrits « moins de 5 ». 5 langues (fr, en, ar, zh, tr), impression. Dans l’administration, l’essai de prédiction et la page publique de prédiction (fichiers `predict/coverage-<zone>-v<n>.json` et `js/predict-doc.js` publiés avec « Publier sur le site », après aperçu et confirmation).
- Prérequis : nombre d’haplotypes différents et de branches qu’ils ouvrent.
- Aide et documents de méthode (fr, en) : règle des haplotypes différents, Y entier, document de couverture.

### Modifié
- **Profondeur selon les haplotypes différents** : une branche entre dans un modèle si elle a au moins 5 haplotypes différents (mêmes valeurs sur les marqueurs communs = un seul), et non plus 5 kits. La prédiction descend aussi profond que les données distinguent réellement ; les apparentés identiques ne suffisent plus à ouvrir une branche. S’applique à toute nouvelle version (J2 compris) ; les versions existantes ne changent pas.
- Seuils par niveau : les niveaux sans décision prennent le seuil du niveau du dessus (bonne lignée 85,9 % → 93,2 % sur Y entier en local).
- Mémoire de la construction et des évaluations : un modèle de pli à la fois, décisions compactes, modèle transmis en texte ; fil de calcul limité par la variable `PREDICT_WORKER_MB` (320 Mo par défaut), message « Mémoire insuffisante » au lieu d’un arrêt du serveur. Mesure locale Y entier : ≈ 8 min, pic 377 Mo, modèle 8 Mo.
- Sous-groupes et prédiction des kits : branche prédite retrouvée par identifiant, nom ou ancre de l’arbre de référence.

## [0.8.135] — 2026-12-23

### Ajouté
- **🌍 YFull complet** (Administration → Phylogénie, administrateur) : l’arbre YFull entier (YFull YTree, CC BY 4.0 : tous les haplogroupes de A à T, ≈ 70 000 branches, ≈ 450 000 SNP) importé comme arbre « yfull » (racine ROOT). Source : téléchargement depuis GitHub par le serveur (dernière version) ou fichier current_tree.json choisi. **Aperçu** d’abord (rien n’est écrit), puis **Importer** ; tout le travail (téléchargement, lecture, comparaison, écriture en une transaction, positions) tourne dans un worker en arrière-plan avec barre de progression et **Arrêter** (rien n’est écrit) ; le serveur et ses pages ne l’attendent pas. **Mise à jour** par la même carte avec aperçu : les modifications faites à la main sont toujours gardées (règles V0.8.108 : branches et SNP ajoutés ou déplacés, renommages, branches supprimées non remises, branches absentes gardées et signalées).
- L’arbre complet devient automatiquement l’**arbre de référence** des autres arbres (J2, J-SK1382…) : les haplogroupes écrits absents de l’arbre d’un kit (E, R, branches au-dessus de J-SK1382…) y trouvent leur position. Lu par l’administrateur et par tous les contributeurs d’un arbre Y-SNP (lecteur) ; modifié par l’administrateur.
- **Affichage par fenêtre** des grands arbres (plus de 8 000 branches) : le serveur n’envoie jamais l’arbre entier, mais une branche, ses ancêtres et ses sous-branches sur quelques niveaux (2 000 branches au plus, 300 SNP par branche affichés). Barre « 🔭 Fenêtre », **▸ / +n** pour charger les sous-branches hors de la fenêtre, bouton « 🔭 Afficher cette branche et ses sous-branches » dans la fiche, ⤒ Racine, adresse `?n=` / `?name=` ; toutes les vues dessinent la fenêtre ; Partager et Vues non proposés pour cet arbre.
- Mémoire : le worker est limité (YFULL_WORKER_MB, 288 Mo par défaut) — un manque de mémoire arrête l’import, jamais le serveur ; le fichier choisi attend dans un fichier temporaire supprimé après l’import ; pic mesuré ≈ 330 Mo pour tout le serveur pendant l’import.
- **Recherche côté serveur** dans l’arbre complet (nom, début de nom, ancien nom, SNP et alias, « J-SNP », nom FTDNA donné), index dédiés.
- Fiche d’une branche des autres arbres : **🌍 Voir dans YFull complet**.
- Aide : rubrique « Phylogénie Y-SNP — l’arbre YFull complet » (fr, en, ar).

### Modifié
- Pages 🧬 STR (synthèse par branche) et 👥 Sous-groupes : l’arbre complet est proposé en dernier, jamais par défaut ; il n’est pas proposé pour importer des STR. Sa sauvegarde JSON et la mise à jour d’extrait YFull ne sont pas proposées (il se recharge depuis YFull).

## [0.8.134] — 2026-12-23

### Ajouté
- **Haplogroupe prédit des kits STR** (page 🧬 STR, administrateur) : bouton « 🔮 Prédire l’haplogroupe » → choix d’un projet et de l’arbre (par défaut celui qui contient le plus de kits du projet), tableau des branches où sont ses kits avec le nombre de niveaux de branches connues sous chacune (sont cochées celles qui en ont au moins n, 3 par défaut : J2, J-M172…), options (kits sans position, kits testés SNP laissés, prédictions encore à jour refaites ou non), calcul en tâche de fond avec le prédicteur en service (aiguillage + zones, Administration → Prédiction STR). La dernière prédiction de chaque kit est gardée (tables phylo.predict_run, phylo.sample_predict) avec l’empreinte de ses valeurs STR : elle devient « périmée » si les valeurs ou le modèle changent. L’haplogroupe écrit n’est jamais modifié.
- **Colonne « Haplogroupe prédit »** (masquable) : branche prédite (lien vers l’arbre Y-SNP), probabilité, chemin probable, comparaison avec la position (✓ affine, = identique, ↑ moins précise, ✗ contraire, ＋ kit sans position) ; filtre « Haplogroupe prédit » (avec / sans prédiction, affine, contraire, hors des zones, impossible, périmée, adoptée) ; colonnes dans le CSV.
- **Adopter la prédiction** (administrateur) : un kit ou plusieurs cochés (seulement les prédictions qui affinent ou placent un kit sans position) vont sur la branche prédite, origine « Prédit (STR) » ; refus expliqués (kit testé SNP, branche plus précise, valeurs changées…) ; journal « Haplogroupe prédit adopté » et ↶ Annuler.
- **Sous-groupes** : case « 🔮 Utiliser l’haplogroupe prédit » : un kit dont la prédiction est plus basse que sa branche (ou sans position) est rangé sur la branche prédite, marqué 🔮 ; CSV « predicted (STR) ».
- Aide : section « Haplogroupe prédit des kits » de la rubrique Sous-groupes (fr, en, ar).

### Modifié
- Page Sous-groupes : sans arbre choisi, l’arbre proposé est celui qui contient le plus de kits du projet (arbres qui le prennent pour référence compris), puis le plus grand.

## [0.8.133] — 2026-12-23

### Ajouté
- **Menu « 👥 Sous-groupes »** (administrateur et contributeurs des arbres, comme 🧬 STR) : les kits d’un projet (ses lots d’import et les kits ajoutés à la main, V0.8.132) rangés d’après la phylogénie Y-SNP, à la manière du « member subgrouping » des projets FTDNA. Choix du projet et de l’arbre (le plus grand par défaut, J2), branche de départ (par défaut la branche commune la plus basse des kits placés, modifiable). Tableau **Propositions** : Automatique, Niveau 1, 2, 3… avec nombre de groupes, plus grand groupe, groupes d’un seul kit, kits restés plus haut ; **taille minimale d’un groupe** (un groupe plus petit remonte dans sa branche mère, « J-X (autres) ») ; mode **Automatique** (une branche n’est partagée que si au moins deux sous-branches ont la taille minimale). Groupes avec nom YFull et nom FTDNA, âge (TMRCA), kits et part du projet, « sur la branche même / plus bas », liste des kits, liens vers l’arbre Y-SNP et la page STR filtrée ; à part : hors de la branche de départ, au-dessus de la racine, haplogroupe inconnu, sans haplogroupe, autre arbre ; un code de kit en double compte une fois. Rien n’est enregistré ; **CSV** pour l’administrateur, noté dans le journal (`subgroups-export`). `GET /api/phylo/subgroups/meta`, `GET /api/phylo/subgroups?project=&on=`, `POST /api/phylo/subgroups/export` (server/phylo/subgroups.js) ; calcul dans le navigateur (web/src/lib/subgroups.js, SubgroupsPage.jsx).
- **Nom FTDNA sous le nom YFull** dans l’arbre Y-SNP (vue Liste, fiche de la branche, info-bulle de la vue Arbre, page Sous-groupes ; option « Noms FTDNA ») : le nom donné par l’administrateur, sinon (éditeurs de l’arbre seulement) un nom **déduit des kits** — l’haplogroupe écrit dans les fichiers d’import placé sur la branche par un de ses SNP autre que le nom YFull (J-FT12345 sur J-Y67890), celui du plus grand nombre de kits, kits des arbres qui la prennent pour référence compris. Bouton **Adopter** dans la fiche (administrateur). Un lien partagé public n’affiche que les noms donnés (server/phylo/ftdna.js).
- **Recherche « J-SNP »** dans l’arbre Y-SNP (et partout où sert lib/snpFind.js) : le préfixe d’haplogroupe (J-, J2a-…) est ignoré pour comparer aux SNP et à leurs alias, la branche qui porte le SNP est trouvée même si YFull la nomme d’après un autre SNP équivalent ; le nom FTDNA d’une branche se cherche aussi.
- Aide : rubrique « Phylogénie Y-SNP — sous-groupes d’un projet et noms FTDNA » (fr, en, ar).

## [0.8.132] — 2026-12-23

### Ajouté
- **Kits ayant rejoint un projet après son import** : table `phylo.sample_project` (projet, date facultative, auteur) ; dans la page STR, **＋ Projet** sur chaque kit et étiquette 🏷 avec ✕ (les projets des lots d’import restent), et dans la liste « Absents du projet … » cases à cocher + **✓ Ont rejoint …** (date facultative). Ces kits comptent pour le filtre Projet, la synthèse par projet (« dont n ajouté(s) à la main »), les colonnes Projets et Absents de la synthèse par branche et l’export CSV. Routes `POST /api/phylo/str-projects/join|leave` et `/undo/:op` ; journal `kit-project-join` / `kit-project-leave`, ↶ Annuler aussitôt.

## [0.8.131] — 2026-12-23

### Ajouté
- **Rapport d’import STR** : à la fin de chaque import (CSV, fichier projet FTDNA, texte collé), un rapport gardé avec le lot (`phylo.str_batch.report`, `server/phylo/strReport.js`) : lignes lues, haplotypes du fichier, kits créés / mis à jour / déjà présents / refusés ou ignorés, **nouveaux haplotypes** (un kit créé est jumeau d’un kit existant s’il a les mêmes valeurs sur tous les marqueurs communs, au moins 12 valeurs communes ; doublons dans le fichier), tableau **par haplogroupe écrit** (kits, créés, nouveaux haplotypes, jumeaux, doublons, position dans l’arbre Y-SNP avec lien ou « absent de l’arbre »), tri et CSV ; aucun nom. Affiché dans la fenêtre d’import et dans l’encadré de fin d’import (lien « Voir le rapport d’import » → `/haplotypes?rapport=<lot>`), puis **📊 Rapport** sur chaque lot d’import ; **Reconstituer le rapport** pour un lot plus ancien (approximatif, ≈). Routes `GET/POST /api/phylo/str-batches/:id/report`.
- Documents de méthode (français et anglais) : nouvelle section 11 « Discussion » : apport par rapport aux prédicteurs existants (Athey, NevGen, sociétés de test, apprentissage automatique), points forts et points faibles, pistes d’amélioration, publics ; sections suivantes renumérotées.

## [0.8.130] — 2026-12-23

### Ajouté
- Administration → Prédiction STR → 🧪 Évaluations, détail d’une évaluation : section **🌿 Fiabilité par branche finale** (une ligne par branche finale : kits, haplotypes différents sur les marqueurs communs, bonne lignée mesurée, pour n, n-1, n-2, n-3 ; **Fiable jusqu’à** = première branche avec ≥ 10 haplotypes différents et ≥ 85 % de bonne lignée mesurée quand ≥ 5 kits évalués, sinon estimé ; **Pour descendre d’un niveau** ; filtre, tri, CSV) et section **💡 Recommandations** (branches à compléter avec l’existant de la branche et de sa mère, branches sœurs confondues, panels courts, haplogroupes écrits absents de l’arbre, plus fin qu’un SNP, pourcentages trop optimistes ; résultats selon le nombre de marqueurs). Règles fixes, données du moment (`server/phylo/evalAdvice.js`, `GET /api/phylo/predict/evals/:id/advice`, gardé 2 min).
- **📄 Document de méthode** (administrateurs) : la méthode en français et en anglais (`docs/METHODOLOGIE_PREDICTION_STR.md`, `docs/METHODOLOGY_STR_PREDICTION.md`), lue et téléchargée depuis la page Prédiction STR (`GET /api/phylo/predict/method?lang=fr|en`, lien `/admin?method=fr#prediction`) ; formules en notation lisible (plus de LaTeX), section 6.5 sur la fiabilité par branche finale.

## [0.8.129] — 2026-12-23

### Ajouté
- Administration → Prédiction STR → 🧪 Évaluations, liste des kits : bouton 🌳 pour un kit faux (autre branche, plus fin qu’un SNP), moins précis ou plus fin : **schéma** déplié sous la ligne, de l’ancêtre commun aux branches enregistrée, prédite, probable et écrite (marques en couleur et en texte, chaînes sans embranchement sur une ligne, repliées au-delà de 5, chaque branche en lien vers l’arbre Y-SNP) ; note quand l’haplogroupe écrit est absent de l’arbre (référence à vérifier). Calcul à l’affichage (`mini` de `server/phylo/evalWhy.js`).
- `docs/METHODOLOGIE_PREDICTION_STR.md` : méthode de prédiction et d’évaluation rédigée en langage scientifique (formules, estimation de τ, barème, analyse des erreurs, prérequis, résultats préliminaires, limites, éthique, références à vérifier), base d’un futur article.

## [0.8.128] — 2026-12-22

### Ajouté
- Administration → Prédiction STR → 🧪 Évaluations, liste des kits : filtres **Haplogroupe écrit** (début, suggestions des écritures de l’évaluation avec leur nombre ; case « écritures plus longues aussi », sinon écriture exacte `hapx=1`), **N° de kit** (espaces et tirets ignorés), **Nom** (latin ou arabe, lu dans le kit à l’affichage, colonne **Nom**, jamais gardé dans l’évaluation), combinés au résultat et à la cause ; ligne des kits filtrés : nombre, note /10, bonne lignée, % de chaque résultat ; tableau repliable **Par haplogroupe écrit** (mêmes chiffres, triable, un clic = filtre exact, `bw=1`) ; le CSV suit les filtres, sans les noms.

## [0.8.127] — 2026-12-22

### Ajouté
- Administration → Prédiction STR → 🧪 Évaluations, liste des kits : info-bulles des en-têtes **Haplogroupe écrit**, **Enregistré**, **Prédit**, **Probable**, **% annoncé** ; chaque haplogroupe présent dans l’arbre Y-SNP est un lien (nouvel onglet, `/ysnp/<arbre>?n=<branche>`, branche sélectionnée) ; l’haplogroupe écrit passe par sa résolution (nom, SNP, alias) ; absent ou au-dessus de la racine : texte avec info-bulle. **Cause** sous le résultat : faux = pas la même branche (ancêtre commun en lien, niveaux de chaque côté), autre zone, hors zones (enregistré / prédit), plus fin qu’un SNP testé, aucune branche prédite ; moins précis / plus fin = niveaux d’écart. Filtre par cause avec les faux (`why=`, nombres par cause), colonne **Pourquoi** du CSV. Calcul à l’affichage (`server/phylo/evalWhy.js`), l’évaluation enregistrée ne change pas.

## [0.8.126] — 2026-12-22

### Ajouté
- Import STR suivi : l’import part en **tâche sur le serveur** (`POST …/str/import` avec `async: true` → 202 et un numéro ; `GET /api/phylo/str/import-jobs/:id`, `POST …/:id/cancel`, `GET /api/phylo/str/import-jobs`). **Barre de progression** : étape (analyse, nouveaux kits par paquets de 500, kits existants, personnes, enregistrement), kits n / N, temps écoulé, temps restant estimé ; barre animée pendant l’analyse (aperçu). **Fenêtre verrouillée** pendant l’import (✕, Échap, clic à côté), avertissement du navigateur à la fermeture de l’onglet ; **Arrêter l’import** (rien n’est écrit : une seule transaction, annulée). Page quittée : l’import continue, **encadré de suivi** en bas de chaque page (`ImportWatch.jsx`), puis résultat ; tâche gardée une heure en mémoire, retrouvée ensuite par son lot (`str_batch.job_id`) ; tâche inconnue = « Import interrompu : aucune donnée écrite ». Un seul import à la fois par arbre.
- **Fichier déjà importé** : même nom de fichier (sans casse) ou même contenu (empreinte SHA-256 du texte, fins de ligne ignorées : colonne `str_batch.file_hash`) parmi les lots visibles ; signalé dans l’aperçu, confirmation **Importer quand même / Annuler** avant l’import, refus serveur (409 `sameFile`) sans `confirmSame`.

### Corrigé
- Les pages qui calculent les positions des haplogroupes n’attendent plus la fin d’un import en cours (verrous ignorés : `FOR UPDATE SKIP LOCKED`, calcul repris à l’appel suivant) ; statistiques PostgreSQL rafraîchies (`ANALYZE`) après un import d’au moins 500 kits.

## [0.8.125] — 2026-12-22

### Ajouté
- Page 🧬 STR, **🌳 Synthèse par branche** : bouton **🌍 Pays** (affiché ou masqué, retenu) : par branche (sous-branches comprises), drapeau et part de chaque pays parmi les kits dont le pays est connu (3 premiers puis « +n »), kits sans pays comptés à part (info-bulle) ; un clic filtre le tableau sur la branche et le pays (nouveau filtre `country` : code ISO ou `none`, pastille avec drapeau retirable ; aussi accepté par les évaluations du prédicteur). Export CSV avec la colonne Pays. `GET /api/phylo/haplotypes/by-branch?countries=1` (même requête groupée ; ~210 ms sur 9 073 kits locaux).
- Arbre Y-SNP : option **🧬 Pays des kits STR** (désactivée par défaut, retenue ; utilisateurs avec accès aux STR, jamais dans une vue partagée) : drapeaux des pays des kits STR placés dans chaque branche (sous-branches comprises, par nombre de kits), anneau turquoise, info-bulle avec nombres et % ; avec ou sans les pays des sources publiées ; le filtre Pays met aussi en lumière les branches où ces kits sont placés. Fiche de branche : bloc **Pays des kits STR** (barre par pays, nombre et %, 10 pays puis « Autres », sans pays à part) ; un pays ouvre la page STR filtrée (`/haplotypes?haplo=…&country=…`). Mêmes chiffres que la synthèse par branche.

## [0.8.124] — 2026-12-22

### Ajouté
- Page 🧬 STR, **🌳 Synthèse par branche** : bouton **🏷 Projets** (affiché ou masqué, retenu) : par branche, nombre de kits de chaque projet d’import (champ « Projet » du lot, sinon titre du lot ; « sans projet ») ; un kit de plusieurs projets compte dans chacun, un même code de kit (sans casse, espaces, points, tirets) compte une fois par projet. **Projet de référence** : colonne **Absents de …** (kits de la branche présents dans au moins un autre projet mais pas dans celui-ci, projets en info-bulle) ; un clic filtre le tableau sur ces kits (nouveau filtre `absent`, pastille retirable). Export CSV de la synthèse avec ces colonnes. `GET /api/phylo/haplotypes/by-branch?projects=1&pref=…` (même requête groupée, CTE des projets par code de kit ; ~280 ms sur 9 073 kits locaux).

## [0.8.123] — 2026-12-22

### Ajouté
- **🧪 Évaluer un prédicteur sur des haplotypes choisis** (administrateurs) : sur la page 🧬 STR, bouton **🧪 Évaluer un prédicteur sur ces n kits** (kits des filtres de la page) et 🧪 sur chaque ligne de la synthèse par branche ; fenêtre : version (en service par défaut, brouillon, aiguillage ; zone seule ou derrière l’aiguillage en service), titre, « seulement les kits importés après la construction de cette version », échantillon au hasard reproductible (graine), avertissement « x % déjà importés quand la version a été construite ». Calcul à part (worker) avec barre de progression, une évaluation à la fois. Comparaison avec l’haplogroupe enregistré (position du kit, comme l’apprentissage) : exact 1, plus fin compatible 1, moins précis = niveau prédit ÷ niveau enregistré, indéterminé 0,2, faux 0, non comparable hors note ; **note /10**, bonne lignée, erreurs, indéterminés, note des kits testés SNP, note des kits nouveaux, fidélité des pourcentages annoncés, note par branche (niveau 3). Tables `phylo.predict_eval` et `phylo.predict_eval_kit` ; Administration → Prédiction STR → **🧪 Évaluations** : liste, détail, kits (filtre par résultat, 100 par page), comparaison de deux évaluations, CSV, suppression (journal `predict-eval`, `predict-eval-delete`). Routes `/api/phylo/predict/evals*`.
- Page STR : filtre **Importés après le …** (date d’import des kits).
- Import STR : **Format du fichier** — **Fichier texte projet FTDNA** (tableau Y-DNA d’un projet FTDNA enregistré en texte : noms des colonnes un par ligne, titres des groupes, lignes MIN / MAX / MODE ignorées ; reconnu aussi tout seul) ou **Autres** (CSV, TSV, texte collé). Le groupe du projet devient la note du kit (`sample.notes`), la colonne Test le test du kit (`sample.test`) ; origine FTDNA, laboratoire et projet (nom du fichier) proposés ; l’aperçu compte kits, groupes et lignes ignorées. Rôles d’import `@test` et `@group`.

## [0.8.122] — 2026-12-22

### Ajouté
- Page 🧬 STR : bloc **🌳 Synthèse par branche** (au-dessus des synthèses par projet et par panel) : nombre de kits avec STR par branche d’un arbre Y-SNP (J2…), de la racine jusqu’aux branches les plus fines, pour les filtres de la page. Colonnes : kits (branche + sous-branches, avec barre), non affinés (haplogroupe qui s’arrête à la branche), % du parent, testés SNP ; ligne « Hors de l’arbre » (au-dessus de la racine, non reconnus, autre arbre, sans haplogroupe). Un kit déclaré « J-L26 » compte dans J-L26 et ses ancêtres, jamais dans ses sous-branches ; les kits d’un arbre qui prend celui-ci pour référence (J-SK1382 → J2) comptent par leur ancre. Dépliage ▸ / ▾ par branche (racine et niveau 1 au départ), « Déplier jusqu’au niveau », « Tout replier », minimum de kits, recherche d’une branche, clic sur un nombre = filtre du tableau, export CSV (une ligne par branche, aucun kit). Route `GET /api/phylo/haplotypes/by-branch?on=<arbre>&…filtres` (une requête groupée ; mesure locale J2 : 9 073 kits, 2 537 branches, ≈ 150 ms).

## [0.8.121] — 2026-12-22

### Modifié
- Page 🧬 STR : la liste « Haplogroupes non reconnus » (panneau 📍 Positions des haplogroupes) et le tableau des « Lots d’import » (bloc 📦) se plient et se déplient (▸ / ▾), repliés par défaut, choix retenu dans ce navigateur (`hpg.fold.unknown`, `hpg.fold.lots`) ; le tableau des lots s’ouvre de lui-même quand un lot est ouvert depuis un kit ou le filtre.
- Bouton ⓘ devant « Chaîne des ancêtres au-dessus de la racine » : infobulle (et texte affiché au clic) qui explique ce qu’est la chaîne et ce qui l’utilise (positions des haplogroupes, origine des kits, filtre « Inclure les moins précis ») ; elle ne change pas le modèle de prédiction STR (les kits au-dessus de la racine ne servent pas à l’apprentissage).

## [0.8.120] — 2026-12-22

### Ajouté
- Prédiction STR : **prérequis** vérifiés avant chaque construction (`prerequisites()` de `shared/predict.js`, seuils `PREREQ` décidés le 2026-12-22). Bloquants : au moins 100 haplotypes dans la zone, 20 familles, aucune famille au-delà de 50 %, 2 sous-branches de la racine avec 5 kits ou plus, 12 marqueurs présents chez 80 % des kits. Avertissements : 50 kits hors zone, 30 kits placés par un test SNP, plus grande famille ≤ 20 %, kits incohérents ≤ 5 %, médiane de 25 valeurs par kit ; information : branches de 20 kits et plus, branches de 5 à 19 kits. Bouton « Vérifier les prérequis » (`GET /api/phylo/predict/check?tree=…`) ; construction refusée (422 avec les prérequis) ; « Construire quand même une version d’essai » (`trial`) donne une version marquée **Essai** qui ne peut jamais être mise en service ; prérequis gardés dans `stats.prereq` et affichés dans le rapport.
- **Contrôles avant mise en service** (`controls()`, seuils `CONTROLS`) : bonne lignée ≥ 85 %, zone / non zone ≥ 95 %, aiguillage : bonne zone ≥ 95 %, excès de confiance ≤ 5 points (tranches d’au moins 50 étapes) ; affichés dans le rapport ; mise en service refusée sans confirmation (409 avec les contrôles manqués), confirmation notée au journal (`forced`, `controls`).
- Rubrique d’aide « Administration — prédiction de l’haplogroupe (STR) » (fr, en, ar) : méthode, prérequis, contrôles, **mise en ligne du prédicteur sur le site public étape par étape**, ajout d’une zone et aiguillage, pistes d’amélioration sans IA ; boutons « Méthode de prédiction », « Mettre le prédicteur en ligne, étape par étape » et « Pistes d’amélioration » en haut de la page Prédiction STR, liens « ? » sur les blocs.

## [0.8.119] — 2026-12-22

### Ajouté
- Prédiction STR : **aiguillage** entre les zones (J2 d’abord, puis J1, E, R…) : modèle à un étage « quelle zone ? » (zones en service + autre haplogroupe), construit et versionné comme une zone (choix « Aiguillage » dans la liste des zones, nom de zone `*`, fichier `predict-router-vN.json`), appris sur les kits de chaque zone en service (un kit présent dans deux zones est écarté) ; `routedPredict()` enchaîne l’aiguillage et le modèle de la zone (sans aiguillage : la zone la plus sûre). Essai avec l’aiguillage dans « Essayer ».
- Publication sur le site public (administrateur) : « Aperçu de la publication » puis « Publier sur le site » écrit en un commit `predict/index.json` (zones en service, aiguillage, résumé de leur évaluation), un fichier par modèle en service (agrégats seulement, évaluation résumée), `js/predict-core.js` et `js/predict-svg.js` ; rien n’est écrit si rien n’a changé ; avertissement si l’aiguillage ne connaît pas une zone en service ou s’il manque ; journal `predict-site`.
- Site dna : page « Prédiction d’haplogroupe (STR) » en 5 langues (`predict_<langue>.html`, `tools/gen_predict.py`, `js/predict-page.js`, `predict.css`), menu Ressources, plan du site : liste des zones, saisie en paires ou dans l’ordre FTDNA, exemple = haplotype modal de la zone, résultat, chemin probable, graphiques et fiche SVG/PNG ; calcul dans le navigateur, rien n’est envoyé ; prête pour J1, E, R.

## [0.8.118] — 2026-12-22

### Ajouté
- Prédiction STR : frein par étage (τ choisi étage par étage par validation croisée, en jugeant chaque décision sur la vraie lignée du kit ; un étage n’est jamais moins freiné que celui du dessus ; 300 décisions au moins pour avoir son propre τ) ; `params.tauLevels` dans le fichier du modèle (les versions précédentes gardent leur τ unique). Mesure locale J2 : bonne lignée 92,1 % (92,3 % avant), prédiction aussi précise que la branche connue 53,3 % (48,5 %), 11,3 niveaux descendus en moyenne (9,8).
- Chemin probable sous le chemin sûr : la branche la plus probable étage après étage tant qu’elle l’emporte sur ses sœurs (≥ 50 %) et que tout le chemin garde au moins 30 % (`params.probableMin`) ; toujours écrit « probable, sans certitude ».
- Résultat en graphique, trois modes retenus : Barres (confiance de tout le chemin, seuil), Étages (choix à chaque étage entre les sous-branches), Arbre (la lignée et ses branches sœurs) ; export d’une fiche SVG ou PNG (marque, résultat, graphique, haplotype avec les marqueurs décisifs, date de la prédiction, version du prédicteur).
- Construction d’une version en tâche de fond : calcul dans un processus séparé (le serveur reste disponible), barre de progression en pourcentage avec l’étape et le temps écoulé, reprise du suivi en revenant sur la page, une construction à la fois (`GET /api/phylo/predict/build/status`, `POST …/build` répond 202, `wait: true` pour attendre).

## [0.8.117] — 2026-12-22

### Ajouté
- Import STR depuis un article scientifique (administrateur) : origine « Article scientifique » ; le lot est relié à un article de la Bibliothèque, choisi par ses mots ou ajouté sur place (DOI rempli depuis Crossref, adresse, résumé) ; référence et lien affichés dans les lots, modifiable ensuite ; la fiche de l’article indique le nombre d’haplotypes STR importés.
- Marqueurs propres à l’article : ceux de la première ligne sont gardés sur le lot (`phylo.str_batch.markers`) ; écritures des articles reconnues (« DYS385a/b », « YCAII a/b », « DYF387S1a/b », « GATA H4.1 ») ; marqueurs DYS518, DYS627 et DYF387S1 (kits Yfiler Plus, PowerPlex Y23) ; bouton « Créer tous les marqueurs inconnus ».
- Seuil « toutes les valeurs des marqueurs de la première ligne » (coché d’office pour un article) ; préfixe des codes d’échantillon (« Auteur2025- » proposé) pour ne pas confondre deux articles, une ligne sans code prend le préfixe et son numéro.
- Page STR : filtre « Article » et « Panel complet de l’article » ; icône 📄 sur les kits venus d’un article. Prédiction STR : nombre d’haplotypes venus d’articles dans chaque version.
- Fiche d’un lot d’import : ouverte d’un clic sur l’étiquette du lot d’un kit ou par ✎ à côté du filtre « Lot d’import » ; fichier, nombre de kits, date et auteur affichés ; anciennes valeurs notées au journal.
- Informations des kits d’un lot (jamais leurs valeurs STR ni leurs haplogroupes) : laboratoire, pays, région, ville, tribu (« vides seulement » par défaut, ou « remplacer »), visibilité (membres seulement avec date de consentement), préfixe des codes d’échantillon (codes renommés, codes déjà pris laissés) ; aperçu avant d’appliquer ; journal `batch-kits-edit` avec les valeurs d’avant et ↶ Annuler (la plus récente d’abord).

## [0.8.116] — 2026-12-22

### Ajouté
- Prédiction de l’haplogroupe à partir des STR (1/2) : Administration → « Prédiction STR ». Construction d’une version du modèle pour une zone (arbre Y-SNP, ex. YFull J2) à partir des kits de la table STR (branche placée, haplogroupe écrit et sa position, ancre dans l’arbre de référence ; kits hors zone comme exemples « non J2 ») ; branches d’au moins 5 kits ; évaluation par validation croisée par famille (zone / non zone, bonne lignée, précision, indéterminé, justesse des pourcentages, atteinte par branche) ; choix automatique de τ.
- Versions numérotées par zone (jamais réutilisées), brouillon / en service / archivée, note de version, comparaison avec la version en service, mise en service refusée si moins bonne sauf confirmation, journal (`phylo.predict_model`).
- Téléchargement du fichier du modèle (`predict-J2-v1.json`, agrégats seulement) et de la fonction `predict.js` sans dépendance (`shared/predict.js`) ; boîte « Essayer » : prédiction dans le navigateur avec le seul fichier du modèle.

## [0.8.115] — 2026-12-22

### Ajouté
- Import STR en 3 types : « STR seuls » (colonne haplogroupe ignorée, kits à classer), « avec haplogroupe » (aperçu de la position trouvée, arbre de référence compris), « avec personnes » (administrateur) : personne d’un arbre généalogique par N° SmartDNA, sinon par prénom et nom (hommes, arbre généalogique au choix) ; sûr / probable / à choisir / aucune, choix ligne par ligne, rôle testé ou même lignée ; une personne testée déjà reliée n’est jamais remplacée (journal `sample-person`, `sample-kin-add`). Dernier type retenu.
- Kits sans arbre Y-SNP (administrateur) : import « Sans arbre » (`phylo.sample.tree_id` facultatif, code de kit unique parmi eux), filtre et badge dans le tableau STR, panneau « Ranger dans un arbre » avec l’arbre proposé (le plus petit qui contient l’haplogroupe), placement sur la branche sinon « à classer », kit déjà présent laissé sans arbre (journal `sample-place`).
- N° SmartDNA d’une personne affiché sur sa fiche (administrateur).
- Méthode de la prédiction de l’haplogroupe à partir des STR : `docs/PREDICTION_HAPLOGROUPES.md` (V0.8.116–V0.8.117).

### Corrigé
- Positions avec un arbre de référence (V0.8.114) : une branche absente de l’arbre de référence (ex. J-SK1382*) était confondue avec son ancêtre ; un kit placé sur J-SK1382* et déclaré J-L192 n’était plus « ⚠ incohérent » et comptait sous J-L192. La comparaison se fait désormais dans l’arbre du kit, l’arbre de référence seulement pour les branches qu’il est seul à connaître. Un kit placé au-dessus de la racine par l’arbre de référence n’est plus « certain » sous un ancêtre de la chaîne.
- Import STR : l’en-tête « N° … » est reconnu (signe ° ignoré).

## [0.8.114] — 2026-12-22

### Ajouté
- Haplotypes STR : arbre de référence. Un plus grand arbre Y-SNP qui contient la racine de l’arbre d’un kit (ex. YFull J2 pour J-SK1382) sert à placer les haplogroupes absents du petit arbre : sous la racine (« ≥ branche (J2) »), au-dessus (« ↑ au-dessus de la racine (J-L25) »), ou sur une autre lignée (« ⤳ autre lignée : J-Z435 (J2) », jamais comptée sous J-L192). Choix automatique, modifiable ou désactivable par l’administrateur dans « 📍 Positions des haplogroupes » (journal) ; liste des autres lignées ; ancrage des branches par nom (`phylo.node.anchor_id`, `phylo.tree.host_mode / host_id / ref_tree_id / ref_pre / ref_post`), recalcul paresseux après un changement d’arbre.
- Le filtre Haplogroupe accepte une branche de l’arbre de référence (J-Z435, J-L25, J2) et compare les positions sur les ancres.
- Page STR : filtres, options, tri, taille de page, colonnes et panneaux ouverts retenus et rétablis à l’ouverture.

### Corrigé
- Page STR : après « ↺ Effacer les filtres », la recherche saisie juste avant pouvait remettre les anciens filtres dans l’adresse.

## [0.8.113] — 2026-12-22

### Ajouté
- Haplotypes STR : position des haplogroupes importés dans l’arbre Y-SNP (« au moins cette branche ») : écritures résolues une fois par arbre (alias, nom de branche, SNP ou synonyme, chaîne des ancêtres ; table `phylo.haplo_resolve`), branches numérotées en intervalles (`phylo.node.pre/post`), recalcul paresseux sur drapeaux posés par des déclencheurs ; filtre haplogroupe = branche et sous-branches, option « Inclure les moins précis (compatibles) » ; badges ≥ / au-dessus de la racine / non reconnu / incohérent ; colonne Position de l’export CSV.
- « 📍 Positions des haplogroupes » : chaîne des ancêtres au-dessus de la racine (administrateur, journal), résultats par méthode, écritures non reconnues avec choix de la branche (alias).
- « 🧪 Valeurs de marqueurs » : conditions =, ≠, entre, présent, absent (index `phylo.str_value (marker, value)`) ; bouton ≈ « haplotypes comme ce kit ».
- Haplotype saisi directement : ligne de valeurs séparées par des virgules dans l’ordre FTDNA ou tableau de tous les marqueurs par panel (façon YHRD), valeurs vides non comparées ; tolérance par marqueur (exacte, ± 1, ± 2 : chaque copie, même nombre de copies), écart total maximal facultatif, option kits sans tous les marqueurs (12 communs au moins) ; colonne « Écart » triée du plus proche ; ≈ recopie tout l’haplotype d’un kit.
- Colonnes Origine, Lieu, Personne de l’arbre, Lots et étiquettes affichables ou masquables (avec leurs filtres, sauf s’ils sont utilisés ; choix retenu) ; nombre d’haplotypes correspondants et plage affichée sous les filtres et dans les panneaux de recherche ; synthèse par projet calculée sur les correspondances.
- Taille maximale rappelée à côté du bouton d’import ; méthode documentée dans `docs/POSITION_HAPLOGROUPES.md`.

## [0.8.112] — 2026-12-22

### Ajouté
- Import STR : codes de kit comparés sans majuscules, espaces, points ni tirets ; kit recherché aussi dans les autres arbres Y-SNP.
- Import STR : comparaison de l’haplotype déjà présent avec celui du fichier (plus riche, identique, moins riche, valeurs différentes) et option « Décider kit par kit » (par défaut) : case « Accepter » par kit, plus riche acceptés d’office, « Tout accepter » / « Tout refuser » par catégorie ; valeurs remplacées notées au journal ; kits non acceptés gardés tels quels.
- Haplotypes STR : plusieurs personnes de la même lignée paternelle par kit (table `phylo.sample_kin`, administrateur, journal), colonne de l’export CSV, filtre « reliés » ; ligne « 🧬 Haplotype » sur la fiche personne (administrateur et contributeurs Y-SNP).

## [0.8.111] — 2026-12-22

### Corrigé
- **Haplotypes STR — filtre « 111 marqueurs »** : il comptait les marqueurs, or un Y-111 complet a 102 marqueurs pour 111 valeurs (DYS385, DYS459, DYS464, YCAII, CDY, DYS413… ont plusieurs copies) : il ne trouvait donc aucun kit. Il devient « Panel Y-12 … Y-111 complet » (tous les marqueurs du panel présents), sur la page 🧬 STR et dans le panneau de l’arbre ; les liens `min=` restent valables.

### Ajouté
- **Import STR jusqu’à 10 Mo et 20 000 lignes** (avant : 2 Mo et 2 000 lignes) : l’aperçu détaille les 500 premières lignes et compte toutes les lignes ; lecture groupée des kits existants, de leurs valeurs et des branches ; écriture groupée des nouveaux kits (1 000 par requête : membres, valeurs, lots, journal) — 18 000 kits Y-111 fictifs (7 Mo) : aperçu 3 s, import 55 s au lieu de plus de 5 minutes.
- **Synthèse par projet** sur la page 🧬 STR : kits (distincts), lots, origines des données et date d’import par projet, « Sans projet », clic pour filtrer ; synthèses par projet et par panel pliables (choix retenu dans le navigateur).
- **Synthèse par panel** sur la page 🧬 STR : pour les lignes des autres filtres, kits complets par panel (Y-12 … Y-111) et kits dont c’est le plus grand panel complet ; clic pour filtrer ; marqueurs de chaque panel (avec le nombre de copies).
- **Import STR : « Kits déjà présents dans l’arbre »** : les mettre à jour (compléter / remplacer, comme avant) ou les ignorer (rien n’est changé pour eux, seuls les nouveaux kits sont créés).

## [0.8.110] — 2026-12-21

### Ajouté
- **Page « 🧬 STR » : bouton « ⇪ Importer des STR »** (administrateur et contributeurs) : choix de l’arbre Y-SNP quand il y en a plusieurs, puis le formulaire d’import habituel (colonnes, seuil des lignes sans haplotype, lot d’import) ; les lignes sans haplogroupe reconnu sont mises « à classer » ; « Classer maintenant » affiche les kits à classer de cet arbre dans le tableau.
- Import STR : le seuil des lignes sans haplotype tient sur une ligne dans le formulaire.

## [0.8.109] — 2026-12-21

### Ajouté
- **Menu « 🧬 STR » — page « Haplotypes STR »** (`/haplotypes`, administrateur et contributeurs d’un arbre Y-SNP) : tous les kits avec des valeurs STR de tous les arbres que l’on peut modifier, une ligne par kit :
  - haplogroupe avec lien vers la branche dans l’arbre Y-SNP (`/ysnp/<arbre>?n=<branche>`), sinon l’haplogroupe déclaré ; origine (test SNP, déclaré, prédit, à classer) ;
  - lieu avec lien vers la carte de la branche ; personne de l’arbre généalogique avec lien vers sa fiche ;
  - lots d’import et étiquettes ; nombre de marqueurs et panel ; valeurs avec écarts au modal ;
  - filtres : arbre, haplogroupe ou SNP (avec sous-branches), origine, minimum de marqueurs, personne, lieu, lot, origine des données, projet, étiquette, recherche ; tri par colonne ; filtres dans l’adresse ;
  - modification sur la ligne : branche (par nom ou SNP), lieu (Bibliothèque), étiquettes propres au kit ; personne (administrateur) ;
  - export CSV complet (administrateur), noté dans le journal (`str-export-full`).
- **Lots d’import STR** : titre (nom du fichier par défaut), origine des données, projet, étiquettes et commentaire, saisis à l’import et modifiables ensuite (panneau « 📦 Lots d’import », « Voir ses kits ») ; un kit appartient à tous les lots dont le fichier le contenait (table `phylo.sample_batch`, anciens lots repris) ; étiquettes propres à un kit (`phylo.sample.tags`).
- **Import STR : lignes sans haplotype ignorées** : une ligne de fichier ou de tableau avec moins de 12 valeurs STR lisibles est ignorée (une valeur à plusieurs copies compte pour chaque copie : un Y-12 complet = 12) ; seuil affiché et modifiable (0 = tout garder).

## [0.8.108] — 2026-12-21

### Modifié
- **Y-SNP — vos changements l’emportent toujours sur YFull** (import complet et « Mettre à jour depuis YFull ») :
  - un SNP ajouté à la main reste sur sa branche même si YFull le publie ailleurs (le SNP de YFull du même nom ou alias n’est plus inséré) ;
  - un SNP déplacé à la main (découpage, insertion, « Déplacer ici ») reste sur la branche choisie même si YFull le déplace ; `phylo.snp_move.from_node` suit YFull ; le relevé disparaît seulement si YFull le place lui-même au même endroit ou ne l’a plus ;
  - une branche créée à la main que YFull publie ensuite garde `manual`, sa branche parente, ses SNP et ses âges (seuls les âges vides sont remplis) ;
  - l’aperçu de l’import liste chaque cas : « YFull place X sur B, gardé sur A (votre choix) ».

### Ajouté
- **Branches de YFull supprimées à la main mémorisées** : table additive `phylo.node_removed` ; l’import ne les recrée pas (leurs éventuelles nouvelles sous-branches se rattachent à la branche gardée au-dessus), la mise à jour YFull ne les propose plus (conflit « supprimée à la main ») ; **↶ Annuler** la suppression dans le journal les oublie : elles reviennent au prochain import.
- La mise à jour YFull reconnaît aussi un SNP par ses alias.

## [0.8.107] — 2026-12-21

### Ajouté
- **Y-SNP — sous-branche ou branche parente avec un SNP nouveau** : dans « ⑂ Créer une sous-branche » et « ⤒ Insérer une branche parente », l’étape SNP accepte des SNP tapés à la main (alias après /) vérifiés dans tout l’arbre (**Vérifier ces SNP**) : nouveau → ajouté à la nouvelle branche ; déjà sur la branche choisie → coché ; sur une autre branche → **Déplacer ici** ou **↻ Récurrent** (obligatoire, sinon 409). Le nom peut venir d’un SNP tapé. Les deux boutons apparaissent maintenant sur toute branche (sauf paragroupe ; racine exclue pour l’insertion), même avec 0 ou 1 SNP.
- Annuler le découpage ou l’insertion (bouton ou **↶ Annuler** du journal) retire les SNP nouveaux et rend les SNP pris ailleurs à leur branche (avec leur `phylo.snp_move` d’avant) ; la branche quittée par un SNP reçoit une ligne au journal (`role: from`).

### Modifié
- Code commun `takeSnps` / `giveBackSnps` / `typedSnps` (server/phylo/routes.js) pour l’ajout de SNP, « Comparer avec une liste », le découpage et l’insertion ; l’ancien corps (`snpIds`, `nameSnpId`) reste accepté.

## [0.8.106] — 2026-12-21

### Ajouté
- **Y-SNP — recherche d’un SNP seul, sur tous les écrans** : un SNP (nom ou alias) mène à la branche qui le porte, affichée « SNP FGC30642 → J-L192 », même s’il ne nomme aucune branche ; majuscules, espaces et tirets ignorés (FGC-30642 = fgc30642), préfixe de branche facultatif (L192 → J-L192) ; correspondances exactes d’abord, **Entrée** ouvre le premier résultat, « … et n autres » au-delà de 30, message clair si rien ne correspond. Même recherche (web/src/lib/snpFind.js) dans l’arbre, la carte des membres, et les champs « Branche » des haplotypes STR, d’un membre et d’une personne placée sur la carte (la branche retenue s’affiche dessous).
- **Y-SNP — ajout de SNP vérifié avant l’écriture** : chaque SNP est cherché dans tout l’arbre (nom et alias) ; nouveau → ajouté, déjà sur la branche → ignoré, déjà sur une autre branche → choix obligatoire par SNP : **Déplacer ici** (comme « Comparer avec une liste », la branche quittée garde au moins un SNP) ou **↻ Récurrent** (même mutation dans une autre lignée : le SNP reste sur sa branche et s’ajoute ici). Le serveur refuse sans choix (409, rien n’est écrit). Journal (« SNP mis en accord avec une liste ») et **↶ Annuler**.
- **SNP récurrents** : table `phylo.snp_recurrent` (ajout seulement, jamais touchée par les imports) ; bloc « ↻ SNP récurrents » sur la fiche (lien vers la branche d’origine, ✕ pour retirer, annulable : « SNP récurrent retiré ») ; « ↻ aussi sur … » sur la branche d’origine ; compris dans la sauvegarde JSON d’un arbre Y-SNP.

### Modifié
- Un SNP déjà connu de l’arbre sous un **alias** est maintenant reconnu à l’ajout d’une branche ou de SNP (avant : nom seul).

## [0.8.105] — 2026-12-21

### Ajouté
- **Population — périmètre « Ville de Msaken » sans fichier ni personnes** : les 10 imadas de la ville (délégation msaken) sont écrites dans l’application et mises en place au démarrage quand le périmètre n’en a aucune (une imada renommée dans « Lieux » n’est jamais remise sous son ancien nom) ; bouton **Remplir avec les 10 imadas de la ville de Msaken** à la place du message « imadas non trouvées (fichier population_msaken.tsv) ».
- **Ajouter une imada absente de la population** : dans « + Ajouter une imada… », un nom inconnu (ou « nom / délégation ») propose **➕ Ajouter « … » (aucune personne pour l’instant)** ; elle compte dans les filtres et les graphiques, avec 0 personne jusqu’à un import.
- **Périmètre en fichier TSV** : **📤 Exporter la liste (TSV)** (colonnes delegation, imada, ville 1/0, actif 1/0) et **📥 Importer une liste (TSV)** (ville et actif facultatives ; imadas ajoutées ou mises à jour, aucune retirée ; journal), pour reporter en ligne le périmètre réglé en local.

## [0.8.104] — 2026-12-21

### Ajouté
- **Population — commentaire d’un import** : champ **Commentaire sur ce fichier** à l’import (tapé ou lu dans un fichier texte, retours à la ligne gardés, 4 000 caractères au plus) ; le commentaire du dernier import qui en a un s’affiche en tête de Population (**À propos de ces données**, avec le fichier et la date) ; colonne **Commentaire** dans le journal des imports ; ✎ **Modifier** à tout moment (`pop.import_batch.note`, `note_at`, `note_by` ; `PATCH /api/admin/pop/batches/:id/note`).
- **Fichier « Msaken + noms typiques »** : script `scripts/pop-export-msaken.sql` (base locale complète → TSV de 11 colonnes prêt à importer) : toute la délégation de Msaken, plus, hors délégation, les porteurs des noms typiques de Msaken (au moins 20 porteurs dans la délégation **et** au moins 10 % de leurs porteurs y vivant ; écritures d’un nom réunies). Choix expliqué dans l’aide (Population complète en local et synthèse) et dans le commentaire de l’import.

### Corrigé
- **Population** : après un import, une correction ou un commentaire enregistré, le total et le résumé (journal des imports, noms les plus fréquents) sont redemandés ; auparavant, avec les mêmes filtres, l’écran gardait l’ancien total et l’ancien journal.

## [0.8.103] — 2026-12-21

### Ajouté
- **Administration → Base de données — part de chaque table** : colonne **% du total** (part dans l’ensemble des tables) avec une barre, tri par clic sur Table, Lignes, Taille ou % (taille décroissante par défaut), détail au survol de la taille (données / index / autres : textes longs, cartes d’espace), tableau **Par schéma** (tables, taille, %) et explication de l’écart avec la taille de la base (tables internes de PostgreSQL).

### Modifié
- **Population — les écritures d’un même nom ne font plus de différence dans les filtres** : choisir « القزاح » trouve aussi « القزّاح », et l’inverse (chadda et voyelles brèves, ا / أ / إ / آ, ة / ه, ى / ي) ; filtres **Nom de famille** et **Grande famille** sur la clé du nom (index `pop_person_name3`, nouvel index `pop_person_clan_key`) ; dans leurs suggestions et dans la barre des noms les plus fréquents, les écritures d’un nom sont réunies (la plus fréquente, avec le total).
- **Population — suggestions de noms rapides** (nom de famille, grande famille, père, grand-père, prénom) : sans autre filtre, elles viennent de `pop.name_count`, les noms déjà comptés (quelques centaines de milliers de lignes au lieu de 9,6 M personnes : 6 à 90 ms au lieu de plus d’une seconde) ; un déclencheur par instruction sur `pop.person` (séquence `pop.name_gen`) signale tout changement de nom, et le comptage est refait en arrière-plan sur une connexion à part, au plus une fois par minute et seulement quand une suggestion est demandée (« comptes en cours de mise à jour » pendant ce temps) ; avec d’autres filtres, les personnes filtrées sont comptées dans une recherche qui s’arrête (navigateur parti, 15 s au plus).
- **Sélecteurs de noms** : suggestions à partir de 2 lettres, 300 ms après la dernière ; une nouvelle lettre annule la demande précédente, dans la page et dans PostgreSQL ; réponses gardées 3 minutes ; une liste complète se resserre dans la page sans nouvelle demande ; état affiché dans la liste (« Recherche des noms… », nombre de noms ou « noms les plus fréquents : tapez la suite pour préciser », message et **Réessayer** au-delà de 15 s).

### Corrigé
- **Population sur une grande base** : les suggestions de noms, lancées à chaque lettre et jamais arrêtées, occupaient les 5 connexions de l’application ; la session et les autres pages attendaient (« timeout exceeded when trying to connect ») et la liste ne s’affichait pas. Les recherches de population ont désormais leurs propres connexions (`DB_SEARCH_POOL_MAX`, 3 par défaut).

## [0.8.102] — 2026-12-21

### Ajouté
- **Population → Personnes — recherche manuelle par défaut** : changer un filtre ne lance plus la recherche ; une ligne « Filtres modifiés, pas encore appliqués » propose **Appliquer** (ou Entrée dans un champ ou une liste) et **Annuler les modifications**, et rappelle quels résultats sont affichés. S’appliquent tout de suite : page, tri, clic sur une valeur du tableau, un nom des plus fréquents ou une imada, « Effacer les filtres », une vue enregistrée. Case **⚡ Recherche automatique** (retenue dans le navigateur) pour l’ancien fonctionnement.
- **État de la recherche toujours affiché** : saisie, recherche en cours (filtres nommés, durée, « Annuler »), lignes affichées et total en calcul, « n résultat(s) pour … en x s », aucun résultat (« Effacer les filtres »), annulée (résultats affichés nommés, « Relancer »), erreur (« Réessayer »). Pendant une recherche, les résultats précédents restent visibles, grisés, inactifs et étiquetés « Résultats précédents » ; compteur du titre « … » ; animation dans la case de recherche ; Échap vide la case.

### Modifié
- **Recherches plus sûres et plus légères** : une nouvelle recherche annule la précédente, une réponse en retard n’est jamais affichée ; une recherche abandonnée (nouvelle recherche, « Annuler », page quittée) est arrêtée dans PostgreSQL (`pg_cancel_backend`) ; limite d’une minute avec message clair (`POP_SEARCH_TIMEOUT_MS` pour les tests). Les lignes s’affichent d’abord et le total suit (`/api/admin/pop/persons/count`, `count=0`) ; changer de page ou de tri ne recompte pas le total ; la répartition par lieu, les imports et la taille ne sont redemandés qu’au chargement et après une modification (`summary?lite=1`) ; les 10 dernières recherches sont gardées en mémoire (« résultat gardé en mémoire, d’il y a … », « ↻ Actualiser »), vidée à chaque modification des données. Le compteur « dans l’arbre » suit les mêmes règles.

## [0.8.101] — 2026-12-21

### Ajouté
- **Population — sortir d’une vue et « Vue libre »** (Statistiques, Personnes, Noms de la synthèse) : l’étiquette de la vue en cours est cochée (« ✓ ★ … ») ; un nouveau clic la décoche, comme « ✕ Sortir de la vue » dans « 📂 Vues », et rend les filtres d’avant la vue. Hors de toute vue, l’étiquette « Vue libre » est cochée : les filtres de l’administrateur, gardés dans son navigateur (`pop.free.<zone>`), jamais partagés ; « ↺ Filtres par défaut » les vide et remet le tri d’origine. Sortir d’une vue ne la modifie pas et ne la retire pas des favorites. Aide « Population » complétée (3 langues).

### Corrigé
- Une vue juste enregistrée devient la vue en cours une fois la liste des vues rechargée.

## [0.8.100] — 2026-12-21

### Corrigé
- **Administration → Site public, page « Récits »** : la liste « Rubrique » de « + Ajouter une fiche » était vide, car cette page ne reçoit pas de fiches. Le bouton et les filtres n’y sont plus montrés ; à la place, un encadré explique comment y mettre un récit (Bibliothèque → Récits, publier, cocher « 🌐 Montrer ce récit sur le site public », puis Aperçu et Publier), indique combien de récits sont marqués pour le site public sur combien de publiés, et ouvre Bibliothèque → Récits. Aide « Site public » complétée (3 langues).

## [0.8.99] — 2026-12-21

### Ajouté
- **Y-SNP — « ⇄ Comparer avec une liste » sur la fiche d’une branche** : la liste de SNP d’une source (séparés par , ; ou espaces, alias après /, majuscules ignorées, nom ou alias reconnu) est comparée à la branche et à tout l’arbre : SNP en commun, manquants dans la branche (à ajouter s’ils sont inconnus de l’arbre, cochés d’office ; à déplacer ici s’ils sont sur une autre branche, non cochés d’office), en trop dans la branche (à retirer s’ils ont été ajoutés à la main ; ceux de YFull ne se retirent pas). Cocher / décocher, tout cocher par groupe, écritures invalides signalées, SNP qui nomme une branche signalé, refus si une branche perdait son dernier SNP. Commentaire obligatoire ; une seule opération (`POST /api/phylo/nodes/:id/snp-sync`, journal « SNP mis en accord avec une liste », annulable par « ↶ Annuler ») ; un SNP de YFull déplacé est gardé par les imports (`phylo.snp_move`, comme un découpage).

### Modifié
- Bouton « ↶ Annuler » du journal : « ↶ Undo » en anglais.

## [0.8.98] — 2026-12-21

### Ajouté
- **Y-SNP — renommer la branche d’origine lors de l’insertion d’une branche parente** : à l’étape « Nom », la branche d’origine garde son nom ou prend celui de l’un des SNP qu’elle garde. Si le SNP qui la nomme passe à la nouvelle branche, celle-ci peut prendre ce nom (la branche d’origine est alors renommée). L’ancien nom reste connu : recherche (« anciennement … »), « Nom dans la source (YFull) » sur la fiche, alias pour les fichiers STR, lien FTDNA par défaut ; les imports et mises à jour YFull reconnaissent la branche sous son nom d’origine (colonne `phylo.node.source_name`), rien n’est recréé. « Annuler cette insertion » rend l’ancien nom.
- **Y-SNP — « ↶ Annuler » dans le journal de l’arbre** : chaque opération (branche ajoutée, modifiée, déplacée, supprimée à la main ; SNP ajoutés ou retiré ; notes ; pays ; découpage ; insertion) se défait, commentaire obligatoire, et l’arbre revient à son état d’avant. Refusé, avec la raison, si une modification plus récente en dépend. L’opération porte l’étiquette « annulée » (colonnes `undone_at`, `undone_by` du journal) et l’annulation est journalisée (type « Annulations »). Les découpages et insertions annulés avant cette version sont marqués au démarrage.
- La sauvegarde JSON d’un arbre Y-SNP garde le nom d’origine des branches renommées.

## [0.8.97] — 2026-12-21

### Ajouté
- **Mode secours** : le serveur démarre même si la base de données ne répond pas (délai de connexion de 15 s) et retente chaque minute ; dès qu’elle répond, migrations puis retour au mode normal sans redémarrage. En fonctionnement, la base est testée chaque minute (mode secours après 3 échecs, retour automatique). Pendant la panne : `/api/health` répond 200 avec `db: "down"`, les autres appels 503 « Base de données indisponible », les pages se chargent avec un bandeau rouge.
- **Connexion de secours** (`/rescue`) : identifiants `RESCUE_ADMIN_EMAIL` et `RESCUE_ADMIN_PASSWORD_HASH` (empreinte scrypt faite par `npm run rescue:hash`), acceptés seulement pendant la panne ; 5 essais par quart d’heure et par IP ; cookie signé de 2 h ; journalisée. Page d’état : hébergeur, depuis quand, dernière erreur (sans adresse ni mot de passe), essais, prochain essai, « Réessayer maintenant ».
- Une connexion perdue par l’hébergeur n’arrête plus le serveur.

## [0.8.96] — 2026-12-21

### Ajouté
- **Sauvegarde JSON d’un arbre** (Administration › Arbres et › Phylogénie) : devant chaque arbre, source de lecture (base de données), date de la dernière sauvegarde JSON et bouton « Télécharger en JSON ». Arbre généalogique : personnes, parents, mariages, conjoints d’autres arbres, anciens noms (avertissement : personnes réelles). Arbre Y-SNP : branches, SNP, pays, sources, alias ; jamais d’échantillons, kits, STR ni membres. Chaque téléchargement est noté (table `backup_export`).
- **Restauration depuis un fichier JSON** : aperçu (personnes déjà présentes reprises telles quelles, id libres gardés, id pris renumérotés, liens de parenté hors fichier signalés), **contrôle de redondance** avec les arbres existants (identique, partie, parent, en partie commun ; doublons probables sous un autre id) et solution toujours proposée : ne rien restaurer et ouvrir l’arbre, compléter un arbre existant avec les personnes qui lui manquent, ou nouvel arbre (confirmation obligatoire s’il y a des données communes). Restauration en un lot annulable tant que rien n’a changé (table `backup_restore`).
- **Badge de la base en haut de l’Administration** : hébergeur, espace utilisé, limite et espace libre (couleur de la jauge), lien vers « Base de données et application ».

## [0.8.95] — 2026-12-21

### Modifié
- **Administration › Base de données et application** : l’hébergeur est reconnu d’après l’adresse de la base (Neon, Layerbase, local, sinon « PostgreSQL hébergé »), seul le nom d’hôte est lu ; limite de stockage réglable pour tout hébergeur par `DB_STORAGE_LIMIT_MB` (sans limite : taille seule, sans jauge ; sur Neon, `NEON_STORAGE_LIMIT_MB` ou 512 Mo) ; « Chiffres officiels Neon » affichés seulement quand la base est sur Neon ; tables de tous les schémas de l’application (public, tree, phylo, site, lib, pop…) avec la liste des schémas ; tables de plus de 200 000 lignes comptées par estimation (≈) et laissées hors de l’export.

## [0.8.94] — 2026-12-18

### Ajouté
- **Population › Personnes : correspondances par id** : personnes des arbres dont l’id d’origine (legacy_id) est égal à l’id d’une ligne de la population, avec le même prénom et le même nom de famille (écritures, espaces des prénoms composés, « ال » ignorés ; nom de la personne ou de son arbre), les deux encore libres ; paires écartées comptées (prénom, nom, déjà liées), aperçu de 50, liaison en un lot annulable, rien n’est changé dans les arbres.

## [0.8.93] — 2026-12-18

### Ajouté
- **Population › Personnes : occurrences et correspondances exactes avec les arbres** : case « Prénom, père et nom renseignés » ; colonne **Occurrences** (lignes de toute la population avec les mêmes prénom, père et nom, calculée pour la page, nouvel index) et filtre des homonymes ; **Vérifier dans les arbres** à la demande sur une vue de 200 lignes au plus : « ✔ Sûr » (une seule occurrence, une seule personne des arbres libre avec exactement les mêmes noms et le même grand-père s’il est connu des deux côtés), « 🔗 Choisir » (homonymes et personnes des arbres, liens choisis un à un) ; **Lier toutes les occurrences sûres** en un lot annulable ; rien n’est changé dans les arbres.

## [0.8.92] — 2026-12-18

### Corrigé
- Boutons **Comparer les seuils** (Exporter la synthèse) et **Renommer / Fusionner** (Lieux) lisibles : texte blanc sur fond vert.

## [0.8.91] — 2026-12-18

### Ajouté
- **V0.8.89 — Population complète en local** : script `scripts/pop-bulk-import.mjs` (fichier TSV de plusieurs millions de lignes, base locale seulement, paquets de 20 000, lignes nettoyées comme à l’import, grandes familles posées à la fin) ; zone **Lieux** (wilaya → délégation → imada : renommer ou fusionner, aperçu, journal, périmètre « Ville de Msaken » suivi) ; zone **Exporter la synthèse** (comparaison des seuils 1 / 2 / 3 / 5 / 10 : lignes, noms, « autres », part nommée, tailles ; CSV par imada et nom de famille, totaux seulement).
- **V0.8.90 — Données de synthèse** : import du CSV de synthèse par lots (aperçu, nouveau lot ou remplacement qui garde le numéro, « ـ » retiré, « عبد » collé, débuts de noms appliqués), liste des noms avec ses propres filtres, corrections de noms et grandes familles avec une portée (partout, wilaya, délégation, imada ; la plus précise gagne), écritures proches à fusionner, règles gardées, annulables et réappliquées aux lots suivants, reprise des grandes familles des données individuelles ; **Source : Données individuelles | Synthèse** dans les statistiques des grandes familles (lot, périmètre : toute la synthèse, Ville de Msaken, wilayas / délégations / imadas cochées), mêmes graphiques, options et publication (< 5 personnes → Autres), filtres indépendants de ceux des listes.
- **V0.8.91 — Vues enregistrées** (communes à tous les administrateurs) dans les statistiques, la liste des personnes et la liste des noms de la synthèse : puces épinglées, menu « 📂 Vues » avec recherche, enregistrer, « • modifiée » avec Mettre à jour / Enregistrer sous, renommer, épingler, copier le lien, supprimer ; lien direct `/admin?vue=<nom>#population` qui déplie la zone et applique la vue ; réglages seulement, 100 vues par zone.

### Corrigé
- Bouton **Exporter la synthèse** lisible (texte blanc sur fond vert).
- **Synthèse, périmètre « Ville de Msaken »** : la case des imadas de la ville (retirer, remettre, ajouter, revenir à la ville) s’affiche selon le choix fait en synthèse ; nombres et suggestions comptés dans le lot choisi ; une seule liste de la ville pour les deux sources.

## [0.8.87] — 2026-12-17

### Ajouté
- **Page publique d’un graphique (/g/…)** : menus **Top** (10 à 100) et **Graphique** (barres, colonnes, anneau, secteurs, rectangles) pour le visiteur ; la publication garde les totaux du Top 100, la page s’ouvre sur le top et le type choisis à la publication ; le choix est ajouté à l’adresse (?top=…&type=…).

### Corrigé
- **Introduction des grandes familles** : la liste des noms arabes garde son ordre dans un texte français ou anglais ; l’introduction ne déborde plus à droite du graphique.

## [0.8.86] — 2026-12-17

### Ajouté
- **Image de partage des graphiques publiés** : carte illustrée 1200 × 630 (par défaut) — « Msaken · Population », grandes familles ou noms de famille, périmètre, les 3 premières avec leur %, mosaïque de rectangles dans la couleur du graphique, minaret et branche d’olivier ; une image par langue (fr / en / ar, en miroir en arabe), celle de la langue du lien, adresse versionnée à chaque mise à jour ; choix « Le graphique » possible ; aperçu dans le panneau « Publier ».

### Modifié
- **Introduction automatique des grandes familles** (dans la langue courante) : définition de la grande famille, regroupement fait sur la base de l’héritage connu de chaque famille, appel aux suggestions, puis « La grande famille … comprend les noms de famille suivants : (…) » pour chaque grande famille d’au moins 2 noms ; à la publication, un nom de moins de 5 personnes n’est pas cité. Introduction jusqu’à 6 000 caractères.

## [0.8.85] — 2026-12-17

### Modifié
- **En-tête** : « Généalogie » retiré sous le logo, dans toutes les langues, dans l’appli et sur les pages partagées ; il reste « Kamel El Gazzah » (« · Y-SNP » gardé dans l’espace Y-SNP et la carte).

## [0.8.84] — 2026-12-17

### Ajouté
- **Rectangles proportionnels : noms en entier** (option) : la police diminue dans les petits rectangles, jusqu’à 6 px puis sur deux lignes, pour écrire le nom de famille en entier.
- **Liste sous le graphique** (option) : les noms incomplets (coupés ou non écrits) ou les 10 / 20 / 30 / 50 derniers du classement, avec rang, nom complet et chiffre ; les rectangles concernés dont le nom n’est pas entier portent leur rang. Les deux réglages sont gardés, publiés avec le graphique (page /g/…) et repris dans les exports PNG / SVG.

## [0.8.83] — 2026-12-17

### Modifié
- **Rectangles proportionnels en arabe** : la disposition automatique commence aussi à droite (le plus grand rectangle en haut à droite), à l’écran, à l’export et sur la page publique ; en français, rien ne change.

## [0.8.82] — 2026-12-17

### Ajouté
- **Statistiques des grandes familles : Top 100** (aussi pour les graphiques publiés). Rectangles : écritures jusqu’à 7 px dans les petits rectangles, rien d’écrit sous environ 22 × 12 px (la bulle au survol donne le nom et les chiffres), graphique plus haut ; barres : lignes plus serrées ; colonnes : noms plus petits, écrits à la verticale. Le Top 10 à 50 ne change pas.

## [0.8.81] — 2026-12-17

### Corrigé
- **Population, nettoyage des noms** : erreur 500 quand deux règles gardées (grande famille ou correction de nom de famille) devenaient le même nom après le nettoyage (« ـ » enlevé ou « عبد » collé) ; une seule est gardée (celle déjà bien écrite, sinon la plus ancienne). Rien n’était écrit avant : l’opération était annulée en entier.

## [0.8.80] — 2026-12-17

### Ajouté
- **Population, nettoyage des noms** : **« عبد » collé au mot suivant** (« عبد الرحمان » → « عبدالرحمان », l’écriture la plus fréquente) dans le prénom, le père, le grand-père, le nom de famille, la grande famille et le nom complet ; aperçu, confirmation, règles gardées mises à jour, journal ; appliqué aussi à chaque import.
- **Grande famille étendue aux autres écritures d’un nom** (espace après « عبد », « ابن » / « بن », formes des lettres, voyelles, « ـ ») : proposition appliquée, correction à la main et import ; écritures nommées avant d’appliquer, une règle gardée pour chacune.

### Modifié
- **Recherche dans la population** : « عبد الرحمان » et « عبدالرحمان » donnent les mêmes résultats (nom de famille contenant, mot entier, père, grand-père, recherche libre).

### Corrigé
- **Arabe** : le nombre de noms de famille s’écrit de droite à gauche dans les rectangles, la légende et l’infobulle (« 13 لقبًا » : le nombre à droite du mot).

## [0.8.79] — 2026-12-17

### Modifié
- **Rectangles proportionnels** : l’unité est écrite après le chiffre (« 36,2 par mille », en arabe « 36,2 في الألف », en anglais « per thousand » ; « pour 10 000 ») ; ‰ ou ‱ si la place manque ; la ligne d’unité au-dessus des rectangles est retirée.
- **Arabe** : nombre de noms de famille accordé (« لقب واحد », « لقبان اثنان », « 3 ألقاب », « 11 لقبًا ») dans les rectangles, la légende et l’infobulle.

## [0.8.78] — 2026-12-17

### Ajouté
- **Rectangles proportionnels** : menu **Couleurs** : **Nuances** (par défaut, une teinte plus foncée pour une plus grande part, en proportion du pourcentage) ou **Une couleur par famille** (8 premières, les autres en gris) ; gardé à la publication.
- **Rectangles proportionnels** : menu **Disposition** : automatique, **en largeur (par lignes)** ou **en longueur (par colonnes)**, du plus grand au plus petit, avec le **nombre de lignes ou de colonnes** (1 à 8 ou automatique) ; même nombre de rectangles par ligne ou colonne, surfaces proportionnelles ; départ à droite en arabe.

### Modifié
- **Rectangles proportionnels** : noms plus petits (9 à 13 px selon la surface, poids moyen), coupés par « … » si besoin, écriture blanche ou bleu nuit selon le fond ; un seul chiffre sur la ligne suivante, au choix du menu **Dans les rectangles** : % du total, pour 1 000 ou pour 10 000 (unité rappelée au-dessus), nombre de noms de famille seulement à partir de 2, sur une ligne à part ; rien dans les rectangles trop petits (infobulle).

## [0.8.77] — 2026-12-17

### Ajouté
- **Graphiques des grandes familles** : option **Noms de famille et %** : nombre de noms de famille de chaque grande famille (colonne « noms » alignée pour les barres, après le nom pour les colonnes, légende pour l’anneau et les secteurs) et part du total après chaque valeur (nombre de personnes si la valeur est déjà un %), en petit et en gris ; exports PNG / SVG compris.
- **Graphique publié** : choix des détails enregistré à la publication ; bouton **Afficher / Masquer les détails** pour le visiteur sur la page publique.

### Modifié
- **Page publique d’un graphique** (`/g/…`) : en-tête réduit (logo et langues), sans les menus de l’application ni le pied de page, comme les liens de partage d’arbre.

## [0.8.76] — 2026-12-17

### Corrigé
- **Arabe** : « لكل 10000 » sans espace dans les titres, le choix de la valeur, l’infobulle des graphiques et l’aide.

## [0.8.75] — 2026-12-17

### Ajouté
- **Population, nettoyage des noms** : le trait d’allongement arabe « ـ » est retiré à l’intérieur des mots (« كمـال » → « كمال ») dans le prénom, le père, le grand-père, le nom de famille, la grande famille et le nom complet ; aperçu (nombre par champ, écritures avant / après), application confirmée, personnes corrigées à la main comprises, règles gardées mises à jour, journal.

### Modifié
- **Import de population** : le « ـ » est retiré automatiquement des noms importés.

## [0.8.74] — 2026-12-17

### Ajouté
- **Publier un graphique des grandes familles** : bouton **📤 Publier ce graphique** ; titre et introduction en fr / en / ar, composition en option, aperçu ; totaux figés, familles et noms de moins de 5 personnes regroupés dans « Autres ».
- **Page publique `/g/…`** sans connexion, en trois langues : graphique, valeurs, composition, source, téléchargement de l’image ; partage Facebook, groupe Facebook, WhatsApp, X, LinkedIn, Telegram, copier le lien, partage du téléphone ; aperçu du lien avec l’image du graphique (1200 × 630).
- **Réactions, commentaires et suggestions** sur la page du graphique (même service que le site public) ; réponse officielle et modération dans Administration → Site public → Commentaires et réactions (filtre **Suggestions**).
- Zone **Graphiques publiés** : vues, réactions, commentaires, suggestions ; ouvrir, copier le lien, mettre à jour, dépublier / republier, supprimer ; actions notées dans le journal.

### Corrigé
- Champ piège des formulaires : plus de décalage hors écran (la page arabe ne s’élargit plus).

## [0.8.73] — 2026-12-17

### Ajouté
- **Population, liste** : filtre **Nom de famille contenant…** (nom arabe sans tenir compte des écritures, nom latin sans majuscules ni accents) et case **mot entier** ; combiné aux autres filtres, gardé dans le navigateur ; la barre des noms les plus fréquents et le choix du nom exact le suivent.

### Modifié
- **Sexe d’après le prénom** : le tableau des règles existantes est replié par défaut (**+ Règles existantes (n)**) ; une recherche de prénom le déplie, la ligne d’ajout reste visible.

## [0.8.72] — 2026-12-17

### Ajouté
- **Statistiques des grandes familles** : **Regrouper par** grande famille ou par nom de famille (graphique, tableau, titre, introduction automatique et exports suivent le choix).
- Carte **Composition des grandes familles du top** : noms de famille de chaque grande famille du classement, personnes et part dans la grande famille, « un seul nom » signalé, **Tout déplier**, **Exporter CSV** ; totaux seulement.

## [0.8.71] — 2026-12-17

### Ajouté
- **Graphiques des grandes familles** : choix du **type** (barres horizontales, colonnes, anneau, secteurs, rectangles proportionnels), du **style** (plat ou **relief** : dégradé et ombre légère, sans perspective) et de la **couleur** (pastilles d’une palette vérifiée pour le daltonisme, ou sélecteur libre) ; anneau et secteurs : une couleur par famille pour les 8 premières, le reste dans « Autres », avec légende.
- **Texte d’introduction** sous le titre, proposé automatiquement et modifiable langue par langue (fr, en, ar), affiché à l’écran et dans les exports PNG / SVG.

### Modifié
- **Graphique** sur toute la largeur, avec une marge au-dessus de la plus grande valeur (la barre du maximum ne touche plus le bord) ; largeur des noms et des valeurs mesurée ; en arabe, le graphique garde son sens de lecture (étiquettes à leur place).

## [0.8.70] — 2026-12-17

### Corrigé
- **Arabe** : la ville de Msaken s’écrit « مساكن » (et non « المكنين », qui est Moknine) dans le périmètre de la population, les titres et exports des statistiques des grandes familles et l’aide.

## [0.8.69] — 2026-12-16

### Ajouté
- **🔗 Lier** sur toutes les lignes pas encore dans un arbre, avec **Chercher une personne de l’arbre** (prénom, père, grand-père, nom de famille pré-remplis ; au moins deux noms ; titres ignorés, noms approchants acceptés) quand rien n’est proposé.

### Modifié
- **Liens population ↔ arbres** : titres ignorés avant le prénom, le père et le grand-père (الحاج, الشيخ, السيد, سي, المرحوم, الفقيه ; El Hadj, Cheikh, Si…), mention « titre ignoré » ; père écrit en texte dans l’arbre (« … بن … ») découpé en père et grand-père ; tolérance élargie (prénom, père, grand-père et nom de famille approchants, au moins un des trois exact, grand-père jamais différent) ; nouveau niveau **≈~ à vérifier** pour deux noms approchants ou plus, jamais coché.

## [0.8.68] — 2026-12-16

### Modifié
- **Filtre Imada** de la population (liste des personnes et « Une imada » des statistiques) : champ dont la liste se réduit à chaque lettre (début du nom d’abord, puis contenu), sans différence d’écriture (ا / أ / إ / آ, ة / ه, ى / ي), avec délégation et nombre de personnes ; nom tapé en entier appliqué aussitôt ; ↑ ↓ Entrée ; ✕ pour retirer.

## [0.8.67] — 2026-12-16

### Ajouté
- **Ajout à un arbre depuis Population** (➕ Ajouter et « même père ») : **➕ Nouvel arbre…** créé avec l’ajout (même nom refusé, nom approchant signalé) ; **nom de famille latin** proposé et modifiable, donné à toutes les personnes créées de la famille ; **père et grand-père** proposés aussi depuis la population (même prénom, même père, même nom de famille : la ligne est ajoutée et liée, pas de doublon), prénom approchant (~) accepté dans l’arbre ; **mère** facultative : épouses du père proposées, recherche par prénom, nom de famille, père, grand-père (écritures et petites erreurs tolérées) dans les arbres et la population, ou création ; inscrite comme mère et comme épouse du père (mariage créé s’il n’existe pas) ; récapitulatif avant confirmation ; l’annulation retire aussi le mariage, la mère créée et l’arbre créé resté vide.
- **➕ Nouvel arbre** vide dans Administration → Arbres : nom arabe, nom latin et identifiant proposés et modifiables, même nom refusé, nom approchant signalé, création notée au journal (« Arbre créé »).

## [0.8.66] — 2026-12-16

### Ajouté
- **Périmètre « Ville de Msaken »** (`pop.scope_imada`) : les 10 imadas de la ville (table `msaken_city` de la source, et non toute la délégation), remplies une fois à partir des lignes du fichier `population_msaken.tsv` (seulement s’il y a exactement 10 imadas de la délégation de Msaken). Statistiques des grandes familles par périmètre (ville de Msaken par défaut, toute la population, une imada) ; **+ Ajouter une imada** (délégation de Msaken hors ville en premier), ✕ pour retirer, **Revenir à la ville de Msaken** ; périmètre indiqué dans le titre et les exports ; filtre **Périmètre** dans la liste des personnes ; changements dans le journal.

### Modifié
- **Filtres Père et Grand-père** : sans différence entre ا / أ / إ / آ (ni ة / ه, ى / ي, voyelles brèves) ; les écritures d’un même nom sont regroupées dans les propositions (affichées avec la plus fréquente).

## [0.8.65] — 2026-12-16

### Ajouté
- **Noms approchants (erreurs de saisie)** pour lier ou ajouter une personne : lettres souvent confondues (ت/ث, د/ذ/ز, س/ص, ض/ظ, ح/ه, ق/ك ; ou/u, ch/sh, i/y), espaces, lettre doublée, et une lettre de différence pour les noms d’au moins 5 lettres (les prénoms courts comme محمد / محمود restent distincts) ; le nom de famille aussi (arbre au nom approchant). Niveau **« ~ approchant »** : deux des trois noms (prénom, père, nom de famille) exacts, le troisième approchant, montré (« prénom approchant »…) ; jamais coché, rangé dans « À trancher ».
- **➕ Ajouter** affiche d’abord les personnes de l’arbre qui sont peut-être la même (✔, ≈ ou ~) avec **🔗 Lier plutôt** ; ajouter quand même demande une confirmation de plus.

## [0.8.64] — 2026-12-16

### Ajouté
- **Filtre Prénom** dans la liste de la population : propositions pendant la saisie (ceux qui commencent par la saisie, puis ceux qui la contiennent), écritures d’un même prénom regroupées (أ/ا, ة/ه, ى/ي…), autres filtres appliqués, gardé avec les filtres ; le « voir » de « Sexe d’après le prénom » utilise ce même champ.
- **➕ Ajouter à l’arbre** sur une ligne pas encore dans un arbre (ni ✔ ni ≈) : arbre du nom de famille proposé, père de l’arbre portant le prénom du père (même grand-père en premier), nouveau père (avec grand-père existant, créé ou aucun) ou **sans père** (racine de l’arbre, nom du père gardé en texte) ; confirmation, annulation immédiate.

## [0.8.63] — 2026-12-16

### Ajouté
- **Population ↔ arbres, sans doublon** : bandeau pour le nom de famille filtré (personnes, **dans l’arbre** avec %, **pas dans l’arbre**, **liens à valider** ✔ / ≈ / ?) ; panneau **Liens à valider** (sûrs cochés, probables et cas à trancher laissés à l’administrateur : plusieurs candidats, même personne pour plusieurs lignes, vivant / décédé, années de décès) ; **🔗 Lier** sur une ligne et **Délier** ; confirmation, lot annulable (`pop.link_batch`, `tree_link_batch_id`), journal de l’arbre (« population-link »). Rien n’est créé ni modifié dans l’arbre ; une personne de l’arbre n’est liée qu’à une ligne (index unique).

### Modifié
- « Ces personnes descendent du même père » ne coche plus les personnes ✔ ou ≈ (peut-être déjà dans l’arbre) et invite à les lier.

## [0.8.62] — 2026-12-16

### Ajouté
- **Arbre → Modifier** : bloc **Père** dans le formulaire (père actuel, ou « aucun : branche rattachée directement au nom de famille ») avec **Choisir dans cet arbre** (recherche limitée à l’arbre, descendants non choisissables) et **Créer le père** ; confirmation avant d’enregistrer.
- **Population** : les filtres, la recherche et la page sont gardés dans le navigateur — au retour de l’arbre, la liste est telle qu’on l’a laissée ; « Effacer les filtres » remet tout à zéro.

### Corrigé
- **Population** : pour une personne ajoutée à un arbre, « Dans l’arbre » et la colonne **Arbre** affichent le vrai nom de l’arbre (même si le nom de famille diffère).

## [0.8.61] — 2026-12-15

### Modifié
- **« Ces personnes descendent du même père »** : bouton affiché seulement quand un **nom de famille** et un père sont filtrés ; le serveur refuse d’associer au même père des personnes de noms de famille différents.

## [0.8.60] — 2026-12-15

### Ajouté
- **Filtres Père et Grand-père** dans la liste des personnes de la population (les plus fréquents d’abord, liste qui se resserre à chaque lettre).
- **« Ces personnes descendent du même père »** (quand un père est filtré) : les personnes cochées (50 au plus) sont ajoutées à l’arbre choisi (proposé d’après le nom de famille) comme enfants d’un père déjà présent dans cet arbre ou créé pour l’occasion (avec son propre père, existant, créé ou aucun) ; confirmation avant d’écrire ; sans date de décès, « vivant : inconnu » (caché des membres jusqu’à la décision de l’administrateur) ; lot `tree.import_batch` (format `population`), journal des modifications, **annulation** de l’ajout. Le lien est gardé dans la population (`tree_person_id`, `tree_father_id`, ajout seul).
- **Colonne et filtre « Dans l’arbre : oui / non »**, avec lien vers la fiche de la personne dans l’arbre.

## [0.8.59] — 2026-12-15

### Ajouté
- **Filtre « Grande famille ≠ nom de famille »** (et « = nom de famille ») dans la liste des personnes de la population : retrouver les personnes déjà rattachées à une autre grande famille, ou celles encore à préciser.

## [0.8.58] — 2026-12-15

### Ajouté
- **Remplacer un début de nom de famille** (Administration → Population) : « commence par … → remplacer par … » (par exemple « ابن علي » → « بن علي »), en mot entier par défaut ; aperçu (personnes, noms, noms qui rejoignent un nom existant, exemples avant → après), remplacement confirmé par l’administrateur ; le latin et la grande famille suivent, les noms corrigés à la main ne sont pas touchés. Règle retenue (table `pop.family_prefix`, ajout seul), réappliquée après chaque import.

## [0.8.57] — 2026-12-15

### Ajouté
- **Statistiques des grandes familles** (Administration → Population) : les 10, 20, 30 ou 50 grandes familles les plus nombreuses, sur toute la liste ou une imada ; valeur en nombre de personnes, en **% du total** ou **pour 10 000** (arrondis à un chiffre après la virgule) ; tableau (noms de famille regroupés, autres grandes familles, total) et **graphique en barres horizontales classées** (noms en arabe ou en latin, infobulle au survol) ; **export PNG et SVG** avec titre, logo et date. Comptages seulement, aucune personne affichée.

## [0.8.56] — 2026-12-15

### Ajouté
- **Administration → Population** : import d’une liste de population (fichier TSV en UTF-8, envoyé par paquets de 2 000 lignes) dans un schéma séparé `pop` (tables `pop.person`, `pop.import_batch`, ajout seul) ; aucune personne n’entre dans un arbre ; visible des administrateurs seulement. L’identifiant de la source évite les doublons : un réimport met les lignes à jour, sauf les personnes modifiées à la main ; un sexe vide n’efface pas un sexe connu. Octets nuls des champs vides et formes de présentation arabes (noms extraits de PDF) normalisés.
- **Zones pliables** (import, population, remettre en arabe, sexe d’après le prénom : pliées ; personnes : dépliée) ; statistiques par lieu et noms de famille les plus fréquents ; liste paginée avec recherche insensible aux façons d’écrire (colonne de recherche précalculée), filtres imada, sexe, écriture, arbre, et colonnes décès et arbre cachées par défaut (cases « Afficher le décès », « Afficher l’arbre »), et **sélecteur de nom de famille** qui se resserre à chaque lettre ; colonne id affichable ou non.
- **Modification d’une personne** (✎), noms arabes et latins ; colonnes latines (prénom, père, grand-père, nom) ; **Translittérer en latin** des seuls noms écrits en arabe (règles, arbres, dictionnaire, puis lettre par lettre) ; noms écrits en latin signalés **à remettre en arabe**, avec propositions tirées des dictionnaires ; **règles retenues** arabe ↔ latin (`pop.name_rule`).
- **Colonne Arbre** : arbre du nom de famille puis personne par la chaîne prénom → père → grand-père (✔ trouvée, ≈ probable, 🌳 arbre du nom), en lecture seule.
- **Sexe d’après le prénom** : règles apprises des personnes dont le sexe est connu (liste et arbres, au moins 3 cas, sans ambiguïté) ou posées à la main (`pop.gender_rule`), appliquées sur clic ; après un sexe corrigé, proposition pour le même prénom. **Correction d’un nom de famille** proposée pour la même orthographe exacte, corrections retenues (`pop.family_fix`).
- **Grande famille** (petite tribu, colonne `clan` / `clan_lat`, table `pop.clan_rule`, ajout seul) : absente du fichier importé, remplie après chaque import par le nom de famille ou par la règle retenue ; suit le nom de famille tant qu’elle lui est égale (modification, correction d’orthographe) ; jamais remplacée une fois réglée à la main. Zone **Grandes familles** : propositions (nom de famille contenant un autre nom de la liste, en arabe ou en latin), application une à une ou toutes, règles retenues, grandes familles regroupant plusieurs noms ; filtre et sélecteur ; après un réglage à la main, proposition pour les autres personnes du même nom.
- **Tri par colonne** : clic sur l’en-tête (id, nom complet, prénom, père, grand-père, nom de famille, grande famille, imada, sexe, décès) : ▲ puis ▼ puis ordre de la source ; noms comparés comme dans la recherche, valeurs vides à la fin, égalités par prénom puis père ; tri mémorisé dans le navigateur (remplace la liste « Tri »).
- **Prénoms sans sexe** (zone Sexe d’après le prénom) : prénoms des personnes sans sexe regroupés par écriture, les plus fréquents d’abord, avec les sexes déjà connus (liste et arbres) et la règle retenue ; **Homme / Femme** pour un prénom ou pour une sélection (mise à jour globale), règle prénom → sexe retenue sur demande ; « voir » filtre la liste des personnes sur ce prénom.
- Aide : nouvelle rubrique « Administration — population » (fr, en, ar).

## [0.8.55] — 2026-12-15

### Ajouté
- **Dernier arbre mémorisé** : la page Arbre généalogique ouverte sans arbre précisé rouvre le dernier arbre choisi dans ce navigateur (un lien `?f=` garde la priorité et devient le dernier choisi) ; **Réinitialiser** l’oublie.
- **Arbres favoris** : étoile ☆ / ★ à côté de la liste des arbres ; favoris enregistrés dans le compte (table `tree.favorite`, ajout seul ; `PUT /api/tree/favorites/:slug`), placés en tête de la liste (groupe « ★ Favoris ») ; le premier s’ouvre quand aucun arbre n’est mémorisé dans le navigateur. Seuls les arbres accessibles au compte ; un arbre supprimé en sort.

## [0.8.54] — 2026-12-15

### Modifié
- **Éventail** : la personne sélectionnée dans une autre vue (Arbre, Liste, Poster…) devient le centre de l’Éventail à son ouverture ; sans sélection (ou personne absente de l’Éventail), le dernier centre mémorisé est repris. Une personne sans descendant affiché est aussi centrée, avec « Aucun descendant affiché ». Une ancienne demande de recentrage n’est plus rejouée à l’ouverture.

## [0.8.53] — 2026-12-15

### Ajouté
- Création d’un **enfant** (+ Enfant, + Frère / sœur, enfant d’un époux venu d’ailleurs) : champs **Nom de famille** (arabe et latin) préremplis avec le nom du père, ou à défaut celui de l’arbre ; modifiables, enregistrés sur la nouvelle fiche.
- Création d’un **père** : nom de famille de l’enfant (ou de l’arbre) proposé ; création d’une **mère** : champs vides (autre famille ; ils reprenaient à tort le nom de l’enfant).

## [0.8.52] — 2026-12-15

### Ajouté
- **Filles mariées dans le même arbre** (cousin paternel de tout degré, ou autre homme de l’arbre) : avec « Descendance par les filles », leurs enfants et toute leur descendance s’affichent aussi sous elles, avec + / −, dans les vues Arbre, Liste, Éventail et Poster ; ce sont les mêmes personnes (trait en pointillés, signe **↪** « aussi affiché sous son père »), leur place principale reste sous leur père ; la Galaxie 3D relie l’enfant à sa mère sans le dupliquer. Compteurs de la case de la mère incluant ces enfants ; totaux de l’Éventail et du Poster comptant chaque personne une fois ; recherche et liens ouvrent la place principale ; « Tout déplier » de la Liste ouvre aussi ces mères.

## [0.8.51] — 2026-12-15

### Ajouté
- **Descendance par les filles** dans les vues Arbre, Éventail, Poster, Galaxie 3D et Liste (case commune, cochée par défaut, mémorisée et gardée dans les vues enregistrées) : toute la descendance est affichable, par les fils comme par les filles et quel que soit le nom de famille (enfants d’une fille, leurs enfants… sans limite de génération), avec pli / dépli. Chaque personne une seule fois : sous son père s’il fait partie de la descendance, sinon sous sa mère. Personnes d’une autre lignée : case en pointillés et nom de famille ; compteurs de descendants les incluant ; la recherche ou un lien vers l’une d’elles ouvre le chemin. Décochée : la lignée par les pères seulement. Remplace la case « Descendants des filles » de l’Éventail.
- Serveur : un arbre charge toute la descendance des femmes de l’arbre (fils et filles, avec leurs conjoints, plafond de sécurité) ; un membre ou un lien public ne voit pas les noms des descendants qui ne sont que dans des arbres auxquels il n’a pas accès (« Personne masquée »).

## [0.8.50] — 2026-12-15

### Ajouté
- **Nom de famille transmis** : quand l’administrateur ajoute ou change le nom de famille d’un homme (**Modifier**), il passe à ses enfants (fils et filles) puis aux enfants de ses fils, génération par génération, tant qu’une fiche n’a pas son propre nom ; le formulaire montre avant l’enregistrement le nombre de fiches concernées ; option **Mettre aussi à jour le nom de famille des enfants qui en ont déjà un** (décochée par défaut). Le nom d’une femme n’est pas transmis. Chaque fiche modifiée le garde dans son Historique (`inheritedFrom`).
- **Arbre du nom de famille** : la case **Ajouter à l’arbre « … »** est aussi proposée pour une personne déjà dans un arbre dont le nom de famille change ; la personne et ceux qui reçoivent le nom entrent dans l’arbre de ce nom (créé s’il n’existe pas) et restent dans leurs autres arbres.
- **Conjoints dans le formulaire Modifier** : section **Épouse(s)** / **Époux** (liste, modification du mariage) et **+ Épouse** / **+ Époux** (nouvelle personne ou existante) sans perdre la saisie en cours.

## [0.8.49] — 2026-12-15

### Modifié
- Vue **Arbre** : le groupe **غير مرتبطين / Non rattachés (n)** (personnes seules dans l’arbre) se replie et se déplie avec **+ / −**, comme les descendants d’une personne, ou par un clic sur sa case. **Replié par défaut** ; l’état est mémorisé avec les autres branches ouvertes ; **Replier** le referme ; il s’ouvre tout seul quand on choisit une de ces personnes (recherche, pastille « n non rattaché(s) », lien).

## [0.8.48] — 2026-12-15

### Ajouté
- **Père et mère de toute personne d’un arbre** (administrateur) : sur la fiche, **+ Père** / **Père…** et **+ Mère** / **Mère…** ajoutent ou changent le parent, choisi parmi les personnes existantes (cet arbre, tous les arbres, hors arbre) ou créé ; **Retirer le père** / **Retirer la mère** aussi pour les personnes de l’arbre. Le formulaire remplace l’ancien « Changer le père » (limité à l’arbre) et « Choisir la mère » (limité aux épouses du père, désormais proposées en un clic).
- Un père nouveau, ou venu d’ailleurs, **entre dans l’arbre** de son enfant et en devient la **racine** (rattachée directement au nom de famille) ; l’enfant passe sous lui avec toute sa descendance, et l’on peut remonter génération par génération. Un père déjà dans un autre arbre y amène aussi l’enfant (règle existante). Pas de boucle, homme seulement.
- La mère peut être n’importe quelle femme ; elle devient l’épouse du père si ce n’est pas déjà le cas ; une mère créée n’entre dans aucun arbre.
- Historique : « Parent changé » (ancien parent conservé dans le journal) en plus de « Parent ajouté » / « Parent retiré ». Page Parenté : boutons **Père…** / **Mère…** pour l’administrateur (ouvrent la fiche dans l’arbre avec le formulaire, `&edit=father|mother`).

## [0.8.47] — 2026-12-15

### Ajouté
- **Parenté d’une personne** (🔗 Parenté sur la page « Personnes », `/persons/:id`) : parents, grands-parents, arrière-grands-parents, frères et sœurs (demi par le père ou par la mère quand les deux parents sont connus), enfants, oncles et tantes, neveux et nièces, cousins par degré jusqu’au degré choisi (6 au plus). Numérotation courante : 1er degré = cousins germains, 2e degré = mêmes arrière-grands-parents… Chaque cousin : côté (paternel / maternel) et lignée (👨 paternelle — même ADN-Y attendu entre deux hommes —, 👩 maternelle, 🔀 mixte) ; filtres par côté et lignée paternelle.
- **Parenté entre deux personnes** (`/persons/relation`) : choix des deux personnes par recherche, ancêtres communs les plus proches, relation nommée (« cousine du 5e degré », « tante paternelle », « décalé d’une génération »…), côté et lignée, les deux branches jusqu’à l’ancêtre commun ; à défaut, lien par alliance (époux, épouse, parent du conjoint).
- Calcul côté serveur (`server/tree/kinship.js`, `/api/tree/kin/:id`, `/api/tree/kin/:a/:b`) ; un membre ne voit que les personnes des arbres auxquels il a accès (et les personnes hors arbre reliées à eux, comme dans l’arbre) : les autres ne sont jamais nommées.

## [0.8.46] — 2026-12-15

### Ajouté
- **Page « Personnes »** (menu de l’application) : toutes les personnes que l’on peut voir — l’administrateur toute la base, y compris les personnes hors arbre ; un membre les personnes des arbres auxquels il a accès, sans les personnes masquées. 50 par page, filtre par arbre (et « Hors arbre » pour l’administrateur), recherche par chaîne de noms (« Ali ben Mohamed », arabe ou latin). Chaque ligne : prénom et nom (latin et arabe), années, père et mère (en lien quand ils sont reliés, sinon le nom écrit sur la fiche), arbres ; un clic ouvre la personne dans l’arbre. Recherche, filtre et page dans l’adresse.
- **Personnes hors arbre** (administration) : père et mère de chaque personne, et **rattachements possibles** trouvés dans les arbres du même nom de famille (le nom de l’arbre compte quand la fiche n’en a pas) : « Même personne ? » (même prénom et même prénom du père) et « Son père ? » (prénom = celui du père écrit sur la fiche). Simples pistes : rien n’est relié automatiquement.

## [0.8.45] — 2026-12-14

### Ajouté
- **Aperçu des liens SmartDNA sur les réseaux sociaux** (Facebook, WhatsApp, LinkedIn, X) : la page servie porte les balises Open Graph / Twitter, avec une image SmartDNA (`web/public/og/smartdna.jpg`, modèle `docs/brand/og-card.html`). Un lien partagé **public** d’arbre Y-SNP, de carte ou d’arbre généalogique est décrit (nom du partage, arbre, qui l’a partagé et quand) ; un lien privé, révoqué ou inconnu n’a que l’aperçu général. Langue de l’aperçu : `?lang=en|ar|zh` (français sinon).
- **Partager dans le groupe Facebook** sur le site public : adresse du groupe dans Administration → Site public → Commentaires et réactions ; le bouton (à côté de Facebook) copie le lien de la page et ouvre le groupe. Champ vide : pas de bouton.

## [0.8.44] — 2026-12-14

### Modifié
- **Lien partagé d’un arbre Y-SNP** : les onglets de vue (Liste, Arbre, Chronogramme, Chemin de lignée) sont dans la barre du partage elle-même, à côté du titre, avec les boutons d’export et « Suggérer un changement » en dessous ; sur téléphone, sur une seconde ligne de la barre (à faire glisser). Une ligne de moins au-dessus de l’arbre, et le dessin occupe la hauteur de l’écran.

### Ajouté
- **Vues Circulaire et Éventail dans les liens partagés** d’un arbre Y-SNP (zoom, export PNG / SVG de la barre).

## [0.8.43] — 2026-12-14

### Corrigé
- **Haplotypes STR** (ordinateur) : avec un tableau long, la rangée des boutons d’origine (Toutes, Test SNP, Déclaré, Prédit, À classer) était écrasée en une fine barre ; seule la zone du tableau (qui défile) se réduit désormais.

## [0.8.42] — 2026-12-14

### Ajouté
- **Haplotypes STR** (bouton 🧬 de la barre de l’arbre Y-SNP, administrateur et contributeurs) : tous les kits de l’arbre qui ont des valeurs STR, une ligne par kit — identifiant, haplogroupe et son origine (test SNP, déclaré, prédit à partir des STR avec score, à classer avec l’haplogroupe du fichier), nombre de marqueurs et panel complet (Y-12 à Y-111), valeurs avec écarts à la valeur modale. Filtres par origine (avec les nombres), branche avec ou sans sous-branches, minimum de marqueurs, lien à une personne, recherche ; 50 kits par page. **Export du jeu d’apprentissage** (CSV, administrateur) pour la future prédiction de l’haplogroupe à partir des STR : identifiant, haplogroupe, origine, score, marqueurs, panel et valeurs, sans nom, code de kit ni lieu ; noté dans le journal.
- **Lien facultatif entre un haplotype et une personne d’un arbre généalogique** depuis cet écran (administrateur) : rechercher et relier, ouvrir la fiche de la personne dans son arbre, délier.

## [0.8.41] — 2026-12-14

### Ajouté
- **Tableau de bord — Visites par pays sur une période** : 30 jours, mois, année ou plage de dates ; barres classées (12 premiers pays, puis « Autres » et « Inconnu »), bulle au survol (visites, part, adresses IP), clic sur un pays = liste des visites filtrée sur ce pays et cette période, affichage en tableau.
- **Tableau de bord — liste des visites** : 50 visites par page (les plus récentes d’abord, pages précédente / suivante / première / dernière), recherche par dates (du … au …), pays (ou inconnu), partie d’une adresse IP, page ou membre (nom, e-mail).

## [0.8.40] — 2026-12-14

### Ajouté
- **Import d’une liste de personnes** (Administration → Arbres → Importer une liste de personnes) : fichier CSV (séparateur ; , ou tabulation, UTF-8 ou ancien encodage Windows arabe) ou JSON, 5 000 lignes au plus. Chaque colonne reçoit un sens (prénom, prénom du père, du grand-père, nom de famille, sexe, années de naissance et de décès, ville / village, notes, autre gardé dans les notes, ignorer), deviné d’après son titre ; seul le prénom est obligatoire, l’arabe et le latin sont séparés selon l’écriture. **Vérifier** montre sans rien enregistrer les erreurs, les personnes déjà présentes (même prénom, même père, même nom) et les doublons du fichier, et les villes trouvées dans la Bibliothèque. Les personnes importées (statut « inconnu », masquées aux membres) n’entrent dans aucun arbre : elles apparaissent dans « Personnes hors arbre ». Chaque import est listé et peut être annulé (ses personnes encore hors arbre, sans conjoint ni enfant et non modifiées sont supprimées).
- **Personnes hors arbre** : filtre par import, ville / village et filiation affichés, formulaire **✎ Modifier** (prénoms, filiation, nom de famille, sexe, années, ville de la Bibliothèque ou telle qu’écrite, notes) avant de rejoindre ou de créer un arbre.

### Modifié
- Une personne peut n’avoir qu’un prénom en lettres latines (listes importées) ; il faut toujours un prénom, arabe ou latin.

## [0.8.39] — 2026-12-14

### Ajouté
- **Ville / village et tribu de chaque arbre généalogique** (Administration → Arbres, colonnes et formulaire ✎) : un même nom de famille peut appartenir à des familles sans parenté de deux villes, ou de deux tribus (ksar, ‘arch…) de la même ville. Le lieu et la tribu sont choisis dans la Bibliothèque (une entrée manquante s’ajoute sur place) ; un autre arbre de même nom, même lieu et même tribu est signalé avant l’enregistrement. Ils s’affichent sous le titre de l’arbre (lien vers leur fiche), dans la liste des arbres et dans le choix de l’arbre à l’inscription. Arbres existants laissés vides : à remplir par l’administrateur.
- **Haplogroupes Y-ADN d’une tribu** (Bibliothèque → Tribus) : une ou plusieurs branches des arbres Y-SNP, ajoutées ou retirées par l’administrateur, avec un lien qui ouvre l’arbre Y-SNP sur la branche ; la fiche de la branche liste ses tribus. Les fiches d’une tribu et d’un lieu listent aussi leurs arbres généalogiques.
- **Récits** : lien vers un ou plusieurs **pays** (drapeau, nom dans la langue du lecteur, filtre « Pays » de la liste des récits) et recherche d’un **haplogroupe** dans l’éditeur, en plus des tribus, lieux et personnes ; l’administrateur peut aussi ajouter une tribu manquante depuis l’éditeur.

## [0.8.38] — 2026-12-14

### Corrigé
- Page restée ouverte pendant une mise en ligne : une vue de l’arbre (Arbre, Éventail, carte…) demandait un fichier de l’ancienne version et affichait « Cette vue n’a pas pu s’afficher sur cet appareil (Failed to fetch dynamically imported module…) ». La page se recharge maintenant d’elle-même une fois ; si le fichier manque encore, un message « Une nouvelle version de SmartDNA est en ligne » propose « Recharger la page ». Le serveur répond 404 pour un fichier d’une ancienne version (et non plus la page HTML) et la page principale n’est plus gardée en cache.

## [0.8.37] — 2026-12-14

### Ajouté
- **Administration → Messages du site** (nouvel onglet, compteur des nouveaux messages, notification dans la cloche, alerte par e-mail réglable) : messages envoyés depuis le site public avec l’adresse e-mail du visiteur (consentement obligatoire) : Question, Suggestion de sujet, Correction, Lieu ou village manquant, Histoire de famille ; filtres par état et par type, recherche.
- Réponse **par e-mail** dans la langue du visiteur (français, anglais, arabe ; anglais pour le chinois et le turc), avec son message cité et un lien vers la page ; ou **Ouvrir dans ma messagerie** si l’envoi n’est pas configuré ; note interne, classer, indésirable, bloquer l’adresse, effacer l’adresse, supprimer.
- **FAQ** : question et réponse reformulées sans détail personnel, publiées dans une langue ou toutes (API publique `GET /api/social/faq`).
- **Recherches sans résultat** du site, comptées sans rien garder sur le visiteur (texte, langue, nombre de fois ; adresses e-mail, numéros de téléphone et liens ignorés), pour savoir quels articles écrire.
- API publique `POST /api/social/inquiry` (champ piège, 3 messages par 10 minutes et 10 par jour par connexion, adresses bloquées refusées) et `POST /api/social/search-miss` ; le formulaire du site viendra avec l’assistant du site public.
- Conservation : adresses et noms des visiteurs effacés au bout de 12 mois (le message reste), indésirables supprimés au bout de 30 jours, recherches sans résultat 12 mois après la dernière fois.

## [0.8.36] — 2026-12-14

### Ajouté
- Administration → E-mail : **guide pas à pas** de la mise en place du relais Google, ouvert d’office tant que le relais n’est pas en place (bouton « 📘 Guide pas à pas » dans la carte Google et dans la colonne d’aide). On y trouve : « Où en êtes-vous ? » (secret, adresse, vérification, transport choisi, test), avec l’étape suivante encadrée ; ce qu’il faut avant de commencer ; 7 étapes détaillées, avec chaque clic dans SmartDNA et dans Apps Script (autorisation « application non vérifiée », déploiement en application Web, adresse /exec) ; pourquoi « Tout le monde » ; nouveau secret ou nouveau script ; 6 problèmes fréquents et leur solution.

## [0.8.35] — 2026-12-14

### Ajouté
- Administration → E-mail : **relais Google (Apps Script)**, le plus simple : un petit script placé dans le compte Google de l’administrateur envoie les e-mails avec son Gmail (MailApp) ; SmartDNA l’appelle en HTTPS avec un secret (autorisé par Render gratuit). Secret créé dans SmartDNA (chiffré en base), script prêt à copier avec le secret déjà rempli, adresse de l’application Web, « Vérifier le relais » (compte d’envoi, envois du jour, quota Google restant), test, plafond de 90 e-mails par jour dans le script ; mise en place guidée en 5 étapes.
- Messages clairs quand le relais refuse le secret (script à recoller), quand l’adresse n’est pas celle d’une application Web ou quand le quota du jour est atteint.

### Modifié
- Le relais Google devient le premier choix proposé ; Brevo, Gmail (API) et SMTP restent disponibles comme transport principal ou de secours.

## [0.8.34] — 2026-12-14

### Ajouté
- Administration → E-mail : envoi par **Brevo** (API en HTTPS, autorisée par Render gratuit, 300 e-mails par jour gratuits), **Gmail** (avancé) ou **SMTP** (pour un autre hébergeur) ; transport principal et **secours** ; « Vérifier la clé et l’expéditeur » (clé acceptée, expéditeur confirmé, IP bloquée par Brevo expliquée) ; test par transport ; journal des derniers envois (sans contenu ni adresse, vidé au bout de 90 jours) ; mise en place guidée de Brevo.
- Bandeau en haut de l’Administration tant qu’aucun e-mail ne peut partir ; onglet « E-mail (en pause) » renommé « E-mail ».

### Modifié
- Toutes les e-mails de la plateforme (invitations, mots de passe, inscriptions, alertes de questions) passent par le transport choisi ; Gmail reste utilisable.

## [0.8.33] — 2026-12-14

### Ajouté
- Bibliothèque → Lieux : filtre **Source** (importés de GeoNames / ajoutés à la main) ; quand une recherche ne trouve pas le village, **＋ Ajouter « … »** ouvre le formulaire avec le nom déjà rempli (arabe ou latin) et le pays choisi (administrateur).
- Formulaire d’un lieu : les lieux de la Bibliothèque à moins de 5 km des coordonnées tapées sont rappelés, pour éviter un doublon écrit autrement.
- Recherche de lieu des autres formulaires (membre Y-SNP, récit, article) : **＋ Ajouter « … » à la Bibliothèque** crée le lieu et le choisit sans quitter le formulaire, ou choisit un lieu proche déjà présent (administrateur).

## [0.8.32] — 2026-12-13

### Corrigé
- Barre du haut sur téléphone : le badge de l’utilisateur ne sort plus de l’écran (Android 320–412 px). Sous 480 px le logo reste seul et les marges sont réduites ; les panneaux du badge et des notifications occupent la largeur de l’écran sans dépasser ; pour un membre connecté, les liens du menu passent dans le panneau du badge sous 1100 px ; la barre peut être plus large que le contenu sur grand écran (« SmartDNA » n’est plus coupé).

## [0.8.31] — 2026-12-13

### Corrigé
- Arbre généalogique : les personnes sans aucun lien dans un arbre (ni père, ni enfant, ni conjoint) ne sont plus masquées quand il y en a plusieurs ; toutes les vues (Arbre, Site public, Éventail, Poster, Liste) les montrent dans un groupe « Non rattachés (n) ».

### Ajouté
- Pastille « n non rattaché(s) » dans la barre de l’arbre : liste de ces personnes, un clic ouvre leur fiche pour les rattacher.
- Administration → Arbres : colonne « Non rattachées » (nombre de personnes seules par arbre).

## [0.8.30] — 2026-12-13

### Ajouté
- Administration → Arbres : identifiant d’un arbre (adresse `?f=…`) modifiable avec ✎ ; vues enregistrées, liens de partage, liens d’histoires, demandes d’inscription et journal suivent, et l’ancien identifiant reste valable (table `tree.family_alias`, la page passe au nouveau nom avec l’affichage retenu).
- Suppression d’un arbre sans supprimer ses personnes : bilan affiché (personnes, accès des membres, vues, liens de partage, propositions, liens d’histoires), confirmation en retapant l’identifiant ; les personnes de nul autre arbre passent dans « Personnes hors arbre ».
- Fiche d’une personne → « Arbres… » : la retirer d’un arbre, l’ajouter à un autre ou l’y déplacer, avec ou sans ses descendants (et leurs conjoints) ; type « Arbres » dans le journal.

### Corrigé
- Listes déroulantes (dont celle des arbres) : options lisibles, texte clair sur fond sombre, sur toutes les pages.

## [0.8.29] — 2026-12-13

### Ajouté
- Vues enregistrées : les changements d’une de ses vues ouvertes sont enregistrés automatiquement (quelques secondes après le dernier changement, et à la fermeture) ; choix « Même version | Nouvelle version » sur le bandeau ★ : « Nouvelle version » crée au premier changement « nom v2 » (v3, v4…), la vue d’origine restant intacte ; « Enregistrer une copie » sur la vue d’un autre membre ; « Enregistrer sous un autre nom » propose « nom v2 ».

## [0.8.28] — 2026-12-13

### Ajouté
- Arbre : un époux ou une épouse ajouté(e) avec un nom de famille entre dans l’arbre de ce nom (case « Ajouter à l’arbre « … » (créé s’il n’existe pas) », cochée par défaut, aussi dans « Modifier » pour une personne hors arbre).
- Recherche « Cet arbre | Tous les arbres » dans la barre de l’arbre (arbres visibles par l’utilisateur, personnes masquées exclues ; un clic ouvre l’arbre de la personne) et dans « Personne existante » ; chaque résultat indique son arbre.
- Administration → Arbres → **Personnes hors arbre** : liste avec lien (épouse, mère, père de …), date et auteur de création ; regroupement par nom de famille, « Rejoindre l’arbre » / « Créer l’arbre et y ajouter » pour le groupe ou une personne, « Autre arbre… », nom de famille à écrire sur place ; nom de famille (arabe et latin) de chaque arbre modifiable.

## [0.8.27] — 2026-12-13

### Ajouté
- Module Y-SNP en **chinois** (中) : page de l’arbre Y-SNP et ses liens partagés seulement (onglets, outils, fiches, légendes, messages, cartouche des exports ; noms de SNP inchangés). Ailleurs l’application revient à la langue habituelle, le chinois revient à l’arbre ; jamais enregistré comme langue du compte ; lien direct avec `?lang=zh` ; aide en anglais. `npm run i18n:check` contrôle le chinois sur les fichiers de l’arbre Y-SNP.

## [0.8.26] — 2026-12-13

### Ajouté
- Module Y-SNP, vue **Éventail** : sous-branches de la branche du centre en anneaux (6 niveaux, taille = nombre de sous-branches), clic pour changer de centre, centre gardé (changement de vue, rechargement), zoom − / 100 % / +, rotation ⟲ / ⟳, taille des noms A− / A+, export PNG / SVG avec cartouche, légende des couleurs (au premier niveau qui se divise vraiment) et total.

## [0.8.25] — 2026-12-13

### Ajouté
- Exports PNG / SVG (arbre généalogique : Arbre, Éventail, Poster, liens partagés ; arbre Y-SNP : Arbre, Chronogramme, Phylogramme, Circulaire, liens partagés) : cartouche dans la langue de l’interface — titre « Arbre généalogique de … » / « Arbre Y-SNP de … », légende de la vue (et total de l’éventail), logo et « Généré par SmartDNA · Kamel El Gazzah », date de création.

### Corrigé
- Arbre, vue **Éventail** : noms du centre un peu plus petits et jamais tronqués par « … » ; un nom trop long pour le cercle passe sur deux lignes (prénom, puis nom de famille), sinon sa police est réduite.

## [0.8.24] — 2026-12-13

### Ajouté
- Arbre, vue **Éventail** : rotation ⟲ / ⟳ (pas de 30°, noms toujours lisibles, mémorisée, remise à zéro par « 100 % ») ; taille des noms A− / A+ (plus petits = plus de noms affichés, mémorisée, reprise dans l’export) ; au centre, nom de famille de l’homme (celui de l’arbre s’il n’est pas renseigné) et de ses épouses, sans symbole ∞ ; nombre de descendants retiré du centre (il reste sous l’éventail).

### Corrigé
- Fiche d’une personne → **Modifier** : les champs « Nom de famille » (arabe, latin) apparaissent, pré-remplis, et sont enregistrés.

## [0.8.23] — 2026-12-13

### Ajouté
- Arbre, vue **Éventail** : le cercle central affiche la personne (doré) et, en dessous, chacune de ses épouses à la même taille (turquoise), plus petit s’il y a 3 lignes ou plus ; homme au centre avec des enfants de plusieurs femmes : ligne **Épouses** à cases à cocher (nombre d’enfants de chacune) pour n’afficher que la descendance des épouses choisies (au moins une cochée, mère connue seulement par son nom regroupée par nom, « Mère non renseignée »), conservée quand une option change, remise à « toutes » quand le centre change.

## [0.8.22] — 2026-12-13

### Ajouté
- Arbre, vue **Éventail** : zoom (molette, pincement, boutons − / 100 % / +) et déplacement à la souris, conservés quand une option change ; **Exporter PNG** et **Exporter SVG (impression)** de l’éventail entier tel qu’il est affiché (fichier `eventail-<arbre>-<centre>`).

### Corrigé
- Éventail : le centre mémorisé (v0.8.21) l’est bien par arbre (la clé ne distinguait pas les arbres).

## [0.8.21] — 2026-12-13

### Corrigé
- Arbre, vue **Éventail** : le centre choisi est conservé quand on coche « Descendants des filles », change d’écriture ou de langue, passe à une autre vue puis revient, ou recharge la page (mémorisé par arbre pour la session) ; si la personne au centre disparaît, l’éventail se centre sur son plus proche ancêtre encore affiché.

## [0.8.20] — 2026-12-13

### Ajouté
- Site public : **questions des visiteurs** — bouton **❓ Une question ?** en haut de chaque page (accueil compris), formulaire Commentaire | Question, badges *Question*, *En attente de réponse*, *Répondu*, **réponse officielle** « Réponse de Kamel El Gazzah » sous la question ; e-mail aux administrateurs à chaque nouvelle question. Colonnes ajoutées `site.comment.kind`, `answer`, `answered_by`, `answered_at`.
- Administration → Site public → Commentaires et réactions : filtres **Questions** et **Questions sans réponse**, compteur ❓, **Répondre officiellement** (modifier, retirer), réglages *Questions des visiteurs* et nom affiché sur les réponses.

### Modifié
- `/api/social` renvoie les 500 commentaires les plus récents d’une page (le site les pagine par 10, les plus récents d’abord).

## [0.8.19] — 2026-12-13

### Ajouté
- Site public : **commentaires** sans modération préalable (fil commun aux 5 langues, réponses sur un niveau, nom libre), **réactions** 👍 ❤️ 😮 😂 👏 🧬 sur la page et sur chaque commentaire, **signalements** (masqué automatiquement après N signalements), protections (champ piège, 5 commentaires / 10 min, 2 liens au plus, adresses bloquées ; empreinte chiffrée de l’adresse, jamais l’adresse). API publique `/api/social`.
- Administration → Site public → **Commentaires et réactions** : activer / désactiver commentaires, réactions et partage, choix des emojis, seuil de signalements ; liste filtrable, masquer, afficher, supprimer, bloquer / débloquer l’adresse.

## [0.8.18] — 2026-12-13

### Ajouté
- Administration → Site public → **Connexion du site à SmartDNA** : adresse de l’API utilisée par le site public, publiée dans `site-config.json` du site (un commit) ; autres sites autorisés à appeler l’API (en plus de `CORS_ORIGINS`). Un changement d’hébergeur ne demande plus de modifier le site.
- API publique `GET /api/visits/count?page=…` : nombre de vues d’une page du site public (toutes ses langues), affiché sous le nom du site.

## [0.8.17] — 2026-12-10

### Corrigé
- Vue « Éventail » (descendants des filles) : quand le mari d’une femme est dans l’arbre (autre branche), leurs enfants et petits-enfants s’affichent aussi dans la branche de la grand-mère ; la branche du grand-père est inchangée.

## [0.8.16] — 2026-12-10

### Ajouté
- Vue « Éventail » : nom de l’épouse (ou des épouses) de la personne au centre ; case « Descendants des filles » (afficher / cacher) ; nombre total de descendants affiché en bas.

## [0.8.15] — 2026-12-10

### Corrigé
- Vue « Arbre » : l’enfant d’une femme de l’arbre (mari hors arbre) affiche le nombre de ses descendants et le bouton +/− ; ses enfants s’affichent au clic, comme pour un petit-fils paternel.

## [0.8.14] — 2026-12-10

### Corrigé
- Vue « Arbre » : une personne hors arbre affichée sous sa grand-mère (enfant d’une femme de l’arbre) reste dépliée après un ajout ou un rechargement ; son enfant ne disparaît plus. Centrer sur une telle personne déplie ses parents.

## [0.8.13] — 2026-12-10

### Corrigé
- Arbre généalogique : les enfants d’une femme de l’arbre dont le mari n’appartient à aucun arbre gardent leur propre lignée (épouses, enfants, petits-enfants…) ; l’épouse et les enfants ajoutés à un tel enfant ne disparaissent plus.

## [0.8.12] — 2026-12-09

### Ajouté
- **Menu « Carte » (V0.8.12)** — lien **Carte** dans l’en-tête et le menu du badge (comptes ayant accès à un arbre Y-SNP) : page `/map` (choix de l’arbre s’il y en a plusieurs) puis `/map/<arbre>?branche=<haplogroupe>`. Recherche de l’haplogroupe par nom de branche ou de SNP, **Inclure les sous-branches**, branche parente, racine, haplogroupe gardé dans l’adresse, **Partager** (ouvre la vue Carte de la page Y-SNP sur cette branche), lien vers l’arbre. **Membres sans position** listés sous la carte.
- **Ajouter une personne en cliquant sur la carte** (administrateur et contributeurs, aussi dans la vue Carte de la page Y-SNP) : les villes et villages de la Bibliothèque à moins de 10 km sont proposés, le plus proche en premier ; fiche courte (prénom, nom de famille, nom arabe, kit, tribu, branche affichée ou « à classer ») ; membre créé **privé**. **Placer sur la carte** un membre sans position, **Changer de lieu** depuis la fiche d’un lieu. Seul l’administrateur garde le point exact cliqué ; sans ville proche, un contributeur ne peut pas ajouter.
- Routes `GET /api/library/places-near?lat=&lng=&km=` (lieux les plus proches, distance en km) et `POST /api/phylo/trees/:slug/members` (membre sur une branche ou « à classer »).
- Aide (3 langues) : section « La page Carte : choisir un haplogroupe et ajouter des personnes ».

## [0.8.11] — 2026-12-09

### Ajouté
- **Partage d’une carte Y-SNP (V0.8.11)** — dans la vue Carte, **Partager** crée un lien qui ouvre la carte comme elle est affichée (branche, filtres, zoom et position, mémorisés sous `ysnp.map.<arbre>`). Titre proposé : l’haplogroupe (« J-L192 — carte des membres »). La barre du lien montre le logo **SmartDNA by Kamel El Gazzah**, le titre et la date de création ; le visiteur peut changer la langue, suggérer un changement et **créer un compte**. Lien **privé** : chaque personne connectée voit les membres qu’elle a le droit de voir (jamais le point exact). Lien **public** (administrateur) : uniquement les membres de visibilité « Public » avec consentement, **comptés par ville et par branche** — ni nom, ni kit, ni point exact, ni STR — et les récits ouverts aux visiteurs (`lib.story.public`). Pas d’export d’image sur une carte.
- `publicMap` / `mapStories` (`server/phylo/routes.js`) ; `data.publicMap` dans `GET /api/public/shares/:id` quand le lien vient de la vue Carte.
- Aide : rubrique « carte » réécrite étape par étape (3 langues), section « Partager une carte (privé ou public) » ; listes numérotées dans l’aide.

### Modifié
- Feuille de route : menu « Carte » en V0.8.12, droits d’accès de la carte en V0.8.13, correspondance STR V0.8.14, prédiction V0.8.15, Contributions V0.8.16, Arbre 3 et 4 V0.8.17.

## [0.8.10] — 2026-12-09

### Ajouté
- **Import en masse de STR et membres à classer (V0.8.10)** — l’import accepte jusqu’à 2 000 lignes, 400 colonnes et 2 Mo (limites affichées). La première ligne nomme les colonnes : marqueurs et informations sur la personne, toutes facultatives (kit, nom complet, **prénom**, **nom de famille**, nom arabe, pays, **région**, **ville**, **tribu**, laboratoire, haplogroupe). Chaque colonne a sa liste pour corriger ce qui a été reconnu (rôle, marqueur, nouveau marqueur, ignorer) ; une correction est retenue. Ville et tribu reliées à la Bibliothèque quand le nom y est unique, sinon gardées en texte ; même nom sans kit signalé, jamais fusionné. Haplogroupe absent ou inconnu : le membre est importé **à classer** (sans branche), ou rattaché à la branche ouverte si on le choisit ; suggestion de branche quand un SNP de l’haplogroupe est reconnu. L’aperçu montre les informations qui changent et compare aux STR existantes ; « Compléter » remplit aussi les informations vides, « Remplacer » les écrase.
- **Membres à classer** (administrateur et contributeurs) : bouton « À classer (n) » de la barre d’outils Y-SNP ; haplogroupes déclarés avec branche suggérée, **Classer et retenir** (correspondance haplogroupe → branche gardée pour les prochains imports, liste et oubli), tableau entièrement modifiable (kit, prénom, nom, noms latin et arabe, pays, région, ville, tribu, haplogroupe déclaré, branche, grille STR), classement en masse des lignes cochées, **lots d’import** (fichier, date, membres).
- Schéma additif : `phylo.sample.node_id` peut être vide ; colonnes `first_name`, `family_name`, `haplo_declared`, `assign_source`, `assign_score`, `assigned_at`, `assigned_by`, `batch_id` ; tables `phylo.str_batch` et `phylo.haplo_alias`. Routes `GET /api/phylo/trees/:slug/classify`, `POST …/assign`, `POST|DELETE …/haplo-alias` ; `unassigned` dans `GET /api/phylo/trees/:slug` (éditeurs). Ces champs préparent la prédiction de branche (source et score du classement).
- Aide (3 langues) : rubrique STR mise à jour et section « Membres à classer et lots d’import ».

### Modifié
- Feuille de route : la correspondance STR passe en V0.8.11, la prédiction de branche en V0.8.12, les Contributions en V0.8.13, Arbre 3 et 4 en V0.8.14.

## [0.8.9] — 2026-12-09

### Ajouté
- **Carte Y-SNP (V0.8.9, lot Y4)** — nouvelle vue **Carte** de la page Y-SNP (comptes connectés, jamais sur un lien partagé) : MapLibre GL (chargé seulement avec cette vue) sur fond OpenStreetMap. Les membres de la branche sélectionnée et de ses sous-branches sont placés à leur ville ou village de la Bibliothèque ; le point exact n’est montré qu’à l’administrateur. Regroupement numéroté au dézoom (clic = zoom), couleur des trois sous-branches les plus fournies (les autres en gris) avec légende cliquable, lieux des récits publiés en anneau doré (ceux de ces branches, ou tous), filtres tribu / pays / période des récits, fiche du lieu cliqué (membres avec leur branche, récits), **liste des lieux** sans carte. Les lecteurs ne voient que les membres partagés.
- Route `GET /api/phylo/trees/:slug/map-stories` : lieux des récits publiés et branches de l’arbre auxquelles ils sont liés.
- Aide (3 langues) : rubrique « Phylogénie Y-SNP — carte des membres et des récits ». Politique de confidentialité du site (5 langues) : tuiles OpenStreetMap.

## [0.8.8] — 2026-12-09

### Ajouté
- **Administration → Base de données et application** : lien **État des déploiements sur Render** (page « Events » du service, construite avec `RENDER_SERVICE_ID` que Render fournit à l’application) ; à côté de « Non configuré » du dernier déploiement Render, **Comment configurer ?** déroule les étapes pour créer la clé `RENDER_API_KEY` et l’ajouter aux variables du service (avec un lien direct vers « Environment »).

### Modifié
- Feuille de route : la carte passe en V0.8.9, la correspondance STR en V0.8.10, la prédiction de branche en V0.8.11, les Contributions en V0.8.12.

## [0.8.7] — 2026-12-09

### Ajouté
- **Valeurs STR des membres (V0.8.7)** — référence des marqueurs dans l’ordre FTDNA jusqu’au Y-111 (alias : DYS19/DYS394, DYS385a/b, Y-GATA-H4, DYS389i/ii…), marqueurs à plusieurs copies (`11-14`, `15-16-17-17`, rangés par ordre croissant), valeurs décimales (`13.2`), DYS389ii-i calculé ; aucun marqueur obligatoire.
- **Grille STR d’un membre** : bouton **STR** dans la liste des membres, rangée par panel (Y-12 à Y-111, autres marqueurs) ; saisie par l’administrateur et les contributeurs, lecture par les lecteurs quand le membre leur est partagé ; une case vide efface la valeur ; **Coller une ligne de valeurs** (copie FTDNA ou YSEQ).
- **Import souple** : texte collé ou fichier CSV / TSV / TXT, un ou plusieurs kits ; disposition détectée (un kit par ligne, un marqueur par ligne, valeurs seules dans l’ordre d’un panel) ; colonnes Kit, Nom, Pays (code ou nom en fr / en / ar), Haplogroupe reconnues ; colonnes inconnues associées à un marqueur, un rôle, un nouveau marqueur ou ignorées (choix mémorisé) ; membres retrouvés par le code du kit ou créés (privés) sur la branche de la colonne haplogroupe, sinon sur la branche ouverte, modifiable ligne par ligne ; **aperçu** ligne par ligne (nouvelles valeurs, identiques, différentes, refusées avec la raison), puis **Compléter** ou **Remplacer**.
- **Tableau STR d’une branche** (sous-branches comprises au choix) : une ligne par membre, colonnes groupées par panel, **valeur modale** en tête, écarts colorés avec leur valeur (−2, −1, +1, +2, ≠ pour un nombre de copies différent), colonne « Écart », tri par colonne, filtres panel / sous-branche / pays / tribu ; **export CSV** réservé à l’administrateur. Les valeurs suivent la visibilité du membre.
- **Marqueurs et panels** (administrateur) : panels personnalisés (nom et suite ordonnée de marqueurs), suppression d’un marqueur créé à la main sans valeur ; les contributeurs créent un marqueur absent pendant un import.
- Aide (3 langues) : rubrique « Phylogénie Y-SNP — valeurs STR des membres ».

## [0.8.6] — 2026-12-09

### Ajouté
- **Membres rattachés aux branches Y-SNP (V0.8.6)** — section **Membres** de la fiche d’une branche : nom en lettres latines et en arabe, ou personne de l’arbre généalogique (administrateur) ; **code du kit** (unique dans l’arbre) ; pays, région, **ville ou village** et **tribu** choisis dans la Bibliothèque (ou écrits) ; **point exact** réservé à l’administrateur (les autres voient la ville) ; **niveau de preuve** (déclaré, SNP testé, prédit par les STR), laboratoire, test, source, récit lié, notes. Les **contributeurs** de l’arbre rattachent et modifient aussi les membres ; seul l’administrateur relie une personne de l’arbre généalogique. Déplacer un membre vers une autre branche ; **Historique** (le journal ne garde que l’identifiant). Les membres des sous-branches s’affichent sur demande ; la liste des sous-branches indique 👤 leur nombre.
- **Visibilité** : privé (administrateur et contributeurs, par défaut), membres de l’arbre (sans kit, notes, source ni consentement), public agrégé (pour la future carte) ; toute visibilité autre que « privé » exige la **date du consentement**. Un lien partagé ne montre jamais de membre.
- Aide (3 langues) : rubrique « Phylogénie Y-SNP — membres rattachés aux branches ».

### Modifié
- **Plus de verrou en production** pour les personnes rattachées aux branches (`PHYLO_SAMPLES` supprimé), à la demande de l’administrateur. Routes `POST /api/phylo/nodes/:id/members`, `PATCH`/`DELETE /api/phylo/members/:id`, `GET /api/phylo/members/:id/history` (anciennes routes `/api/admin/phylo/…/samples` retirées).
- Feuille de route : V0.8.7 devient STR (saisie, import souple, tableau des valeurs), la carte passe en V0.8.8 et la correspondance STR en V0.8.9.

## [0.8.5] — 2026-12-09

### Ajouté
- **Vues enregistrées : enregistrer une vue ouverte** — dans « ☆ Vues », la vue ouverte (celle du bandeau ★) est rappelée en tête avec **Enregistrer les modifications** (remplace cette vue par l’affichage actuel, même nom, après confirmation) et **Enregistrer sous un autre nom** (« nom (2) » proposé dans le champ ; l’ancienne vue reste intacte, le bandeau prend le nouveau nom). Taper le nom d’une vue existante change le bouton en **Remplacer « nom »** avec confirmation ; en refusant, rien n’est enregistré. Une vue qu’on vient d’enregistrer devient la vue ouverte ; renommer ou supprimer la vue ouverte met à jour le bandeau.
- Le serveur refuse deux vues de même nom dans un même arbre (majuscules et espaces ignorés) : `POST /api/views` et `PATCH /api/views/:id` répondent 409 « Une vue porte déjà ce nom ».
- **Vues : une adresse par vue, partageable** — une vue ouverte garde son adresse (`/tree?f=…&view=<id>`, `/ysnp/<arbre>?view=<id>`) : rafraîchir la page laisse dans la vue avec ses changements non enregistrés, et le bandeau ★ indique « modifiée (non enregistrée) ». Ouvrir la vue (☆ Vues, Mon espace, son lien collé) remet l’affichage enregistré.
- **Fermer une vue** — ✕ sur le bandeau ★ : l’adresse revient à celle de l’arbre et l’affichage d’avant la vue est rétabli ; confirmation si la vue a des changements non enregistrés (ils ne sont pas gardés). Supprimer la vue ouverte la ferme aussi.
- **Copier le lien d’une vue** — 🔗 sur le bandeau ou « Copier le lien » dans la liste. Un membre connecté qui a accès à l’arbre l’ouvre (bandeau « de *auteur* ») ; il ne peut ni la modifier ni la supprimer, seulement « Enregistrer sous un autre nom » dans ses vues. La liste des vues reste visible du seul auteur ; sans compte ou sans accès à l’arbre, le lien est refusé.
- Arbre Y-SNP : hors de toute vue, la sélection, les branches ouvertes et les options sont retrouvées après un rafraîchissement (comme pour l’arbre généalogique).
- Aide (3 langues) : sections « Modifier une vue ouverte » et « L’adresse d’une vue : rafraîchir, fermer, envoyer le lien ».
- **Bibliothèque : tribus et lieux (V0.8.2)** — nouvelle page **Bibliothèque** (`/library`, menu du haut et menu du compte), onglets **Tribus** et **Lieux** : nom arabe, nom latin, variantes d’écriture, note ; pour un lieu, pays, région, coordonnées, population, source. Tout membre connecté consulte et cherche ; l’administrateur ajoute, modifie, **fusionne les doublons** (les noms de l’entrée supprimée deviennent des variantes de l’entrée gardée) et supprime, avec un historique par fiche.
- **Recherche par premières lettres**, en arabe ou en lettres latines, sans tenir compte des accents, des signes diacritiques, des lettres doublées ni des voyelles (« ghaz » trouve Gazzah, « مساكن » trouve Msaken) ; noms qui commencent par la saisie d’abord, puis lieux les plus peuplés ; filtre par pays. Pendant la saisie d’une nouvelle entrée, les entrées proches sont rappelées ; un nom déjà présent est refusé (« L’ouvrir » ou « Enregistrer quand même »).
- **Import GeoNames** (administrateur) : les lieux habités d’un pays sont téléchargés depuis geonames.org (données libres, licence CC BY 4.0, mentionnée sur la page) avec noms arabes et latins, région et coordonnées ; l’import se relance sans doublon, ne touche pas un lieu modifié à la main et ne réimporte pas un lieu supprimé ou fusionné. Tunisie : 1 812 lieux en environ 1 s.
- **Petite carte** d’un pays dessinée avec les lieux de la Bibliothèque (un point par lieu, aucun fond de carte chargé d’un autre site) : le lieu ouvert est entouré, un clic ouvre le lieu le plus proche ; dans le formulaire, un clic donne la latitude et la longitude. Lien « Voir sur OpenStreetMap ».
- Aide (3 langues) : rubrique « Bibliothèque : tribus et lieux ».
- **Récits (V0.8.3)** — onglet **Récits** de la Bibliothèque : histoires d’une tribu, d’un lieu, d’une famille, d’une migration, en français, anglais ou arabe, avec résumé, période (années), sources et **liens** vers les tribus, lieux, branches Y-SNP, familles et **personnes décédées** (une personne vivante est refusée par le serveur). L’administrateur et les **contributeurs** d’un arbre Y-SNP écrivent ; tout membre connecté lit les récits publiés.
- **Éditeur** : texte et aperçu côte à côte (onglets Texte / Aperçu sur téléphone), **Mettre en forme** (titres, listes, citations, paragraphes d’un texte collé → Markdown), barre H2 / gras / italique / liste / citation, **Proposer des mots-clés** (tribus et lieux de la Bibliothèque, branches et SNP, familles, années et siècles trouvés dans le texte ; un clic les lie, un autre remplit la période), recherche d’une tribu, d’un lieu ou d’une personne décédée, sources, note de version.
- **Validation** : le récit d’un contributeur est un brouillon visible de lui seul ; **Envoyer à l’administrateur** le passe « à valider » (notification) ; l’administrateur **publie** ou **renvoie à l’auteur** avec un commentaire (notification) ; publié, seul l’administrateur le modifie, le retire ou le supprime. Chaque enregistrement crée une **version** : lecture et **restauration** d’une ancienne version.
- **Recherche** des récits : plein texte PostgreSQL dans la langue du récit (titre, résumé, texte, liens), orthographe voisine des noms, filtres langue, période, statut ; les récits publiés s’affichent aussi sur la fiche de la tribu, du lieu, de la branche Y-SNP et de la personne liés.
- Aide (3 langues) : rubrique « Récits : l’histoire des familles, des tribus et des lieux ».
- **Import de documents (V0.8.4)** — **Importer un fichier** dans l’éditeur d’un récit : texte (.txt : UTF-8, UTF-16, anciens codages Windows français et arabe), **Word** (.docx : titres, listes à puces et numérotées, gras, italique, citations, liens http(s), tableaux, images) ou **PDF** (paragraphes reconstitués, lignes en grands caractères → titres, listes, mots coupés en fin de ligne recollés, numéros de page et en-têtes / pieds répétés retirés). Le fichier est lu dans le navigateur ; un panneau montre côte à côte le texte lu et le récit après conversion, puis **Remplacer le texte** ou **Ajouter à la fin**. Messages clairs pour un PDF scanné (sans texte) et un ancien .doc.
- **Fichiers joints** à un récit : images d’un document Word et, si l’auteur le demande, le **fichier d’origine** (5 Mo au plus par fichier, 20 Mo par récit), lisibles selon les droits du récit (brouillon : auteur et administrateur ; publié : tout membre) ; téléchargement du document d’origine depuis le récit ; suppression d’un fichier dans l’éditeur.
- Sous la liste des récits, l’administrateur voit la **place prise** par les fichiers joints et par la base de données.
- Aide (3 langues) : section « Un récit tiré d’un fichier : texte, Word ou PDF ».
- **Articles scientifiques et site public (V0.8.5)** — onglet **Articles** de la Bibliothèque : titre, auteurs, revue, année, DOI, adresse, résumé et langue de l’article, **liens** vers les branches Y-SNP, tribus, lieux et récits ; recherche (titre, auteurs, revue, DOI, orthographe voisine) ; les articles liés s’affichent sur la fiche de la tribu, du lieu, de la branche et du récit. Tables `lib.article`, `lib.article_link` (schéma additif).
- **Remplir depuis le DOI** (administrateur) : titre, auteurs, revue, année, adresse et résumé lus chez **Crossref** (seul le DOI est envoyé, agent « SmartDNA library » sans donnée personnelle ; `CROSSREF_URL` pour les tests) ; un même DOI n’entre pas deux fois (409).
- **Site public** : un article coché « site public » est ajouté à la page « Articles scientifiques » (rubrique choisie, ou « Autres études ») à chaque publication ; un récit publié coché **Montrer ce récit sur le site public** paraît sur la nouvelle page « Récits » du site (`stories_*.html`, 5 langues, recherche dans la page), sans nom d’auteur, sans images ni liens vers SmartDNA. Ces contenus sont produits à chaque publication et ne sont jamais écrits dans `content/site.json`. Retirer la publication d’un récit le retire aussi du site. L’aperçu de publication indique combien d’articles et de récits viennent de la Bibliothèque.
- Aide (3 langues) : rubrique « Articles scientifiques de la Bibliothèque » ; compléments dans « Bibliothèque » et « Administration — site public ».

### Modifié
- Menu du haut : une ligne par lien (le sous-titre et « Site public » se masquent sous 1280 px).
- Les champs de texte sur plusieurs lignes ne prennent plus la forme d’une pilule (coins arrondis ordinaires).
- Traductions anglaise et arabe de 46 messages d’erreur du serveur qui s’affichaient en français (arbres Y-SNP, site public, vues) ; `npm run i18n:check` contrôle désormais aussi les messages `new Bad(…)`.
- `GET /api/views/:id` ouvre la vue d’un autre membre s’il a accès à l’arbre (`mine`, `author`) ; `PATCH` et `DELETE` restent réservés à l’auteur. `?view=` n’est plus retiré de l’adresse.

### Feuille de route
- Les étapes prévues V0.8.1 à V0.8.11 deviennent V0.8.2 à V0.8.12 (Bibliothèque en V0.8.2).
- V0.8.2 (Bibliothèque — tribus et lieux) faite ; suivante : V0.8.3, récits.
- V0.8.3 (Bibliothèque — récits) faite ; suivante : V0.8.4, import de documents.
- V0.8.4 (Bibliothèque — import de documents) faite ; suivante : V0.8.5, articles scientifiques et site public.
- V0.8.5 (Bibliothèque — articles scientifiques et site public) faite.

## [0.8.0] — 2026-12-09

### Ajouté
- **Vues enregistrées (« Mes vues »)** — bouton « ☆ Vues » dans la barre de l’arbre généalogique et de l’arbre Y-SNP : enregistrer l’affichage du moment sous un nom (note facultative) — vue, partie de l’arbre, personne ou branche sélectionnée, branches ouvertes, zoom et position, options — sur le serveur, pour le rouvrir plus tard sur n’importe quel appareil. Rouvrir (bandeau ★ avec le nom ; personnes ou branches supprimées depuis ignorées et signalées), renommer, mettre à jour avec l’affichage actuel, supprimer, créer un lien de partage depuis une vue. 50 vues au plus par arbre. Chaque membre ne voit que ses vues ; une vue d’un arbre devenu inaccessible ne s’ouvre plus.
- **Mon espace → Mes vues** : toutes les vues, par arbre, avec un lien direct (`/tree?f=…&view=<id>`, `/ysnp/<arbre>?view=<id>`).
- Table additive `app_view` ; routes `GET/POST /api/views`, `GET/PATCH/DELETE /api/views/:id` (`server/views.js`).
- Aide (3 langues) : nouvelle rubrique « Vues enregistrées ».

## [0.7.12] — 2026-12-09

### Ajouté
- **Journal des modifications d’un arbre** — bouton « 🕘 Journal » : toutes les modifications d’un arbre Y-SNP (administrateur et contributeurs de l’arbre ; aussi depuis Administration → Phylogénie) ou de tous les arbres généalogiques (administrateur seulement), les plus récentes en premier : date, auteur, action, branche ou personne, détail avant → après. Une opération qui touche plusieurs branches (insertion, découpage, mise à jour YFull) tient sur une ligne qui se déplie (« ▸ N changements », rôle de chaque branche). Filtres sur une ligne : période (30 jours par défaut, 7 jours, 12 mois, tout, dates), auteur, type d’action, recherche d’une branche / d’un SNP ou d’un nom, famille ; pages de 50 (« Charger plus ») ; un clic ouvre la fiche, une branche ou une personne supprimée est barrée avec son nom. Export CSV (administrateur). Les contributeurs ne voient jamais l’e-mail des auteurs.
- Routes `GET /api/phylo/trees/:slug/log` et `GET /api/admin/tree/log` (`from`, `to`, `user`, `type`, `q`, `family`, `before`, `limit`, `all`) ; module serveur partagé `server/changelog.js` ; index additifs sur les journaux.
- Aide (3 langues) : « Journal de l’arbre » (contribuer, Y-SNP) et « Journal des arbres » (modifier, arbre généalogique).

## [0.7.11] — 2026-12-09

### Ajouté
- **Arbres Y-SNP : plein écran** — bouton « ⛶ Plein écran » dans la barre d’outils (toutes les vues) : onglets, barre d’outils, arbre et fiche occupent tout l’écran (plein écran du navigateur ; sur iPhone, l’arbre couvre toute la fenêtre). Échap ou « Quitter le plein écran » en sort ; « Agrandir » et la poignée de hauteur sont masqués pendant ce temps.
- Aide (3 langues) : plein écran de l’arbre Y-SNP ; question « Comment afficher l’arbre généalogique en plein écran ? » (fr, en).

### Feuille de route
- Plan décidé le 2026-12-09 : journal par arbre (V0.7.12), vues enregistrées (V0.8.0), **Bibliothèque** — tribus et lieux (V0.8.1), récits saisis et transformés en Markdown (V0.8.2), import texte / PDF / Word → Markdown (V0.8.3), articles scientifiques et publication sur le site public (V0.8.4) —, membres rattachés à une branche (V0.8.5), carte (V0.8.6), STR (V0.8.7), correspondance STR (V0.8.8), prédiction de branche par les STR (V0.8.9) ; Contributions et Arbre 3 + 4 décalés en V0.8.10 et V0.8.11. Les données génétiques (membres, STR) restent verrouillées en production jusqu’à la V0.11.

## [0.7.10] — 2026-12-08

### Ajouté
- **Arbres Y-SNP : pays d’une branche, en petits drapeaux** — chaque branche peut recevoir les pays où elle a été trouvée, d’après des sources publiées (données par branche : ni personne, ni effectif). Drapeaux ronds (flag-icons, licence MIT, servis par l’application en `/flags/xx.svg`, seuls ceux affichés sont chargés), empilés et chevauchants : 3 au plus puis « +N » (2 sur téléphone), noms au survol. Placés sous la case (Arbre), au bout de la barre (Frise, Chronogramme), en couronne autour des extrémités (Circulaire), dans la ligne (Liste) et sur le Chemin de lignée. Drapeau vif : pays de la branche ; drapeau pâle à anneau pointillé : pays trouvé seulement dans les sous-branches, montré quand la branche est repliée.
- **Filtre « Pays… »** dans la barre d’outils : recherche par premières lettres (accents, majuscules et formes de l’alif ignorés, code ISO accepté, noms dans la langue de l’interface) ; les branches trouvées dans ce pays s’allument, leur chemin jusqu’à la racine est doré, le reste s’efface ; les chemins vers ces branches s’ouvrent. Case **Afficher les pays**. Les deux sont gardés dans un lien de partage.
- **Fiche d’une branche : bloc « Pays »** — drapeaux, noms, source ; pays des sous-branches en pâle (un clic filtre l’arbre) ; admin et contributeurs : **+ Pays** (recherche, ↑ ↓ Entrée, champ qui reste ouvert, pays déjà attribués grisés avec ✓, source publiée facultative), ✕ pour retirer ; chaque ajout / retrait est dans l’historique.
- Export PNG / SVG : les drapeaux sont intégrés à l’image. Crédit flag-icons (MIT) sous l’arbre.
- Aide (3 langues) : « Pays et drapeaux » (vues) et « Pays d’une branche » (contribuer).

### Technique
- Table `phylo.node_country` (branche, pays ISO, source, auteur, date ; ajout seul au schéma) ; `countries` dans les données d’un arbre ; `POST /api/phylo/nodes/:id/countries`, `DELETE /api/phylo/nodes/:id/countries/:code` (journal `country-add` / `country-remove`). Les imports gardent les pays ; annuler un découpage ou une insertion, ou retirer un paragroupe ajouté à la main, reporte ses pays sur la branche parente ; supprimer une branche les inscrit dans le journal.

## [0.7.9] — 2026-12-08

### Ajouté
- **Arbres Y-SNP : paragroupe « * » automatique** — comme chez YFull, une branche qui a des sous-branches a toujours son paragroupe (ex. J-FGC32618 → J-FGC32618*, échantillons de J-FGC32618 dans aucune de ses sous-branches). Il est créé quand la branche reçoit sa première sous-branche (+ Sous-branche, Déplacer, découpage, insertion d’une branche parente), sans SNP, avec pour âges (formation = TMRCA, min, max) le TMRCA de la branche, qu’il suit ensuite ; il est retiré quand la branche n’a plus de sous-branche (déplacement, suppression, annulation d’un découpage ou d’une insertion), les personnes rattachées remontant sur la branche. Un paragroupe venu de YFull n’est jamais touché ; si YFull publie le même paragroupe, l’import le reprend. Ajouts et retraits inscrits dans l’historique de l’opération.
- **Administration → Phylogénie → Paragroupes manquants** (sur la ligne de chaque arbre) : aperçu des paragroupes à ajouter (branches faites avant la V0.7.9) et des paragroupes ajoutés à la main restés seuls, puis **Réparer** ; une ligne d’historique par branche.
- Aide (3 langues) : paragroupe automatique, bouton de réparation.

### Modifié
- Supprimer une branche dont le seul enfant est son paragroupe ajouté à la main supprime aussi ce paragroupe ; un paragroupe ajouté à la main n’est plus proposé parmi les sous-branches à déplacer lors d’un découpage.

## [0.7.8] — 2026-12-08

### Ajouté
- **Arbres Y-SNP : coller une liste de SNP** — à la première étape de « ⤒ Insérer une branche parente » et de « ⑂ Créer une sous-branche », un champ accepte une liste de SNP séparés par des virgules, des points-virgules, des espaces ou des retours à la ligne ; **Cocher ces SNP** les coche d’un coup (nom ou alias, majuscules indifférentes), en plus de ceux déjà cochés ; les noms absents de la branche sont listés ; **Tout décocher** ; si tous les SNP sont cochés, un message le signale et « Suivant » reste bloqué.
- **Âges proposés pour la nouvelle branche** (insertion et découpage) — nouvelle étape « Âges » : formation, TMRCA, min et max pré-remplis par une estimation (les SNP sont supposés réguliers dans le temps : prendre k SNP sur n coupe la durée entre formation et TMRCA dans la même proportion), arrondis à 50 ans, modifiables ; « Reprendre la proposition » ; avertissements si un âge est impossible (formation plus récente que le TMRCA, TMRCA plus récent qu’une branche placée dessous, formation plus ancienne que la branche au-dessus, intervalle incohérent, sœur sans âge). Les âges qui changent logiquement sont listés : une branche YFull garde ceux de YFull ; une branche ajoutée à la main est mise à jour (case cochée par défaut), et l’annulation lui rend ses anciens âges. Âges proposés, retenus et anciens inscrits au journal ; récapitulatif avec les âges.
- Aide (3 langues) : liste collée, étape « Âges » et explication du calcul ; question « Comment importer les nouvelles pages du dépôt dna ? » (Site public).

### Modifié
- Une formation plus récente que le TMRCA est refusée par le serveur pour la nouvelle branche d’un découpage ou d’une insertion.

## [0.7.7] — 2026-12-08

### Ajouté
- **Arbres Y-SNP : insérer une branche parente** — sur la fiche d’une branche (ni la racine ni un paragroupe, au moins 2 SNP), **⤒ Insérer une branche parente** (admin et contributeurs) crée une nouvelle branche entre elle et sa branche parente, en 4 étapes : SNP qui passent à la nouvelle branche (la branche en garde au moins un), branches sœurs qui passent aussi dessous (facultatif), nom tiré d’un des SNP choisis, commentaire obligatoire, avec un récapitulatif « parente → nouvelle branche → branche ». Une seule transaction ; inscrite, datée et signée, dans l’historique de la nouvelle branche, de la parente, de la branche et de chaque sœur déplacée ; conservée lors des imports YFull, comme un découpage. **Annuler cette insertion** (avec commentaire) rend les SNP à la branche d’origine, remet les sous-branches sous la parente et supprime la branche insérée.
- Aide : section « Insérer une branche parente » (Phylogénie Y-SNP — contribuer, 3 langues).

## [0.7.6] — 2026-12-08

### Ajouté
- **Bouton « ⤒ Racine »** dans la barre des arbres généalogiques et des arbres Y-SNP : un clic revient à l’arbre entier (enlève « À partir de / Jusqu’à »), n’ouvre que la première personne et ses enfants (ou la racine et ses sous-branches directes), la sélectionne et la centre ; on développe ensuite branche par branche. Dans toutes les vues (Arbre, Site public, Liste, Éventail, Poster, Galaxie 3D ; Liste, Arbre, Frise, Chronogramme, Phylogramme, Circulaire), sauf Ma lignée et Chemin de lignée ; absent d’un lien partagé limité à une partie de l’arbre. Aide mise à jour (3 langues).

## [0.7.5] — 2026-12-08

### Ajouté
- **Statistiques de visites : ne plus compter ses propres visites** — carte **Mes adresses et cet appareil** : votre adresse IP publique (lue par le serveur, sans service extérieur), **Ne plus enregistrer les visites de cette IP** avec une étiquette facultative et, au choix, suppression des visites déjà enregistrées depuis elle ; liste des adresses exclues (retirer, ajouter une autre adresse à la main) ; signal quand votre adresse actuelle n’est pas exclue (fournisseur, 4G). Une adresse exclue n’est plus enregistrée nulle part : site public (ni la copie Google Sheets, ni l’appel à ipify), SmartDNA avec ou sans compte, liens partagés.
- **Ne pas compter cet appareil** : choix gardé par le navigateur, même quand l’adresse IP change (téléphone) ; il vaut pour SmartDNA et pour le site public (une page du site s’ouvre pour l’y enregistrer, comme `?notrack`).
- Aide : section « Exclure mon adresse IP et cet appareil » (Statistiques de visites, 3 langues).

## [0.7.4] — 2026-12-08

### Ajouté
- **Statistiques de visites : détection du pays d’une adresse IP** — à côté de la liste des pays, **Détecter** demande le pays de l’IP à ipinfo.io et l’enregistre ; **Détecter les IP sans pays** le fait pour toutes les IP qui n’en ont pas (50 par clic, les plus récentes d’abord). Un pays déjà choisi n’est jamais remplacé ; les adresses privées sont ignorées ; si ipinfo.io limite les demandes, un message l’indique. L’IP n’est envoyée qu’au clic de l’admin ; la page Confidentialité du site public le mentionne (5 langues).
- Aide : nouvelle rubrique **Statistiques de visites** (lire les statistiques, pays des adresses IP), en français, anglais et arabe.

### Modifié
- **Liste des pays** : le nom du pays est affiché avant son drapeau, pour que la frappe au clavier fonctionne dans la liste (« t » va au premier pays en T, « tu » à Tunisie ; en arabe « ت », « تون » pour تونس…).

## [0.7.3] — 2026-12-08

### Ajouté
- **Aide : « Recherche et indexation »** (Administration — site public, français, anglais, arabe) — comment fonctionne la loupe du site public, comment l’index se met à jour tout seul après chaque publication (GitHub Action **Search index**), quoi faire si un ajout récent n’est pas trouvé (lien direct pour relancer la tâche), et la différence avec l’indexation par Google (Search Console, sitemap). La recherche de l’aide trouve maintenant « indexation », « recherche du site public », « github action », « google », « فهرسة »… sans changer les réponses aux questions existantes.

### Documentation
- Manuel technique, §4.3 bis G « Recherche du site public » : schéma de la chaîne, notion d’index (documents, index inversé, classement, normalisation par langue), le script `tools/build_search_index.py`, la GitHub Action pas à pas (déclencheurs, étapes, jeton `GITHUB_TOKEN`, droits, reconstruction de GitHub Pages), exploitation et tableau de dépannage, pourquoi sans IA, indexation par Google.
- Roadmap : V0.7.2 (recherche du site public) terminée.

## [0.7.2] — 2026-12-08

### Ajouté
- **Site public : recherche dans tout le site** (dépôt dna, 5 langues) — loupe dans l’en-tête (raccourcis « / » et Ctrl+K), panneau plein écran sur téléphone. Résultats classés par pertinence et groupés par page, passage trouvé surligné, ouverture directement à la bonne section ; un lien ou une carte (société de tests, projet, article) ouvre le site cité. Mots incomplets et fautes de frappe acceptés (à partir de 6 lettres), formes de l’arabe unifiées (أ/إ/آ, ة/ه, ى/ي, voyelles, article « ال »), chinois par paires de caractères, synonymes (J-L192 / L192, Msaken / M’saken / مساكن, ADN / DNA…) ; s’il y a peu de résultats, les autres langues sont aussi cherchées. Navigation au clavier (↑ ↓, Entrée, Échap).
- Sans IA ni serveur, et rien n’est envoyé : l’index `search/index_<langue>.json` est construit par `tools/build_search_index.py` et téléchargé par le navigateur à la première recherche ; moteur MiniSearch (licence MIT) copié dans le site (`js/vendor/minisearch.min.js`, 18 Ko).
- **Index toujours à jour** : une GitHub Action du dépôt dna (`.github/workflows/search-index.yml`) reconstruit l’index après chaque modification des pages — à la main ou par **Publier** dans SmartDNA — le commite s’il a changé et demande à GitHub Pages de reconstruire le site.

## [0.7.1] — 2026-12-08

### Ajouté
- **Site public : quatre nouvelles pages de ressources** (5 langues, dépôt dna) — **Projets publics FamilyTreeDNA** (projets J-L192, J-M304, site J2-M172, projets Maghreb et monde arabe, outils publics FTDNA), **Sociétés de tests ADN** (« Quel test choisir ? », tests du chromosome Y, tests autosomaux, analyse des données ; rappel de lire la politique de confidentialité avant d’acheter), **Articles scientifiques** (Msaken, Tunisie et Afrique du Nord, Chine et Asie centrale) et **Mes articles** (articles Medium, publication et profils). Liens vérifiés un par un ; même présentation que la page J-L192 (recherche, rubriques, Nouveautés).
- **Menu « Ressources »** dans l’en-tête de toutes les pages du site public : menu déroulant sur ordinateur (clavier : Entrée, flèches, Échap), sous-liste dans le menu mobile ; il remplace l’entrée « Ressources sur le J-L192 ».
- **Administration → Site public** : un onglet par page ; **Nouvelles pages du dépôt ?** liste les pages ajoutées au dépôt dna depuis l’import et les importe sans toucher aux pages déjà présentes ; une rubrique de liens peut avoir une phrase de présentation.
- Dépôt dna : `tools/new_resource_pages.py` crée l’enveloppe HTML (en-tête, menu, pied de page, balises de langue) d’une page déclarée dans `content/site.json` ; plan du site mis à jour.

## [0.7.0] — 2026-12-08

### Ajouté
- **Administration → Site public** (admin seul) : les liens et articles des pages de ressources du site public (pour commencer la page J-L192, dans les 5 langues) se gèrent dans SmartDNA. **Importer le contenu actuel du site** (une fois, depuis `content/site.json` du dépôt dna) ; **+ Ajouter une fiche** : rubrique, adresse (alerte si elle est déjà dans le site, protocole, `www` et `/` final ignorés), titre en français obligatoire, autres langues facultatives (une langue vide affiche le français), langue du contenu lié, libellé, ou pour une carte d’article étiquette, résumé et icône ; modifier, changer de rubrique, **masquer** ou **archiver** (rien n’est supprimé) ; **historique** de chaque fiche ; recherche et filtres (rubrique, état, liens à vérifier).
- **Vérifier les liens** : chaque lien publié est essayé (4 à la fois, adresses privées refusées) ; « lien introuvable » (404…) ou « à vérifier » (site qui refuse les robots, comme Medium ou ResearchGate).
- **Publier** en deux temps : **1. Aperçu** (fichiers qui changeront), puis confirmation et **2. Publier** — SmartDNA régénère la zone des liens des pages des 5 langues et `content/site.json` et les enregistre dans le dépôt **dna** en un seul commit (jeton `GITHUB_DNA_TOKEN` limité au dépôt, variable Render) ; GitHub Pages met le site à jour en une minute environ. Une page modifiée à la main dans le dépôt depuis la dernière publication est signalée, et la remplacer demande une confirmation. L’en-tête, le menu et le pied de page des pages ne sont jamais touchés.
- **Page J-L192 réorganisée** (dépôt dna) : recherche dans la page, puces de rubriques, bloc **Nouveautés** et badge « nouveau » pendant 60 jours, fiches les plus récentes en tête de chaque rubrique (`js/resources.js`).
- Rubrique d’aide « Administration — site public » (fr / en / ar).

## [0.6.23] — 2026-12-08

### Ajouté
- **Arbre Y-SNP : lien « histoire de la branche sur FTDNA Discover »** dans les sources de la fiche d’une branche, construit à partir du nom de la branche (`https://discover.familytreedna.com/y-dna/<nom>/story`) ; pas de lien pour un paragroupe (*). L’administrateur peut donner un **autre nom chez FTDNA** ou **masquer le lien** (branche inconnue de FTDNA), ou revenir au nom par défaut ; chaque changement est inscrit dans l’historique de la branche. SmartDNA ne lit jamais les pages FTDNA (leur robots.txt interdit `/resources/y-dna/`, aucune licence de réutilisation) : la page s’ouvre chez FamilyTreeDNA.

## [0.6.22] — 2026-12-08

### Modifié
- **Mise à jour depuis YFull : source plus claire** — le panneau n’affiche plus « v14.06.0 → v14.06.0 » mais la source : « version ouverte de YFull sur GitHub, v14.06.0 (publiée le 22/09/2026) », la version de l’arbre et un lien vers le dépôt GitHub, avec cette précision : le site yfull.com peut afficher une version plus récente, proposée ici dès que YFull la publie sur GitHub (en général quelques semaines plus tard). Date lue une fois par version sur GitHub ; si GitHub ne répond pas, la version s’affiche sans date.

### Corrigé
- Sur téléphone, les pages Administration → Phylogénie et Arbres étaient plus larges que l’écran (le navigateur réduisait tout) : les formulaires et leurs listes déroulantes ne dépassent plus la largeur de l’écran.

## [0.6.21] — 2026-12-08

### Ajouté
- **Arbre Y-SNP : mise à jour contrôlée depuis YFull** — Administration → Phylogénie → **Mettre à jour depuis YFull** (arbre entier), ou bouton du même nom sur la fiche d'une branche (cette branche et tout ce qui est en dessous ; on peut aussi coller l'adresse `yfull.com/tree/…` ou le nom d'une branche). **1. Comparer avec YFull** télécharge la version actuelle et liste, par rubrique, ce qui changerait : branches nouvelles et SNP nouveaux (cochés), âges modifiés et déplacements faits par YFull (proposés, non cochés). Tout cocher / tout décocher par rubrique ; cocher une branche coche sa branche mère nouvelle, la décocher décoche ce qui en dépend. **2. Appliquer** affiche un récapitulatif à confirmer.
- **Rien n'est supprimé, rien de ce qui a été fait à la main n'est modifié** : branches et SNP manuels, branches déplacées à la main, découpages et notes restent tels quels ; les cas en conflit (même nom en majuscules différentes, SNP gardé par un découpage, branche absente de YFull…) sont seulement listés.
- Chaque changement appliqué est inscrit dans l'**historique** de la branche (« Mise à jour YFull », avec la version), un lot apparaît dans la liste des imports (« Mise à jour YFull : … ») et la **nouvelle version YFull** est enregistrée (sur l'arbre quand la mise à jour porte sur l'arbre entier, sur les branches touchées sinon).
- **Arbre Y-SNP : fenêtre plus grande** — comme pour l’arbre généalogique, une **poignée** sous l’arbre se tire vers le bas pour l’agrandir en hauteur (souris ou doigt ; toutes les vues sauf Chemin de lignée), la hauteur est gardée dans le navigateur (clé `ysnp.height`), **Hauteur par défaut** ou double-clic pour revenir ; sur ordinateur, **⇤⇥ Agrandir / ⇥⇤ Réduire** utilise toute la largeur de la fenêtre, la fiche de la branche restant à droite (clé `ysnp.wide`). Pas sur les liens partagés.

### Corrigé
- Sur téléphone, la page d'administration débordait en largeur (735 px pour un écran de 390 px) : les colonnes des pages ne s'élargissent plus selon leur contenu.

## [0.6.20] — 2026-12-08

### Modifié
- **Recherche d'une personne par la chaîne des noms**, comme elle s'affiche dans les résultats : « محمد بن عبد الواحد بن علي », « Mohamed ben Abdelwahed Ali », ou un mélange (« فاطمة bent Mohamed »). Mot 1 = prénom, mot 2 = père (dans l'arbre, ou nom du père saisi pour une personne hors arbre), mot 3 = grand-père… ; un mot peut aussi être le nom de famille. بن / بنت / ben / bent / ibn sont facultatifs, un mot commencé suffit, un nom en deux mots (« عبد الواحد », « Abdel wahed ») s'écrit avec ou sans espace, lettres arabes unifiées et chadda / voyelles ignorées, accents latins ignorés. Résultats classés du plus proche au moins proche (50 au plus). Dans la **barre de recherche de l'arbre** et dans les recherches **Personne existante** (épouse / époux, père / mère d'un conjoint, personne rattachée à une branche Y-SNP). Code commun `server/tree/namesearch.js` (serveur et navigateur).
- **Recherche « Personne existante » sur téléphone** : le champ est placé juste sous les onglets (avant l'année du mariage), la liste des résultats s'affiche dans la fiche et défile à l'intérieur au lieu de flotter, coupée par le bas de l'écran ; en touchant le champ, la fiche passe en plein écran et le champ remonte en haut, au-dessus du clavier. Message quand rien ne correspond.
- Sur téléphone, le bouton d'aide **?** est masqué quand la fiche occupe tout l'écran (il recouvrait le badge du compte) ; les **?** de la fiche restent.

## [0.6.19] — 2026-12-08

### Ajouté
- **Arbre Y-SNP : découper une branche** — sur la fiche d'une branche, **⑂ Créer une sous-branche** (administrateur et contributeurs de l'arbre) crée une nouvelle branche juste en dessous. Panneau en 4 étapes, adapté au téléphone : 1. les **SNP** qui passent à la nouvelle sous-branche (la branche en garde au moins un) ; 2. les **sous-branches** qui passent dessous (facultatif) ; 3. le **nom**, pris parmi les SNP choisis avec le préfixe de la branche (ex. J-FT389519), un nom déjà pris étant grisé ; 4. un **commentaire obligatoire** et le récapitulatif. Une seule opération côté serveur.
- Le découpage est inscrit dans l'**historique** de la nouvelle branche et de sa branche mère : date, auteur, SNP, sous-branches, commentaire (le commentaire s'affiche désormais dans l'historique).
- **Annuler ce découpage** (sur la branche créée, commentaire obligatoire) : SNP et sous-branches reviennent dans la branche mère, à leur position d'origine, et la branche créée est supprimée.
- **Imports YFull** : le découpage est conservé (nouvelle table `phylo.snp_move`, colonne `phylo.node.split`). Si YFull a lui-même déplacé un SNP pris par un découpage, la source l'emporte ; l'analyse avant import l'indique (« Découpages conservés », « La source a elle-même déplacé… »). Badges « issue d'un découpage » et « découpage » sur la branche et ses SNP.

## [0.6.18] — 2026-12-08

### Modifié
- **Menu du badge utilisateur** : une seule ligne **Phylogénie Y-SNP** au lieu d’une ligne par arbre Y-SNP (la liste allait s’allonger) ; elle ouvre la page des arbres Y-SNP, ou directement l’arbre quand il n’y en a qu’un.

## [0.6.17] — 2026-12-08

### Ajouté
- **Proposer un changement dans l'arbre généalogique** : sur la fiche (membres) ou en touchant une personne sur un lien partagé (public ou privé), **Ajouter un enfant**, **Corriger**, **Ajouter une information** (statut, années, texte) ou **Signaler à supprimer** (motif). Panneau en bas de l'écran sur téléphone, gros boutons, une étape par écran, « Comment le savez-vous ? », doublons signalés (enfant au même prénom). Sans compte : nom et e-mail obligatoires.
- Rien ne change dans l'arbre avant la **validation de l'administrateur** : nouvel onglet **Administration → Propositions** (compteur, cloche) — avant / après, auteur, lien d'origine, source ; Valider, Modifier puis valider, Demander une précision, Refuser ; avertissement si la fiche a changé depuis. La validation passe par les routes d'édition habituelles (mêmes contrôles, historique).
- **Mon espace → Mes propositions** : statut (en attente, précision demandée, validée, refusée), message de l'administrateur, réponse à une question ; notifications à chaque décision. Seuls l'auteur et l'administrateur voient une proposition.

## [0.6.16] — 2026-12-08

### Modifié
- **Lien partagé : choix des vues** en onglets clairs juste au-dessus de l'arbre — arbres généalogiques : **Arbre**, **Ma lignée**, **Liste** (plus Éventail, Poster, Galaxie ni Site public) ; Y-SNP : **Liste**, **Arbre**, **Chronogramme**, **Chemin de lignée**. La vue dans laquelle le lien a été créé reste proposée si elle est autre.
- **Export sur téléphone** : l'export PNG n'est plus silencieux — le menu de partage du téléphone s'ouvre (enregistrer dans les fichiers ou la galerie, WhatsApp…) ; si le navigateur ne le permet pas, un aperçu de l'image s'affiche avec « Ouvrir l'image » et « Télécharger » (appui long pour enregistrer). Le bouton SVG est masqué sur téléphone.
- Nom du fichier exporté : les lettres accentuées sont gardées.
- **Lien partagé : orientation** ⟷ Horizontal / ↕ Vertical à nouveau proposée dans la vue Arbre (généalogie et Y-SNP).
- **Affichage limité (« À partir de » / « Jusqu'à ») : Sélection · Branches voisines · Tout l'arbre** dans le bandeau — Branches voisines ajoute frères, oncles et cousins le long de la lignée (Y-SNP : branches sœurs le long du chemin) ; Tout l'arbre garde la personne ou la branche sélectionnée, sa lignée en évidence ; **✕** enlève la limite (remplace « Arbre complet »).
- Sur un **lien partagé**, l'affichage limité le reste : ces boutons affichent « Devenez membre pour voir plus de détails » (Créer un compte / Se connecter) ou, pour un membre ayant accès à l'arbre, « Ouvrir l'arbre dans l'application » ; sur téléphone, le message s'ouvre en bas de l'écran.
- **Invitation** en bas d'un lien partagé pour les visiteurs sans compte : « Rejoignez SmartDNA », avantages en quatre lignes, Créer un compte, Déjà membre ? Se connecter (retour au même lien).

## [0.6.15] — 2026-12-08

### Modifié
- **Écran d'un lien partagé allégé** (public ou privé, avec ou sans compte, arbres généalogiques et Y-SNP) : seulement l'arbre, sous le logo et les langues — plus de menu, de bouton d'aide, de pied de page, d'onglets de vues, de barre d'outils ni de fiche de personne ou de branche ; dans la vue, seuls le zoom et « Tout voir » restent.
- Barre fine au-dessus de l'arbre : titre, « partagé par … », **⤓ PNG / ⤓ SVG**, **💬 Suggérer un changement** (fenêtre : nom et e-mail facultatif sans compte, texte), **Commentaires (n)** publiés, **Modération** pour l'auteur du lien et l'administrateur.
- Les suggestions sont aussi possibles sur un **lien privé** (membres connectés autorisés à voir l'arbre), toujours publiées après validation.

## [0.6.14] — 2026-12-08

### Ajouté
- **Partager un affichage d'arbre** (arbre généalogique et arbres Y-SNP) : bouton **Partager** dans la barre d'outils ; un lien court (`/tree/s/…`, `/ysnp/s/…`) garde l'état exact — arbre, vue, personne ou branche sélectionnée, « À partir de / Jusqu'à », branches ouvertes, zoom et position, écriture des noms, épouses, orientation.
- Le lien s'ouvre **en lecture seule** (aucun bouton d'édition, même pour l'administrateur), avec un bandeau « partagé par … le … » et « Quitter l'affichage partagé » ; l'affichage mémorisé du visiteur n'est ni lu ni modifié.
- Seules les personnes connectées et autorisées à voir l'arbre l'ouvrent (contrôle serveur à chaque ouverture) ; sans connexion, retour au lien après la connexion. Liens sans expiration, listés dans la fenêtre Partager (date, nombre d'ouvertures) : copier, ouvrir, supprimer (auteur ou administrateur).
- **Liens publics** : l'administrateur seul peut rendre un lien public (à la création ou ensuite, « Rendre public / privé ») ; pour un arbre généalogique il confirme pouvoir rendre publics les noms affichés. Un lien public s'ouvre **sans compte**, sans le menu du site (logo et langues seulement) ; les personnes masquées aux membres restent masquées côté serveur, sans notes ni photos ; arbres Y-SNP sans aucun échantillon.
- **Commentaires** sous un lien public (avec ou sans compte ; nom obligatoire sans compte, e-mail facultatif jamais affiché ; limite de débit et champ piège anti-robots). Publiés **après validation** par l'auteur du lien ou l'administrateur (notification « Nouveau commentaire à valider », partie Modération sous l'arbre : Publier / Refuser / Supprimer) ; les commentaires publiés sont visibles par tous ceux qui ouvrent le lien.
- **Export** depuis tout lien partagé (privé ou public) : « Exporter PNG » / « Exporter SVG (impression) » dans le bandeau, image de l'affichage avec toutes les branches ouvertes ; depuis une vue sans dessin (Liste, Ma lignée, Galaxie 3D), la vue Arbre s'affiche d'abord. Pas d'export des données.
- **Administration → Partages** : tableau de tous les liens (arbres généalogiques et Y-SNP, publics et privés) — date de création, auteur, état, consultations, visiteurs distincts, dernière consultation, commentaires ; filtres et recherche ; **journal des consultations** de chaque lien (date, adresse IP avec pays, compte si la personne est connectée, lien public ou privé ; consultations des administrateurs non enregistrées, conservation comme les visites) ; **Annuler le lien** (il ne s'ouvre plus : « Lien annulé », commentaires refusés) / **Réactiver** ; supprimer.
- **Statistiques** : les écrans de l'application vus **sans compte** (accueil, connexion, mot de passe oublié, formulaire d'inscription, liens partagés publics) sont enregistrés avec l'adresse IP, comme le site public ; les membres connectés restent enregistrés sans adresse IP. Filtre « Tous | Membres | Sans compte ».
- Site public `dna` : pages de confidentialité (5 langues) complétées (visites avant connexion, journal des liens partagés, commentaires).
- Aide : rubrique « Partager un affichage d'arbre » (fr / en / ar), visible aussi sans compte.

### Corrigé
- Vue Arbre : erreur possible quand on changeait de vue pendant une animation de zoom (mini-carte).

## [0.6.13] — 2026-12-07

### Ajouté
- **Quatre vues phylogénétiques** dans les arbres Y-SNP, en plus de Liste / Arbre / Frise :
  - **Chronogramme** : arbre à angles droits sur l'axe du temps (années du calendrier), chaque ramification placée à l'ancêtre commun (TMRCA), intervalle de confiance à 95 %, lignées prolongées jusqu'à aujourd'hui ;
  - **Phylogramme SNP** : longueur d'une branche = nombre de ses SNP (distance depuis la racine) ;
  - **Arbre circulaire** : racine au centre, extrémités sur le cercle extérieur ;
  - **Chemin de lignée** : échelle de la racine à la branche sélectionnée, âges, dates, SNP et temps écoulé entre deux étapes, sous-branches suivantes.
- Les nouvelles vues partagent la sélection, les branches ouvertes, le filtre des paragroupes et la portée (à partir de / jusqu'à une branche) ; zoom, « Tout voir », « Centrer la sélection », export PNG / SVG.
- Aide : rubrique « vues » complétée (fr / en / ar) et petit **?** à côté des onglets, qui ouvre l'explication de la vue affichée.

## [0.6.12] — 2026-12-07

### Ajouté
- **Aide intégrée** dans la langue de l'interface (fr / en / ar) : bouton **?** flottant (ou touche « ? »), panneau latéral (panneau bas sur téléphone). On pose sa question avec ses mots : la recherche, sans IA, trouve la bonne rubrique (mots normalisés, accents et formes de lettres arabes, racines simples, synonymes, fautes de frappe, page et rôle). Questions fréquentes de la page, liste des rubriques, extraits surlignés, ouverture à la bonne section.
- Petits **?** contextuels à côté des blocs complexes (Édition, Import YFull, Zone danger, Accès des membres, rôles à la validation, Changer le père, suppression d'une personne, paragroupe, SNP).
- Rubriques d'aide en Markdown dans `docs/help/fr|en|ar/`, filtrées selon le rôle (visiteur, membre, contributeur, administrateur). `npm run help:check` contrôle que les trois langues ont la même structure ; **`npm run release` refuse** une version si l'aide n'a pas été revue pour elle (`docs/help/revision.txt`, ou `--aide-inchangee`).
- **Arbres Y-SNP : « À partir de cette branche » / « Jusqu'à cette branche »**, comme dans l'arbre généalogique : la branche et toutes ses sous-branches (+1 niveau au-dessus à la demande), ou le chemin depuis la racine. Les trois vues (Liste, Arbre, Frise) montrent seulement cette partie ; le choix est gardé dans le navigateur.
- Documentation de l'outil d'extraction YFull : `docs/YFULL_EXTRACT.md` ; copie (nettoyée) de la mémoire de travail de Claude dans `docs/claude/memory/`.

### Modifié
- L'application s'appelle désormais **SmartDNA** (nouveau logo, `docs/brand/`) : accueil, en-tête (« Kamel El Gazzah » en petit, avec l'espace : Généalogie ou Y-SNP), choix de l'espace, titre de l'onglet, e-mails. L'accueil présente une plateforme de recherche sur les origines génétiques dont Msaken est un des espaces. Le site public ne change pas.

## [0.6.11] — 2026-12-07

### Ajouté
- **Import YFull depuis l'application** (Administration → Phylogénie → « Importer un arbre YFull ») — deux onglets :
  - **Depuis YFull (direct)** : taper l'haplogroupe (ex. « J-SK1382 », majuscules indifférentes) → **1. Analyser** : le serveur télécharge la version actuelle de l'arbre YFull sur GitHub (YFullTeam/YTree, CC BY 4.0, ~15 Mo, quelques secondes), garde la sous-branche (branches, SNP, âges ; aucun échantillon) et affiche l'analyse habituelle → **2. Importer** (exactement ce qui a été analysé, gardé 30 min en mémoire). Haplogroupe introuvable, YFull injoignable : message clair.
  - **Fichier JSON** : un extrait (`npm run yfull:extract`) comme avant, **ou le fichier YFull complet `current_tree.json`** (jusqu'à 80 Mo) : l'haplogroupe à garder et la version se saisissent, la sous-branche est extraite **dans le navigateur** et seul l'extrait est envoyé.
  - L'extraction est la même partout (`server/phylo/yfull-extract.js`, utilisé aussi par le script `npm run yfull:extract`).

## [0.6.10] — 2026-12-07

### Ajouté
- **Rôles dans les arbres Y-SNP : Lecteur ou Contributeur.** À la validation d'une demande d'inscription (invité comme membre rattaché), la fiche affiche la liste des arbres Y-SNP avec, devant chacun, **Aucun accès** (par défaut) / **Lecteur** / **Contributeur** ; le choix est enregistré avec l'approbation (même transaction). Pour une demande déjà approuvée, le même bloc a un bouton « Enregistrer ».
- **Contributeur** : sur ses arbres seulement, bloc « Édition (contributeur) » de la fiche d'une branche — + Sous-branche, Modifier (branches ajoutées à la main), Déplacer, SNP ajoutés à la main, notes, historique ; ses changements sont journalisés à son nom. **La suppression d'une branche, l'import, la zone danger, les accès et les personnes rattachées restent à l'administrateur.**
- Administration → Phylogénie → **Accès des membres** : choix du rôle en donnant l'accès et colonne **Rôle** modifiable ; les accès existants deviennent « Lecteur ».

### Modifié
- Routes d'édition d'un arbre Y-SNP déplacées de `/api/admin/phylo/…` vers `/api/phylo/…` (`nodes/:id` PATCH, `nodes/:id/children`, `nodes/:id/snps`, `snps/:id`, `nodes/:id/notes`, `nodes/:id/history`), ouvertes à l'admin et aux contributeurs de l'arbre ; `DELETE /api/admin/phylo/nodes/:id` reste réservée à l'admin.

## [0.6.9] — 2026-12-07

### Ajouté
- **Module Y-SNP : édition manuelle de l'arbre par l'admin** (fiche d'une branche, bloc « Édition (administrateur) ») :
  - **+ Sous-branche** : nom, SNP (séparés par des virgules, alias après « / »), âges facultatifs, notes ; la branche est marquée « ajout manuel ». Un nom ou un SNP déjà présent dans l'arbre est refusé.
  - **Modifier** (branches ajoutées à la main) : nom et âges. Une branche de la source (YFull) garde son nom et ses âges ; ses notes restent modifiables.
  - **Déplacer** : choisir la nouvelle branche parente par recherche ; une boucle (sous elle-même ou sous une de ses sous-branches) et le déplacement de la racine sont refusés. Une branche de la source déplacée est marquée « déplacée à la main » ; « Rendre sa position à la source » la remet à sa place au prochain import.
  - **SNP** : « + Ajouter des SNP » sur toute branche ; un SNP ajouté à la main porte la marque « main » et se retire par « ✕ ». Les SNP de la source ne se retirent pas.
  - **Supprimer** : seulement une branche **sans sous-branche ni personne rattachée**, après avoir tapé **« supprimer cette branche »** (vérifié par le serveur). Une branche de la source supprimée revient au prochain import (avertissement).
  - **Historique** de la branche (ajouts, modifications, déplacements, SNP, notes) ; tout est écrit dans `phylo.change_log`.
- **Réimport YFull qui garde les changements manuels** : branches et SNP ajoutés à la main conservés (et jamais signalés « absents »), branche déplacée à la main laissée sous la parente choisie. Si la source contient désormais une branche ou un SNP du même nom, **la source l'emporte**. L'analyse avant import indique ce qui est conservé et ce qui est remplacé ; le tableau des arbres compte les ajouts manuels.
- **Personnes rattachées à une branche** (début du lot Y3) : personne de l'arbre familial ou nom libre, pays, région, lieu, tribu, source, notes ; visibles par l'admin seul. **Données génétiques (RGPD art. 9) : fonction verrouillée en production jusqu'à la conformité (V0.11)** — les routes répondent 403 ; seul un serveur de développement lancé avec `PHYLO_SAMPLES=on` (hors `NODE_ENV=production` et hors Render) l'ouvre, pour des tests avec des personnes fictives. Le journal ne garde que l'identifiant, jamais le contenu.
- **Zone danger** (Administration → Phylogénie) : supprimer un arbre d'haplogroupe entier en tapant **exactement le nom de sa racine** (ex. « J-SK1382 », vérifié par le serveur). Branches, SNP, notes, ajouts manuels, accès des membres et personnes rattachées sont effacés ; l'historique et la liste des imports restent ; l'arbre peut être réimporté.

## [0.6.8] — 2026-12-07

### Ajouté
- **Enfants d'un époux venu d'ailleurs** : sur la fiche d'un homme qui n'est dans aucun arbre (époux créé pour une femme de l'arbre), **« + Enfant »** crée un enfant commun au couple : père = lui, **mère = son épouse de l'arbre** (choisie d'office ; à choisir s'il a plusieurs épouses, obligatoire tant que le père n'est dans aucun arbre). L'enfant s'affiche **sous sa mère** (bouton « + » de sa case, liens pointillés dorés) et dans les fiches des deux parents ; l'arbre se centre sur lui après la création. Si le père entre plus tard dans un arbre, ses enfants y entrent avec lui.
- **Ordre des enfants affichés sous leur mère** (père dans aucun arbre) : « Position i sur n enfants de {{mère}} » avec **↑ Avant / ↓ Après** sur la fiche de l'enfant, comme pour les enfants d'un homme. Le même ordre vaut sous la mère dans l'arbre et dans les fiches des parents (sinon : année de naissance, puis création). Journal : action `reorder` avec la mère.
- **Téléphone et petite tablette (≤ 900 px) : fiche en panneau en bas de l'écran.** Toucher une personne (ou une branche Y-SNP) ouvre sa fiche dans un panneau par-dessus le bas de l'écran ; l'arbre remonte en haut et se centre sur la case touchée, au-dessus du panneau. Poignée : moitié → plein écran → réduit au nom ; « ✕ » ferme. Avant, la fiche était sous l'arbre, hors de l'écran. Ordinateur : inchangé.

### Modifié
- **Suppression d'une personne : confirmation explicite.** « Supprimer » ouvre un encadré dans la fiche ; le bouton **Supprimer définitivement** ne s'active que si l'admin tape **« supprimer cette personne »** (majuscules et espaces en trop tolérés). Le serveur vérifie la phrase à son tour (refus sinon) : un clic, un script ou une page ancienne ne peuvent rien supprimer.
- **« Retirer ce mariage » et « Retirer le père / la mère »** ne suppriment plus d'office le conjoint ou le parent resté seul (dans aucun arbre, sans enfant) : il est **gardé** (retrouvable par « Personne existante »), sauf si l'admin tape la même phrase dans l'encadré de confirmation. Message de résultat dans la page.

## [0.6.7] — 2026-12-07

### Ajouté
- **Module Y-SNP : trois vues du même arbre** — onglets **Liste | Arbre | Frise** sur la page `/ysnp/<arbre>` (vue mémorisée dans le navigateur). La sélection, les branches ouvertes, la recherche et « Masquer les paragroupes * » valent pour les trois vues ; la fiche de la branche reste à côté.
- **Vue Arbre** : une case par branche (nom, nombre de SNP, âge ≈ TMRCA), horizontale ou verticale, zoom et déplacement à la souris, « + / − » pour ouvrir une branche, « Tout voir », « Centrer la sélection », export PNG / SVG ; paragroupe en pointillé, branche absente de la dernière version YFull estompée ; chemin de la branche sélectionnée jusqu'à la racine en doré ; la recherche centre l'arbre sur la branche trouvée.
- **Vue Frise chronologique** : axe en années du calendrier (av. J.-C. / apr. J.-C.), une ligne par branche dans l'ordre de l'arbre ; trait de la formation à l'ancêtre commun (TMRCA), intervalles de confiance à 95 % en pâle, trait fin vers la branche parente ; bulle au survol avec les âges ; chemin de la branche sélectionnée en doré ; « âge inconnu » si YFull n'en donne pas.

## [0.6.6] — 2026-12-07

### Modifié
- **Accès des membres à l'arbre généalogique.** Un membre **accepté et rattaché** à une personne de l'arbre voit **tout l'arbre**, en lecture seule, **sans masquage des personnes vivantes**. Un invité, ou un compte approuvé mais pas encore rattaché, ne voit aucun arbre (page « En attente de rattachement »).
- **Première ouverture** (aucun affichage mémorisé dans le navigateur) : l'arbre s'ouvre « À partir de » l'**arrière-arrière-grand-père** du membre (4 générations au-dessus, ou le plus haut ancêtre connu), sa fiche sélectionnée et centrée ; il va plus loin avec « ↥ +1 génération au-dessus » ou « Arbre complet ». Ensuite, l'affichage qu'il laisse est conservé.
- **« Masquer cette personne aux membres »** (fiche → Modifier, admin) remplace la case « Consentement » pour l'affichage : une personne masquée n'est envoyée aux membres que sans nom (opposition RGPD). La fiche du membre lui reste toujours visible. Le tableau Administration → Arbres compte les personnes masquées aux membres.
- **Demandes d'inscription** : une demande approuvée comme invité (ou déjà rattachée) peut être **rattachée** (ou rattachée à une autre personne) depuis « Détails » ; le membre reçoit une notification.
- Base : colonne `tree.person.hidden_from_members` (ajout seulement, faux par défaut) ; la colonne `consent` est conservée mais ne sert plus à l'affichage.

## [0.6.5] — 2026-12-07

### Ajouté
- **Parents des conjoints, sans limite de générations.** Sur la fiche d'une épouse ou d'un époux venu d'ailleurs (hors de l'arbre), l'admin ajoute **« + Père »** et **« + Mère »** : une **personne existante** (recherche dans tous les arbres) ou une **nouvelle personne** (hors arbre). Chaque parent ajouté a sa propre fiche avec les mêmes boutons : on remonte ainsi sa lignée aussi loin que l'on veut. Quand le père et la mère sont connus, ils sont **mariés automatiquement** (si ce n'est déjà le cas).
- Un père choisi **dans un arbre** y fait entrer sa fille ou son fils (affiché parmi ses enfants, et toujours à côté de son conjoint) ; retirer ce père l'en fait sortir.
- **« Retirer le père / la mère »** : un parent créé depuis la fiche (sans arbre ni autre enfant) est supprimé avec le lien ; tout reste dans le journal (« Parent ajouté / retiré »).
- **Option « Parents des conjoints »** (vue Arbre, avec « Avec épouses », mémorisée) : le père ∞ la mère d'un conjoint venu d'ailleurs s'affichent **au-dessus de sa case**, reliés à elle, dans une bande réservée entre les générations (aucun chevauchement, horizontal et vertical). Un bouton **↥** sur leur case ouvre **Ma lignée** quand leur lignée remonte plus haut.
- **Ma lignée** fonctionne aussi pour une personne hors de l'arbre (conjoint, parent de conjoint) et indique la mère à chaque génération quand elle est connue ; bouton « Voir sa lignée » sur la fiche.
- **Enfants d'une femme de l'arbre** : quand des enfants l'ont pour mère (enregistrés sous leur père dans ce même arbre, dans l'arbre de son mari, ou hors arbre), un **« + »** apparaît sur sa case, comme pour un homme ; il les affiche sous elle (une génération, **liens en pointillés dorés**, partant du milieu du couple quand « Avec épouses » est choisi), « − » les cache. Pas de « + » sans enfant enregistré ; état mémorisé comme les autres branches.
- **« À partir de cette personne » : remonter génération par génération.** Bouton **« ↥ +1 génération au-dessus »** (bandeau du périmètre, et ↥ sur la case du haut de la vue Arbre) : le père, puis le grand-père… apparaissent au-dessus, **lignée directe seulement** (sans oncles ni cousins) ; « ↧ Retirer » enlève la génération du haut. Vues Arbre et Liste ; mémorisé avec le périmètre.
- **« Rattacher à ce couple les N enfants … sans mère indiquée »** (fiche, sous la ligne du conjoint, visible quand de tels enfants existent) : indique en une fois l'épouse comme mère des enfants du mari dont la mère n'est pas indiquée (action explicite, inscrite au journal).
- **Cases d'un couple rapprochées** (époux, épouses, parents d'un conjoint) : un petit espace seulement ; le signe du mariage est posé à cheval sur les deux cases — « ∞ » pour des cases côte à côte, « 8 » vertical pour des cases empilées (placé près de la barre de couleur pour ne pas cacher les noms).
- La recherche et le centrage trouvent les ascendants des conjoints (centrés sur la personne de l'arbre à côté de laquelle ils sont dessinés).

### Corrigé
- Module Y-SNP : une adresse d'arbre qui n'existe pas (pas encore importé) affichait « Accès à cet arbre non accordé » ; elle affiche maintenant « Arbre introuvable », avec l'indication « Administration → Phylogénie » pour l'admin.

## [0.6.4] — 2026-12-07

### Ajouté
- **Arbre généalogique : épouses, époux et mères.** Sur la fiche d'une personne, l'admin ajoute **une épouse ou un époux** : une **personne existante** (recherche dans tous les arbres, lettres arabes unifiées) ou une **nouvelle personne** (prénom, nom du père, nom de famille, statut ; elle n'entre dans aucun arbre et s'affiche à côté de son conjoint). Plusieurs épouses et remariages : rang, année, fin (divorce, veuvage), notes ; modification et retrait depuis la fiche.
- **Mère d'un enfant** : choisie parmi les épouses du père (« Choisir la mère », ou à la création d'un enfant). La fiche montre **Père et Mère** ; la fiche du père regroupe ses **enfants par mère** ; celle d'une épouse montre ses enfants.
- **Option « Sans épouses | Avec épouses »** (vues Arbre et Liste, mémorisée) : dans la vue Arbre, « Avec épouses » place chaque conjoint dans **une case de même taille à côté de la personne** (côte à côte en vertical, empilées en horizontal, « ∞ » entre elles), **bleue pour un homme, rose pour une femme**, contour continu ; un enfant dont la mère est connue part du milieu du couple ; clic sur la case → fiche du conjoint ; les couples sont espacés selon leur taille (aucun chevauchement), cadrage, mini-carte et export compris. Vue Liste : « ∞ prénoms » à côté du nom. « Sans épouses » : affichage inchangé. La recherche trouve aussi les conjoints venus d’ailleurs.
- Filiation libre (« bent … ») pour une personne dont le père n'est pas dans les arbres.
- Contrôles serveur : un homme et une femme, pas d’union avec un ancêtre, un descendant, un frère ou une sœur (même père ou même mère), pas de doublon ; la mère doit être une épouse du père. Retirer un mariage efface la mère des enfants du couple ; un conjoint créé pour ce mariage (sans arbre, sans enfant) est retiré avec lui. Tout est inscrit au journal.
- Le membre rattaché à l'arbre voit aussi les mères de sa lignée (mêmes règles de masquage que les ascendants).
- Base : table `tree.marriage`, colonnes `tree.person.mother_id`, `father_name_ar`, `father_name_lat` (ajouts seulement ; aucune donnée existante modifiée, aucune épouse créée automatiquement).

## [0.6.3] — 2026-12-07

### Ajouté
- **Module Y-SNP — phylogénie J-SK1382 (lot Y1)** : page **/ysnp** avec l'arbre de l'haplogroupe J-SK1382 (91 branches, 600 SNP, d'après YFull YTree v14.06, licence CC BY 4.0) : arbre dépliable (tout déplier / replier, paragroupes `*` grisés ou masqués), **recherche par branche ou SNP, alias compris** (ex. FGC30642), **fiche de branche** : SNP équivalents avec alias, âge de formation et TMRCA avec intervalle (années avant le présent et date approchée), chemin depuis J-SK1382, sous-branches, lien vers la page YFull, notes de l'admin (modifiables depuis la fiche, conservées aux réimports). Mention de la source et de la licence en bas de page. Français, anglais, arabe ; téléphone.
- **Administration → Phylogénie** : import d'un extrait YFull (analyse à blanc : nouvelles branches, âges modifiés, branches déplacées ou absentes, puis import en une transaction), accès des membres par arbre, derniers imports. Une branche absente d'une nouvelle version est signalée, jamais supprimée.
- **Outil d'extraction** `npm run yfull:extract -- J-SK1382` : télécharge l'arbre YFull depuis GitHub et écrit l'extrait d'un haplogroupe (branches, SNP, âges ; aucun échantillon).
- **Choix de l'espace à la connexion** (page `/start`) : un membre qui a accès à l'espace Msaken et à un arbre d'haplogroupe choisit ; avec un seul accès, il y va directement ; sans accès, « Mon espace ». Lien « J-SK1382 » dans l'en-tête et le menu du compte, bouton sur l'accueil.
- Schéma PostgreSQL `phylo` (`tree`, `node`, `snp`, `node_source`, `member_access`, `import_batch`, `change_log`), créé au démarrage ; aucune donnée insérée automatiquement.

## [0.6.2] — 2026-12-07

### Ajouté
- Page d'accueil : bouton doré **« Créer un compte »** (vers le formulaire d'inscription) à côté de « Se connecter », pour les visiteurs non connectés.
- Roadmap : **module Y-SNP** (phylogénie de l'haplogroupe J-SK1382 : arbre par SNP, échantillons, carte, récit des branches, routes migratoires), lots Y0 → Y7 ; « Contributions » devient V0.6.3.

## [0.6.1] — 2026-12-07

### Ajouté
- **Statistiques : visites de l'espace ydna** (application protégée) à côté de celles du site public. Chaque écran ouvert par un membre connecté est enregistré (date, écran, langue, compte ; pas d'adresse IP) ; les comptes admin ne sont pas comptés. Sélecteur **Tout / Site public / Espace ydna**, étiquette du site sur chaque page et chaque visite, indicateur « Membres actifs (7 jours) ».
- **Pays des visiteurs** : bouton 🔍 à côté de chaque IP, qui ouvre ipinfo.io dans un nouvel onglet (rien n'est envoyé avant le clic) ; liste des pays pour **attribuer un pays à une IP** (valable pour toutes ses visites, passées et futures ; modifiable ou effaçable) ; bloc **Visites par pays** (30 jours, IP sans pays dans « Non renseigné »).
- **Purger le journal des visites** : toutes les visites ou celles antérieures à une date, des deux sites ou d'un seul ; le nombre de visites concernées est affiché et confirmé avant la suppression. La purge automatique après 365 jours reste en place.

### Modifié
- Les visites faites depuis une copie locale (localhost, 127.0.0.1, fichier ouvert directement) ne sont plus enregistrées, ni par le site public ni par l'application ; celles déjà enregistrées (provenance localhost) sont supprimées au démarrage.
- Pages de confidentialité du site public (5 langues) : paragraphe « Espace membre » (écrans consultés enregistrés avec le compte ; données d'inscription).

### Corrigé
- Tableau de bord sur téléphone : le tableau des dernières visites ne fait plus déborder la page (il défile seul).

## [0.6.0] — 2026-12-07

### Ajouté
- **Inscription libre avec fiche de filiation** (`/signup`) : langue du compte (français, anglais, arabe : interface et messages), prénom et nom en arabe et/ou en latin, famille (liste des arbres ou « autre famille / je ne sais pas »), **filiation** — père, grand-père… aussi loin que la personne connaît, avec aperçu « X ben Y ben Z » —, précisions facultatives, e-mail, mot de passe et consentement (lien vers la politique de confidentialité). Protection anti-robots (champ piège) et 5 demandes par heure et par adresse IP.
- Le compte reste **en attente** : la connexion indique « demande en attente de validation » jusqu'à l'approbation de l'admin (« demande refusée » si elle est refusée).
- **Administration → Demandes d'inscription** (onglet avec compteur) : filtres En attente / Approuvées / Refusées / Toutes ; pour chaque demande, la fiche et des **suggestions** de personnes de l'arbre (même prénom, score = générations de la filiation qui correspondent) et de pères possibles, plus une recherche manuelle. Trois décisions : **approuver et rattacher** à une personne de l'arbre (le compte reçoit l'accès à l'arbre de sa famille ; une personne déjà rattachée à un autre compte est refusée), **approuver comme invité** (aucun accès aux arbres), **refuser** avec un motif facultatif. Une demande ne crée jamais de personne dans l'arbre. Les demandes refusées sont supprimées après 30 jours.
- **Notifications dans l'application** (cloche dans l'en-tête, vérifiée chaque minute) : nouvelles demandes pour les admins, décision pour l'utilisateur. Les e-mails correspondants (à l'admin, et à l'utilisateur dans sa langue) sont prêts mais ne partent que lorsque l'envoi d'e-mails est configuré.
- **Mon espace** (`/me`) : résultat de la demande — rattaché(e) à l'arbre (lignée complète en latin et en arabe, bouton « Voir ma fiche dans l'arbre ») ou invité(e) —, arbres accessibles, rappel de la demande. Après connexion, un membre arrive sur Mon espace, dans la langue de son compte ; changer de langue dans l'en-tête met à jour la langue du compte.
- Un membre **rattaché** voit sa propre fiche et celle de ses ascendants directs (père, grand-père…) même s’ils sont vivants sans consentement ; le reste de l’arbre suit la règle habituelle (vivants masqués).
- Utilisateurs : nouveaux statuts « En attente de validation » et « Refusé ».

### Modifié
- Nom de l'espace : « Espace Msaken » (« Msaken space », « فضاء مساكن ») au lieu de « Espace Msaken DNA », dans l'en-tête, l'accueil, le titre de l'onglet et les e-mails.

### Corrigé
- Sur téléphone, les liens de la liste des notifications étaient masqués par la règle qui cache les liens du menu.

## [0.5.6] — 2026-12-07

### Corrigé
- Vue **Arbre** : après un clic sur « Horizontal », le simple survol d'une case à la souris remettait l'arbre en vertical (les cases gardaient l'orientation de leur premier affichage). Le survol, le clic et le zoom utilisent maintenant toujours l'orientation en cours.

## [0.5.5] — 2026-12-07

### Ajouté
- **Arbre généalogique : agrandir la fenêtre de l'arbre** (toutes les vues) : une **poignée** sous l'arbre se tire vers le bas ou le haut pour changer sa hauteur (clavier : flèches, Maj + flèches par grands pas, Début pour revenir ; double-clic ou bouton « Hauteur par défaut ») ; la hauteur choisie est mémorisée. Bouton **« Agrandir / Réduire »** : l'arbre occupe toute la largeur de la fenêtre et la fiche passe en dessous (en-tête et menus restent visibles). Le plein écran est inchangé.
- **Affichage de chaque arbre mémorisé dans le navigateur** : en rouvrant la page, on retrouve l'arbre tel qu'on l'a laissé — personne sélectionnée, « À partir de / Jusqu'à cette personne », branches ouvertes, zoom et position (vue Arbre), branches et défilement (vue Site public), branches ouvertes (vue Liste), séparément pour chaque famille. Personnes supprimées entre-temps ignorées. Bouton **« ↺ Réinitialiser »** (avec confirmation) : remet à zéro sélections, zooms, positions et branches ouvertes de **tous** les arbres ; les préférences (vue, écriture, orientation, hauteur, largeur) sont gardées.
- Vue **Arbre** : boutons de zoom **− / 100 % / +** (sans molette, pavé tactile).
- **Ordre des frères et sœurs** (admin) : sur la fiche, « Position 2 sur 5 enfants de … » et boutons **↑ Avant / ↓ Après** ; toutes les vues suivent cet ordre. Nouvelle colonne `tree.person.sibling_order` (vide au déploiement : l'ordre d'import reste tant que rien n'est déplacé ; seuls les enfants du père concerné sont renumérotés) ; chaque déplacement est noté dans l'historique. Une personne qui change de père passe après ses nouveaux frères et sœurs.

### Corrigé
- Vue **Site public** : l'état « tout déplié » n'était pas mémorisé (la page revenait à l'affichage replié).

### Modifié
- **Affichage plus compact sur ordinateur** : vue **Arbre** avec cases moins hautes (34 px au lieu de 42 en arabe + latin, 24 au lieu de 30 avec une seule écriture), 3 px entre deux personnes voisines (au lieu de 6) et 28 px entre deux générations (au lieu de 40) ; vue **Liste** aux lignes resserrées. Mobile et vue « Site public » (copie exacte du site msaken) inchangés.
- **En-tête de la page Arbre resserré** : moins d'espace sous la barre du haut, entre « Arbre généalogique » et le nom de la famille, et avant les onglets (ordinateur et mobile).

## [0.5.4] — 2026-12-07

### Corrigé
- **Arbre El Gazzah en ligne** : la correction V0.5.1 (réimport identique au site public : 1 105 personnes, 1 racine ; Msaken 8) ne s'était jamais appliquée en production. Sa sécurité l'avait bloquée car 5 fiches (ID source 97 à 101) avaient été marquées « Décédé + ascendants ». Cette action est désormais tolérée : le réimport se fait, puis ces fiches retrouvent leur statut « décédé (admin) » et leur historique. Toute autre modification manuelle (nom, père, ajout, suppression, consentement) bloque toujours le réimport.

### Ajouté
- **Administration → Base de données et application** : bloc **Migrations de données** (appliquée, bloquée avec la raison, en échec, en attente), pour qu'un import bloqué ne passe plus inaperçu.

## [0.5.3] — 2026-12-07

### Ajouté
- **Administration → Base de données et application** (lecture seule) : taille de la base et part restante de l'offre gratuite Neon (jauge, alerte à 70 % et 90 %, limite `NEON_STORAGE_LIMIT_MB`, 512 Mo par défaut) ; état de l'application (version, Node, durée de fonctionnement, mémoire, informations Render) ; chiffres officiels Neon et Render si les clés facultatives `NEON_API_KEY` / `NEON_PROJECT_ID` / `RENDER_API_KEY` sont définies ; liste des tables (schémas `public` et `tree`) avec affichage paginé des données ; export d'une table en CSV ou de toutes les tables en ZIP (CSV + JSON). Mots de passe, jetons et secrets masqués à l'écran et dans les exports.

## [0.5.2] — 2026-12-07

### Ajouté
- Onglet **« Site public »** de la page Arbre : affichage **identique** à `msaken_tree.html` du site public — même bibliothèque (copie exacte de Treant.js 1.0 utilisée par le site, `web/src/vendor/treant/`), mêmes réglages, mêmes cases bleu/rose, cases jaunes pour les personnes repliées, boutons **+ / −** (au départ seuls la racine et ses enfants sont visibles, état mémorisé), même fenêtre au clic (nom, ID, رجل/امرأة, الأب, الجدّ, commentaire, photo). En plus : le clic ouvre la fiche (édition pour l'admin), la recherche déplie et centre la personne, **Replier** / **Tout déplier**. Les photos pointent vers le dossier `msaken/img/` (sur le site public, le lien `/img/…` ne les trouve pas).
- **À partir de cette personne** / **Jusqu'à cette personne** (boutons au-dessus de la fiche) : afficher seulement la descendance d'une personne, ou la lignée de ses ancêtres jusqu'à elle, dans toutes les vues ; bandeau avec le nombre de personnes et **Arbre complet** pour revenir.
- **Plein écran** (bouton dans la barre de l'arbre ; Échap pour sortir ; sur iPhone, l'arbre occupe toute la page).
- **Export de la vue Arbre** en **PNG** et **SVG** : toutes les branches ouvertes (pas seulement la partie visible), couleurs de l'écran, personnes vivantes anonymes comme à l'écran.

### Modifié
- Vue **Arbre** plus **compacte** sur ordinateur (cases et espaces entre lignes et générations réduits).
- **Mobile** : en-tête de la page arbre resserré, onglets défilants, recherche sur toute la largeur, bouton plein écran en icône, mini-carte et aide masquées, boutons + / − plus grands au toucher, arbre en **vertical** par défaut sur téléphone.
- API de l'arbre : la fiche transmet aussi la photo et l'identifiant d'origine (affichés dans la fenêtre « Site public »). Aucune donnée d'arbre n'est insérée ni modifiée par cette version.

## [0.5.1] — 2026-12-07

### Corrigé
- **Arbre El Gazzah importé incorrectement** (diagnostic par comparaison avec la page publique `msaken_tree.html?tree=gazzah` du dépôt *msaken*) : l'import lisait le père d'identifiant **0** comme « pas de père », ce qui détachait la branche de محمّد (id 1, fils de حسن id 0) — **478 personnes** — en arbre séparé ; et il importait **41 personnes que le site public n'affiche jamais** (père absent du fichier), d'où 28 racines au lieu d'une. L'arbre El Gazzah est **supprimé puis réimporté une seule fois** au démarrage suivant le déploiement (script `2026-12-07-tree-gazzah-reimport`) : **1 105 personnes, une seule racine**, identiques fiche par fiche au site public (pères, noms, genres, commentaires, photos, ordre des enfants). Les 41 personnes écartées sont listées dans le journal des modifications (action `reimport`). Garde-fou : si une fiche Msaken ou El Gazzah a été modifiée à la main, le réimport n'est pas fait et rien n'est changé (message `[seed] … bloqué`).
- Arbre **Msaken** : 8 personnes comme sur le site public (علي, id 255, dont le père n'est pas dans `msaken.json`, est retiré).

### Modifié
- Vue **Arbre** : un arbre à une seule racine commence directement par l'ancêtre (محمّد), sans la case du nom de famille au-dessus, comme sur le site public.
- **Import d'un arbre** : par défaut, seuls la racine et ses descendants sont importés, **comme sur le site public** (case à cocher dans Administration → Arbres) ; l'analyse indique les personnes écartées. L'identifiant 0 est un père valide.

## [0.5.0] — 2026-12-06

### Ajouté
- **Édition de l'arbre par l'admin**, depuis la fiche d'une personne : **+ Enfant**, **+ Frère / sœur** (ou nouvelle racine), **Changer le père** (recherche du nouveau père ; la personne est déplacée avec toute sa descendance ; une boucle — rattacher quelqu'un sous son propre descendant — est refusée par le serveur), **Supprimer** (seulement une personne sans enfants ; la fiche reste dans le journal des modifications), **Historique** des actions sur la fiche. Les vues se mettent à jour immédiatement, l'arbre garde ses branches ouvertes et se centre sur la personne ajoutée ou déplacée.
- Avertissement sur la fiche d'un **ancêtre commun à plusieurs arbres** (Msaken et El Gazzah) : une modification apparaît dans chacun.
- **Interface en français, anglais et arabe** : sélecteur de langue dans l'en-tête (FR · EN · ع) et dans le profil, choix mémorisé (sinon langue du navigateur) ; l'arabe s'affiche **de droite à gauche** sur toute l'application ; dates au format de la langue ; messages d'erreur du serveur traduits ; **liens de parenté** dans les trois langues (frère, oncle paternel, cousin germain… / brother, paternal uncle, 1st cousin… / أخ، عمّ، ابن عمّ…). Le lien « Site public » ouvre la page dans la même langue. Les documents de pilotage (roadmap, changelog, manuel) restent en français.
- Contrôle des traductions : `npm run i18n:check` (liste les textes sans traduction anglaise ou arabe).

### Modifié
- Accueil : le bouton principal ouvre l'arbre généalogique (le tableau de bord est réservé à l'admin).
- Lien de parenté : quand deux personnes n'ont pas d'ancêtre commun dans les données, seul ce constat est affiché.

## [0.4.0] — 2026-12-06

### Ajouté
- **Affichages modernes de l'arbre** (sélecteur sur la page, en plus de la liste) : **Arbre** interactif (cartes, liens courbes, déplacement/zoom, dépliage animé, lignée en doré au survol, mini-carte, horizontal/vertical, lecture de droite à gauche en arabe) ; **Éventail** solaire zoomable (générations en anneaux, couleurs par branche avec légende) ; **Ma lignée** (récit de l'ancêtre fondateur à la personne, génération par génération) avec **lien de parenté** entre deux personnes (frère, oncle, cousin germain, cousin au n-ième degré, décalage de générations) ; **Poster** radial de toute la famille avec export PNG/SVG ; **Galaxie 3D** (chargée à la demande). Vues chargées à la demande (d3 ; moteur 3D séparé) ; une vue en erreur n'empêche pas les autres de s'afficher.
- **Arbre généalogique** (page « Arbre généalogique », lien dans l'en-tête pour les membres connectés) : arbre dépliable sur toutes les générations, noms en **arabe (RTL), latin ou les deux**, recherche tolérante (arabe sans voyelles, latin sans accents), centrage sur une personne, nombre de descendants, fiche personne avec lignée « فلان بن فلان » / « X ben Y », père, enfants, notes ; personnes non rattachées regroupées.
- **Import initial automatique des arbres Msaken et El Gazzah** (noms arabes) par un script exécuté **une seule fois** au démarrage suivant le déploiement (`server/tree/seeds/`) : données recopiées dans le dépôt (`server/tree/seeds/data/msaken.json` 9 personnes, `gazzah.json` 1 146 personnes, 25 générations, depuis le dépôt *msaken*) ; garde-fous contre la double insertion : table `app_migrations`, famille déjà existante ignorée (conservée telle quelle), verrou PostgreSQL contre deux démarrages simultanés, transaction unique (rien n'est écrit en cas d'erreur). Les ancêtres communs sont stockés une seule fois et rattachés aux deux arbres.
- Schéma PostgreSQL `tree` : familles, personnes (ancêtres communs partagés entre familles), appartenance, accès des membres, lots d'import, journal des modifications.
- **Import** (Administration → **Arbres**) : JSON de l'arbre actuel ou CSV exporté de SQL Server (séparateur détecté, guillemets gérés) ; analyse à blanc (racines, pères absents, doublons, présumés décédés, exemples de translittération) puis import transactionnel ; réimport sans doublons ; les fiches modifiées à la main ne sont pas écrasées ; un import ne fait jamais repasser une personne « décédée » en « inconnue ».
- **Translittération arabe → latin** à la tunisienne (dictionnaire couvrant les 442 prénoms de l'arbre, règles pour « عبد … » et « … الدين », repli lettre à lettre) ; noms latins marqués « automatiques » et corrigeables.
- **Vie privée** : règle « présumé décédé » (≥ 4 générations de descendants, décès mentionné, date ancienne) ; les autres personnes sont masquées **côté serveur** pour les membres (« Personne vivante », sans nom ni notes) sauf consentement.
- Édition admin d'une fiche (prénoms, genre, statut vivant/décédé, consentement, années, mère, notes) avec historique ; action « **Décédé + ascendants** ».
- Accès des membres par famille (donner / retirer dans Administration → Arbres) ; un membre ne voit que les arbres accordés, l'admin voit tout.

## [0.3.0] — 2026-12-06

### Ajouté
- **E-mail par l'API Gmail (HTTPS)** : Administration → **E-mail** ; client OAuth Google saisi dans l'interface, bouton « Connecter le compte Gmail » (compte d'envoi dédié, scope `gmail.send` uniquement), statut de connexion, déconnexion, e-mail de test, guide Google Cloud pas à pas avec URI de redirection copiable. Secret client et jeton chiffrés (AES-256-GCM), jamais renvoyés au navigateur.
- **Gestion des utilisateurs** (Administration → **Utilisateurs**) : création par l'admin (e-mail, nom, rôle), statuts Invité / Actif / Désactivé, dernière connexion, changement de rôle, désactivation (sessions fermées immédiatement), réactivation, suppression, renvoi du lien. Garde-fous : l'admin ne peut ni se rétrograder, ni se désactiver, ni se supprimer.
- **Invitation et définition du mot de passe** : e-mail d'invitation avec lien valable 24 h à usage unique → page `/set-password` ; si l'e-mail ne part pas, le lien est affiché à l'admin pour transmission.
- **Mot de passe oublié** (`/forgot-password`), réponse neutre ; définir un mot de passe par lien valide l'adresse e-mail.
- Modèles d'e-mails HTML en français (invitation, réinitialisation, test).

### Modifié
- **Envoi d'e-mails mis en pause** (Render bloque le SMTP, choix du fournisseur reporté) : les liens d'invitation et de mot de passe s'affichent à l'admin avec les boutons « Copier le lien » et « Envoyer avec ma messagerie » (message pré-rempli) ; bandeau « en pause » dans l'onglet E-mail et sur la page « Mot de passe oublié ».
- Inscription libre fermée : les comptes sont créés par l'admin (bootstrap du premier admin via `/login?signup=1`). Comptes désactivés refusés à la connexion.
- Manuel technique : section E-mail (API Gmail, diagnostic des erreurs), comptes utilisateurs, incidents.
- Roadmap : envoi des e-mails par l'API Gmail (HTTPS) au lieu du SMTP bloqué par Render ; V0.3.0 = Gmail API + création des utilisateurs par l'admin + lien de définition du mot de passe ; inscription libre reportée en V0.3.x ; V0.4.0 = arbre de la famille Gazzah (arabe et latin).

### Supprimé
- Paramétrage SMTP (ports SMTP bloqués par Render) ; l'ancien réglage SMTP est effacé de la base au démarrage.

## [0.2.2] — 2026-12-06

### Ajouté
- **Manuel d'administration technique** (`docs/MANUEL_ADMIN_TECHNIQUE.md`) : Render, Neon, GitHub (création, paramétrage, inspection, sauvegardes, rotation des secrets), gouvernance de l'application (rôles, versions, données, incidents, contrôles périodiques), services Google, liens rapides.
- Onglet **Manuel technique** dans Administration (admin uniquement).

### Modifié
- Documents affichés dans Administration : les liens relatifs renvoient vers GitHub et s'ouvrent dans un nouvel onglet.

## [0.2.1] — 2026-12-06

### Modifié
- Roadmap, module Arbre généalogique : décisions intégrées (accès après validation, un arbre par famille, personnes vivantes masquées sauf consentement, import CSV SQL Server et JSON de l'arbre actuel) ; plan de reprise de l'arbre existant (§H) ; l'admin tranche les revendications concurrentes ; un membre ne voit que l'arbre de sa famille.
- Documentation de reprise sur un autre PC (`docs/claude/`) mise à jour : V0.2, versioning, administration, module Arbre.

## [0.2.0] — 2026-12-06

### Ajouté
- Rôles `admin`, `dataadmin` (périmètre à définir) et `user` ; l'administrateur est désigné par la variable `ADMIN_EMAILS` (par défaut `ALLOWED_EMAILS`), sans mot de passe dans le code.
- Administration réservée à l'admin (contrôle côté serveur) : onglets **Roadmap**, **Changelog** et **E-mail (SMTP)**.
- Paramétrage SMTP de type Gmail (expéditeur, serveur, port, chiffrement, identifiant, mot de passe d'application) : mot de passe chiffré AES-256-GCM en base, en écriture seule, jamais journalisé ; bouton d'envoi d'un e-mail de test.
- Badge circulaire aux initiales en haut à droite, avec panneau compte : nom, « À propos », e-mail, rôle, ancienneté, liens, version `Vx.y.z`.
- Page **Mon profil et paramètres** (nom affiché, texte « À propos »).
- Versioning : script `npm run release` (patch / minor / major) et hook `pre-push` qui bloque un push sans nouvelle version.
- Roadmap : module **Arbre généalogique** spécifié en détail (V0.4 à V0.7 : modèle de données, parcours « Ma lignée », validation admin, édition, import en masse, affichage), non développé.

### Corrigé
- Adresse IP des visiteurs : la vraie adresse est enregistrée au lieu de celle du relais interne Render (10.x.x.x).
- Limite anti-abus des visites : appliquée par visiteur et non plus globalement (des visites pouvaient être perdues en cas d'affluence).

### Modifié
- Les statistiques de visites sont réservées au rôle admin.

## [0.1.0] — 2026-12-05

### Ajouté
- Application React 19 + Node 22/Express 5 + PostgreSQL (Neon, Francfort), hébergée sur Render (`ydna.onrender.com`).
- Connexion e-mail + mot de passe et Google (Better Auth) ; inscription limitée à `ALLOWED_EMAILS`.
- Tableau de bord des visites du site statique (totaux, 30 derniers jours, pages, dernières visites) ; purge automatique après 365 jours.
- Site statique : envoi des visites à l'API (en parallèle de Google Sheets pendant la transition).
