import type {
  GroupType,
  IdentityProviderType,
  UserPoolClientType,
  UserPoolType,
  UserType,
} from "@aws-sdk/client-cognito-identity-provider";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { UserActionInput } from "@localconsole/core/cognito";
import {
  ACTION_COPY,
  CLIENT_SECRET_LOCKED_NOTE,
  CREATE_GROUP_DEFAULTS,
  CREATE_POOL_DEFAULTS,
  POOL_ID_ERROR,
  poolIdRegionError,
  CREATE_USER_DEFAULTS,
  CUSTOM_ATTRIBUTE_ERRORS,
  CUSTOM_ATTRIBUTE_PERMANENT_NOTE,
  CUSTOM_SENDER_HINT,
  DELETE_POOLS_NOTE,
  DELETE_USER_NOTE,
  DOMAIN_EXISTS_ERROR,
  DOMAIN_PREFIX_ERROR,
  FEDERATED_PRE_SIGN_UP_NOTE,
  GOOGLE_PROVIDER_NAME,
  GROUP_MEMBERS_DESCRIPTION,
  NO_INVITATION_NOTE,
  PROVIDER_DETAIL_KEYS,
  SET_PASSWORD_DEFAULTS,
  USER_PASSWORD_AUTH_FLOW,
  attributeLockedError,
  attributeRequiredError,
  attributeMissingError,
  attributeOwnFieldError,
  clientFormOf,
  customAttributeExistsError,
  emailIdentityMissingError,
  localUrlWarning,
  mappingAttributeInvalidError,
  providerFormOf,
  userNotWaitingError,
} from "@localconsole/core/cognito";
import { staticFlociNoteText } from "@localconsole/core/shared";
import { SMS_NUMBER_NOTE } from "@localconsole/core/sns";
import { APP_DATA_WARNING, DEFAULT_GROUPS } from "../../src/mcp/constants.ts";
import { COGNITO_TOOLS } from "../../src/mcp/tools/cognito.ts";
import { agentText } from "../../src/mcp/wording.ts";
import { toolKit } from "./toolKit.ts";

const { tool, namesWith, messagesOf, run: kitRun } = toolKit(COGNITO_TOOLS);

const POOL_ID = "us-east-1_pool";
const FUNCTION_ARN = "arn:aws:lambda:us-east-1:000000000000:function:";
const PRE_SIGN_UP = `${FUNCTION_ARN}old-sign-up`;
const POST_CONFIRMATION = `${FUNCTION_ARN}post`;
const SES_ARN = "arn:aws:ses:us-east-1:000000000000:identity/dev@example.com";

const POOL_ARN = `arn:aws:cognito-idp:us-east-1:000000000000:userpool/${POOL_ID}`;
const FLOCI_URL = "http://floci:4566";
const FLOCI_PUBLIC_URL = "http://localhost:4566";
const POOL_ISSUER = `http://localhost.floci.io:4566/${POOL_ID}`;
const POOL_CREATED = new Date("2026-12-01T00:00:00Z");

const POOL: UserPoolType = {
  Id: POOL_ID,
  Name: "app",
  Arn: POOL_ARN,
  CreationDate: POOL_CREATED,
  AutoVerifiedAttributes: ["email"],
  MfaConfiguration: "OFF",
  Policies: {
    PasswordPolicy: {
      MinimumLength: 8,
      RequireUppercase: true,
      RequireLowercase: true,
      RequireNumbers: true,
      RequireSymbols: false,
      TemporaryPasswordValidityDays: 7,
    },
  },
  LambdaConfig: { PreSignUp: PRE_SIGN_UP, PostConfirmation: POST_CONFIRMATION },
  EmailConfiguration: {
    EmailSendingAccount: "DEVELOPER",
    SourceArn: SES_ARN,
    ConfigurationSet: "cs",
  },
  SchemaAttributes: [
    { Name: "sub", Required: true },
    { Name: "email", Required: true },
    { Name: "name", Required: false },
  ],
};

const USERS: UserType[] = [
  {
    Username: "ann",
    Enabled: true,
    UserStatus: "CONFIRMED",
    UserCreateDate: new Date("2026-12-01T00:00:00Z"),
    Attributes: [{ Name: "email", Value: "ann@example.com" }],
  },
  {
    Username: "bob",
    Enabled: false,
    UserStatus: "FORCE_CHANGE_PASSWORD",
    UserCreateDate: new Date("2026-12-02T00:00:00Z"),
    Attributes: [{ Name: "email", Value: "bob@example.com" }],
  },
];

const GROUP: GroupType = { GroupName: "admins", Description: "Admins", Precedence: 1 };

const CLIENT: UserPoolClientType = {
  ClientId: "c1",
  ClientName: "web",
  ClientSecret: "s3cret",
  ExplicitAuthFlows: ["ALLOW_USER_PASSWORD_AUTH"],
  CallbackURLs: ["http://localhost:3000/cb"],
  AllowedOAuthFlows: ["code"],
  AllowedOAuthScopes: ["openid"],
  SupportedIdentityProviders: ["COGNITO"],
  CreationDate: new Date("2026-12-03T00:00:00Z"),
  LastModifiedDate: new Date("2026-12-04T00:00:00Z"),
};
const PUBLIC_CLIENT: UserPoolClientType = { ClientId: "c2", ClientName: "spa" };

const GOOGLE: IdentityProviderType = {
  ProviderName: "Google",
  ProviderType: "Google",
  ProviderDetails: { client_id: "gid", client_secret: "gsecret", authorize_scopes: "openid" },
  AttributeMapping: { email: "email", name: "given_name" },
  CreationDate: new Date("2026-12-05T00:00:00Z"),
  LastModifiedDate: new Date("2026-12-06T00:00:00Z"),
};
const OIDC: IdentityProviderType = { ProviderName: "Okta", ProviderType: "OIDC" };
const CORP_URL = "https://idp.example.com";
const CORP: IdentityProviderType = {
  ProviderName: "Corp",
  ProviderType: "OIDC",
  ProviderDetails: {
    [PROVIDER_DETAIL_KEYS.clientId]: "corp-id",
    [PROVIDER_DETAIL_KEYS.clientSecret]: "corp-secret",
    [PROVIDER_DETAIL_KEYS.scopes]: "openid",
    [PROVIDER_DETAIL_KEYS.issuer]: CORP_URL,
    [PROVIDER_DETAIL_KEYS.authorizeUrl]: `${CORP_URL}/auth`,
    [PROVIDER_DETAIL_KEYS.tokenUrl]: `${CORP_URL}/token`,
    [PROVIDER_DETAIL_KEYS.attributesUrl]: `${CORP_URL}/me`,
    [PROVIDER_DETAIL_KEYS.jwksUri]: `${CORP_URL}/jwks`,
    [PROVIDER_DETAIL_KEYS.attributesRequestMethod]: "GET",
  },
  AttributeMapping: { name: "full_name" },
};
const GHOST = "ghost";
const jwtOf = (header: object, payload: object) =>
  [header, payload, { signature: true }]
    .map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
    .join(".");
const ID_TOKEN_HEADER = { alg: "RS256", kid: "key-1" };
const ID_TOKEN_PAYLOAD = {
  sub: "sub-1",
  exp: 1_800_000_000,
  iat: 1_799_996_400,
  "cognito:groups": ["admin"],
};
const ACCESS_TOKEN_HEADER = { alg: "RS256", kid: "key-2" };
const ACCESS_TOKEN_PAYLOAD = { sub: "sub-1", scope: "aws.cognito.signin.user.admin" };
const TOKENS = {
  IdToken: jwtOf(ID_TOKEN_HEADER, ID_TOKEN_PAYLOAD),
  AccessToken: jwtOf(ACCESS_TOKEN_HEADER, ACCESS_TOKEN_PAYLOAD),
  RefreshToken: "refresh-token-value",
};
const CHALLENGE = { kind: "newPassword", session: "session-1", username: "7c1d-uuid" };
const NOT_FOUND_ERROR_NAME = "ResourceNotFoundException";

interface FakeOptions {
  sent?: [string, unknown][];
  domain?: string;
  knownFunctions?: string[];
  identities?: { IdentityName: string; IdentityType: string }[];
  signInWithEmail?: boolean;
  userStatus?: string;
  // Names of cognito methods that throw, so a step fails midway
  failing?: string[];
  // Actions of runUserAction that report a failure instead of succeeding
  failingActions?: string[];
  providers?: Record<string, IdentityProviderType>;
  // Makes signIn answer with the new-password challenge instead of tokens
  challenge?: boolean;
  poolOverrides?: Partial<UserPoolType>;
}

