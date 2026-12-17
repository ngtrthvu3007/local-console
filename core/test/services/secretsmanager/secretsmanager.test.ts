import { describe, expect, it, vi } from "vitest";
import { SecretsManagerClient } from "@aws-sdk/client-secrets-manager";
import {
  DEFAULT_ROTATION_DAYS,
  ROTATION_DAYS,
  ROTATION_FUNCTION_REQUIRED,
  SECRET_NAME_MAX_LENGTH,
  rotationRate,
} from "#services/secretsmanager/constants.ts";
import { rotateNow, saveRotation } from "#services/secretsmanager/operations/secrets.ts";
import { secretNameOfArn, secretsRoutes } from "#services/secretsmanager/paths.ts";
import {
  createSecretSchema,
  keyValueSchema,
  rotationFormValues,
  rotationSchema,
  scheduleOf,
} from "#services/secretsmanager/schemas.ts";
import {
  keyValueOf,
  readableText,
  secretValueOf,
  textOfKeyValue,
} from "#services/secretsmanager/secretValue.ts";

const ARN = "arn:aws:secretsmanager:ap-southeast-1:000000000000:secret:app/db-AbC123";

const firstMessage = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message;
const issuesOf = (result: { error?: { issues: { message: string; path: PropertyKey[] }[] } }) =>
  result.error?.issues.map(({ path, message }) => ({ path, message }));

describe("secret routes", () => {
  it("reads the name from a secret ARN, dropping the 6-character suffix", () => {
    expect(secretNameOfArn(ARN)).toBe("app/db");
    expect(secretsRoutes.secretOfArn(ARN)).toBe("/secretsmanager/secrets/detail?name=app%2Fdb");
  });

  it("puts the secret name in the query string", () => {
    expect(secretsRoutes.secret("app/db+x")).toBe(
      "/secretsmanager/secrets/detail?name=app%2Fdb%2Bx",
    );
  });
});

describe("keyValueOf", () => {
  it("offers key/value for a flat JSON object of strings", () => {
    expect(keyValueOf('{"username":"app","password":"x"}')).toEqual([
      { key: "username", value: "app" },
      { key: "password", value: "x" },
    ]);
    expect(keyValueOf("{}")).toEqual([]);
  });

  it("keeps anything else as plaintext only", () => {
    for (const text of [
      '{"port":5432}',
      '{"a":{"b":"c"}}',
      '{"a":null}',
      '{"a":true}',
      "null",
      '["a"]',
      '"text"',
      "plain",
      "",
    ]) {
      expect(keyValueOf(text), text).toBeUndefined();
    }
  });

  it("writes key/value back as a JSON object", () => {
    expect(textOfKeyValue([{ key: "u", value: "a" }])).toBe('{"u":"a"}');
    expect(textOfKeyValue([])).toBe("{}");
  });
});

describe("createSecretSchema", () => {
  const check = (name: string) =>
    createSecretSchema.safeParse({
      type: "plaintext",
      entries: [],
      plaintext: "x",
      name,
      description: "",
      kmsKeyId: "",
    });

  it("accepts the characters Secrets Manager allows", () => {
    expect(check("app/db+x=y.z@w_1-2").success).toBe(true);
    expect(check("a".repeat(512)).success).toBe(true);
  });

  it("takes the default key or a KMS key ARN", () => {
    const base = { type: "plaintext", entries: [], plaintext: "x", name: "a", description: "" };
    const arn = "arn:aws:kms:ap-southeast-1:000000000000:key/k1";
    expect(createSecretSchema.parse({ ...base, kmsKeyId: arn }).kmsKeyId).toBe(arn);
    expect(createSecretSchema.safeParse({ ...base, kmsKeyId: "k1" }).success).toBe(false);
  });

  it("rejects empty, long and other names", () => {
    expect(firstMessage(check(""))).toBe("Enter a secret name.");
    expect(check("a".repeat(513)).success).toBe(false);
    expect(check("a b").success).toBe(false);
  });

  it("explains why a name is rejected", () => {
    expect(issuesOf(check("  "))).toEqual([{ path: ["name"], message: "Enter a secret name." }]);
    expect(firstMessage(check("a".repeat(SECRET_NAME_MAX_LENGTH + 1)))).toBe(
      `Must be at most ${SECRET_NAME_MAX_LENGTH} characters.`,
    );
    expect(firstMessage(check("app#db"))).toBe("Use only letters, numbers and / _ + = . @ -");
  });

  it("trims the name", () => {
    expect(check(" app/db ").data?.name).toBe("app/db");
  });

  it("explains a key that isn't a KMS key", () => {
    expect(
      firstMessage(
        createSecretSchema.safeParse({
          type: "plaintext",
          entries: [],
          plaintext: "x",
          name: "a",
          description: "",
          kmsKeyId: "k1",
        }),
      ),
    ).toBe("Enter a KMS key ID, ARN or alias.");
  });

  it("ignores key rows of a plaintext secret", () => {
    expect(
      createSecretSchema.safeParse({
        type: "plaintext",
        entries: [{ key: "", value: "a" }],
        plaintext: "x",
        name: "n",
        description: "",
        kmsKeyId: "",
      }).success,
    ).toBe(true);
  });

  it("checks keys only for key/value secrets", () => {
    const keyValue = (entries: { key: string; value: string }[]) =>
      createSecretSchema.safeParse({
        type: "keyValue",
        entries,
        plaintext: "",
        name: "n",
        description: "",
        kmsKeyId: "",
      });

    expect(keyValue([{ key: "u", value: "a" }]).success).toBe(true);
    expect(firstMessage(keyValue([{ key: "", value: "a" }]))).toBe("Enter a key.");
  });
});

