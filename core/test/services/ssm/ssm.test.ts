import { describe, expect, it, vi } from "vitest";
import { SSMClient } from "@aws-sdk/client-ssm";
import { chunks } from "#shared/aws/pagination.ts";
import { awsManagedAlias } from "#services/kms/keys.ts";
import {
  PARAMETER_TYPES,
  SECURE_STRING,
  SSM_KEY_SERVICE,
  STRING_LIST,
} from "#services/ssm/constants.ts";
import { parameterFormValues } from "#services/ssm/schemas.ts";
import { ssmRoutes } from "#services/ssm/paths.ts";
import {
  PATH_START_MESSAGE,
  VALUE_TOO_LARGE_MESSAGE,
  parameterPathSchema,
  parameterSchema,
} from "#services/ssm/schemas.ts";
import { getParameterHistory, listParametersByPath } from "#services/ssm/operations/parameters.ts";

const firstMessage = (result: { success: boolean; error?: { issues: { message: string }[] } }) =>
  result.error?.issues[0]?.message;

describe("parameter routes", () => {
  it("puts the parameter name in the query string", () => {
    expect(ssmRoutes.parameter("/app/dev/db-host")).toBe(
      "/ssm/parameters/detail?name=%2Fapp%2Fdev%2Fdb-host",
    );
    expect(ssmRoutes.parameter("db-host", "history")).toBe(
      "/ssm/parameters/detail?name=db-host&tab=history",
    );
    expect(ssmRoutes.parameter("db-host", "details")).toBe("/ssm/parameters/detail?name=db-host");
    expect(ssmRoutes.editParameter("db-host")).toBe("/ssm/parameters/edit?name=db-host");
  });
});

describe("parameterFormValues", () => {
  const parameter = { Name: "n", Value: "v", Type: "SecureString" as const };

  it("turns the default key into the empty default option and keeps others", () => {
    const details = { parameter, description: "d" };
    expect(
      parameterFormValues("n", { ...details, keyId: awsManagedAlias(SSM_KEY_SERVICE) }).keyId,
    ).toBe("");
    expect(parameterFormValues("n", { ...details, keyId: "alias/mine" })).toEqual({
      name: "n",
      description: "d",
      type: "SecureString",
      value: "v",
      keyId: "alias/mine",
    });
  });

  it("falls back to String when the type is missing", () => {
    const form = parameterFormValues("n", {
      parameter: { Name: "n", Value: "v" },
      description: "",
      keyId: "",
    });
    expect(form.type).toBe("String");
  });
});

