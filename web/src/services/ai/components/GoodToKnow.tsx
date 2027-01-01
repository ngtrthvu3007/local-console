import type { ReactNode } from "react";
import Box from "@cloudscape-design/components/box";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import TextContent from "@cloudscape-design/components/text-content";
import { BedrockConnectParts, BedrockEndpointNote } from "@shared/components/BedrockConnect.tsx";
import { CONNECT_SECTION, NOT_SUPPORTED_SECTION } from "../routes.ts";
import { GoodToKnowSection } from "./GoodToKnowSection.tsx";

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <SpaceBetween size='s'>
      <Box variant='h4'>{title}</Box>
      {children}
    </SpaceBetween>
  );
}

function NotSupported() {
  return (
    <TextContent>
      <p>These get a 400 ValidationException:</p>
      <ul>
        <li>ConverseStream (streaming)</li>
        <li>InvokeModel and InvokeModelWithResponseStream</li>
        <li>Converse with tool use (toolConfig)</li>
        <li>Converse with a document, or any block other than text and image</li>
      </ul>
      <p>
        Floci's own Bedrock stub answers ConverseStream and InvokeModel, so those calls start to
        fail when you point Bedrock at the AI service.
      </p>
      <p>
        Other Bedrock Runtime calls, such as ApplyGuardrail, get a 404 ResourceNotFoundException.
        Web pages can't use the Bedrock API either: a request with an Origin header gets a 403, so
        call it from your app's server or a Lambda function.
      </p>
    </TextContent>
  );
}

export function GoodToKnow() {
  return (
    <SpaceBetween size='s'>
      <Header variant='h2'>Good to know</Header>
      <GoodToKnowSection id={CONNECT_SECTION} title='How apps and Lambda reach the AI service'>
        <SpaceBetween size='l'>
          <Box variant='p'>
            <BedrockEndpointNote />
          </Box>
          <BedrockConnectParts Part={Part} />
        </SpaceBetween>
      </GoodToKnowSection>
      <GoodToKnowSection id={NOT_SUPPORTED_SECTION} title='APIs not supported yet'>
        <NotSupported />
      </GoodToKnowSection>
    </SpaceBetween>
  );
}
