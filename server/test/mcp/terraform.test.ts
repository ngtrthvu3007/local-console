import { describe, expect, it } from "vitest";
import {
  ENCRYPTED_STATE_MESSAGE,
  FRESH_LOCK_HINT,
  lockChangedMessage,
  NO_STATE_MESSAGE,
  NOT_A_LOCK_MESSAGE,
  NOT_LOCKED_MESSAGE,
  type StateLock,
} from "@localconsole/core/terraform";
import { DEFAULT_GROUPS, MCP_PAGE_SIZE } from "../../src/mcp/constants.ts";
import { TERRAFORM_TOOLS } from "../../src/mcp/tools/terraform.ts";
import { toolKit } from "./toolKit.ts";

const { namesWith, messagesOf, run: kitRun } = toolKit(TERRAFORM_TOOLS);

const READ = "terraform_read_state";
const UNLOCK = "terraform_force_unlock";
const BUCKET = "tf-state";
const KEY = "app/terraform.tfstate";
const REGION = "us-east-1";
const OTHER_REGION = "ap-southeast-1";
const MINUTE_MS = 60_000;

const run = (name: string, input: unknown, terraform: object) =>
  kitRun(name, input, { terraform, region: REGION });

const lockAt = (ageMinutes: number): StateLock => ({
  id: "d10f9b9d",
  operation: "OperationTypeApply",
  who: "root@host",
  version: "1.17.2",
  created: new Date(Date.now() - ageMinutes * MINUTE_MS),
  path: `${BUCKET}/${KEY}`,
});
const parsed = {
  encrypted: false,
  terraformVersion: "1.17.2",
  serial: 1,
  resources: [
    { address: "aws_sqs_queue.a", mode: "managed", type: "aws_sqs_queue", id: "q", href: "/sqs/q" },
    {
      address: "aws_sqs_queue.b",
      mode: "managed",
      type: "aws_sqs_queue",
      id: "q2",
      region: REGION,
      href: "/sqs/q2",
    },
    {
      address: "aws_sqs_queue.c",
      mode: "managed",
      type: "aws_sqs_queue",
      id: "q3",
      region: OTHER_REGION,
      href: "/sqs/q3",
    },
    { address: "data.aws_caller_identity.me", mode: "data", type: "aws_caller_identity" },
  ],
  outputs: [
    { name: "account", sensitive: false },
    { name: "password", sensitive: true },
  ],
};
const detail = (extra: object) => ({ bucket: BUCKET, key: KEY, workspace: "default", ...extra });
const getState = (value: object) => ({ getState: async () => value });
const dataOf = (result: { structuredContent?: Record<string, any> }) => result.structuredContent!;

