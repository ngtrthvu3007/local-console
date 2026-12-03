import { CloudWatchLogsClient } from "@aws-sdk/client-cloudwatch-logs";
import { createLogsService } from "@localconsole/core/logs";
import { useCoreService } from "../aws.ts";

export const useLogsService = () => useCoreService(CloudWatchLogsClient, createLogsService);
