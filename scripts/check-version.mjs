#!/usr/bin/env node
// Called by .githooks/pre-push: refuse to push main if package.json's version did not change.
// stdin lines: <local ref> <local sha> <remote ref> <remote sha>
import { execFileSync } from "node:child_process";

const ZERO = /^0+$/;
const input = await new Promise(resolve => {
  let s = ""; process.stdin.on("data", d => (s += d)); process.stdin.on("end", () => resolve(s));
});

const versionAt = sha => {
  try { return JSON.parse(execFileSync("git", ["show", `${sha}:package.json`], { encoding: "utf8" })).version; }
  catch { return null; }
};

for (const line of input.trim().split("\n").filter(Boolean)) {
  const [, localSha, remoteRef, remoteSha] = line.split(" ");
  if (remoteRef !== "refs/heads/main" || ZERO.test(localSha) || ZERO.test(remoteSha)) continue;
  const before = versionAt(remoteSha), after = versionAt(localSha);
  if (before && after && before === after) {
    console.error(`\n✋ Push refusé : la version est toujours ${after}.`);
    console.error(`   Lancez "npm run release" (ou "-- minor" / "-- major"), commitez, puis poussez.`);
    console.error(`   (Exception ponctuelle : git push --no-verify)\n`);
    process.exit(1);
  }
}
