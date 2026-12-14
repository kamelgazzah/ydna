---
id: admin-statistiques
title: Statistiques de visites
audience: admin
page: admin
order: 33
keywords: statistiques | visites | tableau de bord | audience | pays | adresse ip | ip | ipinfo | détecter | localiser | drapeau | provenance | pages les plus vues | purger | journal des visites | mes adresses | mon adresse ip | exclure | ne pas compter | mes visites | cet appareil | notrack
questions: Comment attribuer un pays à une adresse IP ? | Comment détecter automatiquement le pays des visiteurs ? | Comment lire les statistiques de visites ? | Comment ne plus compter mes propres visites ?
---

## Lire les statistiques
Menu du badge → **Statistiques de visites** (admin seul). En haut, choisissez **Tout**, **Site public** ou **Espace ydna**, et pour l’espace ydna **Membres** ou **Sans compte**. Les chiffres clés (total, 7 derniers jours, 24 dernières heures, adresses IP distinctes, membres actifs) sont suivis des visites par jour et des pages les plus vues sur 30 jours, des **Visites par pays**, puis de la liste des **Visites**. Les comptes admin ne sont pas comptés. Les visites sont gardées 365 jours ; **Purger le journal des visites** en supprime plus tôt.

## Visites par pays et recherche dans les visites
**Visites par pays** classe les pays sur une période au choix : **30 jours** (par défaut), **Mois**, **Année** ou **Plage** (du … au … ; sans dates, toute la période). Les 12 premiers pays ont chacun leur barre, les suivants sont réunis dans **Autres** et les adresses IP sans pays dans **Inconnu**. Au survol, une bulle donne le nombre de visites, leur part et le nombre d’adresses IP. Un clic sur un pays (ou sur **Inconnu**) filtre la liste des visites sur ce pays et cette période. **Tableau** affiche tous les pays en chiffres.

La liste des **Visites** montre 50 visites par page, les plus récentes d’abord, avec **«**, **‹ Précédente**, **Suivante ›** et **»** pour passer d’une page à l’autre. Filtres : **Du** et **Au** (dates comprises), **Pays** (ou **Inconnu**), **Adresse IP** (une partie suffit, par exemple « 41.226. ») et **Page** (pour l’espace ydna : page, nom ou e-mail d’un membre). **Effacer les filtres** revient à toutes les visites.

## Pays des adresses IP
Dans la liste des **Visites**, la colonne **Pays** attribue un pays à une adresse IP ; il vaut pour toutes ses visites, passées et futures. Dans la liste, tapez les premières lettres du pays (« t » puis « tu » pour Tunisie) pour y aller directement. **Détecter** demande le pays de cette IP au site ipinfo.io ; **Détecter les IP sans pays** le fait pour toutes les IP qui n’en ont pas encore (50 au plus par clic, les plus récentes d’abord). Un pays déjà choisi n’est jamais remplacé : pour le corriger, choisissez-en un autre dans la liste, ou « — Pays — » pour l’effacer. 🔍 ouvre la fiche de l’IP sur ipinfo.io. Les adresses IP ne sont envoyées à ipinfo.io que sur votre clic (la page Confidentialité du site le mentionne) ; les adresses privées (réseau local) ne peuvent pas être localisées.

## Exclure mon adresse IP et cet appareil
Vos propres visites faussent les statistiques. La carte **Mes adresses et cet appareil** affiche **votre adresse IP publique** ; **Ne plus enregistrer les visites de cette IP** l’ajoute aux adresses exclues (avec une étiquette facultative, « Maison », « Travail »…) et, si vous cochez la case, supprime les visites déjà enregistrées depuis elle. Ensuite, rien de ce qui vient de cette adresse n’est enregistré : site public, SmartDNA avec ou sans compte, liens partagés. Votre adresse peut changer (fournisseur, téléphone en 4G) : la carte le signale, excluez alors la nouvelle ; **Retirer** enregistre de nouveau une adresse, **Exclure une autre adresse** en ajoute une à la main. Pour un téléphone, préférez **Ne pas compter cet appareil** : le choix est gardé par le navigateur, même quand l’adresse change ; une page du site public s’ouvre pour l’y enregistrer aussi. À refaire sur chaque appareil et chaque navigateur.
