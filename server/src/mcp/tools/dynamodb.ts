import { z } from "zod";
import { checkKmsKey, tableNameOf, tableNamed } from "../references.ts";
import {
  CREATE_TABLE_DEFAULTS,
  createTableSchema,
  DYNAMODB_SERVICE_ID,
  dynamodbRoutes,
  dynamoJsonReason,
  EMPTY_SEARCH,
  FILTER_OPERATORS,
  FILTER_VALUE_TYPES,
  hasLostDigits,
  type IndexKeys,
  indexKeysOf,
  type Item,
  ITEM_FORMATS,
  type ItemFormat,
  itemSearchSchema,
  keyChanged,
  keyError,
  keyLabel,
  keySchemaOf,
  needsDynamoJson,
  parseEditorText,
  parseImportText,
  SEARCH_MODES,
  SORT_KEY_OPERATORS,
  streamChangeWarning,
  streamSchema,
  TABLE_ENCRYPTION,
  TABLE_TABS,
  toCreateTableInput,
  toEditorText,
  toItemSearch,
  toStreamChange,
  toTimeToLiveChange,
  ttlSchema,
} from "@localconsole/core/dynamodb";
import { mappingRow } from "@localconsole/core/lambda";
import { enumOfKeys, errorMessage, withTab } from "@localconsole/core/shared";
import { APP_DATA_WARNING, GET_METHOD, LIST_METHOD, MCP_MAX_TEXT_CHARS } from "../constants.ts";
import {
  awsPageShape,
  onlyWith,
  renamedFormInput,
  jsonOfToken,
  NEXT_TOKEN_MESSAGE,
  pageShape,
  requiredUnlessList,
  tokenOf,
  nameOf,
} from "../input.ts";
import { bulkResult, ok, page } from "../result.ts";
import { addStreamTrigger, streamTriggerInput } from "../triggers.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  type ToolContext,
  type ToolGroup,
} from "../tool.ts";

const ITEM_NOT_FOUND_MESSAGE = "Item not found.";

const pageTooLarge = (consoleUrl: string) =>
  new Error(`This page is too large for MCP: lower limit, or use the console: ${consoleUrl}`);
const itemTooLarge = (consoleUrl: string) =>
  new Error(`This item is too large for MCP, use the console: ${consoleUrl}`);
const indexNotFound = (indexName: string, table: string) =>
  new Error(`Index ${indexName} not found on table ${table}; read the table to see its indexes.`);
const lostDigitsError = (attribute: string, position?: number) =>
  new Error(
    `${position ? `Item ${position}: ` : ""}"${attribute}" holds a number that format json can't keep exactly; send it in format dynamodb, e.g. {"N":"12345678901234567890"}.`,
  );

const itemsUrl = ({ consoleUrl }: ToolContext, table: string) =>
  consoleUrl(dynamodbRoutes.table(tableNameOf(table)));
const settingsUrl = ({ consoleUrl }: ToolContext, table: string) =>
  consoleUrl(
    withTab(dynamodbRoutes.table(tableNameOf(table)), TABLE_TABS.settings, TABLE_TABS.items),
  );

type TableDescription = Awaited<ReturnType<ToolContext["services"]["dynamodb"]["getTable"]>>;

const streamMappingsOf = async (
  { services }: ToolContext,
  { StreamSpecification, LatestStreamArn }: TableDescription,
) =>
  StreamSpecification?.StreamEnabled && LatestStreamArn
    ? services.lambda.listMappings({ sourceArn: LatestStreamArn })
    : [];

const exactTextOrNumber = () =>
  z
    .union([
      z.string(),
      z
        .number()
        .refine(
          (value) => !hasLostDigits(value),
          'This number lost digits when the request was parsed; send the number as a string, e.g. "12345678901234567890".',
        ),
    ])
    .transform(String);

const searchValue = (description: string) => exactTextOrNumber().default("").describe(description);

const itemFormat = z
  .enum([ITEM_FORMATS.json, ITEM_FORMATS.dynamodb])
  .default(ITEM_FORMATS.json)
  .describe(
    "json: plain JSON; dynamodb: DynamoDB JSON. Binary values need format dynamodb. A page holding values plain JSON can't keep exactly comes back as dynamodb, with formatReason.",
  );

const writeTable = nameOf("table name").describe("Table name.");

