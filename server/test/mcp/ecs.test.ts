import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { Service, Task, TaskDefinition } from "@aws-sdk/client-ecs";
import {
  DELETE_CLUSTERS_NOTE,
  NO_AWSLOGS_TEXT,
  ROLLING_UPDATE_NOTE,
  STOP_TASKS_NOTE,
  TASKS_NOT_KEPT,
  ZERO_DESIRED_NOTE,
  type RevisionRow,
} from "@localconsole/core/ecs";
import { DEFAULT_GROUPS } from "../../src/mcp/constants.ts";
import { ECS_TOOLS } from "../../src/mcp/tools/ecs.ts";
import { dataOf, toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf, run: kitRun } = toolKit(ECS_TOOLS);

const TD = "arn:aws:ecs:us-east-1:000000000000:task-definition";
const TASK_ARN = "arn:aws:ecs:us-east-1:000000000000:task/app/abc123";
const CLUSTER_ARN = "arn:aws:ecs:us-east-1:000000000000:cluster/app";
const DEFAULTS = { subnets: ["subnet-default"], securityGroups: ["sg-default"] };

const revisionRow = (revision: number, status: RevisionRow["status"]): RevisionRow => ({
  arn: `${TD}/api:${revision}`,
  family: "api",
  revision,
  status,
});
const REVISIONS = [revisionRow(3, "INACTIVE"), revisionRow(2, "ACTIVE"), revisionRow(1, "ACTIVE")];

const SERVICE: Service = {
  serviceName: "web",
  serviceArn: "arn:aws:ecs:us-east-1:000000000000:service/app/web",
  status: "ACTIVE",
  desiredCount: 0,
  runningCount: 0,
  pendingCount: 0,
  launchType: "FARGATE",
  taskDefinition: `${TD}/api:1`,
  networkConfiguration: { awsvpcConfiguration: { subnets: ["subnet-a"], securityGroups: [] } },
  deployments: [{ status: "PRIMARY", taskDefinition: `${TD}/api:1`, desiredCount: 0 }],
  events: [{ createdAt: new Date("2026-12-15T00:00:00Z"), message: "steady" }],
};

const RUNTIME_ID = "d56c3ff90ce4a1b2c3d4e5f60718293a";

const TASK: Task = {
  taskArn: TASK_ARN,
  clusterArn: CLUSTER_ARN,
  taskDefinitionArn: `${TD}/api:2`,
  lastStatus: "STOPPED",
  desiredStatus: "STOPPED",
  group: "family:api",
  containers: [
    {
      name: "main",
      exitCode: 0,
      lastStatus: "STOPPED",
      image: "busybox",
      runtimeId: "0f1e2d3c4b5a69788796a5b4c3d2e1f0",
    },
    { name: "side", lastStatus: "RUNNING", runtimeId: RUNTIME_ID },
  ],
  overrides: {
    containerOverrides: [
      { name: "main", command: ["sh", "-c", "echo hi"], environment: [{ name: "A", value: "1" }] },
    ],
  },
};

const awslogs = (name: string) => ({
  name,
  logConfiguration: {
    logDriver: "awslogs" as const,
    options: { "awslogs-group": "/ecs/api", "awslogs-stream-prefix": "ecs" },
  },
});

const DEFINITION: TaskDefinition = {
  taskDefinitionArn: `${TD}/api:2`,
  family: "api",
  revision: 2,
  status: "ACTIVE",
  containerDefinitions: [{ name: "plain" }, awslogs("main"), awslogs("side")],
};

interface Options {
  groupExists?: boolean;
  events?: { timestamp: number; message: string }[];
  backwardToken?: string;
}

