// Central configuration, read from environment variables (see .env.example)
const list = v => (v || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);

export const config = {
  port: Number(process.env.PORT) || 3000,
  databaseUrl: process.env.DATABASE_URL,
  authSecret: process.env.BETTER_AUTH_SECRET,
  baseUrl: process.env.BETTER_AUTH_URL || "http://localhost:3000",
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID || "",
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
  },
  // Only these e-mail addresses may create an account (private site)
  allowedEmails: list(process.env.ALLOWED_EMAILS),
  // Origins allowed to POST visits (the static GitHub Pages site)
  corsOrigins: list(process.env.CORS_ORIGINS),
  visitRetentionDays: Number(process.env.VISIT_RETENTION_DAYS) || 365,
  isProd: process.env.NODE_ENV === "production",
};

export function checkConfig() {
  const missing = [];
  if (!config.databaseUrl) missing.push("DATABASE_URL");
  if (!config.authSecret) missing.push("BETTER_AUTH_SECRET");
  if (!config.allowedEmails.length) missing.push("ALLOWED_EMAILS");
  if (missing.length) {
    console.error(`Missing environment variables: ${missing.join(", ")} (see .env.example)`);
    process.exit(1);
  }
}

export const googleEnabled = () => Boolean(config.google.clientId && config.google.clientSecret);
export const isAllowed = email => config.allowedEmails.includes(String(email || "").toLowerCase());
