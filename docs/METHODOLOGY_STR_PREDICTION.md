# Predicting the Y-chromosome haplogroup from STR markers: method and evaluation

*Method document, basis for a future paper. Software version described: SmartDNA V0.8.131 (2026-12-23).
Provisional name of the predictor: “Y-STR Predictor by SmartDNA”. French version: `METHODOLOGIE_PREDICTION_STR.md`.*

*Access in SmartDNA (administrators): **Administration → Prédiction STR → 📄 Document de méthode** (French or English; read
it or download the Markdown file). Direct link: `/admin?method=en#prediction` or `/admin?method=fr#prediction`.*

> Status: working draft. The figures of section 9 are preliminary measurements on local data; they must be computed again on
> the final dataset, frozen and described, before any submission. The references (section 14) are to be checked and completed.

---

## Abstract

Y-STR tests (12 to 111 microsatellite markers) are far more common than SNP tests, but they do not directly give a man’s
position in the phylogenetic tree of the Y chromosome. We describe a method that predicts the haplogroup from a Y-STR
haplotype. The method is hierarchical and Bayesian, with smoothed allele frequencies. It is fully deterministic and
explainable, and it runs in a web browser from a model file that holds only aggregates. The model walks down the reference
tree (YFull) branch by branch while the cumulative probability of the path stays above a threshold (0.9), answering
“at least X” rather than guessing a branch that is too deep. The dependence between markers is corrected by a tempering
exponent τ, chosen level by level of the tree by cross-validation grouped by family. We define a two-part evaluation protocol:
(i) internal cross-validation at build time, and (ii) external evaluation on chosen haplotypes, with a scoring rule that
separates exact, finer, less precise, undetermined and wrong answers. The protocol includes an analysis of each error (most
recent common ancestor of the recorded and predicted branches). A first measurement on haplogroup J2 (6,071 haplotypes,
730 branches, 102 markers) gives 99.5 % correct J2 / non-J2 assignment and 92 to 93 % of predictions on the right lineage,
with faithful announced probabilities.

---

## 1. Introduction

### 1.1 Background
The Y-chromosome haplogroup is defined by single-nucleotide polymorphisms (SNPs); determining it exactly requires a targeted
SNP test or sequencing. STR markers, which mutate much faster, have been offered by genetic genealogy companies for longer and
at a lower cost. Many men therefore have only an STR haplotype, sometimes with a coarse haplogroup (“J2”, “J-M67”) that was
declared or estimated. Because haplotypes of one lineage resemble each other, the distribution of STR alleles carries
information about the branch. This information is diluted by homoplasy (different lineages reaching the same value) and by
the dependence between markers.

### 1.2 Aim
From a Y-STR haplotype (12 to 111 markers, missing values allowed), tell:
1. whether the man belongs to the **zone** of the model (for example J2) or not;
2. if so, the **deepest branch** of the reference tree that can be asserted with a given confidence, with a probability, a
   second hypothesis and the markers that weighed most;
3. optionally, a deeper **probable path**, presented as such (without certainty).

### 1.3 Design constraints
- **Explainability**: classical, deterministic statistics, without deep learning or generative AI; each decision breaks down
  into readable marker contributions.
- **Portability**: one JSON model file and one dependency-free JavaScript function (`shared/predict.js`), run in the visitor’s
  browser; nothing typed is sent.
- **Privacy**: the published model holds only aggregated counts per branch (at least 5 kits per branch).
- **Controlled evolution**: each version is rebuilt from up-to-date data with the same method. It goes into service only after
  prerequisites on the data and quality controls on its evaluation.

---

## 2. Data

### 2.1 Sources
- Y-STR haplotypes imported from **public projects** (haplogroup or geographical projects, FTDNA project format) and from
  **tables of scientific papers** (import batch linked to the paper; markers from the first row of the table).
- **Reference tree**: the YFull tree of the zone (for example J2), imported and kept up to date. Smaller trees, such as
  J-SK1382, are anchored in it as subtrees.
- For each kit: STR values; the haplogroup **written** in the source; possibly a **position** in the tree, with its kind of
  evidence (`snp` = placed by a SNP test; otherwise declared).

### 2.2 Inclusion criteria
- at least **12 STR values** per kit for training;
- normalised values: multi-copy markers (DYS385, DYS464, CDY, DYF387S1…) are treated as one **compound value** whose copies
  are sorted (“11-14”);
- **inconsistent** kits excluded: placed position and written haplogroup on two different lineages of the tree;
- kits without a usable haplogroup excluded.

### 2.3 Labelling (the training “truth”)
Each kit receives a label `ℓ` (a branch of the zone tree) and an exactness flag `e ∈ {0,1}`:
- **placed branch**: the kit’s branch in the zone tree, or its anchor when the kit is in an anchored subtree; `e = 1` only
  when the evidence is a SNP test;
- **written haplogroup**: its resolution in the tree (branch name, SNP or alias; otherwise a **chain of ancestors** entered by
  the administrator for writings unknown to the tree); `e = 0`;
