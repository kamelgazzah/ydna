// SmartDNA V0.8.136 — the coverage document of a version of the haplogroup predictor (shared/predict.js coverageOf()):
// what the data used allow, per major haplogroup the depth reached and the precision measured, the branches known to
// the model, the limits and what changed since the version before. Pure function, no dependency: the same file draws the
// document in SmartDNA (Administration, Essayer) and on the public site (js/predict-doc.js). Aggregates only.
//
//   import { coverageHtml, COVERAGE_CSS } from "./predict-doc.js";
//   box.innerHTML = coverageHtml(coverage, { lang: "fr" });

const L = {
  fr: {
    title: "Couverture du prédicteur {zone} — version {v}", built: "Construit le {date}", whole: "Y entier (arbre YFull complet)",
    s1: "Base de données", s2: "Haplogroupes couverts", s3: "Profondeur par haplogroupe", s4: "Limites", s5: "Passage au modèle spécialisé", s6: "Changements depuis la version {v}",
    kits: "Kits utilisés", haps: "Haplotypes différents", families: "Familles (noms de famille ou projets)", snp: "Kits placés par un test SNP", markers: "Marqueurs du modèle",
    core: "Marqueurs communs (présents chez au moins 80 % des kits)", median: "Valeurs STR par kit (médiane)", tree: "Arbre", branches: "Branches que le modèle sait prédire", maxDepth: "Profondeur maximale (niveaux depuis la racine)",
    ruleH: "Une branche est prédite quand elle réunit au moins {n} haplotypes différents (les apparentés d’une même famille comptent une fois) : la prédiction va aussi profond que les données le permettent, pas plus.",
    ruleK: "Une branche est prédite quand elle réunit au moins {n} kits.",
    conf: "Une branche n’est donnée comme sûre qu’avec une confiance d’au moins {p} ; en dessous, le chemin probable est montré comme tel.",
    evalT: "Mesure par validation croisée ({f} groupes de familles : chaque kit prédit par un modèle construit sans sa famille) sur {n} kits :",
    lineage: "Bonne lignée", precise: "Aussi précise que l’haplogroupe connu", depthAvg: "Profondeur moyenne atteinte",
    hg: "Haplogroupe", hgKits: "Kits", hgHaps: "Haplotypes", hgBranches: "Branches prédites", hgDepth: "Profondeur max.", hgDeep: "Branche la plus fine", levels: "niveaux",
    noEval: "pas assez de kits pour mesurer", few: "moins de 5", detailHint: "Branches que le modèle connaît, sous chaque haplogroupe (kits · haplotypes différents).",
    thin: "Haplogroupes présents dans les données mais sans branche propre (la prédiction s’arrête au niveau supérieur) : {list}.",
    absent: "Grands haplogroupes de l’arbre sans aucun kit (non prédictibles) : {list}.",
    rare: "Marqueurs présents chez moins de la moitié des kits : {list}.",
    always: "La prédiction est statistique : seul un test SNP confirme une branche. Les pourcentages sont ceux du chemin entier depuis la racine.",
    links: "Quand le chemin sûr atteint {list}, le modèle spécialisé de cette zone (en service) prend la suite, s’il va au moins aussi profond.",
    cmpBranches: "Branches prédites", cmpKits: "Kits", cmpDepth: "Profondeur maximale", cmpLineage: "Bonne lignée", before: "Avant", now: "Maintenant",
    cmpRule: "La version {v} comptait les kits, celle-ci les haplotypes différents : la profondeur est plus prudente.", cmpNone: "Aucun haplogroupe n’a changé.",
    tauT: "Frein τ propre à chaque haplogroupe (V0.9.7), de son premier choix vers les plus profonds : {list}. Les autres haplogroupes gardent le frein par niveau de l’arbre. Un modèle large décide ainsi sous J2 comme un modèle de J2 seul.", print: "Imprimer / PDF", close: "Fermer", rebuilt: "Version antérieure à la V0.8.136 : document reconstitué à partir du fichier du modèle (sans haplotypes différents ni mesures par haplogroupe).",
  },
  en: {
    title: "Coverage of the {zone} predictor — version {v}", built: "Built on {date}", whole: "Whole Y (complete YFull tree)",
    s1: "Data used", s2: "Haplogroups covered", s3: "Depth per haplogroup", s4: "Limits", s5: "Hand-over to the specialised model", s6: "Changes since version {v}",
    kits: "Kits used", haps: "Different haplotypes", families: "Families (surnames or projects)", snp: "Kits placed by a SNP test", markers: "Markers of the model",
    core: "Common markers (present in at least 80 % of the kits)", median: "STR values per kit (median)", tree: "Tree", branches: "Branches the model can predict", maxDepth: "Maximum depth (levels from the root)",
    ruleH: "A branch is predicted when it holds at least {n} different haplotypes (relatives of one family count once): the prediction goes as deep as the data allow, no deeper.",
    ruleK: "A branch is predicted when it holds at least {n} kits.",
    conf: "A branch is given as sure only with a confidence of at least {p}; below that, the probable path is shown as such.",
    evalT: "Measured by cross-validation ({f} groups of families: each kit predicted by a model built without its family) on {n} kits:",
    lineage: "Right lineage", precise: "As precise as the known haplogroup", depthAvg: "Mean depth reached",
    hg: "Haplogroup", hgKits: "Kits", hgHaps: "Haplotypes", hgBranches: "Branches predicted", hgDepth: "Max. depth", hgDeep: "Finest branch", levels: "levels",
    noEval: "too few kits to measure", few: "fewer than 5", detailHint: "Branches the model knows, under each haplogroup (kits · different haplotypes).",
    thin: "Haplogroups present in the data but without a branch of their own (the prediction stops one level up): {list}.",
    absent: "Major haplogroups of the tree without any kit (not predictable): {list}.",
    rare: "Markers present in fewer than half of the kits: {list}.",
    always: "The prediction is statistical: only a SNP test confirms a branch. Percentages are those of the whole path from the root.",
    links: "When the sure path reaches {list}, the specialised model of that zone (in service) takes over, if it goes at least as deep.",
    cmpBranches: "Branches predicted", cmpKits: "Kits", cmpDepth: "Maximum depth", cmpLineage: "Right lineage", before: "Before", now: "Now",
    cmpRule: "Version {v} counted kits, this one counts different haplotypes: the depth is more cautious.", cmpNone: "No haplogroup changed.",
    tauT: "Brake τ of each haplogroup (V0.9.7), from its first choice to the deepest: {list}. The other haplogroups keep the brake per tree level. A wide model thus decides under J2 as a model of J2 alone would.", print: "Print / PDF", close: "Close", rebuilt: "Version older than V0.8.136: document rebuilt from the model file (without different haplotypes or measures per haplogroup).",
  },
  ar: {
    title: "تغطية المتنبّئ {zone} — الإصدار {v}", built: "بُني في {date}", whole: "كروموسوم Y كاملًا (شجرة YFull الكاملة)",
    s1: "البيانات المستعملة", s2: "المجموعات الفردانية المغطّاة", s3: "العمق حسب المجموعة الفردانية", s4: "الحدود", s5: "الانتقال إلى النموذج المتخصّص", s6: "التغييرات منذ الإصدار {v}",
    kits: "العيّنات المستعملة", haps: "أنماط فردانية مختلفة", families: "العائلات (ألقاب أو مشاريع)", snp: "عيّنات حُدّد موضعها باختبار SNP", markers: "واسمات النموذج",
    core: "الواسمات المشتركة (لدى 80 % على الأقل من العيّنات)", median: "قيم STR لكل عيّنة (الوسيط)", tree: "الشجرة", branches: "الفروع التي يستطيع النموذج التنبّؤ بها", maxDepth: "العمق الأقصى (مستويات من الجذر)",
    ruleH: "يُتنبّأ بفرع إذا جمع {n} أنماط فردانية مختلفة على الأقل (الأقارب من عائلة واحدة يُحسبون مرة واحدة): يذهب التنبّؤ إلى العمق الذي تسمح به البيانات، لا أكثر.",
    ruleK: "يُتنبّأ بفرع إذا جمع {n} عيّنات على الأقل.",
    conf: "لا يُعطى فرع على أنه مؤكَّد إلا بثقة لا تقلّ عن {p}؛ وما دون ذلك يُعرض المسار المحتمل على أنه محتمل.",
    evalT: "قياس بالتحقّق المتقاطع ({f} مجموعات من العائلات: كل عيّنة يُتنبّأ بها بنموذج بُني دون عائلتها) على {n} عيّنة:",
    lineage: "السلالة الصحيحة", precise: "بدقّة المجموعة الفردانية المعروفة", depthAvg: "متوسط العمق المبلوغ",
    hg: "المجموعة الفردانية", hgKits: "العيّنات", hgHaps: "الأنماط الفردانية", hgBranches: "الفروع المتنبَّأ بها", hgDepth: "أقصى عمق", hgDeep: "أدقّ فرع", levels: "مستويات",
    noEval: "عيّنات قليلة جدًا للقياس", few: "أقل من 5", detailHint: "الفروع التي يعرفها النموذج تحت كل مجموعة فردانية (عيّنات · أنماط فردانية مختلفة).",
    thin: "مجموعات فردانية موجودة في البيانات ولكن دون فرع خاص بها (يتوقّف التنبّؤ في المستوى الأعلى): {list}.",
    absent: "مجموعات فردانية كبرى في الشجرة دون أي عيّنة (لا يمكن التنبّؤ بها): {list}.",
    rare: "واسمات موجودة لدى أقل من نصف العيّنات: {list}.",
    always: "التنبّؤ إحصائي: وحده اختبار SNP يؤكّد فرعًا. النسب المئوية هي نسب المسار كله من الجذر.",
    links: "عندما يبلغ المسار المؤكَّد {list}، يتولّى النموذج المتخصّص لهذه المنطقة (في الخدمة) المتابعة، إذا ذهب إلى العمق نفسه على الأقل.",
    cmpBranches: "الفروع المتنبَّأ بها", cmpKits: "العيّنات", cmpDepth: "العمق الأقصى", cmpLineage: "السلالة الصحيحة", before: "قبل", now: "الآن",
    cmpRule: "كان الإصدار {v} يعدّ العيّنات، وهذا الإصدار يعدّ الأنماط الفردانية المختلفة: العمق أكثر حذرًا.", cmpNone: "لم تتغيّر أي مجموعة فردانية.",
    tauT: "معامل الكبح τ الخاص بكل مجموعة فردانية (V0.9.7)، من أول اختيار فيها إلى الأعمق: {list}. تحتفظ المجموعات الأخرى بالكبح حسب مستوى الشجرة. وهكذا يقرّر النموذج الواسع تحت J2 كما يقرّر نموذج J2 وحده.", print: "طباعة / PDF", close: "إغلاق", rebuilt: "إصدار أقدم من V0.8.136: وثيقة أُعيد بناؤها من ملف النموذج (دون الأنماط الفردانية المختلفة ولا القياسات حسب المجموعة).",
  },
  zh: {
    title: "{zone} 预测器的覆盖范围 — 第 {v} 版", built: "构建于 {date}", whole: "整条 Y（完整 YFull 树）",
    s1: "所用数据", s2: "覆盖的单倍群", s3: "各单倍群的深度", s4: "局限", s5: "交给专用模型", s6: "自第 {v} 版以来的变化",
    kits: "所用样本", haps: "不同的单倍型", families: "家族（姓氏或项目）", snp: "经 SNP 检测定位的样本", markers: "模型的标记",
    core: "共同标记（至少 80 % 的样本具有）", median: "每个样本的 STR 值（中位数）", tree: "树", branches: "模型能够预测的分支", maxDepth: "最大深度（自根起的层数）",
    ruleH: "一个分支至少汇集 {n} 个不同的单倍型（同一家族的亲属只算一次）时才会被预测：预测的深度以数据允许为限。",
    ruleK: "一个分支至少汇集 {n} 个样本时才会被预测。",
    conf: "只有置信度至少为 {p} 时才把分支作为确定结果；低于此值，可能路径会如实标明为可能。",
    evalT: "交叉验证测量（{f} 组家族：每个样本由不含其家族的模型预测），共 {n} 个样本：",
    lineage: "父系正确", precise: "与已知单倍群同样精确", depthAvg: "平均达到的深度",
    hg: "单倍群", hgKits: "样本", hgHaps: "单倍型", hgBranches: "预测的分支", hgDepth: "最大深度", hgDeep: "最细的分支", levels: "层",
    noEval: "样本太少，无法测量", few: "少于 5", detailHint: "模型在每个单倍群下认识的分支（样本 · 不同单倍型）。",
    thin: "数据中存在但没有自身分支的单倍群（预测停在上一层）：{list}。",
    absent: "树中没有任何样本的主要单倍群（无法预测）：{list}。",
    rare: "不到一半样本具有的标记：{list}。",
    always: "预测是统计性的：只有 SNP 检测才能确认分支。百分比是自根起整条路径的置信度。",
    links: "当确定路径到达 {list} 时，该区域的专用模型（服务中）接手，前提是它至少同样深入。",
    cmpBranches: "预测的分支", cmpKits: "样本", cmpDepth: "最大深度", cmpLineage: "父系正确", before: "之前", now: "现在",
    cmpRule: "第 {v} 版按样本计数，本版按不同单倍型计数：深度更为谨慎。", cmpNone: "没有单倍群发生变化。",
    tauT: "每个单倍群自己的制动系数 τ（V0.9.7），从其第一个选择到最深处：{list}。其他单倍群沿用按树层级的制动系数。这样，宽覆盖模型在 J2 之下的判断与仅针对 J2 的模型相同。", print: "打印 / PDF", close: "关闭", rebuilt: "早于 V0.8.136 的版本：根据模型文件重建的文档（没有不同单倍型，也没有按单倍群的测量）。",
  },
  tr: {
    title: "{zone} tahmin aracının kapsamı — {v}. sürüm", built: "{date} tarihinde oluşturuldu", whole: "Tüm Y (eksiksiz YFull ağacı)",
    s1: "Kullanılan veriler", s2: "Kapsanan haplogruplar", s3: "Haplogruba göre derinlik", s4: "Sınırlar", s5: "Uzman modele devir", s6: "{v}. sürümden bu yana değişenler",
    kits: "Kullanılan kitler", haps: "Farklı haplotipler", families: "Aileler (soyadları veya projeler)", snp: "SNP testiyle yerleştirilen kitler", markers: "Modelin belirteçleri",
    core: "Ortak belirteçler (kitlerin en az %80’inde bulunan)", median: "Kit başına STR değeri (medyan)", tree: "Ağaç", branches: "Modelin tahmin edebildiği dallar", maxDepth: "En büyük derinlik (kökten itibaren düzey)",
    ruleH: "Bir dal, en az {n} farklı haplotipi bir araya getirdiğinde tahmin edilir (aynı ailenin akrabaları bir kez sayılır): tahmin verilerin izin verdiği kadar derine iner, daha fazla değil.",
    ruleK: "Bir dal, en az {n} kiti bir araya getirdiğinde tahmin edilir.",
    conf: "Bir dal yalnızca en az {p} güvenle kesin olarak verilir; bunun altında olası yol olası olarak gösterilir.",
    evalT: "Çapraz doğrulama ile ölçüm ({f} aile grubu: her kit, ailesi olmadan kurulan bir modelle tahmin edilir), {n} kit üzerinde:",
    lineage: "Doğru soy hattı", precise: "Bilinen haplogrup kadar kesin", depthAvg: "Ulaşılan ortalama derinlik",
    hg: "Haplogrup", hgKits: "Kitler", hgHaps: "Haplotipler", hgBranches: "Tahmin edilen dallar", hgDepth: "En büyük derinlik", hgDeep: "En ince dal", levels: "düzey",
    noEval: "ölçmek için çok az kit", few: "5’ten az", detailHint: "Modelin her haplogrup altında bildiği dallar (kitler · farklı haplotipler).",
    thin: "Verilerde bulunan ama kendi dalı olmayan haplogruplar (tahmin bir üst düzeyde durur): {list}.",
    absent: "Ağaçta hiç kiti olmayan büyük haplogruplar (tahmin edilemez): {list}.",
    rare: "Kitlerin yarısından azında bulunan belirteçler: {list}.",
    always: "Tahmin istatistikseldir: bir dalı yalnızca SNP testi doğrular. Yüzdeler kökten itibaren tüm yolun yüzdeleridir.",
    links: "Kesin yol {list} dalına ulaştığında, o bölgenin uzman modeli (hizmette) en az aynı derinliğe iniyorsa devralır.",
    cmpBranches: "Tahmin edilen dallar", cmpKits: "Kitler", cmpDepth: "En büyük derinlik", cmpLineage: "Doğru soy hattı", before: "Önce", now: "Şimdi",
    cmpRule: "{v}. sürüm kitleri sayıyordu, bu sürüm farklı haplotipleri sayıyor: derinlik daha temkinli.", cmpNone: "Hiçbir haplogrup değişmedi.",
    tauT: "Her haplogrubun kendi fren katsayısı τ (V0.9.7), ilk seçiminden en derine: {list}. Diğer haplogruplar ağaç düzeyine göre freni korur. Böylece geniş bir model J2 altında yalnızca J2 modeli gibi karar verir.", print: "Yazdır / PDF", close: "Kapat", rebuilt: "V0.8.136’dan eski sürüm: model dosyasından yeniden oluşturulan belge (farklı haplotipler ve haplogrup başına ölçümler olmadan).",
  },
};
const LOCALES = { fr: "fr-FR", en: "en-GB", ar: "ar-TN", zh: "zh-CN", tr: "tr-TR" };
export const DOC_LANGS = Object.keys(L);
/** the labels of a language (fr, en, ar, zh, tr; any other → en) */
export const docLabels = lang => L[lang] || L.en;

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ""));

