import { randomUUID } from "node:crypto";
import {
  DescribeCacheClustersCommand,
  DescribeReplicationGroupsCommand,
  type ElastiCacheClient,
  type Endpoint,
} from "@aws-sdk/client-elasticache";
import { Redis } from "ioredis";
import {
  BINARY_ELEMENT_NOTE,
  clusterNotFoundMessage,
  MEMCACHED_ENGINE,
  type Address,
} from "@localconsole/core/elasticache";
import { chunks, MEBIBYTE, undefinedWhenMissing } from "@localconsole/core/shared";
import {
  HTTP_BAD_GATEWAY,
  HTTP_BAD_REQUEST,
  HTTP_CONFLICT,
  HTTP_NOT_FOUND,
} from "../../constants.ts";
import { reachableHost } from "../../flociHost.ts";
import { HttpError } from "../../middleware/error.ts";
import {
  isBinaryText,
  REDIS_ERROR_CODES,
  type CreateKeyInput,
  type KeyPage,
  type KeySummary,
  type KeyUpdate,
  type KeyValue,
  type RedisKeyType,
  type ServerInfo,
} from "./contract.ts";

// Fail after 5 seconds instead of hanging when Redis is unreachable
const CONNECT_TIMEOUT_MS = 5000;
const COMMAND_TIMEOUT_MS = 5000;
const READY_STATUS = "ready";

const NOT_FOUND_FAULTS = new Set(["ReplicationGroupNotFoundFault", "CacheClusterNotFoundFault"]);
const isClusterMissing = (error: unknown) => NOT_FOUND_FAULTS.has((error as Error).name);
const REDIS_ENGINE = "redis";

const UNSUPPORTED_REASONS = {
  clusterMode: "Viewing keys isn't supported for clusters with cluster mode on yet.",
  secured: "Viewing keys isn't supported for clusters with AUTH or TLS yet.",
  memcached: "Memcached clusters aren't supported.",
};

// ~50 keys per page; scan at most 10,000 keys per request so rarely matching patterns don't hang
const KEYS_PAGE_SIZE = 50;
const SCAN_BATCH_SIZE = 1000;
const SCAN_LIMIT_PER_REQUEST = 10_000;
const SCAN_DONE = "0";
const COLLECTION_PAGE_SIZE = 100;
// Strings larger than this only report their size, not their content
const STRING_VALUE_MAX_BYTES = MEBIBYTE;

const TTL_NO_EXPIRY = -1;
const TTL_KEY_MISSING = -2;
const TYPE_NONE = "none";
const WRONG_TYPE_PREFIX = "WRONGTYPE";
// A Redis reply error for one command (not a connection error). ioredis types ReplyError as any,
// so match it by name
const REPLY_ERROR_NAME = "ReplyError";
const isReplyError = (error: unknown): error is Error =>
  error instanceof Error && error.name === REPLY_ERROR_NAME;

const INFO_LINE_SEPARATOR = "\r\n";
const INFO_FIELD_SEPARATOR = ":";

const ttlOrNull = (ttl: number) => (ttl === TTL_NO_EXPIRY ? null : ttl);
const nextCursor = (cursor: string) => (cursor === SCAN_DONE ? null : cursor);

const PAIR_SIZE = 2;

const utf8Decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
// Saving back a string decoded from binary data would corrupt it, so binary returns null
function utf8OrNull(buffer: Buffer | null): string | null {
  if (!buffer) return null;
  try {
    return utf8Decoder.decode(buffer);
  } catch {
    return null;
  }
}

const keyNotFound = (name: string) =>
  new HttpError(HTTP_NOT_FOUND, REDIS_ERROR_CODES.keyNotFound, `Key ${name} not found.`);
const itemNotFound = (item: string, rest = "") =>
  new HttpError(HTTP_NOT_FOUND, REDIS_ERROR_CODES.memberNotFound, `${item} not found.${rest}`);

/** Redis deletes what it finds and stays silent about the rest. */
function reportMissing(what: string, names: readonly unknown[], found: readonly unknown[]) {
  const missing = names.filter((_name, index) => !found[index]);
  if (!missing.length) return;

  const rest = missing.length < names.length ? " The others are deleted." : "";
  throw itemNotFound(`${what} ${missing.join(", ")}`, rest);
}

const BINARY_REFUSAL = `${BINARY_ELEMENT_NOTE}: it isn't text, so the console can't write it without corrupting it. Use a Redis client.`;

const binaryFlag = (text: string) => (isBinaryText(text) ? { binary: true as const } : {});