function services(sent: [string, unknown][] = [], options: Options = {}) {
  const { groupExists = true, events = [], backwardToken } = options;
  return {
    region: "us-east-1",
    ec2: {
      listNetworkOptions: async () => ({ subnets: [], securityGroups: [], defaults: DEFAULTS }),
    },
    logs: {
      logGroupExists: async () => groupExists,
      getStreamEventsPage: async (input: unknown) => {
        sent.push(["getStreamEventsPage", input]);
        return { events, backwardToken };
      },
    },
    ecs: {
      listClusters: async () => [
        { name: "app", arn: CLUSTER_ARN, activeServices: 1, runningTasks: 2, pendingTasks: 0 },
      ],
      getCluster: async (name: string) =>
        name === "app"
          ? { clusterName: "app", clusterArn: CLUSTER_ARN, activeServicesCount: 1 }
          : null,
      createCluster: async (name: string) => name,
      deleteClusters: async (names: string[]) => ({ count: names.length, failures: [] }),
      listServices: async () => [SERVICE],
      getService: async (_cluster: string, name: string) => (name === "web" ? SERVICE : null),
      createService: async (cluster: string, values: unknown) => {
        sent.push(["createService", { cluster, values }]);
        return "web";
      },
      updateService: async (_cluster: string, _service: string, update: unknown) => {
        sent.push(["updateService", update]);
      },
      deleteServices: async (_cluster: string, names: string[]) => ({
        count: names.length,
        failures: [],
      }),
      listTasks: async (_cluster: string, filter: unknown) => {
        sent.push(["listTasks", filter]);
        return [TASK];
      },
      getTask: async (_cluster: string, task: string) =>
        task === "abc123" || task === TASK_ARN ? TASK : null,
      runTask: async (input: unknown) => {
        sent.push(["runTask", input]);
        return { tasks: [TASK], count: 1, failures: [] };
      },
      stopTasks: async (_cluster: string, tasks: string[]) => ({
        count: tasks.length,
        failures: [],
      }),
      listFamilies: async (status: string) => (status === "ACTIVE" ? ["api"] : ["old"]),
      listRevisions: async (family: string) => (family === "api" ? REVISIONS : []),
      getTaskDefinition: async (family: string, revision: number) =>
        family === "api" && revision === 2 ? DEFINITION : null,
      registerTaskDefinition: async (input: unknown) => {
        sent.push(["registerTaskDefinition", input]);
        return { family: "api", revision: 4 };
      },
      deregisterRevisions: async (arns: string[]) => {
        sent.push(["deregisterRevisions", arns]);
        return { count: arns.length, failures: [] };
      },
      deleteRevisions: async (arns: string[]) => ({ count: arns.length, failures: [] }),
    },
  };
}

const run = (name: string, input: unknown, context: object = services()) =>
  kitRun(name, input, context);
const data = (...args: Parameters<typeof run>) => dataOf(run(...args));
const sentOf = (sent: [string, unknown][], call: string) =>
  sent.filter(([name]) => name === call).map(([, input]) => input);

describe("ecs tools", () => {
  it("lists the tools in the spec order with their annotations, off by default", () => {
    expect(ECS_TOOLS.tools.map(({ name }) => name)).toEqual([
      "ecs_read_cluster",
      "ecs_read_service",
      "ecs_read_task",
      "ecs_read_task_definition",
      "ecs_create_cluster",
      "ecs_delete_cluster",
      "ecs_create_service",
      "ecs_update_service",
      "ecs_delete_service",
      "ecs_run_task",
      "ecs_stop_task",
      "ecs_register_task_definition",
      "ecs_deregister_task_definition",
      "ecs_delete_task_definition",
    ]);
    expect(namesWith("readOnlyHint")).toHaveLength(4);
    expect(namesWith("destructiveHint")).toEqual([
      "ecs_delete_cluster",
      "ecs_delete_service",
      "ecs_stop_task",
      "ecs_deregister_task_definition",
      "ecs_delete_task_definition",
    ]);
    expect(tool("ecs_update_service").annotations.idempotentHint).toBe(true);
    expect(DEFAULT_GROUPS).not.toContain("ecs");
  });

  it("puts the UI notes in the descriptions", () => {
    expect(tool("ecs_read_task").description).toContain(TASKS_NOT_KEPT);
    expect(tool("ecs_delete_cluster").description).toContain(DELETE_CLUSTERS_NOTE);
    expect(tool("ecs_stop_task").description).toContain(STOP_TASKS_NOTE);
    expect(tool("ecs_update_service").description).toContain(ROLLING_UPDATE_NOTE);
    expect(tool("ecs_update_service").description).toContain(ZERO_DESIRED_NOTE);
  });
});

