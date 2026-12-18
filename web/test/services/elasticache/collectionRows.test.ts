import { describe, expect, it } from "vitest";
import type { KeyValue } from "@server/routes/redis/contract.ts";
import { BINARY_ELEMENT_NOTE } from "@localconsole/core/elasticache";
import { binarySelectionReason, rowsOf } from "../../../src/services/elasticache/collectionRows.ts";

const base = { name: "k", type: "set", ttl: null, length: 2, cursor: null };
const BINARY = "\uFFFD";

describe("rowsOf", () => {
  it("shows the note instead of a binary member and marks the row", () => {
    const rows = rowsOf({
      ...base,
      kind: "set",
      items: [{ member: "a" }, { member: BINARY, binary: true }],
    } as KeyValue & { kind: "set" });

    expect(rows.map((row) => [row.primary, row.binary])).toEqual([
      ["a", undefined],
      [BINARY_ELEMENT_NOTE, true],
    ]);
  });

  it("hash: the note replaces only the binary side", () => {
    const [byValue, byField] = rowsOf({
      ...base,
      kind: "hash",
      items: [
        { field: "f", value: BINARY, binaryValue: true },
        { field: BINARY, value: "v", binaryField: true },
      ],
    } as KeyValue & { kind: "hash" });

    expect([byValue.primary, byValue.secondary, byValue.binary]).toEqual([
      "f",
      BINARY_ELEMENT_NOTE,
      true,
    ]);
    expect([byField.primary, byField.secondary, byField.binary]).toEqual([
      BINARY_ELEMENT_NOTE,
      "v",
      true,
    ]);
  });
});

describe("binarySelectionReason", () => {
  it("disables edit and delete when a selected row is binary", () => {
    expect(binarySelectionReason([{ binary: true }, {}])).toContain(BINARY_ELEMENT_NOTE);
    expect(binarySelectionReason([{}])).toBeUndefined();
  });
});
