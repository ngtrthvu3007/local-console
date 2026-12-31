import type {
  ExplicitAuthFlowsType,
  IdentityProviderTypeType,
  OAuthFlowType,
  UserStatusType,
  UserPoolMfaType,
} from "@aws-sdk/client-cognito-identity-provider";
import type { FlociNote } from "#shared/floci/version.ts";
import type { UserAction } from "./operations/users.ts";
import type {
  CreateGroupForm,
  CreatePoolForm,
  CreateUserForm,
  SetPasswordForm,
} from "./schemas.ts";
export const POOL_NAME_MAX_LENGTH = 128;
export const POOL_NAME_PATTERN = /^[\w\s+=,.@-]+$/u;
export const POOL_NAME_ERROR = `Use 1–${POOL_NAME_MAX_LENGTH} letters, numbers, spaces or + = , . @ -`;
export const DELETION_PROTECTION_ERROR =
  "Deletion protection is active. Deactivate it before deleting the user pool.";
export const LIST_POOLS_PAGE_SIZE = 60;
export const SIGN_IN_WITH = { username: "username", email: "email" } as const;
export const EMAIL_ATTRIBUTE = "email";

export const CREATE_POOL_DEFAULTS: CreatePoolForm = {
  name: "",
  signInWith: SIGN_IN_WITH.username,
  autoVerifyEmail: true,
  customAttributes: [],
  poolId: "",
  clientNamesAsIds: false,
};
export const POOL_ID_MAX_LENGTH = 55;
export const poolIdExample = (region: string) => `${region}_orders`;
// Some JWT libraries refuse an issuer whose pool ID has another shape
export const POOL_ID_PATTERN = /^([a-z]{2}(-[a-z]+)+-\d+_[A-Za-z0-9]+)?$/;
export const POOL_ID_ERROR = `Use the region, _ and letters or numbers, up to ${POOL_ID_MAX_LENGTH} characters.`;
export const poolIdRegionError = (region: string) =>
  `Start with ${region}_, the region this pool is created in, like ${poolIdExample(region)}.`;
export const POOL_ID_NOTE =
  "Keeps the same ID when you create the pool again. A Floci feature that doesn't exist on AWS.";
export const CLIENT_NAMES_AS_IDS_NOTE =
  "A Floci feature that doesn't exist on AWS. Give each client its own name: one with the same name in another pool with this option replaces the first.";
export const OVERRIDE_TAGS = {
  poolId: "floci:override-id",
  clientId: "floci:override-cognito-client-id",
} as const;
export const CLIENT_ID_FROM_NAME = "use-name";
export const DELETE_POOLS_NOTE =
  "Users, groups, app clients and domains of these pools are deleted too.";
// The issuer sentence has inline markup, so the web renders these fragments around its own <code> tags
export const ISSUER_NOTE = {
  beforeClaim:
    "Tokens carry this issuer even when your app reaches Floci at another address. Verify ",
  claim: "iss",
  afterClaim: " against it and fetch keys from the JWKS URL your app can reach.",
} as const;

export const WELL_KNOWN_PATHS = {
  jwks: ".well-known/jwks.json",
  openidConfiguration: ".well-known/openid-configuration",
} as const;

export const COGNITO_DEFAULT_SENDER = "no-reply@verificationemail.com";

export const MFA_LABELS: Record<UserPoolMfaType, string> = {
  OFF: "Off",
  OPTIONAL: "Optional",
  ON: "On",
};

export const DEFAULT_SIGN_IN_LABEL = "Username";
export const SES_IDENTITY_PREFIX = "identity/";

// Floci serves the hosted UI under the /cognito-idp prefix
export const HOSTED_UI_PATHS = {
  authorize: "/cognito-idp/oauth2/authorize",
  token: "/cognito-idp/oauth2/token",
  idpResponse: "/cognito-idp/oauth2/idpresponse",
  all: "/cognito-idp/oauth2/*",
} as const;