describe("ecs read tools", () => {
  it("reads clusters", async () => {
    expect((await data("ecs_read_cluster", { method: "list" })).items).toEqual([
      { cluster: "app", activeServices: 1, runningTasks: 2, pendingTasks: 0 },
    ]);
    expect(await data("ecs_read_cluster", { method: "get", cluster: "app" })).toMatchObject({
      cluster: "app",
      arn: CLUSTER_ARN,
    });
    const missing = await run("ecs_read_cluster", { method: "get", cluster: "nope" });
    expect(missing.content[0].text).toContain("Cluster nope not found.");
    expect(messagesOf("ecs_read_cluster", { method: "get" })).toEqual([
      'Enter cluster for method "get".',
    ]);
  });

  it("reads services with family and revision apart", async () => {
    expect((await data("ecs_read_service", { method: "list", cluster: "app" })).items).toEqual([
      {
        service: "web",
        status: "ACTIVE",
        desiredCount: 0,
        runningCount: 0,
        family: "api",
        revision: 1,
      },
    ]);
    const service = await data("ecs_read_service", {
      method: "get",
      cluster: "app",
      service: "web",
    });
    expect(service).toMatchObject({
      subnets: ["subnet-a"],
      deployments: [{ status: "PRIMARY", family: "api", revision: 1, desiredCount: 0 }],
      events: [{ message: "steady" }],
    });
    expect(service.securityGroups).toBeUndefined();
    const missing = await run("ecs_read_service", { method: "get", cluster: "app", service: "x" });
    expect(missing.content[0].text).toContain("Service x not found.");
  });

  it("lists running tasks by default and filters by service", async () => {
    const sent: [string, unknown][] = [];
    const listed = await data("ecs_read_task", { method: "list", cluster: "app" }, services(sent));
    expect(listed.items[0]).toMatchObject({
      task: "abc123",
      family: "api",
      revision: 2,
      containers: [{ name: "main", exitCode: 0 }, { name: "side" }],
    });
    await run("ecs_read_task", { method: "list", cluster: "app", service: "web" }, services(sent));
    expect(sentOf(sent, "listTasks")).toEqual([
      { desiredStatus: "RUNNING", serviceName: undefined },
      { desiredStatus: "RUNNING", serviceName: "web" },
    ]);
    const bad = await run("ecs_read_task", { method: "list", cluster: "app", nextToken: "abc" });
    expect(bad.isError).toBe(true);
  });

  it("reads a task with the overrides of its run and the ID of each running container", async () => {
    const task = await data("ecs_read_task", { method: "get", cluster: "app", task: TASK_ARN });
    expect(task).toMatchObject({ arn: TASK_ARN, cluster: "app", group: "family:api" });
    expect(task.containers).toEqual([
      {
        name: "main",
        exitCode: 0,
        lastStatus: "STOPPED",
        image: "busybox",
        command: ["sh", "-c", "echo hi"],
        environment: { A: "1" },
      },
      { name: "side", lastStatus: "RUNNING", runtimeId: RUNTIME_ID },
    ]);
    const missing = await run("ecs_read_task", { method: "get", cluster: "app", task: "zzz" });
    expect(missing.content[0].text).toContain("Task zzz not found.");
  });

  it("reads task logs of the first container with awslogs, newest first", async () => {
    const sent: [string, unknown][] = [];
    const events = [
      { timestamp: 1, message: "old" },
      { timestamp: 2, message: "new" },
    ];
    const logs = await data(
      "ecs_read_task",
      { method: "logs", cluster: "app", task: "abc123", limit: 2 },
      services(sent, { events, backwardToken: "b/1" }),
    );
    expect(logs).toMatchObject({
      group: "/ecs/api",
      stream: "ecs/main/abc123",
      nextToken: "b/1",
    });
    expect(logs.items.map(({ message }: { message: string }) => message)).toEqual(["new", "old"]);
    expect(sentOf(sent, "getStreamEventsPage")).toEqual([
      { group: "/ecs/api", stream: "ecs/main/abc123", token: undefined, limit: 2 },
    ]);

    const side = await data("ecs_read_task", {
      method: "logs",
      cluster: "app",
      task: "abc123",
      container: "side",
    });
    expect(side.stream).toBe("ecs/side/abc123");
  });

  it("gives no logs before the group exists and refuses containers without awslogs", async () => {
    const sent: [string, unknown][] = [];
    const empty = await data(
      "ecs_read_task",
      { method: "logs", cluster: "app", task: "abc123" },
      services(sent, { groupExists: false }),
    );
    expect(empty.items).toEqual([]);
    expect(sentOf(sent, "getStreamEventsPage")).toEqual([]);

    const plain = await run("ecs_read_task", {
      method: "logs",
      cluster: "app",
      task: "abc123",
      container: "plain",
    });
    expect(plain.content[0].text).toContain(NO_AWSLOGS_TEXT);
  });

  it("reads families, revisions and a revision that can be registered again", async () => {
    expect((await data("ecs_read_task_definition", { method: "list" })).items).toEqual(["api"]);
    expect(
      (await data("ecs_read_task_definition", { method: "list", status: "INACTIVE" })).items,
    ).toEqual(["old"]);
    expect(
      (await data("ecs_read_task_definition", { method: "revisions", family: "api" })).items,
    ).toEqual([
      { revision: 3, status: "INACTIVE" },
      { revision: 2, status: "ACTIVE" },
      { revision: 1, status: "ACTIVE" },
    ]);
    const active = await data("ecs_read_task_definition", {
      method: "revisions",
      family: "api",
      status: "ACTIVE",
    });
    expect(active.items.map(({ revision }: { revision: number }) => revision)).toEqual([2, 1]);
    const latest = await data("ecs_read_task_definition", { method: "get", family: "api" });
    expect(latest.revision).toBe(2);
    const got = await data("ecs_read_task_definition", {
      method: "get",
      family: "api",
      revision: 2,
    });
    expect(got).toMatchObject({ family: "api", revision: 2, status: "ACTIVE" });
    expect(got.taskDefinition.family).toBe("api");
    expect(got.taskDefinition.revision).toBeUndefined();
    expect(got.taskDefinition.taskDefinitionArn).toBeUndefined();
    const missing = await run("ecs_read_task_definition", {
      method: "get",
      family: "api",
      revision: 9,
    });
    expect(missing.content[0].text).toContain("api:9 not found.");
  });
});

