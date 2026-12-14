// V0.8.35 — e-mails sent through a Google Apps Script web app of the admin's own Google account.
// SmartDNA (on Render, where SMTP is blocked) posts the e-mail over HTTPS with a secret; the script checks the secret,
// a daily cap and the size, then sends with MailApp from that Google account (Gmail quota: about 100 recipients a day).
// The script below is shown to the admin (Administration → E-mail) with the secret filled in, to paste on script.google.com.

export const GAS_SCRIPT_VERSION = 1;
export const GAS_DAILY_MAX = 90;      // below Google's quota for a free account, so that Google never blocks the account

/** The Apps Script source, secret included (admin only, never logged) */
export function gasScript(secret) {
  return `// SmartDNA — relais d'envoi d'e-mails (version ${GAS_SCRIPT_VERSION}).
// Ce script contient un secret : ne le partagez pas. Collez-le dans un projet Apps Script de votre compte Google,
// puis Déployer → Nouveau déploiement → Application Web (Exécuter en tant que : moi ; Accès : tout le monde).
const SECRET = "${secret}";
const DAILY_MAX = ${GAS_DAILY_MAX};          // e-mails par jour au plus (le quota Google d'un compte gratuit est d'environ 100)
const MAX_TO = 5;              // destinataires par e-mail au plus

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (x) { return out_({ ok: false, code: "BAD_REQUEST" }); }
  if (!d || d.secret !== SECRET) return out_({ ok: false, code: "AUTH" });
  if (d.action === "ping") {
    return out_({ ok: true, version: ${GAS_SCRIPT_VERSION}, email: Session.getEffectiveUser().getEmail(),
                  googleQuota: MailApp.getRemainingDailyQuota(), sentToday: count_(0), max: DAILY_MAX });
  }
  const to = String(d.to || "").split(",").map(function (s) { return s.trim(); }).filter(String);
  if (!to.length || to.length > MAX_TO || to.some(function (a) { return !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(a); })) return out_({ ok: false, code: "BAD_TO" });
  const subject = String(d.subject || ""), text = String(d.text || ""), html = String(d.html || "");
  if (!subject || subject.length > 250 || text.length + html.length > 200000) return out_({ ok: false, code: "TOO_BIG" });
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    if (count_(0) + to.length > DAILY_MAX) return out_({ ok: false, code: "QUOTA" });
    const options = { name: String(d.fromName || "SmartDNA").slice(0, 100) };
    if (html) options.htmlBody = html;
    if (d.replyTo) options.replyTo = String(d.replyTo);
    MailApp.sendEmail(to.join(","), subject, text || " ", options);
    count_(to.length);
    return out_({ ok: true, from: Session.getEffectiveUser().getEmail() });
  } catch (x) {
    return out_({ ok: false, code: /quota|limit|too many/i.test(String(x)) ? "QUOTA" : "SEND", detail: String(x).slice(0, 300) });
  } finally {
    lock.releaseLock();
  }
}

// e-mails sent today (UTC), kept in the script's properties; the counters of the other days are removed
function count_(add) {
  const p = PropertiesService.getScriptProperties();
  const key = "sent_" + Utilities.formatDate(new Date(), "Etc/UTC", "yyyy-MM-dd");
  let n = Number(p.getProperty(key) || 0);
  if (add) {
    n += add;
    p.setProperty(key, String(n));
    p.getKeys().forEach(function (k) { if (k.indexOf("sent_") === 0 && k !== key) p.deleteProperty(k); });
  }
  return n;
}

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// Exécutez cette fonction une fois depuis l'éditeur (▶ Exécuter) pour donner l'autorisation d'envoyer des e-mails.
function autoriser() { MailApp.getRemainingDailyQuota(); Logger.log("Autorisation accordée pour " + Session.getEffectiveUser().getEmail()); }
`;
}

export class RelayError extends Error {
  constructor(code, message, detail = "") { super(message); this.code = code; this.detail = String(detail).slice(0, 300); }
}
const MESSAGES = {
  AUTH: "Le relais Google refuse le secret : collez à nouveau le script affiché ici (le secret a peut-être changé), puis redéployez.",
  QUOTA: "Quota d’envoi du relais Google atteint pour aujourd’hui.",
  BAD_TO: "Adresse de destinataire refusée par le relais Google.",
  TOO_BIG: "Message refusé par le relais Google (sujet vide ou message trop long).",
  BAD_REQUEST: "Requête refusée par le relais Google.",
  SEND: "Échec de l’envoi par le relais Google (Gmail).",
};

/** POST to the web app; Apps Script answers with a redirection to the result (followed by fetch as a GET) */
export async function gasCall(url, payload) {
  let r;
  try { r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload), redirect: "follow", signal: AbortSignal.timeout(30_000) }); }
  catch (e) { throw new RelayError("NETWORK", "Relais Google injoignable.", e.message); }
  const text = await r.text();
  let d;
  try { d = JSON.parse(text); } catch {
    if (r.status === 404) throw new RelayError("NOT_FOUND", "Adresse du script introuvable : copiez l’adresse « Application Web » du déploiement (elle finit par /exec).", `${r.status}`);
    throw new RelayError("NOT_JSON", "Le relais Google ne répond pas comme prévu : vérifiez le déploiement (Application Web, Exécuter en tant que : moi, Accès : tout le monde) et l’autorisation.", `${r.status} ${text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 200)}`);
  }
  if (!d.ok) throw new RelayError(d.code === "AUTH" || MESSAGES[d.code] ? d.code : "SEND", MESSAGES[d.code] || MESSAGES.SEND, d.detail || "");
  return d;
}
