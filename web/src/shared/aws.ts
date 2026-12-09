import { useMemo } from "react";
import { awsClient, existsUnlessMissing, type AwsClientConfig } from "@localconsole/core/shared";
import { ROUTES } from "@server/constants.ts";
import { useLoadedConfig } from "./hooks/useConfig.ts";

export const proxyEndpoint = () => `${window.location.origin}${ROUTES.awsProxy}`;

export function useAwsClient<T>(Client: new (config: AwsClientConfig) => T): T {
  const { region } = useLoadedConfig();

  return useMemo(() => awsClient(Client, { region, endpoint: proxyEndpoint() }), [Client, region]);
}

export const countIn =
  <T>(
    Client: new (config: AwsClientConfig) => T,
    count: (client: T, region: string) => Promise<number>,
  ) =>
  (region: string) =>
    count(awsClient(Client, { region, endpoint: proxyEndpoint() }), region);

// `create` is module-level, so memoizing on the client alone is enough
export function useCoreService<T, S>(
  Client: new (config: AwsClientConfig) => T,
  create: (client: T) => S,
): S {
  const client = useAwsClient(Client);

  return useMemo(() => create(client), [create, client]);
}

// isMissing: for services that report a missing resource with something other than 404 (SQS, SNS, Step Functions)
export const existsQuery = (
  queryKey: readonly unknown[],
  request: () => Promise<unknown>,
  isMissing?: (error: unknown) => boolean,
) => ({ queryKey, queryFn: () => existsUnlessMissing(request, isMissing), retry: false });
