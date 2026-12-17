import { CreateDeploymentCommand, DeleteStageCommand } from "@aws-sdk/client-api-gateway";
import {
  CreateStageCommand,
  DeleteStageCommand as DeleteStageV2Command,
} from "@aws-sdk/client-apigatewayv2";
import { API_VERSIONS } from "#services/apigateway/paths.ts";
import type { ApiGatewayClients, ApiRef } from "./apis.ts";

export async function createStage(
  { v1, v2 }: ApiGatewayClients,
  { version, apiId }: ApiRef,
  name: string,
  autoDeploy: boolean,
) {
  if (version === API_VERSIONS.rest) {
    // A REST stage needs a deployment
    await v1.send(new CreateDeploymentCommand({ restApiId: apiId, stageName: name }));
    return;
  }
  await v2.send(new CreateStageCommand({ ApiId: apiId, StageName: name, AutoDeploy: autoDeploy }));
}

export async function deleteStage(
  { v1, v2 }: ApiGatewayClients,
  { version, apiId }: ApiRef,
  name: string,
) {
  if (version === API_VERSIONS.rest) {
    await v1.send(new DeleteStageCommand({ restApiId: apiId, stageName: name }));
    return;
  }
  await v2.send(new DeleteStageV2Command({ ApiId: apiId, StageName: name }));
}
