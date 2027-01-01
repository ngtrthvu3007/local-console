import { describe, expect, it } from "vitest";
import { services } from "../src/registry.ts";

const DOCS_GROUPS = {
  compute: ["lambda", "ec2", "ecs"],
  storage: ["s3", "s3vectors", "dynamodb", "rds", "docdb", "elasticache"],
  networking: ["cloudfront", "apigateway"],
  messaging: ["sqs", "sns", "kinesis", "eventbridge", "appsync", "stepfunctions", "mq", "ses"],
  security: ["cognito", "secretsmanager", "kms"],
  management: ["cloudformation", "logs", "ssm", "terraform"],
  ai: ["ai", "bedrock"],
};

describe("service groups", () => {
  it("every service sits in the group of docs/services/index.md", () => {
    for (const [group, ids] of Object.entries(DOCS_GROUPS)) {
      const actual = services.filter((s) => s.group === group).map((s) => s.id);
      expect(actual.sort()).toEqual([...ids].sort());
    }
  });
});
