import { describe, expect, it } from "vitest";
import { basicAuthorization } from "#services/mq/credentials.ts";

describe("basicAuthorization", () => {
  it("encodes username:password as an HTTP Basic header", () => {
    expect(basicAuthorization("admin", "secret")).toBe("Basic YWRtaW46c2VjcmV0");
  });

  it("encodes non-ASCII characters as UTF-8", () => {
    expect(basicAuthorization("é", "ü")).toBe("Basic w6k6w7w=");
  });
});
