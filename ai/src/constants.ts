export const DEFAULTS = {
  port: 3702,
  // The port has no login: a host run must not be reachable from the network
  host: "127.0.0.1",
} as const;

export const MIN_PORT = 1;
export const MAX_PORT = 65535;

export const DEV_VERSION = "dev";

export const MAX_BODY_BYTES = 100 * 1024 * 1024;

export const STATUS_PATH = "/_ai/status";

export const STUB_TEXT_PREFIX = "Local Console stub response";
export const CHARACTERS_PER_TOKEN = 4;

export const MESSAGE_ROLES = ["user", "assistant"] as const;
export const IMAGE_FORMATS = ["png", "jpeg", "gif", "webp"] as const;
export const SAMPLING_LIMITS = { min: 0, max: 1 } as const;

// Keyed by the end of the request path
export const UNSUPPORTED_OPERATIONS = {
  "converse-stream": "ConverseStream",
  invoke: "InvokeModel",
  "invoke-with-response-stream": "InvokeModelWithResponseStream",
} as const;
