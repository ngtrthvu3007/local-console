import {
  CreateEventSourceMappingCommand,
  DeleteEventSourceMappingCommand,
  ListEventSourceMappingsCommand,
  paginateListEventSourceMappings,
  UpdateEventSourceMappingCommand,
  type LambdaClient,
} from "@aws-sdk/client-lambda";
import { collectPages } from "#shared/aws/pagination.ts";
import {
  ALREADY_TRIGGERED,
  type StartingPosition,
  type TriggerRowSource,
} from "#services/lambda/constants.ts";
import {
  assertEditable,
  FUNCTION_ARN_MARKER,
  functionNameOfMapping,
} from "#services/lambda/helpers.ts";
import { toMappingParams, type MappingOptions } from "#services/lambda/mappingOptions.ts";

export interface StreamTriggerInput extends MappingOptions {
  functionName: string;
  streamArn: string;
  startingPosition: StartingPosition;
  batchSize: number;
  enabled: boolean;
}

export interface QueueTriggerInput extends MappingOptions {
  functionName: string;
  queueArn: string;
  batchSize: number;
  enabled: boolean;
}

export interface EditMappingInput {
  uuid?: string;
  source: TriggerRowSource;
  batchSize: number;
  options: MappingOptions;
}

export async function listMappings(
  lambda: LambdaClient,
  filter: { functionName?: string; sourceArn?: string },
) {
  const paginator = paginateListEventSourceMappings(
    { client: lambda },
    { FunctionName: filter.functionName, EventSourceArn: filter.sourceArn },
  );

  return collectPages(paginator, (page) => page.EventSourceMappings);
}

// Only presence matters (delete warning), so read the first page
export const hasMappings = async (lambda: LambdaClient, sourceArn: string) =>
  Boolean(
    (await lambda.send(new ListEventSourceMappingsCommand({ EventSourceArn: sourceArn })))
      .EventSourceMappings?.length,
  );

async function assertNotTriggered(lambda: LambdaClient, functionName: string, sourceArn: string) {
  const mappings = await listMappings(lambda, { sourceArn });
  const name = functionName.split(FUNCTION_ARN_MARKER).at(-1);
  if (mappings.some((mapping) => functionNameOfMapping(mapping) === name))
    throw new Error(`${functionName}: ${ALREADY_TRIGGERED}.`);
}

export async function createStreamTrigger(lambda: LambdaClient, input: StreamTriggerInput) {
  await assertNotTriggered(lambda, input.functionName, input.streamArn);
  return lambda.send(
    new CreateEventSourceMappingCommand({
      FunctionName: input.functionName,
      EventSourceArn: input.streamArn,
      StartingPosition: input.startingPosition,
      BatchSize: input.batchSize,
      Enabled: input.enabled,
      ...toMappingParams("dynamodb", input),
    }),
  );
}

export async function createQueueTrigger(lambda: LambdaClient, input: QueueTriggerInput) {
  await assertNotTriggered(lambda, input.functionName, input.queueArn);
  return lambda.send(
    new CreateEventSourceMappingCommand({
      FunctionName: input.functionName,
      EventSourceArn: input.queueArn,
      BatchSize: input.batchSize,
      Enabled: input.enabled,
      ...toMappingParams("sqs", input),
    }),
  );
}

export const deleteMapping = (lambda: LambdaClient, uuid?: string) =>
  lambda.send(new DeleteEventSourceMappingCommand({ UUID: uuid }));

// UpdateEventSourceMapping overwrites the whole config, so send every field (see toMappingParams)
export function editMapping(
  lambda: LambdaClient,
  { uuid, source, batchSize, options }: EditMappingInput,
) {
  assertEditable(source);
  return lambda.send(
    new UpdateEventSourceMappingCommand({
      UUID: uuid,
      BatchSize: batchSize,
      ...toMappingParams(source === "sqs" ? "sqs" : "dynamodb", options),
    }),
  );
}

export const setMappingEnabled = (
  lambda: LambdaClient,
  { uuid, enabled }: { uuid: string; enabled: boolean },
) => lambda.send(new UpdateEventSourceMappingCommand({ UUID: uuid, Enabled: enabled }));
