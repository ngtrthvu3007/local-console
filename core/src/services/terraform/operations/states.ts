import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListBucketsCommand,
  ListObjectsV2Command,
  type S3Client,
  type _Object,
} from "@aws-sdk/client-s3";
import { isNotFoundError } from "#shared/aws/errors.ts";
import { MILLISECONDS_PER_SECOND, SECONDS_PER_MINUTE } from "#shared/constants.ts";
import {
  DEFAULT_WORKSPACE,
  FRESH_LOCK_MINUTES,
  LOCK_KEY_SUFFIX,
  NOT_A_LOCK_MESSAGE,
  NOT_LOCKED_MESSAGE,
  STATE_KEY_SUFFIX,
  STATE_NOT_FOUND_MESSAGE,
  WORKSPACE_PREFIX,
  lockChangedMessage,
} from "../constants.ts";
import {
  parseLock,
  parseState,
  type StateDetail,
  type StateListRow,
  type StateLock,
} from "../schemas.ts";

const STATE_LOCK_KEY_SUFFIX = `${STATE_KEY_SUFFIX}${LOCK_KEY_SUFFIX}`;
const WORKSPACE_SEPARATOR = "/";
const FRESH_LOCK_MS = FRESH_LOCK_MINUTES * SECONDS_PER_MINUTE * MILLISECONDS_PER_SECOND;

export const lockKeyOf = (stateKey: string) => `${stateKey}${LOCK_KEY_SUFFIX}`;

export const workspaceOf = (key: string) =>
  key.startsWith(WORKSPACE_PREFIX)
    ? key.slice(WORKSPACE_PREFIX.length).split(WORKSPACE_SEPARATOR)[0]
    : DEFAULT_WORKSPACE;

export const isFreshLock = (created: Date, now: Date) =>
  now.getTime() - created.getTime() < FRESH_LOCK_MS;

const sortRows = (left: StateListRow, right: StateListRow) =>
  left.bucket.localeCompare(right.bucket) || left.key.localeCompare(right.key);

const stateKeyOfLock = (lockKey: string) => lockKey.slice(0, -LOCK_KEY_SUFFIX.length);

const orUndefinedWhenMissing = async <T>(request: () => Promise<T>): Promise<T | undefined> => {
  try {
    return await request();
  } catch (error) {
    if (isNotFoundError(error)) return undefined;
    throw error;
  }
};

const getObjectText = async (s3: S3Client, bucket: string, key: string) =>
  (await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }))).Body?.transformToString();

const readLockText = (s3: S3Client, bucket: string, stateKey: string) =>
  orUndefinedWhenMissing(() => getObjectText(s3, bucket, lockKeyOf(stateKey)));

const readLock = async (
  s3: S3Client,
  bucket: string,
  stateKey: string,
): Promise<StateLock | undefined> => {
  const text = await readLockText(s3, bucket, stateKey);

  return text === undefined ? undefined : parseLock(text);
};

/** One broken lock must not hide its state row or the other rows of the bucket. */
const lockFieldsOf = (text: string | undefined): Pick<StateListRow, "lock" | "lockError"> => {
  try {
    return { lock: text === undefined ? undefined : parseLock(text) };
  } catch {
    return { lockError: NOT_A_LOCK_MESSAGE };
  }
};

async function listObjects(s3: S3Client, bucket: string): Promise<_Object[]> {
  const objects: _Object[] = [];
  let continuationToken: string | undefined;

  do {
    const page = await s3.send(
      new ListObjectsV2Command({ Bucket: bucket, ContinuationToken: continuationToken }),
    );
    objects.push(...(page.Contents ?? []));
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);

  return objects;
}

async function listBucketStates(s3: S3Client, bucket: string): Promise<StateListRow[]> {
  const objects = await listObjects(s3, bucket);
  const states = objects.filter((object) => object.Key?.endsWith(STATE_KEY_SUFFIX));
  const lockedKeys = new Set(
    objects
      .filter((object) => object.Key?.endsWith(STATE_LOCK_KEY_SUFFIX))
      .map((object) => stateKeyOfLock(object.Key ?? "")),
  );
  const stateKeys = new Set(states.map((object) => object.Key));
  const stateRows = states.map(({ Key = "", LastModified }) => ({
    bucket,
    key: Key,
    workspace: workspaceOf(Key),
    hasState: true,
    lastModified: LastModified,
  }));
  const lockOnlyRows = [...lockedKeys]
    .filter((key) => !stateKeys.has(key))
    .map((key) => ({ bucket, key, workspace: workspaceOf(key), hasState: false }));

  return Promise.all(
    [...stateRows, ...lockOnlyRows].map(async (row) =>
      lockedKeys.has(row.key)
        ? { ...row, ...lockFieldsOf(await readLockText(s3, bucket, row.key)) }
        : row,
    ),
  );
}

/** A bucket can vanish between ListBuckets and ListObjectsV2 on a shared Floci; one bad bucket must not hide the others. */
const listBucketStatesOrSkip = async (s3: S3Client, bucket: string) => {
  try {
    return await listBucketStates(s3, bucket);
  } catch {
    return [];
  }
};

export async function listStates(s3: S3Client): Promise<StateListRow[]> {
  const { Buckets = [] } = await s3.send(new ListBucketsCommand({}));
  const rows = await Promise.all(
    Buckets.flatMap(({ Name }) => (Name ? [listBucketStatesOrSkip(s3, Name)] : [])),
  );

  return rows.flat().sort(sortRows);
}

/**
 * Lists first, then reads only the listed keys, so a missing state or lock never sends a 404 GetObject.
 *
 * shortcut: reads only the first list page, so the lock is missed if 1,000 keys that start with the state key
 * sort before it. Fine for one local developer; upgrade by paging with ContinuationToken.
 */
export async function getState(s3: S3Client, bucket: string, key: string): Promise<StateDetail> {
  const listed = await orUndefinedWhenMissing(() =>
    s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: key })),
  );
  const listedKeys = new Set(listed?.Contents?.map((object) => object.Key));
  const readListed = (objectKey: string) =>
    listedKeys.has(objectKey)
      ? orUndefinedWhenMissing(() => getObjectText(s3, bucket, objectKey))
      : undefined;
  const [text, lockText] = await Promise.all([readListed(key), readListed(lockKeyOf(key))]);

  if (text === undefined && lockText === undefined) throw new Error(STATE_NOT_FOUND_MESSAGE);

  return {
    bucket,
    key,
    workspace: workspaceOf(key),
    state: text === undefined ? undefined : parseState(text),
    ...lockFieldsOf(lockText),
  };
}

/**
 * shortcut: the lock can change between the read and the delete, S3 has no conditional delete, so
 * a lock taken in that gap is deleted too. Fine for one local developer; upgrade with If-Match on a versioned bucket.
 */
export async function forceUnlock(
  s3: S3Client,
  bucket: string,
  key: string,
  lockId: string,
): Promise<void> {
  const lock = await readLock(s3, bucket, key);

  if (lock === undefined) throw new Error(NOT_LOCKED_MESSAGE);
  if (lock.id !== lockId) throw new Error(lockChangedMessage(lock));

  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: lockKeyOf(key) }));
}
