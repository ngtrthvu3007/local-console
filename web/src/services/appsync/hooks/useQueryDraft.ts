import { useState } from "react";
import { z } from "zod";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { readStorage, writeStorage } from "@shared/storage.ts";
import type { QueryDraft } from "../components/QueriesTab.tsx";

const STORAGE_PREFIX = "appsync-query";
const DEFAULT_DRAFT: QueryDraft = { query: "query {\n  __typename\n}", variables: "" };
const savedQuerySchema = z.object({ query: z.string(), variables: z.string() });

const queryStorageKey = (region: string, apiId: string) => `${STORAGE_PREFIX}:${region}:${apiId}`;

function readSavedQuery(key: string): QueryDraft {
  try {
    return savedQuerySchema.parse(JSON.parse(readStorage(key) ?? ""));
  } catch {
    return DEFAULT_DRAFT;
  }
}

// Save on every change, not only on Run, so the draft survives leaving the page
export function useQueryDraft(apiId: string) {
  const { region } = useLoadedConfig();
  const key = queryStorageKey(region, apiId);
  const [draft, setDraft] = useState(() => readSavedQuery(key));

  const update = (next: QueryDraft) => {
    setDraft(next);
    writeStorage(key, JSON.stringify(next));
  };
  return [draft, update] as const;
}
