import { describe, expect, it } from "vitest";
import {
  CDK_BOOTSTRAP_OUTPUT,
  CDK_EDIT_LOCK_REASON,
  CDK_METADATA_TYPE,
  DELETE_COMPLETE_STATUS,
  DELETE_FAILED_STATUS,
  LOADING_EDIT_LOCK_REASON,
  NESTED_STACK_TYPE,
  NO_UPDATES_MESSAGE,
  REVIEW_IN_PROGRESS_STATUS,
  RUNNING_EDIT_LOCK_REASON,
  TLS_ERROR_MARKERS,
} from "#services/cloudformation/constants.ts";
import {
  editLockReason,
  isCdkStack,
  isFailed,
  isNoUpdatesError,
  isRunning,
  needsTls,
  statusGroup,
} from "#services/cloudformation/status.ts";

const QUEUE = { ResourceType: "AWS::SQS::Queue" };
const CDK = { ResourceType: CDK_METADATA_TYPE };
const BOOTSTRAP = { OutputKey: CDK_BOOTSTRAP_OUTPUT };
const DONE = { StackStatus: "CREATE_COMPLETE" };

describe("isRunning", () => {
  it.each([
    ["CREATE_IN_PROGRESS", true],
    ["UPDATE_ROLLBACK_COMPLETE_CLEANUP_IN_PROGRESS", true],
    [REVIEW_IN_PROGRESS_STATUS, false],
    ["CREATE_COMPLETE", false],
    ["", false],
  ])("%j → %s", (status, running) => expect(isRunning(status)).toBe(running));

  it("is false without a status", () => {
    expect(isRunning()).toBe(false);
    expect(isRunning(undefined)).toBe(false);
  });
});

describe("isFailed", () => {
  it.each([
    [DELETE_FAILED_STATUS, true],
    ["UPDATE_ROLLBACK_FAILED", true],
    [DELETE_COMPLETE_STATUS, false],
    ["CREATE_IN_PROGRESS", false],
  ])("%j → %s", (status, failed) => expect(isFailed(status)).toBe(failed));

  it("is false without a status", () => {
    expect(isFailed()).toBe(false);
  });
});

describe("needsTls", () => {
  it("is true only when every TLS marker is in the reason", () => {
    expect(needsTls(`connect ${TLS_ERROR_MARKERS.join(" 127.0.0.1")}`)).toBe(true);
    expect(needsTls(`connect ${TLS_ERROR_MARKERS[0]} 127.0.0.1:4566`)).toBe(false);
    expect(needsTls(`timeout 127.0.0.1${TLS_ERROR_MARKERS[1]}`)).toBe(false);
  });

  it("is false without a reason", () => {
    expect(needsTls()).toBe(false);
  });
});

describe("isCdkStack", () => {
  it("knows a CDK stack by its metadata resource", () => {
    expect(isCdkStack([QUEUE, CDK])).toBe(true);
    expect(isCdkStack([CDK], [])).toBe(true);
  });

  it("knows the CDK bootstrap stack by its output", () => {
    expect(isCdkStack([QUEUE], [{ OutputKey: "BucketName" }, BOOTSTRAP])).toBe(true);
  });

  it("is false with neither, also when outputs are left out", () => {
    expect(isCdkStack([QUEUE])).toBe(false);
    expect(isCdkStack([], [{ OutputKey: "BucketName" }, {}])).toBe(false);
    expect(isCdkStack([{}])).toBe(false);
  });
});

describe("editLockReason", () => {
  it("locks a stack that is in progress, change-set review included, even while loading", () => {
    expect(editLockReason({ StackStatus: "UPDATE_IN_PROGRESS" }, [QUEUE])).toBe(
      RUNNING_EDIT_LOCK_REASON,
    );
    expect(editLockReason({ StackStatus: REVIEW_IN_PROGRESS_STATUS }, undefined)).toBe(
      RUNNING_EDIT_LOCK_REASON,
    );
  });

  it("locks while the stack or its resources are loading", () => {
    expect(editLockReason(undefined, [QUEUE])).toBe(LOADING_EDIT_LOCK_REASON);
    expect(editLockReason(DONE, undefined)).toBe(LOADING_EDIT_LOCK_REASON);
    expect(editLockReason(undefined, undefined)).toBe(LOADING_EDIT_LOCK_REASON);
    expect(editLockReason({}, [QUEUE])).toBeUndefined();
  });

  it("locks CDK stacks, by resource or by bootstrap output", () => {
    expect(editLockReason(DONE, [QUEUE, CDK])).toBe(CDK_EDIT_LOCK_REASON);
    expect(editLockReason({ ...DONE, Outputs: [BOOTSTRAP] }, [QUEUE])).toBe(CDK_EDIT_LOCK_REASON);
  });

  it("leaves other finished stacks editable", () => {
    expect(editLockReason(DONE, [QUEUE, { ResourceType: NESTED_STACK_TYPE }])).toBeUndefined();
    expect(editLockReason(DONE, [])).toBeUndefined();
  });
});

describe("isNoUpdatesError", () => {
  it("is true for an Error carrying the no-updates message", () => {
    expect(isNoUpdatesError(new Error(`${NO_UPDATES_MESSAGE}.`))).toBe(true);
  });

  it("is false for other errors and for values that are not Errors", () => {
    expect(isNoUpdatesError(new Error("Template format error"))).toBe(false);
    expect(isNoUpdatesError(NO_UPDATES_MESSAGE)).toBe(false);
    expect(isNoUpdatesError({ message: NO_UPDATES_MESSAGE })).toBe(false);
    expect(isNoUpdatesError(undefined)).toBe(false);
  });
});

describe("statusGroup", () => {
  it.each([
    ["CREATE_IN_PROGRESS", "in-progress"],
    [REVIEW_IN_PROGRESS_STATUS, "in-progress"],
    [DELETE_FAILED_STATUS, "error"],
    ["UPDATE_ROLLBACK_FAILED", "error"],
    ["ROLLBACK_COMPLETE", "error"],
    ["UPDATE_ROLLBACK_COMPLETE", "error"],
    [DELETE_COMPLETE_STATUS, "success"],
    ["IMPORT_COMPLETE", "success"],
    ["DELETE_SKIPPED", "success"],
    ["SOMETHING_NEW", "info"],
    ["", "info"],
  ])("%j → %s", (status, group) => expect(statusGroup(status)).toBe(group));

  it("is info without a status", () => {
    expect(statusGroup()).toBe("info");
  });
});
