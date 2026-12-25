---
id: admin-prediction
title: Administration — haplogroup prediction (STR)
audience: admin
page: admin
order: 36
keywords: whole y | whole yfull | coverage | coverage document | depth | different haplotypes | prediction | predict | predictor | haplogroup | str | y-str | model | version | zone | j2 | j1 | router | aiguillage | prerequisites | requirements | threshold | thresholds | statistics | reliable | reliability | cross-validation | family | control | controls | in service | trial | trial version | calibration | method | bayes | frequency | tau | brake | probable path | public site | publish | publication | put online | online | public page | github | improvement | ideas
questions: How does the haplogroup prediction work? | What are the prerequisites to build a prediction model? | Why is the model build refused? | What is a trial version? | What controls before putting a version into service? | How do I put the predictor online on the public site? | How do I add the J1 or E zone? | How can the prediction be improved?
---

## The prediction method
Administration → **Prédiction STR** builds **models** that predict the Y haplogroup of an STR haplotype. No artificial intelligence: classic, deterministic statistics that can be explained line by line.

1. **Data.** The kits of the STR table (at least 12 values) placed in the Y-SNP tree of the **zone** (for example YFull J2): the kit’s branch, its declared haplogroup and that haplogroup’s position. A kit declared « J-L25 » teaches only for J-L25 and its ancestors, never for its sub-branches; a kit placed by a **SNP test** counts twice. Kits of another haplogroup (E, R1b, J1 for J2) are « not zone » examples. An incoherent kit (branch and written haplogroup disagree) is left out.
2. **Frequency tables.** For every branch holding at least **5 different haplotypes** (with its sub-branches; since V0.8.136, relatives sharing one haplotype on the common markers count once, before: 5 kits): the frequency of every value of every marker, slightly smoothed (an unseen value is not impossible). A smaller branch is merged into its parent. The model file holds only these frequencies: no kit, no name.
3. **Bayes’ rule.** For a haplotype, each branch gets a score: prior (its kit count) + τ × sum of the logarithms of the frequencies of its values; missing markers are ignored. τ (the **brake**) corrects the dependence between markers (DYS389i/ii, DYS385 copies, families); it is chosen **level by level** by cross-validation, never less braked than the level above.
4. **Descent.** First « zone / not zone », then at each branch the choice among its sub-branches, while the cumulated confidence stays above the threshold (90 % by default): the answer is « at least X » rather than a guessed branch. Below this sure path, the **probable path** goes on while the branch beats its sisters (≥ 50 %) and the whole path keeps at least 30 %. A haplotype far from every kit gives « undetermined ».
5. **Evaluation.** Each kit is predicted by a model built **without its family** (cross-validation in 5 parts): right lineage, right zone / not zone answer, precision, depth, and faithfulness of the announced percentages (a « 90 % » must be right 9 times out of 10).

The full method is described in `docs/PREDICTION_HAPLOGROUPES.md`.

## Prerequisites checked before every build
**Vérifier les prérequis** computes them without building anything; **Construire une nouvelle version** always checks them first. A **blocking** prerequisite that is not met refuses the build: the model would not be statistically reliable.

Blocking:
- at least **100 haplotypes** in the zone;
- at least **20 different families** (the cross-validation sets one family aside at a time);
- no family above **50 %** of the kits;
- at least **2 sub-branches of the root** with 5 kits or more (otherwise there is nothing to choose under the root);
- at least **12 markers** present in 80 % of the kits (the Y-12 panel).

Warnings (the build goes on, the report shows them): at least **50 kits outside the zone**; at least **30 kits placed by a SNP test**; biggest family at most **20 %**; incoherent kits left out at most **5 %**; median of at least **25 values** per kit. For information: the number of branches with at least 20 kits (solid base) and with 5 to 19 kits (predictable but fragile).

When the build is refused, **Construire quand même une version d’essai** is still possible to study the model: the version is labelled **Trial** and can **never** go into service. The report of every version recalls its prerequisites.

## Controls before going into service
The report of a version shows its **controls**:
- **right lineage** of at least **85 %** (zone kits whose predicted branch is on their lineage);
- **right « zone / not zone » answer** of at least **95 %**;
- for the router: **right zone chosen** of at least **95 %**;
- **overconfidence** of at most **5 points**: in every slice of at least 50 steps, the announced percentage must not exceed the share really right by more than 5 points.

