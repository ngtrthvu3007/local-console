import { EVENT_SOURCE_STATES } from "@localconsole/core/lambda";
import type { StatusStyles } from "@shared/components/StatusBadge.tsx";

export const TRIGGER_STATE_STYLES: StatusStyles = {
  [EVENT_SOURCE_STATES.enabled]: { label: EVENT_SOURCE_STATES.enabled, type: "success" },
  [EVENT_SOURCE_STATES.disabled]: { label: EVENT_SOURCE_STATES.disabled, type: "stopped" },
};
