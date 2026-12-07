# Outil d'extraction YFull — `scripts/yfull-extract.mjs`

Produit un **extrait** d'un sous-arbre d'haplogroupe Y (par exemple **J-SK1382**) à partir de l'arbre public **YFull YTree**, pour l'importer dans l'application (Administration → Phylogénie).

> Depuis **V0.6.11**, l'application sait faire la même chose seule : onglet **« Depuis YFull (direct) »** (le serveur télécharge l'arbre YFull et garde la sous-branche) ou onglet **« Fichier JSON »** avec le fichier YFull complet. L'outil reste utile pour **garder une copie** d'un extrait, **travailler hors ligne**, ou **vérifier** un extrait avant de l'importer.

## Source et licence

- Source : dépôt GitHub officiel de YFull, <https://github.com/YFullTeam/YTree> — fichiers `current_tree.json` (arbre complet, environ 15 Mo) et `current_version.txt` (ex. `14.06.0`).
- Licence : **CC BY 4.0**. Toute réutilisation cite YFull, donne le lien et la licence, et signale les modifications (l'application l'affiche en bas de la page `/ysnp`).
- **Aucun échantillon** : le fichier YFull ne contient que la structure de l'arbre. L'outil ne garde de toute façon que des champs autorisés (nom de branche, SNP, âges) et écarte tout nœud dont le nom ressemble à un identifiant d'échantillon (`id:`, `YF…`, `HG…`, `NA…`, `ERS…`, `SRS…`). Les données d'échantillons sont des données génétiques (RGPD art. 9) : voir la charte du projet.
- TheYtree et FamilyTreeDNA : **pas d'extraction** (conditions d'utilisation, voir le lot Y0 dans `docs/ROADMAP.md`).

## Prérequis

- Node.js 22 ou plus, dans le dossier de l'application (`dna-app`), après `npm install`.
- Accès Internet vers `raw.githubusercontent.com` (sauf avec `--file`).

## Utilisation

```bash
npm run yfull:extract -- J-SK1382
```

| Option | Effet |
|---|---|
| `<haplogroupe>` (obligatoire) | Nom YFull de la racine du sous-arbre, ex. `J-SK1382`, `J-L192`, `E-M81` (majuscules indifférentes). |
| `--file <chemin>` | Utiliser un `current_tree.json` déjà téléchargé au lieu de GitHub (travail hors ligne). |
| `--version <x.y.z>` | Version YFull à inscrire dans l'extrait quand on utilise `--file` (sinon `local`). |
| `--out <dossier>` | Dossier où écrire l'extrait (par défaut : dossier courant). |

Exemples :

```bash
# Version actuelle de YFull, téléchargée depuis GitHub
npm run yfull:extract -- J-SK1382

# Hors ligne, à partir d'un fichier complet déjà téléchargé
npm run yfull:extract -- J-L192 --file C:/temp/current_tree.json --version 14.06.0 --out C:/temp
```

Message en fin d'exécution : `j-sk1382_yfull_14.06.0.json : 91 nœuds, 600 SNP, sous J-Z7706`. Si l'haplogroupe n'existe pas dans YFull : `J-XXXX introuvable dans YFull YTree 14.06.0` (code de sortie 1).

## Fichier produit

Nom : `<racine en minuscules>_yfull_<version>.json` (ex. `j-sk1382_yfull_14.06.0.json`). Ces fichiers sont **ignorés par git** (`.gitignore` : `*_yfull_*.json`) : ils s'importent par l'application, ils ne sont pas versionnés.

```json
{
  "source": "YFull YTree", "version": "14.06.0", "license": "CC BY 4.0",
  "licenseUrl": "https://creativecommons.org/licenses/by/4.0/",
  "url": "https://www.yfull.com/tree/J-SK1382/", "repo": "https://github.com/YFullTeam/YTree",
  "root": "J-SK1382",
  "nodes": [
    { "id": "J-SK1382", "parent": "J-Z7706", "snps": ["Y631112", "FT35768", "Y13969/FGC30642", "Y14314/SK1382", "…"],
      "formed": 8300, "formedLow": 7400, "formedHigh": 9200, "tmrca": 7000, "tmrcaLow": 6100, "tmrcaHigh": 8100 },
    …
  ]
}
```

- `parent` de la racine = branche au-dessus dans YFull (affichée « Sous-branche de … »).
- `snps` : SNP équivalents de la branche ; `A/B` = SNP `A`, alias `B`.
- Âges en **années avant le présent** (estimations YFull, intervalle de confiance à 95 %) : `formed` = formation de la branche, `tmrca` = ancêtre commun le plus récent ; `null` si YFull n'en donne pas.

## Importer l'extrait

Administration → **Phylogénie** → « Importer un arbre YFull » → onglet **Fichier JSON** → choisir le fichier → **1. Analyser** (nouvelles branches, âges modifiés, déplacées, absentes, ajouts manuels conservés) → **2. Importer**. Réimporter une nouvelle version met à jour l'arbre sans effacer les notes ni les ajouts manuels (voir `docs/MANUEL_ADMIN_TECHNIQUE.md`, § Phylogénie Y-SNP).

## Code

- `scripts/yfull-extract.mjs` : téléchargement / lecture du fichier, écriture de l'extrait.
- `server/phylo/yfull-extract.js` : l'extraction elle-même (fonction pure `extractSubtree`), **partagée** avec l'import direct du serveur et l'extraction dans le navigateur : les trois chemins donnent le même résultat.
- `server/phylo/importer.js` : contrôle de l'extrait (`parseExtract`), analyse et import.
