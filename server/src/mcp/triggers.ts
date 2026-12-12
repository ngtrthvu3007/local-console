import type { EventSourceMappingConfiguration } from "@aws-sdk/client-lambda";
import { z } from "zod";
import {
  ADD_TRIGGER_DEFAULTS,
  functionNameOfMapping,
  functionRefOf,
  MAPPING_PREFIX,
  STREAM_TRIGGER_DEFAULTS,
  streamTriggerSchema,
} from "@localconsole/core/lambda";
import { renamedFormInput } from "./input.ts";
import type { ToolContext } from "./tool.ts";

type Services = ToolContext["services"];
type AddedTrigger = Awaited<ReturnType<Services["lambdaTriggers"]["addTrigger"]>>;
type StreamTarget = { source: "dynamodb"; table: string } | { source: "kinesis"; stream: string };

const { functionName: _functionName, ...streamTriggerDefaults } = STREAM_TRIGGER_DEFAULTS;

export const mappingId = (uuid?: string) => `${MAPPING_PREFIX}${uuid}`;

/** Queue and stream triggers return their mapping; S3 and SNS triggers have no id to return. */
export const addedTriggerId = (added: AddedTrigger) =>
  typeof added === "object" && added.UUID ? { id: mappingId(added.UUID) } : {};

export const triggerView = (mapping: EventSourceMappingConfiguration) => ({
  id: mappingId(mapping.UUID),
  function: functionNameOfMapping(mapping),
  state: mapping.State,
  batchSize: mapping.BatchSize,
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
  const fn = functionRefOf((await services.lambda.getFunction(values.functionName)).Configuration!);
  const added = await services.lambdaTriggers.addTrigger(fn, {
    ...ADD_TRIGGER_DEFAULTS,
    ...values,
    ...target,
    batchSize: String(values.batchSize),
  });

  return { function: fn.name, ...addedTriggerId(added) };
}
