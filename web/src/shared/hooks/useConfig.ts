import { useQuery } from "@tanstack/react-query";
import { fetchJson } from "@localconsole/core/shared";
import { ROUTES } from "@server/constants.ts";
import { CONFIG_QUERY_KEY, HEALTH_REFRESH_INTERVAL_MS } from "../constants.ts";
import { useChosenRegion } from "./useRegion.ts";

interface ConsoleConfig {
  region: string;
  flociPublicUrl: string;
  flociInternalUrl: string;
  version: string;
}

export const useConfig = () =>
  useQuery({
    queryKey: CONFIG_QUERY_KEY,
    queryFn: () => fetchJson<ConsoleConfig>(ROUTES.config),
    staleTime: Infinity,
    // Keep retrying so the page shows up once the server starts
    refetchInterval: (query) =>
      query.state.status === "error" ? HEALTH_REFRESH_INTERVAL_MS : false,
  });

// Safe: Layout renders pages only after config has loaded
export function useLoadedConfig(): ConsoleConfig & { serverRegion: string } {
  const config = useConfig().data!;
  const chosen = useChosenRegion();

  return { ...config, region: chosen ?? config.region, serverRegion: config.region };
}
