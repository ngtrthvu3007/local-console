import { useQuery } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import type { DistributionConfig } from "@aws-sdk/client-cloudfront";
import { useCloudFrontService } from "./useCloudFrontService.ts";

export const CLOUDFRONT_QUERY_ROOT = "cloudfront";
const distributionsQueryKey = [CLOUDFRONT_QUERY_ROOT, "distributions"];
const distributionQueryKey = (id: string) => [CLOUDFRONT_QUERY_ROOT, "distribution", id];

export function useDistributions() {
  const cloudfront = useCloudFrontService();

  return useQuery({ queryKey: distributionsQueryKey, queryFn: cloudfront.listDistributions });
}

export function useDistribution(id: string) {
  const cloudfront = useCloudFrontService();

  return useQuery({
    queryKey: distributionQueryKey(id),
    queryFn: () => cloudfront.getDistribution(id),
  });
}

export function useUpdateDistribution(id: string) {
  const cloudfront = useCloudFrontService();

  return useInvalidatingMutation(
    (change: (config: DistributionConfig) => DistributionConfig) =>
      cloudfront.updateDistribution(id, change),
    [CLOUDFRONT_QUERY_ROOT],
  );
}

export function useDeleteDistribution() {
  const cloudfront = useCloudFrontService();

  // Refresh only the list: refetching the deleted distribution's detail makes Floci return 404, and the browser logs console.error before the detail page navigates back
  return useInvalidatingMutation(cloudfront.deleteDistribution, distributionsQueryKey);
}

export function useCreateDistribution() {
  const cloudfront = useCloudFrontService();

  return useInvalidatingMutation(cloudfront.createDistribution, [CLOUDFRONT_QUERY_ROOT]);
}
