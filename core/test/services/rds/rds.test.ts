import type { RDSClient } from "@aws-sdk/client-rds";
import { describe, expect, it } from "vitest";
import {
  DATABASE_ACTIONS,
  DB_STATUSES,
  FAILED_STATUSES,
  IDENTIFIER_MAX_LENGTH,
  PASSWORD_MAX_LENGTHS,
  PASSWORD_MIN_LENGTH,
  PASSWORD_RULE,
  USERNAME_MAX_LENGTH,
} from "#services/rds/constants.ts";
import {
  actionAllowed,
  addressText,
  assertActionAllowed,
  connectionUrl,
  endpointOf,
  engineText,
  isSupportedEngine,
  isTransitional,
  machineAddress,
  statusLabel,
} from "#services/rds/databases.ts";
import { createDatabaseSchema, type CreateDatabaseForm } from "#services/rds/schemas.ts";
import { getDatabase } from "#services/rds/operations/databases.ts";
import { rdsRoutes } from "#services/rds/paths.ts";

const VALID: CreateDatabaseForm = {
  engine: "postgres",
  identifier: "app-db",
  username: "postgres",
  credentials: "selfManaged",
  password: "secret123",
  confirmPassword: "secret123",
  databaseName: "",
  storageEncrypted: false,
  kmsKeyId: "",
  secretKmsKeyId: "",
};

const NAME_RULE = "Start with a letter; use letters, numbers and underscores.";

const issues = (form: Partial<CreateDatabaseForm>) =>
  createDatabaseSchema.safeParse({ ...VALID, ...form }).error?.issues ?? [];

const messages = (form: Partial<CreateDatabaseForm>) => issues(form).map((issue) => issue.message);

