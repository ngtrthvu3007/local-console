import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { DESIRED_COUNT, RESOURCE_NAME_RULE, TASK_COUNT } from "#services/ecs/constants.ts";
import {
  createClusterSchema,
  parseCommand,
  runTaskSchema,
  serviceSchema,
  taskDefinitionFormSchema,
  taskDefinitionJsonSchema,
  updateServiceSchema,
  type RunTaskForm,
} from "#services/ecs/schemas.ts";

const MAX_NAME = "a".repeat(255);
const COMMAND = '["sh","-c","echo hi"]';
const COMMAND_RULE = `Enter a JSON array of strings, for example ${COMMAND}.`;
const TASK_COUNT_RULE = `Enter a whole number from ${TASK_COUNT.min} to ${TASK_COUNT.max}.`;
const DESIRED_COUNT_RULE = `Enter a whole number from ${DESIRED_COUNT.min} to ${DESIRED_COUNT.max} tasks.`;

const messagesOf = (schema: z.ZodType, value: unknown) =>
  schema.safeParse(value).error?.issues.map((issue) => issue.message) ?? [];

const definition = (fields: Record<string, unknown>) =>
  JSON.stringify({ family: "api", containerDefinitions: [{ name: "main" }], ...fields });

const RUN_TASK: RunTaskForm = {
  cluster: "app",
  family: "api",
  revision: "3",
  count: "1",
  subnets: ["subnet-a"],
  securityGroups: [],
  overrides: [{ container: "main", command: "", environment: [] }],
};

const override = (fields: Partial<RunTaskForm["overrides"][number]>) => ({
  ...RUN_TASK,
  overrides: [{ ...RUN_TASK.overrides[0], ...fields }],
});

const SERVICE = {
  name: "api",
  family: "api",
  revision: "1",
  desiredCount: "1",
  subnets: ["subnet-a"],
  securityGroups: [],
};

describe("parseCommand", () => {
  it("is undefined for blank text", () => {
    expect(parseCommand("   ")).toBeUndefined();
  });

  it("reads a JSON array of strings", () => {
    expect(parseCommand(COMMAND)).toEqual(["sh", "-c", "echo hi"]);
    expect(parseCommand("[]")).toEqual([]);
  });

  it("is undefined for JSON that isn't an array of strings", () => {
    expect(parseCommand('{"a":1}')).toBeUndefined();
    expect(parseCommand("[1,2]")).toBeUndefined();
  });

  it("is undefined for text that isn't JSON", () => {
    expect(parseCommand("sh -c 'echo hi'")).toBeUndefined();
  });
});

describe("createClusterSchema", () => {
  it("accepts letters, numbers, hyphens and underscores up to 255 characters", () => {
    expect(messagesOf(createClusterSchema, { name: "my_app-1" })).toEqual([]);
    expect(messagesOf(createClusterSchema, { name: MAX_NAME })).toEqual([]);
  });

  it("trims the name", () => {
    expect(createClusterSchema.parse({ name: "  app  " })).toEqual({ name: "app" });
  });

  it("rejects an empty, too long or badly named cluster", () => {
    for (const name of ["", "   ", `${MAX_NAME}a`, "bad name!", "app.v2"]) {
      expect(messagesOf(createClusterSchema, { name })).toEqual([RESOURCE_NAME_RULE]);
    }
  });
});

describe("taskDefinitionJsonSchema", () => {
  it("parses the JSON and keeps fields it doesn't check", () => {
    expect(taskDefinitionJsonSchema.parse(`  ${definition({ cpu: "256" })}  `)).toEqual({
      family: "api",
      containerDefinitions: [{ name: "main" }],
      cpu: "256",
    });
  });

  it("asks for JSON when empty", () => {
    expect(messagesOf(taskDefinitionJsonSchema, "  ")).toEqual(["Enter the task definition JSON."]);
  });

  it("rejects invalid JSON and JSON that isn't an object", () => {
    const [syntax] = messagesOf(taskDefinitionJsonSchema, "{");
    expect(syntax).toMatch(/^Invalid JSON: /);
    expect(messagesOf(taskDefinitionJsonSchema, "[]")).toEqual(["Must be a JSON object."]);
  });

  it("checks the family name", () => {
    expect(messagesOf(taskDefinitionJsonSchema, definition({ family: "bad name!" }))).toEqual([
      RESOURCE_NAME_RULE,
    ]);
  });

  it("needs at least one container definition", () => {
    expect(messagesOf(taskDefinitionJsonSchema, definition({ containerDefinitions: [] }))).toEqual([
      "Add at least one container definition.",
    ]);
    const issues = taskDefinitionJsonSchema.safeParse('{"family":"api"}').error?.issues;
    expect(issues?.map((issue) => issue.path)).toEqual([["containerDefinitions"]]);
  });
});

