import { useQuery } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { ECS_QUERY_ROOT, clusterKey, useEcsService } from "./useEcsService.ts";

const clustersQueryKey = [ECS_QUERY_ROOT, "clusters"];

export function useClusters() {
  const ecs = useEcsService();

  return useQuery({ queryKey: clustersQueryKey, queryFn: ecs.listClusters });
}

export function useCluster(name: string) {
  const ecs = useEcsService();

  return useQuery({ queryKey: clusterKey(name), queryFn: () => ecs.getCluster(name) });
}

export function useCreateCluster() {
  const ecs = useEcsService();

  return useInvalidatingMutation(ecs.createCluster, [ECS_QUERY_ROOT]);
}

export function useDeleteClusters() {
  const ecs = useEcsService();

  // Don't refetch the detail query: deleting from the detail page would show "not found" before returning to the list
  return useInvalidatingMutation(ecs.deleteClusters, clustersQueryKey);
}
