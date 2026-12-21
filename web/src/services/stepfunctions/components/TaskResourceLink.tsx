import { TableLink } from "../../dynamodb/components/TableLink.tsx";
import { ClusterLink } from "../../ecs/components/ClusterLink.tsx";
import { CLUSTER_TABS } from "@localconsole/core/ecs";
import { FunctionNameLink } from "../../lambda/components/FunctionLink.tsx";
import { QueueLink } from "../../sqs/components/QueueLink.tsx";
import { TopicLink } from "../../sns/components/TopicLink.tsx";
import type { TaskResource } from "@localconsole/core/stepfunctions";
import { StateMachineLink } from "./StateMachineLink.tsx";

const SERVICE_LABELS = {
  lambda: "Lambda",
  sqs: "SQS",
  dynamodb: "DynamoDB",
  sns: "SNS",
  statemachine: "Step Functions",
  ecscluster: "ECS",
} as const;

const linkOf = (resource: Exclude<TaskResource, { kind: "other" }>) => {
  switch (resource.kind) {
    case "sqs":
      return <QueueLink name={resource.name} />;
    case "sns":
      return <TopicLink name={resource.name} />;
    case "statemachine":
      return <StateMachineLink name={resource.name} />;
    case "lambda":
      return <FunctionNameLink name={resource.name} />;
    case "dynamodb":
      return <TableLink name={resource.name} />;
    case "ecscluster":
      return <ClusterLink name={resource.name} tab={CLUSTER_TABS.tasks} />;
  }
};

export function TaskResourceLink({ resource }: { resource: TaskResource }) {
  if (resource.kind === "other") return <>{resource.text}</>;
  return (
    <>
      {SERVICE_LABELS[resource.kind]} › {linkOf(resource)}
    </>
  );
}
