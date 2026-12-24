import { z } from "zod";
import {
  addressText,
  binaryValueNote,
  CLUSTER_TABS,
  clusterNotFoundMessage,
  composeConnectionString,
  connectionString,
  CREATE_CLUSTER_NOTE,
  createClusterSchema,
  DEFAULT_ENGINE,
  DELETE_CLUSTERS_WARNING,
  ELASTICACHE_SERVICE_ID,
  elasticacheRoutes,
  engineLogGroup,
  RESET_PORT_NOTE,
  SEARCH_PARAMS,
  UNSUPPORTED_KEY_NOTE,
  unsupportedKeyTitle,
  type Cluster,
} from "@localconsole/core/elasticache";
import {
  errorMessage,
  runEach,
  staticFlociNoteText,
  withQuery,
  withTab,
} from "@localconsole/core/shared";
import { HttpError } from "../../middleware/error.ts";
import {
  createKey,
  listKeys,
  readKey,
  serverInfo,
  setTtl,
  updateKey,
} from "../../routes/redis/client.ts";
import {
  ALL_KEYS_PATTERN,
  createKeyInputSchema,
  deleteKeysSchema,
  keysQuerySchema,
  keyUpdateSchema,
  REDIS_ERROR_CODES,
  START_CURSOR,
  ttlInputSchema,
  type CollectionValue,
  type KeyValue,
} from "../../routes/redis/contract.ts";
import {
  APP_DATA_WARNING,
  GET_METHOD,
  LIST_METHOD,
  MCP_MAX_TEXT_CHARS,
  MCP_PAGE_SIZE,
} from "../constants.ts";
import {
  nameOf,
  onlyWith,
  pageShape,
  renamedFormInput,
  required,
  requiredUnlessList,
  withoutEmpty,
} from "../input.ts";
import { actOnFound, bulkResult, ok, page, tooLargeForMcp } from "../result.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  type ToolContext,
  type ToolGroup,
} from "../tool.ts";

// The browser stops at 10,000 keys to stay quick. Here a key it missed would look deleted
const SCAN_LIMIT = 1_000_000;
const KEY_REMOVED_WARNING = "The change removed the key, so ttl was not set.";
const UNSUPPORTED_CLUSTERS =
  "Clusters with cluster mode on, AUTH or TLS, and Memcached clusters, can't be read or changed here.";

const clusterName = nameOf("cluster").describe("Cluster name.");
const keyName = z.string().min(1, "Enter a key.").describe("Key name.");

const clustersUrl = ({ consoleUrl }: ToolContext) => consoleUrl(elasticacheRoutes.clusters);
const clusterUrl = ({ consoleUrl }: ToolContext, cluster: string) =>
  consoleUrl(elasticacheRoutes.cluster(cluster));
const keyUrl = ({ consoleUrl }: ToolContext, cluster: string, key: string) =>
  consoleUrl(withQuery(elasticacheRoutes.cluster(cluster), { [SEARCH_PARAMS.key]: key }));

async function clusterNamed({ services }: ToolContext, name: string) {
  const cluster = (await services.elasticache.listClusters()).find(({ id }) => id === name);
  if (!cluster) throw new Error(clusterNotFoundMessage(name));
  return cluster;
}

const clusterView = (cluster: Cluster) =>
  withoutEmpty({
    cluster: cluster.id,
    engine: cluster.engine,
    engineVersion: cluster.engineVersion,
    status: cluster.status,
    clusterMode: cluster.clusterMode,
    nodeType: cluster.nodeType,
    endpoint: cluster.endpoint && addressText(cluster.endpoint),
    createdAt: cluster.createdAt,
  });

