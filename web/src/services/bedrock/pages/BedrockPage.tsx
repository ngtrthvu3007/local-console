import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import { AiStatusIndicator, PinServiceButton } from "@shared/components";
import { useAiStatus, useBreadcrumbs, useHelpPanel } from "@shared/hooks";
import { ConnectApp } from "../components/ConnectApp.tsx";
import { TurnOnAi } from "../components/TurnOnAi.tsx";
import { BedrockHelp } from "../help.tsx";
import { BEDROCK_TITLE, bedrockCrumbs } from "../routes.ts";

export function BedrockPage() {
  useBreadcrumbs(bedrockCrumbs);
  useHelpPanel(BedrockHelp);
  const { state } = useAiStatus();

  return (
    <ContentLayout
      header={
        <Header variant='h1' info={<PinServiceButton />}>
          {BEDROCK_TITLE}
        </Header>
      }
    >
      <SpaceBetween size='l'>
        <AiStatusIndicator state={state} />
        {state === "off" && <TurnOnAi />}
        {state === "running" && <ConnectApp />}
      </SpaceBetween>
    </ContentLayout>
  );
}
