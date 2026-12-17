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

export const TASKS_NOT_KEPT = "Floci doesn't keep tasks across restarts.";
export const ROLLING_UPDATE_NOTE =
  "Floci starts new tasks before stopping old ones; running count settles after a few seconds.";
export const NO_AWSLOGS_TEXT = "This container doesn't send logs to CloudWatch Logs.";
export const SUBNET_NOTE =
  "Floci needs a subnet that exists; the default subnets are there from the start.";
export const ZERO_DESIRED_NOTE = "0 stops every task and keeps the service.";
export const STOP_TASKS_NOTE =
  "Floci stops the containers. A task that belongs to a service is replaced by a new one.";
export const DELETE_SERVICES_NOTE = "Floci stops the running tasks of these services.";
export const DELETE_CLUSTERS_NOTE =
  "Delete or scale down the services of a cluster and stop its tasks first: a cluster that still has them can't be deleted.";
export const DEREGISTER_REVISIONS_NOTE =
  "On AWS, deregistered revisions can't start new tasks or services (Floci still allows it). Running tasks keep running.";
export const DELETE_REVISIONS_NOTE =
  "Floci keeps deleted revisions as Delete in progress, the same way AWS does until nothing uses them.";
export const RUN_TASK_NOTE =
  "Floci runs each task as Docker containers on Fargate. A task whose image fails to pull stops with the reason shown on the task page.";
export const LONG_RUNNING_SERVICE_NOTE =
  "The service replaces any task that stops. The sample task definition exits at once, so use a long-running command.";
