import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { ParameterInput } from "@localconsole/core/ssm";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { useSsmService } from "./useSsmService.ts";

const SSM_QUERY_ROOT = "ssm";
const parametersQueryKey = [SSM_QUERY_ROOT, "parameters"];
const parameterQueryKey = (name: string) => [SSM_QUERY_ROOT, "parameter", name];

export function useParameters(enabled: boolean) {
  const ssm = useSsmService();

  return useQuery({ queryKey: parametersQueryKey, queryFn: ssm.listParameters, enabled });
}

export function useParametersByPath(path: string, recursive: boolean) {
  const ssm = useSsmService();

  return useQuery({
    queryKey: [SSM_QUERY_ROOT, "byPath", path, recursive],
    queryFn: () => ssm.listParametersByPath(path, recursive),
    enabled: Boolean(path),
    placeholderData: keepPreviousData,
  });
}

export function useParameter(name: string) {
  const ssm = useSsmService();

  return useQuery({
    queryKey: parameterQueryKey(name),
    queryFn: () => ssm.getParameter(name),
    retry: false,
  });
}

export function useParameterHistory(name: string) {
  const ssm = useSsmService();

  return useQuery({
    queryKey: [SSM_QUERY_ROOT, "history", name],
    queryFn: () => ssm.getParameterHistory(name),
  });
}

export function usePutParameter(editing: boolean) {
  const ssm = useSsmService();

  return useInvalidatingMutation(
    (input: ParameterInput) => ssm.putParameter(input, editing),
    [SSM_QUERY_ROOT],
  );
}

export function useDeleteParameters() {
  const ssm = useSsmService();

  return useInvalidatingMutation(ssm.deleteParameters, [SSM_QUERY_ROOT]);
}
