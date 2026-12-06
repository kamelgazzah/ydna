import { Router } from "express";
import { readFile } from "node:fs/promises";
import { marked } from "marked";
import { rateLimit } from "express-rate-limit";
import { requireAdmin } from "./roles.js";
import { getSmtpPublic, saveSmtp } from "./settings.js";
import { sendMail, describeMailError } from "./mailer.js";
import { VERSION } from "./version.js";

export const admin = Router();
admin.use("/admin", requireAdmin);            // every /api/admin/* route: admin role, checked server-side

// ---- Roadmap & changelog (Markdown files in docs/, rendered for the admin only) ----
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

// ---- SMTP settings ----
admin.get("/admin/smtp", async (_req, res) => res.json(await getSmtpPublic()));

admin.put("/admin/smtp", async (req, res) => {
  const r = await saveSmtp(req.body || {}, req.user.email);
  if (r.errors) return res.status(400).json({ errors: r.errors });
  res.json(await getSmtpPublic());
});

const testLimit = rateLimit({ windowMs: 60_000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false,
                              keyGenerator: req => req.user.id });

admin.post("/admin/smtp/test", testLimit, async (req, res) => {
  const to = String(req.body?.to || req.user.email).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return res.status(400).json({ error: "Adresse de test invalide" });
  try {
    await sendMail({
      to,
      subject: `YDNA — test SMTP (V${VERSION})`,
      text: `Ce message confirme que la configuration SMTP de YDNA fonctionne.\nEnvoyé le ${new Date().toISOString()} par ${req.user.email}.`,
    });
    res.json({ ok: true, to });
  } catch (e) {
    res.status(502).json({ ok: false, ...describeMailError(e) });
  }
});
