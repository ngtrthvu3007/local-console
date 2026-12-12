import { describe, expect, it } from "vitest";
import { terraformRoutes } from "#services/terraform/index.ts";

describe("terraformRoutes.state", () => {
  it("keeps a key with / and : in one segment that decodes to the same bucket and key", () => {
    const key = "env:/staging/app/terraform.tfstate";
    const segments = terraformRoutes.state("tf", key).split("/");

    expect(segments).toHaveLength(5);
    expect(decodeURIComponent(segments[3])).toBe("tf");
    expect(decodeURIComponent(segments[4])).toBe(key);
  });
});
