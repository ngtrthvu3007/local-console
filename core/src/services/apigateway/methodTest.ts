import type { Method } from "@aws-sdk/client-api-gateway";
import {
  ANY_METHOD,
  BODYLESS_METHODS,
  CONTENT_TYPE_HEADER,
  DEFAULT_KEY,
  DEFAULT_METHOD,
  NO_STAGE_HINT,
  ROOT_PATH,
  ROUTE_KEY_SEPARATOR,
} from "./constants.ts";
import type { StageRow } from "./apis.ts";
import { describeIntegration } from "./integration.ts";
import type { RouteRow } from "./routeRows.ts";
import { buildTestPath, testInvokeUrl } from "./invokeUrl.ts";
import { JSON_CONTENT_TYPE, SECURITY_HEADERS } from "#shared/constants.ts";
import { reformatJson } from "#shared/utils/json.ts";

export interface MethodTestResult {
  status: number;
  latencyMs: number;
  body: string;
  headers: [string, string][];
}

export const sendsBody = (httpMethod: string) => !BODYLESS_METHODS.includes(httpMethod);

const consoleHeaders = new Set(
  Object.entries(SECURITY_HEADERS).map(([name, value]) => `${name.toLowerCase()}:${value}`),
);

/** Reads the whole body before stopping the clock, so latency includes the download. */
export async function readTestResponse(
  response: Response,
  startedAt: number,
): Promise<MethodTestResult> {
  const text = await response.text();
  return {
    status: response.status,
    latencyMs: Math.round(performance.now() - startedAt),
    body: reformatJson(text),
    headers: [...response.headers].filter(
      ([name, value]) => !consoleHeaders.has(`${name}:${value}`),
    ),
  };
}

interface ApiTestInput {
  base: string;
  apiId: string;
  stage: string;
  pathTemplate: string;
  httpMethod: string;
  pathParams?: Record<string, string>;
  query?: string;
  headers?: [string, string][];
  body?: string;
  integration?: { type?: string; uri?: string };
}

export type ApiTestResult = MethodTestResult & { stage: string; functionName?: string };

const sentMethod = (declared: string, requestMethod?: string) =>
  declared === ANY_METHOD ? (requestMethod ?? DEFAULT_METHOD) : declared;

/**
 * A 4xx / 5xx is the result; only network errors throw.
 * The body is an untyped Blob: a string would get Content-Type text/plain from the browser and Floci would then skip the application/json template, while an untyped Blob sends no Content-Type (unless the caller sets one), which Floci treats as JSON like AWS.
 */
async function runApiTest(input: ApiTestInput, fetcher: typeof fetch): Promise<ApiTestResult> {
  const url = testInvokeUrl(
    input.base,
    input.apiId,
    input.stage,
    buildTestPath(input.pathTemplate, input.pathParams ?? {}),
    input.query ?? "",
  );
  const startedAt = performance.now();
  const response = await fetcher(url, {
    method: input.httpMethod,
    headers: input.headers,
    body: input.body && sendsBody(input.httpMethod) ? new Blob([input.body]) : undefined,
  });
  const view = describeIntegration(input.integration?.type, input.integration?.uri);

  return {
    ...(await readTestResponse(response, startedAt)),
    stage: input.stage,
    functionName: view.kind === "lambda" ? view.functionName : undefined,
  };
}

export type MethodTestInput = Pick<
  ApiTestInput,
  "base" | "apiId" | "pathParams" | "query" | "headers" | "body"
> & {
  stages: readonly StageRow[];
  resourcePath: string;
  method: Method;
  requestMethod?: string;
};

/** Floci serves the latest config on every stage, so the first stage is enough. */
export function runMethodTest(
  { stages, resourcePath, method, requestMethod, ...request }: MethodTestInput,
  fetcher: typeof fetch,
): Promise<ApiTestResult> {
  const stage = stages[0]?.name;
  if (stage === undefined) return Promise.reject(new Error(NO_STAGE_HINT));

  return runApiTest(
    {
      ...request,
      stage,
      pathTemplate: resourcePath,
      httpMethod: sentMethod(method.httpMethod ?? ANY_METHOD, requestMethod),
      integration: method.methodIntegration,
    },
    fetcher,
  );
}

export type RouteTestRequest = Pick<ApiTestInput, "pathParams" | "query" | "headers" | "body"> & {
  requestMethod?: string;
  path?: string;
};

/** Agents often send `orders/42`; the test URL needs the leading slash. */
const rootedPath = (path = "") => (path.startsWith(ROOT_PATH) ? path : `${ROOT_PATH}${path}`);

/** `$default` matches any method and path, so the caller picks both. */
export function routeRequestOf(key: string, path?: string) {
  if (key === DEFAULT_KEY) return { declared: ANY_METHOD, pathTemplate: rootedPath(path) };
  const [declared, pathTemplate] = key.split(ROUTE_KEY_SEPARATOR);
  return { declared, pathTemplate };
}

const hasContentType = (headers: [string, string][]) =>
  headers.some(([name]) => name.toLowerCase() === CONTENT_TYPE_HEADER.toLowerCase());

/**
 * HTTP APIs ignore stages other than $default in Floci, so $default is always called.
 * A body without Content-Type goes out as JSON: Floci hands such a body to the Lambda of an HTTP API as base64.
 */
export function runRouteTest(
  base: string,
  apiId: string,
  route: RouteRow,
  { requestMethod, path, headers = [], ...request }: RouteTestRequest,
  fetcher: typeof fetch,
): Promise<ApiTestResult> {
  const { declared, pathTemplate } = routeRequestOf(route.key, path);
  const sent: [string, string][] =
    request.body && !hasContentType(headers)
      ? [...headers, [CONTENT_TYPE_HEADER, JSON_CONTENT_TYPE]]
      : headers;

  return runApiTest(
    {
      ...request,
      base,
      apiId,
      stage: DEFAULT_KEY,
      pathTemplate,
      httpMethod: sentMethod(declared, requestMethod),
      headers: sent,
      integration: { type: route.integrationType, uri: route.integrationUri },
    },
    fetcher,
  );
}
