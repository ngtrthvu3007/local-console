import { describe, expect, it } from "vitest";
import { cloudformationRoutes } from "#services/cloudformation/paths.ts";
import { buildResourceIndex, indexKey, ownersOf } from "#services/cloudformation/resourceIndex.ts";
import { childStackOf, resourceHref } from "#services/cloudformation/resourceLinks.ts";
import {
  CDK_EDIT_LOCK_REASON,
  LOADING_EDIT_LOCK_REASON,
  NESTED_STACK_TYPE,
  RUNNING_EDIT_LOCK_REASON,
  STARTER_TEMPLATE,
} from "#services/cloudformation/constants.ts";
import { stackTemplateSchema } from "#services/cloudformation/schemas.ts";
import {
  editLockReason,
  isCdkStack,
  isNoUpdatesError,
  isRunning,
  needsTls,
  statusGroup,
} from "#services/cloudformation/status.ts";
import { deleteFailures, latestReasons, stubbedResources } from "#services/cloudformation/stub.ts";

describe("statusGroup", () => {
  it.each([
    ["CREATE_IN_PROGRESS", "in-progress"],
    ["REVIEW_IN_PROGRESS", "in-progress"],
    ["UPDATE_ROLLBACK_COMPLETE_CLEANUP_IN_PROGRESS", "in-progress"],
    ["CREATE_FAILED", "error"],
    ["ROLLBACK_COMPLETE", "error"],
    ["UPDATE_ROLLBACK_COMPLETE", "error"],
    ["CREATE_COMPLETE", "success"],
    ["DELETE_SKIPPED", "success"],
    ["SOMETHING_NEW", "info"],
  ])("%s → %s", (status, group) => expect(statusGroup(status)).toBe(group));
});

describe("stub", () => {
  const stubReason =
    "Resource type AWS::AmazonMQ::Broker is not supported by Floci. It was stubbed and nothing was created for it.";

  const events = [
    { LogicalResourceId: "Broker", ResourceStatusReason: stubReason },
    { LogicalResourceId: "Broker" },
    { LogicalResourceId: "Queue", ResourceStatusReason: "Property X is wrong" },
    { LogicalResourceId: "Queue", ResourceStatusReason: "older" },
  ];

  it("takes the latest reason of each resource", () => {
    const reasons = latestReasons(events);
    expect(reasons.get("Queue")).toBe("Property X is wrong");
    expect(reasons.get("Broker")).toBe(stubReason);
  });

  it("finds only the stubbed resources", () => {
    const resources = [{ LogicalResourceId: "Broker" }, { LogicalResourceId: "Queue" }];
    expect(stubbedResources(resources, latestReasons(events))).toEqual([resources[0]]);
  });
});

