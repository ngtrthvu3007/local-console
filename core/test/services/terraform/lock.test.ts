import { describe, expect, it } from "vitest";
import { lockOperationName, NOT_A_LOCK_MESSAGE, parseLock } from "#services/terraform/index.ts";
import { fixture, LOCK_FIXTURE, LOCK_NO_STATE_FIXTURE } from "./fixture.ts";

describe("parseLock", () => {
  it("reads a Terraform lock", () => {
    expect(parseLock(fixture(LOCK_FIXTURE))).toEqual({
      id: "d10f9b9d-2d25-1f63-e804-b94c71d23c8b",
      operation: "apply",
      who: "root@d44e38f6cc8e",
      version: "1.17.2",
      created: new Date("2026-12-10T07:16:10.972Z"),
      path: "lc-e2e-tf-state/app/terraform.tfstate",
    });
  });

  it("reads an OpenTofu lock left without a state", () => {
    const lock = parseLock(fixture(LOCK_NO_STATE_FIXTURE));

    expect(lock).toMatchObject({
      id: "1f788588-8063-64b3-2e1e-0b5888ceb61b",
      who: "root@d44e38f6cc8e",
      operation: "apply",
    });
    expect(lock.created).toBeInstanceOf(Date);
    expect(Number.isNaN(lock.created.getTime())).toBe(false);
  });

  it("rejects JSON that is not a lock with a clear message", () => {
    expect(() => parseLock('{"a":1}')).toThrow(NOT_A_LOCK_MESSAGE);
  });

  it("rejects text that is not JSON with a clear message", () => {
    expect(() => parseLock("{garbage")).toThrow(NOT_A_LOCK_MESSAGE);
  });
});

describe("lockOperationName", () => {
  it.each([
    ["OperationTypeApply", "apply"],
    ["OperationTypePlan", "plan"],
    ["custom-op", "custom-op"],
    ["OperationType", "OperationType"],
    ["", ""],
  ])("reads %j as %j", (operation, name) => {
    expect(lockOperationName(operation)).toBe(name);
  });
});