/** Strings are read as real text, so only the collection operations can hit a decoded binary element. */
function refuseBinary(update: KeyUpdate) {
  if (update.operation === "setString") return;
  if (
    Object.values(update)
      .flat()
      .some((part) => typeof part === "string" && isBinaryText(part))
  ) {
    throw new HttpError(HTTP_BAD_REQUEST, REDIS_ERROR_CODES.binaryValue, BINARY_REFUSAL);
  }
}

const alreadyExists = (message: string) =>
  new HttpError(HTTP_CONFLICT, REDIS_ERROR_CODES.alreadyExists, message);

export function createRedisConnector(elastiCache: ElastiCacheClient, flociUrl: string) {
  const connections = new Map<string, Redis>();

  const unsupported = (reason: string) =>
    new HttpError(HTTP_BAD_REQUEST, REDIS_ERROR_CODES.unsupportedCluster, reason);

  // The browser only sends the cluster name; the address is always looked up from Floci, never taken from the client
  async function addressOf(cluster: string): Promise<Address> {
    let endpoint: Endpoint | undefined;
    const groups = await undefinedWhenMissing(
      () => elastiCache.send(new DescribeReplicationGroupsCommand({ ReplicationGroupId: cluster })),
      isClusterMissing,
    );
    const group = groups?.ReplicationGroups?.[0];
    if (group) {
      if (group.ClusterEnabled) throw unsupported(UNSUPPORTED_REASONS.clusterMode);
      if (group.AuthTokenEnabled || group.TransitEncryptionEnabled || group.UserGroupIds?.length) {
        throw unsupported(UNSUPPORTED_REASONS.secured);
      }
      endpoint = group.NodeGroups?.[0]?.PrimaryEndpoint;
    } else {
      const clusters = await undefinedWhenMissing(
        () =>
          elastiCache.send(
            new DescribeCacheClustersCommand({ CacheClusterId: cluster, ShowCacheNodeInfo: true }),
          ),
        isClusterMissing,
      );
      const node = clusters?.CacheClusters?.[0];
      if (!node) {
        throw new HttpError(
          HTTP_NOT_FOUND,
          REDIS_ERROR_CODES.clusterNotFound,
          clusterNotFoundMessage(cluster),
        );
      }
      if (node.Engine === MEMCACHED_ENGINE) throw unsupported(UNSUPPORTED_REASONS.memcached);
      if (node.AuthTokenEnabled || node.TransitEncryptionEnabled) {
        throw unsupported(UNSUPPORTED_REASONS.secured);
      }
      endpoint = node.CacheNodes?.[0]?.Endpoint;
    }
    if (!endpoint?.Address || !endpoint.Port) {
      throw new HttpError(
        HTTP_CONFLICT,
        REDIS_ERROR_CODES.clusterNotReady,
        `Cluster ${cluster} has no endpoint yet`,
      );
    }
    return { host: reachableHost(endpoint.Address, flociUrl), port: endpoint.Port };
  }

  function connectionTo({ host, port }: Address): Redis {
    const address = `${host}:${port}`;
    const existing = connections.get(address);
    if (existing) return existing;
    const connection = new Redis({
      host,
      port,
      connectTimeout: CONNECT_TIMEOUT_MS,
      commandTimeout: COMMAND_TIMEOUT_MS,
      maxRetriesPerRequest: 0,
      retryStrategy: () => null,
    });
    // Connection errors already surface through each command; listen so Node doesn't treat them as unhandled
    connection.on("error", () => undefined);
    connection.on("end", () => connections.delete(address));
    connections.set(address, connection);
    return connection;
  }

  return async function withRedis<T>(
    cluster: string,
    run: (redis: Redis) => Promise<T>,
  ): Promise<T> {
    const redis = connectionTo(await addressOf(cluster));
    try {
      return await run(redis);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      if (isReplyError(error)) {
        if (error.message.startsWith(WRONG_TYPE_PREFIX)) {
          throw new HttpError(
            HTTP_CONFLICT,
            REDIS_ERROR_CODES.wrongType,
            "This change doesn't fit the key's type. Read the key again to see its type.",
          );
        }
        throw new HttpError(HTTP_BAD_REQUEST, REDIS_ERROR_CODES.redisError, error.message);
      }
      if (redis.status !== READY_STATUS) {
        throw new HttpError(
          HTTP_BAD_GATEWAY,
          REDIS_ERROR_CODES.redisUnavailable,
          `Can't connect to ${cluster}: ${(error as Error).message}`,
        );
      }
      throw error;
    }
  };
}

export type WithRedis = ReturnType<typeof createRedisConnector>;

// ---------- Key ----------

