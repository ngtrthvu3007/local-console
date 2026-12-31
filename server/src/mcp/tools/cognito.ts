import type {
  AttributeType,
  AuthenticationResultType,
  GroupType,
  IdentityProviderType,
  PasswordPolicyType,
  UserPoolClientType,
  UserPoolDescriptionType,
  UserType,
} from "@aws-sdk/client-cognito-identity-provider";
import { z } from "zod";
import {
  ACTION_COPY,
  ANY_STATUS,
  CLIENT_NAMES_AS_IDS_NOTE,
  CLIENT_SECRET_LOCKED_NOTE,
  CREATE_GROUP_DEFAULTS,
  CREATE_POOL_DEFAULTS,
  CREATE_USER_DEFAULTS,
  COGNITO_PROVIDER,
  COGNITO_SERVICE_ID,
  CUSTOM_ATTRIBUTE_PERMANENT_NOTE,
  CUSTOM_SENDER_HINT,
  DELETE_POOLS_NOTE,
  DELETE_USER_NOTE,
  EMAIL_ATTRIBUTE,
  FEDERATED_PRE_SIGN_UP_NOTE,
  GOOGLE_PROVIDER_NAME,
  GROUP_MEMBERS_DESCRIPTION,
  GROUP_PRECEDENCE_LIMITS,
  ISSUER_NOTE,
  LAMBDA_TRIGGERS,
  NEW_PASSWORD_CHALLENGE,
  NO_INVITATION_NOTE,
  POOL_ID_NOTE,
  POOL_TABS,
  PROVIDER_TYPES,
  RESET_CODE_NOTE,
  GROUPS_CLAIM,
  SET_PASSWORD_DEFAULTS,
  SIGN_IN_FORM_ERRORS,
  SIGN_IN_WITH,
  SUB_ATTRIBUTE,
  TEMPORARY_PASSWORD_NOTE,
  UNCONFIRMED_STATUS,
  USER_PASSWORD_AUTH_FLOW,
  USER_STATUSES,
  WELL_KNOWN_PATHS,
  attributeChangeError,
  attributeValue,
  clientFormOf,
  clientSchema,
  cognitoRoutes,
  createGroupSchema,
  createPoolSchema,
  createPoolSchemaIn,
  createUserSchema,
  customAttributesOf,
  customAttributesSchema,
  customAttributeTakenError,
  decodeJwt,
  domainSchema,
  emailFormOf,
  emailIdentityError,
  emailSchema,
  googleRedirectUri,
  isCognitoMissing,
  localUrlWarning,
  mappingAttributeError,
  matchesUser,
  missingTriggers,
  newCustomAttributesSchema,
  newPasswordSchema,
  poolIssuer,
  poolTriggerRows,
  providerEditSchema,
  providerFormOf,
  providerSchema,
  setPasswordSchema,
  signInSchema,
  signsInWithEmail,
  toEmailConfiguration,
  toLambdaConfig,
  triggerSelectionOf,
  triggersSchema,
  userNotWaitingError,
  wellKnownUrl,
  type ClientForm,
  type PoolTab,
  type UserAction,
} from "@localconsole/core/cognito";
import { SMS_NUMBER_NOTE } from "@localconsole/core/sns";
import {
  errorMessage,
  FLOCI_ACCOUNT_ID,
  staticFlociNoteText,
  undefinedWhenMissing,
} from "@localconsole/core/shared";
import { APP_DATA_WARNING, GET_METHOD, LIST_METHOD, SECRET_METHOD } from "../constants.ts";
import {
  epochSecondsToIso,
  formInput,
  onlyWith,
  pageShape,
  parseForm,
  refuseUnused,
  required,
  requiredUnlessList,
  sentFields,
  withoutEmpty,
  nameOf,
  rowsOf,
} from "../input.ts";
import { toArn } from "../references.ts";
import { actOnFound, bulkResult, ok, page } from "../result.ts";
import type { Services } from "../services.ts";
import {
  CREATES,
  defineTool,
  DESTROYS,
  READ_ONLY,
  UPDATES,
  type ToolContext,
  type ToolGroup,
} from "../tool.ts";
import { agentText } from "../wording.ts";

const PROVIDER_INPUT = { name: "identityProvider" };

const CLIENT_SECRET_CHANGE_ERROR = "The client secret setting can't change after creation.";
const PROVIDER_TYPE_CHANGE_ERROR = "The provider type can't change.";
const SESSION_WITH_PASSWORD_ERROR = "Send newPassword with session, not password.";
const NEW_PASSWORD_WITHOUT_SESSION_ERROR = "Send the session from the first call with newPassword.";

const ISSUER_DESCRIPTION = `${ISSUER_NOTE.beforeClaim}${ISSUER_NOTE.claim}${ISSUER_NOTE.afterClaim}`;

const userPool = nameOf("user pool").describe("User pool ID, for example us-east-1_abc123.");
const method = z.enum([LIST_METHOD, GET_METHOD]);
const secretMethod = z.enum([LIST_METHOD, GET_METHOD, SECRET_METHOD]);

const poolUrl = ({ consoleUrl }: ToolContext, poolId: string, tab?: PoolTab) =>
  consoleUrl(cognitoRoutes.pool(poolId, tab));

const username = nameOf("username").describe(
  "Username. Pools that sign in with email also accept the email.",
);

const attributesObject = (attributes: AttributeType[] = []) =>
  Object.fromEntries(
    attributes.flatMap(({ Name, Value }) =>
      Name && Value !== undefined ? [[Name, Value] as const] : [],
    ),
  );

const memberView = (user: UserType) =>
  withoutEmpty({
    username: user.Username,
    email: attributeValue(user.Attributes, EMAIL_ATTRIBUTE),
    status: user.UserStatus,
    enabled: user.Enabled,
  });

const userView = (user: UserType) =>
  withoutEmpty({ ...memberView(user), createdAt: user.UserCreateDate });

const groupView = (group: GroupType) =>
  withoutEmpty({
    group: group.GroupName,
    description: group.Description,
    precedence: group.Precedence,
  });

