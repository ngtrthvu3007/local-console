import { z } from "zod";
import {
  asFolderKey,
  BUCKET_TABS,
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
  lifecycleSchema,
  MAX_KEYS_PER_PAGE,
  metadataSchema,
  NOTIFICATION_DEFAULTS,
  NOTIFICATION_DESTINATIONS,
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
  versioningSchema,
  withoutTrailingDelimiter,
  withRuleId,
} from "@localconsole/core/s3";
import { errorMessage, FLOCI_ACCOUNT_ID, isNotFoundError } from "@localconsole/core/shared";
import { inBucketQueue } from "../bucketQueue.ts";
import { APP_DATA_WARNING, LIST_METHOD, MCP_MAX_FILE_BYTES } from "../constants.ts";
import { formInput, pageShape, required, requiredUnlessList } from "../input.ts";
import { bulkResult, ok, page, truncateText } from "../result.ts";
import { CREATES, defineTool, DESTROYS, READ_ONLY, type ToolGroup, UPDATES } from "../tool.ts";

const ACCESS_DENIED_ERROR = "AccessDenied";

const bucketName = z.string().trim().min(1, "Enter a bucket name.").describe("Bucket name.");
const objectKey = z.string().min(1, "Enter an object key.").describe("Full object key.");

const NOTIFICATION_ARN_EXAMPLES = Object.entries(NOTIFICATION_DESTINATIONS)
  .map(
    ([destination, { arnExample }]) =>
      `arn:aws:${destination}:<region>:${FLOCI_ACCOUNT_ID}:${arnExample}`,
  )
  .join(", ");

interface ObjectLocation {
  bucket: string;
  key: string;
}

async function whenObjectExists<T>(
  { bucket, key }: ObjectLocation,
  request: () => Promise<T>,
): Promise<T> {
  try {
    return await request();
  } catch (error) {
    if (isNotFoundError(error)) throw new Error(`Object ${key} doesn't exist in bucket ${bucket}.`);
    throw error;
  }
}

const kmsKeyNeedsSseKms =
  (sseKms: string) =>
  (
    { encryption, kmsKeyId }: { encryption: string; kmsKeyId: string },
    context: z.RefinementCtx,
  ) => {
    if (kmsKeyId && encryption !== sseKms)
      context.addIssue({
        code: "custom",
        path: ["kmsKeyId"],
        message: `Set encryption to ${sseKms} to use kmsKeyId.`,
      });
  };

