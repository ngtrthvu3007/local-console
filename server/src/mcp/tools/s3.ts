import type { HeadObjectCommandOutput } from "@aws-sdk/client-s3";
import { z } from "zod";
import {
  asFolderKey,
  BUCKET_TABS,
  bucketArn,
  type BucketTab,
  bucketPolicySchema,
  bucketTagsSchema,
  corsRulesSchema,
  CREATE_BUCKET_DEFAULTS,
  createBucketSchema,
  createFolderSchema,
  BLOCK_PUBLIC_ACCESS_NOTE,
  DEFAULT_PRESIGN_EXPIRY,
  describeLifecycleActions,
  ENCRYPTION_TYPES,
  LIFECYCLE_DEFAULTS,
  lifecycleScope,
  lifecycleSchema,
  MAX_KEYS_PER_PAGE,
  metadataSchema,
  NOTIFICATION_DEFAULTS,
  notificationRuleId,
  notificationSchema,
  objectTagsSchema,
  PATH_DELIMITER,
  PRESIGN_EXPIRY_OPTIONS,
  PRESIGN_METHODS,
  PRESIGN_SIGNATURE_NOTE,
  previewKind,
  renameSchema,
  S3_SERVICE_ID,
  s3Routes,
  type S3Service,
  toCreateBucketInput,
  toLifecycleRule,
  toMetadataRecord,
  toNotificationConfiguration,
  toNotificationRules,
  transferSchema,
  UPLOAD_ENCRYPTION,
  UPLOAD_ENCRYPTION_DEFAULTS,
  uploadEncryptionSchema,
  type VersionEntry,
  versioningSchema,
  withoutTrailingDelimiter,
  withRuleId,
} from "@localconsole/core/s3";
import {
  errorMessage,
  existsUnlessMissing,
  isBadRequestError,
  isNotFoundError,
  runEach,
} from "@localconsole/core/shared";
import { inBucketQueue } from "../bucketQueue.ts";
import { APP_DATA_WARNING, GET_METHOD, LIST_METHOD, MCP_MAX_FILE_BYTES } from "../constants.ts";
import {
  formInput,
  onlyWith,
  pageShape,
  parseForm,
  renamedFormInput,
  required,
  requiredUnlessList,
  rowsOf,
  withoutEmpty,
} from "../input.ts";
import { bucketMissing, checkKmsKey, toArn } from "../references.ts";
import type { Services } from "../services.ts";
import { bulkResult, ok, page, tooLargeForMcp, truncateText, withHint } from "../result.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  type ToolContext,
  type ToolGroup,
} from "../tool.ts";

const ACCESS_DENIED_ERROR = "AccessDenied";
const FILE_LABEL = "File";

const bucketRef = z
  .string()
  .trim()
  .transform((ref) => ref.replace(bucketArn(""), ""));
const bucketName = bucketRef
  .pipe(z.string().min(1, "Enter a bucket name."))
  .describe("Bucket name or ARN.");
const objectKey = z.string().min(1, "Enter an object key.").describe("Full object key.");

const parsePolicy = (policy: string | null): unknown =>
  policy === null ? null : JSON.parse(policy);

const objectSummary = (
  key: string,
  head: Omit<HeadObjectCommandOutput, "$metadata">,
  tags: unknown[],
) =>
  withoutEmpty({
    key,
    size: head.ContentLength,
    contentType: head.ContentType,
    eTag: head.ETag,
    lastModified: head.LastModified,
    versionId: head.VersionId,
    metadata: Object.keys(head.Metadata ?? {}).length ? head.Metadata : undefined,
    encryption: head.ServerSideEncryption,
    kmsKeyId: head.SSEKMSKeyId,
    storageClass: head.StorageClass,
    tags,
  });

const versionSummary = (entry: VersionEntry) =>
  withoutEmpty({
    versionId: entry.VersionId,
    isLatest: entry.IsLatest,
    isDeleteMarker: entry.isDeleteMarker,
    size: entry.Size,
    lastModified: entry.LastModified,
    eTag: "ETag" in entry ? entry.ETag : undefined,
  });

interface ObjectLocation {
  bucket: string;
  key: string;
  versionId?: string;
}

async function throwIfBucketMissing(services: Services, bucket: string) {
  if (!(await existsUnlessMissing(() => services.s3.headBucket(bucket))))
    throw await bucketMissing(services, bucket);
}

