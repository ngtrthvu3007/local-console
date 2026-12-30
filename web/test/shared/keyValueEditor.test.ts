import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const servicesDir = fileURLToPath(new URL("../../src/services/", import.meta.url));
const NARROW_KEY_VALUE_EDITOR =
  /<FormField\b(?:(?!<\/FormField>|\bstretch\b)[\s\S])*?<KeyValueEditor\b/;

// Without stretch the list gets about half the dialog, so every row stacks its fields and is three times as tall
it("a key-value list takes the full width of its form", () => {
  const files = globSync("**/*.tsx", { cwd: servicesDir }).filter((file) =>
    NARROW_KEY_VALUE_EDITOR.test(readFileSync(`${servicesDir}${file}`, "utf8")),
  );

  expect(files).toEqual([]);
});
