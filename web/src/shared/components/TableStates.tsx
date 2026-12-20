import type { ReactNode } from "react";
import { useLocation } from "react-router";
import { useQuery } from "@tanstack/react-query";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import { errorMessage, pluralize } from "@localconsole/core/shared";
import { useLoadedConfig } from "../hooks/useConfig.ts";
import { useSwitchRegion } from "../hooks/useRegion.ts";
import { findInRegions, probeRegions } from "../regions.ts";

const OTHER_REGIONS_QUERY_ROOT = "other-regions";

export interface OtherRegions {
  noun: string;
  count: (region: string) => Promise<number>;
}

function FoundInOtherRegions({ noun, count }: OtherRegions) {
  const { pathname } = useLocation();
  const { region, serverRegion } = useLoadedConfig();
  const switchRegion = useSwitchRegion(serverRegion);

  const found = useQuery({
    queryKey: [OTHER_REGIONS_QUERY_ROOT, pathname, region],
    queryFn: () => findInRegions(probeRegions(region, serverRegion), count),
    retry: false,
  });

  return found.data?.map((other) => (
    <SpaceBetween key={other.region} size='xxs'>
      <Box color='text-body-secondary'>
        Found {pluralize(other.count, noun)} in {other.region}
      </Box>
      <Button onClick={() => switchRegion(other.region)}>Switch to {other.region}</Button>
    </SpaceBetween>
  ));
}

export function EmptyState({
  title,
  description,
  action,
  titleTag,
  otherRegions,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  titleTag?: string;
  otherRegions?: OtherRegions;
}) {
  return (
    <Box textAlign='center' color='inherit' padding={{ vertical: "s" }}>
      <SpaceBetween size='xs'>
        <Box variant='strong' color='inherit' tagOverride={titleTag} margin='n'>
          {title}
        </Box>
        {description && <Box color='text-body-secondary'>{description}</Box>}
        {otherRegions && <FoundInOtherRegions {...otherRegions} />}
        {action}
      </SpaceBetween>
    </Box>
  );
}

export interface FailableQuery {
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
}

export const emptyOrError = (query: FailableQuery, empty: ReactNode) =>
  query.isError ? <ErrorState error={query.error} onRetry={() => query.refetch()} /> : empty;

// Takes a callback because useCollection's actions don't exist yet when its options are built
export const noMatchState = (onClear: () => void) => (
  <EmptyState title='No matches' action={<Button onClick={onClear}>Clear filter</Button>} />
);

export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <Box textAlign='center' padding={{ vertical: "s" }}>
      <SpaceBetween size='xs'>
        <StatusIndicator type='error'>{errorMessage(error)}</StatusIndicator>
        <Button onClick={onRetry}>Retry</Button>
      </SpaceBetween>
    </Box>
  );
}