/** S3 answers 404 for a missing bucket, object or version alike, and 400 for a malformed version. */
async function whenObjectExists<T>(
  context: ToolContext,
  { bucket, key, versionId }: ObjectLocation,
  request: () => Promise<T>,
): Promise<T> {
  try {
    return await request();
  } catch (error) {
    const isBadVersion = versionId !== undefined && isBadRequestError(error);
    if (!isNotFoundError(error) && !isBadVersion) throw error;
    await throwIfBucketMissing(context.services, bucket);
    if (versionId !== undefined)
      throw new Error(`Version ${versionId} of object ${key} not found in bucket ${bucket}.`);
    throw new Error(`Object ${key} doesn't exist in bucket ${bucket}.`);
  }
}

/** S3 answers a missing bucket with an error that has no neighbours to suggest; check the bucket and name them. */
async function whenBucketExists<T>(
  { services }: ToolContext,
  bucket: string,
  request: () => Promise<T>,
): Promise<T> {
  try {
    return await request();
  } catch (error) {
    if (isNotFoundError(error)) await throwIfBucketMissing(services, bucket);
    throw error;
  }
}

interface Paging {
  limit?: number;
  nextToken?: string;
}

interface BucketRead {
  tab: BucketTab;
  read: (s3: S3Service, bucket: string, paging: Paging) => Promise<object>;
}

const BUCKET_METHODS = [
  LIST_METHOD,
  GET_METHOD,
  "totals",
  "policy",
  "cors",
  "lifecycle",
  "notifications",
  "multipart",
] as const;
type BucketDetailMethod = Exclude<(typeof BUCKET_METHODS)[number], typeof LIST_METHOD>;

const BUCKET_READS: Record<BucketDetailMethod, BucketRead> = {
  get: {
    tab: BUCKET_TABS.properties,
    read: async (s3, bucket) => {
      const [region, encryption, versioning, tags] = await Promise.all([
        s3.getBucketRegion(bucket),
        s3.getBucketEncryption(bucket),
        s3.getVersioning(bucket),
        s3.getBucketTags(bucket),
      ]);
      return { name: bucket, region, encryption, versioning, tags };
    },
  },
  totals: { tab: BUCKET_TABS.properties, read: (s3, bucket) => s3.bucketTotals(bucket) },
  policy: {
    tab: BUCKET_TABS.permissions,
    read: async (s3, bucket) => ({ policy: parsePolicy(await s3.getBucketPolicy(bucket)) }),
  },
  cors: {
    tab: BUCKET_TABS.permissions,
    read: async (s3, bucket) => ({ cors: await s3.getBucketCors(bucket) }),
  },
  lifecycle: {
    tab: BUCKET_TABS.properties,
    read: async (s3, bucket) => ({
      rules: (await s3.getLifecycleRules(bucket)).map((rule) => ({
        id: rule.ID,
        status: rule.Status,
        prefix: lifecycleScope(rule),
        actions: describeLifecycleActions(rule),
      })),
    }),
  },
  notifications: {
    tab: BUCKET_TABS.properties,
    read: async (s3, bucket) => {
      const configuration = await s3.getBucketNotifications(bucket);
      return {
        rules: toNotificationRules(configuration).map((rule) => ({
          ...rule,
          id: notificationRuleId(rule),
        })),
        eventBridge: Boolean(configuration.EventBridgeConfiguration),
      };
    },
  },
  multipart: {
    tab: BUCKET_TABS.properties,
    read: async (s3, bucket, { limit, nextToken }) =>
      page(await s3.listMultipartUploads(bucket), limit, nextToken),
  },
};

