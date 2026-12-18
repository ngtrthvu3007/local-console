import type { CollectionValue } from "@server/routes/redis/contract.ts";
import { BINARY_ELEMENT_NOTE } from "@localconsole/core/elasticache";
import type { ElementTarget } from "./components/ElementModal.tsx";

const BINARY_ID_PREFIX = "binary-";

export interface Row extends ElementTarget {
  id: string;
  primary: string;
  secondary?: string;
  binary?: true;
}

const BINARY_ROW_REASON = `${BINARY_ELEMENT_NOTE}: it isn't text, so it can't be changed here.`;

export const binarySelectionReason = (rows: Pick<Row, "binary">[]) =>
  rows.some((row) => row.binary) ? BINARY_ROW_REASON : undefined;

/** Binary rows get their position as id: their decoded text can repeat. */
export function rowsOf(value: CollectionValue): Row[] {
  const shown = (text: string, binary?: true) => (binary ? BINARY_ELEMENT_NOTE : text);

  switch (value.kind) {
    case "hash":
      return value.items.map(({ binaryField, binaryValue, ...entry }, position) => ({
        id: binaryField ? `${BINARY_ID_PREFIX}${position}` : entry.field,
        primary: shown(entry.field, binaryField),
        secondary: shown(entry.value, binaryValue),
        ...((binaryField || binaryValue) && { binary: true as const }),
        ...entry,
      }));
    case "list":
      return value.items.map(({ binary, ...element }) => ({
        id: String(element.index),
        primary: shown(element.value, binary),
        secondary: String(element.index),
        ...(binary && { binary }),
        ...element,
      }));
    case "set":
      return value.items.map(({ member, binary }, position) => ({
        id: binary ? `${BINARY_ID_PREFIX}${position}` : member,
        primary: shown(member, binary),
        member,
        ...(binary && { binary }),
      }));
    case "zset":
      return value.items.map(({ binary, ...entry }, position) => ({
        id: binary ? `${BINARY_ID_PREFIX}${position}` : entry.member,
        primary: shown(entry.member, binary),
        secondary: entry.score,
        ...(binary && { binary }),
        ...entry,
      }));
  }
}