// The request body is already parsed, so a number past JS precision arrives here rounded
function rejectLostDigits(raw: unknown, position?: number) {
  const listAttributes = new Map<unknown, string>();
  JSON.stringify(raw, function (this: unknown, key, value: unknown) {
    const attribute = listAttributes.get(this) ?? key;
    if (Array.isArray(value)) listAttributes.set(value, attribute);
    if (typeof value === "number" && hasLostDigits(value))
      throw lostDigitsError(attribute, position);
    return value;
  });
}

function itemsText(raw: unknown, format: ItemFormat) {
  if (format === ITEM_FORMATS.json)
    if (Array.isArray(raw)) raw.forEach((item, index) => rejectLostDigits(item, index + 1));
    else rejectLostDigits(raw);
  return JSON.stringify(raw);
}

function keyedItem(raw: Record<string, unknown>, format: ItemFormat, keys: IndexKeys): Item {
  const item = parseEditorText(itemsText(raw, format), format);
  const problem = keyError(item, keys);
  if (problem) throw new Error(problem);
  return item;
}

// -- Read table --

const readTable = defineTool({
  name: "dynamodb_read_table",
  description:
    "Reads DynamoDB tables. method list: every table with its description; get: the description (key schema, indexes, stream, encryption) and the TTL settings; triggers: the Lambda triggers of the table's stream.",
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, GET_METHOD, "triggers"]),
      table: z.string().trim().optional().describe("Table name. Required unless method is list."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("table")),
  annotations: READ_ONLY,
  handler: async ({ method, table, limit, nextToken }, context) => {
    const { dynamodb } = context.services;
    if (method === LIST_METHOD)
      return ok(
        page(await dynamodb.listTables(), limit, nextToken),
        context.consoleUrl(dynamodbRoutes.tables),
      );

    const name = table!;
    if (method === GET_METHOD) {
      const description = await tableNamed(context.services, name);
      const timeToLive = await dynamodb.getTimeToLive(name);
      return ok({ table: description, timeToLive }, settingsUrl(context, name));
    }

    const mappings = await streamMappingsOf(context, await tableNamed(context.services, name));
    return ok({ triggers: mappings.map(mappingRow) }, settingsUrl(context, name));
  },
});

// -- Read item --

// One format per page. A binary key concerns every item, so its reason comes before an item's own
function itemsOut(items: Item[], requested: ItemFormat, keys: IndexKeys) {
  const formatReason =
    dynamoJsonReason(undefined, keys) ?? items.map(needsDynamoJson).find(Boolean);
  const format = formatReason ? ITEM_FORMATS.dynamodb : requested;

  return {
    format,
    ...(formatReason && { formatReason }),
    items: items.map((item): unknown => JSON.parse(toEditorText(item, format))),
  };
}

const parseStartKey = (nextToken: string) => {
  try {
    return parseEditorText(jsonOfToken(nextToken), ITEM_FORMATS.dynamodb);
  } catch {
    return undefined;
  }
};

// A token edited by hand must not reach Floci as ExclusiveStartKey
function startKeyOf(nextToken: string, keySchemas: IndexKeys[]): Item {
  const startKey = parseStartKey(nextToken);
  const isValidKey = startKey && keySchemas.every((keys) => !keyError(startKey, keys));
  if (!isValidKey) throw new Error(NEXT_TOKEN_MESSAGE);
  return startKey;
}

// Floci can return the start key again as LastEvaluatedKey on the last page; paging on would loop
const nextTokenOf = (tableKeys: IndexKeys, lastKey?: Item, startKey?: Item) => {
  if (!lastKey) return {};
  const isRepeatedStartKey = Boolean(startKey && !keyChanged(startKey, lastKey, tableKeys));
  return isRepeatedStartKey
    ? {}
    : { nextToken: tokenOf(toEditorText(lastKey, ITEM_FORMATS.dynamodb)) };
};

