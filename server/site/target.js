// V0.7.0 — where the public site is published.
//  - "github": the dna repository on GitHub, through the GitHub API with a fine-grained token limited to that
//    repository (Contents: read and write), given in the environment (GITHUB_DNA_TOKEN), never stored elsewhere.
//    One commit per publication; refused if the branch moved meanwhile (no force).
//  - "local": a folder on this computer (SITE_LOCAL_DIR), for tests; never on Render or in production.
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { config } from "../config.js";

export class PublishError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

export function targetInfo() {
  const s = config.site;
  if (s.localDir) return { mode: "local", where: s.localDir, ready: true };
  return { mode: "github", where: `${s.repo} (${s.branch})`, ready: Boolean(s.token), repo: s.repo, branch: s.branch, siteUrl: s.siteUrl };
}

// ---------------------------------------------------------------------------------------------------------------
// GitHub
// ---------------------------------------------------------------------------------------------------------------
async function gh(method, url, body, allow404 = false) {
  const s = config.site;
  const r = await fetch(`https://api.github.com/repos/${s.repo}${url}`, {
    method, signal: AbortSignal.timeout(30_000),
    headers: { authorization: `Bearer ${s.token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "smartdna-site", ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let d = null; try { d = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (r.status === 404 && allow404) return null;
  if (!r.ok) {
    if (r.status === 401) throw new PublishError(502, "GitHub refuse le jeton (GITHUB_DNA_TOKEN expiré ou invalide) : créez-en un nouveau");
    if (r.status === 403 || r.status === 404) throw new PublishError(502, `GitHub : accès refusé au dépôt ${s.repo} (le jeton doit avoir « Contents : lecture et écriture » sur ce dépôt)`);
    if (r.status === 409 || r.status === 422) throw new PublishError(409, "Le dépôt dna a changé pendant la publication : relancez l’aperçu puis publiez de nouveau");
    throw new PublishError(502, `GitHub a répondu ${r.status}`);
  }
  return d;
}

/** Reads files at the current head: { head, files: { path: text | null } } */
async function githubRead(paths) {
  const s = config.site;
  const head = (await gh("GET", `/git/ref/heads/${s.branch}`)).object.sha;
  const files = {};
  for (const p of paths) {
    const d = await gh("GET", `/contents/${encodeURI(p)}?ref=${head}`, null, true);   // null = new file
    files[p] = d ? Buffer.from(d.content, "base64").toString("utf8") : null;
  }
  return { head, files };
}

async function githubWrite(head, changed, message) {
  const s = config.site;
  const baseTree = (await gh("GET", `/git/commits/${head}`)).tree.sha;
  // V0.9.6 a null content deletes the file
  const tree = await gh("POST", "/git/trees", { base_tree: baseTree, tree: Object.entries(changed).map(([p, content]) => (content == null
    ? { path: p, mode: "100644", type: "blob", sha: null } : { path: p, mode: "100644", type: "blob", content })) });
  const commit = await gh("POST", "/git/commits", { message, tree: tree.sha, parents: [head], author: { name: s.authorName, email: s.authorEmail, date: new Date().toISOString() } });
  await gh("PATCH", `/git/refs/heads/${s.branch}`, { sha: commit.sha, force: false });
  return commit.sha;
}

// ---------------------------------------------------------------------------------------------------------------
// Local folder (tests)
// ---------------------------------------------------------------------------------------------------------------
const inside = p => {
  const root = path.resolve(config.site.localDir), f = path.resolve(root, p);
  if (!f.startsWith(root + path.sep)) throw new PublishError(400, "Chemin refusé");
  return f;
};
async function localRead(paths) {
  const files = {};
  for (const p of paths) files[p] = await fs.readFile(inside(p), "utf8").catch(() => null);
  return { head: null, files };
}
async function localWrite(changed) {
  for (const [p, content] of Object.entries(changed)) {
    if (content == null) { await fs.rm(inside(p), { force: true }); continue; }                 // V0.9.6 deletion
    await fs.mkdir(path.dirname(inside(p)), { recursive: true }); await fs.writeFile(inside(p), content);
  }
  return null;
}

/** V0.9.6 the git blob hash of a text: compared with the tree of the repository, a file is known unchanged without reading it */
export const blobSha = text => { const b = Buffer.from(text, "utf8"); return createHash("sha1").update(`blob ${b.length}\0`).update(b).digest("hex"); };
/** V0.9.6 { head, shas: { path: blob hash } } of the files of a folder (dir ending with « / »), at the current head: one request
 *  on GitHub for any number of files (the many pages of the family names) */
export async function folderShas(dir) {
  const t = targetInfo();
  if (!t.ready) throw new PublishError(400, "Publication impossible : la variable GITHUB_DNA_TOKEN n’est pas définie sur le serveur");
  const shas = {};
  if (t.mode === "local") {
    const names = await fs.readdir(inside(dir)).catch(() => []);
    for (const n of names) { const f = inside(dir + n); if ((await fs.stat(f)).isFile()) shas[dir + n] = blobSha(await fs.readFile(f, "utf8")); }
    return { head: null, shas };
  }
  const s = config.site;
  const head = (await gh("GET", `/git/ref/heads/${s.branch}`)).object.sha;
  const top = await gh("GET", `/git/trees/${head}`);
  const folder = (top.tree || []).find(e => e.type === "tree" && e.path === dir.replace(/\/$/, ""));
  if (folder) for (const e of (await gh("GET", `/git/trees/${folder.sha}`)).tree || []) if (e.type === "blob") shas[dir + e.path] = e.sha;
  return { head, shas };
}

export async function readFiles(paths) {
  const t = targetInfo();
  if (!t.ready) throw new PublishError(400, "Publication impossible : la variable GITHUB_DNA_TOKEN n’est pas définie sur le serveur");
  return t.mode === "local" ? localRead(paths) : githubRead(paths);
}
export async function writeFiles(head, changed, message) {
  return targetInfo().mode === "local" ? localWrite(changed) : githubWrite(head, changed, message);
}
/** content/site.json as it is in the repository (import) */
export async function readSiteJson() {
  const t = targetInfo();
  if (t.mode === "local") return JSON.parse(await fs.readFile(inside("content/site.json"), "utf8"));
  // public repository: no token needed to read
  const r = await fetch(`https://raw.githubusercontent.com/${config.site.repo}/refs/heads/${config.site.branch}/content/site.json`, { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "smartdna-site" } });
  if (!r.ok) throw new PublishError(502, `content/site.json introuvable dans le dépôt ${config.site.repo} (GitHub a répondu ${r.status})`);
  return r.json();
}
