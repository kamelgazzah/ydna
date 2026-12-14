import { Router } from "express";
import { readFile } from "node:fs/promises";
import { marked } from "marked";
import { rateLimit } from "express-rate-limit";
import { requireAdmin } from "./roles.js";
import { getGmailPublic, saveGmailClient, clearGmailAuthorization, getMailPublic, saveMailSettings, getMailSettings, newGasSecret } from "./settings.js";
import { gasScript, GAS_DAILY_MAX } from "./gasRelay.js";
import { consentUrl, handleCallback, redirectUri } from "./gmail.js";
import { sendMail, describeMailError, brevoCheck, gasPing, mailLog, mailConfigured, TRANSPORT_NAMES } from "./mailer.js";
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

// ---- E-mail sending: Gmail API over HTTPS (V0.3); V0.8.34 transport chosen (Brevo, Gmail, SMTP) with a fallback ----
const emailState = async () => ({ ...(await getGmailPublic()), redirectUri: redirectUri(), mail: await getMailPublic(),
                                  log: await mailLog(15), ready: await mailConfigured(), onRender: Boolean(process.env.RENDER) });
admin.get("/admin/email", async (_req, res) => res.json(await emailState()));
// a small flag for the banner of the Administration page
admin.get("/admin/email/ready", async (_req, res) => res.json({ ready: await mailConfigured() }));

admin.put("/admin/email", async (req, res) => {
  const r = await saveGmailClient(req.body || {}, req.user.email);
  if (r.errors) return res.status(400).json({ errors: r.errors });
  res.json(await emailState());
});

admin.put("/admin/email/settings", async (req, res) => {
  const r = await saveMailSettings(req.body || {}, req.user.email);
  if (r.errors) return res.status(400).json({ error: r.errors.join(" ; "), errors: r.errors });
  res.json(await emailState());
});

// V0.8.35 Google Apps Script relay: a new secret, the script to paste (secret included), and a ping (nothing is sent)
admin.post("/admin/email/gas/secret", async (req, res) => { await newGasSecret(req.user.email); res.json(await emailState()); });
admin.get("/admin/email/gas/script", async (_req, res) => {
  const s = await getMailSettings();
  if (!s.gas.secret) return res.status(400).json({ error: "Générez d’abord le secret" });
  res.set("Cache-Control", "no-store").json({ script: gasScript(s.gas.secret), dailyMax: GAS_DAILY_MAX });
});
const pingLimit = rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false, keyGenerator: req => req.user.id });
admin.post("/admin/email/gas/ping", pingLimit, async (_req, res) => {
  try { res.json({ ok: true, ...(await gasPing()) }); }
  catch (e) { res.status(502).json({ ok: false, error: describeMailError(e).message, ...describeMailError(e) }); }
});

// is the Brevo key accepted, and is the sender confirmed? (the key typed, or the stored one; nothing is sent)
const checkLimit = rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false, keyGenerator: req => req.user.id });
admin.post("/admin/email/brevo/check", checkLimit, async (req, res) => {
  const s = await getMailSettings();
  const key = String(req.body?.brevoKey || "").trim() || s.brevoKey;
  const from = String(req.body?.fromEmail || "").trim() || s.fromEmail;
  if (!key) return res.status(400).json({ error: "Collez d’abord la clé API Brevo" });
  try { res.json({ ok: true, ...(await brevoCheck(key, from)) }); }
  catch (e) { res.status(502).json({ ok: false, error: describeMailError(e).message, ...describeMailError(e) }); }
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
  res.json(await emailState());
});

const testLimit = rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false,
                              keyGenerator: req => req.user.id });

admin.post("/admin/email/test", testLimit, async (req, res) => {
  const to = String(req.body?.to || req.user.email).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return res.status(400).json({ error: "Adresse de test invalide" });
  const only = TRANSPORT_NAMES[req.body?.transport] ? req.body.transport : undefined;   // a transport chosen, or the normal order
  try {
    const r = await sendMail({ to, ...testEmail({ by: req.user.email, version: VERSION, appUrl: config.baseUrl, via: only ? TRANSPORT_NAMES[only] : "le transport principal" }) }, { only });
    res.json({ ok: true, to, from: r.from, transport: r.transport, fallback: r.fallback });
  } catch (e) {
    res.status(502).json({ ok: false, error: describeMailError(e).message, ...describeMailError(e) });
  }
});
