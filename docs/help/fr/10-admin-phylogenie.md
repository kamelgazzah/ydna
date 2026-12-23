---
id: admin-phylogenie
title: Administration — phylogénie Y-SNP
audience: admin
page: admin ysnp
order: 31
keywords: phylogénie | yfull | import | importer | télécharger | json | current_tree | extrait | haplogroupe | mise à jour | nouvelle version | analyser | accès | rôle | membre | lecteur | contributeur | zone danger | supprimer un arbre | personnes rattachées | échantillons | verrouillé | rgpd | supprimer une branche | supprimer cette branche | mettre à jour depuis yfull | comparer | appliquer | adresse de branche | arbre de référence | référence | ftdna ou yfull | second recours | position approchée
questions: Comment importer un arbre depuis YFull ? | Comment mettre à jour l’arbre avec une nouvelle version YFull ? | Comment supprimer un arbre SNP ? | Comment supprimer une branche ? | Quel arbre sert de référence, FTDNA ou YFull ?
---

## Importer depuis YFull
Administration → **Phylogénie** → « Importer un arbre YFull » :
- onglet **Depuis YFull (direct)** : tapez l’haplogroupe (ex. J-SK1382) → **1. Analyser** : le serveur télécharge la version actuelle de l’arbre YFull (quelques secondes) et montre ce qui changera → **2. Importer** ;
- onglet **Fichier JSON** : un extrait fait avec l’outil `npm run yfull:extract`, ou le fichier YFull complet `current_tree.json` (indiquez alors l’haplogroupe à garder).

Seuls les branches, les SNP et les âges sont gardés, jamais d’échantillon.

## Mettre à jour
**Mise à jour contrôlée (conseillée)** : Administration → Phylogénie → **Mettre à jour depuis YFull** sur la ligne de l’arbre, ou le bouton du même nom sur la fiche d’une branche (seulement cette branche et ce qui est en dessous). Vous pouvez aussi coller l’adresse d’une branche `yfull.com/tree/…` ou taper son nom. **1. Comparer avec YFull** liste ce qui changerait : les branches et SNP nouveaux sont cochés, les âges modifiés et les déplacements faits par YFull sont proposés sans être cochés. Cochez ce que vous voulez garder, puis **2. Appliquer** : un récapitulatif s’affiche, confirmez. Rien n’est supprimé et rien de ce qui a été fait à la main n’est modifié ; les cas en conflit sont seulement listés. Chaque changement est inscrit dans l’historique de la branche avec la version YFull, et la nouvelle version est enregistrée. La source est la **version ouverte de YFull publiée sur GitHub** (sa date s’affiche) : le site yfull.com peut montrer une version plus récente, qui sera proposée ici quand YFull la publiera sur GitHub, en général quelques semaines plus tard.

**Réimport complet** : refaites l’import quand YFull publie une nouvelle version. L’analyse indique les branches nouvelles, déplacées, absentes et les âges modifiés. Vos notes et vos ajouts manuels sont gardés ; une branche absente de la nouvelle version est signalée, pas supprimée. Les **découpages**, insertions et SNP déplacés ou ajoutés à la main sont gardés, même si YFull les place ailleurs : vos choix l’emportent et l’analyse liste chaque cas (« YFull place X sur B, gardé sur A ») ; les branches supprimées à la main ne sont pas recréées (V0.8.108).

**Paragroupes manquants** (lien sur la ligne de l’arbre) : liste les branches qui ont des sous-branches sans leur paragroupe « * » (faites avant la V0.7.9) et les paragroupes ajoutés à la main restés seuls ; **Réparer** les crée ou les retire, avec une ligne dans l’historique de chaque branche.

## Accès des membres
Bloc **Accès des membres** : choisissez le membre, l’arbre et le rôle (**Lecteur** ou **Contributeur**), puis **Donner l’accès**. La colonne **Rôle** change le rôle ensuite ; **Retirer** supprime l’accès. Le rôle se choisit aussi à la validation d’une demande d’inscription.

## Supprimer une branche
Sur la fiche de la branche (page de l’arbre) : **Supprimer**, seulement sans sous-branche ni personne rattachée, après avoir tapé **supprimer cette branche**. Une branche venue de YFull revient au prochain import.

## Zone danger : supprimer un arbre
En bas de l’onglet : choisissez l’arbre et tapez **exactement** le nom de sa racine (ex. J-SK1382) pour activer **Supprimer définitivement cet arbre**. Branches, SNP, notes, ajouts manuels et accès sont effacés ; l’historique est gardé et l’arbre peut être réimporté. Faites d’abord un export de la base.

## Personnes rattachées aux branches
Rattacher des personnes à une branche revient à enregistrer des **données génétiques** (RGPD art. 9) : un membre est privé par défaut et ne devient visible qu’avec la date de son consentement (voir l’aide « membres rattachés aux branches »).

## Sauvegarde JSON et restauration
Chaque arbre indique d’où il est lu (**Lecture : base de données**) et la date de sa **dernière sauvegarde JSON**. **💾 Télécharger en JSON** enregistre la structure de l’arbre : branches, SNP, dates, notes, ajouts manuels, pays, sources et alias. **Jamais** les échantillons, kits, valeurs STR ni membres (données génétiques).

**Restaurer depuis un fichier JSON** montre un aperçu et la **redondance** avec les arbres existants, d’après les noms des branches : si la racine du fichier est déjà une branche d’un arbre (fichier identique ou partie de cet arbre), rien n’est à restaurer et l’arbre s’ouvre ; si le fichier contient un arbre plus petit, il peut être restauré comme nouvel arbre, puis le plus petit supprimé (Zone danger) une fois ses échantillons déplacés. Créer un second arbre avec des branches déjà présentes demande une case de confirmation. Un id de branche libre est gardé, sinon un nouveau numéro est donné. La restauration peut être **annulée** tant qu’aucune branche n’a été modifiée et qu’aucun échantillon ni membre n’y a été ajouté.

## Arbre de référence
Administration → **Phylogénie** → « 🧭 Arbre de référence » choisit l’arbre complet préféré : **FTDNA** (par défaut) ou **YFull**. Il sert à rattacher les haplogroupes écrits dans les kits à une branche (page STR, « 📍 Positions des haplogroupes »), à classer les sous-groupes et à construire le prédicteur « Y entier ».

- **FTDNA d’abord, YFull sinon** : l’arbre FTDNA ne sert de référence à un arbre que si sa partie FTDNA a été **balayée jusqu’au bout** (balayage terminé depuis la racine de l’arbre ou au-dessus). Sinon l’arbre YFull complet est utilisé, et le tableau de la carte l’indique (« l’arbre préféré ne couvre pas encore cette racine »).
- **Second recours** : un haplogroupe inconnu de l’arbre de référence est cherché dans l’autre arbre complet, puis placé à la branche correspondante la plus proche de la référence, d’après le nom de ses ancêtres et leurs SNP (**position approchée**).
- Un arbre réglé à la main dans « 📍 Positions des haplogroupes » (référence choisie ou « Aucun ») garde ce choix.
- Après un changement, les positions sont recalculées automatiquement. Pour la prédiction, reconstruisez « Y entier » (Administration → Prédiction STR), mettez la nouvelle version en service, puis republiez sur le site. Le changement est inscrit au journal de chaque arbre.