- when both exist: the deeper one when one lies under the other; otherwise the kit is inconsistent;
- **outside the zone**: written haplogroup of another clade (E-M81, R1b, J1 for zone J2); these kits form the “non-zone” class.

Key rule: a kit declared at `ℓ` without a SNP test (`e = 0`) is only “**at least** at `ℓ`”. It teaches about `ℓ` and its
ancestors, never about the sub-branches of `ℓ`, because the test may not have been refined.

### 2.4 Groups (families)
Haplotypes of one family are nearly identical and would inflate the scores if they were split between training and test.
Each kit therefore receives a **group**: family name, otherwise the last word of the name, otherwise the project of the import
batch. All cross-validations are **grouped**: a whole group is either in training or in test.

---

## 3. Model

### 3.1 Prediction area
Let `𝒯` be the zone tree, with root `r`. For each branch `b`, let `N_b` be the number of kits whose label is `b` or a branch
under `b`. The **prediction area** is `𝒜 = { b ∈ 𝒯 : N_b ≥ m }`, with `m = 5`. A branch outside `𝒜` is merged with its
nearest ancestor in `𝒜`.

**Different haplotypes (V0.8.136).** Since V0.8.136, `N_b` counts **different haplotypes**, not kits: two kits under `b`
with the same values on the **common markers** `𝓜_c` (present in at least 80 % of the kits of the zone; otherwise the 12
most frequent) count once, an absent value being part of the haplotype. Relatives of one family, often identical on these
markers, are no longer enough to open a branch: the depth follows what the data really tell apart. The frequency tables
(3.2) keep every kit. The rest class follows the same rule.

**“Rest” class.** For a branch `b ∈ 𝒜` that has children in `𝒜`, the class `b*` gathers the kits under `b` that are in none of
these children: kits of the small merged sub-branches, or kits placed exactly at `b` by a SNP test. It exists only with at
least `m` kits. A kit only “at least `b`” (`e = 0`, label `b`) does not enter `b*`, since it is unknown whether it lies in a child.

### 3.2 Frequency tables
For each class `c` (branch of `𝒜`, rest class, or non-zone class) and each marker `j`, the values observed among the kits of
`c` (the branch **and all its sub-branches**) are counted. A kit placed by a SNP test counts with weight `w = 2`, a declared kit
with `w = 1`.

The smoothed probability of value `v` of marker `j` in class `c` is

```
P(v | c, j) = ( n_cj(v) + α ) / ( n_cj + α · (V_j + 1) )
```

where `n_cj(v)` is the weighted count of value `v`, `n_cj` the count of kits of `c` having a value for `j`, `V_j` the number of
distinct values of the marker in the whole set, and `α = 0.5`. The “`+1`” keeps some mass for values never seen.

### 3.3 Score of a class
For a haplotype `h` whose set of available markers is `M(h)` (missing markers are ignored), the log-likelihood of a class is
`ℒ(c) = Σ_{j ∈ M(h)} log P(h_j | c, j)`.

At a decision node opposing classes `c_1, …, c_K` (the children of a branch, plus possibly its rest class), the score is

```
s(c_k)     = log( (N_ck + 1) / (Σ_i N_ci + K) )  +  τ_L · ℒ(c_k)
P(c_k | h) = exp(s(c_k)) / Σ_i exp(s(c_i))
```

that is, Bayes’ rule with a prior proportional to the counts (Laplace-smoothed) and a likelihood **tempered** by the exponent
`τ_L ∈ (0, 1]` of the level `L` of the decision.

**Why temper.** The product of probabilities marker by marker assumes the markers independent given the branch (“naive
Bayes”). This is false: DYS389ii contains DYS389i, the copies of DYS385 are linked, and related haplotypes share blocks of
values. Without correction, probabilities are too extreme (99.9 % where reality is 80 %). The exponent `τ` amounts to counting
each marker as a fraction of an independent observation. It is estimated from the data (section 4).

### 3.4 Hierarchical descent
1. **Zone / non-zone** (level 0): decision between the root `r` and the non-zone class. If `P(r | h) < 0.5`, the answer is
   “outside the zone”.
2. **Descent**: from `r`, at each level, the most probable class among the children is chosen. The **cumulative confidence**
   of the path is the product of the chosen probabilities, `C = ∏_L P(c_L | h)`. The descent continues while
   `C ≥ c_min = 0.9`. If the chosen class is a rest class `b*`, the answer is “`b`, and none of its known sub-branches”.
3. **Answer**: the last branch reached (the “sure” branch), its cumulative confidence, the two or three hypotheses of the level
   where the descent stopped, and the most discriminating markers between the first two classes. The contribution of a marker
   is `log P(h_j | c_1) - log P(h_j | c_2)`; the first five positive contributions are shown.

### 3.5 Probable path
Below the sure branch, the descent continues while the chosen class beats its sisters (`P ≥ 0.5`) and the cumulative confidence
of the whole path stays at least `0.3`. This path is presented as “probable, without certainty”. It does not enter the score.

