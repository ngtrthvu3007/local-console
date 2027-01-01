import type { ReactNode } from "react";
import Box from "@cloudscape-design/components/box";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { BedrockConnectParts, BedrockEndpointNote } from "@shared/components/BedrockConnect.tsx";

function Part({ title, children }: { title: string; children: ReactNode }) {
  return <Container header={<Header variant='h3'>{title}</Header>}>{children}</Container>;
}

export function ConnectApp() {
  return (
    <SpaceBetween size='l'>
      <Header variant='h2' description={<BedrockEndpointNote />}>
        Connect your app
      </Header>

      <BedrockConnectParts Part={Part} />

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
