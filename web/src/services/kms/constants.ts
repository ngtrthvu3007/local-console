import type { StatusIndicatorProps } from "@cloudscape-design/components/status-indicator";
import type { StatusStyles } from "@shared/components/StatusBadge.tsx";

// Hằng không dính UI nằm ở core (MCP dùng chung); file này giữ phần hiển thị

export const KEY_STATE_STYLES: StatusStyles = {
  Enabled: { label: "Enabled", type: "success" },
  Disabled: { label: "Disabled", type: "stopped" },
  PendingDeletion: { label: "Pending deletion", type: "pending" },
};
export const OTHER_STATE_TYPE: StatusIndicatorProps.Type = "in-progress";
