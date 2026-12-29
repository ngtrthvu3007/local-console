import {
  busNameOfArn,
  targetKindOfArn,
  type AddableTargetKind,
} from "@localconsole/core/eventbridge";
import { AWS_ALIAS_PREFIX } from "@localconsole/core/kms";
import type { IndexRef } from "@localconsole/core/s3vectors";
import {
  ARN_SEPARATOR,
  isArnOrQualified,
  isNotFoundError,
  undefinedWhenMissing,
} from "@localconsole/core/shared";
import { queueNameOfUrl } from "@localconsole/core/sqs";
import { ARN_PREFIX } from "./constants.ts";
import { required } from "./input.ts";
import type { Services } from "./services.ts";

type ResourceKind =
  AddableTargetKind | "kinesis" | "dynamodb" | "s3" | "vectorBucket" | "vectorIndex";

const LABELS: Record<ResourceKind, string> = {
  lambda: "Function",
  sqs: "Queue",
  sns: "Topic",
  eventbus: "Event bus",
  stepfunctions: "State machine",
  ecs: "Cluster",
  kinesis: "Stream",
  dynamodb: "Table",
  s3: "Bucket",
  vectorBucket: "Vector bucket",
  vectorIndex: "Vector index",
};

const URL_PATTERN = /^https?:\/\//;
const ARN_PARTS = /[:/]/;
// SQS and Step Functions answer 400 for a missing resource, which isNotFoundError doesn't cover
const MISSING_ERROR_NAME = /DoesNotExist$/;

const FUNCTION_ARN_MARKER = ":function:";

// "fn:prod" or "arn:…:function:fn:prod": names a version or alias of the function
const isQualified = (functionRef: string) => {
  const name = functionRef.split(FUNCTION_ARN_MARKER)[1] ?? functionRef;
  return name.includes(ARN_SEPARATOR);
};

export const functionNameOf = (functionRef: string) =>
  (functionRef.split(FUNCTION_ARN_MARKER)[1] ?? functionRef).split(ARN_SEPARATOR)[0];

export const isArn = (ref: string) => ref.startsWith(ARN_PREFIX);

export const tableNameOf = (table: string) =>
  isArn(table) ? table.slice(table.lastIndexOf("/") + 1) : table;

const MAX_SUGGESTIONS = 3;
const MAX_TYPO_DISTANCE = 2;

function editDistance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (const [i, charA] of [...a].entries()) {
    const next = [i + 1];
    for (const [j, charB] of [...b].entries())
      next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + (charA === charB ? 0 : 1)));
    row = next;
  }
  return row[b.length];
}

export function nearNames(ref: string, names: readonly string[]) {
  const wanted = ref.toLowerCase();
  return names
    .filter(Boolean)
    .map((name) => {
      const lower = name.toLowerCase();
      const distance = editDistance(wanted, lower);
      const related = lower.includes(wanted) || wanted.includes(lower);
      return { name, distance, related };
    })
    .filter(({ distance, related }) => related || distance <= MAX_TYPO_DISTANCE)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, MAX_SUGGESTIONS)
    .map(({ name }) => name);
}

const notFound = (kind: ResourceKind, ref: string, suggestions: readonly string[] = []) =>
  new Error(
    `${LABELS[kind]} ${ref} not found.${suggestions.length ? ` Did you mean: ${suggestions.join(", ")}?` : ""}`,
  );

function nameOfArn(kind: ResourceKind, arn: string) {
  if (kind === "lambda") return arn.split(FUNCTION_ARN_MARKER)[1] ?? arn;
  if (kind === "eventbus") return busNameOfArn(arn);
  return arn.split(ARN_PARTS).at(-1) ?? arn;
}

// The ARN that comes back is compared with the one sent, so a resource that only shares its name is
// never used, changed or deleted instead
async function named<T>(
  kind: ResourceKind,
  ref: string,
  get: (name: string) => Promise<T | null | undefined>,
  arnOf: (resource: T) => string | undefined,
  list?: () => Promise<string[]>,
): Promise<T> {
  if (isArn(ref) && targetKindOfArn(ref) !== kind) throw notFound(kind, ref);

  const resource = await undefinedWhenMissing(
    () => get(isArn(ref) ? nameOfArn(kind, ref) : ref),
    (error) => isNotFoundError(error) || MISSING_ERROR_NAME.test((error as Error).name),
  );

  if (!resource) throw await missing(kind, ref, list);
  if (isArn(ref) && !isArnOrQualified(ref, arnOf(resource) ?? "")) throw notFound(kind, ref);
  return resource;
}

// An ARN may name another region or account, so a local name close to it could be the wrong resource
async function missing(kind: ResourceKind, ref: string, list?: () => Promise<string[]>) {
  if (isArn(ref)) return notFound(kind, ref);
  const names = (await list?.().catch(() => [])) ?? [];
  return notFound(kind, ref, nearNames(ref, names));
}

