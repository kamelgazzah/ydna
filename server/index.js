import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { toNodeHandler } from "better-auth/node";
import { config, checkConfig, googleEnabled } from "./config.js";
import { migrateApp } from "./db.js";
import { auth, migrateAuth } from "./auth.js";
import { visits, purgeOldVisits } from "./visits.js";

checkConfig();

const app = express();
app.set("trust proxy", 1);           // Render sits behind one proxy: req.ip = real visitor IP
app.disable("x-powered-by");

// Better Auth must be mounted BEFORE express.json()
app.all("/api/auth/{*any}", toNodeHandler(auth));

app.use(express.json({ limit: "10kb" }));
app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.get("/api/config", (_req, res) => res.json({ google: googleEnabled() }));
app.use("/api", visits);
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
await purgeOldVisits();
setInterval(() => purgeOldVisits().catch(console.error), 24 * 3600 * 1000);

app.listen(config.port, () => console.log(`dna-app listening on :${config.port}`));
