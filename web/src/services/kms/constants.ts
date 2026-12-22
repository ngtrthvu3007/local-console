import type { StatusIndicatorProps } from "@cloudscape-design/components/status-indicator";
import type { StatusStyles } from "@shared/components/StatusBadge.tsx";

// UI-agnostic constants live in core (shared with MCP); this file holds the display ones

export const KEY_STATE_STYLES: StatusStyles = {
  Enabled: { label: "Enabled", type: "success" },
  Disabled: { label: "Disabled", type: "stopped" },
  PendingDeletion: { label: "Pending deletion", type: "pending" },
};
export const ANY_KEY_STATE = "any";
export const OTHER_STATE_TYPE: StatusIndicatorProps.Type = "in-progress";