### 3.6 Abstentions
- **Too few markers**: fewer than 8 markers in common with the model → “undetermined (too few markers)”.
- **Atypical haplotype**: the mean log-likelihood per marker, `max(ℒ(r), ℒ(non-zone)) / |M(h)|`, is below the 1st percentile
  of the values observed on the training kits, each evaluated in its own class (zone or non-zone) → “undetermined (haplotype
  unknown to the model)”.

### 3.7 Routing between zones
When several zones have a model (J2, J1, E, R…), a one-level model, the **router**, chooses the zone. Its root is a dummy node
“Y”, with one class per zone in service and one “other haplogroup” class. It is built with the same method on the kits of each
zone, labelled by that zone’s model. A kit present in two zones (nested trees) is left out. The router’s probability replaces
the zone / non-zone decision of the model of the chosen zone.

### 3.8 “Whole Y” model (V0.8.136)
The **whole Y** model applies the same method to the complete YFull tree (about 70,000 branches): every haplogroup is inside
the zone, so there is no non-zone class. Kits placed in a zone tree are mapped to the matching branch of the complete tree
(anchor of the reference tree); written haplogroups are resolved in the complete tree (name, alias, SNP). A branch with a
single child in `𝒜` is not a decision: it extends the path without entering the estimate of `τ_L` or the calibration, and
levels without decisions take the `τ` of the level above.

**Hand-over to a zone model.** Let `ℓ_z` be the branch of the complete tree where zone `z` starts (anchor of its root). When
the sure path of whole Y contains `ℓ_z` for a zone in service (the deepest one if several), the model of `z` continues from
`ℓ_z`, starting from the cumulative confidence at `ℓ_z`; its answer is kept if it goes at least as deep as whole Y below
`ℓ_z`. Whole Y thus plays the role of the router (3.7).

**Coverage document.** Each version produces a frozen document: data used (kits, different haplotypes, families, common
markers, median number of values), depth rule, cross-validated measure; per major haplogroup (nearest branch whose name is a
major haplogroup, A00…T with one digit: J2, R1, E…) the kits, branches of `𝒜`, maximum depth below the haplogroup, finest
branch, measured lineage, precision and mean depth; limits; comparison with the previous version. No count below 5 is written.

**Memory.** Evaluation keeps one fold model at a time (rebuilt for the prediction step), decisions in compact form and tables
as `Map`s; the computation runs in a separate memory-capped thread (`PREDICT_WORKER_MB`). Local measures (V0.8.136, to be
recomputed): 10,930 kits, 10,084 different haplotypes, 1,987 branches, about 8 minutes, process peak 377 MB, lineage 93.2 % in
cross-validation, model file 8 MB.

### 3.9 Wide coverage and precision: confidence drop, hand-over or autonomy (V0.9.7)

**Observation.** The same 111-marker haplotype, of branch J-L271 (under J-SK1382 › J-L192), given to two models built on the same
J2 kits:
- the **J2** zone model asserts J-L192 (cumulative confidence 90.8 %);
- the **Whole Y** model, built on the whole tree and on all kits, stops at J-Z7706 (93 %) and gives J-SK1382 only 56.5 %, although
  its J2 kits are the same ones, plus others.

Both models follow the same lineage; only the second is less sure. The drop comes almost entirely from **one decision**, the
choice among the children of J-Z7706:

| Model | Level of the decision | `τ_L` | Counts (J-SK1382 / sister branch) | `P(J-SK1382)` |
|---|---|---|---|---|
| J2 | 11 | 0.15 | 67 / 209 | 91.2 % |
| Whole Y | 24 | 0.10 | 90 / 334 | 60.8 % |

*Local measures of 2026-12-25 (J2 version 2 and Whole Y version 2), to be computed again.*

**Mechanism.** With two classes, the formula of 3.3 reads

```
P(c_1 | h) = 1 / ( 1 + (N_2 + 1)/(N_1 + 1) · exp( −τ_L · Δℒ ) ),     Δℒ = ℒ(c_1) − ℒ(c_2)
```

Three quantities decide: the ratio of the counts (prior), the log-likelihood gap `Δℒ` between the two classes, and the tempering
`τ_L`. Inverting the formula on the measured values gives `Δℒ ≈ 23.1` in the J2 model and `Δℒ ≈ 17.4` in the Whole Y model.
The share of each factor:

1. **The tempering `τ_L` (main effect).** `τ_L` is estimated **per depth level** (section 4). In the J2 model, level 11 holds J2
   decisions only. In the Whole Y model, the same decision is at level 24, because the tree starts at A; this level mixes the
   decisions of every haplogroup at that depth (R1b, E, G…). Their common `τ`, 0.10, fits on average but not J2. This factor
   alone takes the decision of the J2 model from 91.2 % to 76.5 %; conversely, the Whole Y model with `τ = 0.15` gives 78.7 %
   instead of 60.8 %.
