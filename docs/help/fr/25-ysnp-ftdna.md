---
id: ysnp-ftdna
title: Phylogénie Y-SNP — balayage FTDNA
audience: member
page: ysnp
order: 28
keywords: ftdna | familytreedna | discover | balayage | balayer | comparer | comparaison | branches inconnues | yfull | nouvelles branches | découpage | douteuse | proposition | propositions | accepter | refuser | nom ftdna | couverture | non balayé | pourcentage | robots.txt | arbre ftdna | créer l’arbre ftdna | sans yfull | âges ftdna | ancêtres | fichier json | fichiers json | envoyer des fichiers | lire des fichiers | sauvegarde de l’arbre ftdna | comparer avec yfull | yfull vers ftdna | ftdna vers yfull | sans lecture | deux sens | propositions de balayage | priorité | prochaine étape | j-l192 | branches voisines
questions: Comment comparer une branche avec l’arbre de FamilyTreeDNA ? | Que veulent dire « retrouvée », « arbre seulement » et « non balayée » ? | Comment ajouter à l’arbre une branche que FTDNA connaît et YFull non ? | Comment annuler une branche ajoutée depuis FTDNA ? | La lecture de FTDNA est-elle permise ? | Comment créer un arbre FTDNA sans arbre YFull ? | Comment envoyer des fichiers JSON FTDNA téléchargés à la main ? | Comment ajouter à l’arbre FTDNA les branches que YFull connaît ? | Quelle branche balayer ensuite chez FTDNA ?
---

## Lancer un balayage
Sur la fiche d’une branche, **🧭 Balayage FTDNA** ouvre la comparaison de cette branche et de ses sous-branches avec l’arbre de FamilyTreeDNA (FTDNA Discover). L’onglet **Lecture FTDNA** (administrateur) :

1. Indiquez la **branche FTDNA de départ** : son nom (J-L192) ou son adresse (…/y-dna/J-L192/story). Elle doit correspondre à la branche choisie dans l’arbre.
2. **Estimer** lit un seul fichier : nombre de branches annoncées par FTDNA, branches déjà lues, SNP en commun avec la branche de l’arbre, durée estimée.
3. Fixez le **nombre de fichiers à lire au plus**, cochez l’avertissement, puis **Lancer le balayage**. La lecture se fait sur le serveur, branche par branche, **un fichier par seconde au plus**, avec une barre de progression et **Arrêter**.

Une lecture arrêtée ou limitée **reprend là où elle s’est arrêtée** : les branches déjà lues dans la même version de l’arbre FTDNA ne sont pas redemandées.

**Avertissement.** FTDNA demande aux programmes de ne pas lire ces fichiers (fichier robots.txt) et ne publie pas son arbre sous licence libre. La lecture se fait à la demande de l’administrateur et sous sa responsabilité, sous le nom de l’application ; elle s’arrête dès que FTDNA refuse. Seuls la structure et les âges sont gardés : noms, branche parente, sous-branches, SNP et alias, âges (formation, TMRCA), chaîne des ancêtres, version de l’arbre FTDNA. Rien de ce qui est dans la base n’est envoyé à FTDNA.

## Lire la synthèse
L’onglet **Synthèse** montre, pour la branche choisie :
- les **branches de l’arbre** sous elle, avec une barre et des pourcentages : **retrouvées chez FTDNA**, **connues de l’arbre seulement** (balayées, mais FTDNA ne les a pas), **pas encore balayées** (leur partie de l’arbre FTDNA n’a pas encore été lue) ;
- la **lecture FTDNA** : branches lues sur le nombre annoncé par FTDNA ;
- les **branches FTDNA** placées sous elle : retrouvées, FTDNA seulement, qui découpent une branche, douteuses, introuvables ;
- le détail **par sous-branche** (cliquez un nom pour détailler, ↗ pour la voir dans l’arbre) ;
- les **fichiers pas encore lus**.