function fakeServices({
  sent = [],
  domain,
  knownFunctions = ["sign-up", "post"],
  identities = [{ IdentityName: "dev@example.com", IdentityType: "EMAIL_ADDRESS" }],
  signInWithEmail = false,
  userStatus = "CONFIRMED",
  failing = [],
  failingActions = [],
  providers = { Google: GOOGLE, Okta: OIDC, Corp: CORP },
  challenge = false,
  poolOverrides = {},
}: FakeOptions = {}) {
  const pool = {
    ...POOL,
    ...poolOverrides,
    Domain: domain,
    ...(signInWithEmail && { UsernameAttributes: ["email" as const] }),
  };
  const record =
    <T>(name: string, result: T) =>
    async (...input: unknown[]) => {
      sent.push([name, input.length > 1 ? input : input[0]]);
      return result;
    };

  const stepOf =
    (name: string) =>
    async (...input: unknown[]) => {
      sent.push([name, input]);
      if (failing.includes(name)) throw new Error(`${name} refused`);
    };

  const bulkOf =
    <T>(name: string, nameOf: (item: T) => string) =>
    async (poolId: string, items: readonly T[]) => {
      sent.push([name, [poolId, items]]);
      const failures = items
        .map(nameOf)
        .filter((item) => item.includes(GHOST))
        .map((item) => `${item}: not found`);
      return { count: items.length - failures.length, failures };
    };

  const cognito = {
    listUsers: record("listUsers", USERS),
    getUser: async (_poolId: string, username: string) => ({
      Username: "7c1d-uuid",
      UserStatus: userStatus,
      Enabled: true,
      UserCreateDate: USERS[0].UserCreateDate,
      UserLastModifiedDate: new Date("2026-12-07T00:00:00Z"),
      UserAttributes: [
        { Name: "sub", Value: "sub-1" },
        { Name: "email", Value: `${username}@example.com` },
      ],
    }),
    listUserGroups: record("listUserGroups", [GROUP]),
    listGroups: record("listGroups", [GROUP]),
    getGroup: record("getGroup", GROUP),
    listGroupMembers: record("listGroupMembers", USERS),
    listClients: record("listClients", [CLIENT, PUBLIC_CLIENT]),
    getClient: record("getClient", CLIENT),
    createGroup: async (poolId: string, form: { name: string }) => {
      sent.push(["createGroup", [poolId, form]]);
      return { GroupName: form.name };
    },
    deleteGroups: bulkOf<string>("deleteGroups", String),
    setMembership: async (
      poolId: string,
      change: { add: boolean; pairs: { username: string; group: string }[] },
    ) => {
      sent.push(["setMembership", [poolId, change]]);
      const failures = change.pairs
        .filter(({ username }) => username.includes(GHOST))
        .map(({ username }) => `${username}: not found`);
      return { count: change.pairs.length - failures.length, failures };
    },
    createClient: async (...input: unknown[]) => {
      sent.push(["createClient", input]);
      return "c-new";
    },
    updateClient: record("updateClient", undefined),
    deleteClients: bulkOf<string>("deleteClients", String),
    createProvider: record("createProvider", undefined),
    updateProvider: async (...input: unknown[]) => {
      sent.push(["updateProvider", input]);
      return "Corp";
    },
    deleteProviders: bulkOf<string>("deleteProviders", String),
    listProviders: record("listProviders", [
      { ProviderName: "Google", ProviderType: "Google", CreationDate: GOOGLE.CreationDate },
      OIDC,
    ]),
    getProvider: async (_poolId: string, name: string) => {
      sent.push(["getProvider", [name]]);
      if (failing.includes("getProvider")) throw new Error("getProvider refused");
      const found = providers[name];
      if (!found)
        throw Object.assign(new Error(`${name} not found`), { name: NOT_FOUND_ERROR_NAME });
      return found;
    },
    listUserPools: record("listUserPools", [
      { Id: POOL_ID, Name: "app", CreationDate: POOL_CREATED },
      { Id: "us-east-1_other", Name: "other" },
    ]),
    getUserPool: async () => pool,
    createUserPool: record("createUserPool", "us-east-1_new"),
    updateUserPool: async (poolId: string, change: object | ((fresh: UserPoolType) => object)) => {
      sent.push([
        "updateUserPool",
        { poolId, change: typeof change === "function" ? change(pool) : change },
      ]);
    },
    createDomain: async (poolId: string, name: string) => {
      sent.push(["createDomain", [poolId, name]]);
      if (pool.Domain) throw new Error(DOMAIN_EXISTS_ERROR);
    },
    deleteDomain: record("deleteDomain", undefined),
    addCustomAttributes: stepOf("addCustomAttributes"),
    deleteUserPools: async (pools: unknown[]) => {
      sent.push(["deleteUserPools", pools]);
      return { count: pools.length, failures: [] };
    },
    createUser: async (...input: unknown[]) => {
      sent.push(["createUser", input]);
      return { Username: "9f2e-uuid", UserStatus: "FORCE_CHANGE_PASSWORD" };
    },
    updateUserAttributes: stepOf("updateUserAttributes"),
    deleteUserAttribute: stepOf("deleteUserAttribute"),
    setUserPassword: stepOf("setUserPassword"),
    signIn: async (input: unknown) => {
      sent.push(["signIn", input]);
      return challenge ? CHALLENGE : { kind: "tokens", tokens: TOKENS };
    },
    respondNewPassword: async (input: unknown) => {
      sent.push(["respondNewPassword", input]);
      return TOKENS;
    },
    runUserAction: async (poolId: string, { action, usernames }: UserActionInput) => {
      sent.push(["runUserAction", [poolId, action, usernames]]);
      const failures = failingActions.includes(action)
        ? usernames.map((name) => `${name}: ${action} failed`)
        : [];
      return { count: usernames.length - failures.length, failures };
    },
  };
  const lambda = {
    listFunctions: async () =>
      knownFunctions.map((name) => ({ FunctionName: name, FunctionArn: `${FUNCTION_ARN}${name}` })),
    getFunction: async (name: string) => {
      if (!knownFunctions.includes(name))
        throw Object.assign(new Error(name), { name: "ResourceNotFoundException" });
      return { Configuration: { FunctionArn: `${FUNCTION_ARN}${name}` } };
    },
  };
  const ses = { listIdentities: async () => identities };

  return {
    cognito,
    lambda,
    ses,
    region: "us-east-1",
    flociUrl: FLOCI_URL,
    flociPublicUrl: FLOCI_PUBLIC_URL,
  };
}

const run = (name: string, input: unknown, services = fakeServices()) =>
  kitRun(name, input, services);
const sentTo = (sent: [string, unknown][], name: string) =>
  sent.filter(([call]) => call === name).map(([, input]) => input);

