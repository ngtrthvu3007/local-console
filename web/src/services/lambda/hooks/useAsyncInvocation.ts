import { useQuery } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import type { AsyncInvocationInput } from "@localconsole/core/lambda";
import { functionQueryKey } from "./useFunctions.ts";
import { useLambdaService } from "./useLambdaService.ts";

const ASYNC_PART = "async-invocation";

export function useAsyncInvocation(name: string) {
  const lambda = useLambdaService();

  return useQuery({
    queryKey: functionQueryKey(name, ASYNC_PART),
    queryFn: () => lambda.getAsyncInvocation(name),
  });
}

export function usePutAsyncInvocation(name: string) {
  const lambda = useLambdaService();

  return useInvalidatingMutation(
    (values: AsyncInvocationInput) => lambda.putAsyncInvocation(name, values),
    functionQueryKey(name, ASYNC_PART),
  );
}

export function useRemoveAsyncInvocation(name: string) {
  const lambda = useLambdaService();

  return useInvalidatingMutation(
    () => lambda.removeAsyncInvocation(name),
    functionQueryKey(name, ASYNC_PART),
  );
}
