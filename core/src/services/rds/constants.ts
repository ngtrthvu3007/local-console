import type { FlociNote } from "#shared/floci/version.ts";

// PostgreSQL / MySQL RDS instances only; Aurora is out of scope
export const ENGINE_LABELS = { postgres: "PostgreSQL", mysql: "MySQL" } as const;
export type Engine = keyof typeof ENGINE_LABELS;
export const DEFAULT_ENGINE: Engine = "postgres";
export const DEFAULT_USERNAMES: Record<Engine, string> = { postgres: "postgres", mysql: "admin" };
// No initial database: Postgres still has a "postgres" DB, MySQL has none
export const DEFAULT_DATABASES: Record<Engine, string | undefined> = {
  postgres: "postgres",
  mysql: undefined,
};
export const URL_SCHEMES: Record<Engine, string> = { postgres: "postgresql", mysql: "mysql" };

// AWS requires a class and storage; they mean nothing locally, so they're fixed
export const DB_INSTANCE_CLASS = "db.t3.micro";
export const ALLOCATED_STORAGE_GB = 20;

export const IDENTIFIER_MAX_LENGTH = 63;
export const USERNAME_MAX_LENGTH = 16;
export const USERNAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTHS: Record<Engine, number> = { postgres: 128, mysql: 41 };
export const PASSWORD_PATTERN = /^[!#-&(-.0-?A-~]+$/;
export const PASSWORD_RULE = "Use printable ASCII characters except / ' \" @ and spaces.";
export const DATABASE_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;

export const CREDENTIAL_TYPES = {
  selfManaged: "Self managed",
  secretsManager: "Managed in AWS Secrets Manager",
} as const;

export const DB_STATUSES = {
  available: "available",
  stopped: "stopped",
  deleting: "deleting",
} as const;
export const DATABASE_ACTIONS = {
  stop: "stop",
  start: "start",
  reboot: "reboot",
  delete: "delete",
} as const;
export type DatabaseAction = (typeof DATABASE_ACTIONS)[keyof typeof DATABASE_ACTIONS];

export const FAILED_STATUSES = ["failed", "storage-full", "incompatible-parameters"];

// Floci writes the DB's stdout to this group
export const RDS_LOG_GROUP_PREFIX = "/aws/rds/instance/";
export const errorLogGroup = (id: string) => `${RDS_LOG_GROUP_PREFIX}${id}/error`;

export const RDS_KEY_SERVICE = "rds";

export const RESET_DATABASE_NOTE: FlociNote = {
  text: "Floci keeps database containers running after a reset: a new database fails until you restart Floci.",
  fixedIn: "2.7.0",
};
