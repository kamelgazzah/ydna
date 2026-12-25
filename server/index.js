import { migratePredict, predictAdmin } from "./phylo/predict.js";
import { migratePredictEval, predictEval } from "./phylo/predictEval.js";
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
import { personsImportHandler } from "./tree/personsImport.js";
import { kinship } from "./tree/kinship.js";
import { runSeeds } from "./tree/seeds/index.js";
import { migrateSignup, signupPublic, signupUser, signupHandler, signupLimit, purgeRejected } from "./signup.js";
import { requireUser } from "./roles.js";
import { migratePhylo } from "./phylo/schema.js";
import { members, migrateMembers } from "./phylo/members.js";
import { str, migrateStr, migrateStrJobs, strPreviewHandler, strImportHandler } from "./phylo/str.js";
import { haplos, migrateHaplos } from "./phylo/haplotypes.js";
import { subgroups } from "./phylo/subgroups.js";
import { predictKits, migratePredictKits } from "./phylo/predictKits.js";
import { yfullFull, yfullCheckHandler, migrateYfullFull } from "./phylo/yfullFull.js";
import { ftdnaScan, migrateFtdnaScan } from "./phylo/ftdnaScan.js";
import { ftdnaTree, migrateFtdnaTree } from "./phylo/ftdnaTree.js";
import { ftdnastat, migrateFtdnastat, ftdnastatUploadHandler } from "./phylo/ftdnastat.js";
import { positions, migratePositions } from "./phylo/position.js";
import { phylo, phyloAdmin, phyloImportHandler } from "./phylo/routes.js";
import { views, migrateViews, createViewHandler, updateViewHandler } from "./views.js";
import { shares, sharesPublic, sharesAdmin, migrateShares, createShareHandler, commentHandler, commentLimit, purgeOldShareViews } from "./shares.js";
import { proposals, proposalsAdmin, migrateProposals, proposalHandler, proposalLimit } from "./proposals.js";
import { migrateSite } from "./site/schema.js";
import { siteAdmin } from "./site/routes.js";
import { social, socialAdmin } from "./site/social.js";
import { inquiryPublic, inquiryAdmin, purgeInquiries } from "./site/inquiry.js";
import { library, libraryAdmin, migrateLibrary } from "./library.js";
import { articles, articlesAdmin, migrateArticles } from "./articles.js";
import { stories, migrateStories, createStoryHandler, updateStoryHandler, uploadFileHandler, MAX_FILE } from "./stories.js";
import { servePage } from "./og.js";
import { charts, chartsAdmin, chartBody } from "./site/charts.js";
import { population, migratePopulation } from "./population.js";
import { popSynth, migrateSynth } from "./popsynth.js";
import { popViews, migratePopViews } from "./popviews.js";
import { surnames, migrateSurnames } from "./surnames.js";
import { backup, migrateBackup } from "./backup.js";
import { rescue, degradedGate, healthPayload, startDatabase, dbState } from "./rescue.js";

checkConfig();

const app = express();
app.set("trust proxy", 1);           // HTTPS detection behind Render; the visitor IP comes from client-ip.js
app.disable("x-powered-by");

// V0.8.97 rescue mode: without database, /api/* answers 503 (health, config and the rescue sign-in stay open)
app.get("/api/health", (_req, res) => res.json(healthPayload()));
app.use("/api", rescue);
app.use(degradedGate);

// Better Auth must be mounted BEFORE express.json()
app.all("/api/auth/{*any}", toNodeHandler(auth));

// Tree import: large body (whole file), admin checked BEFORE the body is read
app.post("/api/admin/tree/import", requireAdmin, express.json({ limit: "8mb" }), importHandler);
app.post("/api/admin/tree/persons-import", requireAdmin, express.json({ limit: "6mb" }), personsImportHandler);   // V0.8.40 lists of persons
// V0.6.3 Y-SNP tree import (extract of the YFull YTree, structure only)
app.post("/api/admin/phylo/import", requireAdmin, express.json({ limit: "8mb" }), phyloImportHandler);
app.post("/api/admin/phylo/yfull-full/check", requireAdmin, express.json({ limit: "40mb" }), yfullCheckHandler);
app.post("/api/admin/phylo/ftdnastat/upload", requireAdmin, express.raw({ type: () => true, limit: "64mb" }), ftdnastatUploadHandler);   // V0.9.1 ftdnastat files   // V0.8.135 the whole YFull tree (file ≈ 16 MB)

