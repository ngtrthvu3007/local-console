const strictUtf8Decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

/** Text only when the bytes are valid UTF-8, byte for byte: binary data gives undefined instead of turning into �, and a BOM is kept. */
export function strictUtf8(bytes: Uint8Array): string | undefined {
  try {
    return strictUtf8Decoder.decode(bytes);
  } catch {
    return undefined;
  }
}

export const utf8ToBase64 = (text: string) => new TextEncoder().encode(text).toBase64();

export const base64ToUtf8 = (base64: string) =>
  new TextDecoder().decode(Uint8Array.fromBase64(base64));
