import { describe, expect, it } from "vitest";
import { inBucketQueue, pendingBuckets } from "../../src/mcp/bucketQueue.ts";

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

describe("inBucketQueue", () => {
  it("runs tasks on the same bucket one after another", async () => {
    const steps: string[] = [];
    const task = (name: string) => async () => {
      steps.push(`${name} start`);
      await tick();
      steps.push(`${name} end`);
    };
    await Promise.all([inBucketQueue("a", task("1")), inBucketQueue("a", task("2"))]);
    expect(steps).toEqual(["1 start", "1 end", "2 start", "2 end"]);
  });

  it("runs tasks on different buckets side by side", async () => {
    const steps: string[] = [];
    const task = (name: string) => async () => {
      steps.push(`${name} start`);
      await tick();
      steps.push(`${name} end`);
    };
    await Promise.all([inBucketQueue("a", task("a")), inBucketQueue("b", task("b"))]);
    expect(steps.slice(0, 2)).toEqual(["a start", "b start"]);
  });

  it("still runs the next task when one fails, and empties the queue", async () => {
    const failed = inBucketQueue("a", async () => {
      throw new Error("boom");
    });
    const next = inBucketQueue("a", async () => "done");
    await expect(failed).rejects.toThrow("boom");
    await expect(next).resolves.toBe("done");
    expect(pendingBuckets()).toBe(0);
  });
});
