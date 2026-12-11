import { ExecutionStatus } from "@aws-sdk/client-sfn";
import { z } from "zod";
import {
  assertRunning,
  buildSteps,
  DEFAULT_EXECUTION_INPUT,
  rerunInputOf,
  STEPFUNCTIONS_SERVICE_ID,
  startExecutionSchema,
  stateMachineArn,
  stateMachineOfExecutionArn,
  stepfunctionsRoutes,
  type StepRow,
} from "@localconsole/core/stepfunctions";
import { APP_DATA_WARNING, LIST_METHOD, MCP_MAX_TEXT_CHARS } from "../constants.ts";
import { pageShape, required, requiredUnlessList } from "../input.ts";
import { ok, page, tooLargeForMcp, truncateText } from "../result.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  type ToolContext,
  type ToolGroup,
} from "../tool.ts";

const GET_METHOD = "get";
const STEPS_METHOD = "steps";
const STEP_METHOD = "step";
const EXECUTION_METHODS = [LIST_METHOD, GET_METHOD, STEPS_METHOD, STEP_METHOD] as const;
const EXECUTION_METHODS_BY_ARN: readonly string[] = [GET_METHOD, STEPS_METHOD, STEP_METHOD];
const FROM_EXECUTION_CONFLICT = "Send fromExecution without input or stateMachine.";
const START_TARGET_MISSING = "Enter stateMachine or fromExecution.";

const AWS_SDK_TASKS_NOTE =
  "Floci 2.6.0 runs aws-sdk:* tasks for every DynamoDB action, s3:putObject, sqs:sendMessage, sns:publish and a few others (ec2:describeRegions, cloudformation:*, lambda:listEventSourceMappings, secretsmanager:describeSecret…); s3:getObject, s3:listObjectsV2, lambda:invoke, secretsmanager:getSecretValue and ssm:getParameter fail with States.TaskFailed: Unsupported resource, so have the task call a Lambda function that uses the SDK instead.";

const machineName = z
  .string()
  .trim()
  .min(1, "Enter a state machine name.")
  .describe("State machine name, like order-flow.");
const executionArn = z
  .string()
  .trim()
  .min(1)
  .describe("Execution ARN, from the list method or the start result.");
const executionStatus = z
  .enum(ExecutionStatus)
  .describe("Only executions with this status. Empty returns every status.");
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
    "Reads Step Functions state machines. method list: every state machine with its type; get: one state machine with its definition (Amazon States Language) as is.",
  inputSchema: z
    .object({
      method: z.enum([LIST_METHOD, GET_METHOD]),
      stateMachine: machineName.optional().describe("State machine name. Required for get."),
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

    const name = required(stateMachine, "stateMachine");
    const url = machineUrl(context, name);
    const { definition, arn, type, createdAt } = await stepfunctions.getStateMachine(name);
    if (definition.length > MCP_MAX_TEXT_CHARS) throw tooLargeForMcp("Definition", url);

    return ok({ name, arn, type, createdAt, definition }, url);
  },
});