// V0.6.0 public sign-up form: its own body size (lineage in Arabic can exceed 10 kB) and a rate limit per visitor
app.post("/api/signup", signupLimit, express.json({ limit: "64kb" }), signupHandler);
// V0.6.14 shared views: the display state (open branches of a big tree) can exceed 10 kB; signed in first
app.post("/api/shares", requireUser, express.json({ limit: "256kb" }), createShareHandler);
// V0.8.0 saved views: same body size as a shared link
app.post("/api/views", requireUser, express.json({ limit: "256kb" }), createViewHandler);
app.patch("/api/views/:id", requireUser, express.json({ limit: "256kb" }), updateViewHandler);
app.post("/api/public/shares/:id/comments", commentLimit, express.json({ limit: "16kb" }), commentHandler);   // V0.6.14 public, rate-limited
app.post("/api/proposals", proposalLimit, express.json({ limit: "16kb" }), proposalHandler);   // V0.6.17 tree changes proposed (public links too)

// V0.8.3 stories: long texts (1 MB), signed-in check inside the handlers
app.post("/api/stories", requireUser, express.json({ limit: "1mb" }), createStoryHandler);
app.patch("/api/stories/:id", requireUser, express.json({ limit: "1mb" }), updateStoryHandler);
app.post("/api/stories/suggest", requireUser, express.json({ limit: "1mb" }), (req, _res, next) => next());
// V0.8.4 files of a story (original document, images): raw bytes, 5 MB
app.post("/api/library/files", requireUser, express.raw({ type: () => true, limit: MAX_FILE }), uploadFileHandler);
// V0.8.7 STR import: a whole file of kits (10 MB since V0.8.111; JSON-escaped: 16 MB), editors of the tree checked inside
app.post("/api/phylo/trees/:slug/str/preview", requireUser, express.json({ limit: "16mb" }), strPreviewHandler);
app.post("/api/phylo/trees/:slug/str/import", requireUser, express.json({ limit: "16mb" }), strImportHandler);
// V0.8.56 population list: packets of 2000 rows, admin checked BEFORE the body is read
app.post("/api/admin/pop/batches/:id/rows", requireAdmin, express.json({ limit: "4mb" }), (_req, _res, next) => next());
app.post("/api/admin/pop/synth/lots/:id/rows", requireAdmin, express.json({ limit: "4mb" }), (_req, _res, next) => next());   // V0.8.90 synthesis: packets of 5000 lines
app.post(["/api/admin/pop/synth/fix", "/api/admin/pop/synth/clan"], requireAdmin, express.json({ limit: "1mb" }), (_req, _res, next) => next());
app.post("/api/admin/phylo/ftdna/files", requireAdmin, express.json({ limit: "16mb" }), (_req, _res, next) => next());   // V0.8.140 FTDNA branch files sent (packets ≤ 6 MB)
app.post(["/api/admin/backup/preview", "/api/admin/backup/restore"], requireAdmin, express.json({ limit: "40mb" }), (_req, _res, next) => next());   // V0.8.96 tree backups
app.use("/api/admin/pop/views", requireAdmin, express.json({ limit: "128kb" }));   // V0.8.91 a view keeps the introduction texts of a chart
app.use("/api/admin/library/articles", express.json({ limit: "64kb" }));   // V0.8.5 summaries of a few thousand characters
// V0.8.74 published charts: the preview image (≤ 1.5 MB) comes with the publication, admin checked BEFORE the body is read
app.post("/api/admin/pop/charts", requireAdmin, chartBody);
app.post("/api/admin/pop/charts/:id", requireAdmin, chartBody);
app.use("/api/admin/surnames", requireAdmin, express.json({ limit: "256kb" }));   // V0.9.5 a card of a family name (texts in 3 languages)
app.use(express.json({ limit: "10kb" }));
app.get("/api/config", (_req, res) => res.json({ google: googleEnabled(), version: VERSION, db: dbState.status }));
app.use("/api", visits);
app.use("/api", social);                                       // V0.8.19 public: comments and reactions of the public site
app.use("/api", charts);                                       // V0.8.74 public: /api/charts/:id, /api/charts/:id/image
app.use("/api", inquiryPublic);                                // V0.8.37 public: messages of the site, FAQ, searches without result
app.use("/api", signupPublic);                                  // GET /api/signup/families (public)
app.use("/api/me", requireUser); app.use("/api/notifications", requireUser);
app.use("/api", signupUser);                                    // "Mon espace", notifications (signed in)
app.use("/api", treeAdmin);
app.use("/api", phyloAdmin);
app.use("/api", inquiryAdmin);                                 // V0.8.37 /api/admin/site/inquiries, inquiry-settings, search-misses
app.use("/api", socialAdmin);                                  // V0.8.19 /api/admin/site/social, /api/admin/site/comments
app.use("/api", surnames);                                      // V0.9.5 /api/admin/surnames/* (Administration → Noms de famille)
app.use("/api", siteAdmin);                                    // V0.7.0 /api/admin/site/* (Administration → Site public)
app.use("/api", chartsAdmin);                                   // V0.8.74 /api/admin/pop/charts/* (published charts)
app.use("/api", backup);                                        // V0.8.96 /api/admin/backup/* (tree JSON backups and restores)
app.use("/api", popViews);                                      // V0.8.91 /api/admin/pop/views/* (saved views, shared by the admins)
app.use("/api", popSynth);                                      // V0.8.90 /api/admin/pop/synth/* (synthesis lots, names, rules, stats)
app.use("/api", population);                                    // V0.8.56 /api/admin/pop/* (Administration → Population)
app.use("/api", admin);
app.use("/api", tree);
app.use("/api", kinship);                                       // V0.8.47 /api/tree/kin/:id, /api/tree/kin/:a/:b (signed in)
app.use("/api", sharesPublic);                                  // V0.6.14 /api/public/shares/* (no account; public links only)
app.use("/api", sharesAdmin);                                   // V0.6.14 /api/admin/shares/* (Administration → Partages)
app.use("/api", shares);                                        // V0.6.14 /api/shares/* (signed in)
app.use("/api", views);                                         // V0.8.0 /api/views/* (signed in, own views only)
app.use("/api", proposalsAdmin);                                // V0.6.17 /api/admin/proposals (Administration → Propositions)
app.use("/api", proposals);                                     // V0.6.17 /api/me/proposals (Mon espace)
app.use("/api", articlesAdmin);                                 // V0.8.5 /api/admin/library/articles|doi, stories/:id/public
app.use("/api", libraryAdmin);                                  // V0.8.2 /api/admin/library/* (tribes, places, GeoNames import)
app.use("/api", stories);                                       // V0.8.3 /api/stories/*, V0.8.4 /api/library/files/* (before /library/:entity/:id)
app.use("/api", articles);                                      // V0.8.5 /api/library/articles, /api/library/branches
app.use("/api", library);                                       // V0.8.2 /api/library/*
app.use("/api", positions);
app.use("/api", predictEval);                                   // V0.8.123 /api/phylo/predict/evals* (administrators)
app.use("/api", predictAdmin);                                  // V0.8.116 /api/phylo/predict (administrators)                                     // V0.8.113 /api/phylo/haplotypes/positions, trees/:slug/ancestors
app.use("/api", ftdnaScan);                                     // V0.8.137 /api/phylo/ftdna/*, /api/admin/phylo/ftdna/*
app.use("/api", ftdnastat);                                     // V0.9.1 /api/admin/phylo/ftdnastat*, /api/phylo/ftdnastat/branch/:name
app.use("/api", ftdnaTree);                                     // V0.8.138 /api/admin/phylo/ftdna-tree*
app.use("/api", yfullFull);                                     // V0.8.135 /api/admin/phylo/yfull-full* (administrators)
app.use("/api", predictKits);                                   // V0.8.134 /api/phylo/kit-predictions* (administrators)
app.use("/api", subgroups);                                     // V0.8.133 /api/phylo/subgroups* (editors of the trees)
app.use("/api", haplos);                                        // V0.8.109 /api/phylo/haplotypes*, str-batches/:id, members/:id/tags
app.use("/api", str);                                           // V0.8.7 /api/phylo/str/*, members/:id/str, nodes/:id/str
app.use("/api", members);                                       // V0.8.6 /api/phylo/nodes/:id/members, /api/phylo/members/:id
app.use("/api", phylo);                                         // /api/me/modules, /api/phylo/* (signed in)
app.use("/api", (_req, res) => res.status(404).json({ error: "not found" }));

