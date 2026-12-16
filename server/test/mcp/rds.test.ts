import type { DBInstance } from "@aws-sdk/client-rds";
import { describe, expect, it } from "vitest";
import { PASSWORD_RULE } from "@localconsole/core/rds";
import { DEFAULT_GROUPS } from "../../src/mcp/constants.ts";
import { RDS_TOOLS } from "../../src/mcp/tools/rds.ts";
import { toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf, run: kitRun } = toolKit(RDS_TOOLS);

const FLOCI_PUBLIC_URL = "http://localhost:4566";
const NOT_FOUND = Object.assign(new Error("DBInstance nope not found"), {
  name: "DBInstanceNotFoundFault",
  $metadata: { httpStatusCode: 404 },
});

const APP_DB: DBInstance = {
  DBInstanceIdentifier: "app-db",
  Engine: "postgres",
  EngineVersion: "16.3",
  DBInstanceStatus: "available",
  DBInstanceClass: "db.t3.micro",
  AllocatedStorage: 20,
  MasterUsername: "postgres",
  DBName: "appdb",
  Endpoint: { Address: "172.28.0.6", Port: 7001 },
  MasterUserSecret: { SecretArn: "arn:aws:secretsmanager:us-east-1:000000000000:secret:rds!db-1" },
};

const fakeRds = (databases: DBInstance[], sent: unknown[] = []) => ({
  listDatabases: async () => databases,
  getDatabase: async (id: string) => {
    const found = databases.find((database) => database.DBInstanceIdentifier === id);
    if (!found) throw NOT_FOUND;
    return found;
  },
  createDatabase: async (form: unknown) => {
    sent.push(form);
    return { DBInstance: { DBInstanceStatus: "creating" } };
  },
  runDatabaseAction: async (input: unknown) => {
    sent.push(input);
    return { DBInstance: { DBInstanceStatus: "stopping" } };
  },
});

const run = (name: string, input: unknown, rds: object) =>
  kitRun(name, input, { rds, flociPublicUrl: FLOCI_PUBLIC_URL });

