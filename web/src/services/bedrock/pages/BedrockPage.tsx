import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import { AiStatusIndicator, PinServiceButton } from "@shared/components";
import { useAiStatus, useBreadcrumbs, useHelpPanel } from "@shared/hooks";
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
      <AiStatusIndicator state={state} />
    </ContentLayout>
  );
}
