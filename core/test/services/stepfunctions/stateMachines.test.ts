import { describe, expect, it } from "vitest";
import { logGroupOfLogging } from "#services/stepfunctions/stateMachines.ts";

const destinations = [
  {
    cloudWatchLogsLogGroup: {
      logGroupArn: "arn:aws:logs:us-east-1:000000000000:log-group:/aws/vendedlogs/states/orders:*",
    },
  },
];

describe("logGroupOfLogging", () => {
  it("reads the log group name from its ARN", () => {
    expect(logGroupOfLogging({ level: "ALL", destinations })).toBe("/aws/vendedlogs/states/orders");
  });

  it("is undefined when logging is off or not set", () => {
    expect(logGroupOfLogging({ level: "OFF", destinations })).toBeUndefined();
    expect(logGroupOfLogging({ level: "ALL", destinations: [] })).toBeUndefined();
    expect(logGroupOfLogging()).toBeUndefined();
  });
});
