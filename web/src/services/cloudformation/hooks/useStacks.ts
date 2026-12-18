import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  isNoUpdatesError,
  isRunning,
  STACK_POLL_INTERVAL_MS,
  type StackTemplateInput,
  NO_CHANGES_NOTICE,
  readOwnResources,
  refuseTakeover,
} from "@localconsole/core/cloudformation";
import { notifyError, notifyInfo, notifySuccess } from "@shared/hooks/useNotify.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useDynamoDbService } from "../../dynamodb/hooks/useDynamoDbService.ts";
import { useLambdaService } from "../../lambda/hooks/useLambdaService.ts";
import { useSnsService } from "../../sns/hooks/useSnsService.ts";
import { useSqsService } from "../../sqs/hooks/useSqsService.ts";
import { useCloudFormationService } from "./useCloudFormationService.ts";
import { CLOUDFORMATION_QUERY_ROOT, resourceIndexQueryKey } from "./useResourceIndex.ts";

const stacksQueryKey = [CLOUDFORMATION_QUERY_ROOT, "stacks"];

const stackQueryKey = (name: string, part?: string) =>
  part
    ? [CLOUDFORMATION_QUERY_ROOT, "stack", name, part]
    : [CLOUDFORMATION_QUERY_ROOT, "stack", name];

const pollWhen = (running: boolean) => (running ? STACK_POLL_INTERVAL_MS : false);

export function useStacks() {
  const cloudformation = useCloudFormationService();

  return useQuery({
    queryKey: stacksQueryKey,
    queryFn: cloudformation.listStacks,
    refetchInterval: ({ state }) =>
      pollWhen(Boolean(state.data?.some((stack) => isRunning(stack.StackStatus)))),
  });
}

export function useStack(name: string) {
  const cloudformation = useCloudFormationService();

  return useQuery({
    queryKey: stackQueryKey(name),
    queryFn: () => cloudformation.getStack(name),
    retry: false,
    refetchInterval: ({ state }) => pollWhen(isRunning(state.data?.StackStatus)),
  });
}

export function useStackDescription(name: string) {
  const cloudformation = useCloudFormationService();

  return useQuery({
    queryKey: stackQueryKey(name, "description"),
    queryFn: () => cloudformation.getStackDescription(name),
    retry: false,
  });
}

export function useStackEvents(name: string, running: boolean) {
  const cloudformation = useCloudFormationService();

  return useQuery({
    queryKey: stackQueryKey(name, "events"),
    queryFn: () => cloudformation.listEvents(name),
    refetchInterval: pollWhen(running),
  });
}

export function useStackResources(name: string, running: boolean) {
  const cloudformation = useCloudFormationService();

  return useQuery({
    queryKey: stackQueryKey(name, "resources"),
    queryFn: () => cloudformation.listResources(name),
    refetchInterval: pollWhen(running),
  });
}

export function useStackTemplate(name: string) {
  const cloudformation = useCloudFormationService();

  return useQuery({
    queryKey: stackQueryKey(name, "template"),
    queryFn: () => cloudformation.getTemplate(name),
    retry: false,
    // No cache: a stack deleted and recreated with the same name would open the old template and Deploy would overwrite it
    gcTime: 0,
  });
}

// Report the result here, not in the page: mutate() callbacks don't run once the user has left. On error the page shows it under the editor if still open (pageOpen), otherwise a flash
export function useDeployStack(editing: boolean, pageOpen: () => boolean) {
  const cloudformation = useCloudFormationService();
  const sqs = useSqsService();
  const sns = useSnsService();
  const lambda = useLambdaService();
  const dynamodb = useDynamoDbService();
  const { region } = useLoadedConfig();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: StackTemplateInput) => {
      const ownResources = editing
        ? await readOwnResources(input.name, () => cloudformation.listResources(input.name))
        : [];
      await refuseTakeover(
        { sqs, sns, lambda, dynamodb },
        input.template,
        { stackName: input.name, region },
        ownResources,
      );
      return cloudformation.deployStack(input, editing);
    },
    onSuccess: (_, { name }) => {
      notifySuccess(`Deployed stack ${name}`);

      return Promise.all([
        queryClient.invalidateQueries({ queryKey: stacksQueryKey }),
        queryClient.invalidateQueries({ queryKey: stackQueryKey(name) }),
        queryClient.invalidateQueries({ queryKey: resourceIndexQueryKey }),
      ]);
    },
    onError: (error, { name }) => {
      if (pageOpen()) return;

      if (isNoUpdatesError(error)) notifyInfo(NO_CHANGES_NOTICE);
      else notifyError(error, `Couldn't deploy ${name}`);
    },
  });
}

export function useDeleteStack() {
  const cloudformation = useCloudFormationService();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: cloudformation.deleteStack,
    // Don't refresh the deleted stack's queries: the detail page would flash not found (400)
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: stacksQueryKey }),
        queryClient.invalidateQueries({ queryKey: resourceIndexQueryKey }),
      ]),
    // DELETE_FAILED: the status changed even though the call failed
    onError: () => queryClient.invalidateQueries({ queryKey: [CLOUDFORMATION_QUERY_ROOT] }),
  });
}
