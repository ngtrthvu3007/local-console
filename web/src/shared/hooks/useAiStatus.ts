import { useQuery } from "@tanstack/react-query";
import { fetchJson } from "@localconsole/core/shared";
import { ROUTES } from "@server/constants.ts";
import { AI_STATUS_TIMEOUT_MS, HEALTH_REFRESH_INTERVAL_MS } from "../constants.ts";

const aiStatusQueryKey = ["ai-status"];
const AI_STATUS_URL = `${ROUTES.ai}/_ai/status`;

type AiServiceInfo = { version: string; mode: "stub" };
export type AiStatus = { state: "checking" | "off" } | ({ state: "running" } & AiServiceInfo);

// null, not an error: a query with no data goes back to "pending" on every refetch
const readAiStatus = () =>
  fetchJson<AiServiceInfo>(AI_STATUS_URL, {
    signal: AbortSignal.timeout(AI_STATUS_TIMEOUT_MS),
  }).catch(() => null);

export function useAiStatus(): AiStatus {
  const { data } = useQuery({
    queryKey: aiStatusQueryKey,
    queryFn: readAiStatus,
    refetchInterval: HEALTH_REFRESH_INTERVAL_MS,
  });
  if (data === undefined) return { state: "checking" };
  return data ? { ...data, state: "running" } : { state: "off" };
}
