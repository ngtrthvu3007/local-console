import { describe, expect, it } from "vitest";
import { z } from "zod";
import { withAgentIssues } from "../../src/mcp/tool.ts";

describe("withAgentIssues", () => {
  const schema = withAgentIssues(
    z.object({
      bucket: z.string().min(1, "Choose a bucket."),
      name: z.string().min(3, "Too short."),
    }),
  );

  it("asks for the input where the form would say Choose, and keeps other messages", async () => {
    const result = await schema["~standard"].validate({ bucket: "", name: "a" });

    expect(result.issues?.map(({ path, message }) => ({ path, message }))).toEqual([
      { path: ["bucket"], message: "Send a valid value for bucket." },
      { path: ["name"], message: "Too short." },
    ]);
  });

  it("passes valid input through", async () => {
    const result = await schema["~standard"].validate({ bucket: "b", name: "abc" });

    expect(result).toEqual({ value: { bucket: "b", name: "abc" } });
  });
});
