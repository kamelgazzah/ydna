---
id: admin-inscriptions
title: Administration — demandes d’inscription et comptes
audience: admin
page: admin
order: 30
keywords: demande | inscription | valider | approuver | accepter | refuser | rattacher | invité | membre | compte | utilisateur | rôle | lecteur | contributeur | arbres snp | accès | désactiver | mot de passe | lien | invitation
questions: Comment valider une demande d’inscription ? | Comment donner accès à un arbre SNP ? | Comment rattacher un invité à sa fiche ?
---

## Examiner une demande
Administration → **Demandes d’inscription** (le nombre en attente s’affiche sur l’onglet et dans la cloche). Ouvrez une demande : fiche de la personne, filiation, et **suggestions** de personnes de l’arbre (même prénom, score = générations qui correspondent), plus une recherche libre.

## Décider
- **Approuver et rattacher** : le compte est lié à la personne choisie et voit l’arbre de sa famille.
- **Approuver comme invité** : connexion autorisée, aucun arbre généalogique tant qu’il n’est pas rattaché (plus tard : ouvrir la demande → **Rattacher**).
- **Refuser** : motif facultatif communiqué à la personne ; le compte est supprimé 30 jours après.

Une demande ne crée jamais de personne dans l’arbre : si la personne n’y est pas encore, créez-la depuis la fiche de son père, puis rattachez-la.

## Arbres Y-SNP à la validation
Sous la demande, le bloc **Arbres Y-SNP** liste chaque arbre avec **Aucun accès** (par défaut), **Lecteur** ou **Contributeur**. Le choix est enregistré avec l’approbation, pour un invité comme pour un membre rattaché. Pour une demande déjà approuvée, le bouton **Enregistrer** applique un changement.

## Comptes
Administration → **Utilisateurs** : créer un compte (le lien d’invitation part par e-mail, ou reste à copier si l’envoi n’est pas configuré), désactiver, réactiver, supprimer, voir le statut.

**Envoi des e-mails** (Administration → **E-mail**) : invitations, mots de passe oubliés, décisions d’inscription et alertes de questions partent par le **relais Google (Apps Script)** (le plus simple : un petit script dans votre compte Google envoie avec votre Gmail, environ 90 e-mails par jour), **Brevo** (gratuit, 300 e-mails par jour, autorisé par Render), **Gmail** (avancé) ou **SMTP** (pour un autre hébergeur : Render gratuit bloque les ports SMTP). Mise en place du relais Google (le **📘 Guide pas à pas** de l’écran détaille chaque clic et les problèmes fréquents) : **1. Générer le secret**, **Copier le script**, le coller dans un nouveau projet Apps Script, exécuter « autoriser », déployer en **Application Web** (exécuter en tant que : moi ; accès : tout le monde), coller l’adresse /exec, puis **Vérifier le relais** et **Envoyer le test** ; après un nouveau secret, recoller le script et redéployer une nouvelle version. Mise en place de Brevo : créer le compte, confirmer l’adresse d’expédition, créer une clé API, autoriser les IP de Render, coller la clé, puis **Vérifier la clé et l’expéditeur** et **Envoyer le test**. Un **secours** prend le relais si le transport principal échoue ; **Derniers envois** montre ce qui est parti ou non (sans contenu ni adresse). Tant qu’aucun envoi n’est configuré, un bandeau le rappelle en haut de l’Administration.

## Mode secours : base de données indisponible
Si la base de données ne répond pas (quota de l’hébergeur, pause, panne), SmartDNA reste en ligne en **mode secours** : un bandeau rouge l’annonce et les données ne peuvent pas être lues. Le serveur réessaie chaque minute et reprend seul dès que la base répond.

L’administrateur peut ouvrir la **Connexion de secours** (lien du bandeau, ou adresse `/rescue`) avec l’e-mail et le mot de passe de secours réglés dans Render. Elle ne fonctionne que pendant la panne. La page indique l’hébergeur, depuis quand la base manque, la dernière erreur, le nombre d’essais et le prochain ; **Réessayer maintenant** lance un essai tout de suite. Pour régler ce mot de passe : `npm run rescue:hash` sur votre ordinateur, puis copier l’empreinte obtenue dans Render.
