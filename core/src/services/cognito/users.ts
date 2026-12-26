import type {
  AttributeType,
  UserPoolType,
  UserType,
} from "@aws-sdk/client-cognito-identity-provider";
import { containsText } from "#shared/utils/format.ts";
import {
  ANY_STATUS,
  CUSTOM_ATTRIBUTE_PREFIX,
  EMAIL_ATTRIBUTE,
  LOCKED_ATTRIBUTES,
  attributeLockedError,
  attributeMissingError,
  attributeRequiredError,
  customAttributeExistsError,
} from "./constants.ts";

export const attributeValue = (attributes: readonly AttributeType[] | undefined, name: string) =>
  attributes?.find((attribute) => attribute.Name === name)?.Value;

export const matchesUser = (user: UserType, text: string, status: string) =>
  (status === ANY_STATUS || user.UserStatus === status) &&
  containsText([user.Username, attributeValue(user.Attributes, EMAIL_ATTRIBUTE)], text);

export const signsInWithEmail = (pool: UserPoolType) =>
  Boolean(pool.UsernameAttributes?.includes(EMAIL_ATTRIBUTE));

export function attributeChangeError(pool: UserPoolType, name: string, kind: "update" | "delete") {
  if ((LOCKED_ATTRIBUTES as readonly string[]).includes(name)) return attributeLockedError(name);
  const schema = pool.SchemaAttributes?.find((item) => item.Name === name);
  if (kind === "delete") return schema?.Required ? attributeRequiredError(name) : undefined;
  return schema || name.startsWith(CUSTOM_ATTRIBUTE_PREFIX)
    ? undefined
    : attributeMissingError(name);
}

export const customAttributesOf = (pool: UserPoolType) =>
  pool.SchemaAttributes?.filter((item) => item.Name?.startsWith(CUSTOM_ATTRIBUTE_PREFIX)) ?? [];

export function customAttributeTakenError(pool: UserPoolType, names: readonly string[]) {
  const existing = new Set(customAttributesOf(pool).map((item) => item.Name));
  const taken = names
    .map((name) => CUSTOM_ATTRIBUTE_PREFIX + name.trim())
    .filter((name) => existing.has(name));
  return taken.length ? customAttributeExistsError(taken) : undefined;
}
