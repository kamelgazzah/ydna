---
id: ysnp-contribuer
title: Phylogénie Y-SNP — contribuer (contributeur)
audience: contributor
page: ysnp
order: 22
keywords: contributeur | lecteur | rôle | modifier | éditer | ajouter | sous-branche | branche | nouvelle branche | déplacer | snp | ajouter un snp | retirer | notes | historique | import | réimport | manuel | supprimer | découper | découpage | scinder | diviser | nouveau nœud | sous-groupe | annuler ce découpage | commentaire | insérer | insertion | intercaler | branche parente | nouvelle branche parente | branche intermédiaire | sœurs | annuler cette insertion | ajouter un pays | retirer un pays | source du pays | journal | journal de l’arbre | journal des modifications | qui a modifié | dernières modifications | export csv | renommer | nouveau nom | ancien nom | garder son nom | annuler | défaire | ↶ annuler | annulation | revenir en arrière | état d’avant | comparer | comparer avec une liste | liste de snp | snp manquants | snp en trop | concordance | mettre en accord
questions: Comment ajouter une sous-branche ? | Comment ajouter un SNP à une branche ? | Pourquoi je ne peux pas supprimer une branche ? | Comment découper une branche en créant une sous-branche avec certains de ses SNP ? | Comment insérer une branche parente entre une branche et sa parente ? | Comment déplacer une branche sous une autre ? | Comment ajouter un pays à une branche ? | Qui a modifié l’arbre Y-SNP, et quand ?
---

## Lecteur ou contributeur
L’administrateur donne à chaque compte un rôle par arbre Y-SNP : **Lecteur** consulte, **Contributeur** peut aussi modifier. Le contributeur voit le bloc **Édition (contributeur)** en bas de la fiche d’une branche. Toutes ses modifications sont enregistrées à son nom dans l’**Historique**.

## Ajouter une sous-branche
**+ Sous-branche** : nom (ex. J-FT123456), SNP séparés par des virgules (alias après « / », ex. FT123456/Y98765), âges facultatifs en années avant le présent, notes. Un nom ou un SNP déjà présent dans l’arbre est refusé. La branche porte la marque « ajout manuel ».

**Paragroupe automatique** : quand une branche reçoit sa première sous-branche (ajout, déplacement, découpage, insertion), son paragroupe « * » est créé avec elle (ex. J-FGC32618 → J-FGC32618*, échantillons de J-FGC32618 dans aucune de ses sous-branches) : sans SNP, ses âges suivent le TMRCA de la branche. Il est retiré quand la branche n’a plus de sous-branche ; un paragroupe venu de YFull n’est jamais touché.

## Modifier ou déplacer
- **Modifier** : nom et âges d’une branche ajoutée à la main. Une branche venue de YFull garde son nom et ses âges.
- **Déplacer** : cherchez la nouvelle branche parente. Une branche ne peut pas aller sous elle-même ni sous une de ses sous-branches ; la racine ne se déplace pas. Une branche YFull déplacée reste à sa nouvelle place aux imports suivants (« Rendre sa position à la source » annule).

## Ajouter ou retirer des SNP
**+ Ajouter des SNP** sur n’importe quelle branche. Les SNP ajoutés à la main portent la marque « main » et se retirent par ✕ ; ceux de YFull ne se retirent pas.

Avant l’ajout, chaque SNP est cherché dans tout l’arbre (nom et alias, majuscules, espaces et tirets ignorés) : **nouveau** → ajouté ; **déjà sur cette branche** → ignoré ; **déjà sur une autre branche** → rien n’est fait sans votre choix, SNP par SNP : **Déplacer ici** (il quitte l’autre branche, qui doit garder au moins un SNP) ou **↻ Récurrent** (la même mutation apparue dans une autre lignée : il reste sur sa branche et s’ajoute ici, dans le bloc « SNP récurrents » de la fiche ; sa branche d’origine affiche « ↻ aussi sur … »). Puis **Confirmer l’ajout** (commentaire facultatif). L’opération est inscrite au journal et annulable par **↶ Annuler** ; un SNP récurrent se retire par ✕ (annulable aussi).