/** the document as HTML (escaped); opts: { lang, rebuilt (version older than V0.8.136) } */
export function coverageHtml(cov, opts = {}) {
  const lang = L[opts.lang] ? opts.lang : "en", T = L[lang], loc = LOCALES[lang];
  const num = n => (n == null ? "—" : new Intl.NumberFormat(loc).format(n));
  const pct = x => (x == null ? "—" : new Intl.NumberFormat(loc, { style: "percent", maximumFractionDigits: 1 }).format(x / 100));
  const kits = g => (g.kits != null ? num(g.kits) : g.few ? T.few : "0");
  const date = d => { try { return d ? new Date(d).toLocaleDateString(loc, { dateStyle: "long" }) : "—"; } catch { return d; } };
  const b = cov.base || {}, e = cov.eval;
  const row = (k, v) => (v == null || v === "—" ? "" : `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`);
  const zone = cov.whole ? T.whole : cov.zone;
  const out = [];
  out.push(`<header class="pcov-head"><h2>${esc(fill(T.title, { zone, v: cov.version ?? "?" }))}</h2><p>${esc(fill(T.built, { date: date(cov.date) }))}${cov.app ? ` · ${esc(cov.app)}` : ""}</p></header>`);
  if (opts.rebuilt) out.push(`<p class="pcov-note">${esc(T.rebuilt)}</p>`);
  // 1) the data used
  const treeTxt = b.tree?.name ? `${b.tree.name}${b.tree.version ? ` ${b.tree.version}` : ""}${b.tree.size ? ` · ${num(b.tree.size)}` : ""}` : null;
  out.push(`<section><h3>1. ${esc(T.s1)}</h3><table class="pcov-kv"><tbody>${[
    row(T.kits, num(b.kits)), row(T.haps, b.haplotypes != null ? num(b.haplotypes) : null), row(T.families, b.families != null ? num(b.families) : null),
    row(T.snp, b.snpTested ? num(b.snpTested) : null), row(T.markers, num(b.markers)), row(T.core, b.core != null ? num(b.core) : null),
    row(T.median, b.medianValues != null ? num(b.medianValues) : null), row(T.tree, treeTxt), row(T.branches, num(b.branches)), row(T.maxDepth, num(b.maxDepth)),
  ].join("")}</tbody></table>`);
  out.push(`<p>${esc(fill(b.areaBy === "haplotypes" ? T.ruleH : T.ruleK, { n: b.minKits ?? 5 }))} ${esc(fill(T.conf, { p: pct((b.minConfidence ?? 0.9) * 100) }))}</p>`);
  if (e) out.push(`<p>${esc(fill(T.evalT, { f: e.folds ?? 5, n: num(e.tested) }))} <b>${esc(T.lineage)} ${esc(pct(e.lineage))}</b> · ${esc(T.precise)} ${esc(pct(e.precise))} · ${esc(T.depthAvg)} ${esc(e.depth == null ? "—" : `${num(e.depth)} ${T.levels}`)}</p>`);
  out.push(`</section>`);
  // 2) the haplogroups
  const groups = cov.groups || [];
  out.push(`<section><h3>2. ${esc(T.s2)}</h3><div class="pcov-scroll"><table class="pcov-table"><thead><tr><th>${esc(T.hg)}</th><th>${esc(T.hgKits)}</th><th>${esc(T.hgHaps)}</th><th>${esc(T.hgBranches)}</th><th>${esc(T.hgDepth)}</th><th>${esc(T.hgDeep)}</th><th>${esc(T.lineage)}</th><th>${esc(T.precise)}</th><th>${esc(T.depthAvg)}</th></tr></thead><tbody>${
    groups.map(g => `<tr><th>${esc(g.name)}</th><td>${esc(kits(g))}</td><td>${esc(g.haplotypes != null ? num(g.haplotypes) : "—")}</td><td>${esc(num(g.branches))}</td><td>${esc(`${num(g.depth)} ${T.levels}`)}</td><td>${esc((g.deepest || []).join(", ") || "—")}</td>${
      g.eval ? `<td>${esc(pct(g.eval.lineage))}</td><td>${esc(pct(g.eval.precise))}</td><td>${esc(g.eval.depth == null ? "—" : `${num(g.eval.depth)} ${T.levels}`)}</td>` : `<td colspan="3" class="pcov-muted">${esc(T.noEval)}</td>`}</tr>`).join("")
  }</tbody></table></div>`);
  // V0.9.7 the brake of each haplogroup that has its own (run-length: « 0,25 ×8 · 0,15 ×4 · 0,1 »)
  const runs = taus => { const o = []; for (const x of taus) { const l = o[o.length - 1]; if (l && l[0] === x) l[1]++; else o.push([x, 1]); }
    return o.map(([x, n]) => `${new Intl.NumberFormat(loc).format(x)}${n > 1 ? ` ×${n}` : ""}`).join(" · "); };
  const withTau = groups.filter(g => g.tau?.length);
  if (withTau.length) out.push(`<p class="pcov-muted">${esc(fill(T.tauT, { list: withTau.map(g => `${g.name} ${runs(g.tau)}`).join(" ; ") }))}</p>`);
  out.push(`</section>`);
  // 3) the branches, per haplogroup (folded)
  const by = new Map();
  for (const x of cov.branches || []) { if (!by.has(x.group)) by.set(x.group, []); by.get(x.group).push(x); }
  out.push(`<section><h3>3. ${esc(T.s3)}</h3><p class="pcov-muted">${esc(T.detailHint)}</p>${groups.filter(g => by.has(g.name)).map(g => {
    const list = by.get(g.name), d0 = Math.min(...list.map(x => x.depth));
    return `<details><summary><b>${esc(g.name)}</b> — ${esc(num(list.length))} · ${esc(`${num(g.depth)} ${T.levels}`)}</summary><ul class="pcov-tree">${list.map(x =>
      `<li style="padding-inline-start:${Math.min(40, x.depth - d0) * 0.9}em"><bdi>${esc(x.name)}</bdi> <span class="pcov-muted">${esc(num(x.kits))}${x.haplotypes != null ? ` · ${esc(num(x.haplotypes))}` : ""}</span></li>`).join("")}</ul></details>`;
  }).join("")}</section>`);
  // 4) the limits
  const lim = cov.limits || {}, items = [];
  if (lim.thin?.length) items.push(fill(T.thin, { list: lim.thin.map(x => `${x.name} (${x.kits != null ? num(x.kits) : T.few})`).join(", ") }));
  if (lim.absent?.length) items.push(fill(T.absent, { list: lim.absent.join(", ") }));
  if (lim.markers?.length) items.push(fill(T.rare, { list: lim.markers.map(x => `${x.m} (${pct(x.share)})`).join(", ") }));
  items.push(T.always);
  out.push(`<section><h3>4. ${esc(T.s4)}</h3><ul>${items.map(x => `<li>${esc(x)}</li>`).join("")}</ul></section>`);
  let n = 5;
  // 5) hand-over (« Y entier »)
  const links = Object.entries(cov.links || {}).filter(([, v]) => v);
  if (links.length) out.push(`<section><h3>${n++}. ${esc(T.s5)}</h3><p>${esc(fill(T.links, { list: links.map(([z, v]) => (z === v ? z : `${z} (${v})`)).join(", ") }))}</p></section>`);
  // 6) what changed
  const c = cov.compare;
  if (c) {
    const pair = (k, a, z, f = num) => `<tr><th>${esc(k)}</th><td>${esc(a == null ? "—" : f(a))}</td><td>${esc(z == null ? "—" : f(z))}</td></tr>`;
    out.push(`<section><h3>${n++}. ${esc(fill(T.s6, { v: c.version }))}</h3>`);
    if (c.areaBy === "kits" && b.areaBy === "haplotypes") out.push(`<p class="pcov-note">${esc(fill(T.cmpRule, { v: c.version }))}</p>`);
    out.push(`<table class="pcov-table"><thead><tr><th></th><th>${esc(T.before)}</th><th>${esc(T.now)}</th></tr></thead><tbody>${
      pair(T.cmpBranches, c.branches?.[0], c.branches?.[1]) + pair(T.cmpKits, c.kits?.[0], c.kits?.[1]) + pair(T.cmpDepth, c.maxDepth?.[0], c.maxDepth?.[1]) + pair(T.cmpLineage, c.lineage?.[0], c.lineage?.[1], pct)}</tbody></table>`);
    if (c.groups?.length) {
      const cell = s => (s ? `${num(s.branches)} / ${num(s.depth)}` : "—");
      out.push(`<table class="pcov-table"><thead><tr><th>${esc(T.hg)}</th><th>${esc(T.before)} (${esc(T.hgBranches)} / ${esc(T.hgDepth)})</th><th>${esc(T.now)}</th></tr></thead><tbody>${
        c.groups.map(g => `<tr><th>${esc(g.name)}</th><td>${esc(cell(g.before))}</td><td>${esc(cell(g.now))}</td></tr>`).join("")}</tbody></table>`);
    } else out.push(`<p class="pcov-muted">${esc(T.cmpNone)}</p>`);
    out.push(`</section>`);
  }
  return `<article class="pcov" lang="${lang === "zh" ? "zh" : lang}" dir="${lang === "ar" ? "rtl" : "ltr"}">${out.join("")}</article>`;
}

