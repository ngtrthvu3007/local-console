import { NoSuchBucket, NoSuchKey, S3Client } from "@aws-sdk/client-s3";
import { describe, expect, it } from "vitest";
import {
  createTerraformService,
  isFreshLock,
  lockChangedMessage,
  lockKeyOf,
  NOT_A_LOCK_MESSAGE,
  NOT_A_STATE_MESSAGE,
  NOT_LOCKED_MESSAGE,
  STATE_NOT_FOUND_MESSAGE,
  TERRAFORM_INDEX_MAX_STATES,
  workspaceOf,
} from "#services/terraform/index.ts";
import { fixture, LOCK_FIXTURE, LOCK_NO_STATE_FIXTURE, STATE_FIXTURE } from "./fixture.ts";

const MINUTE_MS = 60_000;
const SECOND_MS = 1000;

type FakeObject = { body: string; lastModified?: Date };
type Sent = { name: string; input: Record<string, unknown> };

const missing = (error: typeof NoSuchBucket | typeof NoSuchKey) =>
  new error({ message: "gone", $metadata: {} });

/** Pages of ListObjectsV2 are 2 keys long so every list over 2 keys crosses a page. */
function fakeClient(buckets: Record<string, Record<string, FakeObject>>, gone: string[] = []) {
  const sent: Sent[] = [];
  const client = new S3Client({ region: "us-east-1" });
  client.send = (async (command: { constructor: { name: string }; input: Sent["input"] }) => {
    const name = command.constructor.name;
    sent.push({ name, input: command.input });
    const objects = buckets[String(command.input.Bucket)] ?? {};

    if (name === "ListBucketsCommand") {
      return { Buckets: [...gone, ...Object.keys(buckets)].map((Name) => ({ Name })) };
    }
    if (name === "ListObjectsV2Command") {
      if (gone.includes(String(command.input.Bucket))) throw missing(NoSuchBucket);
      const start = Number(command.input.ContinuationToken ?? 0);
      const prefix = String(command.input.Prefix ?? "");
      const keys = Object.keys(objects)
        .filter((key) => key.startsWith(prefix))
        .sort();
      const page = keys.slice(start, start + 2);
      const isTruncated = start + 2 < keys.length;
      return {
        Contents: page.map((Key) => ({ Key, LastModified: objects[Key].lastModified })),
        IsTruncated: isTruncated,
        NextContinuationToken: isTruncated ? String(start + 2) : undefined,
      };
    }
    if (name === "GetObjectCommand") {
      const object = objects[String(command.input.Key)];
      if (!object) throw missing(NoSuchKey);
      return { Body: { transformToString: async () => object.body } };
    }
    return {};
  }) as unknown as typeof client.send;

  return { client, sent };
}

const APP_STATE = "app/terraform.tfstate";
const LOCK_ID = "d10f9b9d-2d25-1f63-e804-b94c71d23c8b";
const HELD_LOCK = {
  id: LOCK_ID,
  operation: "OperationTypeApply",
  who: "root@d44e38f6cc8e",
  version: "1.17.2",
  created: new Date("2026-12-10T07:16:10.972Z"),
  path: "lc-e2e-tf-state/app/terraform.tfstate",
};
const FRESH_LOCK_KEY = "fresh/terraform.tfstate.tflock";
const BROKEN_LOCK_TEXT = "{garbage";

describe("workspaceOf", () => {
  it("reads the workspace from an env:/ key", () => {
    expect(workspaceOf("env:/staging/app/terraform.tfstate")).toBe("staging");
  });

  it("falls back to default", () => {
    expect(workspaceOf("app/terraform.tfstate")).toBe("default");
  });
});

describe("lockKeyOf", () => {
  it("appends .tflock to the state key", () => {
    expect(lockKeyOf(APP_STATE)).toBe("app/terraform.tfstate.tflock");
  });
});

describe("isFreshLock", () => {
  const created = new Date("2026-12-10T07:00:00Z");

  it("is not fresh at exactly 15 minutes", () => {
    expect(isFreshLock(created, new Date(created.getTime() + 15 * MINUTE_MS))).toBe(false);
  });

  it("is fresh at 14 minutes 59 seconds", () => {
    expect(
      isFreshLock(created, new Date(created.getTime() + 14 * MINUTE_MS + 59 * SECOND_MS)),
    ).toBe(true);
  });
});

