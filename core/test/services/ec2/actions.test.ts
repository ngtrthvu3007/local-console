import { EC2Client, StopInstancesCommand } from "@aws-sdk/client-ec2";
import { describe, expect, it, vi } from "vitest";
import { INSTANCE_STATES } from "#services/ec2/constants.ts";
import { runInstanceAction } from "#services/ec2/operations/instances.ts";

const clientWith = (state: string) => {
  const client = new EC2Client({ region: "us-east-1" });
  const send = vi
    .spyOn(client, "send")
    .mockImplementation((async (command: object) =>
      command.constructor.name === "DescribeInstancesCommand"
        ? { Reservations: [{ Instances: [{ InstanceId: "i-1", State: { Name: state } }] }] }
        : {}) as never);
  return { client, send };
};

const sentCommands = (
  send: ReturnType<typeof clientWith>["send"],
  type: new (input: never) => object,
) => send.mock.calls.filter(([command]) => command instanceof type);

describe("runInstanceAction", () => {
  it("rejects an unknown instance without sending the command", async () => {
    const { client, send } = clientWith(INSTANCE_STATES.running);
    await expect(runInstanceAction(client, { id: "i-x", action: "stop" })).rejects.toThrow(
      "Instance i-x not found.",
    );
    expect(sentCommands(send, StopInstancesCommand)).toHaveLength(0);
  });

  it("rejects an action the state doesn't allow", async () => {
    const { client, send } = clientWith(INSTANCE_STATES.running);
    await expect(runInstanceAction(client, { id: "i-1", action: "start" })).rejects.toThrow(
      "Can't start i-1: the instance is running.",
    );
    expect(send).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["reboot", INSTANCE_STATES.stopped, "Can't reboot i-1: the instance is stopped."],
    ["terminate", INSTANCE_STATES.terminated, "Can't terminate i-1: the instance is terminated."],
  ] as const)("rejects %s when the instance is %s", async (action, state, message) => {
    const { client, send } = clientWith(state);
    await expect(runInstanceAction(client, { id: "i-1", action })).rejects.toThrow(message);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("sends the command when the state allows it", async () => {
    const { client, send } = clientWith(INSTANCE_STATES.running);
    await runInstanceAction(client, { id: "i-1", action: "stop" });
    expect(sentCommands(send, StopInstancesCommand)).toHaveLength(1);
  });
});
