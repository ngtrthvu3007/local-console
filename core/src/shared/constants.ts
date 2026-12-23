// Floci accepts any credentials
export const AWS_TEST_CREDENTIALS = {
  accessKeyId: "test",
  secretAccessKey: "test",
} as const;

export const FLOCI_ACCOUNT_ID = "000000000000";
// Public DNS resolving every subdomain to 127.0.0.1; Node / Python on Windows can't resolve *.localhost
export const FLOCI_HOSTNAME = "localhost.floci.io";
export const FLOCI_SERVICE_RUNNING = "running";
export const JSON_CONTENT_TYPE = "application/json";
// The UI's "Floci isn't running" page and MCP errors show the same command
export const FLOCI_START_COMMAND = "docker compose up -d floci";

export const MILLISECONDS_PER_SECOND = 1000;
export const SECONDS_PER_MINUTE = 60;
export const SECONDS_PER_HOUR = 60 * SECONDS_PER_MINUTE;
export const SECONDS_PER_DAY = 24 * SECONDS_PER_HOUR;

export const KIBIBYTE = 1024;
export const MEBIBYTE = 1024 * KIBIBYTE;

export const FIFO_SUFFIX = ".fifo";

export const E164_PATTERN = /^\+[1-9]\d{1,14}$/;
export const SCHEDULE_EXPRESSION_PATTERN = /^(rate|cron)\(.+\)$/;
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const LOCAL_HOSTNAMES = ["localhost", "127.0.0.1", "[::1]"] as const;

export const NOT_AVAILABLE = "—";

export const DETAIL_SEPARATOR = " · ";
export const LIST_SEPARATOR = ", ";

export const SECURITY_HEADERS = {
  "Content-Security-Policy": "frame-ancestors 'none'",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
} as const;
