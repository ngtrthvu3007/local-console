import { describe, expect, it } from "vitest";
import { APP_DATA_WARNING, DEFAULT_GROUPS, MCP_MAX_TEXT_CHARS } from "../../src/mcp/constants.ts";
import { SSM_TOOLS } from "../../src/mcp/tools/ssm.ts";
import { toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf, run: kitRun } = toolKit(SSM_TOOLS);

const MISSING = Object.assign(new Error("missing"), { name: "ParameterNotFound" });
const NAME = "/app/dev/db-host";

const run = (name: string, input: unknown, ssm: object) => kitRun(name, input, { ssm });

describe("SSM tools", () => {
  it("has the 3 tools of the spec", () => {
    expect(SSM_TOOLS.tools.map((item) => item.name)).toEqual([
      "ssm_read_parameter",
      "ssm_put_parameter",
      "ssm_delete_parameter",
    ]);
  });

  it("is not a default group", () => {
    expect(DEFAULT_GROUPS).not.toContain(SSM_TOOLS.id);
  });

  it("marks the read and destructive tools", () => {
    expect(namesWith("readOnlyHint")).toEqual(["ssm_read_parameter"]);
    expect(namesWith("destructiveHint")).toEqual(["ssm_delete_parameter"]);
  });

  it("says SecureString values come only from method value, and warns about lost history", () => {
    expect(tool("ssm_read_parameter").description).toMatch(/SecureString.*method value/);
    expect(tool("ssm_delete_parameter").description).toMatch(/version history/);
  });

  it("warns that parameter values are app data", () => {
    expect(tool("ssm_read_parameter").description).toContain(APP_DATA_WARNING);
  });

  it("needs a parameter for get and history, a path for by_path", () => {
    expect(messagesOf("ssm_read_parameter", { method: "get" })).toEqual([
      'Enter parameter for method "get".',
    ]);
    expect(messagesOf("ssm_read_parameter", { method: "history" })).toEqual([
      'Enter parameter for method "history".',
    ]);
    expect(messagesOf("ssm_read_parameter", { method: "by_path" })).toEqual([
      'Enter path for method "by_path".',
    ]);
    expect(messagesOf("ssm_read_parameter", { method: "list" })).toBeUndefined();
  });
});

