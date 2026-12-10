import { describe, expect, it } from "vitest";
import type { ContainerDefinition, LogDriver } from "@aws-sdk/client-ecs";
import { AWSLOGS_DRIVER, AWSLOGS_OPTIONS, LAUNCH_TYPE } from "#services/ecs/constants.ts";
import {
  awslogsTarget,
  newTaskDefinitionText,
  revisionText,
} from "#services/ecs/taskDefinitionJson.ts";

const REGION = "ap-southeast-1";
const GROUP = "/ecs/api";
const PREFIX = "ecs";

const container = (
  options?: Record<string, string>,
  logDriver: LogDriver = AWSLOGS_DRIVER,
): ContainerDefinition => ({ name: "main", logConfiguration: { logDriver, options } });

describe("newTaskDefinitionText", () => {
  it("builds a Fargate template that logs to the region given", () => {
    const definition = JSON.parse(newTaskDefinitionText(REGION));
    const [main] = definition.containerDefinitions;
    expect(definition.requiresCompatibilities).toEqual([LAUNCH_TYPE]);
    expect(main.logConfiguration).toEqual({
      logDriver: AWSLOGS_DRIVER,
      options: {
        [AWSLOGS_OPTIONS.group]: `/ecs/${definition.family}`,
        [AWSLOGS_OPTIONS.region]: REGION,
        [AWSLOGS_OPTIONS.streamPrefix]: PREFIX,
      },
    });
  });
});

describe("revisionText", () => {
  it("drops every field RegisterTaskDefinition rejects", () => {
    const text = revisionText({
      family: "api",
      cpu: "256",
      taskDefinitionArn: "arn",
      revision: 3,
      status: "ACTIVE",
      requiresAttributes: [],
      compatibilities: [LAUNCH_TYPE],
      registeredAt: new Date(0),
      registeredBy: "me",
      deregisteredAt: new Date(0),
    });
    expect(JSON.parse(text)).toEqual({ family: "api", cpu: "256" });
  });
});

describe("awslogsTarget", () => {
  const OPTIONS = { [AWSLOGS_OPTIONS.group]: GROUP, [AWSLOGS_OPTIONS.streamPrefix]: PREFIX };

  it("builds the stream name from prefix, container and task", () => {
    expect(awslogsTarget(container(OPTIONS), "9f1c")).toEqual({
      group: GROUP,
      stream: `${PREFIX}/main/9f1c`,
    });
  });

  it("is undefined for another log driver", () => {
    expect(awslogsTarget(container(OPTIONS, "json-file"), "9f1c")).toBeUndefined();
  });

  it("is undefined without options, group or stream prefix", () => {
    expect(awslogsTarget(container(), "9f1c")).toBeUndefined();
    expect(
      awslogsTarget(container({ [AWSLOGS_OPTIONS.streamPrefix]: PREFIX }), "9f1c"),
    ).toBeUndefined();
    expect(awslogsTarget(container({ [AWSLOGS_OPTIONS.group]: GROUP }), "9f1c")).toBeUndefined();
  });
});
