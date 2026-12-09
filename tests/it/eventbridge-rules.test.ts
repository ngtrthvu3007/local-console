import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  CreateEventBusCommand,
  DeleteEventBusCommand,
  DeleteRuleCommand,
  DescribeRuleCommand,
  DisableRuleCommand,
  EnableRuleCommand,
  EventBridgeClient,
  PutEventsCommand,
  PutRuleCommand,
  PutTargetsCommand,
  RemoveTargetsCommand,
  TestEventPatternCommand,
} from "@aws-sdk/client-eventbridge";
import {
  CreateStreamCommand,
  DeleteStreamCommand,
  DescribeStreamCommand,
  GetRecordsCommand,
  GetShardIteratorCommand,
  KinesisClient,
} from "@aws-sdk/client-kinesis";
import { NodeHttpHandler } from "@smithy/node-http-handler";
import { ACCOUNT_ID, consoleConfig, uniqueName, viaConsole, waitFor } from "./helpers.ts";

const ruleName = uniqueName("rule");
const scheduleRuleName = uniqueName("sched");
const busName = uniqueName("rbus");
const kinesisRuleName = uniqueName("kin-rule");
const streamName = uniqueName("kin-stream");
const KINESIS_SOURCE = "lc.it.kinesis";
const KINESIS_TARGET_ID = "stream";
const ROLE_ARN = `arn:aws:iam::${ACCOUNT_ID}:role/lc-it-role`;

let region: string;
let events: EventBridgeClient;
let kinesis: KinesisClient;

// Same as the console's wrapSampleEvent: TestEventPattern requires every envelope field
const envelope = (event: object) =>
  JSON.stringify({
    id: "e1",
    account: ACCOUNT_ID,
    time: new Date().toISOString(),
    region,
    resources: [],
    ...event,
  });

const test = async (pattern: object, event: object) =>
  (
    await events.send(
      new TestEventPatternCommand({
        EventPattern: JSON.stringify(pattern),
        Event: envelope(event),
      }),
    )
  ).Result;

beforeAll(async () => {
  region = (await consoleConfig()).region;
  events = new EventBridgeClient(viaConsole(region));
  kinesis = new KinesisClient({ ...viaConsole(region), requestHandler: new NodeHttpHandler() });
  await events.send(new CreateEventBusCommand({ Name: busName }));
});

afterAll(async () => {
  await events.send(new DeleteRuleCommand({ Name: ruleName })).catch(() => {});
  await events.send(new DeleteRuleCommand({ Name: scheduleRuleName })).catch(() => {});
  await events
    .send(new DeleteRuleCommand({ Name: ruleName, EventBusName: busName }))
    .catch(() => {});
  await events.send(new DeleteEventBusCommand({ Name: busName })).catch(() => {});
  await events
    .send(new RemoveTargetsCommand({ Rule: kinesisRuleName, Ids: [KINESIS_TARGET_ID] }))
    .catch(() => {});
  await events.send(new DeleteRuleCommand({ Name: kinesisRuleName })).catch(() => {});
  await kinesis.send(new DeleteStreamCommand({ StreamName: streamName })).catch(() => {});
});

describe("TestEventPattern", () => {
  it("matches and rejects an event by source", async () => {
    expect(
      await test({ source: ["lc.it"] }, { source: "lc.it", "detail-type": "X", detail: {} }),
    ).toBe(true);
    expect(
      await test({ source: ["lc.it"] }, { source: "other", "detail-type": "X", detail: {} }),
    ).toBe(false);
  });

  it("matches nested detail fields", async () => {
    const event = { source: "lc.it", "detail-type": "X", detail: { order: { status: "paid" } } };
    expect(await test({ detail: { order: { status: ["paid"] } } }, event)).toBe(true);
    expect(await test({ detail: { order: { status: ["new"] } } }, event)).toBe(false);
  });

  it("matches numeric operators", async () => {
    const pattern = { detail: { n: [{ numeric: [">", 0, "<=", 5] }] } };
    const event = (n: number) => ({ source: "lc.it", "detail-type": "X", detail: { n } });
    expect(await test(pattern, event(3))).toBe(true);
    expect(await test(pattern, event(6))).toBe(false);
  });

  it("matches wildcard patterns", async () => {
    const pattern = { detail: { name: [{ wildcard: "a*" }] } };
    const event = (name: string) => ({ source: "lc.it", "detail-type": "X", detail: { name } });
    expect(await test(pattern, event("abc"))).toBe(true);
    expect(await test(pattern, event("xbc"))).toBe(false);
  });
});

