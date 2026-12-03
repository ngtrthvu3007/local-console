import { useMemo } from "react";
import { ECSClient } from "@aws-sdk/client-ecs";
import { createEcsService } from "@localconsole/core/ecs";
import { useAwsClient } from "@shared/aws.ts";
import { useLogsService } from "@shared/logs/useLogsService.ts";

export const ECS_QUERY_ROOT = "ecs";

export const clusterKey = (cluster: string) => [ECS_QUERY_ROOT, "cluster", cluster];

export function useEcsService() {
  const ecs = useAwsClient(ECSClient);
  const logs = useLogsService();

  return useMemo(() => createEcsService(ecs, { logs }), [ecs, logs]);
}
