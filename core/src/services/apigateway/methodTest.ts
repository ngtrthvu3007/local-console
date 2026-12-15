import type { Method } from "@aws-sdk/client-api-gateway";
import { ANY_METHOD, BODYLESS_METHODS, DEFAULT_METHOD, NO_STAGE_HINT } from "./constants.ts";
import type { StageRow } from "./apis.ts";
import { describeIntegration } from "./integration.ts";
import { buildTestPath, testInvokeUrl } from "./invokeUrl.ts";
import { FRAME_PROTECTION_HEADERS } from "#shared/constants.ts";
import { reformatJson } from "#shared/utils/json.ts";

export interface MethodTestResult {
  status: number;
  latencyMs: number;
  body: string;
  headers: [string, string][];
}

export const sendsBody = (httpMethod: string) => !BODYLESS_METHODS.includes(httpMethod);

const consoleHeaders = new Set(
  Object.entries(FRAME_PROTECTION_HEADERS).map(([name, value]) => `${name.toLowerCase()}:${value}`),
);

// Read the whole body before stopping the clock so latency includes the download.
// An empty body (e.g. Floci returns nothing after the Lambda is deleted) is not an error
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

export interface MethodTestInput {
  base: string;
  apiId: string;
  stages: readonly StageRow[];
  resourcePath: string;
  method: Method;
  requestMethod?: string;
  pathParams?: Record<string, string>;
  query?: string;
  headers?: [string, string][];
  body?: string;
}

/**
 * Floci serves the latest config on every stage, so the first stage is enough. A 4xx / 5xx is the result; only network errors throw.
 * The body is an untyped Blob: a string would get Content-Type text/plain from the browser and Floci would then skip the application/json template, while an untyped Blob sends no Content-Type (unless the caller sets one), which Floci treats as JSON like AWS.
 */
export async function runMethodTest(
  input: MethodTestInput,
  fetcher: typeof fetch,
): Promise<MethodTestResult & { stage: string; functionName?: string }> {
  const stage = input.stages[0]?.name;
  if (stage === undefined) throw new Error(NO_STAGE_HINT);

  const declared = input.method.httpMethod ?? ANY_METHOD;
  const httpMethod = declared === ANY_METHOD ? (input.requestMethod ?? DEFAULT_METHOD) : declared;
  const url = testInvokeUrl(
    input.base,
    input.apiId,
    stage,
    buildTestPath(input.resourcePath, input.pathParams ?? {}),
    input.query ?? "",
  );
  const startedAt = performance.now();
  const response = await fetcher(url, {
    method: httpMethod,
    headers: input.headers,
    body: input.body && sendsBody(httpMethod) ? new Blob([input.body]) : undefined,
  });
  const integration = input.method.methodIntegration;
  const view = describeIntegration(integration?.type, integration?.uri);

  return {
    ...(await readTestResponse(response, startedAt)),
    stage,
    functionName: view.kind === "lambda" ? view.functionName : undefined,
  };
}
