import type { Event } from "@aws-sdk/client-s3";
import {
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_DAY,
  SECONDS_PER_HOUR,
  SECONDS_PER_MINUTE,
} from "#shared/constants.ts";

const MEBIBYTE = 1024 * 1024;

export const PATH_DELIMITER = "/";

export const MAX_KEYS_PER_PAGE = 1000;
export const MAX_KEYS_PER_DELETE = 1000;
export const MIN_MULTIPART_PART_BYTES = 5 * MEBIBYTE;

export const UPLOAD_PARTS_IN_PARALLEL = 4;
export const UPLOAD_FILES_IN_PARALLEL = 3;

export const TEXT_PREVIEW_MAX_BYTES = 1 * MEBIBYTE;
export const IMAGE_PREVIEW_MAX_BYTES = 10 * MEBIBYTE;
export const TEXT_CONTENT_TYPE_PATTERN =
  /^(text\/|application\/(json|xml|javascript|x-yaml|yaml|x-sh))/;

export const TEXT_FILE_EXTENSIONS = [
  "txt",
  "json",
  "md",
  "csv",
  "log",
  "xml",
  "yml",
  "yaml",
  "html",
  "css",
  "js",
  "ts",
  "sh",
  "env",
];

export const IMAGE_CONTENT_TYPE_PREFIX = "image/";
export const JSON_CONTENT_TYPE = "application/json";
export const JSON_FILE_EXTENSION = "json";

export const DOWNLOAD_URL_LIFETIME_SECONDS = 5 * SECONDS_PER_MINUTE;
/** Browsers block downloads fired too quickly. */
export const DOWNLOAD_SPACING_MS = 0.4 * MILLISECONDS_PER_SECOND;

// Pre-signed URL
export const PRESIGN_SIGNATURE_NOTE =
  "Floci checks the expiry but not the signature, unless it runs with FLOCI_AUTH_VALIDATE_SIGNATURES=true.";
export const PRESIGN_EXPIRY_OPTIONS = [
  { value: String(SECONDS_PER_MINUTE), label: "1 minute" },
  { value: String(15 * SECONDS_PER_MINUTE), label: "15 minutes" },
  { value: String(SECONDS_PER_HOUR), label: "1 hour" },
  { value: String(12 * SECONDS_PER_HOUR), label: "12 hours" },
  { value: String(SECONDS_PER_DAY), label: "1 day" },
  { value: String(7 * SECONDS_PER_DAY), label: "7 days" },
];

export const DEFAULT_PRESIGN_EXPIRY = PRESIGN_EXPIRY_OPTIONS[2];
export const PRESIGN_METHODS = ["GET", "PUT"] as const;
export type PresignMethod = (typeof PRESIGN_METHODS)[number];

export const PRESIGN_METHOD_LABELS: Record<PresignMethod, string> = {
  GET: "Download (GET)",
  PUT: "Upload (PUT)",
};

export const BUCKET_NAME_MIN_LENGTH = 3;
export const BUCKET_NAME_MAX_LENGTH = 63;
export const BUCKET_NAME_PATTERN = /^[a-z0-9][a-z0-9.-]*[a-z0-9]$/;
export const IP_ADDRESS_PATTERN = /^\d+\.\d+\.\d+\.\d+$/;
export const ADJACENT_DOTS = "..";

export const REGION_WITHOUT_LOCATION_CONSTRAINT = "us-east-1";

export const VERSIONING_STATUS = {
  enabled: "Enabled",
  suspended: "Suspended",
  disabled: "Disabled",
} as const;

export type VersioningStatus = (typeof VERSIONING_STATUS)[keyof typeof VERSIONING_STATUS];
export const VERSIONING_DESCRIPTION =
  "Keep every version of an object, so you can restore one after it is overwritten or deleted.";

export const BUCKET_LIST_PAGE_SIZE = 50;

export const NOTIFICATION_EVENT_TYPES = [
  "s3:ObjectCreated:*",
  "s3:ObjectCreated:Put",
  "s3:ObjectCreated:Post",
  "s3:ObjectCreated:Copy",
  "s3:ObjectCreated:CompleteMultipartUpload",
  "s3:ObjectRemoved:*",
  "s3:ObjectRemoved:Delete",
  "s3:ObjectRemoved:DeleteMarkerCreated",
] as const satisfies readonly Event[];