describe("ecs write tools", () => {
  it("creates a cluster with the form name rule, and says when it already exists", async () => {
    expect(await data("ecs_create_cluster", { cluster: "new" })).toEqual({ cluster: "new" });
    expect(await data("ecs_create_cluster", { cluster: "app" })).toEqual({
      cluster: "app",
      existed: true,
    });
    expect(messagesOf("ecs_create_cluster", { cluster: "bad name!" })?.[0]).toContain("Use 1–255");
  });

  it("creates a service with the latest Active revision and default network", async () => {
    const sent: [string, unknown][] = [];
    await run(
      "ecs_create_service",
      { cluster: "app", service: "new", family: "api" },
      services(sent),
    );
    expect(sentOf(sent, "createService")).toEqual([
      {
        cluster: "app",
        values: {
          name: "new",
          family: "api",
          revision: "2",
          desiredCount: 1,
          ...DEFAULTS,
        },
      },
    ]);

    await run(
      "ecs_create_service",
      {
        cluster: "app",
        service: "new",
        family: "api",
        revision: 1,
        desiredCount: 0,
        subnets: ["s"],
      },
      services(sent),
    );
    expect(sentOf(sent, "createService")[1]).toMatchObject({
      values: { revision: "1", desiredCount: 0, subnets: ["s"], securityGroups: [] },
    });

    const none = await run("ecs_create_service", { cluster: "app", service: "new", family: "x" });
    expect(none.content[0].text).toBe("Task definition x has no active revision.");
    const taken = await run("ecs_create_service", {
      cluster: "app",
      service: "web",
      family: "api",
    });
    expect(taken.content[0].text).toBe(
      "Service web already exists in cluster app: change it with ecs_update_service.",
    );
    expect(sentOf(sent, "createService")).toHaveLength(2);
  });

  it("updates only what is sent", async () => {
    const sent: [string, unknown][] = [];
    const context = services(sent);
    await run("ecs_update_service", { cluster: "app", service: "web", desiredCount: 0 }, context);
    await run("ecs_update_service", { cluster: "app", service: "web", revision: 2 }, context);
    await run("ecs_update_service", { cluster: "app", service: "web", family: "api" }, context);
    expect(sentOf(sent, "updateService")).toEqual([
      { desiredCount: 0 },
      { taskDefinition: "api:2" },
      { taskDefinition: "api:2" },
    ]);
    expect(messagesOf("ecs_update_service", { cluster: "app", service: "web" })).toEqual([
      "Send desiredCount, family or revision.",
    ]);
    const missing = await run("ecs_update_service", { cluster: "app", service: "x", revision: 2 });
    expect(missing.content[0].text).toContain("Service x not found.");
  });

  it("runs a task with overrides mapped like the form", async () => {
    const sent: [string, unknown][] = [];
    const result = await data(
      "ecs_run_task",
      {
        cluster: "app",
        family: "api",
        count: 2,
        overrides: [
          { container: "main", command: ["sh", "-c", "echo hi"], environment: { A: "1" } },
          { container: "side" },
        ],
      },
      services(sent),
    );
    expect(result).toEqual({ count: 1, tasks: ["abc123"] });
    expect(sentOf(sent, "runTask")).toEqual([
      {
        cluster: "app",
        taskDefinition: "api:2",
        count: 2,
        launchType: "FARGATE",
        networkConfiguration: { awsvpcConfiguration: DEFAULTS },
        overrides: {
          containerOverrides: [
            {
              name: "main",
              command: ["sh", "-c", "echo hi"],
              environment: [{ name: "A", value: "1" }],
            },
          ],
        },
      },
    ]);
    expect(messagesOf("ecs_run_task", { cluster: "app", family: "api", count: 11 })?.[0]).toContain(
      "from 1 to 10",
    );
  });

  it("shows an image with a tag in its example, or Floci pulls every tag of it", () => {
    const { properties } = z.toJSONSchema(tool("ecs_register_task_definition").inputSchema);
    expect(properties?.json).toMatchObject({
      description: expect.stringMatching(/"image":"[^"]+:[^"/]+"/),
    });
  });

  it("registers the json sent, and nothing without it", async () => {
    const sent: [string, unknown][] = [];
    const json = { family: "api", containerDefinitions: [{ name: "main", image: "busybox" }] };
    expect(await data("ecs_register_task_definition", { json }, services(sent))).toEqual({
      family: "api",
      revision: 4,
    });
    expect(sentOf(sent, "registerTaskDefinition")).toEqual([json]);

    expect(messagesOf("ecs_register_task_definition", {})).toHaveLength(1);
    expect(messagesOf("ecs_register_task_definition", { json, ...json })).toEqual([
      'Unrecognized keys: "family", "containerDefinitions"',
    ]);
    const bad = await run("ecs_register_task_definition", { json: { family: "api" } });
    expect(bad.isError).toBe(true);
  });

  it("refuses an override for a container the task definition doesn't have", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "ecs_run_task",
      { cluster: "app", family: "api", overrides: [{ container: "web", command: ["ls"] }] },
      services(sent),
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(
      "Container web is not in api:2. It has: plain, main, side.",
    );
    expect(sentOf(sent, "runTask")).toEqual([]);
  });

  it("deregisters revisions and reports unknown ones as failures", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "ecs_deregister_task_definition",
      { family: "api", revisions: [2, 9] },
      services(sent),
    );
    expect(sentOf(sent, "deregisterRevisions")).toEqual([[`${TD}/api:2`]]);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      count: 1,
      failures: ["api:9: api:9 not found."],
    });
  });

  it("stops tasks and deletes services and clusters in bulk", async () => {
    expect(await data("ecs_stop_task", { cluster: "app", tasks: ["abc123"] })).toEqual({
      count: 1,
    });
    expect(await data("ecs_delete_service", { cluster: "app", services: ["web"] })).toEqual({
      count: 1,
    });
    expect(await data("ecs_delete_cluster", { clusters: ["app"] })).toEqual({ count: 1 });
    expect(messagesOf("ecs_stop_task", { cluster: "app", tasks: [] })).toHaveLength(1);
  });
});
