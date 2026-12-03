import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query";

// Xong thì làm mới các query theo prefix key; trả promise để isPending giữ tới khi tải lại xong
export function useInvalidatingMutation<TData, TVariables = void>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  ...queryKeys: QueryKey[]
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all(queryKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
  });
}