describe("resourceHref", () => {
  it("links secrets by ARN and parameters by name", () => {
    expect(
      resourceHref(
        "AWS::SecretsManager::Secret",
        "arn:aws:secretsmanager:ap-southeast-1:000000000000:secret:app/db-AbC123",
      ),
    ).toBe("/secretsmanager/secrets/detail?name=app%2Fdb");
    expect(resourceHref("AWS::SSM::Parameter", "/app/dev/db-host")).toBe(
      "/ssm/parameters/detail?name=%2Fapp%2Fdev%2Fdb-host",
    );
  });

  it("links resources whose physical ID matches a route", () => {
    expect(resourceHref("AWS::S3::Bucket", "photos")).toBe("/s3/buckets/photos");
    expect(resourceHref("AWS::Logs::LogGroup", "/aws/lambda/fn")).toBe(
      "/logs/groups/detail?group=%2Faws%2Flambda%2Ffn",
    );
    expect(resourceHref("AWS::Logs::LogGroup", "/my-app/api")).toBe(
      "/logs/groups/detail?group=%2Fmy-app%2Fapi",
    );

    expect(resourceHref("AWS::SQS::Queue", "http://localhost:4566/000000000000/orders")).toBe(
      "/sqs/queues/orders",
    );

    expect(
      resourceHref("AWS::SNS::Subscription", "arn:aws:sns:r:000000000000:topic-a:1234-uuid"),
    ).toBe("/sns/topics/topic-a");

    expect(
      resourceHref("AWS::CloudFormation::Stack", "arn:aws:cloudformation:r:0:stack/Child/uuid"),
    ).toBe("/cloudformation/stacks/Child");
  });

  it("links ECS task definitions by ARN", () => {
    expect(
      resourceHref(
        "AWS::ECS::TaskDefinition",
        "arn:aws:ecs:ap-southeast-1:000000000000:task-definition/migrate:2",
      ),
    ).toBe("/ecs/task-definitions/migrate/2");
    expect(resourceHref("AWS::ECS::Cluster", "app")).toBe("/ecs/clusters/app");
    expect(resourceHref("AWS::ECS::Service", "arn:aws:ecs:r:0:service/app/api")).toBe(
      "/ecs/clusters/app/services/api",
    );
  });

  it("links AppSync resources by API ID and ARN", () => {
    const arn = "arn:aws:appsync:ap-southeast-1:000000000000:apis/a1";
    expect(resourceHref("AWS::AppSync::GraphQLApi", "a1")).toBe("/appsync/apis/a1");
    expect(resourceHref("AWS::AppSync::GraphQLSchema", "a1GraphQLSchema")).toBe("/appsync/apis/a1");
    expect(resourceHref("AWS::AppSync::DataSource", `${arn}/datasources/todos`)).toBe(
      "/appsync/apis/a1?tab=data-sources",
    );
    expect(resourceHref("AWS::AppSync::Resolver", `${arn}/types/Query/resolvers/getTodo`)).toBe(
      "/appsync/apis/a1/resolvers/Query/getTodo",
    );
    expect(resourceHref("AWS::AppSync::FunctionConfiguration", `${arn}/functions/f1`)).toBe(
      "/appsync/apis/a1/functions/f1",
    );
    expect(resourceHref("AWS::AppSync::ApiKey", "da2-x")).toBeUndefined();
  });

  it("links the other services", () => {
    expect(resourceHref("AWS::DynamoDB::Table", "orders")).toBe("/dynamodb/tables/orders");

    expect(resourceHref("AWS::ElastiCache::CacheCluster", "cache-1")).toBe(
      "/elasticache/clusters/cache-1",
    );

    expect(resourceHref("AWS::Events::EventBus", "bus-1")).toBe("/eventbridge/rules?bus=bus-1");
    expect(resourceHref("AWS::SES::EmailIdentity", "a@b.com")).toBe("/ses/identities");

    expect(resourceHref("AWS::Cognito::UserPool", "ap-southeast-1_abc123")).toBe(
      "/cognito/user-pools/ap-southeast-1_abc123",
    );

    expect(resourceHref("AWS::Lambda::Url", "arn:aws:lambda:r:000000000000:function:my-fn")).toBe(
      "/lambda/functions/my-fn",
    );
    expect(resourceHref("AWS::Kinesis::Stream", "clicks")).toBe("/kinesis/streams/clicks");

    expect(
      resourceHref(
        "AWS::StepFunctions::StateMachine",
        "arn:aws:states:r:000000000000:stateMachine:flow",
      ),
    ).toBe("/stepfunctions/statemachines/flow");
  });

  it("links API Gateway REST and v2 APIs", () => {
    expect(resourceHref("AWS::ApiGateway::RestApi", "a1")).toBe("/apigateway/v1/a1");
    expect(resourceHref("AWS::ApiGatewayV2::Api", "b2")).toBe("/apigateway/v2/b2");
  });

  it("leaves types without a console page as text", () => {
    expect(resourceHref("AWS::IAM::Role", "role")).toBeUndefined();
  });
});

