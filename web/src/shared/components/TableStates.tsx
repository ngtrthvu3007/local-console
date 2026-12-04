import type { ReactNode } from "react";
import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import { errorMessage } from "@localconsole/core/shared";

export function EmptyState({
  title,
  description,
  action,
  titleTag,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  titleTag?: string;
}) {
  return (
    <Box textAlign='center' color='inherit' padding={{ vertical: "s" }}>
      <SpaceBetween size='xs'>
        <Box variant='strong' color='inherit' tagOverride={titleTag} margin='n'>
          {title}
        </Box>
        {description && <Box color='text-body-secondary'>{description}</Box>}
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