describe("cognito tool group", () => {
  it("is off by default and annotates reads and writes", () => {
    expect(DEFAULT_GROUPS).not.toContain(COGNITO_TOOLS.id);
    expect(namesWith("readOnlyHint")).toEqual([
      "cognito_read_user_pool",
      "cognito_read_user",
      "cognito_read_group",
      "cognito_read_client",
      "cognito_read_identity_provider",
    ]);
    expect(namesWith("destructiveHint")).toEqual([
      "cognito_update_user_pool",
      "cognito_delete_user_pool",
      "cognito_update_user",
      "cognito_reset_user_password",
      "cognito_sign_out_user",
      "cognito_delete_user",
      "cognito_delete_group",
      "cognito_remove_group_member",
      "cognito_update_client",
      "cognito_delete_client",
      "cognito_put_identity_provider",
      "cognito_delete_identity_provider",
    ]);
    for (const name of [
      "cognito_create_user_pool",
      "cognito_create_user",
      "cognito_create_group",
      "cognito_create_client",
      "cognito_add_group_member",
      "cognito_sign_in_user",
    ])
      expect(tool(name).annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
  });

  it("warns that user attributes are application data", () => {
    expect(tool("cognito_read_user").description).toContain(APP_DATA_WARNING);
    expect(tool("cognito_read_group").description).toContain(GROUP_MEMBERS_DESCRIPTION);
    expect(tool("cognito_delete_user_pool").description).toContain(DELETE_POOLS_NOTE);
  });
});

describe("cognito_read_user_pool", () => {
  const openIdUrl = (baseUrl: string) => `${baseUrl}/${POOL_ID}/.well-known/openid-configuration`;
  const jwksUrl = (baseUrl: string) => `${baseUrl}/${POOL_ID}/.well-known/jwks.json`;
  const stubIssuer = () => {
    const fetchStub = vi.fn(async () => Response.json({ issuer: POOL_ISSUER }));
    vi.stubGlobal("fetch", fetchStub);

    return fetchStub;
  };

  afterEach(() => vi.unstubAllGlobals());

  it("lists pools with their ID, name and ISO creation date", async () => {
    const result = await run("cognito_read_user_pool", { method: "list" });

    expect(result.structuredContent).toEqual({
      items: [
        { userPool: POOL_ID, name: "app", createdAt: "2026-12-01T00:00:00.000Z" },
        { userPool: "us-east-1_other", name: "other" },
      ],
      consoleUrl: "/cognito/user-pools",
    });
  });

  it("gets a pool in the shape the other tools take as input", async () => {
    const fetchStub = stubIssuer();
    const result = await run("cognito_read_user_pool", { method: "get", userPool: POOL_ID });

    expect(fetchStub).toHaveBeenCalledWith(openIdUrl(FLOCI_URL), undefined);
    expect(result.structuredContent).toEqual({
      userPool: POOL_ID,
      name: "app",
      createdAt: "2026-12-01T00:00:00.000Z",
      arn: POOL_ARN,
      signInWith: "username",
      autoVerifiedAttributes: ["email"],
      issuer: POOL_ISSUER,
      jwksUrl: { fromMachine: jwksUrl(FLOCI_PUBLIC_URL), fromCompose: jwksUrl(FLOCI_URL) },
      openIdConfigurationUrl: {
        fromMachine: openIdUrl(FLOCI_PUBLIC_URL),
        fromCompose: openIdUrl(FLOCI_URL),
      },
      passwordPolicy: {
        minimumLength: 8,
        requireUppercase: true,
        requireLowercase: true,
        requireNumbers: true,
        requireSymbols: false,
        temporaryPasswordValidityDays: 7,
      },
      mfa: "OFF",
      email: { source: "ses", identity: "dev@example.com" },
      triggers: { PreSignUp: PRE_SIGN_UP, PostConfirmation: POST_CONFIRMATION },
      notFound: ["PreSignUp"],
      consoleUrl: `/cognito/user-pools/${POOL_ID}?tab=details`,
    });
  });

  it("leaves out empty triggers, and notFound when every function exists", async () => {
    stubIssuer();
    const result = await run(
      "cognito_read_user_pool",
      { method: "get", userPool: POOL_ID },
      fakeServices({
        knownFunctions: ["old-sign-up", "post"],
        poolOverrides: { LambdaConfig: { PreAuthentication: `${FUNCTION_ARN}post` } },
      }),
    );

    expect(result.structuredContent?.triggers).toEqual({
      PreAuthentication: `${FUNCTION_ARN}post`,
    });
    expect(result.structuredContent).not.toHaveProperty("notFound");
  });

  it("gives the email sign-in, the domain and the custom senders, which are read-only", async () => {
    stubIssuer();
    const result = await run(
      "cognito_read_user_pool",
      { method: "get", userPool: POOL_ID },
      fakeServices({
        domain: "my-app",
        poolOverrides: {
          UsernameAttributes: ["email"],
          EmailConfiguration: { EmailSendingAccount: "COGNITO_DEFAULT" },
          LambdaConfig: {
            CustomEmailSender: { LambdaArn: `${FUNCTION_ARN}post`, LambdaVersion: "V1_0" },
          },
        },
      }),
    );

    expect(result.structuredContent).toMatchObject({
      signInWith: "email",
      domain: "my-app",
      email: { source: "cognito" },
      customSenders: { CustomEmailSender: `${FUNCTION_ARN}post` },
    });
    expect(result.structuredContent).not.toHaveProperty("triggers");
  });

  it("fails when the issuer can't be read, instead of guessing one", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ message: "pool is gone" }, { status: 404 })),
    );
    const result = await run("cognito_read_user_pool", { method: "get", userPool: POOL_ID });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("pool is gone");
  });

  it("passes the not-found error of an unknown pool on, without fetching the issuer", async () => {
    const fetchStub = stubIssuer();
    const services = fakeServices();
    const notFound = Object.assign(new Error(`${POOL_ID}: User pool not found.`), {
      name: NOT_FOUND_ERROR_NAME,
    });
    const result = await run(
      "cognito_read_user_pool",
      { method: "get", userPool: POOL_ID },
      {
        ...services,
        cognito: {
          ...services.cognito,
          getUserPool: async () => {
            throw notFound;
          },
        },
      },
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(`${NOT_FOUND_ERROR_NAME}: ${notFound.message}`);
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it("asks for the pool unless listing", () => {
    expect(messagesOf("cognito_read_user_pool", { method: "list" })).toBeUndefined();
    expect(messagesOf("cognito_read_user_pool", { method: "get" })).toEqual([
      'Enter userPool for method "get".',
    ]);
  });

  it("describes the issuer, the custom senders and the federated pre sign-up gap", () => {
    const { description } = tool("cognito_read_user_pool");

    expect(description).toContain(
      "Tokens carry this issuer even when your app reaches Floci at another address. Verify iss against it",
    );
    expect(description).toContain(CUSTOM_SENDER_HINT);
    expect(description).toContain(staticFlociNoteText(FEDERATED_PRE_SIGN_UP_NOTE));
  });
});

describe("cognito_read_user", () => {
  it("lists users filtered by text and status, with ISO dates", async () => {
    const all = await run("cognito_read_user", { method: "list", userPool: POOL_ID });
    expect(all.structuredContent?.items).toEqual([
      {
        username: "ann",
        email: "ann@example.com",
        status: "CONFIRMED",
        enabled: true,
        createdAt: "2026-12-01T00:00:00.000Z",
      },
      expect.objectContaining({ username: "bob", enabled: false }),
    ]);
    expect(all.structuredContent?.consoleUrl).toBe(`/cognito/user-pools/${POOL_ID}`);

    const byText = await run("cognito_read_user", {
      method: "list",
      userPool: POOL_ID,
      search: "BOB@",
    });
    expect(byText.structuredContent?.items).toHaveLength(1);

    const byStatus = await run("cognito_read_user", {
      method: "list",
      userPool: POOL_ID,
      status: "CONFIRMED",
    });
    expect(byStatus.structuredContent?.items).toEqual([
      expect.objectContaining({ username: "ann" }),
    ]);
  });

  it("gets a user with attributes as an object and its group names", async () => {
    const result = await run("cognito_read_user", {
      method: "get",
      userPool: POOL_ID,
      username: "ann",
    });
    expect(result.structuredContent).toMatchObject({
      username: "7c1d-uuid",
      sub: "sub-1",
      status: "CONFIRMED",
      enabled: true,
      createdAt: "2026-12-01T00:00:00.000Z",
      modifiedAt: "2026-12-07T00:00:00.000Z",
      attributes: { sub: "sub-1", email: "ann@example.com" },
      groups: ["admins"],
      consoleUrl: `/cognito/user-pools/${POOL_ID}/users/7c1d-uuid`,
    });
  });

  it("asks for the pool, and for the username unless listing", () => {
    expect(messagesOf("cognito_read_user", { method: "list" })).toBeDefined();
    expect(messagesOf("cognito_read_user", { method: "get", userPool: POOL_ID })).toEqual([
      'Enter username for method "get".',
    ]);
  });
});

describe("cognito_read_group", () => {
  it("lists groups and gets one with its members", async () => {
    const list = await run("cognito_read_group", { method: "list", userPool: POOL_ID });
    expect(list.structuredContent?.items).toEqual([
      { group: "admins", description: "Admins", precedence: 1 },
    ]);

    const result = await run("cognito_read_group", {
      method: "get",
      userPool: POOL_ID,
      group: "admins",
    });
    expect(result.structuredContent).toMatchObject({
      group: "admins",
      members: [
        { username: "ann", email: "ann@example.com", status: "CONFIRMED", enabled: true },
        { username: "bob", enabled: false },
      ],
      consoleUrl: `/cognito/user-pools/${POOL_ID}/groups/admins`,
    });
  });
});

describe("cognito_read_client", () => {
  it("lists clients without their secret", async () => {
    const result = await run("cognito_read_client", { method: "list", userPool: POOL_ID });
    expect(result.structuredContent?.items).toEqual([
      { client: "c1", name: "web", hasSecret: true },
      { client: "c2", name: "spa", hasSecret: false },
    ]);
    expect(result.content[0].text).not.toContain("s3cret");
  });

  it("gets a client with hasSecret, not the secret, and a link to its page", async () => {
    const result = await run("cognito_read_client", {
      method: "get",
      userPool: POOL_ID,
      client: "c1",
    });
    expect(result.structuredContent).toMatchObject({
      client: "c1",
      name: "web",
      hasSecret: true,
      authFlows: ["ALLOW_USER_PASSWORD_AUTH"],
      callbackUrls: ["http://localhost:3000/cb"],
      oauthFlows: ["code"],
      scopes: ["openid"],
      providers: ["COGNITO"],
      createdAt: "2026-12-03T00:00:00.000Z",
      modifiedAt: "2026-12-04T00:00:00.000Z",
      consoleUrl: `/cognito/user-pools/${POOL_ID}/clients/c1`,
    });
    expect(result.content[0].text).not.toContain("s3cret");
  });

  it("gives the secret only on method secret", async () => {
    const result = await run("cognito_read_client", {
      method: "secret",
      userPool: POOL_ID,
      client: "c1",
    });
    expect(result.structuredContent).toMatchObject({ client: "c1", secret: "s3cret" });
    expect(
      messagesOf("cognito_read_client", { method: "secret", userPool: POOL_ID }),
    ).toBeDefined();
  });
});

describe("cognito_read_identity_provider", () => {
  it("lists providers with their type", async () => {
    const result = await run("cognito_read_identity_provider", {
      method: "list",
      userPool: POOL_ID,
    });
    expect(result.structuredContent?.items).toEqual([
      { identityProvider: "Google", type: "Google", createdAt: "2026-12-05T00:00:00.000Z" },
      { identityProvider: "Okta", type: "OIDC" },
    ]);
  });

  it("gets a Google provider with its mapping as an object and the redirect URI", async () => {
    const result = await run("cognito_read_identity_provider", {
      method: "get",
      userPool: POOL_ID,
      identityProvider: "Google",
    });
    expect(result.structuredContent).toMatchObject({
      identityProvider: "Google",
      type: "Google",
      clientId: "gid",
      hasClientSecret: true,
      scopes: "openid",
      mapping: { email: "email", name: "given_name" },
      redirectUri: "http://localhost:4566/cognito-idp/oauth2/idpresponse",
      modifiedAt: "2026-12-06T00:00:00.000Z",
    });
    expect(result.content[0].text).not.toContain("gsecret");
  });

  it("gives the client secret only on method secret", async () => {
    const result = await run("cognito_read_identity_provider", {
      method: "secret",
      userPool: POOL_ID,
      identityProvider: "Google",
    });
    expect(result.structuredContent).toMatchObject({
      identityProvider: "Google",
      clientSecret: "gsecret",
    });
  });

  it("gives no redirect URI for an OIDC provider", async () => {
    const result = await run("cognito_read_identity_provider", {
      method: "get",
      userPool: POOL_ID,
      identityProvider: "Okta",
    });
    expect(result.structuredContent?.redirectUri).toBeUndefined();
  });
});

describe("cognito_read_user_pool custom attributes", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lists only the custom ones with their type and mutability", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ issuer: POOL_ISSUER }));
    const SchemaAttributes = [
      { Name: "email", AttributeDataType: "String" as const, Mutable: true },
      { Name: "custom:role", AttributeDataType: "String" as const, Mutable: false },
    ];
    const input = { method: "get", userPool: POOL_ID };
    const result = await run(
      "cognito_read_user_pool",
      input,
      fakeServices({ poolOverrides: { SchemaAttributes } }),
    );
    expect(result.structuredContent?.customAttributes).toEqual([
      { name: "custom:role", type: "String", mutable: false },
    ]);

    const none = await run("cognito_read_user_pool", input);
    expect(none.structuredContent).not.toHaveProperty("customAttributes");
  });
});