describe("Terraform tools", () => {
  it("has the 2 tools, one read only", () => {
    expect(TERRAFORM_TOOLS.tools.map((item) => item.name)).toEqual([READ, UNLOCK]);
    expect(DEFAULT_GROUPS).toContain(TERRAFORM_TOOLS.id);
    expect(namesWith("readOnlyHint")).toEqual([READ]);
    expect(namesWith("destructiveHint")).toEqual([UNLOCK]);
  });

  it("validates bucket, key, lockId and unknown fields", () => {
    expect(messagesOf(READ, { method: "get" })).toEqual([
      'Enter bucket for method "get".',
      'Enter key for method "get".',
    ]);
    expect(messagesOf(READ, { method: "resources", bucket: BUCKET })).toEqual([
      'Enter key for method "resources".',
    ]);
    expect(messagesOf(READ, { method: "list" })).toBeUndefined();
    const wrong = messagesOf(READ, { method: "get", bucket: BUCKET, key: `${KEY}.tflock` });
    expect(wrong).toEqual([
      "Send the state key, which ends with .tfstate, like app/terraform.tfstate.",
    ]);
    expect(messagesOf(UNLOCK, { bucket: BUCKET, key: KEY })).toEqual([expect.any(String)]);
    expect(messagesOf(UNLOCK, { bucket: BUCKET, key: KEY, lockId: " " })).toEqual([
      "Enter lockId.",
    ]);
    expect(messagesOf(UNLOCK, { bucket: BUCKET, key: KEY, lockId: "x", extra: 1 })).toEqual([
      expect.stringContaining("extra"),
    ]);
  });

  it("lists rows without the lock id, marks lock-only keys", async () => {
    const created = new Date("2026-12-10T07:16:10.972Z");
    const result = await run(
      READ,
      { method: "list" },
      {
        listStates: async () => [
          {
            bucket: BUCKET,
            key: KEY,
            workspace: "default",
            hasState: true,
            lastModified: new Date("2026-12-10T07:16:12.000Z"),
            lock: { ...lockAt(0), created },
          },
          { bucket: BUCKET, key: "b.tfstate", workspace: "default", hasState: false },
          {
            bucket: BUCKET,
            key: "c.tfstate",
            workspace: "default",
            hasState: false,
            lockError: NOT_A_LOCK_MESSAGE,
          },
        ],
      },
    );
    const [first, second, third] = dataOf(result).items;
    expect(first).toEqual({
      bucket: BUCKET,
      key: KEY,
      workspace: "default",
      updatedAt: "2026-12-10T07:16:12.000Z",
      lock: { who: "root@host", operation: "OperationTypeApply", createdAt: created.toISOString() },
    });
    expect(second).toEqual({
      bucket: BUCKET,
      key: "b.tfstate",
      workspace: "default",
      noState: true,
    });
    expect(third).toMatchObject({ key: "c.tfstate", lockError: NOT_A_LOCK_MESSAGE });
  });

  it("gives the lock of a broken state, so it can be unlocked", async () => {
    const broken = {
      getState: async () => {
        throw new Error("Not a Terraform state.");
      },
    };
    const input = { method: "get", bucket: BUCKET, key: KEY };

    const locked = await run(READ, input, { ...broken, getLock: async () => lockAt(0) });
    expect(dataOf(locked)).toMatchObject({
      stateError: "Not a Terraform state.",
      lock: { id: lockAt(0).id },
    });

    const unlocked = await run(READ, input, { ...broken, getLock: async () => undefined });
    expect(unlocked.isError).toBe(true);
  });

  it("pages list by 50", async () => {
    const rows = Array.from({ length: MCP_PAGE_SIZE + 1 }, (_, index) => ({
      bucket: BUCKET,
      key: `k${index}.tfstate`,
      workspace: "default",
      hasState: true,
    }));
    const data = dataOf(await run(READ, { method: "list" }, { listStates: async () => rows }));
    expect(data.items).toHaveLength(MCP_PAGE_SIZE);
    expect(data.nextToken).toBe(String(MCP_PAGE_SIZE));
  });

  it("gets a summary with counts, outputs and the lock id", async () => {
    const result = await run(
      READ,
      { method: "get", bucket: BUCKET, key: KEY },
      getState(detail({ state: parsed, lock: lockAt(60) })),
    );
    const data = dataOf(result);
    expect(data).toMatchObject({
      terraformVersion: "1.17.2",
      serial: 1,
      resourceCount: 3,
      dataSourceCount: 1,
      outputs: [{ name: "account" }, { name: "password", sensitive: true }],
      lock: { id: "d10f9b9d" },
    });
    expect(data.hint).toBeUndefined();
  });

  it("gets the lock error of a broken lock", async () => {
    const data = dataOf(
      await run(
        READ,
        { method: "get", bucket: BUCKET, key: KEY },
        getState(detail({ state: parsed, lockError: NOT_A_LOCK_MESSAGE })),
      ),
    );

    expect(data.lockError).toBe(NOT_A_LOCK_MESSAGE);
    expect(data.lock).toBeUndefined();
  });

  it("hints on a fresh lock, flags encrypted and lock-only", async () => {
    const fresh = await run(
      READ,
      { method: "get", bucket: BUCKET, key: KEY },
      getState(detail({ state: parsed, lock: lockAt(1) })),
    );
    expect(dataOf(fresh).hint).toBe(FRESH_LOCK_HINT);

    const encrypted = dataOf(
      await run(
        READ,
        { method: "get", bucket: BUCKET, key: KEY },
        getState(detail({ state: { encrypted: true } })),
      ),
    );
    expect(encrypted.encrypted).toBe(true);
    expect(encrypted.resourceCount).toBeUndefined();

    const lockOnly = dataOf(
      await run(
        READ,
        { method: "get", bucket: BUCKET, key: KEY },
        getState(detail({ lock: lockAt(60) })),
      ),
    );
    expect(lockOnly.noState).toBe(true);
    expect(lockOnly.lock.id).toBe("d10f9b9d");
  });

  it("lists resources with links only in the server region", async () => {
    const result = await run(
      READ,
      { method: "resources", bucket: BUCKET, key: KEY },
      getState(detail({ state: parsed })),
    );
    const data = dataOf(result);
    const [noRegion, same, other, data1] = data.items;
    expect(noRegion.consoleUrl).toBe("/sqs/q");
    expect(same.consoleUrl).toBe("/sqs/q2");
    expect(other.consoleUrl).toBeUndefined();
    expect(data1).toMatchObject({ mode: "data" });
    expect(data1.consoleUrl).toBeUndefined();
    expect(data.hint).toContain(REGION);
  });

  it("gives no hint when every resource is in the server region", async () => {
    const inRegionOnly = { ...parsed, resources: parsed.resources.slice(0, 2) };
    const result = await run(
      READ,
      { method: "resources", bucket: BUCKET, key: KEY },
      getState(detail({ state: inRegionOnly })),
    );
    expect(dataOf(result).hint).toBeUndefined();
  });

  it("errors on resources of an encrypted or lock-only state", async () => {
    const input = { method: "resources", bucket: BUCKET, key: KEY };
    const encrypted = await run(READ, input, getState(detail({ state: { encrypted: true } })));
    expect(encrypted.isError).toBe(true);
    expect(encrypted.content[0].text).toContain(ENCRYPTED_STATE_MESSAGE);
    const lockOnly = await run(READ, input, getState(detail({ lock: lockAt(60) })));
    expect(lockOnly.isError).toBe(true);
    expect(lockOnly.content[0].text).toContain(NO_STATE_MESSAGE);
  });

  it("unlocks, and reports a changed or missing lock", async () => {
    const input = { bucket: BUCKET, key: KEY, lockId: "d10f9b9d" };
    const done = await run(UNLOCK, input, { forceUnlock: async () => undefined });
    expect(dataOf(done)).toMatchObject({ bucket: BUCKET, key: KEY, unlocked: true });

    const held = { ...lockAt(60), id: "new-secret-id" };
    const changed = await run(UNLOCK, input, {
      forceUnlock: async () => {
        throw new Error(lockChangedMessage(held));
      },
    });
    expect(changed.isError).toBe(true);
    expect(changed.content[0].text).toContain("root@host");
    expect(changed.content[0].text).toContain("OperationTypeApply");
    expect(changed.content[0].text).not.toContain("new-secret-id");

    const missing = await run(UNLOCK, input, {
      forceUnlock: async () => {
        throw new Error(NOT_LOCKED_MESSAGE);
      },
    });
    expect(missing.isError).toBe(true);
    expect(missing.content[0].text).toContain("Not locked");
  });
});