// React app (built by Vite into /dist)
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");
app.use(express.static(dist, { index: false, maxAge: "1h" }));
// V0.8.38: a file of an older version (page left open during a deployment) answers 404, never the HTML page: the
// browser then reloads the new version (web/src/lib/staleReload.js) instead of failing on HTML read as JavaScript
app.use("/assets", (_req, res) => res.status(404).type("text/plain").send("not found"));
// V0.8.45: the page carries the preview tags of social networks (server/og.js; a public shared link is described)
app.get("/{*any}", (req, res, next) => dbState.status === "up" ? servePage(req, res, path.join(dist, "index.html")).catch(next)
  : res.sendFile(path.join(dist, "index.html")));   // V0.8.97 without database: the plain page (no preview tags read from it)

// Errors: never leak internals
app.use((err, req, res, _next) => {
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;  // e.g. 400 bad JSON, 413 too large
  if (status === 500) console.error(err);
  // V0.8.4 a file of a story over 5 MB: a message the author understands
  if (status === 413 && req.path === "/api/library/files") return res.status(413).json({ error: "Fichier trop gros (5 Mo au plus)" });
  res.status(status).json({ error: status === 500 ? "server error" : "bad request" });
});

// V0.8.97: the migrations run when the database answers (at start, else at a later try); the purges start once ready
async function migrations() {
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
  await migrateLibrary();
  await migrateStories();
  await migrateArticles();
  await migrateMembers();
  await migrateStr();
  await migrateHaplos();
  await migrateStrJobs();                                         // V0.8.126 str_batch.file_hash / job_id
  await migratePositions();
  await migratePredict();
  await migratePredictEval();
  await migratePredictKits();
  await migrateFtdnaScan();                                       // V0.8.137
  await migrateFtdnaTree();                                       // V0.8.138
  await migrateFtdnastat();                                       // V0.9.1
  await migrateYfullFull();                                        // V0.8.135                                      // V0.8.134
  await migratePopulation();
  await migrateSynth();
  await migrateSurnames();                                      // V0.9.5 family names of Msaken (after pop: keys of the list)
  await migratePopViews();
  await migrateBackup();
}
let purgesStarted = false;
async function purges() {
  if (purgesStarted) return; purgesStarted = true;
  await purgeRejected().catch(console.error);
  setInterval(() => purgeRejected().catch(console.error), 24 * 3600 * 1000);
  await purgeOldVisits();
  setInterval(() => purgeOldVisits().catch(console.error), 24 * 3600 * 1000);
  await purgeOldShareViews().catch(console.error);                // V0.6.14: consultation log of shared links, same retention
  setInterval(() => purgeOldShareViews().catch(console.error), 24 * 3600 * 1000);
  await purgeInquiries().catch(console.error);                     // V0.8.37: visitors' addresses erased after 12 months
  setInterval(() => purgeInquiries().catch(console.error), 24 * 3600 * 1000);
}

const dbOk = await startDatabase(migrations, () => purges().catch(console.error));
app.listen(config.port, () => console.log(`ydna V${VERSION} listening on :${config.port}${dbOk ? "" : " — MODE SECOURS : base de données indisponible"}`));