describe("ssm_read_parameter", () => {
  it("lists parameters without their value, filtered by search", async () => {
    const result = await run(
      "ssm_read_parameter",
      { method: "list", search: "db" },
      {
        listParameters: async () => [
          { Name: NAME, Type: "String", Version: 1, Description: "d", Value: "leak" },
          { Name: "/app/dev/other", Type: "String", Version: 1 },
        ],
      },
    );

    expect(result.structuredContent).toEqual({
      items: [{ name: NAME, type: "String", version: 1, description: "d" }],
      consoleUrl: "/ssm/parameters",
    });
  });

  it("gets one SecureString without its value, with hasValue", async () => {
    const result = await run(
      "ssm_read_parameter",
      { method: "get", parameter: NAME },
      {
        getParameter: async () => ({
          parameter: { Name: NAME, ARN: "arn:x", Type: "SecureString", Value: "s3", Version: 2 },
          description: "d",
          keyId: "alias/aws/ssm",
        }),
      },
    );

    expect(result.structuredContent).toEqual({
      name: NAME,
      arn: "arn:x",
      type: "SecureString",
      hasValue: true,
      description: "d",
      keyId: "alias/aws/ssm",
      version: 2,
      consoleUrl: `/ssm/parameters/detail?name=${encodeURIComponent(NAME)}`,
    });
  });

  it("gets a String with its value", async () => {
    const result = await run(
      "ssm_read_parameter",
      { method: "get", parameter: NAME },
      {
        getParameter: async () => ({
          parameter: { Name: NAME, Type: "String", Value: "db", Version: 1 },
          description: "",
          keyId: "",
        }),
      },
    );
    expect(result.structuredContent).toMatchObject({ value: "db" });
    expect(result.structuredContent).not.toHaveProperty("hasValue");
  });

  it("gives the decrypted value of one parameter only on method value", async () => {
    const result = await run(
      "ssm_read_parameter",
      { method: "value", parameter: NAME },
      {
        getParameter: async () => ({
          parameter: { Name: NAME, Type: "SecureString", Value: "s3", Version: 2 },
          description: "",
          keyId: "",
        }),
      },
    );
    expect(result.structuredContent).toMatchObject({
      name: NAME,
      type: "SecureString",
      value: "s3",
    });
    expect(messagesOf("ssm_read_parameter", { method: "value" })).toEqual([
      'Enter parameter for method "value".',
    ]);
  });

  it("keeps a SecureString value out of history and by_path, a String keeps it", async () => {
    const history = await run(
      "ssm_read_parameter",
      { method: "history", parameter: NAME },
      { getParameterHistory: async () => [{ Version: 1, Type: "SecureString", Value: "s3" }] },
    );
    expect(history.content[0].text).not.toContain("s3");
    expect(history.structuredContent?.items).toEqual([
      { type: "SecureString", version: 1, hasValue: true },
    ]);

    const byPath = await run(
      "ssm_read_parameter",
      { method: "by_path", path: "/app" },
      {
        listParametersByPath: async () => [
          { Name: "/app/a", Type: "String", Value: "plain", Version: 1 },
          { Name: "/app/b", Type: "SecureString", Value: "s3", Version: 1 },
        ],
      },
    );
    expect(byPath.content[0].text).not.toContain("s3");
    expect(byPath.structuredContent?.items).toEqual([
      { name: "/app/a", type: "String", value: "plain", version: 1 },
      { name: "/app/b", type: "SecureString", hasValue: true, version: 1 },
    ]);
  });

  it("reads a parameter by ARN like by name", async () => {
    const arn = `arn:aws:ssm:us-east-1:000000000000:parameter${NAME}`;
    const asked: string[] = [];
    const ssm = {
      getParameter: async (name: string) => {
        asked.push(name);
        return {
          parameter: { Name: NAME, ARN: arn, Type: "SecureString", Value: "v" },
          description: "",
          keyId: name === NAME ? "alias/aws/ssm" : "",
        };
      },
      getParameterHistory: async (name: string) => {
        asked.push(name);
        return [{ Version: 1, Value: "v" }];
      },
    };

    const get = await run("ssm_read_parameter", { method: "get", parameter: arn }, ssm);
    expect(get.structuredContent).toMatchObject({
      name: NAME,
      keyId: "alias/aws/ssm",
      consoleUrl: `/ssm/parameters/detail?name=${encodeURIComponent(NAME)}`,
    });
    await run("ssm_read_parameter", { method: "history", parameter: arn }, ssm);
    expect(asked).toEqual([arn, NAME, arn, NAME]);
  });

  it("fails when a value is too large for MCP", async () => {
    const result = await run(
      "ssm_read_parameter",
      { method: "get", parameter: NAME },
      {
        getParameter: async () => ({
          parameter: { Name: NAME, Value: "a".repeat(MCP_MAX_TEXT_CHARS + 1) },
          description: "",
          keyId: "",
        }),
      },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(
      /^Parameter value is too large for MCP, use the console: /,
    );
  });

  it("links history to the History tab and reads by path with the path in the link", async () => {
    const history = await run(
      "ssm_read_parameter",
      { method: "history", parameter: NAME },
      { getParameterHistory: async () => [{ Version: 2, Type: "String", Value: "v" }] },
    );
    expect(history.structuredContent).toMatchObject({
      items: [{ version: 2, type: "String", value: "v" }],
      consoleUrl: `/ssm/parameters/detail?name=${encodeURIComponent(NAME)}&tab=history`,
    });

    const byPath = await run(
      "ssm_read_parameter",
      { method: "by_path", path: "/app/dev", recursive: true },
      {
        listParametersByPath: async () => [{ Name: NAME, Type: "String", Value: "v", Version: 1 }],
      },
    );
    expect(byPath.structuredContent).toMatchObject({
      items: [{ name: NAME, value: "v" }],
      consoleUrl: "/ssm/parameters?path=%2Fapp%2Fdev&recursive=1",
    });
  });

  it("explains a path without a leading /", async () => {
    const result = await run(
      "ssm_read_parameter",
      { method: "by_path", path: "app/dev" },
      { listParametersByPath: async () => [] },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("A path starts with /.");
  });
});

describe("ssm_put_parameter", () => {
  it.each([
    ["a new String", undefined],
    ["an existing String", "String"],
  ])("refuses keyId on %s, which would drop it", async (_case, Type) => {
    const putParameter = async () => {
      throw new Error("must not save");
    };
    const getParameter = async () => {
      if (!Type) throw Object.assign(new Error("x"), { name: "ParameterNotFound" });
      return { parameter: { Name: NAME, Type, Value: "v" }, description: "", keyId: "" };
    };
    const result = await run(
      "ssm_put_parameter",
      { parameter: NAME, value: "db", keyId: "alias/app" },
      { getParameter, putParameter },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("Set type to SecureString to use keyId.");
  });

  it("creates a missing parameter with the form defaults", async () => {
    const puts: unknown[][] = [];
    const result = await run(
      "ssm_put_parameter",
      { parameter: NAME, value: "db" },
      {
        getParameter: async () => {
          throw MISSING;
        },
        putParameter: async (...args: unknown[]) => {
          puts.push(args);
          return { Version: 1 };
        },
      },
    );

    expect(puts).toEqual([
      [{ name: NAME, description: "", type: "String", value: "db", keyId: "" }, false],
    ]);
    expect(result.structuredContent).toMatchObject({ parameter: NAME, created: true, version: 1 });
  });

  it("keeps type, description and key of an existing parameter when only value is sent", async () => {
    const puts: unknown[][] = [];
    const result = await run(
      "ssm_put_parameter",
      { parameter: NAME, value: "new" },
      {
        getParameter: async () => ({
          parameter: { Name: NAME, Type: "SecureString", Value: "old" },
          description: "the password",
          keyId: "alias/mine",
        }),
        putParameter: async (...args: unknown[]) => {
          puts.push(args);
          return { Version: 2 };
        },
      },
    );

    expect(puts).toEqual([
      [
        {
          name: NAME,
          description: "the password",
          type: "SecureString",
          value: "new",
          keyId: "alias/mine",
        },
        true,
      ],
    ]);
    expect(result.structuredContent).toMatchObject({ created: false, version: 2 });
  });

  it("refuses a value over 4 KB", () => {
    expect(messagesOf("ssm_put_parameter", { parameter: NAME, value: "a".repeat(4097) })).toEqual([
      "Use at most 4 KB: AWS refuses a bigger value.",
    ]);
  });
});

describe("ssm_delete_parameter", () => {
  it("reports names that don't exist", async () => {
    const result = await run(
      "ssm_delete_parameter",
      { parameters: ["/a", "/b"] },
      { deleteParameters: async () => ({ count: 1, failures: ["/b: not found"] }) },
    );

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({ count: 1, failures: ["/b: not found"] });
  });
});
