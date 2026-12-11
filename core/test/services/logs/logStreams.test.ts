import { GetLogEventsCommand, type CloudWatchLogsClient } from "@aws-sdk/client-cloudwatch-logs";
import { describe, expect, it, vi } from "vitest";
import { getStreamEventsPage } from "#services/logs/operations/logStreams.ts";

const GROUP = "/my-app/api";
const STREAM = "main";
const EVENT = { timestamp: 1, message: "hello" };

const clientReturning = (response: { events: unknown[]; nextBackwardToken?: string }) => {
  const send = vi.fn().mockResolvedValue(response);
  return { client: { send } as unknown as CloudWatchLogsClient, send };
};

describe("getStreamEventsPage", () => {
  it("returns the backward token while older events remain", async () => {
    const { client } = clientReturning({ events: [EVENT], nextBackwardToken: "b/2" });
    const page = await getStreamEventsPage(client, { group: GROUP, stream: STREAM, token: "b/1" });
    expect(page.backwardToken).toBe("b/2");
  });

  it("drops the token on an empty page", async () => {
    const { client } = clientReturning({ events: [], nextBackwardToken: "b/2" });
    const page = await getStreamEventsPage(client, { group: GROUP, stream: STREAM, token: "b/1" });
    expect(page.backwardToken).toBeUndefined();
  });

  it("drops the token Floci sends back unchanged", async () => {
    const { client } = clientReturning({ events: [EVENT], nextBackwardToken: "b/1" });
    const page = await getStreamEventsPage(client, { group: GROUP, stream: STREAM, token: "b/1" });
    expect(page.backwardToken).toBeUndefined();
  });

  it("drops the token after a page shorter than limit", async () => {
    const { client } = clientReturning({ events: [EVENT, EVENT], nextBackwardToken: "b/0" });
    const short = await getStreamEventsPage(client, {
      group: GROUP,
      stream: STREAM,
      token: "b/1",
      limit: 5,
    });
    expect(short.backwardToken).toBeUndefined();
    const full = await getStreamEventsPage(client, {
      group: GROUP,
      stream: STREAM,
      token: "b/1",
      limit: 2,
    });
    expect(full.backwardToken).toBe("b/0");
  });

  it("sends limit only when given", async () => {
    const limited = clientReturning({ events: [EVENT], nextBackwardToken: "b/2" });
    await getStreamEventsPage(limited.client, {
      group: GROUP,
      stream: STREAM,
      token: "b/1",
      limit: 5,
    });
    const unlimited = clientReturning({ events: [EVENT], nextBackwardToken: "b/2" });
    await getStreamEventsPage(unlimited.client, { group: GROUP, stream: STREAM, token: "b/1" });

    const [limitedCommand] = limited.send.mock.calls[0];
    const [unlimitedCommand] = unlimited.send.mock.calls[0];
    expect(limitedCommand).toBeInstanceOf(GetLogEventsCommand);
    expect(limitedCommand.input.limit).toBe(5);
    expect(unlimitedCommand.input.limit).toBeUndefined();
  });
});
