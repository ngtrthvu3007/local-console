import type { CloudFormationClient } from "@aws-sdk/client-cloudformation";
import { bindClient } from "#shared/utils/bindClient.ts";
import {
  deleteStack,
  deployStack,
  getStack,
  getStackDescription,
  getTemplate,
  listEvents,
  listResources,
  listStacks,
  listStacksWithResources,
} from "./operations/stacks.ts";

export const createCloudFormationService = (cloudformation: CloudFormationClient) =>
  bindClient(cloudformation, {
    listStacks,
    getStack,
    getStackDescription,
    getTemplate,
    listEvents,
    listResources,
    listStacksWithResources,
    deployStack,
    deleteStack,
  });
