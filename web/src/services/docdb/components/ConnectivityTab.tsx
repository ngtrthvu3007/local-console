import Box from "@cloudscape-design/components/box";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { DetailPairs } from "@shared/components/DetailPairs.tsx";
import { ConnectCard } from "@shared/components/CodeSamples.tsx";
import { commandHighlight, connectionStringHighlight } from "@shared/commandHighlight.ts";
import { CodeSnippet } from "@shared/components/CodeSnippet.tsx";
import { useLoadedConfig } from "@shared/hooks/useConfig.ts";
import { copyable } from "@shared/components/CopyButton.tsx";
import { NOT_AVAILABLE } from "@localconsole/core/shared";
import {
  appConnectionString,
  localConnectionString,
  socatCommand,
  type ClusterRow,
  auditLogGroup,
} from "@localconsole/core/docdb";
import { TEXT } from "../constants.ts";
import { clusterSample } from "../codeSamples.ts";
import { LogGroupLink } from "../../logs/components/LogGroupLink.tsx";

const DETAILS_COLUMNS = 4;

export function ConnectivityTab({ cluster }: { cluster: ClusterRow }) {
  const { region } = useLoadedConfig();

  return (
    <SpaceBetween size='l'>
      <Container header={<Header variant='h2'>Endpoints</Header>}>
        <DetailPairs
          columns={DETAILS_COLUMNS}
          items={[
            { label: "Endpoint", value: copyable(cluster.endpoint) },
            { label: "Reader endpoint", value: copyable(cluster.readerEndpoint) },
            { label: "Port", value: cluster.port },
            { label: "Master username", value: cluster.username ?? NOT_AVAILABLE },
          ]}
          wideItems={[
            { label: "Log group", value: <LogGroupLink name={auditLogGroup(cluster.id)} /> },
          ]}
        />
      </Container>
      <Container
        header={
          <Header variant='h2' description={`${TEXT.noTls} ${TEXT.encodePassword}`}>
            From apps in Docker Compose or Lambda
          </Header>
        }
      >
        <CodeSnippet
          code={appConnectionString(cluster, cluster.username)}
          highlight={connectionStringHighlight}
          ariaLabel='Connection string for apps in Docker'
          wrap
        />
      </Container>
      <Container
        header={
          <Header variant='h2' description={TEXT.forwardIntro}>
            From a GUI on your machine (MongoDB Compass, mongosh)
          </Header>
        }
      >
        <SpaceBetween size='m'>
          <CodeSnippet
            code={socatCommand(cluster.id, region)}
            highlight={commandHighlight}
            ariaLabel='Port forward command'
            wrap
          />
          <Box variant='p'>Then connect Compass or mongosh to:</Box>
          <CodeSnippet
            code={localConnectionString(cluster.username)}
            highlight={connectionStringHighlight}
            ariaLabel='Connection string for Compass'
            wrap
          />
          <Box color='text-body-secondary'>
            {TEXT.encodePassword} {TEXT.forwardNote(cluster.id)}
          </Box>
        </SpaceBetween>
      </Container>
      <ConnectCard sample={clusterSample()} />
    </SpaceBetween>
  );
}
