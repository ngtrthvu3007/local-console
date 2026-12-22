import { useQuery } from "@tanstack/react-query";
import type { EventSourceMappingConfiguration } from "@aws-sdk/client-lambda";
import {
  ALREADY_TRIGGERED,
  functionNameOfMapping,
  type AddTriggerInput,
  type MappingOptions,
  type StreamTriggerInput,
  type TriggerRow,
} from "@localconsole/core/lambda";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { SNS_QUERY_ROOT } from "../../sns/hooks/useTopics.ts";
import { functionQueryKey, LAMBDA_QUERY_ROOT, useFunctions } from "./useFunctions.ts";
import { useLambdaService } from "./useLambdaService.ts";
import { useLambdaTriggersService } from "./useLambdaTriggersService.ts";

const triggersQueryKey = (functionName: string) => functionQueryKey(functionName, "triggers");

export function useTriggers(functionName: string, functionArn: string) {
  const triggers = useLambdaTriggersService();

  return useQuery({
    queryKey: triggersQueryKey(functionName),
    queryFn: () => triggers.listTriggers({ name: functionName, arn: functionArn }),
  });
}

function useTriggerMutation<TInput>(
  functionName: string,
  run: (input: TInput) => Promise<unknown>,
) {
  // Deleting an SNS trigger deletes the subscription, so SNS lists change too
  return useInvalidatingMutation(run, triggersQueryKey(functionName), [SNS_QUERY_ROOT]);
}

const streamTriggersQueryKey = (streamArn?: string) => [
  LAMBDA_QUERY_ROOT,
  "stream-triggers",
  streamArn,
];

export function useStreamTriggers(streamArn?: string) {
  const lambda = useLambdaService();

  return useQuery({
    queryKey: streamTriggersQueryKey(streamArn),
    enabled: Boolean(streamArn),
    queryFn: () => lambda.listMappings({ sourceArn: streamArn }),
  });
}

/** AWS rejects a second trigger for the same source and function; Floci accepts it, giving two consumers. */
export function useFunctionOptions(sourceTriggers: EventSourceMappingConfiguration[] = []) {
  const functions = useFunctions();
  const linked = new Set(sourceTriggers.map(functionNameOfMapping));

  return (functions.data ?? []).map(({ FunctionName = "", Runtime }) => ({
    value: FunctionName,
    label: FunctionName,
    disabled: linked.has(FunctionName),
    description: linked.has(FunctionName) ? ALREADY_TRIGGERED : Runtime,
  }));
}

export function useAddStreamTrigger(streamArn: string) {
  const lambda = useLambdaService();

  return useInvalidatingMutation(
    (input: Omit<StreamTriggerInput, "streamArn">) =>
      lambda.createStreamTrigger({ ...input, streamArn }),
    streamTriggersQueryKey(streamArn),
  );
}

export function useAddTrigger(functionName: string, functionArn: string) {
  const triggers = useLambdaTriggersService();

  return useTriggerMutation(functionName, (values: AddTriggerInput) =>
    triggers.addTrigger({ name: functionName, arn: functionArn }, values),
  );
}

export function useDeleteTrigger(functionName: string) {
  const triggers = useLambdaTriggersService();

  return useTriggerMutation(functionName, (row: TriggerRow) =>
    triggers.deleteTrigger(row, functionName),
  );
}

interface EditTriggerInput {
  row: TriggerRow;
  batchSize: number;
  options: MappingOptions;
}

// UpdateEventSourceMapping replaces the whole config, so send every field (see toMappingParams)
export function useEditTrigger(functionName: string) {
  const lambda = useLambdaService();

  return useTriggerMutation(functionName, ({ row, batchSize, options }: EditTriggerInput) =>
    lambda.editMapping({ uuid: row.mapping?.UUID, source: row.source, batchSize, options }),
  );
}

export function useSetTriggerEnabled(functionName: string) {
  const lambda = useLambdaService();

  return useTriggerMutation(functionName, (input: { uuid: string; enabled: boolean }) =>
    lambda.setMappingEnabled(input),
  );
}
