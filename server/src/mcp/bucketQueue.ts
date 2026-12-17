const bucketQueues = new Map<string, Promise<void>>();

/** Parallel read-then-save calls on one bucket (config, rules, object metadata) would both read the old state, and the second save would drop the first change. */
export async function inBucketQueue<T>(bucket: string, task: () => Promise<T>): Promise<T> {
  const result = (bucketQueues.get(bucket) ?? Promise.resolve()).then(task);
  const tail = result.then(
    () => undefined,
    () => undefined,
  );
  bucketQueues.set(bucket, tail);
  try {
    return await result;
  } finally {
    if (bucketQueues.get(bucket) === tail) bucketQueues.delete(bucket);
  }
}

export const pendingBuckets = () => bucketQueues.size;
