import { useQuery } from "@tanstack/react-query";
import { fetchJson } from "@localconsole/core/shared";
import { ROUTES } from "@server/constants.ts";
import { HEALTH_REFRESH_INTERVAL_MS } from "../constants.ts";

const configQueryKey = ["config"];

interface ConsoleConfig {
  region: string;
  flociPublicUrl: string;
  flociInternalUrl: string;
}

export const useConfig = () =>
  useQuery({
    queryKey: configQueryKey,
    queryFn: () => fetchJson<ConsoleConfig>(ROUTES.config),
    staleTime: Infinity,
    // Keep retrying so the page shows up once the server starts
    refetchInterval: (query) =>
      query.state.status === "error" ? HEALTH_REFRESH_INTERVAL_MS : false,
  });

// Safe: Layout renders pages only after config has loaded
export const useLoadedConfig = (): ConsoleConfig => useConfig().data!;