2. **The likelihood gap `Δℒ`.** The whole tree (here the FTDNA tree) cuts the zone differently: the sister branch is not the same
   (J-FGC9883 instead of J-Y13534), it holds other haplotypes, and intermediate levels are added (J-CTS7683, J-Z393, J-Z7700,
   J-FT286021). The haplotype is closer to the sister branch of the whole tree than to that of the J2 tree: `Δℒ` goes from
   23.1 to 17.4.
3. **The prior (small effect).** The ratio of the counts goes from 3.1 to 3.7: with the same `Δℒ` and `τ`, the decision moves by
   a few points only.

As the confidence shown is the product of the decisions (3.4), a single more cautious decision is enough to stop the descent
below the 0.9 threshold.

**Solution 1 — hand-over (“routing”, in place since V0.8.136).** The Whole Y model only serves down to the root of a zone in
service (3.8); the zone model, built and calibrated on its own kits only, continues the descent. For the haplotype above, the
combination “Whole Y then J2” gives exactly the result of the J2 model (J-L192, 90.8 %).
- *Advantages*: the precision of each zone is that of its model; each zone has its own evaluation and its own putting into
  service.
- *Limits*: one model per zone must be built, evaluated and put into service (J2 today; J1, E, R…). Outside the zones, the
  precision stays that of the Whole Y model. The answer depends on two files and on their consistency (versions, trees).

**Solution 2 — autonomous model: tempering per haplogroup and per relative depth (V0.9.7).** The Whole Y model keeps its tree
and its kits, but `τ` is no longer estimated per absolute level: it is estimated per **group** `g` (major haplogroup, defined as in
the coverage document: YFull name J2, J1, E1, R1…; in the FTDNA tree, which names its branches « letter-SNP », the SNP that
defines the haplogroup, J-M172 = J2, R-M173 = R1…, and otherwise a group starts where the letter changes: B, C…) and per **relative depth** `d` (level of the decision minus the level of the root of the
group):

```
τ(g, d)   estimated, as in section 4, on the decisions of group g at depth d only
          (at least 300 decisions; else the value of depth d − 1 of the same group;
           else, for a group too small, τ_L per absolute level, as today)
τ(g, d+1) ≤ τ(g, d)   (monotony within each group)
```

A decision takes the `τ` of its group and relative depth. The J2 decisions of the Whole Y model are then tempered as in the J2
model, since `τ` is estimated on the same decisions, at the same rank under the J2 root. The decisions above the groups
(A › BT › CT…) keep the per-level `τ`. The model file holds `params.tauGroups = { g: { root, taus: [τ(g,0), τ(g,1), …] } }`:
`root` is the branch where the group starts; the group of a branch is the nearest group root at or above it, and `d` the number
of levels between them. A group without enough decisions has an empty list: its branches keep the per-level `τ` instead of
taking that of the enclosing group. The computation of the prediction is unchanged, only the choice of `τ` changes; a file
without `tauGroups` (earlier versions) keeps the per-level `τ`.
- *Advantages*: a single, autonomous file over the whole tree; each haplogroup with enough kits gets back the calibration a zone
  model would have, without building a zone model.
- *Limits*: factor 2 (`Δℒ`, how the whole tree is cut) remains: a finer tree or other kits can make a decision truly more
  uncertain, and the confidence shown says so. For our example, the tempering alone takes the decision from 60.8 % to about 79 %,
  not to 91 %. A group with few decisions keeps the per-level tempering.

**Equal-precision check (V0.9.7).** To check that a wide model is as precise as a zone model, the internal evaluation
(section 5) of the wide model also measures, on the kits under the start of each zone (J2) only, the right lineage, the precision
and the mean depth counted from that start. These measures are compared with the evaluation of the zone model in service on its
own kits (both are cross-validations by family, with their own folds). A gap above 2 points on the right lineage or on the
precision, in favour of the zone model, is flagged before putting into service, without blocking it. As long as a zone model in
service is better on its zone, solution 1 stays applied to that zone. The site uses either one without any change of page.

---

## 4. Estimating the tempering parameter `τ_L`

- **Grouped cross-validation** with `F = 5` folds: a kit goes to fold `hash(group) mod 5`. For each fold, a model is built
  without that fold (with `τ = 1`).
- **Known decisions (teacher forcing)**: for each test kit, the decisions whose right answer is known are rebuilt along **its
  own lineage**: zone / non-zone, then, at each node of its path, the child leading to its label (or the rest class when the kit
  is placed exactly by SNP). Each decision is judged on its own, independently of errors at the levels above. For each class,
  the prior and the untempered log-likelihood are kept, so every `τ` can be tried without recomputation.
- **Criterion**: the mean logarithmic loss `-(1/n)Σ log P_τ(right class)`, evaluated on the grid
  `τ ∈ {0.05; 0.1; 0.15; 0.25; 0.4; 0.6; 1}`.
- **Per level**: each level `L` (0 = zone, 1 = children of the root, etc.) gets its own `τ_L` when it has at least
  **300 decisions**; deeper levels take the last estimated value.
