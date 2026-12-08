# Roadmap YDNA

**Version actuelle : V0.7.4**

Légende : ✅ terminé · 🟦 en cours · ⬜ prévu · ⏸ reporté

Référence détaillée : [PROPOSITION_ARCHITECTURE.md](PROPOSITION_ARCHITECTURE.md) (architecture cible, validation en cours).
Règle : cette roadmap est mise à jour **à chaque version** (`npm run release`). Visible uniquement par le rôle *admin*.

---

## Court terme — Sécuriser, structurer, lancer l'arbre généalogique

| Version | Lot | Statut | Contenu | Dépend de |
|---|---|---|---|---|
| V0.1.0 | Existant | ✅ | Site statique 5 langues (GitHub Pages) ; app React + Node + PostgreSQL (Render + Neon) ; connexion e-mail/mot de passe (Better Auth) ; statistiques de visites | — |
| V0.2.0 | Socle d'administration | ✅ | Rôles `admin` / `dataadmin` / `user` (admin désigné par variable d'environnement) ; roadmap et changelog réservés à l'admin ; badge utilisateur + panneau compte avec version ; profil (nom, « À propos ») ; versioning automatique à chaque push ; paramétrage SMTP Gmail chiffré + test ; correction de l'adresse IP des visiteurs | V0.1 |
| V0.3.0 | Comptes | ✅ | **Création des utilisateurs par l'admin** et lien « Définir mon mot de passe » (24 h, usage unique, valide l'adresse) **transmis par l'admin** (copie ou « Envoyer avec ma messagerie ») ; **mot de passe oublié** ; page Utilisateurs (rôles, renvoi du lien, désactivation, suppression) ; inscription libre fermée. Module Gmail API (HTTPS, OAuth) développé mais **envoi en pause** | V0.2 |
| V0.3.x | Envoi automatique des e-mails | ⏸ | Reporté : Render gratuit bloque le SMTP (25/465/587). Options étudiées : **Brevo** (API HTTPS ou SMTP port 2525, ~300/jour gratuits, recommandé), Mailjet, Gmail API (déjà développé, configuration Google Cloud lourde), ou Render payant (SMTP autorisé). À trancher par l'admin | décision admin |
| V0.3.y | Inscription libre | ⬜ | Mode d'inscription réglable (fermée / sur invitation / ouverte) ; inscription « e-mail d'abord » avec lien de confirmation | envoi des e-mails |
| V0.4.0 | Arbre 1 — Première famille (Gazzah) | ✅ | Schéma `tree` (§A, version simplifiée) ; **import JSON/CSV** avec analyse à blanc puis import transactionnel, réimport sans doublons (§D) ; **arbres Msaken (9) et El Gazzah (1 146) importés automatiquement une seule fois au déploiement** (script garde-fou, §H) ; **noms latins générés** par translittération tunisienne (corrigeables) ; règle « présumé décédé », vivants masqués côté serveur ; page « Arbre généalogique » : arbre dépliable, **arabe / latin / les deux**, recherche, lignée « بن / ben », fiche personne ; édition admin d'une fiche + « décédé + ascendants » ; accès des membres par famille (Administration → Arbres) ; journal des modifications | V0.3.0 |
| V0.5.0 | Édition de l'arbre + interface en 3 langues | ✅ | **Édition admin depuis la fiche** : ajouter un enfant, un frère/une sœur ou une racine ; changer le père (branche déplacée avec sa descendance, boucles refusées côté serveur) ; supprimer une personne sans enfants (fiche conservée dans le journal) ; avertissement pour les ancêtres communs à plusieurs arbres ; historique par fiche. **Interface en français, anglais et arabe (RTL)** : sélecteur dans l'en-tête et le profil, messages serveur traduits, liens de parenté dans les 3 langues, contrôle `npm run i18n:check`. Documents de pilotage (roadmap, changelog, manuel) laissés en français | V0.4 |
| V0.5.1 | Correctif : arbre El Gazzah identique au site public | ✅ | Père d'id 0 accepté (branche de 478 personnes rattachée) ; import limité à la racine et ses descendants comme `msaken_tree.html` ; El Gazzah supprimé et réimporté une fois (1 105 personnes, 1 racine, 41 personnes écartées listées) ; Msaken = 8 personnes | V0.5.0 |
| V0.5.2 | Affichage de l'arbre : mobile, compact, plein écran, export, vue « Site public » | ✅ | **Mobile optimisé** ; vue Arbre **compacte** sur ordinateur (espaces entre lignes réduits) ; **plein écran** ; **export en image** ; afficher **à partir d'une personne** (sa descendance) ou **jusqu'à une personne** (ses ancêtres) ; onglet **« Site public »** reproduisant exactement `msaken_tree.html` (Treant.js, haut → bas, cases homme/femme, + / −, fenêtre père / grand-père / commentaire / photo), relié à la fiche et à la recherche. **Aucune insertion de données d'arbre** à partir de cette version | V0.5.1 |
| V0.5.3 | Administration → Base de données et application | ✅ | Sous « Pilotage de la plateforme », en lecture seule : taille de la base et reste de l'offre gratuite Neon, état de l'app Render, liste des tables et affichage de leurs données, export de toutes les tables (ZIP CSV + JSON) ou d'une table (CSV) ; clés API Neon/Render facultatives ; secrets masqués | V0.5.2 |
| V0.5.4 | Correctif : réimport El Gazzah appliqué en ligne + suivi des migrations | ✅ | La V0.5.1 était bloquée en production par 5 fiches marquées « Décédé + ascendants » (ID 97 à 101) ; ces marques sont conservées et réappliquées après le réimport ; bloc « Migrations de données » dans l'admin. Exception unique, validée, à la règle « plus d'insertion de données d'arbre » | V0.5.3 |
| V0.5.5 | Agrandir la fenêtre de l'arbre, affichage compact, affichage mémorisé, ordre des frères et sœurs | ✅ | Poignée de redimensionnement en hauteur (mémorisée, souris, doigt, clavier) et bouton « Agrandir » pleine largeur, dans toutes les vues ; plein écran inchangé ; sur ordinateur, vues Arbre et Liste resserrées (Site public inchangé) ; état d'affichage de chaque arbre mémorisé dans le navigateur (sélection, portée, branches, zoom, défilement) + bouton « Réinitialiser » (tous les arbres) ; boutons de zoom − / 100 % / + ; ordre des frères et sœurs modifiable par l'admin (↑ Avant / ↓ Après sur la fiche) | V0.5.4 |
| V0.5.6 | Correctif vue Arbre horizontale | ✅ | En vue Arbre, le survol d'une case remettait l'orientation verticale après un clic sur « Horizontal » : survol, clic et zoom utilisent désormais l'orientation en cours | V0.5.5 |
| V0.6.0 | Arbre 2 — Inscription et validation par l'admin | ✅ | Inscription libre avec fiche de filiation (père, grand-père… aussi loin que connu) et langue du compte (fr/en/ar) ; compte en attente jusqu'à validation ; onglet admin « Demandes d'inscription » avec suggestions de personnes de l'arbre : rattacher (accès à l'arbre de la famille) / invité / refuser (purge à 30 jours) ; notifications dans l'application (e-mails prêts, envoyés seulement si l'envoi est configuré) ; « Mon espace » ; le membre rattaché voit sa fiche et ses ascendants directs ; nom « Espace Msaken » | V0.5 |
| V0.6.1 | Statistiques de visites : espace ydna, pays, purge | ✅ | Visites de l'application protégée (membres connectés, comptes admin exclus) à côté du site public, sélecteur Tout / Site public / Espace ydna ; visites locales (localhost) ignorées et supprimées ; bouton 🔍 vers ipinfo.io et attribution manuelle d'un pays à une IP, visites par pays ; purge du journal (tout / avant une date, par site) | V0.6.0 |
| V0.6.2 | Bouton « Créer un compte » sur l'accueil + feuille de route du module Y-SNP | ✅ | Bouton doré « Créer un compte » vers l'inscription pour les visiteurs non connectés ; module Y-SNP (phylogénie J-SK1382, lots Y0 → Y7) inscrit dans la roadmap | V0.6.1 |
| V0.6.3 | Module Y-SNP — lot Y1 : arbre J-SK1382 | ✅ | Schéma `phylo` ; import admin d'un extrait YFull (outil `npm run yfull:extract`, analyse à blanc, réimport sans perte des notes) ; page `/ysnp` : arbre dépliable, recherche par branche ou SNP, fiche de branche (SNP, âges, chemin, source, notes) ; accès par arbre ; choix de l'espace à la connexion | V0.6.2 |
| V0.6.4 | Arbre — épouses, époux et mères | ✅ | Mariages (`tree.marriage`) : conjoint existant (recherche dans tous les arbres) ou nouvelle personne hors arbre, plusieurs épouses, rang / année / fin ; mère d'un enfant (`mother_id`) parmi les épouses du père ; fiche Père + Mère, enfants groupés par mère ; option « Sans épouses | Avec épouses » (cases des conjoints à côté de la personne, couleur selon le genre) ; contrôles serveur (genres, ancêtres, doublons) | V0.6.3 |
| V0.6.5 | Arbre — parents des conjoints | ✅ | « + Père » / « + Mère » sur la fiche d'un conjoint hors arbre (personne existante ou nouvelle), sans limite de générations ; parents mariés automatiquement ; un père d'un arbre y fait entrer son enfant ; option « Parents des conjoints » (bande au-dessus de la génération) ; Ma lignée pour les personnes hors arbre ; correctif message « Arbre introuvable » du module Y-SNP | V0.6.4 |
| V0.6.6 | Arbre — accès des membres | ✅ | Membre accepté **et rattaché** à une personne : tout l'arbre en lecture seule, vivants non masqués ; invité ou compte non rattaché : aucun arbre ; première ouverture « À partir de » son arrière-arrière-grand-père, sa fiche sélectionnée et centrée ; case admin « Masquer cette personne aux membres » (`hidden_from_members`) ; rattachement d'une demande déjà approuvée | V0.6.5 |
| V0.6.7 | Module Y-SNP — vues de l'arbre | ✅ | Onglets Liste / Arbre / Frise sur `/ysnp/<arbre>` ; vue Arbre (horizontal / vertical, zoom, « + / − », centrer la sélection, export PNG / SVG) ; frise chronologique (formation → TMRCA, intervalles de confiance, lien vers la branche parente, bulle au survol) ; sélection, ouverture, recherche et filtre paragroupes communs | V0.6.3 |
| V0.6.8 | Arbre — suppression confirmée, enfants d'un époux hors arbre, fiche mobile | ✅ | Suppression d'une personne seulement si l'admin tape « supprimer cette personne » (vérifié par le serveur) ; conjoint ou parent resté seul gardé au retrait d'un mariage / d'un parent, sauf phrase tapée ; « + Enfant » sur la fiche d'un époux hors arbre (mère = son épouse de l'arbre, enfant affiché sous sa mère), ordre ↑ / ↓ de ces enfants ; sur téléphone, fiche en panneau en bas de l'écran (arbre et Y-SNP) | V0.6.5 |
| V0.6.9 | Module Y-SNP — édition manuelle des nœuds | ✅ | Ajout / modification / déplacement / suppression (phrase « supprimer cette branche ») d'une branche, ajout / retrait d'un SNP par l'admin, historique ; un réimport YFull les garde (la source l'emporte en cas de même nom). En plus : personnes rattachées aux branches (début de Y3, **verrouillé en production jusqu'à V0.11**, `PHYLO_SAMPLES=on` en développement seulement) et **zone danger** (suppression d'un arbre en tapant le nom de sa racine) | V0.6.7 |
| V0.6.10 | Module Y-SNP — rôles Lecteur / Contributeur | ✅ | À la validation d'une demande d'inscription (invité ou rattaché) : liste des arbres Y-SNP avec Aucun accès / Lecteur / Contributeur ; rôle modifiable dans « Accès des membres » ; le contributeur édite branches, SNP et notes de ses arbres (suppression, import, zone danger, accès et personnes rattachées : admin seul) | V0.6.9 |
| V0.6.11 | Module Y-SNP — import YFull depuis l'application | ✅ | Onglet « Depuis YFull (direct) » : le serveur télécharge l'arbre YFull (GitHub, CC BY 4.0) et garde la sous-branche de l'haplogroupe tapé ; onglet « Fichier JSON » : extrait ou `current_tree.json` complet, extrait dans le navigateur ; analyse puis import ; extraction partagée avec `npm run yfull:extract` | V0.6.10 |
| V0.6.12 | Aide intégrée, SmartDNA, portée des arbres Y-SNP | ✅ | Bouton **?** et recherche intelligente sans IA dans l'aide (fr/en/ar, `docs/help/`, mise à jour à chaque version, contrôlée par `npm run release`), **?** contextuels ; nom **SmartDNA** et logo ; « À partir de / Jusqu'à cette branche » dans les arbres Y-SNP ; doc `YFULL_EXTRACT.md` ; mémoire Claude dans le dépôt | V0.6.11 |
| V0.6.13 | Module Y-SNP — vues phylogénétiques | ✅ | Nouveaux onglets en plus de Liste / Arbre / Frise : **Chronogramme** (arbre à angles droits sur l'axe du temps, formation → TMRCA, intervalles de confiance), **Phylogramme SNP** (longueur de branche = nombre de SNP, feuilles alignées), **Arbre circulaire** (radial, vue d'ensemble), **Chemin de lignée** (échelle racine → branche sélectionnée avec SNP et âges, adaptée au téléphone) ; sélection, recherche, zoom, export et panneau mobile partagés | V0.6.10 |
| V0.6.14 | Partage d'un affichage d'arbre | ✅ | Lien court en lecture seule gardant l'état exact d'un arbre généalogique ou Y-SNP (vue, portée, sélection, branches ouvertes, zoom, position, options) ; ouvert par un membre connecté autorisé à voir l'arbre, ou par tous sans compte si l'administrateur l'a rendu **public** (sans menu, personnes masquées respectées) ; **commentaires** publiés après validation ; **export PNG / SVG** de l'affichage partagé ; sans expiration, supprimable ; **Administration → Partages** (journal des consultations IP / date / compte, annuler / réactiver) ; visites de l'application **avant connexion** enregistrées (IP) ; tables `app_share`, `app_share_comment`, `app_share_view` | V0.6.13 |
| V0.6.15 | Écran partagé allégé | ✅ | Un lien partagé (public ou privé, connecté ou non) n'affiche que l'arbre : logo et langues en haut, sans menu, sans aide, sans fiche de personne ou de branche ; barre fine : titre, export PNG / SVG, **Suggérer un changement** (aussi sur les liens privés, pour les membres autorisés), commentaires publiés, modération | V0.6.14 |
| V0.6.16 | Partage : vues, export mobile, invitation | ✅ | Au-dessus de l'arbre partagé, des onglets clairs : Arbre, Ma lignée, Liste (arbres généalogiques) ; Liste, Arbre, Chronogramme, Chemin de lignée (Y-SNP) — plus la vue du lien si elle est autre ; sur téléphone, l'export PNG ouvre le menu de partage (enregistrer, Photos, WhatsApp…) ou un aperçu avec « Ouvrir l'image » / « Télécharger » ; orientation Horizontal / Vertical gardée ; affichage limité : **Sélection · Branches voisines · Tout l'arbre** (dans l'application), sur un lien partagé message « Devenez membre » ; invitation à s'inscrire en bas des liens partagés | V0.6.15 |
| V0.6.17 | Propositions de changements dans l'arbre | ✅ | Membres (fiche) et visiteurs des liens partagés (toucher une personne ; sans compte : nom + e-mail) proposent d'ajouter un enfant, corriger, ajouter une information ou supprimer ; panneau mobile, une étape par écran ; rien ne change avant la validation de l'admin (Administration → Propositions : valider, modifier puis valider, demander une précision, refuser) ; « Mes propositions » et notifications ; visibles seulement par l'auteur et l'admin. Épouses, mères et photos : plus tard | V0.6.16 |
| V0.6.18 | Menu du badge : une seule ligne Y-SNP | ✅ | Le menu du badge utilisateur n’énumère plus les arbres Y-SNP : une ligne **Phylogénie Y-SNP** (page des arbres, ou l’arbre s’il n’y en a qu’un) | V0.6.17 |
| V0.6.19 | Module Y-SNP — découper une branche | ✅ | Sur la fiche d'une branche, **⑂ Créer une sous-branche** (admin et contributeurs) : panneau en 4 étapes (SNP qui passent à la nouvelle sous-branche, la branche en garde au moins un ; sous-branches déplacées dessous, facultatif ; nom = préfixe + un SNP choisi ; commentaire obligatoire) ; journal daté et signé sur les deux branches ; découpage conservé à chaque import (table `phylo.snp_move`, la source l'emporte si YFull déplace lui-même le SNP, signalé dans l'analyse) ; **Annuler ce découpage** avec commentaire | V0.6.18 |
| V0.6.20 | Recherche par la chaîne des noms | ✅ | Prénom, puis père, grand-père… (« محمد بن عبد الواحد بن علي », « Mohamed ben Ali », écritures mélangées, بن / ben facultatifs, mot commencé, nom de famille) dans la barre de recherche de l'arbre et les recherches « Personne existante » ; sur téléphone, champ sous les onglets, résultats dans la fiche en plein écran (plus de liste coupée) | V0.6.19 |
| V0.6.21 | Module Y-SNP — mise à jour contrôlée depuis YFull | ✅ | Arbre entier (Administration → Phylogénie) ou une branche (fiche, adresse yfull.com/tree/… ou nom) ; comparaison avec la version YFull actuelle, liste à cocher (branches et SNP nouveaux cochés ; âges et déplacements YFull proposés) et récapitulatif à confirmer ; rien n'est supprimé, rien de manuel n'est touché, conflits listés ; historique « Mise à jour YFull » par branche, lot d'import, version YFull enregistrée ; aucun échantillon (données génétiques, charte) ; fenêtre de l’arbre Y-SNP agrandissable (poignée de hauteur, Agrandir pleine largeur) | V0.6.20 |
| V0.6.22 | Mise à jour YFull : source affichée | ✅ | Le panneau indique la version ouverte de YFull sur GitHub et sa date de publication, la version de l’arbre, et que yfull.com peut être en avance (publication GitHub quelques semaines plus tard) ; formulaires limités à la largeur de l’écran sur téléphone | V0.6.21 |
| V0.6.23 | Module Y-SNP — lien FTDNA Discover | ✅ | Sur la fiche d’une branche, lien « histoire de la branche sur FTDNA Discover » construit depuis le nom (aucun pour un paragroupe) ; l’admin peut donner un autre nom FTDNA ou masquer le lien (`phylo.node_source` source `ftdna`, historique `ftdna-link`) ; aucune lecture des pages FTDNA (robots.txt, pas de licence) | V0.6.22 |
| V0.7.0 | Site public — gestion des contenus depuis SmartDNA | ✅ étapes 1 à 3 (fichier de données, nouvelle page J-L192, Administration → Site public + publication) ; étape 4 en V0.7.1 | Décidé le 2026-12-08 (« oui a1 b1 c1 d1 ») : liens et ressources du site public (en commençant par J-L192) gérés dans Administration → Site public (fiches : adresse, rubrique, titre et description en français obligatoires, autres langues facultatives, langue du contenu, type, date d’ajout, état publié / masqué / archivé ; recherche, filtres, doublons, liens morts, historique), admin seul ; bouton **Publier** qui régénère les pages statiques des 5 langues et les commite dans le dépôt dna (jeton GitHub limité au dépôt, secret Render) ; page réorganisée : Nouveautés (badge 60 jours), recherche et filtres dans la page, rubriques triées par date. Étapes : 1. liens en fichier de données (pages identiques) ; 2. nouvelle page ; 3. module d’administration + publication ; 4. autres pages | V0.6.23 |
| V0.7.1 | Site public — pages de ressources et menu « Ressources » | ✅ | Étape 4 de V0.7.0 (« oui e1 f1 », « oui g2 ») : pages Projets publics FamilyTreeDNA, Sociétés de tests ADN, Articles scientifiques, Mes articles (5 langues, gérées dans Administration → Site public) ; menu déroulant « Ressources » dans l’en-tête du site ; import des pages ajoutées au dépôt (« Nouvelles pages du dépôt ? ») ; onglets de pages dans l’administration | V0.7.0 |
| V0.7.2 | Site public — recherche dans tout le site | ✅ | Décidé le 2026-12-08 (« oui recherche ») : loupe dans l’en-tête (raccourcis « / » et Ctrl+K), index par langue `search/index_<langue>.json` construit par `tools/build_search_index.py` et reconstruit par une GitHub Action à chaque modification des pages (y compris les publications SmartDNA), moteur MiniSearch dans le navigateur (pertinence, mots incomplets, fautes de frappe), normalisation par langue (accents, formes de l’arabe, « ال », chinois par paires de caractères), synonymes, autres langues quand il y a peu de résultats ; aucune IA, aucun serveur, aucune donnée envoyée | V0.7.1 |
| V0.7.3 | Aide et manuel : recherche et indexation du site public | ✅ | Rubrique d’aide « Recherche et indexation » (fr, en, ar) ; manuel technique : index, script, GitHub Action, dépannage, Google | V0.7.2 |
| V0.7.4 | Statistiques : pays des adresses IP | ✅ | Liste des pays avec saisie au clavier (nom avant le drapeau, enregistrement à la fin de la frappe) ; **Détecter** / **Détecter les IP sans pays** par ipinfo.io au clic de l’admin (jamais d’écrasement, adresses privées ignorées) ; page Confidentialité du site mise à jour ; rubrique d’aide « Statistiques de visites » | V0.7.3 |
| V0.7.5 | Arbres — bouton « Racine » | ⬜ | Décidé le 2026-12-08 (« ok pour cet ordre ») : dans toutes les vues (arbres généalogiques et Y-SNP), un bouton remet l’arbre entier (annule « à partir de / jusqu’à »), n’affiche que la racine et ses enfants, et recentre ; on développe ensuite branche par branche | V0.7.4 |
| V0.7.6 | Arbres — journal des modifications par arbre | ⬜ | Toutes les modifications d’un arbre généalogique ou Y-SNP (date, auteur, personne ou branche, avant → après), filtres période / auteur / type, clic vers la fiche ; visible par l’admin (et les contributeurs d’un arbre Y-SNP) ; colonne « arbre » ajoutée au journal généalogique | V0.7.5 |
| V0.8.0 | Arbres — vues enregistrées | ⬜ | « Enregistrer cette vue » (comme un partage, mais pour soi) : vue, portée, branches ouvertes, zoom, options, sous un nom ; liste « Mes vues » (rouvrir, renommer, supprimer) ; chaque membre ses propres vues ; arbres généalogiques et Y-SNP | V0.7.6 |
| V0.8.1 | Module Y-SNP — lot Y3 (suite) : échantillons (fictifs) | ⬜ | Saisie de base livrée en V0.6.9 (verrouillée) ; reste : code anonyme, coordonnées (latitude / longitude), visibilité, consentement, liste et filtres — voir lot Y3 ci-dessous | V0.6.9 |
| V0.8.2 | Module Y-SNP — lot Y4 : carte | ⬜ | Voir lot Y4 ci-dessous | V0.8.1 |
| V0.8.3 | Arbre 2 — Contributions | ⬜ | Parcours « Ma lignée » obligatoire à la première connexion (§B) ; soumissions en attente ; **file de validation admin** avec rapprochement des doublons (§C) ; lien « Arbre généalogique » dans l'en-tête du site public (5 langues) vers l'espace authentifié | V0.6.0 |
| V0.8.4 | Arbre 3 — Édition ergonomique admin (suite) (regroupé avec Arbre 4 le 2026-12-08) | ⬜ | Ajouter / modifier / déplacer / supprimer : **fait en V0.5.0** depuis la fiche. Reste : déplacer par glisser-déposer dans l'arbre, fusionner des doublons, annulation, photos (§C, §F) | V0.6 ; stockage d'objets pour les photos |
| V0.8.4 | Arbre 4 — Options d'affichage et outils | 🟦 | **Déjà livré en V0.4.0** : arbre interactif (orientation, mini-carte), éventail zoomable, Ma lignée + chemin de parenté entre deux personnes, poster radial (export PNG/SVG), galaxie 3D, recherche avec centrage. Reste : vue ascendance (« mes ancêtres »), vue liste par générations, export PDF / impression, statistiques (§E, niveaux 2 et 3) | V0.4 |
| V0.9.0 | Interface et langues (suite) | ⬜ | Français, anglais, arabe : **faits en V0.5.0**. Reste : chinois et turc (langues du site public) ; e-mails dans la langue du destinataire ; sélecteur d'espace Msaken / YDNA General | V0.5 |

## Moyen terme — Migrer Msaken, poser YDNA

| Version | Lot | Statut | Contenu | Dépend de |
|---|---|---|---|---|
| V0.10.0 | Migration Msaken | ⬜ | Façade publique pré-rendue, contenus Markdown 5 langues, redirections depuis GitHub Pages | V0.9 |
| V0.11.0 | Conformité | ⬜ | Analyse d'impact (AIPD), consentement explicite, export/suppression des données, chiffrement, sauvegardes | **Préalable à toute donnée ADN réelle** |
| V0.12.0 | Référentiels | ⬜ | Lieux (Tunisie d'abord) ; arbre des haplogroupes (source sous licence compatible) — **commencé par le module Y-SNP J-SK1382**, voir la section dédiée | V0.2 |
| V0.13.0 | Profils et kits | ⬜ | Profil généalogique, confidentialité par champ ; kits Y-SNP / Y-STR ; niveaux de preuve ; statut « membre actif » ; lien kit ↔ personne de l'arbre | V0.11, V0.12, V0.6 |
| V1.0.0 | Matching v1 | ⬜ | Distance STR, haplogroupe/SNP partagés ; rapprochements géographiques séparés ; ouverture publique | V0.13 |

## Long terme — Fonctions avancées

| Lot | Statut | Contenu | Dépend de |
|---|---|---|---|
| Arbre 5 — Généalogie complète | 🟦 | Unions (épouses multiples, lignées maternelles) — **commencé en V0.6.4** (mariages, mère des enfants) ; reste : lignées maternelles dans les vues graphiques, import/export **GEDCOM**, plusieurs arbres (par famille, tribu, localité) reliés entre eux | V0.8 |
| mtDNA | ⬜ | Kits mtDNA, haplogroupes mt, matching mt | V1.0 |
| Rôle dataadmin | ⬜ | Périmètre à définir (curation, validation des données, dont la file de validation de l'arbre) | spécification |
| Noms de familles | ⬜ | Tunisie puis international : variantes latin/arabe, répartition, statistiques, sources ; alimenté par les noms de l'arbre | V0.12 |
| Phylogénie et migrations | 🟦 | Explorateur d'arbre phylogénétique, cartes, TMRCA — **avancé dans le module Y-SNP** (lots Y0 → Y7, section dédiée), en commençant par J-SK1382 | — |
| Notifications | ⬜ | Alertes (soumission validée/refusée, nouvelles correspondances), messagerie consentie | V0.3, V1.0 |

---

## Module Y-SNP — Phylogénie J-SK1382 (décidé le 2026-12-07)

Deuxième module de l'application, à côté de l'espace Msaken : l'arbre phylogénétique d'un haplogroupe Y par SNP, puis les échantillons rattachés à ses nœuds, leur carte, le récit de chaque branche et les routes migratoires. On commence par **J-SK1382**, de façon minimale, et on ajoute les fonctions par étapes. Les lots **Y** reçoivent un numéro de version au moment de leur livraison ; ordre prévu : **Y0 puis Y1 avant « Contributions »** (Y1 livré en **V0.6.3**).

| Lot | Contenu | Statut | Dépend de |
|---|---|---|---|
| **Y0** | Cadrage : conditions d'utilisation de **YFull** (yfull.com/tree/J-SK1382), **TheYtree** (theytree.com/fr/tree/J-SK1382) et **FamilyTreeDNA** ; choix de la source de référence (YFull pour les âges ?) ; méthode d'extraction autorisée (export, copie manuelle ou semi-manuelle du sous-arbre, script seulement si permis). **Résultat (2026-12-07)** : **YFull = référence** — arbre publié sur GitHub ([YFullTeam/YTree](https://github.com/YFullTeam/YTree), `current_tree.json`, v14.06) sous **CC BY 4.0** (citer YFull + lien + licence, signaler les modifications, pas d'aval implicite) ; le fichier ne contient **aucun échantillon** (champs `id`, `snps`, `formed`/`tmrca` + bornes, `children`) ; sous-arbre J-SK1382 = 91 nœuds (dont 36 paragroupes `*`), 600 SNP, 16 niveaux, enfants directs J-SK1382* et J-L192. **TheYtree** : conditions (droit chinois) interdisant reproduction et republication des données sans accord écrit (webmaster@theytree.com) ; API publique sans licence → pas de copie. **FamilyTreeDNA** : conditions illisibles hors navigateur, `robots.txt` interdit `/resources/y-dna/` → pas de copie. En Y2, pour ces deux sources : nom du nœud et lien saisis à la main, sauf accord écrit | ✅ | — |
| **Y1** (minimal) | Schéma `phylo` ; **import admin** (fichier, analyse à blanc, confirmation) ; arbre J-SK1382 dépliable : nœuds, SNP équivalents, âges (formation, TMRCA) ; recherche par SNP ; fiche de nœud avec liens vers les sources. **Accès par module** (Msaken / J-SK1382) et **redirection à la connexion** : écran de choix si le membre a accès aux deux, sinon redirection directe ; sélecteur de module dans l'en-tête. **Livré en V0.6.3** | ✅ | Y0 |
| **Y2** | Rapprochement des 3 sources : correspondance des noms de nœuds, vue comparée, divergences signalées | ⬜ | Y1 |
| **Y3** | Échantillons (**fictifs** en développement) : saisie admin, rattachement à un nœud, géographie (pays, région, lieu, coordonnées), tribu, détails, source, visibilité. **Début livré en V0.6.9** (table `phylo.sample`, personne de l'arbre ou nom libre, pays / région / lieu / tribu / source / notes ; verrouillé en production) | 🟡 | Y1 ; **V0.11 avant toute donnée réelle** |
| **Y4** | Carte des échantillons (Leaflet + OpenStreetMap) : filtre par branche, regroupement par lieu ; vue publique **agrégée** uniquement | ⬜ | Y3 |
| **Y5** | Récit de l'haplogroupe et histoire de chaque branche (fr / en / ar), frise chronologique d'après les âges | ⬜ | Y1 |
| **Y6** | Routes migratoires : tracés datés sur la carte, animation dans le temps | ⬜ | Y4, Y5 |
| **Y7** | Lien échantillon ↔ personne de l'arbre Msaken ; autres haplogroupes ; contributions des membres | ⬜ | Y3, Contributions |

### Principes
- **Arbre ≠ personnes.** La structure de l'arbre (SNP, branches, âges) n'est pas une donnée personnelle. Un échantillon (personne rattachée à un haplogroupe, avec lieu et tribu) est une **donnée génétique (RGPD art. 9)** : développement et tests avec des échantillons fictifs uniquement ; données réelles saisies par l'admin dans l'application après la conformité (V0.11 : consentement, codes anonymes plutôt que noms, carte publique agrégée). Les listes d'échantillons affichées par les sites sources (identifiants de kit, pays) **ne sont pas importées**.
- **Sources citées.** Chaque nœud garde le lien vers sa ou ses sources et la date de relevé ; extraction conforme aux conditions d'utilisation vérifiées en Y0.
- **Import par l'admin, jamais par migration.** Analyse à blanc puis confirmation ; un réimport complète sans écraser les corrections manuelles (même règle que l'arbre familial).

### Modèle de données (schéma `phylo`, séparé du schéma `tree`)
- `node` : id, parent, nom de référence (ex. `J-SK1382`), âge de formation et TMRCA (années avant le présent, intervalle de confiance), notes.
- `snp` : nom, nœud, alias, position (GRCh38), allèles ancestral / dérivé — **un ou plusieurs SNP par nœud** (SNP de même niveau).
- `node_source` : nœud, source (`yfull` / `theytree` / `ftdna`), nom chez la source, URL, date de relevé.
- `sample` (Y3) : nœud, code anonyme, pays, région, lieu, latitude / longitude, tribu, détails, source, consentement, visibilité, personne de l'arbre (facultatif).
- `node_story` (Y5) et `route` (Y6) : textes multilingues par nœud ; tracés migratoires datés.

---

## Spécification — Module Arbre généalogique (V0.4 → V0.8)

### Principes
- **Arbre patrilinéaire d'abord** : chaque personne a au plus un père (`father_id`). La mère est facultative (fiche liée ou simple nom). Les unions complètes viendront avec « Arbre 5 ».
- **Noms en double écriture** : chaque nom peut être saisi en **latin et/ou en arabe** ; au moins une des deux écritures est obligatoire. L'affichage bascule entre latin, arabe (RTL) ou les deux.
- **Rien n'entre dans l'arbre final sans validation de l'admin.** Les saisies des utilisateurs restent des *propositions*.
- **Aucune donnée inventée** : chaque information garde sa source (déclaration d'un utilisateur, import, document) et son auteur.
- **Accès** : la page est liée depuis le site public, mais son contenu est réservé aux utilisateurs authentifiés **et validés** par l'admin (décision du 2026-12-06).
- **Un arbre par famille** : chaque personne appartient à une famille (`tree.family`), par exemple *Gazzah*. Le nom de famille d'une personne est celui de son arbre, sauf mention contraire.
- **Personnes vivantes masquées** : une personne vivante n'est affichée en détail que si elle a donné son consentement ; sinon elle apparaît comme « Personne vivante » (position dans l'arbre conservée, aucun détail).

### §A — Modèle de données (schéma PostgreSQL `tree`)

> **Implémenté en V0.4 (version simplifiée)** : `tree.family` (slug, noms arabe/latin) ; `tree.person` (id interne, `legacy_id` = id d'origine unique, `legacy_father_id`, `father_id`, prénom arabe/latin + indicateur « latin automatique », nom de famille, genre, mère arabe/latin, années, `living` inconnu/vivant/décédé + source, `consent`, notes, photo, `manual_edit`) ; `tree.family_person` (une personne peut appartenir à plusieurs familles : **les ancêtres communs** des qsours de Msaken sont stockés une seule fois) ; `tree.member_access` (accès accordés par l'admin) ; `tree.import_batch` ; `tree.change_log`. Les tables `consent` détaillée, `user_person` et `submission` viendront en V0.6.

| Table | Rôle | Colonnes principales |
|---|---|---|
| `tree.family` | Un arbre = une famille | `id`, `slug` (ex. `gazzah`), `name_lat`, `name_ar`, `locality`, `description`, `root_person_id`, `created_at` |
| `tree.consent` | Consentement des personnes vivantes | `person_id`, `user_id` (la personne elle-même), `scope` (nom, dates, photo), `given_at`, `withdrawn_at` |
| `tree.person` | Une personne de l'arbre validé (+ `family_id` → `family`, `consent_status`) | `id` (UUID), `external_id` (id d'origine à l'import, unique par lot), `given_name_lat`, `given_name_ar`, `family_name_lat`, `family_name_ar`, `nickname` (*laqab*), `sex`, `father_id` → `person`, `mother_id` → `person` (facultatif), `mother_given_name` / `mother_family_name` (si la mère n'a pas de fiche), `birth_year`, `birth_year_approx`, `death_year`, `is_living`, `locality`, `branch` (branche / tribu, facultatif), `notes`, `photo_key`, `source`, `created_by`, `updated_by`, `created_at`, `updated_at`, `row_version` (contrôle des modifications concurrentes) |
| `tree.person` (recherche) | Recherche tolérante | colonnes générées `search_lat` (minuscules, sans accents) et `search_ar` (arabe normalisé : sans voyelles brèves, alef/ya/ta marbuta unifiés) + index trigrammes (`pg_trgm`) |
| `tree.user_person` | Lien compte ↔ fiche | `user_id`, `person_id`, `status` (proposé / confirmé). Une fiche est réclamée par un seul compte. |
| `tree.submission` | Proposition d'un utilisateur | `id`, `user_id`, `status` (`pending`, `needs_info`, `approved`, `rejected`), `payload` JSONB (la chaîne déclarée : soi, père, grand-père, ancêtres connus, mère, localité, notes), `matches` JSONB (doublons suggérés), `review_note`, `reviewed_by`, `submitted_at`, `decided_at` |
| `tree.change_log` | Historique et annulation | `id`, `person_id`, `action` (création, modification, déplacement, fusion, suppression), `before` / `after` JSONB, `by`, `at`, `batch_id` / `submission_id` |
| `tree.import_batch` | Imports en masse | `id`, `file_name`, `rows_total`, `rows_ok`, `rows_error`, `report` JSONB, `status` (analysé, importé, annulé), `by`, `at` |

Contraintes : pas de cycle père/fils (contrôle à l'écriture) ; suppression interdite d'une personne qui a des enfants, sauf rattachement des enfants ou suppression de la branche confirmée ; requêtes d'ascendance et de descendance par CTE récursives, index sur `father_id`.

### §B — Parcours utilisateur « Ma lignée » (première connexion)
1. À la première connexion, l'accès aux arbres est bloqué tant que le formulaire n'est pas rempli **et validé par l'admin**. L'utilisateur choisit d'abord sa famille (ou en propose une nouvelle).
2. Saisie, en latin et/ou en arabe : **prénom**, **nom de famille**, **prénom du père**, **prénom du grand-père**, puis **ancêtres connus** (liste qui remonte génération par génération), et en option la mère, la localité, la branche ou tribu, les dates approximatives, une note et des sources.
3. Consentement : l'utilisateur accepte (ou non) que sa propre fiche soit visible des membres validés ; il ne peut consentir que pour lui-même.
4. Envoi → soumission « en attente ». L'utilisateur voit son statut (en attente, informations demandées, validée, refusée) et le message de l'admin ; il est notifié par e-mail à la décision.
5. Après validation : accès en lecture à **l'arbre de sa famille uniquement** (décisions 1 et 6 du 2026-12-06).

### §C — Administration de l'arbre
- **File de validation** : liste des soumissions ; vue comparée « déclaré » / « déjà dans l'arbre » ; doublons suggérés par similarité de noms (latin et arabe) et de lignée (même père ou même grand-père) ; actions *Rattacher à une fiche existante*, *Créer les fiches manquantes*, *Demander des précisions*, *Refuser*. La validation insère les personnes et crée le lien compte ↔ fiche.
- **Édition ergonomique** directement dans l'arbre : menu sur chaque nœud (ajouter un fils, ajouter le père, modifier, supprimer), panneau latéral de saisie, **glisser-déposer** pour changer de père, **fusion** de deux fiches en double, recherche rapide, raccourcis clavier.
- **Historique** de chaque fiche et **annulation** d'une action ou d'un import complet.
- Ces droits sont réservés à l'admin (le rôle `dataadmin` pourra en recevoir une partie).

### §D — Import en masse (démarrage avec des données existantes)
- Formats : **CSV** exporté de SQL Server (UTF-8, séparateur `,` ou `;` détecté automatiquement, arabe conservé), **JSON de l'arbre actuel** (format `data/<famille>.json` du site *msaken*), Excel ensuite, GEDCOM plus tard.
- Chaque import vise **une famille** (créée au besoin).
- Colonnes **obligatoires** : `id`, `prenom`, `nom`, `id_pere` (vide pour les ancêtres racines).
- Colonnes **facultatives** : `prenom_ar`, `nom_ar`, `surnom`, `sexe`, `mere_prenom`, `mere_nom`, `id_mere`, `naissance`, `deces`, `vivant`, `localite`, `branche`, `notes`, `source`, `photo` (nom de fichier dans un ZIP joint, ou URL).
- Déroulé : dépôt du fichier → **analyse à blanc** avec rapport (ids en double, `id_pere` inconnu, cycles, plusieurs racines, champs obligatoires manquants) → aperçu de l'arbre → import dans une transaction unique → lot annulable.
- Les `id` d'origine sont conservés (`external_id`) pour pouvoir réimporter ou mettre à jour.
- Un modèle de fichier téléchargeable est fourni.

### §E — Affichage et outils
- **Niveau 1 (V0.4, simple)** : arbre hiérarchique de descendance à partir d'un ancêtre ; zoom et déplacement ; ouvrir/replier les branches ; noms en latin, en arabe ou les deux ; mise en évidence de sa propre lignée ; fiche personne au clic.
- **Niveau 2 (V0.8)** : vue ascendance (« mes ancêtres ») ; recherche avec centrage sur la personne ; **chemin de parenté** entre deux personnes ; orientation verticale ou horizontale ; mini-carte ; vue liste par générations.
- **Niveau 3 (V0.8 et au-delà)** : vue en éventail, export PNG/PDF, impression, statistiques (nombre de générations, branches, localités).
- **Technique proposée** : `d3-hierarchy` pour la mise en page simple du niveau 1 ; **React Flow + ELK** pour l'édition interactive (glisser-déposer, menus) ; chargement progressif par générations pour les grands arbres.

### §F — Photos
- Stockage d'objets (Neon Object Storage, Cloudflare R2 ou équivalent) : le disque de Render n'est pas persistant.
- Miniatures générées à l'envoi ; formats JPEG/PNG/WebP ; taille limitée.
- Consentement requis pour la photo d'une personne vivante.

### §G — Vie privée
- L'arbre contient des **données personnelles** (noms, filiations, photos), dont des personnes vivantes.
- Visibilité réservée aux membres authentifiés ; option pour masquer les détails des personnes vivantes (seul le prénom reste visible).
- Droit de rectification et de retrait sur simple demande ; chaque modification est journalisée.
- Le lien futur entre l'arbre et les résultats ADN relèvera du lot Conformité (données sensibles).

### §H — Reprise de l'arbre existant (site *msaken*)
- Source actuelle : `kamelgazzah.github.io/msaken/msaken_tree.html?tree=<famille>` (Treant.js), données dans `data/<famille>.json` ; données maîtres dans SQL Server.
- Dépôt : https://github.com/kamelgazzah/msaken — fichier de référence `data/gazzah.json` (les fichiers `gazzah-01.json` et `gazzah.json` à la racine sont des versions antérieures, plus courtes).
- Constat (analyse du 2026-12-06) : **1 146 personnes** sur 25 générations ; champs `id`, `nom`, `genre`, `id_pere`, `photourl`, `comments` ; **tous les prénoms sont en arabe** (aucun en latin), une partie en caractères arabes « de présentation » (copiés d'un PDF) ; 137 commentaires historiques ; 6 photos référencées ; **26 personnes dont le père est absent** du fichier ; l'ancêtre racine (الجد الجامع لأهل القصور الخمسة) et les fondateurs des qsours sont **communs** à d'autres familles (ex. `bensikali.json`).
- **Réalisé en V0.4** : `id` → `legacy_id`, `id_pere` → `legacy_father_id` puis `father_id` (résolu sur toute la base, donc entre familles), `nom` → prénom arabe normalisé (NFKC), prénom latin **translittéré automatiquement** (dictionnaire des 442 prénoms distincts, style tunisien : محمد → Mohamed, بلقاسم → Belgacem), `genre` → genre, `comments` → notes. Photos et fiches `popups/` : plus tard (V0.7, stockage d'objets).
- Statut « vivant » (décision du 2026-12-06) : **présumé décédé** si au moins 4 générations de descendants, décès mentionné dans les notes (توفي…) ou date ancienne (< 1950, date hégirienne) ; les ancêtres d'une personne datée sont aussi décédés. Résultat : 86 présumés décédés, 1 060 masqués pour les membres. Outil admin « **Décédé + ascendants** » pour compléter rapidement.
- **Import en production** : script unique `server/tree/seeds/` (seed `2026-12-06-tree-msaken-gazzah`), données copiées dans le dépôt *ydna* (dépôt autonome, décision de l'admin) ; exécuté au premier démarrage après le déploiement ; jamais rejoué (table `app_migrations`, familles existantes ignorées, verrou, transaction).
- ⚠️ L'arbre actuel du site *msaken* est **public** et montre des personnes vivantes sans consentement : **décision de l'admin (2026-12-06) : retirer les arbres du site public une fois l'import dans ydna testé et validé** (étape à confirmer par l'admin).

### Décisions (2026-12-06)
1. Accès aux arbres **après validation** de l'admin.
2. **Un arbre par famille**.
3. Personnes vivantes : **non visibles** pour le moment, sauf consentement de la personne concernée.
4. Import : l'admin exporte ses données SQL Server en **CSV** ; le JSON de l'arbre actuel sera aussi accepté.

5. Plusieurs comptes réclament la même personne : **l'admin tranche** dans la file de validation (les demandes concurrentes y sont signalées côte à côte).
6. Visibilité : un membre validé voit **uniquement l'arbre de sa famille** (celle de sa fiche validée). L'admin voit tous les arbres.

---

## Décisions et observations

| Date | Décision / observation |
|---|---|
| 2026-12-05 | Architecture recommandée : monolithe modulaire (modules core / reference / msaken / ydna, un PostgreSQL à 4 schémas). Validation globale en attente. |
| 2026-12-06 | Paramétrage SMTP avancé de V0.3 à V0.2 à la demande de l'admin (configuration + test). Les envois automatiques (confirmation, réinitialisation) restent prévus en V0.3. |
| 2026-12-06 | Versioning : version unique dans `package.json`, incrémentée par `npm run release` ; un hook `pre-push` refuse un push sans nouvelle version. |
| 2026-12-06 | Risque : l'offre gratuite Render peut bloquer les ports SMTP sortants — à confirmer avec le bouton de test ; sinon offre payante ou API d'envoi d'e-mails. |
| 2026-12-06 | **Confirmé : Render n'autorise pas le SMTP.** Les e-mails passent par l'**API Gmail (HTTPS, OAuth 2)** avec un compte d'expédition dédié, configuré dans l'admin (jamais en dur). Le paramétrage SMTP de la V0.2 est remplacé. |
| 2026-12-06 | Comptes : création **par l'admin uniquement** dans un premier temps (invitation + définition du mot de passe) ; l'inscription libre sera ouverte ensuite (V0.3.x). |
| 2026-12-06 | Première famille de l'arbre : **Gazzah** ; affichage en **lettres arabes et latines**. Données migrées depuis le dépôt GitHub du projet *msaken*. |
| 2026-12-06 | Développement : uniquement des données ADN fictives (données sensibles, RGPD art. 9). |
| 2026-12-06 | Nouveau module **Arbre généalogique** demandé par l'admin, planifié en V0.4 → V0.7 juste après les comptes (V0.3). Les lots suivants sont renumérotés (langues V0.8, migration Msaken V0.9, conformité V0.10, référentiels V0.11, kits V0.12). Non développé à ce stade. |
| 2026-12-06 | Un module `tree` s'ajoute aux modules de l'architecture cible (schéma PostgreSQL `tree`). |
| 2026-12-06 | Arbre : accès après validation ; un arbre par famille ; vivants masqués sauf consentement ; import CSV (SQL Server) + JSON de l'arbre actuel (1 146 personnes pour *gazzah*). |
| 2026-12-06 | Arbre : l'admin tranche les revendications concurrentes d'une même personne ; un membre ne voit que l'arbre de sa famille. Toutes les questions du module sont tranchées. |
| 2026-12-06 | **Envoi des e-mails mis en pause** (Render bloque le SMTP, y compris le port 587) : les liens d'invitation / mot de passe sont transmis par l'admin. Fournisseur à choisir plus tard (Brevo recommandé). Le module Gmail API reste dans le code. |
| 2026-12-07 | **V0.5.1** : l'admin constate que l'arbre El Gazzah importé ne correspond pas au site public. Référence = ce qu'affiche `msaken_tree.html?tree=gazzah` (dépôt msaken cloné dans `d:\kamel\msaken`) : la racine et ses descendants (1 105 personnes). Décisions : supprimer et réimporter El Gazzah ; retirer علي (255) de Msaken (8 personnes comme le site) ; garder les lettres arabes normalisées (affichage identique, recherche fiable). Ajout demandé : une vue identique au site public (V0.5.2). **Règle : V0.5.1 est la dernière version qui insère ou remplace des données d'arbre ; ensuite, les arbres ne sont modifiés que par l'admin dans l'application** (aucun nouveau script d'import automatique). |
| 2026-12-06 | **V0.5.0** demandée par l'admin : les données des arbres sont en base (PostgreSQL, schéma `tree`) ; l'admin peut ajouter, modifier, déplacer et supprimer chaque personne ; interface en **français, anglais et arabe**. Livrée avant les e-mails et l'inscription libre ; lots suivants renumérotés (contributions V0.6, édition suite V0.7, affichage V0.8, langues suite V0.9, migration Msaken V0.10, conformité V0.11, référentiels V0.12, kits V0.13). Choix : suppression seulement sans enfants, père = homme (arbre patrilinéaire), documents de pilotage en français. |
| 2026-12-06 | Affichages « modernes » demandés par l'admin, dans l'ordre : 1 arbre interactif, 2 éventail, 4 Ma lignée, 3 poster, 5 galaxie 3D ; la liste actuelle est conservée ; livraison groupée avec la V0.4.0. |
| 2026-12-06 | Deux arbres importés : **Msaken** (`msaken.json`, conservé tel quel) et **El Gazzah**, en arabe (+ latin automatique) ; script exécuté une seule fois au prochain déploiement ; données recopiées dans le dépôt *ydna* (autonome) ; les arbres seront ensuite **supprimés du site public *msaken*** après validation. |
| 2026-12-06 | Arbre Gazzah : source `github.com/kamelgazzah/msaken` (`data/gazzah.json`) ; noms latins générés automatiquement et corrigeables ; règle « présumé décédé » validée par l'admin (4 générations de descendants, décès mentionné ou date ancienne). |
