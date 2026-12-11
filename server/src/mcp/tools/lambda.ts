import type { FunctionConfiguration } from "@aws-sdk/client-lambda";
import { z } from "zod";
import {
  ADD_TRIGGER_DEFAULTS,
  asyncInvocationSchema,
  assertEditable,
  canEditInline,
  CREATE_FUNCTION_DEFAULTS,
  createFunctionSchema,
  DEFAULT_BATCH_SIZES,
  DEFAULT_EVENT_TEMPLATE,
  DELETE_WARNINGS,
  editTriggerSchema,
  environmentSchema,
  eventTemplates,
  FUNCTION_TABS,
  type FunctionRef,
  type FunctionTab,
  fromInvokeConfig,
  fromMapping,
  generalConfigurationSchema,
  INLINE_EDIT_UNAVAILABLE,
  INVOCATION_TYPES,
  LAMBDA_SERVICE_ID,
  lambdaRoutes,
  logGroupOf,
  mappingOptionsShape,
  mappingSourceOf,
  NOT_EDITABLE_MESSAGE,
  textFilesOf,
  toCreateFunctionInput,
  toEnvironmentChanges,
  toGeneralChanges,
  triggerSchema,
  withParsedBody,
  zipPackage,
} from "@localconsole/core/lambda";
import { DEFAULT_LOG_RANGE } from "@localconsole/core/logs";
import { enumOfKeys, jsonText } from "@localconsole/core/shared";
import { inBucketQueue } from "../bucketQueue.ts";
import { APP_DATA_WARNING, LIST_METHOD, MAPPING_PREFIX, MCP_MAX_TEXT_CHARS } from "../constants.ts";
import { eventRows, logFilterFields } from "../logEvents.ts";
import {
  pageShape,
  renamedFormInput,
  required,
  requiredUnlessList,
  sentFields,
  toArn,
} from "../input.ts";
import { ok, page, tooLargeForMcp, truncateText } from "../result.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  type ToolContext,
  type ToolGroup,
  UPDATES,
} from "../tool.ts";

const S3_PREFIX = "s3:";
const SNS_PREFIX = "sns:";
const ID_SEPARATOR = ":";
const DELETABLE_PREFIXES = [MAPPING_PREFIX, S3_PREFIX, SNS_PREFIX];
const NOT_DELETABLE_MESSAGE =
  "Only queue, stream, S3 and SNS triggers can be deleted here; the others are set on their source.";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENVIRONMENT_WARNING =
  "Environment values (often keys) enter your context when you read or change them.";
const templateName = enumOfKeys(eventTemplates(""));

export const TRIGGER_NOT_FOUND = (id: string) =>
  `Trigger ${id} not found; read the triggers again.`;

const functionName = z.string().trim().min(1, "Enter a function name.");

const withMappingPrefix = (id: string) => (UUID_PATTERN.test(id) ? `${MAPPING_PREFIX}${id}` : id);
const triggerId = z.string().trim().transform(withMappingPrefix);

const rowsOf = (variables: Record<string, string>) =>
  Object.entries(variables).map(([key, value]) => ({ key, value }));

const environmentObject = z
  .record(z.string(), z.string())
  .transform(rowsOf)
  .pipe(createFunctionSchema.shape.environment)
  .describe('Environment variables as an object, e.g. {"STAGE":"local"}.');

const functionUrl = ({ consoleUrl }: ToolContext, name: string, tab?: FunctionTab) =>
  consoleUrl(lambdaRoutes.function(name, tab));

async function configurationOf(context: ToolContext, name: string) {
  const { Configuration, Code } = await context.services.lambda.getFunction(name);
  return { configuration: Configuration!, codeLocation: Code?.Location ?? "" };
}

async function codePackageOf(context: ToolContext, name: string) {
  const { configuration, codeLocation } = await configurationOf(context, name);
  if (!canEditInline(configuration)) throw new Error(INLINE_EDIT_UNAVAILABLE);
  const files = await context.services.lambda.getCodePackage(codeLocation);
  const textFiles = textFilesOf(files);
  const textFile = (path: string) => {
    if (!(path in files))
      throw new Error(
        `${path} isn't in the package of ${name}; only its files can be read or changed.`,
      );
    if (!(path in textFiles)) throw new Error(`${path} isn't a text file.`);
    return textFiles[path];
  };
  return { files, textFiles, textFile };
}

const functionRefOf = (configuration: FunctionConfiguration): FunctionRef => ({
  name: configuration.FunctionName!,
  arn: configuration.FunctionArn!,
});

const FUNCTION_METHODS = [LIST_METHOD, "get", "code", "triggers", "logs"] as const;

