import { useQuery } from "@tanstack/react-query";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { useDocDbService } from "./useDocDbService.ts";

// Query duy nhất của DocumentDB: cluster kèm instance của chúng
export const clustersKey = ["docdb", "clusters"];

export function useClusters() {
  const docdb = useDocDbService();

  return useQuery({ queryKey: clustersKey, queryFn: docdb.listClusters });
}

// null = không có. Dò trong danh sách: DescribeDBClusters theo identifier trả 404 → console.error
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
