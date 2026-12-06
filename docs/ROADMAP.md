# Roadmap YDNA

**Version actuelle : V0.2.0**

Légende : ✅ terminé · 🟦 en cours · ⬜ prévu · ⏸ reporté

Référence détaillée : [PROPOSITION_ARCHITECTURE.md](PROPOSITION_ARCHITECTURE.md) (architecture cible, validation en cours).
Règle : cette roadmap est mise à jour **à chaque version** (`npm run release`). Visible uniquement par le rôle *admin*.

---

## Court terme — Sécuriser, structurer, lancer l'arbre généalogique

| Version | Lot | Statut | Contenu | Dépend de |
|---|---|---|---|---|
| V0.1.0 | Existant | ✅ | Site statique 5 langues (GitHub Pages) ; app React + Node + PostgreSQL (Render + Neon) ; connexion e-mail/mot de passe (Better Auth) ; statistiques de visites | — |
| V0.2.0 | Socle d'administration | ✅ | Rôles `admin` / `dataadmin` / `user` (admin désigné par variable d'environnement) ; roadmap et changelog réservés à l'admin ; badge utilisateur + panneau compte avec version ; profil (nom, « À propos ») ; versioning automatique à chaque push ; paramétrage SMTP Gmail chiffré + test ; correction de l'adresse IP des visiteurs | V0.1 |
| V0.3.0 | Comptes et e-mail | ⬜ | Inscription « e-mail d'abord » avec lien de confirmation ; réinitialisation du mot de passe ; mode d'inscription (fermée / invitation / ouverte) ; gestion des utilisateurs et des rôles dans l'admin. **Prérequis de l'arbre** : aujourd'hui seules les adresses de `ALLOWED_EMAILS` peuvent créer un compte | V0.2 ; envoi SMTP opérationnel depuis l'hébergeur |
| V0.4.0 | Arbre 1 — Données, import, affichage simple | ⬜ | Modèle de données (§A) ; **import en masse** CSV/Excel (§D) ; page « Arbre généalogique » réservée aux membres avec un affichage simple (§E, niveau 1) ; fiche personne en lecture | V0.3 |
| V0.5.0 | Arbre 2 — Contributions et validation | ⬜ | Parcours « Ma lignée » obligatoire à la première connexion (§B) ; soumissions en attente ; **file de validation admin** avec rapprochement des doublons (§C) ; lien « Arbre généalogique » dans l'en-tête du site public (5 langues) vers l'espace authentifié | V0.4 |
| V0.6.0 | Arbre 3 — Édition ergonomique admin | ⬜ | Édition directe dans l'arbre : ajouter, modifier, déplacer (glisser-déposer), supprimer, fusionner des doublons ; historique et annulation ; photos (§C, §F) | V0.5 ; stockage d'objets pour les photos |
| V0.7.0 | Arbre 4 — Options d'affichage et outils | ⬜ | Ascendance / descendance, recherche, chemin de parenté entre deux personnes, vues alternatives, export (§E, niveaux 2 et 3) | V0.4 |
| V0.8.0 | Interface et langues | ⬜ | Traductions centralisées 5 langues + RTL arabe ; sélecteur d'espace Msaken / YDNA General | V0.2 |

## Moyen terme — Migrer Msaken, poser YDNA

