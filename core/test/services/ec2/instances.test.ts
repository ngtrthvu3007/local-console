import { describe, expect, it } from "vitest";
import { INSTANCE_STATES } from "#services/ec2/constants.ts";
import { ACTION_ALLOWED, instanceId, isTransitional, stateOf } from "#services/ec2/instances.ts";

describe("instanceId", () => {
  it("reads the instance ID, empty without one", () => {
    expect(instanceId({ InstanceId: "i-1" })).toBe("i-1");
    expect(instanceId({})).toBe("");
  });
});

describe("stateOf", () => {
  it("reads the state name, empty without one", () => {
    expect(stateOf({ State: { Name: INSTANCE_STATES.running } })).toBe(INSTANCE_STATES.running);
    expect(stateOf({ State: {} })).toBe("");
    expect(stateOf({})).toBe("");
  });
});

describe("isTransitional", () => {
  it("is true while the instance moves between states", () => {
    for (const state of [
      INSTANCE_STATES.pending,
      INSTANCE_STATES.stopping,
      INSTANCE_STATES.shuttingDown,
    ]) {
      expect(isTransitional({ State: { Name: state } })).toBe(true);
    }
  });

  it("is false for settled or unknown states", () => {
    for (const state of [
      INSTANCE_STATES.running,
      INSTANCE_STATES.stopped,
      INSTANCE_STATES.terminated,
    ]) {
      expect(isTransitional({ State: { Name: state } })).toBe(false);
    }
    expect(isTransitional({})).toBe(false);
  });
});

describe("ACTION_ALLOWED", () => {
  it("doesn't reboot an instance that isn't running", () => {
    expect(ACTION_ALLOWED.reboot(INSTANCE_STATES.stopped)).toBe(false);
  });

  it("doesn't terminate an instance already shutting down", () => {
    expect(ACTION_ALLOWED.terminate(INSTANCE_STATES.shuttingDown)).toBe(false);
    expect(ACTION_ALLOWED.terminate(INSTANCE_STATES.running)).toBe(true);
  });
});