const readItem = defineTool({
  name: "dynamodb_read_item",
  description: `Reads items of a DynamoDB table. method scan: every item, or of indexName; query: items with partitionKeyValue, narrowed by sortKey; get: one whole item by key. scan and query take filters, return a page of up to limit items and a nextToken while more remain; a page can be empty and still have a nextToken when filters skip items. ${APP_DATA_WARNING}`,
  inputSchema: z
    .strictObject({
      method: z.enum([SEARCH_MODES.scan, SEARCH_MODES.query, GET_METHOD]),
      table: writeTable,
      format: itemFormat,
      key: z
        .record(z.string(), z.unknown())
        .optional()
        .describe(
          'Key attributes of the item in format, e.g. {"userId":"u1"}. Required for method get.',
        ),
      indexName: z
        .string()
        .trim()
        .optional()
        .describe("Index to scan or query instead of the table."),
      partitionKeyValue: exactTextOrNumber()
        .optional()
        .describe("Partition key value, required for method query."),
      sortKey: z
        .strictObject({
          operator: enumOfKeys(SORT_KEY_OPERATORS),
          value: exactTextOrNumber()
            .refine((value) => value.trim(), "Enter a sort key value.")
            .describe("Sort key value."),
          secondValue: searchValue("End of the range for operator between."),
        })
        .optional()
        .describe("Sort key condition for method query."),
      filters: z
        .array(
          z
            .strictObject({
              attribute: z.string().describe("Attribute name."),
              operator: enumOfKeys(FILTER_OPERATORS),
              type: enumOfKeys(FILTER_VALUE_TYPES).describe("Type of value."),
              value: z
                .union([z.boolean(), exactTextOrNumber()])
                .transform(String)
                .optional()
                .describe("Value, not needed for exists / not_exists."),
              secondValue: searchValue("End of the range for operator between."),
            })
            .refine(
              ({ operator, value }) =>
                value !== undefined || operator === "exists" || operator === "not_exists",
              { path: ["value"], message: "Enter a value, or use operator exists or not_exists." },
            )
            .transform(({ value = "", ...filter }) => ({ ...filter, value })),
        )
        .optional(),
      descending: z.boolean().optional().describe("Query in descending sort key order."),
      ...awsPageShape,
    })
    .superRefine((values, context) => {
      if (values.method === GET_METHOD && !values.key)
        context.addIssue({
          code: "custom",
          path: ["key"],
          message: `Enter key for method "${GET_METHOD}".`,
        });
    })
    .superRefine(
      onlyWith("method", {
        key: [GET_METHOD],
        indexName: [SEARCH_MODES.scan, SEARCH_MODES.query],
        filters: [SEARCH_MODES.scan, SEARCH_MODES.query],
        partitionKeyValue: [SEARCH_MODES.query],
        sortKey: [SEARCH_MODES.query],
        descending: [SEARCH_MODES.query],
      }),
    ),
  annotations: READ_ONLY,
  handler: async ({ method, table, format, key, limit, nextToken, ...search }, context) => {
    const { dynamodb } = context.services;
    const description = await tableNamed(context.services, table);
    const tableKeys = keySchemaOf(description);

    if (method === GET_METHOD) {
      const keyItem = keyedItem(key!, format, tableKeys);
      const found = await dynamodb.getItem(table, keyItem, tableKeys);
      if (!found) throw new Error(ITEM_NOT_FOUND_MESSAGE);
      const {
        items: [item],
        ...shown
      } = itemsOut([found], format, tableKeys);
      const result = { ...shown, item };
      const url = itemsUrl(context, table);
      if (JSON.stringify(result).length > MCP_MAX_TEXT_CHARS) throw itemTooLarge(url);
      return ok(result, url);
    }

    const keysFor = (indexName: string) => keySchemaOf(description, indexName || undefined);
    if (search.indexName && !keysFor(search.indexName).partitionKey)
      throw indexNotFound(search.indexName, table);
    if (search.sortKey && !keysFor(search.indexName ?? "").sortKey)
      throw new Error(
        `${search.indexName ? `Index ${search.indexName}` : `Table ${table}`} has no sort key: leave sortKey out.`,
      );
    const form = itemSearchSchema(keysFor).parse({ ...EMPTY_SEARCH, ...search, mode: method });
    const keys = keysFor(form.indexName);
    const startKey = nextToken === undefined ? undefined : startKeyOf(nextToken, [tableKeys, keys]);
    const { items, lastKey } = await dynamodb.searchItems(
      table,
      { search: toItemSearch(form), keys, limit },
      startKey,
    );

    const url = itemsUrl(context, table);
    const result = {
      ...itemsOut(items, format, tableKeys),
      ...nextTokenOf(tableKeys, lastKey, startKey),
    };
    if (JSON.stringify(result).length > MCP_MAX_TEXT_CHARS) throw pageTooLarge(url);
    return ok(result, url);
  },
});

// -- Item writes --

