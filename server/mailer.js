import nodemailer from "nodemailer";
import { getSmtpConfig } from "./settings.js";

// Single entry point for every automatic e-mail of the platform (confirmation, password reset, notifications…).
// The SMTP account is configured by the admin (Administration → SMTP).

function transportFrom(c) {
  return nodemailer.createTransport({
    host: c.host,
    port: c.port,
    secure: c.security === "ssl",                 // 465
    requireTLS: c.security === "starttls",        // 587
    auth: { user: c.user, pass: c.password },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
    logger: false, debug: false,                  // never log credentials or message content
  });
}

export async function sendMail({ to, subject, text, html }) {
  const c = await getSmtpConfig();
  if (!c) throw Object.assign(new Error("SMTP non configuré"), { code: "ENOTCONFIGURED" });
  const t = transportFrom(c);
  try {
    return await t.sendMail({ from: { name: c.fromName || "YDNA", address: c.fromEmail }, to, subject, text, html });
  } finally {
    t.close();
  }
}

/** Human-readable error without any secret (nodemailer never includes the password). */
export function describeMailError(e) {
  const hints = {
    EAUTH: "Authentification refusée : vérifiez l’identifiant et le mot de passe d’application Gmail.",
    ETIMEDOUT: "Délai dépassé : le serveur SMTP est injoignable (port bloqué par l’hébergeur ?).",
    ECONNECTION: "Connexion impossible au serveur SMTP (serveur, port ou chiffrement incorrect, ou port bloqué par l’hébergeur).",
    ESOCKET: "Erreur réseau ou TLS : vérifiez le port et le type de chiffrement.",
    EDNS: "Serveur SMTP introuvable (nom d’hôte incorrect).",
    ENOTCONFIGURED: "SMTP non configuré.",
  };
  const detail = String(e?.response || e?.message || "").slice(0, 300);
  return { code: e?.code || "ERROR", message: hints[e?.code] || "Échec de l’envoi.", detail };
}
