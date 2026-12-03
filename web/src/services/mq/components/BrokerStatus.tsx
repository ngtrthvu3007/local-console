import StatusIndicator from "@cloudscape-design/components/status-indicator";
import { BROKER_RUNNING, FAILED_STATES } from "@localconsole/core/mq";

// Shown only when not RUNNING: a green badge on every row is just noise
export function BrokerStatus({ state }: { state?: string }) {
  if (!state || state === BROKER_RUNNING) return null;
  return (
    <StatusIndicator type={FAILED_STATES.includes(state) ? "error" : "in-progress"}>
      {state}
    </StatusIndicator>
  );
}
