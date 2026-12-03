import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DATABASE_ACTIONS, isTransitional, type DatabaseActionInput } from "@localconsole/core/rds";
import { useInvalidatingMutation } from "@shared/hooks/useInvalidatingMutation.ts";
import { DB_REFRESH_INTERVAL_MS } from "../constants.ts";
import { useRdsService } from "./useRdsService.ts";

const RDS_QUERY_ROOT = "rds";
const databasesQueryKey = [RDS_QUERY_ROOT, "databases"];
const databaseQueryKey = (id: string) => [RDS_QUERY_ROOT, "database", id];

export function useDatabases() {
  const rds = useRdsService();

  return useQuery({
    queryKey: databasesQueryKey,
    queryFn: rds.listDatabases,
    refetchInterval: (query) =>
      query.state.data?.some(isTransitional) ? DB_REFRESH_INTERVAL_MS : false,
  });
}

export function useDatabase(id: string) {
  const rds = useRdsService();

  return useQuery({
    queryKey: databaseQueryKey(id),
    queryFn: () => rds.getDatabase(id),
    retry: false,
    refetchInterval: (query) =>
      query.state.data && isTransitional(query.state.data) ? DB_REFRESH_INTERVAL_MS : false,
  });
}

export function useCreateDatabase() {
  const rds = useRdsService();

  return useInvalidatingMutation(rds.createDatabase, databasesQueryKey);
}

export function useDatabaseAction() {
  const rds = useRdsService();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: DatabaseActionInput) => rds.runDatabaseAction(input),
    // Floci drops a deleted DB immediately: refetching details would 404 (console error) before the page leaves
    onSuccess: (_result, { action }) =>
      queryClient.invalidateQueries({
        queryKey: action === DATABASE_ACTIONS.delete ? databasesQueryKey : [RDS_QUERY_ROOT],
      }),
  });
}