async function clusterDetails({ services }: ToolContext, cluster: Cluster) {
  const { endpoint, readerEndpoint } = cluster;
  const reader = readerEndpoint && addressText(readerEndpoint);
  const server = await services.redis(cluster.id, serverInfo).then(
    (info) => ({ serverInfo: info }),
    (error: unknown) => ({ warning: errorMessage(error) }),
  );

  return withoutEmpty({
    ...clusterView(cluster),
    arn: cluster.arn,
    readerEndpoint: endpoint && reader !== addressText(endpoint) ? reader : undefined,
    nodes: cluster.nodes.map(({ id, role, status }) => withoutEmpty({ node: id, role, status })),
    connectionString: endpoint && connectionString(endpoint),
    composeConnectionString: endpoint && composeConnectionString(endpoint, services.flociUrl),
    logGroup: engineLogGroup(cluster.id),
    ...server,
  });
}

const BINARY_ITEMS_NOTE =
  "Items with binary: true aren't text, so their value isn't shown. Read and change them with a Redis client.";
const binaryNamesNote = (count: number) =>
  `${count} more ${count === 1 ? "key has" : "keys have"} a name that isn't text (Java serialization writes such names): use a Redis client for them.`;

// Text a binary element can't show is left out; binary: true says it was there
function collectionItems(value: CollectionValue): (object | string)[] {
  switch (value.kind) {
    case "hash":
      return value.items.map(({ field, value: text, binaryField, binaryValue }) =>
        binaryField || binaryValue
          ? { ...(!binaryField && { field }), ...(!binaryValue && { value: text }), binary: true }
          : { field, value: text },
      );
    case "list":
      return value.items.map(({ index, value: text, binary }) =>
        binary ? { index, binary } : { index, value: text },
      );
    case "set":
      return value.items.map(({ member, binary }) => (binary ? { binary } : member));
    case "zset":
      return value.items.map(({ member, score, binary }) =>
        binary ? { score, binary } : { member, score },
      );
  }
}

function itemsView(value: CollectionValue) {
  const items = collectionItems(value);
  const hasBinary = items.some((item) => typeof item === "object" && "binary" in item);
  return { items, ...(hasBinary && { note: BINARY_ITEMS_NOTE }) };
}

// An empty string is a real Redis value, so value is kept even when empty
function keyValueView(value: KeyValue) {
  const base = withoutEmpty({ key: value.name, type: value.type, ttl: value.ttl });
  switch (value.kind) {
    case "string":
      return {
        ...base,
        length: value.length,
        ...(value.value === null
          ? { note: binaryValueNote(value.length) }
          : { value: value.value }),
      };
    case "unsupported":
      return { ...base, note: `${unsupportedKeyTitle(value.type)}. ${UNSUPPORTED_KEY_NOTE}` };
    default:
      return {
        ...base,
        length: value.length,
        ...itemsView(value),
        ...(value.cursor && { nextToken: value.cursor }),
      };
  }
}

const readCluster = defineTool({
  name: "elasticache_read_cluster",
  description:
    "Reads ElastiCache clusters (Valkey, Redis OSS). method list: every cluster. get: one cluster with its nodes, how to connect (connectionString from your machine, composeConnectionString from containers in the console's docker compose) and live serverInfo; warning says why serverInfo is missing, for example while the cluster is creating. Floci runs Valkey 8 for every cluster, so a Redis OSS cluster reports engine valkey in serverInfo.",
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, GET_METHOD]),
      cluster: z.string().optional().describe("Cluster name. Required unless method is list."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("cluster")),
  annotations: READ_ONLY,
  handler: async ({ method, cluster, limit, nextToken }, context) => {
    if (method === LIST_METHOD) {
      const clusters = await context.services.elasticache.listClusters();
      const { items, ...rest } = page(clusters, limit, nextToken);
      return ok({ ...rest, items: items.map(clusterView) }, clustersUrl(context));
    }

    const found = await clusterNamed(context, required(cluster, "cluster"));
    const detailsPath = withTab(
      elasticacheRoutes.cluster(found.id),
      CLUSTER_TABS.details,
      CLUSTER_TABS.keys,
    );
    return ok(await clusterDetails(context, found), context.consoleUrl(detailsPath));
  },
});

