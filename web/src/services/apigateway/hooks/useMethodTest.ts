import { useMutation } from "@tanstack/react-query";
import { runMethodTest, type MethodTestInput } from "@localconsole/core/apigateway";
import { ROUTES } from "@server/constants.ts";

type MethodTestRequest = Omit<MethodTestInput, "base">;

export function useMethodTest() {
  return useMutation({
    mutationFn: (request: MethodTestRequest) =>
      runMethodTest({ ...request, base: ROUTES.awsProxy }, fetch),
  });
}
