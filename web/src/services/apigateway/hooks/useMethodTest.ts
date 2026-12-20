import { useMutation } from "@tanstack/react-query";
import {
  runMethodTest,
  runRouteTest,
  type MethodTestInput,
  type RouteRow,
  type RouteTestRequest,
} from "@localconsole/core/apigateway";
import { ROUTES } from "@server/constants.ts";

type MethodTestRequest = Omit<MethodTestInput, "base">;

export function useMethodTest() {
  return useMutation({
    mutationFn: (request: MethodTestRequest) =>
      runMethodTest({ ...request, base: ROUTES.awsProxy }, fetch),
  });
}

export function useRouteTest(apiId: string, route: RouteRow) {
  return useMutation({
    mutationFn: (request: RouteTestRequest) =>
      runRouteTest(ROUTES.awsProxy, apiId, route, request, fetch),
  });
}
