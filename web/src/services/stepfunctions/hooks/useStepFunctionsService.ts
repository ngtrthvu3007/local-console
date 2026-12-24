import { useMemo } from "react";
import { SFNClient } from "@aws-sdk/client-sfn";
import { useLoadedConfig } from "@shared/hooks";
import { createStepFunctionsService } from "@localconsole/core/stepfunctions";
import { useAwsClient } from "@shared/aws.ts";

export function useStepFunctionsService() {
  const sfn = useAwsClient(SFNClient);
  const { region } = useLoadedConfig();

  return useMemo(() => createStepFunctionsService(sfn, { region }), [sfn, region]);
}
