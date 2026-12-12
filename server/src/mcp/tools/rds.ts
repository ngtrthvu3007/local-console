import type { DBInstance } from "@aws-sdk/client-rds";
import { z } from "zod";
import {
  addressText,
  assertActionAllowed,
  connectionUrl,
  createDatabaseSchema,
  DATABASE_ACTIONS,
  DEFAULT_ENGINE,
  DEFAULT_USERNAMES,
  endpointOf,
  errorLogGroup,
  isSupportedEngine,
  machineAddress,
  PASSWORD_MAX_LENGTHS,
  PASSWORD_MIN_LENGTH,
  PASSWORD_RULE,
  RDS_SERVICE_ID,
  rdsRoutes,
  type Address,
  type DatabaseAction,
} from "@localconsole/core/rds";
import { orEmptyWhenNotFound, runEach } from "@localconsole/core/shared";
import { LIST_METHOD } from "../constants.ts";
import { pageShape, required, requiredUnlessList, withoutEmpty } from "../input.ts";
import { bulkResult, ok, page } from "../result.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  UPDATES,
  type ToolContext,
  type ToolGroup,
} from "../tool.ts";

const GET_METHOD = "get";
const SELF_MANAGED = "selfManaged";

const databaseId = z
  .string()
  .trim()
  .min(1, "Enter a DB identifier.")
  .describe("DB identifier, like app-db.");
const createFields = createDatabaseSchema.shape;

const databaseUrl = ({ consoleUrl }: ToolContext, id: string) => consoleUrl(rdsRoutes.database(id));

async function databaseNamed({ services }: ToolContext, id: string) {
  const database = await orEmptyWhenNotFound(() => services.rds.getDatabase(id), null);
  if (!database) throw new Error(`Database ${id} not found.`);
  return database;
}

async function runAllowedAction(context: ToolContext, id: string, action: DatabaseAction) {
  assertActionAllowed(await databaseNamed(context, id), action);
  return context.services.rds.runDatabaseAction({ id, action });
}

const databaseRow = (database: DBInstance) =>
  withoutEmpty({
    database: database.DBInstanceIdentifier,
    engine: database.Engine,
    engineVersion: database.EngineVersion,
    status: database.DBInstanceStatus,
  });

function databaseDetails(id: string, database: DBInstance, flociPublicUrl: string) {
  const endpoint = endpointOf(database);
  const machine = machineAddress(flociPublicUrl, endpoint?.port);
  const engine = isSupportedEngine(database.Engine) ? database.Engine : undefined;
  const urlOf = (address?: Address) =>
    engine && address && connectionUrl(engine, database, address);

  return withoutEmpty({
    ...databaseRow(database),
    endpoint: endpoint && addressText(endpoint),
    appConnectionUrl: urlOf(endpoint),
    machineEndpoint: machine && addressText(machine),
    machineConnectionUrl: urlOf(machine),
    username: database.MasterUsername,
    databaseName: database.DBName,
    masterUserSecretArn: database.MasterUserSecret?.SecretArn,
    instanceClass: database.DBInstanceClass,
    storageGb: database.AllocatedStorage,
    storageEncrypted: Boolean(database.StorageEncrypted),
    kmsKeyId: database.KmsKeyId,
    errorLogGroup: errorLogGroup(id),
  });
}

