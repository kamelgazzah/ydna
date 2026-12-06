// Run by "npm install" (prepare): activates the repository's git hooks. Silent if git is unavailable (e.g. on Render).
import { execFileSync } from "node:child_process";
try {
  execFileSync("git", ["rev-parse", "--is-inside-work-tree"], { stdio: "ignore" });
  execFileSync("git", ["config", "core.hooksPath", ".githooks"], { stdio: "ignore" });
} catch { /* not a git checkout */ }
