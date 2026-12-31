import type { IdentityProviderType, UserPoolType } from "@aws-sdk/client-cognito-identity-provider";
import { describe, expect, it } from "vitest";
import {
  CREATE_GROUP_DEFAULTS,
  CREATE_POOL_DEFAULTS,
  CREATE_USER_DEFAULTS,
  attributeOwnFieldError,
  CUSTOM_ATTRIBUTE_ERRORS,
  POOL_ID_ERROR,
  POOL_ID_MAX_LENGTH,
  poolIdRegionError,
  SET_PASSWORD_DEFAULTS,
} from "#services/cognito/constants.ts";
import {
  emailFormOf,
  emailSchema,
  clientFormOf,
  clientSchema,
  toClientFields,
  createGroupSchema,
  createPoolSchema,
  createPoolSchemaIn,
  createUserSchema,
  customAttributesSchema,
  newCustomAttributesSchema,
  newPasswordSchema,
  setPasswordSchema,
  signInSchema,
  toAdminCreateUserInput,
  toCreateGroupInput,
  toCreateUserPoolInput,
  domainSchema,
  providerEditSchema,
  providerFormOf,
  providerSchema,
  toProviderFields,
} from "#services/cognito/schemas.ts";

describe("createPoolSchema", () => {
  it("accepts AWS name characters", () => {
    expect(
      createPoolSchema.safeParse({
        ...CREATE_POOL_DEFAULTS,
        name: "my app+1@x.y",
        signInWith: "email",
        autoVerifyEmail: true,
      }).success,
    ).toBe(true);
  });

  it("rejects empty, too long and other characters", () => {
    for (const name of ["", "a".repeat(129), "my/app", "tên"]) {
      const { error } = createPoolSchema.safeParse({
        ...CREATE_POOL_DEFAULTS,
        name,
        signInWith: "username",
        autoVerifyEmail: false,
      });
      expect(error?.issues.map(({ path }) => path)).toContainEqual(["name"]);
    }
  });
});

describe("customAttributesSchema", () => {
  const errorsOf = (names: string[]) =>
    customAttributesSchema
      .safeParse(names)
      .error?.issues.map(({ path, message }) => [path, message]) ?? [];

  it("accepts an empty list, 20 characters, other casing and trims", () => {
    expect(errorsOf([])).toEqual([]);
    expect(errorsOf(["a".repeat(20), "role", "Role"])).toEqual([]);
    expect(customAttributesSchema.parse([" role "])).toEqual(["role"]);
  });

  it("puts one error on each bad row", () => {
    expect(errorsOf(["ok", "", "a".repeat(21), "a b", "custom:role", " ok"])).toEqual([
      [[1], CUSTOM_ATTRIBUTE_ERRORS.length],
      [[2], CUSTOM_ATTRIBUTE_ERRORS.length],
      [[3], CUSTOM_ATTRIBUTE_ERRORS.whitespace],
      [[4], CUSTOM_ATTRIBUTE_ERRORS.prefix],
      [[5], CUSTOM_ATTRIBUTE_ERRORS.duplicate],
    ]);
  });

  it("rejects hidden characters but keeps letters and symbols", () => {
    expect(errorsOf(["role\u200B"])).toEqual([[[0], CUSTOM_ATTRIBUTE_ERRORS.characters]]);
    expect(errorsOf(["rôle", "a/b"])).toEqual([]);
  });

  it("needs a name when adding to a pool", () => {
    expect(newCustomAttributesSchema.safeParse([]).success).toBe(false);
    expect(newCustomAttributesSchema.safeParse(["role"]).success).toBe(true);
  });

  it("is the create form's field", () => {
    const form = { ...CREATE_POOL_DEFAULTS, name: "p", customAttributes: ["a b"] };
    expect(createPoolSchema.safeParse(form).error?.issues[0].path).toEqual(["customAttributes", 0]);
  });
});