export const COGNITO_PROVIDER = "COGNITO";
// The hosted UI only opens with the authorization code flow
export const CODE_FLOW = "code" satisfies OAuthFlowType;

export const HOSTED_UI_BLOCKERS = {
  domain: "Create a domain on the Identity providers tab first.",
  callbackUrl: "Add a callback URL to this client first.",
  codeFlow: "Turn on the authorization code flow for this client first.",
} as const;

export const JWT_PART_COUNT = 3;
export const INVALID_JWT_ERROR = "Token is not a valid JWT";
export const SECRET_HASH_ALGORITHM = { name: "HMAC", hash: "SHA-256" } as const;

export const UNCONFIRMED_STATUS = "UNCONFIRMED";
export const ANY_STATUS = "any";

export const USER_STATUSES: readonly { key: UserStatusType | typeof ANY_STATUS; label: string }[] =
  [
    { key: ANY_STATUS, label: "Any status" },
    { key: "UNCONFIRMED", label: "Unconfirmed" },
    { key: "CONFIRMED", label: "Confirmed" },
    { key: "FORCE_CHANGE_PASSWORD", label: "Force change password" },
    { key: "RESET_REQUIRED", label: "Reset required" },
    { key: "EXTERNAL_PROVIDER", label: "External provider" },
  ];

export const userNotWaitingError = (name: string) => `User ${name} isn't waiting for confirmation.`;
export const DOMAIN_EXISTS_ERROR = "This pool already has a domain. Delete it first.";
export const CUSTOM_ATTRIBUTE_PREFIX = "custom:";
export const CUSTOM_ATTRIBUTE_NAME_MAX_LENGTH = 20;
export const CUSTOM_ATTRIBUTE_NAME_PATTERN = /^[\p{L}\p{M}\p{S}\p{N}\p{P}]+$/u;
export const CUSTOM_ATTRIBUTE_ERRORS = {
  required: "Add at least one attribute.",
  length: `Use 1–${CUSTOM_ATTRIBUTE_NAME_MAX_LENGTH} characters.`,
  whitespace: "Can't contain spaces.",
  prefix: `Leave out the ${CUSTOM_ATTRIBUTE_PREFIX} prefix.`,
  characters: "Use only letters, numbers, symbols and punctuation.",
  duplicate: "This name is already in the list.",
} as const;
export const CUSTOM_ATTRIBUTE_PERMANENT_NOTE =
  "A custom attribute can't be renamed or removed later.";
export const customAttributeExistsError = (names: string[]) =>
  `The pool already has ${names.join(", ")}. Remove ${names.length > 1 ? "them" : "it"} from the list.`;
export const attributeLockedError = (name: string) => `${name} can't be changed.`;
export const attributeRequiredError = (name: string) =>
  `${name} is required by the pool and can't be deleted.`;
export const emailIdentityMissingError = (identity: string) =>
  `${identity} isn't an email identity in SES. Add it in SES first.`;
export const mappingAttributeInvalidError = (name: string) =>
  `${name} can't be mapped: use an attribute of this pool other than sub and identities.`;
export const CONTAINER_CALLED_URL_FIELDS: readonly string[] = ["tokenUrl", "attributesUrl"];
export const attributeMissingError = (name: string) => `${name} isn't an attribute of this pool.`;
export const SUB_ATTRIBUTE = "sub";
export const IDENTITIES_ATTRIBUTE = "identities";
export const LOCKED_ATTRIBUTES = [SUB_ATTRIBUTE, IDENTITIES_ATTRIBUTE] as const;
export const PHONE_ATTRIBUTE = "phone_number";
export const EMAIL_VERIFIED_ATTRIBUTE = "email_verified";
export const OWN_FIELD_ATTRIBUTES: readonly string[] = [
  EMAIL_ATTRIBUTE,
  EMAIL_VERIFIED_ATTRIBUTE,
  PHONE_ATTRIBUTE,
];
export const attributeOwnFieldError = (name: string) =>
  `${name} has its own field. Leave it out of the attributes.`;
