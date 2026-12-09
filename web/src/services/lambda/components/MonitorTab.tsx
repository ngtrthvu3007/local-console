import Button from "@cloudscape-design/components/button";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { EmptyState } from "@shared/components/TableStates.tsx";
import { useFullWidth } from "@shared/hooks/useFullWidth.ts";
import { LogEvents } from "@shared/logs/LogEvents.tsx";
import { ViewInLogsLink } from "../../logs/components/LogGroupLink.tsx";
import { logsRoutes } from "@localconsole/core/logs";
import { ASYNC_RETRY_ATTEMPTS } from "@localconsole/core/lambda";
import { useAsyncInvocation } from "../hooks/useAsyncInvocation.ts";

const ASYNC_SOURCES = "Failed async invocations (SNS, S3, EventBridge)";
const RETRY_TIMING: Record<number, string> = {
  0: "are not retried",
  1: "are retried once, about 1 minute later",
  2: "are retried up to 2 times, about 1 and 2 minutes apart",
};

interface Props {
  functionName: string;
  logGroup: string;
  onOpenConfiguration: () => void;
}

export function MonitorTab({ functionName, logGroup, onOpenConfiguration }: Props) {
  useFullWidth();
  const config = useAsyncInvocation(functionName);
  const retries = config.data?.MaximumRetryAttempts ?? ASYNC_RETRY_ATTEMPTS.default;

  const description = (
    <SpaceBetween size='xxxs'>
      <span>Log group {logGroup}</span>
      {config.isSuccess && (
        <span>
          {ASYNC_SOURCES} {RETRY_TIMING[retries]}. See{" "}
          <Button variant='inline-link' onClick={onOpenConfiguration}>
            Asynchronous invocation
          </Button>
          .
        </span>
      )}
    </SpaceBetween>
  );

  return (
    <LogEvents
      logGroupName={logGroup}
      title='Log events'
      description={description}
      filterPlaceholder='Filter events, e.g. ERROR'
      actions={<ViewInLogsLink href={logsRoutes.group(logGroup)} />}
      empty={
        <EmptyState
          title='No log events in this time range'
          description='Invoke the function from the Test tab, or trigger it from S3 or SQS.'
        />
      }
    />
  );
}
