import { describe, expect, it } from "vitest";
import {
  ROTATION_FUNCTION_REQUIRED,
  ROTATION_STARTED_MESSAGE,
} from "@localconsole/core/secretsmanager";
import { APP_DATA_WARNING, DEFAULT_GROUPS, MCP_MAX_TEXT_CHARS } from "../../src/mcp/constants.ts";
import { SECRETSMANAGER_TOOLS } from "../../src/mcp/tools/secretsmanager.ts";
import { failsWith, toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf, run: kitRun } = toolKit(SECRETSMANAGER_TOOLS);

const NAME = "app/dev/db";
const URL = `/secretsmanager/secrets/detail?name=${encodeURIComponent(NAME)}`;
const FUNCTION_ARN = "arn:aws:lambda:us-east-1:000000000000:function:rotate";
const LAST_CHANGED = new Date("2026-12-12T01:02:03.000Z");

const run = (name: string, input: unknown, secretsmanager: object, lambda: object = {}) =>
  kitRun(name, input, { secretsmanager, lambda });

const fakeLambda = {
  getFunction: async () => ({ Configuration: { FunctionArn: FUNCTION_ARN } }),
};

function recorder(current: object = {}) {
  const calls: unknown[][] = [];
  const record =
    (name: string) =>
    async (...args: unknown[]) => {
      calls.push([name, ...args]);
    };
  return {
    calls,
    service: {
      getSecret: async () => ({ Name: NAME, ...current }),
      updateDescription: record("updateDescription"),
      putSecretValue: record("putSecretValue"),
      saveRotation: record("saveRotation"),
    },
  };
}

describe("Secrets Manager tools", () => {
  it("has the 5 tools of the spec, not on by default", () => {
    expect(SECRETSMANAGER_TOOLS.tools.map((item) => item.name)).toEqual([
      "secretsmanager_read_secret",
      "secretsmanager_create_secret",
      "secretsmanager_update_secret",
      "secretsmanager_rotate_secret",
      "secretsmanager_delete_secret",
    ]);
    expect(DEFAULT_GROUPS).not.toContain(SECRETSMANAGER_TOOLS.id);
  });

  it("marks the read and destructive tools", () => {
    expect(namesWith("readOnlyHint")).toEqual(["secretsmanager_read_secret"]);
    expect(namesWith("destructiveHint")).toEqual(["secretsmanager_delete_secret"]);
  });

  it("warns that secret values enter the context and are app data", () => {
    expect(tool("secretsmanager_read_secret").description).toMatch(/value.*context/);
    expect(tool("secretsmanager_read_secret").description).toContain(APP_DATA_WARNING);
  });

  it("needs a secret for get and value", () => {
    expect(messagesOf("secretsmanager_read_secret", { method: "get" })).toEqual([
      'Enter secret for method "get".',
    ]);
    expect(messagesOf("secretsmanager_read_secret", { method: "value" })).toEqual([
      'Enter secret for method "value".',
    ]);
    expect(messagesOf("secretsmanager_read_secret", { method: "list" })).toBeUndefined();
  });
});

