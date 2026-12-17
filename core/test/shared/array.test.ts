import { describe, expect, it } from "vitest";
import { moveAt } from "#shared/utils/array.ts";

describe("moveAt", () => {
  it("moves an item one place, staying inside the list", () => {
    expect(moveAt(["a", "b", "c"], 2, -1)).toEqual(["a", "c", "b"]);
    expect(moveAt(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    expect(moveAt(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    expect(moveAt(["a", "b"], 1, 1)).toEqual(["a", "b"]);
  });
});
