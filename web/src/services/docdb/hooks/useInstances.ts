import type { NewInstance } from "@localconsole/core/docdb";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { clustersKey } from "./useClusters.ts";
import { useDocDbService } from "./useDocDbService.ts";

export function useAddInstance(cluster: string) {
  const docdb = useDocDbService();

  return useInvalidatingMutation(
    (instance: NewInstance) => docdb.addInstance(cluster, instance),
    clustersKey,
  );
}

export function useDeleteInstances() {
  const docdb = useDocDbService();

  return useInvalidatingMutation(docdb.deleteInstances, clustersKey);
}
