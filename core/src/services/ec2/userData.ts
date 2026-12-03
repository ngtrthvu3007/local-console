import { base64ToUtf8, utf8ToBase64 } from "#shared/utils/encoding.ts";

export const encodeUserData = utf8ToBase64;

export const decodeUserData = base64ToUtf8;