- **Monotonicity**: `τ_(L+1) ≤ τ_L`. A level is never less braked than the level above, because deep decisions rest on fewer
  kits and closer families, where an isolated low loss is more often noise.

The model file carries `(τ_0, τ_1, …)` in `params.tauLevels`.

---

## 5. Internal evaluation (at each build)

Each kit is predicted by the model of its fold (without its family), with the chosen `τ_L`. Measures:

| Measure | Definition |
|---|---|
| Zone / non-zone right | share of kits whose membership of the zone is correctly predicted |
| Right lineage (consistency) | the predicted branch is the label, one of its ancestors, or one of its descendants when the label is only “at least” (`e = 0`); an answer “`b`, no sub-branch” while the kit lies in a sub-branch is wrong |
| Off lineage | prediction inside the zone but on another lineage |
| Precision | the prediction is as deep as the label (or deeper when `e = 0`) |
| Mean depth | number of levels below the root of the predicted branch |
| Undetermined | too few markers, or atypical haplotype |
| Non-zone recognised | share of kits outside the zone recognised as such |
| Faithfulness of probabilities | for each decision, announced probability of the chosen class against the share of right decisions, per band (50–70, 70–90, 90–99, 99–100 %) |
| Reach per branch | for branches with at least 20 kits, share of their kits for which the prediction reaches the branch |

---

## 6. External evaluation on chosen haplotypes

### 6.1 Protocol
A set of kits is selected by filters (branch, project, country, panel…), possibly reduced by a **reproducible random sample**
(the `n` kits with the smallest hash of “seed:identifier”). Each kit is predicted by a frozen version of the model, then
compared with its **recorded branch** in the zone tree: placed position, otherwise the resolved written haplogroup. It is exact
only when a SNP test placed it. Kits imported **after** the version was built (“new” kits) form the only subset without overlap
with training. Their score is reported separately, as is the score of the kits placed by SNP.

### 6.2 Scoring rule
With `λ(·)` the level of a branch counted from the root of the zone (root = 1):

| Result | Condition | Points |
|---|---|---|
| exact | predicted branch = recorded branch | 1 |
| finer, compatible | predicted below the recorded one, which is only “at least” | 1 |
| less precise | predicted above the recorded one, on its lineage | `λ(predicted) / λ(recorded)` |
| undetermined | abstention (section 3.6) | 0.2 |
| wrong | other lineage, other zone, zone / outside error, or finer than a position set by SNP | 0 |
| not comparable | recorded branch unknown | left out |

**Score out of 10** = `10 ×` mean points of the comparable kits. Also reported: the **right lineage** (exact, finer or less
precise), the error rate, the undetermined rate, the **precision** of the less precise answers (mean of `λ_p / λ_e`) and the
**faithfulness**: in each band of announced probability ([50, 70), [70, 90), [90, 95), [95, 99), [99, 100] %), the actual
share of answers on the right lineage. The weighted mean gap between announced and observed sums up calibration.

### 6.3 Error analysis
For each wrong result, the reason is determined:
- **other branch**: the most recent common ancestor (MRCA) of the recorded and predicted branches is computed, with the
  distance in levels of each to that MRCA. An error between sister branches (distance 1 and 1) does not weigh like an error
  near the root;
- **other zone**, **recorded outside the zones**, **predicted outside the zones**;
- **finer than a SNP**: the prediction goes below a position set by a SNP test, which contradicts it;
- **no branch predicted**.

For less precise or finer results, the number of levels apart is reported. For each kit, the interface shows a **small tree**
starting at the MRCA, with the recorded, predicted and probable branches and the position of the written haplogroup. These
analyses are computed from the current tree and do not change the saved evaluation.

### 6.4 Filters and subpopulations
Results can be restricted by written haplogroup (prefix or exact writing), kit number or name. For each written haplogroup,
the score, the right lineage and the distribution of results are given. This reveals subpopulations where the reference
itself is doubtful (section 10.3).

### 6.5 Reliability per final branch and data recommendations
**Final branch**: a branch of the tree that holds at least one kit while none of its sub-branches does. For each branch `X`,
from the data as they are now (those a new build would read), the kits under `X` and the **different haplotypes** under `X` are
counted. Two kits are the same haplotype when they have the same values on the **common markers** of the zone, i.e. the markers
present in at least 80 % of its kits (a missing value counts as “?”). Identical haplotypes, often those of one family, teach the
predictor nothing more: reliability is counted in different haplotypes, not in kits.

**Right lineage measured down to `X`**: among the kits of the evaluation whose recorded branch is under `X` (or is `X`), the
share whose predicted branch is `X` or a branch under `X`. The prediction has then reached `X`, whatever it says further down.

**Reliability rule.** `X` is **reliable** when it has at least **10** different haplotypes and, when the evaluation has at least
**5** kits under `X`, the right lineage measured down to `X` reaches at least **85 %** (the threshold of the controls before
service). Without enough evaluated kits, reliability is only **estimated** from the number of haplotypes.

