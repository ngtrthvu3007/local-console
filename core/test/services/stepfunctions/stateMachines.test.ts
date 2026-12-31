import { ListStateMachinesCommand, SFNClient } from "@aws-sdk/client-sfn";
import { describe, expect, it } from "vitest";
import {
  createStateMachine,
  updateStateMachine,
} from "#services/stepfunctions/operations/stateMachines.ts";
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

describe("saving a state machine", () => {
  const ARN = "arn:aws:states:us-east-1:000000000000:stateMachine:orders";
  const clientThatRecords = () => {
    const sent: object[] = [];
    const sfn = new SFNClient({ region: "us-east-1" });
    sfn.send = (async (command: { input: object }) => {
      if (command instanceof ListStateMachinesCommand)
        return { stateMachines: [{ name: "taken" }] };
      sent.push(command.input);
      return { stateMachineArn: ARN };
    }) as unknown as typeof sfn.send;
    return { sfn, sent };
  };

  it("sends the role AWS asks for when creating", async () => {
    const { sfn, sent } = clientThatRecords();
    const form = { name: "orders", type: "EXPRESS", definition: "{}" } as const;

    expect(await createStateMachine(sfn, form)).toBe(ARN);
    expect(sent).toEqual([{ ...form, roleArn: "arn:aws:iam::000000000000:role/lambda-role" }]);
  });

  it("refuses a name that is taken, whatever the definition", async () => {
    const { sfn, sent } = clientThatRecords();
    const form = { name: "taken", type: "STANDARD", definition: "{}" } as const;

    await expect(createStateMachine(sfn, form)).rejects.toThrow(
      "A state machine named taken already exists.",
    );
    expect(sent).toEqual([]);
  });

  it("sends only the definition when updating, so the role stays", async () => {
    const { sfn, sent } = clientThatRecords();
    await updateStateMachine(sfn, ARN, "{}");
    expect(sent).toEqual([{ stateMachineArn: ARN, definition: "{}" }]);
  });
});
