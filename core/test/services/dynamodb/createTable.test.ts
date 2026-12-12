import { describe, expect, it } from "vitest";
import { TABLE_ENCRYPTION } from "#services/dynamodb/constants.ts";
import { toCreateTableInput } from "#services/dynamodb/operations/tables.ts";
import { CREATE_TABLE_DEFAULTS, createTableSchema } from "#services/dynamodb/schemas.ts";

describe("createTableSchema encryption", () => {
  const base = {
    name: "orders",
    partitionKey: { name: "pk", type: "S" },
    sortKey: { name: "", type: "S" },
    indexes: [],
  };

  it("defaults to an AWS owned key and takes a KMS key ARN for a customer key", () => {
    expect(
      createTableSchema.parse({ ...base, encryption: "aws-owned", kmsKeyId: "" }).encryption,
    ).toBe("aws-owned");
    expect(
      createTableSchema.safeParse({ ...base, encryption: "customer", kmsKeyId: "k1" }).success,
    ).toBe(false);
  });

  it("needs a key when a customer managed key is chosen", () => {
    expect(
      createTableSchema.safeParse({ ...base, encryption: "customer", kmsKeyId: "" }).success,
    ).toBe(false);
  });
});

describe("toCreateTableInput", () => {
  it("drops an empty sort key and the KMS key of an AWS owned key", () => {
    const input = toCreateTableInput({
      ...CREATE_TABLE_DEFAULTS,
      name: "orders",
      partitionKey: { name: "pk", type: "S" },
      sortKey: { name: "", type: "S" },
      encryption: TABLE_ENCRYPTION.awsOwned,
      kmsKeyId: "k",
    });

    expect(input.keys.sortKey).toBeUndefined();
    expect(input.kmsKeyId).toBe("");
  });

  it("keeps the sort key of each index and the KMS key of a customer key", () => {
    const input = toCreateTableInput({
      name: "orders",
      partitionKey: { name: "pk", type: "S" },
      sortKey: { name: "created", type: "N" },
      indexes: [
        {
          name: "byStatus",
          partitionKey: { name: "status", type: "S" },
          sortKey: { name: "", type: "S" },
        },
      ],
      encryption: TABLE_ENCRYPTION.customer,
      kmsKeyId: "alias/orders",
    });

    expect(input).toEqual({
      name: "orders",
      keys: {
        partitionKey: { name: "pk", type: "S" },
        sortKey: { name: "created", type: "N" },
      },
      indexes: [
        {
          name: "byStatus",
          keys: { partitionKey: { name: "status", type: "S" }, sortKey: undefined },
        },
      ],
      encryption: TABLE_ENCRYPTION.customer,
      kmsKeyId: "alias/orders",
    });
  });
});
