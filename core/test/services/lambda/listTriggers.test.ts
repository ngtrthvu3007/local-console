import { describe, expect, it } from "vitest";
import { listTriggers, type TriggerServices } from "#services/lambda/operations/triggers.ts";

const FUNCTION = {
  name: "report",
  arn: "arn:aws:lambda:ap-southeast-1:000000000000:function:report",
};
const POLICY = JSON.stringify({
  Statement: [
    {
      Principal: { Service: "apigateway.amazonaws.com" },
      Condition: {
        ArnLike: {
          "AWS:SourceArn": "arn:aws:execute-api:ap-southeast-1:000000000000:a1/*/GET/items",
        },
      },
    },
  ],
});
const definitionCalling = (functionName: string) =>
  JSON.stringify({
    States: {
      Report: {
        Type: "Task",
        Resource: "arn:aws:states:::lambda:invoke",
        Parameters: { FunctionName: functionName },
      },
    },
  });
const fail = () => Promise.reject(new Error("unavailable"));

function services(overrides: { apigateway?: object; stepfunctions?: object }) {
  const fake = {
    lambda: { listMappings: async () => [], getPolicy: async () => POLICY },
    s3: { listBuckets: async () => [] },
    sns: { listSubscriptionsOfEndpoint: async () => [] },
    eventbridge: { listEventSources: async () => ({ rules: [], schedules: [] }) },
    cognito: { listPoolTriggers: async () => [] },
    secrets: { listRotatedSecrets: async () => [] },
    apigateway: { listApis: async () => ({ rows: [], failures: [] }), ...overrides.apigateway },
    stepfunctions: {
      listStateMachines: async () => [],
      ...overrides.stepfunctions,
    },
  };
  return fake as unknown as TriggerServices;
}

describe("listTriggers when a source fails", () => {
  it("keeps the permission rows when API Gateway can't list APIs", async () => {
    const rows = await listTriggers(services({ apigateway: { listApis: fail } }), FUNCTION);

    expect(rows).toEqual([
      expect.objectContaining({ source: "apigateway", details: "GET /items" }),
    ]);
  });

  it("keeps the permission rows when one API family fails", async () => {
    const listApis = async () => ({
      rows: [],
      failures: [{ family: "REST", error: new Error("unavailable") }],
    });
    const rows = await listTriggers(services({ apigateway: { listApis } }), FUNCTION);

    expect(rows).toEqual([
      expect.objectContaining({ source: "apigateway", details: "GET /items" }),
    ]);
  });

  it("drops only the state machines that fail, and keeps other rows when listing fails", async () => {
    const machines = [{ name: "gone" }, { name: "daily" }];
    const getStateMachine = (name: string) =>
      name === "gone" ? fail() : Promise.resolve({ definition: definitionCalling(FUNCTION.name) });

    const partial = await listTriggers(
      services({ stepfunctions: { listStateMachines: async () => machines, getStateMachine } }),
      FUNCTION,
    );
    const failed = await listTriggers(
      services({ stepfunctions: { listStateMachines: fail } }),
      FUNCTION,
    );

    expect(partial.filter((row) => row.source === "stepfunctions")).toEqual([
      expect.objectContaining({ resource: "daily", details: "Report" }),
    ]);
    expect(failed).toEqual([expect.objectContaining({ source: "apigateway" })]);
  });
});
