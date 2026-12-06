import nodemailer from "nodemailer";
import { getGmailConfig } from "./settings.js";
import { gmailSendRaw, GmailError } from "./gmail.js";

// Single entry point for every automatic e-mail of the platform (invitation, password reset, notifications…).
// Transport: Gmail API over HTTPS (configured by the admin in Administration → E-mail).
// nodemailer is only used to build a correct MIME message (UTF-8 headers, text + HTML); it never connects anywhere.
const composer = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "windows" });

export async function sendMail({ to, subject, text, html }) {
  const c = await getGmailConfig();
  if (!c?.refreshToken) throw new GmailError("NOT_CONNECTED", "Envoi d’e-mails non configuré : Administration → E-mail.");
  const { message } = await composer.sendMail({ from: { name: c.fromName, address: c.email }, to, subject, text, html });
  return gmailSendRaw(message);
}

/** Human-readable error without any secret. */
export function describeMailError(e) {
  if (e instanceof GmailError) return { code: e.code, message: e.message, detail: e.detail };
  return { code: "ERROR", message: "Échec de l’envoi.", detail: String(e?.message || "").slice(0, 300) };
}
