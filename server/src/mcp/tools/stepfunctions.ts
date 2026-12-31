import { ExecutionStatus } from "@aws-sdk/client-sfn";
import { z } from "zod";
import {
  assertRunning,
  buildSteps,
  DEFAULT_EXECUTION_INPUT,
  EXECUTIONS_REMAIN_NOTE,
  EXPRESS_NOT_LISTED,
  isStateMachineMissing,
  rerunInputOf,
  STEPFUNCTIONS_SERVICE_ID,
  startExecutionSchema,
  stateMachineOfExecutionArn,
  stateMachineSchema,
  stepfunctionsRoutes,
  type StepRow,
} from "@localconsole/core/stepfunctions";
import { undefinedWhenMissing } from "@localconsole/core/shared";
import { APP_DATA_WARNING, GET_METHOD, LIST_METHOD, MCP_MAX_TEXT_CHARS } from "../constants.ts";
import {
  jsonInput,
  onlyWith,
  pageShape,
  parseForm,
  required,
  requiredUnlessList,
  nameOf,
} from "../input.ts";
import { isArn, stateMachineNamed } from "../references.ts";
import { ok, page, tooLargeForMcp, truncateText, withHint } from "../result.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  type ToolContext,
  type ToolGroup,
  UPDATES,
} from "../tool.ts";

const STEPS_METHOD = "steps";
const STEP_METHOD = "step";
const EXECUTION_METHODS = [LIST_METHOD, GET_METHOD, STEPS_METHOD, STEP_METHOD] as const;
const EXECUTION_METHODS_BY_ARN: readonly string[] = [GET_METHOD, STEPS_METHOD, STEP_METHOD];
const FROM_EXECUTION_CONFLICT = "Send fromExecution without input or stateMachine.";
const START_TARGET_MISSING = "Enter stateMachine or fromExecution.";

const AWS_SDK_TASKS_NOTE =
  "Floci 2.6.0 runs aws-sdk:* tasks for every DynamoDB action, s3:putObject, sqs:sendMessage, sns:publish and a few others (cloudformation:*, lambda:listEventSourceMappings…); s3:getObject, s3:listObjectsV2, lambda:invoke, secretsmanager:getSecretValue and ssm:getParameter fail with States.TaskFailed: Unsupported resource: call a Lambda function that uses the SDK instead.";

const machineName = nameOf("state machine name").describe(
  "State machine name or ARN, like order-flow.",
);
const executionRef = z.string().trim().min(1).describe("Execution ARN.");

const EXECUTION_ARN_HINT =
  "Send the execution ARN (field execution of stepfunctions_start_execution, or stepfunctions_read_execution method list).";
const EXPRESS_LIST_HINT = `${EXPRESS_NOT_LISTED} Send the execution ARN that stepfunctions_start_execution returned, with method get.`;
const LIST_UNSUPPORTED_ERROR = "StateMachineTypeNotSupported";
const EXECUTION_MISSING_ERROR = "ExecutionDoesNotExist";
// Floci answers this instead of "missing" for a name with a space or a slash
const INVALID_NAME_ERROR = "InvalidArn";

// A name is not an execution: Step Functions answers "does not exist" without saying an ARN is needed
async function executionOf({ stepfunctions }: ToolContext["services"], ref: string) {
  try {
    return await stepfunctions.getExecution(ref);
  } catch (error) {
    if (isArn(ref)) throw error;
    withHint(error, EXECUTION_MISSING_ERROR, EXECUTION_ARN_HINT);
  }
}

const executionStatus = z
  .enum(ExecutionStatus)
  .exclude(["PENDING_REDRIVE"])
  .describe("Only executions with this status.");
const startFields = startExecutionSchema.shape;

const machineUrl = ({ consoleUrl }: ToolContext, name: string) =>
  consoleUrl(stepfunctionsRoutes.stateMachine(name));

const executionUrl = ({ consoleUrl }: ToolContext, arn: string, stepId?: string) =>
  consoleUrl(stepfunctionsRoutes.execution(arn, stepId));

interface StepEntry {
  row: StepRow;
  parentId?: string;
}

