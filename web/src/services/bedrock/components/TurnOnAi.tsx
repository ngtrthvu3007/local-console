import Box from "@cloudscape-design/components/box";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { CodeSnippet, commandHighlight } from "@shared/components/code";
import { StartCommand } from "@shared/components/BedrockConnect.tsx";
import { AI_PROFILE_ENV_LINE, COMPOSE_SETUP_GUIDE_URL } from "@shared/constants.ts";

export function TurnOnAi() {
  return (
    <Container header={<Header variant='h2'>Turn on the AI service</Header>}>
      <SpaceBetween size='s'>
        <Box variant='p'>
          Your compose file needs an <code>ai</code> service. If it has none,{" "}
          <Link href={COMPOSE_SETUP_GUIDE_URL} external>
            add it to your compose file
          </Link>{" "}
          first. Then run:
        </Box>
        <StartCommand />
        <Box variant='p'>
          Or put this line in the <code>.env</code> file next to <code>docker-compose.yml</code>{" "}
          (create it if it isn't there), and a plain <code>docker compose up -d</code> starts the AI
          service too:
        </Box>
        <CodeSnippet
          code={AI_PROFILE_ENV_LINE}
          highlight={commandHighlight}
          ariaLabel='Line that turns the AI profile on'
          copyLabel='Copy profile line'
          wrap
        />
        <Box color='text-body-secondary'>This page changes by itself once the service runs.</Box>
      </SpaceBetween>
    </Container>
  );
}
