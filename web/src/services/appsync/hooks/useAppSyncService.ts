import { useMemo } from "react";
import { AppSyncClient } from "@aws-sdk/client-appsync";
import { useLoadedConfig } from "@shared/hooks";
import { createAppSyncService } from "@localconsole/core/appsync";
import { useAwsClient } from "@shared/aws.ts";

export function useAppSyncService() {
  const appsync = useAwsClient(AppSyncClient);
  const { region } = useLoadedConfig();

  return useMemo(() => createAppSyncService(appsync, { region }), [appsync, region]);
}
