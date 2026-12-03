import type { LambdaClient } from "@aws-sdk/client-lambda";
import type { LogsService } from "#services/logs/service.ts";
import type { SecretsService } from "#services/secretsmanager/service.ts";
import { bindClient } from "#shared/utils/bindClient.ts";
import {
  getAsyncInvocation,
  putAsyncInvocation,
  removeAsyncInvocation,
} from "./operations/asyncInvocation.ts";
import {
  createFunction,
  deleteFunctions,
  type DeleteFunctionsInput,
  deployCode,
  getCodePackage,
  getFunction,
  getPolicy,
  listFunctions,
  listFunctionsWithTriggers,
  listRotationUses,
  updateConfiguration,
} from "./operations/functions.ts";
import { invoke, type InvokeInput } from "./operations/invoke.ts";
import {
  createQueueTrigger,
  createStreamTrigger,
  deleteMapping,
  editMapping,
  hasMappings,
  listMappings,
  setMappingEnabled,
} from "./operations/mappings.ts";

interface LambdaDeps {
  logs: LogsService;
  secrets: SecretsService;
  // Code.Location trỏ host nội bộ của Floci: web đổi sang proxy /aws, server dùng nguyên
  codeUrl: (location: string) => string;
}

// Tab Triggers gom từ S3 / SNS / EventBridge… nằm ở facade riêng (các service đó phụ thuộc Lambda)
export const createLambdaService = (lambda: LambdaClient, deps: LambdaDeps) => ({
  ...bindClient(lambda, {
    listFunctions,
    getFunction,
    getPolicy,
    createFunction,
    listFunctionsWithTriggers,
    updateConfiguration,
    deployCode,
    getAsyncInvocation,
    putAsyncInvocation,
    removeAsyncInvocation,
    listMappings,
    hasMappings,
    createStreamTrigger,
    createQueueTrigger,
    deleteMapping,
    editMapping,
    setMappingEnabled,
  }),
  listRotationUses: (functions: readonly { name: string; arn: string }[]) =>
    listRotationUses(deps.secrets, functions),
  deleteFunctions: (input: DeleteFunctionsInput) => deleteFunctions(lambda, deps.logs, input),
  getCodePackage: (location: string) => getCodePackage(deps.codeUrl(location)),
  invoke: (input: InvokeInput) => invoke(lambda, deps.logs, input),
});

export type LambdaService = ReturnType<typeof createLambdaService>;
