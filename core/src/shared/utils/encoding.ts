export const utf8ToBase64 = (text: string) => new TextEncoder().encode(text).toBase64();

export const base64ToUtf8 = (base64: string) =>
  new TextDecoder().decode(Uint8Array.fromBase64(base64));