describe("parameterSchema", () => {
  const check = (name: string, editing = false) =>
    parameterSchema(editing).safeParse({
      name,
      description: "",
      type: "String",
      value: "v",
      keyId: "",
    });

  it("keeps the KMS key of a SecureString, alias included", () => {
    const base = { name: "pw", description: "", type: "SecureString", value: "v" };
    expect(parameterSchema(true).parse({ ...base, keyId: "alias/aws/ssm" }).keyId).toBe(
      "alias/aws/ssm",
    );
    expect(parameterSchema(false).safeParse({ ...base, keyId: "k1" }).success).toBe(false);
  });

  it("limits the value to 4 KB, counted in bytes", () => {
    const base = { name: "n", description: "", type: "String", keyId: "" };
    const parse = (value: string) => parameterSchema(false).safeParse({ ...base, value });
    expect(parse("a".repeat(4096)).success).toBe(true);
    expect(firstMessage(parse("a".repeat(4097)))).toBe(VALUE_TOO_LARGE_MESSAGE);
    expect(firstMessage(parse("é".repeat(2049)))).toBe(VALUE_TOO_LARGE_MESSAGE);
  });

  it("accepts plain and path names", () => {
    expect(check("db-host").success).toBe(true);
    expect(check("/app/dev/db_host.v1").success).toBe(true);
  });

  it("rejects a path that doesn't start with /, other characters and empty names", () => {
    expect(firstMessage(check("app/dev"))).toBe("A name with / must start with /.");
    expect(check("a b").success).toBe(false);
    expect(firstMessage(check(""))).toBe("Enter a parameter name.");
  });

  it("doesn't check the locked name when editing", () => {
    expect(check("", true).success).toBe(true);
  });

  it("keeps the locked name as is and trims a new name", () => {
    expect(check(" app/dev ", true).data?.name).toBe(" app/dev ");
    expect(check(" /app/dev ").data?.name).toBe("/app/dev");
  });

  it("explains a name with characters SSM doesn't allow", () => {
    expect(firstMessage(check("/app/db host"))).toBe("Use only letters, numbers and _ . - /");
  });

  it("accepts every parameter type and trims the description", () => {
    const base = { name: "n", description: " Hosts ", value: "a,b", keyId: "" };
    for (const type of Object.keys(PARAMETER_TYPES))
      expect(parameterSchema(false).parse({ ...base, type }).description, type).toBe("Hosts");
    expect(parameterSchema(false).safeParse({ ...base, type: "Integer" }).success).toBe(false);
  });

  it("keeps a StringList value as typed", () => {
    expect(
      parameterSchema(false).parse({
        name: "/app/hosts",
        description: "",
        type: STRING_LIST,
        value: "a, b,c",
        keyId: "",
      }).value,
    ).toBe("a, b,c");
  });

  it("explains a SecureString key that isn't a KMS key", () => {
    expect(
      firstMessage(
        parameterSchema(false).safeParse({
          name: "/app/pw",
          description: "",
          type: SECURE_STRING,
          value: "v",
          keyId: "orders",
        }),
      ),
    ).toBe("Enter a KMS key ID, ARN or alias.");
  });

  it("needs a value", () => {
    expect(
      firstMessage(
        parameterSchema(false).safeParse({ name: "n", description: "", type: "String", value: "" }),
      ),
    ).toBe("Enter a value.");
  });
});

describe("chunks", () => {
  it("splits into batches", () => {
    expect(chunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunks([], 10)).toEqual([]);
  });
});

function fakeSsm(pages: object[]) {
  const ssm = new SSMClient({ region: "us-east-1" });
  const inputs: object[] = [];
  let call = 0;
  vi.spyOn(ssm, "send").mockImplementation((async (command: { input: object }) => {
    inputs.push(command.input);
    return pages[call++];
  }) as never);
  return { ssm, inputs };
}

describe("getParameterHistory", () => {
  it("reads every page and puts the newest version first", async () => {
    const { ssm, inputs } = fakeSsm([
      { Parameters: [{ Version: 1 }, { Version: 2 }], NextToken: "t" },
      { Parameters: [{ Version: 3 }] },
    ]);

    const history = await getParameterHistory(ssm, "/app/db-host");

    expect(history.map((entry) => entry.Version)).toEqual([3, 2, 1]);
    expect(inputs[0]).toMatchObject({ Name: "/app/db-host", WithDecryption: true });
  });
});

describe("listParametersByPath", () => {
  it("reads every page, decrypted, with or without subpaths", async () => {
    const { ssm, inputs } = fakeSsm([
      { Parameters: [{ Name: "/app/a" }], NextToken: "t" },
      { Parameters: [{ Name: "/app/b" }] },
    ]);

    const parameters = await listParametersByPath(ssm, "/app", true);

    expect(parameters.map((parameter) => parameter.Name)).toEqual(["/app/a", "/app/b"]);
    expect(inputs[0]).toMatchObject({ Path: "/app", Recursive: true, WithDecryption: true });
  });
});

describe("parameterPathSchema", () => {
  const message = (path: string) => parameterPathSchema.safeParse(path).error?.issues[0]?.message;

  it("accepts an empty path and paths with or without a trailing /", () => {
    expect(message("")).toBeUndefined();
    expect(message("/app/dev")).toBeUndefined();
    expect(message("/app/dev/")).toBeUndefined();
  });

  it("explains a path that doesn't start with / or has other characters", () => {
    expect(message("app/dev")).toBe(PATH_START_MESSAGE);
    expect(message("/app dev")).toBe("Use only letters, numbers and _ . - /");
  });
});
