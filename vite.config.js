import { readFileSync, readdirSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

// V0.7.10 — country flags (flag-icons, MIT, square 1x1 SVG) served as /flags/xx.svg: copied into dist at build,
// read from node_modules in development. The page loads only the flags it shows.
const FLAGS = new URL("./node_modules/flag-icons/flags/1x1/", import.meta.url);
const flags = () => ({
  name: "flag-icons",
  configureServer(server) {
    server.middlewares.use("/flags", (req, res, next) => {
      const m = /^\/([a-z]{2}(?:-[a-z]+)?)\.svg$/.exec(req.url.split("?")[0]);
      if (!m) return next();
      try { res.setHeader("Content-Type", "image/svg+xml"); res.end(readFileSync(new URL(`${m[1]}.svg`, FLAGS))); } catch { next(); }
    });
  },
  generateBundle() {
    for (const f of readdirSync(FLAGS).filter(f => f.endsWith(".svg")))
      this.emitFile({ type: "asset", fileName: `flags/${f}`, source: readFileSync(new URL(f, FLAGS)) });
    this.emitFile({ type: "asset", fileName: "flags/LICENSE.txt", source: readFileSync(new URL("../../LICENSE", FLAGS)) });
  },
});

export default defineConfig({
  root: "web",
  plugins: [react(), flags()],
  define: { __APP_VERSION__: JSON.stringify(version) },   // shown in the account panel
  // the 3D engine (three.js, ~1.5 MB) is a separate chunk loaded only by the "Galaxie 3D" view
  build: { outDir: "../dist", emptyOutDir: true, chunkSizeWarningLimit: 1600 },
  server: {
    port: 5173,
    proxy: { "/api": "http://localhost:3000" },   // dev: API served by Express
  },
});