const readBucket = defineTool({
  name: "s3_read_bucket",
  description:
    "Reads S3 buckets. method list: every bucket; get: region, default encryption, versioning, tags; totals: object count and bytes; policy; cors; lifecycle: rules; notifications: event rules (id = rule name, or ARN when unnamed) and whether EventBridge is on; multipart: incomplete uploads.",
  inputSchema: z
    .strictObject({
      method: z.enum(BUCKET_METHODS),
      bucket: bucketRef.optional().describe("Bucket name or ARN. Required unless method is list."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("bucket")),
  annotations: READ_ONLY,
  handler: async ({ method, bucket, limit, nextToken }, context) => {
    const { s3 } = context.services;
    if (method === LIST_METHOD)
      return ok(
        page(await s3.listBuckets(), limit, nextToken),
        context.consoleUrl(s3Routes.buckets),
      );

    const { tab, read } = BUCKET_READS[method];
    const name = required(bucket, "bucket");
    return ok(
      await whenBucketExists(context, name, () => read(s3, name, { limit, nextToken })),
      context.consoleUrl(s3Routes.bucket(name, { tab })),
    );
  },
});

const readObject = defineTool({
  name: "s3_read_object",
  description: `Reads S3 objects. method list: folders and objects under prefix whose name starts with search (showVersions adds versions and delete markers), up to ${MAX_KEYS_PER_PAGE} entries; truncated: true means narrow with prefix or search. get: metadata and tags of one object; history: every version and delete marker of one key, newest first. Content: s3_get_object. ${APP_DATA_WARNING}`,
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, GET_METHOD, "history"]),
      bucket: bucketName,
      key: z.string().optional().describe("Full object key. Required unless method is list."),
      prefix: z.string().default("").describe("Folder, ending with /. Empty = root."),
      search: z.string().default("").describe("Names under prefix that start with this text."),
      showVersions: z.boolean().default(false),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("key"))
    .superRefine(
      onlyWith("method", {
        prefix: [LIST_METHOD],
        search: [LIST_METHOD],
        showVersions: [LIST_METHOD],
      }),
    ),
  annotations: READ_ONLY,
  handler: async (
    { method, bucket, key, prefix, search, showVersions, limit, nextToken },
    context,
  ) => {
    const { s3 } = context.services;
    if (method === LIST_METHOD) {
      const listInput = { bucket, prefix, search };
      const listing = await whenBucketExists(context, bucket, async () =>
        showVersions ? await s3.listVersionRows(listInput) : await s3.listObjectRows(listInput),
      );
      const hasMore = Boolean("nextMarker" in listing ? listing.nextMarker : listing.nextToken);

      return ok(
        { ...page(listing.rows, limit, nextToken), ...(hasMore && { truncated: true }) },
        context.consoleUrl(s3Routes.bucket(bucket, { prefix })),
      );
    }

    const location = { bucket, key: required(key, "key") };
    const objectUrl = context.consoleUrl(s3Routes.object(bucket, location.key));
    if (method === GET_METHOD) {
      const [{ $metadata: _metadata, ...head }, tags] = await whenObjectExists(
        context,
        location,
        () =>
          Promise.all([
            s3.headObject(bucket, location.key),
            s3.getObjectTags(bucket, location.key),
          ]),
      );
      return ok(objectSummary(location.key, head, tags), objectUrl);
    }

    const history = await whenObjectExists(context, location, () =>
      s3.getObjectHistory(bucket, location.key),
    );
    const { items, ...rest } = page(history, limit, nextToken);

    return ok({ ...rest, items: items.map(versionSummary) }, objectUrl);
  },
});

const getObject = defineTool({
  name: "s3_get_object",
  description: `Reads the content of an S3 object. Text and JSON come back as text (truncated: true when cut); other files as base64, up to ${MCP_MAX_FILE_BYTES} bytes; a bigger file is refused with a console link. ${APP_DATA_WARNING}`,
  inputSchema: z.strictObject({
    bucket: bucketName,
    key: objectKey,
    versionId: z.string().min(1).optional().describe("Version to read. Omit for the latest."),
  }),
  annotations: READ_ONLY,
  handler: async ({ bucket, key, versionId }, context) => {
    const { s3 } = context.services;
    const objectUrl = context.consoleUrl(s3Routes.object(bucket, key));

    return whenObjectExists(context, { bucket, key, versionId }, async () => {
      const head = await s3.headObject(bucket, key, versionId);
      const size = head.ContentLength ?? 0;
      const file = { key, contentType: head.ContentType, size };
      const kind = previewKind(key, head.ContentType, size);
      const isText = kind === "text" || kind === "json";
      if (!isText && size > MCP_MAX_FILE_BYTES) throw tooLargeForMcp(FILE_LABEL, objectUrl);

      const bytes = await s3.getObjectBytes(bucket, key, versionId);
      if (!isText) return ok({ ...file, base64: Buffer.from(bytes).toString("base64") }, objectUrl);

      const { text, truncated } = truncateText(new TextDecoder().decode(bytes));
      return ok({ ...file, text, ...(truncated && { truncated }) }, objectUrl);
    });
  },
});

const [DOWNLOAD_METHOD] = PRESIGN_METHODS;
const PRESIGN_EXPIRY_LIST = PRESIGN_EXPIRY_OPTIONS.map(({ value }) => value).join(", ");

const presignObject = defineTool({
  name: "s3_presign_object",
  description: `Creates a pre-signed URL for one S3 object. GET needs an existing object; PUT lets anyone with the URL upload to that key. expiresIn (seconds): ${PRESIGN_EXPIRY_LIST}. ${PRESIGN_SIGNATURE_NOTE}`,
  inputSchema: z.strictObject({
    bucket: bucketName,
    key: objectKey,
    method: z.enum(PRESIGN_METHODS).default(DOWNLOAD_METHOD),
    expiresIn: z
      .union([z.string(), z.number()])
      .transform(String)
      .pipe(z.enum(PRESIGN_EXPIRY_OPTIONS.map(({ value }) => value)))
      .transform(Number)
      .default(Number(DEFAULT_PRESIGN_EXPIRY.value)),
  }),
  annotations: CREATES,
  handler: async ({ bucket, key, method, expiresIn }, context) => {
    const { s3 } = context.services;
    if (method === DOWNLOAD_METHOD)
      await whenObjectExists(context, { bucket, key }, () => s3.headObject(bucket, key));

    const url = await s3.presign({ bucket, key, method, expiresIn });
    return ok({ url, method, expiresIn }, context.consoleUrl(s3Routes.object(bucket, key)));
  },
});

