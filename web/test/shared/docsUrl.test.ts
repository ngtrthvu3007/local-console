import { describe, expect, it } from "vitest";
import { docsUrl } from "../../src/shared/docsUrl.ts";

const LATEST_DOCS = "https://ngtrthvu3007.github.io/local-console";

describe("docsUrl", () => {
  it("opens the docs of the release, shared by its patches", () => {
    expect(docsUrl("1.4.0")).toBe(`${LATEST_DOCS}/1.4`);
    expect(docsUrl("1.10.2")).toBe(`${LATEST_DOCS}/1.10`);
  });

  it.each([undefined, "", "dev", "1.4.0-rc.1"])("opens the latest docs for %j", (version) => {
    expect(docsUrl(version)).toBe(LATEST_DOCS);
  });
});
