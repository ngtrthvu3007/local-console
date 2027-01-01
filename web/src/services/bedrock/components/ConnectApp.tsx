import Box from "@cloudscape-design/components/box";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import Link from "@cloudscape-design/components/link";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { CodeSnippet, commandHighlight } from "@shared/components/code";
import {
  AI_START_COMMAND,
  COMPOSE_ENV_LINE,
  FLOCI_ANSWER_START,
  HOST_ENV_LINE,
  LAMBDA_ENV_LINE,
  LOCAL_ANSWER_START,
} from "@shared/constants.ts";
import { COMPOSE_SETUP_GUIDE_URL } from "../constants.ts";

export function ConnectApp() {
  return (
    <SpaceBetween size='l'>
      <Header
        variant='h2'
        description={
          <>
            Set <code>AWS_ENDPOINT_URL_BEDROCK_RUNTIME</code> where your app runs. Only Bedrock
            Runtime calls move to the AI service: S3, SQS and the other services still go to Floci.
          </>
        }
      >
        Connect your app
      </Header>

      <Container header={<Header variant='h3'>App on your machine</Header>}>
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
      </Container>

      <Container header={<Header variant='h3'>App in Compose</Header>}>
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
      </Container>

      <Container header={<Header variant='h3'>Lambda function in Floci</Header>}>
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
          <CodeSnippet
            code={AI_START_COMMAND}
            highlight={commandHighlight}
            ariaLabel='Start command'
            copyLabel='Copy start command'
            wrap
          />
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
      </Container>

      <Container header={<Header variant='h3'>Which answer did you get?</Header>}>
        <Box variant='p'>
          A right answer starts with <code>{LOCAL_ANSWER_START}</code>. If it starts with{" "}
          <code>{FLOCI_ANSWER_START}</code>, Floci answered instead: check{" "}
          <code>AWS_ENDPOINT_URL_BEDROCK_RUNTIME</code> in your app, or{" "}
          <code>AI_LAMBDA_DOCKER_FLAGS</code> for your Lambda.
        </Box>
      </Container>

      <Container header={<Header variant='h3'>SDK versions</Header>}>
        <SpaceBetween size='s'>
          <Box variant='p'>
            The AWS SDK for JavaScript v3, boto3 and the AWS SDK for Go v2 read this variable.
            Versions from before about late 2023 don't. With an older version or another SDK, set
            the endpoint in your code: <code>endpoint</code> in JavaScript,{" "}
            <code>endpoint_url</code> in boto3. An endpoint set in code wins over the variable.
          </Box>
          <Box variant='p'>
            boto3 stops waiting for an answer after 60 seconds by default (<code>read_timeout</code>
            ).
          </Box>
        </SpaceBetween>
      </Container>
    </SpaceBetween>
  );
}