describe("createDatabaseSchema", () => {
  it("leaves storage unencrypted by default and takes KMS key ARNs", () => {
    const arn = "arn:aws:kms:ap-southeast-1:000000000000:key/k1";
    expect(createDatabaseSchema.parse(VALID).storageEncrypted).toBe(false);
    expect(messages({ storageEncrypted: true, kmsKeyId: arn, secretKmsKeyId: arn })).toEqual([]);
    expect(messages({ kmsKeyId: "k1" })).not.toEqual([]);
  });

  it("accepts a valid form", () => {
    expect(messages({})).toEqual([]);
    expect(messages({ databaseName: "app_db1" })).toEqual([]);
  });

  it("rejects an engine or credential type it doesn't know", () => {
    expect(createDatabaseSchema.safeParse({ ...VALID, engine: "aurora" }).success).toBe(false);
    expect(createDatabaseSchema.safeParse({ ...VALID, credentials: "iam" }).success).toBe(false);
  });

  it("applies the RDS identifier rules", () => {
    expect(messages({ identifier: "" })[0]).toBe("Enter a DB identifier.");
    expect(messages({ identifier: "App-db" })).toHaveLength(1);
    expect(messages({ identifier: "1db" })).toHaveLength(1);
    expect(messages({ identifier: "app--db" })).toEqual(["Can't contain two hyphens in a row."]);
    expect(messages({ identifier: "app-" })).toEqual(["Can't end with a hyphen."]);
    expect(messages({ identifier: "a".repeat(IDENTIFIER_MAX_LENGTH) })).toEqual([]);
    expect(messages({ identifier: "a".repeat(IDENTIFIER_MAX_LENGTH + 1) })).toEqual([
      `Must be at most ${IDENTIFIER_MAX_LENGTH} characters.`,
    ]);
  });

  it("checks the password only when self managed", () => {
    expect(messages({ password: "short", confirmPassword: "short" })).toEqual([
      `Must be ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTHS.postgres} characters.`,
    ]);
    expect(messages({ confirmPassword: "other123" })).toEqual(["Passwords don't match."]);
    expect(messages({ credentials: "secretsManager", password: "", confirmPassword: "" })).toEqual(
      [],
    );
  });

  it("puts each password issue on its own field", () => {
    expect(
      issues({ password: "short", confirmPassword: "other" }).map((issue) => issue.path),
    ).toEqual([["password"], ["confirmPassword"]]);
  });

  it("accepts passwords at both length limits of each engine", () => {
    for (const engine of ["postgres", "mysql"] as const) {
      for (const length of [PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTHS[engine]]) {
        const password = "a".repeat(length);
        expect(messages({ engine, password, confirmPassword: password }), engine).toEqual([]);
      }
    }
  });

  it("applies the AWS password rules Floci skips", () => {
    const withPassword = (password: string, engine: CreateDatabaseForm["engine"] = "postgres") =>
      messages({ engine, password, confirmPassword: password });

    for (const password of ["pass/word1", "pass'word1", 'pass"word1', "pass@word1", "pass word1"]) {
      expect(withPassword(password), password).toEqual([PASSWORD_RULE]);
    }

    expect(withPassword("p!#$%&()*+,-.:;<=>?[]^_`{|}~9")).toEqual([]);
    expect(withPassword("a".repeat(PASSWORD_MAX_LENGTHS.mysql + 1), "mysql")).toEqual([
      `Must be ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTHS.mysql} characters.`,
    ]);
    expect(withPassword("a".repeat(PASSWORD_MAX_LENGTHS.mysql + 1))).toEqual([]);
    expect(withPassword("a".repeat(PASSWORD_MAX_LENGTHS.postgres + 1))).toEqual([
      `Must be ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTHS.postgres} characters.`,
    ]);
  });

  it("applies the master username rules", () => {
    expect(createDatabaseSchema.parse({ ...VALID, username: " admin_1 " }).username).toBe(
      "admin_1",
    );
    expect(messages({ username: " " })[0]).toBe("Enter a master username.");
    expect(messages({ username: "1admin" })).toEqual([NAME_RULE]);
    expect(messages({ username: "a".repeat(USERNAME_MAX_LENGTH) })).toEqual([]);
    expect(messages({ username: "a".repeat(USERNAME_MAX_LENGTH + 1) })).toEqual([
      `Must be at most ${USERNAME_MAX_LENGTH} characters.`,
    ]);
  });

  it("allows no initial database but checks a name when given", () => {
    expect(createDatabaseSchema.parse({ ...VALID, databaseName: "  " }).databaseName).toBe("");
    expect(messages({ databaseName: " app_db " })).toEqual([]);
    expect(messages({ databaseName: "1db" })).toEqual([NAME_RULE]);
    expect(messages({ databaseName: "app-db" })).toEqual([NAME_RULE]);
  });
});

