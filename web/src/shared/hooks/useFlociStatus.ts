import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FLOCI_SERVICE_RUNNING, fetchJson, formatTime } from "@localconsole/core/shared";
import { ROUTES } from "@server/constants.ts";
import { HEALTH_REFRESH_INTERVAL_MS } from "../constants.ts";
import { useFlociService } from "./useFlociService.ts";

const healthQueryKey = ["health"];
const flociInfoQueryKey = ["floci-info"];

interface Health {
  status: "ok" | "unavailable";
  endpoint: string;
  error?: string;
}

export type FlociState = "checking" | "running" | "down";

export function useFlociStatus() {
  const queryClient = useQueryClient();
  const floci = useFlociService();
  const health = useQuery({
    queryKey: healthQueryKey,
    queryFn: () => fetchJson<Health>(ROUTES.health),
    refetchInterval: HEALTH_REFRESH_INTERVAL_MS,
  });
  const info = useQuery({
    queryKey: flociInfoQueryKey,
    queryFn: floci.getInfo,
    refetchInterval: HEALTH_REFRESH_INTERVAL_MS,
  });

  const state: FlociState = !health.data
    ? "checking"
    : health.data.status === "ok"
      ? "running"
      : "down";
  // Don't show stale cached numbers while Floci is down
  const live = state === "running" ? info.data : undefined;
  const serviceStates = live ? Object.values(live.services) : [];

  return {
    state,
    endpoint: health.data?.endpoint,
    error: health.data?.error,
    checkedAt: formatTime(health.dataUpdatedAt),
    version: live?.version,
    edition: live?.edition,
    servicesRunning: serviceStates.filter((serviceState) => serviceState === FLOCI_SERVICE_RUNNING)
      .length,
    servicesTotal: serviceStates.length,
    // Only happens when the UI runs via npm run dev:web
    serverDown: health.isError,
    checking: health.isFetching,
    refresh: () => queryClient.invalidateQueries(),
  };
}

export function useRefetchFailedWhenFlociReturns(state: FlociState) {
  const queryClient = useQueryClient();
  const previous = useRef(state);

  useEffect(() => {
    if (previous.current === "down" && state === "running") {
      queryClient.refetchQueries({
        type: "active",
        predicate: (query) => query.state.status === "error",
      });
    }

    previous.current = state;
  }, [state, queryClient]);
}
