import { describe, expect, it } from "vitest";
import { selectTools } from "../../src/mcp/registry.ts";

const tools = new Map(
  selectTools({ services: ["all"], readOnly: false }).map((tool) => [tool.name, tool]),
);
const messagesOf = (name: string, input: object) =>
  tools
    .get(name)!
    .inputSchema.safeParse(input)
    .error?.issues.map(({ path, message }) => `${path.join(".")}: ${message}`);

const WITH_DATABASE = { database: "app-db", password: "Passw0rd123" };
const KEY = { cluster: "c", key: "k", value: "v" };

describe("a field the chosen method or type doesn't use is refused, not dropped", () => {
  it.each([
    ["ses_read_email", { method: "get", id: "1", search: "a" }, "search", "method to list"],
    [
      "s3_read_object",
      { method: "get", bucket: "b", key: "k", search: "a" },
      "search",
      "method to list",
    ],
    [
      "lambda_read_function",
      { method: "get", function: "f", filterPattern: "E" },
      "filterPattern",
      "method to logs",
    ],
    [
      "lambda_read_function",
      { method: "logs", function: "f", path: "a.js" },
      "path",
      "method to code",
    ],
    [
      "dynamodb_read_item",
      { method: "scan", table: "t", partitionKeyValue: "u1" },
      "partitionKeyValue",
      "method to query",
    ],
    [
      "dynamodb_read_item",
      { method: "scan", table: "t", sortKey: { operator: "=", value: "1" } },
      "sortKey",
      "method to query",
    ],
    [
      "dynamodb_read_item",
      { method: "query", table: "t", partitionKeyValue: "1", key: { id: "1" } },
      "key",
      "method to get",
    ],
    ["ssm_read_parameter", { method: "list", path: "/app" }, "path", "method to by_path"],
    [
      "logs_read_log_group",
      { method: "streams", group: "g", prefix: "a" },
      "prefix",
      "method to list",
    ],
    [
      "stepfunctions_read_execution",
      { method: "steps", execution: "arn:x", status: "FAILED" },
      "status",
      "method to list",
    ],
    [
      "rds_read_database",
      { method: "get", database: "a", search: "b" },
      "search",
      "method to list",
    ],
    [
      "secretsmanager_read_secret",
      { method: "value", secret: "a", search: "b" },
      "search",
      "method to list",
    ],
    [
      "cloudformation_read_stack",
      { method: "resources", stack: "a", failuresOnly: true },
      "failuresOnly",
      "method to events",
    ],
    [
      "cognito_read_user",
      { method: "get", userPool: "p", username: "u", search: "b" },
      "search",
      "method to list",
    ],
    [
      "ecs_read_task",
      { method: "list", cluster: "c", container: "main" },
      "container",
      "method to logs",
    ],
    [
      "ecs_read_task_definition",
      { method: "revisions", family: "f", revision: 2 },
      "revision",
      "method to get",
    ],
    [
      "elasticache_read_key",
      { method: "get", cluster: "c", key: "k", type: "set" },
      "type",
      "method to list",
    ],
    [
      "appsync_read_api",
      { method: "schema", api: "a", typeName: "Query" },
      "typeName",
      "method to resolvers",
    ],
    [
      "kms_read_key",
      { method: "get", key: "k", includePendingDeletion: true },
      "includePendingDeletion",
      "method to list",
    ],
    [
      "sqs_create_queue",
      { queue: "orders", contentBasedDedup: true },
      "contentBasedDedup",
      "type to fifo",
    ],
    [
      "sns_create_topic",
      { topic: "orders", contentBasedDedup: true },
      "contentBasedDedup",
      "type to fifo",
    ],
    [
      "rds_create_database",
      { ...WITH_DATABASE, kmsKeyId: "alias/app" },
      "kmsKeyId",
      "storageEncrypted to true",
    ],
    [
      "rds_create_database",
      { ...WITH_DATABASE, secretKmsKeyId: "alias/app" },
      "secretKmsKeyId",
      "credentials to secretsManager",
    ],
    [
      "rds_create_database",
      { ...WITH_DATABASE, credentials: "secretsManager" },
      "password",
      "credentials to selfManaged",
    ],
    ["elasticache_create_key", { ...KEY, type: "list", field: "a" }, "field", "type to hash"],
    ["elasticache_create_key", { ...KEY, type: "set", score: 1 }, "score", "type to zset"],
    [
      "kinesis_create_stream",
      { stream: "s", mode: "ON_DEMAND", shards: 4 },
      "shards",
      "mode to PROVISIONED",
    ],
    [
      "kinesis_read_record",
      { stream: "s", position: "LATEST", timestamp: "2026-01-01" },
      "timestamp",
      "position to AT_TIMESTAMP",
    ],
    [
      "eventbridge_add_target",
      { rule: "r", kind: "lambda", target: "f", messageGroupId: "g" },
      "messageGroupId",
      "kind to sqs",
    ],
    [
      "eventbridge_add_target",
      { rule: "r", kind: "sqs", target: "q", taskFamily: "f" },
      "taskFamily",
      "kind to ecs",
    ],
  ])("%s %j", (name, input, field, setting) => {
    expect(messagesOf(name, input)).toEqual([`${field}: Set ${setting} to use ${field}.`]);
  });

  it("accepts the same fields where they count", () => {
    for (const [name, input] of [
      ["dynamodb_read_item", { method: "query", table: "t", partitionKeyValue: "1", filters: [] }],
      ["ssm_read_parameter", { method: "by_path", path: "/app", recursive: true }],
      ["rds_create_database", { ...WITH_DATABASE, storageEncrypted: true, kmsKeyId: "alias/app" }],
      ["elasticache_create_key", { ...KEY, type: "zset", score: 0 }],
      ["sqs_create_queue", { queue: "orders.fifo", type: "fifo", contentBasedDedup: true }],
    ] as const)
      expect(messagesOf(name, input), name).toBeUndefined();
  });
});
