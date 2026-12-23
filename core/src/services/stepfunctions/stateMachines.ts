import type { LoggingConfiguration, StateMachineType } from "@aws-sdk/client-sfn";
import { ARN_SEPARATOR } from "#shared/utils/arn.ts";
import { FLOCI_ACCOUNT_ID } from "#shared/constants.ts";

// …:execution:<state machine>:<name>, Express …:express:<state machine>:<id>:<id> → index 6
const EXECUTION_ARN_MACHINE_INDEX = 6;
/** `arn:aws:logs:<region>:<account>:log-group:<name>:*` */
const LOG_GROUP_ARN_NAME_INDEX = 6;
const LOGGING_OFF = "OFF";

export interface StateMachine {
  name: string;
  arn: string;
  type: StateMachineType;
  createdAt?: Date;
}

export const stateMachineArn = (region: string, name: string) =>
  `arn:aws:states:${region}:${FLOCI_ACCOUNT_ID}:stateMachine:${name}`;

export const stateMachineOfExecutionArn = (executionArn: string) =>
  executionArn.split(ARN_SEPARATOR)[EXECUTION_ARN_MACHINE_INDEX] ?? "";

export interface StateMachineDetails extends StateMachine {
  definition: string;
  logGroup?: string;
}

export const logGroupOfLogging = (logging?: LoggingConfiguration) =>
  logging?.level === LOGGING_OFF
    ? undefined
    : logging?.destinations?.[0]?.cloudWatchLogsLogGroup?.logGroupArn?.split(ARN_SEPARATOR)[
        LOG_GROUP_ARN_NAME_INDEX
      ];