const readDatabase = defineTool({
  name: "rds_read_database",
  description:
    "Reads RDS databases (real PostgreSQL and MySQL containers in Floci). method list: databases whose identifier contains search, with engine and status; get: how to connect: endpoint and appConnectionUrl for Lambda and containers in the compose network, machineEndpoint and machineConnectionUrl from your machine. No API returns the password: when masterUserSecretArn is set, read it with secretsmanager_read_secret method value (add secretsmanager to ?services=); otherwise it's the one set at creation.",
  inputSchema: z
    .object({
      method: z.enum([LIST_METHOD, GET_METHOD]),
      database: databaseId.optional().describe("DB identifier. Required for get."),
      search: z.string().default("").describe("list: identifier contains this text."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("database")),
  annotations: READ_ONLY,
  handler: async ({ method, database, search, limit, nextToken }, context) => {
    const { rds, flociPublicUrl } = context.services;

    if (method === LIST_METHOD) {
      const needle = search.toLowerCase();
      const matching = (await rds.listDatabases()).filter(({ DBInstanceIdentifier }) =>
        (DBInstanceIdentifier ?? "").toLowerCase().includes(needle),
      );
      const { items, ...rest } = page(matching, limit, nextToken);

      return ok(
        { ...rest, items: items.map(databaseRow) },
        context.consoleUrl(rdsRoutes.databases),
      );
    }

    const id = required(database, "database");

    return ok(
      databaseDetails(id, await databaseNamed(context, id), flociPublicUrl),
      databaseUrl(context, id),
    );
  },
});

const createDatabase = defineTool({
  name: "rds_create_database",
  description:
    "Creates an RDS database: Floci starts a real PostgreSQL or MySQL container (the first one of each engine downloads the image). It returns at once with status creating: read it with rds_read_database until status is available. MySQL needs a few more seconds after that before it accepts logins. With credentials selfManaged, the password you send enters your context; with secretsManager, Floci generates it in a rds!db-… secret. A PostgreSQL master user is a member of rds_superuser, not a superuser.",
  inputSchema: z.strictObject({
    database: createFields.identifier.describe("DB identifier, like app-db."),
    engine: createFields.engine.default(DEFAULT_ENGINE),
    username: createFields.username
      .optional()
      .describe(
        `Master username. Default: ${DEFAULT_USERNAMES.postgres} for PostgreSQL, ${DEFAULT_USERNAMES.mysql} for MySQL.`,
      ),
    credentials: createFields.credentials
      .default(SELF_MANAGED)
      .describe("selfManaged: you send password. secretsManager: Floci generates it."),
    password: createFields.password
      .default("")
      .describe(
        `Master password for selfManaged: ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTHS.postgres} characters for PostgreSQL, ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTHS.mysql} for MySQL. ${PASSWORD_RULE}`,
      ),
    databaseName: createFields.databaseName
      .default("")
      .describe("Initial database. Empty: postgres on PostgreSQL, none on MySQL."),
    storageEncrypted: createFields.storageEncrypted.default(false),
    kmsKeyId: createFields.kmsKeyId
      .default("")
      .describe("Storage key when storageEncrypted: ID, alias or ARN. Empty: aws/rds."),
    secretKmsKeyId: createFields.secretKmsKeyId
      .default("")
      .describe("Key of the secretsManager secret: ID, alias or ARN. Empty: aws/secretsmanager."),
  }),
  annotations: CREATES,
  handler: async ({ database, username, ...values }, context) => {
    const form = createDatabaseSchema.parse({
      ...values,
      identifier: database,
      username: username ?? DEFAULT_USERNAMES[values.engine],
      confirmPassword: values.password,
    });
    const { DBInstance: created } = await context.services.rds.createDatabase(form);

    return ok(
      withoutEmpty({ database, status: created?.DBInstanceStatus }),
      databaseUrl(context, database),
    );
  },
});

const updateDatabase = defineTool({
  name: "rds_update_database",
  description:
    "Stops, starts or reboots an RDS database. stop and reboot need status available, start needs stopped. Floci keeps the data and the endpoint. The status changes in the background: read it with rds_read_database.",
  inputSchema: z.strictObject({
    database: databaseId,
    action: z.enum([DATABASE_ACTIONS.stop, DATABASE_ACTIONS.start, DATABASE_ACTIONS.reboot]),
  }),
  annotations: UPDATES,
  handler: async ({ database, action }, context) => {
    const { DBInstance: updated } = await runAllowedAction(context, database, action);

    return ok(
      withoutEmpty({ database, status: updated?.DBInstanceStatus }),
      databaseUrl(context, database),
    );
  },
});

const deleteDatabase = defineTool({
  name: "rds_delete_database",
  description:
    "Deletes RDS databases with their data, without a final snapshot. A master user secret in Secrets Manager is deleted too. Floci leaves each database's Docker volume behind: remove it with docker volume rm.",
  inputSchema: z.strictObject({ databases: z.array(databaseId).min(1) }),
  annotations: DESTROYS,
  handler: async ({ databases }, context) =>
    bulkResult(
      await runEach(
        databases,
        (id) => id,
        (id) => runAllowedAction(context, id, DATABASE_ACTIONS.delete),
      ),
      context.consoleUrl(rdsRoutes.databases),
    ),
});

export const RDS_TOOLS: ToolGroup = {
  id: RDS_SERVICE_ID,
  tools: [readDatabase, createDatabase, updateDatabase, deleteDatabase],
};