export async function listKeys(
  redis: Redis,
  query: { pattern: string; type?: RedisKeyType; cursor: string },
  { wanted = KEYS_PAGE_SIZE, scanLimit = SCAN_LIMIT_PER_REQUEST } = {},
): Promise<KeyPage> {
  const names: string[] = [];
  let cursor = query.cursor;
  let scanned = 0;
  do {
    const [next, batch] = query.type
      ? await redis.scan(
          cursor,
          "MATCH",
          query.pattern,
          "COUNT",
          SCAN_BATCH_SIZE,
          "TYPE",
          query.type,
        )
      : await redis.scan(cursor, "MATCH", query.pattern, "COUNT", SCAN_BATCH_SIZE);
    names.push(...batch);
    cursor = next;
    scanned += SCAN_BATCH_SIZE;
  } while (
    cursor !== SCAN_DONE &&
    names.filter((name) => !isBinaryText(name)).length < wanted &&
    scanned < scanLimit
  );

  const pipeline = redis.pipeline();
  for (const name of names) pipeline.type(name).ttl(name);
  const replies = (await pipeline.exec()) ?? [];
  const keys: KeySummary[] = [];
  let binaryNames = 0;
  names.forEach((name, position) => {
    const type = replies[position * 2]?.[1] as string;
    const ttl = replies[position * 2 + 1]?.[1] as number;
    // Key expired or was deleted during the scan, or its name isn't text so it can't be looked up
    if (type === TYPE_NONE || ttl === TTL_KEY_MISSING) {
      if (isBinaryText(name)) binaryNames += 1;
      return;
    }
    keys.push({ name, type, ttl: ttlOrNull(ttl) });
  });
  return { keys, cursor: nextCursor(cursor), ...(binaryNames && { binaryNames }) };
}

export async function readKey(
  redis: Redis,
  name: string,
  cursor: string,
  count = COLLECTION_PAGE_SIZE,
): Promise<KeyValue> {
  const [type, ttl] = await Promise.all([redis.type(name), redis.ttl(name)]);
  if (type === TYPE_NONE) throw keyNotFound(name);
  const base = { name, type, ttl: ttlOrNull(ttl) };
  const offset = Number(cursor);
  const lastOnPage = offset + count - 1;
  const nextOffset = (length: number) => (offset + count < length ? String(offset + count) : null);

  switch (type) {
    case "string": {
      const length = await redis.strlen(name);
      const value =
        length > STRING_VALUE_MAX_BYTES ? null : utf8OrNull(await redis.getBuffer(name));
      return { ...base, kind: "string", length, value };
    }
    case "hash": {
      const [length, [next, flat]] = await Promise.all([
        redis.hlen(name),
        redis.hscan(name, cursor, "COUNT", count),
      ]);
      const items = chunks(flat, PAIR_SIZE).map(([field, value]) => ({
        field,
        value,
        ...(isBinaryText(field) && { binaryField: true as const }),
        ...(isBinaryText(value) && { binaryValue: true as const }),
      }));
      return { ...base, kind: "hash", length, items, cursor: nextCursor(next) };
    }
    case "list": {
      const [length, values] = await Promise.all([
        redis.llen(name),
        redis.lrange(name, offset, lastOnPage),
      ]);
      const items = values.map((value, position) => ({
        index: offset + position,
        value,
        ...binaryFlag(value),
      }));
      return { ...base, kind: "list", length, items, cursor: nextOffset(length) };
    }
    case "set": {
      const [length, [next, members]] = await Promise.all([
        redis.scard(name),
        redis.sscan(name, cursor, "COUNT", count),
      ]);
      const items = members.map((member) => ({ member, ...binaryFlag(member) }));
      return { ...base, kind: "set", length, items, cursor: nextCursor(next) };
    }
    case "zset": {
      const [length, flat] = await Promise.all([
        redis.zcard(name),
        redis.zrange(name, String(offset), String(lastOnPage), "WITHSCORES"),
      ]);
      const items = chunks(flat, PAIR_SIZE).map(([member, score]) => ({
        member,
        score,
        ...binaryFlag(member),
      }));
      return { ...base, kind: "zset", length, items, cursor: nextOffset(length) };
    }
    default:
      return { ...base, kind: "unsupported" };
  }
}

export async function createKey(redis: Redis, input: CreateKeyInput) {
  if (await redis.exists(input.name)) throw alreadyExists("A key with this name already exists");
  const transaction = redis.multi();
  switch (input.type) {
    case "string":
      transaction.set(input.name, input.value);
      break;
    case "hash":
      transaction.hset(input.name, input.field!, input.value);
      break;
    case "list":
      transaction.rpush(input.name, input.value);
      break;
    case "set":
      transaction.sadd(input.name, input.value);
      break;
    case "zset":
      transaction.zadd(input.name, input.score!, input.value);
      break;
  }
  if (input.ttl) transaction.expire(input.name, input.ttl);
  await transaction.exec();
}

