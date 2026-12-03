import { useMutation } from "@tanstack/react-query";
import { readTestResponse, type MethodTestResult } from "@localconsole/core/apigateway";

interface MethodTestRequest {
  url: string;
  method: string;
  headers: [string, string][];
  body?: string;
}

// Goes through the console's /aws proxy; a 4xx / 5xx is the test result, only network errors fail the mutation
export function useMethodTest() {
  return useMutation({
    mutationFn: async ({
      url,
      method,
      headers,
      body,
    }: MethodTestRequest): Promise<MethodTestResult> => {
      const startedAt = performance.now();
      // A string body gets Content-Type text/plain from the browser, and Floci then skips the application/json template. An untyped Blob sends no Content-Type (unless the user sets one), which Floci treats as JSON like AWS
      const response = await fetch(url, {
        method,
        headers,
        body: body === undefined ? undefined : new Blob([body]),
      });
      return readTestResponse(response, startedAt);
    },
  });
}
