import { describe, expect, it } from "vitest";
import {
  exitCodeText,
  runTaskOutcome,
  shellCommand,
  withDefaultNetwork,
} from "#services/ecs/tasks.ts";

describe("runTaskOutcome", () => {
  it("returns no failures when the response has none", () => {
    const tasks = [{ taskArn: "arn:aws:ecs:r:0:task/app/a" }];
    expect(runTaskOutcome({ tasks })).toEqual({ tasks, count: 1, failures: [] });
  });

  it("throws when the response has no tasks at all", () => {
    expect(() => runTaskOutcome({ failures: [{ arn: "a", detail: "d" }] })).toThrow("a: d");
    expect(() => runTaskOutcome({})).toThrow();
  });
});

describe("exitCodeText", () => {
  it("is undefined without containers", () => {
    expect(exitCodeText({})).toBeUndefined();
  });
});

describe("shellCommand", () => {
  const runtimeId = "d56c3ff90ce4a1b2c3d4e5f60718293a4b5c6d7e8f90";

  it("opens a shell in a running container by its short ID", () => {
    expect(shellCommand({ lastStatus: "RUNNING", runtimeId })).toBe(
      "docker exec -it d56c3ff90ce4 sh",
    );
  });

  it("is undefined when there is no container to open", () => {
    expect(shellCommand({ lastStatus: "PENDING", runtimeId })).toBeUndefined();
    expect(shellCommand({ lastStatus: "STOPPED", runtimeId })).toBeUndefined();
    expect(shellCommand({ lastStatus: "RUNNING" })).toBeUndefined();
  });
});

describe("withDefaultNetwork", () => {
  const defaults = { subnets: ["subnet-d"], securityGroups: ["sg-d"] };

  it("fills an empty network from the defaults", () => {
    expect(withDefaultNetwork({ name: "a", subnets: [], securityGroups: [] }, defaults)).toEqual({
      name: "a",
      ...defaults,
    });
  });

  it("keeps a network that has a subnet", () => {
    const values = { subnets: ["subnet-1"], securityGroups: [] };
    expect(withDefaultNetwork(values, defaults)).toBe(values);
  });
});