describe("toCreateUserPoolInput", () => {
  it("sends mutable String attributes", () => {
    const input = toCreateUserPoolInput({
      ...CREATE_POOL_DEFAULTS,
      name: "p",
      customAttributes: [" role ", "email"],
    });
    expect(input.Schema).toEqual([
      { Name: "custom:role", AttributeDataType: "String", Mutable: true },
      { Name: "custom:email", AttributeDataType: "String", Mutable: true },
    ]);
  });

  it("maps email sign-in and auto-verify", () => {
    expect(
      toCreateUserPoolInput({
        ...CREATE_POOL_DEFAULTS,
        name: "p",
        signInWith: "email",
        autoVerifyEmail: true,
      }),
    ).toEqual({
      PoolName: "p",
      UsernameAttributes: ["email"],
      AutoVerifiedAttributes: ["email"],
    });

    expect(
      toCreateUserPoolInput({
        ...CREATE_POOL_DEFAULTS,
        name: "p",
        signInWith: "username",
        autoVerifyEmail: false,
      }),
    ).toEqual({ PoolName: "p" });
  });
});

describe("fixed IDs", () => {
  const FIXED_POOL_ID = "us-east-1_orders";
  const formWith = (poolId: string) => ({ ...CREATE_POOL_DEFAULTS, name: "p", poolId });

  it("accepts no pool ID or a region with letters and numbers", () => {
    for (const poolId of ["", FIXED_POOL_ID, "us-gov-west-1_Ab12", ` ${FIXED_POOL_ID} `])
      expect(createPoolSchema.safeParse(formWith(poolId)).success).toBe(true);
  });

  it("rejects a pool ID that JWT libraries may refuse", () => {
    for (const poolId of [
      "orders",
      "us-east-1_",
      "us-east-1_my-app",
      "useast1_orders",
      `us-east-1_${"a".repeat(POOL_ID_MAX_LENGTH)}`,
    ])
      expect(createPoolSchema.safeParse(formWith(poolId)).error?.issues[0]).toMatchObject({
        path: ["poolId"],
        message: POOL_ID_ERROR,
      });
  });

  it("accepts only a pool ID of the region the pool is created in", () => {
    const schema = createPoolSchemaIn("ap-southeast-1");
    for (const poolId of ["", " ap-southeast-1_orders "])
      expect(schema.safeParse(formWith(poolId)).success).toBe(true);
    expect(schema.safeParse(formWith(FIXED_POOL_ID)).error?.issues).toMatchObject([
      { path: ["poolId"], message: poolIdRegionError("ap-southeast-1") },
    ]);
  });

  it("sends each one as a Floci tag, only when chosen", () => {
    expect(toCreateUserPoolInput(formWith("")).UserPoolTags).toBeUndefined();
    expect(toCreateUserPoolInput(formWith(FIXED_POOL_ID)).UserPoolTags).toEqual({
      "floci:override-id": FIXED_POOL_ID,
    });
    expect(toCreateUserPoolInput({ ...formWith(""), clientNamesAsIds: true }).UserPoolTags).toEqual(
      { "floci:override-cognito-client-id": "use-name" },
    );
  });
});

