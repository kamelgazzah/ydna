import crypto from "node:crypto";
import { pool } from "./db.js";
import { config } from "./config.js";

// Platform settings stored in the database (table app_settings).
// Secrets are encrypted with AES-256-GCM and are never sent back to the browser or written to logs.

const KEY = crypto.scryptSync(config.settingsKey || config.authSecret || "", "ydna-settings-v1", 32);

export function encrypt(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", KEY, iv);
  const data = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), data.toString("base64")].join(":");
}

export function decrypt(box) {
  const [v, iv, tag, data] = String(box || "").split(":");
  if (v !== "v1") throw new Error("unknown secret format");
  const decipher = crypto.createDecipheriv("aes-256-gcm", KEY, Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

export async function migrateSettings() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key        TEXT PRIMARY KEY,
      value      JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_by TEXT
    );
  `);
  // V0.3: SMTP replaced by the Gmail API (Render blocks outbound SMTP)
  await pool.query("DELETE FROM app_settings WHERE key = 'smtp'");
  // V0.8.34 — what happened to each e-mail: transport, success or error code. Neither the content nor the address
  // (only its domain) is kept; rows older than 90 days are removed.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS mail_log (
      id         SERIAL PRIMARY KEY,
      at         TIMESTAMPTZ NOT NULL DEFAULT now(),
      transport  TEXT NOT NULL,
      ok         BOOLEAN NOT NULL,
      code       TEXT,
      detail     TEXT,
      to_domain  TEXT,
      fallback   BOOLEAN NOT NULL DEFAULT false
    );
    CREATE INDEX IF NOT EXISTS mail_log_at ON mail_log (at DESC);
    DELETE FROM mail_log WHERE at < now() - interval '90 days';
  `);
}

async function getSetting(key) {
  const r = await pool.query("SELECT value, updated_at, updated_by FROM app_settings WHERE key = $1", [key]);
  return r.rows[0] || null;
}

async function setSetting(key, value, by) {
  await pool.query(
    `INSERT INTO app_settings (key, value, updated_at, updated_by) VALUES ($1, $2, now(), $3)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now(), updated_by = EXCLUDED.updated_by`,
    [key, value, by]
  );
}

// ---- E-mail sending through the Gmail API (HTTPS + OAuth 2) ----
// Stored under key "gmail": { fromName, clientId, clientSecretEnc, refreshTokenEnc, email, connectedAt }
// Secrets (client secret, refresh token) are encrypted and never leave the server.

/** Internal use only (gmail.js): decrypted secrets. */
export async function getGmailConfig() {
  const row = await getSetting("gmail");
  if (!row) return null;
  const v = row.value;
  return {
    fromName: v.fromName || "YDNA",
    clientId: v.clientId || "",
    clientSecret: v.clientSecretEnc ? decrypt(v.clientSecretEnc) : "",
    refreshToken: v.refreshTokenEnc ? decrypt(v.refreshTokenEnc) : "",
    email: v.email || "",
  };
}

/** Safe for the browser. */
export async function getGmailPublic() {
  const row = await getSetting("gmail");
  const v = row?.value || {};
  return {
    fromName: v.fromName || "YDNA",
    clientId: v.clientId || "",
    hasClientSecret: Boolean(v.clientSecretEnc),
    connected: Boolean(v.refreshTokenEnc),
    email: v.email || "",
    connectedAt: v.connectedAt || null,
    updatedAt: row?.updated_at || null,
    updatedBy: row?.updated_by || null,
  };
}

export async function saveGmailClient(input, by) {
  const errors = [];
  const fromName = String(input.fromName || "").trim().slice(0, 100) || "YDNA";
  const clientId = String(input.clientId || "").trim();
  const newSecret = String(input.clientSecret || "").trim();
  if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId)) errors.push("ID client OAuth invalide (se termine par .apps.googleusercontent.com)");
  const current = (await getSetting("gmail"))?.value || {};
  const clientSecretEnc = newSecret ? encrypt(newSecret) : current.clientSecretEnc;
  if (!clientSecretEnc) errors.push("Secret client OAuth requis");
  if (errors.length) return { errors };
  // A different OAuth client invalidates the previous authorization
  const sameClient = current.clientId === clientId && !newSecret;
  await setSetting("gmail", {
    fromName, clientId, clientSecretEnc,
    ...(sameClient ? { refreshTokenEnc: current.refreshTokenEnc, email: current.email, connectedAt: current.connectedAt } : {}),
  }, by);
  return { ok: true };
}

export async function saveGmailAuthorization({ refreshToken, email }, by) {
  const current = (await getSetting("gmail"))?.value || {};
  await setSetting("gmail", { ...current, refreshTokenEnc: encrypt(refreshToken), email, connectedAt: new Date().toISOString() }, by);
}

export async function clearGmailAuthorization(by) {
  const current = (await getSetting("gmail"))?.value;
  if (!current) return;
  const { refreshTokenEnc, email, connectedAt, ...rest } = current;
  await setSetting("gmail", rest, by);
}


// ---- V0.8.34 — choice of the e-mail transport ----
// Stored under key "mail": { primary, fallback, fromName, fromEmail, replyTo, brevoKeyEnc, smtp: { host, port, secure, user, passEnc } }
// primary / fallback: "gas" | "brevo" | "gmail" | "smtp" | "" (none). Gmail keeps its own key "gmail" (OAuth, see above).
// V0.8.35 "gas": a Google Apps Script web app of the admin's Google account sends through Gmail (MailApp); SmartDNA
// calls it over HTTPS with a secret generated here: { gasUrl, gasSecretEnc }.
// No "mail" row yet: Gmail is the primary transport when it is connected (behaviour of the earlier versions).
export const TRANSPORTS = ["gas", "brevo", "gmail", "smtp"];
// the address of a deployed Apps Script web app; any http(s) address only for local tests (MAIL_RELAY_ALLOW_ANY=1, never on Render)
const GAS_URL = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]{20,200}\/exec$/;
const gasUrlOk = u => GAS_URL.test(u) || (process.env.MAIL_RELAY_ALLOW_ANY === "1" && !process.env.RENDER && /^https?:\/\/[\w.:-]+\/[\w\/.-]*$/.test(u));
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

