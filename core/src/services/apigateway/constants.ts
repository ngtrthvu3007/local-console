import type { FlociNote } from "#shared/floci/version.ts";

export const USER_REQUEST_SEGMENT = "_user_request_";
export const EXECUTE_API_SEGMENT = "execute-api";
export const CONNECTIONS_SEGMENT = "@connections";
export const RESTAPIS_SEGMENT = "restapis";

export const LAMBDA_ARN_PREFIX = "arn:aws:lambda:";
export const LAMBDA_URI_MARKER = ":lambda:path/";
export const APIGATEWAY_ARN_PREFIX = "arn:aws:apigateway:";
export const COGNITO_POOL_MARKER = "userpool/";

export const INTEGRATION_TYPES = {
  awsProxy: "AWS_PROXY",
  aws: "AWS",
  http: "HTTP",
  httpProxy: "HTTP_PROXY",
  mock: "MOCK",
} as const;

export const HEADER_ERROR = "Use Header:Value on each line.";

export const ANY_METHOD = "ANY";
export const METHOD_ORDER = [
  ANY_METHOD,
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
];

export const APIGATEWAY_PRINCIPAL = "apigateway.amazonaws.com";
export const SOURCE_ARN_KEY = "AWS:SourceArn";

export const WEBSOCKET_SCHEME = "ws://";
export const EXECUTE_API_ARN_PREFIX = "arn:aws:execute-api:";
// Terraform often omits stage / method in SourceArn; treat a missing one as matching anything
export const ARN_WILDCARD = "*";
// A Lambda authorizer's SourceArn uses <apiId>/authorizers/<authorizerId> instead of stage / method
export const AUTHORIZERS_ARN_SEGMENT = "authorizers";

export const INTEGRATION_LABELS = {
  lambdaProxy: "Lambda proxy",
  lambda: "Lambda",
  httpProxy: "HTTP proxy",
  mock: "Mock",
  aws: "AWS",
  other: "Other",
} as const;

// fetch rejects a body on GET / HEAD
export const BODYLESS_METHODS = ["GET", "HEAD"];
export const NO_STAGE_HINT = "Create a stage to test this method.";
export const AUTHORIZER_TEST_NOTE =
  "The method's authorizer runs: add the Authorization header it expects.";
export const LAMBDA_LOGS_LABEL = "Lambda logs: ";
export const MONITOR_SUFFIX = " › Monitor";
export const EMPTY_BODY_TEXT = "No body.";

export const AUTH_NONE = "NONE";
export const AUTH_IAM = "AWS_IAM";
export const AUTH_CUSTOM = "CUSTOM";
export const IAM_NOTE =
  "Floci checks the signature, not IAM policies. Test sends unsigned requests.";
export const AUTHORIZER_TYPE_LABELS: Partial<Record<string, string>> = {
  COGNITO_USER_POOLS: "Cognito user pools",
  TOKEN: "Lambda (TOKEN)",
  REQUEST: "Lambda (REQUEST)",
  JWT: "JWT",
};
export const NOT_FOUND_LINK = "View APIs";
export const NOT_FOUND_DESCRIPTION = "It may have been deleted, or the id is wrong.";
export const WEBSOCKET_PROTOCOL = "WEBSOCKET";
export const HTTP_PROTOCOL = "HTTP";
export const IDENTITY_SEPARATOR = ", ";
export const INTEGRATION_ARROW = " → ";
export const ROUTE_SELECTION_LABEL = "Route selection: ";
export const INTEGRATION_TARGET_PREFIX = "integrations/";
export const AUTHORIZER_TYPES = {
  cognito: "COGNITO_USER_POOLS",
  jwt: "JWT",
  token: "TOKEN",
  request: "REQUEST",
} as const;
export const JWT_ISSUER_LABEL = "issuer ";
export const LOCAL_ISSUER_POPOVER =
  "Floci blocks local Cognito issuers, so requests get 401. Use a Lambda or Cognito user pool authorizer on a REST API to test sign-in locally.";
export const STAGES_DESCRIPTION =
  "Floci serves the latest configuration on every stage; deployments have no effect.";
export const URL_LABELS = {
  machine: "From your machine",
  compose: "From a container in compose",
  webSocket: "WebSocket URL",
  connections: "@connections URL",
} as const;

export const CFN_API_TYPES = {
  v1: "AWS::ApiGateway::RestApi",
  v2: "AWS::ApiGatewayV2::Api",
} as const;

