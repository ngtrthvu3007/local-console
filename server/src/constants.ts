import { LOCAL_HOSTNAMES } from "@localconsole/core/shared";

export const LOCAL_HOSTS = new Set<string>(LOCAL_HOSTNAMES);

export const DEFAULTS = {
  port: 3701,
  // From inside Docker
  flociInternalUrl: "http://floci:4566",
  aiServiceUrl: "http://ai:3702",
  // From the browser
  flociPublicUrl: "http://localhost:4566",
  region: "ap-southeast-1",
} as const;

export const CONSOLE_NAME = "Local Console";
export const DEV_VERSION = "dev";

export const MIN_PORT = 1;
export const MAX_PORT = 65535;

// Floci console contract: bind every interface, answer health within 1 second
export const BIND_ADDRESS = "0.0.0.0";
export const HEALTH_TIMEOUT_MS = 800;

export const ROUTES = {
  health: "/api/health",
  config: "/api/config",
  apiPrefix: "/api",
  awsProxy: "/aws",
  ai: "/api/ai",
  redis: "/api/redis",
  rabbitmq: "/api/mq",
  mcp: "/mcp",
  spaFallback: "/{*path}",
} as const;

export const REGION_HEADER = "x-console-region";

export const REGIONS = [
  "us-east-1",
  "us-east-2",
  "us-west-1",
  "us-west-2",
  "af-south-1",
  "ap-east-1",
  "ap-east-2",
  "ap-south-1",
  "ap-south-2",
  "ap-southeast-1",
  "ap-southeast-2",
  "ap-southeast-3",
  "ap-southeast-4",
  "ap-southeast-5",
  "ap-southeast-6",
  "ap-southeast-7",
  "ap-northeast-1",
  "ap-northeast-2",
  "ap-northeast-3",
  "ca-central-1",
  "ca-west-1",
  "eu-central-1",
  "eu-central-2",
  "eu-west-1",
  "eu-west-2",
  "eu-west-3",
  "eu-south-1",
  "eu-south-2",
  "eu-north-1",
  "il-central-1",
  "me-south-1",
  "me-central-1",
  "mx-central-1",
  "sa-east-1",
] as const;

export const SPA_INDEX_FILE = "index.html";

export const HTTP_CREATED = 201;
export const HTTP_BAD_REQUEST = 400;
export const HTTP_UNAUTHORIZED = 401;
export const HTTP_FORBIDDEN = 403;
export const HTTP_NOT_FOUND = 404;
export const HTTP_CONFLICT = 409;
export const HTTP_INTERNAL_ERROR = 500;
export const HTTP_BAD_GATEWAY = 502;
export const NOT_FOUND_ERROR_CODE = "NotFound";