/** Internal use only (mailer.js): decrypted secrets. */
export async function getMailSettings() {
  const v = (await getSetting("mail"))?.value || null;
  const gmail = await getGmailConfig().catch(() => null);
  const s = v || { primary: gmail?.refreshToken ? "gmail" : "", fallback: "" };
  return {
    primary: s.primary || "", fallback: s.fallback || "",
    fromName: s.fromName || gmail?.fromName || "SmartDNA", fromEmail: s.fromEmail || "", replyTo: s.replyTo || "",
    brevoKey: s.brevoKeyEnc ? decrypt(s.brevoKeyEnc) : "",
    gas: { url: s.gasUrl || "", secret: s.gasSecretEnc ? decrypt(s.gasSecretEnc) : "" },
    smtp: { host: s.smtp?.host || "", port: Number(s.smtp?.port) || 587, secure: Boolean(s.smtp?.secure), user: s.smtp?.user || "",
            pass: s.smtp?.passEnc ? decrypt(s.smtp.passEnc) : "" },
    gmail,
  };
}

/** Safe for the browser. */
export async function getMailPublic() {
  const row = await getSetting("mail");
  const s = await getMailSettings();
  return {
    primary: s.primary, fallback: s.fallback, fromName: s.fromName, fromEmail: s.fromEmail, replyTo: s.replyTo,
    hasBrevoKey: Boolean(s.brevoKey), brevoKeyEnd: s.brevoKey ? s.brevoKey.slice(-4) : "",
    gas: { url: s.gas.url, hasSecret: Boolean(s.gas.secret) },
    smtp: { host: s.smtp.host, port: s.smtp.port, secure: s.smtp.secure, user: s.smtp.user, hasPass: Boolean(s.smtp.pass) },
    ready: { gas: Boolean(s.gas.url && s.gas.secret), brevo: Boolean(s.brevoKey && s.fromEmail), gmail: Boolean(s.gmail?.refreshToken), smtp: Boolean(s.smtp.host && s.fromEmail) },
    updatedAt: row?.updated_at || null, updatedBy: row?.updated_by || null,
  };
}

export async function saveMailSettings(input, by) {
  const errors = [];
  const cur = (await getSetting("mail"))?.value || {};
  const pick = (k, max = 200) => (input[k] === undefined ? cur[k] || "" : String(input[k] || "").trim().slice(0, max));
  const primary = pick("primary"), fallback = pick("fallback");
  if (primary && !TRANSPORTS.includes(primary)) errors.push("Transport principal inconnu");
  if (fallback && !TRANSPORTS.includes(fallback)) errors.push("Transport de secours inconnu");
  const fromName = pick("fromName", 100) || "SmartDNA", fromEmail = pick("fromEmail").toLowerCase(), replyTo = pick("replyTo").toLowerCase();
  if (fromEmail && !EMAIL.test(fromEmail)) errors.push("Adresse d’expéditeur invalide");
  if (replyTo && !EMAIL.test(replyTo)) errors.push("Adresse de réponse invalide");
  // a secret typed replaces the stored one; empty keeps it; clearBrevoKey / clearSmtpPass remove it
  const key = String(input.brevoKey || "").trim();
  if (key && !/^[\w-]{20,200}$/.test(key)) errors.push("Clé API Brevo invalide (elle commence en général par xkeysib-)");
  const brevoKeyEnc = input.clearBrevoKey ? undefined : key ? encrypt(key) : cur.brevoKeyEnc;
  const si = input.smtp || {}, sc = cur.smtp || {};
  const host = si.host === undefined ? sc.host || "" : String(si.host || "").trim().slice(0, 200);
  if (host && !/^[\w.-]+$/.test(host)) errors.push("Serveur SMTP invalide");
  const port = si.port === undefined ? Number(sc.port) || 587 : Number(si.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) errors.push("Port SMTP invalide");
  const pass = String(si.pass || "");
  const smtp = { host, port, secure: si.secure === undefined ? Boolean(sc.secure) : Boolean(si.secure),
                 user: si.user === undefined ? sc.user || "" : String(si.user || "").trim().slice(0, 200),
                 passEnc: si.clearPass ? undefined : pass ? encrypt(pass) : sc.passEnc };
  const gasUrl = input.gasUrl === undefined ? cur.gasUrl || "" : String(input.gasUrl || "").trim().slice(0, 300);
  if (gasUrl && !gasUrlOk(gasUrl)) errors.push("Adresse du script invalide : elle ressemble à https://script.google.com/macros/s/…/exec");
  if (primary && primary === fallback) errors.push("Le secours doit être un autre transport que le principal");
  if (errors.length) return { errors };
  await setSetting("mail", { ...cur, primary, fallback, fromName, fromEmail, replyTo, brevoKeyEnc, smtp, gasUrl }, by);
  return { ok: true };
}

/** V0.8.35 — a new secret for the Apps Script relay (the script shown to the admin must then be pasted again) */
export async function newGasSecret(by) {
  const cur = (await getSetting("mail"))?.value || {};
  const secret = crypto.randomBytes(32).toString("base64url");
  await setSetting("mail", { ...cur, gasSecretEnc: encrypt(secret) }, by);
  return secret;
}
