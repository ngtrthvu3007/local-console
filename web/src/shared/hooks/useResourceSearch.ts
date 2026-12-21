import { useQuery } from "@tanstack/react-query";
import { services } from "../../registry.ts";
import { disabledServices } from "../disabledServices.ts";
import {
  MIN_RESOURCE_QUERY,
  RESOURCE_SEARCH_STALE_MS,
  loadResources,
  rankResources,
  type ResourceLister,
} from "../resourceSearch.ts";
import { useConfig } from "./useConfig.ts";
import { useChosenRegion } from "./useRegion.ts";
import { useFlociStatus } from "./useFlociStatus.ts";
import { BROKER_AUTH_AREA, BROKER_AUTH_PREFIX } from "../../services/mq/credentials.ts";
import { storageKeys } from "../storage.ts";

const resourceSearchQueryKey = ["resource-search"];
const RABBIT_SCOPE = "rabbit";

type Listers = typeof import("../resourceListers.ts");

/**
 * The listers import every service's SDK, so they load with import() on the first search, outside the main bundle.
 * The search box renders before the config loads, so it cannot use useLoadedConfig.
 * RabbitMQ queues are a separate query: an unreachable broker answers only after the server's request timeout and must not hold back the AWS results.
 * Its key holds the signed-in brokers, so signing in or out shows the change at once instead of after the cache expires.
 */
export function useResourceSearch(text: string) {
  const config = useConfig().data;
  const chosenRegion = useChosenRegion();
  const region = chosenRegion ?? config?.region;
  const floci = useFlociStatus();
  const enabled = region !== undefined && text.trim().length >= MIN_RESOURCE_QUERY;
  const skipped = new Set(disabledServices(services, floci.services).map((service) => service.id));

  const queryOf = (scope: string[], listersOf: (listers: Listers) => ResourceLister[]) => ({
    queryKey: [...resourceSearchQueryKey, ...scope, region],
    enabled,
    staleTime: RESOURCE_SEARCH_STALE_MS,
    retry: false,
    queryFn: async () =>
      region
        ? loadResources(listersOf(await import("../resourceListers.ts")), region, skipped)
        : [],
  });

  const aws = useQuery(queryOf([], (listers) => listers.RESOURCE_LISTERS));
  const signedInBrokers = storageKeys(BROKER_AUTH_PREFIX, BROKER_AUTH_AREA);
  const rabbit = useQuery(
    queryOf([RABBIT_SCOPE, ...signedInBrokers], (listers) =>
      listers.rabbitQueueListers(signedInBrokers),
    ),
  );

  return {
    resources: enabled ? rankResources([...(aws.data ?? []), ...(rabbit.data ?? [])], text) : [],
    loading: enabled && aws.isLoading,
  };
}
