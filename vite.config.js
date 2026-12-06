import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

export default defineConfig({
  root: "web",
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(version) },   // shown in the account panel
  // the 3D engine (three.js, ~1.5 MB) is a separate chunk loaded only by the "Galaxie 3D" view
  build: { outDir: "../dist", emptyOutDir: true, chunkSizeWarningLimit: 1600 },
  server: {
    port: 5173,
    proxy: { "/api": "http://localhost:3000" },   // dev: API served by Express
  },
});
