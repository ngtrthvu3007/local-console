import { containsText } from "@localconsole/core/shared";
import { ANY_KEY_STATE } from "./constants.ts";
import type { KeyRow } from "./hooks/useKeys.ts";

/** State is filtered here, not beforehand: Cloudscape shows noMatch, not empty, only while the source list has rows. */
export const matchesKey = (row: KeyRow, text: string, state: string) =>
  (state === ANY_KEY_STATE || row.meta.KeyState === state) &&
  containsText([row.meta.KeyId ?? "", ...row.aliases], text);