| Version | Lot | Statut | Contenu | Dépend de |
|---|---|---|---|---|
| V0.9.0 | Migration Msaken | ⬜ | Façade publique pré-rendue, contenus Markdown 5 langues, redirections depuis GitHub Pages | V0.8 |
| V0.10.0 | Conformité | ⬜ | Analyse d'impact (AIPD), consentement explicite, export/suppression des données, chiffrement, sauvegardes | **Préalable à toute donnée ADN réelle** |
| V0.11.0 | Référentiels | ⬜ | Lieux (Tunisie d'abord) ; arbre des haplogroupes (source sous licence compatible) | V0.2 |
| V0.12.0 | Profils et kits | ⬜ | Profil généalogique, confidentialité par champ ; kits Y-SNP / Y-STR ; niveaux de preuve ; statut « membre actif » ; lien kit ↔ personne de l'arbre | V0.10, V0.11, V0.5 |
| V1.0.0 | Matching v1 | ⬜ | Distance STR, haplogroupe/SNP partagés ; rapprochements géographiques séparés ; ouverture publique | V0.12 |

## Long terme — Fonctions avancées

| Lot | Statut | Contenu | Dépend de |
|---|---|---|---|
| Arbre 5 — Généalogie complète | ⬜ | Unions (épouses multiples, lignées maternelles), import/export **GEDCOM**, plusieurs arbres (par famille, tribu, localité) reliés entre eux | V0.7 |
| mtDNA | ⬜ | Kits mtDNA, haplogroupes mt, matching mt | V1.0 |
| Rôle dataadmin | ⬜ | Périmètre à définir (curation, validation des données, dont la file de validation de l'arbre) | spécification |
| Noms de familles | ⬜ | Tunisie puis international : variantes latin/arabe, répartition, statistiques, sources ; alimenté par les noms de l'arbre | V0.11 |
| Phylogénie et migrations | ⬜ | Explorateur d'arbre phylogénétique, cartes, TMRCA | V1.0 |
| Notifications | ⬜ | Alertes (soumission validée/refusée, nouvelles correspondances), messagerie consentie | V0.3, V1.0 |

---

## Spécification — Module Arbre généalogique (V0.4 → V0.7)

### Principes
- **Arbre patrilinéaire d'abord** : chaque personne a au plus un père (`father_id`). La mère est facultative (fiche liée ou simple nom). Les unions complètes viendront avec « Arbre 5 ».
- **Noms en double écriture** : chaque nom peut être saisi en **latin et/ou en arabe** ; au moins une des deux écritures est obligatoire. L'affichage bascule entre latin, arabe (RTL) ou les deux.
- **Rien n'entre dans l'arbre final sans validation de l'admin.** Les saisies des utilisateurs restent des *propositions*.
- **Aucune donnée inventée** : chaque information garde sa source (déclaration d'un utilisateur, import, document) et son auteur.
- **Accès** : la page est liée depuis le site public, mais son contenu est réservé aux utilisateurs authentifiés.

### §A — Modèle de données (schéma PostgreSQL `tree`)

| Table | Rôle | Colonnes principales |
|---|---|---|
| `tree.person` | Une personne de l'arbre validé | `id` (UUID), `external_id` (id d'origine à l'import, unique par lot), `given_name_lat`, `given_name_ar`, `family_name_lat`, `family_name_ar`, `nickname` (*laqab*), `sex`, `father_id` → `person`, `mother_id` → `person` (facultatif), `mother_given_name` / `mother_family_name` (si la mère n'a pas de fiche), `birth_year`, `birth_year_approx`, `death_year`, `is_living`, `locality`, `branch` (branche / tribu, facultatif), `notes`, `photo_key`, `source`, `created_by`, `updated_by`, `created_at`, `updated_at`, `row_version` (contrôle des modifications concurrentes) |
| `tree.person` (recherche) | Recherche tolérante | colonnes générées `search_lat` (minuscules, sans accents) et `search_ar` (arabe normalisé : sans voyelles brèves, alef/ya/ta marbuta unifiés) + index trigrammes (`pg_trgm`) |
| `tree.user_person` | Lien compte ↔ fiche | `user_id`, `person_id`, `status` (proposé / confirmé). Une fiche est réclamée par un seul compte. |
| `tree.submission` | Proposition d'un utilisateur | `id`, `user_id`, `status` (`pending`, `needs_info`, `approved`, `rejected`), `payload` JSONB (la chaîne déclarée : soi, père, grand-père, ancêtres connus, mère, localité, notes), `matches` JSONB (doublons suggérés), `review_note`, `reviewed_by`, `submitted_at`, `decided_at` |
| `tree.change_log` | Historique et annulation | `id`, `person_id`, `action` (création, modification, déplacement, fusion, suppression), `before` / `after` JSONB, `by`, `at`, `batch_id` / `submission_id` |
| `tree.import_batch` | Imports en masse | `id`, `file_name`, `rows_total`, `rows_ok`, `rows_error`, `report` JSONB, `status` (analysé, importé, annulé), `by`, `at` |

Contraintes : pas de cycle père/fils (contrôle à l'écriture) ; suppression interdite d'une personne qui a des enfants, sauf rattachement des enfants ou suppression de la branche confirmée ; requêtes d'ascendance et de descendance par CTE récursives, index sur `father_id`.

### §B — Parcours utilisateur « Ma lignée » (première connexion)
1. À la première connexion, l'accès aux arbres est bloqué tant que le formulaire n'est pas rempli.
2. Saisie, en latin et/ou en arabe : **prénom**, **nom de famille**, **prénom du père**, **prénom du grand-père**, puis **ancêtres connus** (liste qui remonte génération par génération), et en option la mère, la localité, la branche ou tribu, les dates approximatives, une note et des sources.
3. Case de consentement : publication des noms dans l'arbre réservé aux membres.
4. Envoi → soumission « en attente ». L'utilisateur voit son statut (en attente, informations demandées, validée, refusée) et le message de l'admin.
5. **À trancher** : la consultation est-elle ouverte dès l'envoi du formulaire (proposé) ou seulement après validation ?

### §C — Administration de l'arbre
- **File de validation** : liste des soumissions ; vue comparée « déclaré » / « déjà dans l'arbre » ; doublons suggérés par similarité de noms (latin et arabe) et de lignée (même père ou même grand-père) ; actions *Rattacher à une fiche existante*, *Créer les fiches manquantes*, *Demander des précisions*, *Refuser*. La validation insère les personnes et crée le lien compte ↔ fiche.
- **Édition ergonomique** directement dans l'arbre : menu sur chaque nœud (ajouter un fils, ajouter le père, modifier, supprimer), panneau latéral de saisie, **glisser-déposer** pour changer de père, **fusion** de deux fiches en double, recherche rapide, raccourcis clavier.
- **Historique** de chaque fiche et **annulation** d'une action ou d'un import complet.
- Ces droits sont réservés à l'admin (le rôle `dataadmin` pourra en recevoir une partie).

### §D — Import en masse (démarrage avec des données existantes)
- Formats : **CSV et Excel** (GEDCOM plus tard).
- Colonnes **obligatoires** : `id`, `prenom`, `nom`, `id_pere` (vide pour les ancêtres racines).
- Colonnes **facultatives** : `prenom_ar`, `nom_ar`, `surnom`, `sexe`, `mere_prenom`, `mere_nom`, `id_mere`, `naissance`, `deces`, `vivant`, `localite`, `branche`, `notes`, `source`, `photo` (nom de fichier dans un ZIP joint, ou URL).
- Déroulé : dépôt du fichier → **analyse à blanc** avec rapport (ids en double, `id_pere` inconnu, cycles, plusieurs racines, champs obligatoires manquants) → aperçu de l'arbre → import dans une transaction unique → lot annulable.
- Les `id` d'origine sont conservés (`external_id`) pour pouvoir réimporter ou mettre à jour.
- Un modèle de fichier téléchargeable est fourni.

### §E — Affichage et outils
- **Niveau 1 (V0.4, simple)** : arbre hiérarchique de descendance à partir d'un ancêtre ; zoom et déplacement ; ouvrir/replier les branches ; noms en latin, en arabe ou les deux ; mise en évidence de sa propre lignée ; fiche personne au clic.
- **Niveau 2 (V0.7)** : vue ascendance (« mes ancêtres ») ; recherche avec centrage sur la personne ; **chemin de parenté** entre deux personnes ; orientation verticale ou horizontale ; mini-carte ; vue liste par générations.
- **Niveau 3 (V0.7 et au-delà)** : vue en éventail, export PNG/PDF, impression, statistiques (nombre de générations, branches, localités).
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

### Points à clarifier
1. Accès aux arbres dès l'envoi du formulaire ou seulement après validation ?
2. Un seul grand arbre (M'saken) ou plusieurs arbres (par famille ou tribu) dès le départ ?
3. Les membres voient-ils les personnes vivantes en détail, ou seulement les défunts ?
4. Format exact du fichier existant à importer (CSV, Excel, autre) et volume approximatif.
5. Que faire si plusieurs comptes réclament la même personne ?

---

## Décisions et observations

| Date | Décision / observation |
|---|---|
| 2026-12-05 | Architecture recommandée : monolithe modulaire (modules core / reference / msaken / ydna, un PostgreSQL à 4 schémas). Validation globale en attente. |
| 2026-12-06 | Paramétrage SMTP avancé de V0.3 à V0.2 à la demande de l'admin (configuration + test). Les envois automatiques (confirmation, réinitialisation) restent prévus en V0.3. |
| 2026-12-06 | Versioning : version unique dans `package.json`, incrémentée par `npm run release` ; un hook `pre-push` refuse un push sans nouvelle version. |
| 2026-12-06 | Risque : l'offre gratuite Render peut bloquer les ports SMTP sortants — à confirmer avec le bouton de test ; sinon offre payante ou API d'envoi d'e-mails. |
| 2026-12-06 | Développement : uniquement des données ADN fictives (données sensibles, RGPD art. 9). |
| 2026-12-06 | Nouveau module **Arbre généalogique** demandé par l'admin, planifié en V0.4 → V0.7 juste après les comptes (V0.3). Les lots suivants sont renumérotés (langues V0.8, migration Msaken V0.9, conformité V0.10, référentiels V0.11, kits V0.12). Non développé à ce stade. |
| 2026-12-06 | Un module `tree` s'ajoute aux modules de l'architecture cible (schéma PostgreSQL `tree`). |
