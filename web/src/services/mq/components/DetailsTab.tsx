import Box from "@cloudscape-design/components/box";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import KeyValuePairs, {
  type KeyValuePairsProps,
} from "@cloudscape-design/components/key-value-pairs";
import SpaceBetween from "@cloudscape-design/components/space-between";
import type { DescribeBrokerResponse } from "@aws-sdk/client-mq";
import { CodeSamples } from "@shared/components/CodeSamples.tsx";
import { copyable } from "@shared/components/CopyButton.tsx";
import { NOT_AVAILABLE, formatDate } from "@localconsole/core/shared";
import { ITEM_LIST_WIDTH_PX } from "@shared/constants.ts";
import { useIsCompact } from "@shared/hooks/useIsCompact.ts";
import { brokerSample, brokerUrl } from "../codeSamples.ts";
import { LogGroupLink } from "../../logs/components/LogGroupLink.tsx";
import { ENGINE_LABEL, brokerLogGroup } from "@localconsole/core/mq";
import { HOST_PORT_HINT } from "../constants.ts";

const CONNECT_COLUMNS = 2;
const GENERAL_COLUMNS = 4;

export function DetailsTab({ broker }: { broker: DescribeBrokerResponse }) {
  // Single column in narrow layouts so endpoints don't break mid-word
  const { ref, compact } = useIsCompact(ITEM_LIST_WIDTH_PX);
  const instance = broker.BrokerInstances?.[0];
  const endpoint = instance?.Endpoints?.[0];

  // Floci reports addresses on the compose network: valid for apps in the same docker compose
  const connectItems: KeyValuePairsProps.Item[] = [
    { label: "AMQP endpoint", value: copyable(endpoint) },
    { label: "Management console", value: copyable(instance?.ConsoleURL) },
  ];
  const generalItems: KeyValuePairsProps.Item[] = [
    { label: "Engine", value: `${ENGINE_LABEL} ${broker.EngineVersion ?? ""}`.trim() },
    { label: "State", value: broker.BrokerState ?? NOT_AVAILABLE },
    { label: "Deployment mode", value: broker.DeploymentMode ?? NOT_AVAILABLE },
    { label: "Instance type", value: broker.HostInstanceType ?? NOT_AVAILABLE },
    { label: "Created", value: formatDate(broker.Created) },
    { label: "Broker ID", value: copyable(broker.BrokerId) },
    { label: "ARN", value: copyable(broker.BrokerArn) },
    {
      label: "Log group",
      value: broker.BrokerId ? (
        <LogGroupLink name={brokerLogGroup(broker.BrokerId)} />
      ) : (
        NOT_AVAILABLE
      ),
    },
  ];

  return (
    <div ref={ref}>
      <SpaceBetween size='l'>
        <Container
          header={
            <Header variant='h2' description='For apps in the same docker compose as Floci.'>
              Connect
            </Header>
          }
        >
          <SpaceBetween size='m'>
            <KeyValuePairs columns={compact ? 1 : CONNECT_COLUMNS} items={connectItems} />
            <Box color='text-body-secondary'>{HOST_PORT_HINT}</Box>
            {endpoint && <CodeSamples sample={brokerSample(brokerUrl(endpoint))} />}
          </SpaceBetween>
        </Container>
        <Container header={<Header variant='h2'>General</Header>}>
          <KeyValuePairs columns={compact ? 1 : GENERAL_COLUMNS} items={generalItems} />
        </Container>
      </SpaceBetween>
    </div>
  );
}