const itemListTooLarge = (consoleUrl: string) =>
  new Error(`The item list is too large for MCP, use the console: ${consoleUrl}`);

const itemObject = z.record(z.string(), z.unknown());

const putItem = defineTool({
  name: "dynamodb_put_item",
  description:
    "Creates an item, or replaces the whole item that has the same key: attributes not sent are removed, so read it with dynamodb_read_item get first and send every attribute. Put with a new key to duplicate an item. Returns created true or false.",
  inputSchema: z.strictObject({
    table: writeTable,
    format: itemFormat,
    item: itemObject.describe(
      'The whole item in format, key attributes included, e.g. {"userId":"u1","createdAt":1,"status":"active"}.',
    ),
  }),
  annotations: DESTROYS,
  handler: async ({ table, format, item }, context) => {
    const { dynamodb } = context.services;
    const keys = keySchemaOf(await tableNamed(context.services, table));
    const parsed = keyedItem(item, format, keys);
    const created = !(await dynamodb.getItem(table, parsed, keys));
    await dynamodb.putItem(table, {
      item: parsed,
      createOnly: created,
      partitionKeyName: keys.partitionKey.name,
    });
    return ok({ created }, itemsUrl(context, table));
  },
});

const deleteItem = defineTool({
  name: "dynamodb_delete_item",
  description:
    "Deletes items of a DynamoDB table by their key; failures lists the keys that aren't in the table.",
  inputSchema: z.strictObject({
    table: writeTable,
    format: itemFormat,
    items: z
      .array(itemObject)
      .min(1)
      .describe('Key attributes of each item in format, e.g. [{"userId":"u1","createdAt":1}].'),
  }),
  annotations: DESTROYS,
  handler: async ({ table, format, items }, context) => {
    const { dynamodb } = context.services;
    const keys = keySchemaOf(await tableNamed(context.services, table));
    const keyItems = parseImportText(itemsText(items, format), format, keys);
    const existing = await Promise.all(keyItems.map((key) => dynamodb.getItem(table, key, keys)));
    const isFound = (_key: Item, index: number) => Boolean(existing[index]);
    const missing = keyItems.filter((key, index) => !isFound(key, index));
    const deleted = await dynamodb.deleteItems(table, keys, keyItems.filter(isFound));

    return bulkResult(
      {
        count: deleted.count,
        failures: [
          ...missing.map((key) => `${keyLabel(key, keys)}: ${ITEM_NOT_FOUND_MESSAGE}`),
          ...deleted.failures,
        ],
      },
      itemsUrl(context, table),
    );
  },
});

function checkedItems(...input: Parameters<typeof parseImportText>) {
  try {
    return parseImportText(...input);
  } catch (error) {
    throw new Error(`${errorMessage(error)} Nothing was written.`);
  }
}

const importItem = defineTool({
  name: "dynamodb_import_item",
  description:
    "Writes a list of items to a DynamoDB table, like Import items in the console. The whole list is checked first (keys, index keys, the same key twice) and nothing is written if one item is wrong; an item whose key is already in the table is replaced.",
  inputSchema: z.strictObject({
    table: writeTable,
    format: itemFormat,
    items: z
      .array(itemObject)
      .min(1)
      .describe('Whole items in format, e.g. [{"userId":"u1","createdAt":1,"status":"active"}].'),
  }),
  annotations: DESTROYS,
  handler: async ({ table, format, items }, context) => {
    const url = itemsUrl(context, table);
    const text = itemsText(items, format);
    if (text.length > MCP_MAX_TEXT_CHARS) throw itemListTooLarge(url);
    const { dynamodb } = context.services;
    const description = await tableNamed(context.services, table);
    const keys = keySchemaOf(description);
    const parsed = checkedItems(text, format, keys, indexKeysOf(description));
    return bulkResult(await dynamodb.importItems(table, keys, parsed), url);
  },
});

// -- Table writes --

const { name: _name, partitionKey: _partitionKey, ...createTableDefaults } = CREATE_TABLE_DEFAULTS;

