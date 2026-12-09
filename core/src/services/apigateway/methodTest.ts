import { BODYLESS_METHODS } from "./constants.ts";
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
