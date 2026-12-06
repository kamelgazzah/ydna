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

