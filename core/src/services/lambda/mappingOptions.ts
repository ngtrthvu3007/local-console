import type {
  CreateEventSourceMappingCommandInput,
  EventSourceMappingConfiguration,
} from "@aws-sdk/client-lambda";
import { DETAIL_SEPARATOR } from "#shared/constants.ts";
import { reformatJson } from "#shared/utils/json.ts";
import { lastArnPart } from "#shared/utils/arn.ts";
import {
  REPORT_BATCH_FAILURES,
  STARTING_POSITIONS,
  STREAM_RECORD_AGE_SECONDS,
  STREAM_RETRY_ATTEMPTS,
  type OnFailureKind,
  type StartingPosition,
  type TriggerRowSource,
} from "./constants.ts";

export type MappingSource = "sqs" | "dynamodb" | "kinesis";

export interface MappingOptions {
  filterPatterns: { pattern: string }[];
  // SQS only
  reportBatchFailures: boolean;
  // The rest are for streams only
  retryAttempts: string;
  maxRecordAge: string;
  onFailureKind: OnFailureKind;
  onFailureArn: string;
}

export const DEFAULT_MAPPING_OPTIONS: MappingOptions = {
  filterPatterns: [],
  reportBatchFailures: false,
  retryAttempts: String(STREAM_RETRY_ATTEMPTS.default),
  maxRecordAge: String(STREAM_RECORD_AGE_SECONDS.forever),
  onFailureKind: "none",
  onFailureArn: "",
};

type MappingParams = Pick<
  CreateEventSourceMappingCommandInput,
  | "FilterCriteria"
  | "FunctionResponseTypes"
  | "MaximumRetryAttempts"
  | "MaximumRecordAgeInSeconds"
  | "DestinationConfig"
>;

// Used for Create and Update. Empty Filters remove filters, empty DestinationConfig removes the failure destination
// (Update overwrites, so send everything even when empty)
export function toMappingParams(source: MappingSource, options: MappingOptions): MappingParams {
  const filters = options.filterPatterns
    .map(({ pattern }) => pattern.trim())
    .filter(Boolean)
    .map((Pattern) => ({ Pattern }));

  const common = { FilterCriteria: { Filters: filters } };

  if (source === "sqs")
    return {
      ...common,
      FunctionResponseTypes: options.reportBatchFailures ? [REPORT_BATCH_FAILURES] : [],
    };

  return {
    ...common,
    MaximumRetryAttempts: Number(options.retryAttempts),
    MaximumRecordAgeInSeconds: Number(options.maxRecordAge),
    DestinationConfig:
      options.onFailureKind === "none" ? {} : { OnFailure: { Destination: options.onFailureArn } },
  };
}

// SNS or SQS by destination ARN; unknown ARNs count as SQS (Floci only accepts these two)
const onFailureKindOf = (arn: string): OnFailureKind =>
  !arn ? "none" : arn.includes(":sns:") ? "sns" : "sqs";

export function fromMapping(mapping: EventSourceMappingConfiguration): MappingOptions {
  const destination = mapping.DestinationConfig?.OnFailure?.Destination ?? "";

  return {
    filterPatterns: (mapping.FilterCriteria?.Filters ?? []).map((filter) => ({
      pattern: reformatJson(filter.Pattern ?? ""),
    })),
    reportBatchFailures: Boolean(mapping.FunctionResponseTypes?.includes(REPORT_BATCH_FAILURES)),
    retryAttempts: String(mapping.MaximumRetryAttempts ?? STREAM_RETRY_ATTEMPTS.default),
    maxRecordAge: String(mapping.MaximumRecordAgeInSeconds ?? STREAM_RECORD_AGE_SECONDS.forever),
    onFailureKind: onFailureKindOf(destination),
    onFailureArn: destination,
  };
}

export function mappingDetails(source: TriggerRowSource, mapping: EventSourceMappingConfiguration) {
  const startingPosition = mapping.StartingPosition as StartingPosition | undefined;
  const destination = mapping.DestinationConfig?.OnFailure?.Destination;
  const retry = mapping.MaximumRetryAttempts;

  return [
    `Batch size ${mapping.BatchSize}`,
    startingPosition && STARTING_POSITIONS[startingPosition],
    mapping.FilterCriteria?.Filters?.length && "Filter",
    source === "sqs" &&
      mapping.FunctionResponseTypes?.includes(REPORT_BATCH_FAILURES) &&
      "Partial batch",
    (source === "dynamodb" || source === "kinesis") &&
      retry !== undefined &&
      retry !== STREAM_RETRY_ATTEMPTS.default &&
      `Retry ${retry}`,
    destination &&
      `On failure: ${onFailureKindOf(destination).toUpperCase()} ${lastArnPart(destination)}`,
  ]
    .filter(Boolean)
    .join(DETAIL_SEPARATOR);
}
