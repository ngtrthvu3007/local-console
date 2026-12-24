import { describe, expect, it } from "vitest";
import {
  APP_DATA_WARNING,
  DEFAULT_GROUPS,
  MCP_MAX_TEXT_CHARS,
  MCP_PAGE_SIZE,
} from "../../src/mcp/constants.ts";
import { LOGS_TOOLS } from "../../src/mcp/tools/logs.ts";
import { toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf, run: kitRun } = toolKit(LOGS_TOOLS);

const GROUP = "/my-app/api";
const STREAM = "main";
const ISO_1 = new Date(1).toISOString();
const ISO_2 = new Date(2).toISOString();

const lambda = {
  getFunction: async (name: string) => {
    if (name === "nope")
      throw Object.assign(new Error(name), { name: "ResourceNotFoundException" });
    return { Configuration: { FunctionArn: NEW_FILTER_ARN } };
  },
};

const run = (name: string, input: unknown, logs: object) =>
  kitRun(name, input, { logs: { logGroupExists: async () => true, ...logs }, lambda });

describe("Logs tools", () => {
  it("has the 8 tools of the spec", () => {
    expect(LOGS_TOOLS.tools.map((item) => item.name)).toEqual([
      "logs_read_log_group",
      "logs_read_event",
      "logs_create_log_group",
      "logs_update_log_group",
      "logs_delete_log_group",
      "logs_send_event",
      "logs_put_subscription_filter",
      "logs_delete_subscription_filter",
    ]);
  });

  it("marks lost data as destructive", () => {
    expect(namesWith("destructiveHint")).toEqual([
      "logs_update_log_group",
      "logs_delete_log_group",
      "logs_delete_subscription_filter",
    ]);
  });

  it("is not a default group", () => {
    expect(DEFAULT_GROUPS).not.toContain(LOGS_TOOLS.id);
  });

  it("marks the read tools and warns about app data in events only", () => {
    expect(namesWith("readOnlyHint")).toEqual(["logs_read_log_group", "logs_read_event"]);
    expect(tool("logs_read_log_group").description).not.toContain(APP_DATA_WARNING);
    expect(tool("logs_read_event").description).toContain(APP_DATA_WARNING);
  });

  it("refuses a group-mode nextToken that isn't an offset", async () => {
    const result = await run("logs_read_event", { group: "/app", nextToken: "abc" }, {});
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Use the nextToken of the previous page.");
  });

  it("needs a group unless method is list", () => {
    expect(messagesOf("logs_read_log_group", { method: "get" })).toEqual([
      'Enter group for method "get".',
    ]);
    expect(messagesOf("logs_read_log_group", { method: "streams" })).toEqual([
      'Enter group for method "streams".',
    ]);
    expect(messagesOf("logs_read_log_group", { method: "list" })).toBeUndefined();
  });

  it("refuses the group-wide options together with a stream", () => {
    for (const extra of [{ rangeId: "1h" }, { filterPattern: "ERROR" }, { errorsOnly: false }]) {
      expect(messagesOf("logs_read_event", { group: GROUP, stream: STREAM, ...extra })).toEqual([
        "Send rangeId, filterPattern and errorsOnly without stream: a stream page has none of them.",
      ]);
    }
    expect(messagesOf("logs_read_event", { group: GROUP, stream: STREAM })).toBeUndefined();
    expect(messagesOf("logs_read_event", { group: GROUP, errorsOnly: true })).toBeUndefined();
  });
});

