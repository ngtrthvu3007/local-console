import { describe, expect, it } from "vitest";
import { withParsedBody } from "#services/lambda/response.ts";

describe("withParsedBody", () => {
  it("parses a JSON body of the response", () => {
    const parsed = withParsedBody('{"statusCode":200,"body":"{\\"ok\\":true}"}');
    expect(parsed).toContain('"ok": true');
    expect(parsed).not.toContain("\\");
  });

  it("parses an array body", () => {
    expect(JSON.parse(withParsedBody('{"body":"[1,2]"}') ?? "")).toEqual({ body: [1, 2] });
  });

  it("returns undefined when there is no JSON body", () => {
    expect(withParsedBody('{"statusCode":200,"body":"hi"}')).toBeUndefined();
    expect(withParsedBody('{"statusCode":200}')).toBeUndefined();
    expect(withParsedBody("not json")).toBeUndefined();
  });
});
