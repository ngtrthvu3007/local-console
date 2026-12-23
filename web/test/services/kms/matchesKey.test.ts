import { describe, expect, it } from "vitest";
import { ANY_KEY_STATE } from "../../../src/services/kms/constants.ts";
import { matchesKey } from "../../../src/services/kms/matchesKey.ts";

describe("matchesKey", () => {
  const row = {
    meta: { KeyId: "abc-123", KeyState: "Enabled" as const },
    aliases: ["alias/orders"],
  };

  it.each([
    ["", ANY_KEY_STATE, true],
    ["orders", ANY_KEY_STATE, true],
    ["abc", "Enabled", true],
    ["", "Disabled", false],
    ["orders", "Disabled", false],
    ["missing", "Enabled", false],
  ])("text %j, state %s: %s", (text, state, expected) => {
    expect(matchesKey(row, text, state)).toBe(expected);
  });
});