For each final branch `F`, its lineage is walked up, `F` (n), its parent (n-1), n-2, and so on, to the **first reliable branch**:
the level down to which the prediction is reliable for a man of `F`. To **go one level lower**, the next branch towards `F`
must become reliable. When it lacks haplotypes, the number to add is given (`10 − different haplotypes`). When it has enough
but the measured right lineage stays under 85 %, SNP-tested or 111-marker kits are recommended, aiming at 20 different
haplotypes.

**Recommendations.** They come from fixed rules and are ranked by usefulness (evaluated kits concerned, final branches
unlocked):

| Situation | Recommendation |
|---|---|
| next branch of a lineage with fewer than 10 different haplotypes | add `10 − d` different haplotypes; the existing counts of the branch and its parent are recalled |
| branch with enough haplotypes but under 85 % right lineage measured | add SNP-tested or 111-marker kits under it and its sisters (aim at 20) |
| two sister branches confused at least 3 times (children of the MRCA of a wrong kit) | aim at 20 different haplotypes each, preferably with 111 markers |
| a panel band (≤ 24, 25–36, 37–66 markers) with at least 20 kits, at least 5 points more wrong answers and at least twice as many as kits with 67 markers or more | ask for at least 67 markers |
| written haplogroups not in the tree | add the branch, an alias or the chain of ancestors |
| predictions finer than a SNP position | check these kits |
| probability band of at least 50 kits with more than 5 points between announced and observed | rebuild the model |

These rules give cautious estimates, not guarantees: the real effect of added data is measured by a new build followed by a
new evaluation. On the local J2 data (2026-12-23) there are 868 final branches, on average 18.4 levels below the root; the
branch down to which the prediction is reliable lies on average 9.4 levels below the root, and this reliability is measured for
604 of them (estimated for the other 264).

---

## 7. Prerequisites and controls before service

### 7.1 Prerequisites on the data (before a build)

| Criterion | Threshold | Effect |
|---|---|---|
| haplotypes of the zone | ≥ 100 | blocking |
| different families | ≥ 20 | blocking |
| share of the largest family | ≤ 50 % | blocking |
| sub-branches of the root with ≥ 5 kits | ≥ 2 | blocking |
| markers present in ≥ 80 % of kits | ≥ 12 | blocking |
| kits outside the zone | ≥ 50 | warning |
| kits placed by a SNP test | ≥ 30 | warning |
| share of the largest family | ≤ 20 % | warning |
| inconsistent kits left out | ≤ 5 % | warning |
| STR values per kit (median) | ≥ 25 | warning |

A blocking prerequisite not met allows only a **trial version**, which can never go into service.

### 7.2 Controls on the internal evaluation (before service)
- right lineage ≥ 85 %;
- zone / non-zone ≥ 95 %;
- router: right zone ≥ 95 %;
- overconfidence (announced − observed, on bands of at least 50 decisions) ≤ 5 points;
- **non-regression**: the new version is not more than 0.5 point below the version in service, on right lineage and on
  zone / non-zone.

A control not met requires an explicit confirmation by the administrator, recorded in the log.

---

## 8. Reproducibility

- **Determinism**: no uncontrolled random step. Folds are defined by a hash (FNV-1a) of the group, samples by a seed.
- **Versions**: each model is a file `predict-<zone>-v<n>.json` (format `smartdna-predict`, format version 1) holding the zone,
  the date, the software version, the markers and their order, the number of distinct values per marker, the parameters
  (`m`, `α`, `τ_L`, `c_min`, abstention threshold…), the statistics of the training set, the hierarchy of the branches of `𝒜`,
  the count tables and the summary of the evaluation. Version numbers are never reused.
- **Code**: building, prediction and internal evaluation are pure functions of one JavaScript module (`shared/predict.js`).
  The external scoring rule is in `server/phylo/evalScore.js`, the error analysis in `server/phylo/evalWhy.js` and the
  reliability per final branch in `server/phylo/evalAdvice.js`.

---

## 9. Preliminary results (local data, to be computed again)

Zone J2, YFull tree, measured on 2026-12-22:
- 6,071 haplotypes (5,866 J2, 205 non-J2), 730 branches in the prediction area, 102 markers;
- 3,757 families; largest family 0.9 %; 30 markers present in at least 80 % of kits;
- with a single `τ` (0.15): zone / non-zone right 99.5 %; right lineage 93.3 %; non-J2 recognised 85.9 %; announced band
  90–99 % right at 95 %;
- with `τ_L` per level and probable path: right lineage 92.1 %; precision 53.3 %; mean depth 11.3 levels;
- model file ≈ 2.9 MB; build ≈ 70 s.

These figures are **provisional**. They mix haplotypes labelled by SNP test and by declaration, and no kit of this set was
placed by a SNP test at the time of measurement. The final dataset must be frozen (date, sources, number of kits per source)
and described, and results presented by panel (Y-12 to Y-111), by depth and by source.

---

