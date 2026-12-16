import { Sha256 } from "@aws-crypto/sha256-js";
import type { GraphqlApi } from "@aws-sdk/client-appsync";
import { SignatureV4 } from "@smithy/signature-v4";
import { AWS_TEST_CREDENTIALS } from "#shared/constants.ts";
import { localEndpoint, operationsOf, proxyGraphqlUrl, queryAlert } from "./apis.ts";
import { AUTH_TYPES, QUERY_ALERTS } from "./constants.ts";

const SIGNING_SERVICE = "appsync";
const CONTENT_TYPE = "application/json";
const HOST_HEADER = "host";

export type QueryAuth =
  | { type: typeof AUTH_TYPES.apiKey; key: string }
  | { type: typeof AUTH_TYPES.cognito; token: string }
  | { type: typeof AUTH_TYPES.iam; region: string };

interface RequestInput {
  graphqlUri: string;
  proxyBase: string;
  flociInternalUrl: string;
  auth: QueryAuth;
  body: string;
}

async function signedHeaders(endpoint: string, region: string, body: string) {
  const url = new URL(endpoint);
  const signer = new SignatureV4({
    service: SIGNING_SERVICE,
    region,
    credentials: AWS_TEST_CREDENTIALS,
    sha256: Sha256,
  });
  const signed = await signer.sign({
    method: "POST",
    protocol: url.protocol,
    hostname: url.hostname,
    port: url.port ? Number(url.port) : undefined,
    path: url.pathname,
    headers: { [HOST_HEADER]: url.host, "content-type": CONTENT_TYPE },
    body,
  });
  const { [HOST_HEADER]: _host, ...headers } = signed.headers;
  return headers;
}

export async function graphqlRequest({
  graphqlUri,
  proxyBase,
  flociInternalUrl,
  auth,
  body,
}: RequestInput): Promise<{ url: string; headers: Record<string, string> }> {
  const url = proxyGraphqlUrl(proxyBase, graphqlUri);
  const base = { "content-type": CONTENT_TYPE };

  if (auth.type === AUTH_TYPES.apiKey) return { url, headers: { ...base, "x-api-key": auth.key } };
  if (auth.type === AUTH_TYPES.cognito)
    return { url, headers: { ...base, authorization: auth.token } };
  const endpoint = localEndpoint(flociInternalUrl, graphqlUri);
  return { url, headers: { ...base, ...(await signedHeaders(endpoint, auth.region, body)) } };
}

export interface GraphqlRun extends Pick<RequestInput, "proxyBase" | "flociInternalUrl" | "auth"> {
  api: Pick<GraphqlApi, "uris">;
  query: string;
  variables?: Record<string, unknown>;
  operationName?: string;
}

/** A name that isn't in the query goes to Floci as is: falling back to the first operation could run a mutation nobody asked for. */
export async function runGraphql(
  { api, query, variables, operationName, ...request }: GraphqlRun,
  fetcher: typeof fetch,
) {
  const operations = operationsOf(query);
  const operation =
    operationName === undefined
      ? operations[0]
      : operations.find(({ name }) => name === operationName);
  if (operation?.kind === "subscription") throw new Error(QUERY_ALERTS.subscription);

  const body = JSON.stringify({
    query,
    variables,
    operationName: operationName ?? operation?.name,
  });
  const { url, headers } = await graphqlRequest({
    ...request,
    graphqlUri: api.uris?.GRAPHQL ?? "",
    body,
  });

  const started = performance.now();
  const response = await fetcher(url, { method: "POST", headers, body });
  const text = await response.text();

  return {
    status: response.status,
    ms: Math.round(performance.now() - started),
    text,
    alert: queryAlert(response.status, text),
  };
}
