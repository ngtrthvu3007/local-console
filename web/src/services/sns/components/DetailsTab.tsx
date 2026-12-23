import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import KeyValuePairs, {
  type KeyValuePairsProps,
} from "@cloudscape-design/components/key-value-pairs";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { DetailPairs } from "@shared/components/DetailPairs.tsx";
import { CodeSamples } from "@shared/components/CodeSamples.tsx";
import { EventSources } from "../../eventbridge/components/EventSources.tsx";
import { OtherSenders } from "../../integrations/components/OtherSenders.tsx";
import { copyable } from "@shared/components/CopyButton.tsx";
import { ITEM_LIST_WIDTH_PX } from "@shared/constants.ts";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { KeyLink } from "../../kms/components/KeyLink.tsx";
import { topicSample } from "../codeSamples.ts";
import { topicTypeLabel, type Topic } from "@localconsole/core/sns";

const DETAILS_COLUMNS = 3;
const CONNECT_COLUMNS = 2;
const TOPIC_SENDER_KINDS = ["s3", "lambda", "ses"] as const;
const ENDPOINT_VARIABLE = "AWS_ENDPOINT_URL";

export function DetailsTab({ topic }: { topic: Topic }) {
  const { flociPublicUrl, flociInternalUrl } = useLoadedConfig();
  const { ref, compact } = useIsCompact(ITEM_LIST_WIDTH_PX);

  const detailItems: KeyValuePairsProps.Item[] = [
    { label: "Type", value: topicTypeLabel(topic) },
    { label: "Subscriptions", value: topic.subscriptions },
    {
      label: "Encryption",
      value: topic.kmsKeyId ? <KeyLink value={topic.kmsKeyId} /> : "Off",
    },
    ...(topic.fifo
      ? [
          {
            label: "Content-based deduplication",
            value: topic.contentBasedDedup ? "On" : "Off",
          },
        ]
      : []),
  ];

  // Apps on the dev machine call localhost:4566, apps in the same compose call floci:4566; the ARN is the same
  const connectItems: KeyValuePairsProps.Item[] = [
    { label: "TopicArn", value: copyable(`TopicArn=${topic.arn}`) },
    {
      label: "From your machine",
      value: copyable(`${ENDPOINT_VARIABLE}=${flociPublicUrl}`),
    },
    {
      label: "From a container in compose",
      value: copyable(`${ENDPOINT_VARIABLE}=${flociInternalUrl}`),
    },
  ];

  return (
    <div ref={ref}>
      <SpaceBetween size='l'>
        <Container header={<Header variant='h2'>General</Header>}>
          <DetailPairs
            columns={compact ? 1 : DETAILS_COLUMNS}
            wideItems={[{ label: "ARN", value: copyable(topic.arn) }]}
            items={detailItems}
          />
        </Container>
        <Container
          header={
            <Header variant='h2' description='Settings for your app, by where it runs.'>
              Connect
            </Header>
          }
        >
          <SpaceBetween size='m'>
            <KeyValuePairs columns={compact ? 1 : CONNECT_COLUMNS} items={connectItems} />
            <CodeSamples sample={topicSample(topic)} />
          </SpaceBetween>
        </Container>
        <EventSources targetArn={topic.arn} />
        <OtherSenders arn={topic.arn} kinds={TOPIC_SENDER_KINDS} />
      </SpaceBetween>
    </div>
  );
}
