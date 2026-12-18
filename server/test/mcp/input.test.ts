import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  awsPageShape,
  epochMsToIso,
  formInput,
  jsonOfToken,
  messageAttributesInput,
  onlyWith,
  NEXT_TOKEN_MESSAGE,
  pageShape,
  parseForm,
  renamedFormInput,
  required,
  tokenOf,
  withAliases,
} from "../../src/mcp/input.ts";

const KEY_JSON = '{"pk":{"S":"a/b+c"}}';

describe("required", () => {
  it("returns a value that is there", () => {
    expect(required("orders", "bucket")).toBe("orders");
  });

  it("asks for a missing value by name", () => {
    expect(() => required(undefined, "bucket")).toThrow("Enter bucket.");
  });
});

describe("awsPageShape", () => {
  it("takes any string as nextToken, where pageShape wants an offset", () => {
    const token = "f/38093839803/s";
    expect(awsPageShape.nextToken.safeParse(token).success).toBe(true);
    expect(pageShape.nextToken.safeParse(token).success).toBe(false);
    expect(awsPageShape.nextToken.safeParse(undefined).success).toBe(true);
  });

  it("limits the page like pageShape", () => {
    expect(awsPageShape.limit).toBe(pageShape.limit);
  });
});

describe("withAliases", () => {
  const schema = withAliases(
    z.strictObject({
      queue: z.string(),
      messages: z.array(z.strictObject({ messageId: z.string() })).optional(),
    }),
    { name: "queue" },
    { messages: { MessageId: "messageId" } },
  );

  it("accepts the old name, also in strict objects and array items", () => {
    expect(schema.parse({ name: "orders", messages: [{ MessageId: "m1" }] })).toEqual({
      queue: "orders",
      messages: [{ messageId: "m1" }],
    });
  });

  it("accepts the new name and prefers it when both are sent", () => {
    expect(schema.parse({ queue: "new" })).toEqual({ queue: "new" });
    expect(schema.parse({ queue: "new", name: "old" })).toEqual({ queue: "new" });
  });

  it("still rejects unknown keys", () => {
    expect(schema.safeParse({ queue: "q", other: 1 }).success).toBe(false);
  });

  it("advertises only the new names", () => {
    const json = z.toJSONSchema(schema, { io: "input" });
    expect(Object.keys(json.properties ?? {})).toEqual(["queue", "messages"]);
    expect(JSON.stringify(json)).not.toContain("MessageId");
  });
});

const issuesOf = (schema: z.ZodType, input: unknown) =>
  schema.safeParse(input).error?.issues.map(({ path, message }) => [path.join("."), message]);

describe("form inputs", () => {
  const form = z
    .object({ name: z.string(), size: z.number(), label: z.string().min(1, "Enter a label.") })
    .superRefine(({ name }, context) => {
      if (name.includes(" ")) context.addIssue({ code: "custom", path: ["name"], message: "Bad." });
    });
  const defaults = { size: 1, label: "" };
  const renamed = renamedFormInput(form, defaults, {}, { name: { to: "queue" } });

  it("names the tool's input in an error the whole form raises", () => {
    expect(issuesOf(renamed, { queue: "a b", label: "x" })).toEqual([["queue", "Bad."]]);
    expect(renamed.parse({ queue: "a", label: "x" })).toEqual({ name: "a", size: 1, label: "x" });
  });

  it("refuses unknown fields, also next to an old name", () => {
    const aliased = withAliases(renamed, { name: "queue" });

    expect(issuesOf(aliased, { name: "a", label: "x", other: 1 })).toEqual([
      ["", 'Unrecognized key: "other"'],
    ]);
    expect(issuesOf(formInput(form, defaults, {}), { name: "a", label: "x", other: 1 })).toEqual([
      ["", 'Unrecognized key: "other"'],
    ]);
  });

  it.each([
    ["formInput", formInput(form, defaults, {}), "name"],
    ["renamedFormInput", renamed, "queue"],
  ])("%s requires a field whose default the field itself refuses", (_name, schema, nameField) => {
    expect(z.toJSONSchema(schema, { io: "input" }).required?.toSorted()).toEqual(
      ["label", nameField].toSorted(),
    );
    expect(issuesOf(schema, { [nameField]: "a" })?.map(([path]) => path)).toEqual(["label"]);
  });
});