const putObject = defineTool({
  name: "s3_put_object",
  description: `Uploads a file to S3; a same-key object is replaced. Set contentType for web files; without it Floci stores application/octet-stream. contentBase64 is up to ${MCP_MAX_FILE_BYTES} bytes before encoding; a bigger file is refused with a console link. encryption sse-kms uses kmsKeyId (empty = aws/s3).`,
  inputSchema: formInput(uploadEncryptionSchema, UPLOAD_ENCRYPTION_DEFAULTS, {
    bucket: bucketName,
    key: objectKey,
    contentBase64: z.base64(),
    contentType: metadataSchema.shape.contentType
      .optional()
      .describe("Content-Type, e.g. application/json."),
  }).superRefine(onlyWith("encryption", { kmsKeyId: [UPLOAD_ENCRYPTION.sseKms] })),
  annotations: DESTROYS,
  handler: async ({ bucket, key, contentBase64, contentType, encryption, kmsKeyId }, context) => {
    const body = Uint8Array.fromBase64(contentBase64);
    if (body.byteLength > MCP_MAX_FILE_BYTES)
      throw tooLargeForMcp(FILE_LABEL, context.consoleUrl(s3Routes.upload(bucket)));

    await checkKmsKey(context.services, kmsKeyId);
    const { VersionId, ETag } = await context.services.s3.putObject(bucket, {
      key,
      body,
      contentType,
      kmsKeyId: encryption === UPLOAD_ENCRYPTION.sseKms ? kmsKeyId : undefined,
    });
    return ok(
      { key, versionId: VersionId, eTag: ETag },
      context.consoleUrl(s3Routes.object(bucket, key)),
    );
  },
});

const createFolder = defineTool({
  name: "s3_create_folder",
  description: `Creates an empty folder marker in an S3 bucket. prefix is the parent folder (ending with ${PATH_DELIMITER}); folder can't contain ${PATH_DELIMITER}.`,
  inputSchema: renamedFormInput(
    createFolderSchema,
    {},
    {
      bucket: bucketName,
      prefix: z.string().default("").describe("Parent folder, ending with /. Empty = root."),
    },
    { name: { to: "folder", describe: "Name of the new folder." } },
  ),
  annotations: CREATES,
  handler: async ({ bucket, prefix, name }, context) => {
    const folder = prefix && asFolderKey(prefix);
    const key = asFolderKey(folder + name);
    await context.services.s3.createFolder(bucket, key);
    return ok({ key }, context.consoleUrl(s3Routes.bucket(bucket, { prefix: folder })));
  },
});

const deleteObject = defineTool({
  name: "s3_delete_object",
  description: `Deletes S3 objects. A key ending in ${PATH_DELIMITER} is a folder: everything under it goes. With versionId, only that version or delete marker; without it, a versioned bucket keeps old versions behind a delete marker. A key that doesn't exist still counts, as in S3.`,
  inputSchema: z.strictObject({
    bucket: bucketName,
    objects: z
      .array(
        z.strictObject({
          key: objectKey,
          versionId: z.string().min(1).optional().describe("Version to delete."),
        }),
      )
      .min(1),
  }),
  annotations: DESTROYS,
  handler: async ({ bucket, objects }, context) => {
    const rows = objects.map(({ key, versionId }) => ({
      key,
      name: key,
      isFolder: key.endsWith(PATH_DELIMITER),
      versionId,
    }));
    return bulkResult(
      await context.services.s3.deleteObjectRows(bucket, rows),
      context.consoleUrl(s3Routes.bucket(bucket)),
    );
  },
});

const RENAME_WITH_DESTINATION_MESSAGE =
  "newName renames in place: leave destinationBucket, destinationFolder and move out.";
const folderOf = (key: string) => {
  const name = withoutTrailingDelimiter(key);
  return name.slice(0, name.lastIndexOf(PATH_DELIMITER) + 1);
};

const RENAME_NOT_DIRECT_CHILD_MESSAGE =
  "newName renames one item directly under prefix: set prefix to the folder that contains the key.";