describe("cognito_create_user_pool", () => {
  it("creates a pool from its name alone, like the form", async () => {
    const sent: [string, unknown][] = [];
    const result = await run("cognito_create_user_pool", { name: "app" }, fakeServices({ sent }));
    expect(sentTo(sent, "createUserPool")).toEqual([{ ...CREATE_POOL_DEFAULTS, name: "app" }]);
    expect(result.structuredContent).toMatchObject({
      userPool: "us-east-1_new",
      consoleUrl: "/cognito/user-pools/us-east-1_new",
    });
  });

  it("passes the custom attributes, and says they are permanent", async () => {
    const sent: [string, unknown][] = [];
    const input = { name: "app", customAttributes: ["role"] };
    await run("cognito_create_user_pool", input, fakeServices({ sent }));

    expect(sentTo(sent, "createUserPool")).toEqual([{ ...CREATE_POOL_DEFAULTS, ...input }]);
    const schema = z.toJSONSchema(tool("cognito_create_user_pool").inputSchema, { io: "input" });
    expect(JSON.stringify(schema.properties?.customAttributes)).toContain(
      CUSTOM_ATTRIBUTE_PERMANENT_NOTE,
    );
  });

  it("refuses a custom attribute name with the prefix", () => {
    expect(
      messagesOf("cognito_create_user_pool", { name: "app", customAttributes: ["custom:role"] }),
    ).toEqual([CUSTOM_ATTRIBUTE_ERRORS.prefix]);
  });

  it("passes the fixed IDs, and checks the pool ID", async () => {
    const sent: [string, unknown][] = [];
    const input = { name: "app", poolId: "us-east-1_orders", clientNamesAsIds: true };
    await run("cognito_create_user_pool", input, fakeServices({ sent }));

    expect(sentTo(sent, "createUserPool")).toEqual([{ ...CREATE_POOL_DEFAULTS, ...input }]);
    expect(messagesOf("cognito_create_user_pool", { name: "app", poolId: "app" })).toEqual([
      POOL_ID_ERROR,
    ]);
  });

  it("refuses a pool ID of another region than the server's", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_create_user_pool",
      { name: "app", poolId: "eu-west-1_orders" },
      fakeServices({ sent }),
    );

    expect(result.content[0].text).toBe(`poolId: ${poolIdRegionError("us-east-1")}`);
    expect(sentTo(sent, "createUserPool")).toEqual([]);
  });

  it("checks the pool name", () => {
    expect(messagesOf("cognito_create_user_pool", { name: "" })).toBeDefined();
  });
});

