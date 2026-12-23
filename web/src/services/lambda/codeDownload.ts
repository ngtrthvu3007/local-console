import { proxyEndpoint } from "@shared/aws.ts";

// Code.Location points at Floci's internal host, unreachable from the browser: go through the proxy
// so Floci sees the host it signed
export function codeDownloadUrl(location: string) {
  const url = new URL(location);
  return `${proxyEndpoint()}${url.pathname}${url.search}`;
}