/** A rename is a copy, and a copy replaces the file or merges into the folder that has the name. */
async function refuseTakenName(
  { services }: ToolContext,
  bucket: string,
  prefix: string,
  name: string,
) {
  const { rows } = await services.s3.listObjectRows({ bucket, prefix, search: name });
  const taken = rows.find(({ key }) => withoutTrailingDelimiter(key) === `${prefix}${name}`);
  if (taken)
    throw new Error(`${taken.key} already exists: delete it first, or send another newName.`);
}

const transferObject = defineTool({
  name: "s3_transfer_object",
  description: `Copies or moves S3 objects to another folder or bucket. keys are full keys under prefix; a key ending in ${PATH_DELIMITER} is a folder with everything inside it. Each object lands in destinationFolder (empty = root) of destinationBucket, under its path relative to prefix; a same-key object there is replaced. move true deletes the originals. newName renames one key in place (copy, then delete); send it without destinationBucket, destinationFolder and move.`,
  inputSchema: z.strictObject({
    bucket: bucketName,
    prefix: z
      .string()
      .optional()
      .describe(
        "Folder the keys are under, ending with /. Default: root; with newName, the key's folder.",
      ),
    keys: z.array(objectKey).min(1),
    destinationBucket: bucketName
      .optional()
      .describe("Destination bucket. Required unless newName."),
    destinationFolder: z.string().default("").describe("Destination folder. Empty = bucket root."),
    move: z.boolean().optional(),
    newName: z.string().optional().describe("New name of the single key, in the same folder."),
  }),
  annotations: DESTROYS,
  handler: async (
    { bucket, prefix: sentPrefix, keys, destinationBucket, destinationFolder, move, newName },
    context,
  ) => {
    const givenPrefix = sentPrefix ?? (newName === undefined ? "" : folderOf(keys[0]));
    const prefix = givenPrefix && asFolderKey(givenPrefix);
    const outsidePrefix = keys.find((key) => !key.startsWith(prefix));
    if (outsidePrefix !== undefined)
      throw new Error(`Key ${outsidePrefix} isn't under prefix ${prefix}.`);
    const rows = keys.map((key) => ({
      key,
      name: key.slice(prefix.length),
      isFolder: key.endsWith(PATH_DELIMITER),
    }));

    let destination = { destinationBucket: bucket, destinationPrefix: prefix, move: true };
    let renamedTo: string | undefined;
    if (newName !== undefined) {
      if (destinationBucket !== undefined || destinationFolder.trim() || move !== undefined)
        throw new Error(RENAME_WITH_DESTINATION_MESSAGE);
      if (rows.length !== 1) throw new Error("newName needs exactly one key.");
      const currentName = withoutTrailingDelimiter(rows[0].name);
      if (!currentName || currentName.includes(PATH_DELIMITER))
        throw new Error(RENAME_NOT_DIRECT_CHILD_MESSAGE);
      renamedTo = renameSchema(currentName).parse({ newName }).newName;
      await refuseTakenName(context, bucket, prefix, renamedTo);
    } else {
      const form = transferSchema(bucket, prefix).parse({
        destinationBucket: destinationBucket ?? "",
        destinationFolder,
      });
      destination = {
        destinationBucket: form.destinationBucket,
        destinationPrefix: form.destinationFolder ? asFolderKey(form.destinationFolder) : "",
        move: move === true,
      };
    }

    const result = await context.services.s3.transferObjects(bucket, {
      rows,
      sourcePrefix: prefix,
      newName: renamedTo,
      ...destination,
    });
    return bulkResult(
      result,
      context.consoleUrl(
        s3Routes.bucket(destination.destinationBucket, { prefix: destination.destinationPrefix }),
      ),
    );
  },
});

const metadataEntries = metadataSchema.shape.entries;

