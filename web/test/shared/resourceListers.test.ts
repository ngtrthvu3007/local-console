import { describe, expect, it } from "vitest";
import { services } from "../../src/registry.ts";
import { isCustomerAlias, RESOURCE_LISTERS } from "../../src/shared/resourceListers.ts";

const LISTED_SERVICE_IDS = [
  "s3",
  "s3vectors",
  "sqs",
  "sns",
  "lambda",
  "dynamodb",
  "secretsmanager",
  "ssm",
  "stepfunctions",
  "kinesis",
  "kms",
  "logs",
  "eventbridge",
  "cognito",
  "apigateway",
  "cloudformation",
  "ecs",
  "rds",
  "docdb",
  "elasticache",
  "mq",
  "appsync",
  "cloudfront",
  "ec2",
];

describe("RESOURCE_LISTERS", () => {
  const ids = RESOURCE_LISTERS.map((lister) => lister.serviceId);

  it("has one lister for each searched service", () => {
    expect(ids.toSorted()).toEqual(LISTED_SERVICE_IDS.toSorted());
  });

  it("uses service ids of the registry", () => {
    const registryIds = services.map((service) => service.id);

    expect(ids.filter((id) => !registryIds.includes(id))).toEqual([]);
  });
});

describe("isCustomerAlias", () => {
  it("keeps aliases you created and drops the ones AWS manages", () => {
    expect(isCustomerAlias("alias/orders")).toBe(true);
    expect(isCustomerAlias("alias/aws/s3")).toBe(false);
  });
});