describe("parseForm", () => {
  const form = z.object({
    targetArn: z.string().min(1, "Choose a target."),
    overrides: z.array(z.object({ command: z.string() })),
  });

  it("returns the parsed values", () => {
    const values = { targetArn: "arn", overrides: [] };
    expect(parseForm(form, values, { targetArn: "target" })).toEqual(values);
  });

  it("names the tool's input and keeps the rest of the path", () => {
    const values = { targetArn: "", overrides: [{ command: 1 }] };

    expect(() => parseForm(form, values, { targetArn: "target", overrides: "runs" })).toThrow(
      expect.objectContaining({
        issues: [
          expect.objectContaining({ path: ["target"], message: "Send target." }),
          expect.objectContaining({ path: ["runs", 0, "command"] }),
        ],
      }),
    );
  });
});

describe("parseForm choices", () => {
  const method = z.object({ functionArn: z.string().min(1, "Choose a function.") });

  it("tells the caller to send the input instead of choosing", () => {
    expect(() => parseForm(method, { functionArn: "" }, { functionArn: "function" })).toThrow(
      expect.objectContaining({
        issues: [expect.objectContaining({ path: ["function"], message: "Send function." })],
      }),
    );
  });

  it("tells to send the field itself when the tool doesn't rename it", () => {
    const same = z.object({ function: z.string().min(1, "Choose a function.") });
    expect(() => parseForm(same, { function: "" })).toThrow(
      expect.objectContaining({
        issues: [expect.objectContaining({ path: ["function"], message: "Send function." })],
      }),
    );
  });

  it("keeps a message that is not a choice", () => {
    const named = z.object({ name: z.string().min(3, "Too short.") });
    expect(() => parseForm(named, { name: "a" })).toThrow(
      expect.objectContaining({ issues: [expect.objectContaining({ message: "Too short." })] }),
    );
  });
});

describe("onlyWith", () => {
  const schema = z
    .strictObject({ kmsKeyId: z.string(), encrypted: z.boolean() })
    .superRefine(onlyWith("encrypted", { kmsKeyId: [true] }));

  it("refuses a field whose setting is off, which would drop it", () => {
    expect(issuesOf(schema, { kmsKeyId: "k", encrypted: false })).toEqual([
      ["kmsKeyId", "Set encrypted to true to use kmsKeyId."],
    ]);
    expect(issuesOf(schema, { kmsKeyId: "k", encrypted: true })).toBeUndefined();
    expect(issuesOf(schema, { kmsKeyId: "", encrypted: false })).toBeUndefined();
  });
});

describe("epochMsToIso", () => {
  it("formats epoch milliseconds as ISO 8601", () => {
    expect(epochMsToIso(1_700_000_000_000)).toBe("2023-11-14T22:13:20.000Z");
  });
});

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

describe("messageAttributesInput", () => {
  it("turns an object into a list, a number into type Number", () => {
    expect(messageAttributesInput.parse({ type: "paid", amount: 5 })).toEqual([
      { name: "type", type: "String", value: "paid" },
      { name: "amount", type: "Number", value: "5" },
    ]);
  });

  it("keeps the list form", () => {
    expect(
      messageAttributesInput.parse([
        { name: "a", value: "x" },
        { name: "b", type: "Number", value: 2 },
      ]),
    ).toEqual([
      { name: "a", type: "String", value: "x" },
      { name: "b", type: "Number", value: "2" },
    ]);
  });

  it("refuses a value that is neither text nor a number", () => {
    expect(messageAttributesInput.safeParse({ a: true }).success).toBe(false);
  });
});
