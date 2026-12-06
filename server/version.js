import { readFileSync } from "node:fs";

// Single source of truth for the version: package.json (bumped by `npm run release`)
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
export const VERSION = pkg.version;
