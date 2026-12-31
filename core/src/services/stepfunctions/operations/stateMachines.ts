import {
  CreateStateMachineCommand,
  DeleteStateMachineCommand,
  DescribeStateMachineCommand,
  paginateListStateMachines,
  StateMachineDoesNotExist,
  type SFNClient,
  UpdateStateMachineCommand,
} from "@aws-sdk/client-sfn";
import { isNotFoundError } from "#shared/aws/errors.ts";
import { collectPages } from "#shared/aws/pagination.ts";
import { DEFAULT_ROLE_ARN } from "#services/lambda/constants.ts";
import type { StateMachineForm } from "#services/stepfunctions/schemas.ts";
import {
  logGroupOfLogging,
  stateMachineArn,
  type StateMachine,
  type StateMachineDetails,
} from "#services/stepfunctions/stateMachines.ts";

export const isStateMachineMissing = (error: unknown) =>
  error instanceof StateMachineDoesNotExist || isNotFoundError(error);

export async function listStateMachines(sfn: SFNClient): Promise<StateMachine[]> {
  const items = await collectPages(
    paginateListStateMachines({ client: sfn }, {}),
    (page) => page.stateMachines,
  );

  return items.map((item) => ({
    name: item.name ?? "",
    arn: item.stateMachineArn ?? "",
    type: item.type ?? "STANDARD",
    createdAt: item.creationDate,
  }));
}

export async function getStateMachine(
  sfn: SFNClient,
  region: string,
  name: string,
): Promise<StateMachineDetails> {
  const arn = stateMachineArn(region, name);
  const machine = await sfn.send(new DescribeStateMachineCommand({ stateMachineArn: arn }));
  return {
    name: machine.name ?? "",
    arn,
    type: machine.type ?? "STANDARD",
    createdAt: machine.creationDate,
    definition: machine.definition ?? "",
    logGroup: logGroupOfLogging(machine.loggingConfiguration),
  };
}

export async function createStateMachine(sfn: SFNClient, form: StateMachineForm) {
  // With the same definition, AWS returns the old one as if it were new
  if ((await listStateMachines(sfn)).some(({ name }) => name === form.name))
    throw new Error(`A state machine named ${form.name} already exists.`);

  const { stateMachineArn = "" } = await sfn.send(
    new CreateStateMachineCommand({ ...form, roleArn: DEFAULT_ROLE_ARN }),
  );

  return stateMachineArn;
}

export const updateStateMachine = (sfn: SFNClient, arn: string, definition: string) =>
  sfn.send(new UpdateStateMachineCommand({ stateMachineArn: arn, definition }));

export const deleteStateMachine = (sfn: SFNClient, arn: string) =>
  sfn.send(new DeleteStateMachineCommand({ stateMachineArn: arn }));
