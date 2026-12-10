import { describe, expect, it } from "vitest";
import { STUB_REASON_MARKER } from "#services/cloudformation/constants.ts";
import { isStubReason, latestReasons, stubbedResources } from "#services/cloudformation/stub.ts";

const STUB_REASON = `Resource type AWS::AmazonMQ::Broker is not supported by Floci. It ${STUB_REASON_MARKER} for it.`;

describe("isStubReason", () => {
  it("is true when the reason carries the stub marker", () => {
    expect(isStubReason(STUB_REASON)).toBe(true);
  });

  it("is false for other reasons, an empty one or none", () => {
    expect(isStubReason("Property X is wrong")).toBe(false);
    expect(isStubReason("")).toBe(false);
    expect(isStubReason()).toBe(false);
    expect(isStubReason(undefined)).toBe(false);
  });
});

describe("latestReasons", () => {
  it("keeps the first (latest) reason of each resource", () => {
    const reasons = latestReasons([
      { LogicalResourceId: "Queue", ResourceStatusReason: "latest" },
      { LogicalResourceId: "Queue", ResourceStatusReason: "older" },
    ]);
    expect(reasons).toEqual(new Map([["Queue", "latest"]]));
  });

  it("skips events without a resource ID or a reason", () => {
    const reasons = latestReasons([
      { ResourceStatusReason: "no id" },
      { LogicalResourceId: "Queue" },
      { LogicalResourceId: "Queue", ResourceStatusReason: "" },
      { LogicalResourceId: "Queue", ResourceStatusReason: "older" },
    ]);
    expect(reasons).toEqual(new Map([["Queue", "older"]]));
  });

  it("is empty without events", () => {
    expect(latestReasons([]).size).toBe(0);
  });
});

describe("stubbedResources", () => {
  it("keeps resources whose latest reason is a stub, skipping those without an ID or reason", () => {
    const broker = { LogicalResourceId: "Broker" };
    const resources = [broker, { LogicalResourceId: "Queue" }, { LogicalResourceId: "Topic" }, {}];
    const reasons = new Map([
      ["Broker", STUB_REASON],
      ["Queue", "Property X is wrong"],
    ]);
    expect(stubbedResources(resources, reasons)).toEqual([broker]);
  });
});
