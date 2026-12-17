import { describe, expect, it } from "vitest";
import { FLOCI_ACCOUNT_ID } from "#shared/constants.ts";
import {
  revisionToSelect,
  revisionsOfFamily,
  secretRefOf,
  serviceRefOf,
  taskDefinitionArn,
  taskDefinitionLabel,
  taskDefinitionRefOf,
  taskIdOf,
} from "#services/ecs/arns.ts";
import { STATUS } from "#services/ecs/constants.ts";

const TD = `arn:aws:ecs:ap-southeast-1:${FLOCI_ACCOUNT_ID}:task-definition`;
const SECRET = `arn:aws:secretsmanager:ap-southeast-1:${FLOCI_ACCOUNT_ID}:secret:db-AbCdEf`;

describe("taskIdOf", () => {
  it("keeps a bare task ID as is", () => {
    expect(taskIdOf("9f1c")).toBe("9f1c");
  });
});

describe("serviceRefOf", () => {
  it("is undefined for an old-format ARN without a cluster", () => {
    expect(serviceRefOf("arn:aws:ecs:r:0:service/api")).toBeUndefined();
  });

  it("is undefined for text that isn't a service ARN", () => {
    expect(serviceRefOf("api")).toBeUndefined();
    expect(serviceRefOf("arn:aws:ecs:r:0:service/")).toBeUndefined();
  });
});

describe("taskDefinitionRefOf", () => {
  it("reads a family:revision label", () => {
    expect(taskDefinitionRefOf("api:3")).toEqual({ family: "api", revision: 3 });
  });

  it("reads a bare family", () => {
    expect(taskDefinitionRefOf("api")).toEqual({ family: "api", revision: undefined });
  });
});

describe("taskDefinitionArn", () => {
  it("accepts a numeric revision", () => {
    expect(taskDefinitionArn("ap-southeast-1", "api", 3)).toBe(`${TD}/api:3`);
  });
});

describe("taskDefinitionLabel", () => {
  it("keeps a label as is", () => {
    expect(taskDefinitionLabel("api:3")).toBe("api:3");
    expect(taskDefinitionLabel("api")).toBe("api");
  });
});

describe("revisionsOfFamily", () => {
  it("puts an ARN without a revision last", () => {
    expect(revisionsOfFamily([`${TD}/api`, `${TD}/api:2`], "api")).toEqual([
      `${TD}/api:2`,
      `${TD}/api`,
    ]);
  });

  it("sorts revisions newest first wherever the ARN without one sits", () => {
    expect(revisionsOfFamily([`${TD}/api:1`, `${TD}/api`, `${TD}/api:3`], "api")).toEqual([
      `${TD}/api:3`,
      `${TD}/api:1`,
      `${TD}/api`,
    ]);
  });

  it("is empty when no ARN belongs to the family", () => {
    expect(revisionsOfFamily([`${TD}/api-worker:1`], "api")).toEqual([]);
  });
});

describe("revisionToSelect", () => {
  it("picks nothing when the family has no Active revision", () => {
    const rows = [{ arn: `${TD}/api:2`, family: "api", revision: 2, status: STATUS.inactive }];
    expect(revisionToSelect(rows, "")).toBeUndefined();
  });
});

describe("secretRefOf", () => {
  it("keeps a parameter ARN as a parameter", () => {
    const parameter = `arn:aws:ssm:ap-southeast-1:${FLOCI_ACCOUNT_ID}:parameter/app/key`;
    expect(secretRefOf(parameter)).toEqual({ kind: "parameter", name: parameter });
  });

  it("drops the stage and version after the JSON key", () => {
    expect(secretRefOf(`${SECRET}:password:AWSCURRENT:v1`)).toEqual({
      kind: "secret",
      name: "db",
    });
  });
});