Dans la barre d’outils de l’arbre, **🧭 Balayage FTDNA** colore les branches : vert retrouvée, orange arbre seulement, gris non balayée.

## Décider des propositions
La comparaison cherche chaque branche FTDNA **seulement sous la branche de l’arbre où se trouve sa branche parente**, par ses SNP et leurs alias (les SNP récurrents sont écartés). L’onglet **Propositions** les range :
- **FTDNA seulement** : aucun SNP dans l’arbre. **Accepter** crée la branche sous la branche indiquée : branche manuelle, gardée par les mises à jour YFull, avec ses SNP absents de l’arbre ; les branches de l’arbre que FTDNA place dessous passent sous elle ;
- **Découpent une branche** : ses SNP sont sur la branche du dessus. **Accepter** crée la branche et y descend ces SNP ;
- **Douteuses** : trop peu de SNP en commun. Choisissez **C’est cette branche** ou **Nouvelle branche** (puis Accepter) ;
- **Retrouvées** et **Introuvables (404)** : pour information.

Rien n’est écrit dans l’arbre sans votre décision. **Refuser** écarte une proposition ; ↺ la remet à décider.

## Annuler et noter les noms
Chaque branche ajoutée est une opération du **journal de l’arbre** : **↶ Annuler** la retire, remet ses SNP et ses sous-branches à leur place, et la proposition revient « à décider ». L’annulation est refusée si des personnes ou des kits y sont rattachés, ou si une modification plus récente en dépend.

**Noter les noms FTDNA** (Synthèse) note le nom FTDNA des branches retrouvées sous un autre nom : il s’affiche sous le nom de l’arbre (option **Noms FTDNA**). Un nom donné à la main n’est jamais remplacé ; l’opération s’annule depuis le journal.

## Bon à savoir
- **↻ Recomparer** refait la comparaison avec l’arbre tel qu’il est maintenant, sans lire FTDNA.
- Un seul balayage à la fois ; le journal garde chaque balayage (branche, état, nombre de fichiers lus, version).
- La synthèse et les propositions sont visibles des contributeurs de l’arbre ; la lecture et les décisions sont réservées à l’administrateur.

## L’arbre FTDNA
**Administration → Phylogénie → 🧭 Arbre FTDNA** tient **un seul arbre « ftdna »**, construit avec toutes les branches lues chez FTDNA. Il ne demande **aucun arbre YFull** :

1. **Balayer FTDNA depuis une branche** : nom ou adresse de la branche de départ, **Estimer**, puis **Lancer le balayage** (mêmes règles et même avertissement que plus haut).
2. À la fin du balayage, l’arbre FTDNA est **créé ou mis à jour** : les branches lues sous la branche de départ s’ajoutent ou se mettent à jour, et la **chaîne de ses ancêtres** (donnée par FTDNA) les rattache à la racine de FTDNA. Un ancêtre pas encore lu est une branche sans SNP, avec son âge.
3. Chaque nouveau balayage, depuis une autre branche, **agrandit** le même arbre.

Depuis la fiche d’une branche d’un autre arbre (**🧭 Balayage FTDNA**), la case **Mettre à jour l’arbre FTDNA à la fin du balayage** (cochée par défaut) fait de même en plus de la comparaison.

Règles de mise à jour, comme pour YFull : les **modifications faites à la main sont gardées** ; une branche que FTDNA n’a plus est **signalée** (absente de la source), jamais supprimée. **Aperçu de la mise à jour** montre ce qui changerait, puis **Appliquer la mise à jour**.

Les **âges** de FTDNA (années de notre ère) sont convertis en **années avant le présent** (1950), comme ceux de YFull. L’arbre FTDNA est lu par l’administrateur et les contributeurs, modifié par l’administrateur ; il s’affiche par fenêtre quand il est grand, et la recherche se fait sur le serveur. L’**arbre de référence** des autres arbres (FTDNA par défaut, ou YFull) se choisit dans Administration → Phylogénie → « 🧭 Arbre de référence » (voir l’aide de l’administration de la phylogénie).

