import { MISSING_AUTHORIZER, NO_STAGE_HINT, TWO_WAY_LOCKED } from "@localconsole/core/apigateway";
import { CODE_CHECK_NOTE, SIGN_IN_UNFINISHED } from "@localconsole/core/appsync";
import { NO_INVITATION_NOTE } from "@localconsole/core/cognito";
import { RUN_TASK_NOTE } from "@localconsole/core/ecs";
import { AT_DESCRIPTION, DELIVERY_HINT } from "@localconsole/core/eventbridge";
import {
  INLINE_EDIT_MAX_BYTES,
  INLINE_EDIT_UNAVAILABLE,
  STREAM_OFF,
} from "@localconsole/core/lambda";
import { ROTATION_FUNCTION_REQUIRED } from "@localconsole/core/secretsmanager";
import { formatBytes } from "@localconsole/core/shared";
import { STATE_NOT_FOUND_MESSAGE } from "@localconsole/core/terraform";

const AGENT_TEXT = new Map([
  [
    MISSING_AUTHORIZER,
    "That authorizer doesn't exist: send an ID from apigateway_read_api method authorizers.",
  ],
  [NO_STAGE_HINT, "The API has no stage: create one with apigateway_create_stage."],
  [
    TWO_WAY_LOCKED,
    "Floci keeps replying once twoWay is on. To stop, delete the route and create it again.",
  ],
  [
    CODE_CHECK_NOTE,
    "Floci checks the code only when a query runs: run one with appsync_run_query after saving.",
  ],
  [
    SIGN_IN_UNFINISHED,
    "This user must set a new password first: sign them in with cognito_sign_in_user.",
  ],
  [
    NO_INVITATION_NOTE,
    "Leave inviteEmail and inviteSms out to create the user without an invitation.",
  ],
  [
    RUN_TASK_NOTE,
    "Floci runs each task as Docker containers on Fargate. A task whose image fails to pull stops: ecs_read_task method get gives the reason.",
  ],
  [AT_DESCRIPTION, "Local time in timezone. A time that has passed runs right away in Floci."],
  [DELIVERY_HINT, "To check delivery, peek the target queue or read the function's logs."],
  [
    INLINE_EDIT_UNAVAILABLE,
    `Only Node.js and Python functions packaged as .zip, up to ${formatBytes(INLINE_EDIT_MAX_BYTES)}, can be changed with these tools; deploy others from your project.`,
  ],
  [STATE_NOT_FOUND_MESSAGE, "State not found: terraform_read_state method list shows the states."],
  [
    ROTATION_FUNCTION_REQUIRED,
    "This secret has no rotation function: set one with secretsmanager_update_secret rotation.function.",
  ],
]);

// Core writes these sentences for the UI. Whoever reads a tool's answer has no tab, button or field to look at
export const agentText = (text: string) =>
  text.endsWith(`: ${STREAM_OFF}.`)
    ? `${text} Turn it on with dynamodb_update_table.`
    : (AGENT_TEXT.get(text) ?? text);
