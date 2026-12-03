import { withQuery } from "#shared/utils/paths.ts";

// Floci-only endpoints, not on AWS. Kept in one place so switching emulators only touches this file
export const FLOCI_ENDPOINTS = {
  info: "/_floci/info",
  health: "/_floci/health",
  reset: "/_floci/state/reset",
  sesMailbox: "/_aws/ses",
  sqsMessages: "/_aws/sqs/messages",
  snsSms: "/_aws/sns",
} as const;

const TRAILING_SLASH = /\/$/;

// baseUrl: web uses origin + /aws (proxy), server calls Floci directly (AWS_ENDPOINT_URL)
export const flociUrl = (
  baseUrl: string,
  path: string,
  query: Record<string, string | undefined> = {},
) => withQuery(`${baseUrl.replace(TRAILING_SLASH, "")}${path}`, query);
