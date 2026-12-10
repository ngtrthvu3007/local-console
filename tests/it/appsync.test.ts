import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AppSyncClient,
  CreateApiKeyCommand,
  CreateDataSourceCommand,
  CreateFunctionCommand as CreateAppSyncFunctionCommand,
  CreateGraphqlApiCommand,
  CreateResolverCommand,
  DeleteApiKeyCommand,
  DeleteDataSourceCommand,
  DeleteGraphqlApiCommand,
  DeleteResolverCommand,
  GetDataSourceCommand,
  GetGraphqlApiCommand,
  GetIntrospectionSchemaCommand,
  GetSchemaCreationStatusCommand,
  ListResolversByFunctionCommand,
  ListResolversCommand,
  StartSchemaCreationCommand,
  UpdateDataSourceCommand,
  UpdateFunctionCommand,
  UpdateGraphqlApiCommand,
  UpdateResolverCommand,
} from "@aws-sdk/client-appsync";
import { CreateTableCommand, DeleteTableCommand, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DeleteFunctionCommand, LambdaClient } from "@aws-sdk/client-lambda";
import {
  AdminCreateUserCommand,
  AdminSetUserPasswordCommand,
  CognitoIdentityProviderClient,
  CreateUserPoolClientCommand,
  CreateUserPoolCommand,
  DeleteUserPoolCommand,
  InitiateAuthCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { Sha256 } from "@aws-crypto/sha256-js";
import { SignatureV4 } from "@smithy/signature-v4";
import { strToU8 } from "fflate";
import {
  functionInput,
  resolverInput,
  withAuthorization,
} from "../../core/src/services/appsync/apis.ts";
import {
  AUTH_TYPES,
  DATA_SOURCE_TYPES,
  RESOLVER_KINDS,
  RUNTIMES,
} from "../../core/src/services/appsync/constants.ts";
import { isNotFoundError } from "../../core/src/shared/aws/errors.ts";
import {
  ACCOUNT_ID,
  AWS_PROXY_URL,
  TEST_CREDENTIALS,
  consoleConfig,
  createTestFunction,
  uniqueName,
  viaConsole,
  waitFor,
} from "./helpers.ts";

const HTTP_UNAUTHORIZED = 401;
const SCHEMA = `
type Todo { id: ID! title: String }
type Query { getTodo(id: ID!): Todo echo(text: String): String first(id: ID!): Todo }
type Mutation { addTodo(id: ID!, title: String): Todo }
`;
const JS_RUNTIME = { name: "APPSYNC_JS" as const, runtimeVersion: "1.0.0" };
const RESPONSE = "export function response(ctx) { return ctx.result; }";
const GET_ITEM = `import { util } from "@aws-appsync/utils";
export function request(ctx) { return { operation: "GetItem", key: util.dynamodb.toMapValues({ id: ctx.args.id }) }; }
${RESPONSE}`;
const PUT_ITEM = `import { util } from "@aws-appsync/utils";
export function request(ctx) {
  return {
    operation: "PutItem",
    key: util.dynamodb.toMapValues({ id: ctx.args.id }),
    attributeValues: util.dynamodb.toMapValues({ title: ctx.args.title }),
  };
}
${RESPONSE}`;
const INVOKE = `export function request(ctx) { return { operation: "Invoke", payload: { arguments: ctx.args } }; }
${RESPONSE}`;
const GET_ITEM_SHOUTED = GET_ITEM.replace(
  RESPONSE,
  'export function response(ctx) { return { title: ctx.result.title + "!" }; }',
);
const PIPELINE = `export function request(ctx) { return {}; }
export function response(ctx) { return ctx.prev.result; }`;

const table = uniqueName("appsync");
const functionName = uniqueName("appsync");

let appsync: AppSyncClient;
let dynamodb: DynamoDBClient;
let lambda: LambdaClient;
let apiId = "";
let apiKey = "";
let graphqlPath = "";
let pipelineFunctionId = "";

const schemaStatus = async (id: string) =>
  waitFor("schema to settle", async () => {
    const result = await appsync.send(new GetSchemaCreationStatusCommand({ apiId: id }));
    return result.status === "PROCESSING" ? undefined : result;
  });

const saveSchema = async (id: string, sdl: string) => {
  await appsync.send(new StartSchemaCreationCommand({ apiId: id, definition: strToU8(sdl) }));
  return schemaStatus(id);
};

const query = (body: { query: string; variables?: object }, key = apiKey) =>
  fetch(`${AWS_PROXY_URL}${graphqlPath}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key },
    body: JSON.stringify(body),
  });

const jsCode = (code: string) => ({ runtime: RUNTIMES.js, code, request: "", response: "" });

const resolver = (typeName: string, fieldName: string, dataSourceName: string, code: string) =>
  appsync.send(
    new CreateResolverCommand({
      apiId,
      typeName,
      fieldName,
      dataSourceName,
      runtime: JS_RUNTIME,
      code,
    }),
  );

beforeAll(async () => {
  const config = viaConsole((await consoleConfig()).region);
  appsync = new AppSyncClient(config);
  dynamodb = new DynamoDBClient(config);
  lambda = new LambdaClient(config);

  await dynamodb.send(
    new CreateTableCommand({
      TableName: table,
      KeySchema: [{ AttributeName: "id", KeyType: "HASH" }],
      AttributeDefinitions: [{ AttributeName: "id", AttributeType: "S" }],
      BillingMode: "PAY_PER_REQUEST",
    }),
  );
  await createTestFunction(lambda, {
    name: functionName,
    source: "export const handler = async (event) => `echo:${event.arguments.text}`;",
    role: "lc-it-appsync",
  });

  const { graphqlApi } = await appsync.send(
    new CreateGraphqlApiCommand({ name: uniqueName("appsync"), authenticationType: "API_KEY" }),
  );
  apiId = graphqlApi?.apiId ?? "";
  graphqlPath = new URL(graphqlApi?.uris?.GRAPHQL ?? "").pathname;
  apiKey = (await appsync.send(new CreateApiKeyCommand({ apiId }))).apiKey?.id ?? "";
});

afterAll(async () => {
  await appsync.send(new DeleteGraphqlApiCommand({ apiId })).catch(() => undefined);
  await dynamodb.send(new DeleteTableCommand({ TableName: table })).catch(() => undefined);
  await lambda
    .send(new DeleteFunctionCommand({ FunctionName: functionName }))
    .catch(() => undefined);
});

const HELLO = `export function request(ctx) { return { payload: "hi" }; }
${RESPONSE}`;
const PASSWORD = "Passw0rd!x";

async function cognitoApi(userPoolId: string, region: string) {
  const { graphqlApi } = await appsync.send(
    new CreateGraphqlApiCommand({
      name: uniqueName("appsync"),
      authenticationType: "AMAZON_COGNITO_USER_POOLS",
      userPoolConfig: { userPoolId, awsRegion: region, defaultAction: "ALLOW" },
      additionalAuthenticationProviders: [{ authenticationType: "AWS_IAM" }],
    }),
  );
  const id = graphqlApi?.apiId ?? "";
  await saveSchema(id, "type Query { hello: String }");
  await appsync.send(new CreateDataSourceCommand({ apiId: id, name: "none", type: "NONE" }));
  await appsync.send(
    new CreateResolverCommand({
      apiId: id,
      typeName: "Query",
      fieldName: "hello",
      dataSourceName: "none",
      runtime: JS_RUNTIME,
      code: HELLO,
    }),
  );
  return graphqlApi;
}

describe("appsync", () => {
  it("has no schema until one is saved", async () => {
    await expect(
      appsync.send(new GetIntrospectionSchemaCommand({ apiId, format: "SDL" })),
    ).rejects.toMatchObject({ $metadata: { httpStatusCode: 404 } });
  });

  it("reports schema errors as a JSON string, keeping the old schema", async () => {
    expect((await saveSchema(apiId, SCHEMA)).status).toBe("SUCCESS");

    const failed = await saveSchema(apiId, "type Query { broken: Nope }");
    expect(failed.status).toBe("FAILED");
    expect(JSON.parse(failed.details ?? "").detail.codeErrors.length).toBeGreaterThan(0);

    const { schema } = await appsync.send(
      new GetIntrospectionSchemaCommand({ apiId, format: "SDL" }),
    );
    // Floci wraps the SDL in JSON {"schema":{"definition"}} (AWS returns plain SDL): the console must unwrap it
    expect(JSON.parse(new TextDecoder().decode(schema)).schema.definition).toContain("addTodo");
  });

  it("renames the API and adds IAM auth, keeping the API key working", async () => {
    const { region } = await consoleConfig();
    const { graphqlApi } = await appsync.send(new GetGraphqlApiCommand({ apiId }));
    const name = uniqueName("appsync");
    await appsync.send(
      new UpdateGraphqlApiCommand({
        ...withAuthorization(graphqlApi ?? {}, {
          defaultType: AUTH_TYPES.apiKey,
          additional: [AUTH_TYPES.iam],
          region,
        }),
        name,
      }),
    );

    const updated = (await appsync.send(new GetGraphqlApiCommand({ apiId }))).graphqlApi;
    expect(updated?.name).toBe(name);
    expect(updated?.authenticationType).toBe(AUTH_TYPES.apiKey);
    expect(updated?.additionalAuthenticationProviders).toEqual([
      { authenticationType: AUTH_TYPES.iam },
    ]);
    expect((await query({ query: "{ __typename }" })).status).toBe(200);
  });

  it("answers an unknown API with an error the console reads as not found", async () => {
    await expect(appsync.send(new GetGraphqlApiCommand({ apiId: "missing" }))).rejects.toSatisfy(
      isNotFoundError,
    );
  });

  it("writes and reads a real table through JS resolvers on a data source without a role", async () => {
    await appsync.send(
      new CreateDataSourceCommand({
        apiId,
        name: "todos",
        type: "AMAZON_DYNAMODB",
        dynamodbConfig: { tableName: table, awsRegion: (await consoleConfig()).region },
      }),
    );
    await resolver("Mutation", "addTodo", "todos", PUT_ITEM);
    await resolver("Query", "getTodo", "todos", GET_ITEM);

    await query({ query: 'mutation { addTodo(id: "1", title: "xin chào") { id } }' });
    const response = await query({ query: '{ getTodo(id: "1") { title } }' });
    expect(await response.json()).toEqual({ data: { getTodo: { title: "xin chào" } } });
  });

  it("updates a data source description", async () => {
    await appsync.send(
      new UpdateDataSourceCommand({
        apiId,
        name: "todos",
        type: DATA_SOURCE_TYPES.dynamodb,
        description: "Todo items",
        dynamodbConfig: { tableName: table, awsRegion: (await consoleConfig()).region },
      }),
    );

    const { dataSource } = await appsync.send(new GetDataSourceCommand({ apiId, name: "todos" }));
    expect(dataSource?.description).toBe("Todo items");
    expect(dataSource?.dynamodbConfig?.tableName).toBe(table);
  });

  it("runs the new code once a resolver is updated", async () => {
    await appsync.send(
      new UpdateResolverCommand({
        apiId,
        ...resolverInput(
          {
            kind: RESOLVER_KINDS.unit,
            dataSourceName: "todos",
            functionIds: [],
            ...jsCode(GET_ITEM_SHOUTED),
          },
          "Query",
          "getTodo",
        ),
      }),
    );

    const response = await query({ query: '{ getTodo(id: "1") { title } }' });
    expect(await response.json()).toEqual({ data: { getTodo: { title: "xin chào!" } } });
  });

  it("deletes a resolver", async () => {
    await appsync.send(
      new DeleteResolverCommand({ apiId, typeName: "Query", fieldName: "getTodo" }),
    );

    const { resolvers } = await appsync.send(
      new ListResolversCommand({ apiId, typeName: "Query" }),
    );
    expect(resolvers?.map((item) => item.fieldName)).not.toContain("getTodo");
  });

  it("passes arguments to Lambda through an Invoke request", async () => {
    await appsync.send(
      new CreateDataSourceCommand({
        apiId,
        name: "echo",
        type: "AWS_LAMBDA",
        lambdaConfig: {
          lambdaFunctionArn: `arn:aws:lambda:${(await consoleConfig()).region}:${ACCOUNT_ID}:function:${functionName}`,
        },
      }),
    );
    await resolver("Query", "echo", "echo", INVOKE);

    const response = await query({ query: '{ echo(text: "hi") }' });
    expect(await response.json()).toEqual({ data: { echo: "echo:hi" } });
  });

  it("runs a pipeline but doesn't list resolvers by function", async () => {
    const { functionConfiguration } = await appsync.send(
      new CreateAppSyncFunctionCommand({
        apiId,
        name: "getFirst",
        dataSourceName: "todos",
        runtime: JS_RUNTIME,
        code: GET_ITEM,
      }),
    );
    const functionId = functionConfiguration?.functionId ?? "";
    pipelineFunctionId = functionId;
    await appsync.send(
      new CreateResolverCommand({
        apiId,
        typeName: "Query",
        fieldName: "first",
        kind: "PIPELINE",
        pipelineConfig: { functions: [functionId] },
        runtime: JS_RUNTIME,
        code: PIPELINE,
      }),
    );

    const response = await query({ query: '{ first(id: "1") { title } }' });
    expect(await response.json()).toEqual({ data: { first: { title: "xin chào" } } });
    const { resolvers } = await appsync.send(
      new ListResolversByFunctionCommand({ apiId, functionId }),
    );
    expect(resolvers).toEqual([]);
  });

  it("runs the new code once a pipeline function is updated", async () => {
    await appsync.send(
      new UpdateFunctionCommand({
        apiId,
        functionId: pipelineFunctionId,
        ...functionInput({
          name: "getFirst",
          dataSourceName: "todos",
          ...jsCode(GET_ITEM_SHOUTED),
        }),
      }),
    );

    const response = await query({ query: '{ first(id: "1") { title } }' });
    expect(await response.json()).toEqual({ data: { first: { title: "xin chào!" } } });
  });

  it("rejects a wrong API key with 401", async () => {
    expect((await query({ query: "{ __typename }" }, "da2-wrong")).status).toBe(HTTP_UNAUTHORIZED);
  });

  it("rejects an API key once it is deleted", async () => {
    const id = (await appsync.send(new CreateApiKeyCommand({ apiId }))).apiKey?.id ?? "";
    expect((await query({ query: "{ __typename }" }, id)).status).toBe(200);

    await appsync.send(new DeleteApiKeyCommand({ apiId, id }));
    expect((await query({ query: "{ __typename }" }, id)).status).toBe(HTTP_UNAUTHORIZED);
  });

  it("deletes a data source a resolver still uses", async () => {
    await expect(
      appsync.send(new DeleteDataSourceCommand({ apiId, name: "echo" })),
    ).resolves.toBeDefined();
  });

  it("takes a Cognito token with or without Bearer, and IAM signed for Floci's host through the proxy", async () => {
    const { region, flociInternalUrl } = await consoleConfig();
    const cognito = new CognitoIdentityProviderClient(viaConsole(region));
    const pool =
      (await cognito.send(new CreateUserPoolCommand({ PoolName: uniqueName("appsync") }))).UserPool
        ?.Id ?? "";
    try {
      const { UserPoolClient } = await cognito.send(
        new CreateUserPoolClientCommand({
          UserPoolId: pool,
          ClientName: "web",
          ExplicitAuthFlows: ["ALLOW_USER_PASSWORD_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"],
        }),
      );
      await cognito.send(
        new AdminCreateUserCommand({
          UserPoolId: pool,
          Username: "alice",
          MessageAction: "SUPPRESS",
        }),
      );
      await cognito.send(
        new AdminSetUserPasswordCommand({
          UserPoolId: pool,
          Username: "alice",
          Password: PASSWORD,
          Permanent: true,
        }),
      );
      const { AuthenticationResult } = await cognito.send(
        new InitiateAuthCommand({
          ClientId: UserPoolClient?.ClientId,
          AuthFlow: "USER_PASSWORD_AUTH",
          AuthParameters: { USERNAME: "alice", PASSWORD },
        }),
      );
      const api = await cognitoApi(pool, region);
      const graphqlUri = new URL(api?.uris?.GRAPHQL ?? "");
      const body = JSON.stringify({ query: "{ hello }" });
      const post = (headers: Record<string, string>) =>
        fetch(`${AWS_PROXY_URL}${graphqlUri.pathname}`, {
          method: "POST",
          headers: { "content-type": "application/json", ...headers },
          body,
        });

      const token = AuthenticationResult?.IdToken ?? "";
      for (const authorization of [token, `Bearer ${token}`]) {
        expect(await (await post({ authorization })).json()).toEqual({ data: { hello: "hi" } });
      }

      const signingUrl = new URL(graphqlUri.pathname, flociInternalUrl);
      const signer = new SignatureV4({
        service: "appsync",
        region,
        credentials: TEST_CREDENTIALS,
        sha256: Sha256,
      });
      const signed = await signer.sign({
        method: "POST",
        protocol: signingUrl.protocol,
        hostname: signingUrl.hostname,
        port: Number(signingUrl.port),
        path: signingUrl.pathname,
        headers: { host: signingUrl.host, "content-type": "application/json" },
        body,
      });
      const { host: _host, ...headers } = signed.headers;
      const iam = await post(headers);
      expect(iam.status).toBe(200);
      expect(JSON.stringify(await iam.json())).not.toContain("signature");
      await appsync.send(new DeleteGraphqlApiCommand({ apiId: api?.apiId }));
    } finally {
      await cognito.send(new DeleteUserPoolCommand({ UserPoolId: pool }));
    }
  });
});