export const LAMBDA_INVOCATION_PATH = `${LAMBDA_URI_MARKER}2015-03-31/functions/`;
export const INVOCATIONS_SUFFIX = "/invocations";
export const COGNITO_POOL_ARN_PREFIX = "arn:aws:cognito-idp:";
export const IDENTITY_PREFIXES = {
  REST: "method.request.",
  HTTP: "$request.",
  WebSocket: "route.request.",
} as const;
export const IDENTITY_LIST_SEPARATOR = ",";

// Lambda StatementId: [A-Za-z0-9_-], at most 100 chars
export const STATEMENT_ID_PREFIX = "apigateway";
export const STATEMENT_ID_MAX_LENGTH = 100;
export const GRANT_LABEL = "Grant API Gateway permission to invoke the function";
export const GRANT_DESCRIPTION =
  "Floci doesn't check this permission; Lambda › Triggers uses it to show this API.";
export const GRANT_FAILED_PREFIX = "Couldn't grant permission: ";
export const LOCKED_INTEGRATION =
  "Edit this integration in your IaC: the console edits Lambda and HTTP proxy integrations.";
export const HAS_CHILDREN_REASON = "Delete its child resources first.";
export const GREEDY_LEAF_REASON = "A greedy path variable must be the last part of the path.";
export const TWO_WAY_LABEL = "Send the function's response to the client";

export const NAME_MAX_LENGTH = 128;
export const DEFAULT_KEY = "$default";
export const DEFAULT_ROUTE_SELECTION = "$request.body.action";
export const DEFAULT_IDENTITY_HEADER = "Authorization";
// API Gateway always invokes Lambda with POST, whatever the API method
export const LAMBDA_INVOKE_METHOD = "POST";
export const PAYLOAD_FORMAT_VERSIONS = { v1: "1.0", v2: "2.0" } as const;
export const ROOT_RESOURCE_REASON = "The root resource can't be deleted.";
export const DEFAULT_METHOD = "GET";
// $connect is the only WebSocket route that accepts an authorizer (AWS rule)
export const CONNECT_ROUTE = "$connect";
export const DISCONNECT_ROUTE = "$disconnect";
export const ONE_WAY_ROUTES: readonly string[] = [CONNECT_ROUTE, DISCONNECT_ROUTE];
export const CONNECT_ONLY_AUTHORIZER = "Only the $connect route takes an authorizer.";
export const AUTHORIZER_TYPE_LOCKED =
  "The authorizer type can't change. Create a new authorizer instead.";
export const TWO_WAY_LOCKED =
  "Floci keeps replying once this is on. To stop, delete the route and create it again.";
export const SELECTION_EXPRESSION_REPLIES =
  "Floci 2.6.0 also replies when the route has a route response selection expression but no route response.";
export const AUTHORIZER_TYPES_BY_API = {
  REST: [AUTHORIZER_TYPES.token, AUTHORIZER_TYPES.request, AUTHORIZER_TYPES.cognito],
  HTTP: [AUTHORIZER_TYPES.request, AUTHORIZER_TYPES.jwt],
  WebSocket: [AUTHORIZER_TYPES.request],
} as const;
export const authorizerTypesMessage = (apiType: keyof typeof AUTHORIZER_TYPES_BY_API) =>
  `${apiType} APIs take these authorizer types: ${AUTHORIZER_TYPES_BY_API[apiType].join(", ")}.`;
export const resourceNotFoundMessage = (resourceId: string) => `Resource ${resourceId} not found.`;
export const ROUTE_KEY_HINT =
  "$connect, $disconnect, $default, or a value the route selection expression returns.";
export const ROUTE_PATH_HINT =
  "Starts with /. {name} for a path variable, {name+} at the end for the rest of the path.";
export const PATH_PART_HINT =
  "Letters, numbers, periods (.), hyphens (-) and underscores (_). {name} for a path variable, {name+} for the rest of the path.";
export const HTTP_PROXY_URL_HINT = "HTTP proxy. Use {name} for path variables of this resource.";
export const STAGE_NAME_HINT = "Letters, numbers, hyphens (-) and underscores (_).";
export const ROOT_PATH = "/";
export const ACCESS_TOKEN_NOTE: FlociNote = {
  text: "Floci also accepts access tokens; AWS accepts only ID tokens unless the method has OAuth scopes.",
  fixedIn: "2.7.0",
};
// Route key HTTP: "<METHOD> <path>"
export const ROUTE_KEY_SEPARATOR = " ";
export const CONTENT_TYPE_HEADER = "Content-Type";
export const MISSING_AUTHORIZER = "This authorizer no longer exists. Choose another one.";
export const ALL_METHODS_REASON = "This resource already has every method.";