describe("createUserSchema", () => {
  const base = {
    username: "",
    email: "",
    emailVerified: true,
    phone: "",
    temporaryPassword: "",
    inviteEmail: false,
    inviteSms: false,
    attributes: [],
  };
  const EMAIL_POOL: UserPoolType = { UsernameAttributes: ["email"] };

  it("requires the right fields by pool type and invitation", () => {
    // Missing username
    expect(createUserSchema().safeParse({ ...base, temporaryPassword: "Passw0rd!" }).success).toBe(
      false,
    );

    // Missing email
    expect(
      createUserSchema(EMAIL_POOL).safeParse({ ...base, temporaryPassword: "Passw0rd!" }).success,
    ).toBe(false);

    // No invite, no password
    expect(
      createUserSchema(EMAIL_POOL).safeParse({ ...base, email: "an@example.com" }).success,
    ).toBe(false);

    // SMS without a phone
    expect(
      createUserSchema(EMAIL_POOL).safeParse({ ...base, email: "an@example.com", inviteSms: true })
        .success,
    ).toBe(false);

    // Phone not in E.164 format
    expect(
      createUserSchema(EMAIL_POOL).safeParse({
        ...base,
        email: "an@example.com",
        phone: "0901",
        inviteEmail: true,
      }).success,
    ).toBe(false);

    expect(
      createUserSchema(EMAIL_POOL).safeParse({
        ...base,
        email: "an@example.com",
        inviteEmail: true,
      }).success,
    ).toBe(true);
  });

  it("takes only attributes of the pool that have no field of their own, each once", () => {
    const pool = { SchemaAttributes: [{ Name: "given_name" }, { Name: "custom:role" }] };
    const issuesOf = (...keys: string[]) =>
      createUserSchema(pool)
        .safeParse({
          ...base,
          username: "an",
          temporaryPassword: "Passw0rd!",
          attributes: keys.map((key) => ({ key, value: "x" })),
        })
        .error?.issues.map(({ path, message }) => [path, message]) ?? [];

    expect(issuesOf("given_name", "custom:role")).toEqual([]);
    for (const name of ["email", "email_verified", "phone_number"])
      expect(issuesOf(name)).toEqual([[["attributes", 0, "key"], attributeOwnFieldError(name)]]);
    expect(issuesOf("sub")).toEqual([[["attributes", 0, "key"], "sub can't be changed."]]);
    expect(issuesOf("nope")).toEqual([
      [["attributes", 0, "key"], "nope isn't an attribute of this pool."],
    ]);
    expect(issuesOf(" ")).toEqual([[["attributes", 0, "key"], "Enter a name."]]);
    expect(issuesOf("given_name", "given_name")).toEqual([
      [["attributes", 1, "key"], "This name is already in the list."],
    ]);
  });

  it("maps to AdminCreateUser", () => {
    expect(
      toAdminCreateUserInput(
        "p",
        { ...base, email: "an@example.com", temporaryPassword: "Passw0rd!" },
        true,
      ),
    ).toEqual({
      UserPoolId: "p",
      Username: "an@example.com",
      TemporaryPassword: "Passw0rd!",
      MessageAction: "SUPPRESS",
      UserAttributes: [
        { Name: "email", Value: "an@example.com" },
        { Name: "email_verified", Value: "true" },
      ],
    });

    expect(
      toAdminCreateUserInput(
        "p",
        {
          ...base,
          username: "an",
          phone: "+84901234567",
          inviteSms: true,
          attributes: [{ key: "custom:role", value: "admin" }],
        },
        false,
      ),
    ).toMatchObject({
      Username: "an",
      DesiredDeliveryMediums: ["SMS"],
      UserAttributes: [
        { Name: "phone_number", Value: "+84901234567" },
        { Name: "custom:role", Value: "admin" },
      ],
    });
  });
});

describe("createGroupSchema", () => {
  const base = { name: "admin", description: "", precedence: "" };

  it("accepts a name with optional description and precedence", () => {
    expect(createGroupSchema.safeParse(base).success).toBe(true);
    expect(createGroupSchema.safeParse({ ...base, precedence: "0" }).success).toBe(true);
  });

  it("rejects bad name, description and precedence", () => {
    expect(createGroupSchema.safeParse({ ...base, name: "" }).success).toBe(false);
    expect(createGroupSchema.safeParse({ ...base, name: "a".repeat(129) }).success).toBe(false);

    expect(createGroupSchema.safeParse({ ...base, description: "a".repeat(2049) }).success).toBe(
      false,
    );

    expect(createGroupSchema.safeParse({ ...base, precedence: "-1" }).success).toBe(false);
    expect(createGroupSchema.safeParse({ ...base, precedence: "1.5" }).success).toBe(false);
  });

  it("maps to CreateGroup without empty fields", () => {
    expect(toCreateGroupInput("p", { name: "admin", description: "", precedence: "10" })).toEqual({
      UserPoolId: "p",
      GroupName: "admin",
      Precedence: 10,
    });
  });
});