describe("resource index", () => {
  it("maps (type, physical ID) to the stack, SQS by queue name", () => {
    const index = buildResourceIndex([
      {
        name: "App",
        resources: [
          {
            type: "AWS::SQS::Queue",
            physicalId: "http://localhost:4566/000000000000/orders",
            logicalId: "Orders",
          },
          { type: "AWS::S3::Bucket", physicalId: "photos", logicalId: "Photos" },
        ],
      },
      {
        name: "Other",
        resources: [{ type: "AWS::S3::Bucket", physicalId: "photos", logicalId: "Photos" }],
      },
    ]);

    expect(index.get(indexKey("AWS::SQS::Queue", "https://localhost.floci.io/0/orders"))).toBe(
      "App",
    );

    expect(index.get(indexKey("AWS::S3::Bucket", "photos"))).toBe("App");
    expect(index.get(indexKey("AWS::S3::Bucket", "missing"))).toBeUndefined();
  });
});

describe("status helpers", () => {
  it("polls a running stack but not one waiting for a change set", () => {
    expect(isRunning("UPDATE_IN_PROGRESS")).toBe(true);
    expect(isRunning("REVIEW_IN_PROGRESS")).toBe(false);
    expect(isRunning("CREATE_COMPLETE")).toBe(false);
  });

  it("hints at TLS only for the custom resource 443 error", () => {
    expect(needsTls("connect ECONNREFUSED 127.0.0.1:443")).toBe(true);
    expect(needsTls("connect ECONNREFUSED 127.0.0.1:4566")).toBe(false);
  });
});

describe("stackTemplateSchema", () => {
  it("accepts an AWS stack name and a template", () => {
    const result = stackTemplateSchema(false).safeParse({
      name: "my-stack-1",
      template: STARTER_TEMPLATE,
    });

    expect(result.success).toBe(true);
  });

  it("rejects names that start with a digit, have other characters or are too long, and an empty template", () => {
    const issue = (name: string, template = "x") =>
      stackTemplateSchema(false).safeParse({ name, template }).error?.issues[0]?.message;

    expect(issue("1stack")).toBe("Start with a letter; use only letters, numbers and hyphens (-).");

    expect(issue("my_stack")).toBe(
      "Start with a letter; use only letters, numbers and hyphens (-).",
    );

    expect(issue(`a${"b".repeat(128)}`)).toBe("Must be at most 128 characters.");
    expect(issue("ok", "   ")).toBe("Enter a template.");
  });
});

describe("edit helpers", () => {
  it("knows a CDK stack by its metadata resource", () => {
    expect(
      isCdkStack([{ ResourceType: "AWS::SQS::Queue" }, { ResourceType: "AWS::CDK::Metadata" }]),
    ).toBe(true);

    expect(isCdkStack([{ ResourceType: "AWS::SQS::Queue" }])).toBe(false);
  });

  it("tells a no-op update from a real error", () => {
    expect(isNoUpdatesError(new Error("No updates are to be performed."))).toBe(true);
    expect(isNoUpdatesError(new Error("Template format error"))).toBe(false);
    expect(isNoUpdatesError("oops")).toBe(false);
  });
});