describe("secretsmanager_read_secret", () => {
  it("lists secrets filtered by search, in camelCase with ISO dates", async () => {
    const result = await run(
      "secretsmanager_read_secret",
      { method: "list", search: "DB" },
      {
        listSecrets: async () => [
          { Name: NAME, Description: "d", LastChangedDate: LAST_CHANGED, RotationEnabled: true },
          { Name: "app/dev/other" },
        ],
      },
    );

    expect(result.structuredContent).toEqual({
      items: [
        {
          name: NAME,
          description: "d",
          lastChangedDate: LAST_CHANGED.toISOString(),
          rotationEnabled: true,
        },
      ],
      consoleUrl: "/secretsmanager/secrets",
    });
  });

  it("gets the details and rotation without the value", async () => {
    const result = await run(
      "secretsmanager_read_secret",
      { method: "get", secret: NAME },
      {
        getSecret: async () => ({
          Name: NAME,
          ARN: "arn:x",
          Description: "",
          LastChangedDate: LAST_CHANGED,
          RotationEnabled: true,
          RotationLambdaARN: FUNCTION_ARN,
          RotationRules: { ScheduleExpression: "rate(1 day)" },
        }),
      },
    );

    expect(result.structuredContent).toEqual({
      name: NAME,
      arn: "arn:x",
      lastChangedDate: LAST_CHANGED.toISOString(),
      rotation: { enabled: true, function: FUNCTION_ARN, schedule: 1 },
      consoleUrl: URL,
    });
  });

  it("reads the schedule as days, an expression or the CDK days, and leaves it out when unset", async () => {
    const scheduleOf = async (secret: object) =>
      (
        await run(
          "secretsmanager_read_secret",
          { method: "get", secret: NAME },
          {
            getSecret: async () => ({ Name: NAME, ...secret }),
          },
        )
      ).structuredContent?.rotation;

    expect(
      await scheduleOf({ RotationRules: { ScheduleExpression: "cron(0 12 * * ? *)" } }),
    ).toEqual({ enabled: false, schedule: "cron(0 12 * * ? *)" });
    expect(await scheduleOf({ RotationRules: { AutomaticallyAfterDays: 30 } })).toEqual({
      enabled: false,
      schedule: 30,
    });
    expect(await scheduleOf({})).toEqual({ enabled: false });
  });

  it("returns a flat JSON object as entries, anything else as plaintext as stored", async () => {
    const valueOf = async (SecretString: string) =>
      (
        await run(
          "secretsmanager_read_secret",
          { method: "value", secret: NAME },
          {
            getSecretValue: async () => ({ Name: NAME, SecretString }),
          },
        )
      ).structuredContent;

    expect(await valueOf('{"host":"db"}')).toEqual({
      name: NAME,
      type: "keyValue",
      entries: [{ key: "host", value: "db" }],
      consoleUrl: URL,
    });
    expect(await valueOf('{"port":5432}')).toMatchObject({
      type: "plaintext",
      plaintext: '{"port":5432}',
    });
  });

  it("says a binary secret is binary, and refuses a value too large for MCP", async () => {
    const binary = await run(
      "secretsmanager_read_secret",
      { method: "value", secret: NAME },
      { getSecretValue: async () => ({ Name: NAME, SecretBinary: new Uint8Array([1]) }) },
    );
    expect(binary.structuredContent).toMatchObject({ name: NAME, binary: true });

    const large = await run(
      "secretsmanager_read_secret",
      { method: "value", secret: NAME },
      {
        getSecretValue: async () => ({
          Name: NAME,
          SecretString: "a".repeat(MCP_MAX_TEXT_CHARS + 1),
        }),
      },
    );
    expect(large.isError).toBe(true);
    expect(large.content[0].text).toMatch(/^Secret value is too large for MCP, use the console: /);
  });
});

const VALUE_MESSAGE = "Send entries (type keyValue) or plaintext (type plaintext).";

describe("secretsmanager_create_secret", () => {
  it("takes the name as secret and saves key/value as JSON", async () => {
    const created: object[] = [];
    const result = await run(
      "secretsmanager_create_secret",
      { secret: NAME, entries: [{ key: "host", value: "db" }] },
      {
        createSecret: async (input: object) => {
          created.push(input);
          return { ARN: "arn:x" };
        },
      },
    );

    expect(created).toEqual([
      { name: NAME, description: "", kmsKeyId: "", value: '{"host":"db"}' },
    ]);
    expect(result.structuredContent).toEqual({ secret: NAME, arn: "arn:x", consoleUrl: URL });
  });

  it("saves the plaintext sent without a type", async () => {
    const created: object[] = [];
    const createSecret = async (input: object) => {
      created.push(input);
      return { ARN: "arn:x" };
    };
    await run("secretsmanager_create_secret", { secret: NAME, plaintext: "s3" }, { createSecret });

    expect(created).toEqual([expect.objectContaining({ name: NAME, value: "s3" })]);
  });

  it.each([
    ["no value", {}],
    ["both values", { entries: [{ key: "a", value: "1" }], plaintext: "x" }],
    ["a type that doesn't match", { type: "keyValue", plaintext: "x" }],
  ])("refuses %s instead of saving an empty secret", (_case, value) => {
    expect(messagesOf("secretsmanager_create_secret", { secret: NAME, ...value })).toEqual([
      VALUE_MESSAGE,
    ]);
  });

  it("refuses a bad name and a duplicate key with the form's messages", async () => {
    const errorOf = async (input: object) =>
      (await run("secretsmanager_create_secret", input, {})).content[0].text;

    expect(await errorOf({ secret: "a b", plaintext: "x" })).toBe(
      "secret: Use only letters, numbers and / _ + = . @ -",
    );
    expect(
      await errorOf({
        secret: NAME,
        entries: [
          { key: "a", value: "1" },
          { key: "a", value: "2" },
        ],
      }),
    ).toBe("entries.1.key: Duplicate key.");
  });
});