describe("clientSchema", () => {
  const form = { ...clientFormOf(), name: "web" };

  it("accepts the default form once it has a name", () => {
    expect(clientSchema.safeParse(form).success).toBe(true);
  });

  it("rejects the code flow without a callback URL", () => {
    expect(
      clientSchema.safeParse({ ...form, oauthFlows: ["code"], callbackUrls: [] }).success,
    ).toBe(false);
  });

  it("rejects a callback URL with no OAuth flow", () => {
    expect(
      clientSchema.safeParse({ ...form, callbackUrls: [{ value: "https://a.test/cb" }] }).success,
    ).toBe(false);
  });

  it("rejects a sign-out URL with no OAuth flow", () => {
    expect(
      clientSchema.safeParse({ ...form, logoutUrls: [{ value: "https://a.test/out" }] }).success,
    ).toBe(false);
  });

  it("accepts no flow and no URLs, and an m2m form without URLs", () => {
    expect(clientSchema.safeParse(form).success).toBe(true);

    expect(
      clientSchema.safeParse({ ...form, oauthFlows: ["client_credentials"], scopes: ["api/read"] })
        .success,
    ).toBe(true);
  });

  it("rejects client_credentials mixed with code, on oauthFlows", () => {
    const result = clientSchema.safeParse({
      ...form,
      oauthFlows: ["client_credentials", "code"],
      callbackUrls: [{ value: "https://a.test/cb" }],
    });

    expect(result.success ? [] : result.error.issues.map((issue) => issue.path[0])).toContain(
      "oauthFlows",
    );
  });

  it("rejects a URL that is not a URL", () => {
    expect(
      clientSchema.safeParse({ ...form, callbackUrls: [{ value: "not a url" }] }).success,
    ).toBe(false);
  });
});

describe("clientFormOf", () => {
  it("defaults to 3 auth flows, 3 scopes, COGNITO and no secret", () => {
    expect(clientFormOf()).toMatchObject({
      authFlows: ["ALLOW_USER_PASSWORD_AUTH", "ALLOW_USER_SRP_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"],
      scopes: ["openid", "email", "profile"],
      providers: ["COGNITO"],
      generateSecret: false,
    });
  });
});

describe("toClientFields", () => {
  it("turns OAuth off and drops flows and scopes without a flow", () => {
    const fields = toClientFields({ ...clientFormOf(), name: "web" });
    expect(fields.AllowedOAuthFlowsUserPoolClient).toBe(false);
    expect(fields).not.toHaveProperty("AllowedOAuthScopes");
    expect(fields).not.toHaveProperty("AllowedOAuthFlows");
  });

  it("turns OAuth on with the code flow", () => {
    const fields = toClientFields({ ...clientFormOf(), name: "web", oauthFlows: ["code"] });

    expect(fields).toMatchObject({
      AllowedOAuthFlowsUserPoolClient: true,
      AllowedOAuthFlows: ["code"],
    });
  });

  it("keeps client_credentials and its scopes through an edit", () => {
    const edited = clientFormOf({
      ClientName: "m2m",
      AllowedOAuthFlows: ["client_credentials"],
      AllowedOAuthScopes: ["api/read"],
      AllowedOAuthFlowsUserPoolClient: true,
    });

    expect(toClientFields(edited)).toMatchObject({
      AllowedOAuthFlows: ["client_credentials"],
      AllowedOAuthScopes: ["api/read"],
    });

    expect(clientSchema.safeParse(edited).success).toBe(true);
  });
});

describe("signInSchema", () => {
  it("rejects an empty client, username or password", () => {
    const filled = { clientId: "6f1n0abc", username: "an@example.com", password: "Passw0rd!" };
    expect(signInSchema.safeParse(filled).success).toBe(true);
    for (const field of ["clientId", "username", "password"])
      expect(signInSchema.safeParse({ ...filled, [field]: "" }).success).toBe(false);
  });
});

describe("newPasswordSchema", () => {
  it("rejects an empty new password", () => {
    expect(newPasswordSchema.safeParse({ newPassword: "" }).success).toBe(false);
    expect(newPasswordSchema.safeParse({ newPassword: "NewPassw0rd!" }).success).toBe(true);
  });
});

