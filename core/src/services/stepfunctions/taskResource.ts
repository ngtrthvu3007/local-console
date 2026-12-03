import type { HistoryEvent } from "@aws-sdk/client-sfn";
import { z } from "zod";
import { lastArnPart } from "#shared/utils/arn.ts";
import { clusterNameOf } from "#services/ecs/arns.ts";
import { functionNameOfArn } from "#services/lambda/helpers.ts";
import { queueNameOfUrl } from "#services/sqs/queues.ts";

type LinkedKind = "lambda" | "sqs" | "dynamodb" | "sns" | "statemachine" | "ecscluster";

export type TaskResource = { kind: LinkedKind; name: string } | { kind: "other"; text: string };

const LAMBDA_ARN_MARKER = ":function:";

// The resource name is in the step's resolved parameters, a different parameter per type
const TARGET_OF_RESOURCE_TYPE: Record<
  string,
  { kind: LinkedKind; key: string; read: (value: string) => string }
> = {
  lambda: {
    kind: "lambda",
    key: "FunctionName",
    // FunctionName is a name or an ARN
    read: (value) => (value.includes(LAMBDA_ARN_MARKER) ? functionNameOfArn(value) : value),
  },
  sqs: { kind: "sqs", key: "QueueUrl", read: queueNameOfUrl },
  dynamodb: { kind: "dynamodb", key: "TableName", read: (value) => value },
  sns: { kind: "sns", key: "TopicArn", read: lastArnPart },
  states: { kind: "statemachine", key: "StateMachineArn", read: lastArnPart },
  // ecs:runTask / runTask.sync: Cluster is a name or ARN; task ARNs only appear in the output, so link to the cluster
  ecs: { kind: "ecscluster", key: "Cluster", read: clusterNameOf },
};

const parametersSchema = z.record(z.string(), z.unknown()).catch({});

function parseParameters(text?: string) {
  try {
    return parametersSchema.parse(JSON.parse(text ?? ""));
  } catch {
    return {};
  }
}

export function taskResourceOf(event: HistoryEvent): TaskResource | undefined {
  const lambda = event.lambdaFunctionScheduledEventDetails;
  if (lambda?.resource) return { kind: "lambda", name: functionNameOfArn(lambda.resource) };

  const task = event.taskScheduledEventDetails;
  if (!task) return undefined;
  const target = TARGET_OF_RESOURCE_TYPE[task.resourceType ?? ""];
  const value = target ? parseParameters(task.parameters)[target.key] : undefined;

  if (target && typeof value === "string" && value) {
    return { kind: target.kind, name: target.read(value) };
  }

  return { kind: "other", text: `${task.resourceType}:${task.resource}` };
}