const fileTooLarge = (consoleUrl: string) =>
  new Error(`File is too large for MCP, use the console: ${consoleUrl}`);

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
  "get",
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
    read: async (s3, bucket) => ({ policy: await s3.getBucketPolicy(bucket) }),
  },
  cors: {
    tab: BUCKET_TABS.permissions,
    read: async (s3, bucket) => ({ cors: await s3.getBucketCors(bucket) }),
  },
  lifecycle: {
    tab: BUCKET_TABS.properties,
    read: async (s3, bucket) => ({
      rules: (await s3.getLifecycleRules(bucket)).map((rule) => ({
        ...rule,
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
    "Reads S3 buckets. method list: every bucket; get: region, default encryption, versioning and tags; totals: object count and total bytes; policy; cors; lifecycle: rules with their actions; notifications: event notification rules (id = rule name, or its ARN when unnamed) and whether EventBridge is on; multipart: incomplete multipart uploads.",
  inputSchema: z
    .object({
      method: z.enum(BUCKET_METHODS),
      bucket: z.string().trim().optional().describe("Bucket name. Required unless method is list."),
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
      await read(s3, name, { limit, nextToken }),
      context.consoleUrl(s3Routes.bucket(name, { tab })),
    );
  },
});

const readObject = defineTool({
  name: "s3_read_object",
  description: `Reads the objects of an S3 bucket. method list: folders and objects under prefix whose name starts with search (showVersions adds every version and delete marker); list reads up to ${MAX_KEYS_PER_PAGE} entries; truncated: true means there are more, so narrow them with prefix or search. get: metadata and tags of one object; history: every version and delete marker of one key, newest first. To read the content, use s3_get_object. ${APP_DATA_WARNING}`,
  inputSchema: z
    .object({
      method: z.enum([LIST_METHOD, "get", "history"]),
      bucket: bucketName,
      key: z.string().optional().describe("Full object key. Required unless method is list."),
      prefix: z
        .string()
        .default("")
        .describe("Folder to list, ending with /. Empty = bucket root."),
      search: z.string().default("").describe("Names under prefix that start with this text."),
      showVersions: z.boolean().default(false).describe("List every version and delete marker."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("key")),
  annotations: READ_ONLY,
  handler: async (
    { method, bucket, key, prefix, search, showVersions, limit, nextToken },
    context,
  ) => {
    const { s3 } = context.services;
    if (method === LIST_METHOD) {
      const listInput = { bucket, prefix, search };
      const listing = showVersions
        ? await s3.listVersionRows(listInput)
        : await s3.listObjectRows(listInput);
      const hasMore = Boolean("nextMarker" in listing ? listing.nextMarker : listing.nextToken);

      return ok(
        { ...page(listing.rows, limit, nextToken), ...(hasMore && { truncated: true }) },
        context.consoleUrl(s3Routes.bucket(bucket, { prefix })),
      );
    }

    const location = { bucket, key: required(key, "key") };
    const objectUrl = context.consoleUrl(s3Routes.object(bucket, location.key));
    if (method === "get") {
      const [{ $metadata: _metadata, ...head }, tags] = await whenObjectExists(location, () =>
        Promise.all([s3.headObject(bucket, location.key), s3.getObjectTags(bucket, location.key)]),
      );
      return ok({ ...head, tags }, objectUrl);
    }

    const history = await whenObjectExists(location, () =>
      s3.getObjectHistory(bucket, location.key),
    );
    return ok(page(history, limit, nextToken), objectUrl);
  },
});

const getObject = defineTool({
  name: "s3_get_object",
  description: `Reads the content of an S3 object. Text and JSON come back as text (cut with truncated: true when long); other files come back as base64, up to ${MCP_MAX_FILE_BYTES} bytes. A bigger file is refused with a console link. ${APP_DATA_WARNING}`,
  inputSchema: z.object({
    bucket: bucketName,
    key: objectKey,
    versionId: z.string().min(1).optional().describe("Version to read. Omit for the latest."),
  }),
  annotations: READ_ONLY,
  handler: async ({ bucket, key, versionId }, context) => {
    const { s3 } = context.services;
    const objectUrl = context.consoleUrl(s3Routes.object(bucket, key));

    return whenObjectExists({ bucket, key }, async () => {
      const head = await s3.headObject(bucket, key, versionId);
      const size = head.ContentLength ?? 0;
      const file = { key, contentType: head.ContentType, size };
      const kind = previewKind(key, head.ContentType, size);
      const isText = kind === "text" || kind === "json";
      if (!isText && size > MCP_MAX_FILE_BYTES) throw fileTooLarge(objectUrl);

      const bytes = await s3.getObjectBytes(bucket, key, versionId);
      if (!isText) return ok({ ...file, base64: Buffer.from(bytes).toString("base64") }, objectUrl);

      const { text, truncated } = truncateText(new TextDecoder().decode(bytes));
      return ok({ ...file, text, ...(truncated && { truncated }) }, objectUrl);
    });
  },
});

const [DOWNLOAD_METHOD] = PRESIGN_METHODS;
const PRESIGN_EXPIRY_LIST = PRESIGN_EXPIRY_OPTIONS.map(
  ({ value, label }) => `${value} (${label})`,
).join(", ");

const presignObject = defineTool({
  name: "s3_presign_object",
  description: `Creates a pre-signed URL for one S3 object, like Share with a pre-signed URL in the console. method GET downloads the object (it must exist); PUT lets anyone with the URL upload to that key. expiresIn is the lifetime in seconds, one of ${PRESIGN_EXPIRY_LIST}. ${PRESIGN_SIGNATURE_NOTE}`,
  inputSchema: z.strictObject({
    bucket: bucketName,
    key: objectKey,
    method: z.enum(PRESIGN_METHODS).default(DOWNLOAD_METHOD),
    expiresIn: z
      .union([z.string(), z.number()])
      .transform(String)
      .pipe(z.enum(PRESIGN_EXPIRY_OPTIONS.map(({ value }) => value)))
      .transform(Number)
      .default(Number(DEFAULT_PRESIGN_EXPIRY.value))
      .describe("Lifetime of the URL in seconds."),
  }),
  annotations: CREATES,
  handler: async ({ bucket, key, method, expiresIn }, context) => {
    const { s3 } = context.services;
    if (method === DOWNLOAD_METHOD)
      await whenObjectExists({ bucket, key }, () => s3.headObject(bucket, key));

    const url = await s3.presign({ bucket, key, method, expiresIn });
    return ok({ url, method, expiresIn }, context.consoleUrl(s3Routes.object(bucket, key)));
  },
});

const putObject = defineTool({
  name: "s3_put_object",
  description: `Uploads a file to an S3 bucket, like Upload in the console; an object with the same key is replaced. Set contentType for web files (text/html, text/css, application/javascript, application/json); without it S3 stores binary/octet-stream. contentBase64 is the file content in base64, up to ${MCP_MAX_FILE_BYTES} bytes before encoding. A bigger file is refused with a console link. encryption sse-kms encrypts it with kmsKeyId (empty = the AWS managed key aws/s3).`,
  inputSchema: formInput(uploadEncryptionSchema.strict(), UPLOAD_ENCRYPTION_DEFAULTS, {
    bucket: bucketName,
    key: objectKey,
    contentBase64: z.base64().describe("File content in base64."),
    contentType: metadataSchema.shape.contentType
      .optional()
      .describe("Content-Type, e.g. application/json."),
  }).superRefine(kmsKeyNeedsSseKms(UPLOAD_ENCRYPTION.sseKms)),
  annotations: DESTROYS,
  handler: async ({ bucket, key, contentBase64, contentType, encryption, kmsKeyId }, context) => {
    const body = Uint8Array.fromBase64(contentBase64);
    if (body.byteLength > MCP_MAX_FILE_BYTES)
      throw fileTooLarge(context.consoleUrl(s3Routes.upload(bucket)));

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
  description: `Creates an empty folder marker in an S3 bucket, like Create folder in the console, so the console shows the prefix. prefix is the folder to create it in (ending with ${PATH_DELIMITER}); name can't contain ${PATH_DELIMITER}.`,
  inputSchema: createFolderSchema
    .safeExtend({
      bucket: bucketName,
      prefix: z
        .string()
        .default("")
        .describe("Folder to create it in, ending with /. Empty = bucket root."),
    })
    .strict(),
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
  description: `Deletes objects from an S3 bucket. A key ending in ${PATH_DELIMITER} is a folder: it deletes every object under it. With versionId, deletes only that version or delete marker; without it, a versioned bucket keeps the old versions behind a delete marker.`,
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
const RENAME_NOT_DIRECT_CHILD_MESSAGE = "newName renames one item directly under prefix.";

const transferObject = defineTool({
  name: "s3_transfer_object",
  description: `Copies or moves S3 objects to another folder or bucket, like Copy and Move in the console. keys are full keys under prefix; a key ending in ${PATH_DELIMITER} is a folder and goes with everything inside it. Each object lands in destinationFolder (empty = bucket root) of destinationBucket, under its path relative to prefix. An object with the same key at the destination is replaced. move true deletes the originals after they copy. With newName, renames the single key in place (S3 copies it, then deletes the original); send it without destinationBucket, destinationFolder and move.`,
  inputSchema: z.strictObject({
    bucket: bucketName,
    prefix: z
      .string()
      .default("")
      .describe("Folder the keys are under, ending with /. Empty = bucket root."),
    keys: z.array(objectKey).min(1),
    destinationBucket: bucketName
      .optional()
      .describe("Destination bucket. Required unless newName."),
    destinationFolder: z.string().default("").describe("Destination folder. Empty = bucket root."),
    move: z.boolean().optional().describe("Delete the originals after copying."),
    newName: z.string().optional().describe("New name of the single key, in the same folder."),
  }),
  annotations: DESTROYS,
  handler: async (
    { bucket, prefix: givenPrefix, keys, destinationBucket, destinationFolder, move, newName },
    context,
  ) => {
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

const updateObject = defineTool({
  name: "s3_update_object",
  description:
    "Changes the tags and/or the metadata of one S3 object, like Edit tags and Edit metadata in the console. tags replaces all tags of the object. contentType and metadata (user-defined entries, keys lowercased) replace the current ones; one you omit keeps its current value. A metadata edit rewrites the object: S3 copies it onto itself, so it gets a new LastModified and, on a versioned bucket, a new version. A tag edit doesn't touch the object. Set at least one of tags, contentType, metadata.",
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
      metadata: metadataSchema.shape.entries
        .optional()
        .describe("All user-defined metadata of the object. [] removes it all."),
    })
    .refine(
      ({ tags, contentType, metadata }) =>
        [tags, contentType, metadata].some((value) => value !== undefined),
      "Set at least one of tags, contentType or metadata.",
    ),
  annotations: UPDATES,
  handler: async ({ bucket, key, tags, contentType, metadata }, context) => {
    const { s3 } = context.services;
    await whenObjectExists({ bucket, key }, async () => {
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
    "Restores an old version of an S3 object, like Restore in the console: S3 copies that version on top, so it becomes the latest version as a new version. With versioning Enabled nothing is deleted; with versioning Suspended the copy overwrites the key's null version. Get versionId from s3_read_object method history.",
  inputSchema: z.strictObject({
    bucket: bucketName,
    key: objectKey,
    versionId: z.string().min(1, "Enter a version ID.").describe("Version to restore."),
  }),
  annotations: CREATES,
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
  description: `Creates an S3 bucket, like Create bucket in the console. encryption sse-kms sets SSE-KMS as the default encryption with kmsKeyId (empty = the AWS managed key aws/s3).`,
  inputSchema: formInput(
    createBucketSchema.omit({ tags: true, tagsValid: true }).strict(),
    CREATE_BUCKET_DEFAULTS,
    { tags: bucketTagsSchema.default([]) },
  ).superRefine(kmsKeyNeedsSseKms(ENCRYPTION_TYPES.sseKms)),
  annotations: CREATES,
  handler: async (values, context) => {
    await context.services.s3.createBucket(toCreateBucketInput(values));
    return ok({ name: values.name }, context.consoleUrl(s3Routes.bucket(values.name)));
  },
});

const emptyBucket = defineTool({
  name: "s3_empty_bucket",
  description:
    "Deletes every object, version and delete marker in an S3 bucket, like Empty in the console. The bucket and its settings stay.",
  inputSchema: z.strictObject({ bucket: bucketName }),
  annotations: DESTROYS,
  handler: async ({ bucket }, context) =>
    ok(
      { deleted: await context.services.s3.emptyBucket(bucket) },
      context.consoleUrl(s3Routes.bucket(bucket)),
    ),
});

const deleteBucket = defineTool({
  name: "s3_delete_bucket",
  description:
    "Deletes an S3 bucket. S3 refuses a bucket that still has objects unless emptyFirst is true, which first deletes every object, version and delete marker in it.",
  inputSchema: z.strictObject({
    bucket: bucketName,
    emptyFirst: z.boolean().default(false).describe("Delete everything in the bucket first."),
  }),
  annotations: DESTROYS,
  handler: async ({ bucket, emptyFirst }, context) => {
    await context.services.s3.deleteBucket({ bucket, emptyFirst });
    return ok({ deleted: bucket }, context.consoleUrl(s3Routes.buckets));
  },
});

const updateBucket = defineTool({
  name: "s3_update_bucket",
  description: `Changes the settings of an S3 bucket, like the Properties and Permissions tabs in the console. Only the fields sent change. versioning turns versioning on (Enabled) or suspends it (Suspended); a bucket can't go back to never versioned. cors replaces the CORS rules; null deletes them. tags replaces all tags of the bucket ([] removes them all). policy sets the bucket policy as a JSON object with Version and Statement; null deletes it. Floci stores the policy but doesn't enforce it. ${BLOCK_PUBLIC_ACCESS_NOTE} eventBridge true or false turns Amazon EventBridge notifications on or off and keeps the notification rules; like s3_create_notification, S3 refuses a change while a rule has a missing target. The policy is saved first. If a field fails, the fields saved before the error stay saved; read the bucket again with s3_read_bucket.`,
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
  annotations: UPDATES,
  handler: async ({ bucket, versioning, cors, tags, policy, eventBridge }, context) => {
    const { s3 } = context.services;
    if (policy !== undefined)
      await s3.saveBucketPolicy(bucket, policy && JSON.stringify(policy)).catch((error) => {
        if ((error as Error).name !== ACCESS_DENIED_ERROR) throw error;
        throw new Error(`${errorMessage(error)}. ${BLOCK_PUBLIC_ACCESS_NOTE}`);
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
        ...(policy !== undefined && { policy: await s3.getBucketPolicy(bucket) }),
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

const createNotification = defineTool({
  name: "s3_create_notification",
  description: `Creates an S3 event notification rule, like Create event notification in the console. destination lambda, sqs or sns sends to the ARN, for example ${NOTIFICATION_ARN_EXAMPLES}, where <region> is the bucket region that s3_read_bucket method get returns. The target must exist, and S3 refuses every notification rule create or delete on the bucket while a rule that stays has a missing target: recreate every missing target with the same name first, then delete the rules you no longer need with s3_delete_notification. FIFO (*.fifo) queues and topics are refused. id is the rule name (empty = a generated id). Rules of the same event type can't have overlapping prefix and suffix.`,
  inputSchema: formInput(notificationSchema([], []).strict(), NOTIFICATION_DEFAULTS, {
    bucket: bucketName,
  }),
  annotations: CREATES,
  handler: async ({ bucket, ...values }, context) => {
    const { s3 } = context.services;
    const rule = await inBucketQueue(bucket, async () => {
      const current = await s3.getBucketNotifications(bucket);
      const rules = toNotificationRules(current);
      const parsed = withRuleId(
        notificationSchema(rules.map(notificationRuleId), rules).parse(values),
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
    "Deletes S3 event notification rules. id is the rule name, or its ARN when the rule is unnamed; an ARN removes every unnamed rule that sends to it.",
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
    'Creates an S3 lifecycle rule, like Create lifecycle rule in the console. id is the rule name, unique in the bucket. prefix limits the rule to keys starting with it (empty = whole bucket). expireDays, noncurrentDays and abortDays are whole numbers of days as text, e.g. "30" (empty = skip): expire current versions (with versioning on, S3 adds a delete marker instead), permanently delete noncurrent versions, abort incomplete multipart uploads. deleteExpiredMarkers can\'t be combined with expireDays. Set at least one action. Floci applies rules about once a minute; day counts round up to the next midnight UTC.',
  inputSchema: formInput(lifecycleSchema([]).strict(), LIFECYCLE_DEFAULTS, { bucket: bucketName }),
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
    id: z.string().min(1).describe("Rule name."),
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
    "Aborts incomplete multipart uploads of an S3 bucket, like Abort in the Multipart uploads section of the console, and deletes their uploaded parts. Get each Key and UploadId from s3_read_bucket method multipart.",
  inputSchema: z.strictObject({
    bucket: bucketName,
    uploads: z
      .array(
        z.strictObject({
          key: objectKey,
          uploadId: z.string().min(1, "Enter an upload ID.").describe("UploadId of the upload."),
        }),
      )
      .min(1),
  }),
  annotations: DESTROYS,
  handler: async ({ bucket, uploads }, context) => {
    await context.services.s3.abortMultipartUploads(bucket, uploads);
    return ok(
      { count: uploads.length },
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
