import type {
  DestinationConfig,
  FunctionEventInvokeConfig,
  PutFunctionEventInvokeConfigCommandInput,
} from "@aws-sdk/client-lambda";
import type { z } from "zod";
import { targetKindOfArn } from "#services/eventbridge/targets.ts";
import {
  ASYNC_EVENT_AGE_SECONDS,
  ASYNC_RETRY_ATTEMPTS,
  type DestinationKind,
} from "./constants.ts";
import type { asyncInvocationSchema } from "./schemas.ts";

export type AsyncInvocationInput = z.output<typeof asyncInvocationSchema>;

export interface AsyncInvocationValues {
  retryAttempts: string;
  maxEventAge: string;
  onSuccessKind: DestinationKind;
  onSuccessArn: string;
  onFailureKind: DestinationKind;
  onFailureArn: string;
}

// AWS defaults when the function has no config
export const DEFAULT_ASYNC_INVOCATION: AsyncInvocationValues = {
  retryAttempts: String(ASYNC_RETRY_ATTEMPTS.default),
  maxEventAge: String(ASYNC_EVENT_AGE_SECONDS.default),
  onSuccessKind: "none",
  onSuccessArn: "",
  onFailureKind: "none",
  onFailureArn: "",
};

// Destination types the console doesn't support yet (Step Functions…) count as none
export function destinationKindOf(arn?: string): DestinationKind {
  const kind = arn ? targetKindOfArn(arn) : "none";
  return kind === "sqs" || kind === "sns" || kind === "lambda" || kind === "eventbus"
    ? kind
    : "none";
}

export const fromInvokeConfig = (config?: FunctionEventInvokeConfig): AsyncInvocationValues =>
  !config
    ? DEFAULT_ASYNC_INVOCATION
    : {
        retryAttempts: String(config.MaximumRetryAttempts ?? ASYNC_RETRY_ATTEMPTS.default),
        maxEventAge: String(config.MaximumEventAgeInSeconds ?? ASYNC_EVENT_AGE_SECONDS.default),
        onSuccessKind: destinationKindOf(config.DestinationConfig?.OnSuccess?.Destination),
        onSuccessArn: config.DestinationConfig?.OnSuccess?.Destination ?? "",
        onFailureKind: destinationKindOf(config.DestinationConfig?.OnFailure?.Destination),
        onFailureArn: config.DestinationConfig?.OnFailure?.Destination ?? "",
      };

/** A destination the form can't show (an S3 bucket) reads as "none" with its ARN: keep it. */
const destinationOf = (kind: DestinationKind, arn: string) =>
  kind !== "none" || (arn && destinationKindOf(arn) === "none") ? { Destination: arn } : undefined;

// Put overwrites the whole config, so a "None" destination means dropping that key
export function toInvokeParams(
  values: AsyncInvocationInput,
): Omit<PutFunctionEventInvokeConfigCommandInput, "FunctionName"> {
  const onSuccess = destinationOf(values.onSuccessKind, values.onSuccessArn);
  const onFailure = destinationOf(values.onFailureKind, values.onFailureArn);
  const destination: DestinationConfig = {
    ...(onSuccess && { OnSuccess: onSuccess }),
    ...(onFailure && { OnFailure: onFailure }),
  };

  return {
    MaximumRetryAttempts: values.retryAttempts,
    MaximumEventAgeInSeconds: values.maxEventAge,
    DestinationConfig: destination,
  };
}
