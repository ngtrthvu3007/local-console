import Box from "@cloudscape-design/components/box";
import { useFlociStatus } from "@shared/hooks";
import { isFlociNoteShown, lastArnPart } from "@localconsole/core/shared";
import { clusterNameOf } from "@localconsole/core/ecs";
import { ClusterLink } from "../../ecs/components/ClusterLink.tsx";
import { TaskDefinitionLink } from "../../ecs/components/TaskDefinitionLink.tsx";
import { StreamLink } from "../../kinesis/components/StreamLink.tsx";
import { streamNameOfArn } from "@localconsole/core/kinesis";
import { FunctionLink } from "../../lambda/components/FunctionLink.tsx";
import { QueueLink } from "../../sqs/components/QueueLink.tsx";
import { TopicLink } from "../../sns/components/TopicLink.tsx";
import { StateMachineLink } from "../../stepfunctions/components/StateMachineLink.tsx";
import {
  busNameOfArn,
  KINESIS_SCHEDULE_NOTE,
  qualifierOfArn,
  targetKindOfArn,
} from "@localconsole/core/eventbridge";
import { BusLink } from "./BusLink.tsx";

interface Props {
  arn: string;
  ecsTaskDefinition?: string;
  rule?: boolean;
}

export function TargetResource({ arn, ecsTaskDefinition, rule }: Props) {
  const { version } = useFlociStatus();
  const kind = targetKindOfArn(arn);
  if (kind === "lambda") {
    const qualifier = qualifierOfArn(arn);
    return (
      <>
        <FunctionLink arn={arn} />
        {qualifier && `:${qualifier}`}
      </>
    );
  }
  if (kind === "sqs") return <QueueLink name={lastArnPart(arn)} />;
  if (kind === "sns") return <TopicLink name={lastArnPart(arn)} />;
  if (kind === "eventbus") return <BusLink name={busNameOfArn(arn)} />;
  if (kind === "stepfunctions") return <StateMachineLink name={lastArnPart(arn)} />;
  if (kind === "ecs") {
    return (
      <>
        <ClusterLink name={clusterNameOf(arn)} />
        {ecsTaskDefinition && (
          <>
            {" › "}
            <TaskDefinitionLink arn={ecsTaskDefinition} />
          </>
        )}
      </>
    );
  }
  if (kind === "kinesis") {
    return (
      <>
        <StreamLink name={streamNameOfArn(arn)} />{" "}
        {!rule && isFlociNoteShown(KINESIS_SCHEDULE_NOTE, version) && (
          <Box variant='small' display='inline' color='text-status-warning'>
            ({KINESIS_SCHEDULE_NOTE.text})
          </Box>
        )}
      </>
    );
  }
  return <>{arn}</>;
}