const clientView = (client: UserPoolClientType) =>
  withoutEmpty({
    client: client.ClientId,
    name: client.ClientName,
    hasSecret: Boolean(client.ClientSecret),
  });

const providerView = (provider: IdentityProviderType) =>
  withoutEmpty({
    identityProvider: provider.ProviderName,
    type: provider.ProviderType,
    createdAt: provider.CreationDate,
  });

const nonEmpty = (fields: object) => (Object.keys(fields).length ? fields : undefined);

const poolListView = (pool: UserPoolDescriptionType) =>
  withoutEmpty({ userPool: pool.Id, name: pool.Name, createdAt: pool.CreationDate });

const passwordPolicyView = (policy?: PasswordPolicyType) =>
  policy &&
  withoutEmpty({
    minimumLength: policy.MinimumLength,
    requireUppercase: policy.RequireUppercase,
    requireLowercase: policy.RequireLowercase,
    requireNumbers: policy.RequireNumbers,
    requireSymbols: policy.RequireSymbols,
    temporaryPasswordValidityDays: policy.TemporaryPasswordValidityDays,
  });

const wellKnownUrls = ({ flociUrl, flociPublicUrl }: Services, poolId: string, path: string) => ({
  fromMachine: wellKnownUrl(flociPublicUrl, poolId, path),
  fromCompose: wellKnownUrl(flociUrl, poolId, path),
});

