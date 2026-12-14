import nodemailer from "nodemailer";
import { pool } from "./db.js";
import { getMailSettings } from "./settings.js";
import { gmailSendRaw, GmailError } from "./gmail.js";
import { gasCall, RelayError } from "./gasRelay.js";

// Single entry point for every automatic e-mail of the platform (invitation, password reset, notifications…).
// V0.8.34 — the transport is chosen in Administration → E-mail, with an optional fallback:
//  - gas (V0.8.35): a Google Apps Script web app of the admin's Google account, called over HTTPS, sends with Gmail;
//  - brevo: Brevo API over HTTPS (port 443: allowed on Render's free plan, which blocks SMTP);
//  - gmail: Gmail API over HTTPS (OAuth, kept from V0.3);
//  - smtp: any SMTP server, for a later host that allows it (Render's free plan blocks ports 25, 465 and 587).
// nodemailer builds the MIME message for Gmail (streamTransport: it never connects anywhere) and talks SMTP for "smtp".
const composer = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "windows" });

export class MailError extends Error {
  constructor(code, message, detail = "") { super(message); this.code = code; this.detail = String(detail).slice(0, 300); }
}
export const TRANSPORT_NAMES = { gas: "Google (Apps Script)", brevo: "Brevo", gmail: "Gmail", smtp: "SMTP" };

/** Is this transport filled in enough to try it? */
function ready(name, s) {
  if (name === "gas") return Boolean(s.gas.url && s.gas.secret);
  if (name === "brevo") return Boolean(s.brevoKey && s.fromEmail);
  if (name === "gmail") return Boolean(s.gmail?.refreshToken);
  if (name === "smtp") return Boolean(s.smtp.host && s.fromEmail);
  return false;
}
/** At least one chosen transport can send. */
export async function mailConfigured() {
  try { const s = await getMailSettings(); return [s.primary, s.fallback].some(n => n && ready(n, s)); } catch { return false; }
}

// ---- Brevo (https://developers.brevo.com) ----
const brevoUrl = () => (process.env.BREVO_API_URL || "https://api.brevo.com/v3").replace(/\/+$/, "");
async function brevoFetch(path, key, init = {}) {
  let r;
  try {
    r = await fetch(brevoUrl() + path, { ...init, headers: { "api-key": key, accept: "application/json", "content-type": "application/json" },
                                         signal: AbortSignal.timeout(20_000) });
  } catch (e) { throw new MailError("NETWORK", "Brevo injoignable.", e.message); }
  const data = await r.json().catch(() => ({}));
  if (r.ok) return data;
  const msg = String(data.message || "");
  if (r.status === 401 && /\bip\b/i.test(msg)) {
    const ip = (msg.match(/\b\d{1,3}(?:\.\d{1,3}){3}\b/) || [""])[0];
    throw new MailError("IP_BLOCKED", `Brevo refuse l’adresse IP du serveur${ip ? ` (${ip})` : ""} : Brevo → Sécurité → IP autorisées.`, msg);
  }
  if (r.status === 401) throw new MailError("AUTH", "Clé API Brevo refusée : vérifiez-la ou créez-en une nouvelle.", msg);
  if (r.status === 402 || r.status === 429) throw new MailError("QUOTA", "Envoi refusé par Brevo (quota du jour atteint ou compte à compléter).", msg);
  if (/sender/i.test(msg)) throw new MailError("SENDER", "Brevo refuse l’expéditeur : confirmez cette adresse dans Brevo → Expéditeurs.", msg);
  throw new MailError("SEND", "Échec de l’envoi par Brevo.", `${r.status} ${msg}`);
}
async function sendBrevo(s, { to, subject, text, html }) {
  const body = {
    sender: { name: s.fromName, email: s.fromEmail },
    to: (Array.isArray(to) ? to : [to]).map(email => ({ email })),
    subject,
    ...(html ? { htmlContent: html } : { textContent: text || "" }),
    ...(s.replyTo ? { replyTo: { email: s.replyTo } } : {}),
  };
  const d = await brevoFetch("/smtp/email", s.brevoKey, { method: "POST", body: JSON.stringify(body) });
  return { id: d.messageId || "", from: s.fromEmail };
}
/** Administration: is the key accepted, and is the sender address confirmed in Brevo? (nothing is sent) */
export async function brevoCheck(key, fromEmail) {
  const account = await brevoFetch("/account", key);
  let sender;
  try {
    const d = await brevoFetch("/senders", key);
    const list = d.senders || [];
    const x = list.find(y => String(y.email || "").toLowerCase() === String(fromEmail || "").toLowerCase());
    sender = x ? { found: true, active: x.active !== false } : { found: false, active: false, list: list.map(y => y.email).slice(0, 10) };
  } catch (e) { sender = { found: null, error: e.message }; }
  return { account: { email: account.email || "", company: account.companyName || "" }, sender };
}

