import {
  ChallengeNameType,
  type AuthenticationResultType,
  type InitiateAuthResponse,
} from "@aws-sdk/client-cognito-identity-provider";
import { MILLISECONDS_PER_SECOND } from "#shared/constants.ts";
import { fetchJson } from "#shared/http/fetchJson.ts";
import {
  CHALLENGE_USERNAME_PARAMETER,
  CODE_FLOW,
  HOSTED_UI_BLOCKERS,
  HOSTED_UI_PATHS,
  INVALID_JWT_ERROR,
  JWT_PART_COUNT,
  NO_TOKENS_ERROR,
  SECRET_HASH_ALGORITHM,
  WELL_KNOWN_PATHS,
  unsupportedChallengeError,
} from "./constants.ts";

export const wellKnownUrl = (baseUrl: string, poolId: string, path: string) =>
  `${baseUrl}/${poolId}/${path}`;

/** Floci signs tokens with its FLOCI_HOSTNAME host, which can differ from the address the console calls. */
export const poolIssuer = async (baseUrl: string, poolId: string) =>
  (
    await fetchJson<{ issuer: string }>(
      wellKnownUrl(baseUrl, poolId, WELL_KNOWN_PATHS.openidConfiguration),
    )
  ).issuer;

type JwtPayload = Record<string, unknown> & {
  exp?: number;
  iat?: number;
  "cognito:groups"?: string[];
};

// Claims with non-ASCII characters need TextDecoder
const decodeJwtPart = (part: string) =>
  JSON.parse(new TextDecoder().decode(Uint8Array.fromBase64(part, { alphabet: "base64url" })));

// Claims are only read for display; the service receiving the token verifies the signature
export function decodeJwt(token: string): { header: Record<string, unknown>; payload: JwtPayload } {
  const parts = token.split(".");
  if (parts.length !== JWT_PART_COUNT) throw new Error(INVALID_JWT_ERROR);
  const [header, payload] = parts;
  return { header: decodeJwtPart(header), payload: decodeJwtPart(payload) };
}

// Clients with a secret need SECRET_HASH on every auth call; WebCrypto so it runs in the browser
export async function secretHash(
  clientSecret: string,
  username: string,
  clientId: string,
): Promise<string> {
  const encoder = new TextEncoder();

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(clientSecret),
    SECRET_HASH_ALGORITHM,
    false,
    ["sign"],
  );

  const signature = await crypto.subtle.sign(
    SECRET_HASH_ALGORITHM.name,
    key,
    encoder.encode(username + clientId),
  );

  return new Uint8Array(signature).toBase64();
}

export const isExpired = (exp: number, nowMs: number) => exp * MILLISECONDS_PER_SECOND <= nowMs;

export function hostedUiUrl(input: {
  baseUrl: string;
  clientId: string;
  redirectUri: string;
  scopes: string[];
  state: string;
  identityProvider?: string;
}): string {
  const params = new URLSearchParams({
    client_id: input.clientId,
    response_type: CODE_FLOW,
    redirect_uri: input.redirectUri,
    scope: input.scopes.join(" "),
    state: input.state,
  });

  // With identity_provider, Floci redirects straight to the IdP, skipping the Cognito form
  if (input.identityProvider) params.set("identity_provider", input.identityProvider);
  return `${input.baseUrl}${HOSTED_UI_PATHS.authorize}?${params}`;
}

export function hostedUiBlocker(input: {
  hasDomain: boolean;
  callbackUrls: string[];
  oauthFlows: string[];
}): string | undefined {
  if (!input.hasDomain) return HOSTED_UI_BLOCKERS.domain;
  if (input.callbackUrls.length === 0) return HOSTED_UI_BLOCKERS.callbackUrl;
  if (!input.oauthFlows.includes(CODE_FLOW)) return HOSTED_UI_BLOCKERS.codeFlow;
  return undefined;
}

export const NEW_PASSWORD_CHALLENGE = ChallengeNameType.NEW_PASSWORD_REQUIRED;

export type SignInResult =
  | { kind: "tokens"; tokens: AuthenticationResultType }
  | { kind: "newPassword"; session: string; username: string };

export function toSignInResult(output: InitiateAuthResponse, typedUsername: string): SignInResult {
  if (output.AuthenticationResult) return { kind: "tokens", tokens: output.AuthenticationResult };
  if (!output.ChallengeName) throw new Error(NO_TOKENS_ERROR);
  if (output.ChallengeName !== NEW_PASSWORD_CHALLENGE || !output.Session)
    throw new Error(unsupportedChallengeError(output.ChallengeName));

  return {
    kind: "newPassword",
    session: output.Session,
    // Floci / AWS need the internal username: a UUID for email pools; sub on username pools gives "Invalid session"
    username: output.ChallengeParameters?.[CHALLENGE_USERNAME_PARAMETER] ?? typedUsername,
  };
}
