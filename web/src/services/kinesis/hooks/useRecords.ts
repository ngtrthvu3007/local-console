import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import type { DataViewerForm, KinesisRecord } from "@localconsole/core/kinesis";
import { notifyError } from "@shared/hooks/useNotify.ts";
import { useKinesisService } from "./useKinesisService.ts";

export type { KinesisRecord };

interface RecordsPage {
  records: KinesisRecord[];
  nextIterator?: string;
  atEnd: boolean;
}

// Manual like the AWS Data viewer: no automatic refetch
export function useRecords(stream: string) {
  const kinesis = useKinesisService();
  const [page, setPage] = useState<RecordsPage>();

  const read = useMutation({
    mutationFn: (from: DataViewerForm | string) => kinesis.readRecords(stream, from),
    onSuccess: ({ fresh, records, nextIterator }) =>
      setPage((previous) =>
        // An exhausted Next records keeps the current page and only disables the button. A fresh empty read
        // (e.g. Latest) still allows Next records, to catch records sent later
        !fresh && !records.length && previous
          ? { ...previous, atEnd: true }
          : { records, nextIterator, atEnd: !nextIterator },
      ),
  });

  const onError = (error: unknown) => notifyError(error, "Couldn't get records");

  return {
    page,
    loading: read.isPending,
    load: (view: DataViewerForm) => read.mutate(view, { onError }),
    next: () => {
      if (page?.nextIterator) read.mutate(page.nextIterator, { onError });
    },
  };
}
