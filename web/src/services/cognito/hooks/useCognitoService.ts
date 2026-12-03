import { CognitoIdentityProviderClient } from "@aws-sdk/client-cognito-identity-provider";
import { createCognitoService } from "@localconsole/core/cognito";
import { useCoreService } from "@shared/aws.ts";

export const COGNITO_QUERY_ROOT = "cognito";

export const useCognitoService = () =>
  useCoreService(CognitoIdentityProviderClient, createCognitoService);
