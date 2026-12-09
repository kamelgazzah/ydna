import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { toNodeHandler } from "better-auth/node";
import { config, checkConfig, googleEnabled } from "./config.js";
import { migrateApp } from "./db.js";
import { auth, migrateAuth } from "./auth.js";
import { visits, purgeOldVisits } from "./visits.js";
import { admin } from "./admin.js";
import { migrateSettings } from "./settings.js";
import { VERSION } from "./version.js";
import { requireAdmin } from "./roles.js";
import { migrateTree } from "./tree/schema.js";
import { tree, treeAdmin, importHandler } from "./tree/routes.js";
import { runSeeds } from "./tree/seeds/index.js";
import { migrateSignup, signupPublic, signupUser, signupHandler, signupLimit, purgeRejected } from "./signup.js";
import { requireUser } from "./roles.js";
import { migratePhylo } from "./phylo/schema.js";
import { phylo, phyloAdmin, phyloImportHandler } from "./phylo/routes.js";
import { views, migrateViews, createViewHandler, updateViewHandler } from "./views.js";
import { shares, sharesPublic, sharesAdmin, migrateShares, createShareHandler, commentHandler, commentLimit, purgeOldShareViews } from "./shares.js";
import { proposals, proposalsAdmin, migrateProposals, proposalHandler, proposalLimit } from "./proposals.js";
import { migrateSite } from "./site/schema.js";
import { siteAdmin } from "./site/routes.js";

checkConfig();

const app = express();
app.set("trust proxy", 1);           // HTTPS detection behind Render; the visitor IP comes from client-ip.js
app.disable("x-powered-by");

// Better Auth must be mounted BEFORE express.json()
app.all("/api/auth/{*any}", toNodeHandler(auth));

// Tree import: large body (whole file), admin checked BEFORE the body is read
app.post("/api/admin/tree/import", requireAdmin, express.json({ limit: "8mb" }), importHandler);
// V0.6.3 Y-SNP tree import (extract of the YFull YTree, structure only)
app.post("/api/admin/phylo/import", requireAdmin, express.json({ limit: "8mb" }), phyloImportHandler);

// V0.6.0 public sign-up form: its own body size (lineage in Arabic can exceed 10 kB) and a rate limit per visitor
app.post("/api/signup", signupLimit, express.json({ limit: "64kb" }), signupHandler);
// V0.6.14 shared views: the display state (open branches of a big tree) can exceed 10 kB; signed in first
app.post("/api/shares", requireUser, express.json({ limit: "256kb" }), createShareHandler);
// V0.8.0 saved views: same body size as a shared link
app.post("/api/views", requireUser, express.json({ limit: "256kb" }), createViewHandler);
app.patch("/api/views/:id", requireUser, express.json({ limit: "256kb" }), updateViewHandler);
app.post("/api/public/shares/:id/comments", commentLimit, express.json({ limit: "16kb" }), commentHandler);   // V0.6.14 public, rate-limited
app.post("/api/proposals", proposalLimit, express.json({ limit: "16kb" }), proposalHandler);   // V0.6.17 tree changes proposed (public links too)

app.use(express.json({ limit: "10kb" }));
app.get("/api/health", (_req, res) => res.json({ ok: true, version: VERSION }));
app.get("/api/config", (_req, res) => res.json({ google: googleEnabled(), version: VERSION }));
app.use("/api", visits);
app.use("/api", signupPublic);                                  // GET /api/signup/families (public)
app.use("/api/me", requireUser); app.use("/api/notifications", requireUser);
app.use("/api", signupUser);                                    // "Mon espace", notifications (signed in)
app.use("/api", treeAdmin);
app.use("/api", phyloAdmin);
app.use("/api", siteAdmin);                                    // V0.7.0 /api/admin/site/* (Administration → Site public)
app.use("/api", admin);
app.use("/api", tree);
app.use("/api", sharesPublic);                                  // V0.6.14 /api/public/shares/* (no account; public links only)
app.use("/api", sharesAdmin);                                   // V0.6.14 /api/admin/shares/* (Administration → Partages)
app.use("/api", shares);                                        // V0.6.14 /api/shares/* (signed in)
app.use("/api", views);                                         // V0.8.0 /api/views/* (signed in, own views only)
app.use("/api", proposalsAdmin);                                // V0.6.17 /api/admin/proposals (Administration → Propositions)
app.use("/api", proposals);                                     // V0.6.17 /api/me/proposals (Mon espace)
app.use("/api", phylo);                                         // /api/me/modules, /api/phylo/* (signed in)
app.use("/api", (_req, res) => res.status(404).json({ error: "not found" }));

// React app (built by Vite into /dist)
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");
app.use(express.static(dist, { index: false, maxAge: "1h" }));
app.get("/{*any}", (_req, res) => res.sendFile(path.join(dist, "index.html")));

// Errors: never leak internals
app.use((err, _req, res, _next) => {
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;  // e.g. 400 bad JSON, 413 too large
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? "server error" : "bad request" });
});

await migrateAuth();
await migrateApp();
await migrateSettings();
await migrateTree();
await runSeeds();                     // one-time data imports (guarded: never inserted twice)
await migrateSignup();
await migratePhylo();
await migrateShares();
await migrateViews();
await migrateProposals();
await migrateSite();
await purgeRejected().catch(console.error);
setInterval(() => purgeRejected().catch(console.error), 24 * 3600 * 1000);
await purgeOldVisits();
setInterval(() => purgeOldVisits().catch(console.error), 24 * 3600 * 1000);
await purgeOldShareViews().catch(console.error);                // V0.6.14: consultation log of shared links, same retention
setInterval(() => purgeOldShareViews().catch(console.error), 24 * 3600 * 1000);

app.listen(config.port, () => console.log(`ydna V${VERSION} listening on :${config.port}`));