describe("taskDefinitionFormSchema", () => {
  it("checks the json field", () => {
    expect(taskDefinitionFormSchema.parse({ json: definition({}) }).json.family).toBe("api");
    const issues = taskDefinitionFormSchema.safeParse({ json: "" }).error?.issues;
    expect(issues?.map(({ path, message }) => ({ path, message }))).toEqual([
      { path: ["json"], message: "Enter the task definition JSON." },
    ]);
  });
});

describe("runTaskSchema", () => {
  it("turns the form into run task values", () => {
    expect(
      runTaskSchema.parse({
        ...override({ command: COMMAND, environment: [{ key: " STAGE ", value: "local" }] }),
        count: TASK_COUNT.max,
      }),
    ).toEqual({
      ...RUN_TASK,
      count: TASK_COUNT.max,
      overrides: [
        {
          container: "main",
          command: ["sh", "-c", "echo hi"],
          environment: [{ key: "STAGE", value: "local" }],
        },
      ],
    });
  });

  it("sends no command override for a blank command", () => {
    expect(runTaskSchema.parse(override({ command: "  " })).overrides[0].command).toBeUndefined();
  });

  it("rejects a command that isn't a JSON array of strings", () => {
    expect(messagesOf(runTaskSchema, override({ command: "sh -c" }))).toEqual([COMMAND_RULE]);
    expect(messagesOf(runTaskSchema, override({ command: "[1]" }))).toEqual([COMMAND_RULE]);
  });

  it("needs a name for each environment variable", () => {
    expect(
      messagesOf(runTaskSchema, override({ environment: [{ key: " ", value: "x" }] })),
    ).toEqual(["Enter a name."]);
  });

  it("needs a cluster, task definition and revision", () => {
    expect(messagesOf(runTaskSchema, { ...RUN_TASK, cluster: "" })).toEqual(["Choose a cluster."]);
    expect(messagesOf(runTaskSchema, { ...RUN_TASK, family: "" })).toEqual([
      "Choose a task definition.",
    ]);
    expect(messagesOf(runTaskSchema, { ...RUN_TASK, revision: "" })).toEqual([
      "Choose a revision.",
    ]);
  });

  it("needs a task count in range", () => {
    expect(runTaskSchema.parse({ ...RUN_TASK, count: String(TASK_COUNT.min) }).count).toBe(
      TASK_COUNT.min,
    );
    for (const count of [String(TASK_COUNT.min - 1), String(TASK_COUNT.max + 1), "1.5", ""]) {
      expect(messagesOf(runTaskSchema, { ...RUN_TASK, count })).toEqual([TASK_COUNT_RULE]);
    }
  });

  it("needs at least one subnet", () => {
    expect(messagesOf(runTaskSchema, { ...RUN_TASK, subnets: [] })).toEqual([
      "Choose at least one subnet.",
    ]);
  });
});

describe("serviceSchema", () => {
  it("accepts a service with zero tasks", () => {
    expect(serviceSchema.parse({ ...SERVICE, desiredCount: "0" })).toEqual({
      ...SERVICE,
      desiredCount: 0,
    });
  });

  it("checks the service name", () => {
    expect(messagesOf(serviceSchema, { ...SERVICE, name: "bad name!" })).toEqual([
      RESOURCE_NAME_RULE,
    ]);
  });

  it("needs a desired count in range, in tasks", () => {
    expect(serviceSchema.parse({ ...SERVICE, desiredCount: DESIRED_COUNT.max }).desiredCount).toBe(
      DESIRED_COUNT.max,
    );
    expect(messagesOf(serviceSchema, { ...SERVICE, desiredCount: DESIRED_COUNT.max + 1 })).toEqual([
      DESIRED_COUNT_RULE,
    ]);
  });

  it("needs a task definition, revision and subnet", () => {
    expect(
      messagesOf(serviceSchema, { ...SERVICE, family: "", revision: "", subnets: [] }),
    ).toEqual(["Choose a task definition.", "Choose a revision.", "Choose at least one subnet."]);
  });
});

describe("updateServiceSchema", () => {
  const UPDATE = { desiredCount: "2", family: "api", revision: "3" };

  it("reads the new desired count and revision", () => {
    expect(updateServiceSchema.parse(UPDATE)).toEqual({ ...UPDATE, desiredCount: 2 });
  });

  it("rejects a desired count out of range and an empty task definition", () => {
    expect(
      messagesOf(updateServiceSchema, { desiredCount: "-1", family: "", revision: "" }),
    ).toEqual([DESIRED_COUNT_RULE, "Choose a task definition.", "Choose a revision."]);
  });
});
