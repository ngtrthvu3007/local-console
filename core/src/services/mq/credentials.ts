import { utf8ToBase64 } from "#shared/utils/encoding.ts";

const BASIC_PREFIX = "Basic ";

export const basicAuthorization = (username: string, password: string) =>
  `${BASIC_PREFIX}${utf8ToBase64(`${username}:${password}`)}`;
