# Infrastructure — référence complète (sans secrets)

État au 8 décembre 2026 (V0.7.1 en cours : 4 pages de ressources du dépôt dna (`ftdna_projects`, `dna_tests`, `scientific_articles`, `my_articles`, 5 langues), menu « Ressources » (`RESOURCES`, `addResourcesGroup`, `initResourcesMenu` dans `js/scripts.js`), enveloppes créées par `tools/new_resource_pages.py`, import des nouvelles pages (`newPages` dans `server/site/routes.js`), onglets de pages dans `SiteAdmin.jsx` ; V0.7.0 : Administration → Site public — schéma `site` (`server/site/schema.js`), génération pure `server/site/render.js` (zone `<!-- smartdna:content -->` des pages du dépôt dna, mise en page `resources`), cible `server/site/target.js` (API Git de GitHub avec `GITHUB_DNA_TOKEN`, ou `SITE_LOCAL_DIR` en local), routes `server/site/routes.js` (`/api/admin/site…` : import, fiches, doublons, historique, vérification des liens, publication), UI `web/src/components/admin/SiteAdmin.jsx`, scripts `scripts/site-extract.mjs` / `site-render.mjs`, dépôt dna : `content/site.json`, `js/resources.js` ; V0.6.23 : lien FTDNA Discover sur la fiche d’une branche (`FtdnaLink` dans `web/src/pages/Ysnp.jsx`, route `PUT /api/admin/phylo/nodes/:id/ftdna`, `phylo.node_source` source `ftdna`) ; V0.6.22 : date de publication GitHub de la version YFull (`yfullPublished` dans `server/phylo/routes.js`, API GitHub sans clé, une fois par version) affichée dans `YfullUpdate.jsx` ; `.form` limité à la largeur (`minmax(0, 1fr)`, champs `max-width: 100%`) ; V0.6.21 : mise à jour contrôlée d'un arbre Y-SNP depuis YFull — `server/phylo/updater.js` (`diffUpdate` / `applyUpdate`), route `POST /api/admin/phylo/trees/:id/yfull-update` dans `server/phylo/routes.js`, panneau `web/src/components/ysnp/YfullUpdate.jsx` (Administration → Phylogénie et fiche d'une branche), journal `yfull-update`, fenêtre Y-SNP agrandissable (`.ph-stage`, clés `ysnp.height` / `ysnp.wide`), colonnes de page `minmax(0, 1fr)` dans `web/src/styles.css` ; V0.6.20 : recherche par la chaîne des noms — `server/tree/namesearch.js` partagé serveur / navigateur (`persons-search` dans `server/tree/routes.js`, barre de recherche de `web/src/pages/Tree.jsx`), recherche « Personne existante » dans la fiche (`PersonCard.jsx`, classe `tree-search inline`), `revealInSheet` dans `web/src/components/Sheet.jsx` ; V0.6.19 : découper une branche Y-SNP — `POST /api/phylo/nodes/:id/split` et `/unsplit` dans `server/phylo/routes.js` (commentaire obligatoire, journal `node-split` / `node-unsplit`), table `phylo.snp_move` réappliquée par `commitImport` (`server/phylo/importer.js`, la source l'emporte), colonne `phylo.node.split`, panneau `SplitForm` / `UnsplitForm` dans `web/src/components/ysnp/NodeAdmin.jsx` ; V0.6.18 : menu du badge (`web/src/components/UserBadge.jsx`) avec une seule ligne Phylogénie Y-SNP ; V0.6.17 : propositions de changements dans l'arbre — table `tree.proposal`, `server/proposals.js` (`POST /api/proposals` public limité, `/api/me/proposals`, `/api/admin/proposals`), `ProposeSheet.jsx`, `ProposalsAdmin.jsx`, « Mes propositions » dans `MySpace.jsx`, la validation applique via les routes admin existantes ; V0.6.16 : élargir un affichage limité — `scope.wide`, `web/src/components/ScopeWiden.jsx` (`MemberPrompt`, `JoinInvite`), lien partagé jamais élargi ; onglets de vues d'un lien partagé (`SHARED_VIEWS` dans `Tree.jsx` / `Ysnp.jsx`), export d'image sur téléphone par `deliver()` / `preview()` dans `web/src/lib/treeviz.js` (menu de partage `navigator.share`, sinon aperçu) ; V0.6.15 : écran d'un lien partagé allégé — classe `shared-lite`, `web/src/components/SharedBar.jsx`, suggestions dans `ShareComments.jsx` (fenêtre), commentaires possibles sur un lien privé pour un membre autorisé (`commentableShare` dans `server/shares.js`), en-tête réduit sur toute page `/tree/s/…`, `/ysnp/s/…`, sans pied de page ni bouton d'aide ; V0.6.14 : partage d'un affichage d'arbre — Administration → Partages (`sharesAdmin` dans `server/shares.js`, `GET /api/admin/shares`, `/views`, `PATCH` annuler / réactiver, colonnes `revoked_at/revoked_by`, réponse 410), journal `app_share_view` (purge `purgeOldShareViews`, même rétention que les visites), visites de l'application sans compte (`POST /api/visits/app` sans session obligatoire : IP seulement sans compte ; `who=` dans `/api/visits/stats` ; `appIsLocal` exporté de `server/visits.js`) ; pages de confidentialité du site `dna` mises à jour ; liens publics (admin seulement, colonnes `app_share.public/public_by/public_at`, `PATCH /api/shares/:id`) lus sans compte via `GET /api/public/shares/:id` (routeur `sharesPublic`, données par `familyPayload(fam, null)` / `phyloPayload(tree, null)` exportés de `server/tree/routes.js` / `server/phylo/routes.js`), commentaires modérés (table `app_share_comment`, `POST /api/public/shares/:id/comments` monté avant `express.json` avec `commentLimit`, notification `share-comment` via `notifyAdmins` exporté de `server/signup.js`), en-tête réduit sans compte (`SHARE_PATH` dans `App.jsx`), `web/src/components/ShareComments.jsx`, export PNG/SVG du bandeau (`exportStage` dans `web/src/lib/treeviz.js`) ; table `app_share`, `server/shares.js` (`POST /api/shares` monté avant `express.json` 10 ko avec limite 256 ko, `GET/DELETE /api/shares/:id`, `GET /api/shares`), `familiesFor` / `treesFor` exportés pour le contrôle d'accès ; navigateur : `store` / `setOverlay` / `snapshot` dans `web/src/lib/viewstate.js`, `web/src/components/ShareDialog.jsx`, `web/src/pages/SharedView.jsx`, routes `/tree/s/:shareId` et `/ysnp/s/:shareId`, retour après connexion `?next=` (`Login.jsx`) ; V0.6.13 : vues phylogénétiques Y-SNP — Chronogramme, Phylogramme SNP, Circulaire, Chemin de lignée dans `web/src/components/ysnp/PhyloViews.jsx` (`PhyloElbow`, `PhyloRadial`, `PhyloLadder`), onglets dans `web/src/pages/Ysnp.jsx`, aucun changement serveur ; V0.6.12 : application renommée **SmartDNA** (logo `docs/brand/`, `web/public/favicon.svg`) ; aide intégrée — rubriques `docs/help/fr|en|ar/*.md` importées au build (`import.meta.glob`), moteur `web/src/lib/help.js` (MiniSearch, chargé à la demande), UI `web/src/components/help/Help.jsx` (`HelpProvider` dans `App.jsx`, `HelpLink`), contrôle `scripts/help-check.mjs` (`npm run help:check`) appelé par `scripts/release.mjs` avec `docs/help/revision.txt` ; portée « À partir de / Jusqu'à cette branche » des arbres Y-SNP (`scoped()` dans `web/src/pages/Ysnp.jsx`, aucun changement serveur) ; V0.6.11 : import YFull depuis l'application — `POST /api/admin/phylo/import-yfull` (le serveur télécharge l'arbre YFull depuis raw.githubusercontent.com, cache mémoire 30 min de l'extrait), extraction pure partagée `server/phylo/yfull-extract.js` (serveur, navigateur pour un `current_tree.json` complet, script `npm run yfull:extract`) ; V0.6.10 : rôles dans les arbres Y-SNP — colonne `phylo.member_access.role` (`reader` / `contributor`), `setPhyloRoles` (`server/phylo/routes.js`) utilisé par l'approbation d'une demande (`phylo` dans le corps, `server/signup.js`) et par `GET/PUT /api/admin/phylo/users/:userId/roles` ; routes d'édition déplacées sous `/api/phylo/…` avec `mayEdit` (admin ou contributeur de l'arbre), suppression de branche toujours `/api/admin/phylo/nodes/:id` ; `GET /api/phylo/trees/:slug` renvoie `canEdit` ; UI `web/src/components/admin/PhyloRoles.jsx` ; V0.6.9 : édition manuelle des arbres Y-SNP — colonnes `phylo.node.manual` / `manual_parent`, `phylo.snp.manual`, routes admin `nodes/:id` (PATCH, DELETE avec phrase « supprimer cette branche »), `nodes/:id/children`, `nodes/:id/snps`, `snps/:id`, `nodes/:id/history`, importeur qui garde les ajouts manuels (`server/phylo/importer.js`), UI `web/src/components/ysnp/NodeAdmin.jsx` ; table `phylo.sample` et routes samples **verrouillées** (403) sauf `config.phyloSamples` = `PHYLO_SAMPLES=on` hors production et hors Render ; zone danger `DELETE /api/admin/phylo/trees/:id` (confirmation = nom exact de la racine) ; V0.6.8 : suppression d'une personne confirmée par la phrase « supprimer cette personne » (champ `confirm` des `DELETE` personne / mariage / parent, vérifié dans `server/tree/routes.js`), route `POST /api/admin/tree/persons/:id/children` (enfant d'un père hors arbre), ordre des enfants par mère (`/order` `by: "mother"`), fiche en panneau bas sur téléphone (`web/src/components/Sheet.jsx`) ; V0.6.7 : vues Arbre et Frise du module Y-SNP — `web/src/components/ysnp/PhyloGraph.jsx`, `PhyloTimeline.jsx`, onglets dans `web/src/pages/Ysnp.jsx`, aucun changement serveur ; V0.6.6 : accès des membres — `familiesFor` exige un rattachement (`signup_request.person_id`), `GET /api/tree/families` renvoie `me` et `linked`, plus de masquage des vivants, colonne `tree.person.hidden_from_members`, route `POST /api/admin/signups/:id/link`, portée par défaut de la première ouverture dans `web/src/pages/Tree.jsx` ; V0.6.5 : parents des conjoints — routes `POST /api/admin/tree/persons/:id/parents` (`role`, `personId` ou `person`), `DELETE /api/admin/tree/persons/:id/parents/:role` ; `GET /api/tree/families/:slug` renvoie aussi les ascendants des conjoints hors arbre (`spouses`, `outside: true`) et leurs mariages ; `GraphView` : bande « Parents des conjoints » (`d.inl`) ; `lib/tree.js` : `fatherOf`, `anchorOf`, `t.mkids` (enfants hors arbre d'une femme de l'arbre, renvoyés par l'API dans `spouses`, affichés par `toHierarchy({ maternal: true })` dans `GraphView`) ; V0.6.4 : épouses / époux / mères dans l'arbre — table `tree.marriage`, colonnes `tree.person.mother_id`, `father_name_ar/lat`, routes `/api/admin/tree/persons/:id/marriages`, `/api/admin/tree/marriages/:id`, `/api/admin/tree/persons-search`, option « Sans épouses | Avec épouses » (`GraphView` : nœud = couple, `d.px/py` carte de la personne, `d.spPos` conjoints ; vue Liste) ; V0.6.3 : module Y-SNP lot Y1 — schéma `phylo` (`server/phylo/`), import admin d'un extrait YFull (`scripts/yfull-extract.mjs`, `npm run yfull:extract -- J-SK1382`), page `/ysnp` (`web/src/pages/Ysnp.jsx`), onglet Administration → Phylogénie, choix de l'espace après connexion (`/start`, `GET /api/me/modules`) ; arbre J-SK1382 à importer à la main en production ; V0.6.2 : bouton doré « Créer un compte » sur l'accueil ; module Y-SNP (phylogénie J-SK1382, lots Y0 → Y7) inscrit dans la roadmap, Y0 et Y1 avant « Contributions » (V0.6.3) ; V0.6.1 : statistiques — visites de l'espace ydna (membres, sans IP, admins exclus), visites localhost ignorées, pays attribué aux IP (table `ip_country`), lien ipinfo.io, purge du journal ; V0.6.0 : inscription libre avec fiche de filiation et validation par l'admin — `server/signup.js`, tables `signup_request` et `notification`, colonnes `user.status` et `user.lang`, onglet « Demandes d'inscription », cloche de notifications, « Mon espace » (`/me`), le membre rattaché voit sa fiche et ses ascendants ; nom « Espace Msaken » ; V0.5.6 : correctif orientation vue Arbre ; V0.5.5 : fenêtre de l'arbre agrandissable, affichage compact, affichage mémorisé dans le navigateur (`web/src/lib/viewstate.js`) + Réinitialiser, zoom − / 100 % / +, ordre des frères et sœurs (colonne `tree.person.sibling_order`) ; V0.5.4 : réimport El Gazzah enfin appliqué en ligne (il était bloqué par 5 fiches « décédé », conservées), bloc « Migrations de données » dans l'admin ; V0.5.3 : Administration → Base de données et application, lecture seule — taille de la base / offre gratuite Neon, état Render, tables, export ZIP/CSV avec secrets masqués ; V0.5.2 : vue « Site public » (copie exacte de Treant.js dans `web/src/vendor/treant/`), mobile, plein écran, export, à partir de / jusqu'à une personne ; V0.5.1 en ligne : réimport correctif d'El Gazzah ; **dernière version autorisée à insérer des données d'arbre** — ensuite les arbres ne changent que par l'admin dans l'application). Source des arbres : dépôt https://github.com/kamelgazzah/msaken, cloné en lecture seule dans `d:\kamel\msaken` (page `msaken_tree.html?tree=<famille>`, données `data/<famille>.json`, script `js/msaken_tree_js.js`). Envoi d'e-mails **en pause** (liens transmis par l'admin) ; arbres Msaken et El Gazzah importés une fois au déploiement depuis `server/tree/seeds/data/` (copie de https://github.com/kamelgazzah/msaken) ; édition admin de l'arbre ; interface fr/en/ar (`web/src/i18n/`, contrôle `npm run i18n:check`).

## GitHub
| Dépôt | Contenu | Publication |
|---|---|---|
| [kamelgazzah/dna](https://github.com/kamelgazzah/dna) (public) | Site statique HTML/CSS/JS, 5 langues | GitHub Pages → https://kamelgazzah.github.io/dna/ (branche `main`, racine) |
| [kamelgazzah/ydna](https://github.com/kamelgazzah/ydna) (public) | Application React + Node + PostgreSQL | Render (déploiement à chaque push sur `main`) |

Identité des commits : `Kamel El Gazzah <kamelgazzah@gmail.com>`.

## Render (hébergement de l'app)
| Élément | Valeur |
|---|---|
| Service | `ydna` — Web Service Node, offre **Free**, région **Frankfurt** |
| URL | https://ydna.onrender.com |
| Blueprint | `ydna` — ID `exs-dca5c7brjlhs738rvj20`, défini par [`render.yaml`](../../render.yaml) |
| Build / Start | `npm ci --include=dev && npm run build` / `npm start` |
| Health check | `/api/health` |

Variables d'environnement du service :
| Variable | Valeur / source |
|---|---|
| `NODE_VERSION` | `22` |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | 🔒 chaîne Neon (pooled) — console Neon → Connect |
| `BETTER_AUTH_SECRET` | 🔒 généré par Render — ne pas modifier |
| `BETTER_AUTH_URL` | `https://ydna.onrender.com` |
| `ALLOWED_EMAILS` | `kamelgazzah@gmail.com` |
| `CORS_ORIGINS` | `https://kamelgazzah.github.io` |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | 🔒 vides pour l'instant (Google non configuré) |
| `ADMIN_EMAILS` | facultatif — par défaut `ALLOWED_EMAILS` (donc kamelgazzah@gmail.com = admin) |
| `SETTINGS_ENCRYPTION_KEY` | 🔒 facultatif — sinon clé dérivée de `BETTER_AUTH_SECRET` (chiffre le secret client et le jeton Gmail en base) |
| `NEON_STORAGE_LIMIT_MB` | facultatif — limite de la jauge Administration → Base de données et application (défaut 512) |
| `NEON_API_KEY` / `NEON_PROJECT_ID` | 🔒 facultatifs (V0.5.3) — chiffres officiels Neon dans l'admin ; projet `cold-recipe-48144237` |
| `RENDER_API_KEY` | 🔒 facultatif (V0.5.3) — dernier déploiement Render dans l'admin |

**E-mail : API Gmail en HTTPS** (Render bloque le SMTP sortant). Paramètres stockés en base (table `app_settings`, clé `gmail`, modifiables dans **Administration → E-mail**) : nom d'expéditeur, ID client OAuth, secret client (chiffré), jeton de rafraîchissement (chiffré), adresse du compte Gmail d'envoi dédié (connecté par OAuth, scope `gmail.send`). Projet Google Cloud : Gmail API activée, écran de consentement **In production** (sinon expiration à 7 jours), client OAuth *Web* avec redirection `https://ydna.onrender.com/api/admin/email/callback` (+ `http://localhost:3000/api/admin/email/callback`). Procédure complète : [`MANUEL_ADMIN_TECHNIQUE.md` §4.2](../MANUEL_ADMIN_TECHNIQUE.md).

**Comptes** : créés par l'admin (Administration → Utilisateurs) → invitation par e-mail avec lien « Définir mon mot de passe » (24 h, usage unique ; affiché à l'admin si l'e-mail échoue). Inscription libre fermée (prévue V0.3.x) ; bootstrap admin : `/login?signup=1` avec une adresse de `ALLOWED_EMAILS`.

Recréer le service de zéro : Render → **New → Blueprint** → dépôt `kamelgazzah/ydna` → renseigner les variables 🔒.

## Neon (PostgreSQL)
| Élément | Valeur |
|---|---|
| Organisation | `org-rapid-queen-96432508` |
| Projet | `ydna` — ID `cold-recipe-48144237` |
| Région | `aws-eu-central-1` (Frankfurt) |
| Branche | `main` (production) |
| Console | https://console.neon.tech/app/projects/cold-recipe-48144237/ |
| Base / rôle | `neondb` / `neondb_owner` |

Lier un nouveau PC (écrit `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `NEON_*` dans `.env` et crée `.neon`, ignoré par git) :
```bash
npm i -g neon@latest
neon login
neon init -y --agent claude-code --org-id org-rapid-queen-96432508 --project-id cold-recipe-48144237 --no-config
```

Tables : créées automatiquement au démarrage de l'app (Better Auth : `user`, `session`, `account`, `verification` ; app : `visits`, `app_settings` ; schéma `tree` : `family`, `person`, `family_person`, `member_access`, `import_batch`, `change_log`).
Code du module arbre : `server/tree/` (schema, importer, translit, routes), `web/src/pages/Tree.jsx`, `web/src/components/tree/`, `web/src/components/admin/TreeAdmin.jsx`.
Sauvegarde : l'offre gratuite Neon garde un historique de restauration limité (quelques heures) ; prévoir un `pg_dump` régulier avant toute donnée importante.

## Google Sheets (suivi des visites — transition)
- Script Apps Script déployé en application web ; URL `…/exec` dans `dna/js/track.js` (`SHEETS_ENDPOINT`).
- Code source du script : `dna/tracking/apps-script.gs`, mode d'emploi : `dna/tracking/README.md`.
- À terme : passer `SHEETS_ENDPOINT` à `""` quand le tableau de bord ydna suffit.

## Suivi des visites (ydna)
- Le site statique envoie chaque page vue à `POST https://ydna.onrender.com/api/visits` (corps JSON en `text/plain`).
- Tableau de bord : https://ydna.onrender.com/dashboard (compte autorisé uniquement).
- Désactiver le comptage sur son navigateur : ouvrir une page avec `?notrack` (annuler : `?track`).
- Conservation : 365 jours (`VISIT_RETENTION_DAYS`), purge automatique quotidienne.

## Google Analytics
Balise `G-M5R0HK2H98` sur les pages du site statique (`js/analytics.js` + gtag).

## Docker (base locale de test)
```bash
docker run -d --name dna-pg -e POSTGRES_PASSWORD=dnalocal -e POSTGRES_DB=dna \
  -p 55432:5432 -v dna-pg-data:/var/lib/postgresql/data --restart unless-stopped postgres:17-alpine
```
Fichier `.env.local-docker` (non versionné) = `.env` avec
`DATABASE_URL=postgresql://postgres:dnalocal@localhost:55432/dna`, puis :
`node --env-file=.env.local-docker server/index.js`.
(Mot de passe purement local, sans valeur en dehors de ce conteneur.)

## Outils du site statique
Les scripts Python qui ont généré/patché les pages multilingues sont dans `dna/tools/` (voir son README).
