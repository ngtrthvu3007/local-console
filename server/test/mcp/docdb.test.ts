import { describe, expect, it } from "vitest";
import { DEFAULT_INSTANCE_CLASS, PASSWORD_RULE } from "@localconsole/core/docdb";
import { DEFAULT_GROUPS } from "../../src/mcp/constants.ts";
import { DOCDB_TOOLS } from "../../src/mcp/tools/docdb.ts";
import { toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf, run: kitRun } = toolKit(DOCDB_TOOLS);

const REGION = "us-east-1";
const CLUSTER = {
  id: "catalog",
  status: "available",
  endpoint: "172.18.0.5",
  readerEndpoint: "172.18.0.5",
  port: 27017,
  username: "admin1",
  engineVersion: "5.0.0",
  instances: [
    {
      DBInstanceIdentifier: "catalog-1",
      DBInstanceClass: "db.t3.medium",
      DBInstanceStatus: "available",
    },
  ],
};

const run = (name: string, input: unknown, docdb: object) =>
  kitRun(name, input, { docdb, region: REGION });

describe("DocumentDB tools", () => {
  it("has the 3 tools of the spec", () => {
    expect(DOCDB_TOOLS.tools.map((item) => item.name)).toEqual([
      "docdb_read_cluster",
      "docdb_create_cluster",
      "docdb_delete_cluster",
    ]);
  });

  it("is not a default group", () => {
    expect(DEFAULT_GROUPS).not.toContain(DOCDB_TOOLS.id);
  });

  it("marks the read and destructive tools", () => {
    expect(namesWith("readOnlyHint")).toEqual(["docdb_read_cluster"]);
    expect(namesWith("destructiveHint")).toEqual(["docdb_delete_cluster"]);
  });

  it("needs a cluster unless method is list", () => {
    expect(messagesOf("docdb_read_cluster", { method: "get" })).toEqual([
      'Enter cluster for method "get".',
    ]);
    expect(messagesOf("docdb_read_cluster", { method: "list" })).toBeUndefined();
  });

  it("gets a cluster with the connection strings of the Connectivity tab", async () => {
    const result = await run(
      "docdb_read_cluster",
      { method: "get", cluster: "catalog" },
      { listClusters: async () => [CLUSTER] },
    );

    expect(result.structuredContent).toMatchObject({
      id: "catalog",
      username: "admin1",
      instances: [{ id: "catalog-1", instanceClass: "db.t3.medium", status: "available" }],
      consoleUrl: "/docdb/clusters/catalog",
    });
    expect(result.structuredContent?.appConnectionString).toContain(
      "admin1:<password>@172.18.0.5:27017",
    );
    expect(result.structuredContent?.localConnectionString).toContain(
      "admin1:<password>@localhost:27017",
    );
    expect(result.structuredContent?.socatCommand).toContain(`${REGION}-catalog`);
  });

  it("says when a cluster doesn't exist", async () => {
    const result = await run(
      "docdb_read_cluster",
      { method: "get", cluster: "nope" },
      { listClusters: async () => [CLUSTER] },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("Cluster nope not found.");
  });

  it("creates with the form defaults and fills confirmPassword itself", async () => {
    const created: unknown[] = [];
    const result = await run(
      "docdb_create_cluster",
      { cluster: "catalog", username: "admin1", password: "secret999" },
      {
        createCluster: async (values: unknown) => {
          created.push(values);
          return { id: "catalog", count: 1, failures: [] };
        },
      },
    );

    expect(created).toEqual([
      {
        identifier: "catalog",
        username: "admin1",
        password: "secret999",
        confirmPassword: "secret999",
        instanceClass: DEFAULT_INSTANCE_CLASS,
        instanceCount: 1,
      },
    ]);
    expect(result.structuredContent).toEqual({
      cluster: "catalog",
      consoleUrl: "/docdb/clusters/catalog",
    });
  });

  it("takes instanceCount as a number and refuses what the form refuses", () => {
    const base = { cluster: "catalog", username: "admin1", password: "secret999" };
    expect(messagesOf("docdb_create_cluster", { ...base, instanceCount: 2 })).toBeUndefined();
    expect(messagesOf("docdb_create_cluster", { ...base, password: "secret@99" })).toEqual([
      PASSWORD_RULE,
    ]);
    expect(messagesOf("docdb_create_cluster", { ...base, confirmPassword: "x" })).toHaveLength(1);
  });

  it("returns the instances that failed while the cluster stays", async () => {
    const result = await run(
      "docdb_create_cluster",
      { cluster: "catalog", username: "admin1", password: "secret999", instanceCount: 2 },
      {
        createCluster: async () => ({ id: "catalog", count: 1, failures: ["catalog-2: boom"] }),
      },
    );

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent?.failures).toEqual(["catalog-2: boom"]);
  });

  it("deletes the clusters that exist and lists the others", async () => {
    const deleted: unknown[] = [];
    const docdb = {
      listClusters: async () => [CLUSTER],
      deleteClusters: async (rows: unknown[]) => {
        deleted.push(...rows);
        return { count: rows.length, failures: [] };
      },
    };

    const ok = await run("docdb_delete_cluster", { clusters: ["catalog"] }, docdb);
    expect(ok.structuredContent).toMatchObject({ count: 1 });
    expect(deleted).toEqual([CLUSTER]);

    const mixed = await run("docdb_delete_cluster", { clusters: ["nope", "catalog"] }, docdb);
    expect(mixed.isError).toBe(true);
    expect(mixed.structuredContent).toMatchObject({
      count: 1,
      failures: ["nope: Cluster nope not found."],
    });
    expect(deleted).toEqual([CLUSTER, CLUSTER]);
  });

  it("warns that the master password enters the context", () => {
    expect(tool("docdb_create_cluster").description).toContain("password");
  });
});
