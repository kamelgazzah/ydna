---
id: admin-site-public
title: Administration — site public
audience: admin
page: admin
order: 32
keywords: site public | site statique | github pages | dna | liens | ressources | j-l192 | ajouter un lien | fiche | rubrique | article | medium | publier | publication | aperçu | masquer | archiver | doublon | lien mort | vérifier les liens | nouveautés | traduction | langues | jeton | token | github_dna_token | recherche | rechercher | recherche du site | moteur de recherche | loupe | index | indexation | indexer | search index | github action | action github | google | référencement | search console | sitemap
questions: Comment ajouter un lien sur le site public ? | Comment publier les changements du site public ? | Comment retirer un lien du site public ? | Comment fonctionne la recherche du site public ? | Pourquoi la recherche du site ne trouve-t-elle pas un ajout récent ? | Comment le site est-il indexé par Google ? | Comment importer les nouvelles pages du dépôt dna ?
---

## Ajouter une fiche
Administration → **Site public** → **+ Ajouter une fiche** : choisissez la **rubrique**, collez l’**adresse** (SmartDNA signale si elle est déjà dans le site), écrivez le **titre en français** (obligatoire). Les autres langues sont facultatives (**Autres langues**) : une langue non remplie affiche le texte français. **Langue du contenu lié** indique la langue de la page visée (EN, AR…). Pour une carte d’article (rubrique « Mes articles »), ajoutez aussi l’étiquette, le résumé et choisissez une icône. La date d’ajout est celle du jour : la fiche apparaît dans **Nouveautés** sur le site pendant 60 jours.

## Modifier, déplacer, masquer, archiver
**Modifier** ouvre la fiche ; changer la **rubrique** la déplace. L’**état** se change directement dans la liste : **Publiée** (visible sur le site), **Masquée** (gardée mais invisible), **Archivée** (retirée, conservée pour l’historique). Rien n’est supprimé. **Historique** montre chaque changement, sa date et son auteur. La recherche et les filtres (rubrique, état) aident à retrouver une fiche.

## Vérifier les liens
**Vérifier les liens** essaie d’ouvrir chaque lien publié. « lien introuvable » : la page n’existe plus (404) ; « à vérifier » : le site ne répond pas ou refuse les vérifications automatiques (Facebook, par exemple) — ouvrez-le à la main. Le filtre **Liens à vérifier** les regroupe.

## Publier
Les changements ne sont visibles sur le site qu’après publication. **1. Aperçu de la publication** liste les fichiers qui changeront (les pages des 5 langues et `content/site.json`). Cochez la confirmation puis **2. Publier** : SmartDNA met à jour le dépôt **dna** sur GitHub (un commit), et GitHub Pages met le site à jour en une minute environ. Si une page a été modifiée à la main dans le dépôt depuis la dernière publication, SmartDNA le signale et demande une confirmation avant de remplacer cette partie. Seule la zone des liens est gérée ici : l’en-tête, le menu et le pied de page ne changent pas. La recherche du site public se met à jour toute seule quelques minutes après la publication. Les articles et les récits que l’administrateur a marqués « site public » dans la **Bibliothèque** sont ajoutés à chaque publication (page « Articles scientifiques » et page « Récits ») : l’aperçu indique combien.

## Mise en route
La première fois, **Importer le contenu actuel du site** charge les liens déjà publiés (fichier `content/site.json` du dépôt dna) ; cela ne se fait qu’une fois. Quand de nouvelles pages sont ajoutées au dépôt (par exemple « Sociétés de tests ADN »), **Nouvelles pages du dépôt ?** les liste et **Importer ces pages** les ajoute sans toucher aux autres. Chaque page a son onglet au-dessus de la liste des fiches. Pour publier, le serveur a besoin d’un jeton GitHub **GITHUB_DNA_TOKEN** limité au dépôt dna (« Contents : lecture et écriture »), placé dans les variables d’environnement de Render ; il expire au plus tard au bout d’un an et se renouvelle de la même façon.

