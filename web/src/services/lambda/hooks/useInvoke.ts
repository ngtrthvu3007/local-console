import { useMutation } from "@tanstack/react-query";
import type { InvokeInput } from "@localconsole/core/lambda";
import { useLambdaService } from "./useLambdaService.ts";

export function useInvoke(functionName: string) {
  const lambda = useLambdaService();

  return useMutation({
    mutationFn: (input: Omit<InvokeInput, "functionName">) =>
      lambda.invoke({ ...input, functionName }),
  });
}