describe("emailSchema", () => {
  it("rejects SES without identity and bad reply-to", () => {
    expect(
      emailSchema.safeParse({ source: "ses", identity: "", from: "", replyTo: "" }).success,
    ).toBe(false);

    expect(
      emailSchema.safeParse({ source: "ses", identity: "a@b.c", from: "", replyTo: "x" }).success,
    ).toBe(false);

    expect(
      emailSchema.safeParse({ source: "ses", identity: "a@b.c", from: "", replyTo: "" }).success,
    ).toBe(true);

    expect(emailSchema.safeParse({ source: "cognito" }).success).toBe(true);
  });
});

describe("emailFormOf", () => {
  it("lets a Cognito default pool switch to SES with only an identity", () => {
    expect(
      emailSchema.safeParse({ ...emailFormOf(undefined), source: "ses", identity: "a@b.c" })
        .success,
    ).toBe(true);
  });

  it("reads identity, From and Reply-to of an SES config", () => {
    expect(
      emailFormOf({
        EmailSendingAccount: "DEVELOPER",
        SourceArn: "arn:aws:ses:r:0:identity/a@b.c",
        From: "A <a@b.c>",
        ReplyToEmailAddress: "r@b.c",
      }),
    ).toEqual({ source: "ses", identity: "a@b.c", from: "A <a@b.c>", replyTo: "r@b.c" });
  });
});

describe("domainSchema", () => {
  it("accepts a lowercase prefix with hyphens inside", () => {
    expect(domainSchema.safeParse({ prefix: "my-app-local" }).success).toBe(true);
  });

  it("rejects uppercase, edge hyphens and more than 63 characters", () => {
    for (const prefix of ["My-App", "-a", "a-", "a".repeat(64)])
      expect(domainSchema.safeParse({ prefix }).success).toBe(false);
  });
});

describe("providerSchema", () => {
  const oidc = {
    ...providerFormOf(),
    name: "Keycloak",
    clientId: "local-console",
    clientSecret: "s3cret-value",
    issuer: "http://host.docker.internal:8080/realms/dev",
    authorizeUrl: "http://localhost:8080/realms/dev/auth",
    tokenUrl: "http://host.docker.internal:8080/realms/dev/token",
    attributesUrl: "http://host.docker.internal:8080/realms/dev/userinfo",
    jwksUri: "http://host.docker.internal:8080/realms/dev/certs",
  };

  it("accepts a complete OIDC provider", () => {
    expect(providerSchema.safeParse(oidc).success).toBe(true);
  });

  it("rejects an OIDC name with an underscore or longer than 32 characters", () => {
    for (const name of ["my_idp", "a".repeat(33)])
      expect(providerSchema.safeParse({ ...oidc, name }).success).toBe(false);
  });

  it("rejects an OIDC provider without a token URL", () => {
    expect(providerSchema.safeParse({ ...oidc, tokenUrl: "" }).success).toBe(false);
  });

  it("edit schema accepts an existing name with an underscore but still checks URLs", () => {
    expect(providerEditSchema.safeParse({ ...oidc, name: "my_idp" }).success).toBe(true);
    expect(providerEditSchema.safeParse({ ...oidc, tokenUrl: "" }).success).toBe(false);
  });

  it("accepts Google without a name, issuer or URLs", () => {
    const google = {
      ...providerFormOf(),
      type: "Google",
      clientId: "123.apps.googleusercontent.com",
      clientSecret: "GOCSPX-abc",
    };

    expect(providerSchema.safeParse(google).success).toBe(true);
  });
});