/** styles of the document (screen and print), the same in SmartDNA and on the site */
export const COVERAGE_CSS = `
.pcov{font-size:.92rem;line-height:1.45}
.pcov h2{font-size:1.15rem;margin:0 0 .2rem}.pcov h3{font-size:1rem;margin:1rem 0 .4rem}
.pcov-head p,.pcov-muted{color:#6b7280}.pcov-note{background:#fff7e6;border-inline-start:3px solid #d97706;padding:.4rem .6rem}
.pcov table{border-collapse:collapse;margin:.3rem 0}.pcov th,.pcov td{border:1px solid #d1d5db;padding:.25rem .5rem;text-align:start;vertical-align:top}
.pcov-kv th{font-weight:normal;color:#374151;width:60%}.pcov-table thead th{background:#f3f4f6}
.pcov-scroll{overflow-x:auto}.pcov details{margin:.2rem 0}.pcov summary{cursor:pointer}
.pcov-tree{list-style:none;margin:.2rem 0 .5rem;padding:0;max-height:24rem;overflow:auto;font-size:.85rem}
@media print{.pcov details{break-inside:avoid}.pcov-tree{max-height:none;overflow:visible}}
`;

/** a printable page of the document (print, or save as PDF from the print dialog) */
export function printCoverage(cov, opts = {}) {
  const T = docLabels(opts.lang);
  const w = window.open("", "_blank");
  if (!w) return false;
  const html = coverageHtml(cov, opts).replace(/<details>/g, "<details open>");
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(fill(T.title, { zone: cov.whole ? T.whole : cov.zone, v: cov.version ?? "?" }))}</title><style>body{font-family:system-ui,sans-serif;margin:1.5rem}${COVERAGE_CSS}</style></head><body>${html}</body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
  return true;
}
