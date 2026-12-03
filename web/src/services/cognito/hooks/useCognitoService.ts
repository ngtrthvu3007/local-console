import { CognitoIdentityProviderClient } from "@aws-sdk/client-cognito-identity-provider";
import { createCognitoService } from "@localconsole/core/cognito";
import { useCoreService } from "@shared/aws.ts";

// Mọi query của Cognito nằm dưới key gốc này
export const COGNITO_QUERY_ROOT = "cognito";

export const useCognitoService = () =>
  useCoreService(CognitoIdentityProviderClient, createCognitoService);