export const LIST_USERS_PAGE_SIZE = 60;

export const CREATE_USER_DEFAULTS: CreateUserForm = {
  username: "",
  email: "",
  emailVerified: true,
  phone: "",
  temporaryPassword: "",
  inviteEmail: false,
  inviteSms: false,
  attributes: [],
};
export const SET_PASSWORD_DEFAULTS: SetPasswordForm = { password: "", permanent: true };
export const NO_INVITATION_NOTE = "Leave both unticked to create the user without an invitation.";
export const TEMPORARY_PASSWORD_NOTE = "The user must set a new password at first sign-in.";
export const DELETE_USER_NOTE = "The users and their group memberships are deleted.";

export const RESET_CODE_NOTE: FlociNote = {
  text: "Floci doesn't email a code at this step.",
  fixedIn: "2.7.0",
};

export const ACTION_COPY: Record<
  UserAction,
  { header: string; verb: string; done: string; description: string; note?: FlociNote }
> = {
  confirm: {
    header: "Confirm sign-up",
    verb: "Confirm",
    done: "Confirmed",
    description: "Marks the user as confirmed so they can sign in.",
  },
  enable: {
    header: "Enable",
    verb: "Enable",
    done: "Enabled",
    description: "Lets the user sign in again.",
  },
  disable: {
    header: "Disable",
    verb: "Disable",
    done: "Disabled",
    description: "The user can't sign in until you enable them again.",
  },
  resetPassword: {
    header: "Reset password",
    verb: "Reset",
    done: "Reset password of",
    description:
      "The user is moved to RESET_REQUIRED and must use forgot password; the code arrives in the SES mailbox.",
    note: RESET_CODE_NOTE,
  },
  signOut: {
    header: "Sign out everywhere",
    verb: "Sign out",
    done: "Signed out",
    description: "Revokes the user's refresh and access tokens.",
  },
  delete: {
    header: "Delete",
    verb: "Delete",
    done: "Deleted",
    description: "",
  },
};

export const USER_FORM_ERRORS = {
  username: "Enter a username.",
  email: "Enter an email address.",
  phone: "Use the E.164 format, for example +84901234567.",
  phoneForSms: "Enter a phone number to send the invitation by SMS.",
  temporaryPassword: "Enter a temporary password, or send an invitation.",
  attributeName: "Enter a name.",
} as const;

export const CREATE_GROUP_DEFAULTS: CreateGroupForm = { name: "", description: "", precedence: "" };
export const GROUP_MEMBERS_DESCRIPTION =
  "Members get this group in the cognito:groups claim of their tokens.";

export const GROUP_NAME_MAX_LENGTH = 128;
export const GROUP_DESCRIPTION_MAX_LENGTH = 2048;
export const GROUP_PRECEDENCE_LIMITS = { min: 0, max: 2_147_483_647 } as const;
export const LIST_GROUPS_PAGE_SIZE = 60;

export const AUTH_FLOWS = [
  "ALLOW_USER_PASSWORD_AUTH",
  "ALLOW_USER_SRP_AUTH",
  "ALLOW_REFRESH_TOKEN_AUTH",
  "ALLOW_ADMIN_USER_PASSWORD_AUTH",
  "ALLOW_CUSTOM_AUTH",
] as const;

const DEFAULT_AUTH_FLOW_COUNT = 3;

export const DEFAULT_AUTH_FLOWS: ExplicitAuthFlowsType[] = AUTH_FLOWS.slice(
  0,
  DEFAULT_AUTH_FLOW_COUNT,
);

export const USER_PASSWORD_AUTH_FLOW = "ALLOW_USER_PASSWORD_AUTH";
// No Client credentials option: clients that already use that flow only keep it on edit
export const OAUTH_FLOWS = { code: "Authorization code", implicit: "Implicit" } as const;

export const OAUTH_SCOPES = [
  "openid",
  "email",
  "profile",
  "phone",
  "aws.cognito.signin.user.admin",
] as const;

