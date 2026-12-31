import { useState } from "react";

interface Read {
  data?: unknown;
  dataUpdatedAt: number;
  isFetching: boolean;
}

// For an editor: a cached copy may be older than the resource, and saving it would undo the newer change
export function useFreshRead<Q extends Read>(query: Q) {
  const [openedAt] = useState(Date.now);
  const { data, dataUpdatedAt, isFetching } = query;
  const isFresh = dataUpdatedAt >= openedAt;

  return {
    ...query,
    data: isFresh ? data : undefined,
    isLoading: !isFresh && isFetching,
  };
}
