import type { CloudFormationClient } from "@aws-sdk/client-cloudformation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEPLOY_WAIT_MAX_POLLS } from "#services/cloudformation/constants.ts";
import { waitForStack } from "#services/cloudformation/operations/stacks.ts";

function clientAnswering(statuses: string[]) {
  const send = vi.fn(async () => ({
    Stacks: [{ StackName: "app", StackStatus: statuses.shift() ?? "CREATE_IN_PROGRESS" }],
  }));
  return { client: { send } as unknown as CloudFormationClient, send };
}

describe("waitForStack", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("waits until the stack settles", async () => {
    const { client, send } = clientAnswering(["CREATE_IN_PROGRESS", "ROLLBACK_COMPLETE"]);
    const waiting = waitForStack(client, "app");
    await vi.runAllTimersAsync();

    expect((await waiting).StackStatus).toBe("ROLLBACK_COMPLETE");
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("gives up with the running status, so the caller isn't kept waiting", async () => {
    const { client, send } = clientAnswering([]);
    const waiting = waitForStack(client, "app");
    await vi.runAllTimersAsync();

    expect((await waiting).StackStatus).toBe("CREATE_IN_PROGRESS");
    expect(send).toHaveBeenCalledTimes(DEPLOY_WAIT_MAX_POLLS);
  });
});