describe("rule on the default bus", () => {
  it("keeps the RoleArn when the rule is saved again without it (edit merge)", async () => {
    await events.send(
      new PutRuleCommand({
        Name: ruleName,
        EventPattern: JSON.stringify({ source: ["lc.it"] }),
        RoleArn: ROLE_ARN,
        Description: "first",
      }),
    );
    const before = await events.send(new DescribeRuleCommand({ Name: ruleName }));
    expect(before.RoleArn).toBe(ROLE_ARN);

    // Rule edits from the console: request = RoleArn read from DescribeRule + the form fields
    await events.send(
      new PutRuleCommand({
        Name: ruleName,
        EventPattern: JSON.stringify({ source: ["lc.it.changed"] }),
        Description: "second",
        State: "ENABLED",
        RoleArn: before.RoleArn,
      }),
    );
    const after = await events.send(new DescribeRuleCommand({ Name: ruleName }));
    expect(after.RoleArn).toBe(ROLE_ARN);
    expect(after.Description).toBe("second");
    expect(after.EventPattern).toContain("lc.it.changed");
  });

  it("disables and enables a rule", async () => {
    await events.send(new DisableRuleCommand({ Name: ruleName }));
    expect((await events.send(new DescribeRuleCommand({ Name: ruleName }))).State).toBe("DISABLED");
    await events.send(new EnableRuleCommand({ Name: ruleName }));
    expect((await events.send(new DescribeRuleCommand({ Name: ruleName }))).State).toBe("ENABLED");
  });

  it("creates a rate rule and reads the schedule back", async () => {
    await events.send(
      new PutRuleCommand({ Name: scheduleRuleName, ScheduleExpression: "rate(5 minutes)" }),
    );
    const rule = await events.send(new DescribeRuleCommand({ Name: scheduleRuleName }));
    expect(rule.ScheduleExpression).toBe("rate(5 minutes)");
    expect(rule.EventPattern).toBeUndefined();
  });
});

describe("rule on a custom bus", () => {
  // AWS rule: scheduled rules only exist on the default bus; the console blocks it in the form
  it("DescribeRule needs the bus name", async () => {
    await events.send(
      new PutRuleCommand({
        Name: ruleName,
        EventBusName: busName,
        EventPattern: JSON.stringify({ source: ["lc.it"] }),
      }),
    );
    const rule = await events.send(
      new DescribeRuleCommand({ Name: ruleName, EventBusName: busName }),
    );
    expect(rule.Name).toBe(ruleName);
  });
});

describe("rule with a Kinesis target", () => {
  it("delivers a matching event to the stream", async () => {
    await kinesis.send(new CreateStreamCommand({ StreamName: streamName, ShardCount: 1 }));
    const stream = await waitFor("stream active", async () => {
      const { StreamDescription } = await kinesis.send(
        new DescribeStreamCommand({ StreamName: streamName }),
      );
      return StreamDescription?.StreamStatus === "ACTIVE" ? StreamDescription : undefined;
    });
    await events.send(
      new PutRuleCommand({
        Name: kinesisRuleName,
        EventPattern: JSON.stringify({ source: [KINESIS_SOURCE] }),
      }),
    );
    await events.send(
      new PutTargetsCommand({
        Rule: kinesisRuleName,
        Targets: [{ Id: KINESIS_TARGET_ID, Arn: stream.StreamARN }],
      }),
    );

    const marker = uniqueName("evt");
    await events.send(
      new PutEventsCommand({
        Entries: [{ Source: KINESIS_SOURCE, DetailType: "X", Detail: JSON.stringify({ marker }) }],
      }),
    );

    const { ShardIterator } = await kinesis.send(
      new GetShardIteratorCommand({
        StreamName: streamName,
        ShardId: stream.Shards?.[0]?.ShardId,
        ShardIteratorType: "TRIM_HORIZON",
      }),
    );
    const data = await waitFor("event in the stream", async () => {
      const { Records = [] } = await kinesis.send(new GetRecordsCommand({ ShardIterator }));
      const texts = Records.map((record) => new TextDecoder().decode(record.Data));
      return texts.find((text) => text.includes(marker));
    });
    expect(JSON.parse(data)).toMatchObject({ source: KINESIS_SOURCE, detail: { marker } });
  });
});
