import {
  busNameOfArn,
  targetKindOfArn,
  type AddableTargetKind,
} from "@localconsole/core/eventbridge";
import { AWS_ALIAS_PREFIX } from "@localconsole/core/kms";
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

type ResourceKind = AddableTargetKind | "kinesis";

const LABELS: Record<ResourceKind, string> = {
  lambda: "Function",
  sqs: "Queue",
  sns: "Topic",
  eventbus: "Event bus",
  stepfunctions: "State machine",
  ecs: "Cluster",
  kinesis: "Stream",
};

const URL_PATTERN = /^https?:\/\//;
const ARN_PARTS = /[:/]/;
/** SQS and Step Functions answer 400 for a missing resource, which isNotFoundError doesn't cover. */
const MISSING_ERROR_NAME = /DoesNotExist$/;

const FUNCTION_ARN_MARKER = ":function:";

/** "fn:prod" or "arn:…:function:fn:prod": names a version or alias of the function. */
const isQualified = (functionRef: string) => {
  const name = functionRef.split(FUNCTION_ARN_MARKER)[1] ?? functionRef;
  return name.includes(ARN_SEPARATOR);
};

const isArn = (ref: string) => ref.startsWith(ARN_PREFIX);

const notFound = (kind: ResourceKind, ref: string) =>
  new Error(`${LABELS[kind]} ${ref} not found.`);

function nameOfArn(kind: ResourceKind, arn: string) {
  if (kind === "lambda") return arn.split(FUNCTION_ARN_MARKER)[1] ?? arn;
  if (kind === "eventbus") return busNameOfArn(arn);
  return arn.split(ARN_PARTS).at(-1) ?? arn;
}

/**
 * A name is looked up in the console's region. The ARN that comes back is compared with the one sent,
 * so a resource that only shares its name is never used, changed or deleted instead.
 */
async function named<T>(
  kind: ResourceKind,
  ref: string,
  get: (name: string) => Promise<T | null | undefined>,
  arnOf: (resource: T) => string | undefined,
): Promise<T> {
  if (isArn(ref) && targetKindOfArn(ref) !== kind) throw notFound(kind, ref);

  const resource = await undefinedWhenMissing(
    () => get(isArn(ref) ? nameOfArn(kind, ref) : ref),
    (error) => isNotFoundError(error) || MISSING_ERROR_NAME.test((error as Error).name),
  );

  if (!resource || (isArn(ref) && !isArnOrQualified(ref, arnOf(resource) ?? "")))
    throw notFound(kind, ref);
  return resource;
}

export async function queueNamed({ sqs }: Services, ref: string) {
  const isUrl = URL_PATTERN.test(ref);
  const queue = await named(
    "sqs",
    isUrl ? queueNameOfUrl(ref) : ref,
    sqs.getQueue,
    ({ arn }) => arn,
  );
  if (isUrl && new URL(ref).pathname !== new URL(queue.url).pathname) throw notFound("sqs", ref);
  return queue;
}

export const topicNamed = ({ sns }: Services, ref: string) =>
  named("sns", ref, sns.getTopic, ({ arn }) => arn);

export const streamNamed = ({ kinesis }: Services, ref: string) =>
  named("kinesis", ref, kinesis.getStream, ({ StreamARN }) => StreamARN);

export const functionNamed = ({ lambda }: Services, ref: string) =>
  named("lambda", ref, lambda.getFunction, ({ Configuration }) => Configuration?.FunctionArn);

/** Changing or deleting through fn:prod would reach the whole function, not only that version or alias. */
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
  named("stepfunctions", ref, stepfunctions.getStateMachine, ({ arn }) => arn);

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

/** Floci saves any text as the key. AWS creates its own keys on first use, so those may be missing. */
export async function checkKmsKey({ kms }: Services, ref?: string) {
  if (!ref || ref.includes(AWS_ALIAS_PREFIX)) return;
  if (!(await kms.keyExists(ref))) throw new Error(`KMS key ${ref} not found.`);
}

/** Takes a name or an ARN and checks that the resource exists: Floci saves a link to a missing one. */
export async function toArn(services: Services, kind: AddableTargetKind, ref: string) {
  const arn = await ARN_OF[kind](services, ref);
  return isArn(ref) ? ref : arn;
}