describe("RDS tools", () => {
  it("has the 4 tools of the spec", () => {
    expect(RDS_TOOLS.tools.map((item) => item.name)).toEqual([
      "rds_read_database",
      "rds_create_database",
      "rds_update_database",
      "rds_delete_database",
    ]);
  });

  it("is not a default group", () => {
    expect(DEFAULT_GROUPS).not.toContain(RDS_TOOLS.id);
  });

  it("marks the read and destructive tools", () => {
    expect(namesWith("readOnlyHint")).toEqual(["rds_read_database"]);
    expect(namesWith("destructiveHint")).toEqual(["rds_delete_database"]);
  });

  it("needs a database unless method is list", () => {
    expect(messagesOf("rds_read_database", { method: "get" })).toEqual([
      'Enter database for method "get".',
    ]);
    expect(messagesOf("rds_read_database", { method: "list" })).toBeUndefined();
  });

  it("lists databases whose identifier contains search", async () => {
    const other = { ...APP_DB, DBInstanceIdentifier: "orders", Engine: "mysql" };
    const result = await run(
      "rds_read_database",
      { method: "list", search: "APP" },
      fakeRds([APP_DB, other]),
    );

    expect(result.structuredContent).toMatchObject({
      items: [
        { database: "app-db", engine: "postgres", engineVersion: "16.3", status: "available" },
      ],
      consoleUrl: "/rds/databases",
    });
    expect(result.structuredContent?.items).toHaveLength(1);
  });

  it("gets how to connect from the compose network and from the dev machine", async () => {
    const result = await run(
      "rds_read_database",
      { method: "get", database: "app-db" },
      fakeRds([APP_DB]),
    );

    expect(result.structuredContent).toEqual({
      database: "app-db",
      engine: "postgres",
      engineVersion: "16.3",
      status: "available",
      endpoint: "172.28.0.6:7001",
      appConnectionUrl: "postgresql://postgres@172.28.0.6:7001/appdb",
      machineEndpoint: "localhost:7001",
      machineConnectionUrl: "postgresql://postgres@localhost:7001/appdb",
      username: "postgres",
      databaseName: "appdb",
      masterUserSecretArn: APP_DB.MasterUserSecret?.SecretArn,
      instanceClass: "db.t3.micro",
      storageGb: 20,
      storageEncrypted: false,
      errorLogGroup: "/aws/rds/instance/app-db/error",
      consoleUrl: "/rds/databases/app-db",
    });
  });

  it("names the log group and link after the database when it is read by ARN", async () => {
    const result = await run(
      "rds_read_database",
      { method: "get", database: "arn:aws:rds:us-east-1:000000000000:db:app-db" },
      { getDatabase: async () => APP_DB },
    );

    expect(result.structuredContent).toMatchObject({
      errorLogGroup: "/aws/rds/instance/app-db/error",
      consoleUrl: "/rds/databases/app-db",
    });
  });

  it("leaves out the connection while the database has no endpoint yet", async () => {
    const creating = { ...APP_DB, DBInstanceStatus: "creating", Endpoint: undefined };
    const result = await run(
      "rds_read_database",
      { method: "get", database: "app-db" },
      fakeRds([creating]),
    );

    expect(result.structuredContent).not.toHaveProperty("endpoint");
    expect(result.structuredContent).not.toHaveProperty("machineConnectionUrl");
    expect(result.structuredContent).toMatchObject({ status: "creating" });
  });

  it("says when a database doesn't exist", async () => {
    const result = await run("rds_read_database", { method: "get", database: "nope" }, fakeRds([]));

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("Database nope not found.");
  });

  it("points to Secrets Manager for the password", () => {
    expect(tool("rds_read_database").description).toContain(
      "secretsmanager_read_secret method value",
    );
  });

  it("creates with the engine's default username and fills confirmPassword itself", async () => {
    const sent: unknown[] = [];
    const result = await run(
      "rds_create_database",
      { database: "orders", engine: "mysql", password: "secret123" },
      fakeRds([], sent),
    );

    expect(sent).toEqual([
      {
        identifier: "orders",
        engine: "mysql",
        username: "admin",
        credentials: "selfManaged",
        password: "secret123",
        confirmPassword: "secret123",
        databaseName: "",
        storageEncrypted: false,
        kmsKeyId: "",
        secretKmsKeyId: "",
      },
    ]);
    expect(result.structuredContent).toEqual({
      database: "orders",
      status: "creating",
      consoleUrl: "/rds/databases/orders",
    });
  });

  it("uses postgres by default and needs no password with secretsManager", async () => {
    const sent: { engine?: string; username?: string }[] = [];
    const result = await run(
      "rds_create_database",
      { database: "app-db", credentials: "secretsManager" },
      fakeRds([], sent),
    );

    expect(result.isError).toBeFalsy();
    expect(sent[0]).toMatchObject({ engine: "postgres", username: "postgres" });
  });

  it("refuses a password AWS would refuse", async () => {
    const sent: unknown[] = [];
    const result = await run(
      "rds_create_database",
      { database: "app-db", password: "secret@123" },
      fakeRds([], sent),
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(PASSWORD_RULE);
    expect(sent).toEqual([]);
  });

  it("refuses fields the tool doesn't take", () => {
    expect(
      messagesOf("rds_create_database", { database: "app-db", confirmPassword: "x" }),
    ).toHaveLength(1);
  });

  it("stops an available database", async () => {
    const sent: unknown[] = [];
    const result = await run(
      "rds_update_database",
      { database: "app-db", action: "stop" },
      fakeRds([APP_DB], sent),
    );

    expect(sent).toEqual([{ id: "app-db", action: "stop" }]);
    expect(result.structuredContent).toEqual({
      database: "app-db",
      status: "stopping",
      consoleUrl: "/rds/databases/app-db",
    });
  });

  it("refuses an action the status doesn't allow, before calling Floci", async () => {
    const sent: unknown[] = [];
    const result = await run(
      "rds_update_database",
      { database: "app-db", action: "start" },
      fakeRds([APP_DB], sent),
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(
      "Can't start app-db while it's available. It must be stopped.",
    );
    expect(sent).toEqual([]);
  });

  it("only stops, starts or reboots", () => {
    expect(
      messagesOf("rds_update_database", { database: "app-db", action: "delete" }),
    ).toHaveLength(1);
  });

  it("deletes what it can and lists what it couldn't", async () => {
    const sent: unknown[] = [];
    const deleting = { ...APP_DB, DBInstanceIdentifier: "old-db", DBInstanceStatus: "deleting" };
    const result = await run(
      "rds_delete_database",
      { databases: ["app-db", "nope", "old-db"] },
      fakeRds([APP_DB, deleting], sent),
    );

    expect(sent).toEqual([{ id: "app-db", action: "delete" }]);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toEqual({
      count: 1,
      note: "The others are done.",
      failures: ["nope: Database nope not found.", "old-db: old-db is already being deleted."],
      consoleUrl: "/rds/databases",
    });
  });

  it("says the managed secret goes too and the volume stays", () => {
    const { description } = tool("rds_delete_database");
    expect(description).toContain("secret");
    expect(description).toContain("docker volume rm");
  });
});
