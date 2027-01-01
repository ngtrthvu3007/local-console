import type { ComponentType, ReactNode } from "react";
import Alert from "@cloudscape-design/components/alert";
import Box from "@cloudscape-design/components/box";
import Link from "@cloudscape-design/components/link";
import SpaceBetween from "@cloudscape-design/components/space-between";
import {
  AI_START_COMMAND,
  CHECK_DATA_GUIDE_URL,
  COMPOSE_ENV_LINE,
  COMPOSE_SETUP_GUIDE_URL,
  FLOCI_ANSWER_START,
  HOST_ENV_LINE,
  LAMBDA_ENV_LINE,
  LOCAL_ANSWER_START,
} from "../constants.ts";
import { CodeSnippet } from "./code/CodeSnippet.tsx";
import { commandHighlight } from "./code/commandHighlight.ts";

export function StartCommand() {
  return (
    <SpaceBetween size='xs'>
      <Alert type='warning'>
        With your own compose file, <code>up -d</code> can erase all your local AWS data.{" "}
        <Link href={CHECK_DATA_GUIDE_URL} external>
          Check your data first
        </Link>
        .
      </Alert>
      <CodeSnippet
        code={AI_START_COMMAND}
        highlight={commandHighlight}
        ariaLabel='Start command'
        copyLabel='Copy start command'
        wrap
      />
    </SpaceBetween>
  );
}

export function BedrockEndpointNote() {
  return (
    <>
      Set <code>AWS_ENDPOINT_URL_BEDROCK_RUNTIME</code> where your app runs. Only Bedrock Runtime
      calls move to the AI service: S3, SQS and the other services still go to Floci.
    </>
  );
}

// The Bedrock page and the AI overview frame these parts differently
export function BedrockConnectParts({
  Part,
}: {
  Part: ComponentType<{ title: string; children: ReactNode }>;
}) {
  return (
    <SpaceBetween size='l'>
      <Part title='App on your machine'>
        <SpaceBetween size='s'>
          <Box variant='p'>
            Set this where your app runs, for example with <code>export</code> in front of it in
            your terminal. The app still needs a region and test credentials.
          </Box>
          <CodeSnippet
            code={HOST_ENV_LINE}
            highlight={commandHighlight}
            ariaLabel='Variable for an app on your machine'
            copyLabel='Copy variable for your machine'
            wrap
          />
        </SpaceBetween>
      </Part>

      <Part title='App in Compose'>
        <SpaceBetween size='s'>
          <Box variant='p'>
            Add this to your app's service under <code>environment</code>: as a list item after{" "}
            <code>- </code>, or as <code>NAME: value</code> if yours is a map. The app must be on
            the same Docker network as the <code>ai</code> service. It still needs a region and test
            credentials.
          </Box>
          <CodeSnippet
            code={COMPOSE_ENV_LINE}
            highlight={commandHighlight}
            ariaLabel='Variable for an app in Compose'
            copyLabel='Copy variable for Compose'
            wrap
          />
        </SpaceBetween>
      </Part>

      <Part title='Lambda function in Floci'>
        <SpaceBetween size='s'>
          <Box variant='p'>
            Add this line to the <code>.env</code> file next to <code>docker-compose.yml</code>{" "}
            (create it if it isn't there):
          </Box>
          <CodeSnippet
            code={LAMBDA_ENV_LINE}
            highlight={commandHighlight}
            ariaLabel='Line for Lambda functions'
            copyLabel='Copy Lambda line'
            wrap
          />
          <Box variant='p'>Then run this again:</Box>
          <StartCommand />
          <Box variant='p'>
            Floci is recreated with the new setting. With the Getting started compose file your data
            stays, but standalone ECS tasks are lost.
          </Box>
          <Box variant='p'>
            Your functions need no change: create the Bedrock client without an endpoint. The
            setting applies to every function, and it wins over a variable of the same name in the
            function's own configuration.
          </Box>
          <Box variant='p'>
            The <code>floci</code> service needs the <code>FLOCI_SERVICES_LAMBDA_DOCKER_FLAGS</code>{" "}
            line for this to work:{" "}
            <Link href={COMPOSE_SETUP_GUIDE_URL} external>
              add it to your compose file
            </Link>
            .
          </Box>
        </SpaceBetween>
      </Part>

      <Part title='Which answer did you get?'>
        <Box variant='p'>
          A right answer starts with <code>{LOCAL_ANSWER_START}</code>. If it starts with{" "}
          <code>{FLOCI_ANSWER_START}</code>, Floci answered instead: check{" "}
          <code>AWS_ENDPOINT_URL_BEDROCK_RUNTIME</code> in your app, or{" "}
          <code>AI_LAMBDA_DOCKER_FLAGS</code> for your Lambda.
        </Box>
      </Part>
    </SpaceBetween>
  );
}
