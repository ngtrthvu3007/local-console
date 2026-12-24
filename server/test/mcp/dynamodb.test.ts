import { beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import type { ToolAnnotations } from "@modelcontextprotocol/server";
import {
  DYNAMODB_SERVICE_ID,
  dynamodbRoutes,
  ITEM_FORMATS,
  needsDynamoJson,
  TABLE_ENCRYPTION,
  TABLE_NAME_LENGTH,
} from "@localconsole/core/dynamodb";
import { mappingRow, STREAM_TRIGGER_DEFAULTS } from "@localconsole/core/lambda";
import { APP_DATA_WARNING, MCP_MAX_TEXT_CHARS } from "../../src/mcp/constants.ts";
import { jsonOfToken, NEXT_TOKEN_MESSAGE, tokenOf } from "../../src/mcp/input.ts";
import { selectTools } from "../../src/mcp/registry.ts";
import { DYNAMODB_TOOLS } from "../../src/mcp/tools/dynamodb.ts";
import { CREATES, DESTROYS, READ_ONLY } from "../../src/mcp/tool.ts";
import { toolKit } from "./toolKit.ts";

const TABLE = "orders";
const TABLE_DESCRIPTION = {
  TableName: TABLE,
  KeySchema: [{ AttributeName: "userId", KeyType: "HASH" }],
  AttributeDefinitions: [{ AttributeName: "userId", AttributeType: "S" }],
};
const COMPOSITE_TABLE_DESCRIPTION = {
  TableName: TABLE,
  KeySchema: [
    { AttributeName: "userId", KeyType: "HASH" },
    { AttributeName: "createdAt", KeyType: "RANGE" },
  ],
  AttributeDefinitions: [
    { AttributeName: "userId", AttributeType: "S" },
    { AttributeName: "createdAt", AttributeType: "N" },
  ],
};
const NUMBER_KEY_TABLE_DESCRIPTION = {
  TableName: TABLE,
  KeySchema: [{ AttributeName: "orderId", KeyType: "HASH" }],
  AttributeDefinitions: [{ AttributeName: "orderId", AttributeType: "N" }],
};
const FOUND_ITEM = { userId: { S: "u1" } };
const INDEX_NAME = "byStatus";
const INDEXED_TABLE_DESCRIPTION = {
  ...TABLE_DESCRIPTION,
  AttributeDefinitions: [
    ...TABLE_DESCRIPTION.AttributeDefinitions,
    { AttributeName: "status", AttributeType: "S" },
  ],
  GlobalSecondaryIndexes: [
    { IndexName: INDEX_NAME, KeySchema: [{ AttributeName: "status", KeyType: "HASH" }] },
  ],
};
const STREAM_ARN = `arn:aws:dynamodb:us-east-1:000000000000:table/${TABLE}/stream/2026-12-11T00:00:00.000`;

const { tool, run: kitRun } = toolKit(DYNAMODB_TOOLS);
const namesWhere = (matches: (annotations: ToolAnnotations) => boolean | undefined) =>
  DYNAMODB_TOOLS.tools.filter((item) => matches(item.annotations)).map((item) => item.name);
const parse = (name: string, input: unknown) => tool(name).inputSchema.safeParse(input);

const run = (name: string, input: unknown, dynamodb: object, lambda: object = {}) =>
  kitRun(name, input, {
    dynamodb,
    lambda,
    kms: { keyExists: async () => true },
    region: "us-east-1",
  });

describe("DynamoDB tools", () => {
  it("has the 2 read tools, both READ_ONLY", () => {
    expect(namesWhere((annotations) => annotations.readOnlyHint)).toEqual([
      "dynamodb_read_table",
      "dynamodb_read_item",
    ]);
  });

  it("serves the DynamoDB read tools in the default groups (DYNAMODB_TOOLS in TOOL_GROUPS)", () => {
    expect(DYNAMODB_TOOLS.id).toBe(DYNAMODB_SERVICE_ID);
    expect(selectTools({ readOnly: true }).map((item) => item.name)).toEqual(
      expect.arrayContaining(["dynamodb_read_table", "dynamodb_read_item"]),
    );
  });

  it("dynamodb_read_item description carries APP_DATA_WARNING", () => {
    expect(tool("dynamodb_read_item").description).toContain(APP_DATA_WARNING);
  });

  it("dynamodb_read_item method get without key is rejected on key", () => {
    const result = parse("dynamodb_read_item", { method: "get", table: TABLE });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toContainEqual(["key"]);
  });

  it.each([
    ["dynamodb_create_table", ["table", "partitionKey"]],
    ["dynamodb_add_trigger", ["table", "function"]],
  ])("%s advertises its identifiers %o as required", (name, identifiers) => {
    const { required } = z.toJSONSchema(tool(name).inputSchema, { io: "input" });

    expect(required).toEqual(expect.arrayContaining(identifiers));
  });

  it.each(["dynamodb_put_item", "dynamodb_delete_item", "dynamodb_import_item"])(
    "%s advertises in its format text that Binary values need format dynamodb",
    (name) => {
      const { properties } = z.toJSONSchema(tool(name).inputSchema, { io: "input" });
      const format = properties?.format;
      const description = typeof format === "object" ? format.description : undefined;

      expect(description).toContain("Binary");
      expect(description).toContain("format dynamodb");
    },
  );

  it("dynamodb_read_item accepts numbers for partitionKeyValue and the value / secondValue of sortKey and filters", () => {
    const result = parse("dynamodb_read_item", {
      method: "query",
      table: TABLE,
      partitionKeyValue: 1,
      sortKey: { operator: "between", value: 2, secondValue: 5 },
      filters: [{ attribute: "total", operator: "between", type: "N", value: 10, secondValue: 20 }],
    });

    expect(result.success).toBe(true);
  });
});

describe("dynamodb_read_table triggers", () => {
  it("lists the mappings of the table's stream as trigger rows", async () => {
    const mapping = {
      UUID: "6b3f1c2e-0d4a-4f7e-9a51-2c8e5f7d9b10",
      EventSourceArn: STREAM_ARN,
      FunctionArn: "arn:aws:lambda:us-east-1:000000000000:function:sync-orders",
      BatchSize: 100,
      State: "Enabled",
    };
    const filters: unknown[] = [];

    const result = await run(
      "dynamodb_read_table",
      { method: "triggers", table: TABLE },
      {
        getTable: async () => ({
          ...TABLE_DESCRIPTION,
          StreamSpecification: { StreamEnabled: true },
          LatestStreamArn: STREAM_ARN,
        }),
      },
      {
        listMappings: async (filter: unknown) => {
          filters.push(filter);
          return [mapping];
        },
      },
    );

    expect(filters).toEqual([{ sourceArn: STREAM_ARN }]);
    expect(result.structuredContent?.triggers).toEqual([mappingRow(mapping)]);
  });

  it("returns no triggers for a table without a stream, without asking Lambda", async () => {
    const filters: unknown[] = [];

    const result = await run(
      "dynamodb_read_table",
      { method: "triggers", table: TABLE },
      { getTable: async () => TABLE_DESCRIPTION },
      {
        listMappings: async (filter: unknown) => {
          filters.push(filter);
          return [];
        },
      },
    );

    expect(result.structuredContent?.triggers).toEqual([]);
    expect(filters).toEqual([]);
  });

  it("returns no triggers for a table whose stream was turned off, without asking Lambda", async () => {
    const filters: unknown[] = [];

    const result = await run(
      "dynamodb_read_table",
      { method: "triggers", table: TABLE },
      {
        getTable: async () => ({
          ...TABLE_DESCRIPTION,
          StreamSpecification: { StreamEnabled: false },
          LatestStreamArn: STREAM_ARN,
        }),
      },
      {
        listMappings: async (filter: unknown) => {
          filters.push(filter);
          return [];
        },
      },
    );

    expect(result.structuredContent?.triggers).toEqual([]);
    expect(filters).toEqual([]);
  });
});

describe("dynamodb_read_item search", () => {
  it("turns number values into strings before searching", async () => {
    const searched: { search: unknown }[] = [];

    await run(
      "dynamodb_read_item",
      {
        method: "query",
        table: TABLE,
        partitionKeyValue: 1,
        sortKey: { operator: "between", value: 2, secondValue: 5 },
        filters: [
          { attribute: "total", operator: "between", type: "N", value: 10, secondValue: 20 },
        ],
      },
      {
        getTable: async () => COMPOSITE_TABLE_DESCRIPTION,
        searchItems: async (_table: string, input: { search: unknown }) => {
          searched.push(input);
          return { items: [], count: 0, scannedCount: 0 };
        },
      },
    );

    expect(searched[0].search).toMatchObject({
      partitionKeyValue: "1",
      sortKey: { value: "2", secondValue: "5" },
      filters: [{ value: "10", secondValue: "20" }],
    });
  });
});

describe("dynamodb_read_item paging", () => {
  it.each([
    ["is not base64url", "%%%"],
    ["is not a DynamoDB JSON item", tokenOf("[1]")],
    ["misses the table key (keyError)", tokenOf('{"other":{"S":"x"}}')],
  ])(
    "a nextToken that %s fails with NEXT_TOKEN_MESSAGE before calling Floci",
    async (_case, nextToken) => {
      const searched: unknown[] = [];

      const result = await run(
        "dynamodb_read_item",
        { method: "scan", table: TABLE, nextToken },
        {
          getTable: async () => TABLE_DESCRIPTION,
          searchItems: async (...args: unknown[]) => {
            searched.push(args);
            return { items: [], count: 0, scannedCount: 0 };
          },
        },
      );

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toBe(NEXT_TOKEN_MESSAGE);
      expect(searched).toEqual([]);
    },
  );

  it("a page over MCP_MAX_TEXT_CHARS fails with the too-large error and the table's consoleUrl", async () => {
    const bigItem = { userId: { S: "u1" }, note: { S: "x".repeat(MCP_MAX_TEXT_CHARS) } };

    const result = await run(
      "dynamodb_read_item",
      { method: "scan", table: TABLE },
      {
        getTable: async () => TABLE_DESCRIPTION,
        searchItems: async () => ({ items: [bigItem], count: 1, scannedCount: 1 }),
      },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(
      `This page is too large for MCP: lower limit, or use the console: ${dynamodbRoutes.table(TABLE)}`,
    );
  });

  it.each([
    ["the same key", TABLE_DESCRIPTION, { userId: { S: "u1" } }, { userId: { S: "u1" } }],
    [
      "the same composite key in another attribute order",
      COMPOSITE_TABLE_DESCRIPTION,
      { userId: { S: "u1" }, createdAt: { N: "1" } },
      { createdAt: { N: "1" }, userId: { S: "u1" } },
    ],
  ])(
    "returns no nextToken when Floci gives back %s as LastEvaluatedKey",
    async (_case, description, startKey, lastKey) => {
      const result = await run(
        "dynamodb_read_item",
        { method: "scan", table: TABLE, nextToken: tokenOf(JSON.stringify(startKey)) },
        {
          getTable: async () => description,
          searchItems: async () => ({ items: [], count: 0, scannedCount: 0, lastKey }),
        },
      );

      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).not.toHaveProperty("nextToken");
    },
  );

  it("passes the decoded start key to searchItems and returns the next key as nextToken when it differs", async () => {
    const startKey = { userId: { S: "u1" } };
    const lastKey = { userId: { S: "u2" } };
    const searched: unknown[][] = [];

    const result = await run(
      "dynamodb_read_item",
      { method: "scan", table: TABLE, nextToken: tokenOf(JSON.stringify(startKey)) },
      {
        getTable: async () => TABLE_DESCRIPTION,
        searchItems: async (...args: unknown[]) => {
          searched.push(args);
          return { items: [], count: 0, scannedCount: 0, lastKey };
        },
      },
    );

    expect(searched[0][2]).toEqual(startKey);
    expect(JSON.parse(jsonOfToken(String(result.structuredContent?.nextToken)))).toEqual(lastKey);
  });

  it("a nextToken holding only the table key, used on an index query, fails with NEXT_TOKEN_MESSAGE before calling Floci", async () => {
    const searched: unknown[] = [];

    const result = await run(
      "dynamodb_read_item",
      {
        method: "query",
        table: TABLE,
        indexName: INDEX_NAME,
        partitionKeyValue: "open",
        nextToken: tokenOf('{"userId":{"S":"u1"}}'),
      },
      {
        getTable: async () => INDEXED_TABLE_DESCRIPTION,
        searchItems: async (...args: unknown[]) => {
          searched.push(args);
          return { items: [], count: 0, scannedCount: 0 };
        },
      },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(NEXT_TOKEN_MESSAGE);
    expect(searched).toEqual([]);
  });
});

describe("dynamodb_read_item indexName", () => {
  it("an unknown index fails with an error naming the index and the table, before calling Floci", async () => {
    const searched: unknown[] = [];

    const result = await run(
      "dynamodb_read_item",
      { method: "query", table: TABLE, indexName: "byCountry", partitionKeyValue: "VN" },
      {
        getTable: async () => INDEXED_TABLE_DESCRIPTION,
        searchItems: async (...args: unknown[]) => {
          searched.push(args);
          return { items: [], count: 0, scannedCount: 0 };
        },
      },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(`Index byCountry not found on table ${TABLE}`);
    expect(searched).toEqual([]);
  });

  it("a space-padded indexName queries that index", async () => {
    const searched: { keys: unknown }[] = [];

    const result = await run(
      "dynamodb_read_item",
      { method: "query", table: TABLE, indexName: ` ${INDEX_NAME} `, partitionKeyValue: "open" },
      {
        getTable: async () => INDEXED_TABLE_DESCRIPTION,
        searchItems: async (_table: string, input: { keys: unknown }) => {
          searched.push(input);
          return { items: [], count: 0, scannedCount: 0 };
        },
      },
    );

    expect(result.isError).toBeFalsy();
    expect(searched[0].keys).toEqual({ partitionKey: { name: "status", type: "S" } });
  });
});

describe("dynamodb_read_item format", () => {
  it("a page mixing a plain item and a String Set item comes back whole as dynamodb with the item's reason", async () => {
    const plainItem = { userId: { S: "u1" } };
    const setItem = { userId: { S: "u2" }, tags: { SS: ["gift", "express"] } };

    const result = await run(
      "dynamodb_read_item",
      { method: "scan", table: TABLE, format: ITEM_FORMATS.json },
      {
        getTable: async () => TABLE_DESCRIPTION,
        searchItems: async () => ({ items: [plainItem, setItem], count: 2, scannedCount: 2 }),
      },
    );

    expect(result.structuredContent).toMatchObject({
      format: ITEM_FORMATS.dynamodb,
      formatReason: needsDynamoJson(setItem),
      items: [plainItem, setItem],
    });
  });
});

describe("dynamodb_read_item get", () => {
  it("a key of the wrong type fails with the keyError message before calling Floci", async () => {
    const fetched: unknown[] = [];

    const result = await run(
      "dynamodb_read_item",
      { method: "get", table: TABLE, key: { userId: 42 } },
      {
        getTable: async () => TABLE_DESCRIPTION,
        getItem: async (...args: unknown[]) => {
          fetched.push(args);
          return undefined;
        },
      },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('The partition key "userId" must be a String.');
    expect(fetched).toEqual([]);
  });

  it("an item over MCP_MAX_TEXT_CHARS fails with the too-large error and the table's consoleUrl", async () => {
    const bigItem = { userId: { S: "u1" }, note: { S: "x".repeat(MCP_MAX_TEXT_CHARS) } };

    const result = await run(
      "dynamodb_read_item",
      { method: "get", table: TABLE, key: { userId: "u1" } },
      { getTable: async () => TABLE_DESCRIPTION, getItem: async () => bigItem },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(
      `This item is too large for MCP, use the console: ${dynamodbRoutes.table(TABLE)}`,
    );
  });
});

describe("DYNAMODB_TOOLS", () => {
  it("has the 10 tools in spec order: READ_ONLY reads, CREATES create_table and add_trigger, DESTROYS the rest", () => {
    const annotationsByName = Object.fromEntries(
      DYNAMODB_TOOLS.tools.map((item) => [item.name, item.annotations]),
    );

    expect(DYNAMODB_TOOLS.tools.map((item) => item.name)).toEqual([
      "dynamodb_read_table",
      "dynamodb_read_item",
      "dynamodb_create_table",
      "dynamodb_update_table",
      "dynamodb_delete_table",
      "dynamodb_put_item",
      "dynamodb_delete_item",
      "dynamodb_import_item",
      "dynamodb_clear_table",
      "dynamodb_add_trigger",
    ]);
    expect(annotationsByName).toEqual({
      dynamodb_read_table: READ_ONLY,
      dynamodb_read_item: READ_ONLY,
      dynamodb_create_table: CREATES,
      dynamodb_update_table: DESTROYS,
      dynamodb_delete_table: DESTROYS,
      dynamodb_put_item: DESTROYS,
      dynamodb_delete_item: DESTROYS,
      dynamodb_import_item: DESTROYS,
      dynamodb_clear_table: DESTROYS,
      dynamodb_add_trigger: CREATES,
    });
  });
});

describe("DynamoDB table tools", () => {
  const messagesOf = (name: string, input: unknown) =>
    parse(name, input).error?.issues.map((issue) => issue.message);
  const streamOnTable = {
    ...TABLE_DESCRIPTION,
    StreamSpecification: { StreamEnabled: true, StreamViewType: "NEW_IMAGE" },
    LatestStreamArn: STREAM_ARN,
  };

  it("create_table with a 2-character name fails with the length message of createTableSchema", () => {
    expect(
      messagesOf("dynamodb_create_table", {
        table: "ab",
        partitionKey: { name: "userId", type: "S" },
      }),
    ).toContain(`Must be at least ${TABLE_NAME_LENGTH.min} characters.`);
  });

  it("create_table fills the form defaults and creates the table from toCreateTableInput", async () => {
    const created: unknown[] = [];

    const result = await run(
      "dynamodb_create_table",
      { table: TABLE, partitionKey: { name: "userId", type: "S" } },
      {
        createTable: async (input: unknown) => {
          created.push(input);
        },
      },
    );

    expect(result.isError).toBeFalsy();
    expect(created).toEqual([
      {
        name: TABLE,
        keys: { partitionKey: { name: "userId", type: "S" } },
        indexes: [],
        encryption: TABLE_ENCRYPTION.awsOwned,
        kmsKeyId: "",
      },
    ]);
  });

  it("create_table passes the sort key, the GSI and the customer KMS key to createTable", async () => {
    const created: unknown[] = [];
    const kmsKeyId = "alias/orders-key";

    const result = await run(
      "dynamodb_create_table",
      {
        table: TABLE,
        partitionKey: { name: "userId", type: "S" },
        sortKey: { name: "createdAt", type: "N" },
        indexes: [
          {
            name: INDEX_NAME,
            partitionKey: { name: "status", type: "S" },
            sortKey: { name: "createdAt", type: "N" },
          },
        ],
        encryption: TABLE_ENCRYPTION.customer,
        kmsKeyId,
      },
      {
        createTable: async (input: unknown) => {
          created.push(input);
        },
      },
    );

    expect(result.isError, result.content[0].text).toBeFalsy();
    expect(created).toEqual([
      {
        name: TABLE,
        keys: {
          partitionKey: { name: "userId", type: "S" },
          sortKey: { name: "createdAt", type: "N" },
        },
        indexes: [
          {
            name: INDEX_NAME,
            keys: {
              partitionKey: { name: "status", type: "S" },
              sortKey: { name: "createdAt", type: "N" },
            },
          },
        ],
        encryption: TABLE_ENCRYPTION.customer,
        kmsKeyId,
      },
    ]);
  });

  it("update_table with neither timeToLive nor stream is rejected", () => {
    expect(messagesOf("dynamodb_update_table", { table: TABLE })).toEqual([
      "Send timeToLive, stream or both.",
    ]);
  });

  it.each([
    ["timeToLive", { attributeName: "expiresAt" }],
    ["stream", { viewType: "NEW_IMAGE" }],
  ])("update_table says %s is off instead of saving nothing", async (setting, change) => {
    const saved: unknown[] = [];
    const result = await run(
      "dynamodb_update_table",
      { table: TABLE, [setting]: change },
      {
        getTable: async () => TABLE_DESCRIPTION,
        getTimeToLive: async () => ({ TimeToLiveStatus: "DISABLED" }),
        updateTimeToLive: async (...args: unknown[]) => void saved.push(args),
        updateStream: async (...args: unknown[]) => void saved.push(args),
      },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(
      `${setting} is off on this table: send ${setting}.enabled true to turn it on.`,
    );
    expect(saved).toEqual([]);
  });

  it("update_table changes neither setting when one of them can't apply", async () => {
    const saved: unknown[] = [];
    const result = await run(
      "dynamodb_update_table",
      {
        table: TABLE,
        timeToLive: { enabled: true, attributeName: "expiresAt" },
        stream: { viewType: "NEW_IMAGE" },
      },
      {
        getTable: async () => TABLE_DESCRIPTION,
        getTimeToLive: async () => ({ TimeToLiveStatus: "DISABLED" }),
        updateTimeToLive: async (...args: unknown[]) => void saved.push(args),
      },
    );

    expect(result.content[0].text).toContain("stream is off");
    expect(saved).toEqual([]);
  });

  it("add_trigger refuses an alias: the trigger would go to the whole function", async () => {
    const result = await kitRun(
      "dynamodb_add_trigger",
      { table: TABLE, function: "sync-orders:prod" },
      {
        lambda: {
          getFunction: async () => ({ Configuration: { FunctionName: "sync-orders" } }),
        },
      },
    );
    expect(result.content[0].text).toContain("is a version or alias");
  });

  it("update_table with only stream off changes the stream, not TTL, and warns about its 1 trigger", async () => {
    const streamChanges: unknown[] = [];
    const ttlCalls: unknown[] = [];

    const result = await run(
      "dynamodb_update_table",
      { table: TABLE, stream: { enabled: false } },
      {
        getTable: async () => streamOnTable,
        getTimeToLive: async (...args: unknown[]) => {
          ttlCalls.push(args);
          return {};
        },
        updateTimeToLive: async (...args: unknown[]) => {
          ttlCalls.push(args);
        },
        updateStream: async (...args: unknown[]) => {
          streamChanges.push(args);
        },
      },
      { listMappings: async () => [{ UUID: "6b3f1c2e-0d4a-4f7e-9a51-2c8e5f7d9b10" }] },
    );

    expect(result.isError, result.content[0].text).toBeFalsy();
    expect(streamChanges).toEqual([
      [
        TABLE,
        {
          enabled: false,
          viewType: "NEW_IMAGE",
          current: { StreamEnabled: true, StreamViewType: "NEW_IMAGE" },
        },
      ],
    ]);
    expect(ttlCalls).toEqual([]);
    expect(result.structuredContent?.warning).toBe("Item changes stop reaching 1 Lambda trigger.");
  });

  it("update_table with only stream off and no trigger gives no warning", async () => {
    const result = await run(
      "dynamodb_update_table",
      { table: TABLE, stream: { enabled: false } },
      {
        getTable: async () => streamOnTable,
        updateStream: async () => undefined,
      },
      { listMappings: async () => [] },
    );

    expect(result.isError, result.content[0].text).toBeFalsy();
    expect(result.structuredContent).not.toHaveProperty("warning");
  });

  it("update_table with only timeToLive off keeps the current attribute name and leaves the stream alone", async () => {
    const ttlChanges: unknown[] = [];
    const streamChanges: unknown[] = [];

    const result = await run(
      "dynamodb_update_table",
      { table: TABLE, timeToLive: { enabled: false } },
      {
        getTable: async () => streamOnTable,
        getTimeToLive: async () => ({ TimeToLiveStatus: "ENABLED", AttributeName: "expiresAt" }),
        updateTimeToLive: async (...args: unknown[]) => {
          ttlChanges.push(args);
        },
        updateStream: async (...args: unknown[]) => {
          streamChanges.push(args);
        },
      },
    );

    expect(result.isError, result.content[0].text).toBeFalsy();
    expect(ttlChanges).toEqual([[TABLE, { enabled: false, attributeName: "expiresAt" }]]);
    expect(streamChanges).toEqual([]);
    expect(result.structuredContent).not.toHaveProperty("warning");
  });

  it("update_table with timeToLive and stream in one call changes TTL first, then the stream", async () => {
    const updates: string[] = [];

    const result = await run(
      "dynamodb_update_table",
      {
        table: TABLE,
        timeToLive: { enabled: true, attributeName: "expiresAt" },
        stream: { enabled: false },
      },
      {
        getTable: async () => streamOnTable,
        getTimeToLive: async () => ({}),
        updateTimeToLive: async () => {
          updates.push("timeToLive");
        },
        updateStream: async () => {
          updates.push("stream");
        },
      },
      { listMappings: async () => [] },
    );

    expect(result.isError, result.content[0].text).toBeFalsy();
    expect(updates).toEqual(["timeToLive", "stream"]);
  });

  it("update_table turning TTL on without an attribute fails with the ttlSchema message before calling Floci", async () => {
    const ttlChanges: unknown[] = [];

    const result = await run(
      "dynamodb_update_table",
      { table: TABLE, timeToLive: { enabled: true } },
      {
        getTimeToLive: async () => ({}),
        updateTimeToLive: async (...args: unknown[]) => {
          ttlChanges.push(args);
        },
      },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Enter the attribute that holds the expiry time.");
    expect(ttlChanges).toEqual([]);
  });

  it.each([
    ["dynamodb_delete_item", { items: [{ userId: "u1" }] }, "deleteItems"],
    ["dynamodb_clear_table", {}, "deleteAllItems"],
    ["dynamodb_import_item", { items: [{ userId: "u1" }] }, "importItems"],
  ])("%s returns the failures of a bulk write as an error", async (name, input, method) => {
    const failure = 'userId = "u1": Requested resource not found';

    const result = await run(
      name,
      { table: TABLE, ...input },
      {
        getTable: async () => TABLE_DESCRIPTION,
        getItem: async () => FOUND_ITEM,
        [method]: async () => ({ count: 0, failures: [failure] }),
      },
    );

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({ count: 0, failures: [failure] });
  });

  it("delete_item deletes the items that exist and lists the others", async () => {
    const deleted: unknown[] = [];
    const result = await run(
      "dynamodb_delete_item",
      { table: TABLE, items: [{ userId: "gone" }, { userId: "u1" }] },
      {
        getTable: async () => TABLE_DESCRIPTION,
        getItem: async (_table: string, key: { userId: { S: string } }) =>
          key.userId.S === "u1" ? key : undefined,
        deleteItems: async (_table: string, _keys: unknown, items: unknown[]) => {
          deleted.push(...items);
          return { count: items.length, failures: [] };
        },
      },
    );

    expect(deleted).toEqual([{ userId: { S: "u1" } }]);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      count: 1,
      failures: ["userId = gone: Item not found."],
    });
  });

  it("delete_table deletes the one table and returns its count", async () => {
    const deleted: unknown[] = [];

    const result = await run(
      "dynamodb_delete_table",
      { table: TABLE },
      {
        deleteTables: async (tables: unknown) => {
          deleted.push(tables);
          return { count: 1, failures: [] };
        },
      },
    );

    expect(deleted).toEqual([[TABLE]]);
    expect(result.structuredContent).toMatchObject({ count: 1 });
  });

  it("clear_table deletes every item with the table's key schema and returns the count", async () => {
    const cleared: unknown[] = [];

    const result = await run(
      "dynamodb_clear_table",
      { table: TABLE },
      {
        getTable: async () => COMPOSITE_TABLE_DESCRIPTION,
        deleteAllItems: async (...args: unknown[]) => {
          cleared.push(args);
          return { count: 3, failures: [] };
        },
      },
    );

    expect(cleared).toEqual([
      [
        TABLE,
        {
          partitionKey: { name: "userId", type: "S" },
          sortKey: { name: "createdAt", type: "N" },
        },
      ],
    ]);
    expect(result.structuredContent).toMatchObject({ count: 3 });
  });

  it("add_trigger takes batchSize as a number", () => {
    const result = parse("dynamodb_add_trigger", {
      table: TABLE,
      function: "sync-orders",
      batchSize: 100,
    });

    expect(result.success, String(result.error)).toBe(true);
    expect(result.data).toMatchObject({
      table: TABLE,
      functionName: "sync-orders",
      batchSize: 100,
    });
  });

  it("add_trigger sends the function from getFunction and the stream form values to lambdaTriggers.addTrigger", async () => {
    const functionRef = {
      name: "sync-orders",
      arn: "arn:aws:lambda:us-east-1:000000000000:function:sync-orders",
    };
    const fetched: unknown[] = [];
    const added: unknown[] = [];
    const lambdaTriggers = {
      addTrigger: async (...args: unknown[]) => {
        added.push(args);
        return { UUID: "6b3f1c2e-0d4a-4f7e-9a51-2c8e5f7d9b10" };
      },
    };
    const lambda = {
      getFunction: async (name: string) => {
        fetched.push(name);
        return { Configuration: { FunctionName: functionRef.name, FunctionArn: functionRef.arn } };
      },
    };
    const result = await kitRun(
      "dynamodb_add_trigger",
      {
        table: TABLE,
        function: functionRef.name,
        batchSize: 100,
        startingPosition: "TRIM_HORIZON",
      },
      { dynamodb: {}, lambda, lambdaTriggers, region: "us-east-1" },
    );

    const { functionName: _defaultName, ...streamDefaults } = STREAM_TRIGGER_DEFAULTS;
    expect(result.isError, result.content[0].text).toBeFalsy();
    expect(fetched).toEqual([functionRef.name]);
    expect(added).toEqual([
      [
        functionRef,
        expect.objectContaining({
          ...streamDefaults,
          source: "dynamodb",
          table: TABLE,
          batchSize: "100",
          startingPosition: "TRIM_HORIZON",
        }),
      ],
    ]);
    expect(result.structuredContent).toMatchObject({
      table: TABLE,
      function: functionRef.name,
      id: "mapping:6b3f1c2e-0d4a-4f7e-9a51-2c8e5f7d9b10",
    });
  });

  it("add_trigger takes a function ARN and returns the function name", async () => {
    const arn = "arn:aws:lambda:us-east-1:000000000000:function:sync-orders";
    const fetched: unknown[] = [];
    const lambda = {
      getFunction: async (name: string) => {
        fetched.push(name);
        return { Configuration: { FunctionName: "sync-orders", FunctionArn: arn } };
      },
    };
    const result = await kitRun(
      "dynamodb_add_trigger",
      { table: TABLE, function: arn },
      { lambda, lambdaTriggers: { addTrigger: async () => ({ UUID: "u-1" }) } },
    );

    expect(result.isError, result.content[0].text).toBeFalsy();
    expect(fetched).toEqual(["sync-orders"]);
    expect(result.structuredContent).toMatchObject({ table: TABLE, function: "sync-orders" });
  });

  it("add_trigger without function, with the old functionName, is rejected naming function", () => {
    const result = parse("dynamodb_add_trigger", { table: TABLE, functionName: "sync-orders" });

    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain("function");
  });

  it("create_table without table, with the old name, is rejected naming table", () => {
    const result = parse("dynamodb_create_table", {
      name: TABLE,
      partitionKey: { name: "userId", type: "S" },
    });

    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain("table");
  });

  it("the create_table and add_trigger description examples use table and function", () => {
    const create = tool("dynamodb_create_table").description;
    const trigger = tool("dynamodb_add_trigger").description;

    expect(create).toContain('{"table":"orders"');
    expect(create).not.toContain('{"name":"orders"');
    expect(trigger).toContain('"function":"sync-orders"');
    expect(trigger).not.toContain("functionName");
  });
});

describe("DynamoDB item tools", () => {
  const compositeKeys = {
    partitionKey: { name: "userId", type: "S" },
    sortKey: { name: "createdAt", type: "N" },
  };

  it("put_item without the sort key fails with the keyError message before calling Floci", async () => {
    const calls: unknown[] = [];

    const result = await run(
      "dynamodb_put_item",
      { table: TABLE, item: { userId: "u1", note: "gift wrap" } },
      {
        getTable: async () => COMPOSITE_TABLE_DESCRIPTION,
        getItem: async (...args: unknown[]) => {
          calls.push(args);
          return null;
        },
        putItem: async (...args: unknown[]) => {
          calls.push(args);
        },
      },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('Missing sort key "createdAt".');
    expect(calls).toEqual([]);
  });

  it.each([
    ["a new key creates the item only if absent and returns created true", null, true],
    [
      "an existing key replaces the whole item and returns created false",
      { userId: { S: "u1" }, createdAt: { N: "1" }, status: { S: "pending" } },
      false,
    ],
  ])("put_item on %s", async (_case, existing, created) => {
    const gets: unknown[][] = [];
    const puts: unknown[][] = [];

    const result = await run(
      "dynamodb_put_item",
      { table: TABLE, item: { userId: "u1", createdAt: 1, note: "gift wrap" } },
      {
        getTable: async () => COMPOSITE_TABLE_DESCRIPTION,
        getItem: async (...args: unknown[]) => {
          gets.push(args);
          return existing;
        },
        putItem: async (...args: unknown[]) => {
          puts.push(args);
        },
      },
    );

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ created });
    expect(gets).toEqual([
      [
        TABLE,
        expect.objectContaining({ userId: { S: "u1" }, createdAt: { N: "1" } }),
        compositeKeys,
      ],
    ]);
    expect(puts).toEqual([
      [
        TABLE,
        {
          item: { userId: { S: "u1" }, createdAt: { N: "1" }, note: { S: "gift wrap" } },
          createOnly: created,
          partitionKeyName: "userId",
        },
      ],
    ]);
  });

  it("delete_item deletes the parsed items by the table keys and returns the count", async () => {
    const deletes: unknown[][] = [];

    const result = await run(
      "dynamodb_delete_item",
      { table: TABLE, items: [{ userId: "u1", createdAt: 1 }] },
      {
        getTable: async () => COMPOSITE_TABLE_DESCRIPTION,
        getItem: async () => FOUND_ITEM,
        deleteItems: async (...args: unknown[]) => {
          deletes.push(args);
          return { count: 1, failures: [] };
        },
      },
    );

    expect(result.structuredContent).toEqual({ count: 1, consoleUrl: dynamodbRoutes.table(TABLE) });
    expect(deletes).toEqual([
      [TABLE, compositeKeys, [{ userId: { S: "u1" }, createdAt: { N: "1" } }]],
    ]);
  });

  it("delete_item with an item missing the sort key fails with the keyError message before calling Floci", async () => {
    const deletes: unknown[] = [];

    const result = await run(
      "dynamodb_delete_item",
      { table: TABLE, items: [{ userId: "u1" }] },
      {
        getTable: async () => COMPOSITE_TABLE_DESCRIPTION,
        getItem: async () => FOUND_ITEM,
        deleteItems: async (...args: unknown[]) => {
          deletes.push(args);
          return { count: 0, failures: [] };
        },
      },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('Missing sort key "createdAt".');
    expect(deletes).toEqual([]);
  });

  it("delete_item with the second key missing the sort key names item 2", async () => {
    const deletes: unknown[] = [];

    const result = await run(
      "dynamodb_delete_item",
      { table: TABLE, items: [{ userId: "u1", createdAt: 1 }, { userId: "u2" }] },
      {
        getTable: async () => COMPOSITE_TABLE_DESCRIPTION,
        getItem: async () => FOUND_ITEM,
        deleteItems: async (...args: unknown[]) => {
          deletes.push(args);
          return { count: 0, failures: [] };
        },
      },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('Item 2: Missing sort key "createdAt".');
    expect(deletes).toEqual([]);
  });

  it("import_item with items longer than MCP_MAX_TEXT_CHARS fails with the too-large error and the table's consoleUrl, before writing", async () => {
    const imports: unknown[] = [];

    const result = await run(
      "dynamodb_import_item",
      {
        table: TABLE,
        items: [{ userId: "u1", createdAt: 1, note: "x".repeat(MCP_MAX_TEXT_CHARS) }],
      },
      {
        getTable: async () => COMPOSITE_TABLE_DESCRIPTION,
        importItems: async (...args: unknown[]) => {
          imports.push(args);
          return { count: 1, failures: [] };
        },
      },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(
      `is too large for MCP, use the console: ${dynamodbRoutes.table(TABLE)}`,
    );
    expect(imports).toEqual([]);
  });

  it("import_item with the same key twice in the list fails on the second item and writes nothing", async () => {
    const imports: unknown[] = [];

    const result = await run(
      "dynamodb_import_item",
      {
        table: TABLE,
        items: [
          { userId: "x", createdAt: 1 },
          { userId: "x", createdAt: 1 },
        ],
      },
      {
        getTable: async () => COMPOSITE_TABLE_DESCRIPTION,
        importItems: async (...args: unknown[]) => {
          imports.push(args);
          return { count: 2, failures: [] };
        },
      },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("Item 2: Same key as item 1. Nothing was written.");
    expect(imports).toEqual([]);
  });

  it("import_item writes the parsed items by the table keys and returns the count", async () => {
    const imports: unknown[][] = [];

    const result = await run(
      "dynamodb_import_item",
      { table: TABLE, items: [{ userId: "u1", createdAt: 1, status: "active" }] },
      {
        getTable: async () => COMPOSITE_TABLE_DESCRIPTION,
        importItems: async (...args: unknown[]) => {
          imports.push(args);
          return { count: 1, failures: [] };
        },
      },
    );

    expect(result.structuredContent).toEqual({ count: 1, consoleUrl: dynamodbRoutes.table(TABLE) });
    expect(imports).toEqual([
      [
        TABLE,
        compositeKeys,
        [{ userId: { S: "u1" }, createdAt: { N: "1" }, status: { S: "active" } }],
      ],
    ]);
  });

  describe("format json numbers that lost digits when the request body was parsed", () => {
    const LOST_DIGITS_HINT = 'send it in format dynamodb, e.g. {"N":"12345678901234567890"}';
    const roundedId: number = JSON.parse("9007199254740993");
    const longDecimal: number = JSON.parse("0.30000000000000004");

    it("put_item with a rounded number inside a map fails with the format dynamodb hint before calling Floci", async () => {
      const calls: unknown[] = [];

      const result = await run(
        "dynamodb_put_item",
        { table: TABLE, item: { userId: "u1", createdAt: 1, order: { externalId: roundedId } } },
        {
          getTable: async () => COMPOSITE_TABLE_DESCRIPTION,
          getItem: async (...args: unknown[]) => {
            calls.push(args);
            return null;
          },
          putItem: async (...args: unknown[]) => {
            calls.push(args);
          },
        },
      );

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('"externalId"');
      expect(result.content[0].text).toContain(LOST_DIGITS_HINT);
      expect(calls).toEqual([]);
    });

    it("put_item keeps a safe integer and a short decimal", async () => {
      const puts: unknown[][] = [];

      const result = await run(
        "dynamodb_put_item",
        { table: TABLE, item: { userId: "u1", createdAt: Number.MAX_SAFE_INTEGER, price: 19.99 } },
        {
          getTable: async () => COMPOSITE_TABLE_DESCRIPTION,
          getItem: async () => null,
          putItem: async (...args: unknown[]) => {
            puts.push(args);
          },
        },
      );

      expect(result.isError, result.content[0].text).toBeFalsy();
      expect(puts[0][1]).toMatchObject({
        item: { createdAt: { N: "9007199254740991" }, price: { N: "19.99" } },
      });
    });

    it("delete_item with a rounded key fails with the format dynamodb hint before calling Floci", async () => {
      const deletes: unknown[] = [];

      const result = await run(
        "dynamodb_delete_item",
        { table: TABLE, items: [{ userId: "u1", createdAt: roundedId }] },
        {
          getTable: async () => COMPOSITE_TABLE_DESCRIPTION,
          getItem: async () => FOUND_ITEM,
          deleteItems: async (...args: unknown[]) => {
            deletes.push(args);
            return { count: 1, failures: [] };
          },
        },
      );

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('"createdAt"');
      expect(result.content[0].text).toContain(LOST_DIGITS_HINT);
      expect(deletes).toEqual([]);
    });

    it("put_item with a rounded partition key fails with the format dynamodb hint before reading or writing", async () => {
      const calls: unknown[] = [];

      const result = await run(
        "dynamodb_put_item",
        { table: TABLE, item: { orderId: roundedId, status: "paid" } },
        {
          getTable: async () => NUMBER_KEY_TABLE_DESCRIPTION,
          getItem: async (...args: unknown[]) => {
            calls.push(args);
            return null;
          },
          putItem: async (...args: unknown[]) => {
            calls.push(args);
          },
        },
      );

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('"orderId"');
      expect(result.content[0].text).toContain(LOST_DIGITS_HINT);
      expect(calls).toEqual([]);
    });

    it("import_item with a good item then one holding a 17-digit decimal rejects the whole batch and writes nothing", async () => {
      const imports: unknown[] = [];

      const result = await run(
        "dynamodb_import_item",
        {
          table: TABLE,
          items: [
            { userId: "u1", createdAt: 1, total: 19.99 },
            { userId: "u2", createdAt: 2, total: longDecimal },
          ],
        },
        {
          getTable: async () => COMPOSITE_TABLE_DESCRIPTION,
          importItems: async (...args: unknown[]) => {
            imports.push(args);
            return { count: 1, failures: [] };
          },
        },
      );

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('"total"');
      expect(result.content[0].text).toContain(LOST_DIGITS_HINT);
      expect(imports).toEqual([]);
    });

    it("read_item get with a rounded key fails with the format dynamodb hint before calling Floci", async () => {
      const fetched: unknown[] = [];

      const result = await run(
        "dynamodb_read_item",
        { method: "get", table: TABLE, key: { userId: "u1", createdAt: roundedId } },
        {
          getTable: async () => COMPOSITE_TABLE_DESCRIPTION,
          getItem: async (...args: unknown[]) => {
            fetched.push(args);
            return undefined;
          },
        },
      );

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('"createdAt"');
      expect(result.content[0].text).toContain(LOST_DIGITS_HINT);
      expect(fetched).toEqual([]);
    });
  });

  describe("lost digits name the item and the attribute", () => {
    const roundedId: number = JSON.parse("9007199254740993");
    const longDecimal: number = JSON.parse("0.30000000000000004");
    const TEXT_HINT = "send the number as a string";
    const searchedInputs: { search: unknown }[] = [];
    beforeEach(() => {
      searchedInputs.length = 0;
    });
    const searchFake = {
      getTable: async () => NUMBER_KEY_TABLE_DESCRIPTION,
      searchItems: async (_table: string, input: { search: unknown }) => {
        searchedInputs.push(input);
        return { items: [], count: 0, scannedCount: 0 };
      },
    };

    it("import_item names the item and the attribute", async () => {
      const result = await run(
        "dynamodb_import_item",
        {
          table: TABLE,
          items: [
            { userId: "u1", createdAt: 1, total: 5 },
            { userId: "u2", createdAt: 2, total: longDecimal },
            { userId: "u3", createdAt: 3, total: 7 },
          ],
        },
        { getTable: async () => COMPOSITE_TABLE_DESCRIPTION },
      );

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toMatch(/^Item 2: /);
      expect(result.content[0].text).toContain('"total"');
    });

    it("put_item names the attribute of a list value, not its index", async () => {
      const result = await run(
        "dynamodb_put_item",
        { table: TABLE, item: { userId: "u1", createdAt: 1, tags: [1, roundedId] } },
        { getTable: async () => COMPOSITE_TABLE_DESCRIPTION },
      );

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('"tags"');
      expect(result.content[0].text).not.toContain('"1"');
      expect(result.content[0].text).not.toMatch(/^Item /);
    });

    it("put_item names the list attribute when the list mixes maps and numbers", async () => {
      const result = await run(
        "dynamodb_put_item",
        { table: TABLE, item: { userId: "u1", createdAt: 1, history: [{ at: 1 }, roundedId] } },
        { getTable: async () => COMPOSITE_TABLE_DESCRIPTION },
      );

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('"history"');
    });

    it("delete_item names the item with the bad key", async () => {
      const result = await run(
        "dynamodb_delete_item",
        {
          table: TABLE,
          items: [
            { userId: "u1", createdAt: 1 },
            { userId: "u2", createdAt: roundedId },
          ],
        },
        { getTable: async () => COMPOSITE_TABLE_DESCRIPTION },
      );

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toMatch(/^Item 2: /);
      expect(result.content[0].text).toContain('"createdAt"');
    });

    it("read_item query rejects a rounded partitionKeyValue with the text hint", () => {
      const result = parse("dynamodb_read_item", {
        method: "query",
        table: TABLE,
        partitionKeyValue: roundedId,
      });

      expect(result.success).toBe(false);
      expect(result.error?.message).toContain(TEXT_HINT);
    });

    it("read_item rejects a rounded scan filter value and query sort key value with the text hint", () => {
      const filter = parse("dynamodb_read_item", {
        method: "scan",
        table: TABLE,
        filters: [{ attribute: "total", operator: "=", type: "N", value: roundedId }],
      });
      const sortKey = parse("dynamodb_read_item", {
        method: "query",
        table: TABLE,
        partitionKeyValue: "1",
        sortKey: { operator: "=", value: roundedId },
      });

      expect(filter.error?.message).toContain(TEXT_HINT);
      expect(sortKey.error?.message).toContain(TEXT_HINT);
    });

    it("read_item query passes a partitionKeyValue sent as a string with exact digits", async () => {
      const result = await run(
        "dynamodb_read_item",
        { method: "query", table: TABLE, partitionKeyValue: "9007199254740993" },
        searchFake,
      );

      expect(result.isError, result.content[0].text).toBeFalsy();
      expect(searchedInputs[0].search).toMatchObject({ partitionKeyValue: "9007199254740993" });
    });

    it("read_item rejects a rounded secondValue of a sort key between and of a scan filter between", () => {
      const sortKey = parse("dynamodb_read_item", {
        method: "query",
        table: TABLE,
        partitionKeyValue: "1",
        sortKey: { operator: "between", value: 1, secondValue: roundedId },
      });
      const filter = parse("dynamodb_read_item", {
        method: "scan",
        table: TABLE,
        filters: [
          { attribute: "total", operator: "between", type: "N", value: 1, secondValue: roundedId },
        ],
      });

      expect(sortKey.error?.message).toContain(TEXT_HINT);
      expect(filter.error?.message).toContain(TEXT_HINT);
    });

    it("read_item query and scan send 1.5 and negative numbers as their exact text", async () => {
      await run(
        "dynamodb_read_item",
        {
          method: "query",
          table: TABLE,
          partitionKeyValue: -1.5,
          sortKey: { operator: "between", value: -3, secondValue: 1.5 },
        },
        { ...searchFake, getTable: async () => COMPOSITE_TABLE_DESCRIPTION },
      );
      await run(
        "dynamodb_read_item",
        {
          method: "scan",
          table: TABLE,
          filters: [
            { attribute: "total", operator: "between", type: "N", value: -2, secondValue: 1.5 },
          ],
        },
        searchFake,
      );

      expect(searchedInputs[0].search).toMatchObject({
        partitionKeyValue: "-1.5",
        sortKey: { value: "-3", secondValue: "1.5" },
      });
      expect(searchedInputs[1].search).toMatchObject({
        filters: [{ value: "-2", secondValue: "1.5" }],
      });
    });

    it("import_item names the attribute of a list value", async () => {
      const result = await run(
        "dynamodb_import_item",
        { table: TABLE, items: [{ userId: "u1", createdAt: 1, tags: [1, roundedId] }] },
        { getTable: async () => COMPOSITE_TABLE_DESCRIPTION },
      );

      expect(result.content[0].text).toMatch(/^Item 1: "tags"/);
    });
  });

  describe("format dynamodb", () => {
    const dynamoKey = { userId: { S: "u1" }, createdAt: { N: "1" } };
    const dynamoItem = { ...dynamoKey, tags: { SS: ["gift", "express"] } };

    it("put_item sends the DynamoDB JSON item as is", async () => {
      const puts: unknown[][] = [];

      await run(
        "dynamodb_put_item",
        { table: TABLE, format: ITEM_FORMATS.dynamodb, item: dynamoItem },
        {
          getTable: async () => COMPOSITE_TABLE_DESCRIPTION,
          getItem: async () => null,
          putItem: async (...args: unknown[]) => {
            puts.push(args);
          },
        },
      );

      expect(puts).toEqual([
        [TABLE, { item: dynamoItem, createOnly: true, partitionKeyName: "userId" }],
      ]);
    });

    it("delete_item deletes by the DynamoDB JSON keys as is", async () => {
      const deletes: unknown[][] = [];

      await run(
        "dynamodb_delete_item",
        { table: TABLE, format: ITEM_FORMATS.dynamodb, items: [dynamoKey] },
        {
          getTable: async () => COMPOSITE_TABLE_DESCRIPTION,
          getItem: async () => FOUND_ITEM,
          deleteItems: async (...args: unknown[]) => {
            deletes.push(args);
            return { count: 1, failures: [] };
          },
        },
      );

      expect(deletes).toEqual([[TABLE, compositeKeys, [dynamoKey]]]);
    });

    const exactKey = { userId: { S: "u1" }, createdAt: { N: "9007199254740993" } };
    const exactItem = { ...exactKey, externalId: { N: "12345678901234567890" } };

    it("put_item sends numbers beyond JS precision with their exact digits", async () => {
      const puts: unknown[][] = [];

      const result = await run(
        "dynamodb_put_item",
        { table: TABLE, format: ITEM_FORMATS.dynamodb, item: exactItem },
        {
          getTable: async () => COMPOSITE_TABLE_DESCRIPTION,
          getItem: async () => null,
          putItem: async (...args: unknown[]) => {
            puts.push(args);
          },
        },
      );

      expect(result.isError, result.content[0].text).toBeFalsy();
      expect(puts).toEqual([
        [TABLE, { item: exactItem, createOnly: true, partitionKeyName: "userId" }],
      ]);
    });

    it("delete_item deletes by a key beyond JS precision with its exact digits", async () => {
      const deletes: unknown[][] = [];

      const result = await run(
        "dynamodb_delete_item",
        { table: TABLE, format: ITEM_FORMATS.dynamodb, items: [exactKey] },
        {
          getTable: async () => COMPOSITE_TABLE_DESCRIPTION,
          getItem: async () => FOUND_ITEM,
          deleteItems: async (...args: unknown[]) => {
            deletes.push(args);
            return { count: 1, failures: [] };
          },
        },
      );

      expect(result.isError, result.content[0].text).toBeFalsy();
      expect(deletes).toEqual([[TABLE, compositeKeys, [exactKey]]]);
    });

    it("import_item writes the DynamoDB JSON items as is", async () => {
      const imports: unknown[][] = [];

      await run(
        "dynamodb_import_item",
        { table: TABLE, format: ITEM_FORMATS.dynamodb, items: [dynamoItem] },
        {
          getTable: async () => COMPOSITE_TABLE_DESCRIPTION,
          importItems: async (...args: unknown[]) => {
            imports.push(args);
            return { count: 1, failures: [] };
          },
        },
      );

      expect(imports).toEqual([[TABLE, compositeKeys, [dynamoItem]]]);
    });
  });
});

describe("DynamoDB checks before Floci", () => {
  const errorOf = async (name: string, input: object, fake: object) => {
    const result = await run(name, { table: TABLE, ...input }, fake);
    expect(result.isError).toBe(true);
    return result.content[0].text;
  };
  const indexed = { getTable: async () => INDEXED_TABLE_DESCRIPTION };

  it("import_item writes nothing when an item has the wrong type for an index key", async () => {
    const items = [{ userId: "u1" }, { userId: "u2", status: "open" }, { userId: "u3", status: 5 }];

    expect(await errorOf("dynamodb_import_item", { items }, indexed)).toBe(
      'Item 3: The partition key "status" of index byStatus must be a String. Nothing was written.',
    );
  });

  it("refuses a sort key condition that can't apply", async () => {
    const query = { method: "query", partitionKeyValue: "u1" };
    const sortKey = { operator: "=", value: "x" };

    expect(await errorOf("dynamodb_read_item", { ...query, sortKey }, indexed)).toBe(
      `Table ${TABLE} has no sort key: leave sortKey out.`,
    );
    expect(
      await errorOf("dynamodb_read_item", { ...query, indexName: INDEX_NAME, sortKey }, indexed),
    ).toBe(`Index ${INDEX_NAME} has no sort key: leave sortKey out.`);
    expect(
      parse("dynamodb_read_item", { table: TABLE, ...query, sortKey: { operator: "=" } }).error
        ?.issues[0].path,
    ).toEqual(["sortKey", "value"]);
    expect(
      parse("dynamodb_read_item", {
        table: TABLE,
        ...query,
        sortKey: { operator: "=", value: " " },
      }).success,
    ).toBe(false);
  });

  it("read_item takes true as true or text for a BOOL filter", () => {
    const valueOf = (value: unknown) =>
      parse("dynamodb_read_item", {
        table: TABLE,
        method: "scan",
        filters: [{ attribute: "paid", operator: "=", type: "BOOL", value }],
      }).data;
    expect(valueOf(true)).toEqual(valueOf("true"));
    expect(valueOf(true)).toBeDefined();
  });

  it("create_table refuses a KMS key its encryption doesn't use", () => {
    const created = parse("dynamodb_create_table", {
      table: "orders",
      partitionKey: { name: "id", type: "S" },
      kmsKeyId: "alias/app",
    });
    expect(created.error?.issues.map(({ message }) => message)).toEqual([
      "Set encryption to customer to use kmsKeyId.",
    ]);
  });
});

describe("a missing table", () => {
  it.each([
    ["dynamodb_read_table", { method: "get", table: "orders-t" }],
    ["dynamodb_put_item", { table: "orders-t", item: { userId: "u1" } }],
    ["dynamodb_clear_table", { table: "orders-t" }],
  ])("%s suggests the close names", async (name, input) => {
    const result = await run(name, input, {
      getTable: async () => {
        throw Object.assign(new Error("Requested resource not found"), {
          name: "ResourceNotFoundException",
          $metadata: { httpStatusCode: 400 },
        });
      },
      listTables: async () => [{ TableName: "orders" }, { TableName: "billing" }],
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("Table orders-t not found. Did you mean: orders?");
  });
});

describe("a table sent as an ARN", () => {
  it("links to the table by name", async () => {
    const result = await run(
      "dynamodb_put_item",
      { table: `arn:aws:dynamodb:us-east-1:000000000000:table/${TABLE}`, item: { userId: "u1" } },
      {
        getTable: async () => TABLE_DESCRIPTION,
        getItem: async () => undefined,
        putItem: async () => undefined,
      },
    );

    expect(result.structuredContent).toEqual({
      created: true,
      consoleUrl: dynamodbRoutes.table(TABLE),
    });
  });
});
