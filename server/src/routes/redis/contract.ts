// Redis API contract shared with web (imported via the @server alias).
// Types, zod schemas and plain constants only; no Node imports.
import { z } from "zod";

export const REDIS_KEY_TYPES = ["string", "hash", "list", "set", "zset"] as const;
export type RedisKeyType = (typeof REDIS_KEY_TYPES)[number];

export const ALL_KEYS_PATTERN = "*";
export const START_CURSOR = "0";
const DELETE_KEYS_MAX = 1000;

export const REDIS_ERROR_CODES = {
  clusterNotFound: "ClusterNotFound",
  clusterNotReady: "ClusterNotReady",
  unsupportedCluster: "UnsupportedCluster",
  keyNotFound: "KeyNotFound",
  memberNotFound: "MemberNotFound",
  alreadyExists: "AlreadyExists",
  wrongType: "WrongType",
  binaryValue: "BinaryValue",
  redisError: "RedisError",
  redisUnavailable: "RedisUnavailable",
} as const;

/** Bytes that aren't UTF-8 read as U+FFFD: the text looks right, but writing it back destroys the value. */
export const isBinaryText = (text: string) => text.includes("\uFFFD");

export interface KeySummary {
  name: string;
  type: string; // type Redis reports; may be one the console doesn't support yet (e.g. stream)
  ttl: number | null; // seconds; null = no expiry
}

export interface KeyPage {
  keys: KeySummary[];
  cursor: string | null; // null = whole DB scanned
  binaryNames?: number; // keys left out because their name isn't text
}

interface HashEntry {
  field: string;
  value: string;
  binaryField?: true;
  binaryValue?: true;
}

interface ListElement {
  index: number;
  value: string;
  binary?: true;
}

interface SetMember {
  member: string;
  binary?: true;
}

interface ScoredMember {
  member: string;
  score: string; // Redis's original string (may be "inf")
  binary?: true;
}

// One page of a key's value. Collections have a cursor for Load more; null = done
export type KeyValue =
  | (KeySummary & { kind: "string"; length: number; value: string | null }) // null: binary or too large
  | (KeySummary & { kind: "hash"; length: number; items: HashEntry[]; cursor: string | null })
  | (KeySummary & { kind: "list"; length: number; items: ListElement[]; cursor: string | null })
  | (KeySummary & { kind: "set"; length: number; items: SetMember[]; cursor: string | null })
  | (KeySummary & { kind: "zset"; length: number; items: ScoredMember[]; cursor: string | null })
  | (KeySummary & { kind: "unsupported" });

export type CollectionValue = Exclude<KeyValue, { kind: "string" | "unsupported" }>;

export const nameSchema = z.string().min(1);
const textSchema = z.string(); // Redis values may be empty
/** Redis returns a score as text, so take it back as text too. */
const scoreSchema = z
  .union([z.number(), z.string().trim().min(1).transform(Number)])
  .pipe(z.number().finite());
const ttlSecondsSchema = z.number().int().positive();
const membersSchema = z.array(textSchema).min(1);
const indexSchema = z.number().int().nonnegative();

const CURSOR_PATTERN = /^\d+$/;
export const cursorSchema = z.string().regex(CURSOR_PATTERN).default(START_CURSOR);

export const keysQuerySchema = z.object({
  pattern: z.string().min(1).default(ALL_KEYS_PATTERN),
  type: z.enum(REDIS_KEY_TYPES).optional(),
  cursor: cursorSchema,
});

export const deleteKeysSchema = z.object({
  names: z.array(nameSchema).min(1).max(DELETE_KEYS_MAX),
});

export const createKeyInputSchema = z
  .object({
    name: nameSchema,
    type: z.enum(REDIS_KEY_TYPES),
    value: textSchema, // string: the value; list/set/zset: first element; hash: value of the first field
    field: nameSchema.optional(), // hash
    score: scoreSchema.optional(), // sorted set
    ttl: ttlSecondsSchema.nullable(),
  })
  .refine((input) => input.type !== "hash" || input.field !== undefined, {
    path: ["field"],
    message: "A hash needs a field",
  })
  .refine((input) => input.type !== "zset" || input.score !== undefined, {
    path: ["score"],
    message: "A sorted set member needs a score",
  });

export type CreateKeyInput = z.infer<typeof createKeyInputSchema>;

export const keyUpdateSchema = z.discriminatedUnion("operation", [
  z.strictObject({ operation: z.literal("setString"), value: textSchema }),
  z.strictObject({ operation: z.literal("addField"), field: textSchema, value: textSchema }),
  z.strictObject({ operation: z.literal("setField"), field: textSchema, value: textSchema }),
  z.strictObject({ operation: z.literal("deleteFields"), fields: membersSchema }),
  z.strictObject({
    operation: z.literal("push"),
    value: textSchema,
    end: z.enum(["head", "tail"]),
  }),
  z.strictObject({ operation: z.literal("setIndex"), index: indexSchema, value: textSchema }),
  z.strictObject({ operation: z.literal("deleteIndexes"), indexes: z.array(indexSchema).min(1) }),
  z.strictObject({ operation: z.literal("addMembers"), members: membersSchema }),
  z.strictObject({ operation: z.literal("deleteMembers"), members: membersSchema }),
  z.strictObject({
    operation: z.literal("addScoredMember"),
    member: textSchema,
    score: scoreSchema,
  }),
  z.strictObject({ operation: z.literal("setScore"), member: textSchema, score: scoreSchema }),
  z.strictObject({ operation: z.literal("deleteScoredMembers"), members: membersSchema }),
]);

export type KeyUpdate = z.infer<typeof keyUpdateSchema>;

export const ttlInputSchema = z.object({ seconds: ttlSecondsSchema.nullable() }); // null = remove expiry
export type TtlInput = z.infer<typeof ttlInputSchema>;

export interface ServerInfo {
  engine: string; // "valkey" or "redis"
  version: string;
  memoryUsedBytes: number;
  clients: number;
  keys: number;
  uptimeSeconds: number;
}
