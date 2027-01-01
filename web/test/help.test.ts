import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TERRAFORM_SERVICE_ID } from "@localconsole/core/terraform";
import { services } from "../src/registry.ts";
import { AI_SERVICE_ID, BEDROCK_SERVICE_ID } from "../src/shared/constants.ts";

const FORM_PAGE = /^(Create|Launch|Run|Upload)|(Form|Editor)\.tsx$/;
const PAGE_FILE = /\.tsx$/;
const ATTACHES_HELP = /^\s+useHelpPanel\(\w+Help\);$/m;

const serviceDir = (id: string) => new URL(`../src/services/${id}/`, import.meta.url);
const GUIDE_PAGES: Record<string, string> = {
  [TERRAFORM_SERVICE_ID]: "terraform",
  [AI_SERVICE_ID]: "ai",
  [BEDROCK_SERVICE_ID]: "ai",
};
const docsPageOf = (id: string) =>
  new URL(
    id in GUIDE_PAGES ? `../../docs/guide/${GUIDE_PAGES[id]}.md` : `../../docs/services/${id}.md`,
    import.meta.url,
  );

describe("help panels", () => {
  for (const { id } of services) {
    it(`${id} has a help panel on every page but forms`, () => {
      expect(existsSync(new URL("help.tsx", serviceDir(id)))).toBe(true);
      const pages = readdirSync(new URL("pages/", serviceDir(id))).filter(
        (page) => PAGE_FILE.test(page) && !FORM_PAGE.test(page),
      );
      for (const page of pages) {
        const source = readFileSync(new URL(`pages/${page}`, serviceDir(id)), "utf8");
        expect(source, page).toMatch(ATTACHES_HELP);
      }
    });

    it(`${id} links to a docs page that exists`, () => {
      expect(existsSync(docsPageOf(id))).toBe(true);
    });
  }
});
