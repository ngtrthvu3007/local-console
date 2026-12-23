import { InvokeCommand, LogType, type LambdaClient } from "@aws-sdk/client-lambda";
import { base64ToUtf8 } from "#shared/utils/encoding.ts";
import { reformatJson } from "#shared/utils/json.ts";
import { logMessageText } from "#services/logs/format.ts";
import { INVOCATION_TYPES, type InvocationType } from "#services/lambda/constants.ts";

type InvokeStatus = "succeeded" | "failed" | "accepted";

export interface InvokeResult {
  status: InvokeStatus;
  // Measured by the caller: Floci doesn't return billed duration
  durationMs: number;
  requestId?: string;
  response?: string;
  logs?: string;
}

export interface InvokeInput {
  functionName: string;
  payload: string;
  invocationType: InvocationType;
}

export async function invoke(
  lambda: LambdaClient,
  { functionName, payload, invocationType }: InvokeInput,
): Promise<InvokeResult> {
  const startedAt = Date.now();
  const sync = invocationType === INVOCATION_TYPES.sync;

  const result = await lambda.send(
    new InvokeCommand({
      FunctionName: functionName,
      InvocationType: invocationType,
      LogType: sync ? LogType.Tail : undefined,
      Payload: new TextEncoder().encode(payload),
    }),
  );

  const common = { durationMs: Date.now() - startedAt, requestId: result.$metadata.requestId };
  if (!sync) return { ...common, status: "accepted" };

  return {
    ...common,
    status: result.FunctionError ? "failed" : "succeeded",
    response: reformatJson(result.Payload?.transformToString() ?? ""),
    logs: logMessageText(result.LogResult && base64ToUtf8(result.LogResult)),
  };
}
