import { useQuery } from "@tanstack/react-query";
import type { ApiSettings, ApiVersion } from "@localconsole/core/apigateway";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { LAMBDA_QUERY_ROOT } from "../../lambda/hooks/useFunctions.ts";
import { useApiGatewayService } from "./useApiGatewayService.ts";

// Mọi query của API Gateway nằm dưới key gốc này
const APIGATEWAY_QUERY_ROOT = "apigateway";
const apisQueryKey = [APIGATEWAY_QUERY_ROOT, "apis"];
const anyApiQueryKey = [APIGATEWAY_QUERY_ROOT, "api"];
export const apiQueryKey = (version: ApiVersion, apiId: string, part?: string) =>
  part ? [...anyApiQueryKey, version, apiId, part] : [...anyApiQueryKey, version, apiId];

// Thao tác có thể thêm quyền gọi Lambda: làm mới cả Lambda (tab Triggers đọc policy)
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

  // Chỉ làm mới danh sách: refetch chi tiết API đã xóa trả 404, trang thành not found và gỡ modal
  // trước khi kịp điều hướng (removeQueries cũng vậy: trang render lại là query được tạo và gọi lại)
  return useInvalidatingMutation(apigateway.deleteApi, apisQueryKey);
}