const readKeyTool = defineTool({
  name: "elasticache_read_key",
  description: `Reads keys in database 0 of a cluster. method list: keys matching pattern (and type) with their type and ttl; truncated: true means the database has too many keys to scan them all, so narrow with pattern or type. get: one key with its value; hashes, lists, sets and sorted sets come in pages of limit elements, small hashes and sets whole. ttl is seconds left; no ttl means no expiry. A value too large for MCP is refused with a console link: a smaller limit helps only for lists, sorted sets and large hashes or sets. ${UNSUPPORTED_CLUSTERS} ${APP_DATA_WARNING}`,
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, GET_METHOD]),
      cluster: clusterName,
      key: z.string().min(1).optional().describe("Key name. Required unless method is list."),
      pattern: z
        .string()
        .min(1)
        .optional()
        .describe(`Glob for list, for example user:*. Default ${ALL_KEYS_PATTERN}.`),
      type: keysQuerySchema.shape.type,
      ...pageShape,
      limit: pageShape.limit.describe("Keys per page for list, elements per page for get."),
    })
    .superRefine(requiredUnlessList("key"))
    .superRefine(onlyWith("method", { type: [LIST_METHOD], pattern: [LIST_METHOD] })),
  annotations: READ_ONLY,
  handler: async ({ method, cluster, key, pattern, type, limit, nextToken }, context) => {
    const { redis } = context.services;
    if (method === LIST_METHOD) {
      const pageEnd = Number(nextToken ?? 0) + (limit ?? MCP_PAGE_SIZE);
      const listing = await redis(cluster, (client) =>
        listKeys(
          client,
          { pattern: pattern ?? ALL_KEYS_PATTERN, type, cursor: START_CURSOR },
          { wanted: pageEnd + 1, scanLimit: SCAN_LIMIT },
        ),
      );
      const { items, ...rest } = page(listing.keys, limit, nextToken);
      return ok(
        {
          ...rest,
          items: items.map(({ name, ...summary }) => withoutEmpty({ key: name, ...summary })),
          ...(listing.cursor && listing.keys.length <= pageEnd && { truncated: true }),
          ...(listing.binaryNames && { note: binaryNamesNote(listing.binaryNames) }),
        },
        clusterUrl(context, cluster),
      );
    }

    const name = required(key, "key");
    const url = keyUrl(context, cluster, name);
    const value = await redis(cluster, (client) =>
      readKey(client, name, nextToken ?? START_CURSOR, limit ?? MCP_PAGE_SIZE),
    );
    const view = keyValueView(value);
    if (JSON.stringify(view).length > MCP_MAX_TEXT_CHARS) throw tooLargeForMcp(`Key ${name}`, url);
    return ok(view, url);
  },
});

const createCluster = defineTool({
  name: "elasticache_create_cluster",
  description: `Creates a cluster. ${CREATE_CLUSTER_NOTE} It starts creating: read it with elasticache_read_cluster method get until serverInfo shows, which also gives its connection string. The first cluster downloads the Valkey image, so it takes longer. ${staticFlociNoteText(RESET_PORT_NOTE)}`,
  inputSchema: renamedFormInput(
    createClusterSchema,
    { engine: DEFAULT_ENGINE },
    {},
    { name: { to: "cluster", describe: "Name of the new cluster." } },
  ),
  annotations: CREATES,
  handler: async ({ name, engine }, context) => {
    const { ReplicationGroup } = await context.services.elasticache.createCluster({ name, engine });
    return ok(
      withoutEmpty({ cluster: name, status: ReplicationGroup?.Status }),
      clusterUrl(context, name),
    );
  },
});

const deleteCluster = defineTool({
  name: "elasticache_delete_cluster",
  description: `Deletes clusters. ${DELETE_CLUSTERS_WARNING}`,
  inputSchema: z.strictObject({ clusters: z.array(clusterName).min(1) }),
  annotations: DESTROYS,
  handler: async ({ clusters }, context) =>
    bulkResult(
      await actOnFound(
        clusters,
        (name) => clusterNamed(context, name),
        context.services.elasticache.deleteClusters,
      ),
      clustersUrl(context),
    ),
});