export async function tableNamed({ dynamodb }: Services, table: string) {
  try {
    return await dynamodb.getTable(table);
  } catch (error) {
    if (!isNotFoundError(error)) throw error;
    throw await missing("dynamodb", table, async () =>
      (await dynamodb.listTables()).map(({ TableName = "" }) => TableName),
    );
  }
}

const namesOf = (list: () => Promise<{ name: string }[]>) => async () =>
  (await list()).map(({ name }) => name);

export const bucketMissing = ({ s3 }: Services, bucket: string) =>
  missing("s3", bucket, async () => (await s3.listBuckets()).map(({ Name = "" }) => Name));

export async function queueNamed({ sqs }: Services, ref: string) {
  const isUrl = URL_PATTERN.test(ref);
  const queue = await named(
    "sqs",
    isUrl ? queueNameOfUrl(ref) : ref,
    sqs.getQueue,
    ({ arn }) => arn,
    namesOf(sqs.listQueues),
  );
  if (isUrl && new URL(ref).pathname !== new URL(queue.url).pathname) throw notFound("sqs", ref);
  return queue;
}

export const topicNamed = ({ sns }: Services, ref: string) =>
  named("sns", ref, sns.getTopic, ({ arn }) => arn, namesOf(sns.listTopics));

export const streamNamed = ({ kinesis }: Services, ref: string) =>
  named(
    "kinesis",
    ref,
    kinesis.getStream,
    ({ StreamARN }) => StreamARN,
    namesOf(kinesis.listStreams),
  );

export async function vectorBucketNamed({ s3vectors }: Services, bucket: string) {
  const found = await s3vectors.getBucket(bucket);
  if (found) return found;
  throw await missing("vectorBucket", bucket, async () =>
    (await s3vectors.listBuckets()).map(({ vectorBucketName = "" }) => vectorBucketName),
  );
}

export async function vectorIndexNamed(services: Services, { bucket, index }: IndexRef) {
  const { s3vectors } = services;
  const found = await s3vectors.getIndex({ bucket, index });
  if (found) return found;
  // Floci answers the same 404 for a missing bucket
  await vectorBucketNamed(services, bucket);
  throw await missing("vectorIndex", index, async () =>
    (await s3vectors.listIndexes(bucket)).map(({ indexName = "" }) => indexName),
  );
}

export const functionNamed = ({ lambda }: Services, ref: string) =>
  named(
    "lambda",
    ref,
    lambda.getFunction,
    ({ Configuration }) => Configuration?.FunctionArn,
    async () => (await lambda.listFunctions()).map(({ FunctionName = "" }) => FunctionName),
  );

// Changing or deleting through fn:prod would reach the whole function, not only that version or alias
export async function wholeFunctionNamed(services: Services, ref: string) {
  const configuration = required((await functionNamed(services, ref)).Configuration, "function");
  if (isQualified(ref))
    throw new Error(
      `${ref} is a version or alias. This works on the whole function: send ${configuration.FunctionName}.`,
    );
  return configuration;
}

export const busNamed = ({ eventbridge }: Services, ref: string) =>
  named(
    "eventbus",
    ref,
    async (name) => (await eventbridge.listBuses()).find((bus) => bus.name === name),
    ({ arn }) => arn,
  );

export const stateMachineNamed = ({ stepfunctions }: Services, ref: string) =>
  named(
    "stepfunctions",
    ref,
    stepfunctions.getStateMachine,
    ({ arn }) => arn,
    namesOf(stepfunctions.listStateMachines),
  );

const ARN_OF: Record<AddableTargetKind, (services: Services, ref: string) => Promise<string>> = {
  sqs: async (services, ref) => (await queueNamed(services, ref)).arn,
  sns: async (services, ref) => (await topicNamed(services, ref)).arn,
  lambda: async (services, ref) =>
    required((await functionNamed(services, ref)).Configuration?.FunctionArn, "function"),
  eventbus: async (services, ref) => (await busNamed(services, ref)).arn,
  stepfunctions: async (services, ref) => (await stateMachineNamed(services, ref)).arn,
  ecs: async ({ ecs }, ref) =>
    required(
      (await named("ecs", ref, ecs.getCluster, ({ clusterArn }) => clusterArn)).clusterArn,
      "cluster",
    ),
};

// Floci saves any text as the key. AWS creates its own keys on first use, so those may be missing
export async function checkKmsKey({ kms }: Services, ref?: string) {
  if (!ref || ref.includes(AWS_ALIAS_PREFIX)) return;
  if (!(await kms.keyExists(ref))) throw new Error(`KMS key ${ref} not found.`);
}

// Floci saves a link to a missing resource, so check that it exists
export async function toArn(services: Services, kind: AddableTargetKind, ref: string) {
  const arn = await ARN_OF[kind](services, ref);
  return isArn(ref) ? ref : arn;
}
