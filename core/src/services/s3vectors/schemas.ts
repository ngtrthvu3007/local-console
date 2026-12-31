import { z } from "zod";
import {
  enumOfKeys,
  isDuplicateAt,
  issueAdder,
  nameText,
  wholeNumberIn,
} from "#shared/validation/schemas.ts";
import {
  DELETE_VECTORS_LIMIT,
  DIMENSION,
  DISTANCE_METRICS,
  NON_FILTERABLE_KEY_ERRORS,
  NON_FILTERABLE_KEY_MAX_LENGTH,
  NON_FILTERABLE_KEYS_LIMIT,
  RESOURCE_NAME_LENGTH,
  SIMILAR_COUNT,
  VECTOR_BUCKET_NAME_PATTERN,
  VECTOR_INDEX_NAME_PATTERN,
  VECTOR_KEY_MAX_LENGTH,
} from "./constants.ts";

const resourceName = (label: string, pattern: RegExp, characters: string) =>
  nameText(
    label,
    RESOURCE_NAME_LENGTH.max,
    pattern,
    `Use only ${characters}, and start and end with a letter or number.`,
  ).min(RESOURCE_NAME_LENGTH.min, `Must be at least ${RESOURCE_NAME_LENGTH.min} characters.`);

const nonFilterableKeysSchema = z
  .array(z.string().trim())
  .max(NON_FILTERABLE_KEYS_LIMIT, NON_FILTERABLE_KEY_ERRORS.limit)
  .superRefine((keys, context) => {
    const fail = issueAdder(context);
    keys.forEach((key, index) => {
      if (!key || key.length > NON_FILTERABLE_KEY_MAX_LENGTH)
        fail([index], NON_FILTERABLE_KEY_ERRORS.length);
      else if (isDuplicateAt(keys, index)) fail([index], NON_FILTERABLE_KEY_ERRORS.duplicate);
    });
  });

export const createVectorBucketSchema = z.object({
  name: resourceName(
    "a bucket name",
    VECTOR_BUCKET_NAME_PATTERN,
    "lowercase letters, numbers and hyphens (-)",
  ),
});

export const createIndexSchema = z.object({
  name: resourceName(
    "an index name",
    VECTOR_INDEX_NAME_PATTERN,
    "lowercase letters, numbers, periods (.) and hyphens (-)",
  ),
  dimension: wholeNumberIn(DIMENSION),
  distanceMetric: enumOfKeys(DISTANCE_METRICS),
  nonFilterableKeys: nonFilterableKeysSchema,
});

export type CreateIndexForm = z.input<typeof createIndexSchema>;
export type NewIndex = z.output<typeof createIndexSchema>;

export const similarCountSchema = wholeNumberIn(SIMILAR_COUNT);

export const vectorKeysSchema = z
  .array(z.string().min(1).max(VECTOR_KEY_MAX_LENGTH))
  .min(DELETE_VECTORS_LIMIT.min)
  .max(DELETE_VECTORS_LIMIT.max);