const createTable = defineTool({
  name: "dynamodb_create_table",
  description:
    'Creates an on-demand DynamoDB table, like Create table in the console. sortKey is optional; each GSI in indexes needs name, partitionKey and sortKey (name "" for none). encryption customer needs kmsKeyId (key id, ARN or alias). Example: {"table":"orders","partitionKey":{"name":"userId","type":"S"},"sortKey":{"name":"createdAt","type":"N"}}',
  inputSchema: renamedFormInput(
    createTableSchema,
    createTableDefaults,
    {},
    { name: { to: "table", describe: "Name of the new table." } },
  ).superRefine(onlyWith("encryption", { kmsKeyId: [TABLE_ENCRYPTION.customer] })),
  annotations: CREATES,
  handler: async (values, context) => {
    await checkKmsKey(context.services, values.kmsKeyId);
    await context.services.dynamodb.createTable(toCreateTableInput(values));
    return ok({ table: values.name }, settingsUrl(context, values.name));
  },
});

const switchedOff = (setting: string) =>
  new Error(`${setting} is off on this table: send ${setting}.enabled true to turn it on.`);

const updateTable = defineTool({
  name: "dynamodb_update_table",
  description:
    "Changes the TTL and / or the stream of a DynamoDB table. Fields not sent keep their current value. Turning TTL on lets DynamoDB delete expired items. Turning the stream off or changing its view type stops its Lambda triggers from getting item changes; warning says how many.",
  inputSchema: z
    .strictObject({
      table: writeTable,
      timeToLive: z.strictObject(ttlSchema.shape).partial().optional(),
      stream: streamSchema.partial().strict().optional(),
    })
    .refine((input) => input.timeToLive || input.stream, "Send timeToLive, stream or both."),
  annotations: DESTROYS,
  handler: async ({ table, timeToLive, stream }, context) => {
    const { dynamodb } = context.services;
    const url = settingsUrl(context, table);

    const description = stream && (await tableNamed(context.services, table));
    const current = description?.StreamSpecification;
    const change = stream && toStreamChange(stream, current);
    if (change && !change.enabled && stream.enabled === undefined) throw switchedOff("stream");

    if (timeToLive) {
      const ttlChange = toTimeToLiveChange(timeToLive, await dynamodb.getTimeToLive(table));
      if (!ttlChange.enabled && timeToLive.enabled === undefined) throw switchedOff("timeToLive");
      await dynamodb.updateTimeToLive(table, ttlSchema.parse(ttlChange));
    }
    if (!description || !change) return ok({}, url);

    const triggerCount = (await streamMappingsOf(context, description)).length;
    await dynamodb.updateStream(table, change);
    const warning = streamChangeWarning(current, change, triggerCount);
    return ok({ ...(warning && { warning }) }, url);
  },
});

const deleteTable = defineTool({
  name: "dynamodb_delete_table",
  description: "Deletes a DynamoDB table with all its items, like Delete in the console.",
  inputSchema: z.strictObject({ table: writeTable }),
  annotations: DESTROYS,
  handler: async ({ table }, context) =>
    bulkResult(
      await context.services.dynamodb.deleteTables([table]),
      context.consoleUrl(dynamodbRoutes.tables),
    ),
});

const clearTable = defineTool({
  name: "dynamodb_clear_table",
  description:
    "Deletes every item of a DynamoDB table and keeps the table, its indexes, stream and TTL, like Delete all items in the console.",
  inputSchema: z.strictObject({ table: writeTable }),
  annotations: DESTROYS,
  handler: async ({ table }, context) => {
    const { dynamodb } = context.services;
    const keys = keySchemaOf(await tableNamed(context.services, table));
    return bulkResult(await dynamodb.deleteAllItems(table, keys), itemsUrl(context, table));
  },
});

const addTrigger = defineTool({
  name: "dynamodb_add_trigger",
  description:
    'Makes a Lambda function run on the item changes of a DynamoDB table, like Create trigger in the console. The table\'s stream must be on (dynamodb_update_table). A function can trigger on a stream only once. Example: {"table":"orders","function":"sync-orders","batchSize":100}',
  inputSchema: streamTriggerInput({ table: writeTable }),
  annotations: CREATES,
  handler: async ({ table, ...values }, context) =>
    ok(
      { table, ...(await addStreamTrigger(context, values, { source: "dynamodb", table })) },
      settingsUrl(context, table),
    ),
});

export const DYNAMODB_TOOLS: ToolGroup = {
  id: DYNAMODB_SERVICE_ID,
  tools: [
    readTable,
    readItem,
    createTable,
    updateTable,
    deleteTable,
    putItem,
    deleteItem,
    importItem,
    clearTable,
    addTrigger,
  ],
};
