import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const servicesDir = fileURLToPath(new URL("../../src/services/", import.meta.url));
const FRAGMENT_IN_FORM_MODAL = /^( *)<FormModal\b(?:(?!^\1<\/FormModal>)[\s\S])*?^\1 {4}<>$/m;

// On React 19 Cloudscape's SpaceBetween counts a fragment as one child, so the fields in it lose their gap
it("FormModal has no fragment around its fields", () => {
  const files = globSync("**/*.tsx", { cwd: servicesDir }).filter((file) =>
    FRAGMENT_IN_FORM_MODAL.test(readFileSync(`${servicesDir}${file}`, "utf8")),
  );

  expect(files).toEqual([]);
});
