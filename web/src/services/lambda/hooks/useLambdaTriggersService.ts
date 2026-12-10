import { useMemo } from "react";
import { createLambdaTriggersService } from "@localconsole/core/lambda";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useApiGatewayService } from "../../apigateway/hooks/useApiGatewayService.ts";
import { useCognitoService } from "../../cognito/hooks/useCognitoService.ts";
import { useEventBridgeService } from "../../eventbridge/hooks/useEventBridgeService.ts";
import { useS3Service } from "../../s3/hooks/useS3Service.ts";
import { useSecretsService } from "../../secretsmanager/hooks/useSecretsService.ts";
import { useSnsService } from "../../sns/hooks/useSnsService.ts";
import { useStepFunctionsService } from "../../stepfunctions/hooks/useStepFunctionsService.ts";
import { useLambdaService } from "./useLambdaService.ts";

export function useLambdaTriggersService() {
  const lambda = useLambdaService();
  const s3 = useS3Service();
  const sns = useSnsService();
  const eventbridge = useEventBridgeService();
  const cognito = useCognitoService();
  const apigateway = useApiGatewayService();
  const secrets = useSecretsService();
  const stepfunctions = useStepFunctionsService();
  const { region } = useLoadedConfig();
  const dynamodb = useMemo(
    () => ({
      getTable: async (table: string) =>
        (await import("../../dynamodb/tableLookup.ts")).getTableIn(region, table),
    }),
    [region],
  );

  return useMemo(
    () =>
      createLambdaTriggersService({
        lambda,
        s3,
        sns,
        eventbridge,
        cognito,
        apigateway,
        secrets,
        stepfunctions,
        dynamodb,
      }),
    [lambda, s3, sns, eventbridge, cognito, apigateway, secrets, stepfunctions, dynamodb],
  );
}
