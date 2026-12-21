import { indexKey } from "@localconsole/core/cloudformation";
import { createTerraformService } from "@localconsole/core/terraform";
import { proxyEndpoint } from "@shared/aws.ts";
import { s3Client } from "../s3/hooks/useS3Service.ts";

/** Loaded only via dynamic import() (useTerraformIndex): keeps zod and the S3 SDK out of the main bundle. */
export async function loadTerraformLookup(region: string) {
  const index = await createTerraformService(s3Client(region, proxyEndpoint())).loadIndex(region);
  return (type: string, physicalId: string) => index.get(indexKey(type, physicalId));
}
