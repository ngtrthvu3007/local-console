import type { LogGroup } from "@aws-sdk/client-cloudwatch-logs";
import { z } from "zod";
import { targetKindOfArn } from "@localconsole/core/eventbridge";
import {
  CREATE_LOG_GROUP_DEFAULTS,
  createLogGroupSchema,
  DEFAULT_LOG_RANGE,
  LOGS_SERVICE_ID,
  logsRoutes,
  logSourceOf,
  RETENTION_OPTIONS,
  retentionDays,
  retentionSchema,
  SUBSCRIPTION_FILTER_DEFAULTS,
  subscriptionFilterSchema,
  TEST_EVENT_DEFAULTS,
  testEventSchema,
} from "@localconsole/core/logs";
import { errorMessage } from "@localconsole/core/shared";
import { APP_DATA_WARNING, GET_METHOD, LIST_METHOD, MCP_PAGE_SIZE } from "../constants.ts";
import { eventPage, eventRow, logFilterFields } from "../logEvents.ts";
import {
  awsPageShape,
  epochMsToIso,
  formInput,
  onlyWith,
  pageShape,
  parseForm,
  renamedFormInput,
  required,
  requiredUnlessList,
  sentFields,
} from "../input.ts";
import { functionNamed, streamNamed } from "../references.ts";
import { bulkResult, ok, page } from "../result.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  type ToolContext,
  type ToolGroup,
  UPDATES,
} from "../tool.ts";

const GROUP_METHODS = [LIST_METHOD, GET_METHOD, "streams", "subscription_filters"] as const;
const DESTINATION_NEEDED =
  "Send destinationArn, the ARN of a Lambda function or Kinesis stream, to create a filter.";
const STREAM_FORBIDS_FILTERS =
  "Send rangeId, filterPattern and errorsOnly without stream: a stream page has none of them.";

const groupName = z.string().trim().min(1, "Enter a log group name.");
const filterSchema = subscriptionFilterSchema.omit({ destinationType: true });
const filterFields = filterSchema.shape;
const RETENTION_VALUES = RETENTION_OPTIONS.map(({ value }) => value).join(", ");

const retentionInput = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(retentionSchema.shape.retention)
  .describe(`Retention: one of ${RETENTION_VALUES}. never keeps events forever.`);

const groupSummary = ({ logGroupName, retentionInDays, storedBytes, creationTime }: LogGroup) => ({
  name: logGroupName,
  retentionInDays,
  storedBytes,
  creationTime: epochMsToIso(creationTime),
});

const groupUrl = (context: ToolContext, group: string) =>
  context.consoleUrl(logsRoutes.group(group));