**⇄ Comparer avec une liste** : collez la liste de SNP d’une source (article, YFull, FTDNA…), séparés par des virgules, des points-virgules ou des espaces (alias après /), puis **Comparer**. Les majuscules sont ignorées et un SNP est reconnu par son nom ou un alias. Le résultat donne les SNP **en commun**, ceux **manquants dans la branche** et ceux **en trop dans la branche** (absents de la liste). Cochez ce qu’il faut changer : un SNP inconnu de l’arbre est **ajouté** (coché d’office) ; un SNP déjà sur une autre branche peut être **déplacé ici** (non coché d’office ; un SNP de YFull déplacé le reste aux imports suivants, et la branche qu’il quitte doit garder au moins un SNP) ; un SNP en trop ajouté à la main peut être **retiré** (un SNP de YFull ne se retire pas). Le SNP qui donne son nom à une branche est signalé. Commentaire obligatoire (d’où vient la liste), puis **Appliquer** : tout est fait en une opération, inscrite au journal (« SNP mis en accord avec une liste ») et annulable par **↶ Annuler**.

## Découper une branche (créer une sous-branche avec ses SNP)
**⑂ Créer une sous-branche** (branche ayant au moins 2 SNP) crée une nouvelle branche juste en dessous, en 5 étapes :
1. cochez les **SNP** qui passent à la nouvelle sous-branche, ou collez-en la liste (séparés par , ou ; — alias acceptés) puis **Cocher ces SNP** — la branche en garde au moins un ;
2. facultatif : cochez les **sous-branches** qui passent dessous ;
3. choisissez le SNP qui donne le **nom** (préfixe de la branche + SNP, ex. J-FT389519 ; un nom déjà pris est grisé) ;
4. vérifiez les **âges** proposés (voir ci-dessous) ;
5. écrivez un **commentaire** obligatoire (pourquoi, quelle source), vérifiez le récapitulatif, puis **Créer**.

Le découpage est inscrit, daté et signé, dans l’**Historique** des deux branches. Il est conservé lors des imports YFull, même si YFull place ensuite un de ces SNP ailleurs : votre choix l’emporte (V0.8.108). Sur la branche créée, **Annuler ce découpage** (avec commentaire) remet SNP et sous-branches à leur place et supprime la branche.

## Insérer une branche parente (entre une branche et sa parente)
Exemple : J-B1 est sous J-B0 ; vous voulez une nouvelle branche entre les deux, qui prend certains SNP de J-B1. Sur la fiche de J-B1, **⤒ Insérer une branche parente** (branche qui n’est ni la racine ni un paragroupe, avec au moins 2 SNP), en 5 étapes :
1. cochez les **SNP** de J-B1 qui passent à la nouvelle branche, ou collez-en la liste (séparés par , ou ;) — J-B1 en garde au moins un ;
2. facultatif : cochez des **branches sœurs** (autres sous-branches de J-B0) qui passent elles aussi sous la nouvelle branche ;
3. choisissez le SNP qui donne le **nom** (un nom déjà pris est grisé) ;
4. vérifiez les **âges** proposés ;
5. écrivez un **commentaire** obligatoire, vérifiez le récapitulatif (J-B0 → nouvelle branche → J-B1 et les sœurs choisies), puis **Insérer**.

L’insertion est inscrite, datée et signée, dans l’**Historique** de la nouvelle branche, de J-B0, de J-B1 et de chaque sœur déplacée. Elle est conservée lors des imports YFull, comme un découpage. Sur la nouvelle branche, **Annuler cette insertion** (avec commentaire) rend ses SNP à J-B1, remet ses sous-branches sous J-B0 et la supprime ; c’est refusé si J-B1 n’est plus dessous.

**Garder ou changer le nom de J-B1** : à l’étape 3, choisissez aussi le sort de la branche d’origine : elle **garde son nom**, ou elle prend le nom de l’un des SNP qu’elle garde. Si le SNP qui donne son nom à J-B1 passe à la nouvelle branche, celle-ci peut prendre ce nom et J-B1 doit alors être renommée. L’ancien nom reste connu : chercher l’ancien nom retrouve la branche (« anciennement … »), la fiche affiche « Nom dans la source (YFull) », et les imports et mises à jour YFull la reconnaissent toujours sous ce nom (rien n’est recréé). **Annuler cette insertion** lui rend son ancien nom.

**Âges proposés** (découpage et insertion) : YFull date une branche par les SNP accumulés entre sa formation et son TMRCA, à un rythme supposé régulier. Prendre k SNP sur n coupe donc cette durée dans la même proportion. Insertion : la nouvelle branche se forme quand J-B1 se formait, et son TMRCA ≈ formation de J-B1 − k/n × (formation − TMRCA de J-B1). Exemple : J-B1 formée il y a 5 900 ans, TMRCA 1 600 ans, 53 SNP, 2 pris → TMRCA ≈ 5 750 ans. Découpage : la nouvelle sous-branche se forme après les SNP que garde la branche et garde son TMRCA. Valeurs arrondies à 50 ans, avec min et max, modifiables ; un avertissement signale un âge impossible (TMRCA plus récent qu’une branche placée dessous…). Les âges qui changent logiquement sont listés : une branche YFull garde ceux de YFull (YFull les rétablit) ; une branche ajoutée à la main est mise à jour si la case reste cochée, et l’annulation lui rend ses anciens âges.