describe("stack template form", () => {
  it("keeps the template text as typed, trailing newline included", () => {
    const { template } = stackTemplateSchema(false).parse({ name: "a", template: "Resources:\n" });

    expect(template).toBe("Resources:\n");
  });

  it("does not check the name when editing: a stack made elsewhere may break the rule", () => {
    expect(stackTemplateSchema(true).safeParse({ name: "my_stack", template: "x" }).success).toBe(
      true,
    );
  });

  it("locks editing while the stack runs, while it loads, and for CDK stacks", () => {
    const queue = [{ ResourceType: "AWS::SQS::Queue" }];
    const cdk = [...queue, { ResourceType: "AWS::CDK::Metadata" }];
    const done = { StackStatus: "CREATE_COMPLETE" };

    expect(editLockReason({ StackStatus: "UPDATE_IN_PROGRESS" }, queue)).toBe(
      RUNNING_EDIT_LOCK_REASON,
    );

    expect(editLockReason({ StackStatus: "REVIEW_IN_PROGRESS" }, queue)).toBe(
      RUNNING_EDIT_LOCK_REASON,
    );

    expect(editLockReason(done, undefined)).toBe(LOADING_EDIT_LOCK_REASON);
    expect(editLockReason(undefined, queue)).toBe(LOADING_EDIT_LOCK_REASON);
    expect(editLockReason(done, cdk)).toBe(CDK_EDIT_LOCK_REASON);
    expect(editLockReason(done, queue)).toBeUndefined();
  });

  it("locks the CDK bootstrap stack, known by its BootstrapVersion output", () => {
    const bootstrap = {
      StackStatus: "CREATE_COMPLETE",
      Outputs: [{ OutputKey: "BucketName" }, { OutputKey: "BootstrapVersion" }],
    };

    expect(editLockReason(bootstrap, [{ ResourceType: "AWS::S3::Bucket" }])).toBe(
      CDK_EDIT_LOCK_REASON,
    );
  });
});

describe("cloudformationRoutes", () => {
  it("opens the editor of a stack", () => {
    expect(cloudformationRoutes.editStack("app")).toBe("/cloudformation/stacks/app/edit");
  });
});

describe("MCP helpers", () => {
  const STACK_ARN = (name: string) =>
    `arn:aws:cloudformation:us-east-1:000000000000:stack/${name}/1d2e3f`;

  it("childStackOf names the nested stack of an event, not the stack itself", () => {
    const nested = {
      ResourceType: NESTED_STACK_TYPE,
      PhysicalResourceId: STACK_ARN("app-Db"),
    };
    expect(childStackOf(nested, "app")).toBe("app-Db");
    expect(
      childStackOf(
        { ResourceType: NESTED_STACK_TYPE, PhysicalResourceId: STACK_ARN("app") },
        "app",
      ),
    ).toBeUndefined();
    expect(
      childStackOf({ ResourceType: "AWS::SQS::Queue", PhysicalResourceId: "q" }, "app"),
    ).toBeUndefined();
  });

  it("deleteFailures keeps DELETE_FAILED resources with their latest reason", () => {
    const resources = [
      { LogicalResourceId: "Q", ResourceType: "AWS::SQS::Queue", ResourceStatus: "DELETE_FAILED" },
      {
        LogicalResourceId: "B",
        ResourceType: "AWS::S3::Bucket",
        ResourceStatus: "DELETE_COMPLETE",
      },
    ];
    const events = [
      { LogicalResourceId: "Q", ResourceStatusReason: "queue not found" },
      { LogicalResourceId: "Q", ResourceStatusReason: "older reason" },
    ];
    expect(deleteFailures(resources, events)).toEqual([
      { ...resources[0], reason: "queue not found" },
    ]);
  });

  it("ownersOf finds the stack by physical ID, a queue by URL or name", () => {
    const url = "http://localhost.floci.io:4566/000000000000/orders";
    const stacks = [
      {
        name: "app",
        resources: [
          { type: "AWS::SQS::Queue", physicalId: url, logicalId: "Orders" },
          { type: "AWS::S3::Bucket", physicalId: "uploads", logicalId: "Uploads" },
        ],
      },
      {
        name: "other",
        resources: [{ type: "AWS::S3::Bucket", physicalId: "logs", logicalId: "L" }],
      },
    ];
    const owner = { stack: "app", logicalId: "Orders", type: "AWS::SQS::Queue" };
    expect(ownersOf(stacks, url)).toEqual([owner]);
    expect(ownersOf(stacks, "orders")).toEqual([owner]);
    expect(ownersOf(stacks, "uploads")).toEqual([
      { stack: "app", logicalId: "Uploads", type: "AWS::S3::Bucket" },
    ]);
    expect(ownersOf(stacks, "nope")).toEqual([]);
  });
});
