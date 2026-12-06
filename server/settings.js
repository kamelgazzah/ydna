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

// ---- SMTP ----
export const SMTP_DEFAULTS = {               // Gmail preset
  fromEmail: "", fromName: "YDNA", host: "smtp.gmail.com", port: 465, security: "ssl", user: "",
};
const SECURITY = ["ssl", "starttls", "none"];

/** Internal use only (mailer): includes the decrypted password. */
export async function getSmtpConfig() {
  const row = await getSetting("smtp");
  if (!row) return null;
  const { passwordEnc, ...rest } = row.value;
  return { ...SMTP_DEFAULTS, ...rest, password: passwordEnc ? decrypt(passwordEnc) : "" };
}

/** Safe for the browser: the password is replaced by a boolean. */
export async function getSmtpPublic() {
  const row = await getSetting("smtp");
  if (!row) return { ...SMTP_DEFAULTS, hasPassword: false, configured: false };
  const { passwordEnc, ...rest } = row.value;
  return { ...SMTP_DEFAULTS, ...rest, hasPassword: Boolean(passwordEnc), configured: true,
           updatedAt: row.updated_at, updatedBy: row.updated_by };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function saveSmtp(input, by) {
  const errors = [];
  const v = {
    fromEmail: String(input.fromEmail || "").trim().slice(0, 200),
    fromName: String(input.fromName || "").trim().slice(0, 100),
    host: String(input.host || "").trim().slice(0, 200),
    port: Number(input.port),
    security: String(input.security || ""),
    user: String(input.user || "").trim().slice(0, 200),
  };
  if (!EMAIL.test(v.fromEmail)) errors.push("Adresse d’expédition invalide");
  if (!/^[a-z0-9.-]+$/i.test(v.host)) errors.push("Serveur SMTP invalide");
  if (!Number.isInteger(v.port) || v.port < 1 || v.port > 65535) errors.push("Port invalide");
  if (!SECURITY.includes(v.security)) errors.push("Chiffrement invalide");
  if (!v.user) errors.push("Identifiant requis");
  if (errors.length) return { errors };

  const current = await getSetting("smtp");
  // Password: write-only. Empty field = keep the stored one. Gmail app passwords are shown with spaces.
  const newPassword = String(input.password || "").replace(/\s+/g, "");
  const passwordEnc = newPassword ? encrypt(newPassword) : current?.value?.passwordEnc;
  if (!passwordEnc) return { errors: ["Mot de passe d’application requis"] };

  await setSetting("smtp", { ...v, passwordEnc }, by);
  return { ok: true };
}