**Mettre en service** for a version that misses these controls, or that is worse than the version in service (more than 0.5 point below), asks for a confirmation, noted in the journal. A trial version is always refused.

## Putting the predictor online on the public site, step by step
1. **Prepare**: the Y-SNP tree of the zone exists (for example YFull J2) and the STR haplotypes are imported (menu **🧬 STR**). On the server, the GitHub token of the site (`GITHUB_DNA_TOKEN`) must be set; otherwise the page says « Publication impossible ».
2. **Check the prerequisites**: Administration → **Prédiction STR**, choose the zone, **Vérifier les prérequis**. Fix what blocks (import kits, link SNP-tested kits, correct incoherences).
3. **Build**: **Construire une nouvelle version** (optional version note). The bar follows the computation (about one minute for J2); you may leave the page and come back.
4. **Read the report**: controls, prerequisites, faithfulness of the percentages, brake per level, branches reached. **Essayer** with a few known haplotypes.
5. **Put into service** (**Mettre en service**). The previous version in service is archived (it stays downloadable).
6. **Several zones** (J2 and J1, for example): choose **Aiguillage** in the list of zones, build it and put it into service; rebuild it for every new zone.
7. **Aperçu de la publication** (block **Site public**): the list of files, new or changed, and the warnings (router missing or incomplete).
8. **Publier sur le site**: one commit in the site repository (`predict/index.json`, the models in service, `js/predict-core.js`, `js/predict-svg.js`). The site’s GitHub Action puts it online within a few minutes. If nothing changed, nothing is written.
9. **Check the public page**: menu **Resources** → **Haplogroup prediction (STR)** (`predict_en.html` and the other languages); the **Example** button fills in a modal haplotype. If the old version still shows, reload the page without cache (Ctrl+F5).
10. **Local copy of the site**: after a publication in production, run `git pull` in the local folder of the site. Locally, SmartDNA writes into the site folder (`SITE_LOCAL_DIR`) instead of GitHub.

To **go back to a previous version**: **Mettre en service** the archived version, then **Publier sur le site**. To **update**: new data → new version → into service → publication.

## Adding a zone (J1, E, R…) and the router
A zone is a Y-SNP tree whose root is the haplogroup (J1, E, R…). Import its tree and its STR haplotypes, then follow the same steps: prerequisites, build, report, into service. As soon as **two zones are in service**, build the **Aiguillage** (router): a one-level model that first chooses the zone (or « other haplogroup ») before the model of that zone. It learns from the kits of each zone as the zone’s model labels them; a kit found in two zones (nested trees) is left out. Rebuild the router for every zone added, then publish again: the public page lists the available zones.

## Ideas for improvement (no AI)
Always classic statistical methods, each measured by cross-validation before being kept:
1. **Weight by mutation rate**: a slow marker (DYS393, DYS426) weighs more than a fast one (DYS449, CDY).
2. **Linked markers**: DYS389ii counted as DYS389ii − DYS389i; copies of DYS385, DYS464, CDY handled together.
3. **Weighted families**: a family of n kits counts as √n, so that a big family does not dominate its branch.
4. **Recalibration**: correct the announced percentages from the « announced / really right » table.
5. **Reliability per panel**: measure Y-12, Y-25, Y-37, Y-67 and Y-111 separately, and show it to the visitor.
6. **Second opinion by genetic distance**: the closest kits (step by step) confirm or qualify the predicted branch.
7. **Advised SNP**: when the descent stops, name the SNP that separates the competing branches.
8. **Choice of the prior**: kit counts (current), uniform, or known frequencies in the population.
9. **SNP-tested kits**: linking the kits placed by a SNP test (few today) gives the only certain branches.

The router between zones (V0.8.119) is already in place.

## Evaluate a predictor on chosen haplotypes

From the **🧬 STR** page, filter the kits as usual (branch clicked in the **🌳 Synthesis by branch**, project, batch, article, **SNP test**, tag, search, **Imported after …**), then **🧪 Evaluate a predictor on these n kits**; the 🧪 button of a synthesis row takes the kits of that branch. Choose the **version** (the one in service by default, or a draft, or the router), a title, if needed **only the kits imported after the version was built** (kits the model has never seen) and a **random sample** (the same seed gives the same sample again). A warning gives the share of kits already there when the version was built: their score is too flattering.

The computation runs apart, with a progress bar. Each kit is predicted then compared with its **recorded haplogroup** (branch where it is placed, else written haplogroup and its position):