const readExecution = defineTool({
  name: "stepfunctions_read_execution",
  description: `Reads Step Functions executions. method list: the executions of a state machine (status filters), newest first; get: one execution with status, times, input, output and error; steps: its steps in the order the console shows them (parents before children, parentId links a child to its Map or Parallel row; no payloads); step: the input, output and parameters of one row of steps. ${AWS_SDK_TASKS_NOTE} ${APP_DATA_WARNING}`,
  inputSchema: z
    .object({
      method: z.enum(EXECUTION_METHODS),
      stateMachine: machineName.optional().describe("State machine name. Required for list."),
      status: executionStatus.optional(),
      executionArn: executionArn.optional().describe("Required for get, steps and step."),
      stepId: z
        .string()
        .trim()
        .min(1)
        .optional()
        .describe("id of a row of steps. Required for step."),
      ...pageShape,
    })
    .superRefine((values, context) => {
      const needs = (key: "stateMachine" | "executionArn" | "stepId") =>
        context.addIssue({
          code: "custom",
          path: [key],
          message: `Enter ${key} for method "${values.method}".`,
        });
      if (values.method === LIST_METHOD && !values.stateMachine) needs("stateMachine");
      if (EXECUTION_METHODS_BY_ARN.includes(values.method) && !values.executionArn)
        needs("executionArn");
      if (values.method === STEP_METHOD && !values.stepId) needs("stepId");
    }),
  annotations: READ_ONLY,
  handler: async (
    { method, stateMachine, status, executionArn: arn, stepId, limit, nextToken },
    context,
  ) => {
    const { stepfunctions, region } = context.services;
    if (method === LIST_METHOD) {
      const name = required(stateMachine, "stateMachine");
      const { items, ...rest } = page(
        await stepfunctions.listExecutions(stateMachineArn(region, name), status ?? ""),
        limit,
        nextToken,
      );

      return ok(
        {
          ...rest,
          items: items.map(({ name, executionArn, status, startDate, stopDate }) => ({
            name,
            executionArn,
            status,
            startDate,
            stopDate,
          })),
        },
        machineUrl(context, name),
      );
    }

    const target = required(arn, "executionArn");
    const url = executionUrl(context, target);
    const execution = await stepfunctions.getExecution(target);

    if (method === GET_METHOD) {
      if ((execution.input?.length ?? 0) > MCP_MAX_TEXT_CHARS) throw tooLargeForMcp("Input", url);
      const output = payload(execution.output);
      const error = payload(execution.error);
      const cause = payload(execution.cause);

      return ok(
        {
          name: execution.name,
          executionArn: target,
          stateMachine: stateMachineOfExecutionArn(target),
          status: execution.status,
          startDate: execution.startDate,
          stopDate: execution.stopDate,
          input: execution.input,
          inputIncluded: execution.inputDetails?.included !== false,
          output: output.value,
          error: error.value,
          cause: cause.value,
          truncated: output.truncated || error.truncated || cause.truncated,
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
    if (!step?.openable) throw new Error(`Step ${id} not found; read the steps again.`);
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

const startExecution = defineTool({
  name: "stepfunctions_start_execution",
  description: `Starts an execution of a state machine, like Start execution in the console, and returns its ARN; read it to follow the run. With fromExecution (an execution ARN) it starts again on that execution's state machine with the same input, like New execution with same input; send neither input nor stateMachine then. Floci cuts Wait and Retry at 30 s by default (FLOCI_SERVICES_STEPFUNCTIONS_MAX_WAIT_SECONDS). ${AWS_SDK_TASKS_NOTE} Example: {"stateMachine":"order-flow","input":"{\\"orderId\\":\\"42\\"}"}`,
  inputSchema: z
    .object({
      stateMachine: machineName
        .optional()
        .describe("State machine name. Required without fromExecution."),
      name: startFields.name.optional().describe("Execution name. Empty generates an ID."),
      input: startFields.input
        .optional()
        .describe(
          `JSON text of the input, like {"orderId": "42"}. Default ${DEFAULT_EXECUTION_INPUT}.`,
        ),
      fromExecution: executionArn.optional().describe("ARN of an execution whose input to reuse."),
    })
    .superRefine(({ stateMachine, input, fromExecution }, context) => {
      if (fromExecution && (input !== undefined || stateMachine))
        context.addIssue({ code: "custom", message: FROM_EXECUTION_CONFLICT });
      if (!fromExecution && !stateMachine)
        context.addIssue({ code: "custom", message: START_TARGET_MISSING });
    }),
  annotations: CREATES,
  handler: async ({ stateMachine, name = "", input, fromExecution }, context) => {
    const { stepfunctions, region } = context.services;
    const source = fromExecution ? await stepfunctions.getExecution(fromExecution) : undefined;
    const machine = fromExecution
      ? stateMachineOfExecutionArn(fromExecution)
      : required(stateMachine, "stateMachine");
    const values = startExecutionSchema.parse({
      name,
      input: source ? rerunInputOf(source) : (input ?? DEFAULT_EXECUTION_INPUT),
    });
    const arn = await stepfunctions.startExecution(stateMachineArn(region, machine), values);

    return ok({ executionArn: arn, stateMachine: machine }, executionUrl(context, arn));
  },
});

const stopExecution = defineTool({
  name: "stepfunctions_stop_execution",
  description:
    "Stops a running execution, like Stop execution in the console. Its status becomes ABORTED and it can't run on. An execution that is not running is refused.",
  inputSchema: z.object({ executionArn }),
  annotations: DESTROYS,
  handler: async ({ executionArn: arn }, context) => {
    const { stepfunctions } = context.services;
    assertRunning(await stepfunctions.getExecution(arn));
    await stepfunctions.stopExecution(arn);

    return ok({ executionArn: arn }, executionUrl(context, arn));
  },
});

export const STEPFUNCTIONS_TOOLS: ToolGroup = {
  id: STEPFUNCTIONS_SERVICE_ID,
  tools: [readStateMachine, readExecution, startExecution, stopExecution],
};