const isThere = (value: string | null) => value !== null;

/** SET replaces a key of any type, and KEEPTTL keeps the expiry the app set. */
async function setString(redis: Redis, name: string, value: string) {
  const type = await redis.type(name);
  if (type !== "string")
    throw new HttpError(
      HTTP_CONFLICT,
      REDIS_ERROR_CODES.wrongType,
      `Key ${name} is a ${type}, not a string.`,
    );
  await redis.set(name, value, "KEEPTTL");
}

export async function updateKey(redis: Redis, name: string, update: KeyUpdate) {
  refuseBinary(update);
  if (!(await redis.exists(name))) throw keyNotFound(name);
  switch (update.operation) {
    case "setString":
      await setString(redis, name, update.value);
      return;
    case "addField":
      if (!(await redis.hsetnx(name, update.field, update.value))) {
        throw alreadyExists(`Field ${update.field} already exists`);
      }
      return;
    case "setField":
      await redis.hset(name, update.field, update.value);
      return;
    case "deleteFields": {
      const found = (await redis.hmget(name, ...update.fields)).map(isThere);
      await redis.hdel(name, ...update.fields);
      reportMissing("Field", update.fields, found);
      return;
    }
    case "push":
      if (update.end === "head") await redis.lpush(name, update.value);
      else await redis.rpush(name, update.value);
      return;
    case "setIndex":
      if (update.index >= (await redis.llen(name))) throw itemNotFound(`Index ${update.index}`);
      await redis.lset(name, update.index, update.value);
      return;
    case "deleteIndexes": {
      const length = await redis.llen(name);
      const found = update.indexes.map((index) => index < length);
      // Redis can't delete by index: mark each position, then remove the marker, in one transaction
      const marker = `__localconsole_deleted_${randomUUID()}__`;
      const transaction = redis.multi();
      for (const index of update.indexes.filter((_index, at) => found[at]))
        transaction.lset(name, index, marker);
      transaction.lrem(name, 0, marker);
      await transaction.exec();
      reportMissing("Index", update.indexes, found);
      return;
    }
    case "addMembers":
      if (!(await redis.sadd(name, ...update.members))) {
        throw alreadyExists(`Member ${update.members[0]} already exists`);
      }
      return;
    case "deleteMembers": {
      const found = await redis.smismember(name, ...update.members);
      await redis.srem(name, ...update.members);
      reportMissing("Member", update.members, found);
      return;
    }
    case "addScoredMember":
      if (!(await redis.zadd(name, "NX", update.score, update.member))) {
        throw alreadyExists(`Member ${update.member} already exists`);
      }
      return;
    case "setScore":
      if ((await redis.zscore(name, update.member)) === null)
        throw itemNotFound(`Member ${update.member}`);
      await redis.zadd(name, "XX", update.score, update.member);
      return;
    case "deleteScoredMembers": {
      const found = (await redis.zmscore(name, ...update.members)).map(isThere);
      await redis.zrem(name, ...update.members);
      reportMissing("Member", update.members, found);
      return;
    }
  }
}

export async function setTtl(redis: Redis, name: string, seconds: number | null) {
  if (seconds === null) {
    // PERSIST returns 0 even when the key had no TTL, so check existence separately
    if (!(await redis.exists(name))) throw keyNotFound(name);
    await redis.persist(name);
    return;
  }
  if (!(await redis.expire(name, seconds))) throw keyNotFound(name);
}

// ---------- Server ----------

function parseInfo(text: string): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const line of text.split(INFO_LINE_SEPARATOR)) {
    const separator = line.indexOf(INFO_FIELD_SEPARATOR);
    if (separator > 0) fields[line.slice(0, separator)] = line.slice(separator + 1);
  }
  return fields;
}

export async function serverInfo(redis: Redis): Promise<ServerInfo> {
  const [text, keys] = await Promise.all([redis.info(), redis.dbsize()]);
  const fields = parseInfo(text);
  // Valkey reports both redis_version (for compatibility) and valkey_version; Redis has no server_name
  return {
    engine: fields.server_name ?? REDIS_ENGINE,
    version: fields.valkey_version ?? fields.redis_version,
    memoryUsedBytes: Number(fields.used_memory),
    clients: Number(fields.connected_clients),
    keys,
    uptimeSeconds: Number(fields.uptime_in_seconds),
  };
}
