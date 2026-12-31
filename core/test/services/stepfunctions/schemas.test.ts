import { describe, expect, it } from "vitest";
import { DEFAULT_DEFINITION } from "#services/stepfunctions/constants.ts";
import { stateMachineSchema } from "#services/stepfunctions/schemas.ts";

describe("stateMachineSchema", () => {
  const FORM = { name: "orders", type: "STANDARD", definition: DEFAULT_DEFINITION };
  const messagesOf = (input: object) =>
    stateMachineSchema.safeParse(input).error?.issues.map(({ message }) => message);

  it("takes the starting definition", () => {
    expect(messagesOf(FORM)).toBeUndefined();
  });

  it("needs a plain name and a JSON object", () => {
    expect(messagesOf({ ...FORM, name: "a b" })).toEqual([
      "Use only letters, numbers, hyphens (-) and underscores (_).",
    ]);
    expect(messagesOf({ ...FORM, name: "a".repeat(81) })).toEqual([
      "Must be at most 80 characters.",
    ]);
    expect(messagesOf({ ...FORM, definition: "" })).toEqual(["Enter a definition."]);
    expect(messagesOf({ ...FORM, definition: "[]" })).toEqual(["Must be a JSON object."]);
  });
});