const readLogGroup = defineTool({
  name: "logs_read_log_group",
  description: `Reads CloudWatch log groups. method list: groups whose name starts with prefix, with retention (no retentionInDays = never expires), bytes and creation time; get: one group and what writes to it; streams: latest event first; subscription_filters: filters and destinations.`,
  inputSchema: z
    .strictObject({
      method: z.enum(GROUP_METHODS),
      group: groupName.optional().describe("Log group name. Required unless method is list."),
      prefix: z.string().default("").describe("list: group name starts with this text."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("group"))
    .superRefine(onlyWith("method", { prefix: [LIST_METHOD] })),
  annotations: READ_ONLY,
  handler: async ({ method, group, prefix, limit, nextToken }, context) => {
    const { logs } = context.services;
    if (method === LIST_METHOD) {
      const { items, ...rest } = page(await logs.listLogGroups(prefix), limit, nextToken);

      return ok({ ...rest, items: items.map(groupSummary) }, context.consoleUrl(logsRoutes.groups));
    }

    const name = required(group, "group");
    const url = groupUrl(context, name);
    if (method === GET_METHOD) {
      const found = await logs.getLogGroup(name);
      if (!found) throw new Error(`Log group ${name} not found.`);
      const source = logSourceOf(name);

      return ok(
        {
          ...groupSummary(found),
          arn: found.arn,
          ...(source && { source: { label: source.label, name: source.name } }),
        },
        url,
      );
    }

    if (method === "streams") {
      const { items, ...rest } = page(await logs.listLogStreams(name), limit, nextToken);

      return ok(
        {
          ...rest,
          items: items.map(({ logStreamName, lastEventTimestamp }) => ({
            name: logStreamName,
            lastEventTimestamp: epochMsToIso(lastEventTimestamp),
          })),
        },
        url,
      );
    }

    const { items, ...rest } = page(await logs.listSubscriptionFilters(name), limit, nextToken);

    return ok(
      {
        ...rest,
        items: items.map(({ filterName, filterPattern, destinationArn }) => ({
          name: filterName,
          filterPattern,
          destinationArn,
        })),
      },
      url,
    );
  },
});

const readEvent = defineTool({
  name: "logs_read_event",
  description: `Reads log events, newest first. Without stream: the whole group in rangeId (default ${DEFAULT_LOG_RANGE}), filtered by filterPattern, errorsOnly keeps error lines; every call reads the whole range, so narrow it. With stream: the latest events of that stream, page by page; nextToken gives older ones, none means no more. ${APP_DATA_WARNING}`,
  inputSchema: z
    .strictObject({
      group: groupName,
      stream: z.string().trim().min(1).optional(),
      rangeId: logFilterFields.rangeId.optional(),
      filterPattern: logFilterFields.filterPattern.optional(),
      errorsOnly: logFilterFields.errorsOnly.optional(),
      ...awsPageShape,
      nextToken: awsPageShape.nextToken.describe("From the previous page, sent back as is."),
    })
    .superRefine(({ stream, rangeId, filterPattern, errorsOnly }, issues) => {
      if (stream && [rangeId, filterPattern, errorsOnly].some((value) => value !== undefined))
        issues.addIssue({ code: "custom", message: STREAM_FORBIDS_FILTERS });
    }),
  annotations: READ_ONLY,
  handler: async (
    {
      group,
      stream,
      rangeId = DEFAULT_LOG_RANGE,
      filterPattern = "",
      errorsOnly = false,
      limit,
      nextToken,
    },
    context,
  ) => {
    const { logs } = context.services;
    if (!(await logs.logGroupExists(group))) throw new Error(`Log group ${group} not found.`);

    if (!stream) {
      pageShape.nextToken.parse(nextToken);
      const events = await logs.listLogEvents({
        logGroupName: group,
        rangeId,
        filterPattern,
      });

      return ok(
        eventPage(events, { errorsOnly, filterPattern, limit, nextToken }),
        context.consoleUrl(logsRoutes.group(group)),
      );
    }

    const { events, missing, backwardToken } = await logs.getStreamEventsPage({
      group,
      stream,
      token: nextToken,
      limit: limit ?? MCP_PAGE_SIZE,
    });
    if (missing) throw new Error(`Log stream ${stream} not found in ${group}.`);

    return ok(
      {
        items: [...events].reverse().map((event) => eventRow({ ...event, logStreamName: stream })),
        ...(backwardToken && { nextToken: backwardToken }),
      },
      context.consoleUrl(logsRoutes.stream(group, stream)),
    );
  },
});

const createLogGroup = defineTool({
  name: "logs_create_log_group",
  description:
    "Creates a CloudWatch log group. retention defaults to never; if it fails the group stays created, with a warning.",
  inputSchema: renamedFormInput(
    createLogGroupSchema.extend({ retention: retentionInput }),
    CREATE_LOG_GROUP_DEFAULTS,
    {},
    { name: { to: "group", describe: "Name of the new log group." } },
  ),
  annotations: CREATES,
  handler: async ({ name, retention }, context) => {
    const { retentionError } = await context.services.logs.createLogGroup({
      name,
      days: retentionDays(retention),
    });

    return ok(
      {
        group: name,
        ...(retentionError !== undefined && { warning: errorMessage(retentionError) }),
      },
      groupUrl(context, name),
    );
  },
});

const updateLogGroup = defineTool({
  name: "logs_update_log_group",
  description:
    "Changes the retention of a CloudWatch log group. Events older than it are deleted for good the next time the group receives a log.",
  inputSchema: z.strictObject({ group: groupName, retention: retentionInput }),
  annotations: DESTROYS,
  handler: async ({ group, retention }, context) => {
    await context.services.logs.putRetention({ name: group, days: retentionDays(retention) });

    return ok({ group, retention }, groupUrl(context, group));
  },
});

const deleteLogGroup = defineTool({
  name: "logs_delete_log_group",
  description:
    "Deletes CloudWatch log groups by name, with their streams, events and subscription filters.",
  inputSchema: z.strictObject({ groups: z.array(groupName).min(1) }),
  annotations: DESTROYS,
  handler: async ({ groups }, context) =>
    bulkResult(
      await context.services.logs.deleteLogGroups(groups),
      context.consoleUrl(logsRoutes.groups),
    ),
});

const sendEvent = defineTool({
  name: "logs_send_event",
  description:
    "Sends one log event to a log group. The stream is created when it does not exist. Matching subscription filters deliver the event too.",
  inputSchema: formInput(testEventSchema, TEST_EVENT_DEFAULTS, { group: groupName }),
  annotations: CREATES,
  handler: async ({ group, stream, message }, context) => {
    await context.services.logs.sendTestEvent({ group, stream, message });

    return ok({ group, stream }, context.consoleUrl(logsRoutes.stream(group, stream)));
  },
});

/** Floci saves a filter on a destination that isn't there, then no event arrives. */
async function checkDestination({ services }: ToolContext, arn: string) {
  const kind = targetKindOfArn(arn);
  if (kind === "lambda") await functionNamed(services, arn);
  else if (kind === "kinesis") await streamNamed(services, arn);
  else throw new Error("destinationArn must be the ARN of a Lambda function or a Kinesis stream.");
}

const putSubscriptionFilter = defineTool({
  name: "logs_put_subscription_filter",
  description:
    "Creates a subscription filter that sends matching events of a log group to a Lambda function or a Kinesis stream, or changes it when it exists (only the fields you send change). Floci accepts more than the 2 filters per group AWS allows.",
  inputSchema: z.strictObject({
    group: groupName,
    filter: filterFields.name.describe("Filter name; it does not change after creation."),
    filterPattern: filterFields.filterPattern
      .optional()
      .describe('Filter pattern, e.g. ERROR or { $.level = "ERROR" }. Empty sends every event.'),
    destinationArn: filterFields.destinationArn
      .optional()
      .describe("ARN of the Lambda function or Kinesis stream. Required to create."),
  }),
  annotations: UPDATES,
  handler: async ({ group, filter: name, ...changes }, context) => {
    const { logs } = context.services;
    const existing = (await logs.listSubscriptionFilters(group)).find(
      (filter) => filter.filterName === name,
    );
    const base = existing
      ? {
          name,
          filterPattern: existing.filterPattern ?? "",
          destinationArn: existing.destinationArn ?? "",
        }
      : { ...SUBSCRIPTION_FILTER_DEFAULTS, name };
    const sent = sentFields(changes);
    if (!existing && sent.destinationArn === undefined) throw new Error(DESTINATION_NEEDED);
    const values = parseForm(filterSchema, { ...base, ...sent }, { name: "filter" });
    if (sent.destinationArn) await checkDestination(context, sent.destinationArn);
    await logs.putSubscriptionFilter(group, values);

    return ok(
      {
        group,
        filter: name,
        created: !existing,
        filterPattern: values.filterPattern,
        destinationArn: values.destinationArn,
      },
      groupUrl(context, group),
    );
  },
});

const deleteSubscriptionFilter = defineTool({
  name: "logs_delete_subscription_filter",
  description: "Deletes subscription filters of a log group by name.",
  inputSchema: z.strictObject({ group: groupName, filters: z.array(filterFields.name).min(1) }),
  annotations: DESTROYS,
  handler: async ({ group, filters }, context) =>
    bulkResult(
      await context.services.logs.deleteSubscriptionFilters(group, filters),
      groupUrl(context, group),
    ),
});

export const LOGS_TOOLS: ToolGroup = {
  id: LOGS_SERVICE_ID,
  tools: [
    readLogGroup,
    readEvent,
    createLogGroup,
    updateLogGroup,
    deleteLogGroup,
    sendEvent,
    putSubscriptionFilter,
    deleteSubscriptionFilter,
  ],
};
