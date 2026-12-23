import type { StatusStyles } from "@shared/components/StatusBadge.tsx";
import type { RevisionStatus } from "@localconsole/core/ecs";

const IN_PROGRESS = "in-progress";

export const NETWORK_NAMES = { subnets: "subnets", securityGroups: "securityGroups" } as const;
export const DEFINITION_NAMES = { family: "family", revision: "revision" } as const;

export const TASK_STATUS_STYLES: StatusStyles = {
  PROVISIONING: { label: "Provisioning", type: IN_PROGRESS },
  PENDING: { label: "Pending", type: "pending" },
  ACTIVATING: { label: "Activating", type: IN_PROGRESS },
  RUNNING: { label: "Running", type: "success" },
  DEACTIVATING: { label: "Deactivating", type: IN_PROGRESS },
  STOPPING: { label: "Stopping", type: IN_PROGRESS },
  DEPROVISIONING: { label: "Deprovisioning", type: IN_PROGRESS },
  STOPPED: { label: "Stopped", type: "stopped" },
};

export const SERVICE_STATUS_STYLES: StatusStyles = {
  ACTIVE: { label: "Active", type: "success" },
  DRAINING: { label: "Draining", type: IN_PROGRESS },
  INACTIVE: { label: "Inactive", type: "stopped" },
};

export const REVISION_STATUS_STYLES = {
  ACTIVE: { label: "Active", type: "success" },
  INACTIVE: { label: "Inactive", type: "stopped" },
  // Floci keeps revisions in this state forever after DeleteTaskDefinitions
  DELETE_IN_PROGRESS: { label: "Delete in progress", type: "pending" },
} satisfies Record<RevisionStatus, StatusStyles[string]>;