describe("databases", () => {
  it("knows only the PostgreSQL and MySQL engines", () => {
    expect(isSupportedEngine("postgres")).toBe(true);
    expect(isSupportedEngine("mysql")).toBe(true);
    expect(isSupportedEngine("aurora-postgresql")).toBe(false);
    expect(isSupportedEngine("")).toBe(false);
    expect(isSupportedEngine()).toBe(false);
  });

  it("shows the engine version only when Floci returns one", () => {
    expect(engineText({ Engine: "postgres", EngineVersion: "16.4" })).toBe("PostgreSQL 16.4");
    expect(engineText({ Engine: "mysql" })).toBe("MySQL");
  });

  it("shows an engine it doesn't know as Floci names it", () => {
    expect(engineText({ Engine: "aurora-postgresql", EngineVersion: "15" })).toBe(
      "aurora-postgresql 15",
    );
    expect(engineText({ EngineVersion: "15" })).toBe("15");
    expect(engineText({})).toBe("");
  });

  it("polls only while the status is changing", () => {
    expect(isTransitional({ DBInstanceStatus: DB_STATUSES.available })).toBe(false);
    expect(isTransitional({ DBInstanceStatus: DB_STATUSES.stopped })).toBe(false);
    for (const status of FAILED_STATUSES) {
      expect(isTransitional({ DBInstanceStatus: status }), status).toBe(false);
    }
    expect(isTransitional({ DBInstanceStatus: "stopping" })).toBe(true);
    expect(isTransitional({ DBInstanceStatus: DB_STATUSES.deleting })).toBe(true);
  });

  it("keeps polling while Floci hasn't returned a status yet", () => {
    expect(isTransitional({})).toBe(true);
  });

  it("labels statuses like AWS", () => {
    expect(statusLabel("storage-full")).toBe("Storage full");
    expect(statusLabel("incompatible-parameters")).toBe("Incompatible parameters");
    expect(statusLabel(DB_STATUSES.available)).toBe("Available");
    expect(statusLabel("")).toBe("");
  });

  it("joins host and port", () => {
    expect(addressText({ host: "172.28.0.6", port: 5432 })).toBe("172.28.0.6:5432");
  });

  it("reads the endpoint only when Floci returns both host and port", () => {
    expect(endpointOf({ Endpoint: { Address: "172.28.0.6", Port: 5432 } })).toEqual({
      host: "172.28.0.6",
      port: 5432,
    });
    expect(endpointOf({ Endpoint: { Address: "172.28.0.6" } })).toBeUndefined();
    expect(endpointOf({ Endpoint: { Port: 5432 } })).toBeUndefined();
    expect(endpointOf({})).toBeUndefined();
  });

  it("builds the address for the dev machine from Floci's public URL", () => {
    expect(machineAddress("http://localhost:4566", 7001)).toEqual({
      host: "localhost",
      port: 7001,
    });
    expect(machineAddress("http://floci.test:4566", 7001)).toEqual({
      host: "floci.test",
      port: 7001,
    });
    expect(machineAddress("http://localhost:4566")).toBeUndefined();
  });

  it("builds a URL without the password, with the database only when there is one", () => {
    expect(
      connectionUrl(
        "postgres",
        { MasterUsername: "postgres", DBName: "appdb" },
        { host: "localhost", port: 7001 },
      ),
    ).toBe("postgresql://postgres@localhost:7001/appdb");
    expect(
      connectionUrl("mysql", { MasterUsername: "admin" }, { host: "172.28.0.2", port: 7001 }),
    ).toBe("mysql://admin@172.28.0.2:7001");
  });

  it("allows each action only in the status it needs", () => {
    const allowedIn = (status: string) =>
      Object.values(DATABASE_ACTIONS).filter((action) => actionAllowed(action, status));

    expect(allowedIn(DB_STATUSES.available)).toEqual(["stop", "reboot", "delete"]);
    expect(allowedIn(DB_STATUSES.stopped)).toEqual(["start", "delete"]);
    expect(allowedIn("creating")).toEqual(["delete"]);
    expect(allowedIn(DB_STATUSES.deleting)).toEqual([]);
  });

  it("says why an action isn't allowed", () => {
    const database = (status: string) => ({
      DBInstanceIdentifier: "app-db",
      DBInstanceStatus: status,
    });

    expect(() => assertActionAllowed(database("stopped"), "stop")).toThrow(
      "Can't stop app-db while it's stopped. It must be available.",
    );
    expect(() => assertActionAllowed(database("available"), "start")).toThrow(
      "Can't start app-db while it's available. It must be stopped.",
    );
    expect(() => assertActionAllowed(database("deleting"), "delete")).toThrow(
      "app-db is already being deleted.",
    );
    expect(() => assertActionAllowed(database("available"), "reboot")).not.toThrow();
  });

  it("builds the database link", () => {
    expect(rdsRoutes.database("app-db")).toBe("/rds/databases/app-db");
  });
});

describe("getDatabase", () => {
  it("doesn't find an instance of a DocumentDB cluster, which RDS lists too", async () => {
    const rds = (Engine: string) =>
      ({
        send: async () => ({ DBInstances: [{ DBInstanceIdentifier: "a", Engine }] }),
      }) as unknown as RDSClient;

    expect(await getDatabase(rds("docdb"), "a")).toBeNull();
    expect(await getDatabase(rds("postgres"), "a")).toMatchObject({ Engine: "postgres" });
  });
});
