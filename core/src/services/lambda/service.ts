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
  addPermission,
  createFunction,
  deleteFunctions,
  type DeleteFunctionsInput,
  deployCode,
  functionExists,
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
  // Code.Location points at Floci's internal host: web rewrites it to the /aws proxy, server uses it as is
  codeUrl: (location: string) => string;
}

// The Triggers tab aggregation lives in a separate facade because those services depend on Lambda
export const createLambdaPermissionService = (lambda: LambdaClient) =>
  bindClient(lambda, { addPermission });

export const createLambdaService = (lambda: LambdaClient, deps: LambdaDeps) => ({
  ...createLambdaPermissionService(lambda),
  ...bindClient(lambda, {
    listFunctions,
    functionExists,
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
  invoke: (input: InvokeInput) => invoke(lambda, input),
});

export type LambdaService = ReturnType<typeof createLambdaService>;
