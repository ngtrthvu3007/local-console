import type { LogGroup } from "@aws-sdk/client-cloudwatch-logs";
import { z } from "zod";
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
import { APP_DATA_WARNING, LIST_METHOD, MCP_PAGE_SIZE } from "../constants.ts";
import { eventRow, eventRows, logFilterFields } from "../logEvents.ts";
import {
  awsPageShape,
  formInput,
  pageShape,
  required,
  requiredUnlessList,
  sentFields,
} from "../input.ts";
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

const GROUP_METHODS = [LIST_METHOD, "get", "streams", "subscription_filters"] as const;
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
  creationTime,
});

const groupUrl = (context: ToolContext, group: string) =>
  context.consoleUrl(logsRoutes.group(group));

const readLogGroup = defineTool({
  name: "logs_read_log_group",
  description: `Reads CloudWatch log groups. method list: groups whose name starts with prefix, with retention (no retentionInDays = never expires), stored bytes and creation time; get: one group and the function, database, cluster or broker that writes to it; streams: its log streams, latest event first; subscription_filters: its subscription filters and their destinations.`,
  inputSchema: z
    .object({
      method: z.enum(GROUP_METHODS),
      group: groupName.optional().describe("Log group name. Required unless method is list."),
      prefix: z.string().default("").describe("list: group name starts with this text."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("group")),
  annotations: READ_ONLY,
  handler: async ({ method, group, prefix, limit, nextToken }, context) => {
    const { logs } = context.services;
    if (method === LIST_METHOD) {
      const { items, ...rest } = page(await logs.listLogGroups(prefix), limit, nextToken);

      return ok({ ...rest, items: items.map(groupSummary) }, context.consoleUrl(logsRoutes.groups));
    }

    const name = required(group, "group");
    const url = groupUrl(context, name);
    if (method === "get") {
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
            lastEventTimestamp,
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
  description: `Reads log events, newest first. Without stream: the events of the whole group in rangeId (default ${DEFAULT_LOG_RANGE}), filtered by filterPattern, errorsOnly keeps error lines; it reads the whole range on every call, so narrow it with rangeId or filterPattern. With stream: the latest events of that stream, page by page; send the nextToken back for older ones, no nextToken means no older events. ${APP_DATA_WARNING}`,
  inputSchema: z
    .object({
      group: groupName.describe("Log group name."),
      stream: z.string().trim().min(1).optional().describe("Log stream name."),
      rangeId: logFilterFields.rangeId.optional(),
      filterPattern: logFilterFields.filterPattern.optional(),
      errorsOnly: logFilterFields.errorsOnly.optional(),
      ...awsPageShape,
      nextToken: awsPageShape.nextToken.describe(
        "nextToken of the previous page: an offset for a group, a token for a stream, sent back as is.",
      ),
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
        page(eventRows(events, errorsOnly), limit, nextToken),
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
    "Creates a CloudWatch log group, like Create log group in the console. retention defaults to never; a failed retention still leaves the group created, with a warning.",
  inputSchema: formInput(
    createLogGroupSchema.extend({ retention: retentionInput }),
    CREATE_LOG_GROUP_DEFAULTS,
    {},
  ),
  annotations: CREATES,
  handler: async ({ name, retention }, context) => {
    const { retentionError } = await context.services.logs.createLogGroup({
      name,
      days: retentionDays(retention),
    });

    return ok(
      { name, ...(retentionError !== undefined && { warning: errorMessage(retentionError) }) },
      groupUrl(context, name),
    );
  },
});

const updateLogGroup = defineTool({
  name: "logs_update_log_group",
  description:
    "Changes the retention of a CloudWatch log group, like Edit retention in the console. Events older than the new retention are deleted for good the next time the group receives a log.",
  inputSchema: z.object({ group: groupName, retention: retentionInput }),
  annotations: DESTROYS,
  handler: async ({ group, retention }, context) => {
    await context.services.logs.putRetention({ name: group, days: retentionDays(retention) });

    return ok({ group, retention }, groupUrl(context, group));
  },
});

const deleteLogGroup = defineTool({
  name: "logs_delete_log_group",
  description:
    "Deletes CloudWatch log groups by name, with their streams, events and subscription filters, like Delete in the console.",
  inputSchema: z.object({ names: z.array(groupName).min(1) }),
  annotations: DESTROYS,
  handler: async ({ names }, context) =>
    bulkResult(
      await context.services.logs.deleteLogGroups(names),
      context.consoleUrl(logsRoutes.groups),
    ),
});

const sendEvent = defineTool({
  name: "logs_send_event",
  description:
    "Sends one log event to a log group, like Send test event in the console. The stream is created when it does not exist. Matching subscription filters deliver the event too.",
  inputSchema: formInput(testEventSchema, TEST_EVENT_DEFAULTS, { group: groupName }),
  annotations: CREATES,
  handler: async ({ group, stream, message }, context) => {
    await context.services.logs.sendTestEvent({ group, stream, message });

    return ok({ group, stream }, context.consoleUrl(logsRoutes.stream(group, stream)));
  },
});

const putSubscriptionFilter = defineTool({
  name: "logs_put_subscription_filter",
  description:
    'Creates a subscription filter on a log group that sends matching events to a Lambda function or a Kinesis stream, or changes it when group and name exist: then only the fields you send change. Floci accepts more than the 2 filters per group AWS allows. Example: {"group":"/my-app/api","name":"errors","filterPattern":"ERROR","destinationArn":"arn:aws:lambda:us-east-1:000000000000:function:alerts"}',
  inputSchema: z.object({
    group: groupName,
    name: filterFields.name.describe("Filter name; it does not change after creation."),
    filterPattern: filterFields.filterPattern
      .optional()
      .describe('Filter pattern, e.g. ERROR or { $.level = "ERROR" }. Empty sends every event.'),
    destinationArn: filterFields.destinationArn
      .optional()
      .describe("ARN of the Lambda function or Kinesis stream. Required to create."),
  }),
  annotations: UPDATES,
  handler: async ({ group, name, ...changes }, context) => {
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
    const values = filterSchema.parse({
      ...base,
      ...sent,
    });
    await logs.putSubscriptionFilter(group, values);

    return ok(
      {
        group,
        name,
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
  description:
    "Deletes subscription filters of a log group by name, like Delete on the Subscription filters tab.",
  inputSchema: z.object({ group: groupName, names: z.array(filterFields.name).min(1) }),
  annotations: DESTROYS,
  handler: async ({ group, names }, context) =>
    bulkResult(
      await context.services.logs.deleteSubscriptionFilters(group, names),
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
