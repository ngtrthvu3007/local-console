export const DEFAULTS = {
  port: 3701,
  flociInternalUrl: "http://floci:4566", // from inside Docker
  flociPublicUrl: "http://localhost:4566", // from the browser
  region: "ap-southeast-1",
} as const;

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
  redis: "/api/redis",
  rabbitmq: "/api/mq",
  mcp: "/mcp",
  spaFallback: "/{*path}",
} as const;

export const SPA_INDEX_FILE = "index.html";

export const FRAME_PROTECTION_HEADERS = {
  "Content-Security-Policy": "frame-ancestors 'none'",
  "X-Frame-Options": "DENY",
} as const;

export const HTTP_CREATED = 201;
export const HTTP_BAD_REQUEST = 400;
export const HTTP_UNAUTHORIZED = 401;
export const HTTP_FORBIDDEN = 403;
export const HTTP_NOT_FOUND = 404;
export const HTTP_CONFLICT = 409;
export const HTTP_INTERNAL_ERROR = 500;
export const HTTP_BAD_GATEWAY = 502;
export const NOT_FOUND_ERROR_CODE = "NotFound";
