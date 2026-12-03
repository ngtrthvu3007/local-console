import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ServiceUpdate, ServiceValues } from "@localconsole/core/ecs";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { clusterKey, useEcsService } from "./useEcsService.ts";

// Under the cluster key: running / stopping tasks also changes service counts
const servicesKey = (cluster: string) => [...clusterKey(cluster), "services"];

export function useServices(cluster: string, enabled: boolean) {
  const ecs = useEcsService();

  return useQuery({
    queryKey: servicesKey(cluster),
    queryFn: () => ecs.listServices(cluster),
    enabled,
  });
}

export function useService(cluster: string, name: string, enabled: boolean) {
  const ecs = useEcsService();

  return useQuery({
    // Outside the list key: deleting from the detail page must not refetch it into "not found" before leaving
    queryKey: [...clusterKey(cluster), "service", name],
    queryFn: () => ecs.getService(cluster, name),
    enabled,
  });
}

export function useCreateService(cluster: string) {
  const ecs = useEcsService();

  return useInvalidatingMutation(
    (values: ServiceValues) => ecs.createService(cluster, values),
    clusterKey(cluster),
  );
}

export function useUpdateService(cluster: string, service: string) {
  const ecs = useEcsService();

  return useInvalidatingMutation(
    (update: ServiceUpdate) => ecs.updateService(cluster, service, update),
    clusterKey(cluster),
  );
}

export function useDeleteServices(cluster: string) {
  const ecs = useEcsService();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (names: readonly string[]) => ecs.deleteServices(cluster, names),
    // Don't touch the service detail query: deleting from the detail page and refetching it shows "not found" before leaving
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: servicesKey(cluster) }),
        queryClient.invalidateQueries({ queryKey: clusterKey(cluster), exact: true }),
      ]),
  });
}
