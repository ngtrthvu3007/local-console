import type { FlociNote } from "#shared/floci/version.ts";

export const NAME_PATTERN = /^[a-zA-Z0-9._-]+$/;
export const BUS_NAME_MAX_LENGTH = 256;
export const NAME_MAX_LENGTH = 64;
export const nameConstraint = (maxLength: number) =>
  `Up to ${maxLength} characters: letters, numbers, periods, hyphens and underscores.`;
export const DEFAULT_BUS_NAME = "default";
export const DEFAULT_BUS_DELETE_MESSAGE = "The default event bus can't be deleted.";
export const SELF_TARGET_MESSAGE = "A rule can't target its own event bus.";
export const busNotFoundMessage = (bus: string) => `Event bus ${bus} doesn't exist.`;

export const DEFAULT_EVENT_DETAIL = '{\n  "message": "hello"\n}';
export const DEFAULT_EVENT_SOURCE = "my.app";

export const DELIVERY_HINT =
  "To check delivery, peek the target queues or open the function's Monitor tab.";

export const RULE_TYPES = { pattern: "Event pattern", schedule: "Schedule" } as const;
export type RuleType = keyof typeof RULE_TYPES;
export const DEFAULT_EVENT_PATTERN = `{\n  "source": ["${DEFAULT_EVENT_SOURCE}"]\n}`;
export const DEFAULT_SAMPLE_EVENT = `{\n  "source": "${DEFAULT_EVENT_SOURCE}",\n  "detail-type": "OrderCreated",\n  "detail": {}\n}`;
export const SCHEDULE_DESCRIPTION =
  "For new schedules, EventBridge Scheduler offers time zones and one-time runs.";
export const SCHEDULE_PLACEHOLDER = "rate(5 minutes)";

export const RULE_STATES = { enabled: "ENABLED", disabled: "DISABLED" } as const;

export const INPUT_MODES = {
  matched: "Matched event",
  transformer: "Input transformer",
  constant: "Constant",
  path: "Input path",
} as const;
export const TARGET_INPUT_LABELS = { ...INPUT_MODES, transformer: "Transformer" } as const;
export const RETRY_ATTEMPTS = { min: 0, max: 185 };
export const NO_DEAD_LETTER_QUEUE = "";
export const FIFO_DEAD_LETTER_MESSAGE = "A dead-letter queue must be a standard queue, not FIFO.";

export const DEFAULT_SCHEDULE_GROUP = "default";
export const SCHEDULE_KINDS = {
  at: "One-time",
  rate: "Recurring: rate",
  cron: "Recurring: cron",
} as const;
export type ScheduleKind = keyof typeof SCHEDULE_KINDS;
export const RATE_UNITS = ["minutes", "hours", "days"] as const;
export type RateUnit = (typeof RATE_UNITS)[number];
export const SCHEDULE_STATES = { enabled: "ENABLED", disabled: "DISABLED" } as const;
export const FLEXIBLE_MODES = { off: "OFF", flexible: "FLEXIBLE" } as const;
export const DEFAULT_FLEXIBLE_MINUTES = "5";
export const AFTER_COMPLETION = { delete: "DELETE", keep: "NONE" } as const;
export const CRON_DESCRIPTION = "Example: 0 9 ? * MON-FRI * runs at 9:00 on weekdays.";
export const AT_DESCRIPTION =
  "Local time in the time zone below. A time that has passed runs right away in Floci.";
export const INPUT_DESCRIPTION =
  "Placeholders like <aws.scheduler.scheduled-time> are replaced on each run.";
export const FLEXIBLE_DESCRIPTION =
  "Floci ignores the flexible window and fires at the scheduled time.";
export const KINESIS_SCHEDULE_NOTE: FlociNote = {
  text: "Floci doesn't deliver to Kinesis",
  fixedIn: "2.8.0",
};
export const LOCKED_TARGET_NOTE = "This target type can't be edited here.";
export const FALLBACK_TIMEZONE = "UTC";