export const DEFAULT_OAUTH_SCOPES: string[] = ["openid", "email", "profile"];
export const CLIENT_NAME_MAX_LENGTH = 128;
export const LIST_CLIENTS_PAGE_SIZE = 60;

export const CLIENT_FORM_ERRORS = {
  name: "Enter an app client name.",
  nameLength: `Must be at most ${CLIENT_NAME_MAX_LENGTH} characters.`,
  url: "Enter a valid URL, for example https://localhost:3000/callback.",
  callbackRequired: "Add a callback URL to turn on the authorization code or implicit flow.",
  urlsNeedFlow: "Turn on an OAuth flow, or remove the callback and sign-out URLs.",
  clientCredentialsMix:
    "Client credentials can't be combined with the authorization code or implicit flow.",
  scopeRequired: "Choose at least one scope to turn on the authorization code or implicit flow.",
} as const;

export const clientIdTakenError = (name: string) =>
  `This pool already has an app client with the ID ${name}. Use another name, or delete that client first.`;

export const CLIENT_SECRET_MODES = { none: "none", generate: "generate" } as const;
export const CLIENT_SECRET_LOCKED_NOTE = "Can't be changed after the client is created.";

export const SIGN_IN_FORM_ERRORS = {
  client: "Choose an app client.",
  username: USER_FORM_ERRORS.username,
  password: "Enter a password.",
  newPassword: "Enter a new password.",
} as const;

// Email sign-in pools: InitiateAuth returns the internal username (UUID) in this parameter
export const CHALLENGE_USERNAME_PARAMETER = "USER_ID_FOR_SRP";
export const GROUPS_CLAIM = "cognito:groups";
export const GROUPS_SEPARATOR = ", ";
export const NO_TOKENS_ERROR = "Cognito returned no tokens";
export const unsupportedChallengeError = (challenge: string) =>
  `Test sign-in doesn't support the ${challenge} challenge.`;
export const DOMAIN_PREFIX_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export const DOMAIN_PREFIX_ERROR =
  "Use 1–63 lowercase letters, numbers or hyphens, not starting or ending with a hyphen.";

// Type-only SDK imports: poolUpdate.ts imports this file and must run in plain Node
export const PROVIDER_TYPES = { OIDC: "OIDC", Google: "Google" } as const satisfies Record<
  string,
  IdentityProviderTypeType
>;

export const GOOGLE_PROVIDER_NAME = "Google";
// No "_": federated usernames are <Provider>_<id>
export const OIDC_NAME_PATTERN = /^[^_]{1,32}$/;
export const DEFAULT_AUTHORIZE_SCOPES = "openid email profile";
export const ATTRIBUTES_REQUEST_METHOD = "GET";

export const PROVIDER_DETAIL_KEYS = {
  clientId: "client_id",
  clientSecret: "client_secret",
  scopes: "authorize_scopes",
  issuer: "oidc_issuer",
  authorizeUrl: "authorize_url",
  tokenUrl: "token_url",
  attributesUrl: "attributes_url",
  jwksUri: "jwks_uri",
  attributesRequestMethod: "attributes_request_method",
} as const;

export const LIST_PROVIDERS_PAGE_SIZE = 60;

export const PROVIDER_FORM_ERRORS = {
  name: "Use 1–32 characters, without underscores.",
  clientId: "Enter a client ID.",
  clientSecret: "Enter a client secret.",
  scopes: "Enter at least one scope.",
  url: "Enter a valid URL, for example http://host.docker.internal:8080/token.",
  poolAttribute: "Choose a user pool attribute.",
  idpClaim: "Enter an IdP claim.",
} as const;

// -- Triggers --
export const CUSTOM_SENDER_HINT = "Editing custom senders isn't supported here.";
export const FEDERATED_PRE_SIGN_UP_NOTE: FlociNote = {
  text: "Floci doesn't call Pre sign-up for a user's first federated sign-in.",
  fixedIn: "2.8.0",
};
