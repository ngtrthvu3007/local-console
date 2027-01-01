import LiveRegion from "@cloudscape-design/components/live-region";
import StatusIndicator, {
  type StatusIndicatorProps,
} from "@cloudscape-design/components/status-indicator";
import type { AiStatus } from "../hooks/useAiStatus.ts";

const AI_STATES: Record<AiStatus["state"], { type: StatusIndicatorProps.Type; label: string }> = {
  checking: { type: "loading", label: "Checking the AI service…" },
  running: { type: "success", label: "AI service is running and gives stub answers" },
  off: { type: "stopped", label: "AI service isn't running" },
};

// The state changes while the page is open, so screen readers have to hear it
export function AiStatusIndicator({ state }: { state: AiStatus["state"] }) {
  const { type, label } = AI_STATES[state];
  return (
    <LiveRegion>
      <StatusIndicator type={type}>{label}</StatusIndicator>
    </LiveRegion>
  );
}