const readUserPool = defineTool({
  name: "cognito_read_user_pool",
  description: `Reads user pools. method list: pools; get: one pool with its ARN, sign-in setting, issuer, JWKS and OpenID configuration URLs (fromMachine for your computer, fromCompose for a container in compose), password policy, MFA, email, domain, customAttributes, and its Lambda triggers as trigger name to function ARN (the shape cognito_update_user_pool takes). notFound lists the triggers whose function was deleted; signing in then fails. customSenders are read-only. ${ISSUER_DESCRIPTION} ${CUSTOM_SENDER_HINT} ${staticFlociNoteText(FEDERATED_PRE_SIGN_UP_NOTE)}`,
  inputSchema: z
    .strictObject({
      method,
      userPool: userPool.optional().describe("User pool ID. Required unless method is list."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("userPool")),
  annotations: READ_ONLY,
  handler: async ({ method, userPool, limit, nextToken }, context) => {
    const { services } = context;
    const { cognito, lambda, flociUrl } = services;

    if (method === LIST_METHOD) {
      const { items, ...rest } = page(await cognito.listUserPools(), limit, nextToken);

      return ok(
        { ...rest, items: items.map(poolListView) },
        context.consoleUrl(cognitoRoutes.pools),
      );
    }

    const poolId = required(userPool, "userPool");
    const pool = await cognito.getUserPool(poolId);
    const [functions, issuer] = await Promise.all([
      lambda.listFunctions(),
      poolIssuer(flociUrl, poolId),
    ]);
    const functionArns = functions.flatMap(({ FunctionArn }) => (FunctionArn ? [FunctionArn] : []));
    const customSenders = poolTriggerRows(pool.LambdaConfig)
      .filter(({ editable }) => !editable)
      .map(({ key, arn }) => [key, arn]);

    return ok(
      withoutEmpty({
        userPool: pool.Id,
        name: pool.Name,
        createdAt: pool.CreationDate,
        arn: pool.Arn,
        signInWith: signsInWithEmail(pool) ? SIGN_IN_WITH.email : SIGN_IN_WITH.username,
        autoVerifiedAttributes: pool.AutoVerifiedAttributes,
        issuer,
        jwksUrl: wellKnownUrls(services, poolId, WELL_KNOWN_PATHS.jwks),
        openIdConfigurationUrl: wellKnownUrls(
          services,
          poolId,
          WELL_KNOWN_PATHS.openidConfiguration,
        ),
        passwordPolicy: passwordPolicyView(pool.Policies?.PasswordPolicy),
        mfa: pool.MfaConfiguration,
        email: withoutEmpty(emailFormOf(pool.EmailConfiguration)),
        triggers: nonEmpty(withoutEmpty(triggerSelectionOf(pool.LambdaConfig))),
        notFound: missingTriggers(pool.LambdaConfig, functionArns),
        customSenders: nonEmpty(Object.fromEntries(customSenders)),
        domain: pool.Domain,
        customAttributes: customAttributesOf(pool).map((item) => ({
          name: item.Name,
          type: item.AttributeDataType,
          mutable: item.Mutable,
        })),
      }),
      poolUrl(context, poolId, POOL_TABS.details),
    );
  },
});

const readUser = defineTool({
  name: "cognito_read_user",
  description: `Reads users of a user pool. method list: users with status, filtered by search (username or email) and status; get: one user with its attributes and groups. In a pool that signs in with email, get accepts the email as username, and the username in the result is a UUID. ${APP_DATA_WARNING}`,
  inputSchema: z
    .strictObject({
      method,
      userPool,
      username: z
        .string()
        .trim()
        .optional()
        .describe(
          "Required unless method is list. Pools that sign in with email accept the email.",
        ),
      search: z.string().default("").describe("list: text in the username or email."),
      status: z
        .enum(USER_STATUSES.map(({ key }) => key))
        .default(ANY_STATUS)
        .describe("list: only users with this status."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("username"))
    .superRefine(onlyWith("method", { search: [LIST_METHOD] })),
  annotations: READ_ONLY,
  handler: async ({ method, userPool, username, search, status, limit, nextToken }, context) => {
    const { cognito } = context.services;

    if (method === LIST_METHOD) {
      const users = (await cognito.listUsers(userPool)).filter((user) =>
        matchesUser(user, search, status),
      );
      const { items, ...rest } = page(users, limit, nextToken);

      return ok(
        { ...rest, items: items.map(userView) },
        poolUrl(context, userPool, POOL_TABS.users),
      );
    }

    const user = await cognito.getUser(userPool, required(username, "username"));
    const name = user.Username ?? required(username, "username");
    const groups = await cognito.listUserGroups(userPool, name);

    return ok(
      withoutEmpty({
        username: name,
        sub: attributeValue(user.UserAttributes, SUB_ATTRIBUTE),
        status: user.UserStatus,
        enabled: user.Enabled,
        createdAt: user.UserCreateDate,
        modifiedAt: user.UserLastModifiedDate,
        attributes: attributesObject(user.UserAttributes),
        groups: groups.map(({ GroupName }) => GroupName),
      }),
      context.consoleUrl(cognitoRoutes.user(userPool, name)),
    );
  },
});

const readGroup = defineTool({
  name: "cognito_read_group",
  description: `Reads groups of a user pool. method list: groups; get: one group with its members. ${GROUP_MEMBERS_DESCRIPTION}`,
  inputSchema: z
    .strictObject({
      method,
      userPool,
      group: z.string().trim().optional().describe("Required unless method is list."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("group")),
  annotations: READ_ONLY,
  handler: async ({ method, userPool, group, limit, nextToken }, context) => {
    const { cognito } = context.services;

    if (method === LIST_METHOD) {
      const { items, ...rest } = page(await cognito.listGroups(userPool), limit, nextToken);

      return ok(
        { ...rest, items: items.map(groupView) },
        poolUrl(context, userPool, POOL_TABS.groups),
      );
    }

    const name = required(group, "group");
    const [found, members] = await Promise.all([
      cognito.getGroup(userPool, name),
      cognito.listGroupMembers(userPool, name),
    ]);

    return ok(
      { ...groupView(found), members: members.map(memberView) },
      context.consoleUrl(cognitoRoutes.group(userPool, name)),
    );
  },
});

const readClient = defineTool({
  name: "cognito_read_client",
  description:
    "Reads app clients of a user pool. method list: clients, and whether each has a secret; get: one client with hasSecret, sign-in flows, URLs, OAuth flows, scopes and identity providers; secret: the client secret, the only method that returns it.",
  inputSchema: z
    .strictObject({
      method: secretMethod,
      userPool,
      client: z.string().trim().optional().describe("Client ID. Required unless method is list."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("client")),
  annotations: READ_ONLY,
  handler: async ({ method, userPool, client, limit, nextToken }, context) => {
    const { cognito } = context.services;

    if (method === LIST_METHOD) {
      const { items, ...rest } = page(await cognito.listClients(userPool), limit, nextToken);

      return ok(
        { ...rest, items: items.map(clientView) },
        poolUrl(context, userPool, POOL_TABS.clients),
      );
    }

    const id = required(client, "client");
    const found = await cognito.getClient(userPool, id);

    if (method === SECRET_METHOD)
      return ok(
        withoutEmpty({ client: id, secret: found.ClientSecret }),
        context.consoleUrl(cognitoRoutes.client(userPool, id)),
      );

    return ok(
      withoutEmpty({
        ...clientView(found),
        authFlows: found.ExplicitAuthFlows,
        callbackUrls: found.CallbackURLs,
        logoutUrls: found.LogoutURLs,
        oauthFlows: found.AllowedOAuthFlows,
        scopes: found.AllowedOAuthScopes,
        providers: found.SupportedIdentityProviders,
        createdAt: found.CreationDate,
        modifiedAt: found.LastModifiedDate,
      }),
      context.consoleUrl(cognitoRoutes.client(userPool, id)),
    );
  },
});

const readIdentityProvider = defineTool({
  name: "cognito_read_identity_provider",
  description:
    "Reads identity providers (Google, OIDC) of a user pool. method list: providers; get: one provider with the client ID the IdP gave Cognito (not an app client of the pool), hasClientSecret, URLs, scopes and attribute mapping (pool attribute to IdP claim). Google also gets the redirect URI to register at Google. secret: the client secret the IdP gave Cognito, the only method that returns it.",
  inputSchema: z
    .strictObject({
      method: secretMethod,
      userPool,
      identityProvider: z.string().trim().optional().describe("Required unless method is list."),
      ...pageShape,
    })
    .superRefine(requiredUnlessList("identityProvider")),
  annotations: READ_ONLY,
  handler: async ({ method, userPool, identityProvider, limit, nextToken }, context) => {
    const { cognito, flociPublicUrl } = context.services;

    if (method === LIST_METHOD) {
      const { items, ...rest } = page(await cognito.listProviders(userPool), limit, nextToken);

      return ok(
        { ...rest, items: items.map(providerView) },
        poolUrl(context, userPool, POOL_TABS.providers),
      );
    }

    const name = required(identityProvider, "identityProvider");
    const provider = await cognito.getProvider(userPool, name);
    const form = providerFormOf(provider);
    const isGoogle = form.type === PROVIDER_TYPES.Google;

    if (method === SECRET_METHOD)
      return ok(
        withoutEmpty({ identityProvider: name, clientSecret: form.clientSecret }),
        context.consoleUrl(cognitoRoutes.editProvider(userPool, name)),
      );

    return ok(
      withoutEmpty({
        ...providerView(provider),
        clientId: form.clientId,
        hasClientSecret: Boolean(form.clientSecret),
        scopes: form.scopes,
        issuer: form.issuer,
        authorizeUrl: form.authorizeUrl,
        tokenUrl: form.tokenUrl,
        attributesUrl: form.attributesUrl,
        jwksUri: form.jwksUri,
        attributesRequestMethod: isGoogle ? undefined : form.attributesRequestMethod,
        mapping: provider.AttributeMapping,
        redirectUri: isGoogle ? googleRedirectUri(flociPublicUrl) : undefined,
        modifiedAt: provider.LastModifiedDate,
      }),
      context.consoleUrl(cognitoRoutes.editProvider(userPool, name)),
    );
  },
});

const CUSTOM_ATTRIBUTES_DESCRIPTION = `Names without the custom: prefix, created as mutable String. ${CUSTOM_ATTRIBUTE_PERMANENT_NOTE}`;

const createUserPool = defineTool({
  name: "cognito_create_user_pool",
  description:
    "Creates a user pool. Send only name for the usual pool: users sign in with a username and the email is auto-verified. signInWith email makes users sign in with their email; their username is then a UUID.",
  inputSchema: formInput(
    createPoolSchema.extend({
      customAttributes: customAttributesSchema.describe(CUSTOM_ATTRIBUTES_DESCRIPTION),
      poolId: createPoolSchema.shape.poolId.describe(
        `Fixed pool ID: the region from floci_read_status, _ and letters or numbers. ${POOL_ID_NOTE}`,
      ),
      clientNamesAsIds: createPoolSchema.shape.clientNamesAsIds.describe(
        `Each app client's ID is its name. ${CLIENT_NAMES_AS_IDS_NOTE}`,
      ),
    }),
    CREATE_POOL_DEFAULTS,
    {},
  ),
  annotations: CREATES,
  handler: async (input, context) => {
    const { cognito, region } = context.services;
    const id = await cognito.createUserPool(createPoolSchemaIn(region).parse(input));

    return ok({ userPool: id }, poolUrl(context, id));
  },
});

const [cognitoEmail, sesEmail] = emailSchema.options;
const emailInput = z.discriminatedUnion("source", [
  cognitoEmail.strict(),
  sesEmail
    .extend({
      from: sesEmail.shape.from.default(""),
      replyTo: sesEmail.shape.replyTo.default(""),
    })
    .strict(),
]);
const triggersInput = z.partialRecord(triggersSchema.keyType, z.string().trim());

const arnOfTrigger = (services: Services, value: string) =>
  value ? toArn(services, "lambda", value) : "";

async function triggerArns(services: Services, triggers: z.output<typeof triggersInput>) {
  const sent = LAMBDA_TRIGGERS.filter(({ key }) => triggers[key] !== undefined);
  const arns = await Promise.all(
    sent.map(async ({ key }) => [key, await arnOfTrigger(services, triggers[key] ?? "")] as const),
  );

  return Object.fromEntries(arns);
}

async function checkEmailIdentity({ ses }: Services, email: z.output<typeof emailInput>) {
  const identities = (await ses.listIdentities()).flatMap(({ IdentityName, IdentityType }) =>
    IdentityName && IdentityType ? [{ name: IdentityName, type: IdentityType }] : [],
  );
  const error = emailIdentityError(email, identities);
  if (error) throw new Error(error);
}

async function changeDomain({ cognito }: Services, poolId: string, domain: string | null) {
  if (domain !== null) return cognito.createDomain(poolId, domain);

  const current = (await cognito.getUserPool(poolId)).Domain;
  if (current) await cognito.deleteDomain(poolId, current);
}

const updateUserPool = defineTool({
  name: "cognito_update_user_pool",
  description: `Changes a user pool's Lambda triggers, email sender or domain, or adds custom attributes; send at least one of them, the rest of the pool stays as it is. triggers: trigger name (${LAMBDA_TRIGGERS.map(({ key }) => key).join(", ")}) to a function name or ARN, "" removes the trigger, triggers you don't send stay. email: source cognito, or ses with an SES email identity (from and replyTo are optional). domain: a prefix creates the hosted UI domain (a pool has one); null deletes the current one. customAttributes: only adds.`,
  inputSchema: z
    .strictObject({
      userPool,
      triggers: triggersInput.optional(),
      email: emailInput.optional(),
      domain: domainSchema.shape.prefix.nullable().optional(),
      customAttributes: newCustomAttributesSchema
        .optional()
        .describe(CUSTOM_ATTRIBUTES_DESCRIPTION),
    })
    .refine(
      ({ triggers, email, domain, customAttributes }) =>
        [triggers, email, domain, customAttributes].some((value) => value !== undefined),
      "Send triggers, email, domain or customAttributes.",
    ),
  annotations: DESTROYS,
  handler: async ({ userPool, triggers, email, domain, customAttributes }, context) => {
    const { services } = context;
    // Checked first, so a name taken before the update starts changes nothing
    if (customAttributes) {
      const pool = await services.cognito.getUserPool(userPool);
      const error = customAttributeTakenError(pool, customAttributes);
      if (error) throw new Error(error);
    }
    const arns = triggers && (await triggerArns(services, triggers));
    if (email) await checkEmailIdentity(services, email);
    if (domain !== undefined) await changeDomain(services, userPool, domain);

    if (arns || email)
      await services.cognito.updateUserPool(userPool, (fresh) => ({
        ...(arns && {
          LambdaConfig: toLambdaConfig(fresh.LambdaConfig, {
            ...triggerSelectionOf(fresh.LambdaConfig),
            ...arns,
          }),
        }),
        ...(email && {
          EmailConfiguration: toEmailConfiguration(
            email,
            services.region,
            FLOCI_ACCOUNT_ID,
            fresh.EmailConfiguration,
          ),
        }),
      }));

    // Last, because an added attribute can't be removed if another step fails
    if (customAttributes) await services.cognito.addCustomAttributes(userPool, customAttributes);

    return ok(
      {
        userPool,
        updated: Object.keys(sentFields({ triggers, email, domain, customAttributes })),
      },
      poolUrl(context, userPool, POOL_TABS.details),
    );
  },
});

const deleteUserPool = defineTool({
  name: "cognito_delete_user_pool",
  description: `Deletes user pools. ${DELETE_POOLS_NOTE}`,
  inputSchema: z.strictObject({ userPools: z.array(userPool).min(1) }),
  annotations: DESTROYS,
  handler: async ({ userPools }, context) => {
    const { cognito } = context.services;
    const existing = await cognito.listUserPools();
    const find = async (id: string) => {
      const pool = existing.find(({ Id }) => Id === id);
      if (!pool) throw new Error("User pool not found.");
      return pool;
    };

    return bulkResult(
      await actOnFound(userPools, find, cognito.deleteUserPools),
      context.consoleUrl(cognitoRoutes.pools),
    );
  },
});

const toAttributes = (attributes: Record<string, string>): AttributeType[] =>
  Object.entries(attributes).map(([Name, Value]) => ({ Name, Value }));

const createUserShape = z.strictObject(createUserSchema().shape);
const { attributes: _noAttributes, ...createUserDefaults } = CREATE_USER_DEFAULTS;

const createUser = defineTool({
  name: "cognito_create_user",
  description: `Creates a user. Send username, or email in a pool that signs in with email (the username in the result is then a UUID), plus a temporaryPassword or inviteEmail / inviteSms. emailVerified defaults to true. phone is E.164: ${SMS_NUMBER_NOTE} ${agentText(NO_INVITATION_NOTE)} ${TEMPORARY_PASSWORD_NOTE} The invitation email lands in the SES mailbox (read it with ses_read_email), the SMS in sns_read_sms.`,
  inputSchema: formInput(createUserShape.omit({ attributes: true }), createUserDefaults, {
    userPool,
    attributes: z
      .record(z.string(), z.string())
      .transform(rowsOf)
      .pipe(createUserShape.shape.attributes)
      .prefault({})
      .describe(
        "Other attributes, name to value. email, email_verified and phone_number go in email, emailVerified and phone.",
      ),
  }),
  annotations: CREATES,
  handler: async ({ userPool, ...form }, context) => {
    const { cognito } = context.services;
    const pool = await cognito.getUserPool(userPool);
    const user = await cognito.createUser(
      userPool,
      createUserSchema(pool).parse(form),
      signsInWithEmail(pool),
    );

    return ok(
      withoutEmpty({ username: user.Username, status: user.UserStatus }),
      poolUrl(context, userPool, POOL_TABS.users),
    );
  },
});

async function runOneUserAction(
  { cognito }: Services,
  poolId: string,
  name: string,
  action: UserAction,
) {
  const { failures } = await cognito.runUserAction(poolId, { action, usernames: [name] });
  if (failures.length) throw new Error(failures.join(" "));
}

type UpdateUserStep = "attributes" | "deleteAttributes" | "password" | "confirm" | "enabled";

const updateUser = defineTool({
  name: "cognito_update_user",
  description: `Changes one user; send at least one of attributes, deleteAttributes, password, confirm or enabled. Everything is checked before the first change, so a refused attribute changes nothing. Steps run in this order: attributes (object of name to value, including email_verified), deleteAttributes (names), password (permanent defaults to ${SET_PASSWORD_DEFAULTS.permanent}), confirm (true; only for a user waiting for confirmation), enabled (true or false). If Floci refuses a step, the result is an error with done, the steps already applied.`,
  inputSchema: z
    .strictObject({
      userPool,
      username,
      attributes: z.record(z.string().min(1), z.string()).optional(),
      deleteAttributes: z.array(z.string().min(1)).optional(),
      password: setPasswordSchema.shape.password.optional(),
      permanent: setPasswordSchema.shape.permanent.default(SET_PASSWORD_DEFAULTS.permanent),
      confirm: z.literal(true).optional(),
      enabled: z.boolean().optional(),
    })
    .refine(
      ({ attributes, deleteAttributes, password, confirm, enabled }) =>
        [attributes, deleteAttributes, password, confirm, enabled].some(
          (value) => value !== undefined,
        ),
      "Send attributes, deleteAttributes, password, confirm or enabled.",
    ),
  annotations: DESTROYS,
  handler: async (
    {
      userPool,
      username,
      attributes = {},
      deleteAttributes = [],
      password,
      permanent,
      confirm,
      enabled,
    },
    context,
  ) => {
    const { services } = context;
    const { cognito } = services;
    const [user, pool] = await Promise.all([
      cognito.getUser(userPool, username),
      cognito.getUserPool(userPool),
    ]);
    const refused = [
      ...Object.keys(attributes).map((name) => attributeChangeError(pool, name, "update")),
      ...deleteAttributes.map((name) => attributeChangeError(pool, name, "delete")),
      confirm && user.UserStatus !== UNCONFIRMED_STATUS ? userNotWaitingError(username) : undefined,
    ].find(Boolean);
    if (refused) throw new Error(refused);

    const changes = toAttributes(attributes);
    const plan: Array<{ step: UpdateUserStep; isSent: boolean; run: () => Promise<unknown> }> = [
      {
        step: "attributes",
        isSent: changes.length > 0,
        run: () => cognito.updateUserAttributes(userPool, username, changes),
      },
      {
        step: "deleteAttributes",
        isSent: deleteAttributes.length > 0,
        run: async () => {
          for (const name of deleteAttributes)
            await cognito.deleteUserAttribute(userPool, username, name);
        },
      },
      {
        step: "password",
        isSent: password !== undefined,
        run: () =>
          cognito.setUserPassword(userPool, username, {
            password: required(password, "password"),
            permanent,
          }),
      },
      {
        step: "confirm",
        isSent: confirm === true,
        run: () => runOneUserAction(services, userPool, username, "confirm"),
      },
      {
        step: "enabled",
        isSent: enabled !== undefined,
        run: () => runOneUserAction(services, userPool, username, enabled ? "enable" : "disable"),
      },
    ];
    const consoleUrl = context.consoleUrl(cognitoRoutes.user(userPool, user.Username ?? username));
    const done: UpdateUserStep[] = [];

    for (const { step, isSent, run } of plan) {
      if (!isSent) continue;

      try {
        await run();
        done.push(step);
      } catch (error) {
        return { ...ok({ error: errorMessage(error), done }, consoleUrl), isError: true };
      }
    }

    return ok({ username, updated: done }, consoleUrl);
  },
});

const singleUserAction = ({
  name,
  action,
  description,
}: {
  name: string;
  action: UserAction;
  description: string;
}) =>
  defineTool({
    name,
    description,
    inputSchema: z.strictObject({ userPool, username }),
    annotations: DESTROYS,
    handler: async ({ userPool, username }, context) => {
      const { cognito } = context.services;
      await runOneUserAction(context.services, userPool, username, action);
      const user = await cognito.getUser(userPool, username);

      return ok(
        { username },
        context.consoleUrl(cognitoRoutes.user(userPool, user.Username ?? username)),
      );
    },
  });

const resetUserPassword = singleUserAction({
  name: "cognito_reset_user_password",
  action: "resetPassword",
  description: `Resets a user's password: the old one stops working. ${ACTION_COPY.resetPassword.description} ${staticFlociNoteText(RESET_CODE_NOTE)} MCP has no forgot-password step: set a new password with cognito_update_user password.`,
});

const signOutUser = singleUserAction({
  name: "cognito_sign_out_user",
  action: "signOut",
  description: `Signs a user out everywhere. ${ACTION_COPY.signOut.description}`,
});

const deleteUser = defineTool({
  name: "cognito_delete_user",
  description: `Deletes users. ${DELETE_USER_NOTE}`,
  inputSchema: z.strictObject({ userPool, usernames: z.array(username).min(1) }),
  annotations: DESTROYS,
  handler: async ({ userPool, usernames }, context) =>
    bulkResult(
      await context.services.cognito.runUserAction(userPool, { action: "delete", usernames }),
      poolUrl(context, userPool, POOL_TABS.users),
    ),
});

const groupName = createGroupSchema.shape.name.describe("Group name.");

const createGroup = defineTool({
  name: "cognito_create_group",
  description: `Creates a group. precedence is a whole number from ${GROUP_PRECEDENCE_LIMITS.min} to ${GROUP_PRECEDENCE_LIMITS.max}; when a user is in several groups, the lowest decides the role in the tokens. ${GROUP_MEMBERS_DESCRIPTION}`,
  inputSchema: z.strictObject({
    userPool,
    group: groupName,
    description: createGroupSchema.shape.description.default(CREATE_GROUP_DEFAULTS.description),
    precedence: z
      .union([z.number(), z.string()])
      .transform(String)
      .optional()
      .describe("Optional whole number."),
  }),
  annotations: CREATES,
  handler: async ({ userPool, group, description, precedence }, context) => {
    const created = await context.services.cognito.createGroup(
      userPool,
      parseForm(
        createGroupSchema,
        {
          name: group,
          description,
          precedence: precedence ?? CREATE_GROUP_DEFAULTS.precedence,
        },
        { name: "group" },
      ),
    );

    return ok(
      { group: created.GroupName },
      context.consoleUrl(cognitoRoutes.group(userPool, group)),
    );
  },
});

const deleteGroup = defineTool({
  name: "cognito_delete_group",
  description:
    "Deletes groups. Their members stay in the pool and lose the group; a missing group is listed in failures while the others are still deleted.",
  inputSchema: z.strictObject({ userPool, groups: z.array(groupName).min(1) }),
  annotations: DESTROYS,
  handler: async ({ userPool, groups }, context) =>
    bulkResult(
      await context.services.cognito.deleteGroups(userPool, groups),
      poolUrl(context, userPool, POOL_TABS.groups),
    ),
});

const groupMembershipTool = ({
  name,
  isAdd,
  description,
}: {
  name: string;
  isAdd: boolean;
  description: string;
}) =>
  defineTool({
    name,
    description,
    inputSchema: z.strictObject({
      userPool,
      group: groupName,
      usernames: z.array(username).min(1),
    }),
    annotations: isAdd ? UPDATES : DESTROYS,
    handler: async ({ userPool, group, usernames }, context) =>
      bulkResult(
        await context.services.cognito.setMembership(userPool, {
          add: isAdd,
          pairs: usernames.map((username) => ({ username, group })),
        }),
        context.consoleUrl(cognitoRoutes.group(userPool, group)),
      ),
  });

const addGroupMember = groupMembershipTool({
  name: "cognito_add_group_member",
  isAdd: true,
  description: `Adds users to a group. ${GROUP_MEMBERS_DESCRIPTION} A user already in the group is not an error; one that fails is listed in failures while the others are still added.`,
});

const removeGroupMember = groupMembershipTool({
  name: "cognito_remove_group_member",
  isAdd: false,
  description:
    "Removes users from a group. The users stay in the pool; one that fails is listed in failures while the others are still removed.",
});

const urlRows = (urls: string[]) => urls.map((value) => ({ value }));

const clientFields = {
  authFlows: clientSchema.shape.authFlows
    .optional()
    .describe(
      `Auth flows. sign_in_user needs ${USER_PASSWORD_AUTH_FLOW}; a client without it makes sign-in fail. The list replaces the whole set; [] clears it.`,
    ),
  oauthFlows: clientSchema.shape.oauthFlows
    .optional()
    .describe("OAuth flows. Needed before callbackUrls or logoutUrls. [] turns OAuth off."),
  scopes: clientSchema.shape.scopes.optional().describe("OAuth scopes."),
  providers: clientSchema.shape.providers
    .optional()
    .describe("Supported identity providers, such as COGNITO or a provider name."),
  callbackUrls: z.array(z.string()).optional().describe("Callback URLs. [] clears them."),
  logoutUrls: z.array(z.string()).optional().describe("Sign-out URLs. [] clears them."),
};

const clientFormFrom = (
  base: ClientForm,
  {
    callbackUrls,
    logoutUrls,
    ...fields
  }: Partial<Omit<ClientForm, "callbackUrls" | "logoutUrls">> & {
    callbackUrls?: string[];
    logoutUrls?: string[];
  },
) =>
  clientSchema.parse({
    ...base,
    ...sentFields(fields),
    ...(callbackUrls && { callbackUrls: urlRows(callbackUrls) }),
    ...(logoutUrls && { logoutUrls: urlRows(logoutUrls) }),
  });

// Floci saves a client with a provider the pool doesn't have, and drops scopes while OAuth is off
async function checkClient(
  { cognito }: Services,
  poolId: string,
  sent: { scopes?: string[]; providers?: string[] },
  form: ClientForm,
) {
  if (sent.scopes?.length && !form.oauthFlows.length)
    throw new Error("Send oauthFlows to use scopes: OAuth is off for this client.");

  const external = sent.providers?.filter((name) => name !== COGNITO_PROVIDER) ?? [];
  if (!external.length) return;

  const known = new Set((await cognito.listProviders(poolId)).map((item) => item.ProviderName));
  const missing = external.filter((name) => !known.has(name));
  if (missing.length) throw new Error(`The pool has no identity provider ${missing.join(", ")}.`);
}

const clientName = clientSchema.shape.name.describe("Client name.");

const createClient = defineTool({
  name: "cognito_create_client",
  description: `Creates an app client. Send only name for the usual public client. generateSecret: ${CLIENT_SECRET_LOCKED_NOTE} Sign-in with sign_in_user needs authFlows to include ${USER_PASSWORD_AUTH_FLOW}, which a new client has by default.`,
  inputSchema: z.strictObject({
    userPool,
    name: clientName,
    generateSecret: clientSchema.shape.generateSecret.optional(),
    ...clientFields,
  }),
  annotations: CREATES,
  handler: async ({ userPool, ...fields }, context) => {
    const form = clientFormFrom(clientFormOf(), fields);
    await checkClient(context.services, userPool, fields, form);
    const id = await context.services.cognito.createClient(userPool, form);

    return ok({ client: id }, context.consoleUrl(cognitoRoutes.client(userPool, id)));
  },
});

const updateClient = defineTool({
  name: "cognito_update_client",
  description: `Changes an app client; fields you leave out keep their value. A list you send replaces the whole set ([] clears it). Removing ${USER_PASSWORD_AUTH_FLOW} from authFlows makes sign_in_user fail. The client secret setting: ${CLIENT_SECRET_LOCKED_NOTE}`,
  inputSchema: z.strictObject({
    userPool,
    client: nameOf("client").describe("App client ID."),
    name: clientName.optional(),
    generateSecret: clientSchema.shape.generateSecret.optional(),
    ...clientFields,
  }),
  annotations: DESTROYS,
  handler: async ({ userPool, client, generateSecret, ...fields }, context) => {
    if (generateSecret !== undefined) throw new Error(CLIENT_SECRET_CHANGE_ERROR);

    const { cognito } = context.services;
    const current = await cognito.getClient(userPool, client);
    const form = clientFormFrom(clientFormOf(current), fields);
    await checkClient(context.services, userPool, fields, form);
    await cognito.updateClient(userPool, client, form);

    return ok({ client }, context.consoleUrl(cognitoRoutes.client(userPool, client)));
  },
});

const deleteClient = defineTool({
  name: "cognito_delete_client",
  description:
    "Deletes app clients. Apps using them can no longer sign in; a missing client is listed in failures while the others are still deleted.",
  inputSchema: z.strictObject({
    userPool,
    clients: z.array(z.string().trim().min(1)).min(1).describe("App client IDs."),
  }),
  annotations: DESTROYS,
  handler: async ({ userPool, clients }, context) =>
    bulkResult(
      await context.services.cognito.deleteClients(userPool, clients),
      poolUrl(context, userPool, POOL_TABS.clients),
    ),
});

const mappingRows = (mapping: Record<string, string>) =>
  Object.entries(mapping).map(([poolAttribute, idpClaim]) => ({ poolAttribute, idpClaim }));

// Google gives these itself: a value sent for them would be dropped
const FIELDS_OF_PROVIDER = {
  issuer: [PROVIDER_TYPES.OIDC],
  authorizeUrl: [PROVIDER_TYPES.OIDC],
  tokenUrl: [PROVIDER_TYPES.OIDC],
  attributesUrl: [PROVIDER_TYPES.OIDC],
  jwksUri: [PROVIDER_TYPES.OIDC],
  attributesRequestMethod: [PROVIDER_TYPES.OIDC],
};

const putIdentityProvider = defineTool({
  name: "cognito_put_identity_provider",
  description: `Creates or updates an identity provider (Google, OIDC): created is true for a new one. On update, fields you leave out keep their value, but mapping replaces the whole set (pool attribute to IdP claim, for example { "name": "full_name" }). A new provider needs type (default ${PROVIDER_TYPES.OIDC}), clientId and clientSecret, the ones the IdP gave Cognito (not an app client of the pool); OIDC also needs issuer, authorizeUrl, tokenUrl, attributesUrl and jwksUri, and its name has no underscore. A Google provider is always named ${GOOGLE_PROVIDER_NAME} and the result gives the redirectUri to register at Google. The type can't change. Floci calls tokenUrl and attributesUrl from its own container, so a localhost URL there comes back in warnings.`,
  inputSchema: z.strictObject({
    userPool,
    identityProvider: z
      .string()
      .trim()
      .min(1, "Enter an identity provider.")
      .describe("Provider name."),
    type: z.enum(PROVIDER_TYPES).optional(),
    clientId: providerEditSchema.shape.clientId.optional(),
    clientSecret: providerEditSchema.shape.clientSecret.optional(),
    scopes: providerEditSchema.shape.scopes.optional(),
    issuer: providerEditSchema.shape.issuer.optional(),
    authorizeUrl: providerEditSchema.shape.authorizeUrl.optional(),
    tokenUrl: providerEditSchema.shape.tokenUrl.optional(),
    attributesUrl: providerEditSchema.shape.attributesUrl.optional(),
    jwksUri: providerEditSchema.shape.jwksUri.optional(),
    attributesRequestMethod: providerEditSchema.shape.attributesRequestMethod.optional(),
    mapping: z.record(z.string().min(1), z.string()).optional(),
  }),
  annotations: DESTROYS,
  handler: async ({ userPool, identityProvider, type, mapping, ...fields }, context) => {
    const { services } = context;
    const { cognito, flociPublicUrl } = services;
    const providerName = type === PROVIDER_TYPES.Google ? GOOGLE_PROVIDER_NAME : identityProvider;
    const current = await undefinedWhenMissing(
      () => cognito.getProvider(userPool, providerName),
      isCognitoMissing,
    );
    if (current && providerName !== identityProvider)
      throw new Error(
        `The pool already has its one Google provider: send identityProvider ${GOOGLE_PROVIDER_NAME} to change it.`,
      );
    const existing = providerFormOf(current);
    const currentValues = new Map<string, unknown>(Object.entries(existing));
    if (current && type !== undefined && type !== existing.type)
      throw new Error(PROVIDER_TYPE_CHANGE_ERROR);

    refuseUnused("type", FIELDS_OF_PROVIDER, {
      ...Object.fromEntries(
        Object.entries(fields).filter(([field, value]) => value !== currentValues.get(field)),
      ),
      type: type ?? existing.type,
    });

    if (mapping) {
      const pool = await cognito.getUserPool(userPool);
      const refused = Object.keys(mapping)
        .map((name) => mappingAttributeError(pool, name, current?.AttributeMapping ?? {}))
        .find(Boolean);
      if (refused) throw new Error(refused);
    }

    const form = {
      ...existing,
      ...sentFields(fields),
      ...(type && { type }),
      name: providerName,
      ...(mapping && { mapping: mappingRows(mapping) }),
    };
    const isGoogle = form.type === PROVIDER_TYPES.Google;
    const name = isGoogle ? GOOGLE_PROVIDER_NAME : identityProvider;

    if (current)
      await cognito.updateProvider(userPool, parseForm(providerEditSchema, form, PROVIDER_INPUT));
    else await cognito.createProvider(userPool, parseForm(providerSchema, form, PROVIDER_INPUT));

    return ok(
      withoutEmpty({
        created: !current,
        identityProvider: name,
        warnings: Object.entries(form).flatMap(([field, value]) => {
          const warning = typeof value === "string" ? localUrlWarning(field, value) : undefined;
          return warning ? [`${field}: ${warning}`] : [];
        }),
        redirectUri: isGoogle ? googleRedirectUri(flociPublicUrl) : undefined,
      }),
      context.consoleUrl(cognitoRoutes.editProvider(userPool, name)),
    );
  },
});

const deleteIdentityProvider = defineTool({
  name: "cognito_delete_identity_provider",
  description:
    "Deletes identity providers. A missing provider is listed in failures while the others are still deleted.",
  inputSchema: z.strictObject({
    userPool,
    identityProviders: z.array(z.string().trim().min(1)).min(1).describe("Provider names."),
  }),
  annotations: DESTROYS,
  handler: async ({ userPool, identityProviders }, context) =>
    bulkResult(
      await context.services.cognito.deleteProviders(userPool, identityProviders),
      poolUrl(context, userPool, POOL_TABS.providers),
    ),
});

const decodedOf = (token?: string) => (token ? decodeJwt(token) : undefined);

const tokensView = ({ IdToken, AccessToken, RefreshToken }: AuthenticationResultType) => {
  const idToken = decodedOf(IdToken);

  return withoutEmpty({
    idToken: IdToken,
    accessToken: AccessToken,
    refreshToken: RefreshToken,
    expiresAt: epochSecondsToIso(idToken?.payload.exp),
    issuedAt: epochSecondsToIso(idToken?.payload.iat),
    groups: idToken?.payload[GROUPS_CLAIM],
    claims: withoutEmpty({ idToken, accessToken: decodedOf(AccessToken) }),
  });
};

const signInSteps = (
  { session, password, newPassword }: { session?: string; password?: string; newPassword?: string },
  context: z.RefinementCtx,
) => {
  const refuse = (path: string, message: string) =>
    context.addIssue({ code: "custom", path: [path], message });

  if (session) {
    if (password !== undefined) refuse("password", SESSION_WITH_PASSWORD_ERROR);
    if (!newPassword) refuse("newPassword", SIGN_IN_FORM_ERRORS.newPassword);
    return;
  }

  if (newPassword !== undefined) refuse("newPassword", NEW_PASSWORD_WITHOUT_SESSION_ERROR);
  if (!password) refuse("password", SIGN_IN_FORM_ERRORS.password);
};

const signInUser = defineTool({
  name: "cognito_sign_in_user",
  description: `Signs a user in with a password, like the console's Test sign-in, and returns the tokens whole (idToken, accessToken, refreshToken), expiresAt, issuedAt, the user's groups and the decoded claims; the tokens are secrets in your context, which is fine for Floci. The client needs ${USER_PASSWORD_AUTH_FLOW} in authFlows. Call 1: userPool, client, username (the email in a pool that signs in with email) and password. A user created with a temporaryPassword gets { challenge: "${NEW_PASSWORD_CHALLENGE}", session, username } instead: call 2 with the same userPool and client, that username and session, and newPassword (no password). Other challenges are an error, and so is a disabled user.`,
  inputSchema: z
    .strictObject({
      userPool,
      client: z.string().trim().min(1, SIGN_IN_FORM_ERRORS.client).describe("App client ID."),
      username: signInSchema.shape.username.describe(
        "Username; pools that sign in with email accept the email. In call 2, the username the challenge returned.",
      ),
      password: signInSchema.shape.password.optional().describe("Call 1 only."),
      session: z.string().min(1).optional().describe("Call 2 only: the session of the challenge."),
      newPassword: newPasswordSchema.shape.newPassword.optional().describe("Call 2 only."),
    })
    .superRefine(signInSteps),
  annotations: CREATES,
  handler: async ({ userPool, client, username, password, session, newPassword }, context) => {
    const { cognito } = context.services;
    const found = await cognito.getClient(userPool, client);
    const consoleUrl = context.consoleUrl(cognitoRoutes.client(userPool, client));

    if (session)
      return ok(
        tokensView(
          await cognito.respondNewPassword({
            client: found,
            username,
            session,
            newPassword: required(newPassword, "newPassword"),
          }),
        ),
        consoleUrl,
      );

    const result = await cognito.signIn({
      client: found,
      username,
      password: required(password, "password"),
    });

    return ok(
      result.kind === "tokens"
        ? tokensView(result.tokens)
        : { challenge: NEW_PASSWORD_CHALLENGE, session: result.session, username: result.username },
      consoleUrl,
    );
  },
});

export const COGNITO_TOOLS: ToolGroup = {
  id: COGNITO_SERVICE_ID,
  tools: [
    readUserPool,
    readUser,
    readGroup,
    readClient,
    readIdentityProvider,
    createUserPool,
    updateUserPool,
    deleteUserPool,
    createUser,
    updateUser,
    resetUserPassword,
    signOutUser,
    deleteUser,
    createGroup,
    deleteGroup,
    addGroupMember,
    removeGroupMember,
    createClient,
    updateClient,
    deleteClient,
    putIdentityProvider,
    deleteIdentityProvider,
    signInUser,
  ],
};