type NotificationEvent = (typeof NOTIFICATION_EVENT_TYPES)[number];
export const DEFAULT_NOTIFICATION_EVENTS: NotificationEvent[] = ["s3:ObjectCreated:*"];
export const FILTER_RULE_NAMES = { prefix: "prefix", suffix: "suffix" } as const;

export const NOTIFICATION_DESTINATIONS = {
  lambda: {
    label: "Lambda function",
    arnPattern: /^arn:aws:lambda:/,
    arnExample: "function:my-function",
  },
  sqs: { label: "SQS queue", arnPattern: /^arn:aws:sqs:/, arnExample: "my-queue" },
  sns: { label: "SNS topic", arnPattern: /^arn:aws:sns:/, arnExample: "my-topic" },
} as const;

export type NotificationDestination = keyof typeof NOTIFICATION_DESTINATIONS;

export const NOTIFICATION_DEFAULTS: {
  id: string;
  events: NotificationEvent[];
  prefix: string;
  suffix: string;
  destination: NotificationDestination;
} = {
  id: "",
  events: DEFAULT_NOTIFICATION_EVENTS,
  prefix: "",
  suffix: "",
  destination: "lambda",
};

export const FIFO_NOTIFICATION_MESSAGES = {
  sqs: "FIFO queues can't receive S3 events",
  sns: "FIFO topics can't receive S3 events",
} as const;

export const LIFECYCLE_STATUS = { enabled: "Enabled", disabled: "Disabled" } as const;
export const MIN_LIFECYCLE_DAYS = 1;
export const LIFECYCLE_DEFAULTS = {
  id: "",
  prefix: "",
  status: LIFECYCLE_STATUS.enabled,
  expireDays: "",
  noncurrentDays: "",
  abortDays: "",
  deleteExpiredMarkers: false,
};

export const EXAMPLE_CORS_RULES = [
  {
    AllowedHeaders: ["*"],
    AllowedMethods: ["GET", "PUT", "POST", "DELETE", "HEAD"],
    AllowedOrigins: ["http://localhost:3000", "http://localhost:5173"],
    ExposeHeaders: ["ETag"],
    MaxAgeSeconds: 3000,
  },
];

export const examplePublicReadPolicy = (bucket: string) => ({
  Version: "2012-10-17",
  Statement: [
    {
      Sid: "PublicRead",
      Effect: "Allow",
      Principal: "*",
      Action: "s3:GetObject",
      Resource: `arn:aws:s3:::${bucket}/*`,
    },
  ],
});

export const ENCRYPTION_TYPES = { sseS3: "sse-s3", sseKms: "sse-kms" } as const;
export const SSE_KMS_ALGORITHM = "aws:kms";
export const SSE_LABELS: Record<string, string> = { AES256: "SSE-S3", "aws:kms": "SSE-KMS" };
export const S3_KEY_SERVICE = "s3";
<<<<<<< HEAD
export const TRANSFER_INTO_SOURCE_MESSAGE = "Pick a destination outside the selected folders.";
export const DEFAULT_ENCRYPTION_NOTE =
  "Floci doesn't apply the bucket's default encryption to new objects: choose a key when you upload.";
=======
>>>>>>> 2232d4de204410b33fd8eda68dca23aec815405e
export const UPLOAD_ENCRYPTION = { bucketDefault: "bucket-default", sseKms: "sse-kms" } as const;

export const S3_CLIENT_OPTIONS = {
  forcePathStyle: true,
<<<<<<< HEAD
  /** No automatic checksums, so pre-signed PUTs via curl need no checksum header. */
=======
  followRegionRedirects: true,
  requestHandler: { cache: "no-store" },
  // No automatic checksums, so pre-signed PUTs via curl need no checksum header
>>>>>>> 2232d4de204410b33fd8eda68dca23aec815405e
  requestChecksumCalculation: "WHEN_REQUIRED",
  responseChecksumValidation: "WHEN_REQUIRED",
} as const;

export const CREATE_BUCKET_DEFAULTS = {
  versioning: VERSIONING_STATUS.disabled,
  encryption: ENCRYPTION_TYPES.sseS3,
  kmsKeyId: "",
} as const;
export const UPLOAD_ENCRYPTION_DEFAULTS = {
  encryption: UPLOAD_ENCRYPTION.bucketDefault,
  kmsKeyId: "",
} as const;

export const TAG_KEY_MAX_LENGTH = 128;
export const TAG_VALUE_MAX_LENGTH = 256;
export const BUCKET_TAG_LIMIT = 50;
export const OBJECT_TAG_LIMIT = 10;
export const AWS_TAG_KEY_PREFIX = "aws:";