describe("cognito_update_user_pool", () => {
  const changeOf = (sent: [string, unknown][]) =>
    (sentTo(sent, "updateUserPool")[0] as { change: Record<string, unknown> }).change;

  it("needs at least one field to change", () => {
    expect(messagesOf("cognito_update_user_pool", { userPool: POOL_ID })).toEqual([
      "Send triggers, email, domain or customAttributes.",
    ]);
  });

  const roleSchema = { Name: "custom:role", AttributeDataType: "String" as const, Mutable: true };

  it("accepts custom attributes alone", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_update_user_pool",
      { userPool: POOL_ID, customAttributes: ["tenant"] },
      fakeServices({ sent }),
    );

    expect(result.structuredContent).toMatchObject({ updated: ["customAttributes"] });
    expect(sentTo(sent, "addCustomAttributes")).toEqual([[POOL_ID, ["tenant"]]]);
    expect(sentTo(sent, "updateUserPool")).toEqual([]);
  });

  it("adds custom attributes after every other change", async () => {
    const sent: [string, unknown][] = [];
    await run(
      "cognito_update_user_pool",
      {
        userPool: POOL_ID,
        customAttributes: ["tenant"],
        domain: "my-app",
        email: { source: "cognito" },
      },
      fakeServices({ sent }),
    );

    expect(sent.map(([call]) => call)).toEqual([
      "createDomain",
      "updateUserPool",
      "addCustomAttributes",
    ]);
  });

  it("changes nothing when an attribute name is taken", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_update_user_pool",
      {
        userPool: POOL_ID,
        customAttributes: ["tenant", "role"],
        domain: "my-app",
        triggers: { PreSignUp: "sign-up" },
        email: { source: "cognito" },
      },
      fakeServices({ sent, poolOverrides: { SchemaAttributes: [roleSchema] } }),
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(customAttributeExistsError(["custom:role"]));
    expect(sent).toEqual([]);
  });

  it("refuses an empty list of custom attributes", () => {
    expect(
      messagesOf("cognito_update_user_pool", { userPool: POOL_ID, customAttributes: [] }),
    ).toEqual([CUSTOM_ATTRIBUTE_ERRORS.required]);
  });

  it("keeps the other triggers and the email when one trigger changes", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_update_user_pool",
      { userPool: POOL_ID, triggers: { PreSignUp: "sign-up" } },
      fakeServices({ sent }),
    );

    expect(result.isError).toBeUndefined();
    expect(changeOf(sent)).toEqual({
      LambdaConfig: { PreSignUp: `${FUNCTION_ARN}sign-up`, PostConfirmation: POST_CONFIRMATION },
    });
  });

  it("removes a trigger sent as an empty string and keeps an ARN as it is", async () => {
    const sent: [string, unknown][] = [];
    await run(
      "cognito_update_user_pool",
      {
        userPool: POOL_ID,
        triggers: { PreSignUp: "", CustomMessage: `${FUNCTION_ARN}msg` },
      },
      fakeServices({ sent, knownFunctions: ["msg"] }),
    );

    expect(changeOf(sent)).toEqual({
      LambdaConfig: { PostConfirmation: POST_CONFIRMATION, CustomMessage: `${FUNCTION_ARN}msg` },
    });
  });

  it("says a function doesn't exist, before changing the pool", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_update_user_pool",
      { userPool: POOL_ID, triggers: { PreSignUp: "ghost" } },
      fakeServices({ sent }),
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("Function ghost not found. Did you mean: post?");
    expect(sentTo(sent, "updateUserPool")).toEqual([]);
  });

  it("keeps the triggers when only the email changes", async () => {
    const sent: [string, unknown][] = [];
    await run(
      "cognito_update_user_pool",
      { userPool: POOL_ID, email: { source: "cognito" } },
      fakeServices({ sent }),
    );

    expect(changeOf(sent)).toEqual({
      EmailConfiguration: { EmailSendingAccount: "COGNITO_DEFAULT" },
    });
  });

  it("sets SES email, keeping the configuration set", async () => {
    const sent: [string, unknown][] = [];
    await run(
      "cognito_update_user_pool",
      { userPool: POOL_ID, email: { source: "ses", identity: "dev@example.com" } },
      fakeServices({ sent }),
    );

    expect(changeOf(sent)).toEqual({
      EmailConfiguration: {
        EmailSendingAccount: "DEVELOPER",
        SourceArn: SES_ARN,
        ConfigurationSet: "cs",
      },
    });
  });

  it("says an SES identity is missing, before changing the pool", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_update_user_pool",
      { userPool: POOL_ID, email: { source: "ses", identity: "ghost@example.com" } },
      fakeServices({ sent }),
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(emailIdentityMissingError("ghost@example.com"));
    expect(sentTo(sent, "updateUserPool")).toEqual([]);
  });

  it("creates a domain without touching the rest of the pool", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_update_user_pool",
      { userPool: POOL_ID, domain: "my-app" },
      fakeServices({ sent }),
    );

    expect(result.isError).toBeUndefined();
    expect(sentTo(sent, "createDomain")).toEqual([[POOL_ID, "my-app"]]);
    expect(sentTo(sent, "updateUserPool")).toEqual([]);
  });

  it("refuses a second domain, before changing anything else", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_update_user_pool",
      { userPool: POOL_ID, domain: "again", triggers: { PreSignUp: "sign-up" } },
      fakeServices({ sent, domain: "mine" }),
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(DOMAIN_EXISTS_ERROR);
    expect(sentTo(sent, "updateUserPool")).toEqual([]);
  });

  it("deletes the current domain when domain is null", async () => {
    const sent: [string, unknown][] = [];
    await run(
      "cognito_update_user_pool",
      { userPool: POOL_ID, domain: null },
      fakeServices({ sent, domain: "mine" }),
    );
    expect(sentTo(sent, "deleteDomain")).toEqual([[POOL_ID, "mine"]]);

    const none: [string, unknown][] = [];
    await run(
      "cognito_update_user_pool",
      { userPool: POOL_ID, domain: null },
      fakeServices({ sent: none }),
    );
    expect(sentTo(none, "deleteDomain")).toEqual([]);
  });

  it("checks the domain prefix", () => {
    expect(
      messagesOf("cognito_update_user_pool", { userPool: POOL_ID, domain: "No Good" }),
    ).toEqual([DOMAIN_PREFIX_ERROR]);
  });
});

describe("cognito_delete_user_pool", () => {
  it("deletes the pools it finds and lists the IDs it doesn't", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_delete_user_pool",
      { userPools: [POOL_ID, "us-east-1_gone"] },
      fakeServices({ sent }),
    );

    expect(sentTo(sent, "deleteUserPools")).toEqual([
      [{ Id: POOL_ID, Name: "app", CreationDate: POOL_CREATED }],
    ]);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      count: 1,
      failures: ["us-east-1_gone: User pool not found."],
      consoleUrl: "/cognito/user-pools",
    });
  });

  it("deletes every pool when all exist", async () => {
    const result = await run("cognito_delete_user_pool", { userPools: [POOL_ID] });
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({ count: 1 });
  });
});

describe("cognito_create_user", () => {
  const formOf = (sent: [string, unknown][]) =>
    (sentTo(sent, "createUser")[0] as [string, object, boolean])[1];

  it("creates a user from a username and a temporary password, like the form", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_create_user",
      { userPool: POOL_ID, username: "ann", temporaryPassword: "Temp#1234" },
      fakeServices({ sent }),
    );

    expect(sentTo(sent, "createUser")).toEqual([
      [
        POOL_ID,
        { ...CREATE_USER_DEFAULTS, username: "ann", temporaryPassword: "Temp#1234" },
        false,
      ],
    ]);
    expect(result.structuredContent).toMatchObject({
      username: "9f2e-uuid",
      status: "FORCE_CHANGE_PASSWORD",
      consoleUrl: `/cognito/user-pools/${POOL_ID}`,
    });
  });

  it("asks for the email, not the username, in a pool that signs in with email", async () => {
    const sent: [string, unknown][] = [];
    await run(
      "cognito_create_user",
      { userPool: POOL_ID, email: "ann@example.com", temporaryPassword: "Temp#1234" },
      fakeServices({ sent, signInWithEmail: true }),
    );
    expect(formOf(sent)).toMatchObject({ email: "ann@example.com", username: "" });
    expect((sentTo(sent, "createUser")[0] as unknown[])[2]).toBe(true);

    const missing = await run(
      "cognito_create_user",
      { userPool: POOL_ID, temporaryPassword: "Temp#1234" },
      fakeServices({ sent: [], signInWithEmail: true }),
    );
    expect(missing.isError).toBe(true);
    expect(missing.content[0].text).toContain("Enter an email address.");
  });

  it("applies the form's rules before creating anything", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_create_user",
      { userPool: POOL_ID, username: "ann", phone: "0901234567", temporaryPassword: "Temp#1234" },
      fakeServices({ sent }),
    );

    expect(result.isError).toBe(true);
    expect(sentTo(sent, "createUser")).toEqual([]);
    expect(messagesOf("cognito_create_user", { userPool: POOL_ID, extra: 1 })).toBeDefined();
  });

  it("sets attributes, and refuses one that has its own field", async () => {
    const poolOverrides = { SchemaAttributes: [{ Name: "custom:role" }, { Name: "email" }] };
    const create = async (attributes: object) => {
      const sent: [string, unknown][] = [];
      const result = await run(
        "cognito_create_user",
        { userPool: POOL_ID, username: "ann", temporaryPassword: "Temp#1234", attributes },
        fakeServices({ sent, poolOverrides }),
      );
      return { result, sent };
    };

    const { sent } = await create({ "custom:role": "admin" });
    expect(formOf(sent)).toMatchObject({ attributes: [{ key: "custom:role", value: "admin" }] });

    const refused = await create({ email: "a@b.c" });
    expect(refused.result.isError).toBe(true);
    expect(refused.result.content[0].text).toContain(attributeOwnFieldError("email"));
    expect(sentTo(refused.sent, "createUser")).toEqual([]);
  });

  it("points to the invitation mailboxes and the phone format", () => {
    const { description } = tool("cognito_create_user");
    expect(description).toContain(SMS_NUMBER_NOTE);
    expect(description).toContain(agentText(NO_INVITATION_NOTE));
    expect(description).toContain("ses_read_email");
  });
});

