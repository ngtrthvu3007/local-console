import { describe, expect, it } from "vitest";
import { exitCodeText, runTaskOutcome } from "#services/ecs/tasks.ts";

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