**SNP nouveaux (V0.8.107)** : dans « ⑂ Créer une sous-branche » comme dans « ⤒ Insérer une branche parente », l’étape SNP accepte aussi des SNP tapés à la main (champ sous les cases, alias après /), puis **Vérifier ces SNP** : un SNP inconnu de l’arbre est **nouveau** et sera ajouté à la nouvelle branche ; un SNP déjà sur la branche choisie est coché ; un SNP d’une autre branche demande **Déplacer ici** ou **↻ Récurrent**. Les cases deviennent facultatives : une branche avec un seul SNP (ou aucun) peut recevoir une sous-branche ou une branche parente qui a son propre SNP nouveau, et ce SNP peut lui donner son nom (marqué « tapé »). Annuler le découpage ou l’insertion retire les SNP nouveaux et rend les SNP pris ailleurs à leur branche.

## Notes
**Ajouter des notes** / **Modifier les notes** sur la fiche : sources, remarques, histoire de la branche.

## Ce qui reste à l’administrateur
La **suppression** d’une branche, l’import YFull, la suppression d’un arbre et la gestion des accès. Lors d’un réimport YFull, vos changements l’emportent toujours (V0.8.108) : un SNP ajouté ou déplacé à la main reste où vous l’avez mis, même si YFull le publie ailleurs ; une branche créée à la main que YFull publie ensuite garde sa position, ses SNP et ses âges (seuls les âges vides sont remplis) ; une branche de YFull supprimée à la main est mémorisée et n’est plus recréée (ni par l’import, ni par « Mettre à jour depuis YFull »), ses nouvelles sous-branches éventuelles se rattachent à la branche au-dessus. **↶ Annuler** la suppression dans le journal la fait revenir au prochain import.

## Pays d’une branche
Sur la fiche, bloc **Pays** → **+ Pays** : tapez les premières lettres (accents et majuscules ignorés, code ISO accepté), ↑ ↓ puis Entrée ; le champ reste ouvert pour en ajouter plusieurs, un pays déjà attribué est grisé avec ✓. **Source publiée** (facultatif) : article, projet, site, inscrite avec chaque pays ajouté. ✕ retire un pays. Chaque ajout ou retrait est dans l’**Historique**. N’indiquez que des pays tirés de sources publiées, jamais un pays connu par un seul testeur identifiable. Les pays d’une branche sont conservés lors des imports YFull ; annuler un découpage ou une insertion les reporte sur la branche parente.

## Journal de l’arbre : qui a modifié quoi et quand
Pour savoir qui a modifié l’arbre Y-SNP et quand, ou voir les dernières modifications : le bouton **🕘 Journal** (barre de l’arbre, administrateur et contributeurs) ouvre toutes les modifications de l’arbre, les plus récentes en premier : date, auteur, action, branche et détail (avant → après). Une opération qui touche plusieurs branches (insertion, découpage, mise à jour YFull) tient sur une ligne : **▸ N changements** la déplie. Filtres sur une ligne : période (30 jours par défaut, 7 jours, 12 mois, tout ou dates), auteur, type d’action et recherche d’une branche ou d’un SNP ; le compteur donne le nombre d’opérations, **Charger plus** affiche les 50 suivantes. Un clic sur une branche ferme le journal et ouvre sa fiche ; une branche supprimée est barrée. Les contributeurs voient le nom des auteurs, jamais leur e-mail. L’administrateur peut **Exporter CSV** (avec les filtres) et ouvre aussi le journal depuis Administration → Phylogénie.

**↶ Annuler une modification** : sur chaque ligne du journal, **↶ Annuler** (commentaire obligatoire) ramène l’arbre à son état d’avant cette modification : branche ajoutée (supprimée), branche modifiée ou déplacée (remise), SNP ajoutés (retirés) ou retiré (remis), notes, pays, branche ajoutée à la main puis supprimée (recréée avec son numéro, ses SNP, âges, notes et pays), découpage et insertion (comme les boutons de la fiche, nom d’origine compris). L’annulation est refusée, avec la raison, si une modification plus récente en dépend (ex. une sous-branche ajoutée sous la branche à retirer) : annulez d’abord la plus récente. La ligne annulée porte l’étiquette **annulée** et l’annulation est elle-même inscrite (type « Annulations »). Une branche venue de YFull supprimée ne se recrée pas ici : elle revient avec le prochain import.