| Result | Points |
|---|---|
| Exact (same branch) | 1 |
| Finer and compatible (kit only « at least X ») | 1 |
| Less precise, on the right lineage | predicted level ÷ recorded level |
| Undetermined, too few markers | 0.2 |
| Wrong (other lineage, wrong zone, zone / outside wrong) | 0 |
| Recorded haplogroup unknown | not comparable, outside the score |

**Score out of 10** = 10 × mean of the points. The evaluation is saved with its date, author, version and filters. The **🧪 Evaluations** block (at the bottom of this page) lists them; **Detail**: right lineage, errors, undetermined, score of the SNP-tested kits, score of the new kits, faithfulness of the announced percentages, score per branch, list of the kits (filter by result, wrong ones first); **CSV**; tick two evaluations to **compare** them (common kits better, worse, the same). Administrators only; nothing is published.

**Links and reasons in the kits list** (V0.8.127): the headers **Written haplogroup**, **Recorded**, **Predicted**, **Probable** and **% announced** explain themselves on hover. Each haplogroup of these columns that exists in the Y-SNP tree is a link that opens, in a new tab, the tree with that branch selected; a written haplogroup recognised by its SNP or an alias leads to its branch, otherwise it stays as text (tooltip « not in the tree » or « above the root »). Under the result, the **reason**: for a **wrong** one, not the same branch (with the **common ancestor**, also a link, and the number of levels between it and the recorded and predicted branches), other zone, recorded or predicted outside the zones, finer than a tested SNP, no branch predicted; for a **less precise** or **finer** one, the number of levels apart. With the « Wrong » filter, a second filter chooses the reason (with the number of kits). The CSV has a **Pourquoi** (why) column. The reasons are computed when shown, with the tree as it is today; the saved evaluation does not change.

**Filters and percentages of the kits list** (V0.8.128): above the list, three filters that combine with the result and the reason. **Written haplogroup**: type the start, suggestions offer the writings of the evaluation with their number of kits; box « longer writings too » ticked = J-L192 also finds J-L192.1, J-L192*…; unticked = only the exact writing. **Kit no.**: part of the number, spaces and dashes ignored. **Name**: Latin or Arabic, accents and alif forms ignored; the name is read from the kit when shown (**Name** column), it is not kept in the evaluation. As soon as a filter is set, a line gives for these kits: their number, the score /10, the share of right lineage and the % of each result (among the comparable kits). The foldable table **By written haplogroup** gives the same figures for each writing, sortable by column; a click on a writing filters the list on it. The CSV export follows the filters (without names).

**Diagram of a kit** (V0.8.129): for a **wrong** kit (other branch or finer than a SNP), a **less precise** or a **finer** one, the 🌳 button next to the result unfolds under the row a small tree starting at the **common ancestor** and going down to the **recorded**, **predicted** and **probable** branches and to the position of the **written** haplogroup. Each mark has its colour and its text. Branches without fork are written on one line « A › B › C »; beyond five, the middle is folded (« … n … », a click shows it). Each branch opens the Y-SNP tree in a new tab. When the written haplogroup is not in the tree, a note says so: the recorded branch then comes from the position of the kit (SNP test, chain of ancestors…) and is worth checking if the prediction looks right. A second click on 🌳 folds the diagram.

**Reliability per final branch and recommendations** (V0.8.130): in the detail of an evaluation, two foldable sections. **🌿 Reliability per final branch**: one row per final branch (the lowest one holding kits) with, for it (n) and its ancestors n-1, n-2, n-3, the number of kits, the number of **different haplotypes** (different values on the common markers of the zone: identical kits, often of one family, add nothing) and, when the evaluation has at least 5 kits under it, the right lineage measured. **Reliable down to**: the first branch, going up, with at least 10 different haplotypes and at least 85 % right lineage measured (otherwise « estimated »). **To go one level lower**: how many different haplotypes to add under the next branch, or SNP-tested / 111-marker kits when it has enough but stays under 85 %. Filter by branch name, sorting, CSV export. **💡 Recommendations**: most useful first, each with what already exists (kits and different haplotypes of the branch and its parent) and what to add; sister branches often confused; marker panels too short; written haplogroups not in the tree; kits predicted lower than a SNP test (« See these kits »); announced percentages too optimistic; then the results by number of markers. Fixed rules, no AI, on the current data: cautious estimates, to be checked by a new build and a new evaluation.