describe("logs_read_log_group", () => {
  it("lists groups with their retention", async () => {
    const result = await run(
      "logs_read_log_group",
      { method: "list", prefix: "/my" },
      {
        listLogGroups: async (prefix: string) => [
          { logGroupName: GROUP, retentionInDays: 7, storedBytes: 10, creationTime: 1 },
          { logGroupName: `${prefix}/other`, storedBytes: 0, creationTime: 2 },
        ],
      },
    );

    expect(result.structuredContent).toEqual({
      items: [
        { name: GROUP, retentionInDays: 7, storedBytes: 10, creationTime: ISO_1 },
        { name: "/my/other", storedBytes: 0, creationTime: ISO_2 },
      ],
      consoleUrl: "/logs/groups",
    });
  });

  it("gets a group with the resource that writes to it", async () => {
    const result = await run(
      "logs_read_log_group",
      { method: "get", group: "/aws/lambda/process-order" },
      {
        getLogGroup: async () => ({
          logGroupName: "/aws/lambda/process-order",
          retentionInDays: 3,
          arn: "arn:x",
        }),
      },
    );

    expect(result.structuredContent).toMatchObject({
      name: "/aws/lambda/process-order",
      retentionInDays: 3,
      arn: "arn:x",
      source: { label: "Function", name: "process-order" },
    });
  });

  it("fails for a group that does not exist", async () => {
    const result = await run(
      "logs_read_log_group",
      { method: "get", group: GROUP },
      { getLogGroup: async () => null },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(`Log group ${GROUP} not found.`);
  });

  it("reads streams and subscription filters", async () => {
    const streams = await run(
      "logs_read_log_group",
      { method: "streams", group: GROUP },
      { listLogStreams: async () => [{ logStreamName: STREAM, lastEventTimestamp: 5 }] },
    );
    expect(streams.structuredContent).toMatchObject({
      items: [{ name: STREAM, lastEventTimestamp: new Date(5).toISOString() }],
    });

    const filters = await run(
      "logs_read_log_group",
      { method: "subscription_filters", group: GROUP },
      {
        listSubscriptionFilters: async () => [
          { filterName: "f", filterPattern: "ERROR", destinationArn: "arn:y", roleArn: "r" },
        ],
      },
    );
    expect(filters.structuredContent).toMatchObject({
      items: [{ name: "f", filterPattern: "ERROR", destinationArn: "arn:y" }],
    });
  });
});

describe("logs_read_event", () => {
  const events = [
    { timestamp: 1, logStreamName: STREAM, message: "ok" },
    { timestamp: 2, logStreamName: STREAM, message: "ERROR boom" },
  ];

  const quoteHint = (term: string) =>
    `Unquoted terms with - or spaces don't match as written: use ${term}.`;

  it.each([
    ["order-42", quoteHint('"order-42"')],
    ["ERROR order-42", quoteHint('"order-42"')],
    ["ERROR -order-42", quoteHint('-"order-42"')],
    ['"order-42"', undefined],
    ["ERROR ?WARN -debug", undefined],
    ['{ $.level = "x-y" }', undefined],
  ])("warns about the unquoted term in %s", async (filterPattern, warning) => {
    const result = await run(
      "logs_read_event",
      { group: GROUP, filterPattern },
      { listLogEvents: async () => events },
    );

    expect(result.structuredContent?.warning).toBe(warning);
  });

  it("keeps only error lines of a group with errorsOnly, and cuts long messages", async () => {
    const long = `ERROR ${"x".repeat(MCP_MAX_TEXT_CHARS)}`;
    const result = await run(
      "logs_read_event",
      { group: GROUP, errorsOnly: true },
      { listLogEvents: async () => [{ ...events[1], message: long }, events[0]] },
    );

    expect(result.structuredContent).toMatchObject({
      items: [
        {
          timestamp: ISO_2,
          logStreamName: STREAM,
          message: long.slice(0, MCP_MAX_TEXT_CHARS),
          truncated: true,
        },
      ],
      consoleUrl: "/logs/groups/detail?group=%2Fmy-app%2Fapi",
    });
  });

  it("reads a stream newest first and sends back the backward token", async () => {
    const calls: unknown[] = [];
    const result = await run(
      "logs_read_event",
      { group: GROUP, stream: STREAM, nextToken: "b/1" },
      {
        getStreamEventsPage: async (input: unknown) => {
          calls.push(input);
          return {
            events: events.map(({ timestamp, message }) => ({ timestamp, message })),
            backwardToken: "b/2",
          };
        },
      },
    );

    expect(calls).toEqual([{ group: GROUP, stream: STREAM, token: "b/1", limit: MCP_PAGE_SIZE }]);
    expect(result.structuredContent).toMatchObject({
      items: [
        { timestamp: ISO_2, logStreamName: STREAM, message: "ERROR boom" },
        { timestamp: ISO_1, logStreamName: STREAM, message: "ok" },
      ],
      nextToken: "b/2",
    });
  });

  it("returns no nextToken when the stream has no older events", async () => {
    const result = await run(
      "logs_read_event",
      { group: GROUP, stream: STREAM },
      { getStreamEventsPage: async () => ({ events: [] }) },
    );

    expect(result.structuredContent).not.toHaveProperty("nextToken");
  });

  it("fails for a missing stream", async () => {
    const result = await run(
      "logs_read_event",
      { group: GROUP, stream: STREAM },
      { getStreamEventsPage: async () => ({ missing: true, events: [] }) },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(`Log stream ${STREAM} not found in ${GROUP}.`);
  });
});

const NEW_FILTER_ARN = "arn:aws:lambda:ap-southeast-1:000000000000:function:alerts";

describe("logs_create_log_group", () => {
  it("creates a group that never expires by default", async () => {
    const created: unknown[] = [];
    const result = await run(
      "logs_create_log_group",
      { group: GROUP },
      {
        createLogGroup: async (input: unknown) => {
          created.push(input);
          return { name: GROUP };
        },
      },
    );

    expect(created).toEqual([{ name: GROUP, days: undefined }]);
    expect(result.structuredContent).toEqual({
      group: GROUP,
      consoleUrl: "/logs/groups/detail?group=%2Fmy-app%2Fapi",
    });
  });

  it("takes retention as a number or text and turns it into days", async () => {
    const created: unknown[] = [];
    const logs = {
      createLogGroup: async (input: unknown) => {
        created.push(input);
        return { name: GROUP };
      },
    };
    await run("logs_create_log_group", { group: GROUP, retention: 7 }, logs);
    await run("logs_create_log_group", { group: GROUP, retention: "14" }, logs);

    expect(created).toEqual([
      { name: GROUP, days: 7 },
      { name: GROUP, days: 14 },
    ]);
  });

  it("warns when the group exists but retention failed", async () => {
    const result = await run(
      "logs_create_log_group",
      { group: GROUP, retention: 7 },
      { createLogGroup: async () => ({ name: GROUP, retentionError: new Error("no retention") }) },
    );

    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({ group: GROUP, warning: "no retention" });
  });

  it("refuses a retention AWS refuses", () => {
    expect(messagesOf("logs_create_log_group", { group: GROUP, retention: 2 })).toEqual([
      "Choose a retention period.",
    ]);
    expect(messagesOf("logs_update_log_group", { group: GROUP, retention: "2" })).toEqual([
      "Choose a retention period.",
    ]);
  });
});

describe("logs_update_log_group", () => {
  it("sets retention, and never removes it", async () => {
    const puts: unknown[] = [];
    const logs = { putRetention: async (input: unknown) => void puts.push(input) };
    await run("logs_update_log_group", { group: GROUP, retention: 7 }, logs);
    await run("logs_update_log_group", { group: GROUP, retention: "never" }, logs);

    expect(puts).toEqual([
      { name: GROUP, days: 7 },
      { name: GROUP, days: undefined },
    ]);
  });
});

describe("logs_delete_log_group", () => {
  it("reports names that don't exist", async () => {
    const result = await run(
      "logs_delete_log_group",
      { groups: [GROUP, "/gone"] },
      { deleteLogGroups: async () => ({ count: 1, failures: ["/gone: not found"] }) },
    );

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({ count: 1, failures: ["/gone: not found"] });
  });
});

describe("logs_send_event", () => {
  it("sends to the default stream and needs a message", async () => {
    const sent: unknown[] = [];
    await run(
      "logs_send_event",
      { group: GROUP, message: "ERROR x" },
      { sendTestEvent: async (input: unknown) => void sent.push(input) },
    );

    expect(sent).toEqual([{ group: GROUP, stream: "console-test", message: "ERROR x" }]);
    expect(messagesOf("logs_send_event", { group: GROUP, message: "" })).toEqual([
      "Enter a message.",
    ]);
  });
});

describe("logs_put_subscription_filter", () => {
  const filter = { filterName: "f", filterPattern: "ERROR", destinationArn: NEW_FILTER_ARN };

  it("creates a filter that is missing", async () => {
    const puts: unknown[][] = [];
    const result = await run(
      "logs_put_subscription_filter",
      { group: GROUP, filter: "f", destinationArn: NEW_FILTER_ARN },
      {
        listSubscriptionFilters: async () => [],
        putSubscriptionFilter: async (...args: unknown[]) => void puts.push(args),
      },
    );

    expect(puts).toEqual([
      [GROUP, { name: "f", filterPattern: "", destinationArn: NEW_FILTER_ARN }],
    ]);
    expect(result.structuredContent).toMatchObject({ group: GROUP, filter: "f", created: true });
  });

  it("refuses a destination that doesn't exist", async () => {
    const puts: unknown[] = [];
    const result = await run(
      "logs_put_subscription_filter",
      { group: GROUP, filter: "f", destinationArn: NEW_FILTER_ARN.replace(/[^:]+$/, "nope") },
      {
        listSubscriptionFilters: async () => [],
        putSubscriptionFilter: async (...args: unknown[]) => void puts.push(args),
      },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("not found");
    expect(puts).toEqual([]);
  });

  it("needs a destination to create", async () => {
    const result = await run(
      "logs_put_subscription_filter",
      { group: GROUP, filter: "f" },
      { listSubscriptionFilters: async () => [] },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Send destinationArn");
  });

  it("keeps the destination of an existing filter when only filterPattern is sent", async () => {
    const puts: unknown[][] = [];
    const result = await run(
      "logs_put_subscription_filter",
      { group: GROUP, filter: "f", filterPattern: "WARN" },
      {
        listSubscriptionFilters: async () => [filter],
        putSubscriptionFilter: async (...args: unknown[]) => void puts.push(args),
      },
    );

    expect(puts).toEqual([
      [GROUP, { name: "f", filterPattern: "WARN", destinationArn: NEW_FILTER_ARN }],
    ]);
    expect(result.structuredContent).toMatchObject({ created: false, filterPattern: "WARN" });
  });
});

describe("logs_delete_subscription_filter", () => {
  it("reports filters that don't exist", async () => {
    const result = await run(
      "logs_delete_subscription_filter",
      { group: GROUP, filters: ["f", "gone"] },
      { deleteSubscriptionFilters: async () => ({ count: 1, failures: ["gone: not found"] }) },
    );

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({ count: 1, failures: ["gone: not found"] });
  });
});