const updateObject = defineTool({
  name: "s3_update_object",
  description:
    "Changes the tags and/or metadata of one S3 object. tags replaces all tags. contentType and metadata (keys lowercased) replace the current ones; omitted ones stay. A metadata edit copies the object onto itself: new LastModified, and a new version on a versioned bucket. A tag edit doesn't touch the object. Send at least one.",
  inputSchema: z
    .strictObject({
      bucket: bucketName,
      key: objectKey,
      tags: objectTagsSchema.optional().describe("All tags of the object. [] removes them all."),
      contentType: metadataSchema.shape.contentType
        .optional()
        .describe(
          "Content-Type, e.g. application/json. An empty string sends no Content-Type, like clearing the field in the console; S3 then sets binary/octet-stream.",
        ),
      metadata: z
        .union([
          metadataEntries,
          z.record(z.string(), z.string()).transform(rowsOf).pipe(metadataEntries),
        ])
        .optional()
        .describe(
          'All user-defined metadata of the object, as rows or as s3_read_object returns it: {"team":"web"}. [] removes it all.',
        ),
    })
    .refine(
      ({ tags, contentType, metadata }) =>
        [tags, contentType, metadata].some((value) => value !== undefined),
      "Set at least one of tags, contentType or metadata.",
    ),
  annotations: DESTROYS,
  handler: async ({ bucket, key, tags, contentType, metadata }, context) => {
    const { s3 } = context.services;
    await whenObjectExists(context, { bucket, key }, async () => {
      if (tags) await s3.putObjectTags(bucket, { key, tags });
      if (contentType === undefined && !metadata) return;
      await inBucketQueue(bucket, async () => {
        const head = await s3.headObject(bucket, key);
        await s3.editMetadata(bucket, {
          key,
          contentType: contentType ?? head.ContentType ?? "",
          metadata: metadata ? toMetadataRecord(metadata) : (head.Metadata ?? {}),
        });
      });
    });
    return ok({ key }, context.consoleUrl(s3Routes.object(bucket, key)));
  },
});

const restoreVersion = defineTool({
  name: "s3_restore_version",
  description:
    "Restores an old version of an S3 object: S3 copies that version on top as a new latest version. With versioning Suspended the copy overwrites the key's null version. versionId: s3_read_object method history.",
  inputSchema: z.strictObject({
    bucket: bucketName,
    key: objectKey,
    versionId: z.string().min(1, "Enter a version ID.").describe("Version to restore."),
  }),
  annotations: DESTROYS,
  handler: async ({ bucket, key, versionId }, context) => {
    const { VersionId } = await context.services.s3.restoreVersion(bucket, { key, versionId });
    return ok(
      { key, restoredVersionId: versionId, versionId: VersionId },
      context.consoleUrl(s3Routes.object(bucket, key)),
    );
  },
});

const createBucket = defineTool({
  name: "s3_create_bucket",
  description: `Creates an S3 bucket. encryption sse-kms sets default SSE-KMS with kmsKeyId (empty = aws/s3).`,
  inputSchema: renamedFormInput(
    createBucketSchema.omit({ tags: true, tagsValid: true }),
    CREATE_BUCKET_DEFAULTS,
    { tags: bucketTagsSchema.default([]) },
    { name: { to: "bucket", describe: "Name of the new bucket." } },
  ).superRefine(onlyWith("encryption", { kmsKeyId: [ENCRYPTION_TYPES.sseKms] })),
  annotations: CREATES,
  handler: async (values, context) => {
    await checkKmsKey(context.services, values.kmsKeyId);
    await context.services.s3.createBucket(toCreateBucketInput(values));
    return ok({ name: values.name }, context.consoleUrl(s3Routes.bucket(values.name)));
  },
});

const emptyBucket = defineTool({
  name: "s3_empty_bucket",
  description: "Deletes every object, version and delete marker in a bucket; the bucket stays.",
  inputSchema: z.strictObject({ bucket: bucketName }),
  annotations: DESTROYS,
  handler: async ({ bucket }, context) =>
    ok(
      { deleted: await context.services.s3.emptyBucket(bucket) },
      context.consoleUrl(s3Routes.bucket(bucket)),
    ),
});

const BUCKET_NOT_EMPTY_ERROR = "BucketNotEmpty";
const EMPTY_FIRST_HINT = "Send emptyFirst: true to delete its objects first.";

const deleteBucket = defineTool({
  name: "s3_delete_bucket",
  description:
    "Deletes an S3 bucket. S3 refuses one with objects unless emptyFirst is true, which first deletes every object, version and delete marker.",
  inputSchema: z.strictObject({
    bucket: bucketName,
    emptyFirst: z.boolean().default(false),
  }),
  annotations: DESTROYS,
  handler: async ({ bucket, emptyFirst }, context) => {
    try {
      await context.services.s3.deleteBucket({ bucket, emptyFirst });
    } catch (error) {
      if (emptyFirst) throw error;
      withHint(error, BUCKET_NOT_EMPTY_ERROR, EMPTY_FIRST_HINT);
    }
    return ok({ deleted: bucket }, context.consoleUrl(s3Routes.buckets));
  },
});

const PUBLIC_POLICY_NOTE =
  "As on AWS, a new bucket rejects a public policy until its Block Public Access settings are deleted with the CLI or SDK (DeletePublicAccessBlock).";