const walkSteps = (rows: StepRow[], parentId?: string): StepEntry[] =>
  rows.flatMap((row) => [{ row, parentId }, ...walkSteps(row.children, row.id)]);

const payload = (text: string | undefined, awsTruncated?: boolean) => {
  const { text: value, truncated } = truncateText(text ?? "");

  return {
    value: text === undefined ? undefined : value,
    truncated: truncated || Boolean(awsTruncated),
  };
};

const stepSummary = ({ row, parentId }: StepEntry) => {
  const cause = payload(row.cause);

  return {
    id: row.id,
    ...(parentId && { parentId }),
    name: row.name,
    type: row.type,
    status: row.status,
    startedAt: row.startedAt,
    durationMs: row.durationMs,
    resource: row.resource,
    error: row.error,
    cause: cause.value,
    ...(cause.truncated && { causeTruncated: true }),
  };
};

const readStateMachine = defineTool({
  name: "stepfunctions_read_state_machine",
  description:
    "Reads Step Functions state machines. method list: every one with its type; get: one with its definition (Amazon States Language).",
  inputSchema: z
    .strictObject({
      method: z.enum([LIST_METHOD, GET_METHOD]),
      stateMachine: machineName.optional().describe("State machine name or ARN. Required for get."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("stateMachine")),
  annotations: READ_ONLY,
  handler: async ({ method, stateMachine, limit, nextToken }, context) => {
    const { stepfunctions } = context.services;
    if (method === LIST_METHOD) {
      const { items, ...rest } = page(await stepfunctions.listStateMachines(), limit, nextToken);

      return ok(
        { ...rest, items: items.map(({ name, type }) => ({ name, type })) },
        context.consoleUrl(stepfunctionsRoutes.stateMachines),
      );
    }

    const { name, definition, arn, type, createdAt } = await stateMachineNamed(
      context.services,
      required(stateMachine, "stateMachine"),
    );
    const url = machineUrl(context, name);
    if (definition.length > MCP_MAX_TEXT_CHARS) throw tooLargeForMcp("Definition", url);

    return ok({ name, arn, type, createdAt, definition }, url);
  },
});

const readExecution = defineTool({
  name: "stepfunctions_read_execution",
  description: `Reads Step Functions executions. method list: executions of a state machine (status filters), newest first; get: status, times, input, output, error; steps: its steps, parents before children (parentId links a child to its Map or Parallel row; no payloads); step: input, output and parameters of one row of steps. ${APP_DATA_WARNING}`,
  inputSchema: z
    .strictObject({
      method: z.enum(EXECUTION_METHODS),
      stateMachine: machineName
        .optional()
        .describe("State machine name or ARN. Required for list."),
      status: executionStatus.optional(),
      execution: executionRef
        .optional()
        .describe(
          "Execution ARN, from stepfunctions_start_execution or method list. Required for get, steps and step.",
        ),
      stepId: z
        .string()
        .trim()
        .min(1)
        .optional()
        .describe("id of a row of steps. Required for step."),
      ...pageShape,
    })
    .superRefine((values, context) => {
      const needs = (key: "stateMachine" | "execution" | "stepId") =>
        context.addIssue({
          code: "custom",
          path: [key],
          message: `Enter ${key} for method "${values.method}".`,
        });
      if (values.method === LIST_METHOD && !values.stateMachine) needs("stateMachine");
      if (EXECUTION_METHODS_BY_ARN.includes(values.method) && !values.execution) needs("execution");
      if (values.method === STEP_METHOD && !values.stepId) needs("stepId");
    })
    .superRefine(onlyWith("method", { status: [LIST_METHOD], stepId: [STEP_METHOD] })),
  annotations: READ_ONLY,
  handler: async (
    { method, stateMachine, status, execution: arn, stepId, limit, nextToken },
    context,
  ) => {
    const { stepfunctions } = context.services;
    if (method === LIST_METHOD) {
      const { name, arn: machineArn } = await stateMachineNamed(
        context.services,
        required(stateMachine, "stateMachine"),
      );
      const { items, ...rest } = page(
        await stepfunctions
          .listExecutions(machineArn, status ?? "")
          .catch((error) => withHint(error, LIST_UNSUPPORTED_ERROR, EXPRESS_LIST_HINT)),
        limit,
        nextToken,
      );

      return ok(
        {
          ...rest,
          items: items.map(({ name, executionArn, status, startDate, stopDate }) => ({
            name,
            execution: executionArn,
            status,
            startDate,
            stopDate,
          })),
        },
        machineUrl(context, name),
      );
    }

    const target = required(arn, "execution");
    const url = executionUrl(context, target);
    const execution = await executionOf(context.services, target);

    if (method === GET_METHOD) {
      const input = payload(execution.input);
      const output = payload(execution.output);
      const error = payload(execution.error);
      const cause = payload(execution.cause);

      return ok(
        {
          name: execution.name,
          execution: target,
          stateMachine: stateMachineOfExecutionArn(target),
          status: execution.status,
          startDate: execution.startDate,
          stopDate: execution.stopDate,
          input: input.value,
          inputIncluded: execution.inputDetails?.included !== false,
          output: output.value,
          error: error.value,
          cause: cause.value,
          truncated: input.truncated || output.truncated || error.truncated || cause.truncated,
        },
        url,
      );
    }

    const rows = buildSteps(
      await stepfunctions.getExecutionHistory(target),
      execution.status ?? "",
    );
    if (method === STEPS_METHOD) {
      const { items, ...rest } = page(walkSteps(rows).map(stepSummary), limit, nextToken);

      return ok({ ...rest, items }, url);
    }

    const id = required(stepId, "stepId");
    const step = walkSteps(rows).find((entry) => entry.row.id === id)?.row;
    if (!step) throw new Error(`Step ${id} not found; read the steps again.`);
    if (!step.openable)
      throw new Error(`${step.name} only groups steps: read one with parentId ${id}.`);
    const input = payload(step.input, step.inputTruncated);
    const output = payload(step.output, step.outputTruncated);
    const parameters = payload(step.parameters, step.parametersTruncated);

    return ok(
      {
        id,
        name: step.name,
        type: step.type,
        status: step.status,
        input: input.value,
        inputTruncated: input.truncated,
        output: output.value,
        outputTruncated: output.truncated,
        parameters: parameters.value,
        parametersTruncated: parameters.truncated,
      },
      executionUrl(context, target, id),
    );
  },
});

const putStateMachine = defineTool({
  name: "stepfunctions_put_state_machine",
  description:
    "Creates a state machine, or replaces the definition of an existing one. The type can't change later. Floci doesn't check IAM roles, so there is no role to send.",
  inputSchema: z.strictObject({
    stateMachine: machineName,
    definition: jsonInput
      .pipe(stateMachineSchema.shape.definition)
      .describe("Amazon States Language, as JSON text or an object."),
    type: stateMachineSchema.shape.type
      .optional()
      .describe("STANDARD (default) or EXPRESS, for a new state machine."),
  }),
  annotations: UPDATES,
  handler: async ({ stateMachine, definition, type }, context) => {
    const { stepfunctions } = context.services;
    const existing = isArn(stateMachine)
      ? await stateMachineNamed(context.services, stateMachine)
      : await undefinedWhenMissing(
          () => stepfunctions.getStateMachine(stateMachine),
          (error) => isStateMachineMissing(error) || (error as Error).name === INVALID_NAME_ERROR,
        );

    if ([definition, existing?.definition ?? ""].some((text) => text.length > MCP_MAX_TEXT_CHARS))
      throw tooLargeForMcp(
        "Definition",
        existing
          ? machineUrl(context, existing.name)
          : context.consoleUrl(stepfunctionsRoutes.createStateMachine),
      );

    if (!existing) {
      const form = parseForm(
        stateMachineSchema,
        { name: stateMachine, type: type ?? "STANDARD", definition },
        { name: "stateMachine" },
      );
      const arn = await stepfunctions.createStateMachine(form);

      return ok({ name: form.name, arn, created: true }, machineUrl(context, form.name));
    }

    const { name, arn } = existing;
    if (type && type !== existing.type)
      throw new Error(
        `The type of ${name} is ${existing.type} and can't be changed. Leave type out, or use another name.`,
      );
    await stepfunctions.updateStateMachine(arn, definition);

    return ok({ name, arn, created: false }, machineUrl(context, name));
  },
});

const startExecution = defineTool({
  name: "stepfunctions_start_execution",
  description: `Starts an execution of a state machine and returns its ARN; read it to follow the run. fromExecution (an execution ARN) starts again on that execution's state machine with the same input; send neither input nor stateMachine then. The state machine must exist; create one with stepfunctions_put_state_machine. Floci cuts Wait and Retry at 30 s (FLOCI_SERVICES_STEPFUNCTIONS_MAX_WAIT_SECONDS). ${AWS_SDK_TASKS_NOTE}`,
  inputSchema: z
    .strictObject({
      stateMachine: machineName
        .optional()
        .describe("State machine name or ARN. Required without fromExecution."),
      execution: startFields.name.optional().describe("New execution name. Empty generates an ID."),
      input: startFields.input
        .optional()
        .describe(
          `JSON text of the input, like {"orderId": "42"}. Default ${DEFAULT_EXECUTION_INPUT}.`,
        ),
      fromExecution: executionRef.optional().describe("ARN of an execution whose input to reuse."),
    })
    .superRefine(({ stateMachine, input, fromExecution }, context) => {
      if (fromExecution && (input !== undefined || stateMachine))
        context.addIssue({ code: "custom", message: FROM_EXECUTION_CONFLICT });
      if (!fromExecution && !stateMachine)
        context.addIssue({ code: "custom", message: START_TARGET_MISSING });
    }),
  annotations: CREATES,
  handler: async ({ stateMachine, execution: name = "", input, fromExecution }, context) => {
    const { stepfunctions } = context.services;
    const source = fromExecution ? await executionOf(context.services, fromExecution) : undefined;
    const { name: machine, arn: machineArn } = await stateMachineNamed(
      context.services,
      fromExecution
        ? stateMachineOfExecutionArn(fromExecution)
        : required(stateMachine, "stateMachine"),
    );
    const values = parseForm(
      startExecutionSchema,
      {
        name,
        input: source ? rerunInputOf(source) : (input ?? DEFAULT_EXECUTION_INPUT),
      },
      { name: "execution" },
    );
    const arn = await stepfunctions.startExecution(machineArn, values);

    return ok({ execution: arn, stateMachine: machine }, executionUrl(context, arn));
  },
});

const stopExecution = defineTool({
  name: "stepfunctions_stop_execution",
  description:
    "Stops a running execution (status ABORTED, can't run on). One that is not running is refused.",
  inputSchema: z.strictObject({ execution: executionRef }),
  annotations: DESTROYS,
  handler: async ({ execution: arn }, context) => {
    const { stepfunctions } = context.services;
    assertRunning(await executionOf(context.services, arn));
    await stepfunctions.stopExecution(arn);

    return ok({ execution: arn }, executionUrl(context, arn));
  },
});

const deleteStateMachine = defineTool({
  name: "stepfunctions_delete_state_machine",
  description: `Deletes a state machine. ${EXECUTIONS_REMAIN_NOTE}`,
  inputSchema: z.strictObject({ stateMachine: machineName }),
  annotations: DESTROYS,
  handler: async ({ stateMachine }, context) => {
    const { name, arn } = await stateMachineNamed(context.services, stateMachine);
    await context.services.stepfunctions.deleteStateMachine(arn);

    return ok(
      { deleted: name, note: EXECUTIONS_REMAIN_NOTE },
      context.consoleUrl(stepfunctionsRoutes.stateMachines),
    );
  },
});

export const STEPFUNCTIONS_TOOLS: ToolGroup = {
  id: STEPFUNCTIONS_SERVICE_ID,
  tools: [
    readStateMachine,
    readExecution,
    putStateMachine,
    startExecution,
    stopExecution,
    deleteStateMachine,
  ],
};
