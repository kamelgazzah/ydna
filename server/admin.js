import { Router } from "express";
import { readFile } from "node:fs/promises";
import { marked } from "marked";
import { rateLimit } from "express-rate-limit";
import { requireAdmin } from "./roles.js";
import { getGmailPublic, saveGmailClient, clearGmailAuthorization } from "./settings.js";
import { consentUrl, handleCallback, redirectUri } from "./gmail.js";
import { sendMail, describeMailError } from "./mailer.js";
import { testEmail } from "./emails.js";
import { config } from "./config.js";
import { VERSION } from "./version.js";
import { users } from "./users.js";
import { system } from "./system.js";
import { signupAdmin } from "./signup.js";

export const admin = Router();
admin.use("/admin", requireAdmin);            // every /api/admin/* route: admin role, checked server-side
admin.use("/admin", users);
admin.use("/admin", signupAdmin);           // V0.6.0 sign-up requests
admin.use(system);                            // DB & app management (read only), routes /admin/system*

// ---- Roadmap, changelog, manual (Markdown files in docs/, rendered for the admin only) ----
const DOCS = { roadmap: "ROADMAP.md", changelog: "CHANGELOG.md", manuel: "MANUEL_ADMIN_TECHNIQUE.md" };

admin.get("/admin/docs/:name", async (req, res) => {
  const file = DOCS[req.params.name];
  if (!file) return res.status(404).json({ error: "not found" });
  const md = await readFile(new URL(`../docs/${file}`, import.meta.url), "utf8");
  res.json({ name: req.params.name, version: VERSION, html: fixLinks(marked.parse(md)) });
});

// Relative links between docs (e.g. "ROADMAP.md", "../render.yaml") point to GitHub; every link opens in a new tab.
const REPO_DOCS = "https://github.com/kamelgazzah/ydna/blob/main/docs/";
function fixLinks(html) {
  return html.replace(/<a href="([^"]+)"/g, (_m, href) => {
    const abs = /^(https?:|mailto:|#)/.test(href) ? href : new URL(href, REPO_DOCS).href;
    return abs.startsWith("#") ? `<a href="${abs}"` : `<a href="${abs}" target="_blank" rel="noopener noreferrer"`;
  });
}

// ---- E-mail sending (Gmail API over HTTPS) ----
admin.get("/admin/email", async (_req, res) => res.json({ ...(await getGmailPublic()), redirectUri: redirectUri() }));

admin.put("/admin/email", async (req, res) => {
  const r = await saveGmailClient(req.body || {}, req.user.email);
  if (r.errors) return res.status(400).json({ errors: r.errors });
  res.json({ ...(await getGmailPublic()), redirectUri: redirectUri() });
});

// Step 1: the admin's browser goes to Google's consent page
admin.get("/admin/email/connect", async (req, res) => {
  try {
    res.redirect(await consentUrl(req.user.id));
  } catch (e) {
    res.redirect(`/admin?email_error=${encodeURIComponent(describeMailError(e).message)}#email`);
  }
});

// Step 2: Google redirects back here with an authorization code
admin.get("/admin/email/callback", async (req, res) => {
  try {
    const { email } = await handleCallback(req.query, req.user);
    res.redirect(`/admin?email_connected=${encodeURIComponent(email)}#email`);
  } catch (e) {
    res.redirect(`/admin?email_error=${encodeURIComponent(describeMailError(e).message)}#email`);
  }
});

admin.post("/admin/email/disconnect", async (req, res) => {
  await clearGmailAuthorization(req.user.email);
  res.json({ ...(await getGmailPublic()), redirectUri: redirectUri() });
});

const testLimit = rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false,
                              keyGenerator: req => req.user.id });

admin.post("/admin/email/test", testLimit, async (req, res) => {
  const to = String(req.body?.to || req.user.email).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return res.status(400).json({ error: "Adresse de test invalide" });
  try {
    const r = await sendMail({ to, ...testEmail({ by: req.user.email, version: VERSION, appUrl: config.baseUrl }) });
    res.json({ ok: true, to, from: r.from });
  } catch (e) {
    res.status(502).json({ ok: false, ...describeMailError(e) });
  }
});