describe("cognito_update_user", () => {
  const stepsOf = (sent: [string, unknown][]) =>
    sent.map(([name]) => name).filter((name) => !name.startsWith("get"));

  it("needs at least one change", () => {
    expect(messagesOf("cognito_update_user", { userPool: POOL_ID, username: "ann" })).toBeDefined();
  });

  it("changes attributes, deletes attributes, sets the password, confirms and enables, in that order", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_update_user",
      {
        userPool: POOL_ID,
        username: "ann",
        attributes: { name: "Ann", email: "ann@new.com" },
        deleteAttributes: ["phone_number"],
        password: "Perm#1234",
        confirm: true,
        enabled: true,
      },
      fakeServices({ sent, userStatus: "UNCONFIRMED" }),
    );

    expect(sentTo(sent, "updateUserAttributes")).toEqual([
      [
        POOL_ID,
        "ann",
        [
          { Name: "name", Value: "Ann" },
          { Name: "email", Value: "ann@new.com" },
        ],
      ],
    ]);
    expect(sentTo(sent, "deleteUserAttribute")).toEqual([[POOL_ID, "ann", "phone_number"]]);
    expect(sentTo(sent, "setUserPassword")).toEqual([
      [POOL_ID, "ann", { password: "Perm#1234", permanent: SET_PASSWORD_DEFAULTS.permanent }],
    ]);
    expect(sentTo(sent, "runUserAction")).toEqual([
      [POOL_ID, "confirm", ["ann"]],
      [POOL_ID, "enable", ["ann"]],
    ]);
    expect(stepsOf(sent)).toEqual([
      "updateUserAttributes",
      "deleteUserAttribute",
      "setUserPassword",
      "runUserAction",
      "runUserAction",
    ]);
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({
      updated: ["attributes", "deleteAttributes", "password", "confirm", "enabled"],
    });
  });

  it("disables a user through runUserAction", async () => {
    const sent: [string, unknown][] = [];
    await run(
      "cognito_update_user",
      { userPool: POOL_ID, username: "ann", enabled: false },
      fakeServices({ sent }),
    );
    expect(sentTo(sent, "runUserAction")).toEqual([[POOL_ID, "disable", ["ann"]]]);
  });

  it("writes nothing when one change is refused, even if the others are fine", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_update_user",
      {
        userPool: POOL_ID,
        username: "ann",
        attributes: { name: "Ann" },
        deleteAttributes: ["sub"],
      },
      fakeServices({ sent }),
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(attributeLockedError("sub"));
    expect(stepsOf(sent)).toEqual([]);
  });

  it("refuses to delete a required attribute and to set one the pool doesn't have", async () => {
    const required = await run("cognito_update_user", {
      userPool: POOL_ID,
      username: "ann",
      deleteAttributes: ["email"],
    });
    expect(required.content[0].text).toBe(attributeRequiredError("email"));

    const unknown = await run("cognito_update_user", {
      userPool: POOL_ID,
      username: "ann",
      attributes: { nickname: "a" },
    });
    expect(unknown.content[0].text).toBe(attributeMissingError("nickname"));
  });

  it("refuses to confirm a user who isn't waiting, before changing anything", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_update_user",
      { userPool: POOL_ID, username: "ann", attributes: { name: "Ann" }, confirm: true },
      fakeServices({ sent }),
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(userNotWaitingError("ann"));
    expect(stepsOf(sent)).toEqual([]);
  });

  it("stops at the step Floci refuses and lists the steps already done", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_update_user",
      {
        userPool: POOL_ID,
        username: "ann",
        attributes: { name: "Ann" },
        password: "weak",
        enabled: false,
      },
      fakeServices({ sent, failing: ["setUserPassword"] }),
    );

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: "setUserPassword refused",
      done: ["attributes"],
    });
    expect(sentTo(sent, "runUserAction")).toEqual([]);
  });

  it("treats a failure reported by runUserAction as an error with done", async () => {
    const result = await run(
      "cognito_update_user",
      { userPool: POOL_ID, username: "ann", password: "Perm#1234", enabled: false },
      fakeServices({ failingActions: ["disable"] }),
    );

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: "ann: disable failed",
      done: ["password"],
    });
  });
});

describe("cognito_reset_user_password and cognito_sign_out_user", () => {
  it("resets the password of one user", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_reset_user_password",
      { userPool: POOL_ID, username: "ann" },
      fakeServices({ sent }),
    );

    expect(sentTo(sent, "runUserAction")).toEqual([[POOL_ID, "resetPassword", ["ann"]]]);
    expect(result.isError).toBeUndefined();
  });

  it("links to the user by the Username Floci returns, not the email that was sent", async () => {
    const reset = await run("cognito_reset_user_password", {
      userPool: POOL_ID,
      username: "ann@example.com",
    });
    const signedOut = await run("cognito_sign_out_user", {
      userPool: POOL_ID,
      username: "ann@example.com",
    });

    expect(reset.structuredContent).toMatchObject({
      username: "ann@example.com",
      consoleUrl: `/cognito/user-pools/${POOL_ID}/users/7c1d-uuid`,
    });
    expect(signedOut.structuredContent?.consoleUrl).toBe(
      `/cognito/user-pools/${POOL_ID}/users/7c1d-uuid`,
    );
  });

  it("says Floci sends no code and that update_user sets a new password", () => {
    const { description } = tool("cognito_reset_user_password");
    expect(description).toContain(ACTION_COPY.resetPassword.description);
    expect(description).toContain("Floci before 2.7.0 doesn't email a code at this step.");
    expect(description).toContain(
      "MCP has no forgot-password step: set a new password with cognito_update_user password.",
    );
  });

  it("signs a user out everywhere, and reports a failure as an error", async () => {
    const sent: [string, unknown][] = [];
    await run(
      "cognito_sign_out_user",
      { userPool: POOL_ID, username: "ann" },
      fakeServices({ sent }),
    );
    expect(sentTo(sent, "runUserAction")).toEqual([[POOL_ID, "signOut", ["ann"]]]);

    const failed = await run(
      "cognito_sign_out_user",
      { userPool: POOL_ID, username: "ann" },
      fakeServices({ failingActions: ["signOut"] }),
    );
    expect(failed.isError).toBe(true);
    expect(failed.content[0].text).toBe("ann: signOut failed");
  });
});

describe("cognito_delete_user", () => {
  it("deletes every user and keeps going when one fails", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_delete_user",
      { userPool: POOL_ID, usernames: ["ann", "bob"] },
      fakeServices({ sent }),
    );

    expect(sentTo(sent, "runUserAction")).toEqual([[POOL_ID, "delete", ["ann", "bob"]]]);
    expect(result.structuredContent).toMatchObject({
      count: 2,
      consoleUrl: `/cognito/user-pools/${POOL_ID}`,
    });
    expect(result.isError).toBeUndefined();
  });

  it("returns the count and the failures", async () => {
    const result = await run(
      "cognito_delete_user",
      { userPool: POOL_ID, usernames: ["ann", "ghost"] },
      fakeServices({ failingActions: ["delete"] }),
    );

    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      count: 0,
      failures: ["ann: delete failed", "ghost: delete failed"],
    });
  });

  it("says the memberships go with the users", () => {
    expect(tool("cognito_delete_user").description).toContain(DELETE_USER_NOTE);
  });
});

describe("cognito_create_group", () => {
  const formOf = (sent: [string, unknown][]) => sentTo(sent, "createGroup")[0];

  it("creates a group from its name alone, like the form", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_create_group",
      { userPool: POOL_ID, group: "admins" },
      fakeServices({ sent }),
    );

    expect(formOf(sent)).toEqual([POOL_ID, { ...CREATE_GROUP_DEFAULTS, name: "admins" }]);
    expect(result.structuredContent).toMatchObject({
      group: "admins",
      consoleUrl: `/cognito/user-pools/${POOL_ID}/groups/admins`,
    });
  });

  it("turns the precedence number into the text the form uses", async () => {
    const sent: [string, unknown][] = [];
    await run(
      "cognito_create_group",
      { userPool: POOL_ID, group: "admins", description: "Admins", precedence: 5 },
      fakeServices({ sent }),
    );

    expect(formOf(sent)).toEqual([
      POOL_ID,
      { name: "admins", description: "Admins", precedence: "5" },
    ]);
  });

  it("refuses a precedence that isn't a whole number, before creating anything", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_create_group",
      { userPool: POOL_ID, group: "admins", precedence: 1.5 },
      fakeServices({ sent }),
    );

    expect(result.isError).toBe(true);
    expect(sentTo(sent, "createGroup")).toEqual([]);
  });
});

