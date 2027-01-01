import Box from "@cloudscape-design/components/box";
import Button from "@cloudscape-design/components/button";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import KeyValuePairs from "@cloudscape-design/components/key-value-pairs";
import Link from "@cloudscape-design/components/link";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { AiStatusIndicator } from "@shared/components";
import { StartCommand } from "@shared/components/BedrockConnect.tsx";
import { useAiStatus, useFollow } from "@shared/hooks";
import { BEDROCK_PATH, COMPOSE_SETUP_GUIDE_URL } from "@shared/constants.ts";

export function GetStarted() {
  const status = useAiStatus();
  const follow = useFollow();

  return (
    <Container header={<Header variant='h2'>Get started</Header>}>
      <SpaceBetween size='s'>
        <AiStatusIndicator state={status.state} />
        {status.state === "off" && (
          <SpaceBetween size='xs'>
            <Box>Start it from the folder with your docker-compose.yml:</Box>
            <StartCommand />
            <Box variant='small' color='text-body-secondary'>
              No ai service in that file yet?{" "}
              <Link href={COMPOSE_SETUP_GUIDE_URL} external fontSize='inherit'>
                Add it first
              </Link>
            </Box>
          </SpaceBetween>
        )}
        {status.state === "running" && (
          <SpaceBetween size='s'>
            <KeyValuePairs items={[{ label: "Mode", value: status.mode }]} />
            <Button variant='primary' href={BEDROCK_PATH} onFollow={follow}>
              Open Bedrock
            </Button>
          </SpaceBetween>
        )}
      </SpaceBetween>
    </Container>
  );
}
