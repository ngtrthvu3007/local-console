import type { CloudFormationClient } from "@aws-sdk/client-cloudformation";
import { bindClient } from "#shared/utils/bindClient.ts";
import {
  deleteStack,
  deployStack,
  editLock,
  getStack,
  getStackDescription,
  getTemplate,
  listEvents,
  listResources,
  listStacks,
  listStacksWithResources,
  waitForStack,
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
    waitForStack,
    deleteStack,
    editLock,
  });
