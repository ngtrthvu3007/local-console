import type {
  EventSourceMappingConfiguration,
  FunctionConfiguration,
} from "@aws-sdk/client-lambda";
import type { z } from "zod";
import { CODE_TEMPLATES, inlineLanguageOf } from "./codeTemplates.ts";
import type { ConfigurationChanges, CreateFunctionInput } from "./operations/functions.ts";
import type {
  createFunctionSchema,
  environmentSchema,
  generalConfigurationSchema,
} from "./schemas.ts";
import type { MappingSource } from "./mappingOptions.ts";
import { zipPackage } from "./zipArchive.ts";
import { ARN_SEPARATOR, lastArnPart } from "#shared/utils/arn.ts";
import { NOT_AVAILABLE } from "#shared/constants.ts";
import {
  DYNAMODB_ARN_PATTERN,
  EDITABLE_SOURCES,
  INLINE_EDIT_MAX_BYTES,
  KINESIS_ARN_PATTERN,
  LOG_GROUP_PREFIX,
  NOT_EDITABLE_MESSAGE,
  PACKAGE_TYPE_ZIP,
  type TriggerRowSource,
} from "./constants.ts";

export const logGroupOf = (configuration: FunctionConfiguration) =>
  configuration.LoggingConfig?.LogGroup ?? `${LOG_GROUP_PREFIX}${configuration.FunctionName}`;

export const FUNCTION_ARN_MARKER = ":function:";

export const functionNameOfArn = (arn: string) =>
  arn.split(FUNCTION_ARN_MARKER)[1]?.split(ARN_SEPARATOR)[0] ?? NOT_AVAILABLE;

export const functionNameOfMapping = (mapping: EventSourceMappingConfiguration) =>
  mapping.FunctionArn?.split(FUNCTION_ARN_MARKER)[1] ?? NOT_AVAILABLE;

const DYNAMODB_TABLE_MARKER = ":table/";
const DYNAMODB_STREAM_MARKER = "/stream/";
const tableNameOf = (streamArn: string) =>
  streamArn.split(DYNAMODB_TABLE_MARKER)[1]?.split(DYNAMODB_STREAM_MARKER)[0] ?? NOT_AVAILABLE;

const KINESIS_STREAM_MARKER = ":stream/";
const streamNameOf = (streamArn: string) =>
  streamArn.split(KINESIS_STREAM_MARKER)[1] ?? NOT_AVAILABLE;

export function mappingSourceOf(arn: string): { source: TriggerRowSource; resource: string } {
  if (DYNAMODB_ARN_PATTERN.test(arn)) return { source: "dynamodb", resource: tableNameOf(arn) };
  if (KINESIS_ARN_PATTERN.test(arn)) return { source: "kinesis", resource: streamNameOf(arn) };
  return { source: "sqs", resource: lastArnPart(arn) };
}

export function assertEditable(source: TriggerRowSource): asserts source is MappingSource {
  if (!EDITABLE_SOURCES.includes(source)) throw new Error(NOT_EDITABLE_MESSAGE);
}

export const canEditInline = (configuration: FunctionConfiguration) =>
  configuration.PackageType === PACKAGE_TYPE_ZIP &&
  Boolean(inlineLanguageOf(configuration.Runtime)) &&
  (configuration.CodeSize ?? 0) <= INLINE_EDIT_MAX_BYTES;

const variablesOf = (entries: readonly { key: string; value: string }[]) =>
  Object.fromEntries(entries.map((entry) => [entry.key, entry.value]));

export function toCreateFunctionInput({
  name,
  runtime,
  memory,
  timeout,
  environment,
}: z.output<typeof createFunctionSchema>): CreateFunctionInput {
  const template = CODE_TEMPLATES[inlineLanguageOf(runtime) ?? "javascript"];
  return {
    name,
    runtime,
    memory,
    timeout,
    handler: template.handler,
    zipFile: zipPackage({}, { [template.fileName]: template.code }),
    environment: environment.length ? variablesOf(environment) : undefined,
  };
}

export const toGeneralChanges = (
  values: Partial<z.output<typeof generalConfigurationSchema>>,
): ConfigurationChanges => ({
  Description: values.description,
  MemorySize: values.memory,
  Timeout: values.timeout,
  Runtime: values.runtime as FunctionConfiguration["Runtime"],
  Handler: values.handler,
});

export const toEnvironmentChanges = (
  { entries, kmsKeyArn }: z.output<typeof environmentSchema>,
  current: FunctionConfiguration,
): ConfigurationChanges => ({
  Environment: { Variables: variablesOf(entries) },
  ...(kmsKeyArn === (current.KMSKeyArn ?? "") ? {} : { KMSKeyArn: kmsKeyArn }),
});
