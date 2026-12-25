import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import * as prettier from "prettier";

const checkOnly = process.argv.includes("--check");

// `prettier .` doesn't read .git/info/exclude, so it also checks files git ignores only on this machine
const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], {
  encoding: "utf8",
})
  .split("\0")
  .filter((file) => file && existsSync(file));

const unformatted = [];
for (const file of files) {
  const { ignored, inferredParser } = await prettier.getFileInfo(file, {
    ignorePath: ".prettierignore",
  });
  if (ignored || !inferredParser) continue;

  const source = await readFile(file, "utf8");
  const formatted = await prettier.format(source, {
    ...(await prettier.resolveConfig(file)),
    filepath: file,
  });
  if (formatted === source) continue;

  unformatted.push(file);
  if (!checkOnly) await writeFile(file, formatted);
}

for (const file of unformatted) console.log(file);
if (!checkOnly) console.log(`Formatted ${unformatted.length} files.`);
else if (unformatted.length) {
  console.error(`${unformatted.length} files need formatting. Run: npm run format`);
  process.exitCode = 1;
} else console.log("All files are formatted.");