const readFunction = defineTool({
  name: "lambda_read_function",
  description: `Reads Lambda functions. method list: functions; get: configuration and async invocation settings; code: package files (path, bytes, text), or with path one whole text file; triggers: every trigger (id is what lambda_update_trigger and lambda_delete_trigger take); logs: log events in rangeId, newest first, filtered by filterPattern, errorsOnly keeps error lines. ${ENVIRONMENT_WARNING} ${APP_DATA_WARNING}`,
  inputSchema: z
    .object({
      method: z.enum(FUNCTION_METHODS),
      function: z
        .string()
        .trim()
        .optional()
        .describe("Function name. Required unless method is list."),
      path: z.string().optional().describe("File in the package, for method code."),
      rangeId: logFilterFields.rangeId.default(DEFAULT_LOG_RANGE),
      filterPattern: logFilterFields.filterPattern.default(""),
      errorsOnly: logFilterFields.errorsOnly.default(false),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("function")),
  annotations: READ_ONLY,
  handler: async (
    { method, function: name, path, rangeId, filterPattern, errorsOnly, limit, nextToken },
    context,
  ) => {
    const { lambda, lambdaTriggers, logs } = context.services;
    if (method === LIST_METHOD)
      return ok(
        page(await lambda.listFunctions(), limit, nextToken),
        context.consoleUrl(lambdaRoutes.functions),
      );

    const fn = required(name, "function");
    if (method === "code") {
      const url = functionUrl(context, fn, FUNCTION_TABS.code);
      const { files, textFiles, textFile } = await codePackageOf(context, fn);
      if (path === undefined)
        return ok(
          {
            files: Object.entries(files)
              .map(([filePath, bytes]) => ({
                path: filePath,
                bytes: bytes.byteLength,
                text: filePath in textFiles,
              }))
              .sort((left, right) => left.path.localeCompare(right.path)),
          },
          url,
        );
      const text = textFile(path);
      if (text.length > MCP_MAX_TEXT_CHARS) throw tooLargeForMcp(path, url);
      return ok({ path, text }, url);
    }

    const { configuration } = await configurationOf(context, fn);
    if (method === "get")
      return ok(
        { configuration, asyncInvocation: await lambda.getAsyncInvocation(fn) },
        functionUrl(context, fn, FUNCTION_TABS.configuration),
      );

    if (method === "triggers")
      return ok(
        { triggers: await lambdaTriggers.listTriggers(functionRefOf(configuration)) },
        functionUrl(context, fn, FUNCTION_TABS.triggers),
      );

    const events = await logs.listLogEvents({
      logGroupName: logGroupOf(configuration),
      rangeId,
      filterPattern,
    });
    return ok(
      page(eventRows(events, errorsOnly), limit, nextToken),
      functionUrl(context, fn, FUNCTION_TABS.monitor),
    );
  },
});

const { environment: _noVariables, ...createDefaults } = CREATE_FUNCTION_DEFAULTS;

const createFunction = defineTool({
  name: "lambda_create_function",
  description:
    "Creates a Lambda function with Hello world code. Node.js and Python only, so lambda_read_function and lambda_deploy_code can edit the code.",
  inputSchema: renamedFormInput(
    createFunctionSchema.omit({ environment: true }).strict(),
    createDefaults,
    {
      environment: environmentObject.prefault({}),
    },
    { name: { to: "function", describe: "Name of the new function." } },
  ),
  annotations: CREATES,
  handler: async (values, context) => {
    const input = toCreateFunctionInput(values);
    await context.services.lambda.createFunction(input);
    return ok(
      { function: input.name, runtime: input.runtime, handler: input.handler },
      functionUrl(context, input.name),
    );
  },
});

const updateFunction = defineTool({
  name: "lambda_update_function",
  description: `Changes the configuration of a Lambda function. general: description, memory (MB), timeout (s), runtime, handler; fields not sent keep their value. environment replaces every variable (send all). ${ENVIRONMENT_WARNING} kmsKeyArn: key that encrypts them ("" = AWS managed key). asyncInvocation: retryAttempts, maxEventAge and onSuccess / onFailure destinations; null removes them. Send at least one.`,
  inputSchema: z
    .strictObject({
      function: functionName,
      general: z
        .strictObject(generalConfigurationSchema.shape)
        .partial()
        .optional()
        .describe("handler is file.function, e.g. index.handler."),
      environment: environmentObject.optional(),
      kmsKeyArn: environmentSchema.shape.kmsKeyArn.optional(),
      asyncInvocation: z
        .strictObject({
          ...asyncInvocationSchema.shape,
          onSuccessArn:
            asyncInvocationSchema.shape.onSuccessArn.describe("ARN of the destination."),
          onFailureArn:
            asyncInvocationSchema.shape.onFailureArn.describe("ARN of the destination."),
        })
        .partial()
        .nullable()
        .optional(),
    })
    .refine(
      ({ general, environment, kmsKeyArn, asyncInvocation }) =>
        [general, environment, kmsKeyArn, asyncInvocation].some((value) => value !== undefined),
      "Send general, environment, kmsKeyArn or asyncInvocation.",
    ),
  annotations: DESTROYS,
  handler: async (
    { function: name, general, environment, kmsKeyArn, asyncInvocation },
    context,
  ) => {
    const { lambda } = context.services;
    const { configuration } = await configurationOf(context, name);

    const changes = {
      ...(general && toGeneralChanges(general)),
      ...((environment !== undefined || kmsKeyArn !== undefined) &&
        toEnvironmentChanges(
          environmentSchema.parse({
            entries: environment ?? rowsOf(configuration.Environment?.Variables ?? {}),
            kmsKeyArn: kmsKeyArn ?? configuration.KMSKeyArn ?? "",
          }),
          configuration,
        )),
    };
    if (Object.keys(changes).length) await lambda.updateConfiguration(name, changes);

    if (asyncInvocation !== undefined) {
      const current = await lambda.getAsyncInvocation(name);
      if (asyncInvocation) {
        const values = asyncInvocationSchema.parse({
          ...fromInvokeConfig(current ?? undefined),
          ...asyncInvocation,
        });
        await lambda.putAsyncInvocation(name, values);
      } else if (current) await lambda.removeAsyncInvocation(name);
    }

    return ok(
      {
        configuration: (await configurationOf(context, name)).configuration,
        asyncInvocation: await lambda.getAsyncInvocation(name),
      },
      functionUrl(context, name, FUNCTION_TABS.configuration),
    );
  },
});

const deployCode = defineTool({
  name: "lambda_deploy_code",
  description: `Changes text files of a function's package and deploys it. files maps a path from lambda_read_function method code to its whole new content; only existing text files, each up to ${MCP_MAX_TEXT_CHARS} characters. ${INLINE_EDIT_UNAVAILABLE}`,
  inputSchema: z.strictObject({
    function: functionName,
    files: z
      .record(z.string(), z.string())
      .refine((files) => Object.keys(files).length > 0, "Send at least one file.")
      .describe('Path → whole new content, e.g. {"index.mjs":"export const handler = …"}'),
  }),
  annotations: DESTROYS,
  handler: async ({ function: name, files: edits }, context) => {
    const url = functionUrl(context, name, FUNCTION_TABS.code);
    const { files, textFile } = await codePackageOf(context, name);
    for (const [path, text] of Object.entries(edits)) {
      textFile(path);
      if (text.length > MCP_MAX_TEXT_CHARS) throw tooLargeForMcp(path, url);
    }

    const { CodeSha256 } = await context.services.lambda.deployCode(name, zipPackage(files, edits));
    return ok({ function: name, deployed: Object.keys(edits), codeSha256: CodeSha256 }, url);
  },
});

const invokeFunction = defineTool({
  name: "lambda_invoke_function",
  description: `Invokes a Lambda function. Send payload (JSON text) or template (a sample event), not both; neither = the "${DEFAULT_EVENT_TEMPLATE}" template. sync returns status, response and logs; async only queues the event (logs: lambda_read_function method logs). The code may change data. The first invocation downloads the runtime image (~440 MB) and can take minutes. ${APP_DATA_WARNING}`,
  inputSchema: z
    .strictObject({
      function: functionName,
      payload: jsonText.optional().describe('Event as JSON text, e.g. {"key":"value"}.'),
      template: templateName.optional().describe("Sample event."),
      invocationType: enumOfKeys(INVOCATION_TYPES).default("sync"),
    })
    .refine(
      ({ payload, template }) => payload === undefined || template === undefined,
      "Send payload or template, not both.",
    ),
  annotations: CREATES,
  handler: async ({ function: name, payload, template, invocationType }, context) => {
    const event =
      payload ??
      JSON.stringify(eventTemplates(context.services.region)[template ?? DEFAULT_EVENT_TEMPLATE]);
    const result = await context.services.lambda.invoke({
      functionName: name,
      payload: event,
      invocationType: INVOCATION_TYPES[invocationType],
    });
    if (result.status === "accepted")
      return ok(result, functionUrl(context, name, FUNCTION_TABS.monitor));

    const logs = truncateText(result.logs ?? "");
    const response = truncateText(result.response ?? "");
    const parsedBody = response.truncated ? undefined : withParsedBody(response.text);
    return ok(
      {
        ...result,
        response: response.text,
        logs: logs.text,
        ...((logs.truncated || response.truncated) && { truncated: true }),
        ...(parsedBody !== undefined && { parsedBody }),
      },
      functionUrl(context, name, FUNCTION_TABS.test),
    );
  },
});

const { batchSize: _sqsBatchSize, ...triggerDefaults } = ADD_TRIGGER_DEFAULTS;
const onFailureArn = mappingOptionsShape.onFailureArn.describe(
  "SQS queue or SNS topic ARN for failing records (streams only).",
);
const triggerFields = {
  ...triggerSchema.shape,
  queueArn: triggerSchema.shape.queueArn.describe("Name or ARN of the SQS queue, for source sqs."),
  table: triggerSchema.shape.table.describe(
    "DynamoDB table with its stream on, for source dynamodb.",
  ),
  stream: triggerSchema.shape.stream.describe(
    "ARN of the Kinesis data stream, for source kinesis.",
  ),
  onFailureArn,
};

const addTrigger = defineTool({
  name: "lambda_add_trigger",
  description: `Makes a Lambda function run on events from S3, SQS, a DynamoDB stream or a Kinesis stream. source s3 uses bucket, events, prefix, suffix; sqs uses queue (name or ARN); dynamodb uses table (stream on); kinesis uses stream. batchSize defaults to ${DEFAULT_BATCH_SIZES.sqs} (sqs) and ${DEFAULT_BATCH_SIZES.kinesis} (streams). A source triggers a function once.`,
  inputSchema: renamedFormInput(
    z.strictObject(triggerFields),
    triggerDefaults,
    {
      function: functionName,
      batchSize: triggerSchema.shape.batchSize.optional(),
    },
    { queueArn: { to: "queue" } },
  ),
  annotations: CREATES,
  handler: async ({ function: name, ...input }, context) => {
    const { lambdaTriggers } = context.services;
    const values = triggerSchema.parse({
      ...input,
      queueArn: input.queueArn && (await toArn(context.services, "sqs", input.queueArn)),
      batchSize:
        input.batchSize ??
        String(DEFAULT_BATCH_SIZES[input.source] ?? ADD_TRIGGER_DEFAULTS.batchSize),
    });
    const fn = functionRefOf((await configurationOf(context, name)).configuration);
    const added =
      values.source === "s3"
        ? await inBucketQueue(values.bucket, () => lambdaTriggers.addTrigger(fn, values))
        : await lambdaTriggers.addTrigger(fn, values);
    const uuid = typeof added === "object" ? added.UUID : undefined;

    return ok(
      { source: values.source, ...(uuid && { id: `${MAPPING_PREFIX}${uuid}` }) },
      functionUrl(context, name, FUNCTION_TABS.triggers),
    );
  },
});

async function mappingOf(context: ToolContext, name: string, id: string) {
  const uuid = id.slice(MAPPING_PREFIX.length);
  const mappings = await context.services.lambda.listMappings({ functionName: name });
  const mapping = mappings.find((candidate) => candidate.UUID === uuid);
  if (!mapping) throw new Error(TRIGGER_NOT_FOUND(id));
  return mapping;
}

const updateTrigger = defineTool({
  name: "lambda_update_trigger",
  description:
    "Changes a queue or stream trigger. id: lambda_read_function method triggers (mapping:<UUID> or bare UUID). Fields not sent keep their value; filterPatterns replaces all. enabled false pauses it.",
  inputSchema: z
    .strictObject({
      function: functionName,
      id: triggerId
        .refine((id) => id.startsWith(MAPPING_PREFIX), NOT_EDITABLE_MESSAGE)
        .describe("Trigger id, mapping:<UUID> or the bare UUID."),
      batchSize: triggerSchema.shape.batchSize.optional(),
      ...z.object(mappingOptionsShape).partial().shape,
      onFailureArn: onFailureArn.optional(),
      enabled: z.boolean().optional(),
    })
    .refine(
      ({ function: _name, id: _id, ...changes }) =>
        Object.values(changes).some((value) => value !== undefined),
      "Send at least one setting to change.",
    ),
  annotations: UPDATES,
  handler: async ({ function: name, id, enabled, ...changes }, context) => {
    const { lambda } = context.services;
    const mapping = await mappingOf(context, name, id);
    const uuid = id.slice(MAPPING_PREFIX.length);
    const source = mappingSourceOf(mapping.EventSourceArn ?? "").source;
    assertEditable(source);

    const sent = sentFields(changes);
    if (Object.keys(sent).length) {
      const values = editTriggerSchema(source).parse({
        batchSize: String(mapping.BatchSize),
        ...fromMapping(mapping),
        ...sent,
      });
      const { batchSize, ...options } = values;
      await lambda.editMapping({ uuid, source, batchSize, options });
    }
    if (enabled !== undefined) await lambda.setMappingEnabled({ uuid, enabled });

    return ok(
      await mappingOf(context, name, id),
      functionUrl(context, name, FUNCTION_TABS.triggers),
    );
  },
});

const deleteTrigger = defineTool({
  name: "lambda_delete_trigger",
  description:
    "Deletes a queue or stream trigger (mapping:<UUID>), an S3 event notification (s3:…) or an SNS subscription (sns:…). id: lambda_read_function method triggers, must belong to function; a bare UUID means mapping:<UUID>. An id from sqs_read_queue also works after its function was deleted: send that function's old name.",
  inputSchema: z.strictObject({
    function: functionName,
    id: triggerId
      .refine(
        (id) => DELETABLE_PREFIXES.some((prefix) => id.startsWith(prefix)),
        NOT_DELETABLE_MESSAGE,
      )
      .describe("From lambda_read_function method triggers."),
  }),
  annotations: DESTROYS,
  handler: async ({ function: name, id }, context) => {
    const { lambda, lambdaTriggers } = context.services;
    const url = functionUrl(context, name, FUNCTION_TABS.triggers);
    if (id.startsWith(MAPPING_PREFIX)) {
      await mappingOf(context, name, id);
      await lambda.deleteMapping(id.slice(MAPPING_PREFIX.length));
      return ok({ deleted: id }, url);
    }

    const remove = async () => {
      const { configuration } = await configurationOf(context, name);
      const rows = await lambdaTriggers.listTriggers(functionRefOf(configuration));
      const row = rows.find((candidate) => candidate.id === id);
      if (!row) throw new Error(TRIGGER_NOT_FOUND(id));
      await lambdaTriggers.deleteTrigger(row);
    };
    if (id.startsWith(S3_PREFIX)) await inBucketQueue(id.split(ID_SEPARATOR)[1], remove);
    else await remove();
    return ok({ deleted: id }, url);
  },
});

const deleteFunction = defineTool({
  name: "lambda_delete_function",
  description:
    "Deletes Lambda functions. deleteLogGroups (default true) also deletes their log groups; deleteTriggers (default true) also deletes their queue and stream triggers, which Floci otherwise keeps and re-runs for a new function of the same name. warnings lists Cognito user pools and secret rotations that still call them, only after deleting: check lambda_read_function method triggers first.",
  inputSchema: z.strictObject({
    functions: z.array(functionName).min(1),
    deleteLogGroups: z.boolean().default(true),
    deleteTriggers: z.boolean().default(true),
  }),
  annotations: DESTROYS,
  handler: async ({ functions: names, deleteLogGroups, deleteTriggers }, context) => {
    const { lambda, cognito } = context.services;
    const configurations = await Promise.all(
      names.map(async (name) => (await configurationOf(context, name)).configuration),
    );
    const functions = configurations.map((configuration) => ({
      ...functionRefOf(configuration),
      logGroup: logGroupOf(configuration),
    }));
    const [cognitoUses, rotationUses] = await Promise.all([
      cognito.listTriggerUses(functions),
      lambda.listRotationUses(functions),
    ]);
    const warnings = [
      ...(cognitoUses.length ? [DELETE_WARNINGS.cognito(cognitoUses)] : []),
      ...(rotationUses.length ? [DELETE_WARNINGS.rotation(rotationUses)] : []),
    ];
    if (!deleteTriggers && (await lambda.listFunctionsWithTriggers(names)).length)
      warnings.push(DELETE_WARNINGS.triggersKept);

    const { count, failures } = await lambda.deleteFunctions({
      functions,
      deleteLogGroups,
      deleteTriggers,
    });
    if (failures.length) throw new Error(failures.join("\n"));
    return ok(
      { count, ...(warnings.length && { warnings }) },
      context.consoleUrl(lambdaRoutes.functions),
    );
  },
});

export const LAMBDA_TOOLS: ToolGroup = {
  id: LAMBDA_SERVICE_ID,
  tools: [
    readFunction,
    createFunction,
    updateFunction,
    deployCode,
    invokeFunction,
    addTrigger,
    updateTrigger,
    deleteTrigger,
    deleteFunction,
  ],
};
