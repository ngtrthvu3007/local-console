import {
  paginateGetExecutionHistory,
  paginateListExecutions,
  DescribeExecutionCommand,
  ExecutionDoesNotExist,
  StateMachineTypeNotSupported,
  StartExecutionCommand,
  StopExecutionCommand,
  type ExecutionStatus,
  type SFNClient,
} from "@aws-sdk/client-sfn";
import { isNotFoundError } from "#shared/aws/errors.ts";
import { collectPages } from "#shared/aws/pagination.ts";

export interface StartExecutionInput {
  name: string;
  input: string;
}

export const isExecutionMissing = (error: unknown) =>
  error instanceof ExecutionDoesNotExist || isNotFoundError(error);

// Like AWS, Floci from 2.8.0 refuses to list the executions of an Express state machine
export const isListingUnsupported = (error: unknown) =>
  error instanceof StateMachineTypeNotSupported;

// Empty statusFilter = every status. Newest first like AWS; Floci sorts by stop time
export async function listExecutions(
  sfn: SFNClient,
  machineArn: string,
  statusFilter: ExecutionStatus | "",
) {
  const executions = await collectPages(
    paginateListExecutions(
      { client: sfn },
      { stateMachineArn: machineArn, statusFilter: statusFilter || undefined },
    ),
    (page) => page.executions,
  );

  return executions.sort(
    (one, other) => (other.startDate?.getTime() ?? 0) - (one.startDate?.getTime() ?? 0),
  );
}

export const getExecution = (sfn: SFNClient, arn: string) =>
  sfn.send(new DescribeExecutionCommand({ executionArn: arn }));

export const getExecutionHistory = (sfn: SFNClient, arn: string) =>
  collectPages(
    paginateGetExecutionHistory({ client: sfn }, { executionArn: arn }),
    (page) => page.events,
  );

export const startExecution = async (
  sfn: SFNClient,
  machineArn: string,
  { name, input }: StartExecutionInput,
) =>
  (
    await sfn.send(
      new StartExecutionCommand({ stateMachineArn: machineArn, name: name || undefined, input }),
    )
  ).executionArn ?? "";

export const stopExecution = (sfn: SFNClient, arn: string) =>
  sfn.send(new StopExecutionCommand({ executionArn: arn }));