const updateBucket = defineTool({
  name: "s3_update_bucket",
  description: `Changes S3 bucket settings; only the fields sent change. versioning can't go back to never versioned after Enabled. cors, policy: null deletes. tags replaces all ([] removes them). Floci stores the policy but doesn't enforce it. ${BLOCK_PUBLIC_ACCESS_NOTE} eventBridge toggles Amazon EventBridge notifications and keeps the rules; S3 refuses it while a rule has a missing target. The policy is saved first; if a field fails, earlier fields stay saved (read the bucket again).`,
  inputSchema: z
    .strictObject({
      bucket: bucketName,
      versioning: versioningSchema.strict().optional(),
      cors: corsRulesSchema.nullable().optional(),
      tags: bucketTagsSchema.optional().describe("All tags of the bucket. [] removes them all."),
      policy: bucketPolicySchema.nullable().optional().describe("Bucket policy. null deletes it."),
      eventBridge: z.boolean().optional().describe("Send the bucket events to Amazon EventBridge."),
    })
    .refine(
      ({ bucket: _bucket, ...settings }) =>
        Object.values(settings).some((value) => value !== undefined),
      "Send at least one setting to change.",
    ),
  annotations: DESTROYS,
  handler: async ({ bucket, versioning, cors, tags, policy, eventBridge }, context) => {
    const { s3 } = context.services;
    if (policy !== undefined)
      await s3.saveBucketPolicy(bucket, policy && JSON.stringify(policy)).catch((error) => {
        if ((error as Error).name !== ACCESS_DENIED_ERROR) throw error;
        throw new Error(`${errorMessage(error)}. ${PUBLIC_POLICY_NOTE}`);
      });
    if (eventBridge !== undefined) {
      await inBucketQueue(bucket, async () => {
        const current = await s3.getBucketNotifications(bucket);
        if (Boolean(current.EventBridgeConfiguration) !== eventBridge)
          await s3.saveBucketNotifications(
            bucket,
            toNotificationConfiguration(toNotificationRules(current), current, eventBridge),
          );
      });
    }
    if (versioning !== undefined) await s3.setVersioning(bucket, versioning.status);
    if (cors !== undefined) await s3.saveBucketCors(bucket, cors);
    if (tags !== undefined) await s3.saveBucketTags(bucket, tags);
    const propertiesSent = [versioning, tags, eventBridge].some((value) => value !== undefined);
    return ok(
      {
        name: bucket,
        versioning: await s3.getVersioning(bucket),
        ...(cors !== undefined && { cors: await s3.getBucketCors(bucket) }),
        ...(tags !== undefined && { tags: await s3.getBucketTags(bucket) }),
        ...(policy !== undefined && { policy: parsePolicy(await s3.getBucketPolicy(bucket)) }),
        ...(eventBridge !== undefined && { eventBridge }),
      },
      context.consoleUrl(
        s3Routes.bucket(bucket, {
          tab: propertiesSent ? BUCKET_TABS.properties : BUCKET_TABS.permissions,
        }),
      ),
    );
  },
});

const { arn: _arn, ...notificationShape } = notificationSchema([], []).shape;

const createNotification = defineTool({
  name: "s3_create_notification",
  description: `Creates an S3 event notification rule. destination lambda, sqs or sns sends to target, the name or ARN of the function, queue or topic. The target must exist, and S3 refuses every rule create or delete on the bucket while a rule that stays has a missing target: recreate missing targets with the same name first, then delete unneeded rules with s3_delete_notification. FIFO queues and topics are refused. id is the rule name (empty = generated). Rules of one event type can't have overlapping prefix and suffix.`,
  inputSchema: formInput(z.strictObject(notificationShape), NOTIFICATION_DEFAULTS, {
    bucket: bucketName,
    target: z
      .string()
      .trim()
      .min(1, "Enter the name or ARN of the target.")
      .describe("Name or ARN of the function, queue or topic."),
  }),
  annotations: CREATES,
  handler: async ({ bucket, target, ...form }, context) => {
    const { s3 } = context.services;
    const values = {
      ...form,
      arn: await toArn(context.services, form.destination, target),
    };
    const rule = await inBucketQueue(bucket, async () => {
      const current = await s3.getBucketNotifications(bucket);
      const rules = toNotificationRules(current);
      const parsed = withRuleId(
        parseForm(notificationSchema(rules.map(notificationRuleId), rules), values, {
          arn: "target",
        }),
      );
      await s3.saveBucketNotifications(
        bucket,
        toNotificationConfiguration([...rules, parsed], current),
      );
      return parsed;
    });
    return ok(
      { id: notificationRuleId(rule) },
      context.consoleUrl(s3Routes.bucket(bucket, { tab: BUCKET_TABS.properties })),
    );
  },
});