// ---- Google Apps Script relay (V0.8.35) ----
async function sendGas(s, { to, subject, text, html }) {
  const d = await gasCall(s.gas.url, { secret: s.gas.secret, to: (Array.isArray(to) ? to : [to]).join(","), subject, text, html,
                                       fromName: s.fromName, replyTo: s.replyTo || undefined });
  return { id: "", from: d.from || "" };
}
/** Administration: does the relay answer, with which Google account and how many e-mails are left today? (nothing is sent) */
export async function gasPing() {
  const s = await getMailSettings();
  if (!s.gas.url || !s.gas.secret) throw new MailError("NOT_CONFIGURED", "Générez le secret et collez l’adresse du script d’abord.");
  return gasCall(s.gas.url, { secret: s.gas.secret, action: "ping" });
}

// ---- Gmail (API over HTTPS) ----
async function sendGmail(s, { to, subject, text, html }) {
  const { message } = await composer.sendMail({ from: { name: s.fromName, address: s.gmail.email }, to, subject, text, html,
                                                ...(s.replyTo ? { replyTo: s.replyTo } : {}) });
  return gmailSendRaw(message);
}

// ---- SMTP (for a host that allows it) ----
async function sendSmtp(s, { to, subject, text, html }) {
  const tr = nodemailer.createTransport({ host: s.smtp.host, port: s.smtp.port, secure: s.smtp.secure,
    auth: s.smtp.user ? { user: s.smtp.user, pass: s.smtp.pass } : undefined,
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 20_000 });
  try {
    const r = await tr.sendMail({ from: { name: s.fromName, address: s.fromEmail }, to, subject, text, html, ...(s.replyTo ? { replyTo: s.replyTo } : {}) });
    return { id: r.messageId || "", from: s.fromEmail };
  } catch (e) {
    if (e.responseCode === 535 || e.code === "EAUTH") throw new MailError("AUTH", "Identifiant ou mot de passe SMTP refusé.", e.message);
    if (/ETIMEDOUT|ECONNREFUSED|ENETUNREACH|EHOSTUNREACH|ECONNECTION|ESOCKET|EDNS|Greeting never received/i.test(`${e.code} ${e.message}`))
      throw new MailError("SMTP_BLOCKED", `Serveur SMTP injoignable${process.env.RENDER ? " : Render (offre gratuite) bloque les ports SMTP, utilisez Brevo" : ""}.`, `${e.code || ""} ${e.message}`);
    throw new MailError("SEND", "Échec de l’envoi SMTP.", `${e.responseCode || e.code || ""} ${e.message}`);
  }
}

const SENDERS = { gas: sendGas, brevo: sendBrevo, gmail: sendGmail, smtp: sendSmtp };
const domainOf = to => (Array.isArray(to) ? to : [to]).map(x => String(x).split("@")[1] || "").join(",").slice(0, 200);
async function log(transport, ok, err, to, fallback) {
  try {
    await pool.query(`INSERT INTO mail_log (transport, ok, code, detail, to_domain, fallback) VALUES ($1, $2, $3, $4, $5, $6)`,
                     [transport, ok, err ? describeMailError(err).code : null, err ? describeMailError(err).message : null, domainOf(to), fallback]);
  } catch { /* the log never stops an e-mail */ }
}

/** Sends with the primary transport, then with the fallback if the primary fails. `only` forces one transport (test). */
export async function sendMail(mail, { only } = {}) {
  const s = await getMailSettings();
  const order = only ? [only] : [s.primary, s.fallback].filter((n, i, a) => n && a.indexOf(n) === i);
  const usable = order.filter(n => SENDERS[n] && ready(n, s));
  if (!usable.length) {
    throw new MailError("NOT_CONFIGURED", only ? `${TRANSPORT_NAMES[only] || only} n’est pas configuré : Administration → E-mail.`
                                              : "Envoi d’e-mails non configuré : Administration → E-mail.");
  }
  let last;
  for (const [i, name] of usable.entries()) {
    try {
      const r = await SENDERS[name](s, mail);
      await log(name, true, null, mail.to, i > 0);
      return { ...r, transport: name, fallback: i > 0 };
    } catch (e) {
      last = e;
      await log(name, false, e, mail.to, i > 0);
      if (i < usable.length - 1) console.error(`[mail] ${name} failed (${describeMailError(e).code}), trying ${usable[i + 1]}`);
    }
  }
  throw last;
}

/** The last sends, for Administration → E-mail */
export async function mailLog(limit = 20) {
  return (await pool.query(`SELECT at, transport, ok, code, detail, to_domain AS "toDomain", fallback FROM mail_log ORDER BY id DESC LIMIT $1`, [limit])).rows;
}

/** Human-readable error without any secret. */
export function describeMailError(e) {
  if (e instanceof GmailError || e instanceof MailError || e instanceof RelayError) return { code: e.code, message: e.message, detail: e.detail };
  return { code: "ERROR", message: "Échec de l’envoi.", detail: String(e?.message || "").slice(0, 300) };
}
