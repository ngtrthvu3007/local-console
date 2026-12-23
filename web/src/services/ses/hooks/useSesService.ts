import { useMemo } from "react";
import { SESv2Client } from "@aws-sdk/client-sesv2";
import { useLoadedConfig } from "@shared/hooks";
import { createSesService } from "@localconsole/core/ses";
import { proxyEndpoint, useAwsClient } from "@shared/aws.ts";

export function useSesService() {
  const ses = useAwsClient(SESv2Client);
  const { region } = useLoadedConfig();

  return useMemo(() => createSesService(ses, { flociUrl: proxyEndpoint(), region }), [ses, region]);
}
