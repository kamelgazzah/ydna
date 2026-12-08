---
id: admin-site-public
title: Administration — site public
audience: admin
page: admin
order: 32
keywords: site public | site statique | github pages | dna | liens | ressources | j-l192 | ajouter un lien | fiche | rubrique | article | medium | publier | publication | aperçu | masquer | archiver | doublon | lien mort | vérifier les liens | nouveautés | traduction | langues | jeton | token | github_dna_token
questions: Comment ajouter un lien sur le site public ? | Comment publier les changements du site public ? | Comment retirer un lien du site public ?
---

## Ajouter une fiche
Administration → **Site public** → **+ Ajouter une fiche** : choisissez la **rubrique**, collez l’**adresse** (SmartDNA signale si elle est déjà dans le site), écrivez le **titre en français** (obligatoire). Les autres langues sont facultatives (**Autres langues**) : une langue non remplie affiche le texte français. **Langue du contenu lié** indique la langue de la page visée (EN, AR…). Pour une carte d’article (rubrique « Mes articles »), ajoutez aussi l’étiquette, le résumé et choisissez une icône. La date d’ajout est celle du jour : la fiche apparaît dans **Nouveautés** sur le site pendant 60 jours.

## Modifier, déplacer, masquer, archiver
**Modifier** ouvre la fiche ; changer la **rubrique** la déplace. L’**état** se change directement dans la liste : **Publiée** (visible sur le site), **Masquée** (gardée mais invisible), **Archivée** (retirée, conservée pour l’historique). Rien n’est supprimé. **Historique** montre chaque changement, sa date et son auteur. La recherche et les filtres (rubrique, état) aident à retrouver une fiche.

## Vérifier les liens
**Vérifier les liens** essaie d’ouvrir chaque lien publié. « lien introuvable » : la page n’existe plus (404) ; « à vérifier » : le site ne répond pas ou refuse les vérifications automatiques (Facebook, par exemple) — ouvrez-le à la main. Le filtre **Liens à vérifier** les regroupe.

## Publier
Les changements ne sont visibles sur le site qu’après publication. **1. Aperçu de la publication** liste les fichiers qui changeront (les pages des 5 langues et `content/site.json`). Cochez la confirmation puis **2. Publier** : SmartDNA met à jour le dépôt **dna** sur GitHub (un commit), et GitHub Pages met le site à jour en une minute environ. Si une page a été modifiée à la main dans le dépôt depuis la dernière publication, SmartDNA le signale et demande une confirmation avant de remplacer cette partie. Seule la zone des liens est gérée ici : l’en-tête, le menu et le pied de page ne changent pas. La recherche du site public se met à jour toute seule quelques minutes après la publication.

## Mise en route
La première fois, **Importer le contenu actuel du site** charge les liens déjà publiés (fichier `content/site.json` du dépôt dna) ; cela ne se fait qu’une fois. Quand de nouvelles pages sont ajoutées au dépôt (par exemple « Sociétés de tests ADN »), **Nouvelles pages du dépôt ?** les liste et **Importer ces pages** les ajoute sans toucher aux autres. Chaque page a son onglet au-dessus de la liste des fiches. Pour publier, le serveur a besoin d’un jeton GitHub **GITHUB_DNA_TOKEN** limité au dépôt dna (« Contents : lecture et écriture »), placé dans les variables d’environnement de Render ; il expire au plus tard au bout d’un an et se renouvelle de la même façon.