### Fichiers JSON envoyés et sauvegarde
- **📂 Lire des fichiers JSON FTDNA** (carte « 🧭 Arbre FTDNA ») : envoyez des fichiers de branches enregistrés vous-même depuis FTDNA Discover (lien **fichier JSON** de chaque branche, à côté de « histoire de la branche », ou `https://discover.familytreedna.com/resources/y-dna/J-L192.json`). Ils sont lus comme ceux d’un balayage, **sans que SmartDNA ne lise rien chez FTDNA** ; 3 Mo au plus par fichier, 2 000 fichiers au plus par envoi.
- Pour chaque branche de départ envoyée, SmartDNA dit si sa partie est **complète** (toutes ses sous-branches envoyées) ou donne la liste des **sous-branches à lire**, avec leur lien JSON. Une partie complète peut servir d’**arbre de référence** ; une partie incomplète est vérifiée de nouveau à chaque envoi. L’envoi apparaît dans « Derniers balayages FTDNA » (📂). La case **Mettre à jour l’arbre FTDNA ensuite** construit l’arbre à la fin.
- **💾 Télécharger en JSON** (tableau des arbres) sauvegarde aussi l’arbre FTDNA, modifications faites à la main comprises ; le fichier est écrit par morceaux. Restauré sous l’identifiant `ftdna` alors qu’il n’existe plus d’arbre FTDNA, il redevient l’arbre FTDNA.

### Propositions de balayage
La carte « 🧭 Arbre FTDNA » montre **🎯 Propositions de balayage** : la **branche prioritaire** (J-L192 par défaut) et ses sous-branches, puis son **parent** (ce qui ajoute ses branches sœurs), puis chaque **ancêtre** à son tour, d’après la chaîne d’ancêtres donnée par FTDNA, jusqu’à la branche **Remonter jusqu’à** (J-M172 par défaut). **Modifier** change ces deux branches.

Pour chaque étape : état (**✓ complète**, **partielle**, **pas lue**), branches lues sur celles annoncées par FTDNA, branches à lire et durée estimée ; la **prochaine étape** est signalée. **🧭 Balayer** ouvre le formulaire de balayage sur cette branche (rien n’est lu avant votre confirmation) ; **Fichiers à lire** donne les liens JSON des fichiers manquants, pour les télécharger et les envoyer vous-même (📂). Les branches déjà lues ne sont jamais relues.

### Arbre complet compilé par ftdnastat
**📦 Arbre complet compilé par ftdnastat** (carte « 🧭 Arbre FTDNA ») importe tout l’arbre Y de FamilyTreeDNA tel que le publie chaque jour le site ftdnastat (licence CC BY 4.0 ; crédit affiché : *Data by FamilyTreeDNA, processing by ftdnastat*). **Mettre à jour depuis ftdnastat** télécharge les fichiers **seulement sur votre clic** (aucune mise à jour automatique), vérifie leur taille et leur empreinte SHA-256, puis écrit les branches et, pour chacune, le **nombre de tests par pays** et la correspondance avec YFull (nom, âges). Une version déjà importée n’est pas réimportée (case **Importer même si la version est déjà importée**). Cases : **Avec l’index des SNP** (10 Mo : noms YFull des SNP) et **Mettre à jour l’arbre FTDNA ensuite**. **Envoyer les fichiers téléchargés** importe les trois fichiers enregistrés vous-même (`ydna_tree.json.gz` obligatoire, `snp_index.tsv.gz`, `datapackage.json`).