describe("toProviderFields", () => {
  it("maps OIDC with every detail key, GET userinfo and the default email mapping", () => {
    const fields = toProviderFields({
      ...providerFormOf(),
      name: "Keycloak",
      clientId: "local-console",
      clientSecret: "s3cret-value",
      issuer: "http://host.docker.internal:8080",
      authorizeUrl: "http://localhost:8080/authorize",
      tokenUrl: "http://host.docker.internal:8080/token",
      attributesUrl: "http://host.docker.internal:8080/userinfo",
      jwksUri: "http://host.docker.internal:8080/jwks",
    });

    expect(fields).toEqual({
      ProviderName: "Keycloak",
      ProviderType: "OIDC",
      ProviderDetails: {
        client_id: "local-console",
        client_secret: "s3cret-value",
        authorize_scopes: "openid email profile",
        oidc_issuer: "http://host.docker.internal:8080",
        authorize_url: "http://localhost:8080/authorize",
        token_url: "http://host.docker.internal:8080/token",
        attributes_url: "http://host.docker.internal:8080/userinfo",
        jwks_uri: "http://host.docker.internal:8080/jwks",
        attributes_request_method: "GET",
      },
      AttributeMapping: { email: "email" },
    });
  });

  it('names Google "Google" with only 3 detail keys', () => {
    const fields = toProviderFields({
      ...providerFormOf(),
      type: "Google",
      name: "ignored",
      clientId: "g-id",
      clientSecret: "g-secret",
    });

    expect(fields.ProviderName).toBe("Google");

    expect(fields.ProviderDetails).toEqual({
      client_id: "g-id",
      client_secret: "g-secret",
      authorize_scopes: "openid email profile",
    });
  });
});

describe("providerFormOf", () => {
  it("lets a new form switch to Google with only a client ID and secret", () => {
    expect(
      providerSchema.safeParse({
        ...providerFormOf(undefined),
        type: "Google",
        clientId: "g-id",
        clientSecret: "g-secret",
      }).success,
    ).toBe(true);
  });

  it("reads an existing provider back, secret included", () => {
    const form = providerFormOf({
      ProviderName: "Keycloak",
      ProviderType: "OIDC",
      ProviderDetails: {
        client_id: "c",
        client_secret: "s",
        authorize_scopes: "openid",
        oidc_issuer: "http://i",
        authorize_url: "http://a",
        token_url: "http://t",
        attributes_url: "http://u",
        jwks_uri: "http://j",
      },
      AttributeMapping: { email: "mail", name: "name" },
    });

    expect(form).toEqual({
      type: "OIDC",
      name: "Keycloak",
      clientId: "c",
      clientSecret: "s",
      scopes: "openid",
      issuer: "http://i",
      authorizeUrl: "http://a",
      tokenUrl: "http://t",
      attributesUrl: "http://u",
      jwksUri: "http://j",
      attributesRequestMethod: "GET",
      mapping: [
        { poolAttribute: "email", idpClaim: "mail" },
        { poolAttribute: "name", idpClaim: "name" },
      ],
    });
  });

  it("keeps the attributes request method through edit", () => {
    const provider: IdentityProviderType = {
      ProviderName: "Keycloak",
      ProviderType: "OIDC",
      ProviderDetails: {
        client_id: "c",
        client_secret: "s",
        authorize_scopes: "openid",
        oidc_issuer: "http://i",
        authorize_url: "http://a",
        token_url: "http://t",
        attributes_url: "http://u",
        jwks_uri: "http://j",
        attributes_request_method: "POST",
      },
    };

    expect(
      toProviderFields(providerFormOf(provider)).ProviderDetails.attributes_request_method,
    ).toBe("POST");
  });
});

describe("form defaults", () => {
  it("each default parses once its required fields are filled", () => {
    expect(createPoolSchema.safeParse({ ...CREATE_POOL_DEFAULTS, name: "pool" }).success).toBe(
      true,
    );
    expect(
      createUserSchema().safeParse({
        ...CREATE_USER_DEFAULTS,
        username: "ann",
        email: "ann@example.com",
        temporaryPassword: "Passw0rd!",
      }).success,
    ).toBe(true);
    expect(createGroupSchema.safeParse({ ...CREATE_GROUP_DEFAULTS, name: "admins" }).success).toBe(
      true,
    );
    expect(
      setPasswordSchema.safeParse({ ...SET_PASSWORD_DEFAULTS, password: "Passw0rd!" }).success,
    ).toBe(true);
    expect(CREATE_USER_DEFAULTS.emailVerified).toBe(true);
    expect(SET_PASSWORD_DEFAULTS.permanent).toBe(true);
  });
});
