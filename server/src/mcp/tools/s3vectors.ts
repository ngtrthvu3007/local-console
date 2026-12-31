import { z } from "zod";
import {
  createIndexSchema,
  createVectorBucketSchema,
  DEFAULT_DISTANCE_METRIC,
  DEFAULT_SIMILAR_COUNT,
  DELETE_VECTORS_LIMIT,
  type Index,
  type IndexSummary,
  S3VECTORS_SERVICE_ID,
  s3vectorsRoutes,
  SIMILAR_COUNT,
  similarCountSchema,
  type SimilarVector,
  type VectorBucketSummary,
  vectorKeysSchema,
} from "@localconsole/core/s3vectors";
import { APP_DATA_WARNING, GET_METHOD, LIST_METHOD, MCP_MAX_TEXT_CHARS } from "../constants.ts";
import {
  awsPageShape,
  nameOf,
  onlyWith,
  pageShape,
  renamedFormInput,
  required,
  requiredUnlessList,
  withoutEmpty,
} from "../input.ts";
import { vectorBucketNamed, vectorIndexNamed } from "../references.ts";
import { bulkResult, ok, page, withHint } from "../result.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  type ToolContext,
  type ToolGroup,
} from "../tool.ts";

const VECTORS_METHOD = "vectors";
const SIMILAR_METHOD = "similar";
// The last one can be cut in half
const ESCAPED_CHARACTER = /\\(.?)/g;
const NOT_EMPTY_ERROR = "ConflictException";
const NOT_EMPTY_HINT =
  "Delete its indexes first with s3vectors_delete_index (names from s3vectors_read_bucket method get).";

const bucketName = nameOf("vector bucket name").describe("Vector bucket name, like my-vectors.");
const indexName = nameOf("index name").describe("Index name, like products.");

const bucketUrl = ({ consoleUrl }: ToolContext, bucket: string) =>
  consoleUrl(s3vectorsRoutes.bucket(bucket));
const indexUrl = ({ consoleUrl }: ToolContext, bucket: string, index: string) =>
  consoleUrl(s3vectorsRoutes.index(bucket, index));

const bucketRow = (bucket: VectorBucketSummary) =>
  withoutEmpty({ bucket: bucket.vectorBucketName, createdAt: bucket.creationTime });

const indexRow = (index: IndexSummary) =>
  withoutEmpty({ index: index.indexName, createdAt: index.creationTime });

const indexDetails = (index: Index) =>
  withoutEmpty({
    bucket: index.vectorBucketName,
    index: index.indexName,
    arn: index.indexArn,
    dimension: index.dimension,
    distanceMetric: index.distanceMetric,
    nonFilterableKeys: index.metadataConfiguration?.nonFilterableMetadataKeys,
    createdAt: index.creationTime,
  });

const metadataView = (metadata: SimilarVector["metadata"], maxChars: number) => {
  const json = JSON.stringify(metadata ?? {});
  if (json.length <= maxChars) return { metadata };
  // Cut metadata is a string in the answer, so its quotes and backslashes are escaped again: cut the
  // escaped text, then unescape what is left
  const text = JSON.stringify(json)
    .slice(1, maxChars + 1)
    .replace(ESCAPED_CHARACTER, "$1");
  return { metadata: text, truncated: true };
};

// Rows share one text budget, so a full page of long metadata still fits in the agent's context
function vectorRows(vectors: readonly SimilarVector[]) {
  const maxChars = Math.floor(MCP_MAX_TEXT_CHARS / vectors.length);
  return vectors.map(({ key, distance, metadata }) => ({
    key,
    distance,
    ...metadataView(metadata, maxChars),
  }));
}

const readBucket = defineTool({
  name: "s3vectors_read_bucket",
  description:
    "Reads S3 vector buckets (Amazon S3 Vectors, not regular S3 buckets). method list: every vector bucket; get: one bucket with its indexes.",
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, GET_METHOD]),
      bucket: bucketName.optional().describe("Vector bucket name. Required for get."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("bucket")),
  annotations: READ_ONLY,
  handler: async ({ method, bucket, limit, nextToken }, context) => {
    const { s3vectors } = context.services;

    if (method === LIST_METHOD) {
      const { items, ...rest } = page(await s3vectors.listBuckets(), limit, nextToken);
      return ok(
        { ...rest, items: items.map(bucketRow) },
        context.consoleUrl(s3vectorsRoutes.buckets),
      );
    }

    const name = required(bucket, "bucket");
    const details = await vectorBucketNamed(context.services, name);
    const { items, ...rest } = page(await s3vectors.listIndexes(name), limit, nextToken);

    return ok(
      {
        ...bucketRow(details),
        arn: details.vectorBucketArn,
        ...rest,
        indexes: items.map(indexRow),
      },
      bucketUrl(context, name),
    );
  },
});

