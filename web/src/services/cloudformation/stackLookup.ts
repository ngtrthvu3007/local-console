import { CloudFormationClient } from "@aws-sdk/client-cloudformation";
import {
  buildResourceIndex,
  createCloudFormationService,
  indexKey,
} from "@localconsole/core/cloudformation";
import { awsClient } from "@localconsole/core/shared";
import { proxyEndpoint } from "@shared/aws.ts";

// Loaded only via dynamic import() (useResourceIndex): named imports keep the SDK in its own chunk
export async function loadStackLookup(region: string) {
  const client = awsClient(CloudFormationClient, { region, endpoint: proxyEndpoint() });
  const index = buildResourceIndex(
    await createCloudFormationService(client).listStacksWithResources(),
  );
  return (type: string, physicalId: string) => index.get(indexKey(type, physicalId));
}
