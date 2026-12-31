import { isDeepStrictEqual } from "node:util";
import type { EventSourceMappingConfiguration } from "@aws-sdk/client-lambda";
import { z } from "zod";
import {
  ADD_TRIGGER_DEFAULTS,
  functionNameOfMapping,
  functionRefOf,
  MAPPING_PREFIX,
  STREAM_TRIGGER_DEFAULTS,
  streamTriggerSchema,
  type TriggerSource,
} from "@localconsole/core/lambda";
import { ADDABLE_TARGET_KINDS, targetKindOfArn } from "@localconsole/core/eventbridge";
import { renamedFormInput } from "./input.ts";
import { toArn, wholeFunctionNamed } from "./references.ts";
import type { ToolContext } from "./tool.ts";

type Services = ToolContext["services"];
type AddedTrigger = Awaited<ReturnType<Services["lambdaTriggers"]["addTrigger"]>>;
type StreamTarget = { source: "dynamodb"; table: string } | { source: "kinesis"; stream: string };

const { functionName: _functionName, ...streamTriggerDefaults } = STREAM_TRIGGER_DEFAULTS;

const MAPPING_OPTIONS = ["source", "batchSize", "enabled", "filterPatterns"];
const RETRY_OPTIONS = ["retryAttempts", "maxRecordAge", "onFailureKind", "onFailureArn"];
const STREAM_OPTIONS = [...MAPPING_OPTIONS, "startingPosition", ...RETRY_OPTIONS];
const OPTIONS_OF_SOURCE: Record<TriggerSource, readonly string[]> = {
  s3: ["source", "bucket", "events", "prefix", "suffix"],
  sqs: [...MAPPING_OPTIONS, "queueArn", "reportBatchFailures"],
  dynamodb: [...STREAM_OPTIONS, "table"],
  kinesis: [...STREAM_OPTIONS, "stream"],
};
const QUEUE_RETRY_HINT =
  " A queue retries a message maxReceiveCount times, then moves it to its dead-letter queue: set both with sqs_update_queue deadLetter.";

// The form hides the options another source uses; here they would be dropped without a word
export function refuseUnusedOptions(source: TriggerSource, values: object) {
  const sent: Record<string, unknown> = { ...values };
  const unused = Object.entries(ADD_TRIGGER_DEFAULTS).find(
    ([field, initial]) =>
      sent[field] !== undefined &&
      !OPTIONS_OF_SOURCE[source].includes(field) &&
      !isDeepStrictEqual(sent[field], initial),
  )?.[0];

  if (unused)
    throw new Error(
      `${unused} has no effect on a trigger of source ${source}.${source === "sqs" && RETRY_OPTIONS.includes(unused) ? QUEUE_RETRY_HINT : ""}`,
    );
}

type DestinationField = "onFailure" | "onSuccess";

// Core drops a destination sent without its kind, and Floci saves one that doesn't exist
export async function withDestination<T extends object>(
  services: Services,
  options: T,
  field: DestinationField,
  kinds: readonly string[],
): Promise<T> {
  const arn: unknown = new Map(Object.entries(options)).get(`${field}Arn`);
  if (typeof arn !== "string" || !arn) return options;

  const kind = ADDABLE_TARGET_KINDS.find((candidate) => candidate === targetKindOfArn(arn));
  if (!kind || !kinds.includes(kind))
    throw new Error(`${field}Arn must be the ARN of one of: ${kinds.join(", ")}.`);
  await toArn(services, kind, arn);
  return { ...options, [`${field}Kind`]: kind };
}

export const TRIGGER_DESTINATIONS = ["sqs", "sns"];

export const mappingId = (uuid?: string) => `${MAPPING_PREFIX}${uuid}`;

// Queue and stream triggers return their mapping; S3 and SNS triggers have no id to return
export const addedTriggerId = (added: AddedTrigger) =>
  typeof added === "object" && added.UUID ? { id: mappingId(added.UUID) } : {};

// Same shape as the input of lambda_update_trigger, which replaces them all
export const filterPatternsOf = (mapping: EventSourceMappingConfiguration) =>
  mapping.FilterCriteria?.Filters?.map(({ Pattern }) => ({ pattern: Pattern }));

export const triggerView = (mapping: EventSourceMappingConfiguration) => ({
  id: mappingId(mapping.UUID),
  function: functionNameOfMapping(mapping),
  state: mapping.State,
  batchSize: mapping.BatchSize,
  filterPatterns: filterPatternsOf(mapping),
});

export const streamTriggerInput = <E extends z.ZodRawShape>(target: E) =>
  renamedFormInput(streamTriggerSchema, streamTriggerDefaults, target, {
    functionName: { to: "function", describe: "Function name or ARN." },
  });

export async function addStreamTrigger(
  { services }: ToolContext,
  values: z.output<typeof streamTriggerSchema>,
  target: StreamTarget,
) {
  const fn = functionRefOf(await wholeFunctionNamed(services, values.functionName));
  refuseUnusedOptions(target.source, values);
  const options = await withDestination(services, values, "onFailure", TRIGGER_DESTINATIONS);
  const added = await services.lambdaTriggers.addTrigger(fn, {
    ...ADD_TRIGGER_DEFAULTS,
    ...options,
    ...target,
    batchSize: String(values.batchSize),
  });

  return { function: fn.name, ...addedTriggerId(added) };
}
