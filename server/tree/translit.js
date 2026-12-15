// Arabic -> Latin transliteration of Tunisian names (French-style spelling: Mohamed, Belgacem, Aïcha…).
// 1) whole-name dictionary, 2) token dictionary (with "X الدين" and "عبد X" merges), 3) letter-by-letter fallback.
// Results are flagged "automatic" in the database so the admin can correct them.

/** Clean an Arabic name for storage: presentation forms -> standard letters, no tatweel / bidi marks, single spaces. */
export function cleanArabic(s) {
  return String(s ?? "")
    .normalize("NFKC")
    .replace(/[ـ​-‏‪-‮⁦-⁩﻿]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Lookup key: no diacritics, unified alef / taa marbuta / alif maqsura / hamza carriers. */
export function arabicKey(s) {
  return cleanArabic(s)
    .replace(/[ً-ٰٟ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ء/g, "");
}

const RAW = {
  // ---- prefixes, titles, particles
  "الحاج": "El Haj", "الحاجة": "El Hajja", "الشيخ": "Cheikh", "الفقيه": "El Faqih", "الخطيب": "El Khatib",
  "العلامة": "El Allama", "القارئ": "El Qari", "السيد": "Si", "بن": "ben", "بنت": "bent", "ابن": "ben",
  "الأكبر": "El Akbar", "الأصغر": "El Asghar", "الكبرى": "El Kobra", "الصغرى": "Es Soghra", "الصغير": "Sghaier",
  "الصالح": "Salah", "الأكحل": "Lakhal", "الشاوش": "Chaouch", "الشاهد": "Chahed", "الزاهد": "Ezzahed",
  // ---- family names
  "القزاح": "El Gazzah", "النجاري": "Ennajjari", "الحاري": "El Hari", "الجديدي": "Jedidi", "الشطي": "Chatti",
  "هميلة": "Hmila", "بوهلال": "Bouhlel", "كريفة": "Krifa", "بللونة": "Bellouna", "البحيري": "Bhiri",
  "الحسومي": "Hassoumi", "قلولو": "Gloulou", "بريري": "Briri", "شعرانة": "Chaarana", "رويس": "Rouis",
  "قرفطة": "Gorfta", "العصفور": "El Asfour",
  // ---- compound names (spaces are ignored in keys)
  "عبد الله": "Abdallah", "عبد المحسن": "Abdelmohsen", "عبد المنعم": "Abdelmonem", "عبد الواحد": "Abdelwahed",
  "عبد الرزاق": "Abderrazek", "عبد المجيد": "Abdelmajid", "عبد العزيز": "Abdelaziz", "عبد القادر": "Abdelkader",
  "عبد الحميد": "Abdelhamid", "عبد الكريم": "Abdelkarim", "عبد الرحمان": "Abderrahmen", "عبد الرحمن": "Abderrahmen",
  "عبد الحفيظ": "Abdelhafidh", "عبد الناصر": "Abdennaceur", "عبد الفتاح": "Abdelfattah", "عبد الوهاب": "Abdelwaheb",
  "عبد الرؤوف": "Abderraouf", "عبد اللطيف": "Abdellatif", "عبد السلام": "Abdessalem", "عبد الجليل": "Abdeljelil",
  "عبد الباقي": "Abdelbaki", "عبد الستار": "Abdessattar", "عبد الحكيم": "Abdelhakim", "عبد الرحيم": "Abderrahim",
  "رزق الله": "Rezgallah", "أمان الله": "Amenallah", "جاب الله": "Jaballah", "عطاء الله": "Ataallah",
  "أبو بكر": "Abou Bakr", "نور الهدى": "Nour El Houda", "نور الزهراء": "Nour Ezzahra",
  "فاطمة الزهراء": "Fatma Ezzahra", "أحمدسفيان": "Ahmed Sofiane",
  "الدين": "eddine",
  // ---- first names
  "محمد": "Mohamed", "امحمد": "Mhamed", "أحمد": "Ahmed", "محمود": "Mahmoud", "سالم": "Salem", "علي": "Ali",
  "حسن": "Hassen", "الحسن": "El Hassen", "حسين": "Houcine", "الحسين": "El Houcine", "فرج": "Faraj", "عمر": "Omar",
  "صالح": "Salah", "صلاح": "Slah", "بلقاسم": "Belgacem", "خليفة": "Khalifa", "كمال": "Kamel", "الهادي": "Hedi",
  "الحبيب": "Habib", "حبيب": "Habib", "يوسف": "Youssef", "عثمان": "Othman", "عادل": "Adel", "أيمن": "Aymen",
  "أمين": "Amine", "حمدي": "Hamdi", "نور": "Nour", "وليد": "Walid", "فتحي": "Fethi", "كريم": "Karim",
  "سفيان": "Sofiane", "لطفي": "Lotfi", "رضا": "Ridha", "اسماعيل": "Ismail", "إسماعيل": "Ismail", "الطيب": "Taieb",
  "هشام": "Hichem", "رياض": "Riadh", "خالد": "Khaled", "سامي": "Sami", "أنيس": "Anis", "توفيق": "Taoufik",
  "الطاهر": "Tahar", "مراد": "Mourad", "طارق": "Tarek", "المنذر": "Mondher", "مهدي": "Mehdi", "المهدي": "Mehdi",
  "حاتم": "Hatem", "ريان": "Rayen", "ياسين": "Yassine", "يسين": "Yassine", "حمزة": "Hamza", "ماهر": "Maher",
  "أشرف": "Achref", "هيثم": "Haythem", "سيف": "Seif", "مروان": "Marouane", "اسلام": "Islem", "إسلام": "Islem",
  "إبراهيم": "Ibrahim", "ابراهيم": "Ibrahim", "خميس": "Khemais", "شهاب": "Chiheb", "سمير": "Samir",
  "الصادق": "Sadok", "مصطفى": "Mustapha", "عماد": "Imed", "زياد": "Ziad", "مجدي": "Majdi", "نوفل": "Naoufel",
  "حمودة": "Hammouda", "الناصر": "Naceur", "ناصر": "Naceur", "حسان": "Hassan", "الشاذلي": "Chedly",
  "الشادلي": "Chedly", "شكري": "Chokri", "وسام": "Wissem", "رؤوف": "Raouf", "رمزي": "Ramzi", "حسام": "Houssem",
  "أيوب": "Ayoub", "وجدي": "Wajdi", "هارون": "Haroun", "معز": "Moez", "فاروق": "Farouk", "الياس": "Ilyes",
  "إلياس": "Ilyes", "غسان": "Ghassen", "بدر": "Badr", "أنور": "Anouar", "ايهاب": "Ihab", "إيهاب": "Ihab",
  "وائل": "Wael", "مكي": "Mekki", "هلال": "Hilel", "المحسن": "El Mohsen", "محسن": "Mohsen", "عبد": "Abd",
  "سيك": "Sik", "المنصف": "Moncef", "منصف": "Moncef", "أمير": "Amir", "يعقوب": "Yakoub", "بشير": "Bechir",
  "البشير": "Bechir", "جمال": "Jamel", "المولدي": "Mouldi", "رشاد": "Rached", "نيزار": "Nizar", "نزار": "Nizar",
  "وحيد": "Wahid", "فريد": "Farid", "ادم": "Adam", "آدم": "Adam", "فخري": "Fakhri", "فخر": "Fakhr",
  "منير": "Mounir", "نعمان": "Nooman", "اسكندر": "Skander", "عياد": "Ayed", "رمضان": "Ramadhan", "رفيق": "Rafik",
  "جلال": "Jalel", "يونس": "Younes", "ديب": "Dib", "جمعة": "Jomaa", "سحنون": "Sahnoun", "ناجي": "Naji",
  "نجيب": "Najib", "ميلاد": "Miled", "عامر": "Amer", "غزيل": "Ghzil", "بليغ": "Baligh", "ذاكر": "Dhaker",
  "زين": "Zine", "الكسندر": "Alexandre", "شريف": "Cherif", "أكرم": "Akram", "نجاد": "Nejed", "مصعب": "Mosaab",
  "زيدان": "Zidane", "يلدز": "Yildiz", "يازجي": "Yazici", "نيازي": "Niazi", "قصي": "Koussay", "وهب": "Waheb",
  "واهب": "Waheb", "طه": "Taha", "مكرم": "Mokrem", "فوزي": "Faouzi", "يسري": "Yosri", "ظافر": "Dhafer",
  "مالك": "Malek", "أمجد": "Amjed", "عزيز": "Aziz", "عصام": "Issam", "علاء": "Alaa", "بسام": "Bassem",
  "ضياء": "Dhia", "الصحبي": "Sahbi", "حافظ": "Hafedh", "فراس": "Firas", "موسى": "Moussa", "غازي": "Ghazi",
  "شرف": "Charaf", "حلمي": "Helmi", "أسامة": "Oussama", "ربيع": "Rabii", "خليل": "Khalil", "خير": "Khair",
  "باديس": "Badis", "فؤاد": "Fouad", "بلال": "Bilel", "فرات": "Fourat", "وسيم": "Wassim", "جاسر": "Jasser",
  "نادر": "Nader", "رائد": "Raed", "مهند": "Mohannad", "صابر": "Saber", "شهر": "Chahr", "عبدالله": "Abdallah",
  "عبد العالي": "Abdelaali", "منذر": "Mondher", "الأمين": "Lamine", "زكريا": "Zakaria", "أنس": "Anas",
  "عمار": "Ammar", "عباس": "Abbes", "ونيس": "Wannes", "نبيل": "Nabil", "منصور": "Mansour", "مختار": "Mokhtar",
  "المختار": "Mokhtar", "رشيد": "Rachid", "سعيد": "Said", "مبروك": "Mabrouk", "مسعود": "Messaoud",
  // female first names
  "فاطمة": "Fatma", "لطيفة": "Latifa", "عائشة": "Aïcha", "زهرة": "Zohra", "سعاد": "Souad", "حبيبة": "Habiba",
  "خدوجة": "Khadouja", "جميلة": "Jamila", "مريم": "Meriem", "خديجة": "Khadija", "هدى": "Houda", "الهدى": "El Houda",
  "سميرة": "Samira", "ليلى": "Leila", "سعيدة": "Saida", "منانة": "Mannana", "سامية": "Samia", "ايمان": "Imen",
  "إيمان": "Imen", "نعيمة": "Naima", "شلبية": "Chalbia", "رضية": "Radhia", "نورة": "Noura", "زينب": "Zeineb",
  "مفيدة": "Mfida", "لمياء": "Lamia", "لميا": "Lamia", "سهام": "Siham", "ايناس": "Inès", "إيناس": "Inès",
  "سماح": "Samah", "نادية": "Nadia", "رحمة": "Rahma", "نسرين": "Nesrine", "نجاة": "Najet", "وداد": "Widad",
  "ندى": "Nada", "آمنة": "Amna", "أمنة": "Amna", "حذامي": "Hadhami", "هاجر": "Hajer", "شيماء": "Chaima",
  "يسرى": "Yosra", "عبير": "Abir", "فاتن": "Faten", "وئام": "Wiem", "أسماء": "Asma", "سمية": "Soumaya",
  "منية": "Mounia", "حليمة": "Halima", "تركية": "Torkia", "رشيدة": "Rachida", "سنية": "Sonia", "حنان": "Hanen",
  "بسمة": "Basma", "نبيلة": "Nabila", "علية": "Alia", "منى": "Mouna", "دلال": "Dalel", "وفاء": "Wafa",
  "سلمى": "Salma", "كريمة": "Karima", "صباح": "Sabah", "منيرة": "Mounira", "عواطف": "Awatef", "عفاف": "Afef",
  "ألفة": "Olfa", "كوثر": "Kaouther", "سناء": "Sana", "أماني": "Amani", "فرح": "Farah", "ريم": "Rim",
  "أحلام": "Ahlem", "مروى": "Marwa", "نهى": "Noha", "أميمة": "Oumaima", "نورهان": "Nourhene", "جيهان": "Jihene",
  "سيرين": "Syrine", "سالمة": "Salma", "شريفة": "Charifa", "زمردة": "Zmorda", "دليلة": "Dalila", "حياة": "Hayet",
  "عيشوشة": "Aïchoucha", "نجوى": "Najoua", "نجلاء": "Najla", "نبيهة": "Nabiha", "لندة": "Linda", "رغدة": "Raghda",
  "آمينة": "Amina", "أمينة": "Amina", "نجيبة": "Najiba", "زهور": "Zohour", "زهية": "Zahia", "رفيقة": "Rafika",
  "نهلة": "Nahla", "فوزية": "Faouzia", "محبوبة": "Mahbouba", "منجية": "Mongia", "كلثوم": "Kalthoum",
  "خولة": "Khaoula", "شاذلية": "Chadlia", "هديل": "Hadil", "سلسبيل": "Salsabil", "اشراق": "Ichrak",
  "إشراق": "Ichrak", "رنى": "Rana", "ياسمين": "Yasmine", "سارة": "Sarra", "سوسن": "Sawsen", "رانية": "Rania",
  "رانيا": "Rania", "السيدة": "Essayda", "ميساء": "Maissa", "ضحى": "Dhoha", "آسيا": "Assia", "اقبال": "Ikbal",
  "إقبال": "Ikbal", "بثينة": "Bouthaina", "سندس": "Sondes", "غادة": "Ghada", "آية": "Aya", "خلود": "Kholoud",
  "نرجس": "Narjes", "بلقيس": "Belkis", "شهرزاد": "Chahrazed", "شيراز": "Chiraz", "وصال": "Wissal",
  "صفاء": "Safa", "الزهراء": "Ezzahra", "أمل": "Amel", "آمال": "Amel", "نوال": "Naoual", "سوار": "Souar",
  "عزيزة": "Aziza", "سرور": "Srour", "سهير": "Sohir", "تقوى": "Takwa", "ملاك": "Malak", "لجين": "Loujain",
  "سلام": "Salam", "فيروز": "Fairouz", "هندة": "Hinda", "ولاء": "Walaa", "نصاف": "Nsaf", "أميرة": "Amira",
  "رغد": "Raghad", "صبرين": "Sabrine", "أنيسة": "Anissa", "راقية": "Rakia", "هالة": "Hela", "حمدة": "Hamda",
  "وسيلة": "Wassila", "نور الدين": "Noureddine", "للتحيين": "(à mettre à jour)",
};

// Names that only differ by the final ى / ي (lost in the lookup key): decided by gender
const GENDERED = { "يسري": { M: "Yosri", F: "Yosra" } };

const DICT = new Map();
for (const [ar, lat] of Object.entries(RAW)) DICT.set(arabicKey(ar).replace(/ /g, ""), lat);

// Letter-by-letter fallback (no short vowels in Arabic script: approximate, flagged as automatic anyway)
const LETTERS = {
  "ا": "a", "ب": "b", "ت": "t", "ث": "th", "ج": "j", "ح": "h", "خ": "kh", "د": "d", "ذ": "dh", "ر": "r", "ز": "z",
  "س": "s", "ش": "ch", "ص": "s", "ض": "dh", "ط": "t", "ظ": "dh", "ع": "a", "غ": "gh", "ف": "f", "ق": "k", "ك": "k",
  "ل": "l", "م": "m", "ن": "n", "ه": "a", "و": "ou", "ي": "i",
};
function fallback(key) {
  let w = key, prefix = "";
  if (w.startsWith("ال") && w.length > 3) { prefix = "El "; w = w.slice(2); }
  let out = "";
  for (let i = 0; i < w.length; i++) {
    const c = w[i];
    if (c === "ه" && i < w.length - 1) out += "h";
    else if (c === "ي" && i === 0) out += "y";
    else if (c === "و" && i === 0) out += "w";
    else out += LETTERS[c] ?? (/[a-z0-9]/i.test(c) ? c : "");
  }
  out = out.replace(/(.)\1{2,}/g, "$1$1");
  return out ? prefix + out[0].toUpperCase() + out.slice(1) : "";
}

const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Transliterate a (possibly compound) Arabic name. Returns "" for empty input. */
export function transliterate(name, gender) {
  const clean = arabicKey(name).replace(/[()]/g, " ").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (!/[؀-ۿ]/.test(clean)) return cleanArabic(name);          // already Latin
  const g = GENDERED[clean];
  if (g && g[gender]) return g[gender];
  const whole = DICT.get(clean.replace(/ /g, ""));
  if (whole) return whole;
  const tokens = clean.split(" ");
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const pair = i + 1 < tokens.length ? DICT.get(tokens[i] + tokens[i + 1]) : null;
    if (pair) { out.push(pair); i++; continue; }
    const t = tokens[i];
    if (t === "الدين" && out.length) { out[out.length - 1] += "eddine"; continue; }
    if (DICT.has(t)) { out.push(DICT.get(t)); continue; }
    // glued "Xالدين" (e.g. نورالدين) or "عبدX"
    if (t.endsWith("الدين") && t.length > 5) { out.push(cap((DICT.get(t.slice(0, -5)) || fallback(t.slice(0, -5))) + "eddine")); continue; }
    if (t.startsWith("عبد") && t.length > 4) {
      const rest = DICT.get("ال" + t.slice(3)) || DICT.get(t.slice(3));
      if (rest) { out.push("Abdel" + rest.replace(/^El /, "").toLowerCase()); continue; }
    }
    out.push(fallback(t));
  }
  return out.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

/** V0.8.56: true when the whole name, or each of its words, is in the dictionary (no letter-by-letter guess) */
export function fromDictionary(name) {
  const clean = arabicKey(name).replace(/[()]/g, " ").replace(/\s+/g, " ").trim();
  if (!clean || !/[؀-ۿ]/.test(clean)) return false;
  if (GENDERED[clean] || DICT.has(clean.replace(/ /g, ""))) return true;
  const tokens = clean.split(" ");
  for (let i = 0; i < tokens.length; i++) {
    if (i + 1 < tokens.length && DICT.has(tokens[i] + tokens[i + 1])) { i++; continue; }
    if (tokens[i] === "الدين" && i > 0) continue;
    if (!DICT.has(tokens[i])) return false;
  }
  return true;
}

/** V0.8.56: Latin → Arabic pairs of the dictionary (« mohamed » → « محمد »), the first Arabic spelling of each Latin
 *  name; key = Latin in lower case, letters only */
export const latinKey = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
export function reverseDictionary() {
  const m = new Map();
  for (const [ar, lat] of Object.entries(RAW)) {
    const k = latinKey(lat);
    if (k && !lat.startsWith("(") && !m.has(k)) m.set(k, cleanArabic(ar));
  }
  for (const g of Object.entries(GENDERED)) for (const lat of Object.values(g[1])) if (!m.has(latinKey(lat))) m.set(latinKey(lat), g[0]);
  return m;
}