describe("listStates", () => {
  const stateText = fixture(STATE_FIXTURE);

  it("follows every page and finds a state on page 2", async () => {
    const { client } = fakeClient({
      tf: {
        "a.txt": { body: "" },
        "b.txt": { body: "" },
        "z/terraform.tfstate": { body: stateText },
      },
    });

    const rows = await createTerraformService(client).listStates();

    expect(rows.map((row) => row.key)).toEqual(["z/terraform.tfstate"]);
  });

  it("skips a bucket deleted after ListBuckets and still lists the others", async () => {
    const { client } = fakeClient({ tf: { [APP_STATE]: { body: stateText } } }, ["gone"]);

    const rows = await createTerraformService(client).listStates();

    expect(rows.map((row) => row.bucket)).toEqual(["tf"]);
  });

  it("merges states and locks into rows sorted by bucket then key", async () => {
    const lastModified = new Date("2026-12-10T07:16:00Z");
    const { client } = fakeClient({
      tf: {
        [APP_STATE]: { body: stateText, lastModified },
        [`${APP_STATE}.tflock`]: { body: fixture(LOCK_FIXTURE) },
        [FRESH_LOCK_KEY]: { body: fixture(LOCK_NO_STATE_FIXTURE) },
        "notes.txt": { body: "hello" },
      },
    });

    const rows = await createTerraformService(client).listStates();

    expect(rows).toEqual([
      {
        bucket: "tf",
        key: APP_STATE,
        workspace: "default",
        hasState: true,
        lastModified,
        lock: expect.objectContaining({ id: "d10f9b9d-2d25-1f63-e804-b94c71d23c8b" }),
      },
      {
        bucket: "tf",
        key: "fresh/terraform.tfstate",
        workspace: "default",
        hasState: false,
        lock: expect.objectContaining({ id: "1f788588-8063-64b3-2e1e-0b5888ceb61b" }),
      },
    ]);
  });

  it("sorts rows by bucket then key", async () => {
    const { client } = fakeClient({
      z: { [APP_STATE]: { body: stateText } },
      tf: {
        [APP_STATE]: { body: stateText },
        "a/terraform.tfstate.tflock": { body: fixture(LOCK_NO_STATE_FIXTURE) },
      },
    });

    const rows = await createTerraformService(client).listStates();

    expect(rows.map(({ bucket, key }) => `${bucket}/${key}`)).toEqual([
      "tf/a/terraform.tfstate",
      `tf/${APP_STATE}`,
      `z/${APP_STATE}`,
    ]);
  });

  it("keeps a .tfstate key whose content is not a state in the list", async () => {
    const { client, sent } = fakeClient({ tf: { "bad.tfstate": { body: '{"a":1}' } } });

    const rows = await createTerraformService(client).listStates();

    expect(rows).toEqual([expect.objectContaining({ key: "bad.tfstate", hasState: true })]);
    expect(sent.filter((command) => command.name === "GetObjectCommand")).toHaveLength(0);
  });

  it("keeps the state row of a broken lock and the other buckets, with a lock error", async () => {
    const { client } = fakeClient({
      bad: {
        [APP_STATE]: { body: stateText },
        [`${APP_STATE}.tflock`]: { body: BROKEN_LOCK_TEXT },
      },
      good: { [APP_STATE]: { body: stateText } },
    });

    const rows = await createTerraformService(client).listStates();

    expect(rows).toEqual([
      expect.objectContaining({ bucket: "bad", key: APP_STATE, lockError: NOT_A_LOCK_MESSAGE }),
      expect.objectContaining({ bucket: "good", key: APP_STATE }),
    ]);
    expect(rows[0]).not.toHaveProperty("lock");
  });
});

