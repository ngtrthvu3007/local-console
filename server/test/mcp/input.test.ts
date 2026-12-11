import { describe, expect, it } from "vitest";
import { awsPageShape, jsonOfToken, NEXT_TOKEN_MESSAGE, tokenOf } from "../../src/mcp/input.ts";

const KEY_JSON = '{"pk":{"S":"a/b+c"}}';

describe("awsPageShape tokens", () => {
  it("round-trips JSON through a base64url token", () => {
    const token = tokenOf(KEY_JSON);

    expect(token).not.toMatch(/[+/=]/);
    expect(jsonOfToken(token)).toBe(KEY_JSON);
  });

  it.each(['{"pk":{"S":"order>100"}}', '{"pk":{"S":"???"}}'])(
    "round-trips a token containing - or _: %s",
    (json) => {
      const token = tokenOf(json);

      expect(token).toMatch(/[-_]/);
      expect(jsonOfToken(token)).toBe(json);
    },
  );

  it("rejects a bad token or non-JSON", () => {
    expect(() => jsonOfToken("%%%")).toThrow(NEXT_TOKEN_MESSAGE);
    expect(() => jsonOfToken("e30%")).toThrow(NEXT_TOKEN_MESSAGE);
    expect(() => jsonOfToken(tokenOf("not json"))).toThrow(NEXT_TOKEN_MESSAGE);
  });

  it("accepts a non-numeric nextToken", () => {
    expect(awsPageShape.nextToken.parse("abc_-")).toBe("abc_-");
  });
});
