export const LAUNCH_TYPE = "FARGATE" as const;

export const RESOURCE_NAME_PATTERN = /^[a-zA-Z0-9_-]{1,255}$/;
export const RESOURCE_NAME_RULE = "Use 1–255 letters, numbers, hyphens (-) or underscores (_).";

// AWS RunTask starts at most 10 tasks per call
export const TASK_COUNT = { min: 1, max: 10, default: 1 } as const;
// AWS has no upper limit; cap at something sane for a dev machine
export const DESIRED_COUNT = { min: 0, max: 100, default: 1 } as const;

// AWS limits on names per Describe* call
export const DESCRIBE_BATCH = { clusters: 100, tasks: 100, services: 10 } as const;

export const DESIRED_STATUSES = { RUNNING: "Running", STOPPED: "Stopped" } as const;
export type DesiredStatus = keyof typeof DESIRED_STATUSES;

// Deleted clusters / services still come back as INACTIVE for a while
export const STATUS = {
  active: "ACTIVE",
  inactive: "INACTIVE",
  running: "RUNNING",
  stopped: "STOPPED",
} as const;

export const REVISION_STATUSES = ["ACTIVE", "INACTIVE", "DELETE_IN_PROGRESS"] as const;
export type RevisionStatus = (typeof REVISION_STATUSES)[number];

export const AWSLOGS_DRIVER = "awslogs";
export const AWSLOGS_OPTIONS = {
  group: "awslogs-group",
  region: "awslogs-region",
  streamPrefix: "awslogs-stream-prefix",
} as const;

export const STOP_REASON = "Stopped from Local Console";