const deleteNotification = defineTool({
  name: "s3_delete_notification",
  description:
    "Deletes S3 event notification rules. id is the rule name, or an ARN for unnamed rules: it removes every unnamed rule that sends to it.",
  inputSchema: z.strictObject({
    bucket: bucketName,
    id: z.string().min(1).describe("Rule name, or its ARN when unnamed."),
  }),
  annotations: DESTROYS,
  handler: async ({ bucket, id }, context) => {
    const { s3 } = context.services;
    const removed = await inBucketQueue(bucket, async () => {
      const current = await s3.getBucketNotifications(bucket);
      const rules = toNotificationRules(current);
      const kept = rules.filter((rule) => notificationRuleId(rule) !== id);
      if (kept.length === rules.length) throw new Error(`Notification ${id} doesn't exist.`);

      await s3.saveBucketNotifications(bucket, toNotificationConfiguration(kept, current));
      return rules.length - kept.length;
    });
    return ok(
      { removed },
      context.consoleUrl(s3Routes.bucket(bucket, { tab: BUCKET_TABS.properties })),
    );
  },
});

const createLifecycleRule = defineTool({
  name: "s3_create_lifecycle_rule",
  description:
    'Creates an S3 lifecycle rule. id is the unique rule name. prefix limits the rule (empty = whole bucket). expireDays, noncurrentDays and abortDays are days as text, e.g. "30" (empty = skip): expire current versions (a delete marker with versioning on), delete noncurrent versions, abort incomplete multipart uploads. deleteExpiredMarkers can\'t combine with expireDays. Set at least one action. Floci applies rules about once a minute; days round up to the next midnight UTC.',
  inputSchema: formInput(lifecycleSchema([]), LIFECYCLE_DEFAULTS, { bucket: bucketName }),
  annotations: CREATES,
  handler: async ({ bucket, ...values }, context) => {
    const { s3 } = context.services;
    await inBucketQueue(bucket, async () => {
      const rules = await s3.getLifecycleRules(bucket);
      const existingIds = rules.flatMap((rule) => rule.ID ?? []);
      lifecycleSchema(existingIds).shape.id.parse(values.id);

      await s3.saveLifecycleRules(bucket, [...rules, toLifecycleRule(values)]);
    });
    return ok(
      { id: values.id },
      context.consoleUrl(s3Routes.bucket(bucket, { tab: BUCKET_TABS.properties })),
    );
  },
});

const deleteLifecycleRule = defineTool({
  name: "s3_delete_lifecycle_rule",
  description:
    "Deletes an S3 lifecycle rule by its name. Deleting the last rule removes the lifecycle configuration of the bucket.",
  inputSchema: z.strictObject({
    bucket: bucketName,
    id: z.string().min(1),
  }),
  annotations: DESTROYS,
  handler: async ({ bucket, id }, context) => {
    const { s3 } = context.services;
    await inBucketQueue(bucket, async () => {
      const rules = await s3.getLifecycleRules(bucket);
      const kept = rules.filter((rule) => rule.ID !== id);
      if (kept.length === rules.length) throw new Error(`Lifecycle rule ${id} doesn't exist.`);

      await s3.saveLifecycleRules(bucket, kept);
    });
    return ok(
      { deleted: id },
      context.consoleUrl(s3Routes.bucket(bucket, { tab: BUCKET_TABS.properties })),
    );
  },
});

const abortMultipartUpload = defineTool({
  name: "s3_abort_multipart_upload",
  description:
    "Aborts incomplete multipart uploads and deletes their parts. Key and UploadId: s3_read_bucket method multipart.",
  inputSchema: z.strictObject({
    bucket: bucketName,
    uploads: z
      .array(
        z.strictObject({
          key: objectKey,
          uploadId: z.string().min(1, "Enter an upload ID."),
        }),
      )
      .min(1),
  }),
  annotations: DESTROYS,
  handler: async ({ bucket, uploads }, context) => {
    const { s3 } = context.services;
    return bulkResult(
      await runEach(
        uploads,
        ({ key }) => key,
        (upload) => s3.abortMultipartUploads(bucket, [upload]),
      ),
      context.consoleUrl(s3Routes.bucket(bucket, { tab: BUCKET_TABS.properties })),
    );
  },
});

export const S3_TOOLS: ToolGroup = {
  id: S3_SERVICE_ID,
  tools: [
    readBucket,
    readObject,
    getObject,
    presignObject,
    putObject,
    createFolder,
    deleteObject,
    transferObject,
    updateObject,
    restoreVersion,
    createBucket,
    emptyBucket,
    deleteBucket,
    updateBucket,
    createNotification,
    deleteNotification,
    createLifecycleRule,
    deleteLifecycleRule,
    abortMultipartUpload,
  ],
};
