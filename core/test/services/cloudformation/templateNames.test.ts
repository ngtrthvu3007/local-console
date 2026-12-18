import { describe, expect, it } from "vitest";
import { FLOCI_ACCOUNT_ID } from "#shared/constants.ts";
import { templateResourceNames } from "#services/cloudformation/templateNames.ts";

const context = { stackName: "app", region: "ap-southeast-1" };
const queue = (name: string) => ({ logicalId: "Q", type: "AWS::SQS::Queue", name });
const yamlQueue = (queueName: string, extra = "") =>
  `${extra}Resources:\n  Q:\n    Type: AWS::SQS::Queue\n    Properties:\n      QueueName: ${queueName}\n`;
const withParam = (queueName: string, param = "Default: orders") =>
  `Parameters:\n  P:\n    Type: String\n    ${param}\n  Other:\n    Type: String\n${yamlQueue(queueName)}`;

describe("templateResourceNames", () => {
  it("reads a literal name from JSON and YAML", () => {
    const json = JSON.stringify({
      Resources: { Q: { Type: "AWS::SQS::Queue", Properties: { QueueName: "orders" } } },
    });
    expect(templateResourceNames(json, context)).toEqual([queue("orders")]);
    expect(templateResourceNames(yamlQueue("orders"), context)).toEqual([queue("orders")]);
  });

  it("reads a name from a JSON template with a duplicate key", () => {
    const json =
      '{"Resources":{"Q":{"Type":"AWS::SQS::Queue","Properties":{"QueueName":"a","QueueName":"orders"}}}}';
    expect(templateResourceNames(json, context)).toEqual([queue("orders")]);
  });

  it("resolves Ref to a parameter default", () => {
    expect(templateResourceNames(withParam("!Ref P"), context)).toEqual([queue("orders")]);
    expect(templateResourceNames(withParam("{ Ref: P }"), context)).toEqual([queue("orders")]);
  });

  it("skips a Ref to a parameter without a default", () => {
    expect(templateResourceNames(withParam("!Ref Other"), context)).toEqual([]);
  });

  it("resolves Fn::Join", () => {
    expect(templateResourceNames(yamlQueue('!Join ["", [ord, ers]]'), context)).toEqual([
      queue("orders"),
    ]);
    expect(templateResourceNames(yamlQueue('{ "Fn::Join": ["", [ord, ers]] }'), context)).toEqual([
      queue("orders"),
    ]);
  });

  it("resolves Fn::Sub with parameters, a map and pseudo parameters", () => {
    expect(templateResourceNames(withParam('!Sub "${P}-q"'), context)).toEqual([queue("orders-q")]);
    expect(
      templateResourceNames(yamlQueue('{ "Fn::Sub": ["${X}-q", { X: orders }] }'), context),
    ).toEqual([queue("orders-q")]);
    expect(templateResourceNames(yamlQueue('!Sub "${AWS::StackName}"'), context)).toEqual([
      queue("app"),
    ]);
    expect(templateResourceNames(yamlQueue('!Sub "${AWS::Region}-q"'), context)).toEqual([
      queue("ap-southeast-1-q"),
    ]);
  });

  it("resolves pseudo parameters and the YAML short form of Fn::Sub with a map", () => {
    expect(templateResourceNames(yamlQueue('!Sub "${AWS::AccountId}-q"'), context)).toEqual([
      queue(`${FLOCI_ACCOUNT_ID}-q`),
    ]);
    expect(templateResourceNames(yamlQueue('!Sub "${AWS::Partition}"'), context)).toEqual([
      queue("aws"),
    ]);
    expect(templateResourceNames(withParam('!Sub ["${X}-q", { X: !Ref P }]'), context)).toEqual([
      queue("orders-q"),
    ]);
  });

  it("treats a numeric name as its text, also inside Join and Sub", () => {
    expect(templateResourceNames(yamlQueue("123"), context)).toEqual([queue("123")]);
    expect(
      templateResourceNames(
        JSON.stringify({
          Resources: { Q: { Type: "AWS::SQS::Queue", Properties: { QueueName: 123 } } },
        }),
        context,
      ),
    ).toEqual([queue("123")]);
    expect(templateResourceNames(yamlQueue('{ "Fn::Join": ["-", [q, 1]] }'), context)).toEqual([
      queue("q-1"),
    ]);
    expect(
      templateResourceNames(yamlQueue('{ "Fn::Sub": ["${X}-q", { X: 7 }] }'), context),
    ).toEqual([queue("7-q")]);
  });

  it("skips names that cannot be resolved and parses other short tags", () => {
    const tags = "Conditions:\n  C: !Equals [a, a]\nMappings:\n  M:\n    k:\n      v: x\n";
    expect(templateResourceNames(yamlQueue("!GetAtt Other.Name", tags), context)).toEqual([]);
    expect(templateResourceNames(yamlQueue("!ImportValue x", tags), context)).toEqual([]);
    expect(templateResourceNames(yamlQueue('!Sub "${Nope}-q"', tags), context)).toEqual([]);
    const other = `${tags}Resources:
  Q:
    Type: AWS::SQS::Queue
    Properties:
      QueueName: orders
      Tags:
        - Key: a
          Value: !If [C, !FindInMap [M, k, v], !Select [0, [a]]]
`;
    expect(templateResourceNames(other, context)).toEqual([queue("orders")]);
  });

  it("returns nothing for a broken template", () => {
    expect(templateResourceNames("Resources: [", context)).toEqual([]);
    expect(templateResourceNames(`${yamlQueue("orders")}Bad: [\n`, context)).toEqual([]);
  });

  it("ignores other resource types", () => {
    const bucket =
      "Resources:\n  B:\n    Type: AWS::S3::Bucket\n    Properties:\n      BucketName: orders\n";
    expect(templateResourceNames(bucket, context)).toEqual([]);
  });
});