const ttlInput = z
  .union([z.number(), z.null(), z.string().trim().min(1).transform(Number)])
  .pipe(ttlInputSchema.shape.seconds);

const createKeyTool = defineTool({
  name: "elasticache_create_key",
  description: `Creates a key in database 0 with its first value: the string, or the first field of a hash (needs field), element of a list or set, or member of a sorted set (needs score). ttl is in seconds; leave it out for no expiry. Fails when the key exists.`,
  inputSchema: renamedFormInput(
    createKeyInputSchema,
    {},
    {
      cluster: clusterName,
      ttl: ttlInput.default(null).describe("Seconds until the key expires. Default: no expiry."),
    },
    { name: { to: "key", describe: "Name of the new key." } },
  ).superRefine(onlyWith("type", { field: ["hash"], score: ["zset"] })),
  annotations: CREATES,
  handler: async ({ cluster, ...input }, context) => {
    await context.services.redis(cluster, (client) => createKey(client, input));
    return ok({ key: input.name }, keyUrl(context, cluster, input.name));
  },
});

const updateKeyTool = defineTool({
  name: "elasticache_update_key",
  description: `Changes a key: change edits its value (pick one operation; addField and addScoredMember fail when the item exists, addMembers when all of them do, setScore when the member is missing), ttl sets its expiry. Send change, ttl or both; a missing key is an error, never created. When change removes the last element, the key is gone and warning says ttl was not set.`,
  inputSchema: z
    .strictObject({
      cluster: clusterName,
      key: keyName,
      change: keyUpdateSchema.optional(),
      ttl: ttlInput.optional().describe("Seconds until the key expires; null removes the expiry."),
    })
    .refine(({ change, ttl }) => change !== undefined || ttl !== undefined, {
      message: "Send change, ttl or both.",
    }),
  annotations: DESTROYS,
  handler: async ({ cluster, key, change, ttl }, context) => {
    const { redis } = context.services;
    const url = keyUrl(context, cluster, key);
    if (change)
      await redis(cluster, (client) => updateKey(client, key, change)).catch((error: unknown) => {
        if (ttl === undefined) throw error;
        throw new Error(`${errorMessage(error)} ttl was not set.`, { cause: error });
      });
    if (ttl === undefined) return ok({ key }, url);

    try {
      await redis(cluster, (client) => setTtl(client, key, ttl));
    } catch (error) {
      const keyGone = error instanceof HttpError && error.code === REDIS_ERROR_CODES.keyNotFound;
      if (change && keyGone) return ok({ key, warning: KEY_REMOVED_WARNING }, url);
      throw error;
    }
    return ok({ key, ttl }, url);
  },
});

const deleteKeyTool = defineTool({
  name: "elasticache_delete_key",
  description:
    "Deletes keys. A key that doesn't exist is listed in failures while the others are still deleted.",
  inputSchema: z.strictObject({ cluster: clusterName, keys: deleteKeysSchema.shape.names }),
  annotations: DESTROYS,
  handler: async ({ cluster, keys }, context) => {
    const result = await context.services.redis(cluster, (client) =>
      runEach(keys, String, async (key) => {
        if (!(await client.del(key))) throw new Error("not found");
      }),
    );
    return bulkResult(result, clusterUrl(context, cluster));
  },
});

const flushDatabaseTool = defineTool({
  name: "elasticache_flush_database",
  description: `Deletes every key in database 0 of a cluster. This can't be undone.`,
  inputSchema: z.strictObject({ cluster: clusterName }),
  annotations: DESTROYS,
  handler: async ({ cluster }, context) => {
    await context.services.redis(cluster, (client) => client.flushdb());
    return ok({ flushed: true }, clusterUrl(context, cluster));
  },
});

export const ELASTICACHE_TOOLS: ToolGroup = {
  id: ELASTICACHE_SERVICE_ID,
  tools: [
    readCluster,
    readKeyTool,
    createCluster,
    deleteCluster,
    createKeyTool,
    updateKeyTool,
    deleteKeyTool,
    flushDatabaseTool,
  ],
};