## 10. Limitations and biases

1. **Dependence between markers**: tempering with `τ` corrects overconfidence globally, but does not model linked markers
   (DYS389i/ii, multiple copies) explicitly.
2. **Recruitment bias**: public projects over-represent some families, regions and branches. Grouping by family limits the
   overlap between training and test but does not correct representativeness.
3. **Label noise**: most labels are **declared**, not set by SNP; some written haplogroups are themselves old predictions.
   The “truth” of the evaluation can be wrong, especially when the written haplogroup is not in the tree and is placed by a
   chain of ancestors entered by hand: a “wrong” prediction may then point to a wrong reference. Results must therefore be
   presented separately for the kits placed by SNP.
4. **Tree version**: branches change (renaming, insertions). Models and evaluations are tied to the state of the tree when
   they were computed.
5. **Rare branches**: a branch with fewer than 5 kits cannot be predicted. Its precision depends on the number of **different**
   haplotypes it holds, not on the number of kits.
6. **Homoplasy**: distant lineages can converge to the same values. This is the main source of errors between sister branches
   and between zones.

---

## 11. Discussion: what the method adds to existing predictors

### 11.1 Existing predictors
Several tools already predict a haplogroup from a Y-STR haplotype. The descriptions below reflect our knowledge of these tools;
they are **to be checked** with their authors and documentation before publication.
- **Athey's predictor** (Athey 2005, 2006): Bayesian allele-frequency approach. For each haplogroup, the probability of the
  haplotype is the product of the frequencies of its values (markers assumed independent), multiplied by a prior. It is the
  historical reference; it mostly covers the main haplogroups and part of their subclades.
- **NevGen**: online predictor widely used by genetic genealogists. To our knowledge, it also relies on allele frequencies per
  subclade and often reaches deep subclades for many haplogroups. Its detailed method, training data and error rates per branch
  are little documented publicly (to be checked).
- **Predictions by testing companies** (FamilyTreeDNA in particular): a cautious estimate, usually at a fairly high level of
  the tree, based on matches with SNP-tested kits (to be checked).
- **Machine learning** (Schlecht et al. 2008 and later work): decision trees, support vector machines, Bayesian classifiers.
  This work mostly deals with the main haplogroups, with a “flat” classification.

### 11.2 What the method adds
1. **A hierarchical “at least X” answer**: the model follows the full YFull tree of the zone, branch by branch, and stops when
   the cumulative confidence of the path falls below the threshold (0.9). It thus gives the deepest branch it can **assert**,
   rather than a single branch picked among all, at the risk of being wrong.
2. **A calibrated and measured confidence**: the tempering parameter `τ` is estimated **level by level** of the tree, by
   family-grouped cross-validation; the reliability of the announced probabilities is measured (announced / observed table) and
   published with each version.
3. **Separating certain from probable**: below the asserted branch, the **probable path** gives the most likely continuation,
   marked as such. The user sees where certainty ends.
4. **Explainability**: each decision breaks down into marker contributions; the score, the second hypothesis and the decisive
   markers are shown.
5. **An open evaluation protocol**: five-outcome scoring rule (exact, finer, coarser, undetermined, wrong), analysis of each
   error through the most recent common ancestor (MRCA), SNP-placed kits kept apart from declared ones.
6. **Reliability per final branch and data recommendations** (section 6.5): for each branch, the level down to which the
   prediction is reliable, and the number of **different** haplotypes to add to go lower. To our knowledge, existing tools do
   not publish this information.
7. **Reproducible and controlled versions**: each version is rebuilt from the current data with the same method; it is put in
   service only after prerequisites on the data and controls on its evaluation.
8. **Privacy**: the public prediction runs in the browser; the typed haplotype never leaves the visitor's machine, and the
   published model only holds aggregates.
9. **A regional focus**: data from North Africa and the Near East (J2, J-SK1382 and its branch J-L192) are included and
   followed, including haplotypes published in scientific articles.

### 11.3 Strengths and weaknesses

| Strengths | Weaknesses |
|---|---|
| Descent along the full YFull tree of the zone, “at least X” answer | Only one zone in service (J2); J1, E and R still to be built |
| Confidence calibrated per level, reliability measured and published | Naive Bayes assumption (independent markers), corrected only globally by `τ` |
| Abstention allowed (undetermined, outside the zone, atypical haplotype) | No marker-specific mutation rates |
| Explainable: marker contributions, second hypothesis | Labels mostly declared: the training “truth” may be wrong |
| Open evaluation, error analysis, reliability per branch | Public-project data: recruitment bias (families, regions) |
| Quantified data recommendations | Branches with fewer than 5 kits cannot be predicted |
| Runs locally in the browser, model without individual data | No head-to-head comparison with NevGen and Athey on a common test set yet |
| Reproducible versions, prerequisites and controls before service | Narrower coverage than general-purpose tools |