**Method document** (V0.8.130): the **📄 Method document** button at the top of the Prédiction STR page opens the prediction and evaluation method written for a future scientific paper, in **French** or **English** (formulas, estimation of the brake τ, scoring, error analysis, reliability per branch, prerequisites, preliminary results, limits, ethics, references to check), with **⤓ Download (.md)**. Direct link: `/admin?method=en#prediction` or `/admin?method=fr#prediction`. Administrators only; the files are in `docs/` of the repository.

## « Whole Y » and the coverage document
**Whole Y** (V0.8.136): in the list of zones, **Whole Y — complete YFull tree** builds a model on the whole complete YFull tree (Administration → Phylogeny → 🌍 Include the whole YFull tree). Every kit of the STR table finds its place there: kits placed in J2 or J-SK1382 (through the link to the reference tree), written haplogroups (E-M81, R1b…) found by name or SNP. The procedure is the same: prerequisites, build (several minutes, computed apart, memory limited by `PREDICT_WORKER_MB`, 320 MB by default), report, into service, publication.

**Depth**: a branch enters the model when it holds at least **5 different haplotypes**; the prediction goes as deep as the available haplotypes allow, no deeper. A haplogroup with few haplotypes stops at a high level; it goes deeper when new haplotypes are imported and a new version is built.

**Hand-over to the specialised model**: when the sure path of « Whole Y » reaches the root of a zone in service (J2), the model of that zone takes over, if it goes at least as deep. Whole Y in service replaces the former router on the public site and in « Predict the kits ». A zone added after Whole Y was built needs a new version of Whole Y (the publication preview says so).

**📄 Coverage**: every version has its **coverage document**, frozen with it: data used (kits, different haplotypes, families, markers), depth rule, cross-validation measure; per major haplogroup (J2, J1, R1, E…) the number of kits, branches predicted, maximum depth, finest branch and measured precision; the list of known branches; the limits (haplogroups without a branch of their own, absent ones, rare markers); the changes since the version before. It opens with **📄 Coverage** on every version, under a result of **Try**, and on the public prediction page (one button per model). It exists in 5 languages and can be printed (or saved as PDF). No number under 5 is written in it.

**Prediction of one kit: where to compute** (button 🔮 of the STR page): **Automatic** (default) computes in the **browser** when the chosen predictor weighs at most the threshold (10 MB by default; with « In service », the sum of the models used), else on the **server**. In the browser, the model file is downloaded once (compressed) and then kept: the server is relieved and the next kits go faster; only the comparison with the haplogroup of the kit is asked from the server. **Always in the browser** or **Always on the server** force the choice. If the browser fails (memory, network), the server takes over; the window tells where the computation took place.

## Autonomous predictor: brake per haplogroup and equal precision
**Why** (V0.9.7): a wide model (« whole Y ») gave lower confidences under J2 than a model of J2 alone, with the same J2 kits. Its brake τ was chosen **per absolute level of the tree**, shared by every haplogroup: a J2 decision at level 24 of the complete tree took the cautious τ of the deep branches of the whole tree (0.1), while the J2 model took it at level 11 with a higher τ (0.15). The full mechanism and the two solutions (hand-over or autonomous model) are in the method document, section 3.9.

**Brake per haplogroup**: at each build, every decision of the cross-validation is filed by **major haplogroup** (J2, J1, R1, E…; in the FTDNA tree, J-M172 = J2, R-M173 = R1…, otherwise the letter: B, C…) and by **depth below that haplogroup**. Each haplogroup with at least **300 decisions** at a depth gets its own τ at that depth (never less braked than the depth above); deeper depths keep the last τ. The other haplogroups keep the **brake per level**. The prediction uses the τ of the haplogroup of the branch where the choice is made. The report of the version shows the table **Brake per haplogroup (τ)**, and the coverage document mentions it. Versions built before V0.9.7 keep working with their brake per level; a new build is needed to benefit.

**Equal precision**: for a « whole Y » version, the report compares, under the start of each specialised model (J2), the kits predicted by whole Y **alone** with the specialised model **in service** on its own kits: right lineage, as precise, mean depth. A gap of more than **2 points** (in favour of the specialised model) is flagged ⚠. This control does not block going into service: while the specialised model is better, the hand-over keeps its answer. When the gap is nil, whole Y is autonomous under that zone.