describe("keyValueSchema", () => {
  it("keeps keys exactly as typed, spaces included", () => {
    expect(keyValueSchema.parse({ entries: [{ key: " user ", value: "a" }] }).entries[0]?.key).toBe(
      " user ",
    );
  });

  it("rejects empty and duplicate keys", () => {
    expect(keyValueSchema.safeParse({ entries: [{ key: "a", value: "" }] }).success).toBe(true);
    expect(firstMessage(keyValueSchema.safeParse({ entries: [{ key: " ", value: "" }] }))).toBe(
      "Enter a key.",
    );
    expect(
      firstMessage(
        keyValueSchema.safeParse({
          entries: [
            { key: "a", value: "1" },
            { key: "a", value: "2" },
          ],
        }),
      ),
    ).toBe("Duplicate key.");
  });

  it("flags each later duplicate at its own row, and compares keys untrimmed", () => {
    expect(
      issuesOf(
        keyValueSchema.safeParse({
          entries: [
            { key: "a", value: "1" },
            { key: " a", value: "2" },
            { key: "", value: "3" },
            { key: "a", value: "4" },
          ],
        }),
      ),
    ).toEqual([
      { path: ["entries", 2, "key"], message: "Enter a key." },
      { path: ["entries", 3, "key"], message: "Duplicate key." },
    ]);
  });
});

describe("rotationSchema", () => {
  const base = {
    enabled: true,
    lambdaArn: "arn:aws:lambda:r:0:function:rotate",
    scheduleType: "days" as const,
    days: "30",
    expression: "",
  };
  const parse = (values: Partial<typeof base> | Record<string, unknown>) =>
    rotationSchema.safeParse({ ...base, ...values });

  it("turns days into a rate expression", () => {
    expect(parse({}).data?.scheduleExpression).toBe("rate(30 days)");
  });

  it("rejects days out of range", () => {
    for (const days of ["0", "1001", "x", ""]) expect(parse({ days }).success, days).toBe(false);
  });

  it("keeps a rate or cron expression as typed", () => {
    const cron = "cron(0 12 * * ? *)";
    expect(parse({ scheduleType: "expression", expression: cron }).data?.scheduleExpression).toBe(
      cron,
    );
    expect(parse({ scheduleType: "expression", expression: "every day" }).success).toBe(false);
  });

  it("needs a function only when rotation is on", () => {
    expect(firstMessage(parse({ lambdaArn: "" }))).toBe("Choose a function.");
    expect(parse({ enabled: false, lambdaArn: "", days: "" }).success).toBe(true);
  });

  it("accepts the day bounds and trims the days", () => {
    expect(parse({ days: String(ROTATION_DAYS.min) }).success).toBe(true);
    expect(parse({ days: ` ${ROTATION_DAYS.max} ` }).data?.scheduleExpression).toBe(
      rotationRate(ROTATION_DAYS.max),
    );
  });

  it("explains days out of range", () => {
    expect(issuesOf(parse({ days: "1.5" }))).toEqual([
      {
        path: ["days"],
        message: `Enter a whole number from ${ROTATION_DAYS.min} to ${ROTATION_DAYS.max}.`,
      },
    ]);
  });

  it("explains an expression that isn't rate or cron", () => {
    expect(issuesOf(parse({ scheduleType: "expression", expression: "rate()" }))).toEqual([
      { path: ["expression"], message: "Enter a rate(…) or cron(…) expression." },
    ]);
  });

  it("checks only the field of the chosen schedule type", () => {
    expect(parse({ expression: "every day" }).success).toBe(true);
    expect(
      parse({ scheduleType: "expression", days: "", expression: "rate(1 hour)" }).data
        ?.scheduleExpression,
    ).toBe("rate(1 hour)");
  });

  it("ignores every field when rotation is off", () => {
    expect(
      parse({ enabled: false, lambdaArn: "", scheduleType: "expression", expression: "x" }).success,
    ).toBe(true);
  });
});

describe("scheduleOf", () => {
  it("has no schedule when nothing is set", () => {
    expect(scheduleOf()).toBeUndefined();
    expect(scheduleOf({})).toBeUndefined();
    expect(scheduleOf({ AutomaticallyAfterDays: 0 })).toBeUndefined();
  });

  it("prefers the schedule expression over the days", () => {
    expect(scheduleOf({ ScheduleExpression: "rate(4 hours)", AutomaticallyAfterDays: 7 })).toBe(
      "rate(4 hours)",
    );
  });

  it("turns days set by CDK into a rate", () => {
    expect(scheduleOf({ AutomaticallyAfterDays: 7 })).toBe(rotationRate(7));
  });
});

