import { MqClient } from "@aws-sdk/client-mq";
import { createMqService } from "@localconsole/core/mq";
import { useCoreService } from "@shared/aws.ts";

export const useMqService = () => useCoreService(MqClient, createMqService);