describe("secretsmanager_update_secret", () => {
  it("changes only the description when only it is sent", async () => {
    const { calls, service } = recorder({ RotationEnabled: true });
    await run("secretsmanager_update_secret", { secret: NAME, description: "new" }, service);
    expect(calls).toEqual([["updateDescription", NAME, "new"]]);
  });

  it("saves a plaintext value as typed", async () => {
    const { calls, service } = recorder();
    await run(
      "secretsmanager_update_secret",
      { secret: NAME, type: "plaintext", plaintext: " x\n" },
      service,
    );
    expect(calls).toEqual([["putSecretValue", NAME, " x\n"]]);
  });

  it("needs the field that matches the type", () => {
    const message = [VALUE_MESSAGE];
    expect(messagesOf("secretsmanager_update_secret", { secret: NAME, type: "keyValue" })).toEqual(
      message,
    );
    expect(
      messagesOf("secretsmanager_update_secret", { secret: NAME, plaintext: "x" }),
    ).toBeUndefined();
  });

  it("turns rotation on with a function name and days, keeping the rest", async () => {
    const { calls, service } = recorder();
    await run(
      "secretsmanager_update_secret",
      { secret: NAME, rotation: { function: "rotate", schedule: "1" } },
      service,
      fakeLambda,
    );

    expect(calls).toEqual([
      [
        "saveRotation",
        NAME,
        expect.objectContaining({
          enabled: true,
          lambdaArn: FUNCTION_ARN,
          scheduleType: "days",
          scheduleExpression: "rate(1 days)",
        }),
        false,
      ],
    ]);
  });

  it("changes only the schedule of a rotation that is on", async () => {
    const { calls, service } = recorder({
      RotationEnabled: true,
      RotationLambdaARN: FUNCTION_ARN,
      RotationRules: { ScheduleExpression: "rate(30 days)" },
    });
    await run(
      "secretsmanager_update_secret",
      { secret: NAME, rotation: { schedule: "cron(0 12 * * ? *)" } },
      service,
    );

    expect(calls).toEqual([
      [
        "saveRotation",
        NAME,
        expect.objectContaining({
          lambdaArn: FUNCTION_ARN,
          scheduleExpression: "cron(0 12 * * ? *)",
        }),
        true,
      ],
    ]);
  });

  it("refuses a bad schedule before saving anything", async () => {
    for (const schedule of [1001, "every day"]) {
      const { calls, service } = recorder({ RotationLambdaARN: FUNCTION_ARN });
      const result = await run(
        "secretsmanager_update_secret",
        { secret: NAME, description: "new", rotation: { schedule } },
        service,
      );
      expect(result.isError).toBe(true);
      expect(calls).toEqual([]);
    }
  });
});

describe("secretsmanager_rotate_secret and secretsmanager_delete_secret", () => {
  it("rotates and says it runs in the background", async () => {
    const result = await run(
      "secretsmanager_rotate_secret",
      { secret: NAME },
      { rotateNow: async () => ({}) },
    );
    expect(result.structuredContent).toEqual({
      secret: NAME,
      message: ROTATION_STARTED_MESSAGE,
      consoleUrl: URL,
    });
  });

  it("says which tool sets the rotation function when there is none", async () => {
    await failsWith(
      run(
        "secretsmanager_rotate_secret",
        { secret: NAME },
        {
          rotateNow: async () => {
            throw new Error(ROTATION_FUNCTION_REQUIRED);
          },
        },
      ),
      "This secret has no rotation function: set one with secretsmanager_update_secret rotation.function.",
    );
  });

  it("deletes each secret and reports the ones that failed", async () => {
    const deleted: object[] = [];
    const result = await run(
      "secretsmanager_delete_secret",
      { secrets: [NAME, "missing"], recoveryDays: "7" },
      {
        deleteSecret: async (input: { name: string }) => {
          if (input.name === "missing") throw new Error("not found");
          deleted.push(input);
        },
      },
    );

    expect(deleted).toEqual([{ name: NAME, recoveryDays: 7 }]);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({ count: 1, failures: ["missing: not found"] });
  });

  it("takes recovery days from 7 to 30", () => {
    expect(
      messagesOf("secretsmanager_delete_secret", { secrets: [NAME], recoveryDays: 6 }),
    ).toEqual(["Enter a whole number from 7 to 30."]);
    expect(messagesOf("secretsmanager_delete_secret", { secrets: [] })).toHaveLength(1);
  });
});
