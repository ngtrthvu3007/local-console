// Builds the whole docs site: the current docs at the root, each released X.Y from its newest tag in /<X.Y>/
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const SITE_URL = "https://ngtrthvu3007.github.io/local-console/";
const BASE = new URL(SITE_URL).pathname;
const RELEASE_TAG = /^v(\d+\.\d+)\.\d+$/;
const THEME = "docs/.vitepress/theme";

const repo = path.resolve(import.meta.dirname, "..");
const site = path.join(repo, "docs/.vitepress/dist");
const vitepress = path.join(repo, "node_modules/vitepress/bin/vitepress.js");

const git = (...args) => execFileSync("git", args, { cwd: repo, maxBuffer: Infinity });
const buildDocs = (cwd, ...args) =>
  execFileSync(process.execPath, [vitepress, "build", "docs", ...args], { cwd, stdio: "inherit" });

const newestTags = new Map();
for (const tag of git("tag", "--sort=-v:refname").toString().split("\n")) {
  const minor = RELEASE_TAG.exec(tag)?.[1];
  if (minor && !newestTags.has(minor)) newestTags.set(minor, tag);
}
if (newestTags.size === 0) throw new Error("No release tags found. Run: git fetch --tags");

// Docs 1.0 to 1.2 have no canonical link, so search engines could show them instead of the latest docs
function addCanonicalLinks(folder) {
  for (const file of fs.globSync("**/*.html", { cwd: folder })) {
    const html = fs.readFileSync(path.join(folder, file), "utf8");
    if (html.includes('rel="canonical"')) continue;
    const page = file.replaceAll(path.sep, "/").replace(/(^|\/)index\.html$|\.html$/, "$1");
    const link = `<link rel="canonical" href="${SITE_URL}${page}">`;
    fs.writeFileSync(path.join(folder, file), html.replace("</head>", `${link}</head>`));
  }
}

buildDocs(repo);

const work = fs.mkdtempSync(path.join(os.tmpdir(), "local-console-docs-"));
try {
  fs.symlinkSync(path.join(repo, "node_modules"), path.join(work, "node_modules"), "junction");
  for (const [minor, tag] of newestTags) {
    console.log(`\nDocs ${minor}, from ${tag}`);
    const source = path.join(work, minor);
    const output = path.join(site, minor);
    fs.mkdirSync(source);
    execFileSync("tar", ["-x", "-C", source], { input: git("archive", tag, "docs") });
    fs.cpSync(path.join(repo, THEME), path.join(source, THEME), { recursive: true });
    buildDocs(source, "--base", `${BASE}${minor}/`, "--outDir", output);
    addCanonicalLinks(output);
  }
} finally {
  fs.rmSync(work, { recursive: true });
}

fs.writeFileSync(path.join(site, "versions.json"), JSON.stringify([...newestTags.keys()]));