## Recherche et indexation
**Pour le visiteur** : la **loupe** en haut de chaque page (ou les touches « / » et Ctrl+K) ouvre la recherche du site. Les résultats sont classés par pertinence et regroupés par page, les mots trouvés sont surlignés, et un clic mène à l’endroit exact de la page ou au site cité. Elle accepte les mots incomplets (« yfu » trouve YFull), les fautes de frappe (« gedmach » trouve GEDmatch), les accents et les formes de l’arabe, et cherche dans les autres langues quand il y a peu de résultats. Aucune IA et aucun serveur : tout se passe dans le navigateur, rien n’est envoyé.

**L’indexation** : la recherche s’appuie sur un **index**, un fichier par langue qui résume chaque section et chaque fiche des pages. Il est reconstruit **tout seul** par une tâche GitHub (une **GitHub Action** nommée **Search index**) à chaque modification des pages, y compris après chaque **Publier** de SmartDNA ; comptez quelques minutes. Rien à faire dans SmartDNA.

**Si une nouvelle fiche n’est pas trouvée** : attendez 5 minutes et rechargez la page. Sinon, ouvrez la [page de la tâche Search index](https://github.com/kamelgazzah/dna/actions/workflows/search-index.yml) sur GitHub, puis **Run workflow** pour la relancer ; le détail (journal, dépannage, droits) est dans le manuel technique.

**Google** : être trouvé sur Google est une autre indexation, faite par Google lui-même. Le site y est déclaré (Google Search Console) avec son plan `sitemap.xml` ; pour accélérer la prise en compte d’une nouvelle page, utilisez **Inspection de l’URL** → **Demander l’indexation** dans Search Console.

## Connexion du site à SmartDNA
Le bloc **Connexion du site à SmartDNA** (en haut de cette page) donne l’**adresse de l’API** que le site public utilise pour les visites, le **nombre de vues** affiché sous le nom du site, et bientôt les commentaires et les réactions. **Enregistrer**, puis cocher la case et **Publier la connexion** : le fichier `site-config.json` du site est mis à jour (un commit). **Changement d’hébergeur** : saisissez la nouvelle adresse et publiez, rien d’autre à modifier dans le site. **Autres sites autorisés** : adresses de sites (en plus de celles du serveur) qui peuvent appeler l’API, par exemple un futur nom de domaine du site.

## Commentaires et réactions
En bas de chaque page du site public : **boutons de partage** (Facebook, X, WhatsApp, LinkedIn, Telegram, e-mail, copier le lien ; sur mobile, le partage du téléphone), **réactions** (👍 ❤️ 😮 😂 👏 🧬) et **commentaires**. Chaque carte d’article ou de lien a aussi son bouton de partage. Les commentaires s’affichent **tout de suite, sans modération préalable** ; un seul fil par page pour les 5 langues. Le bloc **Commentaires et réactions** (en haut de cette page) permet de les activer ou non, de choisir les emojis et le nombre de **signalements** au-delà duquel un commentaire est masqué tout seul, puis de **masquer**, **afficher**, **supprimer** un commentaire ou de **bloquer l’adresse** de son auteur (une empreinte, jamais l’adresse elle-même). Protections automatiques : champ piège contre les robots, 5 commentaires au plus par 10 minutes et par connexion, 2 liens au plus par message.

**Questions des visiteurs** : en haut de chaque page (accueil compris), le bouton **❓ Une question ?** ouvre le formulaire en mode **Question** (« Vous avez une question ? On est là pour vous répondre »). Une question est publique, sans e-mail du visiteur ; elle porte le badge *En attente de réponse*. Chaque nouvelle question vous est envoyée par e-mail (si l’envoi est configuré dans Administration → E-mail). Dans le bloc **Commentaires et réactions**, le filtre **Questions sans réponse** et le compteur ❓ les regroupent ; **Répondre officiellement** publie la réponse sous la question avec la mention « Réponse de Kamel El Gazzah » (nom réglable) et le badge *Répondu* ; la réponse peut être modifiée ou retirée. La case **Questions des visiteurs** active ou désactive la fonction.