describe.each([
  { kind: "group", input: "groups", known: "admins", call: "deleteGroups", tab: "groups" },
  { kind: "client", input: "clients", known: "c1", call: "deleteClients", tab: "clients" },
  {
    kind: "identity_provider",
    input: "identityProviders",
    known: "Corp",
    call: "deleteProviders",
    tab: "providers",
  },
])("cognito_delete_$kind", ({ kind, input, known, call, tab }) => {
  it("deletes every one it finds and lists the ones it doesn't", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      `cognito_delete_${kind}`,
      { userPool: POOL_ID, [input]: [known, GHOST] },
      fakeServices({ sent }),
    );

    expect(sentTo(sent, call)).toEqual([[POOL_ID, [known, GHOST]]]);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      count: 1,
      failures: [`${GHOST}: not found`],
      consoleUrl: `/cognito/user-pools/${POOL_ID}?tab=${tab}`,
    });
  });
});

describe("cognito_add_group_member and cognito_remove_group_member", () => {
  const input = { userPool: POOL_ID, group: "admins", usernames: ["ann", "bob"] };

  it("adds every user to the group", async () => {
    const sent: [string, unknown][] = [];
    const result = await run("cognito_add_group_member", input, fakeServices({ sent }));

    expect(sentTo(sent, "setMembership")).toEqual([
      [
        POOL_ID,
        {
          add: true,
          pairs: [
            { username: "ann", group: "admins" },
            { username: "bob", group: "admins" },
          ],
        },
      ],
    ]);
    expect(result.structuredContent).toMatchObject({
      count: 2,
      consoleUrl: `/cognito/user-pools/${POOL_ID}/groups/admins`,
    });
    expect(result.isError).toBeUndefined();
  });

  it("removes every user from the group and reports the ones that fail", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_remove_group_member",
      { ...input, usernames: ["ann", GHOST] },
      fakeServices({ sent }),
    );

    expect(sentTo(sent, "setMembership")).toEqual([
      [
        POOL_ID,
        {
          add: false,
          pairs: [
            { username: "ann", group: "admins" },
            { username: GHOST, group: "admins" },
          ],
        },
      ],
    ]);
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({ count: 1, failures: [`${GHOST}: not found`] });
  });

  it("says members get the group in their tokens", () => {
    expect(tool("cognito_add_group_member").description).toContain(GROUP_MEMBERS_DESCRIPTION);
  });
});

describe("cognito_create_client", () => {
  const formOf = (sent: [string, unknown][]) =>
    (sentTo(sent, "createClient")[0] as [string, object])[1];

  it("creates a public client from its name alone, like the form", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_create_client",
      { userPool: POOL_ID, name: "web" },
      fakeServices({ sent }),
    );

    expect(formOf(sent)).toEqual({ ...clientFormOf(), name: "web" });
    expect(result.structuredContent).toMatchObject({
      client: "c-new",
      consoleUrl: `/cognito/user-pools/${POOL_ID}/clients/c-new`,
    });
  });

  it("turns URL strings into the rows the form uses", async () => {
    const sent: [string, unknown][] = [];
    await run(
      "cognito_create_client",
      {
        userPool: POOL_ID,
        name: "web",
        generateSecret: true,
        oauthFlows: ["code"],
        callbackUrls: ["http://a"],
        logoutUrls: ["http://a/out"],
      },
      fakeServices({ sent }),
    );

    expect(formOf(sent)).toMatchObject({
      generateSecret: true,
      oauthFlows: ["code"],
      callbackUrls: [{ value: "http://a" }],
      logoutUrls: [{ value: "http://a/out" }],
    });
  });

  it("applies the form's rules before creating anything", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_create_client",
      { userPool: POOL_ID, name: "web", callbackUrls: ["http://a"] },
      fakeServices({ sent }),
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Turn on an OAuth flow");
    expect(sentTo(sent, "createClient")).toEqual([]);
  });

  it.each([
    [{ scopes: ["openid"] }, "Send oauthFlows to use scopes: OAuth is off for this client."],
    [{ providers: ["COGNITO", "Nope"] }, "The pool has no identity provider Nope."],
  ])("refuses %j, which Floci would drop or save without a word", async (fields, message) => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_create_client",
      { userPool: POOL_ID, name: "web", ...fields },
      fakeServices({ sent }),
    );

    expect(result.content[0].text).toBe(message);
    expect(sentTo(sent, "createClient")).toEqual([]);
  });

  it("accepts a provider the pool has", async () => {
    const result = await run(
      "cognito_create_client",
      { userPool: POOL_ID, name: "web", providers: ["COGNITO", "Google"] },
      fakeServices(),
    );
    expect(result.isError).toBeFalsy();
  });

  it("says the secret setting is fixed at creation", () => {
    expect(tool("cognito_create_client").description).toContain(CLIENT_SECRET_LOCKED_NOTE);
  });
});

describe("cognito_update_client", () => {
  const formOf = (sent: [string, unknown][]) =>
    (sentTo(sent, "updateClient")[0] as [string, string, object])[2];

  it("keeps the flows and URLs when only the name changes", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_update_client",
      { userPool: POOL_ID, client: "c1", name: "renamed" },
      fakeServices({ sent }),
    );

    expect(sentTo(sent, "updateClient")[0]).toEqual([
      POOL_ID,
      "c1",
      { ...clientFormOf(CLIENT), name: "renamed" },
    ]);
    expect(formOf(sent)).toMatchObject({
      authFlows: ["ALLOW_USER_PASSWORD_AUTH"],
      callbackUrls: [{ value: "http://localhost:3000/cb" }],
    });
    expect(result.structuredContent).toMatchObject({
      client: "c1",
      consoleUrl: `/cognito/user-pools/${POOL_ID}/clients/c1`,
    });
  });

  it("replaces a whole list, and an empty list clears it", async () => {
    const sent: [string, unknown][] = [];
    await run(
      "cognito_update_client",
      { userPool: POOL_ID, client: "c1", oauthFlows: [], callbackUrls: [] },
      fakeServices({ sent }),
    );

    expect(formOf(sent)).toMatchObject({ oauthFlows: [], callbackUrls: [], logoutUrls: [] });
  });

  it("applies the form's rules to the merged client", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_update_client",
      { userPool: POOL_ID, client: "c1", callbackUrls: [] },
      fakeServices({ sent }),
    );

    expect(result.isError).toBe(true);
    expect(sentTo(sent, "updateClient")).toEqual([]);
  });

  it("says the client secret setting can't change", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_update_client",
      { userPool: POOL_ID, client: "c1", generateSecret: false },
      fakeServices({ sent }),
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("The client secret setting can't change after creation.");
    expect(sentTo(sent, "updateClient")).toEqual([]);
  });

  it("warns that sign-in needs the password flow", () => {
    expect(tool("cognito_update_client").description).toContain(USER_PASSWORD_AUTH_FLOW);
  });
});