describe("rotationRate", () => {
  it("writes days as a rate expression", () => {
    expect(rotationRate(30)).toBe("rate(30 days)");
  });
});

describe("rotationFormValues", () => {
  const LAMBDA = "arn:aws:lambda:r:0:function:rotate";

  it("reads a rate in days back into the Days field", () => {
    expect(
      rotationFormValues({
        RotationEnabled: true,
        RotationLambdaARN: LAMBDA,
        RotationRules: { ScheduleExpression: "rate(30 days)" },
      }),
    ).toEqual({
      enabled: true,
      lambdaArn: LAMBDA,
      scheduleType: "days",
      days: "30",
      expression: "",
    });
    expect(rotationFormValues({ RotationRules: { AutomaticallyAfterDays: 7 } }).days).toBe("7");
  });

  it("keeps any other expression as an expression", () => {
    const values = rotationFormValues({
      RotationRules: { ScheduleExpression: "cron(0 12 * * ? *)" },
    });
    expect(values.scheduleType).toBe("expression");
    expect(values.expression).toBe("cron(0 12 * * ? *)");
  });

  it("reads a one-day rate as days and an hourly rate as an expression", () => {
    expect(
      rotationFormValues({ RotationRules: { ScheduleExpression: "rate(1 day)" } }),
    ).toMatchObject({ scheduleType: "days", days: "1", expression: "" });
    expect(
      rotationFormValues({ RotationRules: { ScheduleExpression: "rate(4 hours)" } }),
    ).toMatchObject({
      scheduleType: "expression",
      days: DEFAULT_ROTATION_DAYS,
      expression: "rate(4 hours)",
    });
  });

  it("starts with rotation off and 30 days when nothing is set", () => {
    expect(rotationFormValues({ RotationEnabled: false })).toEqual({
      enabled: false,
      lambdaArn: "",
      scheduleType: "days",
      days: "30",
      expression: "",
    });
  });
});

describe("readableText", () => {
  it("indents one-line JSON such as the rds! secret of RDS", () => {
    expect(readableText('{"host":"172.28.0.2","port":7002}')).toBe(
      '{\n  "host": "172.28.0.2",\n  "port": 7002\n}',
    );
  });

  // Copy copies the shown text: formatting that changes the value would hand the app a wrong value
  it("keeps the text as stored when formatting would change it", () => {
    for (const text of [
      '{"id":12345678901234567890}',
      '{"a":"1","a":"2"}',
      '{\n    "already": "formatted"\n}',
      "not json",
      "api-key-123",
    ]) {
      expect(readableText(text), text).toBe(text);
    }
  });
});

describe("secretValueOf", () => {
  const entries = [{ key: "u", value: "a" }];

  it("saves key/value as a JSON object and plaintext as typed", () => {
    expect(secretValueOf({ type: "keyValue", entries, plaintext: "x" })).toBe('{"u":"a"}');
    expect(secretValueOf({ type: "plaintext", entries, plaintext: " x\n" })).toBe(" x\n");
  });
});

function client(described: object = {}) {
  const secrets = new SecretsManagerClient({ region: "us-east-1" });
  const sent: string[] = [];
  vi.spyOn(secrets, "send").mockImplementation(((command: { constructor: { name: string } }) => {
    sent.push(command.constructor.name);
    return Promise.resolve(command.constructor.name === "DescribeSecretCommand" ? described : {});
  }) as never);
  return { secrets, sent };
}

describe("saveRotation", () => {
  const values = rotationSchema.parse({
    enabled: true,
    lambdaArn: "arn:aws:lambda:us-east-1:000000000000:function:rotate",
    scheduleType: "days",
    days: "1",
    expression: "",
  });
  const off = { ...values, enabled: false };

  it("configures rotation when on, cancels it only when it was on", async () => {
    const cases = [
      { values, wasEnabled: false, sent: ["RotateSecretCommand"] },
      { values: off, wasEnabled: true, sent: ["CancelRotateSecretCommand"] },
      { values: off, wasEnabled: false, sent: [] },
    ];
    for (const { values: input, wasEnabled, sent: expected } of cases) {
      const { secrets, sent } = client();
      await saveRotation(secrets, "app/db", input, wasEnabled);
      expect(sent).toEqual(expected);
    }
  });
});

describe("rotateNow", () => {
  it("refuses a secret without a rotation function and doesn't rotate", async () => {
    const { secrets, sent } = client({});
    await expect(rotateNow(secrets, "app/db")).rejects.toThrow(ROTATION_FUNCTION_REQUIRED);
    expect(sent).toEqual(["DescribeSecretCommand"]);
  });

  it("rotates with the saved function", async () => {
    const { secrets, sent } = client({ RotationLambdaARN: "arn:aws:lambda:x" });
    await rotateNow(secrets, "app/db");
    expect(sent).toEqual(["DescribeSecretCommand", "RotateSecretCommand"]);
  });
});
