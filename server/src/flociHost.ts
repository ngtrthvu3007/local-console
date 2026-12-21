import { LOCAL_HOSTNAMES } from "@localconsole/core/shared";

const LOCAL_HOSTS = new Set<string>(LOCAL_HOSTNAMES);

// Inside the console container, the "localhost" Floci returns is the container itself: use Floci's host
export const reachableHost = (host: string, flociUrl: string) =>
  LOCAL_HOSTS.has(host) ? new URL(flociUrl).hostname : host;