describe("cognito_put_identity_provider", () => {
  const OIDC_INPUT = {
    userPool: POOL_ID,
    identityProvider: "Corp",
    type: "OIDC",
    clientId: "corp-id",
    clientSecret: "corp-secret",
    issuer: CORP_URL,
    authorizeUrl: `${CORP_URL}/auth`,
    tokenUrl: `${CORP_URL}/token`,
    attributesUrl: `${CORP_URL}/me`,
    jwksUri: `${CORP_URL}/jwks`,
  };
  const formOf = (sent: [string, unknown][], call: string) =>
    (sentTo(sent, call)[0] as [string, object])[1];

  it("creates an OIDC provider that isn't there, with the mapping as rows", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_put_identity_provider",
      { ...OIDC_INPUT, mapping: { name: "full_name" } },
      fakeServices({ sent, providers: {} }),
    );

    expect(formOf(sent, "createProvider")).toMatchObject({
      type: "OIDC",
      name: "Corp",
      clientId: "corp-id",
      scopes: providerFormOf().scopes,
      mapping: [{ poolAttribute: "name", idpClaim: "full_name" }],
    });
    expect(sentTo(sent, "updateProvider")).toEqual([]);
    expect(result.structuredContent).toMatchObject({
      created: true,
      identityProvider: "Corp",
      consoleUrl: `/cognito/user-pools/${POOL_ID}/providers/Corp/edit`,
    });
  });

  it("creates with the form's default mapping when none is sent", async () => {
    const sent: [string, unknown][] = [];
    await run("cognito_put_identity_provider", OIDC_INPUT, fakeServices({ sent, providers: {} }));

    expect(formOf(sent, "createProvider")).toMatchObject({ mapping: providerFormOf().mapping });
  });

  it("updates an existing provider and keeps the mapping when only scopes change", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_put_identity_provider",
      { userPool: POOL_ID, identityProvider: "Corp", scopes: "openid email" },
      fakeServices({ sent }),
    );

    expect(formOf(sent, "updateProvider")).toEqual({
      ...providerFormOf(CORP),
      scopes: "openid email",
    });
    expect(formOf(sent, "updateProvider")).toMatchObject({
      mapping: [{ poolAttribute: "name", idpClaim: "full_name" }],
    });
    expect(sentTo(sent, "createProvider")).toEqual([]);
    expect(result.structuredContent).toMatchObject({ created: false, identityProvider: "Corp" });
  });

  it("replaces the whole mapping when one is sent", async () => {
    const sent: [string, unknown][] = [];
    await run(
      "cognito_put_identity_provider",
      { userPool: POOL_ID, identityProvider: "Corp", mapping: { email: "mail" } },
      fakeServices({ sent }),
    );

    expect(formOf(sent, "updateProvider")).toMatchObject({
      mapping: [{ poolAttribute: "email", idpClaim: "mail" }],
    });
  });

  it("says the provider type can't change", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_put_identity_provider",
      { userPool: POOL_ID, identityProvider: GOOGLE_PROVIDER_NAME, type: "OIDC" },
      fakeServices({ sent }),
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("The provider type can't change.");
    expect(sentTo(sent, "updateProvider")).toEqual([]);
  });

  it("refuses an OIDC URL on Google, which would be dropped", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_put_identity_provider",
      { userPool: POOL_ID, identityProvider: "Google", tokenUrl: "https://x.test/token" },
      fakeServices({ sent }),
    );

    expect(result.content[0].text).toBe("Set type to OIDC to use tokenUrl.");
    expect(sentTo(sent, "updateProvider")).toEqual([]);
  });

  it("doesn't overwrite the Google provider when another name is sent", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_put_identity_provider",
      { userPool: POOL_ID, identityProvider: "Okta", type: "Google", clientId: "new" },
      fakeServices({ sent }),
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(
      "The pool already has its one Google provider: send identityProvider Google to change it.",
    );
    expect(sentTo(sent, "updateProvider")).toEqual([]);
  });

  it("keeps the type of the existing Google provider when type is left out", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_put_identity_provider",
      { userPool: POOL_ID, identityProvider: GOOGLE_PROVIDER_NAME, scopes: "openid email" },
      fakeServices({ sent }),
    );

    expect(formOf(sent, "updateProvider")).toMatchObject({
      type: "Google",
      name: GOOGLE_PROVIDER_NAME,
      scopes: "openid email",
    });
    expect(result.structuredContent).toMatchObject({
      created: false,
      redirectUri: "http://localhost:4566/cognito-idp/oauth2/idpresponse",
    });
  });

  it("refuses an attribute the pool can't map, before writing", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_put_identity_provider",
      { ...OIDC_INPUT, mapping: { sub: "id" } },
      fakeServices({ sent, providers: {} }),
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe(mappingAttributeInvalidError("sub"));
    expect(sentTo(sent, "createProvider")).toEqual([]);

    const unknown = await run(
      "cognito_put_identity_provider",
      { ...OIDC_INPUT, mapping: { nickname: "nick" } },
      fakeServices({ providers: {} }),
    );
    expect(unknown.content[0].text).toBe(mappingAttributeInvalidError("nickname"));
  });

  it("applies the form's rules, such as the provider name", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_put_identity_provider",
      { ...OIDC_INPUT, identityProvider: "bad_name" },
      fakeServices({ sent, providers: {} }),
    );

    expect(result.isError).toBe(true);
    expect(sentTo(sent, "createProvider")).toEqual([]);
  });

  it("warns when Floci would call a localhost URL from its own container", async () => {
    const tokenUrl = "http://localhost:9000/token";
    const result = await run(
      "cognito_put_identity_provider",
      { ...OIDC_INPUT, tokenUrl },
      fakeServices({ providers: {} }),
    );

    expect(result.isError).toBeUndefined();
    expect(result.structuredContent?.warnings).toEqual([
      `tokenUrl: ${localUrlWarning("tokenUrl", tokenUrl)}`,
    ]);

    const clean = await run(
      "cognito_put_identity_provider",
      OIDC_INPUT,
      fakeServices({ providers: {} }),
    );
    expect(clean.structuredContent?.warnings).toBeUndefined();
  });

  it("names a Google provider Google and gives the redirect URI to register", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_put_identity_provider",
      {
        userPool: POOL_ID,
        identityProvider: "my-google",
        type: "Google",
        clientId: "gid",
        clientSecret: "gsecret",
      },
      fakeServices({ sent, providers: {} }),
    );

    expect(sentTo(sent, "getProvider")).toEqual([[GOOGLE_PROVIDER_NAME]]);
    expect(formOf(sent, "createProvider")).toMatchObject({
      type: "Google",
      scopes: providerFormOf().scopes,
    });
    expect(result.structuredContent).toMatchObject({
      created: true,
      identityProvider: GOOGLE_PROVIDER_NAME,
      redirectUri: "http://localhost:4566/cognito-idp/oauth2/idpresponse",
    });
  });

  it("passes an unexpected lookup error on instead of creating", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_put_identity_provider",
      OIDC_INPUT,
      fakeServices({ sent, failing: ["getProvider"] }),
    );

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("getProvider refused");
    expect(sentTo(sent, "createProvider")).toEqual([]);
  });
});

describe("cognito_sign_in_user", () => {
  const SIGN_IN = { userPool: POOL_ID, client: "c1", username: "ann@example.com" };

  it("signs in with the password using the client read from the pool, and returns whole tokens", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_sign_in_user",
      { ...SIGN_IN, password: "Passw0rd!" },
      fakeServices({ sent }),
    );

    expect(sentTo(sent, "getClient")).toEqual([[POOL_ID, "c1"]]);
    expect(sentTo(sent, "signIn")).toEqual([
      { client: CLIENT, username: "ann@example.com", password: "Passw0rd!" },
    ]);
    expect(sentTo(sent, "respondNewPassword")).toEqual([]);
    expect(result.structuredContent).toEqual({
      idToken: TOKENS.IdToken,
      accessToken: TOKENS.AccessToken,
      refreshToken: TOKENS.RefreshToken,
      expiresAt: "2027-01-15T08:00:00.000Z",
      issuedAt: "2027-01-15T07:00:00.000Z",
      groups: ["admin"],
      claims: {
        idToken: { header: ID_TOKEN_HEADER, payload: ID_TOKEN_PAYLOAD },
        accessToken: { header: ACCESS_TOKEN_HEADER, payload: ACCESS_TOKEN_PAYLOAD },
      },
      consoleUrl: "/cognito/user-pools/us-east-1_pool/clients/c1",
    });
  });

  it("returns the new-password challenge with the session and the internal username", async () => {
    const result = await run(
      "cognito_sign_in_user",
      { ...SIGN_IN, password: "Temp#12345" },
      fakeServices({ challenge: true }),
    );

    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({
      challenge: "NEW_PASSWORD_REQUIRED",
      session: "session-1",
      username: "7c1d-uuid",
    });
    expect(result.structuredContent).not.toHaveProperty("idToken");
  });

  it("answers the challenge with the session and a new password", async () => {
    const sent: [string, unknown][] = [];
    const result = await run(
      "cognito_sign_in_user",
      { ...SIGN_IN, username: "7c1d-uuid", session: "session-1", newPassword: "Passw0rd!" },
      fakeServices({ sent }),
    );

    expect(sentTo(sent, "respondNewPassword")).toEqual([
      { client: CLIENT, username: "7c1d-uuid", session: "session-1", newPassword: "Passw0rd!" },
    ]);
    expect(sentTo(sent, "signIn")).toEqual([]);
    expect(result.structuredContent).toMatchObject({
      idToken: TOKENS.IdToken,
      refreshToken: TOKENS.RefreshToken,
      expiresAt: "2027-01-15T08:00:00.000Z",
    });
  });

  it("refuses a call that mixes the two steps or sends neither", () => {
    expect(
      messagesOf("cognito_sign_in_user", { ...SIGN_IN, session: "s", password: "Passw0rd!" }),
    ).toEqual(["Send newPassword with session, not password.", "Enter a new password."]);
    expect(messagesOf("cognito_sign_in_user", { ...SIGN_IN, newPassword: "Passw0rd!" })).toEqual([
      "Send the session from the first call with newPassword.",
      "Enter a password.",
    ]);
    expect(messagesOf("cognito_sign_in_user", SIGN_IN)).toEqual(["Enter a password."]);
    expect(messagesOf("cognito_sign_in_user", { ...SIGN_IN, session: "s" })).toEqual([
      "Enter a new password.",
    ]);
  });
});
