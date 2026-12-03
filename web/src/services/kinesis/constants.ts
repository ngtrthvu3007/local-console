import type { StatusStyles } from "@shared/components/StatusBadge.tsx";

export const STREAM_STATUS_STYLES: StatusStyles = {
  CREATING: { label: "Creating", type: "in-progress" },
  ACTIVE: { label: "Active", type: "success" },
  UPDATING: { label: "Updating", type: "in-progress" },
  DELETING: { label: "Deleting", type: "pending" },
};
