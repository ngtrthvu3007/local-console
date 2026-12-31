import { describe, expect, it } from "vitest";
import {
  addEmailSchema,
  recipientOf,
  templateDataSchema,
  templateSchema,
  testEmailSchema,
} from "#services/ses/schemas.ts";

describe("addEmailSchema", () => {
  it("accepts an address and trims spaces", () => {
    expect(addEmailSchema.parse({ email: " noreply@app.local " })).toEqual({
      email: "noreply@app.local",
    });
  });

  it("rejects text that is not an email", () => {
    expect(addEmailSchema.safeParse({ email: "noreply" }).success).toBe(false);
    expect(addEmailSchema.safeParse({ email: "" }).success).toBe(false);
  });
});

describe("testEmailSchema", () => {
  const FORM = {
    from: "app@example.com",
    scenario: "success",
    to: "",
    configurationSet: "",
    subject: "",
    body: "",
  };
  const messagesOf = (input: object) =>
    testEmailSchema.safeParse(input).error?.issues.map(({ message }) => message);

  it("needs a recipient only for a custom one", () => {
    expect(messagesOf(FORM)).toBeUndefined();
    expect(messagesOf({ ...FORM, to: "not checked" })).toBeUndefined();
    expect(messagesOf({ ...FORM, scenario: "custom", to: "x" })).toEqual([
      "Enter a valid email address.",
    ]);
  });

  it("rejects a sender that is not an email", () => {
    expect(messagesOf({ ...FORM, from: "app" })).toEqual(["Enter a valid email address."]);
  });
});

describe("recipientOf", () => {
  it("is the simulator address of the scenario, or the custom recipient", () => {
    expect(recipientOf({ scenario: "bounce", to: "me@example.com" })).toBe(
      "bounce@simulator.amazonses.com",
    );
    expect(recipientOf({ scenario: "custom", to: "me@example.com" })).toBe("me@example.com");
  });
});

describe("templateSchema", () => {
  const FORM = { name: "welcome", subject: "Hi", html: "<p>Hi</p>", text: "" };
  const messagesOf = (input: object) =>
    templateSchema.safeParse(input).error?.issues.map(({ message }) => message);

  it("needs a name, a subject, and HTML or text", () => {
    expect(messagesOf(FORM)).toBeUndefined();
    expect(messagesOf({ ...FORM, html: "", text: "Hi" })).toBeUndefined();
    expect(messagesOf({ ...FORM, html: "" })).toEqual(["Enter HTML or text."]);
    expect(messagesOf({ ...FORM, subject: " " })).toEqual(["Enter a subject."]);
    expect(messagesOf({ ...FORM, name: "a b" })).toEqual([
      "Use only letters, numbers, hyphens (-) and underscores (_).",
    ]);
  });
});

describe("templateDataSchema", () => {
  it("takes a JSON object only", () => {
    expect(templateDataSchema.safeParse("{}").success).toBe(true);
    expect(templateDataSchema.safeParse("[]").error?.issues[0].message).toBe(
      "Must be a JSON object.",
    );
    expect(templateDataSchema.safeParse("").success).toBe(false);
  });
});
