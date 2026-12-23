import { useQuery } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks";
import type { ApiSettings, ApiVersion } from "@localconsole/core/apigateway";
import { LAMBDA_QUERY_ROOT } from "../../lambda/hooks/useFunctions.ts";
import { useApiGatewayService } from "./useApiGatewayService.ts";

const APIGATEWAY_QUERY_ROOT = "apigateway";
const apisQueryKey = [APIGATEWAY_QUERY_ROOT, "apis"];
const anyApiQueryKey = [APIGATEWAY_QUERY_ROOT, "api"];
export const apiQueryKey = (version: ApiVersion, apiId: string, part?: string) =>
  part ? [...anyApiQueryKey, version, apiId, part] : [...anyApiQueryKey, version, apiId];

// May add a Lambda invoke permission: refresh Lambda too (its Triggers tab reads the policy)
export const lambdaQueryKey = [LAMBDA_QUERY_ROOT];

export function useApis() {
  const apigateway = useApiGatewayService();

  return useQuery({ queryKey: apisQueryKey, queryFn: apigateway.listApis });
}

export function useCreateApi() {
  const apigateway = useApiGatewayService();

  return useInvalidatingMutation(apigateway.createApi, apisQueryKey, lambdaQueryKey);
}

export function useUpdateApi(version: ApiVersion, apiId: string) {
  const apigateway = useApiGatewayService();

  return useInvalidatingMutation(
    (values: ApiSettings) => apigateway.updateApi({ version, apiId }, values),
    apisQueryKey,
    apiQueryKey(version, apiId),
  );
}

export function useDeleteApi() {
  const apigateway = useApiGatewayService();

  // Refresh only the list: refetching the deleted API returns 404, which turns the page into not
  // found and unmounts the modal before it navigates. removeQueries fails too: the re-render
  // recreates and refetches the query
  return useInvalidatingMutation(apigateway.deleteApi, apisQueryKey);
}
