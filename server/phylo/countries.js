// V0.8.7 — a country typed in an imported file (code « TN » or name in French, English or Arabic) → ISO 3166-1 alpha-2
const CODES = ("AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ " +
  "CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR " +
  "GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP " +
  "KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ " +
  "NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW " +
  "SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ " +
  "UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW").split(" ");
const strip = s => String(s ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
let names = null;
export function countryCode(raw) {
  const s = String(raw ?? "").trim();
  if (/^[A-Za-z]{2}$/.test(s) && CODES.includes(s.toUpperCase())) return s.toUpperCase();
  if (!names) {
    names = new Map();
    for (const loc of ["en", "fr", "ar"]) {
      const dn = new Intl.DisplayNames([loc], { type: "region" });
      for (const c of CODES) { try { names.set(strip(dn.of(c)), c); } catch { /* unknown to this runtime */ } }
    }
    for (const [k, c] of [["tunisie", "TN"], ["tunisia", "TN"], ["usa", "US"], ["unitedstates", "US"], ["uk", "GB"], ["england", "GB"], ["angleterre", "GB"], ["تونس", "TN"]]) names.set(k, c);
  }
  return names.get(strip(s)) || null;
}
