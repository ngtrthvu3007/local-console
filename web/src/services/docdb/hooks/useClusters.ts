import { useQuery } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { useDocDbService } from "./useDocDbService.ts";

export const clustersKey = ["docdb", "clusters"];

export function useClusters() {
  const docdb = useDocDbService();

  return useQuery({ queryKey: clustersKey, queryFn: docdb.listClusters });
}

// null = not found. Search the list: DescribeDBClusters by identifier returns 404, which logs console.error
export function useCluster(id: string) {
  const clusters = useClusters();
  const data = clusters.data && (clusters.data.find((cluster) => cluster.id === id) ?? null);
  return { ...clusters, data };
}

export function useCreateCluster() {
  const docdb = useDocDbService();

  return useInvalidatingMutation(docdb.createCluster, clustersKey);
}

export function useDeleteClusters() {
  const docdb = useDocDbService();

  return useInvalidatingMutation(docdb.deleteClusters, clustersKey);
}
