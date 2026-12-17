import type { UserPoolType } from "@aws-sdk/client-cognito-identity-provider";
import { LOCAL_URL_WARNING, isLocalUrl } from "#services/sns/constants.ts";
import {
  CONTAINER_CALLED_URL_FIELDS,
  HOSTED_UI_PATHS,
  LOCKED_ATTRIBUTES,
  mappingAttributeInvalidError,
} from "./constants.ts";

export const isMappableAttribute = (name: string): boolean =>
  !LOCKED_ATTRIBUTES.some((locked) => locked === name);

export function mappingAttributeError(
  pool: UserPoolType,
  name: string,
  current: Record<string, string>,
): string | undefined {
  const allowed =
    Object.hasOwn(current, name) ||
    (isMappableAttribute(name) &&
      Boolean(pool.SchemaAttributes?.some((attribute) => attribute.Name === name)));
  return allowed ? undefined : mappingAttributeInvalidError(name);
}

export const localUrlWarning = (field: string, url: string): string | undefined =>
  CONTAINER_CALLED_URL_FIELDS.includes(field) && isLocalUrl(url) ? LOCAL_URL_WARNING : undefined;

export const googleRedirectUri = (baseUrl: string): string =>
  `${baseUrl}${HOSTED_UI_PATHS.idpResponse}`;
