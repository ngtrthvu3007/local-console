import type { S3Client } from "@aws-sdk/client-s3";
import { bindClient } from "#shared/utils/bindClient.ts";
import { forceUnlock, getState, listStates } from "./operations/states.ts";

export const createTerraformService = (s3: S3Client) =>
  bindClient(s3, { listStates, getState, forceUnlock });

export type TerraformService = ReturnType<typeof createTerraformService>;
