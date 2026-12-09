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
  type EventTemplateName,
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
  type MappingSource,
  NOT_EDITABLE_MESSAGE,
  textFilesOf,
  toCreateFunctionInput,
  toEnvironmentChanges,
  toGeneralChanges,
  triggerSchema,
  withParsedBody,
  zipPackage,
} from "@localconsole/core/lambda";
import { DEFAULT_LOG_RANGE, isErrorLine, LOG_RANGES } from "@localconsole/core/logs";
import { enumOfKeys, jsonText } from "@localconsole/core/shared";
import { inBucketQueue } from "../bucketQueue.ts";
import { APP_DATA_WARNING, LIST_METHOD, MCP_MAX_TEXT_CHARS } from "../constants.ts";
import { formInput, pageShape, requiredUnlessList } from "../input.ts";
import { ok, page, truncateText } from "../result.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  type ToolContext,
  type ToolGroup,
  UPDATES,
} from "../tool.ts";

const MAPPING_PREFIX = "mapping:";
const S3_PREFIX = "s3:";
const SNS_PREFIX = "sns:";
const ID_SEPARATOR = ":";
const DELETABLE_PREFIXES = [MAPPING_PREFIX, S3_PREFIX, SNS_PREFIX];
const NOT_DELETABLE_MESSAGE =
  "Only queue, stream, S3 and SNS triggers can be deleted here; the others are set on their source.";
const TEMPLATE_NAMES = Object.keys(eventTemplates("")) as [
  EventTemplateName,
  ...EventTemplateName[],
];

export const TRIGGER_NOT_FOUND = (id: string) =>
  `Trigger ${id} not found; read the triggers again.`;

const tooLarge = (path: string, consoleUrl: string) =>
  new Error(`${path} is too large for MCP, use the console: ${consoleUrl}`);

const functionName = z.string().trim().min(1, "Enter a function name.").describe("Function name.");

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

// -- lambda_read_function --

const FUNCTION_METHODS = [LIST_METHOD, "get", "code", "triggers", "logs"] as const;
const LOG_RANGE_IDS = LOG_RANGES.map((range) => range.id) as [
  (typeof LOG_RANGES)[number]["id"],
  ...(typeof LOG_RANGES)[number]["id"][],
];

