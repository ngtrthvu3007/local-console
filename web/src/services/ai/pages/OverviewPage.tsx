import ContentLayout from "@cloudscape-design/components/content-layout";
import Header from "@cloudscape-design/components/header";
import { AiStatusIndicator, PinServiceButton } from "@shared/components";
import { useAiStatus, useBreadcrumbs, useHelpPanel } from "@shared/hooks";
import { AiHelp } from "../help.tsx";
import { AI_TITLE, overviewCrumbs } from "../routes.ts";

export function OverviewPage() {
  useBreadcrumbs(overviewCrumbs);
  useHelpPanel(AiHelp);
  const { state } = useAiStatus();

  return (
    <ContentLayout
      header={
        <Header variant='h1' info={<PinServiceButton />}>
          {AI_TITLE}
        </Header>
      }
    >
      <AiStatusIndicator state={state} />
    </ContentLayout>
  );
}