- Une branche lue chez FTDNA Discover (balayage, fichier) dans une **version plus récente** est gardée telle qu’elle a été lue ; une branche d’un import précédent absente du nouveau fichier est signalée absente.
- **Portée de l’arbre FTDNA** : tout l’arbre Y (plus de 110 000 branches et 900 000 SNP) est trop gros pour l’arbre FTDNA de l’application. Seules les branches de ftdnastat **sous la branche de portée** (J-M172 par défaut) et ses ancêtres y entrent ; les branches lues chez FTDNA Discover y restent. **Modifier** change cette branche ; mettez ensuite à jour l’arbre FTDNA (une branche sortie de la portée est signalée absente, jamais supprimée). Vide = tout le chromosome Y, seulement avec beaucoup de mémoire.
- **Liens des fichiers** : à côté du bouton, « Fichiers lus » donne l’adresse de chaque fichier (`https://ftdnastat.github.io/data/latest/ydna_tree.json.gz`, `snp_index.tsv.gz`, `datapackage.json`), pour les télécharger vous-même.
- **Source « FTDNA directement (Y-DNA Haplotree, sans âges) »** : SmartDNA lit l’arbre public de FamilyTreeDNA (`https://www.familytreedna.com/public/y-dna-haplotree/get`) avec **une seule requête**, celle que fait la page de FTDNA. Cette page n’a ni chargement progressif ni pagination : la réponse contient tout l’arbre. Bouton **Lire l’arbre chez FTDNA**, seulement sur votre clic. Comptez environ 10 minutes : le serveur de FTDNA envoie lentement, et la lecture s’arrête si plus rien n’arrive pendant 3 minutes. On y trouve les branches, leurs SNP et le nombre de tests par pays, mais **aucun âge ni synonyme de SNP** : les âges et synonymes déjà connus (FTDNA Discover, ftdnastat) sont gardés, rien n’est inventé. Les noms de famille, positions et allèles ne sont pas lus. Le même contenu n’est pas réimporté. Vous pouvez aussi envoyer la réponse enregistrée depuis votre navigateur (`y-dna-haplotree.json`, JSON ou .gz). La ligne **Contrôles** donne le nombre de SNP, les noms en double, les parents introuvables (import refusé), les enfants incohérents et les SNP présents sur plusieurs branches.
- Les **nombres de tests** restent disponibles pour toutes les branches : la fiche d’une branche (arbre FTDNA ou autre arbre, d’après son nom FTDNA) montre **Tests chez FamilyTreeDNA** : tests sur la branche (dont Big Y), avec ses sous-branches, les 6 premiers pays (**cette branche** ou **avec les sous-branches**), l’âge FTDNA Discover et la correspondance YFull. Ces nombres sont des totaux publics ; aucun kit n’est importé.

## Comparer FTDNA et YFull, dans les deux sens
Aucune de ces comparaisons ne lit quoi que ce soit sur Internet.

**YFull → FTDNA.** Sur l’arbre FTDNA, la fiche d’une branche propose **⇄ Comparer avec YFull**. L’onglet **Comparaison YFull** compare la branche et ses sous-branches avec l’arbre YFull complet de SmartDNA, à partir de la branche YFull de même nom (modifiable). Les écrans sont ceux du balayage, en mots YFull : **Retrouvées chez YFull**, **YFull seulement**, **Découpent une branche**, **Douteuses**. **Accepter** une branche « YFull seulement » la crée dans l’arbre FTDNA (branche manuelle, gardée quand l’arbre FTDNA est mis à jour, source YFull, avec ses SNP) ; **Noter les noms YFull** ajoute le lien YFull aux branches retrouvées sous un autre nom.

**FTDNA → YFull** (ou tout autre arbre). Le balayage FTDNA existe toujours ; l’onglet **Lecture FTDNA** propose en plus **⇄ Comparer sans lire FTDNA** : la comparaison se fait avec les branches FTDNA **déjà lues** (balayages, fichiers envoyés), à partir d’une branche déjà lue. Les branches que FTDNA connaît et que l’arbre n’a pas deviennent des propositions, comme après un balayage.

Chaque comparaison est inscrite au journal de l’arbre ; chaque branche acceptée s’annule depuis le journal (↶ Annuler). Une comparaison ne compte jamais comme une partie de FTDNA lue jusqu’au bout pour l’arbre de référence.