describe("getState", () => {
  it("returns the parsed state and its lock", async () => {
    const { client } = fakeClient({
      tf: {
        [APP_STATE]: { body: fixture(STATE_FIXTURE) },
        [`${APP_STATE}.tflock`]: { body: fixture(LOCK_FIXTURE) },
      },
    });

    const detail = await createTerraformService(client).getState("tf", APP_STATE);

    expect(detail).toMatchObject({
      bucket: "tf",
      key: APP_STATE,
      workspace: "default",
      state: { encrypted: false, serial: 1 },
      lock: { who: "root@d44e38f6cc8e" },
    });
  });

  it("returns the lock alone when there is no state yet", async () => {
    const { client, sent } = fakeClient({
      tf: { [FRESH_LOCK_KEY]: { body: fixture(LOCK_NO_STATE_FIXTURE) } },
    });

    const detail = await createTerraformService(client).getState("tf", "fresh/terraform.tfstate");

    expect(detail.state).toBeUndefined();
    expect(detail.lock?.operation).toBe("OperationTypeApply");
    expect(sent.filter((command) => command.name === "GetObjectCommand")).toHaveLength(1);
  });

  it("rejects with not found when the bucket is gone", async () => {
    const { client } = fakeClient({}, ["tf"]);

    await expect(createTerraformService(client).getState("tf", APP_STATE)).rejects.toThrow(
      STATE_NOT_FOUND_MESSAGE,
    );
  });

  it("finds the state when other keys sort before it on the first list page", async () => {
    const { client } = fakeClient({
      tf: {
        "a.txt": { body: "" },
        "aa.txt": { body: "" },
        [APP_STATE]: { body: fixture(STATE_FIXTURE) },
      },
    });

    const detail = await createTerraformService(client).getState("tf", APP_STATE);

    expect(detail.state).toMatchObject({ encrypted: false, serial: 1 });
  });

  it("returns the state with a lock error when the lock is broken", async () => {
    const { client } = fakeClient({
      tf: {
        [APP_STATE]: { body: fixture(STATE_FIXTURE) },
        [`${APP_STATE}.tflock`]: { body: BROKEN_LOCK_TEXT },
      },
    });

    const detail = await createTerraformService(client).getState("tf", APP_STATE);

    expect(detail.state).toMatchObject({ encrypted: false, serial: 1 });
    expect(detail.lockError).toBe(NOT_A_LOCK_MESSAGE);
    expect(detail).not.toHaveProperty("lock");
  });

  it("sends no GetObject for a missing lock", async () => {
    const { client, sent } = fakeClient({ tf: { [APP_STATE]: { body: fixture(STATE_FIXTURE) } } });

    const detail = await createTerraformService(client).getState("tf", APP_STATE);

    expect(detail.lock).toBeUndefined();
    expect(sent.filter((command) => command.name === "GetObjectCommand")).toHaveLength(1);
  });

  it("rejects a key that holds JSON that is not a state", async () => {
    const { client } = fakeClient({ tf: { "bad.tfstate": { body: '{"a":1}' } } });

    await expect(createTerraformService(client).getState("tf", "bad.tfstate")).rejects.toThrow(
      NOT_A_STATE_MESSAGE,
    );
  });

  it("rejects when there is neither a state nor a lock", async () => {
    const { client } = fakeClient({ tf: {} });

    await expect(createTerraformService(client).getState("tf", APP_STATE)).rejects.toThrow(
      STATE_NOT_FOUND_MESSAGE,
    );
  });
});

describe("forceUnlock", () => {
  const lockObjects = { [`${APP_STATE}.tflock`]: { body: fixture(LOCK_FIXTURE) } };
  const deletes = (sent: Sent[]) =>
    sent.filter((command) => command.name === "DeleteObjectCommand");

  it("refuses when nothing is locked", async () => {
    const { client, sent } = fakeClient({ tf: {} });

    await expect(
      createTerraformService(client).forceUnlock("tf", APP_STATE, LOCK_ID),
    ).rejects.toThrow(NOT_LOCKED_MESSAGE);
    expect(deletes(sent)).toHaveLength(0);
  });

  it("refuses when another lock is held now and deletes nothing", async () => {
    const { client, sent } = fakeClient({ tf: lockObjects });

    await expect(
      createTerraformService(client).forceUnlock("tf", APP_STATE, "someone-else"),
    ).rejects.toThrow(lockChangedMessage(HELD_LOCK));
    expect(deletes(sent)).toHaveLength(0);
  });

  it("deletes the lock key when the ID still matches", async () => {
    const { client, sent } = fakeClient({ tf: lockObjects });

    await createTerraformService(client).forceUnlock("tf", APP_STATE, LOCK_ID);

    expect(deletes(sent).map((command) => command.input)).toEqual([
      { Bucket: "tf", Key: "app/terraform.tfstate.tflock" },
    ]);
  });
});

describe("lockChangedMessage", () => {
  it("names who holds the lock, the operation and the time, but not the new ID", () => {
    const message = lockChangedMessage(HELD_LOCK);

    expect(message).toBe(
      "Lock changed: now held by root@d44e38f6cc8e for OperationTypeApply since 2026-12-10T07:16:10.972Z. Read the state again and ask the user before unlocking.",
    );
    expect(message).not.toContain(LOCK_ID);
  });
});

describe("loadIndex", () => {
  const REGION = "ap-southeast-1";

  it("indexes the good state and ignores a broken state and a lock-only key", async () => {
    const { client } = fakeClient({
      tf: {
        "app/terraform.tfstate": { body: fixture(STATE_FIXTURE) },
        "bad/terraform.tfstate": { body: "not json" },
        "lock/terraform.tfstate.tflock": { body: fixture(LOCK_NO_STATE_FIXTURE) },
      },
    });

    const index = await createTerraformService(client).loadIndex(REGION);

    expect(index.size).toBeGreaterThan(0);
    expect([...index.values()].flat().every((e) => e.stateKey === "app/terraform.tfstate")).toBe(
      true,
    );
  });

  it("returns an empty index without reading any state above the limit", async () => {
    const objects = Object.fromEntries(
      Array.from({ length: TERRAFORM_INDEX_MAX_STATES + 1 }, (_, n) => [
        `s${n}/terraform.tfstate`,
        { body: fixture(STATE_FIXTURE) },
      ]),
    );
    const { client, sent } = fakeClient({ tf: objects });

    const index = await createTerraformService(client).loadIndex(REGION);

    expect(index.size).toBe(0);
    expect(sent.some((s) => s.name === "GetObjectCommand")).toBe(false);
  });
});