const readFunction = defineTool({
  name: "lambda_read_function",
  description: `Reads Lambda functions. method list: every function; get: configuration and async invocation settings; code: files of the package (path, bytes, text), or with path the whole content of one text file; triggers: every trigger of the function, like the Triggers tab (id is what lambda_update_trigger and lambda_delete_trigger take); logs: log events of the function in rangeId, newest first, filtered by filterPattern, errorsOnly keeps error lines. ${APP_DATA_WARNING}`,
  inputSchema: z
    .object({
      method: z.enum(FUNCTION_METHODS),
      name: z.string().trim().optional().describe("Function name. Required unless method is list."),
      path: z.string().optional().describe("File in the package, for method code."),
      rangeId: z.enum(LOG_RANGE_IDS).default(DEFAULT_LOG_RANGE).describe("Time range of logs."),
      filterPattern: z
        .string()
        .default("")
        .describe(
          'CloudWatch Logs filter pattern, e.g. ERROR. Quote terms with - or spaces: "order-42".',
        ),
      errorsOnly: z.boolean().default(false).describe("Keep only error lines."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("name")),
  annotations: READ_ONLY,
  handler: async (
    { method, name, path, rangeId, filterPattern, errorsOnly, limit, nextToken },
    context,
  ) => {
    const { lambda, lambdaTriggers, logs } = context.services;
    if (method === LIST_METHOD)
      return ok(
        page(await lambda.listFunctions(), limit, nextToken),
        context.consoleUrl(lambdaRoutes.functions),
      );

    const fn = name!;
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
      if (text.length > MCP_MAX_TEXT_CHARS) throw tooLarge(path, url);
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
    const rows = (errorsOnly ? events.filter((event) => isErrorLine(event.message)) : events).map(
      ({ timestamp, logStreamName, message = "" }) => {
        const { text, truncated } = truncateText(message);
        return { timestamp, logStreamName, message: text, ...(truncated && { truncated }) };
      },
    );
    return ok(page(rows, limit, nextToken), functionUrl(context, fn, FUNCTION_TABS.monitor));
  },
});

// -- lambda_create_function --

const { environment: _noVariables, ...createDefaults } = CREATE_FUNCTION_DEFAULTS;

const createFunction = defineTool({
  name: "lambda_create_function",
  description:
    "Creates a Lambda function with Hello world code, like Create function in the console. Node.js and Python runtimes only, so the code can be read and changed with lambda_read_function and lambda_deploy_code.",
  inputSchema: formInput(
    createFunctionSchema.omit({ environment: true }).strict(),
    createDefaults,
    {
      environment: environmentObject.prefault({}),
    },
  ),
  annotations: CREATES,
  handler: async (values, context) => {
    const input = toCreateFunctionInput(values);
    await context.services.lambda.createFunction(input);
    return ok(
      { name: input.name, runtime: input.runtime, handler: input.handler },
      functionUrl(context, input.name),
    );
  },
});

// -- lambda_update_function --

const generalFormOf = (
  configuration: FunctionConfiguration,
): z.input<typeof generalConfigurationSchema> => ({
  description: configuration.Description ?? "",
  memory: String(configuration.MemorySize ?? CREATE_FUNCTION_DEFAULTS.memory),
  timeout: String(configuration.Timeout ?? CREATE_FUNCTION_DEFAULTS.timeout),
  runtime: configuration.Runtime ?? "",
  handler: configuration.Handler ?? "",
});

const updateFunction = defineTool({
  name: "lambda_update_function",
  description:
    'Changes the configuration of a Lambda function, like the Configuration tab in the console. general changes description, memory (MB), timeout (seconds), runtime and handler; fields not sent keep their value. environment replaces every environment variable (send all of them). kmsKeyArn changes the key that encrypts them ("" = the AWS managed key). asyncInvocation changes retryAttempts, maxEventAge and the onSuccess / onFailure destinations of async invocations; null removes the settings. Send at least one of them.',
  inputSchema: z
    .strictObject({
      name: functionName,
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
  annotations: UPDATES,
  handler: async ({ name, general, environment, kmsKeyArn, asyncInvocation }, context) => {
    const { lambda } = context.services;
    const { configuration } = await configurationOf(context, name);

    const changes = {
      ...(general &&
        toGeneralChanges(
          generalConfigurationSchema.parse({ ...generalFormOf(configuration), ...general }),
        )),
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

// -- lambda_deploy_code --

const deployCode = defineTool({
  name: "lambda_deploy_code",
  description: `Changes text files of a Lambda function's package and deploys it, like editing in the Code tab and pressing Deploy. files maps a path from lambda_read_function method code to its whole new content; other files stay as they are. Only text files already in the package can be changed, each up to ${MCP_MAX_TEXT_CHARS} characters. ${INLINE_EDIT_UNAVAILABLE}`,
  inputSchema: z.strictObject({
    name: functionName,
    files: z
      .record(z.string(), z.string())
      .refine((files) => Object.keys(files).length > 0, "Send at least one file.")
      .describe('Path → whole new content, e.g. {"index.mjs":"export const handler = …"}'),
  }),
  annotations: DESTROYS,
  handler: async ({ name, files: edits }, context) => {
    const url = functionUrl(context, name, FUNCTION_TABS.code);
    const { files, textFile } = await codePackageOf(context, name);
    for (const [path, text] of Object.entries(edits)) {
      textFile(path);
      if (text.length > MCP_MAX_TEXT_CHARS) throw tooLarge(path, url);
    }

    const { CodeSha256 } = await context.services.lambda.deployCode(name, zipPackage(files, edits));
    return ok({ name, deployed: Object.keys(edits), codeSha256: CodeSha256 }, url);
  },
});

// -- lambda_invoke_function --

const invokeFunction = defineTool({
  name: "lambda_invoke_function",
  description: `Invokes a Lambda function, like the Test tab in the console. Send payload (JSON text) or template (a sample event), not both; neither = the "${DEFAULT_EVENT_TEMPLATE}" template. invocationType sync waits and returns status, response and logs; async only queues the event (read the logs with lambda_read_function method logs). The function's code may change data. The first invocation on a machine downloads the runtime image (~440 MB) and can take minutes. ${APP_DATA_WARNING}`,
  inputSchema: z
    .strictObject({
      name: functionName,
      payload: jsonText.optional().describe('Event as JSON text, e.g. {"key":"value"}.'),
      template: z
        .enum(TEMPLATE_NAMES)
        .optional()
        .describe(`Sample event: ${TEMPLATE_NAMES.join(", ")}.`),
      invocationType: enumOfKeys(INVOCATION_TYPES).default("sync"),
    })
    .refine(
      ({ payload, template }) => payload === undefined || template === undefined,
      "Send payload or template, not both.",
    ),
  annotations: CREATES,
  handler: async ({ name, payload, template, invocationType }, context) => {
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
    const parsedBody = withParsedBody(result.response ?? "");
    return ok(
      {
        ...result,
        logs: logs.text,
        ...(logs.truncated && { truncated: true }),
        ...(parsedBody !== undefined && { parsedBody }),
      },
      functionUrl(context, name, FUNCTION_TABS.test),
    );
  },
});

// -- lambda_add_trigger --

const { batchSize: _sqsBatchSize, ...triggerDefaults } = ADD_TRIGGER_DEFAULTS;
const onFailureArn = mappingOptionsShape.onFailureArn.describe(
  "ARN of the SQS queue or SNS topic that gets records that keep failing (streams only).",
);
const triggerFields = {
  ...triggerSchema.shape,
  queueArn: triggerSchema.shape.queueArn.describe("ARN of the SQS queue, for source sqs."),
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
  description:
    'Makes a Lambda function run on events from S3, SQS, a DynamoDB stream or a Kinesis stream, like Add trigger in the console. source s3 uses bucket, events, prefix and suffix; sqs uses queueArn; dynamodb uses table (its stream must be on); kinesis uses stream. batchSize defaults to 10 for sqs and 100 for streams. A source can trigger a function only once. Example: {"functionName":"process-order","source":"sqs","queueArn":"arn:aws:sqs:us-east-1:000000000000:orders"}',
  inputSchema: formInput(z.strictObject(triggerFields), triggerDefaults, {
    functionName,
    batchSize: triggerSchema.shape.batchSize.optional().describe("Records per invocation."),
  }),
  annotations: CREATES,
  handler: async ({ functionName: name, ...input }, context) => {
    const { lambdaTriggers } = context.services;
    const values = triggerSchema.parse({
      ...input,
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

// -- lambda_update_trigger --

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
    "Changes a queue or stream trigger of a Lambda function, like Edit and Enable / Disable on the Triggers tab. id comes from lambda_read_function method triggers (mapping:<UUID>). Fields not sent keep their value; filterPatterns replaces every pattern. enabled false pauses the trigger.",
  inputSchema: z
    .strictObject({
      functionName,
      id: z
        .string()
        .refine((id) => id.startsWith(MAPPING_PREFIX), NOT_EDITABLE_MESSAGE)
        .describe("Trigger id, mapping:<UUID>."),
      batchSize: triggerSchema.shape.batchSize.optional().describe("Records per invocation."),
      ...z.object(mappingOptionsShape).partial().shape,
      onFailureArn: onFailureArn.optional(),
      enabled: z.boolean().optional(),
    })
    .refine(
      ({ functionName: _name, id: _id, ...changes }) =>
        Object.values(changes).some((value) => value !== undefined),
      "Send at least one setting to change.",
    ),
  annotations: UPDATES,
  handler: async ({ functionName: name, id, enabled, ...changes }, context) => {
    const { lambda } = context.services;
    const mapping = await mappingOf(context, name, id);
    const uuid = mapping.UUID!;
    const source = mappingSourceOf(mapping.EventSourceArn ?? "").source;
    assertEditable(source);

    const sent = Object.fromEntries(
      Object.entries(changes).filter(([, value]) => value !== undefined),
    );
    if (Object.keys(sent).length) {
      const values = editTriggerSchema(source as MappingSource).parse({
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

// -- lambda_delete_trigger --

const deleteTrigger = defineTool({
  name: "lambda_delete_trigger",
  description:
    "Deletes a trigger of a Lambda function, like Delete on the Triggers tab: a queue or stream trigger (mapping:<UUID>), an S3 event notification (s3:…) or an SNS subscription (sns:…). id comes from lambda_read_function method triggers. A mapping:<UUID> from sqs_read_queue also works when its function was deleted.",
  inputSchema: z.strictObject({
    functionName,
    id: z
      .string()
      .refine(
        (id) => DELETABLE_PREFIXES.some((prefix) => id.startsWith(prefix)),
        NOT_DELETABLE_MESSAGE,
      )
      .describe("Trigger id from lambda_read_function method triggers."),
  }),
  annotations: DESTROYS,
  handler: async ({ functionName: name, id }, context) => {
    const { lambda, lambdaTriggers } = context.services;
    const url = functionUrl(context, name, FUNCTION_TABS.triggers);
    if (id.startsWith(MAPPING_PREFIX)) {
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

// -- lambda_delete_function --

const deleteFunction = defineTool({
  name: "lambda_delete_function",
  description:
    "Deletes Lambda functions, like Delete in the console. deleteLogGroups (default true) also deletes their log groups; deleteTriggers (default true) also deletes their queue and stream triggers, which Floci keeps otherwise and runs again for a new function with the same name. warnings lists Cognito user pools and secret rotations that still call them.",
  inputSchema: z.strictObject({
    names: z.array(functionName).min(1),
    deleteLogGroups: z.boolean().default(true),
    deleteTriggers: z.boolean().default(true),
  }),
  annotations: DESTROYS,
  handler: async ({ names, deleteLogGroups, deleteTriggers }, context) => {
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
