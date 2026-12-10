import { describe, expect, it } from "vitest";
import { STACK_NAME_MAX_LENGTH } from "#services/cloudformation/constants.ts";
import { stackTemplateSchema } from "#services/cloudformation/schemas.ts";

const NAME_ERROR = "Start with a letter; use only letters, numbers and hyphens (-).";

const messages = (editing: boolean, name: string, template = "x") =>
  stackTemplateSchema(editing)
    .safeParse({ name, template })
    .error?.issues.map((issue) => issue.message) ?? [];

describe("stackTemplateSchema", () => {
  it("trims the name and accepts one at the length limit", () => {
    expect(stackTemplateSchema(false).parse({ name: " my-stack ", template: "x" }).name).toBe(
      "my-stack",
    );
    expect(messages(false, "My-Stack-1")).toEqual([]);
    expect(messages(false, "a".repeat(STACK_NAME_MAX_LENGTH))).toEqual([]);
  });

  it.each(["", "1stack", "-stack", "my_stack", "my stack"])("rejects the name %j", (name) => {
    expect(messages(false, name)).toEqual([NAME_ERROR]);
  });

  it("rejects a name over the length limit", () => {
    expect(messages(false, "a".repeat(STACK_NAME_MAX_LENGTH + 1))).toEqual([
      `Must be at most ${STACK_NAME_MAX_LENGTH} characters.`,
    ]);
  });

  it("does not check the name when editing", () => {
    expect(messages(true, "my_stack")).toEqual([]);
    expect(messages(true, "")).toEqual([]);
    expect(stackTemplateSchema(true).parse({ name: " a ", template: "x" }).name).toBe(" a ");
  });

  it("needs a template that is not only whitespace, and keeps it as typed", () => {
    expect(messages(false, "a", " \n ")).toEqual(["Enter a template."]);
    expect(messages(true, "a", "")).toEqual(["Enter a template."]);
    expect(
      stackTemplateSchema(false).parse({ name: "a", template: " Resources:\n" }).template,
    ).toBe(" Resources:\n");
  });
});
