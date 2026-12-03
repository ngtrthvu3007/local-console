import { useEffect, useState } from "react";
import {
  cancelBatch,
  releaseBatch,
  runBatch,
  startBatch,
  toUploadItems,
  useUploadBatches,
  type UploadItem,
} from "../uploadQueue.tsx";
import type { PickedFile } from "../uploadFiles.ts";
import { useInvalidateObjects } from "./useObjects.ts";
import { useS3Client } from "./useS3Service.ts";

// Before Upload: the page's draft list. After: a batch in the shared queue that keeps running after leaving the page
export function useUploader(bucket: string, prefix: string) {
  const s3 = useS3Client();
  const invalidateObjects = useInvalidateObjects();
  const [draft, setDraft] = useState<UploadItem[]>([]);
  const [batchId, setBatchId] = useState<number>();
  const batch = useUploadBatches().find((candidate) => candidate.id === batchId);

  useEffect(
    () => () => {
      if (batchId !== undefined) releaseBatch(batchId);
    },
    [batchId],
  );

  const onFinished = () => invalidateObjects(bucket);

  const add = (files: PickedFile[]) => {
    if (batch) return;
    setDraft((list) => {
      const knownPaths = new Set(list.map((item) => item.path));
      return [...list, ...toUploadItems(files.filter((picked) => !knownPaths.has(picked.path)))];
    });
  };

  const remove = (ids: number[]) =>
    setDraft((list) => list.filter((item) => !ids.includes(item.id)));

  // First call creates a batch; later calls retry its failed / canceled files.
  // kmsKeyId only applies to a new batch ("" = aws/s3)
  const start = (kmsKeyId?: string) => {
    if (batch) return void runBatch(s3, batch.id, onFinished);
    setBatchId(startBatch(s3, { bucket, prefix, items: draft, kmsKeyId }, onFinished));
  };

  const cancel = () => {
    if (batchId !== undefined) cancelBatch(batchId);
  };

  return {
    items: batch?.items ?? draft,
    started: Boolean(batch),
    running: batch?.running ?? false,
    add,
    remove,
    start,
    cancel,
  };
}