const readIndex = defineTool({
  name: "s3vectors_read_index",
  description: `Reads an S3 Vectors index. method get: its dimension, distance metric and non-filterable metadata keys; vectors: its vectors with metadata, page by page; similar: the vectors closest to the one named by key, closest first (a smaller distance means more similar). The numbers of a vector are never returned. Long metadata is cut to JSON text, with truncated: send a smaller limit or count to read more of it. ${APP_DATA_WARNING}`,
  inputSchema: z
    .strictObject({
      method: z.enum([GET_METHOD, VECTORS_METHOD, SIMILAR_METHOD]),
      bucket: bucketName,
      index: indexName,
      key: z
        .string()
        .min(1)
        .optional()
        .describe("Key of a vector, from method vectors. Required for similar."),
      count: similarCountSchema
        .optional()
        .describe(
          `Results for similar, ${SIMILAR_COUNT.min} to ${SIMILAR_COUNT.max}. Default: ${DEFAULT_SIMILAR_COUNT}.`,
        ),
      ...awsPageShape,
    })
    .superRefine(
      onlyWith("method", {
        key: [SIMILAR_METHOD],
        count: [SIMILAR_METHOD],
        limit: [VECTORS_METHOD],
        nextToken: [VECTORS_METHOD],
      }),
    )
    .refine(({ method, key }) => method !== SIMILAR_METHOD || key, {
      path: ["key"],
      message: `Enter key for method "${SIMILAR_METHOD}".`,
    }),
  annotations: READ_ONLY,
  handler: async ({ method, bucket, index, key, count, limit, nextToken }, context) => {
    const { s3vectors } = context.services;
    const ref = { bucket, index };
    const details = await vectorIndexNamed(context.services, ref);
    const url = indexUrl(context, bucket, index);

    if (method === VECTORS_METHOD) {
      const { vectors, nextToken: next } = await s3vectors.listVectors(ref, { limit, nextToken });
      return ok({ items: vectorRows(vectors), ...(next && { nextToken: next }) }, url);
    }

    if (method === SIMILAR_METHOD) {
      const similar = await s3vectors.findSimilar(
        ref,
        required(key, "key"),
        count ?? DEFAULT_SIMILAR_COUNT,
      );
      if (!similar)
        throw new Error(
          `Vector ${key} not found in index ${index}; read the index with method ${VECTORS_METHOD} to see its keys.`,
        );
      return ok({ items: vectorRows(similar) }, url);
    }

    return ok(indexDetails(details), url);
  },
});

const createBucket = defineTool({
  name: "s3vectors_create_bucket",
  description:
    "Creates an S3 vector bucket, which holds vector indexes. Create an index in it with s3vectors_create_index.",
  inputSchema: renamedFormInput(
    createVectorBucketSchema,
    {},
    {},
    { name: { to: "bucket", describe: "Name of the new vector bucket." } },
  ),
  annotations: CREATES,
  handler: async ({ name }, context) => {
    await context.services.s3vectors.createBucket(name);
    return ok({ bucket: name }, bucketUrl(context, name));
  },
});

const createIndex = defineTool({
  name: "s3vectors_create_index",
  description:
    "Creates an index in an S3 vector bucket. Nothing in it can be changed later, so set dimension to the output size of the embedding model your app uses.",
  inputSchema: renamedFormInput(
    createIndexSchema,
    { distanceMetric: DEFAULT_DISTANCE_METRIC, nonFilterableKeys: [] },
    { bucket: bucketName },
    {
      name: { to: "index", describe: "Name of the new index." },
      nonFilterableKeys: {
        to: "nonFilterableKeys",
        describe:
          "Metadata keys that can't be used in a filter, for long values like the original text.",
      },
    },
  ),
  annotations: CREATES,
  handler: async ({ bucket, ...index }, context) => {
    await vectorBucketNamed(context.services, bucket);
    await context.services.s3vectors.createIndex(bucket, index);
    return ok({ bucket, index: index.name }, indexUrl(context, bucket, index.name));
  },
});

const deleteVector = defineTool({
  name: "s3vectors_delete_vector",
  description:
    "Deletes vectors from an S3 Vectors index by key. This can't be undone. A key that isn't there comes back in failures; the others are deleted.",
  inputSchema: z.strictObject({
    bucket: bucketName,
    index: indexName,
    keys: vectorKeysSchema.describe(
      `Vector keys, ${DELETE_VECTORS_LIMIT.min} to ${DELETE_VECTORS_LIMIT.max}.`,
    ),
  }),
  annotations: DESTROYS,
  handler: async ({ bucket, index, keys }, context) => {
    const ref = { bucket, index };
    await vectorIndexNamed(context.services, ref);
    return bulkResult(
      await context.services.s3vectors.deleteVectors(ref, keys),
      indexUrl(context, bucket, index),
    );
  },
});

const deleteBucket = defineTool({
  name: "s3vectors_delete_bucket",
  description:
    "Deletes an empty S3 vector bucket. One that still has indexes is refused: delete them first with s3vectors_delete_index.",
  inputSchema: z.strictObject({ bucket: bucketName }),
  annotations: DESTROYS,
  handler: async ({ bucket }, context) => {
    await vectorBucketNamed(context.services, bucket);
    try {
      await context.services.s3vectors.deleteBucket(bucket);
    } catch (error) {
      withHint(error, NOT_EMPTY_ERROR, NOT_EMPTY_HINT);
    }
    return ok({ deleted: bucket }, context.consoleUrl(s3vectorsRoutes.buckets));
  },
});

const deleteIndex = defineTool({
  name: "s3vectors_delete_index",
  description: "Deletes an S3 Vectors index with every vector in it. This can't be undone.",
  inputSchema: z.strictObject({ bucket: bucketName, index: indexName }),
  annotations: DESTROYS,
  handler: async ({ bucket, index }, context) => {
    await vectorIndexNamed(context.services, { bucket, index });
    await context.services.s3vectors.deleteIndex({ bucket, index });
    return ok({ deleted: index }, bucketUrl(context, bucket));
  },
});

export const S3VECTORS_TOOLS: ToolGroup = {
  id: S3VECTORS_SERVICE_ID,
  tools: [
    readBucket,
    readIndex,
    createBucket,
    createIndex,
    deleteVector,
    deleteBucket,
    deleteIndex,
  ],
};