### 11.4 Ways to improve
- **Autonomous wide model**: tempering `τ` per major haplogroup and per relative depth, and equal-precision check against the zone models (section 3.9): in place since V0.9.7, its effect remains to be measured on a new « whole Y » version.
- **Common benchmark**: compare, on the same set of SNP-tested kits kept out of training, our predictor, NevGen and Athey's
  predictor, with the same scoring rule (section 6.2) and per panel (Y-12 to Y-111).
- **Dependence between markers**: model linked markers explicitly (DYS389i/ii, multi-copy markers), or move to a model on
  pairs of markers.
- **Mutation rates**: weight markers by their known mutation rate.
- **Recalibration** of the probabilities from the announced / observed table.
- **Second opinion by genetic distance** to the neighbouring kits of the database, set against the Bayesian result.
- **SNP to test** where the descent stops, to go from “probable” to “certain” at the lowest cost.
- **New zones** (J1, E, R) and routing between zones measured on kits outside the zone.
- **Data**: follow the recommendations of section 6.5, and use the import reports (new haplotypes per haplogroup) to target
  the poorly covered branches.

### 11.5 Who can use it
- **Genetic genealogists** with only an STR test: how far their haplotype places them, and which SNP to test next.
- **Project administrators** (FTDNA, surname or regional projects): sort the kits not tested by SNP, spot doubtful declared
  haplogroups, choose the members to test.
- **Researchers** in population genetics, anthropology and history: give a probable branch, with a stated confidence, to the
  STR haplotypes published in the literature, which often lack a precise haplogroup.
- **Members of local projects** (such as the Msaken project): place their lineage in the J-SK1382 / J-L192 tree.
- **Out of scope**: the method is not meant for forensic, medical or personal-identification use; it predicts a phylogenetic
  branch, not kinship.

---

## 12. Ethics and data protection

- Genetic data (special category under Article 9 of the GDPR): only haplotypes from **public sources** (public projects,
  published papers) are used for training.
- The published model holds **only aggregates**: counts per value and per branch, at least 5 kits per branch. It holds no
  individual kit, name or haplotype.
- Public prediction runs **in the browser**: the haplotype typed by the visitor never leaves their machine.
- Detailed evaluations, kit by kit, are visible to administrators only and are not published.

---

## 13. Ongoing work and outlook

- **Data recommendations** (V0.8.130, done, section 6.5): to be measured over time, by checking that a branch completed as
  recommended does become reliable at the next build.
- Weighting markers by mutation rate; explicit modelling of linked markers; family weighting (`√n`); recalibration of
  probabilities from the announced / observed table; reliability per panel; second opinion by genetic distance; advice on the
  SNP to test where the descent stops; choice of prior (counts, uniform, population).
- Extension to zones J1, E and R; comparison with existing predictors on a common test set (section 11.4).

---

## 14. References (to be checked and completed)

- Athey T. W. (2005). Haplogroup prediction from Y-STR values using an allele-frequency approach. *Journal of Genetic Genealogy* 1:1–7.
- Athey T. W. (2006). Haplogroup prediction from Y-STR values using a Bayesian-allele-frequency approach. *Journal of Genetic Genealogy* 2:34–39.
- Schlecht J., Kaplan M. E., Barnard K., Karafet T., Hammer M. F., Merchant N. C. (2008). Machine-learning approaches for classifying haplogroup from Y chromosome STR data. *PLoS Computational Biology* 4(5): e1000093.
- YFull: phylogenetic tree of the Y chromosome (version and date to be given); Adamov D., Guryanov V., Karzhavin S., Tagankin V., Urasin V. (2015). Defining a new rate constant for Y-chromosome SNPs based on full sequencing data. *The Russian Journal of Genetic Genealogy* 7(1).
- Guo C., Pleiss G., Sun Y., Weinberger K. Q. (2017). On calibration of modern neural networks. *ICML* (temperature scaling: a parallel with `τ`).
- Kohavi R. (1995). A study of cross-validation and bootstrap for accuracy estimation and model selection. *IJCAI*.
- NevGen Y-DNA Haplogroup Predictor: online tool (authors, address, version and method documentation to be specified).
- FamilyTreeDNA: documentation of the haplogroup prediction from STR (to be specified).

---

## Appendix A — Notation

| Symbol | Meaning | Value |
|---|---|---|
| `m` | minimum kits for a branch to be predictable | 5 |
| `α` | frequency smoothing | 0.5 |
| `w` | weight of a kit placed by a SNP test | 2 |
| `τ_L` | likelihood tempering at level `L` | estimated, grid 0.05 – 1 |
| `c_min` | minimum cumulative confidence of the sure path | 0.9 |
| — | probable path threshold (per step / cumulative) | 0.5 / 0.3 |
| — | minimum markers to predict | 8 |
| — | minimum decisions for a level-specific `τ` | 300 |
| `F` | folds of the grouped cross-validation | 5 |
| — | minimum STR values of a training kit | 12 |
| — | different haplotypes for a reliable branch / target with confusions | 10 / 20 |
| — | minimum right lineage measured, minimum evaluated kits | 85 % / 5 |
