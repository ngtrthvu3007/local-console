export const DEFAULTS = {
  port: 3702,
  // The port has no login: a host run must not be reachable from the network
  host: "127.0.0.1",
} as const;

export const MIN_PORT = 1;
export const MAX_PORT = 65535;

export const DEV_VERSION = "dev";

export const MAX_BODY_BYTES = 100 * 1024 * 1024;
