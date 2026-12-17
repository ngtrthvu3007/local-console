import type { KeyType as KeyRole } from "@aws-sdk/client-dynamodb";
import type { StreamSpecification } from "@aws-sdk/client-dynamodb";
import { MEBIBYTE } from "#shared/constants.ts";
import { pluralize } from "#shared/utils/format.ts";
import type { StreamChange } from "./operations/settings.ts";

export const KEY_TYPES = { S: "String", N: "Number", B: "Binary" } as const;
export type KeyType = keyof typeof KEY_TYPES;

export const TABLE_NAME_LENGTH = { min: 3, max: 255 } as const;
export const TABLE_NAME_PATTERN = /^[a-zA-Z0-9_.-]+$/;

export const TABLE_STATUS_ACTIVE = "ACTIVE";
export const BILLING_MODE_ON_DEMAND = "PAY_PER_REQUEST";
export const PROJECTION_ALL = "ALL";
export const KEY_TYPE_HASH: KeyRole = "HASH";
export const KEY_TYPE_RANGE: KeyRole = "RANGE";

export const ITEMS_PAGE_SIZE = 50;

export const RESULT_SEPARATOR = " — ";
export const NUMBER_TEXT_PATTERN = /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/;
export const BATCH_WRITE_MAX_ITEMS = 25;
export const UNPROCESSED_RETRY_LIMIT = 5;
export const IMPORT_MAX_BYTES = 10 * MEBIBYTE;
export const IMPORT_FILE_EXTENSION = ".json";

export const ITEM_FORMATS = { json: "json", dynamodb: "dynamodb" } as const;
export type ItemFormat = (typeof ITEM_FORMATS)[keyof typeof ITEM_FORMATS];
export const ITEM_FORMAT_LABELS: Record<ItemFormat, string> = {
  json: "JSON",
  dynamodb: "DynamoDB JSON",
};

export const ATTRIBUTE_VALUE_TYPES = ["S", "N", "B", "BOOL", "NULL", "M", "L", "SS", "NS", "BS"];
// JavaScript numbers may round beyond 15 significant digits
export const MAX_EXACT_SIGNIFICANT_DIGITS = 15;
export const BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/;
export const CELL_PREVIEW_MAX_LENGTH = 80;

export const SEARCH_MODES = { scan: "scan", query: "query" } as const;
export type SearchMode = (typeof SEARCH_MODES)[keyof typeof SEARCH_MODES];

export const SORT_KEY_OPERATORS = {
  "=": "=",
  "<": "<",
  "<=": "<=",
  ">": ">",
  ">=": ">=",
  begins_with: "Begins with",
  between: "Between",
} as const;
export type SortKeyOperator = keyof typeof SORT_KEY_OPERATORS;

export const FILTER_OPERATORS = {
  "=": "=",
  "<>": "≠",
  "<": "<",
  "<=": "<=",
  ">": ">",
  ">=": ">=",
  begins_with: "Begins with",
  contains: "Contains",
  between: "Between",
  exists: "Exists",
  not_exists: "Not exists",
} as const;
export type FilterOperator = keyof typeof FILTER_OPERATORS;
export const VALUELESS_FILTER_OPERATORS: FilterOperator[] = ["exists", "not_exists"];

export const FILTER_VALUE_TYPES = { S: "String", N: "Number", BOOL: "Boolean" } as const;
export type FilterValueType = keyof typeof FILTER_VALUE_TYPES;
export const BOOLEAN_TEXTS = ["true", "false"];

// Stream
export const STREAM_VIEW_TYPES = {
  NEW_AND_OLD_IMAGES: "New and old images",
  NEW_IMAGE: "New image",
  OLD_IMAGE: "Old image",
  KEYS_ONLY: "Keys only",
} as const;
export type StreamViewTypeId = keyof typeof STREAM_VIEW_TYPES;
export const DEFAULT_STREAM_VIEW_TYPE: StreamViewTypeId = "NEW_AND_OLD_IMAGES";

const STREAM_ARN_CHANGES = "The stream is turned off and on again, so its ARN changes.";

export function streamChangeWarning(
  current: StreamSpecification | undefined,
  change: StreamChange,
  triggerCount: number,
): string | undefined {
  const currentlyEnabled = Boolean(current?.StreamEnabled);
  const triggersText = pluralize(triggerCount, "Lambda trigger");
  const turningOff = currentlyEnabled && !change.enabled;
  const changingType =
    currentlyEnabled && change.enabled && change.viewType !== current?.StreamViewType;

  if (turningOff && triggerCount > 0) return `Item changes stop reaching ${triggersText}.`;
  if (!changingType) return undefined;
  if (triggerCount > 0)
    return `${STREAM_ARN_CHANGES} ${triggersText} on the old stream must be added again.`;
  return STREAM_ARN_CHANGES;
}

export const TTL_STATUS_ENABLED = "ENABLED";

export const PROJECTION_LABELS: Record<string, string> = {
  ALL: "All attributes",
  KEYS_ONLY: "Keys only",
  INCLUDE: "Selected attributes",
};

export const TABLE_ENCRYPTION = {
  awsOwned: "aws-owned",
  awsManaged: "aws-managed",
  customer: "customer",
} as const;
export type TableEncryption = (typeof TABLE_ENCRYPTION)[keyof typeof TABLE_ENCRYPTION];
export const DYNAMODB_KEY_SERVICE = "dynamodb";
export const SSE_TYPE_KMS = "KMS";
